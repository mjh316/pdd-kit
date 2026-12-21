/**
 * The files a checklist step produced, and whether its evidence holds now, so a step's preview shows the work itself
 * rather than only when it was recorded. Each step's files follow where pdd-plan, pdd-prove and pdd-ship write them:
 * the plan, the unit's source with its contracts and the files beside it, and the trust gate in CI. The research pages and
 * the folder indexes are left out: they hold evidence and navigation, not the step's work.
 */
import { dirname, join, posix } from "node:path";

import { containedFolder } from "../backends/contained-writes.ts";
import { leanBase } from "../backends/lemmascript/lean-modules.ts";
import { isTypeScript } from "../backends/lemmascript/unit.ts";
import { gateBackends } from "../backends/trust-kit/file.ts";
import { leavesFolder } from "../leaves-folder.ts";
import { planFormalLinks } from "../plans/plan-shape.ts";
import { resolveFileLinks } from "../plans/plan-tests.ts";
import { pathFrom } from "../workflows/lib/repository-paths.ts";
import { evidenceRefusal } from "./evidence.ts";
import { planFile, readProgress, readProjectFile, type ProgressRecord, type StepClaim } from "./progress-record.ts";
import { headingLines } from "./file-view.ts";
import type { Openable } from "./render.ts";

/** One file a step produced or reads: its path from the project's top, the section it points into, and what it holds. */
export interface StepFile { path: string; anchor?: string; line?: number; label: string; exists: boolean }

/** Whether the step's evidence holds on the project as it is now, in a sentence. */
export interface StepEvidence { holds: boolean; text: string }

/** What a step's preview shows of the project: its files, and its evidence when the step has some to check. */
export interface StepFiles { files: StepFile[]; evidence?: StepEvidence }

const projectPath = (root: string, path: string): string => pathFrom(root, path);

/** The relative links of a Markdown file that lead to project files other than plans and research, from its own folder. */
export function sourceLinks(markdown: string, fromFolder: string): string[] {
  const links = [...markdown.matchAll(/\]\(([^)\s]+)\)/g)].map(match => match[1]!.split("#")[0]!).filter(target => target !== "" && !/^[a-z][a-z0-9+.-]*:/i.test(target) && !target.startsWith("/") && !target.endsWith(".md"));
  const resolved = links.flatMap(target => {
    try {
      return [posix.normalize(posix.join(fromFolder, decodeURIComponent(target)))];
    } catch {
      return [];
    }
  });
  return [...new Set(resolved.filter(path => !leavesFolder(path) && !/^(plans|research)\//.test(path)))];
}

/** A file named for `source`: the source's name without its extension, then a dot, as `refunds.test.ts` or `refunds.def.lean` for `refunds.ts`. */
export const namedFor = (source: string, name: string) => {
  const stem = posix.basename(source).replace(/\.[^.]+$/, "");
  if (source.endsWith(".go")) {
    if (name === "gobra_specs.gobra" || name === `${stem}_test.go` || name === `${stem}_spots_test.go`) return true;
    if (name.startsWith(`${stem}_refute_`) && /_refute_[^/]+\.go$/.test(name)) return true;
  }
  return name !== posix.basename(source) && name.startsWith(`${stem}.`);
};

/** A file that proves the code, as opposed to one that states or checks its contract: `*.proof.*`, but not a test's proof. */
export const provesCode = (path: string) => /\.proof\.[^./]+$/.test(path) && !/\.test\.proof\.[^./]+$/.test(path);

const besideKinds: readonly [RegExp, string][] = [
  [/\.test\.[^./]+$|_spots_test\.go$|\.Spots\.fst$/, "SPOTs: exact answers the contracts must imply"],
  [/_refute_[^/]+\.go$|(?:^|\/)refute\/[^/]+\.fst$/, "Refuted SPOTs"],
  [/_test\.go$/, "Go tests"],
  [/\.test\.proof\.[^./]+$/, "Proofs that the SPOTs follow from the contracts"],
  [/\.spec\.[^./]+$|(?:^|\/)gobra_specs\.gobra$|\.Spec\.fsti?$/, "Spec helpers"],
  [/\.proof\.[^./]+$/, "Proof"],
  [/\.(?:types|def)\.lean$/, "Generated from the source, never edited"],
];

/** What a file beside the source holds, from its name, and its place in the list. */
export function besideKind(path: string): { label: string; order: number } {
  const at = besideKinds.findIndex(([pattern]) => pattern.test(path));
  return at < 0 ? { label: "Beside the source", order: besideKinds.length } : { label: besideKinds[at]![1], order: at };
}

const byKind = (paths: readonly string[]) => [...paths].sort((a, b) => besideKind(a).order - besideKind(b).order || (a < b ? -1 : a > b ? 1 : 0));

interface Unit { sources: string[]; beside: string[]; spotProofs: Set<string> }

/** The code permalinks a plan holds, such as an entrypoint's heading link, without their line anchors. */
export const codePermalinks = (markdown: string): string[] => [...new Set([...markdown.matchAll(/\]\((https?:\/\/[^)\s]+)\)/gi)].flatMap(match => {
  const link = match[1]!;
  if (/\/_git\/[^?#]*\?(?:[^#]*&)?path=/i.test(link)) return [link];
  return /\/(?:blob|src|tree|raw)\//i.test(link) ? [link.replace(/#.*$/, "")] : [];
}))];

const spotSource = (path: string) => /\.test\.[^./]+$/.test(path);

/**
 * The unit the plan specifies: the source files its plan links (relative links, the entrypoints' and formal specs'
 * permalinks), the files named for them beside them, and the Lean files LemmaScript names for a TypeScript file, by its
 * `//@ lean-module` when it has one. A proof of a SPOT file is a SPOT proof, whatever its module is named.
 */
async function unitOf(root: string, plan: string | undefined, planPath: string, signal?: AbortSignal): Promise<Unit> {
  const spotProofs = new Set<string>();
  if (plan === undefined) return { sources: [], beside: [], spotProofs };
  const planFolder = projectPath(root, dirname(planPath));
  const place = { repo: root, planDir: dirname(planPath), planPath };
  const linked = await resolveFileLinks([...planFormalLinks(plan), ...codePermalinks(plan)], place, signal);
  const sources = [...new Set([...sourceLinks(plan, planFolder), ...linked?.paths ?? []])].filter(path => !/^(plans|research)\//.test(path));
  const files = await containedFolder(root);
  try {
    const found: string[] = [];
    for (const source of sources) if (await files.kind(join(root, source)) === "file") found.push(source);
    const beside: string[] = [];
    const add = (path: string) => {
      if (!found.includes(path) && !beside.includes(path)) beside.push(path);
    };
    const listed = async (folder: string) => (await files.list(join(root, folder)) ?? []).filter(entry => entry.kind === "file").map(entry => folder === "." ? entry.name : `${folder}/${entry.name}`);
    for (const source of found) for (const path of await listed(posix.dirname(source))) if (namedFor(source, posix.basename(path))) add(path);
    for (const script of [...found, ...beside].filter(isTypeScript)) {
      const text = (await files.read(join(root, script)).catch(() => undefined))?.text;
      if (text === undefined) continue;
      const base = leanBase(script, text);
      for (const path of await listed(base.dir)) {
        const name = posix.basename(path);
        if (!name.startsWith(`${base.name}.`) || !name.endsWith(".lean")) continue;
        add(path);
        if (spotSource(script) && /\.proof\.lean$/.test(name)) spotProofs.add(path);
      }
    }
    return { sources: found, beside, spotProofs };
  } finally {
    files.close();
  }
}

/** The files of `folder` (from the project's top) whose text `keep` accepts, sorted by name. */
async function filesIn(root: string, folder: string, keep: (text: string) => boolean = () => true): Promise<string[]> {
  const files = await containedFolder(root);
  try {
    const entries = await files.list(join(root, folder)) ?? [];
    const kept: string[] = [];
    for (const entry of entries) {
      if (entry.kind !== "file") continue;
      const path = `${folder}/${entry.name}`;
      const read = await files.read(join(root, path)).catch(() => undefined);
      if (read !== undefined && keep(read.text)) kept.push(path);
    }
    return kept;
  } finally {
    files.close();
  }
}

async function evidenceOf(root: string, record: ProgressRecord, claim: StepClaim, holds: string, signal?: AbortSignal): Promise<StepEvidence> {
  const refusal = await evidenceRefusal(root, record, claim, signal).catch((error: unknown) => `pdd-kit couldn't check: ${(error as Error).message}`);
  return refusal === undefined ? { holds: true, text: holds } : { holds: false, text: refusal.charAt(0).toUpperCase() + refusal.slice(1) };
}

/** What the step `open` opens shows of the project, or undefined for an answered question, which shows its own words. */
export async function stepFiles(root: string, open: Openable, signal?: AbortSignal): Promise<StepFiles | undefined> {
  if (open.kind !== "step") return undefined;
  const record = await readProgress(root).catch(() => undefined);
  if (record === undefined) return undefined;
  const setup = /^setup:(.+)$/.exec(open.key)?.[1];
  if (setup !== undefined) return { files: [], evidence: await evidenceOf(root, record, { target: { kind: "setup", backend: setup }, step: "setup.ready" }, `${setup}'s ready check passed`, signal) };
  const planKey = /^plan:(.+):(\d+)$/.exec(open.key);
  if (planKey === null) return undefined;
  const [, slug, at] = planKey as unknown as [string, string, string];
  const milestone = Number(at);
  const planPath = planFile(root, slug);
  const plan = await readProjectFile(root, planPath).catch(() => undefined);
  const planHeadings = plan === undefined ? [] : headingLines(plan);
  const planShown = projectPath(root, planPath);
  const planAt = (label: string, anchor?: string): StepFile => {
    const heading = planHeadings.find(entry => entry.anchor === anchor);
    return { path: planShown, ...heading === undefined ? {} : { anchor: heading.anchor, line: heading.line + 1 }, label, exists: plan !== undefined };
  };
  const file = (path: string, label: string): StepFile => ({ path, label, exists: true });
  const target = { kind: "plan" as const, slug };
  const unit = milestone === 1 || milestone === 5 || milestone === 6 ? await unitOf(root, plan, planPath, signal) : { sources: [], beside: [], spotProofs: new Set<string>() } satisfies Unit;
  const provesUnit = (path: string) => provesCode(path) && !unit.spotProofs.has(path);
  const labelOf = (path: string) => unit.spotProofs.has(path) ? besideKind("x.test.proof.lean").label : besideKind(path).label;
  const contractFiles = [...unit.sources.map(path => file(path, "Source with its contracts")), ...byKind(unit.beside.filter(path => !provesUnit(path))).map(path => file(path, labelOf(path)))];
  const proofFiles = unit.beside.filter(provesUnit).map(path => file(path, labelOf(path)));
  const proved = () => evidenceOf(root, record, { target, step: "proved" }, "The proof passed on the files as they are now", signal);
  switch (milestone) {
    case 0:
      return { files: [planAt("Decisions and assumptions", "decisions")] };
    case 1:
      return { files: contractFiles.length > 0 ? [...contractFiles, ...planHeadings.some(heading => heading.anchor === "formal-spec") ? [planAt("The contracts as the plan quotes them", "formal-spec")] : []] : [planAt("Links the source once its contracts are written")] };
    case 2:
      return { files: [planAt("Review answers and decisions", "decisions")] };
    case 3:
      return { files: [planAt("The plan for you to read")] };
    case 4:
      return {
        files: [planAt(plan === undefined ? "The plan" : `The plan, ${/^Status:[ \t]*(.+)$/m.exec(plan)?.[1]?.trim() ?? "with no status line"}`)],
        evidence: await evidenceOf(root, record, { target, step: "plan.ready" }, "The plan passes its check and is ready to prove", signal),
      };
    case 5:
      return { files: [...contractFiles.filter(entry => unit.sources.includes(entry.path)), ...proofFiles], evidence: await proved() };
    case 6:
      return { files: [...contractFiles.filter(entry => unit.sources.includes(entry.path)), ...proofFiles], evidence: await proved() };
    case 7: {
      const workflows = (await filesIn(root, ".github/workflows", text => text.includes("pdd-kit"))).map(path => file(path, "CI workflow"));
      const backends = record.plans.find(entry => entry.slug === slug)?.backends ?? [];
      if (!gateBackends.some(backend => backends.includes(backend))) return { files: workflows };
      const gate = await filesIn(root, ".github/pdd-kit");
      return {
        files: [...gate.map(path => file(path, "Trust gate")), ...workflows],
        evidence: await evidenceOf(root, record, { target, step: "ship.done" }, "CI's trust gate is current", signal),
      };
    }
    default:
      return undefined;
  }
}

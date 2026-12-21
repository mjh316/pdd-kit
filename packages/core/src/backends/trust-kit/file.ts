import { existsSync, readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { dirname, join, resolve, sep } from "node:path";

import { shellQuote } from "../../workflows/lib/processes.ts";
import { linkOnTheWay } from "../contained.ts";
import { containedWrites, NativeModuleMismatch, NativeModuleMissing, type ContainedWrites } from "../contained-writes.ts";
import { leanAuditProgram } from "../lean-kit/audit.ts";
import { resolveProgram, spawnProgramSync } from "../../program-launch.ts";
import { readNulList } from "../../readers/git-list.ts";
import { lscLockFile, lscLockName } from "../lemmascript/lsc-lock.ts";
import { trustGateFolder } from "./folder.ts";
import { verusGateCall } from "../verus/account.ts";
import { verusRelease } from "../verus/release.ts";
import { gateStanding, lineEndingsAside, looksRetired, servesBackend, type CommittedFile } from "./gate-file-rules.ts";
import { readBodyLine } from "./body-rules.ts";
import { lineEnd } from "./comment-rules.ts";
import { trustGateUsages } from "./main.ts";
import { printedPath } from "../../workflows/lib/printed-path.ts";

/** The backends the one committed trust gate serves, in the order its usage lists them. */
export const gateBackends = ["fstar-fsharp", "gobra", "lemmascript", "pulse-c", "pulse-csharp", "verus"] as const;
export type GateBackend = (typeof gateBackends)[number];

/** The trust gate a project commits, which every in-place backend's CI step runs with Node.js. */
export const trustGateFile = "trust-gate.mjs";
/** Lean's audit program, which the LemmaScript gate runs from beside the trust gate. */
export const auditProgramFile = "PddKitAudit.lean";
// Where a project commits them, in a module of its own that imports nothing, so the scripts that only need the folder
// (lsc's install lines) read no more than it.
export { trustGateFolder };
/**
 * Verus's own CI script before the gate served Verus too. pdd-kit never removes it: one that looks like pdd-kit wrote it
 * may hold checks a project added, so the person removes it, and the gate isn't current while it is there.
 */
const retiredVerusCheck = "trust-check.mjs";

/**
 * Whether `text` looks like the trust-check.mjs an earlier pdd-kit wrote for Verus: its opening comment and its last line,
 * as every release wrote them. What is between them may have been changed, so this only decides whether to name the
 * file as one to remove; a file of that name with other first or last lines is the project's own, and goes unmentioned.
 */
function isRetiredVerusCheck(text: string): boolean {
  return looksRetired(lineEndingsAside(text));
}

/**
 * main.ts with the modules it imports, the code `pdd-kit tool <backend> trust` runs for LemmaScript, pulse-c and
 * pulse-csharp, as one JavaScript module that needs only Node's own modules. scripts/trust-gate.ts writes it from those
 * files, and a test fails when it is stale.
 */
export const trustGateBody = new URL("./body.mjs", import.meta.url);
/**
 * account.ts with the modules it imports, the code `pdd-kit tool verus trust` runs, as one JavaScript module that needs
 * only Node's own modules. scripts/verus-trust-gate.ts writes it from those files, and a test fails when it is stale.
 */
export const verusGateBody = new URL("../verus/trust-gate-body.mjs", import.meta.url);

/** The line of a gate that names the backends it serves. */
const servesPrefix = "// pdd-kit trust gate for: ";

/**
 * The backends the committed gate `text` serves: the ones its serves line names. A gate written before it had one
 * served LemmaScript, pulse-c and pulse-csharp, and one that isn't a gate this pdd-kit recognizes serves none.
 */
function servedBackends(text: string): Set<GateBackend> {
  const gate = lineEndingsAside(text);
  return new Set(gateBackends.filter(backend => servesBackend(gate, backend)));
}

/**
 * A bundled body as its Node imports, by name and as namespaces, each by module, and the code after them: its export of
 * its entry's result is left out, as the gate returns that result from the scope the body runs in.
 */
function splitBody(body: string): { imports: Map<string, Set<string>>; namespaces: Map<string, Set<string>>; code: string } {
  const imports = new Map<string, Set<string>>();
  const namespaces = new Map<string, Set<string>>();
  const code: string[] = [];
  // body-rules.ts's readBodyLine says what each line is: a named or namespace import of one of Node's modules, the
  // gate's export, which is left out, or code, kept in its order.
  for (const line of body.replace(/\r\n/g, "\n").split("\n")) {
    const read = readBodyLine(line);
    if (read.kind === 1) for (const binding of read.names.split(", ")) imports.set(read.module, (imports.get(read.module) ?? new Set()).add(binding));
    else if (read.kind === 2) namespaces.set(read.module, (namespaces.get(read.module) ?? new Set()).add(read.names));
    else if (read.kind === 0) code.push(line);
  }
  return { imports, namespaces, code: code.join("\n").trim() };
}

/** How the gate is called for each backend it serves: the usage each backend's own code prints. */
const usage: Record<GateBackend, string> = {
  "fstar-fsharp": trustGateUsages["fstar-fsharp"],
  "gobra": trustGateUsages.gobra,
  "lemmascript": trustGateUsages.lemmascript,
  "pulse-c": trustGateUsages["pulse-c"],
  "pulse-csharp": trustGateUsages["pulse-csharp"],
  "verus": verusGateCall,
};

/** The assumptions each backend's own output shows, which the gate requires a TRUSTED comment on. */
const assumptions: Record<GateBackend, string> = {
  "fstar-fsharp": "the `assume val` declarations of each F* rewrite",
  "gobra": "Gobra's //@ trusted items, bodyless Go declarations, and domain axioms",
  "lemmascript": "lsc's externs and Lean's axioms",
  "pulse-c": "the outside functions PAL assumes and the raw Pulse it takes",
  "pulse-csharp": "pal-csharp's trusted attributes",
  "verus": "the assumptions in Verus's account of each crate",
};

/**
 * `text` as comment lines of at most 120 characters, never breaking inside a `code` span: comment-rules.ts's lineEnd
 * says where each line ends, after whole words, and the space it ends at is left out.
 */
function commentLines(text: string): string[] {
  const lines: string[] = [];
  for (let start = 0; start <= text.length; ) {
    if (!Number.isSafeInteger(start)) throw new Error(`a comment line would start at ${start}, not a whole number`);
    const end = lineEnd(text, start);
    lines.push(`// ${text.slice(start, end)}`);
    start = end + 1;
  }
  return lines;
}

/**
 * The committed gate for `backends`: what it is and needs, the backends it serves, one import per Node module, the code
 * of only the bodies those backends need (LemmaScript, pulse-c and pulse-csharp share one; Verus has its own), each in a
 * scope of its own, and the lines that run the one its first argument names. Anything else it is given exits 2, and an
 * error a body throws exits non-zero, so the gate never passes what it didn't check.
 */
export async function trustGateScript(backends: ReadonlySet<GateBackend>): Promise<string> {
  const served = gateBackends.filter(backend => backends.has(backend));
  if (!served.length) throw new Error("a trust gate serves at least one backend");
  const kit = served.some(backend => backend !== "verus") ? splitBody(await readFile(trustGateBody, "utf8")) : undefined;
  const verus = served.includes("verus") ? splitBody(await readFile(verusGateBody, "utf8")) : undefined;
  const imports = new Map<string, Set<string>>();
  for (const part of [kit, verus]) for (const [module, bindings] of part?.imports ?? []) imports.set(module, new Set([...imports.get(module) ?? [], ...bindings]));
  // The lines that run the kit's gate find the audit program beside the gate with Node's own reading of a file URL.
  if (kit) imports.set("node:url", new Set([...imports.get("node:url") ?? [], "fileURLToPath"]));
  const namespaces = new Map<string, Set<string>>();
  for (const part of [kit, verus]) for (const [module, names] of part?.namespaces ?? []) namespaces.set(module, new Set([...namespaces.get(module) ?? [], ...names]));
  const needs = [
    ...served.includes("fstar-fsharp") ? ["for fstar-fsharp, the pinned F* in pdd-kit's tools folder"] : [],
    ...served.includes("gobra") ? ["for Gobra, Go on PATH and the pinned Temurin JRE, gobra.jar, and gobra-z3 in pdd-kit's tools folder"] : [],
    ...verus ? [`for Verus, cargo and Verus ${verusRelease.version}, the verus on PATH or, when PATH has none, the release in pdd-kit's tools folder, which it finds itself (it stops when that Verus is another release)`] : [],
    ...served.includes("lemmascript") ? [`for LemmaScript, lsc and lake on PATH and ${auditProgramFile} beside it`] : [],
  ];
  const header = [
    ...commentLines([
      `The trust gate of this project's proofs in place, for ${served.join(", ")}, checked the way \`pdd-kit tool <backend> trust\``,
      `checks them: every assumption the tool's own output shows (${served.map(backend => assumptions[backend]).join("; ")}) carries`,
      "its own `// TRUSTED: <why>` comment directly above it, no TRUSTED comment sits on nothing, and an assume or an admit fails",
      "whatever comment it has.",
      ...verus ? ["For Verus it also expands each crate as the build and as the verifier compiles it and fails on any difference, and it verifies each proof-oriented test and requires each refuted one to fail."] : [],
      `It needs Node.js 18 or later${needs.length ? `; ${needs.join("; ")}` : ""}.`,
      "`pdd-kit tool <backend> trust-gate` wrote it from the code of `pdd-kit tool <backend> trust`, so both decide alike; it adds",
      `its backend to the ones this file serves, and writes it again for a newer pdd-kit${verus ? " or Verus" : ""}.`,
    ].join(" ")),
    "//",
    ...served.map(backend => `//   ${usage[backend]}`),
    `//   node ${trustGateFolder}/${trustGateFile} --help`,
    "//",
    "// It exits 0 only when the account is justified, 1 when it isn't or can't be read, and 2 on a backend it doesn't serve",
    "// or a mistake in its arguments. --help alone, or right after a backend, prints how to call it and exits 0.",
    `${servesPrefix}${served.join(", ")}`,
    "",
  ].join("\n");
  const head = [
    ...[...imports].map(([module, bindings]) => `import { ${[...bindings].sort().join(", ")} } from "${module}";`),
    ...[...namespaces].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).flatMap(([module, names]) => [...names].sort().map(name => `import * as ${name} from "${module}";`)),
  ].join("\n");
  const scopes = [
    ...kit ? [`const kitGate = await (async () => {\n${kit.code}\nreturn trustGateModule;\n})();`] : [],
    ...verus ? [`const verusGate = await (async () => {\n${verus.code}\nreturn verusGateModule;\n})();`] : [],
  ];
  const run = [
    `const served = ${JSON.stringify(served)};`,
    `const usage = ${JSON.stringify(served.map(backend => usage[backend]).join("\n"))};`,
    "const [backend, ...rest] = process.argv.slice(2);",
    // Help is a call of its own: a help word followed by anything else is a mistake, never a pass.
    `if ((backend === "--help" || backend === "-h") && !rest.length) console.log(\`usage: \${usage.replaceAll("\\n", "\\n       ")}\`);`,
    "else if (backend === \"--help\" || backend === \"-h\") {",
    `  console.error(\`\${backend} asks for the usage alone: give it by itself, or right after the backend, never in a call that checks something.\\nusage: \${usage.replaceAll("\\n", "\\n       ")}\`);`,
    "  process.exitCode = 2;",
    "}",
    ...verus ? [`else if (backend === "verus") process.exitCode = await verusGate.checkTrust(rest, ${JSON.stringify({ version: verusRelease.version, sha256: verusRelease.sha256 })});`] : [],
    `else if (${kit ? `served.includes(backend) || (backend === "pulse-csharp-files" && served.includes("pulse-csharp"))` : "false"}) {`,
    ...kit ? [
      // The audit program beside the gate, as a path of this system, a Windows share's server and drive letter included.
      `  const gateResult = await kitGate.trustGate(process.argv.slice(2), fileURLToPath(new URL("./${auditProgramFile}", import.meta.url)));`,
      "  if (gateResult.exitCode === 2) console.error(gateResult.text);",
      "  else console.log(gateResult.text);",
      "  process.exitCode = gateResult.exitCode;",
    ] : [],
    "} else {",
    `  const add = ${JSON.stringify(gateBackends)}.includes(backend) ? \` Add it with \\\`pdd-kit tool \${backend} trust-gate\\\` and commit the file it writes.\` : "";`,
    `  console.error(\`\${backend === undefined ? "trust-gate.mjs needs the backend to check first." : \`trust-gate.mjs serves \${served.join(", ")}, not \${backend}.\${add}\`}\\nusage: \${usage.replaceAll("\\n", "\\n       ")}\`);`,
    "  process.exitCode = 2;",
    "}",
    "",
  ].join("\n");
  return `${header}${head}\n\n${scopes.join("\n\n")}\n\n${run}`;
}

/**
 * What a project commits for `backends`: the trust gate, and for LemmaScript Lean's audit program beside it and the
 * lockfile CI installs the pinned lsc from.
 */
const committed = async (backends: ReadonlySet<GateBackend>) => new Map<string, string>([
  [trustGateFile, await trustGateScript(backends)],
  ...backends.has("lemmascript") ? [[auditProgramFile, await readFile(leanAuditProgram, "utf8")], [lscLockName, await readFile(lscLockFile, "utf8")]] as [string, string][] : [],
]);

/** `names` as a sentence lists them: `a`, `a and b`, `a, b and c`. */
const listed = (names: readonly string[]) => names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names.join("");

/** The folder a project at or above `folder` commits its trust gate in: .github/pdd-kit/ of the nearest folder with a .git. */
export function trustGateFolderOf(folder: string): string {
  for (let at = resolve(folder); ; at = resolve(at, "..")) {
    if (existsSync(join(at, ".git"))) return join(at, trustGateFolder);
    if (resolve(at, "..") === at) return join(resolve(folder), trustGateFolder);
  }
}

/**
 * How a folder's trust gate stands for a backend: the backends it serves, the ones writing it gives (`wanted`), whether
 * a trust-check.mjs that looks like an earlier pdd-kit's for Verus is beside it (`retired`, which the person removes),
 * and for a missing one the file that isn't there. `leftover` is a current gate with that file still beside it.
 */
export type GateState = { served: Set<GateBackend>; wanted: Set<GateBackend>; retired: boolean } & ({ state: "current" | "stale" | "unserved" | "leftover" } | { state: "missing"; file: string } | { state: "linked"; link: string; folder: boolean });


/**
 * How `folder`'s trust gate stands for `backend`: missing, not serving it, not what this pdd-kit writes for the backends
 * it serves (with Lean's audit program beside it for LemmaScript), or current. `wanted` is what writing it gives: the
 * backends it serves and `backend`. A checkout with CRLF line endings, as Git on Windows writes one, holds the same files.
 */
export async function trustGateState(folder: string, backend: GateBackend): Promise<GateState> {
  const linked = await linkedGate(folder, backend);
  if (linked !== undefined) return linked;
  // Each file is read through folder handles bound once, from the repository's top, as the gate is written: a link put on
  // the way after the check above is refused, never followed, so the state can't be decided by files outside the project.
  const files = await gateHandles(folder);
  try {
    return await stateThrough(files, folder, backend);
  } finally {
    files.close();
  }
}

/** The `linked` state of `folder`'s trust gate when a link is on the way to its files, said with the link, or nothing. */
async function linkedGate(folder: string, backend: GateBackend): Promise<GateState | undefined> {
  for (const name of [trustGateFile, auditProgramFile, lscLockName]) {
    const linked = await linkOnTheWay(folder, join(folder, name));
    if (linked !== undefined) return { state: "linked", ...linked, served: new Set(), wanted: new Set([backend]), retired: false };
  }
  return undefined;
}

/** How `folder`'s trust gate stands for `backend`, as {@link trustGateState} says, read through the folder handles `files`. */
async function stateThrough(files: ContainedWrites, folder: string, backend: GateBackend): Promise<GateState> {
  const found = (await files.read(join(folder, trustGateFile)))?.text;
  const served = found === undefined ? new Set<GateBackend>() : servedBackends(found);
  // The earlier trust-check.mjs is read only when it is a file of its own: a link, which the handles refuse, or anything
  // else, is never opened for it, and only means there is no earlier check to retire.
  const retiredFile = join(folder, retiredVerusCheck);
  const retired = await files.kind(retiredFile).catch((error: unknown) => {
    // A native module answering in another shape stops the caller: only a refusal of the name, as of a link, means "other".
    if (error instanceof NativeModuleMismatch) throw error;
    return "other";
  }) === "file" && isRetiredVerusCheck((await files.read(retiredFile))?.text ?? "");
  const wanted = new Set<GateBackend>(gateBackends.filter(entry => served.has(entry) || entry === backend));
  // What writing the gate gives is known only for a gate that serves the backend: one that doesn't, or isn't there, is
  // decided before it is asked. The files are read in order up to the first that isn't there or holds other text, which
  // decides; the rule gives the same answer on those as on every file, so the rest are never read.
  const names: string[] = [];
  const read: CommittedFile[] = [];
  if (found !== undefined && served.has(backend)) {
    for (const [name, written] of await committed(served)) {
      const text = (await files.read(join(folder, name)))?.text;
      names.push(name);
      read.push({ found: text !== undefined, text: text ?? "", written });
      if (text === undefined || lineEndingsAside(text) !== written) break;
    }
  }
  const standing = gateStanding(found !== undefined, served.has(backend), retired, read);
  if (standing.state === "missing") return { state: "missing", file: found === undefined ? trustGateFile : names[standing.missing]!, served, wanted, retired };
  return { state: standing.state as "current" | "stale" | "unserved" | "leftover", served, wanted, retired };
}

/** The folder handles a trust gate in `folder` is read and written through, bound once from the repository's top. */
async function gateHandles(folder: string): Promise<ContainedWrites> {
  return await containedWrites(folder).catch((error: unknown) => {
    if (!(error instanceof NativeModuleMissing)) throw error;
    throw new Error(`reading and writing the trust gate needs PDD Kit's native module, which reaches a project's files through folder handles, so nothing was read or written.\n${error.message}`);
  });
}

/**
 * What to do about a trust-check.mjs in `folder` that looks like an earlier pdd-kit's for Verus. pdd-kit can't see the
 * project's CI or what the file holds, so the person retires it: adds Verus to the gate when `servesVerus` is false,
 * changes the CI call and checks it passes, moves any checks of their own, then removes the file.
 */
function retiredAdvice(folder: string, servesVerus: boolean): string {
  const retired = join(folder, retiredVerusCheck);
  const crates = verusCrates(folder);
  const call = (crate: string) => `\`node ${trustGateFolder}/${trustGateFile} verus --crate ${printedPath(shellQuote(crate))}\``;
  const named = crates.length === 1 ? printedPath(shellQuote(crates[0]!)) : "CRATE";
  const each = crates.length > 1 ? ` for each of its crates, here ${crates.slice(0, -1).map(call).join(", ")} and ${call(crates.at(-1)!)},` : "";
  const steps = [
    ...servesVerus ? [] : ["add Verus to the gate with `pdd-kit tool verus trust-gate`"],
    `change your CI's Verus step from \`node ${trustGateFolder}/${retiredVerusCheck} --crate ${named}\` to \`node ${trustGateFolder}/${trustGateFile} verus --crate ${named}\`${each} and check that it passes`,
    "move any checks of your own from it into your CI",
    `remove it with \`git rm ${printedPath(shellQuote(retired))}\``,
  ];
  return `${printedPath(retired)} looks like the trust check an earlier pdd-kit wrote for Verus. pdd-kit doesn't remove it, since it may hold checks of your own. To retire it: ${steps.join("; ")}. While it is there, the trust gate's --check fails.`;
}

/**
 * The Verus crates of the repository whose trust gate folder is `folder` (its .github/pdd-kit/): the folders, from its top,
 * of each Cargo.toml git tracks there with a [package.metadata.verus] table, `.` for the top. None when the git PATH's absolute
 * folders name can't say.
 */
function verusCrates(folder: string): string[] {
  const top = folder.split(sep).join("/").endsWith(trustGateFolder) ? resolve(folder, "..", "..") : resolve(folder);
  const git = resolveProgram("git");
  if (git === undefined) return [];
  // Read as the bytes git printed, so a name that isn't UTF-8 is unread rather than changed in the decoding.
  const listed = spawnProgramSync(git, ["-C", top, "ls-files", "-z", "--", "Cargo.toml", "*/Cargo.toml"], { env: { ...process.env, LC_ALL: "C" } });
  const read = listed.status === 0 ? readNulList(listed.stdout) : undefined;
  if (read === undefined || read.unread.length) return [];
  return read.records
    .filter(manifest => /^\[package\.metadata\.verus\]/m.test((() => { try { return readFileSync(join(top, manifest), "utf8"); } catch { return ""; } })()))
    .map(manifest => dirname(manifest))
    // A folder whose name starts with a dash would read as an option: `./` keeps it the crate's folder.
    .map(crate => crate.startsWith("-") ? `./${crate}` : crate).sort();
}

/** What to do about a trust gate that doesn't stand current for `backend`, said to the person or agent reading. */
export function trustGateAdvice(folder: string, backend: GateBackend, gate: GateState): string {
  const path = join(folder, trustGateFile);
  if (gate.state === "linked") return `${printedPath(gate.link)} is a symbolic link. pdd-kit never writes or checks the trust gate through a link, since a link in a repository can point anywhere: replace it with a real ${gate.folder ? "folder" : "file"}, then run this again.`;
  const fix = `write it again with \`pdd-kit tool ${backend} trust-gate\` and commit it`;
  const removes = gate.retired ? ` ${retiredAdvice(folder, gate.wanted.has("verus"))}` : "";
  if (gate.state === "missing") {
    const what = gate.file === trustGateFile ? "the trust gate the backend's CI step runs" : `which the LemmaScript gate reads beside ${trustGateFile}`;
    return `${printedPath(join(folder, gate.file))}, ${what}, doesn't exist: write it with \`pdd-kit tool ${backend} trust-gate\` and commit it.${removes}`;
  }
  if (gate.state === "unserved") {
    const missing = [...gate.wanted].filter(entry => !gate.served.has(entry));
    return `${printedPath(path)} serves ${[...gate.served].join(", ") || "no backend pdd-kit knows"}, not ${missing.join(" or ")}, so ${missing.length === 1 ? "that backend's" : "their"} CI step fails: ${fix}, which adds ${missing.join(" and ")}.${removes}`;
  }
  if (gate.state === "leftover") return `${printedPath(path)} is current. ${retiredAdvice(folder, gate.wanted.has("verus"))}`;
  return `${printedPath(path)} isn't the trust gate this pdd-kit writes, so CI may decide otherwise than prove: ${fix}.${removes}`;
}

/**
 * Writes the trust gate into `folder` (the project's .github/pdd-kit/, made when it isn't there) for the backends it
 * serves and `backend`, with Lean's audit program beside it when LemmaScript is one; or with `check` only compares, and
 * says what it did. It never removes a file: a trust-check.mjs that looks like an earlier pdd-kit's is named, with the
 * command that removes it. It exits 0 when it wrote the gate, or the gate is current, and 1 when `check` finds it isn't.
 */
export async function writeTrustGate(folder: string, backend: GateBackend, check = false): Promise<{ text: string; exitCode: number }> {
  const linked = await linkedGate(folder, backend);
  // A link on the way is a refusal, said as an error, not a gate's state to report.
  if (linked !== undefined) throw new Error(trustGateAdvice(folder, backend, linked));
  // The state that decides the rewrite, and the rewrite, go through the same folder handles, bound once from the
  // repository's top: a checkout swapped in between can't be rewritten from another checkout's gate.
  const handles = await gateHandles(folder);
  try {
    return await writeThrough(handles, folder, backend, check);
  } catch (error) {
    // The gate's files are all read before any is written, so a lookup the native module answers in another shape stops
    // the writing before it starts: a gate is never written from a misread one, which would drop the backends it served.
    if (!(error instanceof NativeModuleMismatch)) throw error;
    throw new Error(`reading the trust gate needs the native module built with this PDD Kit, so nothing was written.\n${error.message}`);
  } finally {
    handles.close();
  }
}

/** {@link writeTrustGate} for a gate no link leads to, read and written through the folder handles `handles`. */
async function writeThrough(handles: ContainedWrites, folder: string, backend: GateBackend, check: boolean): Promise<{ text: string; exitCode: number }> {
  const gate = await stateThrough(handles, folder, backend);
  const path = join(folder, trustGateFile);
  const serving = [...gate.wanted].join(", ");
  if (gate.state === "current") return { text: `${printedPath(path)} is the current trust gate for ${serving}.`, exitCode: 0 };
  if (check) return { text: trustGateAdvice(folder, backend, gate), exitCode: 1 };
  if (gate.state === "leftover") return { text: `${printedPath(path)} is the current trust gate for ${serving}. ${retiredAdvice(folder, gate.wanted.has("verus"))}`, exitCode: 0 };
  const files = await committed(gate.wanted);
  // Each file is replaced whole through the handles, making the folders on the way: no link committed there, or swapped in
  // while this writes, is followed, and a reader sees the old file or the new one, never part of either.
  for (const [name, text] of files) await handles.replace(join(folder, name), Buffer.from(text));
  const ciFolder = folder.split(sep).join("/").endsWith(trustGateFolder) ? "" : ` in ${trustGateFolder}/, where CI reads ${files.size > 1 ? "them" : "it"}`;
  return {
    text: [
      `${gate.state === "missing" && gate.file === trustGateFile ? "Wrote" : "Rewrote"} ${listed([...files.keys()].map(name => printedPath(join(folder, name))))} for ${serving}.`,
      ...gate.retired ? [retiredAdvice(folder, gate.wanted.has("verus"))] : [],
      `Commit ${files.size > 1 ? "them" : "it"}${ciFolder}: each backend's CI step runs \`node ${trustGateFolder}/${trustGateFile} <backend> …\`, and \`pdd-kit tool <backend> trust\` decides alike.`,
    ].join("\n"),
    exitCode: 0,
  };
}

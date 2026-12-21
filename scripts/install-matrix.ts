/**
 * The driver of the nightly install matrix, .github/workflows/install-matrix.yml. On the machine it runs on, it does for
 * one proof backend what pdd-setup does for a person: it runs the backend's ready check, runs its install commands in
 * order when the check fails, lays out a small project, and runs the ready check again. Then it checks one unit that the
 * backend must prove and one that it must refute, with the backend's own check command, and runs the backend's tests
 * against the real tools, where the backend has them.
 *
 *   node scripts/install-matrix.ts backends
 *   node scripts/install-matrix.ts install|prove|refute|real-tests <backend> --project <dir>
 *
 * The install ends in one of three states, which it keeps in <dir>/.install-matrix.json for the later steps:
 * - ready: the ready check passes after the installs and the layout.
 * - refused: an install command stopped with the refusal that pdd-kit prints on a machine it pins no build for, and the
 *   tools folder gained no folder during the install.
 * - failed: anything else, also installs that exit 0 while the ready check still fails.
 * Only failed fails the step. prove, refute and real-tests need ready; after refused they say so and pass.
 */
import { mkdir, mkdtemp, readFile, readdir, writeFile, appendFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { checkCommand, shellLine } from "../packages/core/src/backends/knowledge.ts";
import { registry } from "../packages/core/src/backends/registry.ts";
import { onPath, pinnedToolHome, toolsHome } from "../packages/core/src/backends/install.ts";
import { shProgram } from "../packages/core/src/backends/sh.ts";
import { elanToolchainFolder, leanToolchainPin } from "../packages/core/src/backends/lean-kit/pins.ts";
import { palcsPin } from "../packages/core/src/backends/pulse-csharp/setup.ts";
import { palcsSource } from "../packages/core/src/backends/pulse-csharp/sources.ts";
import { sourceCheckout } from "../packages/core/src/backends/source.ts";
import { bundledVerus, useVerus, verusTool } from "../packages/core/src/backends/verus/bundle.ts";
import { pddKitBinDirectory } from "../packages/core/src/session.ts";
import { programAt, spawnProgram } from "../packages/core/src/program-launch.ts";
import { lscPin } from "../packages/core/src/backends/lemmascript/lsc.ts";
import { dotnetSdkHome } from "../packages/core/src/backends/pulse-csharp/dotnet.ts";
import type { Setup } from "../packages/core/src/backends/types.ts";
import { printedPath } from "../packages/core/src/workflows/lib/printed-path.ts";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/** What pdd-kit prints when it pins no build of a tool for this machine: the only failure that counts as a refusal. */
export const refusal = /for this machine \([^)]*\), so nothing was installed|only, so it installs nothing here|pdd-kit has no build of it for this platform, [\w-]+: it installs it on |which has no build for this platform, [\w-]+, so nothing was installed\. pdd-kit installs |its build for linux-[\w-]+ needs glibc [\d.]+ or later, and this machine has /;

export type State = "ready" | "refused" | "failed";
export interface Outcome { state: State; reason: string; path: readonly string[] }
export interface Ran { code: number; out: string }

/** Runs one shell line in `cwd`, showing its output as it comes, and returns its exit code and output. */
export function sh(line: string, cwd: string, env: NodeJS.ProcessEnv): Promise<Ran> {
  return new Promise((done, fail) => {
    const shell = shProgram(process.platform, env);
    if (!shell) throw new Error("Install Git for Windows to run the proof commands in sh.");
    const child = spawnProgram(programAt(shell), ["-c", line], { cwd, env, stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    const keep = (chunk: Buffer, to: NodeJS.WriteStream) => { to.write(chunk); out = (out + chunk.toString()).slice(-1_000_000); };
    child.stdout.on("data", (chunk: Buffer) => keep(chunk, process.stdout));
    child.stderr.on("data", (chunk: Buffer) => keep(chunk, process.stderr));
    child.on("error", fail);
    child.on("close", code => done({ code: code ?? 128, out }));
  });
}

/** The environment's PATH variable by the name it has, which is Path on Windows. */
const pathKey = (env: NodeJS.ProcessEnv) => Object.keys(env).find(key => key.toUpperCase() === "PATH") ?? "PATH";

/** `env` with `folders` before its PATH, the last one first, as GitHub Actions reads GITHUB_PATH. */
export function withPath(env: NodeJS.ProcessEnv, folders: readonly string[]): NodeJS.ProcessEnv {
  const key = pathKey(env);
  return folders.length === 0 ? env : { ...env, [key]: [...folders].reverse().concat(env[key] ?? "").join(delimiter) };
}

const lastLine = (text: string) => text.trim().split(/\r?\n/).filter(line => line.trim() !== "").at(-1)?.trim() ?? "(no output)";

/** Every `<tool>/<version>` folder in pdd-kit's tools folder. */
async function toolFolders(env: NodeJS.ProcessEnv): Promise<Set<string>> {
  const home = env.PDD_KIT_TOOLS_HOME || join(env.HOME ?? env.USERPROFILE ?? "", ".pdd-kit", "tools");
  const found = new Set<string>();
  for (const tool of await readdir(home).catch(() => [] as string[])) {
    for (const version of await readdir(join(home, tool)).catch(() => [] as string[])) found.add(`${tool}/${version}`);
  }
  return found;
}

/**
 * Installs `backend`'s tools in `project` as pdd-setup does, and says which state that left. A command that writes a
 * folder to GITHUB_PATH puts it on PATH for every command after it, as a job's later steps get it.
 */
export async function install(
  backend: { id: string; setup: Pick<Setup, "ready" | "install"> },
  project: string,
  layOut: (run: (line: string) => Promise<Ran>) => Promise<void>,
  env: NodeJS.ProcessEnv = process.env,
): Promise<Outcome> {
  const pathFile = join(await mkdtemp(join(tmpdir(), "install-matrix-path-")), "github-path");
  await writeFile(pathFile, "");
  const path: string[] = [];
  const run = async (line: string) => {
    const child: NodeJS.ProcessEnv = { ...withPath(env, path), GITHUB_PATH: pathFile };
    delete child.GH_TOKEN;
    delete child.GITHUB_TOKEN;
    const ran = await sh(line, project, child);
    for (const folder of (await readFile(pathFile, "utf8")).split(/\r?\n/)) if (folder !== "" && !path.includes(folder)) path.push(folder);
    await writeFile(pathFile, "");
    return ran;
  };
  const outcome = (state: State, reason: string): Outcome => ({ state, reason, path });

  const gobraLeg = backend.id === "gobra" ? env.INSTALL_MATRIX_PLATFORM : undefined;
  const before = await run(shellLine(backend.setup.ready));
  if (gobraLeg && before.code === 0) return outcome("failed", "Gobra was already ready on a fresh runner, so the archive install would not run");
  if (before.code !== 0) {
    // A refusal must come before anything is installed: a folder that any command of this install left counts.
    const had = await toolFolders(env);
    for (const [index, command] of backend.setup.install.entries()) {
      const ran = await run(shellLine(command));
      if (ran.code === 0) continue;
      const refused = ran.out.split(/\r?\n/).find(line => refusal.test(line));
      if (refused === undefined) return outcome("failed", `install command ${index + 1} of ${backend.setup.install.length} exited ${ran.code}: ${lastLine(ran.out)}`);
      const left = [...await toolFolders(env)].filter(folder => !had.has(folder));
      if (left.length > 0) return outcome("failed", `install command ${index + 1} refused (${refused.trim()}), but the install left ${left.join(", ")} in the tools folder`);
      if (gobraLeg && !gobraLeg.endsWith("-musl")) return outcome("failed", `Gobra should install on ${gobraLeg}, but refused: ${refused.trim()}`);
      return outcome("refused", refused.trim());
    }
  }
  if (gobraLeg?.endsWith("-musl")) return outcome("failed", `Gobra should refuse ${gobraLeg}, but the install exited 0`);
  try {
    await layOut(run);
  } catch (error) {
    return outcome("failed", `the installs exited 0, but laying out the project failed: ${error instanceof Error ? error.message : String(error)}`);
  }
  const after = await run(shellLine(backend.setup.ready));
  return after.code === 0 ? outcome("ready", "the ready check passes") : outcome("failed", `the installs exited 0, but the ready check still fails: ${lastLine(after.out)}`);
}

/** Whether a node --test run, by its exit code and the counts at the end of its TAP report, ran tests and passed them all. */
export function tapResult(tap: string, exitCode: number, names: string): { ok: boolean; reason: string } {
  const count = (name: string) => Number(new RegExp(`^# ${name} (\\d+)$`, "m").exec(tap)?.[1] ?? NaN);
  const [pass, fail, skipped, cancelled, todo] = ["pass", "fail", "skipped", "cancelled", "todo"].map(count) as [number, number, number, number, number];
  if (Number.isNaN(pass)) return { ok: false, reason: `node --test exited ${exitCode} and printed no counts` };
  const reason = `${pass} passed, ${fail} failed, ${skipped} skipped, ${cancelled} cancelled, ${todo} todo, and node --test exited ${exitCode}`;
  if (exitCode !== 0 || pass === 0 || fail !== 0 || skipped !== 0 || cancelled !== 0 || todo !== 0) return { ok: false, reason };
  const pattern = new RegExp(names);
  for (const [, title] of tap.matchAll(/^ok \d+ - (.+)$/gm)) if (pattern.test(title!)) return { ok: true, reason };
  return { ok: false, reason: `no passing test matched ${names}: ${reason}` };
}

/** What the matrix does with one backend once its tools are in: the project it lays out, the units it checks and its real-tool tests. */
export interface Cell {
  useTools?(): void;
  /** What pdd-setup's layout step does: the commands it runs first, the files it writes (relative to the project), and the commands it runs then. */
  before?: readonly string[];
  files: Readonly<Record<string, string>>;
  after?: readonly string[];
  /** A unit the backend must prove, by its files. */
  proved: readonly string[];
  provedSays?: RegExp;
  /** A unit the backend must refute, by its files, and what its checker says of it. */
  refuted: { files: readonly string[]; says: RegExp; code?: number };
  /**
   * The backend's tests against the real tools, run by name, the variables that point them at what the install made, and
   * the folders of it they need first on PATH, since their own tools folder is a fresh temporary one.
   */
  realTests?: { file: string; names: string; env(): Record<string, string>; path?(env: NodeJS.ProcessEnv): string[] };
}

/** pdd-kit's tool env lines, which put the pinned Verus, the pinned lsc and the pdd-kit command on PATH, as a person's session loads them. */
const toolEnv = `eval "$('${process.execPath.replaceAll("\\", "/")}' '${join(root, "bin", "pdd-kit.mjs").replaceAll("\\", "/")}' tool env --shell sh)"`;

const leanHome = () => join(toolsHome(), "lean", leanToolchainPin.version);

const verusCrate = (claim: string, ensures: string) => [
  "use vstd::prelude::*;",
  "",
  "verus! {",
  "",
  `/// ${claim}`,
  "pub fn add_one(x: u8) -> (r: u8)",
  "    requires",
  "        x < 255,",
  "    ensures",
  `        ${ensures},`,
  "{",
  "    x + 1",
  "}",
  "",
  "} // verus!",
  "",
].join("\n");

const tlaCounter = (name: string, invariant: string, bound: number, says: string) => ({
  [`src/${name}.model/${name}.tla`]: [
    `---- MODULE ${name} ----`,
    `\\* A counter that climbs from 0 to 3 and stays there. ${says}`,
    "EXTENDS Naturals",
    "VARIABLE n",
    "Init == n = 0",
    "Next == \\/ n < 3 /\\ n' = n + 1",
    "        \\/ n = 3 /\\ UNCHANGED n",
    "Spec == Init /\\ [][Next]_n",
    `${invariant} == n <= ${bound}`,
    "====",
    "",
  ].join("\n"),
  [`src/${name}.model/${name}.cfg`]: `INIT Init\nNEXT Next\nINVARIANT ${invariant}\n`,
});

const clamp = (name: string, ensures: string) => [
  "//@ requires lo <= hi",
  `//@ ensures ${ensures}`,
  "//@ ensures \\result <= hi",
  `export function ${name}(x: number, lo: number, hi: number): number {`,
  "  let result = x;",
  "  if (result < lo) result = lo;",
  "  if (result > hi) result = hi;",
  "  return result;",
  "}",
  "",
].join("\n");
const clampProof = (base: string, name: string) => `import «${base}.def»\n\nset_option velvet.semantics.termination "total"\n\nprove_correct ${name} by\n  velvet_vcgen [${name}] with finish\n`;

const incC = (ensures: string) => `#include "pal.h"\n#include <stdint.h>\n\nint32_t inc(int32_t x) _requires(x < 100) _ensures(${ensures}) { return x + 1; }\n`;
const incCs = (ensures: string) => `using PalLang;\n\npublic static class Counter\n{\n    [Requires("x < 100")]\n    [Ensures("${ensures}")]\n    public static int Inc(int x) => x + 1;\n}\n`;
const goMidpoint = (pkg: string, expr: string) => [
  `package ${pkg}`,
  "",
  "//@ requires 0 <= lo && lo <= hi",
  "//@ ensures lo <= res && res <= hi",
  "func Midpoint(lo, hi int) (res int) {",
  `\treturn ${expr}`,
  "}",
  "",
].join("\n");

const fstarInc = (module: string, ensures: string) => `module ${module}\nmodule U32 = FStar.UInt32\n\nlet inc (x: U32.t{U32.v x < 100}) : r:U32.t{${ensures}} = U32.add x 1ul\n`;

/** One cell for each backend in the registry: a backend without one fails the matrix until it has one. */
export const cells: Readonly<Record<string, Cell>> = {
  verus: {
    useTools: () => useVerus(dirname(bundledVerus(join(toolsHome(), verusTool.tool, verusTool.version)))),
    // cargo verus new makes each crate a git repository of its own, which git add can't stage in the project's.
    before: [`${toolEnv} && cargo verus new --lib proved && cargo verus new --lib refuted && rm -rf proved/.git refuted/.git`],
    files: {
      "proved/src/lib.rs": verusCrate("One more than `x`, which is below the largest u8.", "r == x + 1"),
      "refuted/src/lib.rs": verusCrate("Claims two more than `x`, which is below the largest u8.", "r == x + 2"),
    },
    proved: ["proved/src/lib.rs"],
    refuted: { files: ["refuted/src/lib.rs"], says: /error: postcondition not satisfied/ },
  },
  lemmascript: {
    files: {
      "lean-toolchain": `${lscPin.lean}\n`,
      "package.json": "{ \"name\": \"install-matrix\", \"private\": true }\n",
      "lakefile.lean": [
        "import Lake", "open Lake DSL", "",
        "require LemmaScript from \".pdd-kit/vendor/LemmaScript\"", "",
        "package «install-matrix» where", "  packagesDir := \".pdd-kit/vendor/LemmaScript/.lake/packages\"", "",
        // The ready check builds the default target, so the refuted unit is in a library of its own that only its check builds.
        "@[default_target]", "lean_lib Proved where", "  srcDir := \"src\"", "  roots := #[`«pddclamp.def», `«pddclamp.proof»]", "",
        "lean_lib Refuted where", "  srcDir := \"src\"", "  roots := #[`«pddwrong.def», `«pddwrong.proof»]", "",
      ].join("\n"),
      "src/pddclamp.ts": clamp("clamp", "\\result >= lo"),
      "src/pddclamp.proof.lean": clampProof("pddclamp", "clamp"),
      "src/pddwrong.ts": clamp("wrong", "\\result > hi"),
      "src/pddwrong.proof.lean": clampProof("pddwrong", "wrong"),
    },
    // lsc as an agent's session runs it: pdd-kit tool env puts the pinned one in pdd-kit's tools folder on PATH.
    after: ["pdd-kit tool lemmascript install", `${toolEnv} && lsc gen --backend=lean src/pddclamp.ts`],
    proved: ["src/pddclamp.ts"],
    refuted: { files: ["src/pddwrong.ts"], says: /error: src\/pddwrong\.proof\.lean:\d+:\d+: `finish` failed/ },
    realTests: {
      file: "packages/core/test/lemmascript-backend.test.ts",
      names: "^real LemmaScript: ",
      path: () => [join(toolsHome(), "lemmascript", lscPin.version, "node_modules", ".bin"), join(leanHome(), "toolchains", elanToolchainFolder(lscPin.lean), "bin")],
      env: () => ({
        PDD_KIT_REAL_LEMMASCRIPT: "1", PDD_KIT_LEMMASCRIPT_CHECKOUT: join(toolsHome(), "lemmascript-lake", lscPin.commit, "LemmaScript"),
        ELAN_HOME: leanHome(), ELAN_TOOLCHAIN: lscPin.lean,
      }),
    },
  },
  "pulse-c": {
    files: { "src/inc.c": incC("return == x + 1"), "src/wrong.c": incC("return == x + 2") },
    proved: ["src/inc.c"],
    refuted: { files: ["src/wrong.c"], says: /Failed to prove/ },
    realTests: {
      file: "packages/core/test/pulse-c-backend.test.ts",
      names: process.platform === "linux" ? "^real PAL and F\\*: " : "^real PAL and F\\*: setup",
      env: () => ({ PDD_KIT_REAL_PAL: "1" }),
    },
  },
  "pulse-csharp": {
    files: { "src/Good.cs": incCs("Result == x + 1"), "src/Wrong.cs": incCs("Result == x + 2") },
    proved: ["src/Good.cs"],
    refuted: { files: ["src/Wrong.cs"], says: /Failed to prove/ },
    realTests: {
      file: "packages/core/test/pulse-csharp-backend.test.ts",
      names: "^real palcs",
      env: () => ({ PDD_KIT_REAL_PALCS: "1", PDD_KIT_PALCS_HOME: join(toolsHome(), palcsPin.tool, palcsPin.version) }),
      // The pinned .NET SDK the install put in the tools folder, which pdd-kit's own .NET projects build with.
      path: env => [dotnetSdkHome(env)],
    },
  },
  gobra: {
    files: {
      "go.mod": "module example.com/installmatrix\n\ngo 1.24\n",
      "safe/safe.go": goMidpoint("safe", "lo + (hi-lo)/2"),
      "bad/bad.go": goMidpoint("bad", "(lo + hi) / 2"),
    },
    proved: ["safe/safe.go"],
    provedSays: /Gobra found 0 errors\./,
    refuted: { files: ["bad/bad.go"], code: 1, says: /Expression \(lo \+ hi\) \/ 2 might cause integer overflow\..*Gobra found 1 error\./s },
    realTests: {
      file: "packages/core/test/gobra-backend.test.ts",
      names: "^real Gobra: ",
      env: () => ({ PDD_KIT_REAL_GOBRA: "1" }),
    },
  },
  "fstar-fsharp": {
    files: { "src/Inc/Inc.fst": fstarInc("Inc", "U32.v r == U32.v x + 1"), "src/Wrong/Wrong.fst": fstarInc("Wrong", "U32.v r == U32.v x + 2") },
    proved: ["src/Inc/Inc.fst"],
    refuted: { files: ["src/Wrong/Wrong.fst"], says: /Subtyping check failed.*Failed to prove/s },
    realTests: {
      file: "packages/core/test/fstar-fsharp-backend.test.ts",
      names: "^real F\\* and Custard: ",
      env: () => ({ PDD_KIT_REAL_FSTAR_FSHARP: "1" }),
      path: env => [dotnetSdkHome(env)],
    },
  },
  tla: {
    files: {
      ...tlaCounter("Counter", "AtMostThree", 3, "Its invariant holds in every state."),
      ...tlaCounter("Overflow", "AtMostTwo", 2, "Its invariant claims it never passes 2, which the state n = 3 refutes."),
    },
    proved: ["src/Counter.model/Counter.tla"],
    refuted: { files: ["src/Overflow.model/Overflow.tla"], says: /Error: Invariant AtMostTwo is violated\./ },
  },
};

/** The cell's layout, as one function of the install's runner: its commands and files, all staged so git ls-files lists them. */
const layOutFor = (cell: Cell, project: string) => async (run: (line: string) => Promise<Ran>) => {
  cell.useTools?.();
  const each = async (lines: readonly string[]) => {
    for (const line of lines) {
      const ran = await run(line);
      if (ran.code !== 0) throw new Error(`\`${line}\` exited ${ran.code}: ${lastLine(ran.out)}`);
    }
  };
  await each(cell.before ?? []);
  for (const [file, text] of Object.entries(cell.files)) {
    await mkdir(dirname(join(project, file)), { recursive: true });
    await writeFile(join(project, file), text);
  }
  await each([...cell.after ?? [], "git add -A -- . ':(exclude).pdd-kit' ':(exclude).install-matrix.json'"]);
};

export function checkResult(cell: Cell, phase: "prove" | "refute", ran: Ran): { ok: boolean; reason: string } {
  const code = phase === "prove" ? 0 : cell.refuted.code;
  const says = phase === "prove" ? cell.provedSays : cell.refuted.says;
  const reason = `exited ${ran.code}`;
  if (code === undefined ? ran.code === 0 : ran.code !== code) {
    return { ok: false, reason: `${reason} (expected ${code ?? "nonzero"}): ${lastLine(ran.out)}` };
  }
  if (!says) return { ok: true, reason };
  const ok = says.test(ran.out);
  return { ok, reason: `${reason}, ${ok ? "saying" : "not saying"} ${says}` };
}

const stateFile = (project: string) => join(project, ".install-matrix.json");

async function summary(line: string) {
  console.log(line);
  if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, `${line}\n\n`);
}

async function main(args: readonly string[]): Promise<number> {
  const [phase, id] = args;
  if (phase === "backends") {
    console.log(JSON.stringify(registry.map(backend => backend.id)));
    return 0;
  }
  const at = args.indexOf("--project");
  const backend = registry.find(entry => entry.id === id);
  if ((phase !== "install" && phase !== "prove" && phase !== "refute" && phase !== "real-tests") || backend === undefined || at < 0 || args[at + 1] === undefined) {
    console.error(`Usage: node scripts/install-matrix.ts backends | install|prove|refute|real-tests <${registry.map(entry => entry.id).join("|")}> --project <dir>`);
    return 2;
  }
  const cell = cells[backend.id];
  if (cell === undefined) {
    console.error(`::error::The install matrix has no cell for the backend ${backend.id}: add one to cells in scripts/install-matrix.ts`);
    return 1;
  }
  onPath(pddKitBinDirectory);
  const project = resolve(args[at + 1]!);
  const where = `${backend.id} (${process.env.INSTALL_MATRIX_PLATFORM ?? `${process.platform}-${process.arch}`})`;

  if (phase === "install") {
    await mkdir(project, { recursive: true });
    const init = await sh("git init -q", project, process.env);
    if (init.code !== 0) throw new Error(`git init exited ${init.code} in ${printedPath(project)}`);
    const outcome = await install(backend, project, layOutFor(cell, project));
    await writeFile(stateFile(project), `${JSON.stringify(outcome, null, 2)}\n`);
    await summary(`**${where}** install: ${outcome.state.toUpperCase()}: ${outcome.reason}`);
    if (outcome.state === "refused") console.log(`::notice title=${where}::refused: ${outcome.reason}`);
    if (outcome.state === "failed") console.log(`::error title=${where}::${outcome.reason}`);
    return outcome.state === "failed" ? 1 : 0;
  }

  const installed = JSON.parse(await readFile(stateFile(project), "utf8").catch(() => "null")) as Outcome | null;
  if (installed?.state === "refused") {
    await summary(`**${where}** ${phase}: nothing to run, since the install refused this machine: ${installed.reason}`);
    return 0;
  }
  if (installed?.state !== "ready") {
    console.error(`::error title=${where}::${phase} needs a ready install, and ${installed === null ? "no install ran" : `the install ${installed.state}: ${installed.reason}`}`);
    return 1;
  }
  cell.useTools?.();
  const env = withPath(backend.id === "gobra" ? { ...process.env, ATOMIC_OFFLINE: "1" } : process.env, installed.path);

  if (phase === "real-tests") {
    if (cell.realTests === undefined) {
      await summary(`**${where}** real-tests: the backend has no tests against the real tools`);
      return 0;
    }
    const { file, names, env: vars, path } = cell.realTests;
    if (backend.id === "pulse-csharp") await pinnedToolHome(sourceCheckout(palcsSource), new AbortController().signal);
    // No --test-force-exit: it ends the file's process before the tests that its top-level awaits register, and
    // node --test then counts the file as one passing test.
    const command = shellLine({ argv: [process.execPath.replaceAll("\\", "/"), "--test", "--test-reporter=tap", `--test-name-pattern=${names}`, file] });
    const ran = await sh(command, root, { ...withPath(env, path?.(env) ?? []), ...vars() });
    const result = tapResult(ran.out, ran.code, names);
    await summary(`**${where}** real-tests: ${result.ok ? "PASSED" : "FAILED"}: ${result.reason}`);
    if (!result.ok) console.log(`::error title=${where}::the real-tool tests didn't all run and pass: ${result.reason}`);
    return result.ok ? 0 : 1;
  }

  process.chdir(project);
  const files = phase === "prove" ? cell.proved : cell.refuted.files;
  const ran = await sh(`${toolEnv} && ${shellLine(checkCommand(backend, files))}`, project, env);
  const result = checkResult(cell, phase, ran);
  const what = `the check of ${files.map(printedPath).join(", ")} ${result.reason}`;
  await summary(`**${where}** ${phase}: ${result.ok ? "PASSED" : "FAILED"}: ${what}`);
  if (!result.ok) console.log(`::error title=${where}::${phase}: ${what}`);
  return result.ok ? 0 : 1;
}

if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = await main(process.argv.slice(2));

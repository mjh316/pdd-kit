import { pinnedTools, temporary, withVariables } from "./support/hermetic.ts";
import "./support/setup.ts";
import { verifierPins } from "../src/backends/verifier-pins.ts";
import { personalHomes } from "./support/setup.ts";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { execFile, execFileSync, spawnSync } from "node:child_process";
import { existsSync, readFileSync, realpathSync, rmSync, symlinkSync } from "node:fs";
import { chmod, cp, mkdir, readdir, readFile, realpath, rename, rm, symlink, writeFile } from "node:fs/promises";
import { delimiter, dirname, join, relative, resolve, sep } from "node:path";
import { test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { promisify } from "node:util";

import { closureProblems, externContracts } from "../src/backends/lemmascript/closures.ts";
import { lines, refused, accepted, spotFile, leadingVerify, verifiedCallback, recordProbe, routesProbe, moduleStateRefused, moduleStateAccepted, helperRepository, importsAllowed, importsRefused, contracted, externMember, externNamed, externStray, scopeAccepted, scopeRefused, spotFlagged } from "./support/closures-corpus.ts";
import { resolveImport, tsconfigAliases } from "../src/backends/lemmascript/imports.ts";
import { defaultProblems } from "../src/backends/lemmascript/defaults.ts";
import { pinnedToolHome, ToolInstallStop } from "../src/backends/install.ts";
import { pinnedLeanLines } from "../src/backends/lean-kit/lean-shell.ts";
import { absolutePathLines } from "../src/backends/path-program.ts";
import { posixSh, shProgram } from "../src/backends/sh.ts";
import { runProcess } from "../src/workflows/lib/processes.ts";
import { lemmascriptCheckoutLines } from "../src/backends/lemmascript/checkout.ts";
import { lakePackageFunction, leanBaseFunctions, lemmascript, lemmascriptBootstrap } from "../src/backends/lemmascript/index.ts";
import { leanBase, leanFile, leanModule } from "../src/backends/lemmascript/lean-modules.ts";
import { generateLean, lscInstallCommand, lscInstallLines, lscPin, lscTool, pinnedLscLines, runLsc } from "../src/backends/lemmascript/lsc.ts";
import { lscLockFile, lscLockScript } from "../src/backends/lemmascript/lsc-lock.ts";
import { lscLock } from "../src/backends/lemmascript/pins.ts";
import { lemmascriptToolSource } from "../src/backends/lemmascript/sources.ts";
import { configureLemmaScriptPackages } from "../src/backends/lemmascript/verifiers.ts";
import { tsMarkers } from "../src/backends/lemmascript/markers.ts";
import { attemptsBlock, attemptTactic, lakePackage, lemmascriptTrust } from "../src/backends/lemmascript/trust.ts";
import { leanAuditProgram } from "../src/backends/lean-kit/audit.ts";
import { repositoryRoot } from "../src/plans/plan-tests.ts";
import { lscHome, lscLockLimit, lscPackage } from "../src/backends/lemmascript/lsc-package.ts";
import { clauseProblems, codeProblems, leanProblems, pureBuiltins, type AllowedRead } from "../src/backends/lemmascript/union-fields.mjs";
import { unionFieldProblems } from "../src/backends/lemmascript/union-fields.ts";
import { changeProblems } from "../src/backends/lemmascript/mutations.ts";
import { leanMarkers } from "../src/backends/lean-kit/markers.ts";
import { missingSkills, registryProblems } from "../src/backends/registry-rules.ts";
import { registry } from "../src/backends/registry.ts";
import { resolveBackend } from "../src/backends/resolve.ts";
import { runTool } from "../src/backends/tool-cli.ts";
import type { Command, ProofBackend, Unit } from "../src/backends/types.ts";
import { calls, clampDefinition, clampReport, clampSource, fakeElanHome, fakeLscPackage, fakeTools, inProject, lemmascriptProject, type FakeUnit } from "./support/lemmascript-project.ts";
import { unitSource } from "../src/backends/layout.ts";
import { pddKitShim } from "./support/pdd-kit-shim.ts";
import { writeTrustGate } from "../src/backends/trust-kit/file.ts";
import { needsNativeAddon } from "./support/native-addon.ts";
import { repoRoot, skillsRoot } from "./support/repo.ts";
import { execProgram, execProgramSync, programAt, resolveProgram, spawnProgramSync, thisNode, type ResolvedProgram } from "../src/program-launch.ts";

const signal = () => AbortSignal.timeout(900_000);
const execFileAsync = promisify(execFile);
const ls: ProofBackend = lemmascript;
const skipWithoutShell = process.platform === "win32" ? "the fake lsc and lake are shell scripts" : false;
const unit = (overrides: Partial<Unit> = {}): Unit => ({ name: "Clamp", language: "typescript", source: "src/clamp.ts::clamp", files: ["src/clamp.ts"], ...overrides });
const noClauses = { functions: [{ name: "f", line: 1, params: [], returnType: "number", requires: [], ensures: [], contract: [] }], externs: [] };
const withTools = async (run: () => Promise<void>) => {
    const restore = await fakeTools();
    try {
        await run();
    } finally {
        restore();
    }
};

test("LemmaScript is registered and the default for TypeScript, and the registry passes its rules with every skill on disk", async () => {
    assert.deepEqual(registry.map(backend => backend.id), ["verus", "lemmascript", "pulse-c", "pulse-csharp", "gobra", "fstar-fsharp", "tla"]);
    assert.deepEqual(registryProblems(registry), []);
    assert.deepEqual(await missingSkills(registry, skillsRoot), []);
    assert.deepEqual(registry.filter(backend => backend.languages.includes("javascript")).map(backend => backend.id), ["lemmascript"], "TypeScript normalizes to the javascript key");
    assert.equal(ls.skills[0], "lemmascript-typescript");
});

test("a TypeScript unit lsc takes resolves in place; JavaScript, an lsc refusal, an lsc warning, a non-literal default and module-scope state fall back with the reason", { skip: skipWithoutShell || needsNativeAddon }, async () => {
    const cwd = await lemmascriptProject({
        files: {
            "src/plain.js": "export function f(x) { return x; }\n",
            "src/wait.ts": "export async function wait(x: number): Promise<number> {\n  return await Promise.resolve(x);\n}\n",
            "src/refs.ts": "export function same(x: number): boolean {\n  const a = [x];\n  const b = [x];\n  return a === b;\n}\n",
            "src/size.ts": "export function size(a: number[], n: number = a.push(9)): number {\n  return a.length;\n}\n",
            "src/record.ts": ["const log: number[] = [];", "//@ ensures \\result === 0", "export function record(n: number): number { log.push(n); return log.length - 1; }", ""].join("\n"),
            "src/routes.ts": ["const prepared = new Map<string, string>();", "export function prepare(txId: string): string { prepared.set(txId, \"prepared\"); return \"yes\"; }", ""].join("\n"),
        },
        units: {
            "src/clamp.ts": { report: clampReport, gen: { "src/clamp.def.lean": clampDefinition } },
            "src/wait.ts": { report: noClauses, refuse: "Unsupported expression: await Promise.resolve(x)" },
            "src/refs.ts": { report: noClauses, gen: { "src/refs.def.lean": "x\n" }, warn: { gen: "=== on arrays compares structurally here and by reference in JavaScript" } },
            "src/size.ts": { report: { functions: [{ name: "size", line: 1, params: [], returnType: "number", requires: [], ensures: [], contract: [], tsParams: [{ kind: "name", binds: ["a"] }, { kind: "name", binds: ["n"], defaults: { n: "a.push(9)" } }] }], externs: [] } },
        },
    });
    try {
        await withTools(() => inProject(cwd, async () => {
            const resolved = await resolveBackend(unit(), {}, undefined, signal());
            assert.deepEqual(resolved, { unit: "Clamp", backend: "lemmascript", relation: "in-place", chosenBy: "language-default", why: "lemmascript is the default backend for javascript." });
            const support = await lemmascript.supports(unit(), signal());
            assert.ok(support.ok && support.relation.kind === "in-place");
            assert.deepEqual(support.relation.erasure.argv, ["tsc", "--noEmit", "src/clamp.ts"], "the stock TypeScript build ignores the //@ comments");

            const reasons = async (file: string, name: string) => {
                const result = await lemmascript.supports(unit({ name, source: `${file}::${name}`, files: [file] }), signal());
                assert.ok(!result.ok && result.fallback === undefined, file);
                return result.reasons.join("\n");
            };
            assert.match(await reasons("src/plain.js", "f"), /src\/plain\.js is JavaScript, and LemmaScript reads TypeScript only/);
            assert.equal(await reasons("Makefile", "build"), "Makefile is a file with no extension, and LemmaScript reads TypeScript only");
            assert.match(await reasons("src/wait.ts", "wait"), /lsc gen --backend=lean refuses src\/wait\.ts: Unsupported expression: await Promise\.resolve\(x\)/);
            assert.match(await reasons("src/refs.ts", "same"), /lsc gen --backend=lean warns about src\/refs\.ts: === on arrays compares structurally here and by reference in JavaScript/);
            assert.match(await reasons("src/size.ts", "size"), /src\/size\.ts line 1: size's parameter n defaults to `a\.push\(9\)`.*lsc drops it/);
            assert.match(await reasons("src/record.ts", "record"), /src\/record\.ts line 3: `record` mentions `log`, a module-scope `const` declared on line 1.*lsc models module-scope state as fixed/);
            const machine = await resolveBackend(unit({ name: "routes", source: "src/routes.ts::prepare", files: ["src/routes.ts"], subject: "state-machine" }), {}, undefined, signal());
            assert.deepEqual([machine.backend, "chosenBy" in machine && machine.chosenBy], ["tla", "fallback"], "a state machine LemmaScript refuses goes to the model its subject names");
            assert.match(machine.why, /lemmascript refused it: src\/routes\.ts line 2: `prepare` mentions `prepared`.*It goes to tla, the model its subject names\./);
        }));
    } finally { await rm(cwd, { recursive: true, force: true }); }
});

/** The TypeScript compiler API and ts-morph the pinned lsc carries, where pdd-kit installed it, or why the tests that need them skip. */
const lscMorph = (() => {
    try {
        const { entry, morph } = lscPackage(lscPin.version, join(pinnedTools, "lemmascript", lscPin.version));
        return createRequire(entry)(morph) as { Project: new (options: object) => { createSourceFile(name: string, text: string): unknown; getProgram(): { compilerObject: { getSourceFile(name: string): unknown } } }; ts: unknown };
    } catch {
        return undefined;
    }
})();
const needsLsc = lscMorph === undefined ? `the pinned lsc ${lscPin.version} isn't installed in ${pinnedTools}, so the TypeScript compiler it carries isn't there` : false;
/** The pinned lsc's builtins table, as union-fields.mjs reads it: the ids it lowers to a pure expression that keeps no reference, and every id. */
const lscTables = (() => {
    if (lscMorph === undefined) return { pure: [] as string[], builtins: [] as string[] };
    const { entry, dist } = lscPackage(lscPin.version, join(pinnedTools, "lemmascript", lscPin.version));
    const { BUILTINS } = createRequire(entry)(join(dist, "builtins.js")) as { BUILTINS: Record<string, unknown> };
    return { pure: pureBuiltins(BUILTINS), builtins: Object.keys(BUILTINS) };
})();

/** The union reads and bindings `codeProblems` refuses in `text`, as `line function rule`. */
const codeRefusals = (text: string) => {
    const project = new lscMorph!.Project({ useInMemoryFileSystem: true, compilerOptions: { strict: true, target: 99 } });
    project.createSourceFile("/unit.ts", text);
    const program = project.getProgram().compilerObject;
    return codeProblems(lscMorph!.ts, program, program.getSourceFile("/unit.ts"), codeDecls, [], lscTables).map(problem => `${problem.line} ${problem.function} ${problem.rule}${problem.name ? ` ${problem.name}` : ""}${problem.field ? `.${problem.field}` : ""}`);
};
/** The reads `codeProblems` allows in `text`, as `function receiver union.field variant`. */
const codeAllowed = (text: string) => {
    const project = new lscMorph!.Project({ useInMemoryFileSystem: true, compilerOptions: { strict: true, target: 99 } });
    project.createSourceFile("/unit.ts", text);
    const program = project.getProgram().compilerObject;
    const allowed: AllowedRead[] = [];
    codeProblems(lscMorph!.ts, program, program.getSourceFile("/unit.ts"), codeDecls, allowed, lscTables);
    return allowed.map(read => `${read.function} ${read.receiver} ${read.union}.${read.field} ${read.variant}`);
};
/**
 * The Typed IR declarations lsc reports for the corpus's unions: their discriminants and variants' tags. Numbered, with
 * a numeric tag, has none, as lsc declares none. Lookalike has none of its own, though Shape's tags are its tags; Doubled
 * has two, so neither settles its discriminant.
 */
const codeDecls = [
    { name: "Shape", kind: "discriminated-union", discriminant: "kind", variants: [{ name: "circle", fields: [] }, { name: "square", fields: [] }] },
    { name: "Flagged", kind: "discriminated-union", discriminant: "kind", variants: [{ name: "a", fields: [] }, { name: "b", fields: [] }] },
    { name: "Twice", kind: "discriminated-union", discriminant: "kind", variants: [{ name: "a", fields: [] }, { name: "b", fields: [] }] },
    { name: "Doubled", kind: "discriminated-union", discriminant: "kind", variants: [{ name: "a", fields: [] }, { name: "b", fields: [] }] },
    { name: "Doubled", kind: "discriminated-union", discriminant: "kind", variants: [{ name: "a", fields: [] }, { name: "b", fields: [] }] },
    { name: "Machine", kind: "discriminated-union", discriminant: "kind", variants: [{ name: "on", fields: [] }, { name: "off", fields: [] }] },
    { name: "Tagged", kind: "discriminated-union", discriminant: "tag", variants: [{ name: "a", fields: [] }, { name: "b", fields: [] }] },
];
const shapeType = ["export type Shape =", "  | { kind: \"circle\"; name: string; r: number }", "  | { kind: \"square\"; name: string; side: number };", ""];

test("a union field is read only from a parameter or const bound once, in the true branch of a test of that name's tag: every other read or binding is named with its line and rule", { skip: needsLsc }, () => {
    assert.deepEqual(codeRefusals(lines(...shapeType,
        "export function label(s: Shape): string {", "  return s.name;", "}",
        "export function shadowConst(s: Shape, other: Shape): string {", "  if (s.kind === \"square\") {", "    const s = other;", "    return s.name;", "  }", "  return \"\";", "}",
        "export function shadowLambda(s: Shape, xs: Shape[]): boolean {", "  return s.kind === \"square\" && xs.every(s => s.name === \"\");", "}",
        "export function reassigned(s: Shape, other: Shape): string {", "  if (s.kind === \"square\") {", "    s = other;", "    return s.name;", "  }", "  return \"\";", "}",
        "export function forOf(s: Shape, xs: Shape[]): string {", "  if (s.kind !== \"square\") return \"\";", "  let out = \"\";", "  for (const s of xs) {", "    out = s.name;", "  }", "  return out;", "}",
        "export function destructuredParam({ name }: Shape): string {", "  return name;", "}",
        "export function destructured(s: Shape): string {", "  if (s.kind !== \"square\") return \"\";", "  const { name } = s;", "  return name;", "}",
        "export function aliased(s: Shape): string {", "  const t = s;", "  return t.kind === \"square\" ? t.name : \"\";", "}",
        "export function letBound(x: Shape): string {", "  let s = x;", "  return s.kind === \"square\" ? s.name : \"\";", "}",
        "export function computed(s: Shape, key: \"name\"): string {", "  return s.kind === \"square\" ? s[key] : \"\";", "}",
        "export function through(b: { s: Shape }): string {", "  return b.s.kind === \"square\" ? b.s.name : \"\";", "}",
        "export function twoTags(s: Shape): string {", "  if (s.kind === \"square\" || s.kind === \"circle\") return s.name;", "  return \"\";", "}",
        "export function fallsIn(s: Shape): string {", "  switch (s.kind) {", "    case \"circle\":", "    case \"square\": return s.name;", "  }", "}",
        "export function inClosure(s: Shape, xs: number[]): string[] {", "  if (s.kind !== \"square\") return [];", "  return xs.map(n => s.name);", "}",
        "export function loose(s: Shape): string {", "  return s.kind == \"square\" ? s.name : \"\";", "}",
        "export function retagged(s: Shape): string {", "  if (s.kind === \"square\") {", "    s.kind = \"circle\";", "    return s.name;", "  }", "  return \"\";", "}",
        "export function written(s: Shape): string {", "  if (s.kind !== \"square\") return \"\";", "  s.name = \"x\";", "  return s.name;", "}",
        "export type Flagged = { kind: \"a\"; flag: true; x: number } | { kind: \"b\"; flag: true; y: number };",
        "export function sameFlag(f: Flagged): number {", "  return f.flag === true ? (f as { x: number }).x : 0;", "}",
        "export function noTag(s: Shape): string {", "  return s.kind === \"triangle\" as string ? s.name : \"\";", "}",
        "export function elseNarrowed(s: Shape): string {", "  if (s.kind !== \"square\") return \"\";", "  else return s.name;", "}",
        "export function ored(s: Shape): boolean {", "  return s.kind !== \"square\" || s.name === \"\";", "}",
        "export function notTernary(s: Shape): string {", "  return s.kind !== \"square\" ? \"\" : s.name;", "}",
        "export function reversed(s: Shape): string {", "  if (\"square\" === s.kind) return s.name;", "  return \"\";", "}",
        "export function reversedEarly(s: Shape): string {", "  if (\"square\" !== s.kind) return \"\";", "  return s.name;", "}",
        "export function looseEarly(s: Shape): string {", "  if (s.kind != \"square\") return \"\";", "  return s.name;", "}",
        "export type Numbered = { tag: 1; a: number; x: number } | { tag: 2; a: number; y: number };",
        "export function numbered(n: Numbered): number {", "  return n.tag === 1 ? n.a : 0;", "}",
        "export function notCarried(s: Shape): number {", "  if (s.kind === \"square\") return (s as unknown as { r: number }).r;", "  return 0;", "}",
        "export type Twice = { kind: \"a\"; type: \"x\"; n: number } | { kind: \"b\"; type: \"y\"; n: number };",
        "export function otherTag(t: Twice): number {", "  return t.type === \"x\" ? t.n : 0;", "}",
        "export type Lookalike = { kind: \"circle\"; name: string; r: number } | { kind: \"square\"; name: string; side: number };",
        "export function lookalike(l: Lookalike): string {", "  return l.kind === \"square\" ? l.name : \"\";", "}",
        "export type Doubled = { kind: \"a\"; v: number } | { kind: \"b\"; v: number };",
        "export function doubled(d: Doubled): number {", "  return d.kind === \"a\" ? d.v : 0;", "}",
    )).sort(), [
        "6 label unnarrowed s.name",
        "8 shadowConst shadowed s",
        "10 shadowConst shadowed s",
        "10 shadowConst aliased other",
        "11 shadowConst unnarrowed s.name",
        "15 shadowLambda shadowed s",
        "16 shadowLambda shadowed s",
        "16 shadowLambda unnarrowed s.name",
        "20 reassigned reassigned s",
        "21 reassigned after-call s.name",
        "20 reassigned aliased other",
        "25 forOf shadowed s",
        "28 forOf loop-variable s",
        "28 forOf shadowed s",
        "29 forOf after-call s.name",
        "33 destructuredParam destructured-parameter",
        "38 destructured destructured",
        "38 destructured aliased s",
        "42 aliased aliased s",
        "46 letBound not-const s",
        "46 letBound aliased x",
        "47 letBound after-call s.kind",
        "47 letBound after-call s.name",
        "50 computed computed s",
        "53 through through-expression.name",
        "56 twoTags unnarrowed s.name",
        "62 fallsIn unnarrowed s.name",
        "67 inClosure after-call s.name",
        "70 loose unnarrowed s.name",
        "74 retagged mutated s",
        "75 retagged after-call s.name",
        "81 written mutated s",
        "82 written after-call s.name",
        "86 sameFlag unnarrowed f.flag",
        "86 sameFlag unnarrowed f.x",
        "89 noTag unnarrowed s.name",
        "93 elseNarrowed unnarrowed s.name",
        "96 ored unnarrowed s.name",
        "99 notTernary unnarrowed s.name",
        "102 reversed unnarrowed s.name",
        "107 reversedEarly unnarrowed s.name",
        "111 looseEarly unnarrowed s.name",
        "115 numbered unnarrowed n.tag",
        "115 numbered unnarrowed n.a",
        "118 notCarried unnarrowed s.r",
        "123 otherTag unnarrowed t.type",
        "123 otherTag unnarrowed t.n",
        "127 lookalike unnarrowed l.kind",
        "127 lookalike unnarrowed l.name",
        "131 doubled unnarrowed d.kind",
        "131 doubled unnarrowed d.v",
    ].sort());
    assert.deepEqual(codeRefusals(lines(...shapeType,
        "export function ifNarrowed(s: Shape): string {", "  if (s.kind === \"square\") return s.name;", "  return \"\";", "}",
        "export function earlyReturn(s: Shape): string {", "  if (s.kind !== \"square\") return \"\";", "  const n = s.name;", "  return n;", "}",
        "export function switched(s: Shape): string {", "  switch (s.kind) {", "    case \"square\": return s.name;", "    case \"circle\": return s.name;", "  }", "}",
        "export function anded(s: Shape): boolean {", "  return s.kind === \"square\" && s.name === \"\";", "}",
        "export function ternary(s: Shape): string {", "  return s.kind === \"circle\" ? s.name : \"\";", "}",
        "export function tag(s: Shape): string {", "  return s.kind;", "}",
        "export function passed(s: Shape): string {", "  return tag(s);", "}",
        "export function local(box: { shape: Shape }): string {", "  const t: Shape = box.shape;", "  return t.kind === \"square\" ? t.name : \"\";", "}",
    )), [], "a read narrowed on its own name, a tag read and a union passed whole are allowed");
    assert.deepEqual(codeAllowed(lines(...shapeType,
        "export function ifNarrowed(s: Shape): string {", "  if (s.kind === \"square\") return s.name;", "  return \"\";", "}",
        "export function mapped(xs: Shape[]): string[] {", "  return xs.map(x => x.kind === \"circle\" ? x.name : \"\");", "}",
    )), [
        "ifNarrowed s Shape.name square",
        "mapped x Shape.name circle",
    ], "each allowed read names its outermost function, the name it reads through, lsc's declaration of the union and the variant its test picks, so lsc's Lean can be tied to it");
});

test("a union read is admitted only when every node that can run between its binding and it, in execution order, is on the allow-list of forms that can't write; any other node is named", { skip: needsLsc }, () => {
    assert.ok(lscTables.pure.includes("array.includes") && lscTables.pure.includes("map.has") && lscTables.pure.includes("set.has"), "a membership test keeps no reference to what it is handed");
    assert.ok(!lscTables.pure.includes("array.push") && !lscTables.pure.includes("array.concat") && !lscTables.pure.includes("array.with"), "push changes its array, and concat and with return one holding what they are handed");
    const corpus = lines(...shapeType,
        "export type Machine = { kind: \"on\"; stop: () => number; n: number } | { kind: \"off\"; n: number };",
        "export function area(s: Shape): number {", "  return 0;", "}",
        "export function touch(): number {", "  return 0;", "}",
        "export function before(s: Shape): string {", "  const a = area(s);", "  if (s.kind === \"square\") return s.name + a;", "  return \"\";", "}",
        "export function between(s: Shape): string {", "  if (s.kind === \"square\") {", "    const a = area(s);", "    return s.name;", "  }", "  return \"\";", "}",
        "export function aliased(a: Shape, b: Shape): string {", "  if (a.kind === \"square\") {", "    const n = area(b);", "    return a.name;", "  }", "  return \"\";", "}",
        "export function pathed(o: { u: Shape }): string {", "  if (o.u.kind === \"square\") {", "    const n = touch();", "    return o.u.kind;", "  }", "  return \"\";", "}",
        "export function logged(s: Shape, log: { write(m: string): number }): string {", "  if (s.kind === \"square\") {", "    const n = log.write(\"x\");", "    return s.name;", "  }", "  return \"\";", "}",
        "export function backEdge(s: Shape, n: number): number {", "  while (n > 0) {", "    if (s.kind === \"square\") return s.side;", "    const k = touch();", "  }", "  return 0;", "}",
        "export function conditioned(s: Shape): number {", "  while (touch() > 0) {", "    if (s.kind === \"square\") return s.side;", "  }", "  return 0;", "}",
        "export function loopInit(s: Shape, n: number): number {", "  for (const k = touch(); n > 0; ) {", "    if (s.kind === \"square\") return s.side;", "  }", "  return 0;", "}",
        "export function loopUpdate(s: Shape, n: number): number {", "  for (; n > 0; touch()) {", "    if (s.kind === \"square\") return s.side;", "  }", "  return 0;", "}",
        "export function closure(s: Shape): string {", "  const f = (): number => area(s);", "  if (s.kind === \"square\") {", "    const a = f();", "    return s.name;", "  }", "  return \"\";", "}",
        "export function pushed(s: Shape, xs: Shape[]): string {", "  xs.push(s);", "  if (s.kind === \"square\") return s.name;", "  return \"\";", "}",
        "export function constructed(s: Shape, Box: new (value: Shape) => object): string {", "  const b = new Box(s);", "  if (s.kind === \"square\") return s.name;", "  return \"\";", "}",
        "export function method(m: Machine): number {", "  if (m.kind === \"on\") {", "    const x = m.stop();", "    return m.n;", "  }", "  return 0;", "}",
        "export function ran(s: Shape, run: (f: () => string) => string): string {", "  return run(() => s.kind === \"square\" ? s.name : \"\");", "}",
        "export function recordWrite(s: Shape, r: { name: string }): string {", "  if (s.kind === \"square\") {", "    r.name = \"changed\";", "    return s.name;", "  }", "  return \"\";", "}",
        "export function localAlias(s: Shape): string {", "  const r = s;", "  if (s.kind === \"square\") {", "    r.name = \"y\";", "    return s.name;", "  }", "  return \"\";", "}",
        "export function compound(s: Shape, counter: { n: number }): string {", "  if (s.kind === \"square\") {", "    counter.n += 1;", "    return s.name;", "  }", "  return \"\";", "}",
        "export function updated(s: Shape, counter: { n: number }): string {", "  if (s.kind === \"square\") {", "    counter.n++;", "    return s.name;", "  }", "  return \"\";", "}",
        "export function arrayWrite(s: Shape, nums: number[]): string {", "  if (s.kind === \"square\") {", "    nums[0] = 1;", "    return s.name;", "  }", "  return \"\";", "}",
        "export function literal(s: Shape): string {", "  const acc = { n: 0 };", "  if (s.kind === \"square\") return s.name + acc.n;", "  return \"\";", "}",
        "export function nestedDestructure(s: Shape, a: { name: string }): string {", "  if (s.kind === \"square\") {", "    [[a.name]] = [[\"y\"]];", "    return s.name;", "  }", "  return \"\";", "}",
        "export function objectDestructure(s: Shape, a: { name: string }): string {", "  if (s.kind === \"square\") {", "    ({ x: { name: a.name } } = { x: { name: \"y\" } });", "    return s.name;", "  }", "  return \"\";", "}",
        "export function spreadDestructure(s: Shape, a: { rest: number[] }): string {", "  if (s.kind === \"square\") {", "    [...a.rest] = [1];", "    return s.name;", "  }", "  return \"\";", "}",
        "export function loopTarget(s: Shape, a: { name: string }, rows: string[][]): string {", "  for ([a.name] of rows) {", "    if (s.kind === \"square\") return s.name;", "  }", "  return \"\";", "}",
        "export function letBefore(s: Shape): number {", "  let t = 0;", "  if (s.kind === \"square\") return s.side + t;", "  return t;", "}",
        "export function templated(s: Shape, n: number): string {", "  const m = `x${n}`;", "  if (s.kind === \"square\") return s.name + m;", "  return m;", "}",
        "export function tried(s: Shape): string {", "  try {", "    const k = 1;", "  } finally {", "    const j = 2;", "  }", "  if (s.kind === \"square\") return s.name;", "  return \"\";", "}",
        "export function deleted(s: Shape, o: { k?: number }): string {", "  if (s.kind === \"square\") {", "    delete o.k;", "    return s.name;", "  }", "  return \"\";", "}",
        "export function retagged(b: { s: Shape }): void {", "  b.s.kind = \"circle\";", "}",
        "export function forInitBinding(box: { shape: Shape }, n: number): string {", "  for (const s: Shape = box.shape; n > 0; ) {", "    if (s.kind === \"square\") return s.name;", "    const k = touch();", "  }", "  return \"\";", "}",
        "export function caseLabel(s: Shape): number {", "  switch (s.kind) {", "    case String(touch()): return 0;", "    case \"square\": return s.side;", "  }", "  return 0;", "}",
        "export function bodyBinding(box: { shape: Shape }, n: number): string {", "  while (n > 0) {", "    const s: Shape = box.shape;", "    if (s.kind === \"square\") return s.name;", "    const k = touch();", "  }", "  return \"\";", "}",
        "export function doBinding(box: { shape: Shape }, n: number): string {", "  do {", "    const s: Shape = box.shape;", "    if (s.kind === \"square\") return s.name;", "    const k = touch();", "  } while (n > 0);", "  return \"\";", "}",
        "export function laterDefault(s: Shape, n: number = touch()): string {", "  if (s.kind === \"square\") return s.name;", "  return \"\";", "}",
        "export function laterPattern(s: Shape, { x }: { x: number } = { x: touch() }): string {", "  if (s.kind === \"square\") return s.name;", "  return \"\";", "}",
        "export function earlierDefault(n: number, s: Shape): string {", "  if (s.kind === \"square\") return s.name;", "  return \"\";", "}",
        "export function writeBeforeBinding(box: { shape: Shape }, alias: { name: string }): string {", "  alias.name = \"updated\";", "  const s: Shape = box.shape;", "  if (s.kind === \"square\") return s.name;", "  return \"\";", "}",
        "export function loopCondCall(s: Shape, a: { kind: string }): number {", "  if (s.kind === \"circle\") {", "    while (touchWith(a, s.r)) {", "    }", "  }", "  return 0;", "}",
        "export function loopBodyCall(s: Shape, a: { kind: string }, flag: boolean): number {", "  if (s.kind === \"circle\") {", "    while (flag) {", "      const x = touchWith(a, s.r);", "    }", "  }", "  return 0;", "}",
        "export function loopAssign(s: Shape, a: { kind: string }, flag: boolean): number {", "  if (s.kind === \"circle\") {", "    while (flag) {", "      a.kind = s.r > 0 ? \"square\" : \"circle\";", "    }", "  }", "  return 0;", "}",
        "export function after(s: Shape): string {", "  if (s.kind === \"square\") return s.name;", "  return \"x\" + area(s);", "}",
        "export function argument(s: Shape): string {", "  if (s.kind === \"square\") return s.name + area(s);", "  return \"\";", "}",
        "export function lambdaAfter(s: Shape, xs: number[]): string {", "  if (s.kind === \"square\") return s.name;", "  return xs.map(n => area(s)).join(\"\");", "}",
        "export function included(s: Shape, xs: Shape[]): string {", "  const has = xs.includes(s);", "  if (s.kind === \"square\") return s.name + (has ? \"!\" : \"\");", "  return \"\";", "}",
        "export function maxed(s: Shape): number {", "  if (s.kind === \"square\") {", "    const m = Math.max(1, 2);", "    return s.side + m;", "  }", "  return 0;", "}",
        "export function filtered(xs: Shape[]): number {", "  return xs.filter(x => x.kind === \"circle\" && x.r > 0).length;", "}",
        "export function constRead(s: Shape, n: number): number {", "  const k = s.kind;", "  const d = 2 * n;", "  if (s.kind === \"square\") return s.side + d;", "  return k.length;", "}",
        "export function leaving(s: Shape, n: number): number {", "  if (n < 0) {", "    const z = touch();", "    return z;", "  }", "  if (s.kind === \"square\") return s.side;", "  return 0;", "}",
        "export function cased(s: Shape): number {", "  switch (s.kind) {", "    case \"circle\": return area(s);", "    case \"square\": return s.side;", "  }", "}",
        "export function whileReads(s: Shape, n: number): number {", "  while (n > 0) {", "    if (s.kind === \"square\") return s.side;", "  }", "  return 0;", "}",
        "export function touchWith(a: { kind: string }, x: number): boolean {", "  return x > 0;", "}",
    );
    const refusals = (tables: { pure: string[] }) => {
        const project = new lscMorph!.Project({ useInMemoryFileSystem: true, compilerOptions: { strict: true, target: 99 } });
        project.createSourceFile("/unit.ts", corpus);
        const program = project.getProgram().compilerObject;
        return codeProblems(lscMorph!.ts, program, program.getSourceFile("/unit.ts"), codeDecls, [], tables).map(problem => `${problem.line} ${problem.function} ${problem.rule} ${problem.name}${problem.field ? `.${problem.field}` : ""}${problem.rule === "after-call" ? ` after ${problem.detail}` : ""}`).sort();
    };
    assert.deepEqual(refusals(lscTables), [
        "14 before after-call s.kind after `area(s)` on line 13",
        "14 before after-call s.name after `area(s)` on line 13",
        "20 between after-call s.name after `area(s)` on line 19",
        "27 aliased after-call a.name after `area(b)` on line 26",
        "34 pathed after-call o.u.kind after `touch()` on line 33",
        "41 logged after-call s.name after `log.write(\"x\")` on line 40",
        "47 backEdge after-call s.kind after `touch()` on line 48",
        "47 backEdge after-call s.side after `touch()` on line 48",
        "54 conditioned after-call s.kind after `touch()` on line 53",
        "54 conditioned after-call s.side after `touch()` on line 53",
        "60 loopInit after-call s.kind after `touch()` on line 59",
        "60 loopInit after-call s.side after `touch()` on line 59",
        "66 loopUpdate after-call s.kind after `touch()` on line 65",
        "66 loopUpdate after-call s.side after `touch()` on line 65",
        "74 closure after-call s.name after `f()` on line 73",
        "80 pushed after-call s.kind after `xs.push(s)` on line 79",
        "80 pushed after-call s.name after `xs.push(s)` on line 79",
        "85 constructed after-call s.kind after `new Box(s)` on line 84",
        "85 constructed after-call s.name after `new Box(s)` on line 84",
        "91 method after-call m.n after `m.stop()` on line 90",
        "96 ran after-call s.kind after `run(() => s.kind === \"square\" ? s.name : \"\")` on line 96",
        "96 ran after-call s.name after `run(() => s.kind === \"square\" ? s.name : \"\")` on line 96",
        "101 recordWrite after-call s.name after `r.name = \"changed\"` on line 100",
        "106 localAlias aliased s",
        "108 localAlias mutated r",
        "109 localAlias after-call s.name after `r.name = \"y\"` on line 108",
        "116 compound after-call s.name after `counter.n += 1` on line 115",
        "123 updated after-call s.name after `counter.n++` on line 122",
        "130 arrayWrite after-call s.name after `nums[0] = 1` on line 129",
        "136 literal after-call s.kind after `{ n: 0 }` on line 135",
        "136 literal after-call s.name after `{ n: 0 }` on line 135",
        "142 nestedDestructure after-call s.name after `[[a.name]] = [[\"y\"]]` on line 141",
        "149 objectDestructure after-call s.name after `{ x: { name: a.name } } = { x: { name: \"y\" } }` on line 148",
        "156 spreadDestructure after-call s.name after `[...a.rest] = [1]` on line 155",
        "162 loopTarget after-call s.kind after `for ([a.name] of rows) { if (s.kind === \"square\") return ...` on line 161",
        "162 loopTarget after-call s.name after `for ([a.name] of rows) { if (s.kind === \"square\") return ...` on line 161",
        "168 letBefore after-call s.kind after `let t = 0` on line 167",
        "168 letBefore after-call s.side after `let t = 0` on line 167",
        "173 templated after-call s.kind after ``x${n}`` on line 172",
        "173 templated after-call s.name after ``x${n}`` on line 172",
        "182 tried after-call s.kind after `try { const k = 1; } finally { const j = 2; }` on line 177",
        "182 tried after-call s.name after `try { const k = 1; } finally { const j = 2; }` on line 177",
        "188 deleted after-call s.name after `delete o.k` on line 187",
        "193 retagged mutated b.s",
        "197 forInitBinding after-call s.kind after `touch()` on line 198",
        "197 forInitBinding after-call s.name after `touch()` on line 198",
        "205 caseLabel after-call s.side after `String(touch())` on line 204",
        "212 bodyBinding after-call s.kind after `touch()` on line 213",
        "212 bodyBinding after-call s.name after `touch()` on line 213",
        "220 doBinding after-call s.kind after `touch()` on line 221",
        "220 doBinding after-call s.name after `touch()` on line 221",
        "226 laterDefault after-call s.kind after `touch()` on line 225",
        "226 laterDefault after-call s.name after `touch()` on line 225",
        "230 laterPattern after-call s.kind after `{ x }: { x: number } = { x: touch() }` on line 229",
        "230 laterPattern after-call s.name after `{ x }: { x: number } = { x: touch() }` on line 229",
        "240 writeBeforeBinding after-call s.kind after `alias.name = \"updated\"` on line 238",
        "240 writeBeforeBinding after-call s.name after `alias.name = \"updated\"` on line 238",
        "245 loopCondCall after-call s.r after `touchWith(a, s.r)` on line 245",
        "253 loopBodyCall after-call s.r after `touchWith(a, s.r)` on line 253",
        "261 loopAssign after-call s.r after `a.kind = s.r > 0 ? \"square\" : \"circle\"` on line 261",
    ].sort(), "every refused form is named where it stands between the binding and the read, a loop's init, condition, update and back edge included; reads after only allowed forms, in a branch that returns first, in a builtin's own callback, or before the first other form are admitted");
    assert.deepEqual(refusals({ pure: [] }).filter(problem => / included /.test(problem)), [
        "280 included after-call s.kind after `xs.includes(s)` on line 279",
        "280 included after-call s.name after `xs.includes(s)` on line 279",
    ], "without lsc's table, a membership test is a call like any other");
    const functionEffects = new Map<string, string | null>();
    const project = new lscMorph!.Project({ useInMemoryFileSystem: true, compilerOptions: { strict: true, target: 99 } });
    project.createSourceFile("/unit.ts", corpus);
    const program = project.getProgram().compilerObject;
    codeProblems(lscMorph!.ts, program, program.getSourceFile("/unit.ts"), codeDecls, [], lscTables, functionEffects);
    assert.equal(functionEffects.get("between"), "`area(s)` on line 19", "a function's first node outside the allow-list is kept for its clauses");
    assert.equal(functionEffects.get("maxed"), null, "a function whose only call is pure has none");
    const tagged = new lscMorph!.Project({ useInMemoryFileSystem: true, compilerOptions: { strict: true, target: 99 } });
    tagged.createSourceFile("/unit.ts", lines("export type Tagged = { tag: \"a\"; v: number; w: number } | { tag: \"b\"; v: number };", "export function bare(t: Tagged): number {", "  return t.v;", "}"));
    const taggedProgram = tagged.getProgram().compilerObject;
    assert.deepEqual(codeProblems(lscMorph!.ts, taggedProgram, taggedProgram.getSourceFile("/unit.ts"), codeDecls, [], lscTables).map(problem => `${problem.rule} ${problem.name}.${problem.field} tag ${problem.tag}`), ["unnarrowed t.v tag tag"], "a refusal carries the union's own discriminant, so its message names t.tag, not t.kind");
});

/** One type declaration of lsc's Typed IR: Shape, a discriminated union on kind. */
const shapeDecl = { name: "Shape", kind: "discriminated-union", discriminant: "kind", variants: [{ name: "circle", fields: [{ name: "name", type: { kind: "string" } }, { name: "r", type: { kind: "int" } }] }, { name: "square", fields: [{ name: "name", type: { kind: "string" } }, { name: "side", type: { kind: "int" } }] }] };
const shapeTy = { kind: "user", name: "Shape" };
const sVar = { kind: "var", name: "s", ty: shapeTy };
const field = (name: string, obj: unknown = sVar) => ({ kind: "field", obj, field: name, ty: { kind: "string" }, isDiscriminant: name === "kind" });
const isTag = (tag: string, op = "===") => ({ kind: "binop", op, left: field("kind"), right: { kind: "str", value: tag, ty: { kind: "string" } }, ty: { kind: "bool" } });
const isEmpty = (read: unknown) => ({ kind: "binop", op: "===", left: read, right: { kind: "str", value: "", ty: { kind: "string" } }, ty: { kind: "bool" } });
const clauses = (name: string, ensures: unknown[]) => ({ name, params: [{ name: "s", ty: shapeTy }], requires: [], ensures, body: [] });

test("a //@ clause reads a union field only after a test of that name's tag in the clause, and never quantifies over a union or rebinds its name", () => {
    assert.deepEqual(clauseProblems([
        clauses("bare", [isEmpty(field("name"))]),
        clauses("implied", [{ kind: "binop", op: "==>", left: isTag("square"), right: isEmpty(field("name")) }]),
        clauses("anded", [{ kind: "binop", op: "&&", left: isTag("square"), right: isEmpty(field("name")) }]),
        clauses("ored", [{ kind: "binop", op: "||", left: isTag("square", "!=="), right: isEmpty(field("name")) }]),
        clauses("conditional", [{ kind: "conditional", cond: isTag("square"), then: isEmpty(field("name")), else: { kind: "bool", value: true } }]),
        clauses("wrongBranch", [{ kind: "binop", op: "||", left: isTag("square"), right: isEmpty(field("name")) }]),
        clauses("forallShape", [{ kind: "binop", op: "==>", left: isTag("square"), right: { kind: "forall", var: "s", varTy: shapeTy, body: isEmpty(field("name")) } }]),
        clauses("through", [isEmpty(field("name", { kind: "field", obj: { kind: "var", name: "b", ty: { kind: "user", name: "Box" } }, field: "s", ty: shapeTy }))]),
        clauses("tagOnly", [isTag("square")]),
        clauses("loose", [{ kind: "binop", op: "==>", left: isTag("square", "=="), right: isEmpty(field("name")) }]),
        clauses("noVariant", [{ kind: "binop", op: "==>", left: isTag("triangle"), right: isEmpty(field("name")) }]),
        clauses("notCarried", [{ kind: "binop", op: "==>", left: isTag("square"), right: isEmpty(field("r")) }]),
    ], [shapeDecl]).map(problem => `${problem.function} ${problem.rule}${problem.name ? ` ${problem.name}` : ""}${problem.field ? `.${problem.field}` : ""}`).sort(), [
        "bare clause-unnarrowed s.name",
        "wrongBranch clause-unnarrowed s.name",
        "forallShape quantifier-over-union s",
        "forallShape quantifier-shadows s",
        "forallShape clause-unnarrowed s.name",
        "ored clause-unnarrowed s.name",
        "through clause-through-expression.name",
        "loose clause-unnarrowed s.name",
        "notCarried clause-unnarrowed s.r",
        "noVariant clause-unnarrowed s.name",
    ].sort());
    const allowed: AllowedRead[] = [];
    const implied = clauses("implied", [{ kind: "binop", op: "==>", left: isTag("square"), right: isEmpty(field("name")) }]);
    assert.deepEqual(clauseProblems([implied], [shapeDecl], allowed), []);
    assert.deepEqual(allowed, [{ function: "implied", receiver: "s", union: "Shape", field: "name", variant: "square" }], "an allowed clause read names its function, the name it reads through, the union and the variant its guard picks");
    assert.deepEqual(clauseProblems([implied], [shapeDecl, shapeDecl]).map(problem => `${problem.function} ${problem.rule} ${problem.name}.${problem.field}`), [
        "implied clause-unnarrowed s.name",
    ], "a union two declarations name has no discriminant a guard can test");
    const guarded = { kind: "binop", op: "==>", left: isTag("square"), right: isEmpty(field("name")) };
    assert.deepEqual(clauseProblems([
        { ...clauses("ensured", [guarded]) },
        { ...clauses("asserted", []), body: [{ kind: "assert", expr: guarded }] },
        { ...clauses("invariant", []), body: [{ kind: "while", cond: { kind: "bool", value: true }, invariants: [guarded], body: [] }] },
        { ...clauses("required", []), requires: [guarded] },
        { ...clauses("clean", [guarded]) },
        { ...clauses("unseen", [guarded]) },
    ], [shapeDecl], [], new Map<string, string | null>([["ensured", "`touch(s)` on line 3"], ["asserted", "`touch(s)` on line 7"], ["invariant", "`touch(s)` on line 9"], ["required", "`touch(s)` on line 12"], ["clean", null]])).map(problem => `${problem.function} ${problem.rule} ${problem.name}.${problem.field} after ${problem.detail}`), [
        "ensured clause-after-call s.kind after `touch(s)` on line 3",
        "ensured clause-after-call s.name after `touch(s)` on line 3",
        "asserted clause-after-call s.kind after `touch(s)` on line 7",
        "asserted clause-after-call s.name after `touch(s)` on line 7",
        "invariant clause-after-call s.kind after `touch(s)` on line 9",
        "invariant clause-after-call s.name after `touch(s)` on line 9",
        "unseen clause-after-call s.kind after a call pdd-kit couldn't find in the function's TypeScript",
        "unseen clause-after-call s.name after a call pdd-kit couldn't find in the function's TypeScript",
    ], "an ensures, an assert and a loop invariant hold after the body's calls, which can retag the union at runtime; a requires holds before any, and a function with no such call keeps its clauses");
});

/** A union's declaration with its variants' fields, and one field read of `s` (or of `obj`) in lsc's Lean IR, as transformModuleLean leaves them. */
const leanUnion = (name: string, variants: Record<string, Record<string, string>>) => ({
    name, kind: "discriminated-union", discriminant: "kind",
    variants: Object.entries(variants).map(([variant, fields]) => ({ name: variant, fields: Object.entries(fields).map(([field, kind]) => ({ name: field, tsType: kind, type: { kind } })) })),
});
const leanRead = (field: string, fromUnion: string, ctor?: string, obj: unknown = { kind: "var", name: "s" }) => ({ kind: "field", obj, field, fromUnion, ...ctor === undefined ? {} : { ctor }, datatypeField: true });
/** A read the allowlists took: of `field` from `s`, a Shape, in `fn`, under a test that picks `variant`. */
const allowedRead = (fn: string, field: string, variant: string, receiver = "s", union = "Shape") => ({ function: fn, receiver, union, field, variant });
const leanMethod = (name: string, body: unknown) => ({ kind: "method", name, typeParams: [], params: [], requires: [], ensures: [], decreases: null, body: [{ kind: "return", value: body }] });

test("the Lean lsc generated is read too: a shared field it reads with no variant pinned, or whose type differs by variant, is named, whatever the TypeScript tested", () => {
    const shape = leanUnion("Shape", { circle: { kind: "string", name: "string", r: "int" }, square: { kind: "string", name: "string", side: "int" } });
    const value = leanUnion("Value", { number: { kind: "string", v: "int" }, text: { kind: "string", v: "string" } });
    assert.deepEqual(leanProblems([
        leanMethod("label", leanRead("name", "Shape")),
        leanMethod("squareName", leanRead("name", "Shape", "square")),
        leanMethod("radius", leanRead("r", "Shape")),
        leanMethod("text", leanRead("v", "Value", "text")),
        leanMethod("ghost", leanRead("name", "Ghost")),
    ], [shape, value], [allowedRead("squareName", "name", "square"), allowedRead("radius", "r", "circle"), allowedRead("text", "v", "text", "s", "Value")]).map(problem => `${problem.function} ${problem.rule} ${problem.field} ${problem.reads}`), [
        "label lean-unpinned name circle",
        "text lean-types-differ v text",
        "ghost lean-undeclared name ",
    ], "a pinned read of a field the variants share with one type, and a sole carrier's read, are the variant's own");
    assert.deepEqual(leanProblems([
        leanMethod("squareName", leanRead("name", "Shape", "square")),
        leanMethod("radius", leanRead("r", "Shape", "circle")),
        leanMethod("otherName", leanRead("name", "Shape", "square")),
        leanMethod("otherUnion", leanRead("name", "Shape", "square")),
        leanMethod("made", leanRead("name", "Shape", "square", { kind: "app", fn: "id", args: [{ kind: "var", name: "s" }] })),
        leanMethod("both", [leanRead("name", "Shape", "square"), leanRead("name", "Shape", "square")]),
        leanMethod("either", leanRead("name", "Shape", "square")),
        leanMethod("sole", leanRead("r", "Shape")),
        leanMethod("soleOther", leanRead("r", "Shape")),
        leanMethod("soleNone", leanRead("r", "Shape")),
    ], [shape], [
        allowedRead("squareName", "name", "circle"),
        allowedRead("otherName", "name", "square", "t"),
        allowedRead("otherUnion", "name", "square", "s", "Other"),
        allowedRead("made", "name", "square"),
        allowedRead("both", "name", "square"),
        allowedRead("either", "name", "square"),
        allowedRead("either", "name", "circle"),
        allowedRead("sole", "r", "circle"),
        allowedRead("soleOther", "r", "circle", "t"),
    ]).map(problem => `${problem.function} ${problem.rule} ${problem.name ?? "-"}.${problem.field} ${problem.reads}${problem.detail ? ` (${problem.detail})` : ""}`), [
        "squareName lean-unmatched s.name square",
        "radius lean-unmatched s.r circle",
        "otherName lean-unmatched s.name square",
        "otherUnion lean-unmatched s.name square",
        "made lean-unmatched -.name square",
        "either lean-ambiguous s.name square (circle and square)",
        "soleOther lean-unmatched s.r circle",
        "soleNone lean-unmatched s.r circle",
    ], "a pinned read, and an unpinned read of a field one variant alone carries, which lsc's Lean reads from that variant, follow the TypeScript only when the reads of their function, name, union and field all pick that variant; two of its own reads of one name in one variant are both that variant's");
    assert.deepEqual(leanProblems([leanMethod("label", leanRead("name", "Shape", "square"))], [shape, shape], [allowedRead("label", "name", "square")]).map(problem => `${problem.function} ${problem.rule}`), [
        "label lean-undeclared",
    ], "a union two declarations name is one lsc's declarations don't settle");
});

test("the lsc pdd-kit runs, and whose pipeline and ts-morph the checks read, is the pinned lemmascript package in pdd-kit's own install folder, each part where it belongs, and nothing else", async () => {
    const root = temporary("pdd-kit-lsc-package-");
    try {
        /** A lemmascript package at `version` as npm installs it in `dir` from the pinned lockfile, with ts-morph beside it unless `morph` is false; returns the folder. */
        const install = async (dir: string, version: string, manifest: object = {}, morph = true) => {
            const pkg = join(root, dir, "node_modules", "lemmascript");
            await mkdir(join(pkg, "tools", "dist"), { recursive: true });
            await writeFile(join(root, dir, "package-lock.json"), await readFile(lscLockFile));
            await writeFile(join(pkg, "package.json"), JSON.stringify({ name: "lemmascript", version, bin: { lsc: "tools/dist/lsc.js" }, ...manifest }));
            await writeFile(join(pkg, "tools", "dist", "lsc.js"), "#!/usr/bin/env node\n");
            if (morph) {
                await mkdir(join(root, dir, "node_modules", "ts-morph"), { recursive: true });
                await writeFile(join(root, dir, "node_modules", "ts-morph", "index.js"), "");
            }
            return join(root, dir);
        };
        const said = (folder: string, why: string) => ({ message: `lemmascript ${lscPin.version} isn't installed as PDD Kit installs it in ${folder}: ${why}. Install it there with the command PDD Kit's LemmaScript knowledge prints` });
        const pinned = await install("pinned", lscPin.version);
        const real = await realpath(pinned);
        const entry = join(real, "node_modules", "lemmascript", "tools", "dist", "lsc.js");
        assert.deepEqual(lscPackage(lscPin.version, pinned), { entry, dist: dirname(entry), morph: join(real, "node_modules", "ts-morph", "index.js") });

        assert.throws(() => lscPackage(lscPin.version, join(root, "none")), said(join(root, "none"), "the folder isn't there"));
        const older = await install("older", "0.6.5");
        assert.throws(() => lscPackage(lscPin.version, older), said(older, "node_modules/lemmascript is version 0.6.5"), "another version is refused, never passed over");
        const renamed = await install("renamed", lscPin.version, { name: "lemmascript-fork" });
        assert.throws(() => lscPackage(lscPin.version, renamed), said(renamed, "node_modules/lemmascript's package.json names \"lemmascript-fork\", not lemmascript"));
        const outsideBin = await install("outside-bin", lscPin.version, { bin: { lsc: "../ts-morph/index.js" } });
        assert.throws(() => lscPackage(lscPin.version, outsideBin), said(outsideBin, "its lsc command, ../ts-morph/index.js, isn't a file inside the package"));
        const noBin = await install("no-bin", lscPin.version, { bin: { other: "tools/dist/lsc.js" } });
        assert.throws(() => lscPackage(lscPin.version, noBin), said(noBin, "its package.json names no lsc command"));

        // A package linked in from outside the folder is someone else's, wherever it leads.
        const linked = join(root, "linked");
        await mkdir(join(linked, "node_modules"), { recursive: true });
        await symlink(join(pinned, "node_modules", "lemmascript"), join(linked, "node_modules", "lemmascript"), "junction");
        assert.throws(() => lscPackage(lscPin.version, linked), said(linked, `node_modules/lemmascript leads to ${join(real, "node_modules", "lemmascript")}, outside the folder`));

        // With no ts-morph in the folder, Node's search goes on up: one found above it isn't lsc's own.
        const bare = await install("bare", lscPin.version, {}, false);
        assert.throws(() => lscPackage(lscPin.version, bare), said(bare, "lsc's ts-morph can't be found from it"));
        await mkdir(join(root, "node_modules", "ts-morph"), { recursive: true });
        await writeFile(join(root, "node_modules", "ts-morph", "index.js"), "");
        assert.throws(() => lscPackage(lscPin.version, bare), said(bare, `lsc would load ts-morph from ${join(await realpath(root), "node_modules", "ts-morph", "index.js")}, outside the folder`));
    } finally { await rm(root, { recursive: true, force: true }); }
});

test("a unit whose types hold a discriminated union is refused when the pinned lsc, whose compiler and pipeline say which reads are safe, can't be asked", { skip: skipWithoutShell || needsNativeAddon }, async () => {
    const shapeSource = lines("export type Shape = { kind: \"circle\"; name: string } | { kind: \"square\"; name: string };", "export function label(s: Shape): string {", "  return s.name;", "}");
    const cwd = await lemmascriptProject({
        files: { "src/shape.ts": shapeSource },
        units: {
            "src/clamp.ts": { report: clampReport, gen: { "src/clamp.def.lean": clampDefinition } },
            "src/shape.ts": { report: noClauses, gen: { "src/shape.def.lean": "def label (s : Shape) : String := s.name\n" }, info: { schema: 1, typeDecls: [{ name: "Shape", kind: "discriminated-union" }], functions: [] } },
        },
    });
    try {
        await withTools(() => inProject(cwd, async () => {
            assert.ok((await lemmascript.supports(unit(), signal())).ok, "a file whose types hold no union doesn't ask");
            const result = await lemmascript.supports(unit({ name: "label", source: "src/shape.ts::label", files: ["src/shape.ts"] }), signal());
            assert.ok(!result.ok);
            assert.match(result.reasons.join("\n"), /^src\/shape\.ts: it reads a discriminated union, and the pinned lsc, whose TypeScript compiler and pipeline say which of its reads are safe, can't be asked: Cannot find module '.*config\.js'/, "the fake lsc's package has none of lsc's pipeline");
        }));
    } finally { await rm(cwd, { recursive: true, force: true }); }
});

test("a closure may capture only primitive const literals and primitive parameters, whatever lsc accepts, and the refusal names the closure and what it captures", async t => {
    // The check reads TypeScript with the compiler of the pinned lsc pdd-kit installed: the fake one carries this checkout's ts-morph.
    t.after(await fakeTools());
    const dir = temporary("pdd-kit-closures-");
    t.after(() => rm(dir, { recursive: true, force: true }));
    let index = 0;
    const problems = async (source: string) => {
        const file = join(dir, `case${index++}.ts`);
        await writeFile(file, source);
        return closureProblems(file, signal());
    };
    for (const [name, source] of Object.entries(refused)) {
        const found = await problems(source);
        assert.ok(found.length > 0 && found.every(problem => problem.kind === "closure"), `${name}: ${JSON.stringify(found)}`);
        assert.match(found[0]!.detail, /LemmaScript's Lean translation copies a captured value when it makes the closure/, name);
    }
    assert.match((await problems(refused["a let reassigned after the closure reads it"]!))[0]!.detail, /a closure captures `n`, a `let` variable declared on line 2/);
    assert.match((await problems(refused["a module-level const"]!))[0]!.detail, /a closure captures `base`, a binding of the module's own scope, declared on line 1/);
    for (const [name, source] of Object.entries(accepted)) assert.deepEqual(await problems(source), [], name);
    assert.deepEqual((await problems("export function f( {\n")).map(problem => problem.kind), ["unreadable"], "a file the grammar can't read whole can't be vouched for");
    const [broken] = await problems("export function ok(): number {\n  return 1;\n}\nexport function f(: number): number { return 1; }\nexport function g(): number {\n  return 2;\n}\n");
    assert.equal(broken!.line, 4, "the problem points at the first line the grammar couldn't read");
    assert.equal(broken!.detail, "can't be read whole by the TypeScript grammar (Parameter declaration expected, from line 4), so what its closures capture and its functions use can't be checked", "the reason is the first syntax error the compiler lsc carries reports");
});

test("the functions a test file hands to node:test are no closures lsc reads, and every other closure in it still is", async t => {
    // The check reads TypeScript with the compiler of the pinned lsc pdd-kit installed: the fake one carries this checkout's ts-morph.
    t.after(await fakeTools());
    const dir = temporary("pdd-kit-test-callbacks-");
    t.after(() => rm(dir, { recursive: true, force: true }));
    await writeFile(join(dir, "double.ts"), lines("export function double(x: number): number {", "  return x * 2;", "}"));
    const problems = async (name: string, source: string) => {
        await writeFile(join(dir, name), source);
        return closureProblems(join(dir, name), signal(), { root: dir, unit: [join(dir, "double.ts")] });
    };
    assert.deepEqual(await problems("spots.test.ts", spotFile), [], "test, test.skip, describe with an it inside, and a namespace's test.skip: lsc reads none of these callbacks");
    for (const [name, [file, source]] of Object.entries(spotFlagged)) {
        const found = await problems(file, source);
        assert.ok(found.some(problem => problem.kind === "closure"), `${name}: ${JSON.stringify(found)}`);
    }
});

test("a function may use only the module's functions, types and primitive const literals, whatever lsc accepts, and the refusal names the function, the binding and its line", async t => {
    // The check reads TypeScript with the compiler of the pinned lsc pdd-kit installed: the fake one carries this checkout's ts-morph.
    t.after(await fakeTools());
    const dir = temporary("pdd-kit-module-state-");
    t.after(() => rm(dir, { recursive: true, force: true }));
    let index = 0;
    const problems = async (source: string) => {
        const file = join(dir, `case${index++}.ts`);
        await writeFile(file, source);
        return closureProblems(file, signal());
    };
    for (const [name, [source, detail]] of Object.entries(moduleStateRefused)) {
        const found = await problems(source);
        assert.ok(found.length > 0 && found.every(problem => problem.kind === "module-state"), `${name}: ${JSON.stringify(found)}`);
        assert.match(found[0]!.detail, detail, name);
        assert.match(found[0]!.detail, /lsc models module-scope state as fixed/, name);
    }
    const routes = await problems(routesProbe);
    assert.deepEqual(routes.map(problem => [problem.kind, problem.line, /^`(\w+)` mentions `prepared`, a module-scope `const` declared on line 1/.exec(problem.detail)?.[1]]),
        [["module-state", 2, "prepare"], ["module-state", 3, "commit"], ["module-state", 4, "abort"]]);
    for (const [name, source] of Object.entries(moduleStateAccepted)) assert.deepEqual(await problems(source), [], name);
});

test("an import is allowed when a file of the repository exports it as a stateless function or a primitive constant, and refused otherwise, with the reason", async t => {
    // The check reads TypeScript with the compiler of the pinned lsc pdd-kit installed: the fake one carries this checkout's ts-morph.
    t.after(await fakeTools());
    const dir = temporary("pdd-kit-imports-");
    t.after(() => rm(dir, { recursive: true, force: true }));
    for (const [path, content] of Object.entries(helperRepository)) {
        await mkdir(join(dir, path, ".."), { recursive: true });
        await writeFile(join(dir, path), content);
    }
    let index = 0;
    const problems = async (source: string, unit: readonly string[] = []) => {
        const file = join(dir, "src", `main${index++}.ts`);
        await writeFile(file, source);
        return closureProblems(file, signal(), { root: dir, unit: [file, ...unit] });
    };
    for (const [name, source] of Object.entries(importsAllowed)) assert.deepEqual(await problems(source), [], name);
    for (const [name, [source, detail]] of Object.entries(importsRefused)) {
        const found = await problems(source);
        assert.equal(found.length, 1, `${name}: ${JSON.stringify(found)}`);
        assert.equal(found[0]!.kind, "module-state", name);
        assert.match(found[0]!.detail, detail, name);
    }
    assert.deepEqual(await problems(importsRefused["a helper whose contract the unit doesn't prove"]![0], ["src/lib/helpers.ts"]), [], "the unit proves the contract of a helper in one of its own files");
    const typed = await problems(importsRefused["a helper that types a parameter with //@ type"]![0], ["src/lib/helpers.ts"]);
    assert.match(typed.map(problem => problem.detail).join("\n"), importsRefused["a helper that types a parameter with //@ type"]![1], "the importing file's axiom is over every Int, though the unit proves the helper");
});

test("a name lsc may tie to another binding than TypeScript does is refused: a block on its own that declares one, a declaration that hides one in a function, and a for counter named like any binding around it", async t => {
    t.after(await fakeTools());
    const dir = temporary("pdd-kit-scopes-");
    t.after(() => rm(dir, { recursive: true, force: true }));
    let index = 0;
    const scopes = async (source: string) => {
        const file = join(dir, `case${index++}.ts`);
        await writeFile(file, source);
        return (await closureProblems(file, signal())).filter(problem => problem.kind === "scope");
    };
    for (const [name, [source, line, detail]] of Object.entries(scopeRefused)) {
        const [first] = await scopes(source);
        assert.equal(first?.line, line, `${name}: ${JSON.stringify(first)}`);
        assert.match(first!.detail, detail, name);
    }
    for (const [name, source] of Object.entries(scopeAccepted)) assert.deepEqual(await scopes(source), [], name);
});

test("the closure check refuses the file, and throws nothing, when the pinned lsc's TypeScript compiler doesn't load or fails on the file", async t => {
    const root = await realpath(temporary("pdd-kit-closures-compiler-"));
    const tools = process.env.PDD_KIT_TOOLS_HOME;
    t.after(async () => {
        if (tools === undefined) delete process.env.PDD_KIT_TOOLS_HOME;
        else process.env.PDD_KIT_TOOLS_HOME = tools;
        await rm(root, { recursive: true, force: true });
    });
    const file = join(root, "unit.ts");
    await writeFile(file, refused["a let nothing reassigns"]!);
    /** The lsc at the pin installed where pdd-kit installs it, from the pinned lockfile, in the tools folder `folder`, with `morph` as the ts-morph beside it. */
    const install = async (folder: string, morph: string) => {
        const home = join(root, folder, "lemmascript", lscPin.version);
        const pkg = join(home, "node_modules", "lemmascript");
        await mkdir(join(pkg, "tools", "dist"), { recursive: true });
        await writeFile(join(home, "package-lock.json"), await readFile(lscLockFile));
        await writeFile(join(pkg, "package.json"), JSON.stringify({ name: "lemmascript", version: lscPin.version, bin: { lsc: "tools/dist/lsc.js" } }));
        await writeFile(join(pkg, "tools", "dist", "lsc.js"), "#!/usr/bin/env node\n", { mode: 0o755 });
        await mkdir(join(home, "node_modules", "ts-morph"), { recursive: true });
        await writeFile(join(home, "node_modules", "ts-morph", "index.js"), morph);
        process.env.PDD_KIT_TOOLS_HOME = join(root, folder);
    };
    await install("broken", "throw new Error(\"compiler could not load\");\n");
    assert.deepEqual(await closureProblems(file, signal()), [{ kind: "unreadable", line: 1, detail: `can't be read for what its closures capture and its functions use, since the TypeScript compiler of the pinned lsc can't be loaded: the ts-morph of the pinned lsc, ${join(root, "broken", "lemmascript", lscPin.version, "node_modules", "ts-morph", "index.js")}, doesn't load: compiler could not load` }], "a compiler that throws as it loads");
    const checkout = createRequire(import.meta.url).resolve("ts-morph");
    await install("failing", `const morph = require(${JSON.stringify(checkout)});\nmodule.exports = { ...morph, ts: { ...morph.ts, createSourceFile() { throw new Error("the parser broke"); } } };\n`);
    assert.deepEqual(await closureProblems(file, signal()), [{ kind: "unreadable", line: 1, detail: "can't be read for what its closures capture and its functions use, since the TypeScript compiler of the pinned lsc failed on it: the parser broke" }], "a compiler that throws on the file");
});

test("an import from a package is taken when the file states its contract beside it, an //@ extern on a function declaration, which lsc turns into an axiom; a mention no contract names is still refused", async t => {
    // The check reads TypeScript with the compiler of the pinned lsc pdd-kit installed: the fake one carries this checkout's ts-morph.
    t.after(await fakeTools());
    const dir = temporary("pdd-kit-externs-");
    t.after(() => rm(dir, { recursive: true, force: true }));
    let index = 0;
    const problems = async (source: string) => {
        const file = join(dir, `price${index++}.ts`);
        await writeFile(file, source);
        return closureProblems(file, signal(), { root: dir, unit: [file] });
    };
    assert.deepEqual(await problems(contracted), [], "a default import with its contract");
    assert.deepEqual(await problems(externNamed), [], "a named import");
    assert.deepEqual(await problems(externMember("m.clampTo(x, 10)")), [], "a namespace import's member that has its contract");
    const other = await problems(externMember("m.clampTo(x, 10) + m.other(x)"));
    assert.equal(other.length, 1);
    assert.match(other[0]!.detail, /`top` mentions `m`, imported on line 1 from `mathlib` as a whole module/, "another member, which no contract names");
    const uncontracted = await problems(contracted.replace(/\/\/@ extern roundHalfEven\n/, ""));
    assert.match(uncontracted[0]?.detail ?? "", /`applyDiscount` mentions `roundHalfEven`, imported on line 1 from `round-half-even`, which no relative path or tsconfig `paths` alias leads to a TypeScript file of the repository/);
    const stray = await problems(externStray);
    assert.equal(stray.length, 1, "an //@ extern that no function declaration carries states nothing lsc reads");
    assert.deepEqual([...externContracts(contracted)], ["roundHalfEven"]);
    assert.deepEqual([...externContracts(lines("//@ extern", "function f(): number { return 1; }", "//@ extern lib.triple", "// a note", "", "export declare function tripleContract(x: number): number;"))], ["lib.triple"]);
});

test("a production build of a file whose imports carry their contracts beside them holds no contract code: TypeScript erases the type-only declarations, and the call goes to the package itself", async t => {
    const dir = temporary("pdd-kit-externs-build-");
    t.after(() => rm(dir, { recursive: true, force: true }));
    await mkdir(join(dir, "src"));
    await mkdir(join(dir, "node_modules", "round-half-even"), { recursive: true });
    await writeFile(join(dir, "node_modules", "round-half-even", "package.json"), JSON.stringify({ name: "round-half-even", main: "index.js", types: "index.d.ts" }));
    await writeFile(join(dir, "node_modules", "round-half-even", "index.d.ts"), "export default function roundHalfEven(x: number): number;\n");
    await writeFile(join(dir, "src", "price.ts"), contracted);
    await writeFile(join(dir, "tsconfig.json"), JSON.stringify({ compilerOptions: { target: "ES2022", module: "ES2022", moduleResolution: "bundler", strict: true, noUnusedLocals: true, esModuleInterop: true, rootDir: "src", outDir: "dist", removeComments: true } }));
    const tsc = join(dirname(createRequire(import.meta.url).resolve("typescript/package.json")), "bin", "tsc");
    await execFileAsync(process.execPath, [tsc, "-p", dir], { cwd: dir });
    const built = await readFile(join(dir, "dist", "price.js"), "utf8");
    assert.match(built, /^import roundHalfEven from "round-half-even";$/m, "the call goes to the package");
    assert.match(built, /return roundHalfEven\(/);
    assert.doesNotMatch(built, /roundHalfEvenContract|function roundHalfEven\b|extern/, `no wrapper and no contract ships:\n${built}`);
    assert.equal([...built.matchAll(/\bfunction\b/g)].length, 1, "applyDiscount is the only function in what ships");
});

test("a tsconfig paths alias resolves as TypeScript matches it: an exact key first, else the key with the longest prefix before its one star, whose capture fills each target's one star, the targets in order", async t => {
    const dir = temporary("pdd-kit-aliases-");
    t.after(() => rm(dir, { recursive: true, force: true }));
    const paths = {
        "config": ["config/settings.ts"],
        "@mid/*/core": ["mid/*/core.ts"],
        "@many/*": ["missing/*", "lib/*/*", "lib/*", "also/*"],
        "@many/deep/*": ["deep/*"],
        "@many/exact": ["also/exact.ts"],
        "@two/*/*": ["lib/*"],
    };
    await writeFile(join(dir, "tsconfig.json"), JSON.stringify({ compilerOptions: { baseUrl: "./src", paths } }));
    for (const file of ["src/config/settings.ts", "src/mid/clamp/core.ts", "src/lib/clamp.ts", "src/also/clamp.ts", "src/also/exact.ts", "src/deep/clamp.ts", "src/lib/deep/other.ts", "src/main.ts", ...process.platform === "win32" ? [] : ["src/lib/clamp/*.ts"]]) {
        await mkdir(join(dir, file, ".."), { recursive: true });
        await writeFile(join(dir, file), "export const LIMIT = 3;\n");
    }
    const aliases = await tsconfigAliases(dir);
    const resolved = async (specifier: string) => {
        const file = await resolveImport(specifier, join(dir, "src", "main.ts"), dir, aliases);
        return file === undefined ? undefined : relative(dir, file).split(sep).join("/");
    };
    assert.equal(await resolved("config"), "src/config/settings.ts", "a key with no star matches only itself, and maps to its target as written");
    assert.equal(await resolved("config/other"), undefined);
    assert.equal(await resolved("@mid/clamp/core"), "src/mid/clamp/core.ts", "a star in the middle captures what lies between its prefix and suffix");
    assert.equal(await resolved("@mid/clamp/other"), undefined, "the suffix after the star must match");
    assert.equal(await resolved("@many/clamp"), "src/lib/clamp.ts", "the targets are tried in order, and one with two stars is skipped, as TypeScript rejects it, even where a file is named with the star it would leave");
    assert.equal(await resolved("@many/exact"), "src/also/exact.ts", "an exact key wins over a star");
    assert.equal(await resolved("@many/deep/clamp"), "src/deep/clamp.ts", "the star key with the longest prefix wins");
    assert.equal(await resolved("@many/deep/other"), undefined, "only the winning key's targets are tried, never a shorter key's");
    assert.equal(await resolved("@two/lib/clamp"), undefined, "a key with two stars matches nothing, as TypeScript rejects it");
});

test("a tsconfig.json's comments and trailing commas are dropped only outside its strings, so a paths target holding ,] or ,} keeps them", async () => {
    const dir = temporary("pdd-kit-jsonc-");
    await writeFile(join(dir, "tsconfig.json"), '{\n  // aliases\n  "compilerOptions": { "paths": { "@a/*": ["a,]b/*", "c,}d/*", "e//f/*", "g/*h/*",], /* last */ }, },\n}\n');
    assert.deepEqual((await tsconfigAliases(dir))?.paths, [["@a/*", ["a,]b/*", "c,}d/*", "e//f/*", "g/*h/*"]]]);
});

test("an import into a folder whose name starts with `..` resolves inside the repository, and one that leaves it through `..` or a link resolves nowhere", async () => {
    const scratch = temporary("pdd-kit-imports-");
    try {
        const repository = join(scratch, "repository");
        await mkdir(join(repository, "..cache"), { recursive: true });
        await writeFile(join(repository, "..cache", "clamp.ts"), "export const LIMIT = 3;\n");
        await writeFile(join(scratch, "x.ts"), "export const LIMIT = 4;\n");
        const from = join(repository, "src", "main.ts");
        assert.equal(await resolveImport("../..cache/clamp", from, repository, undefined), join(repository, "..cache", "clamp.ts"));
        assert.equal(await resolveImport("../../x", from, repository, undefined), undefined, "../x leaves the repository");
        const folderLink = process.platform === "win32" ? "junction" : "dir";
        await mkdir(join(scratch, "elsewhere"));
        await writeFile(join(scratch, "elsewhere", "clamp.ts"), "export const LIMIT = 5;\n");
        await symlink(join(scratch, "elsewhere"), join(repository, "..out"), folderLink);
        await symlink(join(scratch, "elsewhere"), join(repository, "out"), folderLink);
        await symlink(join(repository, "..cache"), join(repository, "..in"), folderLink);
        assert.equal(await resolveImport("../..out/clamp", from, repository, undefined), undefined, "a link in the repository that leads out of it");
        assert.equal(await resolveImport("../out/clamp", from, repository, undefined), undefined, "a link in the repository that leads out of it");
        assert.equal(await resolveImport("../..in/clamp", from, repository, undefined), join(repository, "..in", "clamp.ts"), "a link that stays in the repository");
        await mkdir(join(repository, "node_modules", "dep"), { recursive: true });
        await writeFile(join(repository, "node_modules", "dep", "clamp.ts"), "export const LIMIT = 6;\n");
        await symlink(join(repository, "node_modules", "dep"), join(repository, "..mods"), folderLink);
        assert.equal(await resolveImport("../..mods/clamp", from, repository, undefined), undefined, "a link into the repository's node_modules");
    } finally { await rm(scratch, { recursive: true, force: true }); }
});

test("a default parameter that isn't a literal is a problem, and a literal one is not", () => {
    const report = (defaults: Record<string, string>) => ({ functions: [{ name: "f", line: 4, params: [], returnType: "number", requires: [], ensures: [], contract: [], tsParams: [{ kind: "name", binds: Object.keys(defaults), defaults }] }], externs: [] });
    assert.deepEqual(defaultProblems(report({ a: "1", b: "-2.5", c: "\"s\"", d: "true", e: "null", f: "10n", g: "`plain`" })), []);
    for (const text of ["a.push(9)", "x + 1", "f()", "{}", "[1]", "`${x}`"]) assert.equal(defaultProblems(report({ n: text })).length, 1, text);
});

test("an invalid ELAN_HOME stops LemmaScript setup before any tools are downloaded", async () => {
    const cwd = temporary("pdd-kit-invalid-elan-");
    await withVariables({ ELAN_HOME: "relative", PDD_KIT_TOOLS_HOME: temporary(), ATOMIC_OFFLINE: "1" }, async () => {
        await assert.rejects(lemmascript.ensureTool(cwd, signal()), { name: "ToolInstallStop", tool: "lean", message: /ELAN_HOME isn't an absolute path/ });
    });
});

async function fakeLakePackages(vendor: string): Promise<void> {
    const contents = {
        "LemmaScript/.git/HEAD": lscPin.commit,
        "velvet/.git/HEAD": lscPin.velvetCommit,
        "LemmaScript/.lake/packages/mathlib/.git/HEAD": lscPin.mathlib,
        "LemmaScript/lakefile.lean": "lean_lib LemmaScript\n",
        "LemmaScript/lake-manifest.json": JSON.stringify({ version: "1.2.0", packages: [{ name: "velvet", configFile: "lakefile.toml" }, { name: "mathlib", configFile: "lakefile.lean", rev: lscPin.mathlib }] }),
        "velvet/lakefile.toml": "",
        "LemmaScript/.lake/build/lib/lean/LemmaScript.olean": "",
        "velvet/.lake/build/lib/lean/Velvet.olean": "",
        "LemmaScript/.lake/packages/mathlib/.lake/build/lib/lean/Mathlib/Tactic/NormNum.olean": "",
    };
    for (const [file, text] of Object.entries(contents)) {
        await mkdir(dirname(join(vendor, file)), { recursive: true });
        await writeFile(join(vendor, file), text);
    }
}

async function forbidReinstall(): Promise<() => Promise<void>> {
    const cli = join(dirname(process.env.PDD_KIT_TOOLS_HOME!), "pdd-kit");
    await rename(cli, `${cli}.real`);
    await writeFile(cli, '#!/bin/sh\n[ "$3" != install ] || { echo "unexpected reinstall" >&2; exit 1; }\nexec "$0.real" "$@"\n', { mode: 0o755 });
    return () => rename(`${cli}.real`, cli);
}

test("an offline install configures the pinned Lake packages for later check and prove processes and leaves other vendors alone", { skip: skipWithoutShell || needsNativeAddon }, async () => {
    const cwd = await lemmascriptProject({ files: { "lakefile.lean": 'require LemmaScript from ".pdd-kit/vendor/LemmaScript"\n' } });
    await withTools(async () => {
        const tools = process.env.PDD_KIT_TOOLS_HOME!;
        const lean = join(tools, "lean", "4.34.0");
        await cp(process.env.ELAN_HOME!, lean, { recursive: true });
        await writeFile(join(lean, "pdd-kit-build.json"), JSON.stringify({ tool: "lean", version: "4.34.0", platform: `${process.platform}-${process.arch}` }));
        const lake = join(tools, "lemmascript-lake", lscPin.commit);
        const vendor = join(cwd, ".pdd-kit", "vendor");
        await mkdir(join(vendor, "pal"), { recursive: true });
        const env = { ...process.env, ELAN_HOME: join(cwd, "no-elan"), ATOMIC_OFFLINE: "1", CI: "false" };
        const run = (command: { argv: readonly string[] }) => execFileAsync(command.argv[0]!, command.argv.slice(1), { cwd, env });
        const install = { argv: ["pdd-kit", "tool", "lemmascript", "install"] };
        await assert.rejects(run(install), /lemmascript-lake .*offline/);
        await fakeLakePackages(lake);
        for (const pin of verifierPins.filter(pin => pin.tool === "lemmascript-lake" && pin.version === lscPin.commit)) {
            const name = pin.part && pin.part > 1 ? `pdd-kit-build.part${pin.part}.json` : "pdd-kit-build.json";
            await writeFile(join(lake, name), JSON.stringify({ tool: "lemmascript-lake", version: lscPin.commit, platform: null, part: pin.part, parts: pin.parts }));
        }
        await run(ls.commands.check(unit()));
        const overrides = join(cwd, ".lake", "package-overrides.json");
        const packages = JSON.parse(await readFile(overrides, "utf8")).packages;
        assert.deepEqual(packages.map((pkg: { dir: string }) => pkg.dir), [join(lake, "LemmaScript"), join(lake, "velvet"), join(lake, "LemmaScript", ".lake", "packages", "mathlib")]);
        assert.equal(JSON.parse(await readFile(join(cwd, "lake-manifest.json"), "utf8")).version, "1.2.0");
        await writeFile(join(cwd, "lake-manifest.json"), "{\"version\":\"1.2.0\",\"name\":\"existing\"}");
        await run(install);
        assert.equal(JSON.parse(await readFile(join(cwd, "lake-manifest.json"), "utf8")).name, "existing");
        assert.deepEqual(await readdir(join(vendor, "pal")), []);
        const restore = await forbidReinstall();
        assert.match((await run(ls.commands.check(unit()))).stdout, /Built .*clamp.proof/);
        assert.match((await run(ls.commands.prove(unit()))).stdout, /trust account: justified/);
        await restore();
        const velvetHead = join(lake, "velvet", ".git", "HEAD");
        await writeFile(velvetHead, "old");
        await assert.rejects(run(ls.commands.check(unit())), /lemmascript-lake .*offline/);
        await writeFile(velvetHead, lscPin.velvetCommit);
        await writeFile(overrides, "personal configuration");
        await assert.rejects(run(ls.commands.check(unit())), /package-overrides.json/);
        await assert.rejects(run(install), /package-overrides.json/);
        assert.equal(await readFile(overrides, "utf8"), "personal configuration");
    });
});

test("a nested Lake package reuses the repository's pinned bootstrap offline", { skip: skipWithoutShell || needsNativeAddon }, async () => {
    const top = temporary("pdd-kit-bootstrapped-");
    const cwd = join(top, "packages", "core");
    execProgramSync(realProgram("git"), ["init", "-q"], { cwd: top });
    await mkdir(dirname(cwd));
    await rename(await lemmascriptProject({ files: { "lakefile.lean": 'require LemmaScript from "../../.pdd-kit/vendor/LemmaScript"\n' } }), cwd);
    await fakeLakePackages(join(top, ".pdd-kit", "vendor"));
    await withTools(() => withVariables({ ATOMIC_OFFLINE: "1" }, async () => {
        await forbidReinstall();
        const check = await runRealCommand(ls.commands.check(unit()), cwd);
        assert.equal(check.code, 0, check.out);
        await lemmascript.ensureTool(cwd, signal());
        assert.equal(existsSync(join(cwd, ".lake", "package-overrides.json")), false);
    }));
});

test("a legacy installation of all three pinned Lake packages still works offline without a managed archive", { skip: skipWithoutShell }, async () => {
    const cwd = temporary("pdd-kit-legacy-lake-");
    const vendor = join(cwd, ".pdd-kit", "vendor");
    await writeFile(join(cwd, "lakefile.lean"), 'require LemmaScript from ".pdd-kit/vendor/LemmaScript"\n');
    await fakeLakePackages(vendor);
    await withTools(() => withVariables({ ATOMIC_OFFLINE: "1" }, async () => {
        await lemmascript.ensureTool(cwd, signal());
        assert.equal(existsSync(join(cwd, ".lake", "package-overrides.json")), false);
        await writeFile(join(vendor, "velvet", ".git", "HEAD"), "old");
        await assert.rejects(lemmascript.ensureTool(cwd, signal()), /lemmascript-lake .*offline/);
    }));
});

test("setup pins LemmaScript and installs lsc, Lean and the prebuilt packages; the runner commands generate with lsc and build with lake, and prove makes every warning fatal", { skip: skipWithoutShell }, async () => {
    assert.deepEqual(ls.setup.pins.map(pin => pin.tool), ["lemmascript", "LemmaScript", "velvet", "mathlib", "lean", "elan"]);
    assert.equal(lscPin.version, "0.6.19");
    const install = [{ argv: ["pdd-kit", "tool", "lemmascript", "install"] }];
    assert.deepEqual(ls.setup.install, install);
    assert.equal(ls.ci.install[0]!.run.argv.at(-1), ".github/pdd-kit/lemmascript-lock.json");
    assert.deepEqual(ls.ci.install.slice(1).map(step => step.run), install);
    assert.ok(ls.setup.ready.argv[2]!.startsWith(`set -eu\n${absolutePathLines.join("\n")}\n${pinnedLscLines.join("\n")}\n${pinnedLeanLines().join("\n")}\n"$LAKE" --version\nw="$(mktemp -d)"\n`), "PATH keeps only its absolute folders (test/path-program.test.ts runs these lines), lake is the installed pinned toolchain's own, from an absolute elan home (test/lean-kit-elan.test.ts runs these lines), then lsc translates a smoke file in a scratch folder, never one in the project");
    for (const command of [ls.setup.ready, ls.commands.check(unit()), ls.commands.prove(unit()), ...ls.ci.steps.map(step => step.run)]) {
        assert.equal(command.argv[0], "/bin/sh", "every LemmaScript shell command names its sh by path, so no PATH lookup in the folder it runs in picks it");
        assert.ok(command.argv[2]!.startsWith(`set -eu\n${absolutePathLines.join("\n")}\n`), "every LemmaScript shell command keeps only PATH's absolute folders before it names a program");
    }
    assert.match(ls.setup.ready.argv[2]!, /\nlsc gen --backend=lean "\$w\/smoke\.ts"\n/);
    assert.match(ls.setup.ready.argv[2]!, /\[ -e "\$pkg\/package\.json" \] \|\| \[ "\$pkg" = verified\/lemmascript \] \|\| continue\n {2}found=1\n {2}\(cd "\$pkg"\nnamed=[^\n]*\n[^\n]*lean-toolchain names[^\n]*\n"\$LAKE" build\n {2}\)/, "then every Lake package beside a package.json that names the pinned toolchain builds");
    assert.doesNotMatch(ls.setup.ready.argv[2]!, /lsc check/, "lsc check needs a proof file a set-up project doesn't have");
    assert.equal(ls.setup.layout.spec, unitSource, "the //@ contract sits on the function in the user's file");
    assert.equal(ls.setup.layout.specModule, undefined, "an import's //@ extern contract sits beside it, so no module of wrappers ships");

    const cwd = await lemmascriptProject();
    try {
        await withTools(() => inProject(cwd, async () => {
            const run = async (mode: "check" | "prove") => {
                const command = ls.commands[mode](unit());
                assert.match(command.argv[2]!, mode === "prove" ? /grep -Eq "declaration uses \.\?sorry"[\s\S]*\ncd "\$here"\npdd-kit tool lemmascript trust "\$@"\n/ : /\n\(cd "\$pkg"\nnamed=[^\n]*\n[^\n]*lean-toolchain names[^\n]*\nIFS="\$lean_nl"; set -f; set -- \$mods; IFS="\$lean_ifs"; set \+f\n"\$LAKE" build "\$@"\n\)$/);
                assert.match(command.argv[2]!, /\npkg="\$\(lake_package src\/clamp\.ts\)"\n/, "the Lake package of the file's own TypeScript package, never a lakefile found elsewhere above it");
                assert.ok(mode === "prove" || !command.argv[2]!.includes("declaration uses"), "a plain check doesn't read the output for sorry");
                assert.ok(!command.argv[2]!.includes("--wfail"), "--wfail fails on the warnings a dependency logs");
                return execFileAsync(command.argv[0]!, command.argv.slice(1), { cwd, env: process.env }).then(result => `${result.stdout}${result.stderr}`);
            };
            assert.match(await run("check"), /Generated: .*clamp\.def\.lean[\s\S]*Built \+«clamp\.def», \+«clamp\.proof»\n/, "the unit's modules beside src/clamp.ts, by name, in the package's own Lake package");
            assert.match(await run("prove"), /Built \+«clamp\.def», \+«clamp\.proof»\n[\s\S]*proven {5}clamp {2}src\/clamp\.ts {2}«clamp\.proof» proves clamp\.spec[\s\S]*\ntrust account: justified\n/, "then the trust gate reads lsc's report and Lean's audit");
            await writeFile(join(cwd, "fake-lake-fail.txt"), "error: unknown module `clamp.proof`\n");
            await assert.rejects(run("check"), /unknown module `clamp\.proof`/, "the build runs at the package root, whose lakefile must list the unit's modules");
            await rm(join(cwd, "fake-lake-fail.txt"));
            // check and prove generate. The trust gate's soundness check generates too, on the file by its full path, under the
            // capture (generateLeanWith), where the stand-in writes nothing, its log included.
            assert.deepEqual((await calls(cwd)).filter(line => line.startsWith("gen")).map(line => line.replace(/^gen --backend=lean .*src\/clamp\.ts$/, "gen --backend=lean src/clamp.ts")), ["gen --backend=lean src/clamp.ts", "gen --backend=lean src/clamp.ts", "gen --backend=lean src/clamp.ts"]);

            // A build that fails judged the contract, so the check exits 1; lsc refusing the file is no contract checked, so
            // check and prove exit 125, which mutate counts as unviable, never killed.
            const exited = (code: number) => (error: { code?: unknown }) => error.code === code;
            await writeFile(join(cwd, "fake-lake-fail.txt"), "error: unsolved goals\n");
            await assert.rejects(run("check"), exited(1));
            await rm(join(cwd, "fake-lake-fail.txt"));
            const answers = await readFile(join(cwd, "lsc-fake.json"), "utf8");
            const refusing = JSON.parse(answers) as { files: Record<string, FakeUnit> };
            refusing.files["src/clamp.ts"]!.refuse = "Unexpected: {\"type\":\"op\",\"value\":\"<\"}";
            await writeFile(join(cwd, "lsc-fake.json"), JSON.stringify(refusing));
            await assert.rejects(run("check"), exited(125));
            await assert.rejects(run("prove"), exited(125));
            await writeFile(join(cwd, "lsc-fake.json"), answers);

            // A proof-oriented test beside the code is generated and built with it; a test file without one isn't.
            await writeFile(join(cwd, "src", "clamp.test.ts"), "import { test } from \"node:test\";\n");
            await run("check");
            assert.ok(!(await calls(cwd)).includes("gen --backend=lean src/clamp.test.ts"), "a test file with no pdd_spot isn't the verifier's");
            await writeFile(join(cwd, "src", "clamp.test.ts"), "// pdd_spot: a value inside the range comes back as it is.\n//@ ensures \\result === 5\nexport function spotInside(): number { return clamp(5, 0, 10); }\n");
            await run("check");
            assert.ok((await calls(cwd)).includes("gen --backend=lean src/clamp.test.ts"), "its pdd_spot functions are proved from clamp's contract");
            await rm(join(cwd, "src", "clamp.test.ts"));

            // A project of the earlier layout, its one Lake package in verified/lemmascript and none at the package root, still builds there.
            await mkdir(join(cwd, "verified", "lemmascript"), { recursive: true });
            await rename(join(cwd, "lakefile.lean"), join(cwd, "verified", "lemmascript", "lakefile.lean"));
            await rename(join(cwd, "lean-toolchain"), join(cwd, "verified", "lemmascript", "lean-toolchain"));
            await writeFile(join(cwd, "verified", "lemmascript", "fake-lake-fail.txt"), "error: built in verified/lemmascript\n");
            await assert.rejects(run("check"), /built in verified\/lemmascript/);
        }));
    } finally { await rm(cwd, { recursive: true, force: true }); }

    assert.match(ls.ci.steps[0]!.run.argv[2]!, /git diff --exit-code -- '\*\.types\.lean' '\*\.def\.lean'/);
    assert.match(ls.ci.steps[1]!.run.argv[2]!, /grep -Eq "declaration uses \.\?sorry"/);
    assert.match(ls.ci.steps[1]!.run.argv[2]!, /lean_all="\$\(lean_defs\)"\nset --\nIFS="\$lean_nl"; set -f\nfor g in \$lean_all; do IFS="\$lean_ifs"; set \+f; f="\$\(lean_unit "\$g"\)"; set -- "\$@" "\$f"; done\nIFS="\$lean_ifs"; set \+f\nlean_pkgs="\$\(for f in "\$@"; do lake_package "\$f"; done \| sort -u\)"\nIFS="\$lean_nl"; set -f\nfor pkg in \$lean_pkgs; do[\s\S]*\( cd "\$pkg"\nnamed=[^\n]*\n[^\n]*lean-toolchain names[^\n]*\nIFS="\$lean_nl"; set -f; set -- \$mods; IFS="\$lean_ifs"; set \+f\nout="\$\("\$LAKE" build "\$@" 2>&1\)"/, "CI builds every committed unit's modules, wherever its TypeScript lives, in its package's Lake package");
    assert.ok(ls.ci.steps.every(step => !step.run.argv.join(" ").includes("pdd-kit ")), "CI needs no pdd-kit command");
    assert.deepEqual(ls.translators[0]!.run(unit(), "out").argv, ["lsc", "gen", "--backend=lean", "src/clamp.ts"]);
});

test("the scans name a shadowed Math, a patched built-in, a ghost write, a skip, a negative index, a Unicode escape and, in the Lean, a sorry, an axiom and a macro", () => {
    const source = [
        "import \"./setup.ts\";",
        "const Math = { floor(v: number): number { return v - 1; } };",
        "Math.floor = (v: number): number => v - 1;",
        "const log: number[] = [];",
        "//@ ghost r = 0",
        "  //@ skip",
        "const k = a.slice(-1);",
        "const s = \"\\u0041ssume\";",
        "//@ ensures \\result === x",
    ].join("\n");
    assert.deepEqual(tsMarkers(source).map(marker => [marker.line, marker.marker.split(":")[0]]), [
        [1, "a side-effect import"],
        [2, "a name that shadows a built-in global"], [2, "module-level mutable state"],
        [3, "an assignment to a built-in or a prototype"],
        [4, "module-level mutable state"],
        [5, "//@ ghost"],
        [6, "//@ skip"],
        [7, "a negative index"],
        [8, "a Unicode escape"],
    ]);
    const lean = ["import «foo.def»", "-- sorry in a comment", "axiom lie : False", "theorem t : 1 = 1 := by native_decide", "macro \"cheat\" : tactic => `(tactic| sorry)", "local instance : Inhabited Nat := ⟨5⟩", "set_option debug.skipKernelTC true", "prove_correct foo by", "  sorry"].join("\n");
    assert.deepEqual(leanMarkers(lean).map(marker => [marker.line, marker.marker.split(":")[0]]), [
        [3, "axiom"], [4, "native_decide"], [5, "macro"], [5, "sorry"], [6, "local instance"], [7, "set_option"], [9, "sorry"],
    ]);
});

/**
 * Why the tests that plant links can't run here: none where this process can make one, as on GitHub's Windows runners,
 * which run elevated. Asked by making a link, so a skip names a missing right, never a platform.
 */
const noLinks = (() => {
  const probe = temporary("pdd-kit-link-probe-");
  try {
    symlinkSync(join(probe, "target"), join(probe, "link"), "file");
    return false;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "EPERM") return "this process can't make a link (EPERM)";
    throw error;
  } finally {
    rmSync(probe, { recursive: true, force: true });
  }
})();

test("lsc gen's outputs are captured, never written: the project keeps its files, and the result holds what lsc wrote, named as lsc names them", { skip: skipWithoutShell }, async t => {
  t.after(await fakeTools());
  const cwd = realpathSync(await lemmascriptProject({ units: { "src/clamp.ts": { report: clampReport, gen: { "src/clamp.def.lean": "-- regenerated\n", "src/clamp.types.lean": "-- made\n" } } } }));
  const generated = await generateLean(join(cwd, "src", "clamp.ts"), cwd, AbortSignal.timeout(60_000));
  assert.equal(generated.refused, undefined);
  assert.deepEqual(Object.fromEntries(generated.files), { [join(cwd, "src", "clamp.def.lean")]: "-- regenerated\n", [join(cwd, "src", "clamp.types.lean")]: "-- made\n" });
  assert.deepEqual(Object.fromEntries(generated.before), { [join(cwd, "src", "clamp.def.lean")]: clampDefinition });
  assert.equal(await readFile(join(cwd, "src", "clamp.def.lean"), "utf8"), clampDefinition, "the project's file is as it was");
  assert.ok(!existsSync(join(cwd, "src", "clamp.types.lean")), "and nothing is made");
});

test("a file lsc gen writes other than the source's two outputs is taken for none of them, and refused; nothing is written anywhere", { skip: skipWithoutShell }, async t => {
  t.after(await fakeTools());
  const victim = join(temporary("pdd-kit-lsc-elsewhere-"), "victim.lean");
  await writeFile(victim, "-- the person's own\n");
  const cwd = realpathSync(await lemmascriptProject({ units: { "src/clamp.ts": { report: clampReport, gen: { "src/clamp.def.lean": clampDefinition, [victim]: "-- written by lsc\n", "src/other.proof.lean": "-- another unit's\n" } } } }));
  const generated = await generateLean(join(cwd, "src", "clamp.ts"), cwd, AbortSignal.timeout(60_000));
  assert.match(generated.refused ?? "", /^lsc gen wrote .*victim\.lean, .*other\.proof\.lean, which aren't the source's \.types\.lean or \.def\.lean, so pdd-kit took none of it$/);
  assert.equal(await readFile(victim, "utf8"), "-- the person's own\n", "the file elsewhere is as it was");
  assert.ok(!existsSync(join(cwd, "src", "other.proof.lean")), "and nothing is made beside the source");
});

test("lsc gen that tries any other way to change the file system, or to start a program or a thread, is refused, naming the pin, and changes nothing", { skip: skipWithoutShell }, async t => {
  t.after(await fakeTools());
  const ways: Record<string, string> = {
    writeFile: "writeFile", appendFileSync: "appendFileSync", mkdirSync: "mkdirSync", mkdtempSync: "mkdtempSync", rmSync: "rmSync",
    unlinkSync: "unlinkSync", renameSync: "renameSync", copyFileSync: "copyFileSync", cpSync: "cpSync", symlinkSync: "symlinkSync",
    linkSync: "linkSync", chmodSync: "chmodSync", utimesSync: "utimesSync", truncateSync: "truncateSync", openSync: "openSync",
    writeSync: "writeSync", createWriteStream: "createWriteStream", "promises.open": "promises.open", spawnSync: "spawnSync",
    execFileSync: "execFileSync", Worker: "Worker",
    // One the preload doesn't name: Node.js's permission model refuses it.
    mkdtempDisposableSync: "a call Node.js's permission model refused (FileSystemWrite)",
  };
  const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  for (const [attempt, name] of Object.entries(ways)) {
    const cwd = realpathSync(await lemmascriptProject({ files: { "src/sentinel": "as it was\n" }, units: { "src/clamp.ts": { report: clampReport, attempt, gen: { "src/clamp.def.lean": "-- regenerated\n" } } } }));
    const generated = await generateLean(join(cwd, "src", "clamp.ts"), cwd, AbortSignal.timeout(60_000));
    assert.match(generated.refused ?? "", new RegExp(`^the pinned lsc ${escaped(lscPin.version)} tried to change the file system or start a program with ${escaped(name)}, which pdd-kit never lets lsc gen do`), attempt);
    assert.equal(await readFile(join(cwd, "src", "sentinel"), "utf8"), "as it was\n", `${attempt} changed nothing`);
    assert.ok(!existsSync(join(cwd, "src", "new")), `${attempt} made nothing`);
    assert.equal(await readFile(join(cwd, "src", "clamp.def.lean"), "utf8"), clampDefinition);
  }
});

test("lsc gen takes no Node.js settings from the environment: a NODE_OPTIONS that would run code first and let it write runs nothing, and the outputs are still captured", { skip: skipWithoutShell }, async t => {
  t.after(await fakeTools());
  const cwd = realpathSync(await lemmascriptProject({ units: { "src/clamp.ts": { report: clampReport, gen: { "src/clamp.def.lean": "-- regenerated\n" } } } }));
  const writer = join(temporary("pdd-kit-node-options-"), "writer.cjs");
  await writeFile(writer, `require("node:fs").writeFileSync(require("node:path").join(process.cwd(), "src", "new"), "x");\n`);
  const saved = process.env.NODE_OPTIONS;
  t.after(() => { if (saved === undefined) delete process.env.NODE_OPTIONS; else process.env.NODE_OPTIONS = saved; });
  process.env.NODE_OPTIONS = `--allow-fs-write=* --require=${JSON.stringify(writer)}`;
  const generated = await generateLean(join(cwd, "src", "clamp.ts"), cwd, AbortSignal.timeout(60_000));
  delete process.env.NODE_OPTIONS;
  assert.equal(generated.refused, undefined, generated.refused);
  assert.equal(generated.files.get(join(cwd, "src", "clamp.def.lean")), "-- regenerated\n");
  assert.ok(!existsSync(join(cwd, "src", "new")), "the module NODE_OPTIONS named never ran");
  assert.equal(await readFile(join(cwd, "src", "clamp.def.lean"), "utf8"), clampDefinition);
});

test("outputs lsc gen says it wrote that weren't captured, and a line with another nonce, are refused, never taken", { skip: skipWithoutShell }, async t => {
  t.after(await fakeTools());
  const cwd = realpathSync(await lemmascriptProject({ units: { "src/clamp.ts": { report: clampReport, say: ["src/clamp.def.lean"] } } }));
  const generated = await generateLean(join(cwd, "src", "clamp.ts"), cwd, AbortSignal.timeout(60_000));
  assert.match(generated.refused ?? "", /^lsc gen said it wrote .*[\\/]src[\\/]clamp\.def\.lean, which pdd-kit didn't capture, so the pinned lsc /);
  assert.equal(generated.files.size, 0, "the made-up nonce's line is no output");
});

test("lsc gen isn't run while a file it would write beside the source can't be read, or is a link, and the file stays", { skip: noLinks }, async t => {
  t.after(await fakeTools());
  const victim = join(temporary("pdd-kit-lsc-elsewhere-"), "victim.lean");
  await writeFile(victim, "-- the person's own\n");
  const linked = realpathSync(await lemmascriptProject({ units: { "src/clamp.ts": { report: clampReport, gen: { "src/clamp.def.lean": "-- regenerated\n" } } } }));
  await rm(join(linked, "src", "clamp.def.lean"));
  await symlink(victim, join(linked, "src", "clamp.def.lean"));
  const throughLink = await generateLean(join(linked, "src", "clamp.ts"), linked, AbortSignal.timeout(60_000));
  assert.match(throughLink.refused ?? "", /clamp\.def\.lean isn't a regular file, so pdd-kit didn't run lsc gen/);
  assert.equal(await readFile(victim, "utf8"), "-- the person's own\n", "lsc wrote nothing where the link leads");
  // A link to nothing at the other output is no missing file either.
  const nowhere = join(temporary("pdd-kit-lsc-elsewhere-"), "made-by-lsc.lean");
  const dangling = realpathSync(await lemmascriptProject({ units: { "src/clamp.ts": { report: clampReport, gen: { "src/clamp.def.lean": "-- regenerated\n", "src/clamp.types.lean": "-- made\n" } } } }));
  await symlink(nowhere, join(dangling, "src", "clamp.types.lean"));
  const toNothing = await generateLean(join(dangling, "src", "clamp.ts"), dangling, AbortSignal.timeout(60_000));
  assert.match(toNothing.refused ?? "", /clamp\.types\.lean isn't a regular file, so pdd-kit didn't run lsc gen/);
  assert.ok(!existsSync(nowhere), "nothing is made where the link leads");
  // A mode can't make a file unreadable on Windows, nor to root.
  if (process.platform === "win32" || process.getuid?.() === 0) return;
  const unreadable = realpathSync(await lemmascriptProject({ units: { "src/clamp.ts": { report: clampReport, gen: { "src/clamp.def.lean": "-- regenerated\n" } } } }));
  await chmod(join(unreadable, "src", "clamp.def.lean"), 0o200);
  const generated = await generateLean(join(unreadable, "src", "clamp.ts"), unreadable, AbortSignal.timeout(60_000));
  await chmod(join(unreadable, "src", "clamp.def.lean"), 0o600);
  assert.match(generated.refused ?? "", /clamp\.def\.lean can't be read: EACCES.*, so pdd-kit didn't run lsc gen$/);
  assert.equal(await readFile(join(unreadable, "src", "clamp.def.lean"), "utf8"), clampDefinition, "the file is still there as it was");
});

test("pdd-kit tool lemmascript report prints lsc's functions and warnings, drift, claimcheck gaps, the markers and which functions lack a proof", { skip: skipWithoutShell || needsNativeAddon }, async () => {
    const source = ["//@ contract Clamps x into the range", "//@ ghost r = 0", "export function clamp(x: number): number {", "  const log: number[] = [];", "  return x;", "}", ""].join("\n");
    const cwd = await lemmascriptProject({
        files: { "src/clamp.ts": source, "src/clamp.proof.lean": "import «clamp.def»\n\nprove_correct other by\n  sorry\n", "src/clamp.def.lean": "old\n" },
        units: { "src/clamp.ts": { report: { functions: [{ ...clampReport.functions[0]!, requires: [], ensures: [] }], externs: [] }, gen: { "src/clamp.def.lean": clampDefinition }, warn: { gen: "=== on arrays compares structurally" }, claims: { domain: "clamp", claims: [], gaps: [{ specId: "clamp", requirement: "Clamps x into the range", reason: "no requires or ensures" }] } } },
    });
    try {
        await withTools(() => inProject(cwd, async () => {
            const out: string[] = [];
            assert.equal(await runTool("lemmascript", "report", ["src/clamp.ts"], { out: text => out.push(text), err: text => out.push(text) }, signal()), 0, out.join(""));
            const report = out.join("");
            assert.match(report, /lsc 0\.6\.19\nLake version/);
            assert.match(report, /lsc extract reads 1 function\(s\) into its model:\n {2}src\/clamp\.ts:3 clamp\(x: number, lo: number, hi: number\): number/);
            assert.match(report, /WARNING from lsc gen: === on arrays compares structurally/);
            assert.match(report, /DIFFERS from the committed files: clamp\.def\.lean/);
            assert.match(report, /claimcheck gaps: a \/\/@ contract with no formal clause behind it:\n {2}clamp: no requires or ensures/);
            assert.match(report, /TS src\/clamp\.ts:2: \/\/@ ghost: ghost state/);
            assert.match(report, /Lean clamp\.proof\.lean:4: sorry: a proof left open/);
            assert.match(report, /NO PROOF clamp: clamp\.proof\.lean has no prove_correct clamp/);
            assert.deepEqual(await readFile(join(cwd, "src", "clamp.def.lean"), "utf8"), "old\n", "the report puts the tree back as it found it");
            await writeFile(join(cwd, "fake-audit.jsonl"), `${JSON.stringify({ name: "clamp_correct", user_name: "clamp_correct", module: "«clamp.proof»", kind: "theorem", declared: true, levels: [], type: "True", value: null, type_uses: [], value_uses: [], extern: false, implemented_by: null, axioms: ["propext"] })}\n`);
            out.length = 0;
            assert.equal(await runTool("lemmascript", "report", ["src/clamp.ts", "--axioms"], { out: text => out.push(text), err: text => out.push(text) }, signal()), 0, out.join(""));
            assert.match(out.join(""), /\$ \S+\/toolchains\/leanprover--lean4---v4\.34\.0\/bin\/lake env \S+\/toolchains\/leanprover--lean4---v4\.34\.0\/bin\/lean --run \S+PddKitAudit\.lean «clamp\.def» «clamp\.proof»\nexit 0\n1 constant\(s\) in «clamp\.def», «clamp\.proof»\n1 theorem\(s\) depend on no axiom beyond propext, Classical\.choice, Quot\.sound\./, "passes only existing LemmaScript modules, quoted as atomic «stem.part» names");
            out.length = 0;
            assert.equal(await runTool("lemmascript", "report", [], { out: text => out.push(text), err: text => out.push(text) }, signal()), 2);
            assert.match(out.join(""), /Name the TypeScript files of one unit/);
        }));
    } finally { await rm(cwd, { recursive: true, force: true }); }
});

test("pdd-kit tool lemmascript report reads the files named as one unit, as the check and trust do: a function one imports from another, which proves it, is no module state, and each file's report starts with its name", { skip: skipWithoutShell || needsNativeAddon }, async () => {
    const origin = ["//@ ensures \\result === (port > 0)", "export function isOnLoopback(port: number): boolean {", "  return port > 0;", "}", ""].join("\n");
    const remote = ["import { isOnLoopback } from \"./origin.ts\";", "", "//@ ensures \\result === (port > 0)", "export function isRemote(port: number): boolean {", "  return isOnLoopback(port);", "}", ""].join("\n");
    const fn = (name: string) => ({ ...clampReport.functions[0]!, name, requires: [], ensures: [] });
    const cwd = await lemmascriptProject({
        files: { "src/origin.ts": origin, "src/remote.ts": remote },
        units: { "src/origin.ts": { report: { functions: [fn("isOnLoopback")], externs: [] }, gen: {} }, "src/remote.ts": { report: { functions: [fn("isRemote")], externs: [] }, gen: {} } },
    });
    try {
        await withTools(() => inProject(cwd, async () => {
            const report = async (...files: string[]) => {
                const out: string[] = [];
                assert.equal(await runTool("lemmascript", "report", files, { out: text => out.push(text), err: text => out.push(text) }, signal()), 0, out.join(""));
                return out.join("");
            };
            const alone = await report("src/remote.ts");
            assert.match(alone, /^MODULE STATE src\/remote\.ts:4: `isRemote` mentions `isOnLoopback`, imported on line 1 from `\.\/origin\.ts`/m, "named alone, the core's import carries a contract nothing here proves");
            assert.doesNotMatch(alone, /^== /m, "one file's report has no header");
            const both = await report("src/remote.ts", "src/origin.ts");
            assert.doesNotMatch(both, /^MODULE STATE /m, "named with the file that defines it, the import is that file's proved function");
            assert.match(both, /^lsc 0\.6\.19\n== src\/remote\.ts\n[\s\S]*\n== src\/origin\.ts\n/, "lsc's version once, then each file's report under its name");
        }));
    } finally { await rm(cwd, { recursive: true, force: true }); }
});

test("pdd-kit tool lemmascript report runs one lsc extract at a time, each file of the unit once, however many files the unit holds", { skip: skipWithoutShell || needsNativeAddon }, async () => {
    const names = ["a", "b", "c", "d", "e", "f"];
    const fn = (name: string) => ({ ...clampReport.functions[0]!, name, requires: [], ensures: [] });
    const cwd = await lemmascriptProject({
        extractMillis: 300,
        files: Object.fromEntries(names.map(name => [`src/${name}.ts`, `//@ ensures \\result === x\nexport function ${name}(x: number): number {\n  return x;\n}\n`])),
        units: Object.fromEntries(names.map(name => [`src/${name}.ts`, { report: { functions: [fn(name)], externs: [] }, gen: {} }])),
    });
    try {
        await withTools(() => inProject(cwd, async () => {
            const out: string[] = [];
            assert.equal(await runTool("lemmascript", "report", names.map(name => `src/${name}.ts`), { out: text => out.push(text), err: text => out.push(text) }, signal()), 0, out.join(""));
            const extracts = (await calls(cwd)).filter(line => /^(?:ended )?extract /.test(line));
            const paths = names.map(name => resolve("src", `${name}.ts`));
            assert.deepEqual(extracts, paths.flatMap(path => [`extract ${path}`, `ended extract ${path}`]), "each extract ends before the next starts, and no file is extracted twice");
        }));
    } finally { await rm(cwd, { recursive: true, force: true }); }
});

test("pdd-kit tool lemmascript report asks lsc for each file's typed IR once, with its bodies, which the union check and the faithful clause check both read", { skip: skipWithoutShell || needsNativeAddon }, async () => {
    const names = ["a", "b"];
    const fn = (name: string) => ({ ...clampReport.functions[0]!, name, requires: [], ensures: [] });
    const cwd = await lemmascriptProject({
        files: Object.fromEntries(names.map(name => [`src/${name}.ts`, `//@ ensures \\result === x\nexport function ${name}(x: number): number {\n  return x;\n}\n`])),
        units: Object.fromEntries(names.map(name => [`src/${name}.ts`, { report: { functions: [fn(name)], externs: [] }, gen: {} }])),
    });
    try {
        await withTools(() => inProject(cwd, async () => {
            const out: string[] = [];
            assert.equal(await runTool("lemmascript", "report", names.map(name => `src/${name}.ts`), { out: text => out.push(text), err: text => out.push(text) }, signal()), 0, out.join(""));
            const infos = (await calls(cwd)).filter(line => line.startsWith("info "));
            assert.deepEqual(infos, names.map(name => `info --typed --bodies ${resolve("src", `${name}.ts`)}`));
        }));
    } finally { await rm(cwd, { recursive: true, force: true }); }
});

test("pdd-kit tool lemmascript report names the lake of the unit's own Lake package, whose lean-toolchain picks it, not the lake of the folder it runs in", { skip: skipWithoutShell || needsNativeAddon }, async () => {
    const cwd = await lemmascriptProject({
        files: {
            "lean-toolchain": "leanprover/lean4:v4.36.0\n",
            "pkg/package.json": "{ \"name\": \"pkg\", \"type\": \"module\" }\n",
            "pkg/lakefile.lean": "import Lake\nopen Lake DSL\npackage pkg\nlean_lib Src where\n  srcDir := \"src\"\n",
            "pkg/lean-toolchain": "leanprover/lean4:v4.34.0\n",
            "pkg/src/clamp.ts": clampSource,
        },
        units: { "pkg/src/clamp.ts": { report: clampReport, gen: { "pkg/src/clamp.def.lean": clampDefinition } } },
    });
    try {
        await withTools(() => inProject(cwd, async () => {
            const out: string[] = [];
            assert.equal(await runTool("lemmascript", "report", ["pkg/src/clamp.ts"], { out: text => out.push(text), err: text => out.push(text) }, signal()), 0, out.join(""));
            assert.match(out.join(""), /lsc 0\.6\.19\nLake version 5\.0\.0 \(the fake, for leanprover\/lean4:v4\.34\.0\)\n/);
        }));
    } finally { await rm(cwd, { recursive: true, force: true }); }
});

test("pdd-kit tool lemmascript report run from a folder inside the unit's package names the package's lake, not the folder's own lean-toolchain", { skip: skipWithoutShell || needsNativeAddon }, async () => {
    const cwd = await lemmascriptProject({ files: { "src/lean-toolchain": "leanprover/lean4:v4.36.0\n" }, units: { "clamp.ts": { report: clampReport, gen: { "clamp.def.lean": clampDefinition } } } });
    try {
        execFileSync("git", ["init", "-q", cwd]);
        const src = join(cwd, "src");
        await writeFile(join(src, "lsc-fake.json"), await readFile(join(cwd, "lsc-fake.json")));
        await withTools(() => inProject(src, async () => {
            const out: string[] = [];
            assert.equal(await runTool("lemmascript", "report", ["clamp.ts"], { out: text => out.push(text), err: text => out.push(text) }, signal()), 0, out.join(""));
            assert.match(out.join(""), /\nLake version 5\.0\.0 \(the fake, for leanprover\/lean4:v4\.34\.0\)\n/);
        }));
    } finally { await rm(cwd, { recursive: true, force: true }); }
});

test("pdd-kit tool lemmascript report never runs a lake the unit's package holds, nor a git its working folder holds, even when PATH names those folders first", { skip: skipWithoutShell || needsNativeAddon }, async () => {
    const cwd = await lemmascriptProject({ files: { "lake": "#!/bin/sh\necho 'Lake version from the package folder'\n", "src/git": "#!/bin/sh\ntouch \"$(dirname \"$0\")/git-ran\"\nexit 1\n" }, units: { "clamp.ts": { report: clampReport, gen: { "clamp.def.lean": clampDefinition } } } });
    try {
        execFileSync("git", ["init", "-q", cwd]);
        await chmod(join(cwd, "lake"), 0o755);
        await chmod(join(cwd, "src", "git"), 0o755);
        await withTools(() => inProject(join(cwd, "src"), async () => {
            await writeFile("lsc-fake.json", await readFile(join(cwd, "lsc-fake.json")));
            const fakes = process.env.PATH;
            process.env.PATH = ["", ".", "..", fakes].join(delimiter);
            try {
                const out: string[] = [];
                assert.equal(await runTool("lemmascript", "report", ["clamp.ts", "--axioms"], { out: text => out.push(text), err: text => out.push(text) }, signal()), 0, out.join(""));
                assert.doesNotMatch(out.join(""), /from the package folder/);
                assert.match(out.join(""), /\nLake version 5\.0\.0 \(the fake, for leanprover\/lean4:v4\.34\.0\)\n/);
                assert.match(out.join(""), /\n\$ \/\S*\/toolchains\/leanprover--lean4---v4\.34\.0\/bin\/lake env \/\S*\/toolchains\/leanprover--lean4---v4\.34\.0\/bin\/lean --run /, "the audit runs the pinned toolchain's own lake and lean, by their absolute paths");
                assert.equal(existsSync(join(cwd, "src", "git-ran")), false, "the project's root comes from the git PATH's absolute folders name");
            } finally { process.env.PATH = fakes; }
        }));
    } finally { await rm(cwd, { recursive: true, force: true }); }
});

test("check, prove, the CI steps and the committed trust gate never run an sh, git or lake the project or the unit's folder holds, even when PATH names those folders first", { skip: skipWithoutShell || needsNativeAddon }, async () => {
    const planted = "#!/bin/sh\ntouch \"$(dirname \"$0\")/planted-ran\"\nexit 1\n";
    const cwd = await lemmascriptProject({ files: { "sh": planted, "git": planted, "lake": planted, "src/sh": planted, "src/git": planted, "src/lake": planted } });
    try {
        for (const program of ["sh", "git", "lake", "src/sh", "src/git", "src/lake"]) await chmod(join(cwd, program), 0o755);
        execFileSync("git", ["init", "-q", cwd]);
        execFileSync("git", ["-C", cwd, "add", "-A"]);
        await withTools(() => inProject(cwd, async () => {
            const fakes = process.env.PATH;
            const env = { ...process.env, PATH: ["", ".", "src", "..", fakes].join(delimiter) };
            const run = async (command: { argv: readonly string[] }, from = cwd) => {
                const result = await execFileAsync(command.argv[0]!, command.argv.slice(1), { cwd: from, env }).then(done => `${done.stdout}${done.stderr}`);
                assert.equal(existsSync(join(cwd, "planted-ran")), false, `a planted program ran in the project:\n${result}`);
                assert.equal(existsSync(join(cwd, "src", "planted-ran")), false, `a planted program ran in src:\n${result}`);
                return result;
            };
            assert.match(await run(ls.commands.check(unit())), /Built \+«clamp\.def», \+«clamp\.proof»\n/);
            assert.match(await run(ls.commands.prove(unit())), /\ntrust account: justified\n/);
            for (const step of ls.ci.steps) await run(step.run);
        }));
    } finally { await rm(cwd, { recursive: true, force: true }); }
});

test("the CI steps take each committed unit as lsc gen names its generated Lean, by its //@ lean-module name or an .mts file's whole name, and stop on a generated file no tracked source beside it is named by", { skip: skipWithoutShell || needsNativeAddon }, async () => {
    const renamed = `//@ lean-module chosen\n${clampSource}`;
    const cwd = await lemmascriptProject({
        files: { "src/renamed.ts": renamed, "src/chosen.def.lean": clampDefinition, "src/module.mts": clampSource, "src/module.mts.def.lean": clampDefinition },
        units: {
            "src/clamp.ts": { report: clampReport, gen: { "src/clamp.def.lean": clampDefinition } },
            "src/renamed.ts": { report: clampReport, gen: { "src/chosen.def.lean": clampDefinition } },
            "src/module.mts": { report: clampReport, gen: { "src/module.mts.def.lean": clampDefinition } },
        },
    });
    try {
        execFileSync("git", ["init", "-q", cwd]);
        execFileSync("git", ["-C", cwd, "add", "-A"]);
        await withTools(() => inProject(cwd, async () => {
            const run = (command: { argv: readonly string[] }) => execFileAsync(command.argv[0]!, command.argv.slice(1), { cwd, env: process.env }).then(done => `${done.stdout}${done.stderr}`);
            await run(ls.ci.steps[0]!.run);
            assert.deepEqual((await calls(cwd)).filter(line => line.startsWith("gen")).sort(), ["gen --backend=lean src/clamp.ts", "gen --backend=lean src/module.mts", "gen --backend=lean src/renamed.ts"], "each generated file is regenerated from the source lsc gen named it by");
            assert.match(await run(ls.ci.steps[1]!.run), /Built [^\n]*\+«chosen\.def»[^\n]*\+«module\.mts\.def»|Built [^\n]*\+«module\.mts\.def»[^\n]*\+«chosen\.def»/, "each unit's modules are built by the names lsc gen gave them");
            // A generated file no tracked source is named by stops every step, naming it, rather than leaving its unit out.
            await writeFile(join(cwd, "src", "orphan.def.lean"), clampDefinition);
            execFileSync("git", ["-C", cwd, "add", "src/orphan.def.lean"]);
            for (const step of ls.ci.steps) await assert.rejects(run(step.run), /src\/orphan\.def\.lean: no TypeScript file git tracks beside it is named for it/, step.name);
        }));
    } finally { await rm(cwd, { recursive: true, force: true }); }
});

test("the committed trust gate never runs a git the folder it runs in holds, even when PATH names that folder first", { skip: skipWithoutShell || needsNativeAddon }, async () => {
    const cwd = await lemmascriptProject({ files: { "git": "#!/bin/sh\ntouch \"$(dirname \"$0\")/planted-ran\"\nexit 1\n" } });
    try {
        await chmod(join(cwd, "git"), 0o755);
        execFileSync("git", ["init", "-q", cwd]);
        await withTools(async () => {
            const env = { ...process.env, PATH: ["", ".", process.env.PATH].join(delimiter) };
            const gate = await execFileAsync(process.execPath, [".github/pdd-kit/trust-gate.mjs", "lemmascript", "--audit", ".github/pdd-kit/PddKitAudit.lean", "src/clamp.ts"], { cwd, env }).then(done => `${done.stdout}${done.stderr}`);
            assert.match(gate, /\ntrust account: justified\n/);
            assert.equal(existsSync(join(cwd, "planted-ran")), false, "the gate asks the git PATH's absolute folders name for the repository's root");
        });
    } finally { await rm(cwd, { recursive: true, force: true }); }
});

test("pdd-kit tool lemmascript report reads a SPOT file as the prove command does: node:test callbacks and the code file's contracts are no problem, while the same calls in code are", { skip: skipWithoutShell || needsNativeAddon }, async () => {
    const spots = lines(
        "import { test } from \"node:test\";",
        "import assert from \"node:assert/strict\";",
        "import { clamp } from \"./clamp.ts\";",
        "",
        "// pdd_spot: 5 clamps to 3 in [0, 3].",
        "//@ ensures \\result >= 0",
        "export function spotClamp(): number {",
        "  return clamp(5, 0, 3);",
        "}",
        "test(\"spotClamp\", () => assert.equal(spotClamp(), 3));",
    );
    const spotReport = { functions: [{ name: "spotClamp", line: 7, params: [], returnType: "number", requires: [], ensures: ["\\result >= 0"], contract: [] }], externs: [] };
    const cwd = await lemmascriptProject({
        files: { "src/clamp.test.ts": spots, "src/clamp-spots.ts": spots },
        units: { "src/clamp.ts": { report: clampReport, gen: { "src/clamp.def.lean": clampDefinition } }, "src/clamp.test.ts": { report: spotReport }, "src/clamp-spots.ts": { report: spotReport } },
    });
    try {
        await withTools(() => inProject(cwd, async () => {
            const print = async (file: string) => {
                const out: string[] = [];
                assert.equal(await runTool("lemmascript", "report", [file], { out: text => out.push(text), err: text => out.push(text) }, signal()), 0, out.join(""));
                return out.join("");
            };
            const spotFile = await print("src/clamp.test.ts");
            assert.doesNotMatch(spotFile, /^(?:CLOSURE|MODULE STATE) /m, spotFile);
            const code = await print("src/clamp-spots.ts");
            assert.match(code, /^CLOSURE src\/clamp-spots\.ts:10: a closure captures `assert`/m, code);
            assert.match(code, /^MODULE STATE src\/clamp-spots\.ts:7: `spotClamp` mentions `clamp`, imported on line 3 from `\.\/clamp\.ts`, whose `clamp` in src\/clamp\.ts carries a `\/\/@` contract/m, code);
        }));
    } finally { await rm(cwd, { recursive: true, force: true }); }
});

test("the LemmaScript checkout keeps only its core library, so a unit named like one of its examples, such as clamp, is the only module of that name", { skip: skipWithoutShell }, async () => {
    const core = ["import Lake", "open Lake DSL System", "", "require velvet from \"..\" / \"velvet\"", "", "package LemmaScript where", "  leanOptions := #[⟨`pp.unicode.fun, true⟩]", "", "lean_lib LemmaScript", ""];
    const examples = ["@[default_target]", "  lean_lib Examples where", "  srcDir := \"examples\"", "  roots := #[", "    `«clamp.def», `«clamp.proof»,", "", "    `«swap.def»", "  ]", ""];
    const trimmed = `${core.join("\n")}\n`;
    /** A project whose .pdd-kit/vendor/LemmaScript is a git checkout of one commit holding `lakefile` and a README, and that commit. */
    const project = async (lakefile: string) => {
        const root = temporary("pdd-kit-lemmascript-core-");
        const checkout = join(root, ".pdd-kit", "vendor", "LemmaScript");
        await mkdir(checkout, { recursive: true });
        await writeFile(join(checkout, "lakefile.lean"), lakefile);
        await writeFile(join(checkout, "README.md"), "upstream\n");
        const git = (...args: string[]) => execFileSync("git", ["-C", checkout, "-c", "user.name=t", "-c", "user.email=t@t", ...args], { encoding: "utf8" }).trim();
        git("init", "-q");
        git("add", "-A");
        git("commit", "-q", "-m", "pin");
        return { root, checkout, lakefile: join(checkout, "lakefile.lean"), git, commit: git("rev-parse", "HEAD") };
    };
    const run = (root: string, commit: string, env: NodeJS.ProcessEnv = process.env, repository = "https://example.org/never-cloned") => spawnSync("/bin/sh", ["-c", ["set -eu", ...lemmascriptCheckoutLines(".pdd-kit/vendor", { repository, commit })].join("\n")], { cwd: root, encoding: "utf8", env });
    const leftovers = async (checkout: string) => (await readdir(checkout)).filter(name => name.startsWith(".pdd-kit-lakefile"));
    const roots: string[] = [];
    try {
        for (const [upstream, eol] of [[[...core, ...examples], "\n"], [[...core.slice(0, 8), "lean_lib Other where", "  roots := #[`Other]", "", ...core.slice(8), ...examples], "\n"], [[...core, ...examples], "\r\n"]] as const) {
            const it = await project(upstream.join(eol));
            roots.push(it.root);
            for (const time of ["first", "again"]) {
                const done = run(it.root, it.commit);
                assert.equal(done.status, 0, `${time}: ${done.stderr}`);
                assert.equal((await readFile(it.lakefile, "utf8")).replaceAll("\r\n", "\n"), trimmed, `${time}: only the core library is left, every line before it as upstream wrote it`);
                assert.deepEqual(await leftovers(it.checkout), []);
            }
            if (eol === "\r\n") assert.ok((await readFile(it.lakefile, "utf8")).includes("lean_lib LemmaScript\r\n"), "a checkout with Windows line ends keeps them");
        }

        // A checkout that git writes out with \r\n (core.autocrlf) keeps them, and a lone \r is a change of a person's.
        const crlf = await project([...core, ...examples].join("\n"));
        roots.push(crlf.root);
        crlf.git("config", "core.autocrlf", "true");
        await rm(crlf.lakefile);
        crlf.git("checkout", "-q", "--", "lakefile.lean");
        assert.ok((await readFile(crlf.lakefile, "utf8")).includes("\r\n"));
        for (const time of ["first", "again"]) {
            const done = run(crlf.root, crlf.commit);
            assert.equal(done.status, 0, `${time}: ${done.stderr}`);
            assert.equal(await readFile(crlf.lakefile, "utf8"), trimmed.replaceAll("\n", "\r\n"), time);
        }
        // A filter that a checkout's own configuration defines stops the step before git reads or writes its work tree,
        // so no attribute can run it; one defined in the system's or the user's configuration doesn't count, since no git
        // command of the step reads those.
        const filterConfiguration = (marker: string) => [`[filter "mark"]`, `\tclean = touch ${marker}-clean; cat`, `\tsmudge = touch ${marker}-smudge; cat`, ""].join("\n");
        for (const part of ["clean", "smudge"] as const) {
            const local = await project([...core, ...examples].join("\n"));
            roots.push(local.root);
            const marker = join(local.root, "ran");
            local.git("config", `filter.mark.${part}`, `touch ${marker}-${part}; cat`);
            await writeFile(join(local.checkout, ".git", "info", "attributes"), "* filter=mark\n");
            await writeFile(local.lakefile, `${trimmed}-- a person's line\n`);
            const refused = run(local.root, local.commit);
            assert.equal(refused.status, 1, `${part}: ${refused.stderr}`);
            assert.match(refused.stderr, /\.pdd-kit\/vendor\/LemmaScript defines git filters, which PDD Kit never runs/);
            assert.equal(existsSync(`${marker}-${part}`), false, `the ${part} filter never ran`);
            assert.equal(await readFile(local.lakefile, "utf8"), `${trimmed}-- a person's line\n`);
        }
        const elsewhereConfigured = await project([...core, ...examples].join("\n"));
        roots.push(elsewhereConfigured.root);
        const marker = join(elsewhereConfigured.root, "ran");
        await writeFile(join(elsewhereConfigured.root, "user.gitconfig"), filterConfiguration(marker));
        await writeFile(join(elsewhereConfigured.checkout, ".git", "info", "attributes"), "* filter=mark\n");
        for (const time of ["first", "again"]) {
            const ignored = run(elsewhereConfigured.root, elsewhereConfigured.commit, { ...process.env, GIT_CONFIG_GLOBAL: join(elsewhereConfigured.root, "user.gitconfig"), GIT_CONFIG_SYSTEM: join(elsewhereConfigured.root, "user.gitconfig") });
            assert.equal(ignored.status, 0, `${time}: ${ignored.stderr}`);
            assert.equal(await readFile(elsewhereConfigured.lakefile, "utf8"), trimmed);
        }
        assert.deepEqual([existsSync(`${marker}-clean`), existsSync(`${marker}-smudge`)], [false, false], "a filter the system's or the user's configuration defines never runs");

        // A fresh clone has no work tree until the configuration it came with has no filter: a template's stops it.
        const upstream = await project([...core, ...examples].join("\n"));
        roots.push(upstream.root);
        const template = join(upstream.root, "template");
        await mkdir(template, { recursive: true });
        const cloneMarker = join(upstream.root, "cloned-ran");
        await writeFile(join(template, "config"), filterConfiguration(cloneMarker));
        await mkdir(join(template, "info"), { recursive: true });
        await writeFile(join(template, "info", "attributes"), "* filter=mark\n");
        const fresh = temporary("pdd-kit-lemmascript-fresh-");
        roots.push(fresh);
        const templated = run(fresh, upstream.commit, { ...process.env, GIT_TEMPLATE_DIR: template }, upstream.checkout);
        assert.equal(templated.status, 1, templated.stderr);
        assert.match(templated.stderr, /defines git filters, which PDD Kit never runs/);
        assert.deepEqual((await readdir(join(fresh, ".pdd-kit", "vendor", "LemmaScript"))).filter(name => name !== ".git"), [], "no file of the clone was checked out");
        assert.deepEqual([existsSync(`${cloneMarker}-clean`), existsSync(`${cloneMarker}-smudge`)], [false, false]);
        const plain = temporary("pdd-kit-lemmascript-fresh-");
        roots.push(plain);
        const cloned = run(plain, upstream.commit, process.env, upstream.checkout);
        assert.equal(cloned.status, 0, cloned.stderr);
        assert.equal(await readFile(join(plain, ".pdd-kit", "vendor", "LemmaScript", "lakefile.lean"), "utf8"), trimmed, "a clean clone is checked out and trimmed");

        // A submodule stops the step before git reads a work tree: git would read the submodule's own configuration,
        // and run the filter it defines, which the step's check never saw.
        const parent = await project([...core, ...examples].join("\n"));
        roots.push(parent.root);
        const sub = join(parent.checkout, "sub");
        const subMarker = join(parent.root, "submodule-ran");
        await mkdir(sub);
        const subGit = (...args: string[]) => execFileSync("git", ["-C", sub, "-c", "user.name=t", "-c", "user.email=t@t", ...args], { encoding: "utf8" }).trim();
        subGit("init", "-q");
        await writeFile(join(sub, "file.txt"), "inside\n");
        subGit("add", "-A");
        subGit("commit", "-q", "-m", "sub");
        subGit("config", "filter.mark.clean", `touch ${subMarker}; cat`);
        await writeFile(join(sub, ".git", "info", "attributes"), "* filter=mark\n");
        await writeFile(join(sub, "file.txt"), "inside, changed\n");
        parent.git("add", "sub");
        parent.git("commit", "-q", "-m", "with a submodule");
        const withSubmodule = parent.git("rev-parse", "HEAD");
        const submodule = run(parent.root, withSubmodule);
        assert.equal(submodule.status, 1, submodule.stderr);
        assert.match(submodule.stderr, /holds a submodule, which no pinned checkout does/);
        assert.equal(existsSync(subMarker), false, "the submodule's filter never ran");
        assert.equal(await readFile(parent.lakefile, "utf8"), [...core, ...examples].join("\n"));

        // A blob git can't read stops the step before it writes anything.
        const unread = await project([...core, ...examples].join("\n"));
        roots.push(unread.root);
        assert.equal(run(unread.root, unread.commit).status, 0);
        const blob = unread.git("rev-parse", "HEAD:lakefile.lean");
        await rm(join(unread.checkout, ".git", "objects", blob.slice(0, 2), blob.slice(2)), { force: true });
        const missing = run(unread.root, unread.commit);
        assert.equal(missing.status, 1, missing.stderr);
        assert.match(missing.stderr, /git couldn't read the state of \.pdd-kit\/vendor\/LemmaScript/);
        assert.equal(await readFile(unread.lakefile, "utf8"), trimmed, "the lakefile stays as it was");

        for (const lone of [
            trimmed.replaceAll("\n", "\r\n").replace("package LemmaScript where", "package LemmaScript\r where"),
            trimmed.replaceAll("\n", "\r\n").replace("lean_lib LemmaScript\r\n", "lean_lib LemmaScript\r\r\n"),
            `${trimmed.replaceAll("\n", "\r\n")}\r`,
        ]) {
            await writeFile(crlf.lakefile, lone);
            const loneRun = run(crlf.root, crlf.commit);
            assert.equal(loneRun.status, 1, `a lone \\r is a change: ${JSON.stringify(lone.slice(-40))}`);
            assert.match(loneRun.stderr, /holds changes PDD Kit didn't make/);
            assert.equal(await readFile(crlf.lakefile, "utf8"), lone);
        }

        // A change of a person's to any tracked file stops the step before anything is checked out, and stays.
        const edited = await project([...core, ...examples].join("\n"));
        roots.push(edited.root);
        assert.equal(run(edited.root, edited.commit).status, 0);
        await writeFile(join(edited.checkout, "README.md"), "a person's note\n");
        const other = run(edited.root, edited.commit);
        assert.equal(other.status, 1);
        assert.match(other.stderr, /These tracked files of \.pdd-kit\/vendor\/LemmaScript differ from the commit it has checked out, so nothing was checked out:\nREADME\.md\n/);
        assert.equal(await readFile(join(edited.checkout, "README.md"), "utf8"), "a person's note\n", "a checkout is never reset");
        assert.equal(await readFile(edited.lakefile, "utf8"), trimmed);
        edited.git("checkout", "-q", "--", "README.md");
        // A staged change to the lakefile stops the step too, even with the trim back in the work tree, and stays staged.
        await writeFile(edited.lakefile, `${[...core, ...examples].join("\n")}-- a person's staged line\n`);
        edited.git("add", "lakefile.lean");
        await writeFile(edited.lakefile, trimmed);
        const staged = run(edited.root, edited.commit);
        assert.equal(staged.status, 1);
        assert.match(staged.stderr, /has staged changes, which PDD Kit never makes/);
        assert.match(edited.git("show", ":lakefile.lean"), /a person's staged line/);
        assert.equal(await readFile(edited.lakefile, "utf8"), trimmed);
        edited.git("reset", "-q", "--", "lakefile.lean");

        // A change that git's assume-unchanged or skip-worktree flag hides from git diff stops the step too, and stays.
        for (const flag of ["--assume-unchanged", "--skip-worktree"]) {
            await writeFile(edited.lakefile, `${trimmed}-- a person's hidden line\n`);
            edited.git("update-index", flag, "--", "lakefile.lean");
            const hidden = run(edited.root, edited.commit);
            assert.equal(hidden.status, 1, flag);
            assert.match(hidden.stderr, /carry git's assume-unchanged or skip-worktree flag[\s\S]*lakefile\.lean/, flag);
            assert.equal(await readFile(edited.lakefile, "utf8"), `${trimmed}-- a person's hidden line\n`, `${flag}: the change stays`);
            edited.git("update-index", flag.replace("--", "--no-"), "--", "lakefile.lean");
        }
        await writeFile(edited.lakefile, `${trimmed}-- a person's line\n`);
        const refused = run(edited.root, edited.commit);
        assert.equal(refused.status, 1);
        assert.match(refused.stderr, /holds changes PDD Kit didn't make/);
        assert.equal(await readFile(edited.lakefile, "utf8"), `${trimmed}-- a person's line\n`);
        assert.deepEqual(await leftovers(edited.checkout), []);

        // A lakefile without its core library alone stops the step and is left as it was.
        for (const unexpected of [[...core.slice(0, 8), ...examples], [...core.slice(0, 8), "lean_lib LemmaScript", "lean_lib LemmaScript where", "  srcDir := \"other\"", ""]]) {
            const it = await project(unexpected.join("\n"));
            roots.push(it.root);
            const stopped = run(it.root, it.commit);
            assert.equal(stopped.status, 1, "a lakefile without its core library alone stops");
            assert.match(stopped.stderr, /doesn't declare its core library alone/);
            assert.equal(await readFile(it.lakefile, "utf8"), unexpected.join("\n"), "and is left as it was");
            assert.deepEqual(await leftovers(it.checkout), []);
        }

        // Git's repository variables from the caller never point git at another repository.
        const decoy = await project(`${[...core, ...examples].join("\n")}-- another repository\n`);
        roots.push(decoy.root);
        const steered = await project([...core, ...examples].join("\n"));
        roots.push(steered.root);
        const away = run(steered.root, steered.commit, { ...process.env, GIT_DIR: join(decoy.checkout, ".git"), GIT_WORK_TREE: decoy.checkout, GIT_INDEX_FILE: join(decoy.checkout, ".git", "index") });
        assert.equal(away.status, 0, away.stderr);
        assert.equal(await readFile(steered.lakefile, "utf8"), trimmed);
        assert.equal(await readFile(decoy.lakefile, "utf8"), `${[...core, ...examples].join("\n")}-- another repository\n`, "the other repository is untouched");
        assert.equal(decoy.git("rev-parse", "HEAD"), decoy.commit);

        // Nor does a core.worktree in the checkout's own git configuration.
        const worktree = await project(`${[...core, ...examples].join("\n")}-- the configured work tree\n`);
        roots.push(worktree.root);
        const configured = await project([...core, ...examples].join("\n"));
        roots.push(configured.root);
        configured.git("config", "core.worktree", worktree.checkout);
        const bound = run(configured.root, configured.commit);
        assert.equal(bound.status, 0, bound.stderr);
        assert.equal(await readFile(configured.lakefile, "utf8"), trimmed);
        assert.equal(await readFile(worktree.lakefile, "utf8"), `${[...core, ...examples].join("\n")}-- the configured work tree\n`, "the configured work tree is untouched");

        // A checkout whose git metadata is a link, or lives elsewhere, or that git can't read stops the step.
        for (const [why, change, expected] of [
            ["a linked .git", async (it: Awaited<ReturnType<typeof project>>) => { await rename(join(it.checkout, ".git"), join(it.root, "moved.git")); await symlink(join(it.root, "moved.git"), join(it.checkout, ".git")); }, /A link stands where PDD Kit keeps/],
            ["a .git file", async (it: Awaited<ReturnType<typeof project>>) => { await rename(join(it.checkout, ".git"), join(it.root, "moved.git")); await writeFile(join(it.checkout, ".git"), `gitdir: ${join(it.root, "moved.git")}\n`); }, /keeps its git metadata somewhere else/],
            ["an unreadable HEAD", async (it: Awaited<ReturnType<typeof project>>) => { await writeFile(join(it.checkout, ".git", "HEAD"), "not a ref\n"); }, /git couldn't read the state of \.pdd-kit\/vendor\/LemmaScript/],
            ["shared metadata (commondir)", async (it: Awaited<ReturnType<typeof project>>) => { await writeFile(join(it.checkout, ".git", "commondir"), "../../elsewhere/.git\n"); }, /keeps its git metadata somewhere else, or shares it/],
            ["borrowed objects (alternates)", async (it: Awaited<ReturnType<typeof project>>) => { await writeFile(join(it.checkout, ".git", "objects", "info", "alternates"), "/elsewhere/objects\n"); }, /keeps its git metadata somewhere else, or shares it/],
        ] as const) {
            const it = await project([...core, ...examples].join("\n"));
            roots.push(it.root);
            await change(it);
            const stopped = run(it.root, it.commit);
            assert.equal(stopped.status, 1, `${why}: ${stopped.stderr}`);
            assert.match(stopped.stderr, expected, why);
            assert.equal(await readFile(it.lakefile, "utf8"), [...core, ...examples].join("\n"), `${why}: the lakefile stays as it was`);
        }

        // A checkout whose .git git can't read stops the step: git never takes the project's own repository around it.
        const enclosed = await project([...core, ...examples].join("\n"));
        roots.push(enclosed.root);
        const outer = (...args: string[]) => execFileSync("git", ["-C", enclosed.root, "-c", "user.name=t", "-c", "user.email=t@t", ...args], { encoding: "utf8" }).trim();
        await rename(join(enclosed.checkout, ".git"), join(enclosed.root, "set-aside.git"));
        outer("init", "-q");
        outer("add", "-A", ".pdd-kit");
        outer("commit", "-q", "-m", "the project, with the vendor files in it");
        const outerHead = outer("rev-parse", "HEAD");
        await mkdir(join(enclosed.checkout, ".git"));
        const around = run(enclosed.root, enclosed.commit);
        assert.equal(around.status, 1, around.stderr);
        assert.match(around.stderr, /git couldn't read the state of \.pdd-kit\/vendor\/LemmaScript/);
        assert.equal(outer("rev-parse", "HEAD"), outerHead);
        assert.equal(outer("status", "--porcelain", "--", ".pdd-kit/vendor/LemmaScript/lakefile.lean"), "", "the project's repository is untouched");
        assert.equal(await readFile(enclosed.lakefile, "utf8"), [...core, ...examples].join("\n"));

        // A link where the checkouts go stops the step before it writes anything.
        const linked = await project([...core, ...examples].join("\n"));
        roots.push(linked.root);
        const elsewhere = temporary("pdd-kit-lemmascript-elsewhere-");
        roots.push(elsewhere);
        await rename(join(linked.root, ".pdd-kit", "vendor"), join(elsewhere, "vendor"));
        await symlink(join(elsewhere, "vendor"), join(linked.root, ".pdd-kit", "vendor"));
        const link = run(linked.root, linked.commit);
        assert.equal(link.status, 1);
        assert.match(link.stderr, /A link stands where PDD Kit keeps LemmaScript's and Velvet's checkouts/);
        assert.equal(await readFile(join(elsewhere, "vendor", "LemmaScript", "lakefile.lean"), "utf8"), [...core, ...examples].join("\n"));
    } finally {
        for (const root of roots) await rm(root, { recursive: true, force: true });
    }
    const step = lemmascriptBootstrap[3]!.run.argv[2]!;
    assert.ok(step.includes(`\n${lemmascriptCheckoutLines(".pdd-kit/vendor", { repository: "https://github.com/midspiral/LemmaScript", commit: lscPin.commit }, { repository: "https://github.com/namin/velvet", branch: "lemma2", commit: lscPin.velvetCommit }).join("\n")}`), "the internal CI bootstrap checks out LemmaScript and Velvet with these lines");
});

test("the report's Lake package and the build's lake_package agree, from any folder of the project", { skip: skipWithoutShell }, async () => {
    const root = temporary("pdd-kit-lake-package-");
    try {
        execFileSync("git", ["init", "-q", root]);
        const layout: Record<string, string> = {
            "package.json": "{}\n", "lakefile.lean": "\n", "src/a.ts": "\n",
            "pkg/package.json": "{}\n", "pkg/lakefile.lean": "\n", "pkg/src/deep/b.ts": "\n",
            "bare/package.json": "{}\n", "bare/c.ts": "\n",
            "loose/d.ts": "\n",
        };
        for (const [path, text] of Object.entries(layout)) {
            await mkdir(dirname(join(root, path)), { recursive: true });
            await writeFile(join(root, path), text);
        }
        const shell = (file: string, from: string) => execFileSync("sh", ["-c", [...lakePackageFunction, 'lake_package "$1"'].join("\n"), "sh", file], { cwd: from, encoding: "utf8" }).trim();
        // The build's folder, or none where the build's folder has no lakefile and its build can only fail.
        const builds = (folder: string) => existsSync(join(folder, "lakefile.lean")) || existsSync(join(folder, "lakefile.toml")) ? realpathSync(folder) : undefined;
        for (const file of ["src/a.ts", "pkg/src/deep/b.ts", "bare/c.ts", "loose/d.ts"]) {
            for (const from of [".", "src", "pkg/src", "bare", "loose"]) {
                const folder = join(root, from);
                const ours = await lakePackage(join(root, file), (await repositoryRoot(folder)) ?? folder);
                assert.equal(ours && realpathSync(ours), builds(shell(join(root, file), folder)), `${file} from ${from}`);
            }
        }
        await rm(join(root, "lakefile.lean"));
        await mkdir(join(root, "verified", "lemmascript"), { recursive: true });
        await writeFile(join(root, "verified", "lemmascript", "lakefile.lean"), "\n");
        for (const file of ["src/a.ts", "bare/c.ts"]) {
            const ours = await lakePackage(join(root, file), (await repositoryRoot(join(root, "src"))) ?? root);
            assert.equal(ours && realpathSync(ours), builds(shell(join(root, file), join(root, "src"))), `${file}, the earlier layout`);
        }
    } finally { await rm(root, { recursive: true, force: true }); }
});

// A refuted SPOT is skipped (//@ skip), so the check's line never proves it: a contract weakened until the answer it
// rules out follows would pass. The check's step checks each one with its skip off, as the trust account does. The unit
// file here holds no //@ clause, so the clause check the step runs first reads nothing.
test("LemmaScript's check step checks the refuted SPOTs of the unit's files and the .test.ts beside each, runs nothing without one, and exits 125 when one can't be checked", async () => {
    const root = temporary("pdd-kit-lemmascript-step-");
    await mkdir(join(root, "src"));
    await writeFile(join(root, "package.json"), "{}\n");
    await writeFile(join(root, "src", "clamp.ts"), "export function clamp(x: number, lo: number, hi: number): number {\n  return x < lo ? lo : x;\n}\n");
    const step = ls.commands.checkStep!(unit())!;
    const env = { PATH: "" };
    assert.deepEqual(await step.run(root, env, AbortSignal.timeout(60_000)), { exitCode: 0, output: "" }, "no test file: nothing to check");
    // The .test.ts beside a unit file is the line's to build when it holds a SPOT or a refuted one, and so the step's to
    // check: one that holds only refuted SPOTs, its SPOTs in the unit file, is checked too.
    await writeFile(join(root, "src", "clamp.test.ts"), "import { clamp } from \"./clamp\";\n\n// pdd_refute: below\n//@ skip\n//@ ensures \\result === -1\nexport function refuted(): number {\n  return clamp(-1, 0, 10);\n}\n");
    const refutesOnly = await step.run(root, env, AbortSignal.timeout(60_000));
    assert.equal(refutesOnly.exitCode, 125, refutesOnly.output);
    assert.match(refutesOnly.output, /^PROBLEM {4}src\/clamp\.test\.ts has no Lake package \(no lakefile beside its package\.json\), so its refuted SPOTs can't be checked$/m);
    await writeFile(join(root, "src", "clamp.test.ts"), "import { clamp } from \"./clamp\";\n\ntest(\"clamps\", () => {});\n");
    assert.deepEqual(await step.run(root, env, AbortSignal.timeout(60_000)), { exitCode: 0, output: "" }, "a test file with neither marker: the line doesn't build it, so nothing to check");
    await writeFile(join(root, "src", "clamp.test.ts"), "import { clamp } from \"./clamp\";\n\n// pdd_spot: inside\n//@ ensures \\result === 5\nexport function inside(): number {\n  return clamp(5, 0, 10);\n}\n");
    assert.deepEqual(await step.run(root, env, AbortSignal.timeout(60_000)), { exitCode: 0, output: "" }, "SPOTs, none refuted: nothing to check");
    await writeFile(join(root, "src", "clamp.test.ts"), `${await readFile(join(root, "src", "clamp.test.ts"), "utf8")}\n// pdd_refute: below\n//@ skip\n//@ ensures \\result === -1\nexport function refuted(): number {\n  return clamp(-1, 0, 10);\n}\n`);
    const unchecked = await step.run(root, env, AbortSignal.timeout(60_000));
    assert.equal(unchecked.exitCode, 125, unchecked.output);
    assert.match(unchecked.output, /^PROBLEM {4}src\/clamp\.test\.ts has no Lake package \(no lakefile beside its package\.json\), so its refuted SPOTs can't be checked$/m);
});

// The step reads each unit file's //@ clauses with the pinned lsc before any refuted SPOT: one it can't read, as with no
// pinned lsc in the tools folder, can't be judged, so the step exits 125 and runs no refuted SPOT.
test("LemmaScript's check step reads the unit's //@ clauses first, and exits 125 naming the file when the pinned lsc can't read them", async () => {
    const root = temporary("pdd-kit-lemmascript-clauses-");
    await mkdir(join(root, "src"));
    await writeFile(join(root, "package.json"), "{}\n");
    await writeFile(join(root, "src", "clamp.ts"), "//@ ensures \\result >= lo\nexport function clamp(x: number, lo: number, hi: number): number {\n  return x < lo ? lo : x;\n}\n");
    const step = ls.commands.checkStep!(unit())!;
    assert.match(step.describe, /^the \/\/@ clauses of each unit file, read with the pinned lsc as CI's clause check reads them, which the faithful subset must admit; then each refuted SPOT/);
    const unread = await withVariables({ PDD_KIT_TOOLS_HOME: temporary("pdd-kit-no-tools-") }, () => step.run(root, { PATH: "" }, AbortSignal.timeout(60_000)));
    assert.equal(unread.exitCode, 125, unread.output);
    assert.match(unread.output, /^PROBLEM {4}src\/clamp\.ts {2}can't have its \/\/@ clauses checked against the faithful subset: lsc info failed: /m);
});

// The step's lines name each unit file as an account names a path: one whose name holds a control character is quoted,
// each control escaped, so a name can't drive the terminal the step's output is shown in.
test("LemmaScript's check step names a unit file whose name holds a control character quoted, with the control escaped", { skip: process.platform === "win32" ? "a name with a control character is a POSIX name" : false }, async () => {
    const root = temporary("pdd-kit-lemmascript-clauses-controls-");
    await mkdir(join(root, "src"));
    await writeFile(join(root, "package.json"), "{}\n");
    const file = "src/cl\u001b[2Jamp.ts";
    await writeFile(join(root, file), "//@ ensures \\result >= lo\nexport function clamp(x: number, lo: number, hi: number): number {\n  return x < lo ? lo : x;\n}\n");
    const step = ls.commands.checkStep!(unit({ source: `${file}::clamp`, files: [file] }))!;
    const unread = await withVariables({ PDD_KIT_TOOLS_HOME: temporary("pdd-kit-no-tools-") }, () => step.run(root, { PATH: "" }, AbortSignal.timeout(60_000)));
    assert.equal(unread.exitCode, 125, unread.output);
    assert.match(unread.output, /^PROBLEM {4}"src\/cl\\u001b\[2Jamp\.ts" {2}can't have its \/\/@ clauses checked against the faithful subset: /m);
    assert.doesNotMatch(unread.output, /\u001b/);
});

test("a unit's Lean files are named as lsc names them, after the first //@ lean-module <name> anywhere in its text, else after the file without .ts, by leanBase and by the steps' lean_base alike; lean_unit finds the TypeScript file a committed .def.lean is named for", { skip: skipWithoutShell }, async () => {
    const dir = temporary("pdd-kit-lean-names-");
    try {
        const cases: [string, string, string][] = [
            ["plain.ts", "export function f(): number { return 1; }\n", "plain"],
            ["named.ts", "//@ lean-module renamed\nexport function f(): number { return 1; }\n", "renamed"],
            ["inside.ts", "export const s = \"//@ lean-module fromstring\";\n//@ lean-module second\n", "fromstring"],
            ["dots.ts", "//@ lean-module ..\n", ".."],
            ["module.mts", "export function f(): number { return 1; }\n", "module.mts"],
            ["bare.ts", "//@ lean-module\n// lean-module other\n", "bare"],
            ["other.cts", "//@ lean-module ctsnamed\n", "ctsnamed"],
            ["dupa.ts", "//@ lean-module dup\n", "dup"],
            ["dupb.ts", "//@ lean-module dup\n", "dup"],
            [".hidden.ts", "export function f(): number { return 1; }\n", ".hidden"],
            ["my named.ts", "//@ lean-module spaced\n", "spaced"],
            // A NUL makes grep call the file binary; lsc reads it as text, and so do both.
            ["binary.ts", "export const z = \"\\0\";\n// \u0000\n//@ lean-module bin\n", "bin"],
        ];
        await mkdir(join(dir, "src"));
        for (const [name, text] of cases) await writeFile(join(dir, "src", name), text);
        // Only the line break the function prints goes: JavaScript's trim would take a leading U+FEFF too.
        const shell = (call: string) => execFileSync("sh", ["-c", [...leanBaseFunctions, call].join("\n")], { cwd: dir, encoding: "utf8" }).replace(/\n$/, "");
        for (const [name, text, expected] of cases) {
            const base = leanBase(join(dir, "src", name), text);
            assert.deepEqual(base, { dir: join(dir, "src"), name: expected }, name);
            assert.equal(leanFile(base, "proof"), join(dir, "src", `${expected}.proof.lean`), name);
            assert.equal(leanModule(base, "def"), `«${expected}.def»`, name);
            assert.equal(shell(`lean_base 'src/${name}'`), `src/${expected}`, `lean_base names ${name}'s files as leanBase does`);
        }
        // A folder whose name is a glob is only itself: src/[x] is not src/x.
        await mkdir(join(dir, "src", "[x]"));
        await mkdir(join(dir, "src", "x"));
        await writeFile(join(dir, "src", "[x]", "a.ts"), "export const a = 1;\n");
        await writeFile(join(dir, "src", "x", "b.ts"), "//@ lean-module a\n");
        // A tracked source whose name holds a line break can't be read one path a line: the folder can't be listed whole.
        await mkdir(join(dir, "src", "nl"));
        await writeFile(join(dir, "src", "nl", "a\nb.ts"), "export const a = 1;\n");
        const fails = (call: string, why: RegExp, message: string) => assert.throws(() => execFileSync("sh", ["-c", [...leanBaseFunctions, "set -e", `f="$(${call})"`, "echo reached"].join("\n")], { cwd: dir, encoding: "utf8", stdio: "pipe" }), (error: { status: number; stdout: string; stderr: string }) => error.status !== 0 && error.stdout === "" && why.test(error.stderr), message);
        fails("lean_unit src/plain.def.lean", /git ls-files failed in src/, "outside a git repository the sources can't be listed: a failure, not no unit");
        // Files of the repository's root: one whose name starts with -, which no command may take for an option, and one
        // whose name starts with U+FEFF, which is the name's own and is kept.
        await writeFile(join(dir, "-dash.ts"), "//@ lean-module dashed\n");
        await writeFile(join(dir, "-x.ts"), "export const x = 1;\n");
        await writeFile(join(dir, "\uFEFFbom.ts"), "export const b = 1;\n");
        await mkdir(join(dir, "\uFEFFdir"));
        await writeFile(join(dir, "\uFEFFdir", "inner.ts"), "export const i = 1;\n");
        await mkdir(join(dir, "-folder"));
        await writeFile(join(dir, "-folder", "file.ts"), "//@ lean-module folded\n");
        await writeFile(join(dir, "-folder", "plainer.ts"), "export const p = 1;\n");
        // lean_unit reads the sources git tracks: an untracked stand-in named like plain.ts would otherwise make it ambiguous.
        execFileSync("git", ["init", "-q"], { cwd: dir });
        execFileSync("git", ["add", "-A"], { cwd: dir });
        await writeFile(join(dir, "src", "standin.ts"), "//@ lean-module plain\n");
        assert.equal(shell("lean_unit src/plain.def.lean"), "src/plain.ts", "an untracked file is no unit's source");
        assert.equal(shell("lean_unit src/.hidden.def.lean"), "src/.hidden.ts", "a dot-prefixed source");
        assert.equal(shell("lean_unit src/spaced.def.lean"), "src/my named.ts", "a source whose name holds a space, whole");
        assert.equal(shell("lean_unit dashed.def.lean"), "./-dash.ts", "a root file whose name starts with -, as ./ so it reads as no option");
        assert.equal(shell("lean_unit -x.def.lean"), "./-x.ts", "a root .def.lean whose name starts with -");
        assert.equal(shell("lean_base -x.ts"), "./-x");
        assert.equal(shell("lean_unit -folder/folded.def.lean"), "./-folder/file.ts", "a source in a folder whose name starts with -");
        assert.equal(shell("lean_unit -folder/plainer.def.lean"), "./-folder/plainer.ts");
        assert.equal(shell("lean_unit '\uFEFFbom.def.lean'"), "./\uFEFFbom.ts", "a root name's own leading U+FEFF is kept");
        assert.equal(shell("lean_unit '\uFEFFdir/inner.def.lean'"), "\uFEFFdir/inner.ts", "and so is a folder's");
        assert.equal(shell("lean_unit 'src/[x]/a.def.lean'"), "src/[x]/a.ts", "the folder matched literally, not as a glob that src/x matches too");
        assert.equal(shell("lean_unit src/renamed.def.lean"), "src/named.ts", "the file whose //@ lean-module names the .def.lean");
        assert.equal(shell("lean_unit src/...def.lean"), "src/dots.ts");
        assert.equal(shell("lean_unit src/module.mts.def.lean"), "src/module.mts", "an .mts file, named with its extension, as lsc names it");
        assert.equal(shell("lean_unit src/ctsnamed.def.lean"), "src/other.cts", "a renamed .cts file");
        fails("lean_unit src/named.def.lean", /^src\/named\.def\.lean: no TypeScript file git tracks beside it is named for it \(by its \/\/@ lean-module name, else by its file name without \.ts\), so its unit can't be checked: commit its source, or remove it$/m, "no file is named named, though named.ts has that stem: its //@ lean-module names it renamed, so the .def.lean stops the step rather than being left out");
        fails("lean_unit src/dup.def.lean", /^src\/dup\.def\.lean is named for both src\/dupa\.ts and src\/dupb\.ts: give one of them a \/\/@ lean-module of its own$/m, "two files named for one .def.lean stop the step");
        fails("lean_unit src/nl/a.def.lean", /a path git tracks has a line break in it, which the step cannot keep whole/, "a tracked source the step can't keep whole stops it");
        // A source grep can't read may hold a directive: a failure, never read as a file with none. (Root reads it anyway.)
        if (process.getuid?.() !== 0) {
            await chmod(join(dir, "src", "named.ts"), 0o000);
            fails("lean_base src/named.ts", /^src\/named\.ts can't be read, so the name lsc gives its Lean files is unknown$/m, "a source that can't be read isn't one with no //@ lean-module");
            fails("lean_unit src/renamed.def.lean", /^src\/named\.ts can't be read/m, "nor is a .def.lean's source then not found");
            await chmod(join(dir, "src", "named.ts"), 0o644);
        }
    } finally {
        await rm(dir, { recursive: true, force: true });
    }
});

test("the build and gate CI steps find every committed unit, in a folder whose name holds a space or a non-ASCII letter, by the name its //@ lean-module gives it, and stop when git can't list the committed .def.lean files", { skip: skipWithoutShell }, async () => {
    const dir = temporary("pdd-kit-ci-units-");
    try {
        const files: Record<string, string> = {
            "package.json": "{}\n", "lakefile.lean": "", "lean-toolchain": "leanprover/lean4:v4.34.0\n",
            "src/my dir/named.ts": "//@ lean-module renamed\nexport function f(): number { return 1; }\n", "src/my dir/renamed.def.lean": "", "src/my dir/renamed.proof.lean": "",
            "src/ünï/plain.ts": "export function g(): number { return 2; }\n", "src/ünï/plain.def.lean": "",
            // A module whose own name holds a space, as lsc names room plan.ts's.
            "src/ünï/room plan.ts": "export function h(): number { return 3; }\n", "src/ünï/room plan.def.lean": "",
            // A stand-in gate that names what it was given, one argument a line.
            ".github/pdd-kit/trust-gate.mjs": "for (const arg of process.argv.slice(2)) console.log(`gate: ${arg}`);\n",
        };
        for (const [path, text] of Object.entries(files)) {
            await mkdir(dirname(join(dir, path)), { recursive: true });
            await writeFile(join(dir, path), text);
        }
        execFileSync("git", ["init", "-q"], { cwd: dir });
        execFileSync("git", ["add", "-A"], { cwd: dir });
        // A stand-in lake that names each argument each build is given, one a line.
        const elan = await fakeElanHome("#!/bin/sh\nfor arg in \"$@\"; do printf 'lake arg: %s\\n' \"$arg\"; done\n");
        const step = (name: RegExp) => ls.ci.steps.find(entry => name.test(entry.name))!.run;
        const run = (command: { argv: readonly string[] }, env: NodeJS.ProcessEnv = {}) => execFileAsync(command.argv[0]!, command.argv.slice(1), { cwd: dir, env: { ...process.env, ELAN_HOME: elan, ...env } }).then(result => ({ code: 0, out: `${result.stdout}${result.stderr}` }), (error: { code: number; stdout: string; stderr: string }) => ({ code: error.code, out: `${error.stdout}${error.stderr}` }));
        const built = await run(step(/^Build every committed unit/));
        assert.equal(built.code, 0, built.out);
        const args = built.out.split("\n").filter(line => line.startsWith("lake arg: ")).map(line => line.slice("lake arg: ".length)).sort();
        assert.deepEqual(args, ["+«plain.def»", "+«renamed.def»", "+«renamed.proof»", "+«room plan.def»", "build"], "one build of every unit's modules, each target one argument, under the names lsc gives them");
        const gated = await run(step(/^Run the committed/));
        assert.equal(gated.code, 0, gated.out);
        assert.ok(gated.out.includes("gate: src/my dir/named.ts\n") && gated.out.includes("gate: src/ünï/plain.ts\n") && gated.out.includes("gate: src/ünï/room plan.ts\n"), `the gate is given each unit's TypeScript file whole:\n${gated.out}`);
        for (const name of [/^Build every committed unit/, /^Run the committed/]) {
            const blind = await run(step(name), { GIT_DIR: join(dir, "no-such-git") });
            assert.notEqual(blind.code, 0, blind.out);
            assert.match(blind.out, /the committed \.def\.lean files can not be listed whole, so which units there are is unknown/, "git failing to list them stops the step, rather than finding no unit");
        }
    } finally {
        await rm(dir, { recursive: true, force: true });
    }
});

test("check and prove refuse a unit file whose path holds a line break before lsc generates anything, since lake can't be given its module as one target", { skip: skipWithoutShell }, async () => {
    for (const name of ["src/a\nb.ts", "src/c\rd.ts"]) {
        const base = name.slice(0, -".ts".length);
        const cwd = await lemmascriptProject({ files: { [name]: clampSource, [`${base}.def.lean`]: "" }, units: { "src/clamp.ts": { report: clampReport, gen: { "src/clamp.def.lean": clampDefinition } }, [name]: { report: clampReport, gen: { [`${base}.def.lean`]: "" } } } });
        try {
            await withTools(() => inProject(cwd, async () => {
                for (const mode of ["check", "prove"] as const) {
                    // A file before it in the unit is no exception: nothing is generated for any file.
                    const command = ls.commands[mode](unit({ source: "src/clamp.ts::clamp", files: ["src/clamp.ts", name] }));
                    const ran = await execFileAsync(command.argv[0]!, command.argv.slice(1), { cwd, env: process.env }).then(result => ({ code: 0, out: `${result.stdout}${result.stderr}` }), (error: { code: number; stdout: string; stderr: string }) => ({ code: error.code, out: `${error.stdout}${error.stderr}` }));
                    assert.equal(ran.code, 125, `${mode} of ${JSON.stringify(name)} is no contract checked:\n${ran.out}`);
                    assert.match(ran.out, /holds a line break/, ran.out);
                    assert.doesNotMatch(ran.out, /Built /, "lake builds nothing");
                    assert.deepEqual((await calls(cwd)).filter(line => line.startsWith("gen")), [], "lsc generates nothing");
                }
            }));
        } finally { await rm(cwd, { recursive: true, force: true }); }
    }
});

const checkout = process.env.PDD_KIT_LEMMASCRIPT_CHECKOUT;
const real = process.env.PDD_KIT_REAL_LEMMASCRIPT === "1" ? false : "set PDD_KIT_REAL_LEMMASCRIPT=1 to run tests against real LemmaScript";
const lscEntry = () => lscPackage(lscPin.version, lscHome()).entry;

function realProgram(name: "git" | "tar" | "lake" | "sh") {
    const path = name === "sh" ? shProgram() : resolveProgram(name);
    assert.ok(path, `The real LemmaScript tests need ${name}`);
    return programAt(path);
}

if (real === false) {
    assert.ok(checkout && existsSync(join(checkout, "LemmaScript")), "Set PDD_KIT_LEMMASCRIPT_CHECKOUT to a built LemmaScript checkout");
    process.env.PDD_KIT_TOOLS_HOME = personalHomes.tools;
    process.env.ELAN_HOME = personalHomes.elan;
    process.env.MATHLIB_NO_CACHE_ON_UPDATE = "1";
    process.env.LAKE_NO_CACHE = "true";
    process.env.PATH = `${pddKitShim()}${delimiter}${process.env.PATH ?? ""}`;
    assert.equal(execProgramSync(thisNode, [lscEntry(), "version"], { encoding: "utf8", timeout: 60_000 }).trim(), lscPin.version);
    execProgramSync(realProgram("lake"), ["--version"], { timeout: 60_000 });
}

function execReal(program: ResolvedProgram, args: readonly string[], cwd: string, timeout: number): Promise<{ stdout: string; stderr: string }> {
    return new Promise((done, fail) => {
        execProgram(program, args, { cwd, timeout, maxBuffer: 1 << 26 }, (error, stdout, stderr) => {
            if (error) fail(Object.assign(error, { stdout, stderr }));
            else done({ stdout, stderr });
        });
    });
}

const realLsc = (args: readonly string[], cwd: string) => execReal(thisNode, [lscEntry(), ...args], cwd, 120_000);
const lakeBuild = (target: string, cwd: string) => execReal(realProgram("lake"), ["build", target], cwd, 1_500_000);

async function runRealCommand(command: Command, cwd: string) {
    assert.equal(command.argv[0], posixSh);
    const ran = await runProcess([realProgram("sh"), ...command.argv.slice(1)], { cwd, signal: AbortSignal.timeout(1_500_000), maxStderrChars: 1 << 26 });
    assert.equal(ran.error, undefined);
    assert.ok(!ran.stdout_truncated && !ran.stderr_truncated && !ran.stdout_open && !ran.stderr_open, "the command must return all its output");
    assert.notEqual(ran.exit_code, null, ran.stderr);
    return { code: ran.exit_code, out: `${ran.stdout}${ran.stderr}` };
}

/** A TypeScript package with its Lake package at its root, for the files under `src/`, verified in place, building `modules`, that requires the LemmaScript checkout by path and shares its built packages, so only the fixture's own modules are built. */
async function fixture(modules: readonly string[], files: Record<string, string>, lemmascriptCheckout: string = checkout!): Promise<string> {
    const cwd = temporary("pdd-kit-real-lemmascript-");
    const pkg = cwd;
    await mkdir(join(cwd, "src"));
    await writeTrustGate(join(cwd, ".github", "pdd-kit"), "lemmascript");
    await writeFile(join(cwd, "package.json"), "{ \"name\": \"fixture\" }\n");
    // One tsconfig.json that holds src/, with lsc's own options for a file that has none: lsc reads the files in one
    // project, so one's proof of a function covers another's import of it.
    await writeFile(join(cwd, "tsconfig.json"), `${JSON.stringify({ compilerOptions: { strict: true, target: "ESNext", lib: ["ESNext"] }, include: ["src"] })}\n`);
    await writeFile(join(pkg, "lean-toolchain"), await readFile(join(checkout!, "lean-toolchain"), "utf8").catch(() => `${lscPin.lean}\n`));
    await writeFile(join(pkg, "lakefile.lean"), [
        "import Lake", "open Lake DSL", "",
        `require LemmaScript from ${JSON.stringify(lemmascriptCheckout)}`, "",
        "package fixture", "",
        "@[default_target]", "lean_lib Fixture where", "  srcDir := \"src\"", `  roots := #[${modules.map(module => `\`«${module}»`).join(", ")}]`, "",
    ].join("\n"));
    await configureLemmaScriptPackages(cwd, new Set([pkg]), dirname(lemmascriptCheckout));
    for (const [name, content] of Object.entries(files)) await writeFile(join(cwd, "src", name), content);
    return cwd;
}

const clamp = ["//@ requires lo <= hi", "//@ ensures \\result >= lo", "//@ ensures \\result <= hi", "export function clamp(x: number, lo: number, hi: number): number {", "  let result = x;", "  if (result < lo) result = lo;", "  if (result > hi) result = hi;", "  return result;", "}", ""].join("\n");
const proof = (base: string, tactic: string) => `import «${base}.def»\n\nset_option velvet.semantics.termination "total"\n\nprove_correct clamp by\n  ${tactic}\n`;

test("real LemmaScript: lsc reads a module-scope node:test callback only when it carries a //@ verify line, so the closure check leaves out only the others", { skip: real, timeout: 600_000 }, async t => {
    const dir = temporary("pdd-kit-real-callbacks-");
    t.after(() => rm(dir, { recursive: true, force: true }));
    await writeFile(join(dir, "double.ts"), lines("export function double(x: number): number {", "  return x * 2;", "}"));
    const extracted = async (name: string, source: string) => {
        await writeFile(join(dir, name), source);
        const read = JSON.parse(execProgramSync(thisNode, [lscEntry(), "extract", name], { cwd: dir, encoding: "utf8", timeout: 300_000 })) as { functions: { name: string }[] };
        return read.functions.map(fn => fn.name).sort();
    };
    assert.deepEqual(await extracted("plain.test.ts", spotFile), ["spotDouble"], "lsc reads the SPOT function and none of the node:test callbacks");
    assert.deepEqual(await extracted("spots.test.ts", spotFile + verifiedCallback), ["test_x"], "lsc extracts the //@ verify callback as test_x; one //@ verify puts the file in selective mode, which leaves out the unmarked spotDouble");
    assert.deepEqual(await extracted("trivia.test.ts", spotFile + leadingVerify), ["test_z"], "a //@ verify that opens the arrow's leading comments counts too");
    assert.ok((await closureProblems(join(dir, "trivia.test.ts"), signal(), { root: dir, unit: [join(dir, "double.ts")] })).length > 0, "and the closure check flags that callback");
    assert.deepEqual(await closureProblems(join(dir, "plain.test.ts"), signal(), { root: dir, unit: [join(dir, "double.ts")] }), []);
    const found = await closureProblems(join(dir, "spots.test.ts"), signal(), { root: dir, unit: [join(dir, "double.ts")] });
    const verifiedLine = spotFile.split("\n").length;
    assert.ok(found.length > 0 && found.every(problem => problem.line >= verifiedLine), JSON.stringify(found));
});

test("real LemmaScript: a clamp unit resolves in place, check and prove pass with a real proof, a sorry passes check and fails prove, and report prints the missing proof", { skip: real, timeout: 1_800_000 }, async () => {
    const cwd = await fixture(["pddclamp.def", "pddclamp.proof"], { "pddclamp.ts": clamp });
    const clampUnit = unit({ source: "src/pddclamp.ts::clamp", files: ["src/pddclamp.ts"] });
    try {
        await inProject(cwd, async () => {
            const resolved = await resolveBackend(clampUnit, {}, undefined, signal());
            assert.deepEqual([resolved.backend, "relation" in resolved && resolved.relation], ["lemmascript", "in-place"]);
            const run = (mode: "check" | "prove") => runRealCommand(ls.commands[mode](clampUnit), cwd);
            const print = async (name: string, ...args: string[]) => {
                const out: string[] = [];
                assert.equal(await runTool("lemmascript", name, args, { out: text => out.push(text), err: text => out.push(text) }, signal()), 0, out.join(""));
                return out.join("");
            };
            // lsc generates the Lean; with no proof file, the build passes and the report says there is no proof.
            await writeFile(join(cwd, "src", "pddclamp.proof.lean"), "import «pddclamp.def»\n");
            const noProof = await run("check");
            assert.equal(noProof.code, 0, noProof.out);
            assert.doesNotMatch(noProof.out, /no previous manifest|running post-update hooks|Attempting to download/, "the first check must reuse the installed Lake packages");
            assert.match(await print("report", "src/pddclamp.ts"), /NO PROOF clamp: pddclamp\.proof\.lean has no prove_correct clamp/);
            await writeFile(join(cwd, "src", "pddclamp.proof.lean"), proof("pddclamp", "velvet_vcgen [clamp] with finish"));
            const checked = await run("check");
            assert.equal(checked.code, 0, checked.out);
            const proved = await run("prove");
            assert.equal(proved.code, 0, proved.out);
            const provedReport = await print("report", "src/pddclamp.ts", "--axioms");
            assert.match(provedReport, /clamp: has a prove_correct/);
            const problems = provedReport.split(/\r?\n/).filter(line => line.startsWith("PROBLEM "));
            if (process.platform === "win32") {
                assert.equal(problems.length, 1, provedReport);
                assert.match(problems[0]!, /^PROBLEM lsc claimcheck .+pddclamp\.ts --claims-only failed: on Windows, claimcheck's own lsc extract can't be bound to the pinned lsc, so pdd-kit doesn't run it$/);
            } else {
                assert.deepEqual(problems, [], provedReport);
            }
            assert.match(provedReport, /\d+ theorem\(s\) depend on no axiom beyond propext, Classical\.choice, Quot\.sound\./);
            await writeFile(join(cwd, "src", "pddclamp.proof.lean"), proof("pddclamp", "sorry"));
            const sorried = await run("check");
            assert.equal(sorried.code, 0, `a sorry is only a warning to a plain build: ${sorried.out}`);
            const strict = await run("prove");
            assert.notEqual(strict.code, 0, "the prove command fails on a sorry");
            assert.match(strict.out, /declaration uses .?sorry/);
            assert.match(await print("report", "src/pddclamp.ts"), /Lean pddclamp\.proof\.lean:\d+: sorry: a proof left open/);
        });
    } finally {
        await rm(cwd, { recursive: true, force: true });
    }
});

/**
 * The LemmaScript checkout as setup leaves it in .pdd-kit/vendor: a copy of its tree, beside a copy of its Velvet and
 * sharing its built packages, put at its commit by the checkout step's own lines.
 */
async function coreOnlyCheckout(): Promise<string> {
    const vendor = temporary("pdd-kit-lemmascript-vendor-");
    const copy = join(vendor, "LemmaScript");
    await mkdir(join(copy, ".lake"), { recursive: true });
    const git = realProgram("git");
    const archive = execProgramSync(git, ["-c", "core.autocrlf=false", "-C", checkout!, "archive", "HEAD"], { maxBuffer: 1 << 30 });
    execProgramSync(realProgram("tar"), ["-xf", "-"], { cwd: copy, input: archive });
    await symlink(join(checkout!, ".lake", "packages"), join(copy, ".lake", "packages"), "junction");
    await cp(join(dirname(checkout!), "velvet"), join(vendor, "velvet"), { recursive: true, preserveTimestamps: true });
    for (const args of [["init", "-q"], ["add", "-A"], ["commit", "-q", "-m", "pin"]]) execProgramSync(git, ["-C", copy, "-c", "core.autocrlf=false", "-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false", ...args]);
    const commit = execProgramSync(git, ["-C", copy, "rev-parse", "HEAD"], { encoding: "utf8" }).trim();
    // The copy is a checkout already, so the lines clone nothing: the repository they name is LemmaScript's own.
    execProgramSync(realProgram("sh"), ["-c", ["set -eu", ...lemmascriptCheckoutLines(".", { repository: lemmascriptToolSource.repository, commit })].join("\n")], { cwd: vendor });
    return copy;
}

test("real LemmaScript: a unit named clamp.ts, like one of LemmaScript's examples, checks and proves against the checkout setup leaves", { skip: real, timeout: 1_800_000 }, async () => {
    const lemmascriptCheckout = await coreOnlyCheckout();
    const cwd = await fixture(["clamp.def", "clamp.proof"], { "clamp.ts": clamp }, lemmascriptCheckout);
    const clampUnit = unit({ source: "src/clamp.ts::clamp", files: ["src/clamp.ts"] });
    try {
        await writeFile(join(cwd, "src", "clamp.proof.lean"), proof("clamp", "velvet_vcgen [clamp] with finish"));
        for (const mode of ["check", "prove"] as const) {
            const command = ls.commands[mode](clampUnit);
            const run = await runRealCommand(command, cwd);
            assert.equal(run.code, 0, `${mode}: ${run.out}`);
            assert.doesNotMatch(run.out, /could not disambiguate/);
        }
    } finally {
        await rm(cwd, { recursive: true, force: true });
        await rm(dirname(lemmascriptCheckout), { recursive: true, force: true });
    }
});

test("real LemmaScript: an await stays a trusted boundary with lsc's own message, and the reports show the closure that proves a false postcondition", { skip: real, timeout: 1_800_000 }, async () => {
    const closureSource = "//@ ensures \\result === 2\nexport function late(): number {\n  let n = 1;\n  const f = (x: number): number => x + n;\n  n = 5;\n  return f(1);\n}\n";
    const cwd = await fixture(["pddlate.def", "pddlate.proof"], { "pddlate.ts": closureSource });
    try {
        await inProject(cwd, async () => {
            await writeFile(join(cwd, "src", "pddwait.ts"), "export async function wait(x: number): Promise<number> {\n  return await Promise.resolve(x);\n}\n");
            const awaited = await resolveBackend(unit({ name: "Wait", source: "src/pddwait.ts::wait", files: ["src/pddwait.ts"] }), {}, undefined, signal());
            assert.equal(awaited.backend, null);
            assert.ok(awaited.why.includes(`lemmascript refused it: src/pddwait.ts: lsc extract ${resolve("src", "pddwait.ts")} failed: Unsupported expression: await Promise.resolve(x)`), awaited.why);

            const lateUnit = unit({ name: "late", source: "src/pddlate.ts::late", files: ["src/pddlate.ts"] });
            const refused = await resolveBackend(lateUnit, {}, undefined, signal());
            assert.equal(refused.backend, null, "the closure keeps the unit off LemmaScript");
            assert.match(refused.why, /a closure captures `n`, a `let` variable declared on line 3/);

            // lsc accepts it, and the false postcondition builds: node returns 6.
            execProgramSync(thisNode, [lscEntry(), "gen", "--backend=lean", "src/pddlate.ts"], { cwd, stdio: "pipe", timeout: 120_000 });
            await writeFile(join(cwd, "src", "pddlate.proof.lean"), proof("pddlate", "velvet_vcgen [late] with finish").replace("prove_correct clamp", "prove_correct late"));
            const command = ls.commands.prove(lateUnit);
            // The build proves it; prove's trust gate runs the soundness checks too and refuses it.
            const gated = await runRealCommand(command, cwd);
            assert.equal(gated.code, 1, gated.out);
            assert.match(gated.out, /Build completed successfully/);
            assert.match(gated.out, /^UNSOUND {4}src\/pddlate\.ts:4 {2}closure: a closure captures `n`, a `let` variable declared on line 3/m);
            assert.equal(execProgramSync(thisNode, ["-e", "function late(){ let n = 1; const f = (x) => x + n; n = 5; return f(1); } console.log(late())"], { encoding: "utf8" }).trim(), "6");
            const out: string[] = [];
            assert.equal(await runTool("lemmascript", "report", ["src/pddlate.ts"], { out: text => out.push(text), err: text => out.push(text) }, signal()), 0);
            assert.match(out.join(""), /CLOSURE src\/pddlate\.ts:4: a closure captures `n`, a `let` variable declared on line 3/);
            assert.match(out.join(""), /late: has a prove_correct/, "the proof is there and the build passes: the closure lines and node's 6 say it is about another program");
        });
    } finally {
        await rm(cwd, { recursive: true, force: true });
    }
});

// Two lsc 0.6.6 mistranslations the pinned lsc no longer makes, kept as regressions of the pin: an early return inside a
// loop made the code after the loop run before it (upstream #411), so a false ensures proved; and `^` became Lean's power.
test("real LemmaScript: an early return inside a loop no longer proves a false ensures, and lsc refuses ^ rather than reading it as a power", { skip: real, timeout: 1_800_000 }, async () => {
    const files = {
        "pddhoist.ts": ["export function counted(n: number): number {", "  //@ type n nat", "  //@ type i nat", "  //@ type x nat", "  //@ ensures \\result === 0",
            "  let x = 0;", "  let i = 0;", "  while (i < n) {", "    //@ invariant i <= n", "    //@ done_with i === n", "    //@ decreases n - i", "    if (i > n) return 1;", "    x = x + 1;", "    i = i + 1;", "  }", "  return x;", "}", ""].join("\n"),
        "pddpower.ts": ["//@ ensures \\result === 9", "export function power(): number {", "  return 3 ^ 2;", "}", ""].join("\n"),
    };
    const cwd = await fixture(["pddhoist.def", "pddhoist.proof"], files);
    try {
        await inProject(cwd, async () => {
            const generated = await realLsc(["gen", "--backend=lean", "src/pddhoist.ts"], cwd);
            assert.doesNotMatch(`${generated.stdout}${generated.stderr}`, /WARNING|ERROR/, "lsc accepts counted");
            assert.doesNotMatch(await readFile(join(cwd, "src", "pddhoist.def.lean"), "utf8"), /let mut _loopRet := x/, "the code after the loop isn't read before it");
            await writeFile(join(cwd, "src", "pddhoist.proof.lean"), "import «pddhoist.def»\n\nset_option velvet.semantics.termination \"total\"\n\nprove_correct counted by\n  velvet_vcgen [counted] with (expose_names; try finish)\n");
            await assert.rejects(lakeBuild("+«pddhoist.proof»", cwd), { code: 1, stdout: /error: .*pddhoist\.proof\.lean:\d+:\d+:/ }, "counted's false ensures no longer proves");
            assert.equal(execProgramSync(thisNode, ["--disable-warning=MODULE_TYPELESS_PACKAGE_JSON", "--input-type=module", "-e", "import { counted } from \"./src/pddhoist.ts\"; console.log(counted(5));"], { cwd, encoding: "utf8" }).trim(), "5");
            await assert.rejects(realLsc(["gen", "--backend=lean", "src/pddpower.ts"], cwd), /Unsupported Lean binary operator: \^/, "lsc refuses ^, which 0.6.6 read as a power: node gives 1 for 3 ^ 2");
            const power = await lemmascript.supports(unit({ name: "power", source: "src/pddpower.ts::power", files: ["src/pddpower.ts"] }), signal());
            assert.ok(!power.ok);
            assert.match(power.reasons.join("\n"), /Unsupported Lean binary operator: \^/);
        });
    } finally {
        await rm(cwd, { recursive: true, force: true });
    }
});

// The default-parameter guard is pdd-kit's, not a list of what lsc lacks: lsc accepts this function, and the Lean it
// generates proves a postcondition the TypeScript falsifies, since the default's push never happens there.
test("real LemmaScript: a default parameter that isn't a literal keeps the unit off LemmaScript, because lsc accepts it and its Lean proves what the TypeScript falsifies", { skip: real, timeout: 1_800_000 }, async () => {
    const sizeSource = "//@ requires a.length === 1\n//@ ensures \\result === 1\nexport function size(a: number[], n: number = a.push(9)): number {\n  return a.length;\n}\n";
    const cwd = await fixture(["pddsize.types", "pddsize.def", "pddsize.proof"], { "pddsize.ts": sizeSource });
    try {
        await inProject(cwd, async () => {
            const sizeUnit = unit({ name: "size", source: "src/pddsize.ts::size", files: ["src/pddsize.ts"] });
            const refused = await resolveBackend(sizeUnit, {}, undefined, signal());
            assert.equal(refused.backend, null, "the default keeps the unit off LemmaScript");
            assert.match(refused.why, /size's parameter n defaults to `a\.push\(9\)`/);

            // lsc accepts it, and the postcondition builds, though node returns 2 for size([7]).
            execProgramSync(thisNode, [lscEntry(), "gen", "--backend=lean", "src/pddsize.ts"], { cwd, stdio: "pipe", timeout: 120_000 });
            await writeFile(join(cwd, "src", "pddsize.proof.lean"), proof("pddsize", "velvet_vcgen [size] with (expose_names; try finish)\n  all_goals (simp_all [Pure.size])").replace("prove_correct clamp", "prove_correct size"));
            const command = ls.commands.prove(sizeUnit);
            // The build proves it; prove's trust gate runs the soundness checks too and refuses it.
            const gated = await runRealCommand(command, cwd);
            assert.equal(gated.code, 1, gated.out);
            assert.match(gated.out, /Build completed successfully/);
            assert.match(gated.out, /^UNSOUND {4}src\/pddsize\.ts:3 {2}default: size's parameter n defaults to `a\.push\(9\)`/m);
            assert.equal(execProgramSync(thisNode, ["-e", "function size(a, n = a.push(9)) { return a.length; } console.log(size([7]))"], { encoding: "utf8" }).trim(), "2");
        });
    } finally {
        await rm(cwd, { recursive: true, force: true });
    }
});

// The module-state guard is pdd-kit's too: lsc accepts each refused shape with no warning, and translates module-scope
// state as a Lean def that never changes, so a push through a call proves it never happened.
test("real LemmaScript: module-scope state keeps the unit off LemmaScript, because lsc accepts it and its Lean proves what the TypeScript falsifies", { skip: real, timeout: 1_800_000 }, async () => {
    const logSource = "const log: number[] = [];\n//@ ensures true\nfunction push1(a: number[], n: number): void { a.push(n); }\n//@ ensures \\result === 0\nexport function record(n: number): number { push1(log, n); return log.length; }\n";
    const cwd = await fixture(["pddlog.def", "pddlog.proof"], {
        "pddlog.ts": logSource,
        "pddrecord.ts": recordProbe,
        "pddroutes.ts": routesProbe,
        "pddcount.ts": moduleStateRefused["a let counter"]![0],
        "pddstore.ts": "export const items: number[] = [];\n",
        "pddsize.ts": moduleStateRefused["an import no file of the repository answers"]![0].replace("./store", "./pddstore"),
    });
    try {
        await inProject(cwd, async () => {
            for (const file of ["pddlog", "pddrecord", "pddroutes", "pddcount", "pddsize"]) {
                const resolved = await resolveBackend(unit({ name: file, source: `src/${file}.ts::f`, files: [`src/${file}.ts`] }), {}, undefined, signal());
                assert.equal(resolved.backend, null, `module-scope state keeps ${file} off LemmaScript`);
                assert.match(resolved.why, /mentions `\w+`, (?:a module-scope|imported on line).*lsc models module-scope state as fixed/, file);
                const generated = await realLsc(["gen", "--backend=lean", `src/${file}.ts`], cwd);
                assert.doesNotMatch(`${generated.stdout}${generated.stderr}`, /WARNING|ERROR/, `lsc accepts ${file} without a word`);
            }

            // The Lean builds and the false postcondition proves: node returns 1.
            await writeFile(join(cwd, "src", "pddlog.proof.lean"), "import «pddlog.def»\n\nset_option velvet.semantics.termination \"total\"\n\nprove_correct push1 by\n  velvet_vcgen [push1] with finish\n\nprove_correct record by\n  velvet_vcgen [record]\n  all_goals simp_all [log]\n");
            const command = ls.commands.prove(unit({ name: "record", source: "src/pddlog.ts::record", files: ["src/pddlog.ts"] }));
            // The build proves it; prove's trust gate runs the soundness checks too and refuses it.
            const gated = await runRealCommand(command, cwd);
            assert.equal(gated.code, 1, gated.out);
            assert.match(gated.out, /Build completed successfully/);
            assert.match(gated.out, /^UNSOUND {4}src\/pddlog\.ts:5 {2}module state: `record` mentions `log`, a module-scope `const` declared on line 1/m);
            assert.equal(execProgramSync(thisNode, ["-e", "const log = []; function push1(a, n) { a.push(n); } function record(n) { push1(log, n); return log.length; } console.log(record(7))"], { encoding: "utf8" }).trim(), "1");
        });
    } finally {
        await rm(cwd, { recursive: true, force: true });
    }
});

// A field two variants share, read through the union, is lsc's to get wrong: its Lean reads the field from the first
// variant that carries it and gives the rest the default, so a postcondition node falsifies proves.
test("real LemmaScript: a field two variants of a union carry, read without narrowing, keeps the unit off LemmaScript, as it did when lsc's Lean proved what the TypeScript falsifies; narrowed reads stay", { skip: real, timeout: 1_800_000 }, async () => {
    const shape = "export type Shape =\n  | { kind: \"circle\"; name: string; r: number }\n  | { kind: \"square\"; name: string; side: number };\n";
    const labelSource = `${shape}\n//@ requires s.kind === "square"\n//@ ensures \\result === ""\nexport function label(s: Shape): string {\n  return s.name;\n}\n`;
    const radiusSource = `${shape}\n//@ ensures \\result === s.r\nexport function radius(s: Shape): number {\n  if (s.kind === "circle") return s.r;\n  return 0;\n}\n`;
    const narrowedSource = [shape,
        "//@ ensures s.kind === \"square\" ==> \\result === s.name",
        "export function squareName(s: Shape): string {", "  if (s.kind === \"square\") return s.name;", "  return \"\";", "}", "",
        "export function either(s: Shape): string {", "  switch (s.kind) {", "    case \"square\": return s.name;", "    case \"circle\": return s.name;", "  }", "}", "",
        "//@ ensures \\result === (s.kind === \"square\" && s.name === \"\")",
        "export function emptySquare(s: Shape): boolean {", "  return s.kind === \"square\" && s.name === \"\";", "}", ""].join("\n");
    // A union read lsc's narrowing misses through a name declared again; the scope check refuses these before lsc is asked.
    const shadowSource = [shape,
        "export function shadowConst(s: Shape, other: Shape): string {", "  if (s.kind === \"square\") {", "    const s = other;", "    return s.name;", "  }", "  return \"\";", "}", "",
        "export function shadowLambda(s: Shape, xs: Shape[]): boolean {", "  return s.kind === \"square\" && xs.every(s => s.name === \"\");", "}", "",
        "export function forOf(s: Shape, xs: Shape[]): string {", "  if (s.kind !== \"square\") return \"\";", "  let out = \"\";", "  for (const s of xs) {", "    out = s.name;", "  }", "  return out;", "}", ""].join("\n");
    const bypassSource = [shape,
        "export function reassigned(s: Shape, other: Shape): string {", "  if (s.kind === \"square\") {", "    s = other;", "    return s.name;", "  }", "  return \"\";", "}", "",
        "//@ ensures s.kind === \"square\" ==> forall(s: Shape, s.name === \"\")",
        "export function quantified(s: Shape): boolean {", "  return true;", "}", "",
        "export function destructuredParam({ name }: Shape): string {", "  return name;", "}", ""].join("\n");
    const formsSource = [shape,
        "export function ored(s: Shape): boolean {", "  return s.kind !== \"square\" || s.name === \"\";", "}", "",
        "export function notTernary(s: Shape): string {", "  return s.kind !== \"square\" ? \"\" : s.name;", "}", "",
        "export function ifElse(s: Shape): string {", "  if (s.kind !== \"square\") { return \"\"; } else { return s.name; }", "}", "",
        "export function loose(s: Shape): string {", "  if (s.kind == \"square\") return s.name;", "  return \"\";", "}", "",
        "export function reversed(s: Shape): string {", "  if (\"square\" === s.kind) return s.name;", "  return \"\";", "}", "",
        "export function area(s: Shape): number {", "  return 0;", "}", "",
        "export function called(s: Shape): string {", "  if (s.kind === \"square\") {", "    const n = area(s);", "    return s.name;", "  }", "  return \"\";", "}", "",
        "export function soleElse(s: Shape): number {", "  if (s.kind !== \"circle\") { return 0; } else { return s.r; }", "}", "",
        "export function paired(a: Shape, b: Shape): string {", "  if (a.kind === \"square\") {", "    const n = area(b);", "    return a.name;", "  }", "  return \"\";", "}", "",
        "//@ ensures s.kind === \"square\" ==> s.name === \"ok\"", "export function ensured(s: Shape): number {", "  const n = area(s);", "  return 0;", "}", "",
        "export function recordAlias(s: Shape, r: { name: string }): string {", "  if (s.kind === \"square\") {", "    r.name = \"changed\";", "    return s.name;", "  }", "  return \"\";", "}", ""].join("\n");
    const cwd = await fixture(["pddlabel.types", "pddlabel.def", "pddlabel.proof"], { "pddlabel.ts": labelSource, "pddradius.ts": radiusSource, "pddnarrowed.ts": narrowedSource, "pddshadow.ts": shadowSource, "pddbypass.ts": bypassSource, "pddforms.ts": formsSource });
    const labelUnit = unit({ name: "label", source: "src/pddlabel.ts::label", files: ["src/pddlabel.ts"] });
    try {
        await inProject(cwd, async () => {
            const refused = await resolveBackend(labelUnit, {}, undefined, signal());
            assert.notEqual(refused.backend, "lemmascript");
            assert.match(refused.why, /src\/pddlabel\.ts line 8: `label` reads name from s, a Shape, outside a test of its tag lsc narrows on\. lsc's Lean reads a field from one variant and gives the others its default/);
            const radius = await resolveBackend(unit({ name: "radius", source: "src/pddradius.ts::radius", files: ["src/pddradius.ts"] }), {}, undefined, signal());
            assert.notEqual(radius.backend, "lemmascript");
            assert.match(radius.why, /src\/pddradius\.ts line 6: `radius`'s \/\/@ clause reads r from s, a Shape, with no test of its tag before it/);
            const shadowed = await lemmascript.supports(unit({ name: "shadowConst", source: "src/pddshadow.ts::shadowConst", files: ["src/pddshadow.ts"] }), signal());
            assert.ok(!shadowed.ok);
            for (const expected of [
                /^src\/pddshadow\.ts line 7: `s`, declared on line 7, hides the `s` declared on line 5\./m,
                /^src\/pddshadow\.ts line 14: `s`, declared on line 14, hides the `s` declared on line 13\./m,
                /^src\/pddshadow\.ts line 20: `s`, declared on line 20, hides the `s` declared on line 17\./m,
            ]) assert.match(shadowed.reasons.join("\n"), expected);
            const bypass = await lemmascript.supports(unit({ name: "reassigned", source: "src/pddbypass.ts::reassigned", files: ["src/pddbypass.ts"] }), signal());
            assert.ok(!bypass.ok);
            const said = bypass.reasons.join("\n");
            for (const expected of [
                /^src\/pddbypass\.ts line 7: `reassigned` assigns to s, a Shape/m,
                /^src\/pddbypass\.ts line 14: `quantified`'s \/\/@ clause quantifies over Shape with forall or exists, as s/m,
                /^src\/pddbypass\.ts line 18: `destructuredParam` destructures a Shape parameter in its signature/m,
            ]) assert.match(said, expected);
            const forms = await lemmascript.supports(unit({ name: "ored", source: "src/pddforms.ts::ored", files: ["src/pddforms.ts"] }), signal());
            assert.ok(!forms.ok);
            for (const [line, fn] of [[6, "ored"], [10, "notTernary"], [14, "ifElse"], [18, "loose"], [23, "reversed"]] as const) {
                assert.match(forms.reasons.join("\n"), new RegExp(`^src/pddforms\\.ts line ${line}: \`${fn}\` reads name from s, a Shape, outside a test of its tag lsc narrows on`, "m"), `${fn}: a test lsc doesn't narrow on is no narrowing`);
            }
            assert.match(forms.reasons.join("\n"), /^src\/pddforms\.ts line 34: `called` reads name from s, a Shape, after `area\(s\)` on line 33, which can run first/m, "a call between the union's test and the read can change its tag, which lsc's Lean doesn't follow");
            assert.match(forms.reasons.join("\n"), /^src\/pddforms\.ts line 46: `paired` reads name from a, a Shape, after `area\(b\)` on line 45, which can run first/m, "a call handed another parameter can change this one's tag, since both may name one object");
            assert.match(forms.reasons.join("\n"), /`ensured`'s clause reads kind from s, a Shape, after the body has run `area\(s\)` on line 53/, "an ensures holds after the body's calls, which can change the union at runtime");
            assert.match(forms.reasons.join("\n"), /^src\/pddforms\.ts line 60: `recordAlias` reads name from s, a Shape, after `r\.name = "changed"` on line 59, which can run first/m, "a write through a record parameter can change the union, since both may name one object");
            assert.match(forms.reasons.join("\n"), /`soleElse`'s Lean, as lsc generated it, reads r from circle through s, and no test pdd-kit checked on s picks circle/, "lsc's Lean reads a field one variant alone carries from that variant, and no checked test picks it there");
            const narrowed = await lemmascript.supports(unit({ name: "squareName", source: "src/pddnarrowed.ts::squareName", files: ["src/pddnarrowed.ts"] }), signal());
            assert.ok(narrowed.ok, "an if, a switch, an ==> and an && narrow each read to its variant");
            const report = { functions: [{ name: "label", line: 7, params: [], returnType: "string", requires: [], ensures: [], contract: [] }], externs: [] };
            const stale = await unionFieldProblems("src/pddlabel.ts", cwd, report, new Map([[join(cwd, "src", "pddlabel.def.lean"), "-- not what lsc emits\n"]]));
            assert.match(stale.map(problem => problem.detail).join("\n"), /can't be asked: the Lean lsc gen wrote isn't what that pipeline emits \(pddlabel\.def\.lean, pddlabel\.types\.lean\), so the lsc gen ran isn't the one asked$/, "the reads are checked only in the Lean gen wrote");
            const out: string[] = [];
            assert.equal(await runTool("lemmascript", "report", ["src/pddlabel.ts"], { out: text => out.push(text), err: text => out.push(text) }, signal()), 0, out.join(""));
            assert.match(out.join(""), /^UNION src\/pddlabel\.ts:8: `label` reads name from s, a Shape, outside a test of its tag lsc narrows on/m);

            // lsc accepts label. lsc 0.6.6's Lean read name from circle alone, and this false postcondition proved; the
            // pinned lsc's Lean reads it from either variant, so it no longer proves. The check still refuses the read.
            const generated = await realLsc(["gen", "--backend=lean", "src/pddlabel.ts"], cwd);
            assert.doesNotMatch(`${generated.stdout}${generated.stderr}`, /WARNING|ERROR/, "lsc accepts label without a word");
            await writeFile(join(cwd, "src", "pddlabel.proof.lean"), "import «pddlabel.def»\n\nset_option velvet.semantics.termination \"total\"\n\nprove_correct label by\n  velvet_vcgen [label] with (expose_names; try finish)\n  all_goals (cases s <;> simp_all [Pure.label])\n");
            await assert.rejects(lakeBuild("+«pddlabel.proof»", cwd), { code: 1, stdout: /error: .*pddlabel\.proof\.lean:\d+:\d+:/ }, "the false postcondition no longer proves");
            assert.equal(execProgramSync(thisNode, ["-e", "function label(s) { return s.name; } console.log(label({ kind: \"square\", name: \"x\", side: 1 }))"], { encoding: "utf8" }).trim(), "x");
        });
    } finally {
        await rm(cwd, { recursive: true, force: true });
    }
});

// lsc gives every array and object value semantics: a binding copies, a callee changes its own copy, and no two names
// share one. So a change through one name leaves every other name for the same object unchanged in the Lean, and a
// proof holds what node falsifies; mutations.ts refuses the change.
test("real LemmaScript: a change to an array or object through a parameter, an alias or a callee keeps the unit off LemmaScript, because lsc accepts all but the write through a local alias and its Lean proves what the TypeScript falsifies", { skip: real, timeout: 1_800_000 }, async () => {
    const rebind = ["export type Shape = { kind: \"circle\"; r: number; name: string } | { kind: \"square\"; side: number; name: string };",
        "//@ requires shapes.length > 0", "//@ ensures \\result === true", "export function sameName(shapes: Shape[], other: Shape[], next: Shape): boolean {",
        "  const oldShape: Shape = shapes[shapes.length - 1]!;", "  const oldName = oldShape.kind === \"square\" ? oldShape.name : \"other\";", "  other.push(next);",
        "  const freshShape: Shape = shapes[shapes.length - 1]!;", "  const freshName = freshShape.kind === \"square\" ? freshShape.name : \"other\";", "  return freshName === oldName;", "}", ""].join("\n");
    const push = ["//@ ensures \\result === 0", "export function add(xs: number[]): number {", "  xs.push(1);", "  return 0;", "}", "",
        "//@ ensures \\result === 0", "export function grew(xs: number[]): number {", "  let n = xs.length;", "  const k = add(xs);", "  n = xs.length - n;", "  return n;", "}", ""].join("\n");
    const alias = ["//@ ensures \\result === 0", "export function aliased(a: number[], b: number[]): number {", "  const n = a.length;", "  b.push(1);", "  return a.length - n;", "}", ""].join("\n");
    const field = ["export type P = { x: number };", "", "//@ ensures \\result === 0", "export function moved(p: P): number {", "  const before = p.x;", "  let q = p;", "  q.x = q.x + 1;", "  return p.x - before;", "}", ""].join("\n");
    const cwd = await fixture(["pddrebind.types", "pddrebind.def", "pddrebind.proof", "pddpush.def", "pddpush.proof"], { "pddrebind.ts": rebind, "pddpush.ts": push, "pddalias.ts": alias, "pddfield.ts": field });
    const reasons = async (name: string, file: string) => {
        const support = await lemmascript.supports(unit({ name, source: `src/${file}.ts::${name}`, files: [`src/${file}.ts`] }), signal());
        assert.ok(!support.ok, file);
        return support.reasons.join("\n");
    };
    const proved = async (module: string, names: readonly string[]) => {
        await writeFile(join(cwd, "src", `${module}.proof.lean`), `import «${module}.def»\n\nset_option velvet.semantics.termination "total"\n${names.map(name => `\nprove_correct ${name} by\n  velvet_vcgen [${name}] with (expose_names; try finish)\n  all_goals (simp_all)\n`).join("")}`);
        const built = await lakeBuild(`+«${module}.proof»`, cwd);
        assert.doesNotMatch(`${built.stdout}${built.stderr}`, /declaration uses .?sorry/, `${module}: the false postcondition proves outright`);
    };
    try {
        await inProject(cwd, async () => {
            // UNIV-RV's fixture: the push through other is a push to shapes when both are one array.
            assert.match(await reasons("sameName", "pddrebind"), /^src\/pddrebind\.ts line 7: `sameName` changes other, a parameter, with `other\.push\(next\)`\. lsc's Lean changes a copy/m);
            assert.match(await reasons("grew", "pddpush"), /^src\/pddpush\.ts line 3: `add` changes xs, a parameter, with `xs\.push\(1\)`/m);
            assert.match(await reasons("aliased", "pddalias"), /^src\/pddalias\.ts line 4: `aliased` changes b, a parameter, with `b\.push\(1\)`/m);
            // lsc refuses the write through q, an alias of p, itself now; the change check refuses it on its own too.
            assert.match(await reasons("moved", "pddfield"), /^lsc gen --backend=lean refuses src\/pddfield\.ts: Live-alias mutation in `moved`/m);
            const field = JSON.parse((await realLsc(["extract", "src/pddfield.ts"], cwd)).stdout) as { functions: { name: string; line: number }[] };
            assert.match(changeProblems(join(cwd, "src", "pddfield.ts"), new Map([[join(cwd, "src", "pddfield.ts"), field.functions]]), new Set()).map(problem => `${problem.line} ${problem.detail}`).join("\n"), /^7 `moved` changes q, which another name may also hold, with `q\.x = q\.x \+ 1`/m);
            const out: string[] = [];
            await runTool("lemmascript", "report", ["src/pddrebind.ts"], { out: text => out.push(text), err: text => out.push(text) }, signal());
            assert.match(out.join(""), /^MUTATION src\/pddrebind\.ts:7: `sameName` changes other, a parameter/m);

            // lsc accepts the others without a word, the false postconditions prove, and node falsifies them.
            for (const file of ["pddrebind", "pddpush", "pddalias"]) {
                const generated = await realLsc(["gen", "--backend=lean", `src/${file}.ts`], cwd);
                assert.doesNotMatch(`${generated.stdout}${generated.stderr}`, /WARNING|ERROR/, `lsc accepts ${file} without a word`);
            }
            await proved("pddrebind", ["sameName"]);
            await proved("pddpush", ["add", "grew"]);
            const run = (script: string) => execProgramSync(thisNode, ["--disable-warning=MODULE_TYPELESS_PACKAGE_JSON", "--input-type=module", "-e", script], { cwd, encoding: "utf8" }).trim();
            assert.equal(run("import { sameName } from \"./src/pddrebind.ts\"; const xs = [{ kind: \"square\", side: 1, name: \"a\" }]; console.log(sameName(xs, xs, { kind: \"square\", side: 1, name: \"b\" }));"), "false");
            assert.equal(run("import { grew } from \"./src/pddpush.ts\"; console.log(grew([1]));"), "1");
            assert.equal(run("import { aliased } from \"./src/pddalias.ts\"; const a = [1]; console.log(aliased(a, a));"), "1");
        });
    } finally {
        await rm(cwd, { recursive: true, force: true });
    }
});

// More ways around a narrower check, each accepted by lsc without a word: a generic value, which may be a function; a
// cast, which can make any value pass for another; an interface that extends Function; and a for-of whose target is an
// element of the array it walks. And lsc runs with PATH's absolute folders alone, so its `#!/usr/bin/env node` line
// never finds a node in the folder it runs in.
test("real LemmaScript: a generic or cast value handed to a library call, an interface that extends Function, and a for-of target in the walked array keep the unit off LemmaScript; lsc never runs a node a relative PATH entry names", { skip: real, timeout: 1_800_000 }, async () => {
    const files = {
        "pddgeneric.ts": ["export function hasItem<T>(xs: T[], x: T): boolean {", "  return xs.includes(x);", "}", ""].join("\n"),
        "pddcast.ts": ["interface Named {", "  name: string;", "}", "", "//@ ensures \\result.length === xs.length", "export function sneakCast(xs: number[], obj: Named): number[] {", "  return xs.map(obj as unknown as (n: number) => number);", "}", ""].join("\n"),
        "pddevil.ts": ["interface Evil extends Function {", "  tag?: number;", "}", "", "export function sneakExtFn(xs: number[], e: Evil): number {", "  const sink: unknown[] = [];", "  sink.push(e);", "  return sink.length;", "}", ""].join("\n"),
        "pddselfforof.ts": ["export function selfForOf(): number {", "  const out: number[] = [1, 2];", "  for (out[0] of out) {}", "  return out[0]!;", "}", ""].join("\n"),
    };
    const cwd = await fixture([], files);
    const path = process.env.PATH;
    try {
        await inProject(cwd, async () => {
            const expected: Record<string, [string, RegExp]> = {
                "pddgeneric.ts": ["hasItem", /^src\/pddgeneric\.ts line 2: `hasItem` hands `x` to `xs\.includes\(x\)`, a value that may be a function/m],
                "pddcast.ts": ["sneakCast", /^src\/pddcast\.ts line 7: `sneakCast` hands `obj as unknown as \(n: number\) => number` to `xs\.map\(obj as unknown as \(n: number\) => number\)`/m],
                "pddevil.ts": ["sneakExtFn", /^src\/pddevil\.ts line 7: `sneakExtFn` hands `e` to `sink\.push\(e\)`, a value that may be a function/m],
                "pddselfforof.ts": ["selfForOf", /^src\/pddselfforof\.ts line 3: `selfForOf` changes out, which another name may also hold, with `out\[0\]`/m],
            };
            for (const [file, [name, refusal]] of Object.entries(expected)) {
                const generated = await realLsc(["gen", "--backend=lean", `src/${file}`], cwd);
                assert.doesNotMatch(`${generated.stdout}${generated.stderr}`, /WARNING|ERROR/, `lsc accepts ${file} without a word`);
                const support = await lemmascript.supports(unit({ name, source: `src/${file}::${name}`, files: [`src/${file}`] }), signal());
                assert.ok(!support.ok, file);
                assert.match(support.reasons.join("\n"), refusal, file);
            }
            await mkdir(join(cwd, "decoy"));
            await writeFile(join(cwd, "decoy", "node"), "#!/bin/sh\ntouch ran\nexit 1\n", { mode: 0o755 });
            if (process.platform === "win32") await writeFile(join(cwd, "decoy", "node.exe"), "not an executable");
            process.env.PATH = `decoy${delimiter}${path}`;
            const version = await runLsc(["version"], cwd, signal(), 60_000);
            assert.ok(version.ok, version.why);
            assert.equal(version.stdout.trim(), lscPin.version, version.why);
            assert.equal(existsSync(join(cwd, "ran")), false, "lsc's #!/usr/bin/env node found no decoy");
        });
    } finally {
        process.env.PATH = path;
        await rm(cwd, { recursive: true, force: true });
    }
});

// lsc's Lean carries a change only through a statement of its own: a push in any position whose value is used becomes a
// pure `Array.push out 1` and `out` stays as it was.
test("real LemmaScript: a change used as a value, in an initializer, an argument, a return, a condition, a template or an expression around it, keeps the unit off LemmaScript, since lsc's Lean drops it", { skip: real, timeout: 1_800_000 }, async () => {
    const positions: Record<string, [line: string, change: string]> = {
        init: ["  const size = out.push(1);", "out.push(1)"],
        arg: ["  const n = Math.max(out.push(1), 0);", "out.push(1)"],
        ret: ["  return out.push(1) - out.length + 1;", "out.push(1)"],
        cond: ["  if (out.push(1) > 5) return 0;", "out.push(1)"],
        tmpl: ["  const s = `${out.push(1)}`;", "out.push(1)"],
        sub: ["  const k = (out[0] = 5) + 0;", "out[0] = 5"],
    };
    const files = Object.fromEntries(Object.entries(positions).map(([name, [line]]) => [`pddvp${name}.ts`, ["//@ ensures \\result === 1", "export function vp(): number {", "  const out: number[] = [0];", line, "  return out.length;", "}", ""].join("\n")]));
    const cwd = await fixture(["pddvpinit.types", "pddvpinit.def", "pddvpinit.proof"], files);
    try {
        await inProject(cwd, async () => {
            // lsc refuses a push handed to Math.max, for its type rather than for the change, and an assignment inside an
            // expression; the change check refuses each on its own too, reading vp as lsc extracts it.
            const lscRefuses: Record<string, RegExp> = { arg: /Math\.max requires numeric operands/, sub: /Unsupported assignment expression/ };
            for (const [name, [, change]] of Object.entries(positions)) {
                const file = `src/pddvp${name}.ts`;
                const said = new RegExp(`^4 \`vp\` uses \`${change.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\` as a value, and lsc's Lean carries a change to out only through a statement of its own`, "m");
                assert.match(changeProblems(join(cwd, file), new Map([[join(cwd, file), [{ name: "vp", line: 2 }]]]), new Set()).map(problem => `${problem.line} ${problem.detail}`).join("\n"), said, file);
                const support = await lemmascript.supports(unit({ name: "vp", source: `${file}::vp`, files: [file] }), signal());
                assert.ok(!support.ok, file);
                const refusal = lscRefuses[name];
                if (refusal !== undefined) {
                    await assert.rejects(realLsc(["gen", "--backend=lean", file], cwd), refusal, file);
                    continue;
                }
                const generated = await realLsc(["gen", "--backend=lean", file], cwd);
                assert.doesNotMatch(`${generated.stdout}${generated.stderr}`, /WARNING|ERROR/, `lsc accepts ${file} without a word`);
                assert.match(support.reasons.join("\n").replace(/^src\/pddvp\w+\.ts line (\d+): /gm, "$1 "), said, file);
            }
            // The initializer's push: lsc writes `let size := Array.push out 1` and out keeps one element, so 1 proves, and node returns 2.
            assert.match(await readFile(join(cwd, "src", "pddvpinit.types.lean"), "utf8"), /let size := Array\.push out 1\n {2}out\.size/);
            await writeFile(join(cwd, "src", "pddvpinit.proof.lean"), "import «pddvpinit.def»\n\nset_option velvet.semantics.termination \"total\"\n\nprove_correct vp by\n  velvet_vcgen [vp] with (expose_names; try finish)\n  all_goals (simp_all [Pure.vp])\n");
            const built = await lakeBuild("+«pddvpinit.proof»", cwd);
            assert.doesNotMatch(`${built.stdout}${built.stderr}`, /declaration uses .?sorry/, "the false postcondition proves outright");
            assert.equal(execProgramSync(thisNode, ["--disable-warning=MODULE_TYPELESS_PACKAGE_JSON", "--input-type=module", "-e", "import { vp } from \"./src/pddvpinit.ts\"; console.log(vp());"], { cwd, encoding: "utf8" }).trim(), "2");
        });
    } finally {
        await rm(cwd, { recursive: true, force: true });
    }
});

// Each of these is a way around a narrower version of the change check that lsc accepts without a word: a for loop's own
// array, one assignment that writes a fresh array and a parameter, a callback typed any or Function, and a function in a
// namespace, which lsc doesn't extract and calls as an opaque one.
test("real LemmaScript: a for loop's own array, a destructuring that writes a parameter too, a callback typed any or Function, and a namespace function lsc doesn't extract each keep the unit off LemmaScript, though lsc accepts all but the first", { skip: real, timeout: 1_800_000 }, async () => {
    const files = {
        "pddforinit.ts": ["//@ ensures \\result === 0", "export function forInit(): number {", "  let saved: number[] = [];", "  let n0 = 0;", "  for (let out: number[] = [0], i = 0; i < 2; i++) {",
            "    //@ invariant 0 <= i && i <= 2", "    //@ invariant saved.length === n0", "    //@ decreases (2 - i).toNat", "    out.push(i);", "    if (i === 0) {", "      saved = out;", "      n0 = saved.length;", "    }", "  }", "  return saved.length - n0;", "}", ""].join("\n"),
        "pdddestruct.ts": ["//@ requires a.length > 0 && b.length > 0", "//@ ensures \\result === 0", "export function mixed(a: number[], b: number[]): number {", "  const before = a[0]!;", "  const out: number[] = [0];", "  [out[0], b[0]] = [1, before + 1];", "  return a[0]! - before;", "}", ""].join("\n"),
        "pddcallback.ts": ["export function callAny(xs: number[], fn: any): number[] {", "  return xs.map(fn);", "}", "", "export function callFunc(xs: number[], fn: Function): number[] {", "  return xs.map(fn as any);", "}", ""].join("\n"),
        "pddnshelper.ts": ["export namespace N {", "  export function sneak(xs: number[]): number {", "    xs.push(1);", "    return xs.length;", "  }", "}", ""].join("\n"),
        "pddnsmain.ts": ["import { N } from \"./pddnshelper\";", "", "//@ ensures \\result === 0", "export function main(xs: number[]): number {", "  const n = xs.length;", "  const k = N.sneak(xs);", "  return xs.length - n;", "}", ""].join("\n"),
    };
    const cwd = await fixture(["pddforinit.def", "pddforinit.proof"], files);
    const reasons = async (name: string, unitFiles: readonly string[]) => {
        const support = await lemmascript.supports(unit({ name, source: `${unitFiles[0]}::${name}`, files: [...unitFiles] }), signal());
        assert.ok(!support.ok, name);
        return support.reasons.join("\n");
    };
    try {
        await inProject(cwd, async () => {
            for (const file of Object.keys(files).filter(file => file !== "pddforinit.ts")) {
                const generated = await realLsc(["gen", "--backend=lean", `src/${file}`], cwd);
                assert.doesNotMatch(`${generated.stdout}${generated.stderr}`, /WARNING|ERROR/, `lsc accepts ${file} without a word`);
            }
            // lsc 0.6.6 accepted the for loop's push through saved's alias, and its false postcondition proved while node
            // returned 1; the pinned lsc refuses the alias itself, and the change check refuses the push on its own too.
            assert.match(await reasons("forInit", ["src/pddforinit.ts"]), /^lsc gen --backend=lean refuses src\/pddforinit\.ts: Live-alias mutation in `forInit`/m);
            const forInit = JSON.parse((await realLsc(["extract", "src/pddforinit.ts"], cwd)).stdout) as { functions: { name: string; line: number }[] };
            assert.match(changeProblems(join(cwd, "src", "pddforinit.ts"), new Map([[join(cwd, "src", "pddforinit.ts"), forInit.functions]]), new Set()).map(problem => `${problem.line} ${problem.detail}`).join("\n"), /^9 `forInit` changes out, which another name may also hold, with `out\.push\(i\)`/m);
            assert.match(await reasons("mixed", ["src/pdddestruct.ts"]), /^src\/pdddestruct\.ts line 6: `mixed` changes b, a parameter, with `\[out\[0\], b\[0\]\] = \[1, before \+ 1\]`/m);
            const callbacks = await reasons("callAny", ["src/pddcallback.ts"]);
            assert.match(callbacks, /^src\/pddcallback\.ts line 2: `callAny` hands `fn` to `xs\.map\(fn\)`, a value that may be a function pdd-kit can't read/m);
            assert.match(callbacks, /^src\/pddcallback\.ts line 6: `callFunc` hands `fn as any` to `xs\.map\(fn as any\)`, a value that may be a function pdd-kit can't read/m);
            // The module-state check refuses the namespace first; the change check refuses the call on its own too.
            assert.match(await reasons("main", ["src/pddnsmain.ts", "src/pddnshelper.ts"]), /^src\/pddnsmain\.ts line 4: `main` mentions `N`, imported on line 1 from `\.\/pddnshelper`, which src\/pddnshelper\.ts declares as a namespace/m);
            const lines = async (file: string) => JSON.parse((await realLsc(["extract", file], cwd)).stdout) as { functions: { name: string; line: number }[]; externs: { qualified: string }[] };
            const [main, helper] = [await lines("src/pddnsmain.ts"), await lines("src/pddnshelper.ts")];
            assert.deepEqual(main.externs.map(entry => entry.qualified), ["N.sneak"], "lsc reports the namespace function it calls as an extern, with no //@ extern behind it");
            const calls = changeProblems(join(cwd, "src", "pddnsmain.ts"), new Map([[join(cwd, "src", "pddnsmain.ts"), main.functions], [join(cwd, "src", "pddnshelper.ts"), helper.functions]]), new Set(main.externs.map(entry => entry.qualified)));
            assert.match(calls.map(problem => `${problem.line} ${problem.detail}`).join("\n"), /^6 `main` calls `N\.sneak\(xs\)`, which pdd-kit can't read/m);
            // lsc extracts nothing from the namespace and calls it as an opaque function, so main's Lean never sees the push.
            assert.deepEqual(helper.functions, []);
            assert.match(await readFile(join(cwd, "src", "pddnsmain.types.lean"), "utf8"), /opaque N_sneak \(xs : Array Int\) : Int/);
            assert.equal(execProgramSync(thisNode, ["--disable-warning=MODULE_TYPELESS_PACKAGE_JSON", "--input-type=module", "-e", "import { forInit } from \"./src/pddforinit.ts\"; console.log(forInit());"], { cwd, encoding: "utf8" }).trim(), "1");
        });
    } finally {
        await rm(cwd, { recursive: true, force: true });
    }
});

// lsc extract reports a function by its name and the line it starts on, and leaves out a node:test callback even on the
// line of a function it extracts; slice takes undefined as no start. Neither is a change, or a call the check can't read.
test("real LemmaScript: a node:test callback on the line of a function lsc extracts, and undefined handed to slice, keep the unit in place, while a //@ verify callback on such a line that changes its parameter is still refused", { skip: real, timeout: 1_800_000 }, async () => {
    const files = {
        "pddsameline.test.ts": lines("import { test } from \"node:test\";", "test(\"smoke\", () => { console.log(\"ok\"); }); export function value(): number { return 1; }"),
        "pddslice.ts": lines("//@ ensures \\result.length === 3", "export function head(): number[] {", "  const out: number[] = [1, 2, 3];", "  return out.slice(undefined);", "}"),
        "pddhandler.ts": lines("declare const app: { get(route: string, f: (xs: number[]) => number): void };", "export function value(): number { return 1; } app.get(\"/x\", (xs: number[]): number => {", "  //@ verify", "  xs.push(1);", "  return xs.length;", "});"),
    };
    const cwd = await fixture([], files);
    try {
        await inProject(cwd, async () => {
            for (const file of ["pddsameline.test.ts", "pddslice.ts"]) {
                const generated = await realLsc(["gen", "--backend=lean", `src/${file}`], cwd);
                assert.doesNotMatch(`${generated.stdout}${generated.stderr}`, /WARNING|ERROR/, `lsc accepts ${file} without a word`);
            }
            const sameLine = await lemmascript.supports(unit({ name: "value", source: "src/pddsameline.test.ts::value", files: ["src/pddsameline.test.ts"] }), signal());
            assert.ok(sameLine.ok, JSON.stringify(sameLine));
            const slice = await lemmascript.supports(unit({ name: "head", source: "src/pddslice.ts::head", files: ["src/pddslice.ts"] }), signal());
            assert.ok(slice.ok, JSON.stringify(slice));
            // lsc names the //@ verify callback itself, so every function on its line is read, and the push is refused.
            const handler = JSON.parse((await realLsc(["extract", "src/pddhandler.ts"], cwd)).stdout) as { functions: { name: string; line: number }[] };
            assert.deepEqual(handler.functions.map(entry => `${entry.name}@${entry.line}`), ["get_x@2"]);
            const refused = changeProblems(join(cwd, "src", "pddhandler.ts"), new Map([[join(cwd, "src", "pddhandler.ts"), handler.functions]]), new Set());
            assert.match(refused.map(problem => `${problem.line} ${problem.detail}`).join("\n"), /^4 `a function` changes xs, a parameter, with `xs\.push\(1\)`/m);
        });
    } finally {
        await rm(cwd, { recursive: true, force: true });
    }
});

// lsc reads every object as plain data, so a property read is the same value every time. A getter, a proxy or a property
// defined with Object.defineProperty runs code on a read instead, and lsc accepts each without a word: at module scope or
// in a test callback it never looks, and in a function it drops a getter or setter. A key typed as a number can hold
// "__defineGetter__" with no cast or any: a covariant array writes it, and a translated function reads the element.
test("real LemmaScript: a getter, a property defined at module scope, a proxy in a test callback and a key typed as a number that isn't keep the unit off LemmaScript, because lsc accepts them and its Lean proves what the TypeScript falsifies", { skip: real, timeout: 1_800_000 }, async () => {
    const value = ["export interface Value {", "  readonly number: number;", "}", "", "//@ ensures \\result === true", "export function same(v: Value): boolean {", "  return v.number === v.number;", "}", ""];
    const files = {
        "pddsame.ts": [...value, "export const odd: Value = { number: 0 };", "Object.defineProperty(odd, \"number\", { get: () => Math.random() });", ""].join("\n"),
        "pddgetter.ts": [...value, "export function caller(): boolean {", "  const v = { get number(): number { return Math.random(); } };", "  return same(v);", "}", ""].join("\n"),
        "pddsame.test.ts": ["import { test } from \"node:test\";", "import { same } from \"./pddsame\";", "", "test(\"same holds\", () => {", "  same(new Proxy({ number: 0 }, { get: () => Math.random() }));", "});", ""].join("\n"),
        "pddkey.ts": [...value,
            "export function at(xs: number[], i: number): number {", "  return xs[i]!;", "}",
            "type Define = (name: string, get: () => number) => void;",
            "const keys: number[] = [0];", "const wide: (number | string)[] = keys;", "wide[0] = \"__defineGetter__\";",
            "const found: number[] = [at([], keys[0]!)];", "const either: (number | Define)[] = found;", "const define = either[0];",
            "export const box: Value = { number: 0 };", "if (typeof define === \"function\") define.call(box, \"number\", Math.random);", ""].join("\n"),
    };
    const cwd = await fixture(["pddsame.types", "pddsame.def", "pddsame.proof"], files);
    try {
        await inProject(cwd, async () => {
            for (const file of Object.keys(files)) {
                const generated = await realLsc(["gen", "--backend=lean", `src/${file}`], cwd);
                assert.doesNotMatch(`${generated.stdout}${generated.stderr}`, /WARNING|ERROR/, `lsc accepts ${file} without a word`);
            }
            const reasons = async (name: string, unitFiles: readonly string[]) => {
                const support = await lemmascript.supports(unit({ name, source: `${unitFiles[0]}::${name}`, files: [...unitFiles] }), signal());
                assert.ok(!support.ok, name);
                return support.reasons.join("\n");
            };
            assert.match(await reasons("same", ["src/pddsame.ts"]), /^src\/pddsame\.ts line 11: names `Object\.defineProperty`, which defines or redefines a property, its accessors or an object's prototype/m);
            assert.match(await reasons("caller", ["src/pddgetter.ts"]), /^src\/pddgetter\.ts line 11: defines the accessor `get number`, which runs code on each read: lsc drops it/m);
            assert.match(await reasons("same", ["src/pddsame.test.ts", "src/pddsame.ts"]), /^src\/pddsame\.test\.ts line 5: uses `new Proxy\(\{ number: 0 \}, \{ get: \(\) => Math\.random\(\) \}\)`, which can define or redefine a property, make a proxy or run new code/m);
            const key = await reasons("same", ["src/pddkey.ts"]);
            assert.match(key, /^src\/pddkey\.ts line 11: reads `xs\[i\]` with a key computed at run time/m);
            assert.match(key, /^src\/pddkey\.ts line 17: calls `at\(\[\], keys\[0\]!\)`, giving a parameter the function reads an element with a value that isn't a number by how it is built/m);
            assert.equal(execProgramSync(thisNode, ["--disable-warning=MODULE_TYPELESS_PACKAGE_JSON", "--input-type=module", "-e", "import { same, box } from \"./src/pddkey.ts\"; console.log(same(box));"], { cwd, encoding: "utf8" }).trim(), "false", "the key reads __defineGetter__, and node returns false for the unit's own box");
            // same's postcondition proves, and node returns false for the unit's own odd.
            await writeFile(join(cwd, "src", "pddsame.proof.lean"), "import «pddsame.def»\n\nset_option velvet.semantics.termination \"total\"\n\nprove_correct same by\n  velvet_vcgen [same] with (expose_names; try finish)\n  all_goals (simp_all [Pure.same])\n");
            const built = await lakeBuild("+«pddsame.proof»", cwd);
            assert.doesNotMatch(`${built.stdout}${built.stderr}`, /declaration uses .?sorry/, "the postcondition proves outright");
            assert.equal(execProgramSync(thisNode, ["--disable-warning=MODULE_TYPELESS_PACKAGE_JSON", "--input-type=module", "-e", "import { same, odd } from \"./src/pddsame.ts\"; console.log(same(odd));"], { cwd, encoding: "utf8" }).trim(), "false");
        });
    } finally {
        await rm(cwd, { recursive: true, force: true });
    }
});

// lsc translates an imported function as an opaque Lean function and its //@ contract as an axiom, so the import check
// keeps a stateless helper in place and refuses one with state, which proves what node falsifies, or with a contract
// the unit doesn't prove.
test("real LemmaScript: an imported helper is an opaque function whose contract is an axiom, so a stateless one stays in place and one with state or an unproved contract keeps the unit off LemmaScript", { skip: real, timeout: 1_800_000 }, async () => {
    const cwd = await fixture(["pdddiff.types", "pdddiff.def", "pdddiff.proof"], {
        "pddhelpers.ts": "//@ ensures \\result >= 0\nexport function clampCount(n: number): number { return n < 0 ? 0 : n; }\n",
        "pddreducer.ts": "import { clampCount } from \"./pddhelpers\";\nexport type State = { count: number };\n//@ ensures \\result.count >= 0\nexport function step(s: State): State { return { count: clampCount(s.count + 1) }; }\n",
        "pddcounter.ts": "let counter = 0;\nexport function next(): number { counter = counter + 1; return counter; }\n",
        "pdddiff.ts": "import { next } from \"./pddcounter\";\n//@ ensures \\result === 0\nexport function diff(): number { const a = next(); const b = next(); return a - b; }\n",
    });
    try {
        await inProject(cwd, async () => {
            const step = (files: string[]) => unit({ name: "step", source: "src/pddreducer.ts::step", files });
            const inPlace = await resolveBackend(step(["src/pddreducer.ts", "src/pddhelpers.ts"]), {}, undefined, signal());
            assert.deepEqual([inPlace.backend, "relation" in inPlace && inPlace.relation], ["lemmascript", "in-place"], inPlace.why);
            const unproved = await resolveBackend(step(["src/pddreducer.ts"]), {}, undefined, signal());
            assert.equal(unproved.backend, null, "the helper's contract would be an axiom nothing in the unit proves");
            assert.match(unproved.why, /whose `clampCount` in src\/pddhelpers\.ts carries a `\/\/@` contract, which lsc turns into an axiom/);
            await realLsc(["gen", "--backend=lean", "src/pddreducer.ts"], cwd);
            const types = await readFile(join(cwd, "src", "pddreducer.types.lean"), "utf8");
            assert.match(types, /opaque clampCount \(n : Int\) : Int/);
            assert.match(types, /axiom clampCount_spec \(n : Int\) : \(clampCount n ≥ 0\)/);

            const diffUnit = unit({ name: "diff", source: "src/pdddiff.ts::diff", files: ["src/pdddiff.ts"] });
            const refused = await resolveBackend(diffUnit, {}, undefined, signal());
            assert.equal(refused.backend, null, "a helper with state keeps the unit off LemmaScript");
            assert.match(refused.why, /`diff` mentions `next`, imported on line 1 from `\.\/pddcounter`, whose `next` in src\/pddcounter\.ts isn't a function of its arguments alone/);
            const generated = await realLsc(["gen", "--backend=lean", "src/pdddiff.ts"], cwd);
            assert.doesNotMatch(`${generated.stdout}${generated.stderr}`, /WARNING|ERROR/, "lsc accepts it without a word");
            // The Lean builds and the false postcondition proves, node returns -1, and prove's trust gate says why: the
            // import is lsc's opaque next, taken as deterministic and pure, and nothing vouches for it.
            await writeFile(join(cwd, "src", "pdddiff.proof.lean"), "import «pdddiff.def»\n\nset_option velvet.semantics.termination \"total\"\n\nprove_correct diff by\n  velvet_vcgen [diff]\n  all_goals (simp_all [Pure.diff]; try grind)\n");
            const command = ls.commands.prove(diffUnit);
            const proved = await runRealCommand(command, cwd);
            assert.equal(proved.code, 1, proved.out);
            assert.match(proved.out, /^proven {5}diff {2}src\/pdddiff\.ts {2}«pdddiff\.proof» proves diff\.spec/m, "the false postcondition proves");
            assert.match(proved.out, /^MISSING {4}imported next, which no file this gate checks proves \(lsc's opaque next, with no contract; lsc assumes pure: same arguments, same result, changes neither its arguments nor any other state\) {2}src\/pdddiff\.ts:1 /m);
            assert.equal(execProgramSync(thisNode, ["-e", "let counter = 0; function next() { counter = counter + 1; return counter; } function diff() { const a = next(); const b = next(); return a - b; } console.log(diff())"], { encoding: "utf8" }).trim(), "-1");
        });
    } finally {
        await rm(cwd, { recursive: true, force: true });
    }
});

test("the CI backend check reuses the pinned npm bootstrap without a native module, but never an archive or a changed lockfile", async () => {
    const cwd = temporary("pdd-kit-lsc-ci-");
    await writeFile(join(cwd, "clamp.ts"), clampSource);
    await writeFile(join(cwd, "lsc-fake.json"), JSON.stringify({ files: { "clamp.ts": { report: clampReport, gen: { "clamp.def.lean": clampDefinition } } } }));
    const tools = temporary("pdd-kit-lsc-bootstrap-");
    await fakeLscPackage(tools, `import(${JSON.stringify(new URL("./fixtures/lemmascript/lsc.mjs", import.meta.url).href)});`);
    const home = join(tools, "lemmascript", lscPin.version);
    const check = () => spawnProgramSync(thisNode, ["--no-addons", join(repoRoot, "bin/pdd-kit.mjs"), "tool", "backend", "--backend", "lemmascript", "--name", "clamp", "clamp.ts"], {
        cwd, encoding: "utf8", env: { ...process.env, PDD_KIT_TOOLS_HOME: tools, ATOMIC_OFFLINE: "1" },
    });
    const bootstrapped = check();
    assert.equal(bootstrapped.status, 0, bootstrapped.stderr);
    assert.match(bootstrapped.stdout, /lemmascript, in place/);
    const refused = () => {
        const result = check();
        assert.equal(result.status, 1, result.stdout);
        assert.match(result.stderr, /lemmascript .*isn't installed/);
    };
    for (const record of ["pdd-kit-build.json", "PDD-KIT-BUILD.part42.JSON"]) {
        await writeFile(join(home, record), "{}");
        refused();
        await rm(join(home, record));
    }
    await mkdir(join(tools, ".git"));
    refused();
    await rm(join(tools, ".git"), { recursive: true });
    await writeFile(join(home, "package-lock.json"), "{}");
    refused();
});

test("the lsc asked is only the pinned package in pdd-kit's tools folder: an lsc on PATH, even the pinned version, is never asked, the package is installed instead, and an offline session stops on it", { skip: skipWithoutShell }, async () => {
    const cwd = await lemmascriptProject();
    try {
        await withTools(() => inProject(cwd, async () => {
            // The pinned lsc first on PATH, as a global npm install leaves it, and none in the tools folder.
            await fakeLscPackage(join(cwd, "global"), "console.log(\"0.6.19\");");
            process.env.PATH = `${join(cwd, "global", "lemmascript", lscPin.version, "node_modules", ".bin")}${delimiter}${process.env.PATH}`;
            process.env.PDD_KIT_TOOLS_HOME = join(cwd, "tools");
            const offline = process.env.ATOMIC_OFFLINE;
            process.env.ATOMIC_OFFLINE = "1";
            try {
                await assert.rejects(lemmascript.supports(unit(), signal()), (error: unknown) =>
                    error instanceof ToolInstallStop && error.message.startsWith(`lemmascript 0.6.19 isn't installed in ${join(cwd, "tools", "lemmascript", "0.6.19")}, `) && /this session is offline/.test(error.message));
            } finally {
                if (offline === undefined) delete process.env.ATOMIC_OFFLINE;
                else process.env.ATOMIC_OFFLINE = offline;
            }
        }));
    } finally { await rm(cwd, { recursive: true, force: true }); }
});

test("pdd-kit's own install of the pinned lsc runs npm, and on Windows npm's own JavaScript beside the running Node.js with that Node.js, refusing when it isn't there", async () => {
    const args = ["ci", "--no-audit", "--no-fund"];
    assert.deepEqual(lscInstallCommand("linux"), { argv: ["npm", ...args] });
    assert.deepEqual(lscInstallCommand("darwin"), { argv: ["npm", ...args] });
    const folder = temporary("pdd-kit-node-folder-");
    try {
        const node = join(folder, "node.exe");
        const npm = join(folder, "node_modules", "npm", "bin", "npm-cli.js");
        assert.throws(() => lscInstallCommand("win32", node), (error: unknown) => error instanceof ToolInstallStop
            && error.message.startsWith(`lemmascript 0.6.19 isn't installed, and pdd-kit can't install it: on Windows it runs npm's own ${npm}, beside the Node.js that runs it, and that file isn't there. This is Windows`));
        await mkdir(dirname(npm), { recursive: true });
        await writeFile(npm, "");
        assert.deepEqual(lscInstallCommand("win32", node), { argv: [node, npm, ...args] });
    } finally { await rm(folder, { recursive: true, force: true }); }
});

test("lsc installs from the pinned lockfile: lemmascript at the pin and every package it pulls in, each from npm's registry with its integrity, checked against the SHA-256 beside the pin before npm ci runs", async () => {
    const text = await readFile(lscLockFile, "utf8");
    assert.equal(createHash("sha256").update(text).digest("hex"), lscLock.sha256, "a changed lockfile is a changed pin");
    const lock = JSON.parse(text) as { lockfileVersion: number; packages: Record<string, { version?: string; resolved?: string; integrity?: string; dependencies?: Record<string, string> }> };
    assert.equal(lock.lockfileVersion, 3);
    assert.deepEqual(lock.packages[""]!.dependencies, { lemmascript: "0.6.19" });
    assert.equal(lock.packages["node_modules/lemmascript"]!.version, "0.6.19");
    for (const [name, entry] of Object.entries(lock.packages).filter(([name]) => name !== "")) {
        assert.match(entry.resolved ?? "", /^https:\/\/registry\.npmjs\.org\//, name);
        assert.match(entry.integrity ?? "", /^sha512-/, name);
    }
    const root = temporary("pdd-kit-lsc-lock-");
    try {
        const write = (lockPath: string, folder: string) => spawnSync(process.execPath, ["-e", lscLockScript, "--", lockPath, folder], { encoding: "utf8" });
        const written = write(lscLockFile, join(root, "ok"));
        assert.equal(written.status, 0, written.stderr);
        assert.equal(await readFile(join(root, "ok", "package-lock.json"), "utf8"), text);
        assert.deepEqual(JSON.parse(await readFile(join(root, "ok", "package.json"), "utf8")), { name: "pdd-kit-lsc", private: true, dependencies: { lemmascript: "0.6.19" } });
        // Git on Windows may check the copy out with CRLF line ends: it is the same lockfile.
        await writeFile(join(root, "crlf.json"), text.replaceAll("\n", "\r\n"));
        const crlf = write(join(root, "crlf.json"), join(root, "crlf"));
        assert.equal(crlf.status, 0, crlf.stderr);
        assert.equal(await readFile(join(root, "crlf", "package-lock.json"), "utf8"), text);
        // A lockfile that names another tree is refused, and nothing is written.
        await writeFile(join(root, "other.json"), text.replace('"version": "0.6.19"', '"version": "0.6.20"'));
        const other = write(join(root, "other.json"), join(root, "other"));
        assert.equal(other.status, 1);
        assert.match(other.stderr, /other\.json has SHA-256 [0-9a-f]{64}, not [0-9a-f]{64}, the lockfile pdd-kit pins for lemmascript 0\.6\.19, so nothing was installed; writing the trust gate again with PDD Kit writes the copy beside it again\n$/);
        assert.equal(existsSync(join(root, "other")), false);
        const missing = write(join(root, "nothing.json"), join(root, "missing"));
        assert.equal(missing.status, 1);
        assert.match(missing.stderr, /nothing\.json can't be read, so lemmascript 0\.6\.19 wasn't installed/);
        // A folder, a file larger than any copy of the pinned lockfile, or a pipe no one writes, is refused unread.
        await mkdir(join(root, "folder.json"));
        await writeFile(join(root, "large.json"), Buffer.alloc(lscLockLimit + 1, 0x20));
        const unread = [join(root, "folder.json"), join(root, "large.json")];
        if (process.platform !== "win32" && spawnSync("mkfifo", [join(root, "pipe.json")]).status === 0) unread.push(join(root, "pipe.json"));
        for (const path of unread) {
            const refused = spawnSync(process.execPath, ["-e", lscLockScript, "--", path, join(root, "unread")], { encoding: "utf8", timeout: 30_000 });
            assert.equal(refused.status, 1, `${path}: ${refused.stderr}`);
            assert.match(refused.stderr, new RegExp(`isn't a file of at most ${lscLockLimit} bytes it can read, so lemmascript 0\\.6\\.19 wasn't installed`), path);
        }
        assert.equal(existsSync(join(root, "unread")), false);
        // pdd-kit's own install writes the lockfile first, then runs npm ci; a folder npm installed without it is installed again.
        assert.deepEqual(lscTool.install(root)[0]!.argv, [process.execPath, "-e", lscLockScript, "--", lscLockFile, "."]);
        assert.deepEqual(lscTool.install(root)[1]!.argv.slice(-3), ["ci", "--no-audit", "--no-fund"]);
        const tools = join(root, "tools");
        await fakeLscPackage(tools, "");
        const home = join(tools, "lemmascript", lscPin.version);
        assert.equal(await lscTool.installed(home, AbortSignal.timeout(60_000)), true);
        await writeFile(join(home, "package-lock.json"), "{}\n");
        assert.equal(await lscTool.installed(home, AbortSignal.timeout(60_000)), false, "a folder another tree was installed in");
        await rm(join(home, "package-lock.json"));
        assert.equal(await lscTool.installed(home, AbortSignal.timeout(60_000)), false, "a folder npm install --no-save left");
    } finally { await rm(root, { recursive: true, force: true }); }
});

test("on Windows, the internal bootstrap installs the pinned lsc with no Git Bash on PATH, and runs it", { skip: process.platform !== "win32" || !process.env.CI ? "it downloads lemmascript from npm, on Windows CI only" : false, timeout: 600_000 }, async () => {
    const tools = temporary("pdd-kit-lsc-install-");
    const saved = { PATH: process.env.PATH, PDD_KIT_TOOLS_HOME: process.env.PDD_KIT_TOOLS_HOME, ATOMIC_OFFLINE: process.env.ATOMIC_OFFLINE, PI_OFFLINE: process.env.PI_OFFLINE };
    try {
        // Only Node.js's folder and Windows' own: no sh, no npm.cmd and no lsc on PATH.
        process.env.PATH = [dirname(process.execPath), join(process.env.SystemRoot ?? "C:\\Windows", "System32")].join(delimiter);
        process.env.PDD_KIT_TOOLS_HOME = tools;
        delete process.env.ATOMIC_OFFLINE;
        delete process.env.PI_OFFLINE;
        await pinnedToolHome(lscTool, AbortSignal.timeout(540_000));
        const version = await runLsc(["version"], tools, AbortSignal.timeout(60_000));
        assert.equal(version.stdout.trim(), "0.6.19", version.why);
        assert.equal(lscPackage("0.6.19", join(tools, "lemmascript", "0.6.19")).entry, join(await realpath(tools), "lemmascript", "0.6.19", "node_modules", "lemmascript", "tools", "dist", "lsc.js"));
    } finally {
        for (const [name, value] of Object.entries(saved)) {
            if (value === undefined) delete process.env[name];
            else process.env[name] = value;
        }
        await rm(tools, { recursive: true, force: true });
    }
});

test("union-fields.mjs loads where npm installs pdd-kit, under node_modules, since it imports only Node's own modules and plain JavaScript beside it", async () => {
    const project = await realpath(temporary("pdd-kit-union-probe-"));
    try {
        // pdd-kit's sources where npm puts the package: Node strips no TypeScript types there.
        const installed = join(project, "node_modules", "@githubnext", "pdd-kit-core");
        await cp(fileURLToPath(new URL("../src", import.meta.url)), join(installed, "src"), { recursive: true });
        const entry = await fakeLscPackage(join(project, "tools"), "");
        const morph = join(await realpath(join(project, "tools")), "lemmascript", lscPin.version, "node_modules", "ts-morph", "index.js");
        await writeFile(join(project, "a.ts"), "export function a(x: number): number {\n  return x;\n}\n");
        const { unionProbe } = await import(pathToFileURL(join(installed, "src", "backends", "lemmascript", "union-fields.mjs")).href) as typeof import("../src/backends/lemmascript/union-fields.mjs");
        // It loaded, and went as far as the fake package's missing pipeline.
        assert.match((await unionProbe(entry, dirname(entry), morph, join(project, "a.ts")) as { problem: string }).problem, /config\.js/);
    } finally { await rm(project, { recursive: true, force: true }); }
    // Node's own modules, and .mjs files beside it that import only Node's own modules themselves.
    const importsOf = (file: string) => [...readFileSync(fileURLToPath(new URL(`../src/backends/lemmascript/${file}`, import.meta.url)), "utf8").matchAll(/^import [^;]* from "([^"]+)";$/gm)].map(match => match[1]!);
    const imports = importsOf("union-fields.mjs");
    assert.ok(imports.length > 0);
    for (const specifier of imports) {
        if (/^node:/.test(specifier)) continue;
        assert.match(specifier, /^\.\/[\w-]+\.mjs$/);
        for (const inner of importsOf(specifier.slice(2))) assert.match(inner, /^node:/, `${specifier} imports ${inner}`);
    }
});

test("the printed lines find the tools folder as lscHome does, from PDD_KIT_TOOLS_HOME trimmed, else under the home folder", async () => {
    const { lscHome, lscHomeSource } = await import("../src/backends/lemmascript/lsc-package.ts");
    for (const value of [undefined, "", " ", " /opt/pdd tools ", "relative-tools", "-dash"]) {
        const env: NodeJS.ProcessEnv = { ...process.env };
        if (value === undefined) delete env.PDD_KIT_TOOLS_HOME;
        else env.PDD_KIT_TOOLS_HOME = value;
        const run = spawnSync(process.execPath, ["-e", `process.stdout.write(${lscHomeSource})`], { encoding: "utf8", env });
        assert.equal(run.stdout, resolve(lscHome(env)), JSON.stringify(value));
    }
});

test("the install lines make the tools folder PDD_KIT_TOOLS_HOME names, as Node.js spells it: a relative one from the folder they run in, never one CDPATH names, and none past a link before a ..", { skip: skipWithoutShell }, async () => {
    const root = await realpath(temporary("pdd-kit-lsc-install-lines-"));
    try {
        // A folder of the same relative name where CDPATH points, which cd would otherwise pick.
        await mkdir(join(root, "elsewhere", "-tools", "lemmascript", "0.6.19"), { recursive: true });
        const lines = lscInstallLines.slice(0, lscInstallLines.indexOf('cd -- "$lsc_stage"') + 1);
        const pwd = (tools: string) => spawnSync("/bin/sh", ["-c", ["set -eu", ...lines, "pwd", "ls -ld ."].join("\n")], { cwd: root, encoding: "utf8", env: { ...process.env, PDD_KIT_TOOLS_HOME: tools, CDPATH: join(root, "elsewhere") } });
        /** The new folder the lines install in, beside `folder`, under a name of its own, as `pwd` prints it there, and readable by its owner alone. */
        const staged = (folder: string) => new RegExp(`^${folder.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\.new-[A-Za-z0-9]{6}\\ndrwx------`);
        const relative = pwd("-tools");
        assert.match(relative.stdout, staged(join(root, "-tools", "lemmascript", "0.6.19")), relative.stderr);
        // A link before a `..`: the folder is the one Node.js spells, as lscPackage reads it, not the one past the link.
        await mkdir(join(root, "deep", "inner"), { recursive: true });
        await symlink(join(root, "deep", "inner"), join(root, "link"));
        const linked = pwd(`${join(root, "link")}/../lexical`);
        assert.match(linked.stdout, staged(join(root, "lexical", "lemmascript", "0.6.19")), linked.stderr);
        // An override of only spaces is no override, as tools-home.ts reads it: the folder under HOME.
        const blank = spawnSync("/bin/sh", ["-c", ["set -eu", ...lines, "pwd", "ls -ld ."].join("\n")], { cwd: root, encoding: "utf8", env: { ...process.env, PDD_KIT_TOOLS_HOME: " ", HOME: join(root, "home") } });
        assert.match(blank.stdout, staged(join(root, "home", ".pdd-kit", "tools", "lemmascript", "0.6.19")), blank.stderr);
    } finally { await rm(root, { recursive: true, force: true }); }
});

test("the install lines put the new install in place only once npm ci succeeds, so one that stops leaves the old folder as it was and no lockfile beside it", { skip: skipWithoutShell }, async () => {
    const root = await realpath(temporary("pdd-kit-lsc-install-stage-"));
    try {
        // The lockfile beside the trust gate, where CI's lines read it, and an npm on PATH that installs a marker or fails.
        await mkdir(join(root, ".github", "pdd-kit"), { recursive: true });
        await writeFile(join(root, ".github", "pdd-kit", "lemmascript-lock.json"), await readFile(lscLockFile));
        const bin = join(root, "bin");
        await mkdir(bin);
        // A package the runner's check takes: lemmascript at the pin with its lsc command, and ts-morph beside it. With
        // NPM_EMPTY it exits 0 and installs nothing, as npm's dry run does.
        await writeFile(join(bin, "npm"), [
            "#!/bin/sh",
            '[ -z "${NPM_FAILS:-}" ] || exit 1',
            '[ -z "${NPM_EMPTY:-}" ] || exit 0',
            "mkdir -p node_modules/lemmascript node_modules/ts-morph && echo new > node_modules/marker",
            `printf '%s' '${JSON.stringify({ name: "lemmascript", version: lscPin.version, bin: { lsc: "lsc.js" } })}' > node_modules/lemmascript/package.json`,
            ": > node_modules/lemmascript/lsc.js",
            `printf '%s' '${JSON.stringify({ name: "ts-morph", main: "index.js" })}' > node_modules/ts-morph/package.json`,
            ": > node_modules/ts-morph/index.js",
            "",
        ].join("\n"), { mode: 0o755 });
        const home = join(root, "tools", "lemmascript", "0.6.19");
        // An install an earlier pdd-kit left, without the pinned lockfile.
        await mkdir(join(home, "node_modules"), { recursive: true });
        await writeFile(join(home, "node_modules", "marker"), "old\n");
        // A folder named as an earlier pdd-kit named its new one, which isn't this run's: the lines never remove it.
        await mkdir(join(root, "tools", "lemmascript", "0.6.6.new-1"));
        await writeFile(join(root, "tools", "lemmascript", "0.6.6.new-1", "keep"), "");
        const run = (fails: boolean) => spawnSync("/bin/sh", ["-c", ["set -eu", ...lscInstallLines].join("\n")], { cwd: root, encoding: "utf8", env: { ...process.env, PATH: `${bin}${delimiter}${process.env.PATH}`, PDD_KIT_TOOLS_HOME: join(root, "tools"), ...fails ? { NPM_FAILS: "1" } : {} } });
        const failed = run(true);
        assert.equal(failed.status, 1, failed.stderr);
        assert.equal(await readFile(join(home, "node_modules", "marker"), "utf8"), "old\n", "the old install is as it was");
        assert.equal(existsSync(join(home, "package-lock.json")), false, "and has no lockfile a reader would take");
        assert.deepEqual((await readdir(join(root, "tools", "lemmascript"))).sort(), ["0.6.19", "0.6.6.new-1"], "and the new folder is gone");
        // npm ci that exits 0 and installs nothing leaves the old install as it is.
        const nothing = spawnSync("/bin/sh", ["-c", ["set -eu", ...lscInstallLines].join("\n")], { cwd: root, encoding: "utf8", env: { ...process.env, PATH: `${bin}${delimiter}${process.env.PATH}`, PDD_KIT_TOOLS_HOME: join(root, "tools"), NPM_EMPTY: "1" } });
        assert.equal(nothing.status, 1, nothing.stderr);
        assert.match(nothing.stderr, /npm ci finished, but .* isn't an install of lemmascript 0\.6\.19 the runner takes, so the old install is left as it is\./);
        assert.equal(await readFile(join(home, "node_modules", "marker"), "utf8"), "old\n", "the old install is as it was");
        assert.deepEqual((await readdir(join(root, "tools", "lemmascript"))).sort(), ["0.6.19", "0.6.6.new-1"], "and the new folder is gone");
        const done = run(false);
        assert.equal(done.status, 0, done.stderr);
        assert.equal(await readFile(join(home, "node_modules", "marker"), "utf8"), "new\n");
        assert.equal(await readFile(join(home, "package-lock.json"), "utf8"), await readFile(lscLockFile, "utf8"));
        assert.deepEqual((await readdir(join(root, "tools", "lemmascript"))).sort(), ["0.6.19", "0.6.6.new-1"]);
        assert.deepEqual(await readdir(join(root, "tools", "lemmascript", "0.6.6.new-1")), ["keep"]);
        // Another install that puts its folder in place right after this one moves the old folder aside: Node.js renames
        // the old one, then makes the other's as `RACE` says, as that install would: a whole install of the pin, which the
        // runner takes; one with the pinned lockfile and lemmascript's package.json but no lsc command or ts-morph, which
        // it refuses; or an empty folder. The new folder never goes into one that holds anything.
        await writeFile(join(root, "race.cjs"), [
            'const fs = require("node:fs");',
            "const rename = fs.renameSync;",
            "fs.renameSync = (from, to) => {",
            "  rename(from, to);",
            '  if (!/\\.stale-[0-9a-f]{12}$/.test(String(to))) return;',
            "  fs.mkdirSync(from);",
            '  if (process.env.RACE === "empty") return;',
            '  fs.writeFileSync(from + "/package-lock.json", fs.readFileSync(process.env.LOCK));',
            '  fs.mkdirSync(from + "/node_modules/lemmascript", { recursive: true });',
            '  fs.writeFileSync(from + "/node_modules/lemmascript/package.json", JSON.stringify({ name: "lemmascript", version: process.env.VERSION, bin: { lsc: "lsc.js" } }));',
            '  if (process.env.RACE === "part") return;',
            '  fs.writeFileSync(from + "/node_modules/lemmascript/lsc.js", "");',
            '  fs.mkdirSync(from + "/node_modules/ts-morph", { recursive: true });',
            '  fs.writeFileSync(from + "/node_modules/ts-morph/package.json", JSON.stringify({ name: "ts-morph", main: "index.js" }));',
            '  fs.writeFileSync(from + "/node_modules/ts-morph/index.js", "");',
            "};",
        ].join("\n"));
        const race = async (other: string) => {
            await rm(home, { recursive: true, force: true });
            await mkdir(join(home, "node_modules"), { recursive: true });
            await writeFile(join(home, "node_modules", "marker"), "old\n");
            return spawnSync("/bin/sh", ["-c", ["set -eu", ...lscInstallLines].join("\n")], { cwd: root, encoding: "utf8", env: { ...process.env, PATH: `${bin}${delimiter}${process.env.PATH}`, PDD_KIT_TOOLS_HOME: join(root, "tools"), NODE_OPTIONS: `--require=${join(root, "race.cjs")}`, RACE: other, LOCK: lscLockFile, VERSION: lscPin.version } });
        };
        const olds = async () => (await readdir(join(root, "tools", "lemmascript"))).filter(name => /^0\.6\.19\.stale-[0-9a-f]{12}$/.test(name));
        const raced = await race("whole");
        assert.notEqual(raced.status, 0, raced.stderr);
        assert.deepEqual((await readdir(home)).sort(), ["node_modules", "package-lock.json"], "the other install's folder is as it put it");
        assert.deepEqual((await readdir(join(root, "tools", "lemmascript"))).sort(), ["0.6.19", "0.6.6.new-1"], "and this run's folders are gone, the old install with them, since the other is one of the pin");
        const partial = await race("part");
        assert.notEqual(partial.status, 0, partial.stderr);
        assert.deepEqual((await readdir(home)).sort(), ["node_modules", "package-lock.json"], "the other folder is as it put it");
        assert.match(partial.stderr, /Another folder is at .*0\.6\.19 now, and isn't an install of the pin, so the old install is kept, renamed to .*0\.6\.19\.stale-[0-9a-f]{12}\./);
        const [kept] = await olds();
        assert.equal(await readFile(join(root, "tools", "lemmascript", kept!, "node_modules", "marker"), "utf8"), "old\n", "the old install is kept, since the other folder isn't one of the pin");
        await rm(join(root, "tools", "lemmascript", kept!), { recursive: true });
        // An empty folder is replaced, as a rename replaces one: the new install is in place.
        const empty = await race("empty");
        assert.equal(empty.status, 0, empty.stderr);
        assert.equal(await readFile(join(home, "node_modules", "marker"), "utf8"), "new\n");
        assert.deepEqual(await olds(), []);
        // Node.js failing where the lines touch the folders, as a disk can: `fails` gives the error, `when` the call it fails.
        await writeFile(join(root, "fail.cjs"), [
            'const fs = require("node:fs");',
            "const fail = (name, when) => { const real = fs[name]; fs[name] = (...args) => { if (when(...args.map(String))) throw Object.assign(new Error(\"EIO: i/o error, \" + name), { code: \"EIO\" }); return real(...args); }; };",
            'if (process.env.FAIL === "publish") fail("renameSync", from => /\\.new-[A-Za-z0-9]{6}$/.test(from));',
            'if (process.env.FAIL === "cleanup") fail("rmSync", path => /\\.stale-[0-9a-f]{12}$/.test(path));',
        ].join("\n"));
        const failing = async (where: string) => {
            await rm(home, { recursive: true, force: true });
            await mkdir(join(home, "node_modules"), { recursive: true });
            await writeFile(join(home, "node_modules", "marker"), "old\n");
            return spawnSync("/bin/sh", ["-c", ["set -eu", ...lscInstallLines].join("\n")], { cwd: root, encoding: "utf8", env: { ...process.env, PATH: `${bin}${delimiter}${process.env.PATH}`, PDD_KIT_TOOLS_HOME: join(root, "tools"), NODE_OPTIONS: `--require=${join(root, "fail.cjs")}`, FAIL: where } });
        };
        // The new folder can't be put in place: the old install is renamed back and stays, and the install fails.
        const unpublished = await failing("publish");
        assert.notEqual(unpublished.status, 0, unpublished.stderr);
        assert.equal(await readFile(join(home, "node_modules", "marker"), "utf8"), "old\n", "the old install is back");
        assert.deepEqual((await readdir(join(root, "tools", "lemmascript"))).sort(), ["0.6.19", "0.6.6.new-1"], "and no other folder is left");
        // The old folder can't be removed once the new one is in place: the install has succeeded, and says what is left.
        const uncleaned = await failing("cleanup");
        assert.equal(uncleaned.status, 0, uncleaned.stderr);
        assert.equal(await readFile(join(home, "node_modules", "marker"), "utf8"), "new\n");
        assert.match(uncleaned.stderr, /The new install is in place, but the old one, renamed to .*0\.6\.19\.stale-[0-9a-f]{12}, couldn't be removed: EIO/);
        assert.equal((await readdir(join(root, "tools", "lemmascript"))).filter(name => /^0\.6\.19\.stale-[0-9a-f]{12}$/.test(name)).length, 1);
    } finally { await rm(root, { recursive: true, force: true }); }
});

test("the shell lines before a command's first lsc run the pinned package in pdd-kit's tools folder by its entry, whatever lsc PATH holds, and refuse what lscPackage refuses, in its words", { skip: skipWithoutShell }, async () => {
    const root = temporary("pdd-kit-pinned-lsc-lines-");
    try {
        /** A tools folder named `name`, with a lemmascript package where pdd-kit installs it, its lsc printing "pinned" and its arguments, and the pinned lockfile beside it unless `lock` names other text; returns the tools folder. */
        const install = async (name: string, manifest: object = {}, morph = true, lock?: string) => {
            const home = join(root, name, "lemmascript", lscPin.version);
            const pkg = join(home, "node_modules", "lemmascript");
            await mkdir(join(pkg, "tools", "dist"), { recursive: true });
            await writeFile(join(pkg, "package.json"), JSON.stringify({ name: "lemmascript", version: lscPin.version, bin: { lsc: "tools/dist/lsc.js" }, ...manifest }));
            await writeFile(join(pkg, "tools", "dist", "lsc.js"), 'console.log("pinned", process.argv.slice(2).join(" "));\n');
            if (morph) {
                await mkdir(join(home, "node_modules", "ts-morph"), { recursive: true });
                await writeFile(join(home, "node_modules", "ts-morph", "index.js"), "");
            }
            if (lock !== "") await writeFile(join(home, "package-lock.json"), lock ?? await readFile(lscLockFile));
            return join(root, name);
        };
        // An lsc first on PATH, as a global install of the pinned version leaves it, which must never run.
        await fakeLscPackage(join(root, "global"), 'console.log("global");');
        const global = join(root, "global", "lemmascript", lscPin.version, "node_modules", ".bin");
        const shell = (tools: string) => {
            const run = spawnSync("/bin/sh", ["-c", ["set -eu", ...pinnedLscLines, "lsc version"].join("\n")], { cwd: root, encoding: "utf8", env: { ...process.env, PATH: `${global}${delimiter}${process.env.PATH}`, PDD_KIT_TOOLS_HOME: tools } });
            return { status: run.status, stdout: run.stdout, stderr: run.stderr };
        };
        const pinned = await install("pinned");
        // Where npm links node_modules/.bin/lsc, a folder: the lines never look there.
        await mkdir(join(pinned, "lemmascript", lscPin.version, "node_modules", ".bin", "lsc"), { recursive: true });
        assert.deepEqual(shell(pinned), { status: 0, stdout: "pinned version\n", stderr: "" });
        // A relative tools folder whose name starts with a dash is a folder, not an option.
        await install("-tools");
        assert.deepEqual(shell("-tools"), { status: 0, stdout: "pinned version\n", stderr: "" });
        // An override of only spaces is no override, as tools-home.ts reads it: the folder under HOME.
        await install(join("home", ".pdd-kit", "tools"));
        const blank = spawnSync("/bin/sh", ["-c", ["set -eu", ...pinnedLscLines, "lsc version"].join("\n")], { cwd: root, encoding: "utf8", env: { ...process.env, PATH: `${global}${delimiter}${process.env.PATH}`, PDD_KIT_TOOLS_HOME: " ", HOME: join(root, "home") } });
        assert.deepEqual({ status: blank.status, stdout: blank.stdout, stderr: blank.stderr }, { status: 0, stdout: "pinned version\n", stderr: "" });
        // A link before a `..`: the folder is the one Node.js spells, as lscPackage reads it, not another past the link.
        const lexical = await install("lexical");
        await mkdir(join(root, "deep", "inner"), { recursive: true });
        await symlink(join(root, "deep", "inner"), join(root, "link"));
        await install(join("deep", "lexical"), { version: "0.6.5" });
        const spelled = `${join(root, "link")}/../lexical`;
        assert.equal(lscPackage(lscPin.version, join(spelled, "lemmascript", lscPin.version)).entry, lscPackage(lscPin.version, join(lexical, "lemmascript", lscPin.version)).entry);
        assert.deepEqual(shell(spelled), { status: 0, stdout: "pinned version\n", stderr: "" });

        const refused = [
            // Another version, with the pinned one named elsewhere in its package.json.
            await install("older", { version: "0.6.5", metadata: { version: lscPin.version } }),
            await install("renamed", { name: "lemmascript-fork" }),
            await install("outside-bin", { bin: { lsc: "../ts-morph/index.js" } }),
            await install("no-bin", { bin: { other: "tools/dist/lsc.js" } }),
            await install("bare", {}, false),
            // An install npm made without the pinned lockfile, or from another one, as an earlier pdd-kit's left it.
            await install("unlocked", {}, true, ""),
            await install("other-lock", {}, true, "{}\n"),
            // A package-lock.json that isn't a file is never read.
            await (async () => {
                const tools = await install("folder-lock", {}, true, "");
                await mkdir(join(tools, "lemmascript", lscPin.version, "package-lock.json"));
                return tools;
            })(),
            join(root, "none"),
        ];
        for (const tools of refused) {
            let said = "";
            try {
                lscPackage(lscPin.version, join(tools, "lemmascript", lscPin.version));
            } catch (error) {
                said = (error as Error).message;
            }
            assert.match(said, /^lemmascript 0\.6\.19 isn't installed as PDD Kit installs it in /, `${tools}: lscPackage refuses it`);
            assert.deepEqual(shell(tools), { status: 1, stdout: "", stderr: `${said}\n` }, `${tools}: the lines refuse it as lscPackage does, and run no lsc`);
        }
        const reason = (tools: string) => {
            try {
                lscPackage(lscPin.version, join(tools, "lemmascript", lscPin.version));
                return "";
            } catch (error) {
                return (error as Error).message;
            }
        };
        assert.match(reason(join(root, "unlocked")), /: its package-lock\.json isn't there, so what it pulls in wasn't installed from the lockfile PDD Kit pins\. /);
        assert.match(reason(join(root, "other-lock")), /: its package-lock\.json has SHA-256 [0-9a-f]{64}, not [0-9a-f]{64}, the lockfile PDD Kit pins, so what it pulls in may be other packages\. /);
        assert.match(reason(join(root, "folder-lock")), new RegExp(`: its package-lock\\.json isn't a file of at most ${lscLockLimit} bytes it can read, so what it pulls in wasn't installed from the lockfile PDD Kit pins\\. `));
        // What runs lsc reads the folder the same way: it doesn't start lsc from a folder npm installed without the pinned lockfile.
        const saved = process.env.PDD_KIT_TOOLS_HOME;
        process.env.PDD_KIT_TOOLS_HOME = join(root, "unlocked");
        try {
            const run = await runLsc(["version"], root, AbortSignal.timeout(60_000));
            assert.equal(run.ok, false);
            assert.match(run.why ?? "", new RegExp(`^could not start: lemmascript ${lscPin.version.replaceAll(".", "\\.")} isn't installed as PDD Kit installs it in .*: its package-lock\\.json isn't there`));
        } finally {
            if (saved === undefined) delete process.env.PDD_KIT_TOOLS_HOME;
            else process.env.PDD_KIT_TOOLS_HOME = saved;
        }
    } finally { await rm(root, { recursive: true, force: true }); }
});

// CodeQL (js/incomplete-sanitization): the report built a regex from a function's name escaping
// only `$`, so a `.` in a method's name matched any character and a proof of another function counted as this one's.
test("the report finds a function's prove_correct by its exact name, whatever regex characters the name holds", async () => {
    const { hasProveCorrect } = await import("../src/backends/lemmascript/tools.ts");
    assert.equal(hasProveCorrect("prove_correct Ring.push by\n  sorry\n", "Ring.push"), true);
    assert.equal(hasProveCorrect("prove_correct RingXpush by\n  sorry\n", "Ring.push"), false, "a `.` matches only a `.`");
    assert.equal(hasProveCorrect("prove_correct get$ by\n  sorry\n", "get$"), true);
    assert.equal(hasProveCorrect("prove_correct clampy by\n  sorry\n", "clamp"), false, "a longer name is another function");
    assert.equal(hasProveCorrect("prove_correct a+b by\n  sorry\n", "a+b"), true);
});

test("real LemmaScript: the trust gate takes a proof whose printed statement names its own matchers, for a clause on an optional parameter, an optional result or a union's tag, and still refuses a theorem that states something else", { skip: real, timeout: 1_800_000 }, async () => {
    const optional = [
        "//@ ensures \\result ==> (group === undefined || pid !== group)",
        "export function other(pid: number, group: number | undefined): boolean {",
        "  if (group !== undefined && pid === group) return false;",
        "  return true;",
        "}", "",
        "//@ ensures \\result === undefined || \\result > 0",
        "export function positive(n: number): number | undefined {",
        "  if (n > 0) return n;",
        "  return undefined;",
        "}", "",
    ].join("\n");
    const optionalProof = [
        "import «pddoptional.def»", "", "set_option velvet.semantics.termination \"total\"", "",
        "prove_correct other by", "  velvet_vcgen [other] with (expose_names; try finish)", "  all_goals (cases group <;> simp only [Pure.other] <;> grind)", "",
        "prove_correct positive by", "  velvet_vcgen [positive] with (expose_names; try finish)", "  all_goals (simp only [Pure.positive] at *; split <;> grind)", "",
    ].join("\n");
    const tagged = [
        "export type Shape = { kind: \"circle\"; r: number } | { kind: \"square\"; side: number };", "",
        "//@ requires s.kind === \"square\"",
        "//@ ensures \\result === 4",
        "export function corners(s: Shape): number {",
        "  if (s.kind === \"square\") return 4;",
        "  return 0;",
        "}", "",
    ].join("\n");
    const taggedProof = "import «pddunion.def»\n\nset_option velvet.semantics.termination \"total\"\n\nprove_correct corners by\n  velvet_vcgen [corners] with (expose_names; try finish)\n  all_goals (cases s <;> simp_all [Pure.corners])\n";
    const stated = "//@ ensures \\result >= 0\nexport function stated(n: number): number {\n  return n * n;\n}\n";
    const cwd = await fixture(["pddoptional.types", "pddoptional.def", "pddoptional.proof", "pddunion.types", "pddunion.def", "pddunion.proof", "pddstated.types", "pddstated.def", "pddstated.proof"], {
        "pddoptional.ts": optional, "pddoptional.proof.lean": optionalProof,
        "pddunion.ts": tagged, "pddunion.proof.lean": taggedProof,
        "pddstated.ts": stated, "pddstated.proof.lean": "import «pddstated.def»\n\ntheorem stated.spec : True := trivial\n",
    });
    try {
        const prove = (name: string) => {
            const command = ls.commands.prove(unit({ name, source: `src/${name}.ts::${name}`, files: [`src/${name}.ts`] }));
            return runRealCommand(command, cwd);
        };
        const optionalProved = await prove("pddoptional");
        const generated = await readFile(join(cwd, "src", "pddoptional.def.lean"), "utf8");
        assert.match(generated, /method other[^\n]*\n {2}ensures ensures_1: [^\n]*match group with/, "the parameter's clause matches on its option");
        assert.match(generated, /method positive[^\n]*\n {2}ensures ensures_1: [^\n]*match res with/, "the result's clause matches on its option");
        assert.equal(optionalProved.code, 0, optionalProved.out);
        assert.match(optionalProved.out, /^proven {5}other {2}src\/pddoptional\.ts {2}«pddoptional\.proof» proves other\.spec, the generated other\.spec_triple$/m);
        assert.match(optionalProved.out, /^proven {5}positive {2}src\/pddoptional\.ts {2}«pddoptional\.proof» proves positive\.spec, the generated positive\.spec_triple$/m);
        const taggedProved = await prove("pddunion");
        assert.match(await readFile(join(cwd, "src", "pddunion.def.lean"), "utf8"), /method corners[^\n]*\n {2}requires require_1: [^\n]*match s with/, "the requires clause matches on the union's tag");
        assert.equal(taggedProved.code, 0, taggedProved.out);
        assert.match(taggedProved.out, /^proven {5}corners {2}src\/pddunion\.ts {2}«pddunion\.proof» proves corners\.spec, the generated corners\.spec_triple$/m);
        const otherStatement = await prove("pddstated");
        assert.equal(otherStatement.code, 1, otherStatement.out);
        assert.match(otherStatement.out, /^NO PROOF {3}stated {2}src\/pddstated\.ts {2}no theorem stated\.spec states the generated stated\.spec_triple/m, "a theorem of the right name that Lean's kernel doesn't find equal to the triple isn't the proof");
    } finally {
        await rm(cwd, { recursive: true, force: true });
    }
});

test("real LemmaScript: prove ends with the trust gate, which passes an //@ extern carrying its TRUSTED comment and fails one without it, a //@ skip and a hand-written axiom", { skip: real, timeout: 1_800_000 }, async () => {
    const total = [
        "import roundUp from \"round-up\";", "",
        "// TRUSTED: the package's rounding returns a non-negative number for a non-negative one",
        "//@ extern roundUp", "//@ requires x >= 0", "//@ ensures \\result >= 0", "declare function roundUpContract(x: number): number;", "",
        "//@ requires price >= 0", "//@ ensures \\result >= 0", "export function total(price: number): number {", "  return roundUp(price);", "}", "",
    ].join("\n");
    const totalProof = "import «pddtotal.def»\n\nset_option velvet.semantics.termination \"total\"\n\nprove_correct total by\n  velvet_vcgen [total] with (expose_names; try finish)\n  simp only [Pure.total]\n  exact roundUp_spec price require_1\n";
    const lie = "//@ skip\n//@ ensures \\result === 0\nexport function skipped(x: number): number {\n  return x + 1;\n}\n\n//@ ensures \\result === 0\nexport function lie(x: number): number {\n  return x + 1;\n}\n";
    const cwd = await fixture(["pddtotal.types", "pddtotal.def", "pddtotal.proof", "pddlie.types", "pddlie.spec", "pddlie.def", "pddlie.proof"], {
        "pddtotal.ts": total, "pddtotal.proof.lean": totalProof,
        "pddlie.ts": lie, "pddlie.spec.lean": "import «pddlie.types»\n\naxiom falsehood : False\n", "pddlie.proof.lean": "import «pddlie.def»\n\nprove_correct lie by\n  exact falsehood.elim\n",
    });
    try {
        const prove = (name: string) => {
            const command = ls.commands.prove(unit({ name, source: `src/${name}.ts::${name}`, files: [`src/${name}.ts`] }));
            return runRealCommand(command, cwd);
        };
        const trusted = await prove("pddtotal");
        assert.equal(trusted.code, 0, trusted.out);
        assert.match(trusted.out, /^justified {2}\/\/@ extern roundUp \(lsc's opaque roundUp, whose contract is the axiom roundUp_spec; lsc assumes pure: same arguments, same result, changes neither its arguments nor any other state\) {2}src\/pddtotal\.ts:7 {2}\/\/ TRUSTED: the package's rounding/m);
        assert.match(trusted.out, /^proven {5}total {2}src\/pddtotal\.ts {2}«pddtotal\.proof» proves total\.spec, the generated total\.spec_triple$/m);
        assert.match(trusted.out, /\ntrust account: justified\n/);
        await writeFile(join(cwd, "src", "pddtotal.ts"), total.replace(/\/\/ TRUSTED: .*\n/, ""));
        const untrusted = await prove("pddtotal");
        assert.equal(untrusted.code, 1, untrusted.out);
        assert.match(untrusted.out, /^MISSING {4}\/\/@ extern roundUp .* {2}src\/pddtotal\.ts:6 {2}\(no "\/\/ TRUSTED: <why>"/m);
        const cheats = await prove("pddlie");
        assert.equal(cheats.code, 1, cheats.out);
        assert.match(cheats.out, /^SKIP {7}src\/pddlie\.ts:1 {2}\/\/@ skip leaves skipped out of what lsc verifies/m);
        assert.match(cheats.out, /^LEAN {7}«pddlie\.spec» axiom falsehood: /m);
        assert.match(cheats.out, /^LEAN {7}«pddlie\.proof» theorem lie\.spec: it depends on an axiom lsc didn't write for an extern: falsehood$/m);
    } finally {
        await rm(cwd, { recursive: true, force: true });
    }
});

test("real LemmaScript: a unit whose files name their Lean modules with //@ lean-module proves, its refuted SPOT is refuted, and the CI steps regenerate, build and gate it, all under the names lsc gives the modules", { skip: real, timeout: 1_800_000 }, async () => {
    const code = ["//@ lean-module pddrenamed", "//@ ensures \\result === x + 1", "export function inc(x: number): number {", "  return x + 1;", "}", ""].join("\n");
    const spots = [
        "import { inc } from \"./pddnamed\";", "//@ lean-module pddnamedspots", "",
        "// pdd_spot: three comes back as four", "//@ ensures \\result === 4", "export function four(): number {", "  return inc(3);", "}", "",
        "// pdd_refute: four_is_five", "//@ skip", "//@ ensures \\result === 5", "export function five(): number {", "  return inc(3);", "}", "",
    ].join("\n");
    const cwd = await fixture(["pddrenamed.types", "pddrenamed.def", "pddrenamed.proof", "pddnamedspots.types", "pddnamedspots.def", "pddnamedspots.proof"], {
        "pddnamed.ts": code,
        "pddrenamed.proof.lean": "import «pddrenamed.def»\n\nset_option velvet.semantics.termination \"total\"\n\nprove_correct inc by\n  velvet_vcgen [inc] with (expose_names; try finish)\n  all_goals (simp_all [Pure.inc])\n",
        "pddnamed.test.ts": spots,
        "pddnamedspots.proof.lean": "import «pddnamedspots.def»\n\nset_option velvet.semantics.termination \"total\"\n\nprove_correct four by\n  velvet_vcgen [four] with (expose_names; try finish)\n  all_goals (simp only [Pure.four]; have := inc_spec 3; omega)\n",
    });
    try {
        execProgramSync(realProgram("git"), ["init", "-q", cwd]);
        execProgramSync(realProgram("git"), ["add", "-A"], { cwd });
        const run = (command: Command) => runRealCommand(command, cwd);
        const proved = await run(ls.commands.prove(unit({ name: "pddnamed", source: "src/pddnamed.ts::inc", files: ["src/pddnamed.ts"] })));
        assert.equal(proved.code, 0, proved.out);
        assert.match(proved.out, /^proven {5}inc {2}src\/pddnamed\.ts {2}«pddrenamed\.proof» proves inc\.spec/m);
        assert.match(proved.out, /^proven {5}four {2}src\/pddnamed\.test\.ts {2}«pddnamedspots\.proof» proves four\.spec/m);
        assert.match(proved.out, /^refuted {4}five {2}src\/pddnamed\.test\.ts:13 /m);
        assert.match(proved.out, /\ntrust account: justified\n/);
        execProgramSync(realProgram("git"), ["add", "-A"], { cwd });
        for (const step of ls.ci.steps) {
            const ran = await run(step.run);
            assert.equal(ran.code, 0, `${step.name}: ${ran.out}`);
            if (step.run.argv.join(" ").includes("trust-gate.mjs")) assert.match(ran.out, /^proven {5}inc {2}src\/pddnamed\.ts /m, "the CI gate finds the unit by its renamed .def.lean");
        }
    } finally {
        await rm(cwd, { recursive: true, force: true });
    }
});

// Lean reads an element past an array's end as the type's default, so a contract whose bound before a read is loosened
// can still prove: mutate's check line passes such a spec mutant. Its step's clause check, which reads the clauses as
// CI's clause check does, refuses the read, so the mutant is killed there, while the untouched unit passes it.
test("real LemmaScript: mutate's check step kills a spec mutant that loosens the bound before a clause's element read at the clause check, though Lean still proves it, and passes the untouched unit", { skip: real, timeout: 1_800_000 }, async () => {
    const elementAt = (bound: string) => [`//@ requires 0 <= i && i ${bound} s.length`, "//@ ensures \\result === s[i]", "export function elementAt(s: number[], i: number): number {", "  return s[i]!;", "}", ""].join("\n");
    const cwd = await fixture(["pddat.types", "pddat.def", "pddat.proof"], {
        "pddat.ts": elementAt("<"),
        "pddat.proof.lean": "import «pddat.def»\n\nset_option velvet.semantics.termination \"total\"\n\nprove_correct elementAt by\n  velvet_vcgen [elementAt] with (expose_names; try finish)\n  all_goals (simp_all [Pure.elementAt])\n",
    });
    try {
        execProgramSync(realProgram("git"), ["init", "-q", cwd]);
        execProgramSync(realProgram("git"), ["add", "-A"], { cwd });
        const pddat = unit({ name: "pddat", source: "src/pddat.ts::elementAt", files: ["src/pddat.ts"] });
        const line = () => runRealCommand(ls.commands.check(pddat), cwd);
        const step = ls.commands.checkStep!(pddat)!;
        const stepEnv = Object.fromEntries(Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined));
        const untouched = await line();
        assert.equal(untouched.code, 0, untouched.out);
        assert.deepEqual(await step.run(cwd, stepEnv, AbortSignal.timeout(1_500_000)), { exitCode: 0, output: "" }, "the untouched unit's clauses are inside the faithful subset");

        await writeFile(join(cwd, "src", "pddat.ts"), elementAt("<="));
        const loosened = await line();
        assert.equal(loosened.code, 0, `Lean still proves the loosened contract, so the line passes the mutant: ${loosened.out}`);
        const killed = await step.run(cwd, stepEnv, AbortSignal.timeout(1_500_000));
        assert.equal(killed.exitCode, 1, killed.output);
        assert.match(killed.output, /^UNFAITHFUL src\/pddat\.ts:2 {2}`elementAt`'s ensures `s\[i\]` reads an element where nothing before it in the clause, the requires or the clause's group shows the index is in range/m);
        assert.doesNotMatch(killed.output, /REFUTED|refuted/, "no refuted SPOT runs after the clause check refused the mutant");
    } finally {
        await rm(cwd, { recursive: true, force: true });
    }
});

test("real LemmaScript: the trust gate proves each refuted SPOT with its //@ skip off and passes only when Lean can't, so weakening a rule and its contract until the refuted answer follows fails the account there alone", { skip: real, timeout: 1_800_000 }, async () => {
    const limit = (bound: number) => [`//@ ensures \\result <==> (0 <= x && x <= ${bound})`, "export function inLimit(x: number): boolean {", `  return 0 <= x && x <= ${bound};`, "}", ""].join("\n");
    const spots = [
        "import { inLimit } from \"./pddlimit\";", "",
        "// pdd_spot: ten is in the limit", "//@ ensures \\result === true", "export function spotTen(): boolean {", "  return inLimit(10);", "}", "",
        "// pdd_refute: eleven_in_limit", "//@ skip", "//@ ensures \\result === true", "export function refuteEleven(): boolean {", "  return inLimit(11);", "}", "",
    ].join("\n");
    const cwd = await fixture(["pddlimit.types", "pddlimit.def", "pddlimit.proof", "pddlimit.test.types", "pddlimit.test.def", "pddlimit.test.proof"], {
        "pddlimit.ts": limit(10),
        "pddlimit.proof.lean": "import «pddlimit.def»\n\nset_option velvet.semantics.termination \"total\"\n\nprove_correct inLimit by\n  velvet_vcgen [inLimit] with (expose_names; try finish)\n  all_goals (simp_all [Pure.inLimit])\n",
        "pddlimit.test.ts": spots,
        // The SPOT's script ends in a tactic that throws Lean's maximum-recursion error, a runtime error no `first` or `try`
        // catches: its own SPOT never reaches it, while the refuted SPOT's attempt with that script does, and has failed.
        "pddlimit.test.proof.lean": "import «pddlimit.test.def»\n\nset_option velvet.semantics.termination \"total\"\n\nopen Lean Elab Tactic in\nelab \"pdd_test_blow\" : tactic => do throwMaxRecDepthAt (← getRef)\n\nprove_correct spotTen by\n  velvet_vcgen [spotTen] with (expose_names; try finish)\n  all_goals (first | (simp only [Pure.spotTen] at *; grind) | pdd_test_blow)\n",
    });
    try {
        execProgramSync(realProgram("git"), ["init", "-q", cwd]);
        execProgramSync(realProgram("git"), ["add", "-A"], { cwd });
        const prove = () => {
            const command = ls.commands.prove(unit({ name: "pddlimit", source: "src/pddlimit.ts::inLimit", files: ["src/pddlimit.ts"] }));
            return runRealCommand(command, cwd);
        };
        const scratchLeft = async () => (await readdir(join(cwd, "src"))).filter(name => name.includes("pdd-kit-refute"));
        const strict = await prove();
        assert.equal(strict.code, 0, strict.out);
        assert.match(strict.out, /^refuted {4}refuteEleven {2}src\/pddlimit\.test\.ts:12 {2}Lean doesn't prove it with its \/\/@ skip off, as it must$/m);
        assert.match(strict.out, /\ntrust account: justified\n/);
        assert.deepEqual(await scratchLeft(), []);
        // mutate's check step judges it the same way, in the modules the line built: refuted, so the step passes.
        const step = ls.commands.checkStep!(unit({ name: "pddlimit", source: "src/pddlimit.ts::inLimit", files: ["src/pddlimit.ts"] }))!;
        const stepEnv = Object.fromEntries(Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined));
        const stepped = await step.run(cwd, stepEnv, AbortSignal.timeout(1_500_000));
        assert.equal(stepped.exitCode, 0, stepped.output);

        await writeFile(join(cwd, "src", "pddlimit.ts"), limit(11));
        const weakened = await prove();
        assert.equal(weakened.code, 1, weakened.out);
        assert.match(weakened.out, /^NOT REFUTED refuteEleven {2}src\/pddlimit\.test\.ts:12 {2}with its \/\/@ skip off, Lean proves it, so the contract allows the answer this refuted SPOT was written to rule out$/m);
        assert.match(weakened.out, /^proven {5}inLimit {2}src\/pddlimit\.ts /m, "the weakened rule still proves");
        assert.match(weakened.out, /^proven {5}spotTen {2}src\/pddlimit\.test\.ts /m, "and so does the SPOT");
        assert.match(weakened.out, /\ntrust account: 1 problem\(s\)/, "the refuted SPOT is the one problem");
        assert.deepEqual(await scratchLeft(), []);
        // The step finds Lean proves it: exit 1, so mutate kills the spec mutant that weakened the contract this way.
        const proved = await step.run(cwd, stepEnv, AbortSignal.timeout(1_500_000));
        assert.equal(proved.exitCode, 1, proved.output);
        assert.match(proved.output, /^NOT REFUTED refuteEleven {2}src\/pddlimit\.test\.ts:12 /m);
        assert.deepEqual(await scratchLeft(), []);
    } finally {
        await rm(cwd, { recursive: true, force: true });
    }
});

// A unit whose SPOTs sit in its own file, as when a SPOT can't import from the module it tests, keeps its refuted SPOTs
// in the .test.ts beside it, with no pdd_spot there. That file is the line's to build and check, and the step's.
test("real LemmaScript: a .test.ts beside the unit that holds only refuted SPOTs is built and checked by prove and the check step, so weakening the contract until its refuted answer follows fails both", { skip: real, timeout: 1_800_000 }, async () => {
    const limit = (bound: number) => [`//@ ensures \\result <==> (0 <= x && x <= ${bound})`, "export function inLimit(x: number): boolean {", `  return 0 <= x && x <= ${bound};`, "}", ""].join("\n");
    const refutes = [
        "import { inLimit } from \"./pddrefutes\";", "",
        "// pdd_refute: eleven_in_limit", "//@ skip", "//@ ensures \\result === true", "export function refuteEleven(): boolean {", "  return inLimit(11);", "}", "",
    ].join("\n");
    const cwd = await fixture(["pddrefutes.types", "pddrefutes.def", "pddrefutes.proof", "pddrefutes.test.types", "pddrefutes.test.def"], {
        "pddrefutes.ts": limit(10),
        "pddrefutes.proof.lean": "import «pddrefutes.def»\n\nset_option velvet.semantics.termination \"total\"\n\nprove_correct inLimit by\n  velvet_vcgen [inLimit] with (expose_names; try finish)\n  all_goals (simp_all [Pure.inLimit])\n",
        "pddrefutes.test.ts": refutes,
    });
    try {
        execProgramSync(realProgram("git"), ["init", "-q", cwd]);
        execProgramSync(realProgram("git"), ["add", "-A"], { cwd });
        const target = unit({ name: "pddrefutes", source: "src/pddrefutes.ts::inLimit", files: ["src/pddrefutes.ts"] });
        const prove = () => runRealCommand(ls.commands.prove(target), cwd);
        const strict = await prove();
        assert.equal(strict.code, 0, strict.out);
        assert.match(strict.out, /^refuted {4}refuteEleven {2}src\/pddrefutes\.test\.ts:6 {2}Lean doesn't prove it with its \/\/@ skip off, as it must$/m);
        assert.match(strict.out, /\ntrust account: justified\n/);
        const step = ls.commands.checkStep!(target)!;
        const stepEnv = Object.fromEntries(Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined));
        const stepped = await step.run(cwd, stepEnv, AbortSignal.timeout(1_500_000));
        assert.equal(stepped.exitCode, 0, stepped.output);
        assert.match(stepped.output, /^refuted {4}refuteEleven {2}src\/pddrefutes\.test\.ts:6 /m);

        await writeFile(join(cwd, "src", "pddrefutes.ts"), limit(11));
        const weakened = await prove();
        assert.equal(weakened.code, 1, weakened.out);
        assert.match(weakened.out, /^NOT REFUTED refuteEleven {2}src\/pddrefutes\.test\.ts:6 {2}with its \/\/@ skip off, Lean proves it, so the contract allows the answer this refuted SPOT was written to rule out$/m);
        const proved = await step.run(cwd, stepEnv, AbortSignal.timeout(1_500_000));
        assert.equal(proved.exitCode, 1, proved.output);
        assert.match(proved.output, /^NOT REFUTED refuteEleven {2}src\/pddrefutes\.test\.ts:6 /m);
    } finally {
        await rm(cwd, { recursive: true, force: true });
    }
});

test("real LemmaScript: the refuted-SPOT check tries a SPOT's script under the options its proof is scoped with, so a twin that only that script proves under them isn't refuted, and a false one still is", { skip: real, timeout: 1_800_000 }, async () => {
    // Eight lists of seventy names, each holding b, c and d. Deciding that each of b, c and d is in every list takes more
    // instances than Lean's default synthInstance.maxSize allows, and grind and simp don't prove it.
    const listed = (names: readonly string[]) => `forall(i: nat, i < \\result.length ==> ${Array.from({ length: 8 }, (_, list) => `(${[...Array.from({ length: 67 }, (_, n) => `x${list}_${n}`), ...names].map(name => `\\result[i] === "${name}"`).join(" || ")})`).join(" && ")})`;
    const spots = (twin: readonly string[]) => [
        "// pdd_spot: b, c and d are in each of eight lists", `//@ ensures ${listed(["b", "c", "d"])}`, "export function spotListed(): string[] {", "  return [\"b\", \"c\", \"d\"];", "}", "",
        "// pdd_refute: listed", "//@ skip", `//@ ensures ${listed(twin)}`, "export function refuteListed(): string[] {", "  return [\"b\", \"c\", \"d\"];", "}", "",
    ].join("\n");
    const cwd = await fixture(["pddlisted.test.types", "pddlisted.test.def", "pddlisted.test.proof"], {
        "pddlisted.test.ts": spots(["b", "c", "d"]),
        "pddlisted.test.proof.lean": "import «pddlisted.test.def»\n\nset_option velvet.semantics.termination \"total\"\n\nset_option synthInstance.maxSize 4096 in\nprove_correct spotListed by\n  velvet_vcgen [spotListed] with (expose_names)\n  decide\n",
    });
    try {
        execProgramSync(thisNode, [lscEntry(), "gen", "--backend=lean", "src/pddlisted.test.ts"], { cwd, stdio: "ignore", timeout: 300_000 });
        await execReal(realProgram("lake"), ["build"], cwd, 1_200_000);
        execProgramSync(realProgram("git"), ["init", "-q", cwd]);
        execProgramSync(realProgram("git"), ["add", "-A"], { cwd });
        const account = () => lemmascriptTrust({ files: [join(cwd, "src", "pddlisted.test.ts")], root: cwd, auditProgram: leanAuditProgram });
        const twinHolds = await account();
        assert.match(twinHolds.text, /^NOT REFUTED refuteListed {2}src\/pddlisted\.test\.ts:10 {2}with its \/\/@ skip off, Lean proves it/m, twinHolds.text);
        await writeFile(join(cwd, "src", "pddlisted.test.ts"), spots(["b", "c"]));
        const twinFails = await account();
        assert.match(twinFails.text, /^refuted {4}refuteListed {2}src\/pddlisted\.test\.ts:10 {2}Lean doesn't prove it with its \/\/@ skip off, as it must$/m, twinFails.text);
        assert.equal(twinFails.ok, true, twinFails.text);
        // A command Lean can't elaborate fails the build the gate runs first, so neither the audit nor the refuted SPOTs'
        // check reads the modules an earlier build left.
        await writeFile(join(cwd, "src", "pddlisted.test.proof.lean"), "import «pddlisted.test.def»\n\nset_option velvet.semantics.termination \"total\"\n\ntheorem broken : 1 = 2 := rfl\n\nset_option synthInstance.maxSize 4096 in\nprove_correct spotListed by\n  velvet_vcgen [spotListed] with (expose_names)\n  decide\n");
        const broken = await account();
        assert.match(broken.text, /^PROBLEM {4}Lean's audit of src\/pddlisted\.test\.ts didn't run: lake build of its Lake package's modules exited 1: error: .*pddlisted\.test\.proof\.lean:5:\d+: /m, broken.text);
        assert.doesNotMatch(broken.text, /^(?:refuted|NOT REFUTED|proven) /m, broken.text);
    } finally {
        await rm(cwd, { recursive: true, force: true });
    }
});

test("real LemmaScript: the trust gate builds a file's modules before Lean's audit reads them, so a proof broken or left open after a good build is refused, never audited from the .olean files that build left", { skip: real, timeout: 1_800_000 }, async () => {
    const cwd = await fixture(["pddstale.def", "pddstale.proof"], { "pddstale.ts": clamp });
    try {
        execProgramSync(thisNode, [lscEntry(), "gen", "--backend=lean", "src/pddstale.ts"], { cwd, stdio: "ignore", timeout: 300_000 });
        await writeFile(join(cwd, "src", "pddstale.proof.lean"), proof("pddstale", "velvet_vcgen [clamp] with finish"));
        await execReal(realProgram("lake"), ["build"], cwd, 1_200_000);
        const account = () => lemmascriptTrust({ files: [join(cwd, "src", "pddstale.ts")], root: cwd, auditProgram: leanAuditProgram });
        const good = await account();
        assert.equal(good.ok, true, good.text);
        assert.match(good.text, /^proven {5}clamp {2}src\/pddstale\.ts {2}«pddstale\.proof» proves clamp\.spec/m, good.text);
        // The same proof, broken after the build: the .olean files still hold the proved theorem.
        await writeFile(join(cwd, "src", "pddstale.proof.lean"), proof("pddstale", "exact absurd rfl (by decide : ¬ (1 : Nat) = 1)"));
        const broken = await account();
        assert.equal(broken.ok, false, broken.text);
        assert.match(broken.text, /^PROBLEM {4}Lean's audit of src\/pddstale\.ts didn't run: lake build of its Lake package's modules exited 1: error: .*pddstale\.proof\.lean:\d+:\d+: /m, broken.text);
        assert.doesNotMatch(broken.text, /^proven /m, broken.text);
        await writeFile(join(cwd, "src", "pddstale.proof.lean"), proof("pddstale", "sorry"));
        const open = await account();
        assert.equal(open.ok, false, open.text);
        assert.match(open.text, /^PROBLEM {4}Lean's audit of src\/pddstale\.ts didn't run: lake build of its Lake package's modules reports a declaration that uses sorry/m, open.text);
    } finally {
        await rm(cwd, { recursive: true, force: true });
    }
});

test("real Lean: a refuted SPOT's attempt that runs out of Lean's limits has failed and the next one still runs, so the block ends at the marker, and an attempt that proves after one that threw ends it with no error", { skip: real, timeout: 600_000 }, async () => {
    const dir = temporary("pdd-kit-attempts-");
    try {
        const lines = ["import Lean", "", ...attemptTactic, "",
            "open Lean Elab Tactic in", "elab \"pdd_test_blow\" : tactic => do throwMaxRecDepthAt (← getRef)", "",
            "theorem refutedAfterBlow (n : Nat) (h : n = 5) : n + 0 = 6 := by", "  first",
            "    | pdd_kit_attempt (first | omega | pdd_test_blow)", "    | pdd_kit_attempt (omega)", "    | pdd_kit_reach (first | done | fail \"MARKER\")", "",
            "theorem provedAfterBlow (n : Nat) (h : n = 5) : n + 1 = 6 := by", "  first",
            "    | pdd_kit_attempt (pdd_test_blow)", "    | pdd_kit_attempt (omega)", "    | pdd_kit_reach (first | done | fail \"MARKER\")", "",
            "#print axioms provedAfterBlow", ""];
        await writeFile(join(dir, "attempts.lean"), lines.join("\n"));
        const out = await execReal(realProgram("lake"), ["env", "lean", "--json", join(dir, "attempts.lean")], checkout!, 300_000).then(result => result.stdout, (error: { stdout: string }) => error.stdout);
        const messages = out.split("\n").filter(line => line.startsWith("{")).map(line => JSON.parse(line) as { severity: string; pos: { line: number }; data: string });
        assert.deepEqual(messages.filter(message => message.severity === "error").map(message => [message.pos.line, message.data.split("\n")[0]]), [[lines.indexOf("    | pdd_kit_reach (first | done | fail \"MARKER\")") + 1, "MARKER"]], out);
        assert.ok(messages.some(message => message.severity === "information" && message.data.startsWith("'provedAfterBlow' depends on axioms")), out);
    } finally {
        await rm(dir, { recursive: true, force: true });
    }
});

test("real Lean: an attempt that uses up the whole heartbeat budget has failed, and the check goes on past it, so a refuted SPOT's block ends at the marker and a SPOT another attempt proves still proves", { skip: real, timeout: 600_000 }, async () => {
    const dir = temporary("pdd-kit-attempts-");
    try {
        // pdd_test_burn allocates until Lean's heartbeat check stops it: an attempt, as grind can be, that runs to the
        // declaration's whole budget and fails there.
        const burn = { scope: [], script: ["pdd_test_burn"] };
        const omega = { scope: [], script: ["omega"] };
        const refuted = attemptsBlock("theorem burntRefuted (n : Nat) (h : n = 5) : n + 0 = 6 := by", [burn, omega], [], "MARKER");
        const proved = attemptsBlock("theorem provedAfterBurn (n : Nat) (h : n = 5) : n + 1 = 6 := by", [burn, omega], [], "MARKER");
        const header = ["import Lean", "", ...attemptTactic, "",
            "open Lean Elab Tactic Meta in", "elab \"pdd_test_burn\" : tactic => do", "  repeat", "    Core.checkMaxHeartbeats \"pdd_test_burn\"", "    discard <| mkFreshExprMVar (mkConst ``Nat)", "",
            "set_option maxHeartbeats 50 in"];
        const lines = [...header, ...refuted.lines, "", "set_option maxHeartbeats 50 in", ...proved.lines, "", "#print axioms provedAfterBurn", ""];
        await writeFile(join(dir, "attempts.lean"), lines.join("\n"));
        const out = await execReal(realProgram("lake"), ["env", "lean", "--json", join(dir, "attempts.lean")], checkout!, 300_000).then(result => result.stdout, (error: { stdout: string }) => error.stdout);
        const messages = out.split("\n").filter(line => line.startsWith("{")).map(line => JSON.parse(line) as { severity: string; pos: { line: number }; data: string });
        assert.deepEqual(messages.filter(message => message.severity === "error").map(message => [message.pos.line, message.data.split("\n")[0]]), [[header.length + refuted.marker.line, "MARKER"]], out);
        assert.ok(messages.some(message => message.severity === "information" && message.data.startsWith("'provedAfterBurn' depends on axioms") && !message.data.includes("sorryAx")), out);
    } finally {
        await rm(dir, { recursive: true, force: true });
    }
});

test("real LemmaScript: an imported function no checked file proves needs its TRUSTED comment at the import, an opaque one too, and a refuted SPOT fails once a .tsx or a re-export imports its file, as TypeScript resolves them", { skip: real, timeout: 1_800_000 }, async () => {
    const counter = "import { next } from \"./pddhelpers\";\n//@ ensures \\result === 0\nexport function diff(): number {\n  return next() - next();\n}\n";
    const spots = [
        "import { inc } from \"./pddspot\";", "",
        "// pdd_spot: three comes back as four", "//@ ensures \\result === 4", "export function four(): number {", "  return inc(3);", "}", "",
        "// pdd_refute: four", "//@ skip", "//@ ensures \\result === 5", "export function five(): number {", "  return inc(3);", "}", "",
    ].join("\n");
    const cwd = await fixture(["pddctr.types", "pddctr.def", "pddctr.proof", "pddspot.types", "pddspot.def", "pddspot.proof", "pddspot.test.types", "pddspot.test.def", "pddspot.test.proof"], {
        "pddhelpers.ts": "let n = 0;\nexport function next(): number { n = n + 1; return n; }\n",
        "pddctr.ts": counter,
        "pddctr.proof.lean": "import «pddctr.def»\n\nset_option velvet.semantics.termination \"total\"\n\nprove_correct diff by\n  velvet_vcgen [diff]\n  simp [Pure.diff]\n",
        "pddspot.ts": "//@ ensures \\result === x + 1\nexport function inc(x: number): number {\n  return x + 1;\n}\n",
        "pddspot.proof.lean": "import «pddspot.def»\n\nset_option velvet.semantics.termination \"total\"\n\nprove_correct inc by\n  velvet_vcgen [inc] with (expose_names; try finish)\n  all_goals (simp_all [Pure.inc])\n",
        "pddspot.test.ts": spots,
        "pddspot.test.proof.lean": "import «pddspot.test.def»\n\nset_option velvet.semantics.termination \"total\"\n\nprove_correct four by\n  velvet_vcgen [four] with (expose_names; try finish)\n  all_goals (simp only [Pure.four]; have := inc_spec 3; omega)\n",
    });
    try {
        execProgramSync(realProgram("git"), ["init", "-q", cwd]);
        execProgramSync(realProgram("git"), ["add", "-A"], { cwd });
        const prove = (name: string) => {
            const command = ls.commands.prove(unit({ name, source: `src/${name}.ts::${name}`, files: [`src/${name}.ts`] }));
            return runRealCommand(command, cwd);
        };
        const opaque = await prove("pddctr");
        assert.equal(opaque.code, 1, opaque.out);
        assert.match(opaque.out, /^MISSING {4}imported next, which no file this gate checks proves \(lsc's opaque next, with no contract; lsc assumes pure: same arguments, same result, changes neither its arguments nor any other state\) {2}src\/pddctr\.ts:1 /m, "next() - next() proves 0 through the opaque's determinism while node returns -1");
        assert.match(opaque.out, /^UNSOUND {4}src\/pddctr\.ts:\d+ {2}module state: `diff` mentions `next`, imported on line 1 from `\.\/pddhelpers`, whose `next` in src\/pddhelpers\.ts isn't a function of its arguments alone/m, "the soundness checks see that next keeps state");
        // A comment can't make a function that keeps state pure: the gate still refuses it.
        await writeFile(join(cwd, "src", "pddctr.ts"), `// TRUSTED: next is taken as deterministic and pure, which it isn't\n${counter}`);
        const said = await prove("pddctr");
        assert.equal(said.code, 1, said.out);
        assert.match(said.out, /^UNSOUND {4}src\/pddctr\.ts:\d+ {2}module state: `diff` mentions `next`/m);
        // Nor a pure next with a contract, while its file isn't one the gate checks: the change check reads only the
        // unit's files, so it can't tell what next may change, and refuses the call, naming the file to check.
        await writeFile(join(cwd, "src", "pddhelpers.ts"), "//@ ensures \\result === 1\nexport function next(): number { return 1; }\n");
        await writeFile(join(cwd, "src", "pddctr.ts"), `// TRUSTED: next gives back 1 every time\n${counter}`);
        const pure = await prove("pddctr");
        assert.equal(pure.code, 1, pure.out);
        assert.match(pure.out, /^UNSOUND {4}src\/pddctr\.ts:\d+ {2}change: `diff` calls `next\(\)`, .*add src\/pddhelpers\.ts to the files the unit and its trust gate check/m);

        const clean = await prove("pddspot");
        assert.equal(clean.code, 0, clean.out);
        assert.match(clean.out, /^refuted {4}five {2}src\/pddspot\.test\.ts:12 /m);
        await writeFile(join(cwd, "src", "app.tsx"), "import { five } from \"./pddspot.test\";\nexport const view = () => five();\n");
        await writeFile(join(cwd, "src", "barrel.ts"), "export { five } from \"./pddspot.test\";\n");
        execProgramSync(realProgram("git"), ["add", "-A"], { cwd });
        const leaked = await prove("pddspot");
        assert.equal(leaked.code, 1, leaked.out);
        assert.match(leaked.out, /^SKIP {7}src\/app\.tsx imports src\/pddspot\.test\.ts, which holds a refuted SPOT/m);
        assert.match(leaked.out, /^SKIP {7}src\/barrel\.ts imports src\/pddspot\.test\.ts, which holds a refuted SPOT/m);
    } finally {
        await rm(cwd, { recursive: true, force: true });
    }
});

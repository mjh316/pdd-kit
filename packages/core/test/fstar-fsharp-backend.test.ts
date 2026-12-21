import { personalHomes } from "./support/setup.ts";
import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { delimiter, join } from "node:path";
import { test } from "node:test";

import { fstarPin } from "../src/backends/pulse-c/toolchain.ts";
import { fstarFsharp, fstarFSharpLayout } from "../src/backends/fstar-fsharp/index.ts";
import { fsharpFStarPin } from "../src/backends/fstar-fsharp/pin-data.ts";
import { fsharpPlatforms } from "../src/backends/fstar-fsharp/pins.ts";
import { fstarFSharpTrust } from "../src/backends/fstar-fsharp/trust.ts";
import { extractedProject, fsharpModule, isFSharpFile, isFStarFile, rewriteFolder, rootModule } from "../src/backends/fstar-fsharp/unit.ts";
import { shellLine } from "../src/backends/knowledge.ts";
import { registry } from "../src/backends/registry.ts";
import { resolveBackend } from "../src/backends/resolve.ts";
import { shArgv } from "../src/backends/sh.ts";
import { readSourceText } from "../src/backends/trust-kit/sites.ts";
import { runTool } from "../src/backends/tool-cli.ts";
import type { Command, Unit } from "../src/backends/types.ts";
import { normalizeLanguage } from "../src/workflows/lib/divergence-probes.ts";
import { runProcess } from "../src/workflows/lib/processes.ts";
import { setVariables, temporary } from "./support/hermetic.ts";
import { pddKitShim } from "./support/pdd-kit-shim.ts";

const real = process.env.PDD_KIT_REAL_FSTAR_FSHARP === "1" ? false : "set PDD_KIT_REAL_FSTAR_FSHARP=1 to run against the pinned F* and .NET SDK";

const shipping: Unit = { name: "Shipping", language: "fsharp", source: "src/Shipping.fs::fee", files: ["src/Shipping.fs"] };

async function runCommand(command: Command, cwd: string, signal: AbortSignal) {
  const argv = shArgv(shellLine(command));
  assert.ok(argv);
  const ran = await runProcess(argv, { cwd, signal });
  assert.equal(ran.error, undefined);
  return { code: ran.exit_code, output: ran.stdout + ran.stderr };
}

test("fstar-fsharp is registered, claims F#, extracts every unit, and pins the F* pulse-c pins", () => {
  assert.ok(registry.includes(fstarFsharp));
  assert.equal(fstarFsharp.id, "fstar-fsharp");
  assert.deepEqual(fstarFsharp.languages, ["fsharp"]);
  assert.equal(normalizeLanguage("F#"), "fsharp");
  assert.equal(normalizeLanguage(".fsx"), "fsharp");
  assert.equal(normalizeLanguage("ml"), "ocaml");
  assert.deepEqual({ version: fsharpFStarPin.version, commit: fsharpFStarPin.commit }, { version: fstarPin.version, commit: fstarPin.commit }, "the gate's pin data is the release pulse-c pins");
  assert.ok(fstarFsharp.skills.includes("fstar-fsharp"));
  assert.ok(fstarFsharp.tools.trust && fstarFsharp.tools["trust-gate"] && fstarFsharp.tools.report && fstarFsharp.tools.install);
  assert.equal(fstarFsharp.ci.files?.[0]?.path, ".github/pdd-kit/trust-gate.mjs");
  assert.deepEqual([...fsharpPlatforms].sort(), ["darwin-arm64", "darwin-x64", "linux-arm64", "linux-x64"]);
  assert.match(fstarFSharpLayout.model!, /<Module>\/fsharp\/<Module>\.fsproj/);
  for (const command of [fstarFsharp.commands.check(shipping), fstarFsharp.commands.prove(shipping), fstarFsharp.setup.ready, fstarFsharp.ci.steps[0]!.run]) {
    assert.equal(command.timeoutMs, undefined, "no check has a wall-clock limit");
  }
});

test("a unit's rewrite is a folder named by its module beside its F#, or the folder of the F* it names", () => {
  assert.equal(fsharpModule({ name: "shipping-fee" }), "Shipping_fee");
  assert.equal(rewriteFolder(shipping), "src/Shipping");
  assert.equal(rewriteFolder({ ...shipping, source: "src/Billing/Billing.fst", files: ["src/Billing/Billing.fst"] }), "src/Billing");
  assert.equal(rootModule("src/Billing"), "Billing");
  assert.equal(extractedProject("Billing"), "fsharp/Billing.fsproj");
  assert.ok(isFSharpFile("a.fs") && isFSharpFile("a.fsi") && isFSharpFile("a.fsx") && !isFSharpFile("a.fst"));
  assert.ok(isFStarFile("a.fst") && isFStarFile("a.fsti") && !isFStarFile("a.fs"));
});

test("the check verifies the rewrite, extracts it with Custard and builds it with the pinned tools; prove adds the trust gate", () => {
  const check = fstarFsharp.commands.check(shipping);
  const prove = fstarFsharp.commands.prove(shipping);
  assert.equal(check.cwd, "src/Shipping");
  const checkText = check.argv.join("\n");
  const proveText = prove.argv.join("\n");
  assert.match(checkText, /--report_assumes warn/);
  assert.match(proveText, /--report_assumes error/);
  assert.match(checkText, /--codegen FSharp --custard_split --custard_entry_module "\$m"/);
  assert.match(checkText, /"\$dotnet" build "\$m\.fsproj"/);
  assert.match(checkText, /fstar\/2026\.10\.25\/bin\/fstar\.exe/, "the pinned F* in the tools folder, never one on PATH");
  assert.doesNotMatch(checkText, /pdd-kit tool fstar-fsharp trust/);
  assert.match(proveText, /pdd-kit tool fstar-fsharp trust "\$@"/);
  assert.match(proveText, /trust-gate --check/);
  const extract = fstarFsharp.commands.extract!(shipping).argv.join("\n");
  assert.match(extract, /Generated by F\* Custard extraction/, "only the files Custard wrote before are replaced");
});

test("supports() refuses a file that is neither F# nor F*, and takes an F# unit whose rewrite isn't written yet without running a tool", async t => {
  const root = temporary("fstar-fsharp-support-");
  const refused = await fstarFsharp.supports({ ...shipping, source: "app.py", files: ["app.py"] }, t.signal, root);
  assert.ok(!refused.ok && /neither F#/.test(refused.reasons[0]!), JSON.stringify(refused));
  const taken = await fstarFsharp.supports(shipping, t.signal, root);
  assert.ok(taken.ok, JSON.stringify(taken));
  assert.equal(taken.relation.kind, "extraction");
  assert.match(taken.why ?? "", /isn't written yet/);
  await mkdir(join(root, "src", "Shipping"), { recursive: true });
  await writeFile(join(root, "src", "Shipping", "Helper.fst"), "module Helper\n");
  const noRoot = await fstarFsharp.supports(shipping, t.signal, root);
  assert.ok(!noRoot.ok && /Shipping\.fst/.test(noRoot.reasons[0]!), JSON.stringify(noRoot));
});

test("routing sends an F# unit to fstar-fsharp by its language", async t => {
  const root = temporary("fstar-fsharp-route-");
  const resolved = await resolveBackend(shipping, {}, undefined, t.signal, registry, root);
  assert.equal(resolved.backend, "fstar-fsharp", JSON.stringify(resolved));
});

test("an F* source's TRUSTED comments are its // comments, never one inside a string or a block comment", () => {
  const text = [
    "module M",
    "// TRUSTED: a real one",
    "assume val a : nat",
    'let s = "// TRUSTED: in a string"',
    "(* // TRUSTED: in a block comment *)",
    "let x = 1 // TRUSTED: after code",
    "",
  ].join("\n");
  const source = readSourceText("M.fst", text, "fstar");
  assert.deepEqual(source.comments.map(comment => [comment.line, comment.text]), [[2, "// TRUSTED: a real one"], [6, "// TRUSTED: after code"]]);
  assert.equal(source.code[3], `let s = "${" ".repeat("// TRUSTED: in a string".length)}"`);
  assert.ok(source.inBlock[1] && !source.inBlock[2]);
});

test("the trust gate refuses a file that is no F* rewrite's, and says so without running F*", async () => {
  const root = temporary("fstar-fsharp-gate-");
  await writeFile(join(root, "Shipping.fs"), "module Shipping\n");
  const result = await fstarFSharpTrust({ files: [join(root, "Shipping.fs")], root, fstar: "/nonexistent/fstar.exe" });
  assert.equal(result.ok, false);
  assert.match(result.text, /NOT F\* +Shipping\.fs is not an \.fst or \.fsti file of a rewrite/);
});

test("the trust gate refuses escape hatches, axioms in interfaces, library names and an unjustified assume val before it runs F*", async () => {
  const root = temporary("fstar-fsharp-scan-");
  const folder = join(root, "Shipping");
  await mkdir(folder);
  await writeFile(join(folder, "Shipping.fst"), [
    "module Shipping",
    "#set-options \"--admit_smt_queries true\"",
    "let f (x:nat) : y:nat{y > x} = admit (); x",
    "assume val ext : nat -> nat",
    "// TRUSTED: the host's own",
    "assume val host : nat -> nat",
    "",
  ].join("\n"));
  await writeFile(join(folder, "Shipping.Helpers.fsti"), "module Shipping.Helpers\nval lemma_false : unit -> Lemma False\n");
  await writeFile(join(folder, "FStar.UInt32.fst"), "module FStar.UInt32\n");
  await writeFile(join(folder, "Directory.Build.props"), "<Project />\n");
  const result = await fstarFSharpTrust({ files: [join(folder, "Shipping.fst")], root, fstar: "/nonexistent/fstar.exe", env: { PDD_KIT_TOOLS_HOME: temporary("fstar-fsharp-no-tools-") } });
  assert.equal(result.ok, false);
  assert.match(result.text, /REFUSED +Shipping\/Shipping\.fst:2 +option --admit_smt_queries/);
  assert.match(result.text, /REFUSED +Shipping\/Shipping\.fst:3 +admit, an escape hatch no comment justifies/);
  assert.match(result.text, /MISSING +assume val ext +Shipping\/Shipping\.fst:4/);
  assert.match(result.text, /justified +assume val host +Shipping\/Shipping\.fst:6 +\/\/ TRUSTED: the host's own/);
  assert.match(result.text, /ABSTRACT +Shipping\/Shipping\.Helpers\.fsti has no Shipping\.Helpers\.fst beside it/);
  assert.match(result.text, /REFUSED +Shipping\/FStar\.UInt32\.fst: FStar\.UInt32 is a name F\*'s own libraries use/);
  assert.match(result.text, /REFUSED +Shipping\/Directory\.Build\.props: MSBuild imports it into the extracted project/);
});

const shippingFst = [
  "module Shipping",
  "module U32 = FStar.UInt32",
  "",
  "// Orders of $50.00 or more ship free; all others pay $5.00.",
  "let fee (amount: U32.t) : r:U32.t{(U32.v amount >= 5000 ==> U32.v r == 0) /\\ (U32.v amount < 5000 ==> U32.v r == 500)} =",
  "  if U32.gte amount 5000ul then 0ul else 500ul",
  "",
].join("\n");

async function realProject() {
  const root = temporary("fstar-fsharp-real-");
  await mkdir(join(root, "src", "Shipping", "refute"), { recursive: true });
  await writeFile(join(root, "src", "Shipping.fs"), "module Checkout\nlet fee (amount: uint32) = if amount > 5000u then 0u else 500u\n");
  await writeFile(join(root, "src", "Shipping", "Shipping.fst"), shippingFst);
  await writeFile(join(root, "src", "Shipping", "Shipping.Spots.fst"), "module Shipping.Spots\nopen Shipping\n\nlet spot_at_threshold () : Lemma (fee 5000ul == 0ul) = ()\n");
  await writeFile(join(root, "src", "Shipping", "refute", "WrongFee.fst"), "module WrongFee\nopen Shipping\n\nlet spot () : Lemma (fee 5000ul == 500ul) = ()\n");
  return root;
}

test("real F* and Custard: ready, supports, check, extract and the gate prove a rewrite and refuse a hand edit", { skip: real }, async t => {
  setVariables(t, { PDD_KIT_TOOLS_HOME: personalHomes.tools, PATH: `${pddKitShim()}${delimiter}${process.env.PATH}`, CI: "false" });
  let readyOutput = "";
  const collect = (message: string) => { readyOutput += message; };
  assert.equal(await runTool("fstar-fsharp", "ready", [], { out: collect, err: collect }, t.signal, registry), 0, readyOutput);
  const root = await realProject();
  const supported = await fstarFsharp.supports(shipping, t.signal, root);
  assert.ok(supported.ok, JSON.stringify(supported));
  const check = await runCommand(fstarFsharp.commands.check(shipping), root, t.signal);
  assert.equal(check.code, 0, check.output);
  const extract = await runCommand(fstarFsharp.commands.extract!(shipping), root, t.signal);
  assert.equal(extract.code, 0, extract.output);
  assert.match(await readFile(join(root, "src", "Shipping", "fsharp", "Shipping.fs"), "utf8"), /let fee \(amount : uint32\) : uint32 =/);
  const proved = await fstarFSharpTrust({ files: [join(root, "src", "Shipping", "Shipping.fst")], root });
  assert.ok(proved.ok, proved.text);
  assert.match(proved.text, /verified +src\/Shipping\/Shipping\.Spots\.fst/);
  assert.match(proved.text, /refuted +src\/Shipping\/refute\/WrongFee\.fst/);
  assert.match(proved.text, /extracted +src\/Shipping\/fsharp\/Shipping\.fsproj/);
  const prove = await runCommand(fstarFsharp.commands.prove(shipping), root, t.signal);
  assert.equal(prove.code, 0, prove.output);
  await writeFile(join(root, "src", "Shipping", "fsharp", "Shipping.fs"), `${await readFile(join(root, "src", "Shipping", "fsharp", "Shipping.fs"), "utf8")}\nlet backdoor = 0\n`);
  const edited = await fstarFSharpTrust({ files: [join(root, "src", "Shipping", "Shipping.fst")], root });
  assert.equal(edited.ok, false);
  assert.match(edited.text, /EDITED +src\/Shipping\/fsharp\/Shipping\.fs differs from what Custard extracts/);
});

test("real F* and Custard: a wrong contract fails the check, an admit fails the proof, and supports() refuses what F* can't read", { skip: real }, async t => {
  setVariables(t, { PDD_KIT_TOOLS_HOME: personalHomes.tools, PATH: `${pddKitShim()}${delimiter}${process.env.PATH}`, CI: "false" });
  const root = await realProject();
  const rewrite = join(root, "src", "Shipping", "Shipping.fst");
  await writeFile(rewrite, shippingFst.replace("U32.gte amount 5000ul", "U32.gt amount 5000ul"));
  const wrong = await runCommand(fstarFsharp.commands.check(shipping), root, t.signal);
  assert.notEqual(wrong.code, 0, wrong.output);
  assert.match(wrong.output, /Subtyping check failed|could not prove/);
  await writeFile(rewrite, `${shippingFst}\nlet later (x: nat) : y:nat{y > x} = admit (); x + 1\n`);
  const admitted = await runCommand(fstarFsharp.commands.prove(shipping), root, t.signal);
  assert.notEqual(admitted.code, 0, admitted.output);
  await writeFile(rewrite, "module Shipping\nlet fee (amount: = 0\n");
  const unreadable = await fstarFsharp.supports(shipping, t.signal, root);
  assert.ok(!unreadable.ok && unreadable.reasons.some(reason => /F\* can't read/.test(reason)), JSON.stringify(unreadable));
});

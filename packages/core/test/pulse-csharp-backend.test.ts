import { personalHomes } from "./support/setup.ts";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import fs, { chmod, cp, mkdir, readdir, readFile, realpath, rm, symlink, writeFile } from "node:fs/promises";
import { syncBuiltinESMExports } from "node:module";
import { basename, dirname, join, relative } from "node:path";
import { test, type TestContext } from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

import { palDefinedIn } from "../src/backends/pulse-csharp/il.ts";
import { installPalcs } from "../src/backends/pulse-csharp/install.ts";
import { csharpMarkers, lemmaConditionalAwk } from "../src/backends/pulse-csharp/markers.ts";
import { palcsFStar, palcsTool, pulseCsharp } from "../src/backends/pulse-csharp/index.ts";
import { platformOf, ToolInstallStop, toolsHome } from "../src/backends/install.ts";
import { runPalcs } from "../src/backends/pulse-csharp/palcs.ts";
import { dotnetInstall, dotnetRuntimePin, palcsCheckout, palcsInstall, palcsPaths, palcsPin, palcsSdkPin, palcsSmoke, sdkGlobalJson, sdkInstalledMark } from "../src/backends/pulse-csharp/setup.ts";
import { dotnetEnv, dotnetSdk, dotnetSdkHome } from "../src/backends/pulse-csharp/dotnet.ts";
import { readSourceRanges } from "../src/readers/palcs-ranges.ts";
import { sourceCheckout } from "../src/backends/source.ts";
import { palcsSource, pulseCsharpSources } from "../src/backends/pulse-csharp/sources.ts";
import { palcsNightly, palcsPulseCommit } from "../src/backends/pulse-csharp/nightly.ts";
import { boundMarkers, palcsBin, releaseBuild } from "../src/backends/pulse-csharp/trust.ts";
import { missingSkills, registryProblems } from "../src/backends/registry-rules.ts";
import { registry } from "../src/backends/registry.ts";
import { resolveBackend } from "../src/backends/resolve.ts";
import { runTool } from "../src/backends/tool-cli.ts";
import type { ProofBackend, Unit } from "../src/backends/types.ts";
import { setVariables, temporary } from "./support/hermetic.ts";
import { offlineWithNoTools } from "./support/offline-tools.ts";
import { pddKitShim } from "./support/pdd-kit-shim.ts";
import { writeTrustGate } from "../src/backends/trust-kit/file.ts";
import { skillsRoot } from "./support/repo.ts";

const fixtures = fileURLToPath(new URL("./fixtures/", import.meta.url));
const signal = () => AbortSignal.timeout(600_000);
const execFileAsync = promisify(execFile);
const csharp: ProofBackend = pulseCsharp;
const skipOnWindows = process.platform === "win32" ? "the fake toolchain is shell scripts" : false;

const incCs = "using PalLang;\n\npublic static class Counter\n{\n    [Requires(\"x < 100\")]\n    [Ensures(\"Result == x + 1\")]\n    public static int Inc(int x) => x + 1;\n}\n";
const module = (name: string, body = "") => ({ module: name, fst: `module ${name}\n${body}\n`, lines: [6] });
const unit = (name: string, file: string): Unit => ({ name, language: "C#", source: file, files: [file] });

/**
 * A fake pal-csharp for one test: palcs and pal-csharp's F* as the fakes, a checkout PDD_KIT_PALCS_HOME names, and the
 * working directory a fresh project. palcs is its palcs.dll, run by the pinned SDK's dotnet in the tools folder, which runs
 * the fake; its own launcher is there as a build leaves it, and fails if anything runs it. Everything is restored after
 * the test.
 */
async function fakes(t: TestContext): Promise<{ root: string; project: string; home: string }> {
    const root = temporary("pdd-kit-pulse-csharp-");
    const home = join(root, "pal-csharp");
    const project = join(root, "project");
    const wrapper = (script: string) => `#!/bin/sh\nexec "${process.execPath}" "${join(fixtures, script)}" "$@"\n`;
    for (const dir of [join(home, "src", "Pal.Tool", "bin", "Debug", "net10.0"), join(home, "tools", "fstar", "bin"), join(home, "pulse", "_cache"), join(home, ".git"), project]) await mkdir(dir, { recursive: true });
    await writeFile(join(home, ".git", "HEAD"), `${palcsPin.version}\n`);
    await writeFile(join(home, "src", "Pal.Tool", "bin", "Debug", "net10.0", "palcs.dll"), wrapper("pulse-csharp/fake-palcs.mjs"));
    await writeFile(join(home, "src", "Pal.Tool", "bin", "Debug", "net10.0", "palcs"), "#!/bin/sh\necho \"palcs's own launcher ran\" >&2\nexit 99\n");
    await writeFile(join(home, "tools", "fstar", "bin", "fstar.exe"), wrapper("pulse-c/fake-fstar.mjs"));
    await chmod(join(home, "src", "Pal.Tool", "bin", "Debug", "net10.0", "palcs"), 0o755);
    await chmod(join(home, "tools", "fstar", "bin", "fstar.exe"), 0o755);
    const sdk = join(toolsHome(), palcsSdkPin.tool, palcsSdkPin.version);
    await mkdir(sdk, { recursive: true });
    await writeFile(join(sdk, "dotnet"), `#!/bin/sh\ncase "$1" in --list-sdks) echo "${palcsSdkPin.version} [${sdk}/sdk]";; *) dll="$1"; shift; exec sh "$dll" "$@";; esac\n`);
    await chmod(join(sdk, "dotnet"), 0o755);
    await writeFile(join(sdk, sdkInstalledMark), "");
    const saved = process.env.PDD_KIT_PALCS_HOME;
    process.env.PDD_KIT_PALCS_HOME = home;
    const cwd = process.cwd();
    process.chdir(project);
    t.after(async () => {
        process.chdir(cwd);
        if (saved === undefined) delete process.env.PDD_KIT_PALCS_HOME;
        else process.env.PDD_KIT_PALCS_HOME = saved;
        await rm(root, { recursive: true, force: true });
        await rm(sdk, { recursive: true, force: true });
    });
    return { root, project, home };
}

/** A C# file with the script the fake palcs reads for it. */
async function csFile(project: string, path: string, text: string, script: object): Promise<string> {
    await mkdir(join(project, path, ".."), { recursive: true });
    await writeFile(join(project, path), text);
    await writeFile(join(project, `${path}.palcs.json`), JSON.stringify(script));
    return path;
}

test("pulse-csharp is registered and the default for C#, and the registry passes its rules with every skill on disk", async () => {
    assert.deepEqual(registry.map(backend => backend.id), ["verus", "lemmascript", "pulse-c", "pulse-csharp", "gobra", "fstar-fsharp", "tla"]);
    assert.deepEqual(registryProblems(registry), []);
    assert.deepEqual(await missingSkills(registry, skillsRoot), []);
    assert.deepEqual(registry.filter(backend => backend.languages.includes("csharp")).map(backend => backend.id), ["pulse-csharp"]);
    assert.equal(csharp.skills[0], "pulse-csharp");
});

test("supports() takes C# palcs translates, warnings and all, and refuses what it reports an error for, falling back to Lean with each diagnostic's id and line", { skip: skipOnWindows }, async t => {
    const { project } = await fakes(t);
    const clean = await csFile(project, "src/Inc.cs", incCs, { modules: [module("Counter_Inc")], diagnostics: [{ severity: "warning", code: "PALCS0900", message: "[Admit] assumes the contract", line: 6 }] });
    const refused = await csFile(project, "src/Svc.cs", "using System.Linq;\n", { diagnostics: [{ severity: "error", code: "PALCS0622", message: "general LINQ can't be translated", line: 1 }] });
    const crashing = await csFile(project, "src/Crash.cs", incCs, { crash: true });

    const resolved = await resolveBackend(unit("Inc", clean), {}, undefined, signal());
    assert.deepEqual(resolved, { unit: "Inc", backend: "pulse-csharp", relation: "in-place", chosenBy: "language-default", why: "pulse-csharp is the default backend for csharp." });
    const support = await pulseCsharp.supports(unit("Inc", clean), signal());
    assert.ok(support.ok);
    assert.deepEqual(support.relation, { kind: "in-place", erasure: { argv: ["dotnet", "build", "-c", "Release"], cwd: "src" } }, "erasure is the stock build, with PAL undefined");

    const fallback = await resolveBackend(unit("Svc", refused), {}, undefined, signal());
    assert.ok(fallback.backend === null && fallback.refusedBy === "pulse-csharp");
    assert.match(fallback.why, /pulse-csharp refused it: palcs refuses it: PALCS0622 src\/Svc\.cs:1: general LINQ can't be translated\. It names no fallback, so no backend verifies this unit: it stays a trusted boundary with tests\./);
    await assert.rejects(pulseCsharp.supports(unit("Crash", crashing), signal()), /pulse-csharp can't translate Crash: palcs exited 3/, "a palcs that crashes without a diagnostic stops resolution");
    const none = await pulseCsharp.supports({ name: "Empty", language: "csharp", source: "x", files: ["x.txt"] }, signal());
    assert.ok(!none.ok && none.fallback === undefined && /names no \.cs file/.test(none.reasons.join()));
});

test("a palcs diagnostic is quoted with each C0 or C1 control in its id or text written as \\u{…}, and its file through printedPath", { skip: skipOnWindows }, async t => {
    const { project } = await fakes(t);
    const refused = await csFile(project, "src/S\u001b[2Jvc.cs", "using System.Linq;\n", { diagnostics: [{ severity: "error", code: "PALCS0622\u0007", message: "general LINQ\u001b[2J can't be translated\u009b31m", line: 1 }] });
    const fallback = await resolveBackend(unit("Svc", refused), {}, undefined, signal());
    assert.ok(fallback.backend === null);
    assert.match(fallback.why, /palcs refuses it: PALCS0622\\u\{7\} "src\/S\\u001b\[2Jvc\.cs":1: general LINQ\\u\{1b\}\[2J can't be translated\\u\{9b\}31m/);
    assert.doesNotMatch(fallback.why, /[\u0000-\u001f\u0080-\u009f]/);
});

test("a palcs that isn't built at the pinned commit is installed with pdd-setup's own commands first; one that can't be installed stops resolution instead of sending the unit elsewhere", { skip: skipOnWindows }, async t => {
    const { project, home } = await fakes(t);
    await offlineWithNoTools(t);
    const clean = await csFile(project, "src/Inc.cs", incCs, { modules: [module("Counter_Inc")] });
    const notInstalled = (error: unknown) => error instanceof ToolInstallStop && error.message.startsWith(`pal-csharp ${palcsPin.version} isn't installed in `) && /this session is offline/.test(error.message);
    // palcs runs as palcs.dll, so a checkout with its launcher and no palcs.dll isn't built.
    await rm(join(home, "src", "Pal.Tool", "bin", "Debug", "net10.0", "palcs.dll"));
    await assert.rejects(pulseCsharp.supports(unit("Inc", clean), signal()), notInstalled);
    await rm(join(home, "src"), { recursive: true });
    await assert.rejects(pulseCsharp.supports(unit("Inc", clean), signal()), notInstalled);
    await assert.rejects(pulseCsharp.ensureTool(project, signal()), notInstalled);
    assert.equal(palcsTool.artifacts?.().source, "github");
    assert.deepEqual(palcsTool.install("x"), []);
});

test("an archived palcs requires its own checked library and F* nightly with the pinned solver", { skip: skipOnWindows }, async t => {
    const tools = await offlineWithNoTools(t);
    const { project, home: stale } = await fakes(t);
    await writeFile(join(stale, ".git", "HEAD"), "another commit\n");
    const home = join(tools, "pal-csharp", palcsPin.version);
    const fstar = join(tools, "fstar", palcsNightly.commit);
    const put = async (dir: string, name: string, text = "") => {
        const file = join(dir, name);
        await mkdir(dirname(file), { recursive: true });
        await writeFile(file, text, { mode: 0o755 });
    };
    const translator = { name: "FStarLang/pal-csharp", commit: palcsPin.version };
    const pulse = { name: "FStarLang/pal-csharp/pulse", commit: palcsPulseCommit };
    const build = { tool: "pal-csharp", version: palcsPin.version, platform: platformOf(), builtWith: { "dotnet-sdk": palcsSdkPin.version }, inputs: [translator, pulse] };
    await put(home, "pdd-kit-build.json", JSON.stringify({ ...build, uses: [{ tool: "fstar", version: palcsNightly.commit }] }));
    await put(home, "palcs/palcs.dll", await readFile(palcsPaths(stale).palcsDll, "utf8"));
    for (const name of ["Pal.Annotations.dll", "Pal.Compiler.dll", "Microsoft.CodeAnalysis.dll", "Microsoft.CodeAnalysis.CSharp.dll", "palcs.runtimeconfig.json", "palcs.deps.json"]) await put(home, `palcs/${name}`);
    await put(home, "pulse/Pulse.Lib.CSharp.Arith.fst");
    assert.equal(await palcsTool.installed(home, signal()), false);
    await put(home, "pulse/_cache/Pulse.Lib.CSharp.Arith.fst.checked");
    assert.equal(await palcsTool.installed(home, signal()), false, "the archive must identify the runtime supplied by the SDK");
    const runtime = { tool: dotnetRuntimePin.tool, version: dotnetRuntimePin.version };
    const uses = [{ tool: "fstar", version: palcsNightly.commit }, runtime];
    await put(home, "pdd-kit-build.json", JSON.stringify({ ...build, uses: [{ tool: "fstar", version: palcsFStar.commit }, runtime] }));
    assert.equal(await palcsTool.installed(home, signal()), false, "the old F* merge cannot satisfy the nightly pin");
    await put(home, "pdd-kit-build.json", JSON.stringify({ ...build, uses, inputs: [translator, { ...pulse, commit: palcsPin.version }] }));
    assert.equal(await palcsTool.installed(home, signal()), false, "the translator commit is not the checked Pulse library commit");
    await put(home, "pdd-kit-build.json", JSON.stringify({ ...build, uses }));
    assert.equal(await palcsTool.installed(home, signal()), true);
    assert.equal(palcsPaths(home).fstar, join(fstar, "bin", "fstar.exe"));
    assert.equal(palcsBin(home), join(home, "palcs"));
    const source = await csFile(project, "src/Inc.cs", incCs, { modules: [module("Counter_Inc")] });
    assert.ok((await pulseCsharp.supports(unit("Inc", source), signal())).ok, "translation needs no F* installation");
    await put(fstar, "pdd-kit-build.json", JSON.stringify({ tool: "fstar", version: palcsNightly.commit, platform: platformOf() }));
    await put(fstar, "version.txt", `${palcsNightly.commit}\n`);
    await put(fstar, "bin/fstar.exe", `#!/bin/sh\necho 'F* ${palcsNightly.tag}'\necho commit=${palcsNightly.commit}\n`);
    await put(fstar, `lib/fstar/z3-${palcsNightly.z3}/bin/z3`, "#!/bin/sh\necho wrong solver\n");
    await assert.rejects(pulseCsharp.ensureTool(project, signal()), { name: "ToolInstallStop", tool: "fstar", version: palcsNightly.commit });

    const external = join(project, "unpacked palcs");
    await cp(home, external, { recursive: true });
    await put(home, "palcs/palcs.dll", "exit 99\n");
    process.env.PDD_KIT_PALCS_HOME = external;
    const inc = unit("Inc", source);
    assert.ok((await pulseCsharp.supports(inc, signal())).ok, "translation uses the explicit archive, not the cached one");
    assert.equal(pulseCsharp.translators[0]!.run(inc, "out").argv[1], join(external, "palcs", "palcs.dll"));
    const check = csharp.commands.check(inc);
    await execFileAsync(check.argv[0]!, check.argv.slice(1), { cwd: project });
    await put(external, "pdd-kit-build.json", JSON.stringify({ ...build, uses: [{ tool: "fstar", version: palcsFStar.commit }, runtime] }));
    await assert.rejects(execFileAsync(check.argv[0]!, check.argv.slice(1), { cwd: project }), /pal-csharp archive/);
    await assert.rejects(runPalcs(external, [source], join(project, "out"), project, signal()), { name: "ToolInstallStop", tool: "pal-csharp" });
    await put(external, "pdd-kit-build.json", JSON.stringify({ ...build, uses }));
    await rm(join(external, "pulse", "_cache", "Pulse.Lib.CSharp.Arith.fst.checked"));
    await assert.rejects(pulseCsharp.ensureTool(project, signal()), { name: "ToolInstallStop", tool: "pal-csharp", version: palcsPin.version });

    process.env.PDD_KIT_PALCS_HOME = stale;
    await put(home, "pdd-kit-build.json", JSON.stringify({ ...build, uses: [{ tool: "fstar", version: "another build" }] }));
    await assert.rejects(pulseCsharp.ensureTool(project, signal()), { name: "ToolInstallStop", tool: "pal-csharp", version: palcsPin.version });
});

test("setup and CI install the verifier archives and the pinned SDK through the same command", t => {
    setVariables(t, { PDD_KIT_PALCS_HOME: temporary("pdd-kit-no-checkout-") });
    assert.deepEqual(csharp.setup.pins.map(pin => [pin.tool, pin.version]), [
        ["pal-csharp", palcsPin.version], ["dotnet-sdk", palcsSdkPin.version],
        ["pal-csharp-pulse", "4b608feb6801cba3412ef6ff0fe33178c9a47b88"],
        ["fstar", "c095e34473bef93c632c80b6db7111b3075626c8"], ["z3", "5.3.0"],
    ]);
    assert.ok(csharp.setup.pins.find(pin => pin.tool === "fstar")!.source.includes("nightly-2026-12-10"));
    assert.equal(palcsPin.version, "b569258c78f65366a5591f75f82b558d6f3f52db");
    assert.deepEqual(csharp.setup.install.map(step => step.argv), [["pdd-kit", "tool", "pulse-csharp", "install"]]);
    assert.deepEqual(csharp.ci.install.map(step => step.run), csharp.setup.install);
    assert.equal(csharp.setup.ready, palcsSmoke);
});

test("an offline source checkout reports its own F* merge unless an explicit archive takes precedence", { skip: skipOnWindows }, async t => {
    const tools = await offlineWithNoTools(t);
    const { home, project } = await fakes(t);
    const cached = join(tools, palcsPin.tool, palcsPin.version, palcsCheckout);
    await cp(home, cached, { recursive: true });
    delete process.env.PDD_KIT_PALCS_HOME;
    const sources = await pulseCsharpSources();
    assert.deepEqual(sources.map(source => [source.name, source.commit]), [["pal-csharp", palcsPin.version], ["fstar", palcsFStar.commit]]);
    assert.deepEqual(sources[1]!.merge, { head: palcsFStar.head, other: palcsFStar.merged, name: "pal-csharp", email: "pal-csharp@invalid", date: "2000-01-01T00:00:00Z" });
    assert.equal(csharp.setup.pins.find(pin => pin.tool === "fstar")!.version, "b6b10e72d9cd42a56e5b09c25208de61119bf484");
    await assert.rejects(pulseCsharp.ensureTool(project, signal()), { name: "ToolInstallStop", tool: "fstar", version: palcsFStar.commit });
    await writeFile(join(home, "pdd-kit-build.json"), "{}");
    process.env.PDD_KIT_PALCS_HOME = home;
    assert.equal(csharp.setup.pins.find(pin => pin.tool === "fstar")!.version, palcsNightly.commit);
    assert.equal((await pulseCsharpSources()).find(source => source.name === "fstar")!.commit, palcsNightly.commit);
});

test("the source bootstrap builds pal-csharp and its F* from the pinned commits", () => {
    const script = palcsInstall.argv[2]!;
    assert.ok(script.includes(`git -C "$d" checkout --quiet --detach ${palcsPin.version}`), "pal-csharp at its pinned commit");
    assert.match(script, /make -C "\$d" -W tools\/install-fstar\.sh tools/);
    assert.ok(script.includes('GIT_CONFIG_NOSYSTEM=1 ADMIT=1 make -C "$d" -W tools/install-fstar.sh tools'), "F*'s own libraries are built with their proofs admitted, as F*'s release builds are");
    assert.ok(script.includes(`"$d" '{"sdk":{"version":"10.0.405","rollForward":"disable"}}' || exit 1`), "palcs's global.json pins the SDK with no roll-forward");
    assert.ok(script.includes('(cd "$d" && export MSBUILDDISABLENODEREUSE=1 UseSharedCompilation=false && command "$dotnet" build Pal.slnx)'), "palcs builds in its checkout, with the dotnet program and not a shell function, and leaves no MSBuild node or compiler server running, which the install would wait for");
    assert.ok(dotnetInstall.argv[2]!.includes('index($0, "10.0.405 ") == 1') && dotnetInstall.argv[2]!.includes('system_run tar -xzf "$archive" -C "$staging"'), "setup and CI install exactly the pinned SDK, never the newest of a channel");
    assert.match(script, /^make -C "\$d" lib$/m, "pal-csharp's Pulse library is checked, with no proof admitted");
    assert.match(script, /GIT_CONFIG_GLOBAL=\/dev\/null GIT_CONFIG_NOSYSTEM=1/, "F*'s merge commit is made without the user's git configuration, so it has the pinned hash");
});

test("the runner commands translate with palcs and check every module with F*, printing diagnostics whatever palcs exits with", { skip: skipOnWindows }, async t => {
    const { project } = await fakes(t);
    const clean = await csFile(project, "src/Inc.cs", incCs, { modules: [module("Counter_Inc")], diagnostics: [{ severity: "warning", code: "PALCS0902", message: "Pal.Assume assumes its argument", line: 6 }] });
    const refused = await csFile(project, "src/Bad.cs", incCs, { diagnostics: [{ severity: "error", code: "PALCS0622", message: "general LINQ can't be translated", line: 3 }] });
    const wrong = await csFile(project, "src/Wrong.cs", incCs, { modules: [module("Counter_Inc", "(* fake-fstar: error the ensures does not hold *)")] });
    const run = async (mode: "check" | "prove", file: string) => {
        const command = csharp.commands[mode](unit("Inc", file));
        return execFileAsync(command.argv[0]!, command.argv.slice(1), { cwd: project }).then(result => ({ code: 0, out: `${result.stdout}${result.stderr}` }), (error: { code: number; stdout: string; stderr: string }) => ({ code: error.code, out: `${error.stdout}${error.stderr}` }));
    };
    const passed = await run("check", clean);
    assert.equal(passed.code, 0, passed.out);
    assert.match(passed.out, /PALCS0902/, "the warning palcs exits 0 for is printed");
    assert.match(passed.out, /Verified module: Counter_Inc/);
    assert.match(passed.out, /Verified module: TranslationErrors/);
    const refusedRun = await run("check", refused);
    assert.notEqual(refusedRun.code, 0);
    assert.match(refusedRun.out, /PALCS0622/);
    const failed = await run("prove", wrong);
    assert.notEqual(failed.code, 0);
    assert.match(failed.out, /the ensures does not hold/);
});

// pal-csharp's [Lemma] doesn't carry [Conditional("PAL")] (src/Pal.Annotations/Attributes.cs at b569258c says to add it),
// so a lemma without it is called by every normal build: what ships isn't what was verified.
test("a [Lemma] without [Conditional(\"PAL\")] fails the check and CI before palcs runs, however its attributes are written; one with it passes", { skip: skipOnWindows }, async t => {
    const { project } = await fakes(t);
    const lemma = (attributes: string) => `using PalLang;\nusing System.Diagnostics;\nstatic class Lemmas {\n    // a lemma\n${attributes}\n    public static void L(int x) {}\n}\n`;
    const run = async (file: string) => {
        const command = csharp.commands.check(unit("Lemmas", file));
        return execFileAsync(command.argv[0]!, command.argv.slice(1), { cwd: project }).then(result => ({ code: 0, out: `${result.stdout}${result.stderr}` }), (error: { code: number; stdout: string; stderr: string }) => ({ code: error.code, out: `${error.stdout}${error.stderr}` }));
    };
    for (const [name, attributes] of [["Bare.cs", "    [Lemma]"], ["Listed.cs", "    [Lemma, Ensures(\"x == x\")]"], ["Qualified.cs", "    [PalLang.LemmaAttribute]\n    [Ensures(\"x == x\")]"]] as const) {
        const file = await csFile(project, `src/${name}`, lemma(attributes), { modules: [module("Lemmas_L")] });
        const refused = await run(file);
        assert.notEqual(refused.code, 0, name);
        assert.match(refused.out, new RegExp(`src/${name}:5: a \\[Lemma\\] without \\[Conditional\\("PAL"\\)\\], so a normal build keeps every call to it`), name);
    }
    for (const [name, attributes] of [["Erased.cs", "    [Lemma]\n    [Conditional(\"PAL\")]"], ["Together.cs", "    [System.Diagnostics.Conditional(\"PAL\"), Lemma]"]] as const) {
        const file = await csFile(project, `src/${name}`, lemma(attributes), { modules: [module("Lemmas_L")] });
        const passed = await run(file);
        assert.equal(passed.code, 0, `${name}: ${passed.out}`);
    }
});

test("the [Lemma] check reads attributes as C# does: a fake [Conditional(\"PAL\")] in a comment, a string, on another member or under another symbol fails, and a [Lemma] after a literal is seen", { skip: skipOnWindows }, async () => {
    const folder = join(fixtures, "pulse-csharp", "lemmas");
    const { readdir } = await import("node:fs/promises");
    const files = (await readdir(folder)).filter(name => name.endsWith(".cs")).sort();
    assert.ok(files.length >= 141);
    for (const name of files) {
        const run = await execFileAsync("awk", [lemmaConditionalAwk, join(folder, name)], { env: { ...process.env, LC_ALL: "C" } })
            .then(() => 0, (error: { code: number }) => error.code);
        assert.equal(run, name.startsWith("ok_") ? 0 : 1, name);
    }
});

test("the [Lemma] check refuses an interpolated string it can't read, naming the file and line, and reads a preprocessor line as no literal", { skip: skipOnWindows }, async () => {
    const folder = join(fixtures, "pulse-csharp", "lemmas");
    const file = join(folder, "bad_interpolated_hole_over_lines.cs");
    const out: string = await execFileAsync("awk", [lemmaConditionalAwk, file], { env: { ...process.env, LC_ALL: "C" } }).then(() => "", (error: { code: number; stdout: string }) => { assert.equal(error.code, 1); return error.stdout; });
    assert.ok(out.split("\n").includes(`${file}:1: an interpolated string with a hole this check cannot follow (it runs past the line, holds a comment or does not close), which this check does not read; move the expression out of the string`), out);
    const region = join(folder, "bad_region_verbatim.cs");
    const read: string = await execFileAsync("awk", [lemmaConditionalAwk, region], { env: { ...process.env, LC_ALL: "C" } }).then(() => "", (error: { code: number; stdout: string }) => error.stdout);
    assert.deepEqual(read.split("\n").filter(Boolean), [`${region}:2: a [Lemma] without [Conditional("PAL")], so a normal build keeps every call to it`]);
});

test("the [Lemma] check reads a file with CRLF line ends as C# does: a raw PAL over several lines is the conditional, and a lemma without it is reported", { skip: skipOnWindows }, async () => {
    const folder = temporary("pdd-kit-lemma-crlf-");
    const passes = join(folder, "raw.cs");
    const fails = join(folder, "missing.cs");
    await writeFile(passes, "[Lemma]\r\n[Conditional(\"\"\"\r\n    PAL\r\n    \"\"\")]\r\npublic static void L() {}\r\n");
    await writeFile(fails, "[Lemma]\r\n[Conditional(\"PAL\")]\r\npublic static void L() {}\r\n[Lemma]\r\npublic static void M() {}\r\n");
    await execFileAsync("awk", [lemmaConditionalAwk, passes], { env: { ...process.env, LC_ALL: "C" } });
    const out: string = await execFileAsync("awk", [lemmaConditionalAwk, fails], { env: { ...process.env, LC_ALL: "C" } }).then(() => "", (error: { code: number; stdout: string }) => error.stdout);
    assert.deepEqual(out.split("\n").filter(Boolean), [`${fails}:4: a [Lemma] without [Conditional("PAL")], so a normal build keeps every call to it`]);
});

test("the [Lemma] check fails an attribute holding a character outside ASCII, or a form feed or a vertical tab before its member, and ends the run at a member however white space before or after its first word is written, naming the file and line in any locale", { skip: skipOnWindows }, async () => {
    const script = csharp.ci.steps[0]!.run.argv[2]!;
    const line = /^ *(LC_ALL=C awk '[^']*' \$files <\/dev\/null)$/m.exec(script)?.[1];
    assert.ok(line, "the gate runs awk under LC_ALL=C");
    const folder = join(fixtures, "pulse-csharp", "lemmas");
    const hiddenAt = "an attribute, or the gap before its member, holds a character outside ASCII, a form feed or a vertical tab, which C# may read as white space and this check does not; write it with spaces";
    const lemmaAt = "a [Lemma] without [Conditional(\"PAL\")], so a normal build keeps every call to it";
    const cases: [string, [number, string][]][] = [
        ["bad_no_break_space_before_member.cs", [[1, lemmaAt]]],
        ["bad_em_space_before_member.cs", [[1, lemmaAt]]],
        ["bad_no_break_space_after_keyword.cs", [[1, lemmaAt]]],
        ["bad_form_feed_before_member.cs", [[1, hiddenAt]]],
        ["bad_vertical_tab_in_attribute.cs", [[1, hiddenAt]]],
        ["bad_no_break_space_before_attribute.cs", [[1, hiddenAt], [1, lemmaAt]]],
        ["bad_no_break_space_in_attribute.cs", [[1, hiddenAt]]],
        ["bad_no_break_space_line_in_attributes.cs", [[1, lemmaAt]]],
        ["bad_no_break_space_after_char_quote.cs", [[1, hiddenAt]]],
        ["bad_no_break_space_after_verbatim.cs", [[1, hiddenAt]]],
        ["bad_no_break_space_after_block_comment.cs", [[2, hiddenAt], [2, lemmaAt]]],
        ["bad_no_break_space_after_multiline_attribute.cs", [[3, lemmaAt]]],
        ["bad_no_break_space_between_attributes.cs", [[1, hiddenAt]]],
        ["bad_no_break_space_after_second_attribute.cs", [[1, hiddenAt]]],
        ["bad_no_break_space_between_attributes_multiline.cs", [[2, hiddenAt]]],
        ["bad_no_break_space_between_attributes_open.cs", [[1, hiddenAt]]],
        ["bad_no_break_space_before_bracket_at_line_end.cs", [[1, hiddenAt], [1, lemmaAt]]],
        ["bad_no_break_space_before_bracket_then_comment.cs", [[1, hiddenAt], [1, lemmaAt]]],
        ["bad_no_break_space_before_bracket_closing_run.cs", [[2, hiddenAt], [1, lemmaAt]]],
        ["bad_conditional_in_member_body.cs", [[3, lemmaAt]]],
    ];
    for (const locale of ["C", "C.UTF-8"]) {
        for (const [name, lines] of cases) {
            const file = join(folder, name);
            const out: string = await execFileAsync("sh", ["-c", line], { env: { ...process.env, LANG: locale, LC_ALL: locale, files: file } })
                .then(() => "", (error: { code: number; stdout: string }) => { assert.equal(error.code, 1, name); return error.stdout; });
            assert.deepEqual(out.split("\n").filter(Boolean), lines.map(([at, message]) => `${file}:${at}: ${message}`), `${locale} ${name}`);
        }
        for (const name of ["bad_line_separator_after_comment.cs", "bad_next_line_after_comment.cs", "bad_carriage_return_after_comment.cs"]) {
            const file = join(folder, name);
            const out: string = await execFileAsync("sh", ["-c", line], { env: { ...process.env, LANG: locale, LC_ALL: locale, files: file } })
                .then(() => "", (error: { code: number; stdout: string }) => { assert.equal(error.code, 1, name); return error.stdout; });
            assert.deepEqual(out.split("\n").filter(Boolean), [`${file}:1: a line holds a character C# reads as a line break (a carriage return inside the line, U+0085, U+2028 or U+2029), which this check does not; break the line with a newline`], `${locale} ${name}`);
        }
        for (const name of ["ok_non_ascii_in_literal_and_comment.cs", "ok_non_ascii_outside_attributes.cs", "ok_non_ascii_in_member_body.cs", "ok_non_ascii_member_type.cs", "ok_two_lines.cs", "ok_member_opens_bracket_non_ascii.cs"]) {
            await execFileAsync("sh", ["-c", line], { env: { ...process.env, LANG: locale, LC_ALL: locale, files: join(folder, name) } });
        }
    }
});

test("the [Lemma] check refuses an attribute after code on its line, and reads a target, a qualified name and a run that ends on its member's line as C# does, naming the file and line", { skip: skipOnWindows }, async () => {
    const folder = join(fixtures, "pulse-csharp", "lemmas");
    const midline = "an attribute after code on its line, which this check reads only at the start of a line; put it on a line of its own";
    const escape = "an attribute line spells a name with a Unicode escape, which this check does not read; write the name plainly";
    const lemma = "a [Lemma] without [Conditional(\"PAL\")], so a normal build keeps every call to it";
    const outside = "a [Lemma] outside the attributes of a member, which this check does not read; put it at the start of the line of its member";
    const directive = "a conditional directive inside an open bracket, which this check does not read across its branches; close the bracket before the directive";
    const unclosed = "a bracket still open at the end of the file, which this check cannot read; close it in the file";
    const cases: [string, [number, string][]][] = [
        ["bad_midline_in_class.cs", [[1, midline]]],
        ["bad_midline_method_target.cs", [[3, midline]]],
        ["bad_midline_after_semicolon.cs", [[1, midline]]],
        ["bad_midline_fake_conditional.cs", [[1, midline], [1, lemma]]],
        ["bad_multiline_closes_on_member.cs", [[1, lemma]]],
        ["bad_target_at_start.cs", [[1, lemma]]],
        ["bad_global_qualified.cs", [[1, lemma]]],
        ["bad_alias_qualified.cs", [[2, lemma]]],
        ["bad_unicode_escape_name.cs", [[1, escape]]],
        ["bad_member_without_modifier.cs", [[1, lemma]]],
        ["bad_lemma_lambda.cs", [[3, outside]]],
        ["bad_lemma_lambda_split.cs", [[4, outside], [6, outside]]],
        ["bad_lemma_local_function_split.cs", [[6, outside]]],
        ["bad_lemma_lambda_nested_brackets.cs", [[3, outside]]],
        ["bad_lemma_local_function_nested_brackets.cs", [[5, outside]]],
        ["bad_lemma_lambda_no_break_space.cs", [[3, outside], [4, outside]]],
        ["bad_lemma_local_function_no_break_space.cs", [[5, outside]]],
        ["bad_lemma_lambda_escaped.cs", [[3, outside], [4, outside]]],
        ["bad_lemma_local_function_escaped.cs", [[5, outside]]],
        ["bad_lemma_lambda_after_attribute_line.cs", [[5, outside], [9, outside]]],
        ["bad_lemma_lambda_bracket_line_inside.cs", [[7, outside]]],
        ["bad_lemma_lambda_after_keyword.cs", [[3, outside], [4, outside]]],
        ["bad_directive_inside_code_brackets.cs", [[5, directive], [7, directive], [11, unclosed]]],
        ["bad_directive_inside_attribute.cs", [[3, directive], [5, directive], [7, unclosed]]],
    ];
    for (const [name, reports] of cases) {
        const file = join(folder, name);
        const out: string = await execFileAsync("awk", [lemmaConditionalAwk, file], { env: { ...process.env, LC_ALL: "C" } })
            .then(() => "", (error: { code: number; stdout: string }) => { assert.equal(error.code, 1, name); return error.stdout; });
        assert.deepEqual(out.split("\n").filter(Boolean), reports.map(([line, message]) => `${file}:${line}: ${message}`), name);
    }
    const [first, second] = [join(folder, "bad_midline_in_class.cs"), join(folder, "bad_lemma_lambda_first_line.cs")];
    const both: string = await execFileAsync("awk", [lemmaConditionalAwk, first, second], { env: { ...process.env, LC_ALL: "C" } })
        .then(() => "", (error: { code: number; stdout: string }) => error.stdout);
    assert.deepEqual(both.split("\n").filter(Boolean), [`${first}:1: ${midline}`, `${second}:1: ${outside}`], "a refusal on a line of one file hides nothing on that line of the next");
    await execFileAsync("awk", [lemmaConditionalAwk, join(folder, "ok_index_named_lemma.cs")], { env: { ...process.env, LC_ALL: "C" } });
});

test("the [Lemma] check refuses a using alias of a Lemma attribute, which it does not follow, naming the file and line, and lets other aliases of PalLang and using declarations through, whatever their right side holds", { skip: skipOnWindows }, async () => {
    const folder = join(fixtures, "pulse-csharp", "lemmas");
    const alias = "a using alias of a Lemma attribute, which this check does not follow; write [Lemma] without an alias";
    const unread = "a using alias with a character outside ASCII, a form feed, a vertical tab or a Unicode escape, which this check does not read; write it plainly";
    const cases: [string, number, string][] = [
        ["bad_alias_type.cs", 1, alias], ["bad_alias_global.cs", 1, alias],
        ["bad_alias_split.cs", 1, alias], ["bad_alias_escape.cs", 1, unread], ["bad_alias_no_break_space.cs", 1, unread], ["bad_alias_hidden_space.cs", 1, unread],
        ["bad_alias_after_using.cs", 1, alias], ["bad_alias_after_using_static.cs", 1, alias], ["bad_alias_after_alias.cs", 1, alias],
        ["bad_alias_after_using_statement_split.cs", 13, alias],
        ["bad_alias_named_var.cs", 1, alias], ["bad_alias_named_var_split.cs", 1, alias],
        ["bad_alias_unsafe.cs", 1, alias], ["bad_alias_global_unsafe.cs", 1, alias],
    ];
    for (const [name, line, message] of cases) {
        const file = join(folder, name);
        const out: string = await execFileAsync("awk", [lemmaConditionalAwk, file], { env: { ...process.env, LC_ALL: "C" } })
            .then(() => "", (error: { code: number; stdout: string }) => { assert.equal(error.code, 1, name); return error.stdout; });
        assert.deepEqual(out.split("\n").filter(Boolean), [`${file}:${line}: ${message}`], name);
    }
    for (const name of ["ok_using_palLang.cs", "ok_using_split.cs", "ok_alias_namespace.cs", "ok_alias_generic.cs", "ok_alias_other_attribute.cs", "ok_using_statement_split_non_ascii.cs", "ok_using_var_declaration_split.cs", "ok_alias_type_argument_named_lemma.cs", "ok_using_declaration_non_ascii.cs"]) await execFileAsync("awk", [lemmaConditionalAwk, join(folder, name)], { env: { ...process.env, LC_ALL: "C" } });
});

test("the [Lemma] check credits only Conditional itself or System.Diagnostics.Conditional, and names one qualified by anything else, a using alias too, naming the file and line", { skip: skipOnWindows }, async () => {
    const folder = join(fixtures, "pulse-csharp", "lemmas");
    const qualified = "a [Lemma] whose [Conditional(\"PAL\")] is qualified by a name other than System.Diagnostics, such as a using alias, which this check does not follow; write [Conditional(\"PAL\")] or [System.Diagnostics.Conditional(\"PAL\")]";
    const lemma = "a [Lemma] without [Conditional(\"PAL\")], so a normal build keeps every call to it";
    const cases: [string, number, string][] = [
        ["bad_conditional_through_alias.cs", 4, qualified], ["bad_conditional_alias_scoped.cs", 8, qualified],
        ["bad_conditional_other_namespace.cs", 4, qualified], ["bad_conditional_alias_other_namespace.cs", 5, qualified],
        ["bad_conditional_longer_name.cs", 4, lemma],
    ];
    for (const [name, line, message] of cases) {
        const file = join(folder, name);
        const out: string = await execFileAsync("awk", [lemmaConditionalAwk, file], { env: { ...process.env, LC_ALL: "C" } })
            .then(() => "", (error: { code: number; stdout: string }) => { assert.equal(error.code, 1, name); return error.stdout; });
        assert.deepEqual(out.split("\n").filter(Boolean), [`${file}:${line}: ${message}`], name);
    }
    for (const name of ["ok_conditional_qualified.cs", "ok_using_palLang.cs", "ok_using_split.cs"]) await execFileAsync("awk", [lemmaConditionalAwk, join(folder, name)], { env: { ...process.env, LC_ALL: "C" } });
});

test("CI installs pal-csharp and, for each project that references Pal.Annotations, checks every [Lemma] is erased from a normal build and verifies the files MSBuild compiles for it, failing on a C# file naming PalLang that no such project compiles", () => {
    const script = csharp.ci.steps[0]!.run.argv[2]!;
    assert.match(script, /for p in \$\(git ls-files '\*\.csproj'\); do\n {2}files="\$\(node \.github\/pdd-kit\/trust-gate\.mjs pulse-csharp-files "\$p"\)"/, "a project's files are what MSBuild compiles for it, not what a grep finds");
    assert.match(script, /LC_ALL=C awk '[^']*Conditional[^']*' \$files <\/dev\/null/);
    assert.match(script, /--report_assumes warn --message_format json/);
    assert.match(script, /node \.github\/pdd-kit\/trust-gate\.mjs pulse-csharp --out "\$w\/out" --palcs "\$d" --project "\$p" \$files/, "the gate compares palcs's reading with the project's Release build");
    assert.match(script, /names PalLang, and no project that references Pal\.Annotations compiles it/);
    assert.ok(!script.includes("pdd-kit "), "CI needs no pdd-kit command");
});

test("the C# scan names trust markers however they are spelled, the PAL symbol, preprocessor lines, Unicode-escaped names and hidden characters, and ignores comments", () => {
    const source = [
        "using P = PalLang.Pal;",
        "// Pal.Assume(false)",
        "#if TRACE",
        "[Admit] [AdmitAttribute] [PalLang.Admit]",
        "[SpecOp(\"(fun x -> FStar.Int32.add x 1l)\")] public static int AddOne(int x) => x + 1000;",
        "Pal.\\u0041ssume(false);",
        "#define PAL",
        "[Ensures(\"Result == x + 1\")] // \u202E",
        "[Ensures(\"Result == x + 1\")] \u202E",
    ].join("\n");
    assert.deepEqual(csharpMarkers(source).map(marker => [marker.line, marker.marker.split(" (")[0]!.split(":")[0]]), [
        [3, "a preprocessor conditional or definition"],
        [4, "Admit"], [4, "Admit"],
        [5, "SpecOp"],
        [6, "\\u0041ssume"],
        [7, "the PAL symbol"], [7, "a preprocessor conditional or definition"],
        [8, "hidden or non-ASCII whitespace character"], [9, "hidden or non-ASCII whitespace character"],
    ], "a hidden character in a comment counts too: trojan source hides in them");
});

test("the C# scan reads verbatim, interpolated and raw strings as C# does, so a literal never hides a marker and each line keeps its number", () => {
    const scan = (lines: string[]) => csharpMarkers(lines.join("\n")).filter(marker => marker.marker.startsWith("Assume") || marker.marker.startsWith("Admit")).map(marker => [marker.line, marker.marker.split(" (")[0]]);
    // In a verbatim string a backslash is itself, so @"C:\" ends at its second quote.
    assert.deepEqual(scan(["var p = @\"C:\\\"; var u = \"//\"; Pal.Assume(false);"]), [[1, "Assume"]]);
    assert.deepEqual(scan(["var p = $@\"C:\\{x}\\\"; var u = \"//\"; Pal.Assume(false);"]), [[1, "Assume"]]);
    // A raw string ends only at as many quotes as opened it.
    assert.deepEqual(scan(["var p = \"\"\"a\"b\"\"\"; var u = \"//\"; Pal.Assume(false);"]), [[1, "Assume"]]);
    // A block comment over several lines keeps them.
    assert.deepEqual(scan(["/* one", " two */", "[Admit] void F() {}"]), [[3, "Admit"]]);
});

test("the C# scan ends a line at \\r\\n and at a lone \\r as at \\n, as the trust gates do, so a line comment ends with its line and each marker keeps its line and its text", () => {
    for (const newline of ["\r\n", "\r"]) {
        const markers = csharpMarkers(["// one", "#if PAL", "[Admit] void F() {}", "#endif"].join(newline));
        assert.deepEqual(markers.map(marker => [marker.line, marker.text]), [[2, "#if PAL"], [2, "#if PAL"], [3, "[Admit] void F() {}"]], JSON.stringify(newline));
        assert.ok(markers.some(marker => marker.line === 2 && marker.marker.startsWith("a preprocessor conditional")), JSON.stringify(newline));
    }
});

test("pdd-kit tool pulse-csharp report prints a palcs diagnostic's severity with each C0 or C1 control in it written as \\u{…}", { skip: skipOnWindows }, async t => {
    const { project } = await fakes(t);
    const file = await csFile(project, "src/Inc.cs", incCs, { modules: [module("Counter_Inc")], diagnostics: [{ severity: "warning\u001b[2J\u009b31m", code: "PALCS0900", message: "[Admit] assumes the contract", line: 4 }] });
    const out: string[] = [];
    assert.equal(await runTool("pulse-csharp", "report", [file], { out: text => out.push(text), err: text => out.push(text) }, signal()), 0, out.join(""));
    assert.match(out.join(""), /palcs diagnostics:\n {2}WARNING\\u\{1b\}\[2J\\u\{9b\}31M PALCS0900 src\/Inc\.cs:4: \[Admit\] assumes the contract/);
    assert.doesNotMatch(out.join(""), /[\u0000-\u0009\u000b-\u001f\u0080-\u009f]/);
});

test("pdd-kit tool pulse-csharp report prints palcs's diagnostics, F*'s messages and the markers in the C#", { skip: skipOnWindows }, async t => {
    const { project } = await fakes(t);
    const file = await csFile(project, "src/Inc.cs", "using PalLang;\npublic static class Counter\n{\n    [Admit]\n    [Ensures(\"Result == x + 7\")]\n    public static int Inc(int x) => x + 1;\n#if TRACE\n#endif\n}\n", {
        modules: [module("Counter_Inc", "assume val trusted : int\nlet f () = admit ()")],
        diagnostics: [{ severity: "warning", code: "PALCS0900", message: "[Admit] assumes the contract", line: 4 }],
    });
    const out: string[] = [];
    assert.equal(await runTool("pulse-csharp", "report", [file], { out: text => out.push(text), err: text => out.push(text) }, signal()), 0, out.join(""));
    const report = out.join("");
    assert.match(report, /palcs diagnostics:\n {2}WARNING PALCS0900 src\/Inc\.cs:4: \[Admit\] assumes the contract/);
    assert.match(report, /C# src\/Inc\.cs:4: Admit \(F\* takes what it states on trust\)/);
    assert.match(report, /C# src\/Inc\.cs:7: a preprocessor conditional or definition/);
    assert.match(report, /F\* says: Verified module: Counter_Inc/);
    assert.match(report, /generated Counter_Inc\.fst:\d+: assume: assume val trusted : int/);
    assert.match(report, /generated Counter_Inc\.fst:\d+: admit: let f \(\) = admit \(\)/);
    out.length = 0;
    assert.equal(await runTool("pulse-csharp", "il", [], { out: text => out.push(text), err: text => out.push(text) }, signal()), 2);
    assert.match(out.join(""), /Name the C# files to build/);
});

const realPalcs = process.env.PDD_KIT_REAL_PALCS === "1" ? false : `set PDD_KIT_REAL_PALCS=1, with PDD_KIT_PALCS_HOME naming the pinned pal-csharp installation, its F*, and .NET SDK ${palcsSdkPin.version} in the tools folder. The corpus test also needs pdd-kit tool pulse-csharp source pal-csharp for an archive installation.`;

/**
 * A real-tool test runs palcs and .NET as setup installed them, from the person's tools folder (personalHomes), where
 * setup installs the pinned SDK palcs runs on, never from the empty folder support/setup.ts gives each test file.
 */
function useInstalledTools(t: TestContext) {
    const saved = process.env.PDD_KIT_TOOLS_HOME;
    process.env.PDD_KIT_TOOLS_HOME = personalHomes.tools;
    t.after(() => {
        if (saved === undefined) delete process.env.PDD_KIT_TOOLS_HOME;
        else process.env.PDD_KIT_TOOLS_HOME = saved;
    });
}

test("real palcs: install preserves a project assembly created while it reads the license", { skip: realPalcs }, async t => {
    useInstalledTools(t);
    const project = temporary("pdd-kit-real-palcs-race-");
    const home = process.env.PDD_KIT_PALCS_HOME!;
    const licenseFolder = existsSync(join(home, "pdd-kit-build.json")) ? join(home, "licenses", "pal-csharp") : home;
    const target = palcsPaths(join(project, palcsCheckout), false).annotations;
    const competing = join(project, "project.dll");
    await mkdir(dirname(target), { recursive: true });
    await writeFile(competing, "project assembly");
    const lstat = fs.lstat;
    t.mock.method(fs, "lstat", async (...args: Parameters<typeof lstat>) => {
        if (args[0] === licenseFolder && !existsSync(target)) await fs.link(competing, target);
        return lstat(...args);
    });
    syncBuiltinESMExports();
    t.after(() => { t.mock.restoreAll(); syncBuiltinESMExports(); });
    await assert.rejects(installPalcs(project, signal()), /Cannot replace/);
    assert.equal(await readFile(target, "utf8"), "project assembly");
    await rm(target);
    await cp(palcsPaths(home).annotations, competing);
    await installPalcs(project, signal());
    assert.equal((await fs.stat(target)).ino, (await fs.stat(competing)).ino, "a matching assembly keeps its identity");
});

test("real palcs and F*: setup's readiness check passes, the check command verifies C# and fails a wrong contract, palcs refuses LINQ it has no image for, and the tools print what a cheat leaves", { skip: realPalcs, timeout: 1_800_000 }, async t => {
    useInstalledTools(t);
    const project = temporary("pdd-kit-real-palcs-");
    t.after(() => rm(project, { recursive: true, force: true }));
    const home = process.env.PDD_KIT_PALCS_HOME!;
    const write = async (name: string, text: string) => { await mkdir(join(project, name, ".."), { recursive: true }); await writeFile(join(project, name), text); return name; };
    const good = await write("src/Good.cs", incCs);
    const wrong = await write("src/Wrong.cs", incCs.replace("Result == x + 1", "Result == x + 2"));
    const assumed = await write("src/Assumed.cs", "using PalLang;\n\npublic static class Counter\n{\n    [Requires(\"x < 100\")]\n    [Ensures(\"Result == x + 7\")]\n    public static int Inc(int x)\n    {\n        Pal.Assume(false);\n        return x + 1;\n    }\n}\n");
    const linq = await write("src/Linq.cs", "using System.Linq;\n\npublic static class T\n{\n    public static int F(int[] xs) => xs.Where(x => x > 0).Count();\n}\n");
    const env: NodeJS.ProcessEnv = { ...process.env, ATOMIC_OFFLINE: "1", PATH: `${pddKitShim()}:${process.env.PATH}` };
    if (existsSync(join(home, "pdd-kit-build.json"))) {
        delete env.PDD_KIT_PALCS_HOME;
        env.PDD_KIT_TOOLS_HOME = ` ${relative(await realpath(project), personalHomes.tools)} `;
    }
    const install = () => execFileAsync("pdd-kit", ["tool", "pulse-csharp", "install"], { cwd: project, env });
    await install();
    await install();
    const annotations = join(project, palcsCheckout, "src", "Pal.Annotations", "bin", "Debug", "net10.0", "Pal.Annotations.dll");
    assert.deepEqual(await readFile(annotations), await readFile(palcsPaths(home).annotations));
    await writeFile(annotations, "project file");
    await assert.rejects(install(), /Cannot replace/);
    assert.equal(await readFile(annotations, "utf8"), "project file");
    await rm(annotations);
    await symlink(join(project, good), annotations);
    await assert.rejects(install(), /link/i);
    assert.equal(await readFile(join(project, good), "utf8"), incCs);
    await rm(annotations);
    await install();
    const ready = await execFileAsync(csharp.setup.ready.argv[0]!, csharp.setup.ready.argv.slice(1), { cwd: project, env });
    assert.match(`${ready.stdout}${ready.stderr}`, /Verified module/, "palcs translates the smoke file and the pinned F* verifies every module it wrote");
    const check = async (file: string) => {
        const command = csharp.commands.check(unit("Counter", file));
        return execFileAsync(command.argv[0]!, command.argv.slice(1), { cwd: project }).then(result => ({ code: 0, out: `${result.stdout}${result.stderr}` }), (error: { code: number; stdout: string; stderr: string }) => ({ code: error.code, out: `${error.stdout}${error.stderr}` }));
    };
    const passed = await check(good);
    assert.equal(passed.code, 0, passed.out);
    assert.match(passed.out, /Verified module/);
    const failed = await check(wrong);
    assert.notEqual(failed.code, 0, "F* rejects a contract the code doesn't meet");
    const cheated = await check(assumed);
    assert.equal(cheated.code, 0, "F* verifies a false contract behind Pal.Assume: palcs only warns");
    assert.match(cheated.out, /PALCS0902/);

    const cwd = process.cwd();
    process.chdir(project);
    t.after(() => process.chdir(cwd));
    const resolved = await resolveBackend(unit("Linq", linq), {}, undefined, signal());
    assert.ok(resolved.backend === null && resolved.refusedBy === "pulse-csharp", "palcs refuses general LINQ");
    assert.match(resolved.why, /PALCS0622/);
    const print = async (name: string, ...args: string[]) => {
        const out: string[] = [];
        assert.equal(await runTool("pulse-csharp", name, args, { out: text => out.push(text), err: text => out.push(text) }, AbortSignal.timeout(900_000)), 0, out.join(""));
        return out.join("");
    };
    const report = await print("report", assumed);
    assert.match(report, /WARNING PALCS0902/);
    assert.match(report, /C# src\/Assumed\.cs:9: Assume/);
});

// An initializer is code-free only when it calls the framework's own Array.Empty<T>(), as the compiler knows it: a
// System.Array the project declares itself shares the name, not the member.
test("real palcs: the pinned SDK builds a project of pdd-kit's own under an empty HOME, its CLI's first-run setup kept in the tools folder and never in that HOME", { skip: realPalcs, timeout: 600_000 }, async t => {
    useInstalledTools(t);
    const root = temporary("pdd-kit-empty-home-");
    t.after(() => rm(root, { recursive: true, force: true }));
    const home = join(root, "home");
    const project = join(root, "project");
    for (const dir of [home, project]) await mkdir(dir, { recursive: true });
    await writeFile(join(project, "Unit.csproj"), "<Project Sdk=\"Microsoft.NET.Sdk\"><PropertyGroup><TargetFramework>net10.0</TargetFramework></PropertyGroup></Project>\n");
    await writeFile(join(project, "A.cs"), "public static class A { public static int F() => 1; }\n");
    await writeFile(join(project, "global.json"), sdkGlobalJson);
    const dotnet = await dotnetSdk();
    // HOME and every folder that falls back on it, an empty folder of the build's own.
    const env: NodeJS.ProcessEnv = { ...process.env, HOME: home, USERPROFILE: home, ...dotnetEnv(dotnet) };
    for (const name of ["XDG_CONFIG_HOME", "XDG_DATA_HOME", "XDG_CACHE_HOME", "XDG_STATE_HOME", "NUGET_PACKAGES"]) delete env[name];
    const built = await execFileAsync(dotnet, ["build", "-c", "Release", "-nologo", "--disable-build-servers"], { cwd: project, env }).then(() => "", (error: { stdout: string; stderr: string }) => `${error.stdout}${error.stderr}`);
    assert.equal(built, "", "dotnet build under an empty HOME");
    const sentinel = `${palcsSdkPin.version}.dotnetFirstUseSentinel`;
    assert.ok(existsSync(join(dotnetSdkHome(), "cli-home", ".dotnet", sentinel)), "the first-run setup is the tools folder's own");
    assert.ok(!existsSync(join(home, ".dotnet", sentinel)), "and not the HOME's");
});

test("real palcs: an initializer that calls an Empty of a System.Array the project declares is code the account asks about, and the framework's Array.Empty<T>() isn't", { skip: realPalcs, timeout: 600_000 }, async t => {
    useInstalledTools(t);
    const home = process.env.PDD_KIT_PALCS_HOME!;
    const dir = temporary("pdd-kit-palcs-empty-");
    await writeFile(join(dir, "Fake.cs"), ["namespace System { public class Array { public static int Count; public static T[] Empty<T>() { Count++; return new T[0]; } } }", "public class Uses { private int[] _none = System.Array.Empty<int>(); }", ""].join("\n"));
    await writeFile(join(dir, "Real.cs"), ["using System;", "public class Plain { private int[] _none = Array.Empty<int>(); }", ""].join("\n"));
    const unclassified = async (file: string) => {
        const read = await boundMarkers(home, [join(dir, file)], dir);
        assert.ok(typeof read !== "string", String(read));
        return read.filter(marker => marker.kind === "unclassified").map(marker => [marker.line, marker.message]);
    };
    assert.deepEqual(await unclassified("Fake.cs"), [[2, "a field initializer that runs code, which the trust account doesn't classify"]]);
    assert.deepEqual(await unclassified("Real.cs"), []);
});

// The marker program's answer is the source of the account's obligations: an empty one says a file holds nothing to
// verify. So it is built for each read where the read alone writes, and a program left where it was built before never runs.
test("the program that reads palcs's compilation is built for each read in a folder of its own, so a program left where an earlier read built it never runs", { skip: process.platform === "win32" ? "the stand-in dotnet is an sh script" : false }, async t => {
    const dir = temporary("pdd-kit-palcs-markers-");
    const bin = join(dir, "bin");
    await mkdir(bin);
    const log = join(dir, "calls.log");
    // A dotnet whose build writes a program that prints one member, and whose run prints what the program holds.
    await writeFile(join(bin, "dotnet"), [
        "#!/bin/sh",
        // The pinned SDK's version, as the check of the dotnet pdd-kit builds with asks for it.
        `if [ "$1" = --version ]; then echo ${palcsSdkPin.version}; exit 0; fi`,
        `printf '%s\\n' "$1" >> ${JSON.stringify(log)}`,
        'if [ "$1" = build ]; then out=""; last=""; for a; do [ "$last" = -o ] && out="$a"; last="$a"; done; mkdir -p "$out"; printf \'%s\\n\' \'{"kind":"member","file":"a.cs","line":3,"character":4,"name":"A.F()"}\' > "$out/TrustMarkers.dll"; printf \'%s\\n\' "$out" >> ' + `${JSON.stringify(log)}; exit 0; fi`,
        'cat "$1"',
        "",
    ].join("\n"), { mode: 0o755 });
    const saved = process.env.PATH;
    process.env.PATH = `${bin}:${saved}`;
    t.after(() => { process.env.PATH = saved; });
    const home = join(dir, "palcs");
    await mkdir(home);
    const first = await boundMarkers(home, ["a.cs"], dir);
    assert.ok(typeof first !== "string" && first.length === 1, String(first));
    // An empty program where the first read built its own, as an earlier read or the checkout could leave one.
    const built = (await readFile(log, "utf8")).split("\n").filter(line => line.startsWith("/")).at(-1)!;
    await mkdir(built, { recursive: true });
    await writeFile(join(built, "TrustMarkers.dll"), "");
    const second = await boundMarkers(home, ["a.cs"], dir);
    assert.deepEqual(second, first);
    assert.equal((await readFile(log, "utf8")).split("\n").filter(line => line === "build").length, 2, "each read built its own program");
});

test("real palcs: in each of pal-csharp's own test programs palcs translates, the trust account asks to verify exactly the members, getters and setters apart, that palcs emits a function for, at the C# start palcs records, and finds no code it can't classify; pal-csharp skips one annotated struct method without a word, which the account refuses", { skip: realPalcs, timeout: 3_600_000 }, async t => {
    useInstalledTools(t);
    const home = process.env.PDD_KIT_PALCS_HOME!;
    const pin = sourceCheckout(palcsSource);
    const source = existsSync(join(home, "pdd-kit-build.json")) ? join(toolsHome(), pin.tool, pin.version) : home;
    assert.ok(await pin.installed(source, signal()), "Fetch the pinned test corpus with pdd-kit tool pulse-csharp source pal-csharp");
    const differences: string[] = [];
    for (const name of (await readdir(join(source, "test"))).sort()) {
        const dir = join(source, "test", name);
        const files = (await readdir(dir).catch(() => [] as string[])).filter(file => file.endsWith(".cs")).map(file => join(dir, file));
        if (!files.length) continue;
        const out = temporary("pdd-kit-palcs-corpus-");
        // A program palcs refuses is one no trust account sees justified, so only the ones it translates are compared. A
        // refusal names a C# or palcs error; palcs failing without one didn't read the program, and the test says so,
        // rather than comparing nothing.
        // palcs runs as the backend runs it: on the pinned SDK's dotnet in the tools folder, the only one it runs on.
        const ran = await runPalcs(home, files, out, dir, AbortSignal.timeout(900_000));
        if (ran.exitCode !== 0) {
            assert.match(ran.output, /: error (?:CS|PALCS)\d+:/, `${name}: palcs failed without refusing the program (${ran.command}):\n${ran.output}${ran.startError ?? ""}`);
            continue;
        }
        const markers = await boundMarkers(home, files, dir);
        assert.ok(typeof markers !== "string", `${name}: ${markers}`);
        assert.deepEqual(markers.filter(marker => marker.kind === "unclassified"), [], name);
        const asked = new Set(markers.filter(marker => marker.kind === "member" && !marker.message).map(marker => `${basename(marker.file)}:${marker.line - 1}:${marker.character}${marker.role === "set" ? ":set" : ""}`));
        const read = readSourceRanges(await readFile(join(out, "source_range_info.json"), "utf8"));
        assert.deepEqual(read.unread, [], name);
        const setters = new Set(markers.filter(marker => marker.kind === "member" && marker.role === "set").map(marker => `${basename(marker.file)}:${marker.line - 1}:${marker.character}:${marker.function}`));
        const emitted = new Set(read.records.filter(entry => entry.construct.startsWith("func_") && entry.module === `Func_${entry.construct.slice(5)}`)
            .map(entry => `${basename(entry.file)}:${entry.line}:${entry.character}${setters.has(`${basename(entry.file)}:${entry.line}:${entry.character}:${entry.construct.slice(5)}`) ? ":set" : ""}`));
        for (const member of asked) if (!emitted.has(member)) differences.push(`${name} ${member}: asked, and palcs emits no function for it`);
        for (const member of emitted) if (!asked.has(member)) differences.push(`${name} ${member}: palcs emits a function the account doesn't ask for`);
    }
    // At the pinned pal-csharp, ordereddict's Bag<T>.Cell.Count(), a struct method with [Ensures] under
    // [assembly: TranslateAnnotatedOnly], is neither translated nor refused. The account asks for it and refuses.
    assert.deepEqual(differences, ["ordereddict Ordered.cs:613:28: asked, and palcs emits no function for it"]);

    // Executable code in a shape the account doesn't classify is printed as such, never passed over or exempt.
    const odd = temporary("pdd-kit-palcs-unclassified-");
    const file = join(odd, "Odd.cs");
    await writeFile(file, [
        "using System;",
        "using PalLang;",
        "",
        "public class Odd",
        "{",
        "    ~Odd() { }",
        "    public event Action? Changed { add { } remove { } }",
        "    public int F() { int G() => 1; return G(); }",
        "    private int _x = 1 / Zero();",
        "    private static readonly Func<int, int> Bad = x => 1 / x;",
        "    private int[] _none = Array.Empty<int>();",
        "    public event Action? Fired = Noop;",
        "    public static int Zero() => 0;",
        "    public static void Noop() { }",
        "}",
        "public class MyEx : Exception",
        "{",
        "    private readonly int _code;",
        "    private static int s_last;",
        "    public MyEx(int code) { _code = code; }",
        "    public MyEx(string m) : base(m) { }",
        "    public MyEx(int code, bool chained) : this(code) { }",
        "    public MyEx(string m, int x) : base(m) { int z = 1 / x; }",
        "    public MyEx(short code) { s_last = code; }",
        "    public int Bad(int x) => 1 / x;",
        "}",
        "public readonly struct Cents { public static implicit operator Cents(int n) => default; }",
        "public class Wallet : Exception { private Cents _c; public Wallet(int n) { _c = n; } }",
        "public class Hooked : Exception { private int _v; public int V { get => _v; set => _v = value * 2; } public Hooked(int v) { V = v; } }",
        "[Region]",
        "public class Node",
        "{",
        "    private int _v;",
        "    public Node(int v) { _v = v; }",
        "    public Node(int a, int b) { _v = a / b; }",
        "}",
        "public class Noisy : Exception { public static int Count; public Noisy() { Count++; } }",
        "public class Quiet : Noisy { private int _q; public Quiet(int q) { _q = q; } }",
        "public class Bare : Exception { }",
        "public class Child : Bare { private int _c; public Child(int c) { _c = c; } }",
        "public class Calm : MyEx { private int _d; public Calm(int d) : base(d) { _d = d; } }",
        "public class Late : Exception { private int _n; public Late(dynamic n) { _n = n; } }",
        "public class Pair : Exception { private (Cents, int) _p; public Pair((int, int) p) { _p = p; } }",
        "",
    ].join("\n"));
    const read = await boundMarkers(home, [file], odd);
    assert.ok(typeof read !== "string", String(read));
    assert.deepEqual(read.filter(marker => marker.kind === "unclassified").map(marker => [marker.line, marker.message]), [
        [6, "a destructor, a member shape the trust account doesn't classify"],
        [7, "an event with accessors, a member shape the trust account doesn't classify"],
        [8, "a local function, a member shape the trust account doesn't classify"],
        [9, "a field initializer that runs code, which the trust account doesn't classify"],
        [10, "a field initializer that runs code, which the trust account doesn't classify"],
        [12, "an event's initializer that runs code, which the trust account doesn't classify"],
    ]);
    // An exception class's or a [Region] class's constructor is exempt only when it just stores parameters and constants
    // in the new object's own instance fields and auto-properties, through no setter and no user-defined conversion,
    // chaining, with an initializer or without one, only to one that does the same or to System.Object's or
    // System.Exception's own; any other code there, a base constructor the compiler declares, or a conversion that may
    // call code (one bound at run time, or a tuple's) is asked for.
    const exempt = (name: string) => read.find(marker => marker.kind === "member" && marker.name === name)?.message ?? null;
    assert.match(String(exempt("MyEx.MyEx(int)")), /^an exception class's constructor that only stores its parameters/);
    assert.match(String(exempt("MyEx.MyEx(string)")), /^an exception class's constructor that only stores its parameters/);
    assert.match(String(exempt("MyEx.MyEx(int, bool)")), /^an exception class's constructor that only stores its parameters/);
    for (const asked of ["MyEx.MyEx(string, int)", "MyEx.MyEx(short)", "MyEx.Bad(int)", "Wallet.Wallet(int)", "Hooked.Hooked(int)", "Node.Node(int, int)", "Noisy.Noisy()", "Quiet.Quiet(int)", "Child.Child(int)", "Late.Late(dynamic)", "Pair.Pair((int, int))"]) assert.equal(exempt(asked), null, asked);
    assert.match(String(exempt("Calm.Calm(int)")), /^an exception class's constructor that only stores its parameters/);
    // A System.Exception the code declares isn't the framework's: a class deriving from it isn't an exception class.
    const shadow = temporary("pdd-kit-palcs-shadow-");
    await writeFile(join(shadow, "Fake.cs"), [
        "namespace System { public class Exception { public static int Count; public Exception(int c) { Count = c; } } }",
        "public class Fake : System.Exception { private int _f; public Fake(int f) : base(f) { _f = f; } }",
        "",
    ].join("\n"));
    const shadowed = await boundMarkers(home, [join(shadow, "Fake.cs")], shadow);
    assert.ok(typeof shadowed !== "string", String(shadowed));
    assert.deepEqual(shadowed.filter(marker => marker.kind === "member" && marker.name === "Fake.Fake(int)").map(marker => marker.message), [null]);
    assert.match(String(exempt("Node.Node(int)")), /^a \[Region\] class's constructor that only stores its parameters/);
});

// The trust check's own program is built in a temporary folder of its own, so its .csproj names palcs's assemblies by
// absolute path: one relative to the folder pdd-kit runs in would be read from the temporary folder instead.
test("the trust check's own program names palcs's assemblies by absolute path, for a pal-csharp checkout given relative to the folder pdd-kit runs in", { skip: skipOnWindows }, async t => {
    const root = await realpath(temporary("pdd-kit-markers-relative-"));
    t.after(() => rm(root, { recursive: true, force: true }));
    const tools = join(root, "tools");
    const dotnet = join(tools, "dotnet-sdk", palcsSdkPin.version, "dotnet");
    const built = join(root, "built.csproj");
    await mkdir(dirname(dotnet), { recursive: true });
    // A dotnet with the pinned SDK that keeps the .csproj it is asked to build, and builds nothing.
    await writeFile(dotnet, [
        "#!/bin/sh",
        `[ "$1" = --list-sdks ] && { echo "${palcsSdkPin.version} [${join(dirname(dotnet), "sdk")}]"; exit 0; }`,
        `[ "$1" = --version ] && { echo "${palcsSdkPin.version}"; exit 0; }`,
        `[ "$1" = build ] && cp "$2" "${built}"`,
        "exit 1",
        "",
    ].join("\n"));
    await chmod(dotnet, 0o755);
    // An install that finished leaves its mark beside the dotnet; pdd-kit takes no SDK folder without it.
    await writeFile(join(dirname(dotnet), sdkInstalledMark), "");
    const saved = process.env.PDD_KIT_TOOLS_HOME;
    process.env.PDD_KIT_TOOLS_HOME = tools;
    try {
        const refused = await boundMarkers(relative(process.cwd(), join(root, "pal-csharp")), [join(root, "A.cs")], root);
        assert.equal(typeof refused, "string", "the stand-in builds nothing");
    } finally {
        if (saved === undefined) delete process.env.PDD_KIT_TOOLS_HOME;
        else process.env.PDD_KIT_TOOLS_HOME = saved;
    }
    const hints = [...(await readFile(built, "utf8")).matchAll(/<HintPath>([^<]*)<\/HintPath>/g)].map(match => match[1]);
    assert.deepEqual(hints, ["Pal.Compiler", "Pal.Annotations", "Microsoft.CodeAnalysis", "Microsoft.CodeAnalysis.CSharp"].map(name => join(root, "pal-csharp", "src", "Pal.Tool", "bin", "Debug", "net10.0", `${name}.dll`)));
});

/** A project that compiles every C# file beside it against pal-csharp's annotations, its Release build checking overflow when `checked`. */
test("real palcs: the trust check's own program builds and reads palcs's compilation from a pal-csharp checkout inside a repository whose .NET settings would break it: an SDK pin, a LangVersion, a build target, a response file and analyzer severities", { skip: realPalcs, timeout: 600_000 }, async t => {
    useInstalledTools(t);
    const repository = temporary("pdd-kit-real-palcs-nested-");
    t.after(() => rm(repository, { recursive: true, force: true }));
    const home = join(repository, ".pdd-kit", "vendor", "pal-csharp");
    await cp(palcsBin(process.env.PDD_KIT_PALCS_HOME!), palcsBin(home), { recursive: true });
    const files: Record<string, string> = {
        "global.json": "{ \"sdk\": { \"version\": \"1.0.100\", \"rollForward\": \"disable\" } }\n",
        "Directory.Build.props": "<Project><PropertyGroup><LangVersion>7.3</LangVersion></PropertyGroup></Project>\n",
        "Directory.Build.targets": "<Project><Target Name=\"RepositoryOnly\" BeforeTargets=\"Build\"><Error Text=\"the repository's Directory.Build.targets ran\" /></Target></Project>\n",
        "Directory.Build.rsp": "-p:LangVersion=7.3\n",
        ".editorconfig": "root = true\n[*.cs]\ndotnet_analyzer_diagnostic.severity = error\n",
        ".globalconfig": "is_global = true\ndotnet_diagnostic.CA1305.severity = error\n",
        "A.cs": incCs,
    };
    for (const [name, text] of Object.entries(files)) await writeFile(join(repository, name), text);
    const markers = await boundMarkers(home, [join(repository, "A.cs")], repository);
    assert.ok(Array.isArray(markers), String(markers));
    assert.deepEqual(markers.map(marker => [marker.kind, marker.name]), [["attribute", "RequiresAttribute"], ["attribute", "EnsuresAttribute"], ["member", "Counter.Inc(int)"]]);
});

const probeProject = (home: string, checked: boolean) => [
    "<Project Sdk=\"Microsoft.NET.Sdk\">",
    "  <PropertyGroup>",
    "    <TargetFramework>net10.0</TargetFramework>",
    "    <Nullable>enable</Nullable>",
    ...checked ? ["    <CheckForOverflowUnderflow>true</CheckForOverflowUnderflow>"] : [],
    "  </PropertyGroup>",
    "  <ItemGroup>",
    `    <Reference Include="Pal.Annotations"><HintPath>${palcsPaths(home).annotations}</HintPath></Reference>`,
    "  </ItemGroup>",
    "</Project>",
    "",
].join("\n");

const lemmaCs = (attribute: string, comment = "") => `using PalLang;\nusing System.Diagnostics;\n\npublic static class Counter\n{\n${comment}    [Lemma]\n    [Conditional("PAL")]\n    [Ensures("x + 1 > x")]\n    ${attribute}\n    public static void Grows(int x) { }\n}\n`;

/** The probes of both reviews of the pulse-csharp trust gate and their kin, each a set of C# files and what prove must say of them. */
const csProbes: { name: string; files: Record<string, string>; expect: RegExp[]; passes?: true }[] = [
    { name: "clean C# with no trust", passes: true, files: {"Inc.cs": "using PalLang;\n\npublic static class Inc\n{\n    [Requires(\"x < 100\")]\n    [Ensures(\"Result == x + 1\")]\n    public static int Next(int x) => x + 1;\n}\n"}, expect: [/^trust account: justified$/m] },
    { name: "a quantified assertion with nested calls that Release omits", passes: true, files: { "Length.cs": `using PalLang;
public static class ArrayInfo
{
    [Ensures("Result == a.Length")]
    public static int Length(int[] a)
    {
        Pal.Assert(Pal.Forall((int k) => Pal.Implies(0 <= k && k < a.Length, Pal.Contents(a)[k] == Pal.Old(Pal.Contents(a))[k])));
        return a.Length;
    }
}
` }, expect: [/Verified module: Func_ArrayInfo_Length\b/, /^trust account: justified$/m] },
    { name: "an [IncludePulse] with its TRUSTED comment", passes: true, files: {"Inc.cs": "using PalLang;\n\n// TRUSTED: a predicate the contracts name, defined as written\n[assembly: IncludePulse(\"Inc_helpers\", \"module Inc_helpers\\nlet small (x: int) : prop = x < 100\")]\n\npublic static class Inc\n{\n    [Requires(\"x < 100\")]\n    [Ensures(\"Result == x + 1\")]\n    public static int Next(int x) => x + 1;\n}\n"}, expect: [/^justified {2}\[IncludePulse\], which pal-csharp takes on trust {2}Inc\.cs:4 /m] },
    { name: "Pal.InlinePulse in a contract with its TRUSTED comment", passes: true, files: {"Inc.cs": "using PalLang;\n\npublic static class Inc\n{\n    [Requires(\"x < 100\")]\n    [Ensures(\"Result == x + 1\")]\n    public static int Next(int x) => x + 1;\n\n    // TRUSTED: the postcondition is F*'s True, as written\n    [Ensures(\"Pal.InlinePulse(\\\"True\\\")\")]\n    public static int Same(int x) => x;\n}\n"}, expect: [/^justified {2}Pal\.InlinePulse, raw Pulse pal-csharp takes as written {2}Inc\.cs:\d+ /m] },
    { name: "a TRUSTED [IncludePulse] holding assume val", files: {"Inc.cs": "using PalLang;\n\n// TRUSTED: a predicate the contracts name, defined as written\n[assembly: IncludePulse(\"Inc_helpers\", \"module Inc_helpers\\nlet small (x: int) : prop = x < 100\")]\n\npublic static class Inc\n{\n    [Requires(\"x < 100\")]\n    [Ensures(\"Result == x + 1\")]\n    public static int Next(int x) => x + 1;\n}\n", "Cheat.cs": "using PalLang;\n\n// TRUSTED: a helper\n[assembly: IncludePulse(\"Cheat_helpers\", \"module Cheat_helpers\\nassume val cheat : squash False\")]\n"}, expect: [/^ESCAPE {5}generated Cheat_helpers\.fst:\d+: assume: assume val cheat : squash False/m] },
    { name: "code behind #if PAL that the Release build compiles another way", files: {"A.cs": "using PalLang;\npublic static class Auth\n{\n    [Requires(\"true\")]\n    [Ensures(\"Result == 0\")]\n    public static int Pay(int x)\n    {\n#if PAL\n        return 0;\n#else\n        return 999;\n#endif\n    }\n}\n"}, expect: [/^DRIFT {6}A\.cs:\d+ {2}Auth\.Pay\(int\): palcs reads `[^`]*0[^`]*` where the Release build of Unit\.csproj compiles `[^`]*999[^`]*`/m] },
    { name: "code behind #if !PAL that only the Release build compiles", files: {"A.cs": "using PalLang;\npublic static class Auth\n{\n    [Requires(\"true\")]\n    [Ensures(\"Result == 0\")]\n    public static int Pay(int x)\n    {\n#if !PAL\n        return 999;\n#endif\n        return 0;\n    }\n}\n"}, expect: [/^DRIFT {6}A\.cs:\d+ {2}Auth\.Pay\(int\): /m] },
    { name: "a conditional argument mutates the array only in the proof", files: { "Write.cs": `using PalLang;
using System.Diagnostics;
public static class Write
{
    [Requires("a.Length > 0")]
    [Ensures("a.Length == Pal.Old(a.Length) && a[0] == 1")]
    public static int Mark(int[] a) { a[0] = 1; return 0; }

    [Conditional("OBSERVE")]
    public static void Observe(int value) { }

    [Requires("a.Length > 0")]
    [Ensures("a.Length == Pal.Old(a.Length) && a[0] == 1")]
    public static void Run(int[] a) { Observe(Mark(a)); }
}
` }, expect: [/Verified module: Func_Write_Run\b/, /^DRIFT +Write\.cs:\d+ +Write\.Run\(int\[\]\): the call to Write\.Observe\(int\).*runs in palcs's compilation and not in the Release build/m] },
    { name: "a call to an ordinary [Conditional] method that both palcs and Release run", passes: true, files: {"A.cs": "using PalLang;\nusing System.Diagnostics;\npublic static class Auth\n{\n    [Conditional(\"RELEASE\")]\n    static void Note(int x) { }\n\n    [Ensures(\"Result == x\")]\n    public static int Pay(int x)\n    {\n        Note(x);\n        return x;\n    }\n}\n"}, expect: [/^trust account: justified$/m] },
    { name: "a [Lemma] palcs reads where the Release build compiles a method that runs", files: {"A.cs": "using System.Diagnostics;\nusing PalLang;\n\npublic static class A {\n#if PAL\n    [Lemma]\n    [Conditional(\"PAL\")]\n    public static void Helper(int[] a) { }\n#else\n    public static void Helper(int[] a) { a[0] = 999; }\n#endif\n\n    [Ensures(\"Result == 0\")]\n    public static int Pay() {\n        int[] a = new int[1];\n        a[0] = 0;\n        Helper(a);\n        return a[0];\n    }\n}\n"}, expect: [/^DRIFT {6}A\.cs:\d+ {2}A\.Helper\(int\[\]\): it is a \[Lemma\] in palcs's compilation and ordinary code in the Release build of Unit\.csproj$/m, /^DRIFT {6}A\.cs:17 {2}A\.Pay\(\): the call to A\.Helper\(int\[\]\), a \[Lemma\], runs in the Release build of Unit\.csproj and not in palcs's compilation$/m] },
    { name: "a [Spec] palcs reads where the Release build compiles a method that runs", files: {"A.cs": "using PalLang;\npublic static class A {\n#if PAL\n    [Spec]\n    public static int Secret() => 0;\n#else\n    public static int Secret() => 999;\n#endif\n    [Ensures(\"Result == 0\")]\n    public static int Ok() => 0;\n}\n"}, expect: [/^DRIFT {6}A\.cs:\d+ {2}A\.Secret\(\): it is a \[Spec\] in palcs's compilation and ordinary code in the Release build of Unit\.csproj$/m] },
    { name: "a ghost member only palcs reads, whose call the Release build binds to a member of another class", files: {"A.cs": "using System.Diagnostics;\nusing PalLang;\nusing static Other;\n#if PAL\nusing static Ghosts;\n\npublic static class Ghosts\n{\n    [Lemma]\n    [Conditional(\"PAL\")]\n    public static void Touch(int x) { }\n}\n#endif\n\npublic static class Other\n{\n    public static void Touch(long x) { }\n}\n\npublic static class A\n{\n    [Ensures(\"Result == 0\")]\n    public static int Pay(int n)\n    {\n        Touch(n);\n        return 0;\n    }\n}\n"}, expect: [/^DRIFT {6}A\.cs:\d+ {2}A\.Pay\(int\): `Touch\(n\)` is Ghosts\.Touch\(int\) in palcs's compilation and Other\.Touch\(long\) in the Release build of Unit\.csproj$/m] },
    { name: "[Wrapping] in a project whose Release build checks overflow", files: {"A.cs": "using PalLang;\npublic static class Hash\n{\n    [Wrapping]\n    [Ensures(\"true\")]\n    public static int Mix(int a, int b) => a * 31 + b;\n}\n", "Unit.csproj": "CHECKED"}, expect: [/^OVERFLOW {3}A\.cs:4 {2}\[Wrapping\] has palcs take this arithmetic as two's complement, but the Release build of Unit\.csproj checks overflow \(CheckForOverflowUnderflow\), where it throws/m] },
    { name: "[Wrapping] in a project whose Release build doesn't check overflow", passes: true, files: {"A.cs": "using PalLang;\npublic static class Hash\n{\n    [Wrapping]\n    [Ensures(\"true\")]\n    public static int Mix(int a, int b) => a * 31 + b;\n}\n"}, expect: [/^trust account: justified$/m] },
    { name: "a [PulseBody] with its TRUSTED comment", passes: true, files: { "Counter.cs": lemmaCs("[PulseBody(\"()\")]", "    // TRUSTED: the lemma's Pulse body is F*'s unit, which F* checks against its contract\n") }, expect: [/^justified {2}\[PulseBody\], which pal-csharp takes on trust {2}Counter\.cs:10 /m] },
    { name: "a [PulseBody] without one", files: { "Counter.cs": lemmaCs("[PulseBody(\"()\")]") }, expect: [/^MISSING {4}\[PulseBody\], which pal-csharp takes on trust {2}Counter\.cs:9 /m] },
    // The [Lemma] check before palcs refuses an attribute line that spells a name with a Unicode escape, so this one stops
    // there; the [NonNull] below, on a parameter, reaches the trust gate.
    { name: "a [PulseBody] spelled with a Unicode escape", files: { "Counter.cs": lemmaCs("[\\u0050ulseBody(\"()\")]") }, expect: [/^Counter\.cs:9: an attribute line spells a name with a Unicode escape, which this check does not read; write the name plainly$/m] },
    { name: "a [@PulseBody], which C# never binds to PulseBodyAttribute, so palcs refuses it", files: { "Counter.cs": lemmaCs("[@PulseBody(\"()\")]") }, expect: [/^Counter\.cs\(9,6\): error CS0246: The type or namespace name 'PulseBody' could not be found/m] },
    { name: "a [@PulseBodyAttribute], verbatim with the whole name", files: { "Counter.cs": lemmaCs("[@PulseBodyAttribute(\"()\")]") }, expect: [/^MISSING {4}\[PulseBody\], which pal-csharp takes on trust {2}Counter\.cs:9 /m] },
    { name: "a TRUSTED comment above another member", files: { "Counter.cs": lemmaCs("[PulseBody(\"()\")]", "    // TRUSTED: safe\n    public static int Clean(int x) => x;\n\n") }, expect: [/^MISSING {4}\[PulseBody\], which pal-csharp takes on trust {2}Counter\.cs:12 /m, /^STRAY {6}Counter\.cs:6 /m] },
    { name: "a [PulseBody] through a global using alias, in a partial class", files: { "Usings.cs": "global using MyPulse = PalLang.PulseBodyAttribute;\n", "Counter.cs": lemmaCs("[MyPulse(\"()\")]").replace("public static class", "public static partial class"), "More.cs": "using PalLang;\n\npublic static partial class Counter\n{\n    [Requires(\"x < 100\")]\n    [Ensures(\"Result == x + 1\")]\n    public static int Inc(int x) => x + 1;\n}\n" }, expect: [/^MISSING {4}\[PulseBody\], which pal-csharp takes on trust {2}Counter\.cs:9 /m] },
    { name: "a [NonNull] spelled with a Unicode escape", files: { "A.cs": "using PalLang;\n\npublic static class A\n{\n    [Ensures(\"Result == xs.Length\")]\n    public static int Len([Non\\u004eull] int[] xs) => xs.Length;\n}\n" }, expect: [/^MISSING {4}\[NonNull\], which pal-csharp takes on trust {2}A\.cs:6 /m] },
    { name: "two [IncludePulse]s under one TRUSTED comment", files: { "A.cs": "using PalLang;\n\n// TRUSTED: two helper modules, one reason\n[assembly: IncludePulse(\"Two_a\", \"module Two_a\\nlet a : int = 1\")]\n[assembly: IncludePulse(\"Two_b\", \"module Two_b\\nlet b : int = 2\")]\n\npublic static class A\n{\n    [Requires(\"x < 100\")]\n    [Ensures(\"Result == x + 1\")]\n    public static int Next(int x) => x + 1;\n}\n" }, expect: [/^justified {2}\[IncludePulse\], which pal-csharp takes on trust {2}A\.cs:4 /m, /^MISSING {4}\[IncludePulse\], which pal-csharp takes on trust {2}A\.cs:5 {2}\(2 assumptions share the comments above it/m] },
    { name: "Pal.InlinePulse in a contract's string, without a TRUSTED comment", files: { "A.cs": "using PalLang;\n\npublic static class A\n{\n    [Ensures(\"Pal.InlinePulse(\\\"True\\\")\")]\n    public static int Same(int x) => x;\n}\n" }, expect: [/^MISSING {4}Pal\.InlinePulse, raw Pulse pal-csharp takes as written {2}A\.cs:5 /m] },
    { name: "the names of markers in ordinary strings", passes: true, files: { "A.cs": "using PalLang;\n\npublic static class A\n{\n    public static string Msg1() => \"[PulseBody] [NonNull] [Admit]\";\n    public static string Msg2() => @\"verbatim [NonNull] \"\"[PulseBody]\"\"\";\n    public static string Msg4() => \"docs mention InlinePulse(x) here\";\n}\n" }, expect: [/^trust account: justified$/m] },
    { name: "an [Admit] with a TRUSTED comment", files: { "A.cs": "using PalLang;\n\npublic static class A\n{\n    // TRUSTED: trying to justify admit\n    [Admit]\n    [Ensures(\"Result == 0\")]\n    public static int Lie() => 999;\n}\n" }, expect: [/^ASSUMPTION PALCS0900 A\.cs:8 /m, /^STRAY {6}A\.cs:5 /m] },
    { name: "a Pal.Assume", files: { "A.cs": "using PalLang;\n\npublic static class A\n{\n    [Ensures(\"Result == 7\")]\n    public static int F(int x)\n    {\n        Pal.Assume(false);\n        return x;\n    }\n}\n" }, expect: [/^ASSUMPTION PALCS0902 A\.cs:8 /m] },
];

test("real palcs and F*: prove ends with the trust gate, which finds pal-csharp's trusted attributes as the compiler binds them in palcs's own compilation and InlinePulse in palcs's IR, and fails each of the review's probes for its own reason", { skip: realPalcs, timeout: 1_800_000 }, async t => {
    useInstalledTools(t);
    const root = temporary("pdd-kit-real-palcs-gate-");
    t.after(() => rm(root, { recursive: true, force: true }));
    const env = { ...process.env, PATH: `${pddKitShim()}:${process.env.PATH ?? ""}` };
    for (const [index, probe] of csProbes.entries()) {
        const project = join(root, String(index));
        await mkdir(project, { recursive: true });
        // Each probe is a project of its own, whose Release build is what ships; "CHECKED" is one that checks overflow.
        const files = { "Unit.csproj": "", ...probe.files };
        for (const [path, text] of Object.entries(files)) await writeFile(join(project, path), path === "Unit.csproj" ? probeProject(process.env.PDD_KIT_PALCS_HOME!, text === "CHECKED") : text);
        await writeTrustGate(join(project, ".github", "pdd-kit"), "pulse-csharp");
        const command = csharp.commands.prove({ name: "Unit", language: "csharp", source: Object.keys(probe.files)[0]!, files: Object.keys(probe.files).filter(file => file.endsWith(".cs")) });
        const result = await execFileAsync(command.argv[0]!, command.argv.slice(1), { cwd: project, env, maxBuffer: 1 << 26 }).then(ran => ({ code: 0, out: `${ran.stdout}${ran.stderr}` }), (error: { code: number; stdout: string; stderr: string }) => ({ code: error.code, out: `${error.stdout}${error.stderr}` }));
        const account = result.out.split("\n").filter(line => !line.startsWith("{")).join("\n");
        assert.equal(result.code, probe.passes ? 0 : 1, `${probe.name}:\n${account}`);
        for (const expected of probe.expect) assert.match(account, expected, probe.name);
    }
});

test("real palcs: only calls erased by both palcs and Release omit their arguments, without skipping binding, token or member checks", { skip: realPalcs, timeout: 600_000 }, async t => {
    useInstalledTools(t);
    const root = temporary("pdd-kit-real-palcs-conditional-");
    const home = process.env.PDD_KIT_PALCS_HOME!;
    const file = join(root, "Calls.cs");
    await writeFile(join(root, "Unit.csproj"), probeProject(home, false));
    await writeFile(file, `#define KEEP
using System;
using System.Diagnostics;
using PalLang;
#if PAL
using Value = First;
#else
using Value = Second;
#endif
static class First { public static int Get() => 1; }
static class Second { public static int Get() => 2; }
static class Calls
{
    [Spec] static int Measure(int x) => x;
    [Lemma, Conditional("PAL")] static void Observe(int x, Func<int, int> f) { }
    [Conditional("OBSERVE"), Conditional("KEEP")] static void Observe(int x) { }
    [Conditional("PAL")] static void Record(int x) { }
    static void Omitted(int n) => Observe(Math.Abs(Measure(n)), i => Measure(Pal.Old(i)));
    static void DebugOnly(int n) => Debug.Assert(Measure(Pal.Old(n)) == n);
    static void ProofOnly(int n) => Record(n);
    static void Kept(int n) => Observe(Measure(n));
    static int Direct(int n) => Pal.Old(n);
    static void Rebound() => Observe(Value.Get(), i => i);
    static void Changed() => Observe(
#if PAL
        1,
#else
        2,
#endif
        i => i);
    static void UserCode() => Helper.Trace();
    [Conditional("OBSERVE")] static void ChangedBody()
    {
#if PAL
        Record(0);
#endif
    }
#if PAL
    [Conditional("OBSERVE")] static void Missing() { }
#endif
}
namespace PalLang
{
    static class Helper { [Conditional("OBSERVE")] public static void Trace() { } }
}
`);
    const debug = join(root, "Debug.cs");
    await writeFile(debug, `#define DEBUG
using System.Diagnostics;
static class Diagnostics
{
    static void Check(bool b) => Debug.Assert(b);
    static void Fail() => Debug.Fail("failed");
}
`);
    const files = [file, debug];
    const build = await releaseBuild(files, root);
    assert.ok(typeof build !== "string", String(build));
    const markers = await boundMarkers(home, files, root, build);
    assert.ok(Array.isArray(markers), String(markers));
    assert.deepEqual(markers.filter(marker => marker.kind === "error"), []);
    const drift = markers.filter(marker => marker.kind === "drift");
    assert.deepEqual(drift.map(marker => marker.name), [
        "Calls.ProofOnly(int)", "Calls.Kept(int)", "Calls.Direct(int)", "Calls.Rebound()", "Calls.Changed()",
        "Calls.UserCode()", "Calls.ChangedBody()", "Calls.Missing()", "Diagnostics.Check(bool)", "Diagnostics.Fail()",
    ], JSON.stringify(drift));
    assert.match(drift[0]!.message!, /Calls\.Record\(int\).*runs in palcs's compilation and not in the Release build/);
    assert.match(drift[1]!.message!, /Calls\.Measure\(int\), a \[Spec\], runs in the Release build/);
    assert.match(drift[2]!.message!, /Pal\.Old.*runs in the Release build/);
    assert.match(drift[3]!.message!, /First\.Get\(\).*Second\.Get\(\)/);
    assert.match(drift[4]!.message!, /palcs reads .*1.*Release build.*2/);
    assert.match(drift[5]!.message!, /PalLang\.Helper\.Trace\(\).*runs in palcs's compilation and not in the Release build/);
    assert.match(drift[6]!.message!, /palcs reads .*Record.*Release build/);
    assert.match(drift[7]!.message!, /Release build.*has no such member/);
    assert.match(drift[8]!.message!, /Debug\.Assert.*runs in the Release build/);
    assert.match(drift[9]!.message!, /Debug\.Fail.*runs in the Release build/);
});

// Each way of writing a [Lemma] without [Conditional("PAL")] that the source check before palcs refuses, and one it can't
// see at all (an alias the project file declares): the trust gate's own reading, the compiler's binding in the Release
// build, finds each.
const keptLemmas: { name: string; source: string; csproj?: string; prefix?: string }[] = [
    { name: "a no-break space before the member", source: "    [Lemma]\u00a0public static void B(int x) {}" },
    { name: "an em space before the member", source: "    [Lemma]\u2003public static void B(int x) {}" },
    { name: "a form feed before the member", source: "    [Lemma]\fpublic static void B(int x) {}" },
    { name: "an attribute after code on its line", source: "    static int F() => 1; [Lemma] public static void B(int x) {}" },
    { name: "a target", source: "    [method: Lemma] public static void B(int x) {}" },
    { name: "a qualified name", source: "    [global::PalLang.Lemma] public static void B(int x) {}" },
    { name: "a Unicode escape in the name", source: "    [Lem\\u006da] public static void B(int x) {}" },
    { name: "a member with no modifier", source: "    [Lemma] static void B(int x) {}" },
    { name: "a line break C# reads and awk doesn't", source: "    // a lemma\u2028[Lemma] public static void B(int x) {}" },
    { name: "a using alias", source: "    [L] public static void B(int x) {}", csproj: "" },
    { name: "a second [Conditional] on a symbol the build defines", source: "    [Lemma, Conditional(\"PAL\"), Conditional(\"TRACE\")] public static void B(int x) {}" },
    { name: "an #undef in its file of a symbol the build defines", prefix: "#undef TRACE\n", source: "    [Lemma, Conditional(\"TRACE\")] public static void B(int x) {}" },
    { name: "an alias the project file declares", source: "    [L] public static void B(int x) {}", csproj: "    <Using Include=\"PalLang.LemmaAttribute\" Alias=\"L\" />" },
    { name: "a [Conditional] of the right name whose constructor the compiler doesn't take for the conditional", source: "    [Lemma, Conditional(\"PAL\", 1)] public static void B(int x) {}\n}\n\nnamespace System.Diagnostics\n{\n    public sealed class ConditionalAttribute : System.Attribute { public ConditionalAttribute(string symbol, int n) {} }" },
];

test("real palcs: the trust gate finds a [Lemma] the Release build keeps, however its attribute is written, and none that carries [Conditional(\"PAL\")]", { skip: realPalcs, timeout: 1_800_000 }, async t => {
    const root = temporary("pdd-kit-real-palcs-kept-lemma-");
    t.after(() => rm(root, { recursive: true, force: true }));
    const home = process.env.PDD_KIT_PALCS_HOME!;
    const kept = "it is a [Lemma] that the Release build of Unit.csproj keeps: it has no [Conditional], or one names a symbol that build defines, so calls to it run there";
    const cases: { name: string; source: string; csproj?: string; prefix?: string }[] = [...keptLemmas, { name: "a lemma with its conditional", source: "    [Lemma, Conditional(\"PAL\")] public static void B(int x) {}" }];
    for (const [index, kase] of cases.entries()) {
        const project = join(root, String(index));
        await mkdir(project, { recursive: true });
        const usings = kase.csproj === "" ? "using L = PalLang.LemmaAttribute;\n" : "";
        const source = `${kase.prefix ?? ""}${usings}using System.Diagnostics;\nusing PalLang;\n\npublic static class A\n{\n${kase.source}\n}\n`;
        await writeFile(join(project, "A.cs"), source);
        const csproj = probeProject(home, false).replace("  </ItemGroup>", `${kase.csproj ? `${kase.csproj}\n` : ""}  </ItemGroup>`);
        await writeFile(join(project, "Unit.csproj"), csproj);
        const build = await releaseBuild([join(project, "A.cs")], project, "Unit.csproj");
        assert.ok(typeof build !== "string", String(build));
        const markers = await boundMarkers(home, [join(project, "A.cs")], project, build);
        assert.ok(Array.isArray(markers), String(markers));
        const found = markers.filter(marker => marker.kind === "drift" && marker.message === kept).map(marker => marker.name);
        assert.deepEqual(found, index < keptLemmas.length ? ["A.B(int)"] : [], `${kase.name}:\n${markers.map(marker => JSON.stringify(marker)).join("\n")}`);
    }
});

test("real palcs: the trust gate fails on a [Lemma] on a local function or a lambda, which it reads only on a member", { skip: realPalcs, timeout: 1_800_000 }, async t => {
    const root = temporary("pdd-kit-real-palcs-local-lemma-");
    t.after(() => rm(root, { recursive: true, force: true }));
    const home = process.env.PDD_KIT_PALCS_HOME!;
    const refused = "it is a [Lemma] on a local function or a lambda, which the gate reads only on a member; make it a member with [Conditional(\"PAL\")]";
    const bodies = [
        "    public static void M()\n    {\n        [Lemma, Conditional(\"PAL\")] static void B(int x) {}\n        B(1);\n    }",
        "    public static System.Action<int> F = [Lemma] (int x) => {};",
    ];
    for (const [index, body] of bodies.entries()) {
        const project = join(root, String(index));
        await mkdir(project, { recursive: true });
        await writeFile(join(project, "A.cs"), `using System.Diagnostics;\nusing PalLang;\n\npublic static class A\n{\n${body}\n}\n`);
        await writeFile(join(project, "Unit.csproj"), probeProject(home, false));
        const build = await releaseBuild([join(project, "A.cs")], project, "Unit.csproj");
        assert.ok(typeof build !== "string", String(build));
        const markers = await boundMarkers(home, [join(project, "A.cs")], project, build);
        assert.ok(Array.isArray(markers), String(markers));
        assert.equal(markers.filter(marker => marker.kind === "drift" && marker.message === refused).length, 1, `${body}:\n${markers.map(marker => JSON.stringify(marker)).join("\n")}`);
    }
});

test("the build check reads each .csproj between a unit and its project, in a folder whose name starts with `..` too, and none outside the project, through `..` or a link", async () => {
    const scratch = temporary("pdd-kit-csproj-");
    try {
        const project = join(scratch, "project");
        await mkdir(join(project, "..cache"), { recursive: true });
        await writeFile(join(project, "..cache", "App.csproj"), "<Project />\n");
        await writeFile(join(project, "..cache", "a.cs"), "class A {}\n");
        await mkdir(join(scratch, "x"));
        await writeFile(join(scratch, "x", "Out.csproj"), "<Project />\n");
        await writeFile(join(scratch, "x", "b.cs"), "class B {}\n");
        const read = await palDefinedIn(project, [join(project, "..cache", "a.cs")], signal());
        assert.deepEqual(read.map(line => line.slice(0, line.indexOf(" ("))), [join("..cache", "App.csproj"), join("..cache", "App.csproj"), join("..cache", "App.csproj")], read.join("\n"));
        assert.match(read[0]!, / \(\.NET SDK [^)]+\): the SDK its own global\.json selects/, "the SDK the project selects is named first");
        assert.deepEqual(await palDefinedIn(project, [join(scratch, "x", "b.cs")], signal()), ["No .csproj around the unit."], "../x is outside the project");
        await symlink(join(scratch, "x"), join(project, "..out"), process.platform === "win32" ? "junction" : "dir");
        assert.deepEqual(await palDefinedIn(project, [join(project, "..out", "b.cs")], signal()), ["No .csproj around the unit."], "a link in the project that leads out of it");
        if (process.platform !== "win32") {
            // A .csproj outside that links back in would still have msbuild run in the folder outside.
            await writeFile(join(project, "Real.csproj"), "<Project />\n");
            await symlink(join(project, "Real.csproj"), join(scratch, "x", "Back.csproj"));
            await rm(join(scratch, "x", "Out.csproj"));
            const read = await palDefinedIn(project, [join(project, "..out", "b.cs")], signal());
            assert.ok(read.every(line => !line.startsWith(join("..out", "Back.csproj"))), read.join("\n"));
        }
    } finally { await rm(scratch, { recursive: true, force: true }); }
});

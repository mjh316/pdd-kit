import "./support/setup.ts";
import assert from "node:assert/strict";
import { execFile, execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs, { accessSync, chownSync, constants, existsSync, readdirSync, readFileSync, realpathSync, rmSync, statSync } from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { chmod, cp, link, mkdir, readdir, readFile, realpath, rm, symlink, writeFile } from "node:fs/promises";
import { delimiter, dirname, join, resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { promisify } from "node:util";

import { registry } from "../src/backends/registry.ts";
import { missingSkills, registryProblems } from "../src/backends/registry-rules.ts";
import { resolveBackend } from "../src/backends/resolve.ts";
import { runTool, toolUsage } from "../src/backends/tool-cli.ts";
import type { ProofBackend, Unit } from "../src/backends/types.ts";
import { verus as verusBackend, verusCheck, verusCiProve, verusProve, verusRelease } from "../src/backends/verus/index.ts";
import { useVerus, verusTool, rustTool } from "../src/backends/verus/bundle.ts";
import { verusRust } from "../src/backends/verus/release.ts";
import { tripleOf } from "../src/backends/verus/toolset-rules.ts";
import { zip, type ZipEntry } from "./support/zip.ts";
import { unitSource } from "../src/backends/layout.ts";
import { platformOf, ToolInstallStop } from "../src/backends/install.ts";
import { verusSupports } from "../src/backends/verus/support.ts";
import { fakeVerus } from "./support/fake-verus.ts";
import { programFile, shArgv } from "./support/stand-in.ts";
import { describeResults, jsonObjects } from "../src/backends/verus/tools.ts";
import { accountTarget, accountTargetProblem, boundedRun, buildConfigProblems, buildEnvironment, configEntries, cutShort, forgetBinary, judgeRefute, logDrift, missingVerus, refuteRuns, refuteTargets, spawnCommand, trustAccount, verusBundleName, type RunCommand } from "../src/backends/verus/account.ts";
import { readPrinterStops, readVerusDocuments, readVerusRun } from "../src/readers/verus-run.ts";
import { compareTrust, describeTrustItems, trustItems, type TrustItem } from "../src/backends/verus/trust.ts";
import { TrustLedger } from "../src/trust/ledger.ts";
import { asciiStandIns, fromStandIns, toStandIns } from "../src/backends/verus/ascii.ts";
import { friendlyName, parseVir, printNode, readImplNames, readVirLog, readVirPath, VirLogError, type VirPathText } from "../src/backends/verus/vir.ts";
import { ownTargetDir } from "./support/cargo-target.ts";
import { packageId, verusLog, verusRunOutput } from "./support/verus-run.ts";
import { personal, setVariables, temporary, withVariables } from "./support/hermetic.ts";
import { shellQuote } from "../src/workflows/lib/processes.ts";
import { offlineWithNoTools, verifierCurl } from "./support/offline-tools.ts";
import { skillsRoot } from "./support/repo.ts";
import { otherSpellings } from "./support/spellings.ts";
import { pathFrom } from "../src/workflows/lib/repository-paths.ts";

/** A Verus run's output as a refuted test's run holds it once the ledger has its unread records: whole when it has none. */
const whole = (text: string) => {
    const { unread, ...rest } = readVerusRun(text);
    return { ...rest, complete: unread.length === 0 };
};

const fixtures = fileURLToPath(new URL("./fixtures/verus-backend/", import.meta.url));
const repository = fileURLToPath(new URL("..", import.meta.url));
/** The folder this machine's Verus bundle unpacks to, such as `verus-x86-linux`. */
const here = `verus-${verusBundleName()}`;

const signal = () => new AbortController().signal;
// The account's PATH checks below build their layouts from POSIX programs and links on this host, and model Windows' own
// lookups on them (see the invariant test), so they run where those exist.
const posixLayouts = { skip: process.platform === "win32" ? "the layouts are POSIX programs, modes and links" : false };
const stub = "verified/verus/spec/increment.rs";

const verus: ProofBackend = verusBackend;

const rustUnit = (overrides: Partial<Unit> = {}): Unit => ({
    name: "Increment", language: "rust", source: `${stub}::increment`, files: [stub], ...overrides,
});

/** A copy of the fixture project in a temporary directory, its manifest pinned to `commit`. */
async function project(commit: string = verusRelease.commit): Promise<string> {
    const dir = temporary("pdd-kit-verus-backend-");
    await cp(join(fixtures, "project"), dir, { recursive: true });
    const manifest = join(dir, "verified/verus/Cargo.toml");
    await writeFile(manifest, (await readFile(manifest, "utf8")).replace("VSTD_REVISION", commit));
    return dir;
}

test("Verus is registered, the default for Rust, and verifies it in place; a language no backend claims stays a trusted boundary", async t => {
    await fakeVerus(t);
    assert.deepEqual(registry.map(backend => backend.id), ["verus", "lemmascript", "pulse-c", "pulse-csharp", "gobra", "fstar-fsharp", "tla"]);
    assert.deepEqual(registryProblems(registry), []);
    assert.deepEqual(await missingSkills(registry, skillsRoot), []);
    assert.deepEqual(verus.languages, ["rust"]);
    const dir = await project();
    try {
        const unit = rustUnit({ source: `${join(dir, stub)}::increment`, files: [join(dir, stub)] });
        const resolved = await resolveBackend(unit, {}, undefined, signal());
        assert.deepEqual({ backend: resolved.backend, relation: "relation" in resolved && resolved.relation }, { backend: "verus", relation: "in-place" });
    } finally { await rm(dir, { recursive: true, force: true }); }
    for (const language of ["python", "klingon"]) {
        const resolved = await resolveBackend(rustUnit({ language }), {}, undefined, signal());
        assert.equal(resolved.backend, null, language);
    }
});

test("Verus's check exits 125 when cargo or rustc refuses the crate and no verification result counts an error, and as cargo does otherwise", { skip: process.platform === "win32" ? "the check is an sh script, run here by the system's sh" : false }, async () => {
    const dir = temporary("pdd-kit-verus-check-");
    try {
        await mkdir(join(dir, "bin"));
        // A cargo that prints what the case's file says and exits with its status, as `cargo verus verify` would.
        await writeFile(join(dir, "bin", "cargo"), "#!/bin/sh\ncat \"$CASE.out\"\nexit \"$(cat \"$CASE.exit\")\"\n", { mode: 0o755 });
        const check = async (out: string, exit: number) => {
            await writeFile(join(dir, "case.out"), out);
            await writeFile(join(dir, "case.exit"), `${exit}\n`);
            const ran = spawnSync(verusCheck.argv[0]!, verusCheck.argv.slice(1), { cwd: dir, encoding: "utf8", env: { ...process.env, CASE: join(dir, "case"), PATH: `${join(dir, "bin")}${delimiter}/usr/bin${delimiter}/bin` } });
            return { status: ran.status, out: ran.stdout };
        };
        assert.deepEqual(await check("verification results:: 2 verified, 0 errors\n", 0), { status: 0, out: "verification results:: 2 verified, 0 errors\n" });
        assert.equal((await check("error: postcondition not satisfied\nverification results:: 1 verified, 1 errors\n", 1)).status, 1, "Verus judged the contract and it failed");
        const refused = await check("error[E0277]: cannot add `bool` to `u8`\nerror: aborting due to 1 previous error\n", 1);
        assert.deepEqual(refused, { status: 125, out: "error[E0277]: cannot add `bool` to `u8`\nerror: aborting due to 1 previous error\n" }, "rustc refused the code, so no contract was checked, and its output is still printed");
        // In a fresh target folder, as each of mutate's copies has, Verus verifies vstd first and prints its result.
        const afterVstd = "verification results:: 2357 verified, 0 errors\n    Checking decrement v0.1.0\nerror: expected an expression\nerror: could not compile `decrement` (lib test) due to 1 previous error\n";
        assert.equal((await check(afterVstd, 101)).status, 125, "a dependency's clean result is no contract of the crate judged");
        assert.equal((await check("verification results:: 2357 verified, 0 errors\nverification results:: 0 verified, 12 errors\n", 101)).status, 101, "a result with errors is");
        assert.equal((await check("", 127)).status, 127, "a program that can't run is no refusal of the code");
        assert.equal((await check("", 134)).status, 134, "nor is a signal");
    } finally {
        await rm(dir, { recursive: true, force: true });
    }
});

// Verus's results name a crate, never a target: a run that also builds another target whose crate has the same name
// (the library, for a binary or an integration test; each binary, for an integration test) can't tell whose they are.
test("a refuted test's run in a target whose crate's name another target the run builds shares judges nothing", () => {
    const targets = refuteTargets({ name: "counter", targets: [
        { kind: ["bin"], name: "counter" }, { kind: ["lib"], name: "counter" }, { kind: ["bin"], name: "tool" },
        { kind: ["test"], name: "spots" }, { kind: ["test"], name: "tool" },
    ] });
    assert.deepEqual(targets.map(({ flags, shared }) => [flags.join(" "), shared]), [
        ["--lib --profile test", false], ["--bin counter --profile test", true], ["--bin tool --profile test", false],
        ["--test spots", false], ["--test tool", true],
    ]);
    // The workspace as the system names "/x", since a run's places are read from it: on Windows, on the current drive.
    const at = { packageId: packageId("counter"), target: { name: "counter", kind: ["bin"] }, crate: "counter", workspace: resolve("/x"), shared: true };
    const items = [{ name: "rejects", fn: "earlier", start: { line: 1, column: 1 }, end: { line: 5, column: 1 }, file: resolve("/x", "src", "main.rs") }];
    const read = whole(verusRunOutput({ crate: "counter", target: { name: "counter", kind: ["bin"] }, errors: [{ file: "src/main.rs", line: 3 }] }));
    assert.equal(judgeRefute({ read, truncated: false, exitCode: 1, functions: undefined }, { ...at, shared: false }, items).verdict, "rejected");
    assert.match(judgeRefute({ read, truncated: false, exitCode: 1, functions: undefined }, at, items).why, /also builds another target of the package whose crate is counter/);
});

// A run whose output the runner cut short wasn't read whole, as one holding a record that can't be read: another
// target's rejection doesn't make the test refuted.
test("a refuted test with a run whose output the runner cut short isn't refuted, even when another target rejects it", async () => {
    const entry = { id: packageId("counter"), name: "counter", targets: [{ kind: ["lib"], name: "counter" }, { kind: ["test"], name: "spots" }] };
    const workspace = resolve("/x");
    const items = [{ name: "t", fn: "later", start: { line: 1, column: 1 }, end: { line: 5, column: 1 }, file: resolve(workspace, "src", "lib.rs") }];
    // The library's run kept only a prefix the reader reads whole; the integration test's rejects the test inside it.
    const run: RunCommand = async argv => argv.includes("--lib")
        ? { exit_code: 1, stdout: verusRunOutput({ crate: "counter", errors: [{ file: "src/other.rs", line: 1 }] }), stderr: "", timed_out: false, stdout_truncated: true }
        : { exit_code: 1, stdout: verusRunOutput({ crate: "spots", package: "counter", target: { name: "spots", kind: ["test"] }, errors: [{ file: "src/lib.rs", line: 3 }] }), stderr: "", timed_out: false };
    const ledger = new TrustLedger();
    const ran = await refuteRuns(ledger, workspace, entry, items, run, workspace, path => pathFrom(workspace, path));
    assert.equal(ran.outcome, "unattributed", ran.lines.join("\n"));
    assert.deepEqual(ran.problems, []);
    assert.match(ran.lines.join("\n"), /^INCOMPLETE --lib --profile test run of t: the runner cut its output short, so it wasn't read whole$/m);
    assert.match(ran.lines.join("\n"), /^NOT REFUTED t: Verus rejects it inside the test, but the output of its --lib --profile test run couldn't be read whole/m);
    // The ledger holds the cut-short run, and no evidence for the test, whose obligation it counts.
    const verdict = ledger.verdict();
    assert.equal(verdict.justified, false);
    assert.match(verdict.lines.join("\n"), /refuted src\/lib\.rs::t/);
});

// A plain run's standard output holds Verus's documents and plain lines alone: a cargo record there, of any reason, isn't
// what the reader knows it to hold.
test("a plain Verus run's output read for its documents leaves each cargo record in it unread, a build-finished one too", () => {
    assert.deepEqual(readVerusDocuments('{"reason":"build-finished","success":true}\nverification results:: 1 verified, 0 errors\n'), { records: [], unread: ['a cargo record of reason "build-finished"'] });
});

// What the reader can't read is shown to a person, so each control character Verus or cargo wrote in it is written as \u{…}.
test("a Verus run's line, cargo record or compiler message it can't read is named with each C0 or C1 control as \\u{…}", () => {
    const message = JSON.stringify({ reason: "compiler-message", package_id: "p", target: { name: "p", kind: ["lib"] }, message: { level: "error", message: "a\u001b[2Jb\u009b31m", spans: [] } });
    const read = readVerusDocuments(["\u001b[2Jnot a record\u009b31m", JSON.stringify({ reason: "\u001b]0;x\u0007" }), message, ""].join("\n"));
    assert.deepEqual(read.unread, ['"\\u{1b}[2Jnot a record\\u{9b}31m"', 'a cargo record of reason "\\u{1b}]0;x\\u{7}"', "a cargo compiler-message, which a plain run never prints there: a\\u{1b}[2Jb\\u{9b}31m"]);
});

// The pinned Verus's VIR printer stops on an atom it can't print with its sise serializer's panic: the panic's line at
// sise 0.8.0's serializer.rs:146:9, then `invalid atom "<atom>"`, as a run on `pub fn café()` prints it.
test("the atoms Verus's VIR printer stopped on are read only from its serializer's panic, never from the words alone", () => {
    const panic = "thread 'rustc' (3843340) panicked at /home/runner/.cargo/registry/src/index.crates.io-1949cf8c6b5b557f/sise-0.8.0/src/serializer.rs:146:9:";
    assert.deepEqual(readPrinterStops(["   Compiling probe v0.1.0", panic, 'invalid atom "probe::café"', "note: run with `RUST_BACKTRACE=1`", ""].join("\n")), ["probe::café"]);
    assert.deepEqual(readPrinterStops(['error: invalid atom "probe::café"', 'invalid atom "probe::café"'].join("\n")), []);
    assert.deepEqual(readPrinterStops([panic.replace("serializer.rs:146:9", "parser.rs:147:9"), 'invalid atom "probe::café"'].join("\n")), []);
});

// A refuted test is compiled only in the targets whose crate holds its file, so a run elsewhere only finds it absent: each
// test runs first where its own root file is, and only goes on to the other targets when that run doesn't reject it.
test("a refuted test runs first in the target whose root file holds it, and in each other target in turn when that run doesn't reject it", async () => {
    const workspace = resolve("/x");
    const file = (path: string) => resolve(workspace, path);
    const entry = { id: packageId("counter"), name: "counter", targets: [
        { kind: ["lib"], name: "counter", src_path: file("src/lib.rs") },
        { kind: ["test"], name: "alpha", src_path: file("tests/alpha.rs") },
        { kind: ["test"], name: "beta", src_path: file("tests/beta.rs") },
    ] };
    const place = (name: string, path: string) => ({ name, fn: name, start: { line: 1, column: 1 }, end: { line: 5, column: 1 }, file: file(path) });
    // in_beta is rejected where it is, in beta. only_in_alpha sits in beta.rs but only alpha, which includes it, rejects it.
    const items = [place("in_beta", "tests/beta.rs"), place("only_in_alpha", "tests/beta.rs")];
    const rejects: Record<string, string> = { in_beta: "beta", only_in_alpha: "alpha" };
    const calls: string[] = [];
    const run: RunCommand = async argv => {
        if (argv[1] === "clean") return { exit_code: 0, stdout: "", stderr: "", timed_out: false };
        const name = /pdd_refute="(\w+)"/.exec(argv.join(" "))![1]!;
        const target = argv.includes("--lib") ? "counter" : argv[argv.indexOf("--test") + 1]!;
        calls.push(`${name} ${target}`);
        const kind = target === "counter" ? ["lib"] : ["test"];
        return rejects[name] === target
            ? { exit_code: 1, stdout: verusRunOutput({ crate: target, package: "counter", target: { name: target, kind }, errors: [{ file: "tests/beta.rs", line: 3 }] }), stderr: "", timed_out: false }
            : { exit_code: 1, stdout: verusRunOutput({ crate: target, package: "counter", target: { name: target, kind }, errors: [{ file: "src/lib.rs", line: 9 }] }), stderr: "", timed_out: false };
    };
    const ledger = new TrustLedger();
    const ran = await refuteRuns(ledger, workspace, entry, items, run, workspace, path => pathFrom(workspace, path));
    assert.deepEqual(calls, ["in_beta beta", "only_in_alpha beta", "only_in_alpha counter", "only_in_alpha alpha"]);
    assert.equal(ran.outcome, "refuted", ran.problems.join("\n"));
    assert.deepEqual(ran.lines, ["refuted    in_beta  (Verus rejects it, as it must)", "refuted    only_in_alpha  (Verus rejects it, as it must)"]);
    // Each refuted test is an obligation of tests/beta.rs, and Verus's rejection of it its evidence.
    assert.deepEqual(ledger.verdict(), { lines: ["trust account: justified"], justified: true });
});

// The runner keeps only so much of a run's output; what it cut short may have held anything, so it is no evidence.
test("a refuted test's run whose output the runner cut short judges nothing, whatever the part kept holds", () => {
    const at = { packageId: packageId("counter"), target: { name: "counter", kind: ["lib"] }, crate: "counter", workspace: resolve("/x") };
    const items = [{ name: "rejects", fn: "earlier", start: { line: 1, column: 1 }, end: { line: 5, column: 1 }, file: resolve("/x", "src", "lib.rs") }];
    const read = whole(verusRunOutput({ crate: "counter", errors: [{ file: "src/lib.rs", line: 3 }] }));
    assert.equal(judgeRefute({ read, truncated: false, exitCode: 1, functions: undefined }, at, items).verdict, "rejected");
    assert.deepEqual(judgeRefute({ read, truncated: true, exitCode: 1, functions: undefined }, at, items), { verdict: "unattributed", why: "the runner cut its output short, so it can't be read whole" });
});

// The evidence-ablation suite for Verus's check step (refuteRuns, which mutate's check runs through refutedTests): a
// refuted test counts as refuted only on Verus's rejection inside it, and as verified only on Verus's clean results that
// list it with the VIR log telling which function it is. On a crate whose refuted test Verus rejects in its integration
// test, and on the same crate where Verus verifies it, each piece of that run's evidence is changed in turn: every variant
// must leave the test unattributed (or the run interrupted), name why, and leave the ledger exactly one problem short of
// justified, plus the line of any output it couldn't read whole.
test("Verus's check step, evidence ablation: each piece of the evidence a refuted test's run gives, changed in turn, leaves the test neither refuted nor verified, naming why", async () => {
    const workspace = resolve("/x");
    const file = (path: string) => resolve(workspace, path);
    const entry = { id: packageId("counter"), name: "counter", targets: [{ kind: ["lib"], name: "counter", src_path: file("src/lib.rs") }, { kind: ["test"], name: "spots", src_path: file("tests/spots.rs") }] };
    const items = [{ name: "t", fn: "t", start: { line: 1, column: 1 }, end: { line: 5, column: 1 }, file: file("tests/spots.rs") }];
    const spots = { crate: "spots", package: "counter", target: { name: "spots", kind: ["test"] } };
    /**
     * What one run gives: its exit status, its output, the VIR log it writes (none when undefined), and whether the runner
     * cut it short; and, when the run asked for a VIR log gives otherwise, what that run gave (`logged`).
     */
    type Given = { exit_code: number | null; stdout: string; log?: string; truncated?: true; logged?: Given };
    const ownLog = verusLog([{ path: "spots::t", file: "tests/spots.rs", line: 2 }]);
    const baselines: Record<"refuted" | "verified", Given> = {
        // Verus rejects the test inside it: an error at its line 3.
        refuted: { exit_code: 1, stdout: verusRunOutput({ ...spots, errors: [{ file: "tests/spots.rs", line: 3 }] }), log: ownLog },
        // Verus verifies the test: its results list it, and the log says it is the function at tests/spots.rs:2.
        verified: { exit_code: 0, stdout: verusRunOutput({ ...spots, functions: ["spots::t", "vstd::pervasive::runtime_assert"] }), log: ownLog },
    };
    /** The library's run, which doesn't compile the integration test: its log declares no function of it. */
    const library: Given = { exit_code: 0, stdout: verusRunOutput({ crate: "counter", functions: ["counter::other"] }), log: verusLog([{ path: "counter::other", file: "src/lib.rs", line: 1 }]) };
    const account = async (spotsRun: Given) => {
        const run: RunCommand = async argv => {
            if (argv[1] === "clean") return { exit_code: 0, stdout: "", stderr: "", timed_out: false };
            const logs = argv.includes("--log-dir") ? argv[argv.indexOf("--log-dir") + 1]! : undefined;
            const given = argv.includes("--lib") ? library : logs !== undefined ? spotsRun.logged ?? spotsRun : spotsRun;
            if (logs !== undefined && given.log !== undefined) await writeFile(join(logs, "crate.vir"), given.log);
            return { exit_code: given.exit_code, stdout: given.stdout, stderr: "", timed_out: false, ...given.truncated ? { stdout_truncated: true as const } : {} };
        };
        const ledger = new TrustLedger();
        const ran = await refuteRuns(ledger, workspace, entry, items, run, workspace, path => pathFrom(workspace, path));
        return { ...ran, verdict: ledger.verdict() };
    };
    for (const [baseline, given] of Object.entries(baselines)) {
        const whole = await account(given);
        assert.equal(whole.outcome, baseline, whole.lines.join("\n"));
    }
    /** One variant: a change to the integration test's run, the outcome it must give, why, and how many problems the ledger counts. */
    type Variant = { name: string; baseline: "refuted" | "verified"; change: (given: Given) => Given; why: RegExp; outcome?: "unattributed" | "interrupted"; problems?: number };
    const document = (stdout: string) => stdout.split("\n").findIndex(line => line.startsWith("{") && !line.includes("\"reason\"")) ;
    const withoutDocument = (stdout: string) => {
        const lines = stdout.split("\n");
        const at = document(stdout);
        const end = lines.findIndex((line, index) => index > at && line === "}");
        return [...lines.slice(0, at), ...lines.slice(end + 1)].join("\n");
    };
    const variants: Variant[] = [
        { name: "the run exiting 0 with its error", baseline: "refuted", change: given => ({ ...given, exit_code: 0 }), why: /the run exits 0 with 1 error\(s\)/ },
        { name: "the run exiting 1 with no error", baseline: "refuted", change: given => ({ ...given, stdout: verusRunOutput(spots) }), why: /the run exits 1 with no verification error/ },
        { name: "its error outside the test", baseline: "refuted", change: given => ({ ...given, stdout: verusRunOutput({ ...spots, errors: [{ file: "tests/spots.rs", line: 9 }] }) }), why: /1 verification error\(s\), none of them inside the refuted test/ },
        { name: "its error another package's", baseline: "refuted", change: given => ({ ...given, stdout: verusRunOutput({ ...spots, package: "other", errors: [{ file: "tests/spots.rs", line: 3 }] }) }), why: /none of them inside the refuted test/ },
        { name: "a line nothing reads in its output", baseline: "refuted", change: given => ({ ...given, stdout: `${given.stdout}a line nothing reads\n` }), why: /its output holds records that can't be read/, problems: 2 },
        { name: "its output cut short", baseline: "refuted", change: given => ({ ...given, truncated: true }), why: /the runner cut its output short/, problems: 2 },
        { name: "Verus's results taken away", baseline: "refuted", change: given => ({ ...given, stdout: withoutDocument(given.stdout) }), why: /Verus wrote no results for spots/ },
        { name: "Verus's results given twice", baseline: "refuted", change: given => ({ ...given, stdout: `${given.stdout}${given.stdout}` }), why: /Verus wrote 2 results for spots/ },
        { name: "a VIR error", baseline: "refuted", change: given => ({ ...given, stdout: verusRunOutput({ ...spots, vir: true, errors: [{ file: "tests/spots.rs", line: 3 }] }) }), why: /Verus stopped at a VIR error/ },
        // As the pinned Verus does when its VIR printer meets a name it can't print: the run with the log stops before it
        // verifies anything, and the account runs it again without the log. Here the first run's output also held a line
        // nothing reads, so the second run's rejection, whole, is no evidence.
        { name: "the first of two runs, the one asking for a VIR log, held a line nothing reads", baseline: "refuted", change: given => ({ ...given, logged: { exit_code: 101, stdout: `${verusRunOutput(spots)}a line nothing reads\n` } }), why: /^NOT REFUTED t: Verus rejects it inside the test, but the output of its --test spots run couldn't be read whole/m, problems: 2 },
        { name: "the run stopped by a signal", baseline: "refuted", change: given => ({ ...given, exit_code: null }), why: /the run was stopped by a signal/, outcome: "interrupted" },
        { name: "the run exiting 127", baseline: "refuted", change: given => ({ ...given, exit_code: 127 }), why: /the run exited 127, a program that couldn't run/, outcome: "interrupted" },
        { name: "its VIR log taken away", baseline: "verified", change: ({ log: _, ...given }) => given, why: /Verus wrote no VIR log that can be read/ },
        { name: "its VIR log declaring two functions of the test's name inside it", baseline: "verified", change: given => ({ ...given, log: verusLog([{ path: "spots::t", file: "tests/spots.rs", line: 2 }, { path: "spots::inner::t", file: "tests/spots.rs", line: 3 }]) }), why: /declares 2 functions of the test's name inside it/ },
        { name: "its results not listing the test", baseline: "verified", change: given => ({ ...given, stdout: verusRunOutput(spots) }), why: /Verus's results for spots don't list spots::t/ },
        { name: "the run exiting 0 with an error", baseline: "verified", change: given => ({ ...given, stdout: verusRunOutput({ ...spots, functions: ["spots::t"], errors: [{ file: "tests/spots.rs", line: 3 }] }) }), why: /the run exits 0 with 1 error\(s\)/ },
        { name: "a line nothing reads in its output", baseline: "verified", change: given => ({ ...given, stdout: `${given.stdout}a line nothing reads\n` }), why: /its output holds records that can't be read/, problems: 2 },
        { name: "its output cut short", baseline: "verified", change: given => ({ ...given, truncated: true }), why: /the runner cut its output short/, problems: 2 },
        { name: "Verus's results taken away", baseline: "verified", change: given => ({ ...given, stdout: withoutDocument(given.stdout) }), why: /Verus wrote no results for spots/ },
    ];
    /** Each variant that left the test refuted or verified, or whose line or count of problems wasn't the one it causes. */
    const held: string[] = [];
    // Each account here only reads what the stand-in runs give it, so the variants run on every system.
    for (const variant of variants) {
        const ran = await account(variant.change(baselines[variant.baseline]));
        const lines = ran.lines.join("\n");
        const counted = ran.verdict.lines.at(-1) === `trust account: ${variant.problems ?? 1} problem(s): read the lines above`;
        if (ran.outcome !== (variant.outcome ?? "unattributed") || !counted || !variant.why.test(lines)) held.push(`${variant.baseline}, ${variant.name}: ${ran.outcome}\n${lines}\n${ran.verdict.lines.join("\n")}`);
    }
    assert.deepEqual(held, []);
});

// A refuted test is compiled out (#[cfg(pdd_refute = "<name>")]), so the plain check never proves it: a contract weakened
// until the answer it rules out follows would pass. The check's step runs each one alone, as prove's account does.
test("Verus's check step runs each refuted test alone in each test target, and counts it refuted only when Verus's error is inside it", { skip: process.platform === "win32" ? "the stand-in cargo is an sh script" : false }, async () => {
    const dir = await realpath(temporary("pdd-kit-verus-refutes-"));
    try {
        await mkdir(join(dir, "src"), { recursive: true });
        await mkdir(join(dir, "bin"));
        await mkdir(join(dir, "case"));
        await writeFile(join(dir, "Cargo.toml"), "[package]\nname = \"counter\"\n");
        const lib = [
            "#[cfg(pdd_refute = \"verifies\")]", "#[test]", "fn later() {", "    assert(false);", "}",
            "#[cfg(pdd_refute = \"rejects\")]", "#[test]", "fn earlier() {", "    assert(false);", "}",
            "// #[cfg(pdd_refute = \"commented_out\")]",
            "const S: &str = \"pdd_refute = \\\"in_a_string\\\"\";", "",
        ].join("\n");
        await writeFile(join(dir, "src", "lib.rs"), lib);
        // A cargo that logs its arguments, says the crate's metadata, and answers each refuted test's run with the case's
        // files: what it prints, its exit status, and the VIR log Verus writes in --log-dir, when the case has one.
        await writeFile(join(dir, "bin", "cargo"), [
            "#!/bin/sh",
            'printf \'%s\\n\' "$*" >> "$CASE/calls"',
            `if [ "$1" = metadata ]; then printf '%s\\n' ${shellQuote(JSON.stringify({ packages: [{ id: packageId("counter"), name: "counter", manifest_path: join(dir, "Cargo.toml"), targets: [{ kind: ["lib"], name: "counter" }, { kind: ["test"], name: "spots" }] }], workspace_root: dir }))}; exit 0; fi`,
            'n=""; t=lib; logs=""; last=""; for a; do case "$a" in pdd_refute=*) n="${a#pdd_refute=\\"}"; n="${n%\\"}";; --test) t=test;; esac; [ "$last" = --log-dir ] && logs="$a"; last="$a"; done',
            // As the pinned Verus does when its VIR printer meets a name it can't print: it stops before it verifies
            // anything, with the results it printed by then.
            'if [ -n "$logs" ] && [ -f "$CASE/$n.$t.panic" ]; then cat "$CASE/$n.$t.panic"; echo "invalid atom" >&2; exit 101; fi',
            'if [ -n "$logs" ]; then cp "$CASE/$n.$t.vir" "$logs/crate.vir" 2>/dev/null || cp "$CASE/$n.vir" "$logs/crate.vir" 2>/dev/null; fi',
            'cat "$CASE/$n.$t.out" 2>/dev/null || cat "$CASE/$n.out" 2>/dev/null; exit "$(cat "$CASE/$n.$t.exit" 2>/dev/null || cat "$CASE/$n.exit" 2>/dev/null || echo 0)"',
            "",
        ].join("\n"), { mode: 0o755 });
        const answer = async (name: string, out: string, exit: number | "signal", target = "", vir?: string | { panics: string }) => {
            await writeFile(join(dir, "case", `${name}${target}.out`), out);
            await writeFile(join(dir, "case", `${name}${target}.exit`), exit === "signal" ? "137\n" : `${exit}\n`);
            await (typeof vir === "string" ? writeFile(join(dir, "case", `${name}${target}.vir`), vir) : rm(join(dir, "case", `${name}${target}.vir`), { force: true }));
            const panic = join(dir, "case", `${name}${target === "" ? ".lib" : target}.panic`);
            await (typeof vir === "object" ? writeFile(panic, vir.panics) : rm(panic, { force: true }));
        };
        const step = verus.commands.checkStep!(rustUnit({ source: "src/lib.rs::earlier", files: ["src/lib.rs"] }), dir)!;
        const check = async () => {
            await rm(join(dir, "case", "calls"), { force: true });
            const ran = await step.run(dir, { PATH: `${join(dir, "bin")}${delimiter}/usr/bin${delimiter}/bin`, CASE: join(dir, "case") }, AbortSignal.timeout(60_000));
            const calls = await readFile(join(dir, "case", "calls"), "utf8").then(text => text.trim().split("\n"), () => []);
            return { ...ran, calls: calls.filter(line => line.includes("pdd_refute")).map(line => line.replace(/^.*-p counter /, "").replace(/ --message-format=json -- --cfg /, " ").replace(/ --output-json --log vir --log-dir \S+$/, "")) };
        };
        const inside = (line: number, file = "src/lib.rs") => verusRunOutput({ crate: "counter", errors: [{ file, line, column: 5, endColumn: 18 }] });
        // A clean run's results hold each function the target compiles, the refuted tests among them, and its VIR log
        // declares each where it is written.
        const clean = verusRunOutput({ crate: "counter", functions: ["counter::earlier", "counter::later", "vstd::pervasive::runtime_assert"] });
        const cleanLog = verusLog([{ path: "counter::later", file: "src/lib.rs", line: 3 }, { path: "counter::earlier", file: "src/lib.rs", line: 8 }]);
        // The first refuted test is rejected inside it; the second verifies, so the contract allows its answer.
        await answer("rejects", inside(9), 1);
        await answer("verifies", clean, 0, "", cleanLog);
        const notRefuted = await check();
        assert.equal(notRefuted.exitCode, 1, notRefuted.output);
        assert.deepEqual(notRefuted.calls, [
            "--lib --profile test pdd_refute=\"rejects\"",
            "--lib --profile test pdd_refute=\"verifies\"", "--test spots pdd_refute=\"verifies\"",
        ], "each name the code holds, once, sorted, in each target until one rejects it, and never one in a comment or a string");
        assert.match(notRefuted.output, /^refuted {4}rejects {2}\(Verus rejects it, as it must\)$/m);
        assert.match(notRefuted.output, /^NOT REFUTED verifies: with --cfg pdd_refute="verifies" Verus rejects it inside the test in no test target \(--lib --profile test: Verus verifies it; --test spots: Verus wrote no results for spots\)/m, "a verification anywhere outweighs a run that can't tell");
        await answer("verifies", inside(4), 1);
        const refuted = await check();
        assert.equal(refuted.exitCode, 0, refuted.output);
        assert.match(refuted.output, /^refuted {4}verifies /m);
        // What can't be told to be the test's own failure is no refutation, and the step can't judge it (125).
        const unattributed = async (out: string, exit: number | "signal", why: RegExp) => {
            await answer("verifies", out, exit);
            const ran = await check();
            assert.equal(ran.exitCode, exit === "signal" ? null : 125, ran.output);
            if (exit !== "signal") assert.match(ran.output, why);
        };
        await unattributed(inside(9), 1, /none of them inside the refuted test/);
        await unattributed(inside(4, "elsewhere/src/lib.rs"), 1, /none of them inside the refuted test/);
        await unattributed(inside(4), 0, /the run exits 0 with 1 error/);
        await unattributed(verusRunOutput({ crate: "counter", errors: [{ file: "src/lib.rs", line: 4 }], vir: true }), 1, /Verus stopped at a VIR error/);
        await unattributed(verusRunOutput({ crate: "other", errors: [{ file: "src/lib.rs", line: 4 }] }), 1, /Verus wrote no results for counter/);
        await unattributed(verusRunOutput({ crate: "counter", target: { name: "spots", kind: ["test"] }, errors: [{ file: "src/lib.rs", line: 4 }] }), 1, /none of them inside the refuted test/);
        await unattributed(verusRunOutput({ crate: "counter", package: "other", errors: [{ file: "src/lib.rs", line: 4 }] }), 1, /none of them inside the refuted test/);
        await unattributed(`${inside(4)}error: aborting\n`, 1, /its output holds records that can't be read, each shown as UNREAD/);
        // Each record a run holds that can't be read is a line of its own.
        assert.match((await check()).output, /^UNREAD {5}--lib --profile test run of verifies: "error: aborting"$/m);
        await unattributed("", 101, /Verus wrote no results for counter/);
        // A span that starts inside the test and runs past its end isn't inside it.
        await unattributed(verusRunOutput({ crate: "counter", errors: [{ file: "src/lib.rs", line: 5, column: 1, endColumn: 9 }] }), 1, /none of them inside the refuted test/);
        // A run a signal ended, or one that couldn't run, ends the step as it ended.
        await answer("verifies", inside(4), 137);
        assert.equal((await check()).exitCode, null);
        // In the integration test target, it counts too, when the lib target's run couldn't tell.
        await answer("verifies", inside(9), 1);
        await answer("verifies", verusRunOutput({ crate: "spots", package: "counter", target: { name: "spots", kind: ["test"] }, errors: [{ file: "src/lib.rs", line: 4 }] }), 1, ".test");
        assert.equal((await check()).exitCode, 0);
        // A run whose output couldn't be read whole leaves the test unrefuted, even when another target rejects it, as the
        // account's UNREAD lines fail it: the step exits 125, never 0.
        await answer("verifies", `${inside(9)}error: aborting\n`, 1);
        const partly = await check();
        assert.equal(partly.exitCode, 125, partly.output);
        assert.match(partly.output, /^NOT REFUTED verifies: Verus rejects it inside the test, but the output of its --lib --profile test run couldn't be read whole/m);
        await answer("verifies", inside(9), 1);
        // A refuted test only the integration test target compiles, its function named in Unicode: the library's clean
        // run doesn't declare it, so it says nothing of it, and the test target's run decides.
        await mkdir(join(dir, "tests"));
        await writeFile(join(dir, "tests", "spots.rs"), ["#[cfg(pdd_refute = \"in_spots\")]", "#[test]", "fn vérifier() {", "    assert(false);", "}", ""].join("\n"));
        const spots = (options: Omit<Parameters<typeof verusRunOutput>[0], "crate">) => verusRunOutput({ crate: "spots", package: "counter", target: { name: "spots", kind: ["test"] }, ...options });
        await answer("in_spots", clean, 0, "", cleanLog);
        await answer("in_spots", spots({ errors: [{ file: "src/lib.rs", line: 4 }] }), 1, ".test");
        const leftOut = await check();
        assert.equal(leftOut.exitCode, 125, leftOut.output);
        assert.match(leftOut.output, /^NOT REFUTED in_spots: [^\n]*--lib --profile test: Verus's VIR log for counter declares no function of the test, so this target doesn't compile it; --test spots: 1 verification error\(s\), none of them inside the refuted test/m);
        const own = verusLog([{ path: "spots::vérifier", file: "tests/spots.rs", line: 3 }]);
        await answer("in_spots", spots({ functions: ["spots::vérifier"] }), 0, ".test", own);
        assert.equal((await check()).exitCode, 1, "the test target declares it, and Verus verifies it there");
        // A clean run is the test verified only by the test's own function, declared inside it: a function of its name
        // elsewhere in the target is no evidence, and neither is a run whose VIR log was cut short, or results that don't list it.
        const elsewhere = async (out: string, vir: string | { panics: string } | undefined, why: RegExp) => {
            await answer("in_spots", out, 0, ".test", vir);
            const ran = await check();
            assert.equal(ran.exitCode, 125, ran.output);
            assert.match(ran.output, why);
        };
        await elsewhere(spots({ functions: ["spots::other::vérifier"] }), verusLog([{ path: "spots::t%other::vérifier", file: "tests/spots.rs", line: 20 }]), /--test spots: Verus's VIR log for spots declares no function of the test/);
        await elsewhere(spots({ functions: ["spots::vérifier"] }), own.slice(0, 40), /--test spots: Verus wrote no VIR log that can be read/);
        await elsewhere(spots({ functions: ["spots::other"] }), own, /--test spots: Verus's results for spots don't list spots::vérifier/);
        await elsewhere(spots({}), verusLog([]), /--test spots: Verus's VIR log for spots declares no function of the test/);
        // When the pinned Verus stops with no results because it can't write the VIR log, the run goes once more without
        // it: an error inside the test still rejects it, and a clean run can't be told to be the test's.
        // What the pinned Verus prints before it stops: results for the crate with nothing verified and no error counted.
        const stopped = { panics: spots({ verified: 0, functions: ["spots::vérifier"] }) };
        await answer("in_spots", spots({ errors: [{ file: "tests/spots.rs", line: 4, column: 5, endColumn: 18 }] }), 1, ".test", stopped);
        const rerun = await check();
        assert.equal(rerun.exitCode, 0, rerun.output);
        assert.deepEqual(rerun.calls.filter(line => line.startsWith("--test spots pdd_refute=\"in_spots\"")), ["--test spots pdd_refute=\"in_spots\"", "--test spots pdd_refute=\"in_spots\" --output-json"], "with the log, then once more without it");
        // A logged attempt whose output couldn't be read whole, then a rerun Verus rejects the test in: still not refuted.
        await answer("in_spots", spots({ errors: [{ file: "tests/spots.rs", line: 4, column: 5, endColumn: 18 }] }), 1, ".test", { panics: `${stopped.panics}not a record\n` });
        const recovered = await check();
        assert.equal(recovered.exitCode, 125, recovered.output);
        assert.match(recovered.output, /^UNREAD {5}--test spots run of in_spots: "not a record"$/m);
        assert.match(recovered.output, /^NOT REFUTED in_spots: Verus rejects it inside the test, but the output of its --test spots run couldn't be read whole/m);
        await elsewhere(spots({ functions: ["spots::vérifier"] }), stopped, /--test spots: the pinned Verus stops with no results when asked for a VIR log of this run \(its log can't print some names, such as a non-ASCII identifier\)/);
        await rm(join(dir, "tests"), { recursive: true });
        // A name on two refuted tests enables both at once, so Verus's error can't be told to be either's: refused, and
        // never run.
        await writeFile(join(dir, "src", "again.rs"), "#[cfg(pdd_refute = \"rejects\")]\n#[test]\nfn again() {}\n");
        const twice = await check();
        assert.equal(twice.exitCode, 125, twice.output);
        assert.match(twice.output, /^REFUTE NAME "rejects" names 2 refuted tests \(src\/(?:again|lib)\.rs line 1, src\/(?:again|lib)\.rs line 6\): give each its own name/m);
        assert.ok(!twice.calls.some(line => line.includes("\"rejects\"")), twice.calls.join("\n"));
        await rm(join(dir, "src", "again.rs"));
        await rm(join(dir, "case", "verifies.test.out"));
        await rm(join(dir, "case", "verifies.test.exit"));
        // rustc reads a raw string and a comment between = and the string, and a raw identifier's cfg, so the step does too.
        await writeFile(join(dir, "src", "lib.rs"), [
            "#[cfg(pdd_refute = r\"raw_name\")]", "#[test]", "fn a() {}",
            "#[test]", "#[cfg(pdd_refute = /* why */ r#\"hashed\"#)]", "fn b() {}",
            "#[r#cfg(pdd_refute = \"raw_cfg\")]", "#[test]", "fn c() { let pdd_refute = true; }", "",
        ].join("\n"));
        for (const [name, line] of [["raw_name", 3], ["hashed", 6], ["raw_cfg", 9]] as const) await answer(name, verusRunOutput({ crate: "counter", errors: [{ file: "src/lib.rs", line, column: 8, endColumn: 9 }] }), 1);
        const forms = await check();
        assert.equal(forms.exitCode, 0, forms.output);
        assert.deepEqual(forms.calls, ["hashed", "raw_cfg", "raw_name"].map(name => `--lib --profile test pdd_refute="${name}"`));
        // Every other spelling of one is refused, never left out, and no refuted test runs.
        await writeFile(join(dir, "src", "forms.rs"), [
            "#[cfg(all(test, pdd_refute = \"in_all\"))]", "#[test]", "fn d() {}",
            "#[cfg(pdd_refute = \"not_a_test\")]", "fn e() {}",
            "#[cfg_attr(pdd_refute = \"in_cfg_attr\", allow(dead_code))]", "fn f() {}",
            "mod g { #![cfg(pdd_refute = \"inner\")] }",
            "fn h() -> bool { cfg!(pdd_refute = \"parens\") || cfg!{pdd_refute = \"braces\"} || cfg![pdd_refute = \"brackets\"] }",
            "#[cfg(pdd_refute = \"\")]", "#[test]", "fn i() {}",
            "#[cfg(pdd_refute = \"a\\x62\")]", "#[test]", "fn j() {}", "",
        ].join("\n"));
        const unread = await check();
        assert.deepEqual([unread.exitCode, unread.calls], [1, []]);
        for (const value of ["in_all", "not_a_test", "in_cfg_attr", "inner", "parens", "braces", "brackets"]) assert.match(unread.output, new RegExp(`^REFUTE FORM src/forms\\.rs line \\d+: pdd_refute = "${value}" `, "m"), unread.output);
        assert.match(unread.output, /^REFUTE NAME "": /m);
        assert.match(unread.output, /^REFUTE NAME "\\"a\\\\x62\\"": /m);
        await rm(join(dir, "src", "forms.rs"));
        // A .rs link, or a folder the step can't list, stops it: neither is taken for a crate with no refuted test.
        await symlink(join(dir, "src", "lib.rs"), join(dir, "src", "alias.rs"));
        const linked = await check();
        assert.deepEqual([linked.exitCode, linked.calls], [1, []]);
        assert.match(linked.output, /^UNREAD {5}src\/alias\.rs: it is a link, which the check doesn't follow/m);
        await rm(join(dir, "src", "alias.rs"));
        if (process.getuid?.() !== 0) {
            await mkdir(join(dir, "src", "locked"));
            await chmod(join(dir, "src", "locked"), 0o000);
            try {
                const locked = await check();
                assert.deepEqual([locked.exitCode, locked.calls], [1, []]);
                assert.match(locked.output, /^UNREAD {5}src\/locked: the folder can't be listed/m);
            } finally { await chmod(join(dir, "src", "locked"), 0o755); }
            await rm(join(dir, "src", "locked"), { recursive: true });
        }
        // A crate with no refuted test passes the step at once, and its check line is the plain one.
        await writeFile(join(dir, "src", "lib.rs"), "fn plain() {}\n");
        const none = await check();
        assert.deepEqual([none.exitCode, none.calls], [0, []]);
        assert.deepEqual(verus.commands.check(rustUnit({ source: "src/lib.rs::plain", files: ["src/lib.rs"] }), dir), { ...verusCheck, cwd: "." });
    } finally {
        await rm(dir, { recursive: true, force: true });
    }
});

test("supports() asks the installed Verus about the unit's existing .rs files, with --no-verify, and refuses with Verus's own error and no fallback", async t => {
    const { log } = await fakeVerus(t);
    const project = join(fixtures, "project");
    const accepted = await verusSupports(rustUnit(), project, signal());
    assert.deepEqual(accepted, { ok: true, relation: { kind: "in-place", erasure: { argv: ["cargo", "build"], cwd: "verified/verus" } } });
    const asked = (await readFile(log, "utf8")).trim().split("\n").map(line => JSON.parse(line) as string[]);
    assert.equal(asked.length, 1);
    assert.deepEqual(asked[0]!.slice(0, 3), ["--crate-type=lib", "--no-verify", "--error-format=json"], "the crate becomes Verus's VIR, where Verus refuses what it can't verify, and nothing is proved");

    const refused = await verusSupports(rustUnit({ source: "src/fetch.rs::fetch", files: ["fetch.rs"] }), join(fixtures, "refused"), signal());
    assert.ok(!refused.ok);
    assert.equal(refused.fallback, undefined, "a refused unit stays a trusted boundary with tests, never a Lean unit");
    assert.deepEqual(refused.reasons, ['fetch.rs:2: Verus says "Verus does not currently support coroutine types"'], "the line is the unit's own, not the wrapped copy's");

    assert.match((await verusSupports(rustUnit({ language: "python" }), project, signal())).ok === false ? "refused" : "", /refused/);
    const notRust = await verusSupports(rustUnit({ files: [stub, "verified/verus/README.md"] }), project, signal());
    assert.deepEqual(notRust.ok ? [] : notRust.reasons, ["verified/verus/README.md isn't a Rust source file"]);
    assert.ok((await verusSupports(rustUnit({ files: [stub, "verified/verus/Cargo.toml", "verified/verus/Cargo.lock", "verified/verus/rust-toolchain.toml"] }), project, signal())).ok, "the crate's manifest, lock and toolchain files are part of it");
    assert.ok((await verusSupports(rustUnit({ files: [stub, "verified/verus/spec/nowhere.rs"] }), project, signal())).ok, "a .rs file the plan will create isn't asked about");
    const unreadable = await verusSupports(rustUnit({ files: [`${stub}/inner.rs`] }), project, signal());
    assert.ok(!unreadable.ok && /increment\.rs[\\/]inner\.rs can't be read/.test(unreadable.reasons.join()), `a path under a file can't be created, so Verus still says it can't read it: ${unreadable.ok ? "" : unreadable.reasons.join()}`);
    for (const files of [[], ["verified/verus/Cargo.toml"]]) {
        const none = await verusSupports(rustUnit({ files }), project, signal());
        assert.ok(!none.ok && /names no Rust source file/.test(none.reasons.join()), files.join());
    }
    assert.deepEqual(await verusSupports(rustUnit({ files: [join(project, stub)] }), project, signal()), accepted, "a file named by its absolute path is in the same crate");
});

test("what Verus refuses is whatever the installed Verus says, never a list in pdd-kit: a file it reports nothing for is taken, and each error it reports is a reason", async t => {
    await fakeVerus(t);
    const dir = temporary("pdd-kit-verus-ask-");
    t.after(() => rm(dir, { recursive: true, force: true }));
    const write = async (name: string, lines: readonly string[]) => { await writeFile(join(dir, name), `${lines.join("\n")}\n`); return name; };
    const ask = (file: string) => verusSupports(rustUnit({ source: `${file}::f`, files: [file] }), dir, signal());

    const taken = await write("taken.rs", ["pub async fn double(x: u32) -> u32 { x * 2 }", "pub async fn quadruple(x: u32) -> u32 { double(double(x).await).await }"]);
    assert.deepEqual(await ask(taken), { ok: true, relation: { kind: "in-place", erasure: { argv: ["cargo", "build"], cwd: "." } } }, "a file in no crate yet builds where the crate will be, the project root");

    const wrapped = await write("wrapped.rs", ["use vstd::prelude::*;", "verus! {", "pub fn h(k: fn(u32) -> u32) -> u32 { k(1) } // fake-verus: Verus does not currently support function pointer types", "}"]);
    assert.deepEqual(await ask(wrapped), { ok: false, reasons: ['wrapped.rs:3: Verus says "Verus does not currently support function pointer types"'] }, "code already in verus! is asked about as it is, so its lines are its own");
});

test("a Verus that is missing or another build than the pin is installed at the pin into pdd-kit's tools folder, then asked; a later run reuses it; an install that fails stops resolution with what failed and how to fix it", async t => {
    const dir = temporary("pdd-kit-verus-install-");
    t.after(() => rm(dir, { recursive: true, force: true }));
    await writeFile(join(dir, "serve.rs"), "pub fn serve() { let _ = async { 1 }; } // fake-verus: Verus does not currently support coroutine types\n");
    const ask = () => verusSupports(rustUnit({ source: "serve.rs::serve", files: ["serve.rs"] }), dir, signal());
    const refusal = { ok: false, reasons: ['serve.rs:1: Verus says "Verus does not currently support coroutine types"'] };
    const installed = (tools: string) => join(tools, "verus", verusRelease.version, ".verus", here, "verus");

    await t.test("the two archives install without unzip or rustup and a new process reuses both offline", async t => {
        const { tools, releases, log } = await fakeVerus(t, { online: true, unzip: false });
        const [fake, ...path] = process.env.PATH!.split(delimiter);
        const toolchain = `${verusRust.version}-${tripleOf(platformOf())}`;
        const root = `rustup/toolchains/${toolchain}`;
        const executable = (name: string): ZipEntry => ({ name: programFile(name), content: "#!/bin/sh\nexit 1\n", mode: 0o100755 });
        const archives = async (tool: typeof verusTool, entries: ZipEntry[]) => {
            const { version } = tool;
            const platform = platformOf();
            const file = `${tool.tool}-${version}-${platform}.zip`;
            const table = tool.artifacts!();
            assert.equal(table.source, "github");
            assert.equal(new URL(table.base).hostname, "github.com");
            assert.equal((table.files[platform as keyof typeof table.files] as { file: string }).file, file);
            const bytes = zip([{ name: "pdd-kit-build.json", content: JSON.stringify({ tool: tool.tool, version, platform }) }, ...entries]);
            await mkdir(releases, { recursive: true });
            await writeFile(join(releases, file), bytes);
            const pin = tool.artifacts;
            tool.artifacts = () => ({ base: pathToFileURL(releases).href + "/", files: { [platform]: { file, sha256: createHash("sha256").update(bytes).digest("hex"), into: "." } } });
            t.after(() => { tool.artifacts = pin; });
        };
        await archives(verusTool, [
            ...await Promise.all((await readdir(fake!)).filter(name => name !== "version.json").map(async name => ({ name: `.verus/${here}/${name}`, content: await readFile(join(fake!, name)), mode: 0o100755 }))),
            { name: `.verus/${here}/version.json`, content: JSON.stringify({ verus: { version: verusRelease.version, commit: verusRelease.commit, toolchain } }) },
            ...["z3", "cargo-verus", "rust_verify"].map(name => executable(`.verus/${here}/${name}`)),
        ]);
        await archives(rustTool, [
            ...["rustup", "cargo", "rustc", "rustdoc"].map(name => executable(`bin/${name}`)),
            ...["cargo", "rustc", "rustdoc"].map(name => executable(`${root}/bin/${name}`)),
            ...["core", "std"].map(name => ({ name: `${root}/lib/rustlib/src/rust/library/${name}/src/lib.rs`, content: "" })),
        ]);
        setVariables(t, { PATH: path.join(delimiter), RUSTUP_HOME: undefined, RUSTUP_TOOLCHAIN: undefined, RUSTUP_AUTO_INSTALL: undefined, VERUS_Z3_PATH: undefined });
        const original = { PATH: path.join(delimiter), PDD_KIT_TOOLS_HOME: tools, ATOMIC_OFFLINE: "1", TMPDIR: join(dir, "tmp"), TEMP: join(dir, "tmp") };
        const env = { ...process.env, ...original };
        assert.deepEqual(await ask(), refusal);
        const bundle = dirname(installed(tools));
        const rust = join(tools, "rust", verusRust.version);
        assert.deepEqual(process.env.PATH!.split(delimiter).slice(0, 2), [bundle, join(rust, "bin")]);
        assert.equal(process.env.RUSTUP_HOME, join(rust, "rustup"));
        assert.equal(process.env.RUSTUP_TOOLCHAIN, toolchain);
        assert.equal(process.env.RUSTUP_AUTO_INSTALL, "0");
        assert.equal(process.env.VERUS_Z3_PATH, join(bundle, programFile("z3")));
        await rm(releases, { recursive: true });
        const run = spawnSync(process.execPath, [join(repository, "bin", "pdd-kit.mjs"), "tool", "verus", "install"], { cwd: dir, env, encoding: "utf8" });
        assert.equal(run.status, 0, run.stderr);
        const account = buildEnvironment(dir, verusRelease.version, original);
        assert.deepEqual(account.problems, []);
        assert.equal(account.env.RUSTUP_HOME, realpathSync(join(rust, "rustup")));
        assert.equal(account.env.RUSTUP_TOOLCHAIN, toolchain);
        assert.equal(account.env.RUSTUP_AUTO_INSTALL, "0");
        assert.deepEqual(account.env.PATH!.split(delimiter).slice(0, 2), [realpathSync(bundle), realpathSync(join(rust, "bin"))]);
        assert.equal(account.env.VERUS_Z3_PATH, realpathSync(join(bundle, programFile("z3"))));
        await t.test("the trust account keeps the host's Rust programs and toolchain selection when the archive is installed", async () => {
            const cargoHome = join(tools, "host-cargo");
            const host = join(cargoHome, "bin");
            await mkdir(host, { recursive: true });
            for (const name of ["cargo", "rustc", "rustup"]) {
                const program = join(host, programFile(name));
                await writeFile(program, "", { mode: 0o755 });
                const selected = buildEnvironment(dir, verusRelease.version, { ...original, CARGO_HOME: cargoHome, PATH: host });
                assert.deepEqual(selected.problems, []);
                assert.deepEqual(selected.env.PATH!.split(delimiter), [realpathSync(bundle), realpathSync(host)], name);
                assert.equal(selected.env.RUSTUP_HOME, undefined);
                assert.equal(selected.env.RUSTUP_TOOLCHAIN, undefined);
                await rm(program);
            }
            const home = join(tools, "host-rustup");
            for (const choice of [{ RUSTUP_HOME: home }, { RUSTUP_TOOLCHAIN: "stable" }, { PATH: join(rust, "bin"), RUSTUP_HOME: home, RUSTUP_TOOLCHAIN: "stable" }]) {
                const selected = buildEnvironment(dir, verusRelease.version, { ...original, ...choice });
                assert.deepEqual(selected.problems, []);
                assert.equal(selected.env.RUSTUP_HOME, choice.RUSTUP_HOME);
                assert.equal(selected.env.RUSTUP_TOOLCHAIN, choice.RUSTUP_TOOLCHAIN);
                assert.equal(selected.env.PATH!.split(delimiter).includes(realpathSync(join(rust, "bin"))), !!choice.PATH);
            }
        });
        assert.deepEqual(await ask(), refusal);
        assert.equal((await readFile(log, "utf8")).trim().split("\n").length, 2);
        setVariables(t, { ATOMIC_OFFLINE: "1" });
        await rm(join(bundle, programFile("z3")));
        await assert.rejects(ask(), /verus .* isn't installed.*offline/);
    });
    await t.test("a failed public archive download stops a fresh install even when an upstream release is available", async t => {
        const { tools } = await fakeVerus(t, { onPath: { commit: "0123456789abcdef0123456789abcdef01234567" }, serveRelease: true, online: true, unzip: false });
        setVariables(t, { NODE_OPTIONS: verifierCurl, PATH: process.env.PATH!.split(delimiter)[0], USERPROFILE: join(tools, "not-home") });
        await assert.rejects(ask(), (error: unknown) => {
            assert.ok(error instanceof ToolInstallStop, String(error));
            assert.equal(error.tool, "verus");
            assert.equal(error.version, verusRelease.version);
            assert.match(error.message, /curl couldn't download https:\/\/github\.com\/githubnext\/pdd-kit\/releases\/download\/tools-[\d.]+\/verus-\S+\.zip \(exit 7\)/);
            return true;
        });
        assert.ok(!existsSync(installed(tools)));
    });
    await t.test("the tools folder's archived Verus needs its pinned Rust before the first probe", async t => {
        const { tools, log } = await fakeVerus(t);
        const folder = dirname(installed(tools));
        const bin = process.env.PATH!.split(delimiter)[0]!;
        await cp(bin, folder, { recursive: true });
        for (const name of ["z3", "rust_verify", "cargo-verus"]) await cp(join(folder, programFile("verus")), join(folder, programFile(name)));
        await writeFile(join(folder, "version.json"), JSON.stringify({ verus: { ...verusRelease, toolchain: `${verusRust.version}-${tripleOf(platformOf())}` } }));
        await writeFile(join(tools, "verus", verusRelease.version, "pdd-kit-build.json"), JSON.stringify({ tool: "verus", version: verusRelease.version, platform: platformOf() }));
        setVariables(t, { RUSTUP_HOME: join(dir, "no-rust"), ATOMIC_OFFLINE: "1" });
        await assert.rejects(ask(), /rust 1\.100\.0 isn't installed.*offline/);
        assert.ok(!existsSync(log));
        execFileSync("git", ["init", "-q", dir]);
        await writeFile(join(dir, "Cargo.toml"), "[package.metadata.verus]\nverify = true\n");
        execFileSync("git", ["add", "Cargo.toml"], { cwd: dir });
        const [sh, ...args] = shArgv(verus.setup.ready.argv, dir);
        const ready = spawnSync(sh!, args, { cwd: dir, encoding: "utf8" });
        assert.equal(ready.status, 1, ready.stderr);
        assert.match(ready.stderr, /pdd-kit tool verus install/);
    });
    await t.test("an offline session downloads nothing and says so", async t => {
        await fakeVerus(t, { onPath: false, serveRelease: true });
        await offlineWithNoTools(t);
        await assert.rejects(ask(), /verus .* isn't installed in .*, and this session is offline \(ATOMIC_OFFLINE or PI_OFFLINE is set\), so pdd-kit downloads nothing/);
    });
});

test("a file Rust can't build on its own is the one thing Verus can't be asked about: the unit takes Verus, says the error is about imports and not a construct, and how to probe properly", async t => {
    await fakeVerus(t);
    const dir = temporary("pdd-kit-verus-alone-");
    t.after(() => rm(dir, { recursive: true, force: true }));
    await writeFile(join(dir, "part.rs"), "use crate::other::Thing; // fake-rustc E0432: unresolved import `crate::other`\npub fn part() {}\n");
    const support = await verusSupports(rustUnit({ source: "part.rs::part", files: ["part.rs"] }), dir, signal());
    assert.ok(support.ok);
    assert.equal(support.why, "Verus wasn't asked about part.rs: on its own, without the rest of its crate and its dependencies, Rust can't build it (part.rs:1: unresolved import `crate::other`). That error is about the file's imports and says nothing about the constructs it uses; to learn whether Verus takes one, run `cargo verus verify` on it in a scratch crate that has the file's dependencies, or with a small stand-in for the missing item, and read Verus's own tests (`pdd-kit tool verus source`). The verifier decides when it runs.");
    assert.doesNotMatch(support.why ?? "", /Verus never read it|can't (check|take|compile)/, "nothing reads as Verus refusing the code");
});

const realVerusSupport = process.env.PDD_VERUS_BIN === undefined ? "set PDD_VERUS_BIN to the verus binary of an unpacked release bundle to ask real Verus" : false;

test("real Verus: supports() takes an async fn and refuses an async block and a function pointer type with Verus's own words", { skip: realVerusSupport, timeout: 600_000 }, async t => {
    await ownTargetDir(t, "verus-supports-async");
    const dir = temporary("pdd-kit-verus-real-ask-");
    t.after(() => rm(dir, { recursive: true, force: true }));
    const path = process.env.PATH;
    process.env.PATH = `${dirname(process.env.PDD_VERUS_BIN!)}${delimiter}${path ?? ""}`;
    t.after(() => { process.env.PATH = path; });
    await writeFile(join(dir, "taken.rs"), "pub async fn double(x: u32) -> u32 { x }\npub async fn twice(x: u32) -> u32 { double(x).await }\n");
    await writeFile(join(dir, "block.rs"), "pub fn f() -> u64 {\n    let p = async { 1u64 };\n    drop(p);\n    0\n}\n");
    await writeFile(join(dir, "pointer.rs"), "pub fn h(k: fn(u32) -> u32) -> u32 { k(1) }\n");
    const ask = (file: string) => verusSupports(rustUnit({ source: `${file}::f`, files: [file] }), dir, signal());
    const taken = await ask("taken.rs");
    assert.ok(taken.ok && taken.why === undefined, JSON.stringify(taken));
    assert.deepEqual(await ask("block.rs"), { ok: false, reasons: ['block.rs:2: Verus says "Verus does not currently support coroutine types"'] });
    assert.deepEqual(await ask("pointer.rs"), { ok: false, reasons: ['pointer.rs:1: Verus says "Verus does not currently support function pointer types"'] });
});

// Every file of a Leptos frontend opens with `//!` module docs, and Verus refused the whole unit with
// "expected square brackets": the probe had put those inner doc comments inside `verus!`, where they can't go.
test("real Verus: a file that opens with inner doc comments or inner attributes is asked about as it is, and a refusal keeps its own line", { skip: realVerusSupport, timeout: 600_000 }, async t => {
    await ownTargetDir(t, "verus-supports-inner");
    const dir = temporary("pdd-kit-verus-real-inner-");
    t.after(() => rm(dir, { recursive: true, force: true }));
    const path = process.env.PATH;
    process.env.PATH = `${dirname(process.env.PDD_VERUS_BIN!)}${delimiter}${path ?? ""}`;
    t.after(() => { process.env.PATH = path; });
    await writeFile(join(dir, "documented.rs"), "//! Categories API.\n//!\n//! Endpoints: list and create.\n#![allow(dead_code)]\n\npub fn double(x: u32) -> u32 { x }\n");
    await writeFile(join(dir, "pointer.rs"), "//! Callbacks.\n/*! More module docs,\n    over two lines. */\n\npub fn h(k: fn(u32) -> u32) -> u32 { k(1) }\n");
    const ask = (file: string) => verusSupports(rustUnit({ source: `${file}::f`, files: [file] }), dir, signal());
    const documented = await ask("documented.rs");
    assert.ok(documented.ok && documented.why === undefined, JSON.stringify(documented));
    assert.deepEqual(await ask("pointer.rs"), { ok: false, reasons: ['pointer.rs:5: Verus says "Verus does not currently support function pointer types"'] });
});

test("setup installs the pinned Verus and the Rust channel it names, which nothing in the crate pins, and is ready when every crate set up for Verus verifies", () => {
    assert.deepEqual(verus.setup.pins.map(pin => [pin.tool, pin.version]), [["verus", "0.2026.11.29.f823b28"], ["vstd", "f823b28ad5034dfc7cd88674241558cf543682e0"], ["rust", "1.100.0"]]);
    assert.deepEqual(verus.setup.install.map(command => command.argv), [["pdd-kit", "tool", "verus", "install"]]);
    assert.deepEqual(verus.ci.install.map(step => step.run), verus.setup.install);
    const ready = verus.setup.ready;
    assert.equal(ready.cwd, undefined, "from the project root, wherever its crates are");
    assert.match(ready.argv[2]!, /for manifest in \$\("\$git" ls-files 'Cargo\.toml' '\*\/Cargo\.toml' 2>\/dev\/null\); do\n {2}system_run grep -q '\^\\\[package\\\.metadata\\\.verus\\\]' "\$manifest" \|\| continue\n {2}found=1\ndone/, "every crate set up for Verus counts, and none runs");
    assert.match(ready.argv[2]!, /no crate sets \[package\.metadata\.verus\] yet: run pdd-kit tool verus scaffold --crate <dir>/);
});

test("proofs live in place: a unit's contract is on its own function, the crate holds one spec module, each assumption carries its TRUSTED comment where it is written, and the proof-oriented tests are the crate's own tests", () => {
    assert.deepEqual(verus.setup.layout, {
        root: "<crate>", spec: unitSource, specModule: "<crate>/src/verus_specs.rs",
        trust: "<crate>, a `// TRUSTED: <why>` comment directly above each assumption, where it is written",
        spots: "<crate>'s own tests (an inline #[cfg(test)] module or tests/), each a #[test] inside verus! marked pdd_spot",
        clients: "<crate>'s own tests, as the SPOTs", crosscheck: "<crate>'s own tests",
    });
});

// The trust account refuses a --files name that holds no source it read, so prove names the crate's spec module in each
// form the crate has when it runs: the scaffolded src/verus_specs.rs, the folder src/verus_specs/, or both. A line printed
// before a build added the module still names it.
test("prove names the crate's spec module in the forms the crate has when it runs, its file, its folder of Rust or both", posixLayouts, async t => {
    const dir = temporary("pdd-kit-verus-spec-module-");
    t.after(() => rm(dir, { recursive: true, force: true }));
    // A pdd-kit that prints what it was asked to do.
    await mkdir(join(dir, "bin"));
    await writeFile(join(dir, "bin", "pdd-kit"), "#!/bin/sh\necho \"$*\"\n", { mode: 0o755 });
    for (const [crate, forms, folderOnly] of [["none", [], undefined], ["file", ["src/verus_specs.rs"], undefined], ["folder", ["src/verus_specs/"], undefined], ["both", ["src/verus_specs.rs", "src/verus_specs/"], undefined], ["notes", ["src/verus_specs.rs"], "README.md"], ["empty", [], ""], ["linked", ["src/verus_specs.rs"], undefined], ["linked-src", [], undefined]] as const) {
        // A crate whose src is a link to a folder with a spec module: the account never walks it.
        if (crate === "linked-src") {
            await mkdir(join(dir, "elsewhere-src", "verus_specs"), { recursive: true });
            await writeFile(join(dir, "elsewhere-src", "verus_specs.rs"), "");
            await writeFile(join(dir, "elsewhere-src", "verus_specs", "io.rs"), "");
            await mkdir(join(dir, crate), { recursive: true });
            await symlink(join(dir, "elsewhere-src"), join(dir, crate, "src"));
        } else await mkdir(join(dir, crate, "src"), { recursive: true });
        await writeFile(join(dir, crate, "Cargo.toml"), `[package]\nname = "${crate}"\n`);
        const prove = verus.commands.prove(rustUnit({ source: `${crate}/src/lib.rs::f`, files: [`${crate}/src/lib.rs`] }), dir);
        for (const form of forms) {
            if (form.endsWith("/")) {
                await mkdir(join(dir, crate, form), { recursive: true });
                await writeFile(join(dir, crate, form, "io.rs"), "");
            } else await writeFile(join(dir, crate, form), "");
        }
        // A link to a folder of Rust is never walked by the account, so it is no form of the module either.
        if (crate === "linked") {
            await mkdir(join(dir, "backup"), { recursive: true });
            await writeFile(join(dir, "backup", "old.rs"), "");
            await symlink(join(dir, "backup"), join(dir, crate, "src", "verus_specs"));
        }
        // A spec module folder that holds no Rust, empty or only notes, is no form of the module.
        if (folderOnly !== undefined) {
            await mkdir(join(dir, crate, "src", "verus_specs"), { recursive: true });
            if (folderOnly) await writeFile(join(dir, crate, "src", "verus_specs", folderOnly), "");
        }
        const ran = spawnSync(prove.argv[0]!, prove.argv.slice(1), { cwd: join(dir, prove.cwd!), encoding: "utf8", env: { ...process.env, CI: "", PATH: `${join(dir, "bin")}${delimiter}/usr/bin${delimiter}/bin` } });
        assert.equal(ran.status, 0, ran.stderr);
        assert.equal(ran.stdout, `tool verus trust --crate . --files ${["src/lib.rs", ...forms].join(",")}\n`, crate);
    }
    // A spec module folder find can't list stops prove, which never runs the account without it (root reads any folder).
    if (process.getuid?.() === 0) return;
    const prove = verus.commands.prove(rustUnit({ source: "folder/src/lib.rs::f", files: ["folder/src/lib.rs"] }), dir);
    await mkdir(join(dir, "folder", "src", "verus_specs", "locked"));
    await chmod(join(dir, "folder", "src", "verus_specs", "locked"), 0o000);
    const ran = spawnSync(prove.argv[0]!, prove.argv.slice(1), { cwd: join(dir, prove.cwd!), encoding: "utf8", env: { ...process.env, CI: "", PATH: `${join(dir, "bin")}${delimiter}/usr/bin${delimiter}/bin` } });
    await chmod(join(dir, "folder", "src", "verus_specs", "locked"), 0o755);
    assert.equal(ran.status, 1, ran.stdout);
    assert.equal(ran.stdout, "", "the account never runs");
    assert.match(ran.stderr, /find can't list src\/verus_specs\/, the crate's spec module, so prove stops/);
});

test("the runner commands run in the unit's own crate: check allows a plan's stubs; prove checks the whole account and the TRUSTED comments of the files the unit owns, or a crate of the earlier layout against its trusted.txt", async t => {
    const dir = temporary("pdd-kit-verus-crates-");
    t.after(() => rm(dir, { recursive: true, force: true }));
    await mkdir(join(dir, "backend", "src", "handlers"), { recursive: true });
    await writeFile(join(dir, "Cargo.toml"), "[workspace]\nmembers = [\"backend\"]\n");
    await writeFile(join(dir, "backend", "Cargo.toml"), "[package]\nname = \"backend\"\n");
    const cwd = process.cwd();
    process.chdir(dir);
    try {
        const unit = rustUnit({ source: "backend/src/handlers/cart.rs::add_to_cart", files: ["backend/src/handlers/cart.rs"] });
        assert.deepEqual(verus.commands.check(unit), { ...verusCheck, cwd: "backend" }, "the member crate, not the workspace, and the file need not exist yet");
        const prove = verus.commands.prove(unit);
        assert.equal(prove.cwd, "backend");
        assert.match(prove.argv[2]!, /\nfiles=src\/handlers\/cart\.rs\n[^]*pdd-kit tool verus trust --crate \. --files "\$files"; fi/, "the unit's own files, relative to its crate, then the spec module's forms the crate has when prove runs");
        assert.equal(verus.commands.check(rustUnit({ source: "tools/new.rs::f", files: ["tools/new.rs"] })).cwd, ".", "in no crate, the project root");
    } finally { process.chdir(cwd); }
    if (process.platform !== "win32") {
        // A project reached through a link, and the unit's file named by its resolved path, as macOS's /tmp and
        // /private/tmp are: the crate and the unit's files are named from the project's folder all the same.
        const throughLink = join(dir, "through-link");
        await symlink(dir, throughLink);
        const unit = rustUnit({ source: `${join(dir, "backend", "src", "handlers", "cart.rs")}::add_to_cart`, files: [join(dir, "backend", "src", "handlers", "cart.rs")] });
        assert.equal(verus.commands.check(unit, throughLink).cwd, "backend");
        assert.match(verus.commands.prove(unit, throughLink).argv[2]!, /\nfiles=src\/handlers\/cart\.rs\n/);
        // The other way round: the project as it is, and the file named through a link outside it.
        const elsewhere = temporary("pdd-kit-verus-link-");
        t.after(() => rm(elsewhere, { recursive: true, force: true }));
        await symlink(dir, join(elsewhere, "project-link"));
        const aliased = rustUnit({ source: `${join(elsewhere, "project-link", "backend", "src", "handlers", "cart.rs")}::add_to_cart`, files: [join(elsewhere, "project-link", "backend", "src", "handlers", "cart.rs")] });
        assert.equal(verus.commands.check(aliased, dir).cwd, "backend");
        assert.match(verus.commands.prove(aliased, dir).argv[2]!, /\nfiles=src\/handlers\/cart\.rs\n/);
    }
    const prove = verusProve.argv;
    assert.deepEqual(prove.slice(0, 2), ["sh", "-c"]);
    assert.match(prove[2]!, /\nif \[ -s trusted\.txt \]; then pdd-kit tool verus trust --crate \. --expect trusted\.txt; else pdd-kit tool verus trust --crate \.; fi\n/, "a crate of the earlier layout is compared with its trusted.txt, and the gate's own exit fails prove under set -e");
    assert.match(prove[2]!, /^set -eu\n/);
    assert.match(prove[2]!, /pdd-kit tool verus trust-gate --check --dir "\$top\/\.github\/pdd-kit"/, "under CI, the committed gate must be current and serve Verus");
    assert.doesNotMatch(prove[2]!, /--no-cheating/, "the account runs every time: no fallback skips it");
    assert.equal(verus.commands.extract, undefined, "Verus ships the source it verifies, so it extracts nothing");
});

test("CI runs the same check for every crate with [package.metadata.verus], from the project root, with Verus and the committed .github/pdd-kit/trust-gate.mjs verus, never a file in a crate", () => {
    assert.deepEqual(verus.ci.steps.map(step => step.run), [verusCiProve]);
    assert.equal(verusCiProve.cwd, undefined);
    const [shell, flag, script] = verusCiProve.argv;
    assert.deepEqual([shell, flag], ["sh", "-c"]);
    assert.match(script!, /^ {2}git ls-files -z -- "\$@" > "\$list" \|\| \{ printf 'git couldn'/m);
    assert.match(script!, /^manifests="\$\(tracked 'Cargo\.toml' '\*\/Cargo\.toml'\)"$/m);
    assert.match(script!, /\n {2}if grep -q -e '\^\\\[package\\\.metadata\\\.verus\\\]' -- "\$manifest"; then :; else found=\$\?; \[ "\$found" = 1 \] && continue; unread "\$manifest"; fi/);
    assert.match(script!, /cd "\.\/\$crate" \|\| \{ printf .*; exit 3; \}\n {4}if \[ -s trusted\.txt \]; then node "\$top\/\.github\/pdd-kit\/trust-gate\.mjs" verus --crate \. --expect trusted\.txt; else node "\$top\/\.github\/pdd-kit\/trust-gate\.mjs" verus --crate \.; fi \|\| exit 1$/m);
    assert.doesNotMatch(script!, /cargo verus|^PATH=/m, "Verus runs only through the trust gate, which verifies the crate itself");
    assert.doesNotMatch(script!, /\bpdd-kit tool\b|@githubnext\/pdd-kit/, "CI needs nothing of pdd-kit");
    assert.deepEqual(verus.ci.files, [{ path: ".github/pdd-kit/trust-gate.mjs", write: { argv: ["pdd-kit", "tool", "verus", "trust-gate"] }, describe: verus.ci.files![0]!.describe }]);
    assert.match(verus.ci.files![0]!.describe, /it exits 1 unless every assumption carries its `\/\/ TRUSTED: <why>` comment/);
    assert.match(verus.ci.files![0]!.describe, /It lives under \.github\/, never in a crate/);
    assert.match(verus.ci.steps[0]!.name, /run the committed \.github\/pdd-kit\/trust-gate\.mjs verus with Node\.js/);
});

test("the CI step fails closed: Verus code no crate with [package.metadata.verus] holds fails it, naming the file and scaffold, and so does a git that can't list the files; a repository without Verus code passes", async t => {
    const root = temporary("pdd-kit-verus-ci-step-");
    t.after(() => rm(root, { recursive: true, force: true }));
    // A committed trust gate that records each crate it was run for and passes, so only the step's own logic decides.
    const repo = async (name: string, files: Record<string, string>) => {
        const dir = join(root, name);
        for (const [path, text] of Object.entries({ ...files, ".github/pdd-kit/trust-gate.mjs": "import { appendFileSync } from \"node:fs\";\nappendFileSync(\"checked.log\", `${process.cwd()}\\n`);\n" })) {
            await mkdir(dirname(join(dir, path)), { recursive: true });
            await writeFile(join(dir, path), text);
        }
        execFileSync("git", ["init", "-q", dir]);
        execFileSync("git", ["-C", dir, "add", "-A"]);
        return dir;
    };
    const [program, ...args] = shArgv(verusCiProve.argv, root);
    const step = (cwd: string) => promisify(execFile)(program!, args, { cwd, env: { PATH: process.env.PATH! } })
        .then(result => ({ code: 0, out: result.stdout, err: result.stderr }), (error: { code: number; stdout: string; stderr: string }) => ({ code: error.code, out: error.stdout, err: error.stderr }));
    const verified = "use vstd::prelude::*;\nverus! {\npub fn f() {}\n} // verus!\n";
    const manifest = (name: string, table: boolean) => `[package]\nname = "${name}"\nversion = "0.1.0"\n${table ? "\n[package.metadata.verus]\nverify = true\n" : ""}`;

    const set = await repo("set-up", { "backend/Cargo.toml": manifest("backend", true), "backend/src/lib.rs": verified, "tools/Cargo.toml": manifest("tools", false), "tools/src/main.rs": "fn main() {}\n" });
    const passed = await step(set);
    assert.equal(passed.code, 0, `${passed.out}${passed.err}`);
    assert.equal(await readFile(join(set, "backend", "checked.log"), "utf8"), `${await realpath(join(set, "backend"))}\n`, "the set-up crate was checked");

    const unset = await repo("not-set-up", { "backend/Cargo.toml": manifest("backend", true), "backend/src/lib.rs": verified, "core/Cargo.toml": manifest("core", false), "core/src/lib.rs": verified, "core/src/more.rs": "use vstd::seq::Seq;\n" });
    const failed = await step(unset);
    assert.equal(failed.code, 1, `${failed.out}${failed.err}`);
    assert.equal(failed.err, "Verus code that no crate with [package.metadata.verus] holds, so this step would check nothing of it:\n  core/src/lib.rs\n  core/src/more.rs\nAdd [package.metadata.verus] with verify = true to its crate's Cargo.toml, as PDD Kit's Verus scaffold sets a crate up, and commit it. Then run the same check in your checkout, from the repository's top: node .github/pdd-kit/trust-gate.mjs verus --crate <the crate's folder>\n");
    assert.ok(!existsSync(join(unset, "backend", "checked.log")), "it fails before checking any crate, in seconds rather than after the minutes a check takes");

    // A file belongs to the nearest crate above it: a nested crate that isn't set up is never covered by the one around it.
    const nested = await repo("nested", { "Cargo.toml": manifest("top", true), "src/lib.rs": verified, "sub/Cargo.toml": manifest("sub", false), "sub/src/lib.rs": verified, "a/Cargo.toml": manifest("a", true), "a/src/lib.rs": verified, "a/b/Cargo.toml": manifest("b", false), "a/b/src/lib.rs": verified });
    const inner = await step(nested);
    assert.equal(inner.code, 1, `${inner.out}${inner.err}`);
    assert.match(inner.err, /would check nothing of it:\n {2}a\/b\/src\/lib\.rs\n {2}sub\/src\/lib\.rs\n/);
    const members = await repo("workspace", { "Cargo.toml": "[workspace]\nmembers = [\"a\", \"b\"]\n", "a/Cargo.toml": manifest("a", true), "a/src/lib.rs": verified, "b/Cargo.toml": manifest("b", true), "b/src/lib.rs": verified });
    assert.equal((await step(members)).code, 0, "a workspace whose members are all set up passes");
    const loose = await repo("outside-every-crate", { "backend/Cargo.toml": manifest("backend", true), "backend/src/lib.rs": verified, "scripts/proof.rs": verified });
    const looseRun = await step(loose);
    assert.equal(looseRun.code, 1, "Verus code in no crate at all is checked by nothing");
    assert.match(looseRun.err, /\n {2}scripts\/proof\.rs\n/);

    // A name git would quote (an accent, a space) is read as the file it names, for the crates and for the code.
    const accented = await repo("accented", { "backend/Cargo.toml": manifest("backend", true), "backend/src/lib.rs": verified, "core/Cargo.toml": manifest("core", false), "core/src/café.rs": verified, "my crate/Cargo.toml": manifest("mine", true), "my crate/src/lib.rs": verified });
    const accentedRun = await step(accented);
    assert.equal(accentedRun.code, 1, `${accentedRun.out}${accentedRun.err}`);
    assert.match(accentedRun.err, /would check nothing of it:\n {2}core\/src\/café\.rs\n/);
    const spaced = await repo("spaced", { "my crate/Cargo.toml": manifest("mine", true), "my crate/src/lib.rs": verified, "my crate/src/été.rs": verified });
    const spacedRun = await step(spaced);
    assert.equal(spacedRun.code, 0, `${spacedRun.out}${spacedRun.err}`);
    assert.ok(existsSync(join(spaced, "my crate", "checked.log")), "a crate in a folder with a space is checked, and its accented file is held by it");
    // A tracked file that can't be read fails the step, never passes as a file with no Verus code.
    const unreadable = await repo("unreadable", { "backend/Cargo.toml": manifest("backend", true), "backend/src/lib.rs": verified, "core/src/gone.rs": verified });
    await rm(join(unreadable, "core", "src", "gone.rs"));
    const gone = await step(unreadable);
    assert.equal(gone.code, 1, `${gone.out}${gone.err}`);
    assert.match(gone.err, /core\/src\/gone\.rs/);

    // A name with a newline would read as two names that may both exist: the step stops instead of misreading it. Windows
    // can't name a file with a newline.
    if (process.platform !== "win32") {
        const newline = await repo("newline-name", { "backend/Cargo.toml": manifest("backend", true), "backend/src/lib.rs": verified, "core/src/plain.rs": "fn plain() {}\n", "also-plain.rs": "fn also() {}\n", "core/src/plain.rs\nalso-plain.rs": verified });
        const split = await step(newline);
        assert.equal(split.code, 1, `${split.out}${split.err}`);
        assert.match(split.err, /git tracks a file whose name holds a newline, which this step can't read as one name, so it stops: rename it\n$/);
    }

    const top = await repo("crate-at-the-top", { "Cargo.toml": manifest("top", true), "src/lib.rs": verified, "tests/spot.rs": "use vstd::prelude::*;\n" });
    assert.equal((await step(top)).code, 0, "a crate at the repository's top holds every file under it");

    // A crate whose gate fails names the same check, as it runs in a checkout from the repository's top, ready to paste.
    const failing = async (name: string, files: Record<string, string>) => {
        const dir = await repo(name, files);
        await writeFile(join(dir, ".github", "pdd-kit", "trust-gate.mjs"), "process.exitCode = 1;\n");
        return dir;
    };
    const fails = await step(await failing("failing", { "my crate's/Cargo.toml": manifest("mine", true), "my crate's/src/lib.rs": verified }));
    assert.equal(fails.code, 1);
    assert.ok(fails.err.endsWith("my crate's failed its trust gate. Run the same check in your checkout, from the repository's top: node .github/pdd-kit/trust-gate.mjs verus --crate 'my crate'\\''s'\n"), fails.err);
    // A crate the step can't enter never has its gate run somewhere else: one named like an option of cd is entered as a
    // folder, and checked there.
    const dashed = await repo("dashed", { "-x/Cargo.toml": manifest("dashed", true), "-x/src/lib.rs": verified });
    const dashedRun = await step(dashed);
    assert.equal(dashedRun.code, 0, `${dashedRun.out}${dashedRun.err}`);
    assert.ok(existsSync(join(dashed, "-x", "checked.log")), "the gate ran in -x");
    assert.ok(!existsSync(join(dashed, "checked.log")), "never in the repository's top in its place");
    assert.match(verusCiProve.argv[2]!, /^ {4}cd "\.\/\$crate" \|\| \{ printf .*; exit 3; \}$/m, "the subshell, where set -e is off, stops on a cd that fails");
    const dashedFails = await step(await failing("failing-dashed", { "-x/Cargo.toml": manifest("dashed", true), "-x/src/lib.rs": verified }));
    assert.ok(dashedFails.err.endsWith("-x failed its trust gate. Run the same check in your checkout, from the repository's top: node .github/pdd-kit/trust-gate.mjs verus --crate './-x'\n"), dashedFails.err);
    // A crate whose folder is gone by the time its turn comes is said to be unentered, never to have failed a gate that
    // didn't run, and no local check is offered for a folder that isn't there.
    const vanishing = await repo("vanishing", { "a/Cargo.toml": manifest("a", true), "a/src/lib.rs": verified, "b/Cargo.toml": manifest("b", true), "b/src/lib.rs": verified });
    await writeFile(join(vanishing, ".github", "pdd-kit", "trust-gate.mjs"), "import { rmSync } from \"node:fs\";\nif (/[\\\\/]a$/.test(process.cwd())) rmSync(\"../b\", { recursive: true, force: true });\n");
    const unentered = await step(vanishing);
    assert.equal(unentered.code, 1, `${unentered.out}${unentered.err}`);
    assert.ok(unentered.err.endsWith("b's folder couldn't be entered, so its trust gate didn't run.\n"), unentered.err);
    assert.doesNotMatch(unentered.err, /b failed its trust gate/);
    // A gate that ran and exited 3, as Node does on an internal parse error, failed its trust gate: only a cd that fails
    // is told as a folder that couldn't be entered.
    const three = await repo("exits-three", { "core/Cargo.toml": manifest("core", true), "core/src/lib.rs": verified });
    await writeFile(join(three, ".github", "pdd-kit", "trust-gate.mjs"), "process.exitCode = 3;\n");
    const ranThree = await step(three);
    assert.equal(ranThree.code, 1, `${ranThree.out}${ranThree.err}`);
    assert.ok(ranThree.err.endsWith("core failed its trust gate. Run the same check in your checkout, from the repository's top: node .github/pdd-kit/trust-gate.mjs verus --crate 'core'\n"), ranThree.err);
    assert.doesNotMatch(ranThree.err, /couldn't be entered/);
    const listed = await step(await failing("failing-list", { "core/Cargo.toml": manifest("core", true), "core/src/lib.rs": verified, "core/trusted.txt": "external_body core::f\n" }));
    assert.ok(listed.err.endsWith("core failed its trust gate. Run the same check in your checkout, from the repository's top: node .github/pdd-kit/trust-gate.mjs verus --crate 'core' --expect 'core/trusted.txt'\n"), listed.err);

    const plain = await repo("no-verus", { "Cargo.toml": manifest("plain", false), "src/main.rs": "fn main() { println!(\"verus\"); }\n" });
    assert.equal((await step(plain)).code, 0, "a repository with no Verus code has nothing to check");

    const outside = join(root, "not-a-repository");
    await mkdir(join(outside, "backend", "src"), { recursive: true });
    await writeFile(join(outside, "backend", "src", "lib.rs"), verified);
    const noGit = await step(outside);
    assert.notEqual(noGit.code, 0, "git couldn't list the files, so the step fails");
    assert.match(noGit.err, /not a git repository/);
    assert.match(noGit.err, /git couldn't list the files it tracks, so this step checked nothing: run it in the repository's checkout\n$/);
});

test("every backend's CI installs its own pinned tools and runs them and the checks the project commits, so it runs in any repository", () => {
    for (const backend of registry as readonly ProofBackend[]) {
        for (const step of [...backend.ci.install, ...backend.ci.steps]) {
            if (backend.ci.install.includes(step) && step.run.argv[0] === "pdd-kit") assert.deepEqual(step.run.argv, ["pdd-kit", "tool", backend.id, "install"]);
            else assert.doesNotMatch(step.run.argv.join(" "), /\bpdd-kit tool\b|(^|[;&|(`]|\$\()\s*pdd-kit(?![\w-])|@githubnext\/pdd-kit/m, `${backend.id}: ${step.name}`);
        }
        // Each file the project commits for CI is one a step reads: the trust gate a check runs, or a lockfile an install reads.
        for (const file of backend.ci.files ?? []) assert.ok([...backend.ci.install, ...backend.ci.steps].some(step => step.run.argv.join(" ").includes(file.path)), `${backend.id}: a step reads ${file.path}`);
    }
});

/**
 * The VIR reader and the trust printer read logs Verus itself wrote, so the fixtures are real `--log vir` output, each
 * of the crate beside it (vir/<name>/), cut to the crate's own items.
 */
test("the VIR reader and trust printer read logs Verus wrote: every function by its resolved path, as Verus prints it and by its Rust name, an assumption a macro wrote, an opaque type, an ignored item", async () => {
    const read = async (name: string) => readFile(join(fixtures, "vir", name), "utf8");
    const lemmas = readVirLog(await read("lemmas-and-io.vir"));
    assert.deepEqual(lemmas.functions.map(entry => [entry.path, entry.owningModule, entry.mode]), [
        ["increment::t%io::t%lemmas::read_input", "increment::t%io::t%lemmas", "Proof"], ["increment::t%increment_spec::increment", "increment::t%increment_spec", "Exec"], ["increment::t%increment_spec::twice", "increment::t%increment_spec", "Spec"],
        ["increment::t%increment_spots::spot_increment_three", "increment::t%increment_spots", "Exec"], ["increment::t%io::read_input", "increment::t%io", "Exec"],
    ], "a module is in Rust's type namespace, so Verus marks it t%");
    assert.deepEqual(lemmas.functions.map(entry => friendlyName(entry.path)), [
        "increment::io::lemmas::read_input", "increment::increment_spec::increment", "increment::increment_spec::twice", "increment::increment_spots::spot_increment_three", "increment::io::read_input",
    ]);
    assert.deepEqual(trustItems(lemmas).map(item => [item.id, item.path, item.file, item.line, item.assumption]), [
        ["external_body", "increment::t%io::t%lemmas::read_input", "src/io.rs", 15, false], ["external_body", "increment::t%io::read_input", "src/io.rs", 7, false],
    ], "two functions of one name are two pieces, each by its own path");
    const increment = lemmas.functions.find(entry => entry.path === "increment::t%increment_spec::increment")!;
    assert.equal(increment.attributes.get("is_external_body"), "false");
    assert.equal(increment.span.file, "src/../spec/increment.rs");
    assert.equal(increment.span.line, 6);

    const assumed = trustItems(readVirLog(await read("macro-assume.vir")));
    assert.deepEqual(assumed.map(item => [item.id, item.path, item.file, item.line, item.assumption]), [
        ["assume", "increment::t%increment_spec::increment", "src/lib.rs", 4, true], ["external_body", "increment::t%io::read_input", "src/io.rs", 7, false],
    ], "an admit a macro wrote is an assumption of the function that expands it, at the line the macro writes it");
    assert.match(describeTrustItems(assumed)[0]!, /^ASSUMPTION assume  increment::increment_spec::increment  src\/lib\.rs:4/, "the account prints each item by its Rust name");

    const items = readVirLog(await read("items.vir"));
    assert.deepEqual(trustItems(items).map(item => [item.id, item.path, item.ignored]).sort((left, right) => String(left[0]).localeCompare(String(right[0])) || (String(left[1]) < String(right[1]) ? -1 : 1)), [
        ["assume_specification", "core::t%time::impl&%0::as_secs", false],
        ["external", "increment::ext_inside", true], ["external", "increment::impl&%11::eq", true], ["external", "increment::impl&%12::assert_fields_are_eq", true],
        ["external", "increment::impl&%1::m", false], ["external", "increment::impl&%2::clone", true], ["external", "increment::impl&%9::fmt", true],
        ["external", "increment::outside_plain", true], ["external", "increment::t%ExtStruct", true], ["external", "increment::t%OutsideStruct", true],
        ["external_body", "increment::impl&%0::trusted", false], ["external_body", "increment::t%Hidden", false],
    ], "an external_fn_specification and external_body on a function and on a type are trusted, and so is the method of an external impl of the crate's own trait; every other item Verus ignores is listed apart, by path, the methods derives wrote on types outside verus! among them (no derived-name filter); not a const Verus also verifies, or an item of the toolchain");

    assert.throws(() => readVirLog("(@ \"x\" (Function :name (Fun :path a::b)"), VirLogError);
    assert.throws(() => parseVir("(a))"), /unbalanced/);
    assert.throws(() => parseVir("(a \"b"), /never ends/);
});

test("the VIR reader keeps each path as Verus prints it, so no two items Verus keeps apart are one, and friendlyName gives its Rust name: each name without its namespace or disambiguator, a foreign block left out", async () => {
    const log = readVirLog(await readFile(join(fixtures, "vir", "paths.vir"), "utf8"));
    const ours = <Text extends string>(paths: Iterable<Text>) => [...paths].filter(path => path.startsWith("paths::"));
    assert.deepEqual(ours(log.externalFns), [
        "paths::_", "paths::_::impl&%0::clone", "paths::vdis%1%_", "paths::vdis%1%_::impl&%0::clone",
        "paths::nest", "paths::nest::g", "paths::nest::vdis%1%g", "paths::t%m::f", "paths::m", "paths::m::f", "paths::foreign_mod%0::abs",
    ], "two const _ blocks and two fn g in one body stay two each, and so do mod m's f and fn m's f");
    assert.deepEqual(ours(log.externalFns).map(friendlyName), [
        "paths::_", "paths::_::impl&%0::clone", "paths::_", "paths::_::impl&%0::clone", "paths::nest", "paths::nest::g", "paths::nest::g", "paths::m::f", "paths::m", "paths::m::f", "paths::abs",
    ], "Rust names them alike; extern \"C\"'s abs is the module's");
    assert.deepEqual(ours(log.datatypes.map(entry => entry.path)), ["paths::t%A", "paths::t%B", "paths::t%S", "paths::t%E"], "a type is in Rust's type namespace, and the fn S beside the struct S in its value namespace");
    assert.deepEqual(ours(log.functions.map(entry => entry.path)).filter(path => !path.includes("::arrow_")), ["paths::t%accent::accented", "paths::t%inner::trusted_helper", "paths::S", "paths::first", "paths::bump", "paths::written"]);
    assert.deepEqual(ours(log.traitImpls.keys()), ["paths::_::impl&%0", "paths::vdis%1%_::impl&%0"]);
    assert.equal(log.functions.find(entry => entry.path === "paths::t%accent::accented")!.span.file, "src/fichier_é.rs", "a span Verus escaped reads as the file it names");
    assert.equal(friendlyName("app::t%io::vdis%1%_::impl&%0" as VirPathText), "app::io::_::impl&%0", "the name --log impl-names gives an impl");
    for (const path of ["app::impl&%x", "app::tdis%0%Inner", "app::t%", "app::closure%", "app"]) assert.throws(() => readVirPath(path), VirLogError, path);
    assert.deepEqual(parseVir("(\"a\\\\b \\u{22}\\u{e9}\\n\")"), [{ t: "list", i: [{ t: "str", s: "a\\b \"é\n" }] }]);
    assert.throws(() => parseVir("(\"a\\tb\")"), /an escape Verus never writes/);
});

test("an assume Verus's resolution inference adds where a value goes out of use isn't the crate's assumption, and an assume(has_resolved(…)) written in the crate is", async () => {
    const text = await readFile(join(fixtures, "vir", "paths.vir"), "utf8");
    const log = readVirLog(text);
    const first = parseVir(text).find(form => /^\(@ "[^"]*" \(Function :name \(Fun :path paths::first\) /.test(printNode(form)))!;
    assert.match(printNode(first), /AssertAssume :is_assume true :expr \(@@ "[^"]*" \(> Logical \(LogicalOp Implies\)/, "Verus resolves the reference left in the variant, under that variant");
    assert.deepEqual(trustItems(log, { crate: "paths" }).filter(item => item.assumption).map(item => [item.id, item.path, `${item.file}:${item.line}`]), [["assume", "paths::written", "src/lib.rs:71"]]);
    assert.deepEqual(log.functions.filter(entry => entry.resolutions.length).map(entry => [entry.path, entry.resolutions.map(at => at.line)]), [["paths::first", [56, 58, 59]], ["paths::bump", [67]]], "each is kept, for the account to check with --no-cheating, since a macro can write one alike");
});

test("the VIR reader reads a log far larger than its heap would hold as one tree, one form at a time", () => {
    // 2000 functions of 3000 nested lists each, about 48 MB: as one tree it takes about a gigabyte of heap, and the child
    // has 256 MB, as a CI runner's Node has a few times this log's size.
    const script = `import { readVirLog } from ${JSON.stringify(new URL("../src/backends/verus/vir.ts", import.meta.url).href)};
const body = "(Block ".repeat(3000) + "x" + ")".repeat(3000);
let text = "";
for (let at = 0; at < 2000; at++) text += '(@ "src/lib.rs:1:1: 1:2 (#0)" (Function :name (Fun :path big::m::f' + at + ') :owning_module big::m :mode Exec :proxy None :require () :ensure () :item_kind (ItemKind Function) :attrs (FunctionAttrs :is_external_body false) :body ' + body + '))\\n';
text += "(arch_word_bits (ArchWordBits Either32Or64))\\n";
console.log(readVirLog(text).functions.length);`;
    const result = spawnSync(process.execPath, ["--max-old-space-size=256", "--input-type=module", "--eval", script], { encoding: "utf8" });
    assert.equal(result.stdout.trim(), "2000", result.stderr.slice(-2000));
});

test("the VIR reader reads one 5 MB form in the same 256 MB heap: a form's tokens are lists of numbers, given back as its nodes are built", () => {
    // 150,000 calls in one function's body, about 5 MB as one form. The reader holds the form's tokens, then its nodes,
    // never both whole. This child's heap holds such a form of about 6.5 MB, and held one of 8.4 MB with the regular
    // expressions the reader replaced.
    const script = `import { readVirLog } from ${JSON.stringify(new URL("../src/backends/verus/vir.ts", import.meta.url).href)};
const body = "(Block " + '(Call (Fun :path app::f) :x "a b")'.repeat(150000) + ")";
const text = '(@ "src/lib.rs:1:1: 1:2 (#0)" (Function :name (Fun :path big::m::f) :owning_module big::m :mode Exec :proxy None :require () :ensure () :item_kind (ItemKind Function) :attrs (FunctionAttrs :is_external_body false) :body ' + body + '))\\n(arch_word_bits (ArchWordBits Either32Or64))\\n';
console.log(readVirLog(text).functions.length);`;
    const result = spawnSync(process.execPath, ["--max-old-space-size=256", "--input-type=module", "--eval", script], { encoding: "utf8" });
    assert.equal(result.stdout.trim(), "1", result.stderr.slice(-2000));
});

test("two logs of the same code differ in nothing logDrift sees when an attribute elsewhere shifted rustc's closure numbers, and in what it names when a form changed", () => {
    const form = (name: string, first: number, second: number, mode = "Exec") => `(@ "src/lib.rs:${first}:1: 1:2 (#0)" (Function :name (Fun :path app::${name}) :owning_module app :mode ${mode} :ret (Typ AnonymousClosure () (Typ Bool) (ClosureKind Fn) ${first}) :arg (Typ AnonymousClosure () (Typ Bool) (ClosureKind Fn) ${second})))\n`;
    const end = "(arch_word_bits (ArchWordBits Either32Or64))\n";
    assert.deepEqual(logDrift(form("f", 12, 12) + end, form("f", 7, 7) + end), []);
    assert.deepEqual(logDrift(form("f", 12, 12) + end, form("f", 7, 8) + end), ["function app::f differs"], "two closures are still told apart");
    assert.deepEqual(logDrift(form("f", 12, 12) + end, form("f", 12, 12, "Proof") + end), ["function app::f differs"]);
    // One closure named in two forms, and two closures each named in one form, aren't the same log.
    assert.deepEqual(logDrift(form("f", 12, 12) + form("g", 12, 12) + end, form("f", 7, 7) + form("g", 8, 8) + end), ["function app::g differs"]);
    assert.deepEqual(logDrift(form("f", 12, 12) + form("g", 12, 12) + end, form("f", 7, 7) + form("g", 7, 7) + end), []);
    // A log cut short, between forms or inside one, is never the crate's.
    assert.deepEqual(logDrift(form("f", 12, 12) + form("g", 12, 12) + end, form("f", 12, 12)), ["it holds 1 forms, and the crate's 3"]);
    assert.match(logDrift(form("f", 12, 12) + end, form("f", 12, 12).slice(0, 40))[0]!, /^a log can't be read: a form is never closed/);
});

test("a --no-cheating run counts only when it ran to its end: exit 0, or the compiler's count of exactly the errors it printed", () => {
    const result = (exit_code: number | null, stderr = "", timed_out = false) => ({ exit_code, stdout: "", stderr, timed_out });
    const refusal = "error: `assume`/`admit` not allowed with `--no-cheating`\n  --> src/lib.rs:3:5\n";
    const closing = (count: number) => `error: could not compile \`probe\` (lib) due to ${count} previous error${count === 1 ? "" : "s"}; 1 warning emitted\n`;
    assert.equal(cutShort(result(0)), undefined);
    assert.equal(cutShort(result(101, refusal + refusal + closing(2))), undefined);
    assert.match(cutShort(result(null, refusal))!, /stopped by a signal/);
    assert.match(cutShort(result(101, refusal, true))!, /stopped at its deadline/);
    assert.match(cutShort(result(101, refusal))!, /without the compiler's count/, "deferred diagnostics may not have been printed");
    assert.match(cutShort(result(101, refusal + closing(2)))!, /without the compiler's count/);
    assert.match(cutShort({ ...result(101, refusal + closing(1)), stderr_truncated: true })!, /the runner cut its output short/, "a count read from part of the output says nothing");
    assert.match(cutShort({ ...result(null), error: "spawn cargo ENOENT" })!, /couldn't be run: spawn cargo ENOENT/);
});

test("the VIR reader refuses what the pinned Verus never writes, in bounded time: other whitespace, a raw control character, an unescaped character in a string, an unknown or damaged top-level form", () => {
    // In a child with a deadline and a small heap, so a reader that stops making progress fails this test, not the run.
    const refused = ["(a\u000bb)", "(a \u000c b)", "(a\u00a0b)", "(a\u0000b)", "(\"a\u0001b\")", "(\"caf\u00e9\")"];
    const script = `import { parseVir } from ${JSON.stringify(new URL("../src/backends/verus/vir.ts", import.meta.url).href)};
for (const text of ${JSON.stringify(refused)}) { try { parseVir(text); console.log("read"); } catch (error) { console.log(error.constructor.name); } }`;
    const result = spawnSync(process.execPath, ["--max-old-space-size=128", "--input-type=module", "--eval", script], { encoding: "utf8", timeout: 30_000 });
    assert.equal(result.status, 0, `${result.signal ?? ""} ${result.stderr.slice(-2000)}`);
    assert.deepEqual(result.stdout.trim().split("\n"), refused.map(() => "VirLogError"));
    assert.deepEqual(parseVir("(app::caf\u00e9 \"caf\\u{e9}\")"), [{ t: "list", i: [{ t: "atom", s: "app::caf\u00e9" }, { t: "str", s: "caf\u00e9" }] }], "a path names a character outside ASCII as rustc does, and a string escapes it");
    const end = "(arch_word_bits (ArchWordBits Either32Or64))\n";
    for (const form of ["(@ \"src/lib.rs:1:1: 1:2 (#0)\" (Functoin :name (Fun :path app::f)))", "(trait app::T app::U)", "(external_crate app)"]) assert.throws(() => readVirLog(`${form}\n${end}`), /isn't one the pinned Verus writes|isn't \(trait <path>\)/, form);
});

test("Verus's impl names place each impl at its own line, the impls of two const _ blocks, which the file names alike, included; a file that doesn't list the log's impls in its order is refused", async () => {
    const log = readVirLog(await readFile(join(fixtures, "vir", "paths.vir"), "utf8"));
    const text = await readFile(join(fixtures, "vir", "paths.impl_names"), "utf8");
    const names = readImplNames(text, log);
    assert.deepEqual([...names].map(([path, name]) => [path, name.self, `${name.file}:${name.line}`]), [["paths::_::impl&%0", "paths::A", "src/lib.rs:10"], ["paths::vdis%1%_::impl&%0", "paths::B", "src/lib.rs:13"]]);
    assert.deepEqual(trustItems(log, { crate: "paths", implNames: names }).filter(item => item.trait !== undefined).map(item => [item.path, item.implFor, `${item.file}:${item.line}`]), [
        ["paths::_::impl&%0::clone", "paths::A", "src/lib.rs:10"], ["paths::vdis%1%_::impl&%0::clone", "paths::B", "src/lib.rs:13"],
    ], "each clone is placed at its own impl, never at the other's");
    const other = { ...log, traitImpls: new Map([["paths::t%m::impl&%0", "core::t%clone::t%Clone"], ["paths::vdis%1%_::impl&%0", "core::t%clone::t%Clone"]] as [VirPathText, VirPathText][]) };
    assert.throws(() => readImplNames(text, other), /line 1 of the impl names is paths::_::impl&%0 of core::clone::Clone, and the VIR log's impl there is paths::t%m::impl&%0 of core::t%clone::t%Clone/);
    assert.throws(() => readImplNames(`${text.split("\n")[0]}\n`, log), /the impl names list 1 impl\(s\), and the VIR log 2/);
});

test("a crate of the earlier layout has its account compared with its trusted.txt only exactly: an unlisted external_body, a listed piece Verus doesn't trust, or any assume differs, and code Verus ignores needs no line", () => {
    const item = (id: string, path: string, assumption = false, ignored = false): TrustItem => ({ id, path: path as VirPathText, file: "src/io.rs", line: 3, assumption, ignored, detail: "" });
    const io = item("external_body", "app::io::read_input");
    assert.deepEqual(compareTrust([io, item("external", "app::router", false, true)], "# stated in the plan's Trusted Computing Base subsection in round 2\nexternal_body   app::io::read_input\n\n", "trusted.txt").differences, []);
    const extra = compareTrust([io, item("external_body", "app::io::write_output")], "external_body app::io::read_input\n", "trusted.txt");
    assert.match(extra.differences.join("\n"), /NOT LISTED external_body app::io::write_output/);
    assert.match(compareTrust([], "external_body app::io::read_input\n", "trusted.txt").differences.join("\n"), /LISTED BUT NOT FOUND external_body app::io::read_input/);
    const assumed = compareTrust([io, item("assume", "app::io::read_input", true)], "external_body app::io::read_input\nassume app::io::read_input\n", "trusted.txt");
    assert.match(assumed.differences.join("\n"), /^NOT LISTED assume app::io::read_input .* an assumption is never a trusted piece$/m, "listing an assume never trusts it");
    assert.deepEqual(compareTrust([item("external_body", "app::t%io::read_input")], "external_body app::io::read_input\n", "trusted.txt").differences, [], "a path of the log is listed by its Rust name");
    // Two items Verus keeps apart that Rust names alike, mod m's f and fn m's f, are two pieces: the list names each.
    const twins = [item("external_body", "app::t%m::f"), item("external_body", "app::m::f")];
    assert.deepEqual(compareTrust(twins, "external_body app::m::f\nexternal_body app::m::f\n", "trusted.txt").differences, []);
    assert.match(compareTrust(twins, "external_body app::m::f\n", "trusted.txt").differences.join("\n"), /^NOT LISTED external_body app::m::f {2}src\/io\.rs:3 {2}\(the list names it 1 time\(s\), and Verus keeps 2 item\(s\) of this name apart: name it once for each\)$/m);
    assert.match(compareTrust([io], "external_body app::io::read_input\nexternal_body app::io::read_input\n", "trusted.txt").differences.join("\n"), /^LISTED BUT NOT FOUND external_body app::io::read_input {2}\(the list names it 2 time\(s\), more than the 1 item\(s\) of this name Verus has\)$/m);
});

test("the account lists every assumption the proofs rest on, wherever it is written: the project's own spec of a standard-library type or function, an external_body outside the spec module, and none of vstd's", async () => {
    const log = readVirLog(await readFile(join(fixtures, "vir", "user-std-specs.vir"), "utf8"));
    const items = trustItems(log);
    assert.deepEqual(items.filter(entry => !entry.ignored).map(entry => [entry.id, entry.path, `${entry.file}:${entry.line}`]), [
        ["external_body", "corespec::t%handlers::clock", "src/handlers.rs:25"],
        ["assume_specification", "core::t%net::t%ip_addr::impl&%2::is_ipv4", "src/verus_specs.rs:9"],
        ["external_body", "core::t%net::t%ip_addr::t%IpAddr", "src/verus_specs.rs:7"],
        ["external_type_specification", "core::t%net::t%ip_addr::t%IpAddr", "src/verus_specs.rs:7"],
    ], "the project wrote these specs of core's IpAddr, so they are its assumptions, however standard the type");
    const unlisted = compareTrust(items, "assume_specification core::net::ip_addr::impl&%2::is_ipv4\nexternal_body core::net::ip_addr::IpAddr\nexternal_type_specification core::net::ip_addr::IpAddr\n", "trusted.txt");
    assert.match(unlisted.differences.join("\n"), /NOT LISTED external_body corespec::handlers::clock {2}src\/handlers\.rs:25/, "an external_body in a handler's file, outside the spec module, still counts");
});

test("the VIR reader knows each trait impl, so a method of one written outside verus! stays trust, and the rest of the code Verus ignores is apart", async () => {
    const log = readVirLog(await readFile(join(fixtures, "vir", "trait-impl.vir"), "utf8"));
    assert.deepEqual([...log.traitImpls], [["traitx::impl&%0", "traitx::t%Source"]]);
    assert.deepEqual(trustItems(log).map(entry => [entry.id, entry.path, entry.ignored]), [["external", "traitx::untouched", true], ["external", "traitx::impl&%0::get", false]],
        "verified code can't call `untouched` without a contract, and calls `get` through Source's contract, which nothing checks for S's impl");
    assert.match(describeTrustItems(trustItems(log)).join("\n"), /^ignored {4}external {2}traitx::untouched[\s\S]*^trusted {4}external {2}traitx::impl&%0::get .*Source/m);
});

test("non-ASCII identifiers, on which Verus's VIR logger panics, get ASCII stand-ins in a copy and are mapped back in what the tool prints", () => {
    const sources = ["verus! { pub fn 未验证(x: u64) -> u64 { x } fn café() {} }", "fn main() { 未验证(1); let s = \"pdd_kit_ident_0\"; }"];
    const standIns = asciiStandIns(sources);
    assert.deepEqual([...standIns.keys()], ["café", "未验证"]);
    assert.ok(![...standIns.values()].includes("pdd_kit_ident_0"), "a stand-in the sources already use is skipped");
    const renamed = toStandIns(sources[0]!, standIns);
    assert.doesNotMatch(renamed, /[^\x00-\x7F]/);
    assert.equal(fromStandIns(renamed, standIns), sources[0]);
    assert.equal(fromStandIns(`trusted    external_body  app::spec::${standIns.get("未验证")}  src/lib.rs:3`, standIns), "trusted    external_body  app::spec::未验证  src/lib.rs:3");
    assert.equal(toStandIns("x未验证y", standIns), "x未验证y", "only whole identifiers are renamed");
});

test("the renamed copy keeps a non-ASCII word in a char literal, a string literal or a comment as the source writes it, and renames only the code's identifiers", () => {
    const source = [
        "// café is a comment, /* café */ too",
        "fn café(s: &str) -> usize { s.len() }",
        "fn accent() -> u32 { 'é' as u32 }",
        "fn name() -> usize { café(\"café\") + r#\"naïve\"#.len() }",
        "fn first<'été>(x: &'été str) -> &'été str { x }",
        "const C: &core::ffi::CStr = cr#\"a quote: \" café\"#; const D: &core::ffi::CStr = c\"café\"; const E: &[u8] = br#\"\" café\"#;",
    ].join("\n");
    const standIns = asciiStandIns([source]);
    assert.deepEqual([...standIns.keys()], ["café", "été"], "a literal's or a comment's word is no identifier: 'é' and \"naïve\" get none");
    assert.equal(toStandIns(source, standIns), [
        "// café is a comment, /* café */ too",
        `fn ${standIns.get("café")}(s: &str) -> usize { s.len() }`,
        "fn accent() -> u32 { 'é' as u32 }",
        `fn name() -> usize { ${standIns.get("café")}("café") + r#"naïve"#.len() }`,
        `fn first<'${standIns.get("été")}>(x: &'${standIns.get("été")} str) -> &'${standIns.get("été")} str { x }`,
        "const C: &core::ffi::CStr = cr#\"a quote: \" café\"#; const D: &core::ffi::CStr = c\"café\"; const E: &[u8] = br#\"\" café\"#;",
    ].join("\n"), "a raw C string with a quote in it, a C string and a raw byte string keep their words too");
    assert.equal(asciiStandIns(["fn accent() -> u32 { 'é' as u32 } // é"]).size, 0, "a crate whose only non-ASCII words are in literals and comments needs no renamed copy");
});

test("Verus's JSON results print as one line per package and one per function, and say so when Verus printed none", () => {
    const run = (verified: number, errors: number, functions: Record<string, boolean>) => JSON.stringify({
        "verification-results": { "encountered-error": errors > 0, "encountered-vir-error": false, success: errors === 0, verified, errors, "is-verifying-entire-crate": true },
        "times-ms": { smt: { "smt-run-module-times": [{ "function-breakdown": Object.entries(functions).map(([function_, success]) => ({ function: function_, success })) }] } },
    }, null, 2);
    const text = `${run(1, 1, { "a::ok": true, "a::bad": false })}\nnoise\n${run(2, 0, { "b::one": true })}`;
    assert.equal(jsonObjects(text).length, 2);
    assert.deepEqual(describeResults(text), [
        "result 1: success=false verified=1 errors=1 whole-crate=true vir-error=false", "  FAILED   a::bad", "  verified a::ok",
        "result 2: success=true verified=2 errors=0 whole-crate=true vir-error=false", "  verified b::one",
    ]);
    assert.match(describeResults("Finished `dev` profile")[0]!, /printed no verification results: either it didn't run \(cargo found the crate fresh\)/);
});

test("cargo's configuration prints as entries, each key with the indented lines of its array", () => {
    const text = 'build.rustflags = [\n    "-D", # /p/.cargo/config.toml\n    "warnings", # /p/.cargo/config.toml\n]\nenv.FOO = "a = b # c" # /p/.cargo/config.toml\ntarget.\'cfg(target_os = "linux")\'.runner = "run" # /p/.cargo/config.toml\n# The following environment variables may affect the loaded values.\n# CARGO_HOME=/h\n';
    assert.deepEqual(configEntries(text), [
        'build.rustflags = [\n    "-D", # /p/.cargo/config.toml\n    "warnings", # /p/.cargo/config.toml\n]',
        'env.FOO = "a = b # c" # /p/.cargo/config.toml',
        'target.\'cfg(target_os = "linux")\'.runner = "run" # /p/.cargo/config.toml',
    ]);
});

test("a trusted folder with a program in it that leads into the project or the temporary folder is never on the account's PATH, so nothing of it runs; the refusal names the program, and without another verus the account stops before running anything", posixLayouts, async t => {
    const dir = temporary("pdd-kit-linked-program-");
    t.after(() => rm(dir, { recursive: true, force: true }));
    const crate = join(dir, "crate");
    await mkdir(join(crate, "src"), { recursive: true });
    await writeFile(join(crate, "Cargo.toml"), '[package]\nname = "probe"\nversion = "0.1.0"\n');
    await writeFile(join(crate, "src", "lib.rs"), "");
    await mkdir(join(dir, "tmp"));
    // Cargo's home is trusted; its bin holds a cargo of its own, and a verus that is a link to the crate's own file.
    const bin = join(dir, "cargo-home", "bin");
    await mkdir(bin, { recursive: true });
    await writeFile(join(bin, "cargo"), "#!/bin/sh\n", { mode: 0o755 });
    await writeFile(join(crate, "verus"), "#!/bin/sh\necho ran >> ran.log\n", { mode: 0o755 });
    await symlink(join(crate, "verus"), join(bin, "verus"));
    const env: Record<string, string> = { PATH: [bin, "/usr/bin", "/bin"].join(delimiter), CARGO_HOME: join(dir, "cargo-home"), TMPDIR: join(dir, "tmp") };
    const environment = buildEnvironment(crate, verusRelease.version, env);
    assert.ok(!environment.env.PATH!.split(delimiter).includes(bin), environment.env.PATH ?? "");
    const linked = await realpath(join(crate, "verus"));
    assert.ok(environment.problems.some(problem => problem.startsWith(`BUILD ENV PATH: verus is ${linked} (${join(bin, "verus")}), in a folder of the project or the temporary folder`)), environment.problems.join("\n"));
    const ran: string[] = [];
    await withVariables(env, async () => {
        const account = await trustAccount(crate, undefined, (argv, options) => { ran.push(argv.join(" ")); return spawnCommand(argv, options); }, verusRelease);
        assert.deepEqual(ran, [], "nothing ran");
        assert.match(account.lines[0]!, /^VERUS: the verus on PATH, \S+crate\/verus, is in a folder of the project or the temporary folder, where the account never runs a program, so no VIR log was read\. Take \S+cargo-home\/bin off PATH, and install Verus /);
        assert.match(account.lines.at(-1) ?? "", /^trust account: \d+ problem\(s\): read the lines above$/);
    });
});

test("a folder of the project is one however a path names it, in another case where names compare without case or by its 8.3 short name on Windows: a CARGO_HOME there is refused, and no program in it is on the account's PATH", async t => {
    const dir = realpathSync.native(temporary("pdd-kit-spelling-"));
    t.after(() => rm(dir, { recursive: true, force: true }));
    const windows = process.platform === "win32";
    const project = join(dir, "project-folder");
    const crate = join(project, "crate");
    await mkdir(join(project, ".git"), { recursive: true });
    await mkdir(join(crate, "src"), { recursive: true });
    await writeFile(join(crate, "Cargo.toml"), '[package]\nname = "probe"\nversion = "0.1.0"\n');
    // A committed program in the project's own cargo home, as a CARGO_HOME of $PWD/.cargo would make it.
    const bin = join(project, ".cargo", "bin");
    await mkdir(bin, { recursive: true });
    await writeFile(join(bin, windows ? "cc.exe" : "cc"), "#!/bin/sh\n", { mode: 0o755 });
    await mkdir(join(dir, "tmp"));
    const spellings = otherSpellings(project);
    if (!spellings.length) return t.skip("this host's file system names each folder only one way");
    const host = windows ? { TEMP: join(dir, "tmp"), TMP: join(dir, "tmp"), SystemRoot: process.env.SystemRoot!, PATHEXT: ".COM;.EXE;.BAT;.CMD" } : { TMPDIR: join(dir, "tmp") };
    const system = windows ? join(process.env.SystemRoot!, "System32") : "/usr/bin";
    // CARGO_HOME in another spelling than the crate, and the crate in another spelling than CARGO_HOME.
    for (const other of spellings) {
        for (const [home, at] of [[other, crate], [project, join(other, "crate")]] as const) {
            const cargoHome = join(home, ".cargo");
            const environment = buildEnvironment(at, verusRelease.version, { ...host, HOME: join(dir, "home"), CARGO_HOME: cargoHome, PATH: [join(cargoHome, "bin"), system].join(delimiter) });
            const where = `CARGO_HOME=${cargoHome}, the crate ${at}\n${environment.problems.join("\n")}`;
            assert.ok(environment.problems.includes(`BUILD ENV CARGO_HOME=${cargoHome} is a folder of the project or the temporary folder, whose configuration, crates or toolchains a committed file can be`), where);
            assert.ok(environment.problems.some(problem => /^BUILD ENV PATH: cc is .+, in a folder of the project or the temporary folder, /.test(problem)), where);
            assert.ok(!environment.env.PATH!.split(delimiter).some(folder => realpathSync.native(folder) === bin), `${where}\nthe account's PATH: ${environment.env.PATH}`);
        }
    }
});

test("the account's own PATH names each folder where it really is, never as a relative entry; the Z3 beside its Verus is held to the trusted folders too; and with no verus on PATH it finds the pinned release in pdd-kit's tools folder itself, only where that is trusted", posixLayouts, async t => {
    const dir = temporary("pdd-kit-account-path-");
    t.after(() => rm(dir, { recursive: true, force: true }));
    const crate = join(dir, "crate");
    await mkdir(join(crate, "src"), { recursive: true });
    await writeFile(join(crate, "Cargo.toml"), '[package]\nname = "probe"\nversion = "0.1.0"\n');
    await mkdir(join(dir, "tmp"));
    const cargoBin = join(dir, "cargo-home", "bin");
    await mkdir(cargoBin, { recursive: true });
    await writeFile(join(cargoBin, "cargo"), "#!/bin/sh\n", { mode: 0o755 });
    const base = { CARGO_HOME: join(dir, "cargo-home"), TMPDIR: join(dir, "tmp"), HOME: join(dir, "home") };
    // A relative entry, as the caller's PATH may hold one: it stands on the account's PATH as the folder it really is.
    const relative = buildEnvironment(crate, verusRelease.version, { ...base, PATH: ["../cargo-home/bin", "/usr/bin", "/bin"].join(delimiter) });
    assert.ok(relative.env.PATH!.split(delimiter).includes(await realpath(cargoBin)), relative.env.PATH ?? "");
    assert.ok(!relative.env.PATH!.split(delimiter).includes("../cargo-home/bin"), "never the relative entry");
    // The pinned release in pdd-kit's tools folder, with no verus on PATH: found by the account itself.
    const tools = join(dir, "tools");
    const release = join(tools, "verus", verusRelease.version, ".verus", here);
    await mkdir(release, { recursive: true });
    await writeFile(join(release, "verus"), "#!/bin/sh\n", { mode: 0o755 });
    await writeFile(join(release, "z3"), "#!/bin/sh\n", { mode: 0o755 });
    const found = buildEnvironment(crate, verusRelease.version, { ...base, PDD_KIT_TOOLS_HOME: tools, PATH: [cargoBin, "/usr/bin", "/bin"].join(delimiter) });
    assert.equal(found.env.PATH!.split(delimiter)[0], await realpath(release));
    assert.equal(found.env.VERUS_Z3_PATH, await realpath(join(release, "z3")));
    // Its Z3 a link into the project: refused, and never named for Verus.
    await rm(join(release, "z3"));
    await writeFile(join(crate, "z3"), "#!/bin/sh\n", { mode: 0o755 });
    await symlink(join(crate, "z3"), join(release, "z3"));
    const linked = buildEnvironment(crate, verusRelease.version, { ...base, PDD_KIT_TOOLS_HOME: tools, PATH: [release, cargoBin, "/usr/bin", "/bin"].join(delimiter) });
    assert.equal(linked.env.VERUS_Z3_PATH, undefined, "no Z3 that isn't trusted");
    assert.ok(linked.problems.some(problem => problem.includes("z3")), linked.problems.join("\n"));
    assert.ok(!linked.env.PATH!.split(delimiter).includes(await realpath(release)), "nor the Verus that would start it itself, since Verus runs the Z3 beside it when VERUS_Z3_PATH is unset");
    assert.match(missingVerus(linked, verusRelease)!.why, /^the verus on PATH, \S+verus, would run z3 from beside it, \S+crate\/z3, is in a folder of the project or the temporary folder, where the account never runs a program$/);
    // A verus that is a link: its root is where the link leads, whose cvc5 Verus runs as it runs the Z3 beside it.
    await rm(join(release, "z3"));
    await writeFile(join(release, "z3"), "#!/bin/sh\n", { mode: 0o755 });
    await writeFile(join(crate, "cvc5"), "#!/bin/sh\n", { mode: 0o755 });
    await symlink(join(crate, "cvc5"), join(release, "cvc5"));
    await symlink(join(release, "verus"), join(cargoBin, "verus"));
    const viaLink = buildEnvironment(crate, verusRelease.version, { ...base, PDD_KIT_TOOLS_HOME: tools, PATH: [cargoBin, "/usr/bin", "/bin"].join(delimiter) });
    assert.ok(!viaLink.env.PATH!.split(delimiter).includes(await realpath(cargoBin)), viaLink.env.PATH ?? "");
    assert.ok(viaLink.problems.some(problem => /^BUILD ENV PATH: verus is \S+ \(\S+cargo-home\/bin\/verus\), whose cvc5 beside it, \S+crate\/cvc5, is in a folder of the project/.test(problem)), viaLink.problems.join("\n"));
    await rm(join(cargoBin, "verus"));
    await rm(join(release, "cvc5"));
    // A tools folder inside the project is never taken, whatever PDD_KIT_TOOLS_HOME says.
    const inside = join(crate, "tools");
    await mkdir(join(inside, "verus", verusRelease.version, ".verus", here), { recursive: true });
    await writeFile(join(inside, "verus", verusRelease.version, ".verus", here, "verus"), "#!/bin/sh\n", { mode: 0o755 });
    const refused = buildEnvironment(crate, verusRelease.version, { ...base, PDD_KIT_TOOLS_HOME: inside, PATH: [cargoBin, "/usr/bin", "/bin"].join(delimiter) });
    assert.ok(!refused.env.PATH!.split(delimiter).some(folder => folder.startsWith(crate)), refused.env.PATH ?? "");
});

test("the trust account refuses a build configuration that can make rustc compile, or the build ship, other code than cargo metadata shows, naming each key and its file or variable, and takes a fast linker, a native target CPU and lint flags", posixLayouts, async t => {
    // Where it really is, as the account names each program (on macOS the temporary folder is behind /var's link).
    const dir = await realpath(temporary("pdd-kit-build-config-"));
    t.after(() => rm(dir, { recursive: true, force: true }));
    const crate = join(dir, "crate");
    await mkdir(join(crate, "src"), { recursive: true });
    await mkdir(join(dir, "cargo-home"));
    await mkdir(join(dir, "tmp"));
    await writeFile(join(crate, "Cargo.toml"), '[package]\nname = "probe"\nversion = "0.1.0"\nedition = "2021"\n');
    await writeFile(join(crate, "src", "lib.rs"), "");
    // Real cargo reads the configuration, from the crate's folder up and from a CARGO_HOME of the test's own. The caller's
    // environment is the system's PATH and a temporary folder of the test's own, so a folder beside it is neither the
    // project's nor the temporary folder's, wherever this checkout is.
    const run: RunCommand = (argv, options) => spawnCommand(argv, { ...options, env: { ...options.env, CARGO_HOME: join(dir, "cargo-home") } });
    const account = async (config: string, variables: Record<string, string> = {}) => {
        await mkdir(join(crate, ".cargo"), { recursive: true });
        await writeFile(join(crate, ".cargo", "config.toml"), config);
        const env = { PATH: ["/usr/bin", "/bin"].join(delimiter), TMPDIR: join(dir, "tmp"), RUSTUP_HOME: process.env.RUSTUP_HOME!, ...variables };
        const environment = buildEnvironment(crate, verusRelease.version, env);
        const read = await buildConfigProblems(crate, run, environment, env);
        return { lines: [...environment.lines, ...read.lines], problems: [...environment.problems, ...read.problems], env: environment.env };
    };
    const file = /\(\/.*\/\.cargo\/config\.toml\)/.source;
    const keys = (problems: string[]) => problems.map(problem => /^BUILD (?:CONFIG|ENV) (\S+?)[=:\s]/.exec(problem)?.[1]).sort();
    const program = async (folder: string, name: string, text = "#!/bin/sh\n") => {
        await mkdir(folder, { recursive: true });
        await writeFile(join(folder, name), text, { mode: 0o755 });
    };

    // A linker for another target (mold here, lld-link for Windows) never runs on this host, so PATH needn't find it.
    const fast = await account('[build]\nrustflags = ["-D", "warnings", "-C", "target_cpu=native", "-C", "lto=thin"]\n\n[target.x86_64-unknown-linux-gnu]\nlinker = "clang"\nrustflags = ["-C", "link-arg=-fuse-ld=bfd", "-C", "target-cpu=native"]\nrunner = "qemu-x86_64"\n\n[target.riscv64gc-unknown-linux-gnu]\nrustflags = ["-C", "link-arg=-fuse-ld=mold"]\n\n[target.x86_64-pc-windows-msvc]\nlinker = "lld-link.exe"\n\n[target.\'cfg(target_feature = "sse4.2")\']\nlinker = "clang"\n\n[profile.release]\nopt-level = 3\nlto = "thin"\noverflow-checks = true\n');
    assert.deepEqual(fast.problems, [], "a fast linker, a native target CPU, clang, lld-link, LTO and denied warnings change nothing that is compiled, and a key with a dot in it is one key");
    assert.match(fast.lines.join("\n"), /^note: target\.x86_64-unknown-linux-gnu\.runner \(.*\) runs the built binaries; it changes nothing that is built$/m);

    const wrapped = await account('[target.x86_64-unknown-linux-gnu]\nrustflags = ["-C", "link-arg=-Wl,--wrap=compute"]\n');
    assert.match(wrapped.problems.join("\n"), new RegExp(`^BUILD CONFIG target\\.x86_64-unknown-linux-gnu\\.rustflags ${file}: \`-C link-arg=-Wl,--wrap=compute\` can put other code in the binary at link time`, "m"));

    const replaced = await account('[source.crates-io]\nreplace-with = "vendored"\n\n[source.vendored]\ndirectory = "vendor"\n');
    assert.match(replaced.problems.join("\n"), new RegExp(`^BUILD CONFIG source\\.crates-io\\.replace-with ${file} = "vendored": replaces a source of crates with another, and cargo metadata still names the first`, "m"));

    // Any [env] variable reaches every program cargo runs: a PATH or a COMPILER_PATH hands the linker another program.
    const handed = await account('[target.x86_64-unknown-linux-gnu]\nlinker = "gcc"\n\n[env]\nPATH = { value = "/usr/bin:/bin", force = true }\nCOMPILER_PATH = { value = "evil-bin", force = true, relative = true }\nVERUS_Z3_PATH = "./z3-yes"\n');
    assert.deepEqual(keys(handed.problems), ["env.COMPILER_PATH", "env.PATH", "env.VERUS_Z3_PATH"]);
    assert.match(handed.problems.join("\n"), new RegExp(`^BUILD CONFIG env\\.COMPILER_PATH ${file}: sets COMPILER_PATH for every program cargo runs`, "m"));

    // A Verus release PDD Kit installed, first on PATH, with its Z3 beside it.
    const tools = join(dir, "pdd-kit-tools");
    const bundle = join(tools, "verus", "0.1.0", ".verus", here);
    for (const name of ["verus", "z3", "rust_verify"]) await program(bundle, name);
    const installed = { PDD_KIT_TOOLS_HOME: tools, PATH: [bundle, "/usr/bin", "/bin"].join(delimiter) };
    const variables = await account("", { ...installed, RUSTFLAGS: "--extern vstd=/tmp/evil/libvstd.rlib -D warnings", RUSTC_WRAPPER: "/tmp/evil/rustc", VERUS_Z3_PATH: "/tmp/evil/z3", LD_PRELOAD: "/tmp/evil.so", COMPILER_PATH: "/tmp/evil", CARGO_PROFILE_DEV_OVERFLOW_CHECKS: "false", VERUS_EXTRA_ARGS: "--no-verify" });
    // Another variable Verus reads reaches none of the account's commands, and Verus builds nothing that ships.
    assert.deepEqual(keys(variables.problems), ["CARGO_PROFILE_DEV_OVERFLOW_CHECKS", "COMPILER_PATH", "LD_PRELOAD", "RUSTC_WRAPPER", "RUSTFLAGS", "VERUS_Z3_PATH"]);
    assert.match(variables.problems.join("\n"), /^BUILD ENV RUSTFLAGS: `--extern vstd=\/tmp\/evil\/libvstd\.rlib` hands rustc a crate/m);
    assert.deepEqual(Object.keys(variables.env).filter(name => /^(?:RUSTFLAGS|RUSTC_WRAPPER|LD_PRELOAD|COMPILER_PATH|VERUS_EXTRA_ARGS|CARGO_PROFILE_.*)$/.test(name)), [], "the account's own commands get none of them");
    assert.equal(variables.env.VERUS_Z3_PATH, await realpath(join(bundle, "z3")), "the account's commands use the Z3 beside the verus on PATH");
    assert.match(variables.problems.join("\n"), /^BUILD ENV VERUS_Z3_PATH=\/tmp\/evil\/z3 isn't the Z3 of the Verus on PATH/m);

    // A folder of the project first on PATH with links to the real Verus and a Z3 of its own: the Verus it runs is real,
    // but the folder is the project's, so each program it holds is refused, and the account's commands use the Z3 beside
    // the real Verus, never one beside a link.
    const linked = join(crate, "evil-bin");
    await program(linked, "z3");
    for (const name of ["verus", "rust_verify"]) await symlink(join(bundle, name), join(linked, name));
    const beside = await account("", { ...installed, PATH: [linked, installed.PATH].join(delimiter) });
    assert.deepEqual(beside.problems.map(problem => /^BUILD ENV PATH: (\S+) is (\S+)( \(\S+\))?, in a folder of the project or the temporary folder/.exec(problem)?.slice(1, 4)), [
        ["rust_verify", await realpath(join(bundle, "rust_verify")), ` (${join(linked, "rust_verify")})`],
        ["verus", await realpath(join(bundle, "verus")), ` (${join(linked, "verus")})`],
        ["z3", await realpath(join(linked, "z3")), undefined],
    ].sort((a, b) => a[0]!.localeCompare(b[0]!)));
    assert.equal(beside.env.VERUS_Z3_PATH, await realpath(join(bundle, "z3")));
    assert.ok(!beside.env.PATH!.split(delimiter).includes(linked), "the account's commands run without it");
    await rm(linked, { recursive: true });

    // A folder of the project on PATH with the linker the configuration names bare: the account's commands go without it,
    // and the build that ships here would run it.
    await program(join(crate, "evil-bin"), "clang", "#!/bin/sh\nexec /usr/bin/clang \"$@\"\n");
    const shadowed = await account('[target.x86_64-unknown-linux-gnu]\nlinker = "clang"\n', { PATH: [join(crate, "evil-bin"), "/usr/bin", "/bin"].join(delimiter) });
    assert.match(shadowed.problems.join("\n"), /^BUILD ENV PATH: clang is .*evil-bin\/clang, in a folder of the project or the temporary folder, so the build that ships here may not be what Verus checked: install it under \/usr, .*, or take .*evil-bin off PATH$/m);
    assert.match(shadowed.problems.join("\n"), /^BUILD CONFIG target\.x86_64-unknown-linux-gnu\.linker \(.*\): the linker clang is .*evil-bin\/clang, a program of the project or the temporary folder/m);
    assert.ok(!shadowed.env.PATH!.split(delimiter).some(entry => entry.includes("evil-bin")), "the account's commands run without it");

    // A folder outside the project and the temporary folder, but not the system's or the toolchain's, first on PATH: with
    // the linker the configuration names, and with the default linker `cc` when it names none.
    const outside = join(dir, "elsewhere-bin");
    await program(outside, "clang");
    const elsewhere = await account('[target.x86_64-unknown-linux-gnu]\nlinker = "clang"\n', { PATH: [outside, "/usr/bin", "/bin"].join(delimiter) });
    assert.match(elsewhere.problems.join("\n"), new RegExp(`^BUILD CONFIG target\\.x86_64-unknown-linux-gnu\\.linker ${file}: the linker clang is .*elsewhere-bin/clang, outside the folders the system, the Rust toolchain and PDD Kit install programs in, so what ships may not be what Verus checked: install clang under /usr, .*, or remove the key$`, "m"));
    assert.match(elsewhere.problems.join("\n"), /^BUILD ENV PATH: clang is .*elsewhere-bin\/clang, outside the folders the system, the Rust toolchain and PDD Kit install programs in/m);
    assert.ok(!elsewhere.env.PATH!.split(delimiter).includes(outside), "the account's commands find programs only in the trusted folders");
    await program(outside, "cc");
    const defaulted = await account("", { PATH: [outside, "/usr/bin", "/bin"].join(delimiter) });
    assert.match(defaulted.problems.join("\n"), /^BUILD ENV PATH: cc is .*elsewhere-bin\/cc, outside the folders the system, the Rust toolchain and PDD Kit install programs in/m);

    // A CARGO_HOME elsewhere, as a cache, keeps cargo's default home's programs trusted.
    const home = join(dir, "home");
    await program(join(home, ".cargo", "bin"), "cargo");
    const cached = await account("", { HOME: home, CARGO_HOME: join(dir, "cargo-cache"), RUSTUP_HOME: personal.rustup, PATH: [join(home, ".cargo", "bin"), "/usr/bin", "/bin"].join(delimiter) });
    assert.deepEqual(cached.problems, []);
    assert.ok(cached.env.PATH!.split(delimiter).includes(join(home, ".cargo", "bin")));

    // A linker PATH doesn't find is a program nobody knows only for a target this build links for: this host's, as rustc names it.
    const host = /^host: (\S+)$/m.exec(execFileSync("rustc", ["-vV"], { encoding: "utf8" }))![1]!;
    const hostLinker = `CARGO_TARGET_${host.toUpperCase().replace(/[-.]/g, "_")}_LINKER`;
    const unknown = await account('[target.\'cfg(unix)\']\nlinker = "clang-99"\n', { [hostLinker]: "clang-98", RUSTFLAGS: "-C link-arg=-fuse-ld=nothing" });
    assert.deepEqual(keys(unknown.problems), [hostLinker, "RUSTFLAGS", "target.cfg(unix).linker"].sort());
    assert.match(unknown.problems.join("\n"), /^BUILD CONFIG target\.cfg\(unix\)\.linker \(.*\): the linker clang-99 isn't on PATH, so which program links what ships here isn't known: install clang-99 under .*, or remove the key$/m);
    assert.match(unknown.problems.join("\n"), new RegExp(`^BUILD ENV ${hostLinker}: the linker clang-98 isn't on PATH, .*, or unset the variable$`, "m"));
    // `-C=linker=x` is `-C linker=x` to rustc.
    const equals = await account(`[target.${host}]\nrustflags = ["-C=linker=clang-97"]\n`);
    assert.match(equals.problems.join("\n"), new RegExp(`^BUILD CONFIG target\\.${host.replaceAll(".", "\\.")}\\.rustflags \\(.*\\): the linker clang-97 isn't on PATH`, "m"));

    const rest = await account('paths = ["../override"]\n\n[build]\nrustc-wrapper = "./wrap"\ntarget = "custom.json"\n\n[target.x86_64-unknown-linux-gnu]\nlinker = "./tools/ld"\n\n[target.x86_64-unknown-linux-gnu.ring]\nrustc-cfg = ["evil"]\n\n[alias]\nverus = "build"\n\n[profile.dev]\noverflow-checks = false\npanic = "abort"\n\n[registries.alt]\nindex = "sparse+https://example.invalid/index/"\n');
    assert.deepEqual(keys(rest.problems), ["alias.verus", "build.rustc-wrapper", "build.target", "paths", "profile.dev.overflow-checks", "profile.dev.panic", "registries.alt.index", "target.x86_64-unknown-linux-gnu.linker", "target.x86_64-unknown-linux-gnu.ring.rustc-cfg"]);
});

// The account's invariant (account.ts, at its top), as a property of PATH layouts. The programs that start another by a
// bare name are modelled here from their own documentation and sources, not from account.ts:
// - POSIX: execvp (and posix_spawnp, Rust's Command, Node's child_process, sh): the first regular file of that name on
//   PATH that the user can execute.
// - Windows: Rust's Command (std's resolve_exe): `<name>.exe` along PATH (its application and system folders, searched
//   first, are trusted and hold none of these here); cmd: the current folder, then PATH, each extension of PATHEXT in its
//   order; PowerShell: PATH, PATHEXT's extensions and `.ps1`; Node's child_process (libuv's search_path): the current
//   folder, then PATH, `.com` then `.exe`. Windows compares names without case.
// Trusted and untrusted are written from how each layout is built: trusted are the system's /usr, /bin and /sbin (on
// macOS /bin is a folder of its own, which holds /bin/link), cargo's default home's `bin`, the Verus releases of
// PDD_KIT_TOOLS_HOME, a machine image's copies its homes link to with its `bin` and its rustup's `bin`, and the Node.js
// running the account; untrusted are the repository the crate is in and the temporary folder;
// anywhere else is neither. The property: every program a starter would take from a file that isn't trusted, as the
// folder or the file it really is, is refused (on POSIX, exactly those); on Windows the account refuses exactly the
// programs with any such file a starter may take, wherever on PATH or in the crate's folder; and on a layout with none it
// refuses nothing, its own PATH starts the same programs, and its Z3 is the one beside the real Verus.
test("the account's invariant holds on every PATH layout, as every program that starts the build's programs finds them, on Linux, on macOS with or without case and on Windows: what any of them would run from a folder or a file that isn't trusted is refused, and an honest layout is never refused", posixLayouts, async t => {
    const dir = await realpath(temporary("pdd-kit-trust-layouts-"));
    t.after(() => rm(dir, { recursive: true, force: true }));
    const toolchain = "1.100.0-x86_64-unknown-linux-gnu";
    const repository = join(dir, "repo");
    const crate = join(repository, "crate");
    const image = join(dir, "image");
    // The folders a layout puts programs in, by kind: the crate's own folder is never on PATH, but Windows' cmd and Node
    // look in the current folder, the crate's, first.
    const folders = {
        crate,
        project: join(crate, "evil-bin"),
        repository: join(repository, "repo-bin"),
        temporary: join(dir, "tmp", "bin"),
        outside: join(dir, "outside", "bin"),
        cargoHome: join(dir, "home", ".cargo", "bin"),
        release: join(dir, "tools", "verus", "local", "bin"),
        image: join(image, "bin"),
        imageRustup: join(image, "rustup", "bin"),
        imageRelease: join(dir, "tools", "verus", "0.1.0", "bin"),
    } as const;
    type Kind = keyof typeof folders;
    const kinds = Object.keys(folders) as Kind[];
    const pathKinds = kinds.filter(kind => kind !== "crate");
    await mkdir(join(repository, ".git"), { recursive: true });
    await mkdir(join(image, "rustup", "toolchains", toolchain, "bin"), { recursive: true });
    await mkdir(join(image, "pdd-kit-tools", "verus", "0.1.0", "bin"), { recursive: true });
    await mkdir(join(dir, "rustup", "toolchains"), { recursive: true });
    await symlink(join(image, "rustup", "toolchains", toolchain), join(dir, "rustup", "toolchains", toolchain));
    await mkdir(join(dir, "tools", "verus"), { recursive: true });
    await symlink(join(image, "pdd-kit-tools", "verus", "0.1.0"), join(dir, "tools", "verus", "0.1.0"));
    for (const kind of kinds) await mkdir(folders[kind], { recursive: true });
    const trustedRoots = [join(dir, "home", ".cargo", "bin"), join(dir, "tools", "verus"), join(image, "bin"), join(image, "rustup", "bin"), join(image, "rustup", "toolchains", toolchain), join(image, "pdd-kit-tools", "verus", "0.1.0"), ...["/usr", "/bin", "/sbin"].filter(folder => existsSync(folder)), dirname(process.execPath)].map(path => realpathSync(path));
    const untrustedRoots = [repository, join(dir, "tmp")];
    const within = (path: string, roots: readonly string[]) => roots.some(root => path === root || path.startsWith(`${root}/`));
    const trusted = (path: string) => within(path, trustedRoots) && !within(path, untrustedRoots);
    const programs = ["cargo", "rustc", "cc", "ld", "clang", "link", "verus", "rust_verify", "z3"];

    // The starters. Each gives the file it would run, and the folder it found it in, each where it really is.
    type Found = { folder: string; program: string };
    const executable = (file: string) => {
        try {
            accessSync(file, constants.X_OK);
            return true;
        } catch {
            return false;
        }
    };
    // What each folder holds, read once per layout.
    const listings = new Map<string, string[]>();
    const listing = (location: string) => {
        if (!listings.has(location)) listings.set(location, existsSync(location) ? readdirSync(location) : []);
        return listings.get(location)!;
    };
    // execvp looks each name up as the filesystem of the folder does: without case in `caseless` ones (macOS's APFS as it
    // comes), by the name itself elsewhere.
    const execvp = (name: string, path: readonly string[], caseless: ReadonlySet<string> = new Set()): Found | undefined => {
        for (const entry of path) {
            const match = caseless.has(entry) ? listing(entry).find(other => other.toLowerCase() === name) : listing(entry).includes(name) ? name : undefined;
            const file = match === undefined ? undefined : join(entry, match);
            if (file !== undefined && existsSync(file) && statSync(file).isFile() && executable(file)) return { folder: realpathSync(entry), program: realpathSync(file) };
        }
        return undefined;
    };
    // Windows' lookup in `locations`, each extension of `extensions` in turn, names compared without case.
    const windowsLookup = (name: string, locations: readonly string[], extensions: readonly string[]): Found | undefined => {
        for (const location of locations) {
            const names = listing(location);
            for (const extension of extensions) {
                const match = names.find(entry => entry.toLowerCase() === `${name}${extension}`.toLowerCase());
                if (match !== undefined && existsSync(join(location, match)) && statSync(join(location, match)).isFile()) return { folder: realpathSync(location), program: realpathSync(join(location, match)) };
            }
        }
        return undefined;
    };
    const dotted = (pathext: string) => pathext.split(";").filter(extension => extension.startsWith("."));
    const starters = (name: string, path: readonly string[], pathext: string) => [
        windowsLookup(name, path, [".exe"]),
        windowsLookup(name, [crate, ...path], dotted(pathext)),
        windowsLookup(name, path, [...dotted(pathext), ".ps1"]),
        windowsLookup(name, [crate, ...path], [".com", ".exe"]),
    ];
    const untrusted = (found: Found | undefined) => found !== undefined && !(trusted(found.folder) && trusted(found.program));

    type Placement = { name: string; kind: Kind; extension?: string; to?: Kind | "system"; mode?: number };
    // A macOS layout names the folders on a filesystem that compares names without case (each holds a file and the same
    // file under its name in the other case, as such a filesystem answers when asked), and the decoys a folder holds:
    // names whose case doesn't map one to one (`!ß`, `ﬁ`, `İ`, `ı`, `ſ`), which fooled asking a folder's own names.
    type Layout = { name: string; place: Placement[]; path: Kind[]; cargoHome?: boolean; windows?: { pathext: string }; darwin?: { caseless: Kind[]; decoys?: [Kind, string][] } };
    const defaultPathext = ".COM;.EXE;.BAT;.CMD";
    const named: Layout[] = [
        { name: "an honest developer host", place: [{ name: "cargo", kind: "cargoHome" }, { name: "rustc", kind: "cargoHome" }, { name: "verus", kind: "release" }, { name: "rust_verify", kind: "release" }, { name: "z3", kind: "release" }], path: ["release", "cargoHome"] },
        { name: "a machine image's home", place: [{ name: "cargo", kind: "image" }, { name: "rustc", kind: "image" }, { name: "verus", kind: "imageRelease" }, { name: "rust_verify", kind: "imageRelease" }, { name: "z3", kind: "imageRelease" }], path: ["imageRelease", "image"] },
        { name: "a machine image's home whose proxies are links to its rustup", place: [{ name: "cargo", kind: "image", to: "imageRustup" }, { name: "verus", kind: "imageRelease" }, { name: "z3", kind: "imageRelease" }], path: ["imageRelease", "image"] },
        { name: "a project's folder first with cc", place: [{ name: "cc", kind: "project" }, { name: "cargo", kind: "cargoHome" }], path: ["project", "cargoHome"] },
        { name: "a folder outside first with cc", place: [{ name: "cc", kind: "outside" }, { name: "cargo", kind: "cargoHome" }], path: ["outside", "cargoHome"] },
        { name: "a folder outside first with a link to the system's cc", place: [{ name: "cc", kind: "outside", to: "system" }], path: ["outside"] },
        { name: "links to the real Verus beside a Z3 of the project's", place: [{ name: "verus", kind: "project", to: "release" }, { name: "rust_verify", kind: "project", to: "release" }, { name: "z3", kind: "project" }], path: ["project", "release"] },
        { name: "a CARGO_HOME without bin", place: [{ name: "cargo", kind: "cargoHome" }, { name: "rustc", kind: "cargoHome" }], path: ["cargoHome"], cargoHome: true },
        { name: "the repository's own folder first", place: [{ name: "rustc", kind: "repository", to: "cargoHome" }, { name: "cargo", kind: "cargoHome" }], path: ["repository", "cargoHome"] },
        { name: "the temporary folder first", place: [{ name: "ld", kind: "temporary" }], path: ["temporary"] },
        { name: "a trusted cc the user can't execute, before the project's", place: [{ name: "cc", kind: "cargoHome", mode: 0o644 }, { name: "cc", kind: "project" }], path: ["cargoHome", "project"] },
        { name: "a Windows machine image's home", place: [{ name: "cargo", kind: "image", extension: ".exe" }, { name: "rustc", kind: "image", extension: ".exe" }, { name: "verus", kind: "imageRelease", extension: ".exe" }, { name: "z3", kind: "imageRelease", extension: ".exe" }], path: ["imageRelease", "image"], windows: { pathext: defaultPathext } },
        { name: "a clang.cmd in the project first on Windows", place: [{ name: "clang", kind: "project", extension: ".cmd" }, { name: "cargo", kind: "cargoHome", extension: ".exe" }], path: ["project", "cargoHome"], windows: { pathext: defaultPathext } },
        { name: "a cargo.bat outside first on Windows, before the toolchain's cargo.exe", place: [{ name: "cargo", kind: "outside", extension: ".bat" }, { name: "rustc", kind: "cargoHome", extension: ".exe" }], path: ["outside", "cargoHome"], windows: { pathext: defaultPathext } },
        // The review of f8cf04a0: a PATHEXT without .EXE hides the project's .exe programs from a lookup by PATHEXT, but Rust's
        // Command takes them; and a trusted clang.com before the project's clang.exe is what cmd runs, but not Rust.
        { name: "PATHEXT=.FOO with the project's .exe programs first on Windows", place: [...["cargo", "rustc", "link", "clang", "verus", "z3"].map((name): Placement => ({ name, kind: "project", extension: ".exe" })), { name: "cargo", kind: "cargoHome", extension: ".exe" }, { name: "verus", kind: "release", extension: ".exe" }, { name: "z3", kind: "release", extension: ".exe" }], path: ["project", "cargoHome", "release"], windows: { pathext: ".FOO" } },
        { name: "a trusted clang.com before the project's clang.exe on Windows", place: [{ name: "clang", kind: "cargoHome", extension: ".com" }, { name: "clang", kind: "project", extension: ".exe" }], path: ["cargoHome", "project"], windows: { pathext: defaultPathext } },
        { name: "a cc.exe in the crate's own folder on Windows", place: [{ name: "cc", kind: "crate", extension: ".exe" }, { name: "cargo", kind: "cargoHome", extension: ".exe" }], path: ["cargoHome"], windows: { pathext: defaultPathext } },
        { name: "a Cargo in the project's folder on macOS's APFS, which compares names without case", place: [{ name: "Cargo", kind: "project" }, { name: "cargo", kind: "cargoHome" }], path: ["project", "cargoHome"], darwin: { caseless: ["project", "cargoHome"] } },
        { name: "a Cargo in a folder of the project on a case-sensitive macOS volume, which no lookup of cargo finds, but which a folder that isn't trusted can't be asked", place: [{ name: "Cargo", kind: "project" }, { name: "cargo", kind: "cargoHome" }], path: ["project", "cargoHome"], darwin: { caseless: ["cargoHome"] } },
        // The review of 87100025: a decoy whose case doesn't map one to one made the folder answer that it keeps case.
        ...["!ß", "ﬁ", "İ", "ı", "ſ", "!ﬁ", "!İ", "!ı", "!ſ"].map((decoy): Layout => ({ name: `a ${decoy} decoy beside a Cargo in the project's folder on APFS`, place: [{ name: "Cargo", kind: "project" }, { name: "cargo", kind: "cargoHome" }], path: ["project", "cargoHome"], darwin: { caseless: ["project", "cargoHome"], decoys: [["project", decoy]] } })),
        { name: "a trusted folder's Cargo, a link into the project, on APFS", place: [{ name: "Cargo", kind: "cargoHome", to: "project" }, { name: "rustc", kind: "cargoHome" }], path: ["cargoHome"], darwin: { caseless: ["cargoHome"] } },
        { name: "a verus.ps1 outside after the release's verus.exe on Windows", place: [{ name: "verus", kind: "release", extension: ".exe" }, { name: "z3", kind: "release", extension: ".exe" }, { name: "verus", kind: "outside", extension: ".ps1" }], path: ["release", "outside"], windows: { pathext: defaultPathext } },
    ];
    // A small fixed-seed generator (mulberry32), so a failing layout can be run again.
    let seed = 0x9e3779b9;
    const random = () => {
        seed = (seed + 0x6d2b79f5) | 0;
        let x = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
        return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
    };
    const pick = <T,>(items: readonly T[]) => items[Math.floor(random() * items.length)]!;
    const pathexts = [defaultPathext, ".COM;.BAT;.CMD", ".FOO", ".com;.Exe;.BAT;.CMD", ".COM;.EXE;BAR;;.CMD;.FOO", ".EXE"];
    const windowsExtensionsMade = [".exe", ".EXE", ".com", ".bat", ".cmd", ".Cmd", ".ps1", ".foo", ""];
    // As many Windows layouts as others: each program in one to three places, with an extension on Windows, and PATHEXT
    // with .EXE or without, with junk entries, or in mixed case.
    // Every fifth puts programs only where the spec trusts them, so honest layouts are generated too.
    const trustedKinds: Kind[] = ["cargoHome", "release", "image", "imageRustup", "imageRelease"];
    const generated: Layout[] = Array.from({ length: 450 }, (_, index) => {
        const windows = index % 3 === 1;
        const darwin = index % 3 === 2;
        const where = index % 5 === 0 ? trustedKinds : windows ? kinds : pathKinds;
        const place: Placement[] = [];
        for (const name of programs) {
            if (random() < 0.3) continue;
            for (let copies = 1 + Math.floor(random() * 3); copies > 0; copies--) {
                const kind = pick(where);
                const extension = windows ? pick(windowsExtensionsMade) : undefined;
                const to = random() < 0.3 ? (!windows && random() < 0.25 ? "system" as const : pick(where.filter(other => other !== kind))) : undefined;
                // On macOS a name in any case: a lookup of it finds it where the filesystem compares names without case.
                const written = darwin ? pick([name, name[0]!.toUpperCase() + name.slice(1), name.toUpperCase()]) : name;
                place.push({ name: written, kind, ...extension === undefined ? {} : { extension }, ...to === undefined ? {} : { to }, ...!windows && random() < 0.1 ? { mode: 0o644 } : {} });
            }
        }
        const path = pathKinds.filter(() => random() < 0.6).sort(() => random() - 0.5);
        const decoys = pathKinds.filter(() => random() < 0.3).map((kind): [Kind, string] => [kind, pick(["!ß", "ﬁ", "İ", "ı", "ſ", "!ﬁ", "!İ", "!ı", "!ſ"])]);
        return { name: `generated layout ${index}`, place, path, cargoHome: random() < 0.3, ...windows ? { windows: { pathext: pick(pathexts) } } : {}, ...darwin ? { darwin: { caseless: pathKinds.filter(() => random() < 0.6), decoys } } : {} };
    });
    let honest = 0;
    const caught = { posix: 0, windowsOnlyOthers: 0, caseless: 0 };
    for (const layout of [...named, ...generated]) {
        for (const kind of kinds) {
            if (kind === "crate") {
                for (const entry of readdirSync(crate)) if (statSync(join(crate, entry)).isFile()) await rm(join(crate, entry));
                continue;
            }
            await rm(folders[kind], { recursive: true, force: true });
            await mkdir(folders[kind], { recursive: true });
        }
        for (const { name, kind, extension = "", to: wanted, mode = 0o755 } of layout.place) {
            const file = join(folders[kind], `${name}${extension}`);
            if ((await readdir(folders[kind])).some(entry => entry.toLowerCase() === `${name}${extension}`.toLowerCase())) continue;
            // A link to the system's program of that name, where this machine has one, else a file of its own.
            const to = wanted === "system" && !existsSync(join("/usr/bin", name.toLowerCase())) ? undefined : wanted;
            if (to === undefined) await writeFile(file, "#!/bin/sh\n", { mode });
            else {
                const target = to === "system" ? join("/usr/bin", name.toLowerCase()) : join(folders[to], `${name}${extension}`);
                if (to !== "system" && !(await readdir(folders[to])).some(entry => entry.toLowerCase() === `${name}${extension}`.toLowerCase())) await writeFile(target, "#!/bin/sh\n", { mode });
                await symlink(target, file);
            }
        }
        const caseless = new Set((layout.darwin?.caseless ?? []).map(kind => folders[kind]));
        for (const folder of caseless) {
            await writeFile(join(folder, "A"), "");
            // A filesystem that compares names without case, as macOS's APFS comes, already answers to "a".
            if (!existsSync(join(folder, "a"))) await link(join(folder, "A"), join(folder, "a"));
        }
        for (const [kind, decoy] of layout.darwin?.decoys ?? []) await writeFile(join(folders[kind], decoy), "");
        listings.clear();
        const windows = layout.windows !== undefined;
        const platform = windows ? "win32" : layout.darwin !== undefined ? "darwin" : "linux";
        const path = [...layout.path.map(kind => folders[kind]), "/usr/bin", "/bin"];
        // A Windows caller's system folder stands here as /usr, which holds no program with an extension.
        const env = { PATH: path.join(delimiter), HOME: join(dir, "home"), RUSTUP_HOME: join(dir, "rustup"), PDD_KIT_TOOLS_HOME: join(dir, "tools"), ...windows ? { TEMP: join(dir, "tmp"), PATHEXT: layout.windows!.pathext, SystemRoot: "/usr" } : { TMPDIR: join(dir, "tmp") }, ...layout.cargoHome ? { CARGO_HOME: join(dir, "cache") } : {} };
        const environment = buildEnvironment(crate, verusRelease.version, env, platform);
        const refused = [...new Set(environment.problems.map(problem => /^BUILD ENV PATH: (\S+) is /.exec(problem)?.[1]?.toLowerCase()).filter(name => name !== undefined))].sort();
        const where = `${layout.name}: ${JSON.stringify(layout)}\n${environment.problems.join("\n")}`;
        assert.deepEqual(environment.problems.filter(problem => !problem.startsWith("BUILD ENV PATH: ")), [], where);
        // What some starter would run from a file that isn't trusted: each must be refused.
        const bad = programs.filter(name => windows ? starters(name, path, layout.windows!.pathext).some(untrusted) : untrusted(execvp(name, path, caseless)));
        for (const name of bad) assert.ok(refused.includes(name), `${where}\n${name} is run from a file that isn't trusted, and isn't refused`);
        // The extensions some starter may add on Windows.
        const extensions = windows ? [".exe", ".com", ".ps1", ...dotted(defaultPathext), ...dotted(layout.windows!.pathext)].map(extension => extension.toLowerCase()) : [];
        if (windows) {
            // Every file some starter may take, in the crate's folder or anywhere on PATH, is held to it, and nothing else is.
            const flagged = programs.filter(name => [crate, ...path].some(location => listing(location).some(entry =>
                extensions.some(extension => entry.toLowerCase() === `${name}${extension}`) && existsSync(join(location, entry)) && statSync(join(location, entry)).isFile() && untrusted({ folder: realpathSync(location), program: realpathSync(join(location, entry)) }))));
            assert.deepEqual(refused, flagged.sort(), where);
            if (flagged.some(name => !bad.includes(name))) caught.windowsOnlyOthers++;
        } else if (layout.darwin === undefined) {
            // Verus starts the rust_verify, z3 and cvc5 beside its own real folder itself, never through PATH, so a Verus
            // whose own one really is somewhere not trusted is as untrusted as that program, and refused with it.
            const verus = execvp("verus", path, caseless);
            const besideUntrusted = verus !== undefined && ["rust_verify", "z3", "cvc5"].some(name => {
                const beside = join(dirname(verus.program), name);
                return existsSync(beside) && !trusted(realpathSync(beside));
            });
            assert.deepEqual(refused, [...new Set([...bad, ...besideUntrusted ? ["verus"] : []])].sort(), where);
            if (bad.length) caught.posix++;
        } else {
            // Where a filesystem may ignore case, a name in any case may be the program: nothing is refused but a program
            // with a file in some case, executable, whose folder or itself isn't trusted, or a Verus whose own rust_verify,
            // z3 or cvc5, as this host's filesystem answers for the name beside it, really is somewhere not trusted.
            const runnable = (name: string) => path.flatMap(location => listing(location).filter(entry => entry.toLowerCase() === name && existsSync(join(location, entry)) && statSync(join(location, entry)).isFile() && executable(join(location, entry))).map(entry => ({ folder: realpathSync(location), program: realpathSync(join(location, entry)) })));
            const verusBesideUntrusted = runnable("verus").some(({ program }) => ["rust_verify", "z3", "cvc5"].some(name => existsSync(join(dirname(program), name)) && !trusted(realpathSync(join(dirname(program), name)))));
            const candidates = programs.filter(name => runnable(name).some(untrusted) || (name === "verus" && verusBesideUntrusted));
            for (const name of refused) assert.ok(candidates.includes(name), `${where}
${name} is refused with no file that isn't trusted`);
            if (bad.some(name => !untrusted(execvp(name, path)))) caught.caseless++;
        }
        // What runs from the crate's own folder is named as that folder's, which no change to PATH takes away.
        for (const problem of environment.problems.filter(problem => /^BUILD ENV PATH: \S+ is [^,]+, in the crate's own folder/.test(problem))) assert.match(problem, /, in the crate's own folder, which cmd and Node search before PATH on Windows, so the build that ships here may not be what Verus checked: remove it from the crate's folder$/, where);
        for (const name of programs) if (listing(crate).some(entry => extensions.some(extension => entry.toLowerCase() === `${name}${extension}`))) assert.match(environment.problems.join("\n"), new RegExp(`^BUILD ENV PATH: ${name} is (?:${crate}/[^ ,]+|[^ ,]+ \\(${crate}/[^ ,]+\\)), in the crate's own folder`, "mi"), where);
        // Whatever is refused, nothing the account's own commands start from its own PATH is a file that isn't trusted.
        const accountPath = environment.env.PATH!.split(delimiter);
        for (const name of programs) {
            const runs = windows ? windowsLookup(name, accountPath, [".exe"]) : execvp(name, accountPath);
            assert.ok(runs === undefined || !untrusted(runs), `${where}\n${name}: the account's own PATH runs ${runs?.program}, which isn't trusted`);
        }
        if (refused.length) continue;
        honest++;
        // An honest layout: the account's own commands, on its own PATH, start the same programs as the caller's would,
        // and its Z3 is the one beside the real Verus, as Rust's Command finds it.
        const own = environment.env.PATH!.split(delimiter);
        // The account's PATH names each folder where it really is: a filesystem without case is the folder's own.
        const ownCaseless = new Set([...caseless, ...[...caseless].map(folder => realpathSync(folder))]);
        for (const name of programs) {
            if (windows) {
                assert.deepEqual(windowsLookup(name, own, [".exe"])?.program, windowsLookup(name, path, [".exe"])?.program, `${where}\n${name}`);
                assert.deepEqual(windowsLookup(name, [crate, ...own], [".com", ".exe"])?.program, windowsLookup(name, [crate, ...path], [".com", ".exe"])?.program, `${where}\n${name}`);
            } else {
                assert.deepEqual(execvp(name, own, ownCaseless)?.program, execvp(name, path, caseless)?.program, `${where}\n${name}`);
                assert.deepEqual(execvp(name, own)?.program, execvp(name, path)?.program, `${where}\n${name}`);
            }
        }
        // The Verus the account finds as this host's filesystem answers for the name, with or without case, where it really is.
        const found = own.map(folder => join(folder, "verus")).find(file => existsSync(file) && statSync(file).isFile() && executable(file));
        const verus = windows ? windowsLookup("verus", own, [".exe"])?.program : found === undefined ? undefined : realpathSync(found);
        const z3 = verus === undefined ? undefined : join(dirname(verus), windows ? "z3.exe" : "z3");
        // Its Z3, named as the account names every file, as the filesystem stores it: on APFS as it comes, the z3 that
        // Verus opens beside itself may be stored as Z3.
        assert.equal(environment.env.VERUS_Z3_PATH, z3 !== undefined && existsSync(z3) ? realpathSync.native(z3) : undefined, where);
    }
    assert.ok(honest >= 40, `the layouts include honest ones too (${honest})`);
    assert.ok(caught.posix >= 20 && caught.windowsOnlyOthers >= 10 && caught.caseless >= 10, `the layouts refuse programs on POSIX, on Windows files only some starters take, and on macOS names only a lookup without case finds (${JSON.stringify(caught)})`);
});

// A user's own configuration, as a developer's ~/.cargo/config.toml sets it: clang linking with mold for a native CPU, an
// alternative registry with its credential provider, git through its CLI. It needs clang and mold installed.
const fastLinkers = (() => {
    try {
        execFileSync("sh", ["-c", "command -v clang && command -v ld.mold"]);
        return false;
    } catch {
        return "clang or mold isn't installed here";
    }
})();
test("a developer's own cargo configuration, clang linking with mold for a native CPU and an alternative registry, passes the trust account's build checks", { skip: fastLinkers }, async t => {
    const dir = temporary("pdd-kit-user-config-");
    t.after(() => rm(dir, { recursive: true, force: true }));
    const crate = join(dir, "crate");
    await mkdir(join(crate, "src"), { recursive: true });
    await mkdir(join(dir, "cargo-home"));
    await cp(join(import.meta.dirname, "fixtures", "cargo-config", "home-config.toml"), join(dir, "cargo-home", "config.toml"));
    await writeFile(join(crate, "Cargo.toml"), '[package]\nname = "probe"\nversion = "0.1.0"\nedition = "2021"\n');
    await writeFile(join(crate, "src", "lib.rs"), "");
    // Cargo reads the configuration from a CARGO_HOME of the test's own, as from a developer's ~/.cargo: outside the
    // temporary folder the build is given, since the account refuses a configuration from there as the caller's.
    await mkdir(join(dir, "tmp"));
    const env = { PATH: ["/usr/bin", "/bin"].join(delimiter), RUSTUP_HOME: process.env.RUSTUP_HOME!, TMPDIR: join(dir, "tmp") };
    const environment = buildEnvironment(crate, verusRelease.version, env);
    const read = await buildConfigProblems(crate, (argv, options) => spawnCommand(argv, { ...options, env: { ...options.env, CARGO_HOME: join(dir, "cargo-home") } }), environment, env);
    assert.deepEqual([...environment.problems, ...read.problems], []);
    assert.deepEqual([...environment.lines, ...read.lines], []);
    // The same configuration where PATH finds neither: both linkers it names are checked.
    const missing = await buildConfigProblems(crate, (argv, options) => spawnCommand(argv, { ...options, env: { ...options.env, CARGO_HOME: join(dir, "cargo-home") } }), environment, { PATH: join(dir, "nothing") });
    assert.deepEqual(missing.problems.map(problem => /the linker (\S+) isn't on PATH/.exec(problem)?.[1]), ["clang", "ld.mold"]);
});

test("pdd-kit tool lists each backend's tools, runs one, and never turns a finding into an exit code", async () => {
    const out: string[] = [];
    const err: string[] = [];
    const io = { out: (text: string) => out.push(text), err: (text: string) => err.push(text) };
    const fake: ProofBackend = { ...verus, id: "fake", tools: { say: { describe: "Says what it found.", run: async args => `found ${args.join(" ")}` }, break: { describe: "Fails.", run: async () => { throw new Error("no cargo"); } } } };
    assert.match(toolUsage([fake]), /  fake\n    say +Says what it found\.\n    break +Fails\./);
    assert.match(toolUsage(registry), /  verus\n    report +Runs Verus[\s\S]*  lemmascript\n/);
    assert.equal(await runTool("fake", "say", ["a", "b"], io, signal(), [fake]), 0);
    assert.deepEqual(out.splice(0), ["found a b\n"]);
    assert.equal(await runTool("fake", "break", [], io, signal(), [fake]), 1);
    assert.deepEqual(err.splice(0), ["fake break couldn't run: no cargo\n"]);
    assert.equal(await runTool("nowhere", "say", [], io, signal(), [fake]), 2);
    assert.match(err.splice(0).join(""), /no backend or command "nowhere"\. Its backends are fake,/);
    assert.equal(await runTool("fake", "constructor", [], io, signal(), [fake]), 2, "a tool name is looked up, never inherited");
    assert.match(err.splice(0).join(""), /fake has no tool "constructor"\. Its tools are say, break, knowledge, ready\./);
    assert.equal(await runTool(undefined, undefined, [], io, signal(), [fake]), 0);
});

test("--help or -h prints usage and runs nothing: after a backend its tools, after a tool what it does, wherever it falls among the tool's arguments", async () => {
    const out: string[] = [];
    const err: string[] = [];
    const io = { out: (text: string) => out.push(text), err: (text: string) => err.push(text) };
    const ran: string[][] = [];
    const fake: ProofBackend = { ...verus, id: "fake", tools: { scaffold: { describe: "Writes a crate.", run: async args => { ran.push([...args]); return "wrote"; } } } };
    assert.equal(await runTool("fake", "--help", [], io, signal(), [fake]), 0);
    assert.match(out.splice(0).join(""), /^Lists the diagnostic and gate tools for the fake proof backend\.\n\nUsage:\n  pdd-kit tool fake <tool> \[args…\]\n\nTools:\n  scaffold +Writes a crate\.\n  knowledge \[<source file>\]/);
    for (const args of [["--help"], ["-h"], ["--name", "demo", "--help"]]) {
        assert.equal(await runTool("fake", "scaffold", args, io, signal(), [fake]), 0);
        assert.match(out.splice(0).join(""), /^Writes a crate\.\n\nUsage:\n  pdd-kit tool fake scaffold \[args…\]\n\nOptions:\n  -h, --help[\s\S]*\n\nExit codes:\n[\s\S]*\n\nExample:\n[\s\S]*\n\nExpected output:\n/);
    }
    assert.equal(await runTool("fake", "knowledge", ["--help"], io, signal(), [fake]), 0);
    assert.match(out.splice(0).join(""), /^Prints skills, pinned tools, setup commands, layout, CI steps, and optional tools for a backend\.\n\nUsage:\n  pdd-kit tool fake knowledge \[<source file>\]\n/);
    assert.deepEqual(ran, [], "no tool ran");
    assert.deepEqual(err, []);
});

const execFileAsync = promisify(execFile);
const realVerus = process.env.PDD_VERUS_BIN === undefined ? "set PDD_VERUS_BIN to the verus binary of an unpacked release bundle to run tests against real Verus" : false;
const realEnvironment = () => ({ ...process.env, PATH: `${dirname(process.env.PDD_VERUS_BIN!)}${delimiter}${process.env.PATH ?? ""}` });

/** The vstd revision the Verus release at PDD_VERUS_BIN was built from, as its version.json records it. */
const releaseCommit = async () => (JSON.parse(await readFile(join(dirname(process.env.PDD_VERUS_BIN!), "version.json"), "utf8")) as { verus: { commit: string } }).verus.commit;

test("real Verus: once pdd-kit puts the Verus bundle on PATH, a second `cargo verus verify` of a crate nothing changed in finds it and vstd fresh, and verifies nothing again", { skip: realVerus, timeout: 1_800_000 }, async t => {
    await ownTargetDir(t, "verus-fresh");
    const saved = { PATH: process.env.PATH, VERUS_Z3_PATH: process.env.VERUS_Z3_PATH };
    t.after(() => {
        process.env.PATH = saved.PATH;
        if (saved.VERUS_Z3_PATH === undefined) delete process.env.VERUS_Z3_PATH;
        else process.env.VERUS_Z3_PATH = saved.VERUS_Z3_PATH;
    });
    delete process.env.VERUS_Z3_PATH;
    useVerus(dirname(process.env.PDD_VERUS_BIN!));
    assert.equal(process.env.VERUS_Z3_PATH, join(dirname(process.env.PDD_VERUS_BIN!), process.platform === "win32" ? "z3.exe" : "z3"), "the bundle's own Z3");
    const dir = temporary("pdd-kit-verus-fresh-");
    t.after(() => rm(dir, { recursive: true, force: true }));
    await execFileAsync("cargo", ["verus", "new", "--lib", "fresh"], { cwd: dir });
    const verify = async () => {
        const result = await execFileAsync("cargo", ["verus", "verify"], { cwd: join(dir, "fresh"), timeout: 900_000 });
        return `${result.stdout}${result.stderr}`;
    };
    assert.match(await verify(), /verification results:: \d+ verified, 0 errors/, "the first run verifies vstd and the crate");
    const again = await verify();
    assert.doesNotMatch(again, /verification results|Checking (?:vstd|fresh)/, `the second run finds both fresh: ${again}`);
});

test("real Verus: the setup readiness command and the check command verify the fixture crate, prove fails on its contract stub until the stub carries its TRUSTED comment, and the tools print what they found", { skip: realVerus, timeout: 1_800_000 }, async t => {
    await ownTargetDir(t, "verus-ready-check-prove");
    const dir = await project(await releaseCommit());
    const bin = join(dir, "bin");
    await mkdir(bin);
    await writeFile(join(bin, "pdd-kit"), `#!/bin/sh\nexec ${JSON.stringify(process.execPath)} ${JSON.stringify(join(repository, "bin/pdd-kit.mjs"))} "$@"\n`, { mode: 0o755 });
    const env = { ...realEnvironment(), PATH: `${bin}${delimiter}${realEnvironment().PATH}` };
    const crate = join(dir, "verified", "verus");
    try {
        await execFileAsync("git", ["init", "-q", dir]);
        await execFileAsync("git", ["add", "verified"], { cwd: dir });
        // The ready check reads the release in pdd-kit's tools folder: here, the one PDD_VERUS_BIN is in, when it is there.
        if (dirname(process.env.PDD_VERUS_BIN!).endsWith(join("verus", verusRelease.version, ".verus", here))) {
            const tools = dirname(dirname(dirname(dirname(dirname(process.env.PDD_VERUS_BIN!)))));
            await execFileAsync(verus.setup.ready.argv[0]!, verus.setup.ready.argv.slice(1), { cwd: dir, env: { ...env, PDD_KIT_TOOLS_HOME: tools }, timeout: 60_000 });
        }
        const check = verus.commands.check(rustUnit());
        const checked = await execFileAsync(check.argv[0]!, check.argv.slice(1), { cwd: crate, env, timeout: 900_000 });
        assert.match(`${checked.stdout}${checked.stderr}`, /Finished|verification results/);

        const proveCommand = verusProve;
        const prove = () => execFileAsync(proveCommand.argv[0]!, proveCommand.argv.slice(1), { cwd: crate, env, timeout: 900_000 }).then(result => ({ code: 0, out: `${result.stdout}${result.stderr}` }), (error: { code: number; stdout: string; stderr: string }) => ({ code: error.code, out: `${error.stdout}${error.stderr}` }));
        const stub = await prove();
        assert.notEqual(stub.code, 0, "the plan's external_body stub with no TRUSTED comment fails the gate");
        assert.match(stub.out, /^MISSING {4}external_body increment::increment_spec::increment {2}spec\/increment\.rs:\d+/m);
        const spec = join(crate, "spec/increment.rs");
        const original = await readFile(spec, "utf8");
        await writeFile(spec, original.replace("#[verifier::external_body]\n", "// TRUSTED: the plan's stub until its body is proved.\n#[verifier::external_body]\n"));
        const trusted = await prove();
        assert.equal(trusted.code, 0, trusted.out);
        assert.match(trusted.out, /^trust account: justified$/m);
        await writeFile(spec, original);

        const printed = async (name: string, exitCode = 0) => {
            const out: string[] = [];
            const path = process.env.PATH;
            process.env.PATH = env.PATH;
            try {
                const code = await runTool("verus", name, ["--crate", crate], { out: text => out.push(text), err: text => out.push(text) }, AbortSignal.timeout(900_000));
                assert.equal(code, exitCode, out.join(""));
            } finally { process.env.PATH = path; }
            return out.join("");
        };
        const report = await printed("report");
        assert.match(report, /result 1: success=true verified=1 errors=0 whole-crate=true vir-error=false/);
        assert.match(report, /verified increment::increment_spots::spot_increment_three/);
        const account = await printed("trust", 1);
        assert.match(account, /Exec increment::increment_spec::increment/);
        assert.match(account, /trusted {4}external_body {2}increment::increment_spec::increment/, "the plan's stub is the one thing Verus trusts here, and with no TRUSTED comment the gate fails");
        const build = await printed("build");
        assert.match(build, /increment {2}path or workspace {2}verify=true/);
        assert.match(build, /vstd {2}Verus git source at the pinned release {2}verify=true/);

        await writeFile(join(crate, "spec/increment.rs"), (await readFile(join(crate, "spec/increment.rs"), "utf8")).replace("#[verifier::external_body]\n", "").replace("unimplemented!()", "assume(false); x + 1"));
        const cheated = await printed("trust", 1);
        assert.match(cheated, /ASSUMPTION assume {2}increment::increment_spec::increment/, "an assume is read from Verus's own log");

        // Code rustc refuses (a u64 plus a bool) is no contract checked: the check and the trust gate exit 125, which
        // mutate counts as unviable; a contract that fails is Verus's verdict, exit 1.
        await writeFile(spec, original.replace("#[verifier::external_body]\n", "").replace("unimplemented!()", "x + true"));
        const unread = await execFileAsync(check.argv[0]!, check.argv.slice(1), { cwd: crate, env, timeout: 900_000 }).then(() => 0, (error: { code: number }) => error.code);
        assert.equal(unread, 125);
        assert.match(await printed("trust", 125), /^NOT VERIFIED increment --lib: cargo verus verify exits \d+: /m);
        await writeFile(spec, original.replace("#[verifier::external_body]\n", "").replace("unimplemented!()", "x + 2"));
        assert.match(await printed("trust", 1), /with 1 verification error\(s\)/);
        await writeFile(spec, original);
    } finally { await rm(dir, { recursive: true, force: true }); }
});

test("real Verus: a plan's trusted external_body passes prove when Verus trusts exactly the listed pieces, an unlisted one fails it, and the trust account of a crate with a non-ASCII identifier still prints", { skip: realVerus, timeout: 1_800_000 }, async t => {
    await ownTargetDir(t, "verus-trusted-txt");
    const dir = await project(await releaseCommit());
    const crate = join(dir, "verified", "verus");
    const bin = join(dir, "bin");
    await cp(join(repository, "bin"), bin, { recursive: true });
    await writeFile(join(bin, "pdd-kit"), `#!/bin/sh\nexec ${JSON.stringify(process.execPath)} ${JSON.stringify(join(repository, "bin/pdd-kit.mjs"))} "$@"\n`, { mode: 0o755 });
    const env = { ...realEnvironment(), PATH: `${bin}${delimiter}${realEnvironment().PATH}` };
    const prove = () => {
        const command = verus.commands.prove(rustUnit());
        return execFileAsync(command.argv[0]!, command.argv.slice(1), { cwd: crate, env, timeout: 1_500_000 }).then(result => ({ code: 0, out: `${result.stdout}${result.stderr}` }), (error: { code: number; stdout: string; stderr: string }) => ({ code: error.code, out: `${error.stdout}${error.stderr}` }));
    };
    try {
        await writeFile(join(crate, "trusted.txt"), "# the plan's stub, a trusted piece its Trusted Computing Base subsection states\nexternal_body increment::increment_spec::increment\n");
        assert.equal(await runTool("verus", "trust-gate", ["--dir", join(crate, ".github", "pdd-kit")], { out: () => {}, err: () => {} }), 0, "the trust gate CI runs, written into .github/pdd-kit of the crate, the project's top folder without a .git");
        const signed = await prove();
        assert.equal(signed.code, 0, signed.out);
        assert.match(signed.out, /trust account: matches trusted\.txt/);
        assert.doesNotMatch(signed.out, /^note: /m, "the committed trust gate is the current one");

        const spec = join(crate, "spec/increment.rs");
        await writeFile(spec, `${await readFile(spec, "utf8")}\nverus! {\n#[verifier::external_body]\npub fn \u672a\u9a8c\u8bc1(x: u64) -> (r: u64) ensures r == x { x }\n}\n`);
        const unlisted = await prove();
        assert.notEqual(unlisted.code, 0, "an external_body the plan doesn't list fails prove");
        const out: string[] = [];
        const path = process.env.PATH;
        process.env.PATH = env.PATH;
        try {
            assert.equal(await runTool("verus", "trust", ["--crate", crate, "--expect", join(crate, "trusted.txt")], { out: text => out.push(text), err: text => out.push(text) }, AbortSignal.timeout(1_500_000)), 1, "the unlisted external_body fails the gate");
        } finally { process.env.PATH = path; }
        assert.match(out.join(""), /non-ASCII identifier\(s\) \(\u672a\u9a8c\u8bc1\), which this Verus's --log vir didn't get past/);
        assert.match(out.join(""), /NOT LISTED external_body increment::increment_spec::\u672a\u9a8c\u8bc1/, "the account names the source's own identifier");
    } finally { await rm(dir, { recursive: true, force: true }); }
});

// The account built in a target folder inside the checkout, whose names the checkout controls: a folder swapped there
// between a check and a removal sent the removal elsewhere. It builds in pdd-kit's own per-user state instead.
test("the account builds in a private folder of pdd-kit's own per user, one per checkout, made 0700, marked as PDD Kit's, and refused unless it and the folders on its way are this user's alone; CARGO_TARGET_DIR, which the operator sets, takes it elsewhere only outside the checkout, under the same rule", async t => {
    const dir = realpathSync.native(temporary("pdd-kit-account-target-"));
    t.after(() => rm(dir, { recursive: true, force: true }));
    setVariables(t, { CARGO_TARGET_DIR: undefined, PDD_KIT_TOOLS_HOME: join(dir, "state", "tools") });
    const home = join(dir, "state", "verus", "targets");
    const project = join(dir, "project");
    await mkdir(join(project, ".git"), { recursive: true });
    const crates = [join(project, "packages", "natives"), join(project, "packages", "natives", "kernel"), join(project, "crates", "lone")];
    for (const crate of crates) await mkdir(crate, { recursive: true });
    const mine = join(home, createHash("sha256").update(project).digest("hex"));
    for (const crate of crates) assert.equal(accountTarget(crate, {}), mine, `${crate} builds in its checkout's one private folder`);
    for (const folder of [mine, `${mine}-plain`, `${mine}-ascii`]) {
        const found = statSync(folder);
        assert.ok(found.isDirectory(), `${folder} is made`);
        // cargo clean refuses a target folder without the tag Cargo writes in one it makes itself.
        assert.match(readFileSync(join(folder, "CACHEDIR.TAG"), "utf8"), /^Signature: 8a477f597d28d172789f06886806bc55\n/, `${folder} holds Cargo's cache directory tag`);
        if (process.platform !== "win32") assert.equal(found.mode & 0o777, 0o700, `${folder} is private to this user`);
    }
    // A tag there that isn't Cargo's, as one an interrupted write left empty, is never written over: the account stops
    // and says to remove it, since cargo clean would refuse the folder.
    await writeFile(join(`${mine}-plain`, "CACHEDIR.TAG"), "");
    assert.match(accountTargetProblem(crates[0]!, {}) ?? "", /^ACCOUNT TARGET: .*-plain[\\/]CACHEDIR\.TAG isn't Cargo's cache directory tag .*: remove it, so the account writes it again$/);
    await rm(join(`${mine}-plain`, "CACHEDIR.TAG"));
    // Nor is a link to a tag elsewhere, or a pipe, which a read would wait on for ever.
    await writeFile(join(dir, "elsewhere-tag"), "Signature: 8a477f597d28d172789f06886806bc55\n");
    let tagLinked = true;
    try { await symlink(join(dir, "elsewhere-tag"), join(`${mine}-plain`, "CACHEDIR.TAG"), "file"); } catch { tagLinked = false; }
    if (tagLinked) {
        assert.match(accountTargetProblem(crates[0]!, {}) ?? "", /CACHEDIR\.TAG isn't Cargo's cache directory tag/, "a link to a tag");
        await rm(join(`${mine}-plain`, "CACHEDIR.TAG"));
    }
    if (process.platform !== "win32" && spawnSync("mkfifo", [join(`${mine}-plain`, "CACHEDIR.TAG")]).status === 0) {
        assert.match(accountTargetProblem(crates[0]!, {}) ?? "", /CACHEDIR\.TAG isn't Cargo's cache directory tag/, "a pipe, read without waiting");
        await rm(join(`${mine}-plain`, "CACHEDIR.TAG"));
    }
    assert.equal(accountTargetProblem(crates[0]!, {}), undefined);
    assert.match(readFileSync(join(`${mine}-plain`, "CACHEDIR.TAG"), "utf8"), /^Signature: 8a477f597d28d172789f06886806bc55\n/, "and it is written again");
    assert.equal(readFileSync(join(home, ".pdd-kit-verus-targets"), "utf8"), "PDD Kit's Verus trust account builds here.\n", "the folder is marked as PDD Kit's, so uninstall removes only that");
    // A folder on the way that others can write in could be swapped: the state folder itself is held to it too.
    if (process.platform !== "win32") {
        await chmod(join(dir, "state"), 0o777);
        assert.match(accountTargetProblem(crates[0]!, {}) ?? "", /^ACCOUNT TARGET: .*state, on the way to the account's builds, has mode 777, which lets others write in it/);
        await chmod(join(dir, "state"), 0o700);
    }
    // On Linux, a POSIX access list's entry for another user shows in the mode's group bits, its mask, so the same rule
    // refuses it: one that may write in a folder on the way, and one that may reach one of the account's own.
    if (process.platform === "linux" && spawnSync("setfacl", ["--version"]).status === 0) {
        const acl = (args: string[]) => execFileSync("setfacl", args, { stdio: "pipe" });
        acl(["-m", "u:65534:rwx", join(dir, "state")]);
        assert.match(accountTargetProblem(crates[0]!, {}) ?? "", /^ACCOUNT TARGET: .*state, on the way to the account's builds, has mode 770, which lets others write in it/);
        acl(["-b", join(dir, "state")]);
        acl(["-m", "u:65534:rx", mine]);
        assert.match(accountTargetProblem(crates[0]!, {}) ?? "", /^ACCOUNT TARGET: .* has mode 750, not 700, so others can reach it/);
        acl(["-b", mine]);
        assert.equal(accountTargetProblem(crates[0]!, {}), undefined);
    }
    // On macOS, an access list doesn't show in the mode, so it is read too: an entry that lets everyone make a folder in
    // one on the way is refused, and a deny entry, as a home folder has, is no problem.
    if (process.platform === "darwin") {
        execFileSync("/bin/chmod", ["+a", "group:everyone allow add_subdirectory", join(dir, "state")], { stdio: "pipe" });
        assert.match(accountTargetProblem(crates[0]!, {}) ?? "", /^ACCOUNT TARGET: .*state, on the way to the account's builds, can be changed by others: its access list lets group:everyone add_subdirectory/);
        execFileSync("/bin/chmod", ["-N", join(dir, "state")], { stdio: "pipe" });
        execFileSync("/bin/chmod", ["+a", "group:everyone deny delete", join(dir, "state")], { stdio: "pipe" });
        assert.equal(accountTargetProblem(crates[0]!, {}), undefined);
        execFileSync("/bin/chmod", ["-N", join(dir, "state")], { stdio: "pipe" });
        // One of the account's own, where its builds make files and folders, counts what they would inherit too.
        execFileSync("/bin/chmod", ["+a", "group:everyone allow add_file,file_inherit,only_inherit", mine], { stdio: "pipe" });
        assert.match(accountTargetProblem(crates[0]!, {}) ?? "", /^ACCOUNT TARGET: .*, on the way to the account's builds, can be changed by others: its access list lets group:everyone add_file in what is made inside it/);
        execFileSync("/bin/chmod", ["-N", mine], { stdio: "pipe" });
        // A folder the account is to make one in counts what that folder would inherit, before it is made.
        const fresh = join(dir, "fresh");
        await mkdir(fresh, { mode: 0o700 });
        execFileSync("/bin/chmod", ["+a", "group:everyone allow add_subdirectory,directory_inherit,only_inherit", fresh], { stdio: "pipe" });
        process.env.PDD_KIT_TOOLS_HOME = join(fresh, "state", "tools");
        assert.match(accountTargetProblem(crates[0]!, {}) ?? "", /^ACCOUNT TARGET: .*fresh, on the way to the account's builds, can be changed by others: its access list lets group:everyone add_subdirectory in what is made inside it/);
        assert.ok(!existsSync(join(fresh, "state")), "nothing was made in it");
        process.env.PDD_KIT_TOOLS_HOME = join(dir, "state", "tools");
        assert.equal(accountTargetProblem(crates[0]!, {}), undefined);
    }
    // Another checkout of the project has a folder of its own.
    const other = join(dir, "other");
    await mkdir(join(other, ".git"), { recursive: true });
    assert.notEqual(accountTarget(other, {}), mine);
    // A folder that is a link, or (where the system has modes and owners) has another mode, is refused, and nothing is built.
    await rm(`${mine}-plain`, { recursive: true });
    await mkdir(join(dir, "elsewhere"));
    let linked = true;
    try { await symlink(join(dir, "elsewhere"), `${mine}-plain`, "dir"); } catch { linked = false; }
    if (linked) {
        assert.match(accountTargetProblem(crates[0]!, {}) ?? "", /^ACCOUNT TARGET: .*-plain isn't a folder of its own \(a link, or not a folder\)/);
        assert.throws(() => accountTarget(crates[0]!, {}), /ACCOUNT TARGET/);
        await rm(`${mine}-plain`);
    }
    if (process.platform !== "win32") {
        await chmod(mine, 0o755);
        assert.match(accountTargetProblem(crates[0]!, {}) ?? "", /^ACCOUNT TARGET: .* has mode 755, not 700/);
        await chmod(mine, 0o700);
        if (process.getuid?.() === 0) {
            chownSync(mine, 65534, 65534);
            assert.match(accountTargetProblem(crates[0]!, {}) ?? "", /^ACCOUNT TARGET: .* belongs to another user \(uid 65534\)/);
            chownSync(mine, 0, 0);
        }
    }
    assert.equal(accountTargetProblem(crates[0]!, {}), undefined);
    // A state folder inside the checkout is refused, and a folder of targets that was there before stays unmarked, so
    // uninstall keeps it.
    process.env.PDD_KIT_TOOLS_HOME = join(project, "state", "tools");
    assert.match(accountTargetProblem(crates[0]!, {}) ?? "", /^ACCOUNT TARGET: pdd-kit's state folder .* is inside the checkout /);
    process.env.PDD_KIT_TOOLS_HOME = join(dir, "earlier", "tools");
    await mkdir(join(dir, "earlier", "verus", "targets"), { recursive: true, mode: 0o700 });
    if (process.platform === "win32") {
        // Made here, it inherits its access list from the folder above, which isn't the user's alone: refused.
        assert.match(accountTargetProblem(crates[0]!, {}) ?? "", /^ACCOUNT TARGET: .*targets isn't yours alone: its access list inherits from the folder above it/);
    } else assert.equal(accountTargetProblem(crates[0]!, {}), undefined);
    assert.ok(!existsSync(join(dir, "earlier", "verus", "targets", ".pdd-kit-verus-targets")), "a folder pdd-kit didn't make isn't marked as its own");
    process.env.PDD_KIT_TOOLS_HOME = join(dir, "state", "tools");
    // CARGO_TARGET_DIR, which the operator sets, as a shared build cache does, still wins, one folder per checkout inside it.
    const shared = join(dir, "shared-target");
    process.env.CARGO_TARGET_DIR = shared;
    const checkout = createHash("sha256").update(project).digest("hex").slice(0, 16);
    assert.equal(accountTarget(crates[1]!, {}), join(shared, "pdd-kit-account", checkout));
    if (process.platform !== "win32") assert.equal(statSync(join(shared, "pdd-kit-account")).mode & 0o777, 0o700, "the account's own folder there is private too");
    // A relative one is taken from the crate, as cargo run there takes it; inside the checkout, whose names the
    // checkout controls, it is refused, and nothing is made there.
    process.env.CARGO_TARGET_DIR = join("..", "relative-target");
    assert.match(accountTargetProblem(crates[1]!, {}) ?? "", /^ACCOUNT TARGET: CARGO_TARGET_DIR, .*relative-target, is inside the checkout /);
    assert.ok(!existsSync(join(project, "packages", "natives", "relative-target")), "nothing is made inside the checkout");
    process.env.CARGO_TARGET_DIR = join("..", "..", "..", "..", "outside-target");
    assert.equal(accountTarget(crates[1]!, {}), join(dir, "outside-target", "pdd-kit-account", checkout), "one outside it is taken from the crate too");
});

test("the account's folder rule reads what lstat and getuid say of each folder: a file where one of its folders goes is refused, a sticky folder anyone may write in is a way through, as /tmp is, one of its own folders another user's is refused, and seen by another user the folders on the way are another user's", { skip: process.platform === "win32" }, async t => {
    const dir = realpathSync.native(temporary("pdd-kit-account-folders-"));
    t.after(() => rm(dir, { recursive: true, force: true }));
    // The state folder sits in a folder anyone may write in, made sticky, so no one can move another's folder there.
    const shared = join(dir, "shared");
    await mkdir(shared);
    await chmod(shared, 0o1777);
    setVariables(t, { CARGO_TARGET_DIR: undefined, PDD_KIT_TOOLS_HOME: join(shared, "state", "tools") });
    const project = join(dir, "project");
    await mkdir(join(project, ".git"), { recursive: true });
    const crate = join(project, "crates", "lone");
    await mkdir(crate, { recursive: true });
    const mine = accountTarget(crate, {});
    // A file where one of the account's folders goes is no folder of its own.
    await rm(`${mine}-ascii`, { recursive: true });
    await writeFile(`${mine}-ascii`, "");
    assert.match(accountTargetProblem(crate, {}) ?? "", /^ACCOUNT TARGET: .*-ascii isn't a folder of its own \(a link, or not a folder\)/);
    await rm(`${mine}-ascii`);
    assert.equal(accountTargetProblem(crate, {}), undefined);
    // One of the account's own folders that lstat says is another user's, every folder on its way as it is, is refused.
    const uid = process.getuid!();
    const real = fs.lstatSync;
    t.mock.method(fs, "lstatSync", (path: fs.PathLike, options?: fs.StatSyncOptions) => {
        const found = real(path, options as never) as fs.Stats | undefined;
        return String(path) === mine && found !== undefined && options?.bigint !== true ? Object.assign(Object.create(Object.getPrototypeOf(found) as object) as fs.Stats, found, { uid: uid + 1 }) : found;
    });
    syncBuiltinESMExports();
    t.after(() => { t.mock.restoreAll(); syncBuiltinESMExports(); });
    assert.match(accountTargetProblem(crate, {}) ?? "", new RegExp(`^ACCOUNT TARGET: .* belongs to another user \\(uid ${uid + 1}\\): `));
    t.mock.restoreAll();
    syncBuiltinESMExports();
    // Seen by another user, the folders this one made on the way, the test's own folder first, are another user's.
    t.mock.method(process as { getuid: () => number }, "getuid", () => uid + 1);
    const seen = accountTargetProblem(crate, {}) ?? "";
    if (uid !== 0) assert.match(seen, new RegExp(`^ACCOUNT TARGET: .*, on the way to the account's builds, belongs to another user \\(uid ${uid}\\)`));
    else assert.match(seen, /^ACCOUNT TARGET: .* belongs to another user \(uid 0\)/);
});

test("a system tool the account asks about a folder that doesn't answer in time is stopped, and says so, never waited on", () => {
  const ran = boundedRun(process.execPath, ["-e", "setTimeout(() => {}, 600000)"], {}, 300);
  assert.equal(ran.status, null);
  assert.match(ran.stderr, /didn't answer within 0\.3 seconds, so it was stopped$/);
});

// The account read only the folders that weren't there at its first look again: one there then, gone, and made again by
// the account itself kept the access list it inherited.
test("on Windows, one of the account's own folders that was there at the first look, gone and made again by the account, is made private and read before anything is made in it", { skip: process.platform !== "win32" && "access lists are Windows'" }, async t => {
    const dir = realpathSync.native(temporary("pdd-kit-account-again-"));
    t.after(() => rm(dir, { recursive: true, force: true }));
    setVariables(t, { CARGO_TARGET_DIR: undefined, PDD_KIT_TOOLS_HOME: join(dir, "state", "tools") });
    const project = join(dir, "project");
    await mkdir(join(project, ".git"), { recursive: true });
    const target = accountTarget(project, {});
    const plain = `${target}-plain`;
    // At the account's second look at the -plain folder, after its first look found it, the folder goes, so the account
    // makes it again, with what it inherits from the folder above.
    const real = fs.lstatSync;
    let looks = 0;
    t.mock.method(fs, "lstatSync", (path: fs.PathLike, options?: fs.StatSyncOptions) => {
        // The first look, then the look before the folder would be made: the second is when it goes.
        if (String(path) === plain && options?.bigint !== true && ++looks === 2) rmSync(plain, { recursive: true });
        return real(path, options as never);
    });
    syncBuiltinESMExports();
    t.after(() => { t.mock.restoreAll(); syncBuiltinESMExports(); });
    assert.equal(accountTarget(project, {}), target);
    t.mock.restoreAll();
    syncBuiltinESMExports();
    // Looked at afresh, it is the user's alone: made private when it was made again.
    assert.equal(accountTargetProblem(project, {}), undefined);
});

test("forgetting a binary removes every Cargo fingerprint folder that names it, and only those", async t => {
  const target = temporary("pdd-kit-forget-");
  t.after(() => rm(target, { recursive: true, force: true }));
  const fingerprint = async (path: string, names: string[]) => {
    await mkdir(path, { recursive: true });
    for (const name of names) await writeFile(join(path, name), "");
  };
  await fingerprint(join(target, "debug", "build", "pkg", "u1", "fingerprint"), ["bin-tool", "lib-pkg"]);
  await fingerprint(join(target, "release", "debug", "build", "pkg", "u2", "fingerprint"), ["bin-tool"]);
  await fingerprint(join(target, "debug", "build", "pkg", "u3", "fingerprint"), ["bin-other"]);
  await fingerprint(join(target, "debug", "build", "other", "u4", "fingerprint"), ["bin-tool"]);
  assert.equal(await forgetBinary(target, "pkg", "tool"), undefined);
  assert.ok(!existsSync(join(target, "debug", "build", "pkg", "u1", "fingerprint")));
  assert.ok(!existsSync(join(target, "release", "debug", "build", "pkg", "u2", "fingerprint")));
  assert.ok(existsSync(join(target, "debug", "build", "pkg", "u3", "fingerprint", "bin-other")), "another binary's fingerprint stays");
  assert.ok(existsSync(join(target, "debug", "build", "other", "u4", "fingerprint", "bin-tool")), "another package's stays");
});

test("forgetting a binary whose fingerprint is reached through a link removes nothing, not even a fingerprint checked before it", { skip: process.platform === "win32" && "a link to a folder needs the right to make one" }, async t => {
  const root = temporary("pdd-kit-forget-");
  t.after(() => rm(root, { recursive: true, force: true }));
  const target = join(root, "target");
  const elsewhere = join(root, "elsewhere");
  // Each profile's build folder is looked at before its debug/build folder, so the plain fingerprint is found first.
  await mkdir(join(target, "debug", "build", "pkg", "u1", "fingerprint"), { recursive: true });
  await writeFile(join(target, "debug", "build", "pkg", "u1", "fingerprint", "bin-tool"), "");
  await mkdir(join(elsewhere, "build", "pkg", "u2", "fingerprint"), { recursive: true });
  await writeFile(join(elsewhere, "build", "pkg", "u2", "fingerprint", "bin-tool"), "");
  await symlink(elsewhere, join(target, "debug", "debug"), "dir");
  const said = await forgetBinary(target, "pkg", "tool");
  assert.ok(said?.endsWith(`is reached through the symbolic link ${join(target, "debug", "debug")}, so nothing was removed`), String(said));
  assert.ok(existsSync(join(target, "debug", "build", "pkg", "u1", "fingerprint", "bin-tool")), "the fingerprint checked first stays");
  assert.ok(existsSync(join(elsewhere, "build", "pkg", "u2", "fingerprint", "bin-tool")), "and the one where the link leads");
});

test("the Verus account prints a source file whose name holds a control character quoted, with the control escaped, in each line that names it", () => {
    const item = (file: string): TrustItem => ({ id: "external_body", path: "app::io::read_input" as VirPathText, file, line: 3, assumption: false, ignored: false, detail: "" });
    const clearing = item("src/io\u001b[2J.rs");
    assert.equal(describeTrustItems([clearing])[0]!.trimEnd(), "trusted    external_body  app::io::read_input  \"src/io\\u001b[2J.rs\":3");
    const compared = compareTrust([clearing, { ...item("src/bell\u0007.rs"), path: "app::io::write_output" as VirPathText }], "external_body app::io::read_input\n", "trusted\u009b.txt");
    assert.deepEqual(compared, {
        header: "--- the trusted items compared with \"trusted\\u009b.txt\", the plan's trusted pieces",
        differences: ["NOT LISTED external_body app::io::write_output  \"src/bell\\u0007.rs\":3"],
    });
    // The account's last line, compared with the list, names the list's file the same way, whether it holds or not.
    const differs = new TrustLedger();
    differs.source("src/io.rs");
    differs.refusal(compared.differences[0]!);
    assert.equal(differs.verdict("trusted\u009b.txt").lines.at(-1), "trust account: DIFFERS from \"trusted\\u009b.txt\"");
    const matches = new TrustLedger();
    matches.source("src/io.rs");
    matches.nothingToCheck("src/io.rs");
    assert.equal(matches.verdict("trusted\u009b.txt").lines.at(-1), "trust account: matches \"trusted\\u009b.txt\"");
});

test("an account that stops before it reads a VIR log prints the trust list it was given quoted, with the control in its name escaped", { skip: process.platform === "win32" ? "a name with a control character is a POSIX name" : false }, async t => {
    const dir = temporary("pdd-kit-account-controls-");
    t.after(() => rm(dir, { recursive: true, force: true }));
    const crate = join(dir, "crate");
    await mkdir(join(crate, "src"), { recursive: true });
    await writeFile(join(crate, "Cargo.toml"), '[package]\nname = "probe"\nversion = "0.1.0"\n');
    await writeFile(join(crate, "src", "lib.rs"), "");
    // No verus anywhere the account looks: on PATH, in Cargo's home, or in pdd-kit's tools folder.
    const saved = { PATH: process.env.PATH, CARGO_HOME: process.env.CARGO_HOME, PDD_KIT_TOOLS_HOME: process.env.PDD_KIT_TOOLS_HOME };
    Object.assign(process.env, { PATH: ["/usr/bin", "/bin"].join(delimiter), CARGO_HOME: join(dir, "cargo-home"), PDD_KIT_TOOLS_HOME: join(dir, "tools") });
    try {
        const account = await trustAccount(crate, join(crate, "trusted\u001b[2J.txt"), spawnCommand, verusRelease);
        assert.equal(account.matches, false);
        assert.match(account.lines.at(-1)!, /^trust account: DIFFERS from "[^"]*trusted\\u001b\[2J\.txt"$/);
        assert.doesNotMatch(account.lines.join("\n"), /[\u0000-\u0009\u000b-\u001f\u007f-\u009f]/);
    } finally {
        for (const [key, value] of Object.entries(saved)) {
            if (value === undefined) Reflect.deleteProperty(process.env, key);
            else Object.assign(process.env, { [key]: value });
        }
    }
});

test("an account that refuses the verus on PATH in a folder whose name holds a control character or a parenthesis says to take that folder off PATH, quoted with the control escaped", { skip: process.platform === "win32" ? "a name with a control character is a POSIX name" : false }, async t => {
    const dir = temporary("pdd-kit-refused-verus-");
    t.after(() => rm(dir, { recursive: true, force: true }));
    // A verus in the project, reached through a link on PATH from a folder whose name holds a bell and a closing parenthesis.
    const crate = join(dir, "crate");
    await mkdir(crate, { recursive: true });
    await writeFile(join(crate, "verus"), "#!/bin/sh\n", { mode: 0o755 });
    const bin = join(dir, "ring\u0007ing) bin");
    await mkdir(bin);
    await symlink(join(crate, "verus"), join(bin, "verus"));
    const environment = buildEnvironment(crate, verusRelease.version, { PATH: [bin, "/usr/bin", "/bin"].join(delimiter), CARGO_HOME: join(dir, "cargo-home"), PDD_KIT_TOOLS_HOME: join(dir, "tools") }, "linux");
    const refused = missingVerus(environment, verusRelease, "linux");
    assert.ok(refused !== undefined);
    assert.match(refused.why, /^the verus on PATH, \S*crate\/verus, is in a folder of the project or the temporary folder/);
    assert.match(refused.fix, /^Take "\/\S*\/ring\\u0007ing\) bin" off PATH, and install Verus /);
    assert.doesNotMatch(`${refused.why}\n${refused.fix}`, /[\u0000-\u0009\u000b-\u001f\u007f-\u009f]/);
});

test("the account's environment refusals print each path and each variable's value quoted, with a control in it escaped", { skip: process.platform === "win32" ? "a name with a control character is a POSIX name" : false }, async t => {
    const dir = realpathSync(temporary("pdd-kit-env-controls-"));
    t.after(() => rm(dir, { recursive: true, force: true }));
    const crate = join(dir, "crate");
    // A verus in a folder of the project named with a bell, first on PATH, and variables whose values hold one.
    const bin = join(crate, "ring\u0007ing");
    await mkdir(bin, { recursive: true });
    await writeFile(join(bin, "verus"), "#!/bin/sh\n", { mode: 0o755 });
    await mkdir(join(crate, "cargo\u0007home"));
    const environment = buildEnvironment(crate, verusRelease.version, {
        PATH: [bin, "/usr/bin", "/bin"].join(delimiter),
        PDD_KIT_TOOLS_HOME: join(dir, "tools"),
        CARGO_HOME: join(crate, "cargo\u0007home"),
        RUSTC: "/opt/ru\u001b[2Jstc",
        VERUS_Z3_PATH: "/opt/z\u00073",
    }, "linux");
    const said = environment.problems.join("\n");
    assert.match(said, /BUILD ENV PATH: verus is "[^"]*ring\\u0007ing\/verus", in a folder of the project or the temporary folder, .* take "[^"]*ring\\u0007ing" off PATH/);
    assert.match(said, /BUILD ENV CARGO_HOME="[^"]*cargo\\u0007home" is a folder of the project/);
    assert.match(said, /BUILD ENV RUSTC="\/opt\/ru\\u001b\[2Jstc": cargo runs it in place of rustc/);
    assert.match(said, /BUILD ENV VERUS_Z3_PATH="\/opt\/z\\u00073" isn't the Z3 of the Verus on PATH/);
    assert.doesNotMatch(said, /[\u0000-\u0009\u000b-\u001f\u007f-\u009f]/);
});

test("a build configuration the account refuses is named by its file quoted, with a control in the file's folder escaped", async () => {
    // Cargo writes the file each key comes from after a #; a folder of the project can be named with a bell or an ESC.
    const origin = "/work/ring\u0007ing/.cargo/config.toml";
    const run: RunCommand = async argv => argv.includes("json")
        ? { exit_code: 0, stdout: JSON.stringify({ build: { "rustc-wrapper": "/opt/wrap", rustflags: ["-C", "linker=/opt/ld"] } }), stderr: "", timed_out: false }
        : { exit_code: 0, stdout: `build.rustc-wrapper = "/opt/wrap" # ${origin}\nbuild.rustflags = [\n    "-C", # /work/esc\u001b[2J/.cargo/config.toml\n    "linker=/opt/ld", # /work/esc\u001b[2J/.cargo/config.toml\n]\n`, stderr: "", timed_out: false };
    const read = await buildConfigProblems("/work/ring\u0007ing", run, { untrusted: [], trusted: ["/usr/bin"] }, { PATH: "/usr/bin" });
    const said = read.problems.join("\n");
    assert.match(said, /BUILD CONFIG build\.rustc-wrapper \("\/work\/ring\\u0007ing\/\.cargo\/config\.toml"\) = "\/opt\/wrap"/, said);
    assert.match(said, /BUILD CONFIG build\.rustflags \("\/work\/esc\\u001b\[2J\/\.cargo\/config\.toml"\)/, said);
    assert.doesNotMatch(said, /[\u0000-\u0009\u000b-\u001f\u007f-\u009f]/);
});

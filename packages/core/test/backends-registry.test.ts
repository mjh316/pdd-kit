import "./support/setup.ts";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

import { registry } from "../src/backends/registry.ts";
import { unitSource } from "../src/backends/layout.ts";
import { backendExportName, backendFolderProblems, isProofBackend, missingSkills, registryProblems, subjectBackends, unitSubjectOf, unitSubjects } from "../src/backends/registry-rules.ts";
import { asUnit, BackendResolutionStop, resolveBackend } from "../src/backends/resolve.ts";
import { type BackendSettings, type ProofBackend, type Resolution, type Unit, type UnitSubject } from "../src/backends/types.ts";
import { accepts, extraction, fakeBackend, inPlace, model, refuses } from "./support/backends.ts";
import { alpha as cleanAlpha } from "./fixtures/backends/clean/alpha/index.ts";
import { betaGamma } from "./fixtures/backends/clean/beta-gamma/index.ts";
import { alpha as brokenAlpha } from "./fixtures/backends/broken/alpha/index.ts";
import { otherId } from "./fixtures/backends/broken/other-id/index.ts";
import { skillsRoot } from "./support/repo.ts";

const path = (relative: string) => fileURLToPath(new URL(relative, import.meta.url));
const signal = new AbortController().signal;

const unit = (overrides: Partial<Unit> = {}): Unit => ({ name: "Increment", language: "python", source: "app.py::increment", files: ["app.py"], ...overrides });

const tlaModel = fakeBackend({ id: "tla", supports: accepts(model) });
const verus = fakeBackend({ id: "verus", languages: ["rust"], supports: refuses(["uses a trait object Verus can't verify"]) });
const pulseCsharp = fakeBackend({ id: "pulse-csharp", languages: ["csharp"], supports: refuses(["PALCS0594: try/catch is not translated"], "tla") });
const pulseC = fakeBackend({ id: "pulse-c", languages: ["c"], supports: accepts(extraction) });
const backends = [tlaModel, verus, pulseCsharp, pulseC];

const resolve = (target: Unit, settings: BackendSettings = {}, override?: string, list: readonly ProofBackend[] = backends) =>
    resolveBackend(target, settings, override, signal, list);

const stops = (message: RegExp) => (error: unknown) => error instanceof BackendResolutionStop && message.test(error.message);

test("the registry passes every registry rule, and lists Verus, LemmaScript, pulse-c, pulse-csharp, Gobra, fstar-fsharp and TLA+", () => {
    assert.ok(Array.isArray(registry));
    assert.deepEqual(registry.map(backend => backend.id), ["verus", "lemmascript", "pulse-c", "pulse-csharp", "gobra", "fstar-fsharp", "tla"]);
    assert.deepEqual(registryProblems(registry), []);
    assert.deepEqual(registryProblems(backends), []);
});

test("a backend's claim is read as a language key: one that isn't is reported, with the key it normalizes to", () => {
    assert.deepEqual(registryProblems([fakeBackend({ id: "verus", languages: ["rust", "*"] })]), ["verus claims *, which is not a language key"]);
    assert.deepEqual(registryProblems([fakeBackend({ id: "lemmascript", languages: ["typescript", "klingon"] })]), [
        "lemmascript claims typescript, which is not a language key; it normalizes to javascript",
        "lemmascript claims klingon, which is not a language key",
    ]);
});

test("a model backend keeps each model beside its source; an in-place backend has no folder: its spec is on the unit's own source and everything else in the unit's own crate or package, never under verified/ or models/", () => {
    for (const backend of registry as readonly ProofBackend[]) {
        const { root, model, env, spec, specModule, spots, clients, trust, crosscheck } = backend.setup.layout;
        const inPlace = ["verus", "lemmascript", "pulse-c", "pulse-csharp", "gobra", "fstar-fsharp"].includes(backend.id);
        if (inPlace) {
            assert.match(root, /^<[a-z]+>$/, `${backend.id}: the unit's own crate or package`);
            assert.equal(spec, unitSource, backend.id);
            for (const path of [model, env, specModule, spots, clients, trust, crosscheck]) if (path !== undefined) assert.ok(path.startsWith(root), `${backend.id}: ${path}`);
        } else {
            assert.equal(root, "<owner>/<Unit>.model", backend.id);
            for (const path of [model, env, spec, spots, clients, trust, crosscheck]) if (path !== undefined) assert.ok(path.startsWith(`${root}/`), `${backend.id}: ${path}`);
        }
        assert.equal(specModule !== undefined, inPlace && backend.id !== "lemmascript", `${backend.id}: one spec module per crate or package, in place; LemmaScript states each import's contract beside it instead`);
    }
    const copied = fakeBackend({ id: "verus" });
    assert.deepEqual(registryProblems([{ ...copied, setup: { ...copied.setup, layout: { root: "<crate>", spec: "src/core/<Unit>.rs", spots: "verified/verus/spots", clients: "<crate>'s own tests", crosscheck: "<crate>'s own tests" } } }]), [
        "verus proves code in place but puts its spec in src/core/<Unit>.rs, not on the unit's own source",
        "verus puts verified/verus/spots outside the unit's own <crate>",
    ]);
    const elsewhere = fakeBackend({ id: "tla" });
    assert.deepEqual(registryProblems([{ ...elsewhere, setup: { ...elsewhere.setup, layout: { root: "verified/tla", model: "verified/tla/<Module>/<Module>.tla", spec: "<owner>/<Unit>.model/Spec", spots: "<owner>/<Unit>.model/Spots", clients: "<owner>/<Unit>.model/Clients", crosscheck: "crosscheck/<Unit>" } } }]), [
        "tla keeps its files in verified/tla, not <owner>/<Unit>.model",
        "tla puts verified/tla/<Module>/<Module>.tla outside <owner>/<Unit>.model",
        "tla puts crosscheck/<Unit> outside <owner>/<Unit>.model",
    ]);
});

test("a backend folder exports its backend in camelCase, and the registry lists every backend folder except the -kit ones", async () => {
    assert.equal(backendExportName("pulse-c"), "pulseC");
    assert.equal(backendExportName("pulse-csharp"), "pulseCsharp");
    assert.equal(backendExportName("tla"), "tla");
    assert.deepEqual(await backendFolderProblems(path("../src/backends"), registry), [], "src/backends/ and the registry agree");
    assert.deepEqual(await backendFolderProblems(path("./fixtures/backends/clean"), [cleanAlpha, betaGamma]), [], "a -kit folder and a loose file are not backends");
    assert.deepEqual(await backendFolderProblems(path("./fixtures/backends/clean"), [cleanAlpha]), ["the registry doesn't list betaGamma from beta-gamma/index.ts"]);
    assert.deepEqual(await backendFolderProblems(path("./fixtures/backends/clean"), [cleanAlpha, fakeBackend({ id: "beta-gamma" })]), [
        "the registry doesn't list betaGamma from beta-gamma/index.ts",
    ], "the registry must list the folder's own export, not a lookalike");
    assert.deepEqual(await backendFolderProblems(path("./fixtures/backends/broken"), [brokenAlpha, otherId, fakeBackend({ id: "ghost" })]), [
        "no-index/ has no index.ts",
        "not-a-backend/index.ts doesn't export a ProofBackend named notABackend",
        "other-id/index.ts exports otherId with the id different, not other-id",
        "the registry doesn't list unlisted from unlisted/index.ts",
        "unnamed/index.ts doesn't export a ProofBackend named unnamed",
        "the registry lists different, which has no folder of its own",
        "the registry lists ghost, which has no folder of its own",
    ]);
});

test("every skill a registered backend names exists as apps/skills/core/<name>/SKILL.md", async () => {
    const skills = skillsRoot;
    assert.deepEqual(await missingSkills(registry, skills), []);
    const named = fakeBackend({ id: "lemmascript", skills: ["lemmascript-typescript", "lean4", "lean-proof"] });
    assert.deepEqual(await missingSkills([named], skills), []);
    const missing = fakeBackend({ id: "pulse-c", skills: ["pal-proving", "pulse-c-nowhere"] });
    assert.deepEqual(await missingSkills([named, missing], skills), [
        "pulse-c names the skill pulse-c-nowhere, and pulse-c-nowhere/SKILL.md doesn't exist",
    ]);
});

test("a backend carries knowledge and no gate: a registered backend has commands, CI steps and a skill, and nothing that decides a verdict", () => {
    for (const backend of registry) {
        assert.ok(isProofBackend(backend), backend.id);
        assert.ok(backend.skills.length > 0, `${backend.id} names a skill`);
        assert.ok(backend.ci.steps.length > 0, `${backend.id} has a CI step`);
        for (const removed of ["gate", "spots", "mutants", "checkers", "tiers", "probes", "refutationOnly", "guidance", "mcpServers"]) assert.ok(!(removed in backend), `${backend.id} has no ${removed}`);
    }
    assert.ok(!isProofBackend({ ...fakeBackend({ id: "bare" }), commands: undefined }), "a backend with no commands isn't one");
});

// The user ruled that a build or a proof has no wall-clock limit: nobody knows how long a proof will take. A backend's
// check and prove commands, which stages and CI run, carry no timeout.
test("no backend's check or prove command has a wall-clock limit", () => {
    for (const backend of registry) {
        const language = backend.languages[0] ?? "python";
        const unit: Unit = { name: "Unit", language, source: "src/unit::f", files: ["src/unit"] };
        for (const [kind, command] of [["check", backend.commands.check(unit)], ["prove", backend.commands.prove(unit)]] as const) {
            assert.equal(command.timeoutMs, undefined, `${backend.id}'s ${kind} command`);
        }
    }
});

test("resolution order: the plan's override, then a project setting for the unit's path, then one for its language, then the language's default, and a language no backend claims stays a trusted boundary", async () => {
    const rust = unit({ name: "Parse", language: "rust", source: "src/parse.rs::parse", files: ["src/parse.rs"] });
    const accepting = fakeBackend({ id: "verus", languages: ["rust"], supports: accepts(inPlace) });
    const list = [tlaModel, accepting, pulseC];
    const settings: BackendSettings = { units: { "src/parse.rs": "pulse-c" }, languages: { rust: "tla" } };

    assert.deepEqual(await resolve(rust, settings, "verus", list), { unit: "Parse", backend: "verus", relation: "in-place", chosenBy: "plan-override", why: "The plan names verus for Parse." });
    assert.deepEqual(await resolve(rust, settings, undefined, list), { unit: "Parse", backend: "pulse-c", relation: "extraction", chosenBy: "project-setting", why: "The project setting maps src/parse.rs to pulse-c." });
    assert.deepEqual(await resolve(rust, { languages: settings.languages }, undefined, list), { unit: "Parse", backend: "tla", relation: "model", chosenBy: "project-setting", why: "The project setting maps rust to tla." });
    assert.deepEqual(await resolve(rust, {}, undefined, list), { unit: "Parse", backend: "verus", relation: "in-place", chosenBy: "language-default", why: "verus is the default backend for rust." });
    assert.deepEqual(await resolve(unit(), {}, undefined, list), {
        unit: "Increment", backend: null, reasons: ["No backend verifies python in place"],
        why: "No backend verifies python in place, so Increment stays a trusted boundary with tests. If it is a protocol or a state machine, name that subject, and TLA+ checks a model of it.",
    });
    assert.deepEqual(await resolve(unit(), {}, undefined, []), await resolve(unit(), {}, undefined, list), "with no backend at all, the same");
});

test("a unit's path setting matches its name, source, path or a file first, then the deepest directory that holds it", async () => {
    const nested = unit({ name: "Checksum", language: "c", source: "lib/crypto/sum.c::checksum", files: ["lib/crypto/sum.c", "lib/crypto/sum.h"] });
    const chosen = async (units: Record<string, string>) => (await resolve(nested, { units }) as Extract<Resolution, { backend: string }>).why;
    assert.equal(await chosen({ lib: "verus", "lib/crypto/": "pulse-c" }), "The project setting maps lib/crypto/ to pulse-c.");
    assert.equal(await chosen({ "lib/crypto": "verus", "lib/crypto/sum.h": "pulse-c" }), "The project setting maps lib/crypto/sum.h to pulse-c.");
});

test("language names resolve through their normalized key, in the unit and in the project setting", async () => {
    const csharp = fakeBackend({ id: "pulse-csharp", languages: ["csharp"], supports: accepts(inPlace) });
    const resolved = await resolve(unit({ name: "Hash", language: "C#", source: "Hash.cs::Hash", files: ["Hash.cs"] }), {}, undefined, [csharp]);
    assert.equal(resolved.backend, "pulse-csharp");
    const typescript = await resolve(unit({ language: "typescript", source: "src/a.ts::f", files: ["src/a.ts"] }), { languages: { ts: "verus" } }, undefined, [fakeBackend({ id: "verus", languages: ["rust"] })]);
    assert.deepEqual(typescript, { unit: "Increment", backend: "verus", relation: "in-place", chosenBy: "project-setting", why: "The project setting maps ts to verus." });
});

test("a default the backend refuses takes the fallback it names, and the plan records the refusal", async () => {
    const service = unit({ name: "Service", language: "csharp", source: "Service.cs::Run", files: ["Service.cs"] });
    assert.deepEqual(await resolve(service), {
        unit: "Service", backend: "tla", relation: "model", chosenBy: "fallback", fellBackFrom: "pulse-csharp",
        why: "pulse-csharp is the default backend for csharp. pulse-csharp refused it: PALCS0594: try/catch is not translated. It falls back to tla.",
    });
    const viaSetting = await resolve(unit({ language: "python" }), { languages: { python: "pulse-csharp" } });
    assert.equal(viaSetting.backend, "tla", "a language setting is not an explicit choice for the unit, so its refusal may fall back");
    assert.equal((viaSetting as Extract<Resolution, { backend: string }>).chosenBy, "fallback");
});

test("why a backend takes a unit the way it does is added to the plan's reason, chosen by default or by fallback", async () => {
    const surveyed = fakeBackend({ id: "pulse-c", languages: ["c"], supports: async () => ({ ok: true, relation: extraction, why: "PAL can't annotate it: a block-scope static." }) });
    const parse = unit({ name: "Parse", language: "c", source: "parse.c", files: ["parse.c"] });
    assert.equal((await resolve(parse, {}, undefined, [surveyed])).why, "pulse-c is the default backend for c. PAL can't annotate it: a block-scope static.");
    const refusing = fakeBackend({ id: "pulse-c", languages: ["c"], supports: refuses(["PAL can't survey it"], "lemma") });
    const explaining = fakeBackend({ id: "lemma", supports: async () => ({ ok: true, relation: model, why: "It is modelled." }) });
    assert.equal((await resolve(parse, {}, undefined, [refusing, explaining])).why, "pulse-c is the default backend for c. pulse-c refused it: PAL can't survey it. It falls back to lemma. It is modelled.");
});

test("a refusal that names no fallback resolves to a trusted boundary with tests, not to another backend", async () => {
    const rust = unit({ name: "Parse", language: "rust", source: "src/parse.rs::parse", files: ["src/parse.rs"] });
    assert.deepEqual(await resolve(rust), {
        unit: "Parse", backend: null, refusedBy: "verus", reasons: ["uses a trait object Verus can't verify"],
        why: "verus is the default backend for rust. verus refused it: uses a trait object Verus can't verify. It names no fallback, so no backend verifies this unit: it stays a trusted boundary with tests.",
    });
    const chained = fakeBackend({ id: "pulse-c", languages: ["c"], supports: refuses(["union punning"], "verus") });
    const boundary = await resolve(unit({ name: "Pack", language: "c", source: "pack.c::pack", files: ["pack.c"] }), {}, undefined, [verus, chained]);
    assert.deepEqual(boundary, {
        unit: "Pack", backend: null, refusedBy: "verus", reasons: ["uses a trait object Verus can't verify"],
        why: "pulse-c is the default backend for c. pulse-c refused it: union punning. It falls back to verus. verus refused it: uses a trait object Verus can't verify. It names no fallback, so no backend verifies this unit: it stays a trusted boundary with tests.",
    });
});

test("an explicit override is never replaced silently: a refusal of the plan's or the unit's setting stops the plan, fallback or not", async () => {
    const service = unit({ name: "Service", language: "csharp", source: "Service.cs::Run", files: ["Service.cs"] });
    const rust = unit({ name: "Parse", language: "rust", source: "src/parse.rs::parse", files: ["src/parse.rs"] });
    await assert.rejects(resolve(service, {}, "pulse-csharp"),
        stops(/^The plan names pulse-csharp for Service\. pulse-csharp refused it: PALCS0594: try\/catch is not translated\. An explicit choice is never replaced by a fallback or a trusted boundary, so the plan stops here/));
    await assert.rejects(resolve(service, { units: { "Service.cs": "pulse-csharp" } }), stops(/^The project setting maps Service\.cs to pulse-csharp\. pulse-csharp refused it/));
    await assert.rejects(resolve(rust, {}, "verus"), stops(/^The plan names verus for Parse\. verus refused it: .* never replaced by a fallback or a trusted boundary/));
    await assert.rejects(resolve(rust, { units: { src: "verus" } }), stops(/^The project setting maps src to verus\. verus refused it/));
    const caught = await resolve(rust, {}, "verus").catch((error: unknown) => error);
    assert.ok(caught instanceof BackendResolutionStop);
    assert.equal(caught.unit, "Parse");
});

test("a choice no registered backend can carry out stops the plan and says why", async () => {
    await assert.rejects(resolve(unit(), {}, "dafny"), stops(/^The plan names dafny for Increment, which is not a registered backend \(registered: tla, verus, pulse-csharp, pulse-c\)\.$/));
    await assert.rejects(resolve(unit(), { languages: { python: "dafny" } }), stops(/^The project setting maps python to dafny for Increment, which is not a registered backend/));
    await assert.rejects(resolve(unit(), {}, "dafny", []), stops(/registered: none/));
    const unknownFallback = fakeBackend({ id: "pulse-c", languages: ["c"], supports: refuses(["goto"], "karamel") });
    await assert.rejects(resolve(unit({ language: "c" }), {}, undefined, [unknownFallback]), stops(/pulse-c names the fallback karamel for Increment, which is not a registered backend/));
    const ping = fakeBackend({ id: "ping", languages: ["go"], supports: refuses(["no"], "pong") });
    const pong = fakeBackend({ id: "pong", languages: ["zig"], supports: refuses(["no"], "ping") });
    await assert.rejects(resolve(unit({ language: "go" }), {}, undefined, [ping, pong]), stops(/Its fallback ping already refused Increment\.$/));
});

test("a setting the routing rule never reaches is never read: a plan override or the unit's setting wins over an unregistered language setting, settings that aren't maps, a backend whose languages can't be read and a subject that can't be read", async () => {
    const rust = unit({ name: "Parse", language: "rust", source: "src/parse.rs::parse", files: ["src/parse.rs"] });
    const accepting = fakeBackend({ id: "verus", languages: ["rust"], supports: accepts(inPlace) });
    const noLanguages = { ...fakeBackend({ id: "broken" }), languages: undefined } as unknown as ProofBackend;
    const planned = { unit: "Parse", backend: "verus", relation: "in-place", chosenBy: "plan-override", why: "The plan names verus for Parse." };
    assert.deepEqual(await resolve(rust, { languages: { rust: "dafny" } }, "verus", [accepting]), planned);
    assert.deepEqual(await resolve(rust, { units: null, languages: null } as unknown as BackendSettings, "verus", [accepting]), planned);
    assert.deepEqual(await resolve(rust, {}, "verus", [noLanguages, accepting]), planned);
    const unreadable = Object.defineProperty(fakeBackend({ id: "unreadable" }), "languages", { get: () => { throw new Error("languages read"); } });
    assert.deepEqual(await resolve(rust, { units: { "src/parse.rs": "verus" } }, undefined, [unreadable, accepting]),
        { unit: "Parse", backend: "verus", relation: "in-place", chosenBy: "project-setting", why: "The project setting maps src/parse.rs to verus." });
    const protocol = await resolve({ ...rust, subject: "protocol" }, { languages: { rust: "dafny" } }, undefined, [noLanguages, tlaModel]);
    assert.equal(protocol.backend, "tla", "a protocol goes to TLA+ without reading the language's setting or default");
    const unreadSubject = Object.defineProperty({ ...rust }, "subject", { get: () => { throw new Error("subject read"); } }) as Unit;
    assert.deepEqual(await resolve(unreadSubject, {}, "verus", [accepting]), planned, "the plan's backend decides without reading the unit's subject");
    assert.equal((await resolve(unreadSubject, { units: { "src/parse.rs": "verus" } }, undefined, [accepting])).backend, "verus", "so does the unit's setting");
    let reads = 0;
    const countedSubject = Object.defineProperty({ ...rust }, "subject", { get: () => { reads += 1; return "state-machine"; } }) as Unit;
    assert.equal((await resolve(countedSubject, {}, undefined, [accepting, tlaModel])).backend, "verus");
    assert.equal(reads, 1, "with no override the unit's subject is read once");
});

test("resolution hands the unit and signal to supports(), and an aborted signal stops it", async () => {
    const seen: { unit: Unit; signal: AbortSignal }[] = [];
    const watching = fakeBackend({ id: "watching", languages: ["python"], supports: async (target, given) => { seen.push({ unit: target, signal: given }); return { ok: true, relation: model }; } });
    const target = unit();
    await resolve(target, {}, undefined, [watching]);
    assert.equal(seen[0]?.unit, target);
    assert.equal(seen[0]?.signal, signal);
    const controller = new AbortController();
    controller.abort(new Error("cancelled"));
    await assert.rejects(resolveBackend(target, {}, undefined, controller.signal, [watching]), /cancelled/);
    assert.equal(seen.length, 1, "an aborted resolution asks no backend");
});

test("the backend a plan names is its id, even when intent followed it with prose; text that starts with no registered id stays whole and is refused by name", async () => {
    const { namedBackend } = await import("../src/backends/resolve.ts");
    assert.equal(namedBackend("lemmascript (named in backends.json from the earlier run)", registry), "lemmascript");
    assert.equal(namedBackend("  Verus ", registry), "verus");
    assert.equal(namedBackend("", registry), undefined);
    assert.equal(namedBackend("coq, the user's favourite", registry), "coq, the user's favourite");
    assert.equal(namedBackend("tla for the session protocol + lemmascript for reactions.ts::toggle", registry), undefined);
    assert.equal(namedBackend("tla + lemmascript", registry), undefined);
});

const lemma = fakeBackend({ id: "lemmascript", languages: ["javascript"], supports: accepts(inPlace) });
const acceptingVerus = fakeBackend({ id: "verus", languages: ["rust"], supports: accepts(inPlace) });
const acceptingCsharp = fakeBackend({ id: "pulse-csharp", languages: ["csharp"], supports: accepts(inPlace) });
const bySubject = [acceptingVerus, lemma, pulseC, acceptingCsharp, tlaModel];
const subjectUnit = (language: string, subject?: UnitSubject) => unit({ name: "Unit", language, source: `src/unit.${language}::f`, files: [`src/unit.${language}`], ...subject === undefined ? {} : { subject } });
const chosen = (resolution: Resolution) => resolution.backend === null ? [null] : [resolution.backend, resolution.chosenBy];

test("subject rule: a protocol between several actors goes to TLA+, in whatever language it is written, ahead of the project's language setting", async () => {
    for (const language of ["javascript", "rust", "python", "c"]) {
        assert.deepEqual(chosen(await resolve(subjectUnit(language, "protocol"), {}, undefined, bySubject)), ["tla", "unit-subject"], language);
    }
    const resolved = await resolve(subjectUnit("javascript", "protocol"), { languages: { typescript: "lemmascript" } }, undefined, bySubject);
    assert.deepEqual(resolved, {
        unit: "Unit", backend: "tla", relation: "model", chosenBy: "unit-subject",
        why: "Unit is a protocol between several actors, whose guarantees hold over every interleaving its model checker explores, so it goes to tla.",
    });
});

test("subject rule: a state machine and stateful or async code go to their language's own backend first, which proves the code itself", async () => {
    const expected: Record<string, string> = { javascript: "lemmascript", rust: "verus", csharp: "pulse-csharp" };
    for (const subject of ["state-machine", "stateful-or-async"] as const) {
        for (const [language, backend] of Object.entries(expected)) {
            assert.deepEqual(chosen(await resolve(subjectUnit(language, subject), {}, undefined, bySubject)), [backend, "language-default"], `${subject} in ${language}`);
        }
    }
    assert.equal((await resolve(subjectUnit("javascript", "state-machine"), {}, undefined, bySubject)).why,
        "Unit is one program's state machine, which its language's own backend proves in place when its tool accepts the code, and a TLA+ model checks otherwise. lemmascript is the default backend for javascript.");
    assert.equal((await resolve(subjectUnit("rust", "stateful-or-async"), {}, undefined, bySubject)).why,
        "Unit is stateful or async code, which its language's own backend proves in place when its tool accepts the code. verus is the default backend for rust.");
});

test("subject rule: when the language's own backend refuses a state machine, its model takes it, even where the backend names no fallback; stateful code has no model", async () => {
    const refusingLemma = fakeBackend({ id: "lemmascript", languages: ["javascript"], supports: refuses(["lsc gen --backend=lean refuses src/unit.javascript: Unsupported expression: await f()"]) });
    const refusingVerus = fakeBackend({ id: "verus", languages: ["rust"], supports: refuses(["verus rejects it"]) });
    const refusing = [refusingVerus, refusingLemma, tlaModel];
    const screen = await resolve(subjectUnit("javascript", "state-machine"), {}, undefined, refusing);
    assert.deepEqual(chosen(screen), ["tla", "fallback"]);
    assert.match(screen.why, /lemmascript refused it: lsc gen --backend=lean refuses src\/unit\.javascript: Unsupported expression: await f\(\)\. It goes to tla, the model its subject names\.$/);
    assert.deepEqual(chosen(await resolve(subjectUnit("rust", "state-machine"), {}, undefined, refusing)), ["tla", "fallback"]);
    assert.deepEqual(chosen(await resolve(subjectUnit("rust", "stateful-or-async"), {}, undefined, refusing)), [null], "stateful code keeps the backend's own fallback, here none");
    assert.deepEqual(chosen(await resolve(subjectUnit("rust", "pure-function"), {}, undefined, refusing)), [null], "a pure function keeps the backend's own fallback, here none");
});

test("subject rule: a state machine in a language no backend verifies in place goes straight to TLA+, stateful code there stays a trusted boundary, and a language setting is still honored", async () => {
    assert.deepEqual(chosen(await resolve(subjectUnit("python", "state-machine"), {}, undefined, bySubject)), ["tla", "unit-subject"]);
    assert.equal((await resolve(subjectUnit("python", "state-machine"), {}, undefined, bySubject)).why,
        "Unit is one program's state machine, which its language's own backend proves in place when its tool accepts the code, and a TLA+ model checks otherwise. No backend verifies python in place, so it goes to tla.");
    assert.deepEqual(await resolve(subjectUnit("python", "stateful-or-async"), {}, undefined, bySubject), {
        unit: "Unit", backend: null, reasons: ["No backend verifies python in place"],
        why: "Unit is stateful or async code, which its language's own backend proves in place when its tool accepts the code. No backend verifies python in place, so Unit stays a trusted boundary with tests. If it is a protocol or a state machine, name that subject, and TLA+ checks a model of it.",
    });
    assert.deepEqual(chosen(await resolve(subjectUnit("rust", "state-machine"), { languages: { rust: "tla" } }, undefined, bySubject)), ["tla", "project-setting"]);
    assert.deepEqual(chosen(await resolve(subjectUnit("rust", "state-machine"), {}, "tla", bySubject)), ["tla", "plan-override"]);
});

test("every subject, language and in-place answer resolves by one rule: the language's own backend when its tool accepts, TLA+ for a protocol, and for a state machine it refuses, a trusted boundary otherwise", async () => {
    const languages = { javascript: "lemmascript", rust: "verus", c: "pulse-c", csharp: "pulse-csharp", python: undefined } as const;
    const answers = { accepts: accepts(inPlace), "refuses, naming tla": refuses(["no"], "tla"), "refuses, naming none": refuses(["no"]) } as const;
    for (const [answer, supports] of Object.entries(answers)) {
        const inPlaceBackends = Object.values(languages).filter(id => id !== undefined).map(id => fakeBackend({ id, languages: [Object.entries(languages).find(([, backend]) => backend === id)![0]], supports }));
        const list = [...inPlaceBackends, tlaModel];
        for (const subject of [undefined, ...unitSubjects]) {
            for (const [language, own] of Object.entries(languages)) {
                const label = `${subject ?? "no subject"} in ${language}, whose backend ${own === undefined ? "doesn't exist" : answer}`;
                const resolved = await resolve(subjectUnit(language, subject), {}, undefined, list);
                const model = subject === undefined ? undefined : subjectBackends[subject];
                if (subject === "protocol") assert.deepEqual(chosen(resolved), ["tla", "unit-subject"], label);
                else if (own === undefined) assert.deepEqual(chosen(resolved), model === undefined ? [null] : [model, "unit-subject"], label);
                else if (answer === "accepts") assert.deepEqual(chosen(resolved), [own, "language-default"], label);
                else if (model !== undefined) assert.deepEqual(chosen(resolved), [model, "fallback"], label);
                else assert.deepEqual(chosen(resolved), answer === "refuses, naming tla" ? ["tla", "fallback"] : [null], label);
            }
        }
    }
});

test("subject rule: a pure function goes to its language's own backend, LemmaScript for TypeScript, Verus for Rust, Pulse for C and C#, and the project's language setting still applies", async () => {
    const expected: Record<string, string | undefined> = { javascript: "lemmascript", rust: "verus", c: "pulse-c", csharp: "pulse-csharp", python: undefined };
    for (const [language, backend] of Object.entries(expected)) {
        assert.deepEqual(chosen(await resolve(subjectUnit(language, "pure-function"), {}, undefined, bySubject)), backend === undefined ? [null] : [backend, "language-default"], language);
    }
    assert.equal((await resolve(subjectUnit("rust", "pure-function"), {}, undefined, bySubject)).why, "Unit is a pure function, which its language's own backend verifies in place. verus is the default backend for rust.");
    assert.deepEqual(chosen(await resolve(subjectUnit("rust", "pure-function"), { languages: { rust: "tla" } }, undefined, bySubject)), ["tla", "project-setting"]);
});

test("subject rule: with no subject the language's setting, default and fallbacks are exactly what they were", async () => {
    for (const language of ["javascript", "rust", "c", "csharp", "python"]) {
        const target = subjectUnit(language);
        const without = await resolve(target, {}, undefined, bySubject);
        const withoutTla = await resolve(target, {}, undefined, bySubject.filter(backend => backend.id !== "tla"));
        assert.deepEqual(without, withoutTla, language);
        assert.notEqual((without as Extract<Resolution, { backend: string }>).chosenBy, "unit-subject", language);
    }
    assert.deepEqual(await resolve(unit({ name: "Service", language: "csharp", source: "Service.cs::Run", files: ["Service.cs"] })), {
        unit: "Service", backend: "tla", relation: "model", chosenBy: "fallback", fellBackFrom: "pulse-csharp",
        why: "pulse-csharp is the default backend for csharp. pulse-csharp refused it: PALCS0594: try/catch is not translated. It falls back to tla.",
    });
});

test("subject rule: the plan's choice and the project's setting for the unit come before the subject, and a subject's backend that refuses the unit falls back like a default", async () => {
    const protocol = subjectUnit("rust", "protocol");
    assert.deepEqual(chosen(await resolve(protocol, {}, "verus", bySubject)), ["verus", "plan-override"]);
    assert.deepEqual(chosen(await resolve(protocol, { units: { "src/unit.rust": "pulse-c" } }, undefined, bySubject)), ["pulse-c", "project-setting"]);
    const refusingTla = fakeBackend({ id: "tla", supports: refuses(["not a protocol after all"], "verus") });
    const fellBack = await resolve(protocol, {}, undefined, [acceptingVerus, refusingTla]);
    assert.deepEqual(chosen(fellBack), ["verus", "fallback"]);
    assert.match(fellBack.why, /so it goes to tla\. tla refused it: not a protocol after all\. It falls back to verus\.$/);
});

test("a unit's subject is read from what the intent stage wrote, and a word that names no subject is no subject", () => {
    assert.deepEqual(unitSubjects, ["protocol", "state-machine", "pure-function", "stateful-or-async"]);
    assert.equal(unitSubjectOf("State machine"), "state-machine");
    assert.equal(unitSubjectOf("Protocol"), "protocol");
    assert.equal(unitSubjectOf(" pure function "), "pure-function");
    assert.equal(unitSubjectOf("stateful_or_async"), "stateful-or-async");
    for (const none of [undefined, "", "a protocol, mostly", "async"]) assert.equal(unitSubjectOf(none), undefined, String(none));
    assert.equal(asUnit({ name: "U", language: "typescript", source: "src/u.ts::u", files: ["src/u.ts"], subject: "Protocol" }).subject, "protocol");
    assert.ok(!("subject" in asUnit({ name: "U", language: "typescript", source: "src/u.ts::u", files: ["src/u.ts"], subject: "" })));
});

test("every backend a subject rule names is registered, and no language default goes to TLA+", () => {
    for (const [subject, id] of Object.entries(subjectBackends)) assert.ok(registry.some(backend => backend.id === id), `${subject} goes to ${id}`);
    assert.deepEqual(registry.find(backend => backend.id === "tla")?.languages, []);
});

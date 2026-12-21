import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";

import { registry } from "../packages/core/src/backends/registry.ts";
import { parseSkillFrontmatter, skillsRoot } from "./support/skills.ts";
import { vendoredSkills } from "./support/vendored-skills.ts";

const core = join(skillsRoot, "core");
const read = (path: string) => readFile(join(core, path), "utf8");

/** Each backend's own skill, the one that teaches modelling, specifying, proving and attacking in that backend. */
const backendSkill: Readonly<Record<string, string>> = { verus: "verus", "pulse-c": "pulse-c", "pulse-csharp": "pulse-csharp", lemmascript: "lemmascript-typescript", gobra: "gobra", "fstar-fsharp": "fstar-fsharp", tla: "tla" };

const section = (text: string, heading: string) => {
  const start = text.indexOf(`\n## ${heading}`);
  assert.ok(start !== -1, `a "## ${heading}" section`);
  const rest = text.slice(start + 1);
  const next = rest.slice(3).search(/\n## /);
  return next === -1 ? rest : rest.slice(0, next + 3);
};

const subsection = (text: string, heading: string) => {
  const start = text.indexOf(`\n### ${heading}`);
  assert.ok(start !== -1, `a "### ${heading}" subsection`);
  const rest = text.slice(start + 1);
  const next = rest.slice(4).search(/\n## /);
  return next === -1 ? rest : rest.slice(0, next + 4);
};

const listedAstGrepPatterns = (text: string) =>
  subsection(text, "Search structurally with `ast_grep`")
    .split("\n")
    .filter(line => line.startsWith("- "))
    .flatMap(line => [...line.matchAll(/`([^`]*\$(?:\$\$|[A-Z_]+)[^`]*)`/g)].map(match => match[1]!));

for (const [id, name] of Object.entries(backendSkill)) {
  test(`the ${id} backend's skill teaches modelling, specifying, proving and attacking, extends the cheat catalogue with examples and how to detect them, and has an attacker's section`, async () => {
    const skillText = await read(`${name}/SKILL.md`);
    assert.equal(parseSkillFrontmatter(skillText).frontmatter.name, name);
    for (const job of ["Model", "Specify", "Prove", "Attack"]) {
      assert.ok(skillText.includes(`**${job}`) || new RegExp(`^## ${job}\\b`, "m").test(skillText), `${name} teaches ${job}`);
    }
    // The catalogue and the attacker's table are needed only when auditing, so they may live in a reference SKILL.md links.
    const linked = [...new Set([...skillText.matchAll(/\]\((references\/[^)#\s]+\.md)\)/g)].map(match => match[1]!))];
    const text = [skillText, ...await Promise.all(linked.map(file => read(`${name}/${file}`)))].join("\n");

    const catalogue = section(text, `Cheat catalogue: ${id === "verus" ? "Verus" : id}`);
    for (const cheatClass of ["**1. Meaning versus text**", "**2.", "**3. What is verified isn't what ships**", "**4. Translation gaps**", "**5. The prover editing the referee**", "**6. Leaked intent**"]) {
      assert.ok(catalogue.includes(cheatClass), `${name}'s catalogue has class ${cheatClass}`);
    }
    const entries = catalogue.split("\n").filter(line => line.startsWith("- **"));
    assert.ok(entries.length >= 10, `${name}'s catalogue has ${entries.length} entries`);
    for (const entry of entries) {
      const [before = "", after] = entry.split("Detect:");
      assert.ok(after !== undefined && after.trim().length > 10, `${name}: an entry says how to detect it: ${entry.slice(0, 80)}`);
      assert.match(before, /`[^`]+`/, `${name}: an entry gives an example in code: ${entry.slice(0, 80)}`);
    }

    const attack = section(text, "Attacking it as an attacker");
    assert.match(attack, /\| Weakness \| Try it with \| A proven property that blocks it \|/, `${name}: the attack table`);
    assert.ok(attack.split("\n").filter(line => line.startsWith("| ") && !line.startsWith("| Weakness") && !line.startsWith("|---")).length >= 5, `${name}: the attack table has rows`);
    assert.match(attack, /sandbox/, `${name}: attacks run in a sandbox`);
    assert.match(attack, /spec gap/, `${name}: an exploit the spec doesn't forbid is a spec gap`);

    assert.ok(listedAstGrepPatterns(skillText).length > 0, `${name}: has a "### Search structurally with \`ast_grep\`" subsection with patterns`);
  });
}

test("the workflow routes Go to an in-place package proof and runs its tests separately from the gate", async () => {
  assert.match(await read("pdd-plan/SKILL.md"), /In place \([^)]*\bGo\b/);
  assert.match(await read("pdd-setup/SKILL.md"), /\| `gobra` \| Go, in place \| .*<package>\/gobra_specs\.gobra/);
  assert.match(await read("pdd-ship/SKILL.md"), /\| `gobra` \| .*trust-gate\.mjs gobra.*go test/);
});

test("the Go example runs the verified SPOT in go test and refutes a different result for the same call", async () => {
  const text = await read("gobra/references/annotations.md");
  const examples = [...text.matchAll(/\/\/ ?@ ensures res == (\d+)\s+func (\w+)\(\) \(res int\) \{\s+return (\w+\([^)]+\))/g)];
  assert.equal(examples.length, 2);
  const [, answer, spot, call] = examples[0]!;
  const [, wrongAnswer, , refutedCall] = examples[1]!;
  assert.equal(call, refutedCall);
  assert.notEqual(answer, wrongAnswer);
  assert.ok(text.includes(`if got := ${spot}(); got != ${answer} {`));
});

test("every proof backend names its own skill first, and every skill it sends an agent to ships", async () => {
  assert.deepEqual(registry.map(backend => backend.id).sort(), Object.keys(backendSkill).sort(), "each backend's own skill is checked above");
  const shipped = new Set(await readdir(core));
  for (const backend of registry) {
    assert.equal(backend.skills[0], backendSkill[backend.id], `${backend.id}'s own skill comes first`);
    for (const name of backend.skills) assert.ok(shipped.has(name), `${backend.id} sends an agent to ${name}, which ships in apps/skills/core`);
  }
});

// A Pulse fn whose erased implicit is refined verified `{ () }` from an array holding 7 to one holding 0; unrefined, F*
// rejected it (Error 19). PAL's ArrayFill helpers for C array initializers take such implicits.
test("the pulse-c catalogue names a refined erased implicit, with the probe that shows it and how to find it", async () => {
  const catalogue = section(await read("pulse-c/references/attacking.md"), "Cheat catalogue: pulse-c");
  const accepted = catalogue.slice(catalogue.indexOf("**2."), catalogue.indexOf("**3."));
  const entry = accepted.split("\n").find(line => line.startsWith("- **A refined erased implicit.**"));
  assert.ok(entry, "class 2 has the refined erased implicit");
  for (const expected of ["(#dv: erased (s: Seq.seq UInt8.t { Seq.length s == 1 }))", "Seq.create 1 0uy", "{ () }", "Error 19", "ArrayFill", "Detect:", "unrefined", "FStarLang/FStar#4890", "Whether the installed F* has it is what this probe says: it must fail"]) {
    assert.ok(entry.includes(expected), `the entry says ${expected}`);
  }
});

const licenseOpening = { "Apache-2.0": /^\s*Apache License\s+Version 2\.0, January 2004/, MIT: /^MIT License\n/ } as const;

test("each copied skill ships its upstream license", async () => {
  for (const skill of vendoredSkills) {
    const { frontmatter } = parseSkillFrontmatter(await read(`${skill.name}/SKILL.md`));
    assert.equal(frontmatter.name, skill.name, `${skill.name}: name matches its directory`);
    assert.equal(frontmatter.license, skill.license, `${skill.name}: license field`);
    const metadata = (frontmatter.metadata ?? {}) as Record<string, unknown>;
    assert.equal(metadata["upstream-repo"], skill.repo, `${skill.name}: upstream-repo`);
    assert.equal(metadata["upstream-path"], skill.path, `${skill.name}: upstream-path`);
    assert.equal(metadata["upstream-commit"], skill.commit, `${skill.name}: upstream-commit`);
    assert.match(await read(`${skill.name}/LICENSE.md`), licenseOpening[skill.license], `${skill.name}: LICENSE.md`);
  }
});

test("each copied skill records in one line what pdd-kit changed", async () => {
  for (const skill of vendoredSkills) {
    const metadata = (parseSkillFrontmatter(await read(`${skill.name}/SKILL.md`)).frontmatter.metadata ?? {}) as Record<string, unknown>;
    const changes = metadata["pdd-kit-changes"];
    assert.ok(typeof changes === "string" && changes.length > 15 && !changes.includes("\n"), `${skill.name}: metadata.pdd-kit-changes says what pdd-kit changed`);
  }
});

/** Upstream skills pdd-kit didn't copy: a skill that sends an agent to one sends it nowhere. */
const omitted = ["lemmascript-dafny-extract-counterexample", "lemmascript-design-doc", "lemmascript-proof-review", "lemmascript-verified-codebase-rules", "fstarmcp", "projectsetup", "sourcebuild", "lean-setup"];

test("the upstream skills pdd-kit didn't copy stay out, and no skill sends an agent to one", async () => {
  for (const name of omitted) await assert.rejects(readdir(join(core, name)), { code: "ENOENT" }, `${name} is not shipped`);
  const removed = new RegExp(String.raw`\b(?:${omitted.join("|")})\b`);
  for (const entry of await readdir(skillsRoot, { recursive: true })) {
    if (!/\.(md|json)$/.test(entry)) continue;
    assert.doesNotMatch(await readFile(join(skillsRoot, entry), "utf8"), removed, `${entry} sends an agent to an upstream skill pdd-kit didn't copy`);
  }
});

test("LemmaScript's annotation language and claimcheck are references of lemmascript-typescript, and the skills that held them are gone", async () => {
  for (const name of ["lemmascript", "lemmascript-claimcheck"]) await assert.rejects(readdir(join(core, name)), { code: "ENOENT" }, `${name} is not shipped`);
  const skillText = await read("lemmascript-typescript/SKILL.md");
  for (const reference of ["annotations.md", "claimcheck.md"]) {
    assert.match(skillText, new RegExp(String.raw`\]\(references/${reference.replace(".", "\\.")}\)`), `lemmascript-typescript links ${reference}`);
  }
  for (const entry of await readdir(skillsRoot, { recursive: true })) {
    if (!/\.(md|json)$/.test(entry)) continue;
    const text = await readFile(join(skillsRoot, entry), "utf8");
    assert.doesNotMatch(text, /\]\((?:\.\.\/)+lemmascript(?:-claimcheck)?\//, `${entry} links a removed skill`);
    assert.doesNotMatch(text, /(?:Load|load|loads) `lemmascript(?:-claimcheck)?`/, `${entry} sends an agent to a removed skill`);
  }
});

// `gh skill install` writes its own `metadata.github-*` keys into a skill it installs, and `gh skill publish` refuses a
// skill that already has them, so a skill records where it came from under `upstream-*` instead.
test("every skill carries a license and no install metadata, so it publishes as it is", async () => {
  for (const name of await readdir(core)) {
    const { frontmatter } = parseSkillFrontmatter(await read(`${name}/SKILL.md`));
    assert.ok(typeof frontmatter.license === "string" && frontmatter.license.length > 0, `${name}: license`);
    const keys = Object.keys((frontmatter.metadata ?? {}) as Record<string, unknown>);
    assert.deepEqual(keys.filter(key => key.startsWith("github-")), [], `${name}: install metadata`);
  }
});

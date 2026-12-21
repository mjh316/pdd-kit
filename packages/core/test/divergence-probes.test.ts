import "./support/setup.ts";
import assert from "node:assert/strict";
import { test } from "node:test";

import {
  divergenceProbes, languageKey, languageProbes, normalizeLanguage, universalProbes,
} from "../src/workflows/lib/divergence-probes.ts";

test("the probe table covers all 27 supported languages with non-empty probe lists", () => {
  assert.equal(divergenceProbes.length, 27);
  const ids = new Set(divergenceProbes.map(row => row.id));
  assert.equal(ids.size, 27, "every language id is unique");
  for (const id of ["javascript", "python", "java", "csharp", "kotlin", "go", "rust", "c", "cpp", "swift", "objective-c", "ruby", "php", "scala", "dart", "elixir", "haskell", "ocaml", "fsharp", "lua", "r", "julia", "shell", "sql", "zig", "fortran", "cobol"]) {
    const row = divergenceProbes.find(candidate => candidate.id === id);
    assert.ok(row, `missing ${id}`);
    assert.ok(row.probes.length >= 3, `${id} has at least 3 probes`);
  }
  assert.ok(languageProbes("typescript")?.probes.includes("integers near 2^53"));
  assert.ok(languageProbes("python")?.probes.includes("// and % with negatives"));
  assert.ok(languageProbes("rust")?.probes.includes("overflow panic in debug vs wrapping in release"));
});

test("the universal probes cover boundaries, NaN, infinities, text encoding, and exceptions", () => {
  assert.deepEqual(universalProbes, [
    "empty and single-element collections",
    "maximum and minimum values of each numeric type",
    "NaN",
    "±Infinity",
    "-0.0",
    "duplicate keys",
    "non-ASCII and astral-plane text",
    "very long inputs",
    "inputs that make the code throw",
  ]);
});

test("language names, aliases and extensions resolve to one row each", () => {
  for (const [name, id] of [
    ["ts", "javascript"], ["js", "javascript"], [" TypeScript ", "javascript"], ["py", "python"], [".py", "python"], ["cs", "csharp"],
    ["C#", "csharp"], ["kt", "kotlin"], ["golang", "go"], ["gobra", "go"], ["rs", "rust"], ["Rust", "rust"], ["c++", "cpp"], ["cpp", "cpp"],
    ["objc", "objective-c"], ["Objective-C", "objective-c"], ["sh", "shell"], ["bash", "shell"], ["Shell (Bash)", "shell"],
    ["F#", "fsharp"], ["fs", "fsharp"], ["ml", "ocaml"], ["erlang", "elixir"], ["c", "c"], ["COBOL", "cobol"], ["Elixir / Erlang", "elixir"],
    ["C (C11, cc -std=c11)", "c"], ["Python 3.12", "python"], ["Rust (edition 2021)", "rust"], ["TypeScript (Node 22)", "javascript"],
  ] as const) assert.equal(normalizeLanguage(name), id, name);
  assert.equal(normalizeLanguage("brainfuck"), undefined);
  assert.equal(normalizeLanguage("Visual Basic"), undefined, "a first word that is not a language names no language");
  assert.equal(languageKey("  Objective   C "), "objective c");
  const keys = divergenceProbes.flatMap(row => [row.id, row.label.toLowerCase(), ...row.aliases].map(languageKey).map(key => `${key}→${row.id}`));
  const owners = new Map<string, string>();
  for (const entry of keys) {
    const [key, id] = entry.split("→") as [string, string];
    assert.ok(!owners.has(key) || owners.get(key) === id, `${key} names both ${owners.get(key)} and ${id}`);
    owners.set(key, id);
  }
});

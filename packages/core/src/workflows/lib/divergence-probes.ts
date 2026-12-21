/**
 * Divergence probes: the language behaviors a model, translation or rewrite of the code most often gets wrong, which
 * every crosscheck harness feeds the code and the model. Prompts and input generators read this one list, and agents extend it per unit.
 */

/** One language's row: the names it goes by and the probes for it. */
export type LanguageProbes = {
  id: string;
  label: string;
  aliases: readonly string[];
  probes: readonly string[];
};

/** Probes every language gets on top of its own. */
export const universalProbes: readonly string[] = [
  "empty and single-element collections",
  "maximum and minimum values of each numeric type",
  "NaN",
  "±Infinity",
  "-0.0",
  "duplicate keys",
  "non-ASCII and astral-plane text",
  "very long inputs",
  "inputs that make the code throw",
];

export const divergenceProbes: readonly LanguageProbes[] = [
  {
    id: "javascript",
    label: "JavaScript / TypeScript",
    aliases: ["javascript", "typescript", "js", "ts", "jsx", "tsx", "mjs", "cjs", "mts", "cts", "node", "nodejs", "node.js", "deno", "bun", "ecmascript"],
    probes: [
      "integers near 2^53",
      "-0",
      "NaN !== NaN",
      "UTF-16 surrogate pairs in length and indexing",
      "default sort() comparing as strings",
      "== and + coercion",
      "parseInt radix",
      "undefined vs missing property",
      "unsound TS types at runtime (any, casts)",
    ],
  },
  {
    id: "python",
    label: "Python",
    aliases: ["python", "py", "python3", "py3", "cpython", "pypy"],
    probes: [
      "unbounded int vs IEEE float",
      "// and % with negatives",
      "round half-to-even",
      "-0.0",
      "NaN in comparisons and sorted",
      "dict insertion order",
      "mutable default arguments",
      "str code points vs bytes",
      "is vs ==",
    ],
  },
  {
    id: "java",
    label: "Java",
    aliases: ["java", "jvm"],
    probes: [
      "int/long overflow wraparound",
      "integer division and % toward zero",
      "UTF-16 String.length",
      "Integer cache ==",
      "-0.0 vs 0.0 in equals",
      "HashMap iteration order",
      "Math.round on negatives",
    ],
  },
  {
    id: "csharp",
    label: "C#",
    aliases: ["c#", "csharp", "cs", "c-sharp", "dotnet"],
    probes: [
      "int overflow (unchecked default vs checked)",
      "decimal vs double",
      "banker's rounding in Math.Round",
      "UTF-16 string",
      "culture-sensitive comparison and parsing",
      "Dictionary order",
    ],
  },
  {
    id: "kotlin",
    label: "Kotlin",
    aliases: ["kotlin", "kt", "kts"],
    probes: [
      "JVM integer overflow",
      "Int vs Long promotion",
      "platform types from Java (nulls)",
      "UTF-16 strings",
      "== vs ===",
    ],
  },
  {
    id: "go",
    label: "Go",
    aliases: ["go", "golang", "gobra"],
    probes: [
      "integer wraparound",
      "division toward zero",
      "randomized map iteration",
      "len in bytes vs runes",
      "nil vs empty slices and maps",
      "float64 formatting",
    ],
  },
  {
    id: "rust",
    label: "Rust",
    aliases: ["rust", "rs"],
    probes: [
      "overflow panic in debug vs wrapping in release",
      "as truncation and saturation",
      "char vs byte indices in str",
      "f64 NaN ordering",
      "HashMap order",
    ],
  },
  {
    id: "c",
    label: "C",
    aliases: ["c", "h", "c99", "c11", "c17", "c23"],
    probes: [
      "flag undefined behavior instead of comparing it: signed overflow, oversized shifts, out-of-bounds, uninitialized reads",
      "char signedness",
      "integer promotion",
      "division toward zero",
      "locale-dependent functions",
    ],
  },
  {
    id: "cpp",
    label: "C++",
    aliases: ["c++", "cpp", "cxx", "cc", "hpp", "hxx", "hh", "cplusplus"],
    probes: [
      "everything in C",
      "iterator invalidation",
      "std::sort stability (use stable_sort)",
      "unordered_map order",
      "implicit narrowing",
    ],
  },
  {
    id: "swift",
    label: "Swift",
    aliases: ["swift"],
    probes: [
      "overflow traps (&+ wraps)",
      "Character grapheme clusters vs unicodeScalars vs UTF-16 counts",
      "Double rounding",
      "Dictionary order",
    ],
  },
  {
    id: "objective-c",
    label: "Objective-C",
    aliases: ["objective-c", "objectivec", "objc", "obj-c", "m", "mm", "objective-c++", "objc++"],
    probes: [
      "messaging nil returns zero",
      "NSInteger width",
      "NSString UTF-16 length",
    ],
  },
  {
    id: "ruby",
    label: "Ruby",
    aliases: ["ruby", "rb"],
    probes: [
      "unbounded Integer vs Float",
      "floor division and modulo with negatives",
      "String encodings",
      "nil vs false truthiness",
      "Hash insertion order",
    ],
  },
  {
    id: "php",
    label: "PHP",
    aliases: ["php"],
    probes: [
      "loose == comparisons",
      "numeric-string coercion",
      "integer overflow to float",
      "array ordering and key casting (\"1\" becomes 1)",
      "intdiv vs /",
    ],
  },
  {
    id: "scala",
    label: "Scala",
    aliases: ["scala", "sc"],
    probes: [
      "JVM overflow",
      "BigDecimal math contexts",
      "== vs eq",
      "unordered Set/Map",
    ],
  },
  {
    id: "dart",
    label: "Dart",
    aliases: ["dart", "flutter"],
    probes: [
      "int 64-bit on VM vs 53-bit on web",
      "double formatting",
      "UTF-16 strings",
    ],
  },
  {
    id: "elixir",
    label: "Elixir / Erlang",
    aliases: ["elixir", "erlang", "ex", "exs", "erl", "beam"],
    probes: [
      "unbounded integers",
      "/ always float vs div",
      "rem sign",
      "charlists vs binaries",
      "map key ordering",
    ],
  },
  {
    id: "haskell",
    label: "Haskell",
    aliases: ["haskell", "hs", "ghc"],
    probes: [
      "Int overflow vs Integer",
      "laziness (undefined that is never forced)",
      "div/mod vs quot/rem",
    ],
  },
  {
    id: "ocaml",
    label: "OCaml",
    aliases: ["ocaml", "ml", "mli"],
    probes: [
      "63-bit int",
      "structural vs physical equality",
      "float nan comparisons",
    ],
  },
  {
    id: "fsharp",
    label: "F#",
    aliases: ["f#", "fsharp", "fs", "fsi", "fsx", "fsproj"],
    probes: [
      "int32 arithmetic wraps silently unless the file opens Checked",
      "F* nat and int extract to bigint, a machine integer type to its .NET type",
      "structural equality on records and unions vs reference equality on classes",
      "float nan comparisons",
      "culture-sensitive string comparison vs String.CompareOrdinal",
    ],
  },
  {
    id: "lua",
    label: "Lua",
    aliases: ["lua", "luajit"],
    probes: [
      "integer/float subtypes (5.3+)",
      "1-based tables with holes",
      "# on sequences with nil",
    ],
  },
  {
    id: "r",
    label: "R",
    aliases: ["r", "rlang"],
    probes: [
      "1-based indexing",
      "recycling of vectors",
      "NA vs NaN",
      "integer overflow to NA",
    ],
  },
  {
    id: "julia",
    label: "Julia",
    aliases: ["julia", "jl"],
    probes: [
      "integer wraparound",
      "1-based indexing",
      "Float64 vs BigFloat",
    ],
  },
  {
    id: "shell",
    label: "Shell (Bash)",
    aliases: ["shell", "bash", "sh", "posix sh", "zsh", "ksh", "dash"],
    probes: [
      "word splitting",
      "glob expansion",
      "integer-only arithmetic",
      "exit status vs output",
      "locale",
    ],
  },
  {
    id: "sql",
    label: "SQL",
    aliases: ["sql", "postgresql", "postgres", "psql", "mysql", "mariadb", "sqlite", "tsql", "t-sql", "plsql", "pl/sql"],
    probes: [
      "NULL three-valued logic",
      "integer division",
      "collation-dependent comparison and ordering",
      "row order without ORDER BY",
    ],
  },
  {
    id: "zig",
    label: "Zig",
    aliases: ["zig"],
    probes: [
      "overflow is illegal behavior in safe modes",
      "wrapping operators",
      "slices vs arrays",
    ],
  },
  {
    id: "fortran",
    label: "Fortran",
    aliases: ["fortran", "f", "f77", "f90", "f95", "f03", "f08"],
    probes: [
      "1-based and custom bounds",
      "integer kinds",
      "column-major arrays",
      "implicit typing",
    ],
  },
  {
    id: "cobol",
    label: "COBOL",
    aliases: ["cobol", "cbl", "cob", "cpy"],
    probes: [
      "PIC truncation on MOVE and COMPUTE",
      "ON SIZE ERROR",
      "packed decimal (COMP-3)",
      "invalid numeric data (S0C7)",
      "ROUNDED modes",
      "REDEFINES",
      "compiler options such as TRUNC",
    ],
  },
];

/** `name` as the lookups compare it: lower case, trimmed, inner spaces collapsed, without a leading dot. */
export const languageKey = (name: string) => name.trim().toLowerCase().replace(/\s+/g, " ").replace(/^\.(?=\S)/, "");

const byAlias = new Map(divergenceProbes.flatMap(row => [row.id, row.label.toLowerCase(), ...row.aliases].map(alias => [languageKey(alias), row] as const)));

/** The probe row for a language name, alias or file extension, such as `ts`, `.py`, `C#` or `golang`; undefined when unknown. A name with its dialect or version after it, such as `C (C11, cc -std=c11)` or `Python 3.12`, is its leading word's language. */
export function languageProbes(name: string): LanguageProbes | undefined {
  return byAlias.get(languageKey(name)) ?? byAlias.get(languageKey(/^[^\s(,;:/]+/.exec(name.trim())?.[0] ?? ""));
}

/** The canonical language id for a name or alias, such as `typescript` → `javascript`; undefined when unknown. */
export const normalizeLanguage = (name: string) => languageProbes(name)?.id;

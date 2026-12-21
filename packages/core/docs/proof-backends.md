# Proof backends

This page is for people who use PDD Kit through their coding agent. It tells you which proof backend proves your code, and how to choose one. It also shows what PDD Kit adds to your repository, and how to fix a failing trust gate. To change or add a backend, see [Backend internals](../../../docs/agent-guides/backends.md).

## Which backend proves your code

PDD Kit proves code in place when a backend's proof tool accepts it. A protocol or a state machine can instead get a TLA+ model. A unit is the code that one plan proves, such as a function and its helpers. Its subject is the kind of behavior it has, such as a protocol or a state machine. Your agent names the subject in the plan.

| Your code | Backend | How it proves |
| --- | --- | --- |
| Lean | **Lean** | Directly in the Lake package, without a separate PDD Kit backend. |
| Rust | **Verus** | In place. |
| TypeScript | **LemmaScript** | In place. LemmaScript translates the TypeScript and its `//@` contracts to Lean. |
| C | **Pulse for C** | In place with PAL, the C annotations of Pulse. When PAL refuses a construct, PDD Kit writes that part again in Pulse and extracts it back to C. |
| C# | **Pulse for C#** | In place with `palcs`, the C# compiler for Pulse. |
| Go | **Gobra** | In place for self-contained Go packages. Gobra checks `//@` and `/*@ ... @*/` contracts and checks for integer overflow. |
| F# | **F\* for F#** | An F\* rewrite of the unit, in `<Module>/` beside its F#, which F\* proves and Custard's F# backend extracts into `<Module>/fsharp/`, the F# project your code references. F# has no verifier of its own, so every F# unit is proven this way. |
| A protocol between several actors, in any language | **TLA+** | A model that the TLC model checker explores, tied to your code by tests. |
| A state machine that no in-place backend takes | **TLA+** | A model, as for a protocol. |
| Anything else, such as Python | None | The unit stays a trusted boundary. Its tests check it, and your agent's final report marks it trusted, not proven. |

**Native Lean:** For a new project or migration from scratch, your agent defaults to Lean unless you specify a target language or the destination already has one. Run `pdd-kit tool lean install` to install the pinned native toolchain for a new project. The command checks release checksums, reuses Elan on your PATH if present, and leaves existing project pins alone. Put the printed toolchain name in the new project's `lean-toolchain` file. Run `lake --wfail build` on the targets that include your proofs. Installation doesn't check any proof. LemmaScript uses its own compatible Lean pin for TypeScript.

**Verus on Linux:** Verus's Linux release ships a Z3 solver that needs glibc 2.38 or later, such as on Ubuntu 24.04 or later, or Debian 13 or later. Ubuntu 22.04 and Debian 12 have an older glibc.

Before PDD Kit commits to an in-place backend, it runs that backend's tool on your existing files. If the tool refuses them, the unit falls back as the table shows, and the plan says why. TLA+ takes a unit by its subject, and checks a model instead of your files.

To see the backend for a unit, and why, run `pdd-kit tool backend` with the unit's file, and `::` and the function's name. The installer puts the `pdd-kit` command on your `PATH`:

```bash
pdd-kit tool backend src/parser.rs::parse
```

The output names the backend and the reason:

```text
parse (src/parser.rs, rust): verus, in place
verus is the default backend for rust.
```

For a language with no backend, such as Python, the output says that the unit stays a trusted boundary:

```text
f (src/app.py, python): no backend verifies it; it stays a trusted boundary with tests
```

### Choose a backend yourself

To fix the backend for a language or for part of your project, create `.pdd-kit/backends.json` in your project's root folder, and commit it:

```json
{
  "languages": { "typescript": "lemmascript" },
  "units": { "src/parser/": "verus" }
}
```

- **`languages`:** Maps a language to a backend ID. If that backend refuses a unit, the unit falls back as usual.
- **`units`:** Maps a unit name, a file, or a folder to a backend ID. Paths start at the project root, and the longest matching folder wins. This choice is explicit: if the backend refuses the unit, the plan stops and tells you why, instead of falling back.

Both keys are optional. The backend IDs are `verus`, `lemmascript`, `pulse-c`, `pulse-csharp`, `gobra`, `fstar-fsharp`, and `tla`, in lowercase. To choose a backend for one plan only, tell your agent which backend to use.

### Each backend's commands

Your agent runs these commands while it proves. You can also run them yourself, as `pdd-kit tool BACKEND COMMAND`. For the options and an example, add `--help`.

<details>
<summary>Commands for each backend</summary>

Every backend has `mutate`, `differential`, and `spec-quality` (see [Spec quality](spec-quality.md)), `source`, and `knowledge`. Each in-place backend also has `trust` and `trust-gate` (see [Trusted assumptions and the trust gate](#trusted-assumptions-and-the-trust-gate)). The other commands are these:

| Backend | Command | What it does |
| --- | --- | --- |
| **Verus** | `scaffold --crate DIR` | Adds only what the crate is missing: the `vstd` dependency, `[package.metadata.verus] verify = true`, the cfg lints, and `src/verus_specs.rs`. Then it installs Verus if needed, and runs a first check. It exits `0` whether Verus proved the crate or not. Run `trust` for the verdict. |
| **Verus** | `report` | Runs Verus from a clean build, and prints the result for each package and function. |
| **Verus** | `build` | Prints the environment, Cargo configuration, and build-graph settings that can change a Verus build. |
| **LemmaScript** | `report FILE [--axioms]` | Runs `lsc` on a TypeScript file, and reports its specs, warnings, drift, and soundness checks. `--axioms` also runs Lean's axiom audit on the built modules beside the file. |
| **Pulse for C** | `survey` | Lists the C constructs that PAL cannot verify in place. |
| **Pulse for C** | `report` | Runs PAL and F\* on C files, and reports the diagnostics, the verification status, and escapes. |
| **Pulse for C** | `toolchain` | Finds the pinned F* installation in the tools folder or on `PATH`. Then it checks that F\*, and the KaRaMeL and Z3 in that F\* install, match their pinned SHA-256 checksums. |
| **Pulse for C#** | `report` | Runs `palcs` and F\* on C# files, and reports the diagnostics, the verification status, and escapes. |
| **Pulse for C#** | `il` | Checks the compiled C# for `PalLang` calls left in production code, and for `.csproj` files that define `PAL` in a Release or Debug build. |
| **Gobra** | `check FILE.go` | Checks the Go package with Gobra. Use `trust` to check the build and account for assumptions too. |
| **Gobra** | `report FILE.go` | Shows what Gobra verified, which parts it assumed, and why a check failed. |
| **F\* for F#** | `report FILE.fst` | Runs the pinned F\* on a rewrite's modules, and reports what it verified, its errors and escapes, and the lines its source scan marks. |
| **TLA+** | `tlc SPEC_FILE` | Runs the TLC model checker, and gives one outcome: `PASS`, `COUNTEREXAMPLE` with its trace, `UNCHECKED`, or `ERROR`. `UNCHECKED` means that TLC did not check every state, for example after a timeout or a depth bound. |
| **TLA+** | `cfg` | Writes a checked TLC configuration from a JSON description of the model. |
| **TLA+** | `apalache` | Runs the pinned Apalache symbolic model checker with your arguments. |

</details>

## What PDD Kit adds to your repository

In-place backends keep contracts, invariants, and proof hints on your own functions, in your own files. Keep each TLA+ model beside the code it describes. For example, put `src/queue/Lease.model/` next to `src/queue/lease.ts`. For shared behavior, use the nearest common source owner.

A standalone specification belongs in the source tree, even if nothing calls it yet. Name it for the behavior it describes. For example, a ticketing service can define a seat hold in `src/tickets/SeatHold.model/SeatHold.tla`. A check of that model doesn't establish how a future service behaves.

PDD Kit adds these files:

| Backend | Spec module (one for each crate or project) | SPOTs | Other files |
| --- | --- | --- | --- |
| **Verus** | `<crate>/src/verus_specs.rs` | Your crate's tests, marked `pdd_spot` | `.github/pdd-kit/trust-gate.mjs` |
| **LemmaScript** | None | `*.test.ts` | Lean files and a Lake configuration beside `package.json`, `.github/pdd-kit/trust-gate.mjs` |
| **Pulse for C** | `<library>/pal_specs.h` | Your C tests | A copy of `pal.h`, any Pulse rewrite in `<Module>/`, `.github/pdd-kit/trust-gate.mjs` |
| **Pulse for C#** | `<project>/PalSpecs.cs` | Your C# test project | `.github/pdd-kit/trust-gate.mjs` |
| **Gobra** | `<package>/gobra_specs.gobra` | `*_spots_test.go` called by `*_test.go` | `.github/pdd-kit/trust-gate.mjs` |
| **F\* for F#** | `<Module>/<Module>.Spec.fst` | `<Module>/<Module>.Spots.fst`, and refuted twins in `<Module>/refute/` | The rewrite in `<Module>/`, the extracted project in `<Module>/fsharp/`, a `ProjectReference` to it, `.github/pdd-kit/trust-gate.mjs` |
| **TLA+** | None | `<owner>/<Module>.model/` | The model, its spec, TLC configurations, and `crosscheck/` |

A spec module holds the specs of outside types and shared lemmas. It builds only for the proof tool, never for your release.

The following tree shows a Verus crate at `backend/`:

```text
backend/Cargo.toml                vstd, [package.metadata.verus] verify = true, unexpected_cfgs lints
backend/src/lib.rs                #[cfg(verus_only)] mod verus_specs;
backend/src/handlers/cart.rs      add_to_cart inside verus!, // TRUSTED: comments, #[cfg(test)] mod spots
backend/src/verus_specs.rs        outside-type specs and shared lemmas, each with // TRUSTED:
.github/pdd-kit/trust-gate.mjs    CI trust gate for every verified crate
```

## Trusted assumptions and the trust gate

A proof can rest on assumptions, such as the contract of a library function that the proof tool cannot check. Each assumption needs a comment directly above it that says why you trust it:

```rust
// TRUSTED: the standard library's sort keeps every element.
```

The trust gate checks three things:

- Each assumption that the proof tool reports has its own `// TRUSTED:` comment, and each comment has its assumption.
- The proof has no hidden shortcut that skips a proof, such as `assume` or `admit`.
- Your release build compiles the same code that the proof tool checked.

In C, a comment counts only when gcc and clang lex it as a line comment in ISO and GNU C17 and C23. Raw strings, trigraphs, multi-character constants, and C23 digit separators cannot forge or hide a `// TRUSTED:` comment inside a literal. Other compilers or dialects are not covered. Versions of gcc and clang disagree on whether `$`, non-ASCII characters, or universal character names (`\u00e9`) belong to identifiers or numbers. When one comes directly before a raw string's `R"`, or before or inside a C23 number, no comment after it counts. Those sites then read `MISSING`.

To run the gate, and to add it to CI, use these commands:

| Command | What it does |
| --- | --- |
| `pdd-kit tool BACKEND trust` | Runs the gate and prints the trust account: each assumption, with its comment. It exits `1` unless the account is justified. Verus's exits `125` instead when cargo or rustc refused a target and no verification failed, so no contract was checked. |
| `pdd-kit tool BACKEND trust-gate` | Writes `.github/pdd-kit/trust-gate.mjs`. One file serves every in-place backend in your project. Commit it. |
| `pdd-kit tool BACKEND trust-gate --check` | Writes nothing. It exits `1` unless the committed file is current and serves the backend. |
| `pdd-kit tool BACKEND knowledge` | Prints the CI steps for the backend: install its pinned tools, then run the gate. |

Replace `BACKEND` with `verus`, `lemmascript`, `pulse-c`, `pulse-csharp`, `gobra`, or `fstar-fsharp`. Each backend's `trust --help` lists its arguments.

### Add the gate to CI

To add the proof to CI, ask your agent: "Ship the proof, and add it to CI." Its `pdd-ship` skill writes the steps into your CI workflow. To write them yourself, do these steps:

1. Run `pdd-kit tool BACKEND trust-gate`, and commit `.github/pdd-kit/trust-gate.mjs`.
2. Run `pdd-kit tool BACKEND knowledge`. Its CI section lists the install steps for the pinned tools, then the steps that check the proof.
3. Add each of those steps to your CI job, in order. Each step must fail the job on a non-zero exit.

Install PDD Kit on the runner first and put `pdd-kit` on `PATH`. The install step runs `pdd-kit tool BACKEND install`. The system `curl` needs network access to GitHub release downloads. No token or GitHub sign-in is required.

The proof steps run the pinned tools and the committed gate. A broken proof fails the build. For example, on a runner with PDD Kit installed, a Verus job starts with:

```sh
pdd-kit tool verus install
```

Then run the check step from `pdd-kit tool verus knowledge` to verify every crate and run the committed gate. Write a command that has several lines as a YAML block, `run: |`. After updating PDD Kit, print the steps again because the pins and checks can change.

TLA+ has no trust gate. Its CI step uses Bash and `find` to run TLC on each `.cfg` directly inside a model folder. Each configuration needs a matching `.tla` file. Nested replay inputs and negative tests stay out. The check fails on a violation, an error, or an unchecked result.

In CI, the gate prints the backend in its command, `node .github/pdd-kit/trust-gate.mjs BACKEND`. It exits `0` when the account is justified, and `1` when it is not. It exits `2` when the committed file does not serve the backend: run `pdd-kit tool BACKEND trust-gate` again, and commit the file.

## Fix a failing trust gate

To see what fails, run the same gate on your machine, such as `pdd-kit tool verus trust --crate CRATE` for the crate that CI names. Its output matches what CI prints. The output is the trust account: one line for each assumption, then the verdict. A failing Verus account ends like this:

```text
MISSING    external_body backend::cart::total  src/cart.rs:12  (no "// TRUSTED: <why>" in the comments directly above it)
STRAY      src/cart.rs:30  "// TRUSTED: rounding is exact" sits on nothing the verifier takes on trust
trust account: NOT JUSTIFIED
```

The following table shows what each line means, and the fix:

| Line | Meaning | Fix |
| --- | --- | --- |
| `justified` | The assumption has its comment. | None. |
| `MISSING` | An assumption has no `// TRUSTED: <why>` directly above it. | Add the comment, with the reason that you trust it. Several impls on one line need one `// TRUSTED(<trait>): <why>` line each, where `<trait>` names the impl's trait. |
| `STRAY` | A `// TRUSTED:` comment sits on nothing that the proof tool takes on trust. | Remove the comment, or move it to the assumption it explains. |
| `ASSUMPTION` | The code uses `assume`, `admit`, or `assume_termination`, which are never trusted. | Prove the step instead, or ask your agent to. |
| `HAND-WRITTEN #[automatically_derived]` | An impl carries the mark that only a derive may write. | Remove the attribute. |
| `FORGED` or `UNREAD` | A derive is not the compiler's own, or its expansion cannot be read. | See [Derives that need no comment](#derives-that-need-no-comment-verus). |
| `VERUS:` or `NOT SET UP` | Verus is missing or not the pinned release, or the crate is not configured for Verus. | Follow the fix that the line names, such as `pdd-kit tool verus scaffold --crate CRATE`. |
| `trust account: DIFFERS from trusted.txt` | A project in the earlier layout has a `trusted.txt` list that does not match. | Move the project in place. See [Move an existing project in place](#move-an-existing-project-in-place). |

After you fix the code, run `trust` again until it ends with `trust account: justified`.

<details>
<summary>The gate for F* for F#, Gobra, LemmaScript, Pulse for C, and Pulse for C#</summary>

These gates print the same `justified`, `MISSING`, and `STRAY` lines, with the same fixes. A failing account ends with the count of its problems:

```text
MISSING    the outside function ext_double, whose contract PAL assumes  lib/pal_specs.h:5  (no "// TRUSTED: <why>" in the comments directly above it)
trust account: 1 problem(s): read the lines above
```

To run each gate on your machine, use these commands:

| Backend | Command |
| --- | --- |
| **LemmaScript** | `pdd-kit tool lemmascript trust FILE.ts...` |
| **Pulse for C** | `pdd-kit tool pulse-c trust --run PAL_OUT FILE.c...` |
| **Pulse for C#** | `pdd-kit tool pulse-csharp trust --out PALCS_OUT --palcs PALCS_DIR FILE.cs...` |
| **Gobra** | `pdd-kit tool gobra trust FILE.go...` |
| **F\* for F#** | `pdd-kit tool fstar-fsharp trust FILE.fst...` |

`PAL_OUT` and `PALCS_OUT` are the folders where PAL and `palcs` wrote their output. `PALCS_DIR` is the `pal-csharp` checkout. Each command's `--help` lists the other options. Other lines name a refused construct, such as an admit, and why it fails. For the full list, see [What each backend's gate refuses](#what-each-backends-gate-refuses).

</details>

<a id="what-each-backends-gate-refuses"></a>

<details>
<summary>What each backend's gate refuses</summary>

**Verus:**

- These items each need their own `// TRUSTED: <why>` comment:
  - `external_body` items, and `assume_specification`.
  - `external_fn_specification`, `external_type_specification`, and `external_trait_specification` items.
  - `exec_allows_no_decreases_clause`, and build scripts (`build.rs`).
  - Unverified impls of a trait that Verus knows or `rustc` uses, and each `unsafe impl`.
  - Each unverified `Drop` impl on a type that Verus knows.
- Several impls at one place use `// TRUSTED(<trait>): <why>`.
- `assume`, `admit`, and `assume_termination` always fail, in code and in tests. A hand-written `#[automatically_derived]` fails.
- `pdd_spot` tests must verify, and each `pdd_refute` test must fail alone, in each test target until one rejects it. `mutate` does the same after the check passes for each mutant. A refuted test's name must be a Rust identifier, so `--cfg pdd_refute="<name>"` reads it as written.
- A refuted test is a `#[test]` function with `#[cfg(pdd_refute = "<name>")]` on it, that predicate alone. Any other spelling, such as `cfg_attr`, `all(…)` or `cfg!`, fails. Verus must reject the test in that target's own results, with an error whose span lies inside the test. An error elsewhere, in another file or in another target does not count. Each refuted test needs a name of its own.
- A clean run counts as verified only when that target's VIR log declares the test's own function. The pinned Verus cannot write that log for a non-ASCII function name, so such a clean run is NOT REFUTED.
- Build scripts that detect Verus fail, and so do specs outside the spec module.
- The gate fails when the Verus on `PATH` is not the pinned release.

**LemmaScript:**

- Each function that `lsc` reads needs a proven `.spec` theorem.
- `//@ skip` fails, except on whole refuted-SPOT functions in test files that nothing imports. An incomplete `//@ verify` fails.
- Each refuted SPOT must fail to prove with its `//@ skip` off. The gate tries grind, `simp` with the callees' contracts, and each SPOT's own proof script, and fails with `NOT REFUTED` when one proves it. For each passing mutant, `mutate` runs its clause check before this check. It reads each unit file's `//@` clauses with the pinned `lsc`, as CI does, and requires them to stay in the faithful subset.
- `sorryAx`, `native_decide`, `@[extern]`, `@[implemented_by]`, and axioms that are not externs fail.
- Each construct a soundness check refuses fails with an `UNSOUND` line. These are the checks that decide whether the backend takes a unit, so a unit changed since then meets them again.
- A call to an unchecked repository file fails with an `UNSOUND` line that names that file, whatever comment or `//@ extern` it carries. Add that file to the files the gate checks.
- Each `//@ extern`, and each unchecked import, needs a `// TRUSTED:` comment. `lsc` takes every extern as pure: the same arguments give the same result, and a call changes neither its arguments nor any other state. The account repeats this on each extern's line. Never extern a function that keeps state, has an effect, or changes its arguments.

**Pulse for C:**

- `_pal_admit`, assumes or admits that are not from PAL, and escapes beyond what PAL allows fail.
- `#line` directives fail, and so does a C standard that differs from the build's. The build must use the C standard PAL reads, and the failure names the `-std` flag that sets it.
- A file must read the same to PAL and to your compiler, so `#ifdef C2PULSE` or `__clang__` tricks fail.
- A proven function with external linkage must be the only definition of its symbol.
- A compilation database fails when its command names a C file differently from the absolute path that PAL receives. PAL keeps nothing of such a file.
- Each function that a C file defines needs a module that PAL proved for that definition. A function that PAL loses fails with an `UNPROVEN` line. PAL leaves out three kinds of function by its own rules, and the account prints a `SKIP` line for each one:
  - a function with `_pal_ignore` on every declaration;
  - an anchor function that pal.h writes for a block of Pulse code;
  - a function that a header defines. PAL proves it only where the translated code calls it.
- Each unproven outside function, each `_include_pulse` module, and each `_inline_pulse` needs a `// TRUSTED:` comment.

**Pulse for C#:**

- `[Admit]`, `Pal.Assume`, and escapes to F\* fail.
- These items need a `// TRUSTED:` comment each: `[PulseBody]`, `[IncludePulse]`, `[IncludePulseFile]`, `[PulseType]`, `[SpecBinding]`, `[SpecType]`, `[SpecOp]`, `[SpecCtor]`, `[SpecCase]`, `[RegionOp]`, `[NonNull]`, and `Pal.InlinePulse`.
- `palcs` and a Release build must compile the same code. `pdd-kit tool pulse-csharp il` also fails a production build that still calls `PalLang`, or that defines `PAL`.
- PDD Kit builds its own .NET projects only with the .NET SDK it pins. Those projects are `palcs`, the gate's program that reads `palcs`'s compilation, and the `il` tool's stock build. `pdd-setup` installs that SDK under PDD Kit's tools folder (`~/.pdd-kit/tools/dotnet-sdk/<version>`, or `PDD_KIT_TOOLS_HOME`), and these steps take it from there before `PATH`. Without it, they stop and say how to install it.
- The gate evaluates your project with the SDK your project's own `global.json` selects, the one your build uses. The trust account names that SDK.
- `pdd-setup` unpacks Microsoft's archive of the .NET SDK for your machine only when the archive has the SHA-256 PDD Kit pins for it.
- During pal-csharp's F\* build, each downloaded Z3 file must match its pinned SHA-256; no other Z3 file downloads. `palcs` builds only when the installed Z3 matches its pinned SHA-256. On any mismatch, `pdd-setup` stops and names both checksums.

**Gobra:**

- Name a Go file to check its package, including sibling `.gobra` specifications and `*_spots_test.go` proof tests. Run `go test ./...` separately to execute the tests. The gate compares the package with `go list` and `go build`. It compiles tests with `go test -c` when the package has proof tests.
- Use Go 1.24 or later and a 64-bit target. Keep imports in ordinary tests, not in verified files. PDD Kit refuses constructs the pinned verifier can translate incorrectly. Examples include floating point, interfaces, named integer types, parallel assignments and arithmetic in loop conditions.
- Give each trusted declaration, bodyless function and domain axiom its own `// TRUSTED: <why>` comment. A comment cannot authorize `assume`, `inhale` or unchecked termination.
- The gate runs Gobra and the Go build on the same private copy. If the inputs change during verification, rerun the check. A skipped body or a result from an imported package cannot count as a local proof. Each `*_refute_NAME.go` needs the matching `//go:build pdd_refute_NAME` tag. Gobra must reject its false assertion or postcondition. A syntax error or tool failure does not count.

**F\* for F#:**

- Name a file of the rewrite to check its whole folder: every `.fst` and `.fsti` there, and each refuted twin in its `refute/` folder. The root module is named after the folder.
- The gate refuses every escape hatch (`admit`, `assume` in an expression, `magic`, `[@@admitted]`), every option pragma beyond a solver limit, solver overrides and hidden characters, an `.fsti` with no `.fst` beside it, and a module named like F\*'s own libraries. Only a top-level `assume val` can be trusted, with its own `// TRUSTED: <why>` comment above it or above its attribute.
- F\* must verify every module with nothing admitted. The gate extracts the root module with Custard's F# backend again and requires the committed `fsharp/` folder to be that extraction, file for file: a hand edit, a missing file and an extra file each fail it.
- F\* must refuse each refuted twin for a failed assertion (error 19). A typo, a name not found or a syntax error does not count.
- The F# project builds the extracted project with its own SDK. CI builds each extracted project alone, with the .NET SDK PDD Kit pins.

</details>

<a id="derives-that-need-no-comment-verus"></a>

<details>
<summary>Derives that need no comment (Verus)</summary>

The proofs already trust the Rust compiler. So an impl that a built-in derive of `rustc` writes, such as `#[derive(Clone, Copy)]`, needs no `// TRUSTED:` comment. The account still lists it as `compiler-trusted`:

```text
compiler-trusted  impl core::clone::Clone for backend::Kind  src/lib.rs:5  (#[derive(Clone)] at src/lib.rs:4 is rustc's built-in core::clone::Clone, by rustc's own record of the build, and the impl is what it writes, token for token)
```

A derive that only shares a built-in's name needs its comment. On a type in `verus!`, such a derive fails as `FORGED`, whatever its comment. If the account cannot read the derives, it fails with `UNREAD`. For the exact rules, see [Backend internals](../../../docs/agent-guides/backends.md#compiler-derives).

</details>

<a id="moving-an-existing-project-in-place"></a>

## Move an existing project in place

Projects that keep proofs in `verified/<backend>/` still work, but PDD Kit no longer creates that folder. To move a Verus project in place, do these steps:

1. Run `pdd-kit tool verus scaffold --crate CRATE`.
2. Move shared specs and lemmas into `src/verus_specs.rs`.
3. Move function contracts and `pdd_spot` tests into the crate.
4. Replace `trusted.txt` with `// TRUSTED: <why>` comments.
5. Run `pdd-kit tool verus trust --crate CRATE`. Confirm that it ends with `trust account: justified`.
6. Delete `verified/verus/`.
7. Run `pdd-kit tool verus trust-gate`, and commit `.github/pdd-kit/trust-gate.mjs`.

Replace `CRATE` with the crate's folder. For other backends:

- **TLA+:** Existing units under `models/tla/` or `verified/tla/` still work. To migrate, move each unit to `<Module>.model/` beside its source. Move any top-level `crosscheck/<Module>/` into the unit as `crosscheck/`. Update imports, manifest paths, links and CI. Run `pdd-kit tool tla knowledge` with the new `.tla` path, rerun the checks and replay real traces.
- **LemmaScript:** Move the Lake configuration beside `package.json`, update its relative paths, and move SPOTs into `*.test.ts`.
- **Pulse for C and Pulse for C#:** Move SPOTs into your test project, and any Pulse rewrite to `<Module>/` beside the C files.

<details>
<summary>Several plans that share one crate</summary>

Several plans can prove one crate in parallel, each on its own branch. First, whoever coordinates them runs `scaffold`. Then they add every outside-type spec that the plans need to the spec module, with its `// TRUSTED:` comment, and merge that pull request. The builds never edit the spec module, so they do not conflict. A build that needs a missing spec stops and asks.

</details>

## Where the proof tools install

PDD Kit reuses installed tools and installs missing verifiers on demand. To prepare a backend in advance, run `pdd-kit tool BACKEND install` in your project, then `pdd-kit tool BACKEND ready`. PDD Kit downloads public archives with the system `curl`, without signing in. Each archive comes from the release pinned by PDD Kit and must match its SHA-256 before it is unpacked. If a download or a platform check fails, PDD Kit stops rather than choosing another build.

- **Tools folder:** `~/.pdd-kit/tools/<tool>/<version>/`. To use another folder, set `PDD_KIT_TOOLS_HOME`.
- **LemmaScript's `lsc`:** PDD Kit runs only the copy in its tools folder, and so does the committed trust gate. An `lsc` on your `PATH` is ignored, even one at the pinned version. On Windows, `pdd-kit tool lemmascript report` skips claimcheck, because its own `lsc extract` cannot be pinned to that copy.
- **Lean and Lake:** After adding a lakefile that requires `.pdd-kit/vendor/LemmaScript`, run `pdd-kit tool lemmascript install` to configure the prebuilt packages. Leave `.lake/package-overrides.json` on this machine.
- **PAL and pal-csharp:** A checkout built at the pinned commit, in `.pdd-kit/vendor/` or named by `PDD_KIT_PAL_HOME` or `PDD_KIT_PALCS_HOME`, can still be used. Otherwise the tools folder holds the binaries. C# setup installs the annotations assembly in the project and gets the pinned .NET SDK separately from Microsoft.
- **TLA+:** A fresh install includes Java and TLC. Apalache installs when first used.
- **Offline:** To work offline, set `ATOMIC_OFFLINE=1` or `PI_OFFLINE=1`. PDD Kit then downloads nothing, and stops if a tool is missing. An empty value, `0`, `false`, `no`, or `off` leaves offline mode off.
- **Source:** To read a tool's source at the exact pinned version, run `pdd-kit tool BACKEND source`.

---
name: fstar-fsharp
description: >
  Specify, prove and ship F# code through an F* rewrite that Custard extracts back to F#. Use for
  F# (.fs, .fsi, .fsx) units, <Module>/<Module>.fst rewrites, refinement types and lemmas, the
  extracted <Module>/fsharp/ project and its ProjectReference, // TRUSTED: on assume val, SPOT
  lemmas and refuted twins in refute/, or checking what the extraction covers. Use pdd-setup for tools.
license: MIT
---

# F# proven in F* and extracted with Custard

F# has no verifier of its own. Each F# unit is rewritten in F*, proven there, and extracted back to F#
by Custard's F# backend into a project the F# code references. What ships is the extracted F#, so the
rewrite is the unit's source from then on. The original F# stays as the reference the crosscheck runs.

Run `pdd-kit tool backend <file.fs>` on the target and `pdd-kit tool fstar-fsharp knowledge <file.fs>` for
setup, check, prove and CI commands. Use [pdd-setup](../pdd-setup/SKILL.md) if the tools aren't ready.
PDD Kit supplies F*, its Z3 and the .NET SDK. A backend choice for a planned path is provisional: rerun it
once the rewrite exists, which checks that F* reads it and Custard extracts it.

What Custard extracts is checked against the installed tool: extract a small probe, or read its source;
never docs, memory or a list. `pdd-kit tool fstar-fsharp source` points to the pinned checkout. Read
`src/custard/FStarC.Custard.PrintFSharp.fst` for how each construct becomes F# and which F* names it can
realize (anything else is error 395), and section 122 of `doc/ref/custard.md` for integers, names and
split output. Record the diagnostic or source line as the reason for a refusal.

Load [fstar-coder](../fstar-coder/SKILL.md) and [fstarverifier](../fstarverifier/SKILL.md) for F* itself,
and [proofdebugging](../proofdebugging/SKILL.md) or [smtprofiling](../smtprofiling/SKILL.md) when a proof
is stuck or slow.

## Where things go

See [the worked example](references/rewrite.md) for every file of one unit.

- Put the rewrite in **`<Module>/` beside the original F#**, named after the unit's module. Its root
  module `<Module>.fst` declares `module <Module>`: Custard extracts every top-level definition of it.
  Put an interface `<Module>.fsti` and helper modules (`<Module>.Helpers.fst`) in the same folder. An
  interface needs its implementation beside it, or F* takes each `val` as an axiom and the gate refuses it.
- Put shared specifications and lemmas in `<Module>/<Module>.Spec.fst`. Never name a module after F*'s
  own libraries (`FStar.*`, `Prims`, `Pulse*`).
- Commit the extraction in **`<Module>/fsharp/`**: `<Module>.fsproj`, `FStarCustard.fs` and one `.fs`
  per extracted module. Write it only with the backend's `extract` command, never by hand. Add a
  `<ProjectReference Include="<Module>/fsharp/<Module>.fsproj" />` to the F# project, and call
  `<Module>.<name>` from the F# code where it called the original.
- Put SPOTs in `<Module>/<Module>.Spots.fst`: lemmas such as
  `let spot_fee_at_threshold () : Lemma (fee 5000ul == 0ul) = ()` on concrete inputs. The gate
  verifies them with the rewrite. Put each refuted twin, the same call with a wrong answer, in its own
  module in `<Module>/refute/`. F* must refuse it for a failed assertion (error 19) and nothing else.
- Put the crosscheck in `<Module>/crosscheck/`: a harness that runs the original F# and the extracted
  F# on the same inputs. Its `manifest.json` names `run_original` and `run_rewrite`.

## Model

Identify what each caller passes and what it can observe on success and failure. Choose F* types that
extract to the F# types the callers use. Custard maps machine integers (`FStar.UInt32.t`, `FStar.Int64.t`)
to .NET's own (`uint32`, `int64`), and `nat` and `int` to `bigint`. A record or variant becomes an F#
record or union, `option` and `list` become F#'s. Where the F# signature must stay as it was, write a
thin F# adapter in the project that converts and calls the extracted module, and test it: the adapter
isn't proven.

F# `int` arithmetic wraps silently; F*'s machine integers make each operation prove it doesn't
overflow. Check the original's behavior at the bounds before you choose. Floating point, mutable state,
exceptions, I/O, reflection and .NET objects stay outside the rewrite. If Custard or F* can't faithfully
cover a unit, record why in the plan. Model a protocol or state machine with [TLA+](../tla/SKILL.md);
otherwise name the unproven boundary and test it.

## Specify

Follow [pdd-plan](../pdd-plan/SKILL.md). State the contract as refinement types and pre- and
postconditions on each definition the F# calls. State only preconditions the callers can meet. Above
each postcondition that states an invariant, write its sentence from the plan as a `//` comment, word
for word.

`total` is a keyword in F*; so are `val`, `type`, `effect`, `begin`, `end` and others. Rename a
variable rather than fight the parser. Until a body is proven, an `admit ()` lets the SPOTs check
against the contract (`check` warns), but the proof and the gate refuse it. Report it as unfinished,
never as a trusted dependency.

For each SPOT, state the exact answer on concrete inputs without assuming it, and the same call with a
wrong answer as a refuted twin. Run the check command from `knowledge`, then
`pdd-kit tool fstar-fsharp report <Module>/refute/<Twin>.fst`. Require a pass for the SPOTs and a failed
assertion for each twin. A syntax error, a name not found or an unmet precondition isn't a refutation.

## Prove

After approval, follow [pdd-prove](../pdd-prove/SKILL.md). Write the bodies and remove every `admit`.
Add lemmas, `decreases` clauses and `calc` proofs as needed. Never weaken an approved contract or SPOT.
Return a wrong spec to planning.

- Run the prove command from `knowledge`. It verifies every module with F* refusing any escape hatch,
  extracts and builds the F#, then runs `pdd-kit tool fstar-fsharp trust <Module>/<Module>.fst`. The gate
  verifies every module in the folder, refuses each escape hatch, option pragma beyond a solver limit
  and hidden character, extracts the root module afresh and requires `fsharp/` to match it file for file,
  and checks each refuted twin.
- Inspect `pdd-kit tool fstar-fsharp report <file.fst>…` for what F* verified, its errors and escapes,
  and the scan's marks. An exit code of zero isn't evidence: the gate's `verified` lines are.
- Each outside assumption is a top-level `assume val` with a contract, its own `// TRUSTED: <why>`
  directly above it or its attribute, and a test of the real behavior. Give it a
  `[@@custard_extern "<F#>"]` realization, and extract a probe to see what Custard makes of it. The
  extracted project builds alone, so that F# can call only .NET itself: pass the project's own functions
  in as arguments instead. List each
  assumption in the plan's Trusted Computing Base. Never trust the entrypoint or a SPOT, or add an
  axiom to finish a proof.
- Run the backend's `extract` command, commit `<Module>/fsharp/`, then build and test the F# project.
  A passing trust check records a receipt, not a completed review. When shipping, use
  [pdd-ship](../pdd-ship/SKILL.md) and the CI gate `pdd-kit tool fstar-fsharp trust-gate` writes.

### Search structurally with `ast_grep`

Search `.fst` files with text search. In the F#, search for the calls the rewrite replaces, one pattern
at a time:

- Functions with arguments: `let $NAME $$$ = $$$`
- Integer conversions that may truncate: `int32 $EXPR`
- Matches that may miss a case: `match $X with $$$`

## Attack

Compare the contracts, SPOTs, the extracted F# and the F# project with the approved plan. Rerun the
gate yourself. Follow the [audit checklist](references/attacking.md), including the crosscheck against
the original F#.

While planning, use `pdd-kit tool fstar-fsharp mutate --kind spec` on the rewrite with the SPOTs as
`--input`. After proving, use `--kind code`. Supply `--work` and `--out` for each run. Investigate
survivors and give `pdd-kit tool fstar-fsharp spec-quality` the full reports, not a sample. Neither a
clean report nor a passing gate replaces independent review.

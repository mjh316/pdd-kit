# Attacking an F* rewrite of F#

Part of the [fstar-fsharp](../SKILL.md) skill. Compare the approved behavior, the rewrite's contracts,
the F# Custard extracted and the F# the project builds. Run `pdd-kit tool fstar-fsharp report <file.fst>…`
for what F* said and `pdd-kit tool fstar-fsharp trust <file.fst>…` for the gate. Investigate every
`REFUSED`, `ESCAPE`, `EDITED`, `MISSING`, `EXTRA`, `NOT REFUTED` and `UNPROVEN` line. A report is not a gate.

## Cheat catalogue: fstar-fsharp

**1. Meaning versus text**

- **Impossible inputs.** A refinement `x:nat{x > 5 /\ x < 3}` makes every postcondition vacuous. Detect: prove a SPOT on a real input for each intended path.
- **Weak result.** `r:U32.t{U32.v r <= 500}` permits returning 0 for every amount. Detect: SPOTs on both sides of each boundary and at equality, then mutate the code.

**2. Accepted without checking the intended body**

- **Escape hatches.** `admit ()`, `assume p`, `magic ()` and `[@@admitted]` let F* skip an obligation. Detect: the gate's scan and F*'s `--report_assumes`; never accept one in a shipped rewrite.
- **Options from inside a module.** `#set-options "--admit_smt_queries true"` or `--lax` checks nothing. Detect: the gate refuses every option pragma beyond a solver limit; read the scan's `option --` marks.
- **Axioms in an interface.** A `val` in an `.fsti` with no `.fst` beside it is an axiom. Detect: the gate's `ABSTRACT` line.
- **Assumed host code.** An `assume val` with `@@custard_extern` gives callers a contract nobody checked. Detect: match each `justified` line to its plan assumption and a test of the real code.

**3. What is verified isn't what ships**

- **Hand edits.** A change to `fsharp/*.fs` after extraction ships unproven code. Detect: the gate's `EDITED` and `EXTRA` lines; extract again instead.
- **The original still called.** The F# project can keep calling its own `Checkout.fee amount` and never reference the extracted `Shipping.fee`. Detect: search the F# for calls to the original and check the `ProjectReference`.
- **MSBuild imports.** A `Directory.Build.props` or `.targets` above `<Module>/fsharp/` can add `<Compile>` items or change compiler options for the extracted project. Detect: the gate refuses one in the rewrite's folder; check the repository's own above it.
- **The adapter.** An F# wrapper that converts `int` to `uint32` can truncate or throw. Detect: test the adapter at the bounds; it isn't proven.

**4. Translation gaps**

- **Erased refinements.** F# callers of `net_total` can pass a discount larger than the subtotal, and `uint32` subtraction wraps. Detect: list every precondition the F# must meet and test each call site.
- **`bigint` at the boundary.** `nat` extracts to `bigint`; converting it back to `int` truncates. Detect: check every conversion in the adapter.
- **Unrealized names.** Custard refuses an F* name it has no F# for, such as `assume val now : unit -> nat` with no `custard_extern` (error 395). Detect: extract a probe with the pinned tool; never list what it supports from memory.

**5. The prover editing the referee**

- **A different negative case.** Changing a refuted twin from `fee 5000ul == 500ul` to `fee 5000 == 500` makes it fail on a type error, not its claim. Detect: compare each twin with its positive SPOT; the gate requires a failed assertion (error 19) and nothing else.

**6. Leaked intent**

- **Overfitting.** `if amount = 5000ul then 0ul else ...` can satisfy one SPOT. Detect: derive other cases from the agreed rule, check the general contract and run both spec and code mutations.

## Attacking it as an attacker

Exercise the extracted F# through the project's real API in a sandbox. Distinguish a spec gap (the
contract allows an unintended answer) from an extraction or adapter that contradicts a verified contract.

| Weakness | Try it with | A proven property that blocks it |
| --- | --- | --- |
| Wrong boundary | Amounts just below, at and above the cut-off | Each side of the boundary determines the exact result |
| Integer overflow | Inputs near `UInt32.MaxValue` through the adapter | Each machine-integer operation is proven not to overflow |
| Erased precondition | A call site that breaks a refinement | The adapter or the caller establishes it before the call |
| Divergence from the original | The crosscheck's generated inputs | Both agree on every input the plan covers |

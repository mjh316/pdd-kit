# `pdd-kit tool fstar-fsharp trust-gate`: evidence and limits

[Module](__research__.md) · [Plan](../../../../../../plans/packages/core/backends/fstar-fsharp/tools/trust-gate.md) · [Invariants](../../../../../../plans/packages/core/backends/fstar-fsharp/tools/trust-gate.md#invariants)

[Current implementation](../../../../../../packages/core/src/backends/fstar-fsharp/tools.ts)

## Evidence

`trustGateTool("fstar-fsharp")` writes the gate through `writeTrustGate`, which carries the bundled body (`trust-kit/body.mjs`) holding `fstarFSharpTrust`, and keeps the backends the committed gate already serves.

## Proof strategy

Write the gate for fstar-fsharp beside an existing Verus gate, then run `--check` for each backend.

**Trust boundary:** The gate's verdict is `pdd-kit tool fstar-fsharp trust`'s; writing it checks nothing.

[PDD Kit terms](../../../../../../plans/glossary.md)

Related operations: [`pdd-kit tool <backend> <tool>`](../../tool-cli/run-tool.md).

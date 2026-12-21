# `pdd-kit tool fstar-fsharp trust`: evidence and limits

[Module](__research__.md) · [Plan](../../../../../../plans/packages/core/backends/fstar-fsharp/tools/trust.md) · [Invariants](../../../../../../plans/packages/core/backends/fstar-fsharp/tools/trust.md#invariants)

[Current implementation](../../../../../../packages/core/src/backends/fstar-fsharp/tools.ts)

## Evidence

`fstarFSharpTrust` records every F* file of each rewrite folder and each refuted SPOT in one `TrustLedger`. It scans each source with fstar-kit's lexer, matches each `assume val` with its `// TRUSTED:` comment through trust-kit's `matchTrusted`, runs the pinned F* on every module with `--report_assumes warn`, extracts the root module with `--codegen FSharp --custard_split` into a scratch folder, and compares that folder with the committed `fsharp/` file for file. The [evidence rules](../../../../../../packages/core/src/backends/fstar-fsharp/fsharp-evidence-rules.ts) decide what each result counts for.

## Proof strategy

Exercise `fstarFSharpTrust` with unit tests for each refused construct and an unjustified `assume val`, and with the pinned F* for a verified rewrite, a hand edit of the extraction and a refuted SPOT.

`pdd-kit tool lemmascript trust packages/core/src/backends/fstar-fsharp/fsharp-evidence-rules.ts packages/core/src/backends/fstar-fsharp/fsharp-evidence-rules.test.ts` checks the decisions and their examples, including a refuted SPOT that failed on a typo.

**Trust boundary:** The proof rests on the pinned F* and its Z3, Custard's F# backend, the F# compiler and the .NET SDK that builds the extraction.

[PDD Kit terms](../../../../../../plans/glossary.md)

Related operations: [`pdd-kit tool <backend> <tool>`](../../tool-cli/run-tool.md).

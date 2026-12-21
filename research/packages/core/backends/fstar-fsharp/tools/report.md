# `pdd-kit tool fstar-fsharp report`: evidence and limits

[Module](__research__.md) · [Plan](../../../../../../plans/packages/core/backends/fstar-fsharp/tools/report.md) · [Invariants](../../../../../../plans/packages/core/backends/fstar-fsharp/tools/report.md#invariants)

[Current implementation](../../../../../../packages/core/src/backends/fstar-fsharp/tools.ts)

## Evidence

The report runs `runAt` on the pinned `fstar.exe` in pdd-kit's tools folder with `--report_assumes warn --message_format json`, and formats F*'s output with fstar-kit's `describeFStarOutput` and each source with `scanFStarSource`. It lists the names and values of the variables that change what F* checks, which the trust gate runs without.

## Proof strategy

Run the report on a rewrite holding an `admit` and an option pragma, and assert that both are listed.

**Trust boundary:** The report is diagnostic and does not check `// TRUSTED:` comments, the extraction or refuted SPOTs.

[PDD Kit terms](../../../../../../plans/glossary.md)

Related operations: [`pdd-kit tool <backend> <tool>`](../../tool-cli/run-tool.md).

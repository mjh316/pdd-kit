Status: draft

# `pdd-kit tool fstar-fsharp report` Specification

| Author(s) | Tags |
| --- | --- |
| PDD Kit contributors | `core`, `interface`, `behavior` |

# Summary

- **What it does:** Runs the pinned F* on a rewrite's modules with `--report_assumes warn` and prints what it verified, its errors, escape hatches and admitted tactic goals, the lines the source scan marks, and the environment variables that change what F* checks.
- **Entrypoints:**
  - `pdd-kit tool fstar-fsharp report` → `report`: Runs F* on `.fst` and `.fsti` files, interfaces first in one cache, and describes its output and the scan of each source.

[Module](__plan__.md) · [Research](../../../../../../research/packages/core/backends/fstar-fsharp/tools/report.md) · [Proof strategy](../../../../../../research/packages/core/backends/fstar-fsharp/tools/report.md#proof-strategy) · [Source](../../../../../../packages/core/src/backends/fstar-fsharp/tools.ts)

**Conditions and security:** The report is diagnostic and does not replace `pdd-kit tool fstar-fsharp trust` for checking `// TRUSTED:` comments, the extraction or refuted SPOTs.

**Boundary case:** Given a rewrite's root module calls `admit ()` in a definition, I run `pdd-kit tool fstar-fsharp report src/Shipping/Shipping.fst`. The required outcome: the report lists F*'s escape report for the admit and the scan's `admit` mark on its line.

**Formal coverage:** The scenarios specify observable behavior. No end-to-end proof is claimed.

Related operations: [`pdd-kit tool <backend> <tool>`](../../tool-cli/run-tool.md).

## Decisions

This is a proposed acceptance rule, not a reviewed proof claim.

# Entrypoints

## 1. `pdd-kit tool fstar-fsharp report` → `report`

- **Description:** Runs F* on `.fst` and `.fsti` files, interfaces first in one cache, and describes its output and the scan of each source.

### Invariants

<details>
<summary>Every escape hatch F* reports, and every line the scan marks, appears in the report.</summary>

```mermaid
flowchart LR
    before["a rewrite's root module calls admit () in a definition"] --> call["I run pdd-kit tool fstar-fsharp report src/Shipping/Shipping.fst"] --> result["the report lists F*'s escape report for the admit and the scan's admit mark on its line"]
```

**Caption:** Every escape hatch F* reports, and every line the scan marks, appears in the report.

**Tests**

<details>
<summary>Scenario: the report lists F*'s escape report for the admit and the scan's admit mark on its line</summary>

```gherkin
@integration @planned
Scenario: the report lists F*'s escape report for the admit and the scan's admit mark on its line
  Given a rewrite's root module calls admit () in a definition
  When I run pdd-kit tool fstar-fsharp report src/Shipping/Shipping.fst
  Then the report lists F*'s escape report for the admit and the scan's admit mark on its line
```

</details>

</details>

# Glossary

[Glossary](../../../../../glossary.md)

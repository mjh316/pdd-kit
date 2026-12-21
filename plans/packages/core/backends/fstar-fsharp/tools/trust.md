Status: draft

# `pdd-kit tool fstar-fsharp trust` Specification

| Author(s) | Tags |
| --- | --- |
| PDD Kit contributors | `core`, `interface`, `behavior` |

# Summary

- **What it does:** Checks each F* rewrite named, every module in its folder, against escape hatches, `// TRUSTED:` comments on each `assume val`, F*'s own verification, refuted SPOTs and a fresh Custard extraction, and prints a ledger-backed trust account.
- **Entrypoints:**
  - `pdd-kit tool fstar-fsharp trust` → `trust`: Runs fstar-fsharp's trust gate and ends with `trust account: justified` only when every module is verified, every refuted SPOT refused, the committed F# is the extraction, and nothing was refused, stray or unread.

[Module](__plan__.md) · [Research](../../../../../../research/packages/core/backends/fstar-fsharp/tools/trust.md) · [Proof strategy](../../../../../../research/packages/core/backends/fstar-fsharp/tools/trust.md#proof-strategy) · [Source](../../../../../../packages/core/src/backends/fstar-fsharp/tools.ts)

**Conditions and security:** Escape hatches other than a top-level `assume val`, option pragmas beyond solver limits, solver overrides, hidden characters, interfaces without implementations and modules named like F*'s libraries fail regardless of any `// TRUSTED:` comment.

**Boundary case:** Given the committed `src/Shipping/fsharp/Shipping.fs` differs from what Custard extracts from `src/Shipping/Shipping.fst`, I run `pdd-kit tool fstar-fsharp trust src/Shipping/Shipping.fst`. The required outcome: the command exits 1 with an `EDITED` line and does not print `trust account: justified`.

**Formal coverage:** LemmaScript checks which F* runs count as a module's proof or a SPOT's refutation, how each file of the extracted folder stands, and which escape hatch a comment can justify. It does not prove F*, Custard, the F# compiler, or the code that parses their output.

Related operations: [`pdd-kit tool <backend> <tool>`](../../tool-cli/run-tool.md).

## Decisions

This is a proposed acceptance rule, not a reviewed proof claim.

# Entrypoints

## 1. `pdd-kit tool fstar-fsharp trust` → `trust`

- **Description:** Runs fstar-fsharp's trust gate and ends with `trust account: justified` only when every module is verified, every refuted SPOT refused, the committed F# is the extraction, and nothing was refused, stray or unread.

### Invariants

<details>
<summary>The committed F# is exactly Custard's extraction of the verified rewrite before `trust account: justified` is printed.</summary>

```mermaid
flowchart LR
    before["the committed src/Shipping/fsharp/Shipping.fs differs from what Custard extracts from src/Shipping/Shipping.fst"] --> call["I run pdd-kit tool fstar-fsharp trust src/Shipping/Shipping.fst"] --> result["the command exits 1 with an EDITED line and does not print trust account: justified"]
```

**Caption:** The committed F# is exactly Custard's extraction of the verified rewrite before `trust account: justified` is printed.

**Tests**

<details>
<summary>Scenario: the command exits 1 with an EDITED line and does not print trust account: justified</summary>

```gherkin
@integration @planned
Scenario: the command exits 1 with an EDITED line and does not print trust account: justified
  Given the committed src/Shipping/fsharp/Shipping.fs differs from what Custard extracts from src/Shipping/Shipping.fst
  When I run pdd-kit tool fstar-fsharp trust src/Shipping/Shipping.fst
  Then the command exits 1 with an EDITED line and does not print trust account: justified
```

</details>

</details>

# Glossary

[Glossary](../../../../../glossary.md)

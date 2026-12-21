Status: draft

# `pdd-kit tool fstar-fsharp trust-gate` Specification

| Author(s) | Tags |
| --- | --- |
| PDD Kit contributors | `core`, `interface`, `behavior` |

# Summary

- **What it does:** Writes or checks `.github/pdd-kit/trust-gate.mjs` so CI runs fstar-fsharp's trust gate with Node.js and the pinned F*.
- **Entrypoints:**
  - `pdd-kit tool fstar-fsharp trust-gate` → `trust-gate`: Writes `.github/pdd-kit/trust-gate.mjs` serving `fstar-fsharp` (preserving any other backends already served), or verifies that the committed file matches with `--check`.

[Module](__plan__.md) · [Research](../../../../../../research/packages/core/backends/fstar-fsharp/tools/trust-gate.md) · [Proof strategy](../../../../../../research/packages/core/backends/fstar-fsharp/tools/trust-gate.md#proof-strategy) · [Source](../../../../../../packages/core/src/backends/fstar-fsharp/tools.ts)

**Conditions and security:** Writes go through a bound folder handle (`containedWrites`) so no symbolic link in a project can redirect `.github/pdd-kit/trust-gate.mjs`.

**Boundary case:** Given a repository already has `.github/pdd-kit/trust-gate.mjs` serving `verus`, I run `pdd-kit tool fstar-fsharp trust-gate`. The required outcome: `.github/pdd-kit/trust-gate.mjs` serves both `fstar-fsharp` and `verus`, and `--check` exits 0 for each.

**Formal coverage:** The scenarios specify observable behavior. Gate file merge rules are proven separately in `packages/core/src/backends/trust-kit/gate-file-rules.ts`.

Related operations: [`pdd-kit tool <backend> <tool>`](../../tool-cli/run-tool.md).

## Decisions

This is a proposed acceptance rule, not a reviewed proof claim.

# Entrypoints

## 1. `pdd-kit tool fstar-fsharp trust-gate` → `trust-gate`

- **Description:** Writes `.github/pdd-kit/trust-gate.mjs` serving `fstar-fsharp` (preserving any other backends already served), or verifies that the committed file matches with `--check`.

### Invariants

<details>
<summary>The written gate serves every backend it served before, and fstar-fsharp.</summary>

```mermaid
flowchart LR
    before["a repository already has .github/pdd-kit/trust-gate.mjs serving verus"] --> call["I run pdd-kit tool fstar-fsharp trust-gate"] --> result[".github/pdd-kit/trust-gate.mjs serves both fstar-fsharp and verus, and --check exits 0 for each"]
```

**Caption:** The written gate serves every backend it served before, and fstar-fsharp.

**Tests**

<details>
<summary>Scenario: .github/pdd-kit/trust-gate.mjs serves both fstar-fsharp and verus, and --check exits 0 for each</summary>

```gherkin
@integration @planned
Scenario: .github/pdd-kit/trust-gate.mjs serves both fstar-fsharp and verus, and --check exits 0 for each
  Given a repository already has .github/pdd-kit/trust-gate.mjs serving verus
  When I run pdd-kit tool fstar-fsharp trust-gate
  Then .github/pdd-kit/trust-gate.mjs serves both fstar-fsharp and verus, and --check exits 0 for each
```

</details>

</details>

# Glossary

[Glossary](../../../../../glossary.md)

# Public operations and verification scope

[Research index](__research__.md) · [Plan index](../plans/__plan__.md)

The inventory covers callable package exports, the CLI and backend registry, native bindings, host registrations, MCP methods, and the workflows and internal boundaries in the original plans. Types and data constants are not calls. Re-exports, platform launchers copied verbatim and common backend dispatches lead to their owner. The workflow skills provide instructions, not additional commands of the core CLI. Explicit host commands such as `/pdd-status` have their own entries.

Review the source and its linked revision before relying on a result. The examples and formal quotations retain the evidence labels of their original revisions. A draft scenario is a proposed check. It records neither an observed result nor an executable contract. Public operations added to the inventory without a checked contract have an empirical acceptance rule, not a claim of proof.

## Migration coverage

The inventory includes three local plans that were not in the previous commit: Progress bar expiry, Installer summary and Plan review messages. Together they add six invariants and 21 scenarios to the 604 invariants and 4,567 scenarios from the committed plans.

The eight /pdd-graph plans, migrated after main's layout landed, add 158 invariants and 702 scenarios in the rows that start with their titles. Their rule functions became helper contracts in the operations that reach them, so several former entrypoints share one destination; an invariant of a former entrypoint that named two hosts is on each host's page. Their decisions are in each destination's Decisions section, and their review records in its research page.

The first column identifies the former document and entrypoint heading, in its original order. A row with several links split one group. A repeated destination combines obligations without repeating an operation. Shared definitions moved to the corresponding glossaries. The two historical design documents and the agent observations are now [progress research](packages/core/progress/__research__.md).

| Original plan and section | Current operation plans | Invariants | Scenarios |
| --- | --- | ---: | ---: |
| PDD Kit §1 | [`install.sh`](../plans/scripts/install/install.md), [`install.ps1`](../plans/scripts/install/install-powershell.md), [`install.cmd`](../plans/scripts/install/install-cmd.md) | 7 | 34 |
| PDD Kit §2 | [`pdd-kit setup`](../plans/packages/setup/setup.md) | 8 | 46 |
| PDD Kit §3 | [`pdd-kit uninstall`](../plans/packages/setup/uninstall/uninstall.md) | 7 | 90 |
| PDD Kit §4 | [`pdd-kit`](../plans/packages/core/cli/pdd-kit.md) | 4 | 54 |
| PDD Kit §5 | [`pdd-kit tool backend`](../plans/packages/core/backends/resolve/backend.md) | 32 | 287 |
| PDD Kit §6 | [`pdd-kit tool plan check`](../plans/packages/core/plans/plan-check/check-plan.md) | 62 | 337 |
| PDD Kit §7 | [`sessionEnvironment`](../plans/packages/core/session/session-environment.md), [`pdd-kit tool env`](../plans/packages/core/session/env.md) | 22 | 139 |
| PDD Kit §8 | [`pdd-kit tool <backend> <tool>`](../plans/packages/core/backends/tool-cli/run-tool.md), [`pdd-kit tool backend`](../plans/packages/core/backends/resolve/backend.md), [`pdd-kit tool <backend> install`](../plans/packages/core/backends/verifier-archives/install.md), [`pdd-kit tool <backend> source`](../plans/packages/core/backends/source/source.md), [`pdd-kit tool <backend> mutate`](../plans/packages/core/backends/spec-quality-tools/mutate.md), [`pdd-kit tool <backend> spec-quality`](../plans/packages/core/backends/spec-quality-tools/spec-quality.md), [`pdd-kit tool <backend> differential`](../plans/packages/core/backends/spec-quality-tools/differential.md), [`pdd-kit tool pulse-c trust`](../plans/packages/core/backends/pulse-c/tools/trust.md), [`pdd-kit tool lemmascript trust`](../plans/packages/core/backends/lemmascript/tools/trust.md), [`pdd-kit tool verus trust`](../plans/packages/core/backends/verus/tools/trust.md), [`pdd-kit tool verus report`](../plans/packages/core/backends/verus/tools/report.md), [`pdd-kit tool tla tlc`](../plans/packages/core/backends/tla/tools/tlc.md), [`pdd-kit tool tla cfg`](../plans/packages/core/backends/tla/tools/cfg.md), [`pdd-kit tool lemmascript report`](../plans/packages/core/backends/lemmascript/tools/report.md), [`pdd-kit tool pulse-csharp trust`](../plans/packages/core/backends/pulse-csharp/tools/trust.md) | 253 | 2118 |
| PDD Kit §9 | [`pdd-kit mcp`](../plans/packages/core/mcp/server/mcp.md) | 8 | 122 |
| PDD Kit §10 | [`ast_grep`](../plans/packages/core/tools/ast-grep/ast-grep.md) | 9 | 82 |
| PDD Kit §11 | [`astGrep`](../plans/packages/natives/ast/ast-grep.md) | 15 | 92 |
| PDD Kit §12 | [`pdd-kit tool verus scaffold`](../plans/packages/core/backends/verus/scaffold/scaffold.md) | 12 | 64 |
| PDD Kit §13 | [`pdd-kit-atomic`](../plans/apps/atomic-extension/pdd-kit.md), [`pdd-kit-pi`](../plans/apps/pi-extension/pdd-kit.md), [`OpenCode plugin`](../plans/apps/opencode-plugin/pdd-kit.md), [`Amp plugin`](../plans/apps/amp-plugin/pdd-kit.md), [`session-env.mjs`](../plans/apps/claude-code-plugin/scripts/session-env.md), [`pdd-kit-mcp`](../plans/apps/claude-code-plugin/scripts/pdd-kit-mcp.md) | 6 | 27 |
| PDD Kit §14 | [`release.yml`](../plans/.github/workflows/release.md) | 5 | 95 |
| PDD Kit §15 | [`pdd-kit uninstall`](../plans/packages/setup/uninstall/uninstall.md) | 1 | 2 |
| PDD Kit §16 | [`pdd-kit uninstall`](../plans/packages/setup/uninstall/uninstall.md) | 1 | 3 |
| PDD Kit §17 | [`install.sh`](../plans/scripts/install/install.md) | 1 | 5 |
| PDD Kit §18 | [`pdd-kit mcp`](../plans/packages/core/mcp/server/mcp.md) | 1 | 1 |
| PDD Kit §19 | [`ast_grep`](../plans/packages/core/tools/ast-grep/ast-grep.md) | 1 | 5 |
| PDD Kit §20 | [`sessionEnvironment`](../plans/packages/core/session/session-environment.md) | 1 | 2 |
| PDD Kit §21 | [`pdd-kit tool progress record`](../plans/packages/core/progress/progress-cli/record.md) | 23 | 130 |
| PDD Kit §22 | [`takeInstallLock`](../plans/packages/core/backends/install/take-install-lock.md) | 14 | 65 |
| PDD Kit §23 | [`pdd-kit setup`](../plans/packages/setup/setup.md) | 4 | 60 |
| PDD Kit §24 | [`tools.yml`](../plans/.github/workflows/tools.md) | 52 | 355 |
| PDD Kit §25 | [`runProcess`](../plans/packages/core/workflows/lib/processes/run-process.md) | 6 | 16 |
| PDD Kit §26 | [`containedEdit`](../plans/packages/natives/contained/contained-edit.md) | 8 | 16 |
| Agent Progress §1 | [`pdd-kit tool progress status-line`](../plans/packages/core/progress/agent-cli/status-line.md) | 1 | 12 |
| Agent Progress §2 | [`pdd-kit tool progress hook`](../plans/packages/core/progress/agent-cli/hook.md) | 2 | 24 |
| Progress chat links §1 | [`chatReference`](../plans/packages/core/progress/chat-place/chat-reference.md) | 1 | 4 |
| Progress chat links §2 | [`parseChatReference`](../plans/packages/core/progress/chat-place/parse-chat-reference.md) | 1 | 5 |
| Progress chat links §3 | [`chatLinkSpans`](../plans/packages/core/progress/chat-place/chat-link-spans.md) | 1 | 4 |
| Progress chat links §4 | [`decisionsIn`](../plans/packages/core/progress/decisions/decisions-in.md) | 1 | 3 |
| Progress chat links §5 | [`applyClaim`](../plans/packages/core/progress/progress-record/apply-claim.md), [`parseRecord`](../plans/packages/core/progress/progress-record/parse-record.md) | 1 | 4 |
| Chat lookup §1 | [`findChatPlace`](../plans/packages/core/progress/chat-find/find-chat-place.md) | 5 | 39 |
| Progress bar expiry §1 | [`completionDelay`](../plans/packages/core/progress/completion-delay/completion-delay.md) | 2 | 12 |
| Installer summary §1 | [`installSummary`](../plans/packages/setup/install-summary/install-summary.md) | 3 | 6 |
| Plan review messages §1 | [`reviewMessage`](../plans/packages/core/progress/review-message/review-message.md) | 1 | 3 |
| MCP status reads §1 | [`pdd_status`](../plans/packages/core/mcp/server/pdd-status.md), [`resources/read`](../plans/packages/core/mcp/server/resources-read.md) | 6 | 52 |
| LemmaScript test file selection §1 | [`selectSpotFiles`](../plans/packages/core/backends/lemmascript/spot-file-rules/select-spot-files.md) | 4 | 13 |
| LemmaScript test file selection §2 | [`LemmaScript check and prove`](../plans/packages/core/backends/lemmascript/generate-and-build.md) | 1 | 3 |
| LemmaScript test file selection §3 | [`CI source check`](../plans/.github/scripts/unit-sources/unchecked-sources.md) | 2 | 7 |
| Status line eligibility §1 | [`offerStatusLine`](../plans/packages/setup/status-line/offer-status-line.md) | 2 | 20 |
| Status line eligibility §2 | [`OpenCode.install`](../plans/packages/setup/agents/install-opencode.md), [`OpenCode.uninstall`](../plans/packages/setup/agents/open-code-uninstall.md) | 2 | 16 |
| Status Panel §1 | [`progressPanel`](../plans/packages/core/progress/view/progress-panel.md) | 4 | 24 |
| Status Panel §2 | [`Atomic /pdd-status`](../plans/apps/atomic-extension/pdd-status.md), [`Pi /pdd-status`](../plans/apps/pi-extension/pdd-status.md) | 1 | 3 |
| Status Panel §3 | [`OpenCode /pdd-status`](../plans/apps/opencode-plugin/tui-plugin/status-dialog.md) | 1 | 4 |
| Status line setup and removal §1 | [`offerStatusLine`](../plans/packages/setup/status-line/offer-status-line.md) | 3 | 61 |
| Status line setup and removal §2 | [`restoreStatusLine`](../plans/packages/setup/status-line/restore-status-line.md) | 2 | 22 |
| /pdd-graph entrypoints §1 | [`Atomic /pdd-graph`](../plans/apps/atomic-extension/pdd-graph.md), [`Pi /pdd-graph`](../plans/apps/pi-extension/pdd-graph.md) | 4 | 15 |
| /pdd-graph entrypoints §2 | [`Atomic /pdd-status`](../plans/apps/atomic-extension/pdd-status.md), [`Pi /pdd-status`](../plans/apps/pi-extension/pdd-status.md) | 2 | 5 |
| /pdd-graph entrypoints §3 | [`OpenCode /pdd-status`](../plans/apps/opencode-plugin/tui-plugin/status-dialog.md) | 1 | 2 |
| /pdd-graph entrypoints §4 | [`progressGraph`](../plans/packages/core/progress/graph/progress-graph.md) | 2 | 4 |
| /pdd-graph entrypoints §5 | [`mermaidGraph`](../plans/packages/core/progress/graph/mermaid-graph.md) | 1 | 4 |
| /pdd-graph entrypoints §6 | [`pdd-kit tool progress watch`](../plans/packages/core/progress/progress-cli/watch.md), [`Claude Code /pdd-graph`](../plans/apps/claude-code-plugin/hooks/pdd-graph.md) | 2 | 6 |
| /pdd-graph entrypoints §7 | [`pdd-graph`](../plans/apps/skills/.agent-only/pdd-graph/pdd-graph.md), [`Droid /pdd-graph`](../plans/apps/droid-plugin/commands/pdd-graph.md), [`Gemini CLI /pdd-graph`](../plans/apps/gemini/commands/pdd-graph.md) | 1 | 1 |
| Shared progress facts §1 | [`progressGroups`](../plans/packages/core/progress/render/progress-groups.md) | 1 | 5 |
| Shared progress facts §2 | [`progressGroups`](../plans/packages/core/progress/render/progress-groups.md) | 0 | 0 |
| Shared progress facts §3 | [`progressGroups`](../plans/packages/core/progress/render/progress-groups.md) | 1 | 7 |
| Shared progress facts §4 | [`progressGroups`](../plans/packages/core/progress/render/progress-groups.md) | 0 | 0 |
| Shared progress facts §5 | [`progressGroups`](../plans/packages/core/progress/render/progress-groups.md) | 1 | 9 |
| Shared progress facts §6 | [`progressGroups`](../plans/packages/core/progress/render/progress-groups.md) | 1 | 4 |
| Shared progress facts §7 | [`progressGroups`](../plans/packages/core/progress/render/progress-groups.md) | 1 | 5 |
| Shared progress facts §8 | [`progressGroups`](../plans/packages/core/progress/render/progress-groups.md) | 3 | 55 |
| Shared progress facts §9 | [`progressGroups`](../plans/packages/core/progress/render/progress-groups.md) | 1 | 14 |
| Shared progress facts §10 | [`mermaidGraph`](../plans/packages/core/progress/graph/mermaid-graph.md) | 1 | 6 |
| Graph renderers §1 | [`mermaidGraph`](../plans/packages/core/progress/graph/mermaid-graph.md) | 3 | 23 |
| Graph renderers §2 | [`mermaidGraph`](../plans/packages/core/progress/graph/mermaid-graph.md) | 1 | 8 |
| Graph renderers §3 | [`mermaidGraph`](../plans/packages/core/progress/graph/mermaid-graph.md) | 1 | 10 |
| Graph renderers §4 | [`mermaidGraph`](../plans/packages/core/progress/graph/mermaid-graph.md) | 1 | 6 |
| Graph renderers §5 | [`mermaidGraph`](../plans/packages/core/progress/graph/mermaid-graph.md) | 1 | 8 |
| Graph renderers §6 | [`progressGroups`](../plans/packages/core/progress/render/progress-groups.md) | 1 | 7 |
| Graph renderers §7 | [`progressGroups`](../plans/packages/core/progress/render/progress-groups.md) | 1 | 3 |
| Graph renderers §8 | [`progressGroups`](../plans/packages/core/progress/render/progress-groups.md) | 1 | 7 |
| Metro map layout §1 | [`progressGraph`](../plans/packages/core/progress/graph/progress-graph.md) | 0 | 0 |
| Metro map layout §2 | [`progressGraph`](../plans/packages/core/progress/graph/progress-graph.md) | 1 | 15 |
| Metro map layout §3 | [`progressGraph`](../plans/packages/core/progress/graph/progress-graph.md) | 1 | 3 |
| Metro map layout §4 | [`progressGraph`](../plans/packages/core/progress/graph/progress-graph.md) | 1 | 1 |
| Metro map layout §5 | [`progressGraph`](../plans/packages/core/progress/graph/progress-graph.md) | 1 | 4 |
| Metro map layout §6 | [`progressGraph`](../plans/packages/core/progress/graph/progress-graph.md) | 1 | 4 |
| Metro map layout §7 | [`progressGraph`](../plans/packages/core/progress/graph/progress-graph.md) | 1 | 5 |
| Metro map layout §8 | [`progressGraph`](../plans/packages/core/progress/graph/progress-graph.md) | 1 | 4 |
| Metro map layout §9 | [`progressGraph`](../plans/packages/core/progress/graph/progress-graph.md) | 1 | 4 |
| Metro map layout §10 | [`progressGraph`](../plans/packages/core/progress/graph/progress-graph.md) | 1 | 7 |
| Metro map layout §11 | [`progressGraph`](../plans/packages/core/progress/graph/progress-graph.md) | 1 | 3 |
| Metro map layout §12 | [`progressGraph`](../plans/packages/core/progress/graph/progress-graph.md) | 1 | 4 |
| Metro map layout §13 | [`progressGraph`](../plans/packages/core/progress/graph/progress-graph.md) | 1 | 4 |
| Metro map layout §14 | [`progressGraph`](../plans/packages/core/progress/graph/progress-graph.md) | 1 | 3 |
| Metro map layout §15 | [`progressGraph`](../plans/packages/core/progress/graph/progress-graph.md) | 1 | 3 |
| Metro map layout §16 | [`progressGraph`](../plans/packages/core/progress/graph/progress-graph.md) | 1 | 2 |
| Metro map layout §17 | [`progressGraph`](../plans/packages/core/progress/graph/progress-graph.md) | 1 | 4 |
| Metro map layout §18 | [`progressGraph`](../plans/packages/core/progress/graph/progress-graph.md) | 1 | 3 |
| Metro map layout §19 | [`progressGraph`](../plans/packages/core/progress/graph/progress-graph.md) | 1 | 2 |
| Metro map layout §20 | [`progressGraph`](../plans/packages/core/progress/graph/progress-graph.md) | 16 | 24 |
| Metro map layout §21 | [`progressGraph`](../plans/packages/core/progress/graph/progress-graph.md) | 9 | 22 |
| Metro map layout §22 | [`progressGraph`](../plans/packages/core/progress/graph/progress-graph.md) | 7 | 27 |
| Metro map layout §23 | [`progressGraph`](../plans/packages/core/progress/graph/progress-graph.md) | 4 | 12 |
| Metro map layout §24 | [`progressGraph`](../plans/packages/core/progress/graph/progress-graph.md) | 1 | 2 |
| Metro map layout §25 | [`progressGraph`](../plans/packages/core/progress/graph/progress-graph.md) | 4 | 24 |
| Metro map layout §26 | [`progressGraph`](../plans/packages/core/progress/graph/progress-graph.md) | 1 | 2 |
| Metro map layout §27 | [`progressGraph`](../plans/packages/core/progress/graph/progress-graph.md) | 1 | 3 |
| Metro map layout §28 | [`progressGraph`](../plans/packages/core/progress/graph/progress-graph.md) | 4 | 8 |
| Flow chart layout §1 | [`progressGraph`](../plans/packages/core/progress/graph/progress-graph.md) | 0 | 0 |
| Flow chart layout §2 | [`progressGraph`](../plans/packages/core/progress/graph/progress-graph.md) | 0 | 0 |
| Flow chart layout §3 | [`progressGraph`](../plans/packages/core/progress/graph/progress-graph.md) | 0 | 0 |
| Flow chart layout §4 | [`progressGraph`](../plans/packages/core/progress/graph/progress-graph.md) | 1 | 3 |
| Flow chart layout §5 | [`progressGraph`](../plans/packages/core/progress/graph/progress-graph.md) | 1 | 5 |
| Flow chart layout §6 | [`progressGraph`](../plans/packages/core/progress/graph/progress-graph.md) | 1 | 7 |
| Flow chart layout §7 | [`progressGraph`](../plans/packages/core/progress/graph/progress-graph.md) | 1 | 7 |
| Flow chart layout §8 | [`progressGraph`](../plans/packages/core/progress/graph/progress-graph.md) | 1 | 2 |
| Flow chart layout §9 | [`progressGraph`](../plans/packages/core/progress/graph/progress-graph.md) | 1 | 2 |
| Flow chart layout §10 | [`progressGraph`](../plans/packages/core/progress/graph/progress-graph.md) | 1 | 3 |
| Flow chart layout §11 | [`progressGraph`](../plans/packages/core/progress/graph/progress-graph.md) | 2 | 7 |
| Flow chart layout §12 | [`progressGraph`](../plans/packages/core/progress/graph/progress-graph.md) | 2 | 8 |
| Flow chart layout §13 | [`progressGraph`](../plans/packages/core/progress/graph/progress-graph.md) | 4 | 9 |
| Flow chart layout §14 | [`progressGraph`](../plans/packages/core/progress/graph/progress-graph.md) | 1 | 5 |
| Flow chart layout §15 | [`progressGraph`](../plans/packages/core/progress/graph/progress-graph.md) | 0 | 0 |
| Flow chart layout §16 | [`progressGraph`](../plans/packages/core/progress/graph/progress-graph.md) | 1 | 4 |
| Compact line §1 | [`graphPanelRows`](../plans/packages/core/progress/view/graph-panel-rows.md) | 1 | 11 |
| Compact line §2 | [`graphPanelRows`](../plans/packages/core/progress/view/graph-panel-rows.md) | 1 | 6 |
| Compact line §3 | [`graphPanelRows`](../plans/packages/core/progress/view/graph-panel-rows.md) | 1 | 1 |
| Compact line §4 | [`graphPanelRows`](../plans/packages/core/progress/view/graph-panel-rows.md) | 1 | 2 |
| Compact line §5 | [`graphPanelRows`](../plans/packages/core/progress/view/graph-panel-rows.md) | 1 | 4 |
| Compact line §6 | [`graphPanelRows`](../plans/packages/core/progress/view/graph-panel-rows.md) | 4 | 7 |
| Compact line §7 | [`graphPanelRows`](../plans/packages/core/progress/view/graph-panel-rows.md) | 3 | 5 |
| Compact line §8 | [`graphPanelRows`](../plans/packages/core/progress/view/graph-panel-rows.md) | 1 | 2 |
| Compact line §9 | [`graphPanelRows`](../plans/packages/core/progress/view/graph-panel-rows.md) | 1 | 4 |
| Compact line §10 | [`graphPanelRows`](../plans/packages/core/progress/view/graph-panel-rows.md) | 3 | 16 |
| Compact line §11 | [`graphPanelRows`](../plans/packages/core/progress/view/graph-panel-rows.md) | 10 | 72 |
| Watch keys §1 | [`pdd-kit tool progress watch`](../plans/packages/core/progress/progress-cli/watch.md) | 1 | 25 |
| Watch keys §2 | [`pdd-kit tool progress watch`](../plans/packages/core/progress/progress-cli/watch.md) | 1 | 5 |
| Watch keys §3 | [`pdd-kit tool progress watch`](../plans/packages/core/progress/progress-cli/watch.md) | 1 | 6 |
| Watch keys §4 | [`pdd-kit tool progress open`](../plans/packages/core/progress/progress-cli/open.md) | 1 | 4 |
| Status Panel (/pdd-graph revision) §1 | [`progressPanel`](../plans/packages/core/progress/view/progress-panel.md) | 8 | 47 |
| Status Panel (/pdd-graph revision) §2 | [`Atomic /pdd-status`](../plans/apps/atomic-extension/pdd-status.md), [`Pi /pdd-status`](../plans/apps/pi-extension/pdd-status.md) | 1 | 3 |
| Status Panel (/pdd-graph revision) §3 | [`Atomic /pdd-graph`](../plans/apps/atomic-extension/pdd-graph.md), [`Pi /pdd-graph`](../plans/apps/pi-extension/pdd-graph.md) | 2 | 3 |
| Status Panel (/pdd-graph revision) §4 | [`OpenCode /pdd-status`](../plans/apps/opencode-plugin/tui-plugin/status-dialog.md) | 1 | 4 |

## Public inventory

The source column names the logical owner, not a re-export. The callable name stays in its original case.

| Source | Operation | Plan | Research |
| --- | --- | --- | --- |
| [`.github/scripts/unit-sources.ts`](../.github/scripts/unit-sources.ts) | `CI source check` | [Plan](../plans/.github/scripts/unit-sources/unchecked-sources.md) | [Research](.github/scripts/unit-sources/unchecked-sources.md) |
| [`.github/workflows/release.yml`](../.github/workflows/release.yml) | `release.yml` | [Plan](../plans/.github/workflows/release.md) | [Research](.github/workflows/release.md) |
| [`.github/workflows/tools.yml`](../.github/workflows/tools.yml) | `tools.yml` | [Plan](../plans/.github/workflows/tools.md) | [Research](.github/workflows/tools.md) |
| [`apps/amp-plugin/.plugin-root/index.ts`](../apps/amp-plugin/.plugin-root/index.ts) | `bundledSkills` | [Plan](../plans/apps/amp-plugin/bundled-skills.md) | [Research](apps/amp-plugin/bundled-skills.md) |
| [`apps/amp-plugin/.plugin-root/index.ts`](../apps/amp-plugin/.plugin-root/index.ts) | `Amp plugin` | [Plan](../plans/apps/amp-plugin/pdd-kit.md) | [Research](apps/amp-plugin/pdd-kit.md) |
| [`apps/amp-plugin/.plugin-root/index.ts`](../apps/amp-plugin/.plugin-root/index.ts) | `Amp pdd-status` | [Plan](../plans/apps/amp-plugin/pdd-status.md) | [Research](apps/amp-plugin/pdd-status.md) |
| [`apps/atomic-extension/index.ts`](../apps/atomic-extension/index.ts) | `Atomic /pdd-graph` | [Plan](../plans/apps/atomic-extension/pdd-graph.md) | [Research](apps/atomic-extension/pdd-graph.md) |
| [`apps/atomic-extension/index.ts`](../apps/atomic-extension/index.ts) | `pdd-kit-atomic` | [Plan](../plans/apps/atomic-extension/pdd-kit.md) | [Research](apps/atomic-extension/pdd-kit.md) |
| [`apps/atomic-extension/index.ts`](../apps/atomic-extension/index.ts) | `pddKitSkillPaths` | [Plan](../plans/apps/atomic-extension/pdd-kit-skill-paths.md) | [Research](apps/atomic-extension/pdd-kit-skill-paths.md) |
| [`apps/atomic-extension/index.ts`](../apps/atomic-extension/index.ts) | `Atomic /pdd-status` | [Plan](../plans/apps/atomic-extension/pdd-status.md) | [Research](apps/atomic-extension/pdd-status.md) |
| [`apps/claude-code-plugin/.plugin-root/hooks/pdd-status.js`](../apps/claude-code-plugin/.plugin-root/hooks/pdd-status.js) | `Claude Code /pdd-graph` | [Plan](../plans/apps/claude-code-plugin/hooks/pdd-graph.md) | [Research](apps/claude-code-plugin/hooks/pdd-graph.md) |
| [`apps/claude-code-plugin/.plugin-root/hooks/pdd-status.js`](../apps/claude-code-plugin/.plugin-root/hooks/pdd-status.js) | `Claude Code /pdd-status` | [Plan](../plans/apps/claude-code-plugin/hooks/pdd-status.md) | [Research](apps/claude-code-plugin/hooks/pdd-status.md) |
| [`apps/claude-code-plugin/.plugin-root/scripts/pdd-kit-mcp`](../apps/claude-code-plugin/.plugin-root/scripts/pdd-kit-mcp) | `pdd-kit-mcp` | [Plan](../plans/apps/claude-code-plugin/scripts/pdd-kit-mcp.md) | [Research](apps/claude-code-plugin/scripts/pdd-kit-mcp.md) |
| [`apps/claude-code-plugin/.plugin-root/scripts/progress-hook.mjs`](../apps/claude-code-plugin/.plugin-root/scripts/progress-hook.mjs) | `progress-hook.mjs` | [Plan](../plans/apps/claude-code-plugin/scripts/progress-hook.md) | [Research](apps/claude-code-plugin/scripts/progress-hook.md) |
| [`apps/claude-code-plugin/.plugin-root/scripts/session-env.mjs`](../apps/claude-code-plugin/.plugin-root/scripts/session-env.mjs) | `session-env.mjs` | [Plan](../plans/apps/claude-code-plugin/scripts/session-env.md) | [Research](apps/claude-code-plugin/scripts/session-env.md) |
| [`apps/copilot/.plugin-root/com.github.copilot/extensions/pdd-status/status.mjs`](../apps/copilot/.plugin-root/com.github.copilot/extensions/pdd-status/status.mjs) | `Copilot CLI /pdd-status` | [Plan](../plans/apps/copilot/com.github.copilot/extensions/pdd-status/pdd-status.md) | [Research](apps/copilot/com.github.copilot/extensions/pdd-status/pdd-status.md) |
| [`apps/droid-plugin/.plugin-root/commands/pdd-graph.md`](../apps/droid-plugin/.plugin-root/commands/pdd-graph.md) | `Droid /pdd-graph` | [Plan](../plans/apps/droid-plugin/commands/pdd-graph.md) | [Research](apps/droid-plugin/commands/pdd-graph.md) |
| [`apps/droid-plugin/.plugin-root/commands/pdd-status.md`](../apps/droid-plugin/.plugin-root/commands/pdd-status.md) | `Droid /pdd-status` | [Plan](../plans/apps/droid-plugin/commands/pdd-status.md) | [Research](apps/droid-plugin/commands/pdd-status.md) |
| [`apps/gemini/.plugin-root/commands/pdd-graph.toml`](../apps/gemini/.plugin-root/commands/pdd-graph.toml) | `Gemini CLI /pdd-graph` | [Plan](../plans/apps/gemini/commands/pdd-graph.md) | [Research](apps/gemini/commands/pdd-graph.md) |
| [`apps/gemini/.plugin-root/commands/pdd-status.toml`](../apps/gemini/.plugin-root/commands/pdd-status.toml) | `Gemini CLI /pdd-status` | [Plan](../plans/apps/gemini/commands/pdd-status.md) | [Research](apps/gemini/commands/pdd-status.md) |
| [`apps/opencode-plugin/index.ts`](../apps/opencode-plugin/index.ts) | `OpenCode plugin` | [Plan](../plans/apps/opencode-plugin/pdd-kit.md) | [Research](apps/opencode-plugin/pdd-kit.md) |
| [`apps/opencode-plugin/server.ts`](../apps/opencode-plugin/server.ts) | `pddKit.setup` | [Plan](../plans/apps/opencode-plugin/server/setup.md) | [Research](apps/opencode-plugin/server/setup.md) |
| [`apps/opencode-plugin/tui-plugin.ts`](../apps/opencode-plugin/tui-plugin.ts) | `OpenCode 2 /pdd-status` | [Plan](../plans/apps/opencode-plugin/tui-plugin/status-command.md) | [Research](apps/opencode-plugin/tui-plugin/status-command.md) |
| [`apps/opencode-plugin/tui-plugin.ts`](../apps/opencode-plugin/tui-plugin.ts) | `OpenCode /pdd-status` | [Plan](../plans/apps/opencode-plugin/tui-plugin/status-dialog.md) | [Research](apps/opencode-plugin/tui-plugin/status-dialog.md) |
| [`apps/opencode-plugin/tui.tsx`](../apps/opencode-plugin/tui.tsx) | `@githubnext/pdd-kit-opencode/tui` | [Plan](../plans/apps/opencode-plugin/tui/tui.md) | [Research](apps/opencode-plugin/tui/tui.md) |
| [`apps/pi-extension/index.ts`](../apps/pi-extension/index.ts) | `Pi /pdd-graph` | [Plan](../plans/apps/pi-extension/pdd-graph.md) | [Research](apps/pi-extension/pdd-graph.md) |
| [`apps/pi-extension/index.ts`](../apps/pi-extension/index.ts) | `pdd-kit-pi` | [Plan](../plans/apps/pi-extension/pdd-kit.md) | [Research](apps/pi-extension/pdd-kit.md) |
| [`apps/pi-extension/index.ts`](../apps/pi-extension/index.ts) | `pddKitSkillPaths` | [Plan](../plans/apps/pi-extension/pdd-kit-skill-paths.md) | [Research](apps/pi-extension/pdd-kit-skill-paths.md) |
| [`apps/pi-extension/index.ts`](../apps/pi-extension/index.ts) | `Pi /pdd-status` | [Plan](../plans/apps/pi-extension/pdd-status.md) | [Research](apps/pi-extension/pdd-status.md) |
| [`apps/skills/.agent-only/pdd-graph/SKILL.md`](../apps/skills/.agent-only/pdd-graph/SKILL.md) | `pdd-graph` | [Plan](../plans/apps/skills/.agent-only/pdd-graph/pdd-graph.md) | [Research](apps/skills/.agent-only/pdd-graph/pdd-graph.md) |
| [`apps/skills/.agent-only/pdd-status/SKILL.md`](../apps/skills/.agent-only/pdd-status/SKILL.md) | `pdd-status` | [Plan](../plans/apps/skills/.agent-only/pdd-status/pdd-status.md) | [Research](apps/skills/.agent-only/pdd-status/pdd-status.md) |
| [`packages/core/src/backends/fstar-fsharp/tools.ts`](../packages/core/src/backends/fstar-fsharp/tools.ts) | `pdd-kit tool fstar-fsharp report` | [Plan](../plans/packages/core/backends/fstar-fsharp/tools/report.md) | [Research](packages/core/backends/fstar-fsharp/tools/report.md) |
| [`packages/core/src/backends/fstar-fsharp/tools.ts`](../packages/core/src/backends/fstar-fsharp/tools.ts) | `pdd-kit tool fstar-fsharp trust` | [Plan](../plans/packages/core/backends/fstar-fsharp/tools/trust.md) | [Research](packages/core/backends/fstar-fsharp/tools/trust.md) |
| [`packages/core/src/backends/fstar-fsharp/tools.ts`](../packages/core/src/backends/fstar-fsharp/tools.ts) | `pdd-kit tool fstar-fsharp trust-gate` | [Plan](../plans/packages/core/backends/fstar-fsharp/tools/trust-gate.md) | [Research](packages/core/backends/fstar-fsharp/tools/trust-gate.md) |
| [`packages/core/src/backends/gobra/tools.ts`](../packages/core/src/backends/gobra/tools.ts) | `pdd-kit tool gobra check` | [Plan](../plans/packages/core/backends/gobra/tools/check.md) | [Research](packages/core/backends/gobra/tools/check.md) |
| [`packages/core/src/backends/gobra/tools.ts`](../packages/core/src/backends/gobra/tools.ts) | `pdd-kit tool gobra report` | [Plan](../plans/packages/core/backends/gobra/tools/report.md) | [Research](packages/core/backends/gobra/tools/report.md) |
| [`packages/core/src/backends/gobra/tools.ts`](../packages/core/src/backends/gobra/tools.ts) | `pdd-kit tool gobra trust` | [Plan](../plans/packages/core/backends/gobra/tools/trust.md) | [Research](packages/core/backends/gobra/tools/trust.md) |
| [`packages/core/src/backends/gobra/tools.ts`](../packages/core/src/backends/gobra/tools.ts) | `pdd-kit tool gobra trust-gate` | [Plan](../plans/packages/core/backends/gobra/tools/trust-gate.md) | [Research](packages/core/backends/gobra/tools/trust-gate.md) |
| [`packages/core/src/backends/install.ts`](../packages/core/src/backends/install.ts) | `takeInstallLock` | [Plan](../plans/packages/core/backends/install/take-install-lock.md) | [Research](packages/core/backends/install/take-install-lock.md) |
| [`packages/core/src/backends/lemmascript/index.ts`](../packages/core/src/backends/lemmascript/index.ts) | `LemmaScript check and prove` | [Plan](../plans/packages/core/backends/lemmascript/generate-and-build.md) | [Research](packages/core/backends/lemmascript/generate-and-build.md) |
| [`packages/core/src/backends/lemmascript/spot-file-rules.ts`](../packages/core/src/backends/lemmascript/spot-file-rules.ts) | `selectSpotFiles` | [Plan](../plans/packages/core/backends/lemmascript/spot-file-rules/select-spot-files.md) | [Research](packages/core/backends/lemmascript/spot-file-rules/select-spot-files.md) |
| [`packages/core/src/backends/lemmascript/tools.ts`](../packages/core/src/backends/lemmascript/tools.ts) | `pdd-kit tool lemmascript report` | [Plan](../plans/packages/core/backends/lemmascript/tools/report.md) | [Research](packages/core/backends/lemmascript/tools/report.md) |
| [`packages/core/src/backends/lemmascript/tools.ts`](../packages/core/src/backends/lemmascript/tools.ts) | `pdd-kit tool lemmascript trust` | [Plan](../plans/packages/core/backends/lemmascript/tools/trust.md) | [Research](packages/core/backends/lemmascript/tools/trust.md) |
| [`packages/core/src/backends/lemmascript/tools.ts`](../packages/core/src/backends/lemmascript/tools.ts) | `pdd-kit tool lemmascript trust-gate` | [Plan](../plans/packages/core/backends/lemmascript/tools/trust-gate.md) | [Research](packages/core/backends/lemmascript/tools/trust-gate.md) |
| [`packages/core/src/backends/pulse-c/tools.ts`](../packages/core/src/backends/pulse-c/tools.ts) | `pdd-kit tool pulse-c report` | [Plan](../plans/packages/core/backends/pulse-c/tools/report.md) | [Research](packages/core/backends/pulse-c/tools/report.md) |
| [`packages/core/src/backends/pulse-c/tools.ts`](../packages/core/src/backends/pulse-c/tools.ts) | `pdd-kit tool pulse-c survey` | [Plan](../plans/packages/core/backends/pulse-c/tools/survey.md) | [Research](packages/core/backends/pulse-c/tools/survey.md) |
| [`packages/core/src/backends/pulse-c/tools.ts`](../packages/core/src/backends/pulse-c/tools.ts) | `pdd-kit tool pulse-c toolchain` | [Plan](../plans/packages/core/backends/pulse-c/tools/toolchain.md) | [Research](packages/core/backends/pulse-c/tools/toolchain.md) |
| [`packages/core/src/backends/pulse-c/tools.ts`](../packages/core/src/backends/pulse-c/tools.ts) | `pdd-kit tool pulse-c trust` | [Plan](../plans/packages/core/backends/pulse-c/tools/trust.md) | [Research](packages/core/backends/pulse-c/tools/trust.md) |
| [`packages/core/src/backends/pulse-c/tools.ts`](../packages/core/src/backends/pulse-c/tools.ts) | `pdd-kit tool pulse-c trust-gate` | [Plan](../plans/packages/core/backends/pulse-c/tools/trust-gate.md) | [Research](packages/core/backends/pulse-c/tools/trust-gate.md) |
| [`packages/core/src/backends/pulse-csharp/tools.ts`](../packages/core/src/backends/pulse-csharp/tools.ts) | `pdd-kit tool pulse-csharp il` | [Plan](../plans/packages/core/backends/pulse-csharp/tools/il.md) | [Research](packages/core/backends/pulse-csharp/tools/il.md) |
| [`packages/core/src/backends/pulse-csharp/tools.ts`](../packages/core/src/backends/pulse-csharp/tools.ts) | `pdd-kit tool pulse-csharp report` | [Plan](../plans/packages/core/backends/pulse-csharp/tools/report.md) | [Research](packages/core/backends/pulse-csharp/tools/report.md) |
| [`packages/core/src/backends/pulse-csharp/tools.ts`](../packages/core/src/backends/pulse-csharp/tools.ts) | `pdd-kit tool pulse-csharp trust` | [Plan](../plans/packages/core/backends/pulse-csharp/tools/trust.md) | [Research](packages/core/backends/pulse-csharp/tools/trust.md) |
| [`packages/core/src/backends/pulse-csharp/tools.ts`](../packages/core/src/backends/pulse-csharp/tools.ts) | `pdd-kit tool pulse-csharp trust-gate` | [Plan](../plans/packages/core/backends/pulse-csharp/tools/trust-gate.md) | [Research](packages/core/backends/pulse-csharp/tools/trust-gate.md) |
| [`packages/core/src/backends/resolve.ts`](../packages/core/src/backends/resolve.ts) | `pdd-kit tool backend` | [Plan](../plans/packages/core/backends/resolve/backend.md) | [Research](packages/core/backends/resolve/backend.md) |
| [`packages/core/src/backends/source.ts`](../packages/core/src/backends/source.ts) | `pdd-kit tool <backend> source` | [Plan](../plans/packages/core/backends/source/source.md) | [Research](packages/core/backends/source/source.md) |
| [`packages/core/src/backends/spec-quality-tools.ts`](../packages/core/src/backends/spec-quality-tools.ts) | `pdd-kit tool <backend> differential` | [Plan](../plans/packages/core/backends/spec-quality-tools/differential.md) | [Research](packages/core/backends/spec-quality-tools/differential.md) |
| [`packages/core/src/backends/spec-quality-tools.ts`](../packages/core/src/backends/spec-quality-tools.ts) | `pdd-kit tool <backend> mutate` | [Plan](../plans/packages/core/backends/spec-quality-tools/mutate.md) | [Research](packages/core/backends/spec-quality-tools/mutate.md) |
| [`packages/core/src/backends/spec-quality-tools.ts`](../packages/core/src/backends/spec-quality-tools.ts) | `pdd-kit tool <backend> spec-quality` | [Plan](../plans/packages/core/backends/spec-quality-tools/spec-quality.md) | [Research](packages/core/backends/spec-quality-tools/spec-quality.md) |
| [`packages/core/src/backends/tla/tools.ts`](../packages/core/src/backends/tla/tools.ts) | `pdd-kit tool tla apalache` | [Plan](../plans/packages/core/backends/tla/tools/apalache.md) | [Research](packages/core/backends/tla/tools/apalache.md) |
| [`packages/core/src/backends/tla/tools.ts`](../packages/core/src/backends/tla/tools.ts) | `pdd-kit tool tla cfg` | [Plan](../plans/packages/core/backends/tla/tools/cfg.md) | [Research](packages/core/backends/tla/tools/cfg.md) |
| [`packages/core/src/backends/tla/tools.ts`](../packages/core/src/backends/tla/tools.ts) | `pdd-kit tool tla tlc` | [Plan](../plans/packages/core/backends/tla/tools/tlc.md) | [Research](packages/core/backends/tla/tools/tlc.md) |
| [`packages/core/src/backends/tool-cli.ts`](../packages/core/src/backends/tool-cli.ts) | `pdd-kit tool lean install` | [Plan](../plans/packages/core/backends/tool-cli/lean-install.md) | [Research](packages/core/backends/tool-cli/lean-install.md) |
| [`packages/core/src/backends/tool-cli.ts`](../packages/core/src/backends/tool-cli.ts) | `pdd-kit tool <backend> knowledge` | [Plan](../plans/packages/core/backends/tool-cli/knowledge.md) | [Research](packages/core/backends/tool-cli/knowledge.md) |
| [`packages/core/src/backends/tool-cli.ts`](../packages/core/src/backends/tool-cli.ts) | `pdd-kit tool <backend> ready` | [Plan](../plans/packages/core/backends/tool-cli/ready.md) | [Research](packages/core/backends/tool-cli/ready.md) |
| [`packages/core/src/backends/tool-cli.ts`](../packages/core/src/backends/tool-cli.ts) | `pdd-kit tool <backend> <tool>` | [Plan](../plans/packages/core/backends/tool-cli/run-tool.md) | [Research](packages/core/backends/tool-cli/run-tool.md) |
| [`packages/core/src/backends/verifier-archives.ts`](../packages/core/src/backends/verifier-archives.ts) | `pdd-kit tool <backend> install` | [Plan](../plans/packages/core/backends/verifier-archives/install.md) | [Research](packages/core/backends/verifier-archives/install.md) |
| [`packages/core/src/backends/verus/scaffold.ts`](../packages/core/src/backends/verus/scaffold.ts) | `pdd-kit tool verus scaffold` | [Plan](../plans/packages/core/backends/verus/scaffold/scaffold.md) | [Research](packages/core/backends/verus/scaffold/scaffold.md) |
| [`packages/core/src/backends/verus/tools.ts`](../packages/core/src/backends/verus/tools.ts) | `pdd-kit tool verus build` | [Plan](../plans/packages/core/backends/verus/tools/build.md) | [Research](packages/core/backends/verus/tools/build.md) |
| [`packages/core/src/backends/verus/tools.ts`](../packages/core/src/backends/verus/tools.ts) | `pdd-kit tool verus report` | [Plan](../plans/packages/core/backends/verus/tools/report.md) | [Research](packages/core/backends/verus/tools/report.md) |
| [`packages/core/src/backends/verus/tools.ts`](../packages/core/src/backends/verus/tools.ts) | `pdd-kit tool verus trust` | [Plan](../plans/packages/core/backends/verus/tools/trust.md) | [Research](packages/core/backends/verus/tools/trust.md) |
| [`packages/core/src/backends/verus/tools.ts`](../packages/core/src/backends/verus/tools.ts) | `pdd-kit tool verus trust-gate` | [Plan](../plans/packages/core/backends/verus/tools/trust-gate.md) | [Research](packages/core/backends/verus/tools/trust-gate.md) |
| [`packages/core/src/cli.ts`](../packages/core/src/cli.ts) | `pdd-kit` | [Plan](../plans/packages/core/cli/pdd-kit.md) | [Research](packages/core/cli/pdd-kit.md) |
| [`packages/core/src/mcp/server.ts`](../packages/core/src/mcp/server.ts) | `initialize` | [Plan](../plans/packages/core/mcp/server/initialize.md) | [Research](packages/core/mcp/server/initialize.md) |
| [`packages/core/src/mcp/server.ts`](../packages/core/src/mcp/server.ts) | `pdd-kit mcp` | [Plan](../plans/packages/core/mcp/server/mcp.md) | [Research](packages/core/mcp/server/mcp.md) |
| [`packages/core/src/mcp/server.ts`](../packages/core/src/mcp/server.ts) | `notifications/cancelled` | [Plan](../plans/packages/core/mcp/server/notifications-cancelled.md) | [Research](packages/core/mcp/server/notifications-cancelled.md) |
| [`packages/core/src/mcp/server.ts`](../packages/core/src/mcp/server.ts) | `notifications/initialized` | [Plan](../plans/packages/core/mcp/server/notifications-initialized.md) | [Research](packages/core/mcp/server/notifications-initialized.md) |
| [`packages/core/src/mcp/server.ts`](../packages/core/src/mcp/server.ts) | `notifications/roots/list_changed` | [Plan](../plans/packages/core/mcp/server/notifications-roots-list-changed.md) | [Research](packages/core/mcp/server/notifications-roots-list-changed.md) |
| [`packages/core/src/mcp/server.ts`](../packages/core/src/mcp/server.ts) | `pdd_status` | [Plan](../plans/packages/core/mcp/server/pdd-status.md) | [Research](packages/core/mcp/server/pdd-status.md) |
| [`packages/core/src/mcp/server.ts`](../packages/core/src/mcp/server.ts) | `ping` | [Plan](../plans/packages/core/mcp/server/ping.md) | [Research](packages/core/mcp/server/ping.md) |
| [`packages/core/src/mcp/server.ts`](../packages/core/src/mcp/server.ts) | `resources/list` | [Plan](../plans/packages/core/mcp/server/resources-list.md) | [Research](packages/core/mcp/server/resources-list.md) |
| [`packages/core/src/mcp/server.ts`](../packages/core/src/mcp/server.ts) | `resources/read` | [Plan](../plans/packages/core/mcp/server/resources-read.md) | [Research](packages/core/mcp/server/resources-read.md) |
| [`packages/core/src/mcp/server.ts`](../packages/core/src/mcp/server.ts) | `resources/templates/list` | [Plan](../plans/packages/core/mcp/server/resources-templates-list.md) | [Research](packages/core/mcp/server/resources-templates-list.md) |
| [`packages/core/src/mcp/server.ts`](../packages/core/src/mcp/server.ts) | `tools/call` | [Plan](../plans/packages/core/mcp/server/tools-call.md) | [Research](packages/core/mcp/server/tools-call.md) |
| [`packages/core/src/mcp/server.ts`](../packages/core/src/mcp/server.ts) | `tools/list` | [Plan](../plans/packages/core/mcp/server/tools-list.md) | [Research](packages/core/mcp/server/tools-list.md) |
| [`packages/core/src/plans/plan-check.ts`](../packages/core/src/plans/plan-check.ts) | `pdd-kit tool plan check` | [Plan](../plans/packages/core/plans/plan-check/check-plan.md) | [Research](packages/core/plans/plan-check/check-plan.md) |
| [`packages/core/src/progress/agent-cli.ts`](../packages/core/src/progress/agent-cli.ts) | `pdd-kit tool progress hook` | [Plan](../plans/packages/core/progress/agent-cli/hook.md) | [Research](packages/core/progress/agent-cli/hook.md) |
| [`packages/core/src/progress/agent-cli.ts`](../packages/core/src/progress/agent-cli.ts) | `pdd-kit tool progress status-line` | [Plan](../plans/packages/core/progress/agent-cli/status-line.md) | [Research](packages/core/progress/agent-cli/status-line.md) |
| [`packages/core/src/progress/chat-find.ts`](../packages/core/src/progress/chat-find.ts) | `findChatPlace` | [Plan](../plans/packages/core/progress/chat-find/find-chat-place.md) | [Research](packages/core/progress/chat-find/find-chat-place.md) |
| [`packages/core/src/progress/chat-find.ts`](../packages/core/src/progress/chat-find.ts) | `readerContext` | [Plan](../plans/packages/core/progress/chat-find/reader-context.md) | [Research](packages/core/progress/chat-find/reader-context.md) |
| [`packages/core/src/progress/chat-find.ts`](../packages/core/src/progress/chat-find.ts) | `withHostReaders` | [Plan](../plans/packages/core/progress/chat-find/with-host-readers.md) | [Research](packages/core/progress/chat-find/with-host-readers.md) |
| [`packages/core/src/progress/chat-place.ts`](../packages/core/src/progress/chat-place.ts) | `chatLink` | [Plan](../plans/packages/core/progress/chat-place/chat-link.md) | [Research](packages/core/progress/chat-place/chat-link.md) |
| [`packages/core/src/progress/chat-place.ts`](../packages/core/src/progress/chat-place.ts) | `chatLinkSpans` | [Plan](../plans/packages/core/progress/chat-place/chat-link-spans.md) | [Research](packages/core/progress/chat-place/chat-link-spans.md) |
| [`packages/core/src/progress/chat-place.ts`](../packages/core/src/progress/chat-place.ts) | `chatPlaceHere` | [Plan](../plans/packages/core/progress/chat-place/chat-place-here.md) | [Research](packages/core/progress/chat-place/chat-place-here.md) |
| [`packages/core/src/progress/chat-place.ts`](../packages/core/src/progress/chat-place.ts) | `chatReference` | [Plan](../plans/packages/core/progress/chat-place/chat-reference.md) | [Research](packages/core/progress/chat-place/chat-reference.md) |
| [`packages/core/src/progress/chat-place.ts`](../packages/core/src/progress/chat-place.ts) | `parseChatReference` | [Plan](../plans/packages/core/progress/chat-place/parse-chat-reference.md) | [Research](packages/core/progress/chat-place/parse-chat-reference.md) |
| [`packages/core/src/progress/chat-place.ts`](../packages/core/src/progress/chat-place.ts) | `placeTime` | [Plan](../plans/packages/core/progress/chat-place/place-time.md) | [Research](packages/core/progress/chat-place/place-time.md) |
| [`packages/core/src/progress/chat-preview.ts`](../packages/core/src/progress/chat-preview.ts) | `previewFound` | [Plan](../plans/packages/core/progress/chat-preview/preview-found.md) | [Research](packages/core/progress/chat-preview/preview-found.md) |
| [`packages/core/src/progress/chat-preview.ts`](../packages/core/src/progress/chat-preview.ts) | `previewOf` | [Plan](../plans/packages/core/progress/chat-preview/preview-of.md) | [Research](packages/core/progress/chat-preview/preview-of.md) |
| [`packages/core/src/progress/chat-preview.ts`](../packages/core/src/progress/chat-preview.ts) | `previewSpans` | [Plan](../plans/packages/core/progress/chat-preview/preview-spans.md) | [Research](packages/core/progress/chat-preview/preview-spans.md) |
| [`packages/core/src/progress/chat-preview.ts`](../packages/core/src/progress/chat-preview.ts) | `unreachableWords` | [Plan](../plans/packages/core/progress/chat-preview/unreachable-words.md) | [Research](packages/core/progress/chat-preview/unreachable-words.md) |
| [`packages/core/src/progress/chat-readers/session-format.ts`](../packages/core/src/progress/chat-readers/session-format.ts) | `storedSessionReader` | [Plan](../plans/packages/core/progress/chat-readers/session-format/stored-session-reader.md) | [Research](packages/core/progress/chat-readers/session-format/stored-session-reader.md) |
| [`packages/core/src/progress/completion-delay.ts`](../packages/core/src/progress/completion-delay.ts) | `completionDelay` | [Plan](../plans/packages/core/progress/completion-delay/completion-delay.md) | [Research](packages/core/progress/completion-delay/completion-delay.md) |
| [`packages/core/src/progress/decisions.ts`](../packages/core/src/progress/decisions.ts) | `decisionsIn` | [Plan](../plans/packages/core/progress/decisions/decisions-in.md) | [Research](packages/core/progress/decisions/decisions-in.md) |
| [`packages/core/src/progress/decisions.ts`](../packages/core/src/progress/decisions.ts) | `planDecisions` | [Plan](../plans/packages/core/progress/decisions/plan-decisions.md) | [Research](packages/core/progress/decisions/plan-decisions.md) |
| [`packages/core/src/progress/graph.ts`](../packages/core/src/progress/graph.ts) | `mermaidGraph` | [Plan](../plans/packages/core/progress/graph/mermaid-graph.md) | [Research](packages/core/progress/graph/mermaid-graph.md) |
| [`packages/core/src/progress/graph.ts`](../packages/core/src/progress/graph.ts) | `progressGraph` | [Plan](../plans/packages/core/progress/graph/progress-graph.md) | [Research](packages/core/progress/graph/progress-graph.md) |
| [`packages/core/src/progress/progress-cli.ts`](../packages/core/src/progress/progress-cli.ts) | `pdd-kit tool progress open` | [Plan](../plans/packages/core/progress/progress-cli/open.md) | [Research](packages/core/progress/progress-cli/open.md) |
| [`packages/core/src/progress/progress-cli.ts`](../packages/core/src/progress/progress-cli.ts) | `pdd-kit tool progress plans` | [Plan](../plans/packages/core/progress/progress-cli/plans.md) | [Research](packages/core/progress/progress-cli/plans.md) |
| [`packages/core/src/progress/progress-cli.ts`](../packages/core/src/progress/progress-cli.ts) | `pdd-kit tool progress record` | [Plan](../plans/packages/core/progress/progress-cli/record.md) | [Research](packages/core/progress/progress-cli/record.md) |
| [`packages/core/src/progress/progress-cli.ts`](../packages/core/src/progress/progress-cli.ts) | `pdd-kit tool progress ref` | [Plan](../plans/packages/core/progress/progress-cli/ref.md) | [Research](packages/core/progress/progress-cli/ref.md) |
| [`packages/core/src/progress/progress-cli.ts`](../packages/core/src/progress/progress-cli.ts) | `pdd-kit tool progress show` | [Plan](../plans/packages/core/progress/progress-cli/show.md) | [Research](packages/core/progress/progress-cli/show.md) |
| [`packages/core/src/progress/progress-cli.ts`](../packages/core/src/progress/progress-cli.ts) | `pdd-kit tool progress watch` | [Plan](../plans/packages/core/progress/progress-cli/watch.md) | [Research](packages/core/progress/progress-cli/watch.md) |
| [`packages/core/src/progress/progress-record.ts`](../packages/core/src/progress/progress-record.ts) | `applyClaim` | [Plan](../plans/packages/core/progress/progress-record/apply-claim.md) | [Research](packages/core/progress/progress-record/apply-claim.md) |
| [`packages/core/src/progress/progress-record.ts`](../packages/core/src/progress/progress-record.ts) | `parseRecord` | [Plan](../plans/packages/core/progress/progress-record/parse-record.md) | [Research](packages/core/progress/progress-record/parse-record.md) |
| [`packages/core/src/progress/progress-record.ts`](../packages/core/src/progress/progress-record.ts) | `progressRoot` | [Plan](../plans/packages/core/progress/progress-record/progress-root.md) | [Research](packages/core/progress/progress-record/progress-root.md) |
| [`packages/core/src/progress/progress-record.ts`](../packages/core/src/progress/progress-record.ts) | `readProgress` | [Plan](../plans/packages/core/progress/progress-record/read-progress.md) | [Research](packages/core/progress/progress-record/read-progress.md) |
| [`packages/core/src/progress/render.ts`](../packages/core/src/progress/render.ts) | `progressBar` | [Plan](../plans/packages/core/progress/render/progress-bar.md) | [Research](packages/core/progress/render/progress-bar.md) |
| [`packages/core/src/progress/render.ts`](../packages/core/src/progress/render.ts) | `progressChecklist` | [Plan](../plans/packages/core/progress/render/progress-checklist.md) | [Research](packages/core/progress/render/progress-checklist.md) |
| [`packages/core/src/progress/render.ts`](../packages/core/src/progress/render.ts) | `progressGroups` | [Plan](../plans/packages/core/progress/render/progress-groups.md) | [Research](packages/core/progress/render/progress-groups.md) |
| [`packages/core/src/progress/render.ts`](../packages/core/src/progress/render.ts) | `progressLine` | [Plan](../plans/packages/core/progress/render/progress-line.md) | [Research](packages/core/progress/render/progress-line.md) |
| [`packages/core/src/progress/render.ts`](../packages/core/src/progress/render.ts) | `progressPercent` | [Plan](../plans/packages/core/progress/render/progress-percent.md) | [Research](packages/core/progress/render/progress-percent.md) |
| [`packages/core/src/progress/render.ts`](../packages/core/src/progress/render.ts) | `progressStrip` | [Plan](../plans/packages/core/progress/render/progress-strip.md) | [Research](packages/core/progress/render/progress-strip.md) |
| [`packages/core/src/progress/render.ts`](../packages/core/src/progress/render.ts) | `progressTitle` | [Plan](../plans/packages/core/progress/render/progress-title.md) | [Research](packages/core/progress/render/progress-title.md) |
| [`packages/core/src/progress/review-message.ts`](../packages/core/src/progress/review-message.ts) | `reviewMessage` | [Plan](../plans/packages/core/progress/review-message/review-message.md) | [Research](packages/core/progress/review-message/review-message.md) |
| [`packages/core/src/progress/view.ts`](../packages/core/src/progress/view.ts) | `backendTitles` | [Plan](../plans/packages/core/progress/view/backend-titles.md) | [Research](packages/core/progress/view/backend-titles.md) |
| [`packages/core/src/progress/view.ts`](../packages/core/src/progress/view.ts) | `graphPanelRows` | [Plan](../plans/packages/core/progress/view/graph-panel-rows.md) | [Research](packages/core/progress/view/graph-panel-rows.md) |
| [`packages/core/src/progress/view.ts`](../packages/core/src/progress/view.ts) | `panelChecklist` | [Plan](../plans/packages/core/progress/view/panel-checklist.md) | [Research](packages/core/progress/view/panel-checklist.md) |
| [`packages/core/src/progress/view.ts`](../packages/core/src/progress/view.ts) | `panelRows` | [Plan](../plans/packages/core/progress/view/panel-rows.md) | [Research](packages/core/progress/view/panel-rows.md) |
| [`packages/core/src/progress/view.ts`](../packages/core/src/progress/view.ts) | `previewRows` | [Plan](../plans/packages/core/progress/view/preview-rows.md) | [Research](packages/core/progress/view/preview-rows.md) |
| [`packages/core/src/progress/view.ts`](../packages/core/src/progress/view.ts) | `progressDisplay` | [Plan](../plans/packages/core/progress/view/progress-display.md) | [Research](packages/core/progress/view/progress-display.md) |
| [`packages/core/src/progress/view.ts`](../packages/core/src/progress/view.ts) | `progressPanel` | [Plan](../plans/packages/core/progress/view/progress-panel.md) | [Research](packages/core/progress/view/progress-panel.md) |
| [`packages/core/src/progress/view.ts`](../packages/core/src/progress/view.ts) | `progressView` | [Plan](../plans/packages/core/progress/view/progress-view.md) | [Research](packages/core/progress/view/progress-view.md) |
| [`packages/core/src/progress/view.ts`](../packages/core/src/progress/view.ts) | `progressViewAt` | [Plan](../plans/packages/core/progress/view/progress-view-at.md) | [Research](packages/core/progress/view/progress-view-at.md) |
| [`packages/core/src/progress/view.ts`](../packages/core/src/progress/view.ts) | `watchProgress` | [Plan](../plans/packages/core/progress/view/watch-progress.md) | [Research](packages/core/progress/view/watch-progress.md) |
| [`packages/core/src/session.ts`](../packages/core/src/session.ts) | `pdd-kit tool env` | [Plan](../plans/packages/core/session/env.md) | [Research](packages/core/session/env.md) |
| [`packages/core/src/session.ts`](../packages/core/src/session.ts) | `sessionEnvironment` | [Plan](../plans/packages/core/session/session-environment.md) | [Research](packages/core/session/session-environment.md) |
| [`packages/core/src/tools/ast-grep.ts`](../packages/core/src/tools/ast-grep.ts) | `ast_grep` | [Plan](../plans/packages/core/tools/ast-grep/ast-grep.md) | [Research](packages/core/tools/ast-grep/ast-grep.md) |
| [`packages/core/src/tools/ast-grep.ts`](../packages/core/src/tools/ast-grep.ts) | `astGrepSummary` | [Plan](../plans/packages/core/tools/ast-grep/ast-grep-summary.md) | [Research](packages/core/tools/ast-grep/ast-grep-summary.md) |
| [`packages/core/src/tools/ast-grep.ts`](../packages/core/src/tools/ast-grep.ts) | `ToolError` | [Plan](../plans/packages/core/tools/ast-grep/tool-error.md) | [Research](packages/core/tools/ast-grep/tool-error.md) |
| [`packages/core/src/update-check.ts`](../packages/core/src/update-check.ts) | `updateNotice` | [Plan](../plans/packages/core/update-check/update-notice.md) | [Research](packages/core/update-check/update-notice.md) |
| [`packages/core/src/update.ts`](../packages/core/src/update.ts) | `pdd-kit update` | [Plan](../plans/packages/core/update/update.md) | [Research](packages/core/update/update.md) |
| [`packages/core/src/workflows/lib/processes.ts`](../packages/core/src/workflows/lib/processes.ts) | `runProcess` | [Plan](../plans/packages/core/workflows/lib/processes/run-process.md) | [Research](packages/core/workflows/lib/processes/run-process.md) |
| [`packages/natives/src/ast.rs`](../packages/natives/src/ast.rs) | `astGrep` | [Plan](../plans/packages/natives/ast/ast-grep.md) | [Research](packages/natives/ast/ast-grep.md) |
| [`packages/natives/binding.mjs`](../packages/natives/binding.mjs) | `bindingLoads` | [Plan](../plans/packages/natives/binding/binding-loads.md) | [Research](packages/natives/binding/binding-loads.md) |
| [`packages/natives/binding.mjs`](../packages/natives/binding.mjs) | `buildNative` | [Plan](../plans/packages/natives/binding/build-native.md) | [Research](packages/natives/binding/build-native.md) |
| [`packages/natives/binding.mjs`](../packages/natives/binding.mjs) | `codesStatus` | [Plan](../plans/packages/natives/binding/codes-status.md) | [Research](packages/natives/binding/codes-status.md) |
| [`packages/natives/binding.mjs`](../packages/natives/binding.mjs) | `ensureNativeModule` | [Plan](../plans/packages/natives/binding/ensure-native-module.md) | [Research](packages/natives/binding/ensure-native-module.md) |
| [`packages/natives/binding.mjs`](../packages/natives/binding.mjs) | `hasCrateSources` | [Plan](../plans/packages/natives/binding/has-crate-sources.md) | [Research](packages/natives/binding/has-crate-sources.md) |
| [`packages/natives/binding.mjs`](../packages/natives/binding.mjs) | `loadErrorCodes` | [Plan](../plans/packages/natives/binding/load-error-codes.md) | [Research](packages/natives/binding/load-error-codes.md) |
| [`packages/natives/binding.mjs`](../packages/natives/binding.mjs) | `loadNativeBinding` | [Plan](../plans/packages/natives/binding/load-native-binding.md) | [Research](packages/natives/binding/load-native-binding.md) |
| [`packages/natives/binding.mjs`](../packages/natives/binding.mjs) | `missingModuleMessage` | [Plan](../plans/packages/natives/binding/missing-module-message.md) | [Research](packages/natives/binding/missing-module-message.md) |
| [`packages/natives/binding.mjs`](../packages/natives/binding.mjs) | `nativeModuleProblem` | [Plan](../plans/packages/natives/binding/native-module-problem.md) | [Research](packages/natives/binding/native-module-problem.md) |
| [`packages/natives/binding.mjs`](../packages/natives/binding.mjs) | `platformName` | [Plan](../plans/packages/natives/binding/platform-name.md) | [Research](packages/natives/binding/platform-name.md) |
| [`packages/natives/binding.mjs`](../packages/natives/binding.mjs) | `skipNativeBuild` | [Plan](../plans/packages/natives/binding/skip-native-build.md) | [Research](packages/natives/binding/skip-native-build.md) |
| [`packages/natives/src/contained.rs`](../packages/natives/src/contained.rs) | `containedClose` | [Plan](../plans/packages/natives/contained/contained-close.md) | [Research](packages/natives/contained/contained-close.md) |
| [`packages/natives/src/contained.rs`](../packages/natives/src/contained.rs) | `containedEdit` | [Plan](../plans/packages/natives/contained/contained-edit.md) | [Research](packages/natives/contained/contained-edit.md) |
| [`packages/natives/src/contained.rs`](../packages/natives/src/contained.rs) | `containedIdentity` | [Plan](../plans/packages/natives/contained/contained-identity.md) | [Research](packages/natives/contained/contained-identity.md) |
| [`packages/natives/src/contained.rs`](../packages/natives/src/contained.rs) | `containedKind` | [Plan](../plans/packages/natives/contained/contained-kind.md) | [Research](packages/natives/contained/contained-kind.md) |
| [`packages/natives/src/contained.rs`](../packages/natives/src/contained.rs) | `containedList` | [Plan](../plans/packages/natives/contained/contained-list.md) | [Research](packages/natives/contained/contained-list.md) |
| [`packages/natives/src/contained.rs`](../packages/natives/src/contained.rs) | `containedOpen` | [Plan](../plans/packages/natives/contained/contained-open.md) | [Research](packages/natives/contained/contained-open.md) |
| [`packages/natives/src/contained.rs`](../packages/natives/src/contained.rs) | `containedRead` | [Plan](../plans/packages/natives/contained/contained-read.md) | [Research](packages/natives/contained/contained-read.md) |
| [`packages/natives/src/contained.rs`](../packages/natives/src/contained.rs) | `containedRemove` | [Plan](../plans/packages/natives/contained/contained-remove.md) | [Research](packages/natives/contained/contained-remove.md) |
| [`packages/natives/src/contained.rs`](../packages/natives/src/contained.rs) | `containedReplace` | [Plan](../plans/packages/natives/contained/contained-replace.md) | [Research](packages/natives/contained/contained-replace.md) |
| [`packages/natives/src/contained.rs`](../packages/natives/src/contained.rs) | `containedWriteNew` | [Plan](../plans/packages/natives/contained/contained-write-new.md) | [Research](packages/natives/contained/contained-write-new.md) |
| [`packages/natives/src/install_lock.rs`](../packages/natives/src/install_lock.rs) | `installJobActive` | [Plan](../plans/packages/natives/install_lock/install-job-active.md) | [Research](packages/natives/install_lock/install-job-active.md) |
| [`packages/natives/src/install_lock.rs`](../packages/natives/src/install_lock.rs) | `installJobAssign` | [Plan](../plans/packages/natives/install_lock/install-job-assign.md) | [Research](packages/natives/install_lock/install-job-assign.md) |
| [`packages/natives/src/install_lock.rs`](../packages/natives/src/install_lock.rs) | `installJobClose` | [Plan](../plans/packages/natives/install_lock/install-job-close.md) | [Research](packages/natives/install_lock/install-job-close.md) |
| [`packages/natives/src/install_lock.rs`](../packages/natives/src/install_lock.rs) | `installJobFind` | [Plan](../plans/packages/natives/install_lock/install-job-find.md) | [Research](packages/natives/install_lock/install-job-find.md) |
| [`packages/natives/src/install_lock.rs`](../packages/natives/src/install_lock.rs) | `installJobOpen` | [Plan](../plans/packages/natives/install_lock/install-job-open.md) | [Research](packages/natives/install_lock/install-job-open.md) |
| [`packages/natives/src/install_lock.rs`](../packages/natives/src/install_lock.rs) | `installJobTerminate` | [Plan](../plans/packages/natives/install_lock/install-job-terminate.md) | [Research](packages/natives/install_lock/install-job-terminate.md) |
| [`packages/natives/src/install_lock.rs`](../packages/natives/src/install_lock.rs) | `installLockTry` | [Plan](../plans/packages/natives/install_lock/install-lock-try.md) | [Research](packages/natives/install_lock/install-lock-try.md) |
| [`packages/natives/src/install_lock.rs`](../packages/natives/src/install_lock.rs) | `installSession` | [Plan](../plans/packages/natives/install_lock/install-session.md) | [Research](packages/natives/install_lock/install-session.md) |
| [`packages/natives/src/install_lock.rs`](../packages/natives/src/install_lock.rs) | `installSessionLive` | [Plan](../plans/packages/natives/install_lock/install-session-live.md) | [Research](packages/natives/install_lock/install-session-live.md) |
| [`packages/natives/src/process_job.rs`](../packages/natives/src/process_job.rs) | `processJobActive` | [Plan](../plans/packages/natives/process_job/process-job-active.md) | [Research](packages/natives/process_job/process-job-active.md) |
| [`packages/natives/src/process_job.rs`](../packages/natives/src/process_job.rs) | `processJobClose` | [Plan](../plans/packages/natives/process_job/process-job-close.md) | [Research](packages/natives/process_job/process-job-close.md) |
| [`packages/natives/src/process_job.rs`](../packages/natives/src/process_job.rs) | `processJobEnd` | [Plan](../plans/packages/natives/process_job/process-job-end.md) | [Research](packages/natives/process_job/process-job-end.md) |
| [`packages/natives/src/process_job.rs`](../packages/natives/src/process_job.rs) | `processJobStart` | [Plan](../plans/packages/natives/process_job/process-job-start.md) | [Research](packages/natives/process_job/process-job-start.md) |
| [`packages/setup/src/agents.ts`](../packages/setup/src/agents.ts) | `OpenCode.install` | [Plan](../plans/packages/setup/agents/install-opencode.md) | [Research](packages/setup/agents/install-opencode.md) |
| [`packages/setup/src/agents.ts`](../packages/setup/src/agents.ts) | `OpenCode.uninstall` | [Plan](../plans/packages/setup/agents/open-code-uninstall.md) | [Research](packages/setup/agents/open-code-uninstall.md) |
| [`packages/setup/src/install-summary.ts`](../packages/setup/src/install-summary.ts) | `installSummary` | [Plan](../plans/packages/setup/install-summary/install-summary.md) | [Research](packages/setup/install-summary/install-summary.md) |
| [`packages/setup/src/index.ts`](../packages/setup/src/index.ts) | `pdd-kit setup` | [Plan](../plans/packages/setup/setup.md) | [Research](packages/setup/setup.md) |
| [`packages/setup/src/status-line.ts`](../packages/setup/src/status-line.ts) | `offerStatusLine` | [Plan](../plans/packages/setup/status-line/offer-status-line.md) | [Research](packages/setup/status-line/offer-status-line.md) |
| [`packages/setup/src/status-line.ts`](../packages/setup/src/status-line.ts) | `restoreStatusLine` | [Plan](../plans/packages/setup/status-line/restore-status-line.md) | [Research](packages/setup/status-line/restore-status-line.md) |
| [`packages/setup/src/uninstall.ts`](../packages/setup/src/uninstall.ts) | `pdd-kit uninstall` | [Plan](../plans/packages/setup/uninstall/uninstall.md) | [Research](packages/setup/uninstall/uninstall.md) |
| [`scripts/install.sh`](../scripts/install.sh) | `install.sh` | [Plan](../plans/scripts/install/install.md) | [Research](scripts/install/install.md) |
| [`scripts/install.cmd`](../scripts/install.cmd) | `install.cmd` | [Plan](../plans/scripts/install/install-cmd.md) | [Research](scripts/install/install-cmd.md) |
| [`scripts/install.ps1`](../scripts/install.ps1) | `install.ps1` | [Plan](../plans/scripts/install/install-powershell.md) | [Research](scripts/install/install-powershell.md) |

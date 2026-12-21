# Architecture

This page is for contributors who need to know how the parts of PDD Kit fit together. It shows what runs when a person asks their coding agent for a proof, and where each part's code lives.

## The parts and how they connect

Each arrow points from a part to a part that it starts or uses:

```mermaid
flowchart LR
  person([Person]) --> agent[Coding agent]
  agent --> integration["Integration<br/>apps/&lt;agent&gt;/"]
  integration --> skills["Skills<br/>apps/skills/core/"]
  integration --> astgrep["ast_grep tool<br/>packages/core/src/tools/"]
  integration -. "MCP, for agents without<br/>a native extension" .-> mcp["pdd-kit mcp<br/>packages/core/src/mcp/"]
  mcp --> astgrep
  astgrep --> natives["Native module<br/>packages/natives/"]
  skills --> cli["pdd-kit tool<br/>packages/core/src/backends/"]
  cli --> backends["Proof backends<br/>verus, lemmascript, pulse-c,<br/>pulse-csharp, gobra, fstar-fsharp, tla"]
  backends --> tools["Pinned proof tools<br/>~/.pdd-kit/tools/"]
  installer["The installer<br/>scripts/install.*"] --> setup["pdd-kit setup<br/>packages/setup/"]
  setup --> integration
```

The diagram shows these parts:

| Part | What it does | Code | Guide |
| --- | --- | --- | --- |
| Integration | Connects PDD Kit to one coding agent: the skills, `ast_grep`, the read-only `pldb` MCP server of programming-language papers (`https://pldb.kirancodes.me/mcp`), and the `pdd-kit` command on the agent's `PATH` | [`apps/<agent>/`](../../apps/) | [Agent integrations](agent-integrations.md) |
| Skills | The workflow text that the agent follows: plan a spec, prove the code, ship it | [`apps/skills/core/`](../../apps/skills/core/) | [Skills](skills.md) |
| `pdd-kit` command | `tool`, `mcp`, `setup`, `uninstall` and `help` | [`packages/core/bin/`](../../packages/core/bin/), [`packages/core/src/cli.ts`](../../packages/core/src/cli.ts) | [The core package](core.md) |
| `pdd-kit tool` and the proof backends | Chooses a backend for the code, installs the backend's pinned proof tool on first use, and runs its checks | [`packages/core/src/backends/`](../../packages/core/src/backends/) | [Proof backends](backends.md) |
| `ast_grep` and `pdd-kit mcp` | Structural code search in 62 grammars. Atomic, Pi, OpenCode and Amp get it as a native tool; the other agents get it from `pdd-kit mcp`, a stdio MCP server | [`packages/core/src/tools/`](../../packages/core/src/tools/), [`packages/core/src/mcp/`](../../packages/core/src/mcp/) | [`ast_grep` and `pdd-kit mcp`](ast-grep.md) |
| Native module | The Rust search engine and its grammars | [`packages/natives/`](../../packages/natives/) | [Native module](../../packages/natives/README.md) |
| The installer, setup and uninstall | Install PDD Kit, add it to each agent, and remove it | [`scripts/`](../../scripts/), [`packages/setup/`](../../packages/setup/) | [Installing and removing](installing.md) |
| Release workflow | Builds, checks and publishes each release | [`.github/workflows/release.yml`](../../.github/workflows/release.yml), [`scripts/`](../../scripts/) | [Releasing](releasing.md) |

Every integration is a thin adapter over the same core. Nothing in `packages/` is specific to one agent, except `packages/setup`, which installs each integration with the agent's own commands.

## What happens on a request

When a person asks their agent to prove code, these steps run:

1. The agent loads the `pdd-kit-manual` skill, which routes the request to a workflow skill: `pdd-plan`, `pdd-prove` or `pdd-ship`.
1. The skill runs `pdd-kit tool backend FILE…` in the agent's shell. The command chooses the proof backend for the code, and says why.
1. The skill runs that backend's checks, such as `pdd-kit tool verus report`.
1. On first use, the backend installs its proof tool at the pinned version, in `~/.pdd-kit/tools/`.
1. The skill reads the result and searches the code with `ast_grep`. For each entrypoint it writes the guarantees under `plans/` and the supporting research at the same path under `research/`. Both follow the project's modules.

For the folders of the repository, see the [repository map](project-and-development.md#repository-map).

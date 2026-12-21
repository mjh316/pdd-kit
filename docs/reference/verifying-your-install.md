# Verify your install

Check that the `pdd-kit` command works and your agent can use PDD Kit's skills and tools. You can check the integration without installing a verifier or running a proof. Your agent [sets up proof tools when needed](../getting-started/installation.md#what-happens-on-first-use).

Check the [command](#check-the-pdd-kit-command), [local code search](#check-the-ast_grep-native-module), and [agent integration](#check-your-agents-integration). Then [try the tools in your agent](#check-the-tools-in-a-session). Check a release download only if you downloaded an archive yourself.

In this reference, `PDD_KIT_DIR` is the folder that the installer used: `~/.pdd-kit/app`, or your checkout.

## Check the `pdd-kit` command

In a new terminal, run:

```bash
pdd-kit --version
```

For a release archive, the output is its version, for example `pdd-kit 0.0.1`. A source checkout of `main` reports `pdd-kit 0.0.0`. Only the release workflow sets the version in the archives.

If the shell does not find `pdd-kit`, add the folder of the command to your `PATH`. Then open a new terminal, and run `pdd-kit --version` again.

<details>
<summary>Add the command's folder to your PATH</summary>

The installer printed the line to add. If you do not have it, use the line for your shell:

| Shell | Run |
| --- | --- |
| bash | `echo 'export PATH="$HOME/.local/bin:$PATH"' >> ~/.bashrc` |
| zsh | `echo 'export PATH="$HOME/.local/bin:$PATH"' >> ~/.zshrc` |
| fish | `fish_add_path ~/.local/bin` |
| Other | `echo 'export PATH="$HOME/.local/bin:$PATH"' >> ~/.profile` |

On Windows, the installer adds `%LOCALAPPDATA%\pdd-kit\bin` to your user `PATH`. Open a new terminal. If `pdd-kit` is still not found, add the folder to your user `PATH` in **Settings** > **Environment variables**.

</details>

## Check the `ast_grep` native module

`ast_grep` searches local code by structure. For example, it can find a function call split across several lines without matching the same text in a comment. To check that the compiled search tool loads without changing your settings, run:

```bash
pdd-kit setup --dry-run
```

Setup is the step that adds PDD Kit to each agent. With `--dry-run`, it only lists what it would do for each agent. The last line of the output shows if the module loads:

```text
ast_grep: PDD Kit's native module loads.
```

If the module does not load, the output ends with the platform, the error codes and what to do. For a release on Linux, it is similar to this:

```text
ast_grep is unavailable: PDD Kit can't load its native module for linux-x64-gnu.
  Load errors: ERR_DLOPEN_FAILED; module pdd-kit-natives.linux-x64-gnu.node; platform linux-x64-gnu; PDD Kit 0.0.1
  Run PDD Kit's installer again. If the module still doesn't load, report it at https://github.com/githubnext/pdd-kit/issues with this message and the output of pdd-kit setup --dry-run, after you remove any private path or secret they show.
```

The `Load errors` line holds only error codes, the module's file name, the platform and the PDD Kit version. It never holds the loader's own text, which can name private paths.

In that case, do these steps:

1. Run the installer again. On macOS or Linux, run `curl -fsSL https://raw.githubusercontent.com/githubnext/pdd-kit/main/scripts/install.sh | bash`. On Windows, run `irm https://raw.githubusercontent.com/githubnext/pdd-kit/main/scripts/install.ps1 | iex` in PowerShell.
1. Run `pdd-kit setup --dry-run` again, and restart your agent.
1. If the module still does not load, [open an issue](https://github.com/githubnext/pdd-kit/issues). Include the output of `pdd-kit setup --dry-run`. Remove any private path or secret from it first.

A release includes the module, so you need no compiler. Only a checkout builds the module, with Rust and a C compiler, as [CONTRIBUTING.md](../../CONTRIBUTING.md#prepare-a-checkout) says.

Without the module, PDD Kit works. Your agent can still use text search and its other tools.

If the module loads and your agent still cannot use `ast_grep`, check your agent's integration. Use the table in [Check your agent's integration](#check-your-agents-integration). Then run `pdd-kit setup` to add PDD Kit to the agent again, and restart the agent.

## Check a release download

If you downloaded an archive yourself, check that it came from this repository and hasn't changed. You need the [GitHub CLI](https://cli.github.com) 2.52 or later. Use the release's attestation bundle to verify it without a GitHub sign-in.

Use the exact release tag for the download, filenames and attestation. For example, use `0.0.1` without a leading `v`.

Run the commands in one folder:

1. Download the archive for your system and `SHA256SUMS` from [GitHub Releases](https://github.com/githubnext/pdd-kit/releases). Without a sign-in, also download `pdd-kit-VERSION-provenance.sigstore.json`.

   If you're signed in, you can download the files with this command:

   ```bash
   gh release download VERSION -R githubnext/pdd-kit -p 'pdd-kit-VERSION-PLATFORM.*' -p SHA256SUMS
   ```

   Replace `VERSION` with the tag, such as `0.0.1`. If you already have the archive, put it in this folder and leave out the `-p 'pdd-kit-…'` pattern.

   Replace `PLATFORM` with your system: `linux-x64`, `linux-arm64`, `linux-x64-musl`, `linux-arm64-musl`, `darwin-arm64`, `darwin-x64`, `win32-x64` or `win32-arm64`. `darwin` is macOS. Use `arm64` for Apple silicon or other ARM processors, and `x64` for Intel and AMD processors. On Linux with musl, such as Alpine Linux, add `-musl`. The Windows archives end in `.zip`, and the others end in `.tar.gz`.

1. Check the SHA-256 of the archive. On Linux, run:

   ```bash
   sha256sum --check --ignore-missing SHA256SUMS
   ```

   On macOS, run `shasum -a 256 --check --ignore-missing SHA256SUMS`. On both systems, confirm that the output names your archive followed by `OK`. If you downloaded the bundle, check its line too.

   On Windows, run these commands in PowerShell, with `win32-arm64` in place of `win32-x64` on an ARM processor. The output is `True`:

   ```powershell
   $file = 'pdd-kit-VERSION-win32-x64.zip'
   (Get-FileHash $file -Algorithm SHA256).Hash -eq ((Select-String -Path SHA256SUMS -Pattern $file -SimpleMatch).Line -split '\s+')[0]
   ```

1. Verify the archive's build provenance. The attestation must identify this repository's release workflow at the exact tag. On Windows, replace `.tar.gz` with `.zip`. Without a sign-in, append `--bundle pdd-kit-VERSION-provenance.sigstore.json` to this command:

   ```bash
   gh attestation verify pdd-kit-VERSION-PLATFORM.tar.gz --repo githubnext/pdd-kit --cert-identity https://github.com/githubnext/pdd-kit/.github/workflows/release.yml@refs/tags/VERSION
   ```

   For `0.0.1`, the identity ends in `@refs/tags/0.0.1`. Check that `gh` reports `Verification succeeded!`.

If a check fails, do not use the archive. On macOS or Linux, a failed SHA-256 check prints `FAILED` after the archive name. In PowerShell, the output is `False`. Download the archive again from the [releases page](https://github.com/githubnext/pdd-kit/releases), and repeat the checks.

## Check your agent's integration

Use the command for each agent the installer set up. The following table shows the commands and what their output contains. An MCP server is a program that gives an agent more tools. The `pdd-kit` server serves `ast_grep`, and the `pldb` server searches research papers:

| Agent | Run | The output shows |
| --- | --- | --- |
| Atomic | `atomic list` | `PDD_KIT_DIR/apps/atomic-extension` |
| Pi | `pi list` | `PDD_KIT_DIR/apps/pi-extension` |
| Claude Code | `claude plugin details pdd-kit@pdd-kit` (the `pdd-kit` plugin from the `pdd-kit` marketplace) | The PDD Kit skills and two MCP servers: `pdd-kit` and `pldb` |
| Codex | `codex mcp list` | `pdd-kit`, with the full path of the installed `pdd-kit` command and the argument `mcp`, and `pldb`, with `https://pldb.kirancodes.me/mcp` |
| Copilot CLI | `copilot plugin list` | `pdd-kit@pdd-kit`, enabled |
| Droid | `droid plugin list` | The plugin, `Enabled` |
| Gemini CLI | `gemini extensions list` | `pdd-kit`, with the `pdd-kit` and `pldb` MCP servers and the PDD Kit skills |
| Kiro CLI | `ls ~/.kiro/powers/installed/pdd-kit` | The installed power |
| OpenCode | Open `~/.config/opencode/opencode.json` and `~/.config/opencode/tui.json` | The `file://` URL of `PDD_KIT_DIR/apps/opencode-plugin` in the `plugin` list of each |
| Amp | `amp plugins list` | `pdd-kit`, with the tool `ast_grep`. Amp lists plugins only when you are signed in. |

The PDD Kit skills are `pdd-kit-manual`, `pdd-setup`, `pdd-plan`, `pdd-prove` and `pdd-ship`, plus one skill for each proof backend. For more checks in an agent, open its section.

<details>
<summary>Atomic and Pi</summary>

1. Start `atomic`, or `pi`, in a project.
1. Run `!pdd-kit help`. The `!` prefix runs a shell command in the session. The command prints its usage.
1. Type `/skill:pdd-`. The list of suggestions shows the PDD Kit skills.
1. Run `/mcp`. The list includes `pldb`.

</details>

<details>
<summary>Claude Code</summary>

In your project folder, run:

```bash
claude mcp list
```

The output shows `plugin:pdd-kit:pldb` and `plugin:pdd-kit:pdd-kit` as `✔ Connected`. In a folder that is new to Claude Code, first run `claude` there once. When Claude Code asks whether you trust the folder, accept.

</details>

<details>
<summary>Copilot CLI</summary>

1. Run `copilot skill list`. The PDD Kit skills show under **Plugin skills**.
1. Run `copilot mcp list`. `pdd-kit` and `pldb` show under **Plugin servers**.

</details>

<details>
<summary>Droid</summary>

In your project folder, run `droid mcp list`. The output shows `pldb` and `pdd-kit` as `connected`.

</details>

<details>
<summary>The status line in Claude Code, Copilot CLI and Droid</summary>

If you agreed to [PDD Kit's status line](../getting-started/installation.md#show-verification-progress-in-the-status-line), the agent's settings file holds it. For Claude Code, run:

```bash
grep -A 3 '"statusLine"' ~/.claude/settings.json
```

The output shows `"type": "command"` and a command that ends with `tool progress status-line claude`. For Copilot CLI, the file is `~/.copilot/settings.json`, and for Droid, `~/.factory/settings.json`.

To see the line that the agent shows, run the command in a project where a verification runs:

```bash
pdd-kit tool progress status-line claude < /dev/null
```

The output is one line, such as `⊢ PDD refunds ▓▓▓▓░░░░░░░░ 31% · Reviewers are checking the contracts (try 2 of 5) · Next: write the plan`. Above it is the output of the status line that you had before setup, if any. Claude Code and Droid run the status line only in a folder that you trust.

</details>

<details>
<summary>Gemini CLI</summary>

In your project, run `gemini mcp list`. `pdd-kit` and `pldb` show as connected. Gemini CLI starts extension servers only in a folder that you trust.

</details>

<details>
<summary>Kiro CLI</summary>

Start `kiro-cli chat` and run `/powers`. The list shows `pdd-kit`.

</details>

<details>
<summary>OpenCode</summary>

1. Start OpenCode in your project.
1. Ask for a structural search, for example: "Use ast_grep to list every function in src/."

With OpenCode 2, you can also list the skills without a model. This command starts the OpenCode background service if it is not running:

```bash
opencode api GET /api/skill
```

After the service loads the plugin, the list includes `pdd-kit-manual`, `pdd-plan` and the other PDD Kit skills. If the first call returns an empty list, run the command again some seconds later. If you started the service only for this check, stop it with `opencode service stop`.

</details>

## Check the tools in a session

Open your project in your agent. Try these requests:

1. **A structural search.** For example: "Use ast_grep to list every function in src/." The answer lists the functions, with their files and line numbers. With Kiro CLI, give the full path of the folder, because Kiro starts the tool in its own folder. If the agent reports that the native module is missing, see [Check the `ast_grep` native module](#check-the-ast_grep-native-module).
1. **An explanation.** Ask: "Use PDD Kit to explain what you could verify in this project. Explain only. Don't install tools, change files, or run a proof." Look for a description of what a verifier could check and what would still need tests.

To try a verification task that can install tools and change project files, ask: "Verify my codebase." Your agent uses the `pdd-kit-manual` skill to choose between planning and working directly on one small function.

<details>
<summary>What happens after you ask for a proof</summary>

For a task that needs a plan, here's what to expect:

1. **Plan.** Your agent shows how the system works and illustrates any open choices with one example. Both `plans/__plan__.md` and `research/__research__.md` follow your code's modules. The first leads to each entrypoint's plan and the second to its evidence.
1. **Approve.** Review the guarantees and decisions. When the plan starts with `Status: ready to prove`, tell the agent to prove it.
1. **Prove.** Your agent runs the verifier against the approved spec. If a check fails, it fixes the code or proof. If the spec itself is wrong, it asks you to review a revised plan.
1. **Report.** The agent reports each claim as proven, tested or trusted. A claim is proven only when the proof tool ran and passed.

For one small, pure function, PDD Kit does the same work inline, without a plan. For more, see [Demos](../getting-started/demos.md).

Before your first proof, note these points:

- **Proof tools.** Your agent uses the `pdd-setup` skill to install missing proof tools. Downloads need network access.
- **Languages.** Verus checks Rust, LemmaScript checks TypeScript, Pulse checks C and C#, Gobra checks Go, F\* checks F# through a rewrite it extracts back to F#, and Lean checks native Lean code. For protocols and state machines, a TLA+ check covers a model, not the implementation itself.
- **Confirm intent.** Your agent walks you through the behavior and links to the plan. Confirming the behavior doesn't start a proof. To start one, say “Prove the plan.”

These words appear in the report:

| Word | Meaning |
| --- | --- |
| Spec | What the code must do, written as contracts or a model. The plan quotes the spec and links to its source. |
| Claim | One statement in the report about your code. |
| Proven | The proof tool checked the claim for every input that the spec covers. |
| Tested | Tests check the claim, but it is not proven. |
| Trusted | PDD Kit assumes the claim without a proof, and gives the reason. |

</details>

## Next steps

If a check fails, see [Troubleshooting](../getting-started/troubleshooting.md), or the guide for your agent.

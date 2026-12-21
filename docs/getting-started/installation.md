# Install PDD Kit

Install PDD Kit once for your user account, then ask your coding agent to verify code in any project. You don't need to install a verifier in advance.

## What you install

Here's what a default install from GitHub Releases adds:

| Where | What changes |
| --- | --- |
| Your home folder | `~/.pdd-kit/app` holds PDD Kit, including the skills, agent integrations, and local code search tool. |
| Your command path | The installer puts the `pdd-kit` command in `~/.local/bin` on macOS and Linux or `%LOCALAPPDATA%\pdd-kit\bin` on Windows. Your agent uses it to check plans and manage proof tools. |
| Your agent settings | By default, `pdd-kit setup` adds a [plugin, extension, package, or power](#what-setup-does-for-each-agent) to each supported agent it finds. You can [choose the agents or skip setup](#choose-options). |

The integration gives your agent **skills** (written instructions for planning, proving, and checking changes) and two ways to search:

- **Local code search** (`ast_grep`) finds code by structure. For example, your agent can find calls to a shipping function and check which total each caller passes.
- **Paper search** (`pldb`) connects to a remote catalog of research papers so your agent can look up published proof techniques.

### What happens on first use

**On your machine**, proof tools install separately from PDD Kit. Your agent checks for the required version and downloads it if missing. Downloads need network access and the system `curl`, not a GitHub sign-in. PDD Kit checks each archive against its pinned SHA-256 before unpacking it. By default, projects share downloaded tools in `~/.pdd-kit/tools`. Native Lean uses Elan's toolchain folder. See [where proof tools install](../../packages/core/docs/proof-backends.md#where-the-proof-tools-install).

**In your project**, a verification request can add `plans/` and `research/` pages, contracts on your code, tests, proofs, and build or continuous integration checks. Installing PDD Kit alone doesn't add those files.

To review a proposed plan without changing source code or installing proof tools, ask for **plan only**. See [what to expect from a verification request](demos.md#what-you-see).

## Before you begin

You need the following:

- macOS, Linux, or Windows on an x64 or arm64 processor. The release archives include the native module, so you need no compiler.
- [Node.js](https://nodejs.org) with built-in TypeScript support and `npm` on your `PATH`. Use a current LTS release. PDD Kit runs its own Node.js process. Your coding agent may have additional requirements.
- One or more supported agents: Atomic, Pi, Claude Code, Codex, Copilot CLI, Droid, Gemini CLI, Kiro CLI, OpenCode or Amp.
- To prove Go code, put Go 1.24 or later on your `PATH`. PDD Kit installs Gobra, its Java runtime and Z3. On Linux, Gobra's Z3 solver needs glibc 2.38 or later.
- To prove F# code: PDD Kit installs F\* with its Z3, and the .NET SDK it builds the extracted F# with, on Linux with glibc and on macOS, on x64 and arm64. Your F# project builds the extracted project with its own .NET 10 SDK.
- To prove Rust code on Linux: glibc 2.38 or later, for example Ubuntu 24.04 or later, or Debian 13 or later. This is a requirement of Verus, the Rust proof tool. Its Z3 solver does not run on Ubuntu 22.04 or Debian 12.
- On Linux with musl, the C library of Alpine Linux, PDD Kit runs, and so do the TLA+ tools and `lsc`, LemmaScript's translator. The proof tools for Rust, Go, C, C# and F# have no builds for musl. Neither does Lean, which proves TypeScript. Their installs stop before they download anything, and name the platforms that each tool supports.
- You don't need a GitHub account to install PDD Kit. If you have [GitHub CLI](https://cli.github.com) 2.52 or later, the installer uses it to verify the release's signed build record without signing in.

## Run the installer

On macOS or Linux, run:

```bash
curl -fsSL https://raw.githubusercontent.com/githubnext/pdd-kit/main/scripts/install.sh | bash
```

On Windows, run this command in PowerShell. You do not need administrator rights:

```powershell
irm https://raw.githubusercontent.com/githubnext/pdd-kit/main/scripts/install.ps1 | iex
```

By default, setup adds PDD Kit to each supported agent that it finds. To choose agents, see [Choose options](#choose-options).

The installer names the agents it set up and tells you how to start. For example, if you use Atomic and Claude Code, the output ends like this:

```text
PDD Kit 0.0.5 installed for Atomic and Claude Code.

In your project folder, start a new Atomic session or restart Claude Code.
Then ask your agent: “Verify my codebase.”
```

If your agent isn't listed, make sure its command is on your `PATH`, then run `pdd-kit setup`. To see what the installer checked, use `--verbose` (`-Verbose` on Windows). Warnings and failures appear even without that option. For checks you can run yourself, see [Verify your install](../reference/verifying-your-install.md). For example proofs, see [Demos](demos.md).

### Optional GitHub token

A normal install follows the public latest-release link. An exact version skips release lookup. Neither needs a token.

The installer uses the GitHub API to list prereleases or if the latest-release link is unavailable. If you hit an API rate limit, you can set `GH_TOKEN` or `GITHUB_TOKEN` in the installer's environment. `GH_TOKEN` takes precedence, as in the [GitHub CLI](https://cli.github.com/manual/gh_help_environment). No write access is needed. Keep the token out of command arguments and URLs.

Only metadata requests to `api.github.com` receive the token. If the request fails, the installer retries without it. Downloads and setup don't receive the token.

### Choose options

By default, the installer downloads the latest stable release from [GitHub Releases](https://github.com/githubnext/pdd-kit/releases). If there's no stable release, it installs the newest prerelease. To choose a release or change how it installs, use these options:

| macOS and Linux | Windows | What it does |
| --- | --- | --- |
| `--version TAG` | `-Version TAG` | Installs the exact tag as it appears on GitHub. For example, use `0.0.1` without a leading `v`. |
| `--prerelease` | `-Prerelease` | Installs the newest release, even if it's a prerelease. Don't combine it with `--version` or `-Version`. |
| `--minimal` | `-Minimal` | Installs PDD Kit, but adds it to no agent. Run `pdd-kit setup` later. Do not use it with `--agents`. |
| `--agents LIST` | `-Agents LIST` | Adds PDD Kit only to the agents in `LIST`: one name, or names separated by commas. The names are `atomic`, `pi`, `claude`, `codex`, `copilot`, `droid`, `gemini`, `kiro`, `opencode`, `amp`. |
| `--dry-run` | `-DryRun` | Prints what the installer would change, and changes nothing. To preview the changes of setup after an install, run `pdd-kit setup --dry-run`. |
| `--verbose` | `-Verbose` | Shows installation paths, commands, npm output and checks for each agent. |
| `-h`, `--help` | Not applicable | Prints the usage. |

To preview an install of `0.0.1` for Claude Code and Codex on macOS or Linux, put the options after `bash -s --`:

```bash
curl -fsSL https://raw.githubusercontent.com/githubnext/pdd-kit/main/scripts/install.sh |
  bash -s -- --version 0.0.1 --agents claude,codex --dry-run
```

On Windows, run the installer as a script block, with the options after it:

```powershell
$url = 'https://raw.githubusercontent.com/githubnext/pdd-kit/main/scripts/install.ps1'
& ([scriptblock]::Create((irm $url))) -Version 0.0.1 -Agents claude,codex -DryRun
```

To install, remove `--dry-run` or `-DryRun`. Run `pdd-kit --version` to confirm the version.

### Install from a checkout

Running the installer from a checkout uses the source files in place instead of downloading a release. A checkout of `main` reports `pdd-kit 0.0.0`. To install it, run:

```bash
git clone https://github.com/githubnext/pdd-kit.git
cd pdd-kit
./scripts/install.sh
```

On Windows, run `scripts\install.cmd` in the checkout. The installer never updates a checkout. To update, run `git pull`, then the installer again. It installs the dependencies and builds the native module when needed. That build needs Rust and a C compiler, as [Contributing](../../CONTRIBUTING.md#prepare-a-checkout) says. To work on PDD Kit itself, see [Contributing](../../CONTRIBUTING.md).

### What the installer changes

For an install from GitHub Releases, the installer takes these steps:

1. It uses the exact tag you name or selects a release as described in [Choose options](#choose-options). If it selects a prerelease, it tells you.
1. It downloads `SHA256SUMS` and the build for your machine, and checks the SHA-256 of the build. The build is the one for the processor that your Node.js runs on, because the native module loads into Node.js.
1. When possible, it checks the release's attestation bundle against `SHA256SUMS` and verifies the archive with `gh attestation verify`. Older releases without a bundle can use a signed-in GitHub CLI. A failed check stops the install. If verification is unavailable, the installer warns you and links to [manual verification](../reference/verifying-your-install.md#check-a-release-download).
1. It unpacks the build next to `~/.pdd-kit/app`, installs the dependencies and checks that the native module loads and the CLI starts. The build includes this compiled part of PDD Kit, which `ast_grep` needs.
1. It records each file that it installs. A later update or uninstall removes only those files.
1. It replaces `~/.pdd-kit/app`. If an earlier step fails, your earlier install stays.
1. It writes the `pdd-kit` command to `~/.local/bin`. On Windows, it uses `%LOCALAPPDATA%\pdd-kit\bin` and adds it to your user `PATH`.
1. It runs `pdd-kit setup`, unless you used `--minimal`.

If `~/.local/bin` is not on your `PATH`, the installer prints the line to add to your shell's startup file.

<details>
<summary>When the installer stops</summary>

The installer stops, and installs nothing, in these cases:

- `~/.pdd-kit/app` or the `pdd-kit` command exists, and the installer did not create it. The installer tells you what to move.
- `~/.pdd-kit` is a link, not a folder.
- A download fails, or a build does not match its SHA-256 or its provenance.
- No release is built for your machine, such as FreeBSD, or the release has no build for your machine. The installer names the machines that have a build. To build PDD Kit from source, see [Contributing](../../CONTRIBUTING.md).
- The native module of the release does not load on your machine. The installer shows the load error. See [Troubleshooting](troubleshooting.md).

</details>

## What setup does for each agent

Setup finds each agent's command in an absolute `PATH` folder. Then it installs PDD Kit with the agent's own commands.

In the following table, `PDD_KIT_DIR` is `~/.pdd-kit/app`, or your checkout. A marketplace is a list of plugins that an agent can install, and a power is the Kiro CLI name for a plugin:

| Agent | What setup does | To load PDD Kit | Guide |
| --- | --- | --- | --- |
| **Atomic** | Runs `atomic install PDD_KIT_DIR/apps/atomic-extension`. | Start a new Atomic session. | [README](../../apps/atomic-extension/README.md) |
| **Pi** | Runs `pi install PDD_KIT_DIR/apps/pi-extension`. | Start a new Pi session. | [README](../../apps/pi-extension/README.md) |
| **Claude Code** | Adds `PDD_KIT_DIR` as the `pdd-kit` plugin marketplace. Installs the `pdd-kit` plugin for your user. If you agree, adds [PDD Kit's status line](#show-verification-progress-in-the-status-line). | Restart Claude Code. | [README](../../apps/claude-code-plugin/README.md) |
| **Codex** | Adds the `pdd-kit` marketplace and plugin. Adds the `pdd-kit` MCP server, which serves `ast_grep`. | Restart Codex. | [README](../../apps/codex/README.md) |
| **Copilot CLI** | Adds the `pdd-kit` marketplace and installs the `pdd-kit` plugin. If you agree, adds [PDD Kit's status line](#show-verification-progress-in-the-status-line). | Restart Copilot CLI. | [README](../../apps/copilot/README.md) |
| **Droid** | Adds `PDD_KIT_DIR` as a marketplace. Installs the `pdd-kit` plugin for your user. If you agree, adds [PDD Kit's status line](#show-verification-progress-in-the-status-line). | Restart Droid. | [README](../../apps/droid-plugin/README.md) |
| **Gemini CLI** | Links the extension with `gemini extensions link --consent`. | Restart Gemini CLI. | [README](../../apps/gemini/README.md) |
| **Kiro CLI** | On macOS and Linux, installs the power with `kiro-cli powers install`. On Windows, setup skips Kiro CLI. | Start a new Kiro CLI chat. | [README](../../apps/kiro-cli/README.md) |
| **OpenCode** | Adds the plugin's `file://` URL to the `plugin` list in `~/.config/opencode/opencode.json`, and in `~/.config/opencode/tui.json`. | Restart OpenCode. | [README](../../apps/opencode-plugin/README.md) |
| **Amp** | Links the plugin into `~/.config/amp/plugins/pdd-kit`. Adds the `pldb` MCP server, unless Amp already has a server with that name. | Run **thread: reload configuration**, or restart Amp. | [README](../../apps/amp-plugin/README.md) |

<details>
<summary>Notes for each agent</summary>

- **All agents.** Setup never replaces a `pdd-kit` plugin, extension, power or server from another source. It tells you how to remove it.
- **Codex.** Codex starts plugin servers in the plugin's cache folder. So setup adds `pdd-kit` as a Codex server, which searches the folder where you run Codex. Setup gives the server the full path of the installed command. On macOS and Linux, the command is:

  ```bash
  codex mcp add pdd-kit -- "$HOME/.local/bin/pdd-kit" mcp
  ```

- **Droid.** Droid names a local marketplace after its folder. So the plugin is `pdd-kit@app` for `~/.pdd-kit/app`, and takes the folder name for a checkout. Setup updates the plugin copy on each run.
- **Gemini CLI.** The linked extension reads its folder in `PDD_KIT_DIR`. An update reaches Gemini CLI at the next session.
- **Kiro CLI.** Setup installs the power again on each run. Kiro starts the power's servers in its own folder, so give `ast_grep` absolute paths.
- **OpenCode.** Setup keeps the other entries in `opencode.json` and `tui.json`. OpenCode 1 loads the part of the plugin that shows verification progress only from the list in `tui.json`; OpenCode 2 needs only `opencode.json`. OpenCode 2 copies the list in `tui.json` to `~/.config/opencode/cli.json`, under `plugins`, and uninstall removes the URL from there too. If your settings are in `opencode.jsonc`, setup does not edit them. Its row gives the URL to add. If your terminal settings are in `tui.jsonc`, setup does not edit them either, and prints the URL to add.
- **Amp.** On Windows, the link is a directory junction.
- **OpenCode and Amp.** Their settings are in `~/.config`, or in `$XDG_CONFIG_HOME` if you set it.

</details>

### Show verification progress in the status line

Claude Code, Copilot CLI and Droid can run a command for their status line, the line under the prompt. Setup offers to set that command to PDD Kit's, which shows where verification stands in the project, such as `⊢ PDD refunds ▓▓▓▓░░░░░░░░ 31% · Reviewers are checking the contracts (try 2 of 5) · Next: write the plan`. In a project with no verification run, the line is empty in Claude Code and Copilot CLI. Droid shows `⊢ PDD · No verification in progress`, since it treats an empty line as an error.

Setup asks first, because the status line is in your own settings. In a terminal, it asks once for each agent. It changes only the `statusLine` setting in the agent's settings file, and keeps your other settings and the file's layout:

| Agent | Settings file | What setup sets |
| --- | --- | --- |
| **Claude Code** | `~/.claude/settings.json`, or `settings.json` in `$CLAUDE_CONFIG_DIR` | A command status line that runs every 5 seconds, with `padding` 0. |
| **Copilot CLI** | `~/.copilot/settings.json`, or `settings.json` in `$COPILOT_HOME` | A command status line that runs every 5 seconds. |
| **Droid** | `~/.factory/settings.json` | A command status line with `padding` 0. Droid runs it again after each model response. |

The command is `pdd-kit tool progress status-line AGENT`, with the full path of the `pdd-kit` command. On Windows, Claude Code runs it with Git Bash, or with PowerShell when Git Bash is missing, and the two read quotes differently. So for Claude Code on Windows, setup writes the path without quotes, from `~` and with forward slashes, which both read: `~/AppData/Local/pdd-kit/bin/pdd-kit.cmd tool progress status-line claude`. If the `pdd-kit` command is in a folder that no such path can name, such as one with a space outside your home folder, setup changes nothing and says why.

- **If you say no**, setup changes nothing, and does not ask again in a later run. To add the status line later, run `pdd-kit setup --status-line yes`.
- **If you already have a status line**, it keeps showing, above PDD Kit's line. Setup saves its command in `~/.pdd-kit/statusline/AGENT.json`, such as `claude.json`, and PDD Kit's command runs it first. Only you can read that file, since a command can hold a key or a password. Setup never prints the command. Setup keeps its other settings, such as `padding`. On Windows, setup keeps your status line and adds nothing, because PDD Kit cannot run your command beside its own there.
- **If the settings file is not a JSON object**, or your status line is not a command, setup changes nothing and tells you why.
- **Missing link target.** Setup never replaces a settings link whose target is missing. If you request a change, setup reports the missing target. OpenCode checks `opencode.json` and `tui.json` during setup. Uninstall also checks `cli.json` before it removes the plugin.
- **Copilot CLI on Windows.** If the `pdd-kit` path contains `%`, setup leaves the status line unchanged. Windows expands `%NAME%` even inside double quotes.
- **One profile per agent.** To move the status line to another profile, run `pdd-kit uninstall` first.
- **New command path.** Setup updates its own unchanged status line without asking again. It keeps your original setting for uninstall. If a saved command no longer matches the record, setup leaves the status line unchanged.
- **Automatic installation.** Without a terminal, the installer can update an existing PDD Kit status line but cannot add one.
- **Uninstall puts back the `statusLine` setting that was there**, or removes the setting if there was none. It changes no other setting. If you changed the status line since setup set it, uninstall keeps your setting and names it. If setup made the settings file and nothing else went in it, uninstall removes the file. Setup keeps no copy of the file, which can hold keys and other secrets: it records the setting that was there, the one it wrote, and a SHA-256 hash of the file it wrote, in `~/.pdd-kit/setup.json`, which only you can read. Uninstall changes only the settings file it listed: if setup's record or the file changes while uninstall asks, uninstall keeps it as it is and says so.

Setup takes these options for the status line:

| Option | What it does |
| --- | --- |
| `--status-line yes` | Adds PDD Kit's status line without asking. |
| `--status-line no` | Skips both installation and updates of the status line without asking. |
| `--dry-run` | Prints the edit to each settings file, and changes nothing. |

## Run setup again

Setup updates what it added before. Run `pdd-kit setup` again in these cases:

- You installed another agent.
- Setup stopped partway, for example because you closed the terminal. The next run finishes what it started.
- You want to add or update PDD Kit in some agents only. Run `pdd-kit setup --agents claude,codex`. Setup then changes only those agents, and leaves the others as they are.
- You want PDD Kit's status line in Claude Code, Copilot CLI or Droid. Run `pdd-kit setup` in a terminal, or `pdd-kit setup --status-line yes`.

To see what setup would change, run `pdd-kit setup --dry-run`.

## Update

To update to the latest stable release, run:

```bash
pdd-kit update
```

`pdd-kit update` asks GitHub for the latest stable release. If your version is as new or newer, it says so and changes nothing. It never installs a prerelease or downgrades your copy. `PDD_KIT_OFFLINE=1` stops the command before it contacts GitHub. `PDD_KIT_NO_UPDATE_CHECK=1` doesn't block a manual update.

For a newer release, the installer that came with your copy checks the download's SHA-256 and, when possible, its [build provenance](../reference/verifying-your-install.md#check-a-release-download). If it can't check provenance, it warns you. A failed check stops the update.

The update leaves your projects and their progress records alone. After replacing your copy, the installer repeats your last setup and tells you which agents to restart or reload:

- If you last ran `pdd-kit setup --agents claude,codex`, for example, it sets up only Claude Code and Codex.
- If you ran setup without `--agents`, it sets up every supported agent it finds.
- If there's no `~/.pdd-kit/setup.json`, as after a fresh `--minimal` install, it skips setup. If the record is unreadable or invalid, the update stops before installation.

If the installer stops, run `pdd-kit --version` to see which version is installed. The new version may already be in place. If setup failed, fix the error and run `pdd-kit setup` again with the same agent selection. Running `pdd-kit update` again won't repeat setup if you're already up to date.

You can also [run the installer](#run-the-installer) from `main` without a version or prerelease option. Don't reuse a command from an older release's notes: it requests that exact version.

The installer removes only the files that it installed earlier. A file that you added or changed stays in `~/.pdd-kit/app.old-…/app`. The installer prints the folder name.

### Update notices

PDD Kit checks for a release in the background at most once every 24 hours. Your agents share the result. They show a notice for the same release at most once in that time. A notice never installs anything.

> PDD Kit 0.0.9 is available (installed: 0.0.8). Run `pdd-kit update` to update.

To turn off notices and background checks, set `PDD_KIT_NO_UPDATE_CHECK=1`. In Codex, review the session hook in `/hooks` after each update. Kiro CLI doesn't show notices because its hooks can't display text to you.

### Source checkouts

If you installed from a checkout, `pdd-kit update` doesn't replace it. Do these steps:

1. In the checkout, run `git pull`.
1. Run the installer from the checkout again. It installs changed dependencies and runs setup.

## Uninstall

To remove PDD Kit, run:

```bash
pdd-kit uninstall
```

Uninstall first lists what it removes, with sizes, and what it keeps. Then you type `yes` to confirm. After the uninstall, restart your agents.

If uninstall stops partway, for example because you closed the terminal, run `pdd-kit uninstall` again. If it stopped after it removed the `pdd-kit` command, run the installer again, then `pdd-kit uninstall`.

Uninstall removes these items:

- Each agent's integration that points to this copy of PDD Kit, also one that you added by hand.
- PDD Kit's status line in Claude Code, Copilot CLI and Droid. Uninstall puts back the setting that was there, and removes `~/.pdd-kit/statusline/AGENT.json`.
- The `pdd-kit` command.
- The files that the installer recorded in `~/.pdd-kit/app`, if they did not change, and then the empty folders.
- On Windows, the folder that the installer added to your user `PATH`.

On macOS and Linux, remove the `PATH` line from your shell's startup file yourself, if you added one.

<details>
<summary>What uninstall keeps</summary>

Uninstall keeps these items. It names each file and integration that it keeps:

- The proof tools in `~/.pdd-kit/tools`, so a later install does not download them again.
- Files that the installer did not put in `~/.pdd-kit/app`, or that changed.
- A checkout that you installed from, or a copy that an older installer made without a file record.
- Plugins, extensions, servers and settings from other sources.
- A status line setting that you changed after setup set it, and a `~/.pdd-kit/statusline/AGENT.json` file that you changed.
- Kiro CLI's power and Amp's `pldb` server, if uninstall cannot first update `~/.pdd-kit/setup.json`. This happens when the file changed while uninstall asked, or when `~/.pdd-kit` is a link. Uninstall says which, and stops before it removes the `pdd-kit` command. Run it again. If `~/.pdd-kit` is a link, make it a folder first.
- Your plans, which stay in your projects.

Uninstall also leaves any `~/.pdd-kit/app.old-…` folder from an earlier update. To remove everything, delete the `~/.pdd-kit` folder after the uninstall. This also deletes the items that uninstall kept, such as changed files and `app.old-…` copies. Look at them first, and copy what you need to another folder.

On macOS or Linux, run `rm -rf ~/.pdd-kit`. On Windows, the folder is `%USERPROFILE%\.pdd-kit`. In PowerShell, run `Remove-Item -Recurse -Force "$HOME\.pdd-kit"`.

</details>

Uninstall takes these options:

| Option | What it does |
| --- | --- |
| `--dry-run` | Prints what uninstall would remove, and removes nothing. You can use it with `--purge`. |
| `--purge` | Also removes `~/.pdd-kit/setup.json`, where setup records what it added to each agent. It also removes each tool version folder in `~/.pdd-kit/tools` with a `.pdd-kit-tool.json` mark that matches its tool and version. PDD Kit writes this mark when it installs a tool. It also removes `~/.pdd-kit/verus/targets`, where the Verus trust account builds, when it holds the `.pdd-kit-verus-targets` mark that the account writes. Uninstall keeps every other folder. You type `purge` in place of `yes` to confirm, unless you use `--yes`. |
| `--yes`, `-y` | Removes without asking. Uninstall needs it if there is no terminal to ask in. |

> [!CAUTION]
> `--purge` removes each marked folder whole, with any file that you put in it. Move your files out first.

## Troubleshooting

For common installer, `PATH`, native module and agent setup errors, see [Troubleshooting](troubleshooting.md).

## Next steps

- To check each part of the install, see [Verify your install](../reference/verifying-your-install.md).
- To try PDD Kit, ask your agent for a proof in your own words. See [Demos](demos.md).

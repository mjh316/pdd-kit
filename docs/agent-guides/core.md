# The core package

This guide is for contributors who change [`packages/core`](../../packages/core/) (`@githubnext/pdd-kit-core`), the part of PDD Kit that no agent owns. Integrations import it or run its command. It imports no agent's SDK. Paths on this page are relative to `packages/core/`, and commands run from the repository root.

## What it holds

`bin/` holds the `pdd-kit` command, and `src/` holds its code: the proof backends, plan checks, `ast_grep` and the MCP server.

<details>
<summary>Each folder and what it owns</summary>

| Path | What it owns |
| --- | --- |
| [`bin/`](../../packages/core/bin/) | `pdd-kit.mjs` and its wrappers `pdd-kit` (sh, Git Bash), `pdd-kit.ps1`, `pdd-kit.cmd`. The root `bin/pdd-kit.mjs` forwards here. |
| [`src/cli.ts`](../../packages/core/src/cli.ts) | The command line, `help` and `--version` |
| [`src/session.ts`](../../packages/core/src/session.ts) | `sessionEnvironment` and `pldbServer` |
| [`src/backends/`](../../packages/core/src/backends/) | The seven proof backends (`verus`, `lemmascript`, `pulse-c`, `pulse-csharp`, `gobra`, `fstar-fsharp`, `tla`), routing, pinned installs, and `pdd-kit tool` (`tool-cli.ts`). See [Proof backends](backends.md). |
| [`src/plans/`](../../packages/core/src/plans/) | `pdd-kit tool plan check`: the plan's shape, Glossary, and scenarios against the unit's tests |
| [`src/progress/`](../../packages/core/src/progress/) | `pdd-kit tool progress`: the progress record, the evidence each step needs, receipts of gate runs, and the status line and checklist that integrations draw. See [The progress record](#the-progress-record). |
| [`src/workflows/lib/`](../../packages/core/src/workflows/lib/) | Mutation testing, differential probes, verdicts and the spec-quality gate |
| [`src/tools/`](../../packages/core/src/tools/), [`src/mcp/`](../../packages/core/src/mcp/) | `ast_grep` and `pdd-kit mcp` ([ast-grep.md](ast-grep.md)) |
| [`docs/`](../../packages/core/docs/) | The installed user guides that help text points to: `readable-plan.md`, `proof-backends.md`, `spec-quality.md`, `ast-grep.md` |
| [`scripts/`](../../packages/core/scripts/) | Files the backends run: the tool archive installer, archive unpacking, tree hashing, the trust-gate body generators, and the Rust pin check |
| [`node.mjs`](../../packages/core/node.mjs) | The Node.js entry. Node.js does not strip types under `node_modules`, so it loads `register-typescript.mjs` first. Bun and TypeScript-loading agents take `src/index.ts`. |

</details>

## What it exports

`src/index.ts` is the whole API. A test fails when `node.mjs` lists other names.

<details>
<summary>Each export</summary>

- `sessionEnvironment({ cwd, env?, home? })`: a promise of `{ pathPrepend, env, notes? }`. `pathPrepend` lists the folders that an agent puts first on `PATH`, in order. `env` holds the variables that it sets. `notes` says why a pinned tool in the tools folder stays off `PATH`, one line each.
  - First the pinned Verus bundle, when installed where only the person writes (the tools folder, else `~/.local/verus`). Then PDD Kit's `lsc` launchers (`bin/pinned-lsc`), when `pinnedLsc` accepts the pinned lsc for the session's folder. It puts that lemmascript folder's real path in `PDD_KIT_LSC_HOME`, or adds a note if refused. Then the `pdd-kit` folder. It sets `VERUS_Z3_PATH` unless set.
  - `pinnedLsc` checks each name on the way to the lemmascript folder for a link before following it. It rejects any link in or below the tools folder, and any link inside the session's folder or its Git checkout. Only then does it read the real paths and run every other check on them. `PDD_KIT_TOOLS_HOME`, if set, must be a full path: from `/`, or on Windows with its drive (`C:\`) or share (`\\server\share`), never `\tools` or `C:tools`. The lemmascript folder must stay inside the tools folder, and the tools folder must be outside the session's folder and its checkout. `lscPackage` must take the package in the real lemmascript folder, with its entry and ts-morph inside it.
  - A session folder or checkout that is the home folder, or holds it (a dotfiles checkout of `~`), holds every path in the home folder. For such a folder, `pinnedLsc` checks what it supplies: no link on the way, and no file tracked in the tools folder. It checks tracked files with `git ls-files`. That call runs an absolute `PATH` `git` outside the checkout, with no `GIT_` variable or file monitor.
  - The launcher (`lsc`, `lsc.cmd`, `lsc.ps1`, each running `lsc.mjs`) runs the entry `lscPackage` checked, with the node that runs it. `lscLaunch` makes the same checks when it starts, and it refuses when the lemmascript folder is not the one in `PDD_KIT_LSC_HOME`. A refusal is one line on stderr and exit `1`; the launcher never runs another lsc. The install's own `node_modules/.bin` never goes on `PATH`.
  - It installs nothing, and never puts a project folder on `PATH`: a repository can hold a `.verus` folder with any `version.json`.
- `pldbServer`: the `pldb` MCP server.
- `pddKitBinDirectory`: the `pdd-kit` command's folder.
- `astGrepTool`, `astGrepParams`, `runAstGrep`, `astGrepSummary`, `astGrepDoc` and `ToolError`: `ast_grep` for the native integrations.
- `progressDisplay(terminal?)` and `progressKey`: keep one session's status line in step with the project's progress record. An integration calls `start(cwd, surface)` when a session starts, `refresh(cwd)` after a tool runs, and `stop()` at shutdown. Pass the current directory to follow a rename. Hosts without a fresh path can call `refresh()` to reread the watched project. For a `surface` with `setStatus(key, text)`, pass `process.stdout` as `terminal` to fit the line to the terminal width and refit on resize. Before cutting words, it drops the next step and then the bar. For several widths, pass a callback as `surface` instead. It receives `render(width, style)` to draw each line from one read, or `undefined` to clear them.
- `progressPanel(cwd, host)`, `panelRows`, `previewRows`, `panelCues` and `panelCloseCue`: build the `/pdd-status` overlay as a box titled `PDD Kit` with the plan and percentage. It opens with the active and next steps, then each stage (`progressGroups`: `Set up`, `Plan`, `Prove`, `Ship`) with completed counts, then the answered questions under `## Decisions` in the entrypoint plan. Each step shows its mark and status in words (`done`, `now`, `to do`, `stopped`), and a step or answer that links to the chat ends with the word `chat`. `↑`/`↓` (or `j`/`k`) move a `▸` pointer over the rows that open, and Enter opens a read-only preview: the answer's card, or for a step its files and whether its evidence holds now (`step-files.ts`), then its recorded steps, then the messages around its place in the chat (`chat-preview.ts`). A step's files are where the skills write them: the plan's `## Decisions` for intent and review, the plan itself once written, the source the plan links and the files named for it beside it (its SPOTs, their proofs, the generated Lean) for contracts, the source, the `*.proof.*` files and whether the trust run's receipt is current for the proof and its security testing, `.github/pdd-kit/` and the workflows that run pdd-kit for CI. Research pages and the `__plan__.md`/`__research__.md` indexes aren't listed. In the preview, `↑`/`↓` move a `▸` pointer over the files that are there (or scroll when there are none), Page Up/Down scroll, Enter or `1`–`9` open a file inside the panel from the section the step points to (`file-view.ts`: Markdown through the host's `renderMarkdown`, other files with line numbers), `p` puts the link in the agent's prompt when the host has `putInPrompt`, and Esc goes back; in a file, `o` calls the host's `openInEditor` (Atomic and Pi pass `vsCodeOpener()`, which runs `code --goto` when it is on `PATH`), and Esc goes back to the preview; Esc in the list closes. `host` supplies redraw, close, key names (`keyOf`), text width, truncation, `paint(tone, text)`, the rows it may take, and optional `readers`, `renderMarkdown`, `openInEditor` and `hyperlink`, so core imports no terminal library. A host passes `hyperlink(text, url)` only when its terminal shows OSC 8 links, and `opensLinksItself` when its TUI handles the mouse and opens a clicked link itself. Core then links only where the system's opener is there (`tuiOpensLinks` in `file-links.ts`: `open` on macOS, `rundll32` on Windows, `xdg-open` on `PATH` on Linux). Then each file in a step's preview, and each link to the project in a Markdown file the panel shows, opens on a click (`file-links.ts`). Whether a path gets a link, and which kind, is decided by `linkKind` and `readableType` in `file-link-rules.ts`, which LemmaScript proves: a path is a link only when something opens a click, and otherwise it shows as plain text. A `file://` link opens the file in the default app for its type. It goes only to a type that a click can't run, such as `.md`, `.ts`, `.rs` or `.lean`, never `.js`, `.sh` or `.py`. With `PDD_KIT_FILE_LINKS=vscode`, every file opens in VS Code at its line, and `PDD_KIT_FILE_LINKS=off` turns links off. A link never leaves the project. In WSL, a link goes through `wsl.localhost` so a Windows terminal can open it, and over SSH, in a Codespace or in a dev container there are no links, since the terminal is on another machine. Color only repeats what the marks and words say.
- `progressView`, `watchProgress`, `readProgress`, `progressRoot`, `progressLine`, `progressBar`, `progressPercent`, `progressTitle`, `progressStrip`, `progressChecklist` and `backendTitles`: expose individual progress pieces for integrations that render their own UI.

</details>

## The `pdd-kit` command

From a checkout, run the command as `node bin/pdd-kit.mjs`. `pdd-kit help` lists its commands, and `pdd-kit tool --help` lists each backend's tools.

<details>
<summary>Each command, and the file that holds it</summary>

- `pdd-kit tool [BACKEND TOOL [ARG…]]` (`src/backends/tool-cli.ts`): runs backend tools (`report`, `trust`, `tlc`, `mutate`, `spec-quality`, `knowledge`, `source`, and `ready`), plus `backend`, `plan check`, `env`, and `progress`. Each backend's `ready` checks readiness and writes a receipt for the progress record. `pdd-kit tool --help` lists them.
- `pdd-kit tool lean install`: installs the native Lean toolchain in the Elan home. This command is separate from the LemmaScript backend and its toolchain pin.
- `pdd-kit tool env [--shell sh|powershell]`: prints `sessionEnvironment` as shell lines. A session hook can run it, such as `pdd-kit tool env >> "$CLAUDE_ENV_FILE"`. The Claude Code and Droid integrations' `session-env` hooks do. It always exits `0`. On a problem it writes only a note on stderr. When the tools folder holds a lemmascript that `pinnedLsc` does not take, it prints the lines without `lsc` and the note on stderr.
- `pdd-kit mcp` (`src/mcp/server.ts`): serves `ast_grep` over MCP, and `pdd_status`, the status line for Codex's footer (`src/mcp/status-line.ts`).
- `pdd-kit setup` and `pdd-kit uninstall` (`packages/setup`): add PDD Kit to this machine's agents, and remove it.
- `pdd-kit help [COMMAND]`, `--help` and `--version` (`src/cli.ts`).

</details>

## The progress record

`pdd-kit tool progress` keeps one record per project of where its verification stands, so every agent integration can show the person a status line and a checklist. The skills record each step, and the gates record the steps their own result shows; people only read it.

- **Where it lives:** `.pdd-kit/state/progress.json`, in the top folder of the project's git repository. `.pdd-kit/state/` holds a `.gitignore` of `*`, so nothing in it is committed. The record describes one person's work on one machine; PDD Kit does not share it between people.
- **Which plan:** `pdd-kit tool progress plans` and `pdd-kit tool progress record` use the case-sensitive path below `plans/` without `.md`. For `plans/refunds/issue_refund.md`, the key is `refunds/issue_refund`. Use `/` between components on every platform. A module index is not a plan.
- **Who writes it:** only `changeProgress` in `progress-record.ts`, under a lock, through the contained folder handles, replacing the file whole.
- **Refusals:** `progress-rules.ts` decides which step may follow which, and the try caps (5 review rounds, 10 attack rounds). `evidence.ts` checks a step against the project's own files:

  | Step | Evidence |
  | --- | --- |
  | `plan.ready` | The entrypoint plan passes `plan check` and starts with `Status: ready to prove` |
  | `approved` | The plan is at `plan.ready` |
  | `proved` | The agent reports success from `prove.attack`. Each of the plan's backends passed `trust` (`tlc` for `tla`) on the project's files as they are now, and the passing runs were given every file the plan's formal specs link: a source file or its own LemmaScript Lean modules, a Rust file in the checked crate and within any `--files` limit, or every TLC configuration of a linked model. Separate runs count together, each set of targets' last run. A refusal names the rest: "proved needs a passing run of pdd-kit tool verus trust covering: src/lib.rs" |
  | `ship.done` | Each gate backend's trust gate is `current` |
  | `setup.ready` | `pdd-kit tool BACKEND ready` passed |

- **Links to the chat:** `chat-place.ts` turns the shell's environment into a `ChatPlace`: each agent session it claims (`ATOMIC_SESSION_ID`, `PI_SESSION_ID`, `CLAUDE_CODE_SESSION_ID`, `COPILOT_AGENT_SESSION_ID`, `CODEX_THREAD_ID` and `CODEX_TOOL_CALL_ID`, `FACTORY_SESSION_ID`, `KIRO_SESSION_ID`, `GEMINI_CLI`, `AMP_THREAD_ID`, and the OpenCode plugin's `PDD_KIT_OPENCODE_SESSION` and `PDD_KIT_OPENCODE_CALL`), the time, and a new marker `pk` + 8 hex digits. An id that could name another file is dropped. `record` keeps one on each step and prints `Chat mark: <marker>` after the status line; `pdd-kit tool progress ref` prints one as a Markdown link (`[chat, 12 Dec 01:34 UTC](pdd-chat:<marker>?at=…&<agent>=<session>)`) that `pdd-plan` writes beside each answer under `## Decisions` in the plan. Every agent keeps a command's output as printed, so `find_chat_place` (`chat-find.ts`) finds the exact message later by searching for the marker. It tries each claimed session in order, and a session counts only when its chat holds the marker.
  - **Readers:** `chat-readers/<agent>.ts`, one per agent, each with the agent release it was checked against (`checkedAt`) and its resume command. Each uses the agent's public way to read its chats: JSONL files for Claude Code, Copilot CLI, Codex, Droid, Kiro CLI, Gemini CLI and Pi; `opencode.db` opened read-only; Atomic's session store through the extension's API (`storedSessionReader`), so only inside Atomic, since Atomic has no command that reads one session alone; Amp keeps its chats online and returns `online`. Files are read through the contained folder handle, so a link is refused, within a budget of 8 files and 64 MiB. A record shape a reader doesn't know is refused, never guessed.
  - **Where a mark was printed:** a reader takes a message as the place only when it is a tool's output with a line that starts with `Chat mark: <marker>` or with the `[chat, …](pdd-chat:<marker>?…)` link (`printsMarker`), from the place's tool call when it names one. A message that only quotes a link, such as the person pasting it, is passed over, and the search goes on through the rest of the chats within its budget.
  - **Commands:** `pdd-kit tool progress show --format checklist --links` adds the answered questions and numbers each row that opens; `pdd-kit tool progress open <number|pdd-chat:…>` prints the same preview the panel shows. When the chat can't be read, the preview says why, the time, and the command that reopens the session.
- **How it renders:** `render.ts` draws the status line and checklist for every integration. Each step has a mark and a text status, so nothing depends on color. `pdd-kit tool progress show` colors terminal output unless `NO_COLOR` is set, prints plain text when output is not a terminal, and fits width to the terminal or `--width`. It uses ASCII marks (`[x]`, `[>]`, `[ ]`, `[!]`) for `TERM=dumb` or a non-UTF-8 locale. Like the `/pdd-status` panel, the checklist ends with a note that this record is local and CI's trust gate decides what is proven.
- **When a project moves:** The live display checks the watched folder's identity on each refresh. If the folder disappears or a different folder takes its place, the line asks the person to reload from the current project folder. A new working directory from the host replaces the old watcher. Neither case rewrites the record.
- **When a status line clears:** `progressDisplay` and `statusViewAt` hide a completed plan five seconds after its last `ship.done` entry. The display sets a timer for the time left and reads the record again when it fires, so it never clears new work on the old deadline. Agents that poll `statusViewAt` see the change on their next read. `progressViewAt`, chat messages, checklists and `progress show` keep the result.
- **In a terminal beside any agent:** `pdd-kit tool progress watch` (`watch.ts`) opens the `/pdd-status` panel full-screen, for a person to keep in a split pane or a second tab. It is `progressPanel` with a host made from the terminal: the alternate screen, a hidden cursor, no line wrap and raw keys while open, all put back on every way out (`q` or Esc at the list, Ctrl-C, the abort signal `bin/pdd-kit.mjs` raises on SIGINT, SIGTERM and SIGHUP, an error, or the terminal going away), with a `process` exit handler behind them. `splitKeys` reads the arrows, Enter, Page Up and Page Down in both cursor modes, and holds the start of an escape sequence for the next read; a lone Esc counts after 50 ms. `columnsOf` and `fitColumns` count columns as a terminal draws them: escape sequences none, the panel's marks and box lines one, East Asian wide letters and emoji two. It paints with `terminalStyle`, so `NO_COLOR` and `TERM=dumb` drop colour, and `TERM=dumb` or a locale that isn't UTF-8 get ASCII. It redraws on each render request, on resize, and when the record changes; a box taller than the terminal keeps its edges and scrolls to the pointer. It has no `putInPrompt`, so its preview offers no `p`, and it reads chats with pdd-kit's own readers. With no record it shows that none is in progress and keeps watching. When its input or output isn't a terminal it exits `2` and points to `show --format checklist`.
- **The graph (`/pdd-graph`):** the panel's second view of the same items, opened by `/pdd-graph`, `watch --view graph`, or `g` in either view, which keeps the selection. `graph-rules.ts` (proven with LemmaScript) decides each milestone's status, the moves back a plan's history recorded (only moves `transitionRefusal` allows, between plan steps), how often a milestone was redone, which moves back it shows and which fold into `+N earlier`, a finished loop's tries and the current round's repairs, and builds from them the items both views draw (`progressGroupsOf`: the setup, the inline check or the focused plan's Plan, Prove and Ship, each milestone with its fold and moves back, and their keys); `progressGroups` in `render.ts` reads the record for it and turns its items back into recorded steps, which the checklist draws as rows and the graph as a drawing. Two drawings are candidates, chosen by `--drawing` and the panel host's `drawing`: the metro map (`metro.ts`, its layout in `metro-rules.ts`) and the flow chart (`flow.ts`, `flow-rules.ts`), each layout proven with LemmaScript; `graph-view.ts` is the interface between them and the panel. `graphPanelRows` in `view.ts` draws the shared box, `graph.ts` the printed graph (80 columns when the output isn't a terminal) and `--format mermaid`, whose chart `mermaid.ts` draws, proven with LemmaScript, from the items' stations and moves back. `marks.ts` (proven) holds the status marks, milestone short names and milestone labels every drawing shares. The status-panel TLA+ model covers `g`, Enter on a fold row and the default selection. In the panel, Tab shows the next plan.
- **Agents with no status API of their own:** `agent-progress.ts` serves two commands, both of which read the agent's JSON from stdin (at most 1 MiB, for at most 2 seconds), exit `0` once the agent is named, and render through `statusViewAt` for the status line or `progressViewAt` for chat. Agents run them every few seconds or after each tool, within their own time limits (Droid flags a status line slower than half of its 5 seconds), so `bin/pdd-kit.mjs` starts them through `agent-cli.ts` without loading `tool-cli.ts`. Nothing they load imports the backend registry or the plan checks, and `view.ts` loads the registry for backend titles only when the record has a backend's setup.
  - `pdd-kit tool progress status-line <claude|copilot|droid>` is what the agent's `statusLine` setting runs, after the person agrees in `pdd-kit setup`. It takes the project from `workspace.project_dir`, `workspace.current_dir` or `cwd`. When setup kept the agent's own status line command in `~/.pdd-kit/statusline/<agent>.json`, it runs that first through `runProcess` (`bash --norc --noprofile -c`, in the project folder, the same stdin, 4 seconds) and prints its output above PDD Kit's line. A failure or timeout prints nothing for it, and on Windows it isn't run. PDD Kit's line is colored unless `NO_COLOR` is set or `TERM=dumb`, and fits `COLUMNS` less 2 when `COLUMNS` is a whole number. With no record and no output of its own it prints nothing, except for Droid, which treats empty output as a failing status line: Droid gets `⊢ PDD · No verification in progress`.
  - `pdd-kit tool progress hook <gemini|copilot|session-start>` is what the Gemini CLI and Copilot CLI plugins run after each tool. Each line it prints stays in the session's history, so it prints the plain line only when it differs from the last one shown to that session (`session_id`, or Copilot's `sessionId`). It keeps that line in `.pdd-kit/state/shown/<agent>-<first 16 hex of the session's SHA-256>` through `writeState`, and drops files there untouched for a week. Above the line it puts the update notice, when `updateNotice` returns one. Gemini gets `{"systemMessage":"<lines>"}`, else `{}`; Copilot gets one line `{"type":"progress","message":"<lines>"}`, else nothing. `session-start` is what the session-start hook (`session-env.mjs`) of the Claude Code, Droid and Codex plugins runs: it prints only the update notice, as `{"systemMessage":"<notice>"}`, which those agents show the person, else nothing, since plain stdout at session start reaches the model.
- **Update notices:** `update-check.ts` reads `~/.pdd-kit/state/update-check.json`. Before announcing a release or starting a lookup, it takes a nonblocking file lock, rereads the cache and records both decisions together. A busy lock skips this check. A checkout or either opt-out (`PDD_KIT_NO_UPDATE_CHECK=1` or `PDD_KIT_OFFLINE=1`) skips both actions.
  - Hooks start a detached Node process. Atomic, Pi, Amp and OpenCode refresh in their own process. Neither waits for the lookup. It uses `gh api` for GitHub's latest release, with an unauthenticated HTTP fallback. Only a stable tag is cached.
  - [`update-rules.ts`](../../packages/core/src/update-rules.ts) compares the parsed release numbers and decides when to show a notice, start a lookup or install an update. The [installer guide](installing.md#what-an-update-and-uninstall-do) covers the explicit `pdd-kit update` command.
- **Gates record their own steps:** after a gate passes, `runTool` records the step its result shows, so the record keeps up when an agent forgets to. Each claim goes through `withClaim` in `record-steps.ts`, the same rules and evidence as `record`. In `step-rules.ts`, `backendGate` identifies a successful check, `planGate` selects matching plans, and `gateStep` names a step that can follow the current one. Its proved contract also rules out moving back to an earlier milestone or repeating the same step.

  | Command that passes | Records | For |
  | --- | --- | --- |
  | `pdd-kit tool plan check plans/refunds/issue_refund.md` | `plan.check` | Plan `refunds/issue_refund`, at `plan.intent`, `plan.backend` or `plan.spec` |
  | `pdd-kit tool BACKEND trust` (`tlc` for `tla`) | A receipt, not a step | The checked targets. The agent can still review or repair the proof. |
  | `pdd-kit tool BACKEND trust-gate --check` | `ship.done` | Each plan of `BACKEND` at `ship.build` or `ship.ci` |
  | `pdd-kit tool BACKEND ready` | `setup.ready` | `BACKEND`'s setup, unless it is there already. A plan in focus stays in focus. |

  A step a gate records names no place in the chat, because the gate prints no chat mark. A project with no `.pdd-kit/state/` gets no write and no new output. A refused claim prints nothing. A record that can't be read or written costs one line on stderr, never the gate's exit code. The skills record `plan.ready`, `approved` and `proved`. Only they know the reviewers’ verdicts and the person’s answer.
- **Finishing a proof:** The agent records `prove.attack --try N` for each review round. After a repair, it starts another round. Only when both independent reviewers accept the same round does the agent record `proved`. The CLI checks that the previous step is `prove.attack` and that the current receipts cover the plan. It relies on the agent for the review verdicts.
- **Receipts:** After `trust`, `tlc`, or `ready` runs, `runTool` writes `.pdd-kit/state/receipts/BACKEND-TOOL.json`. It keeps each target set's last run: checked targets and exit code (for `tlc`, `0` only on `PASS`). Version 3 replaces earlier proof receipts that could overstate coverage. A target binds only project files git reads, never ignored files or links. A Verus run covers Rust files in its crate, never a nested package, and `--files` limits it to the named files or folders. A TLC run binds one module and configuration pair. Each `*.cfg` directly in a linked model folder must pass with the same-named `.tla` beside it. A proof receipt keeps a SHA-256 of non-ignored project files only if the run passed and the fingerprints before and after it match. The fingerprint excludes `.pdd-kit/` and Markdown files under `plans/`, so updating a plan doesn't invalidate the run. Files in `research/` and non-Markdown files in `plans/` still count. Every backend must cover a file of the plan, and the current passing runs together must cover all files its formal specs link. An unresolved link prevents `proved`. Receipts are written only when `.pdd-kit/state/` already exists, so running a tool elsewhere changes nothing.

## Pins live in code only

A pin is the exact version of a proof tool that PDD Kit installs. Archive and package pins carry SHA-256 checksums. Source checkouts and npm packages carry exact versions or Git commits.

| Area | Pin file | Exports |
| --- | --- | --- |
| Verifier archives for the backends | `src/backends/verifier-pins.ts` | `verifierRelease`, `verifierPins` |
| Verus, its Rust toolchain, rustup and the Z3 Verus bundles | `src/backends/verus/release.ts` | `verusRelease`, `verusRustPin`, `verusRustSrcPin`, `verusRustToolsPin`, `rustupPin`, `verusZ3` |
| Lean toolchains and Elan | `src/backends/lean-kit/pins.ts` | `nativeLeanPin` for new Lean projects, `leanToolchainPin` for LemmaScript, `elanPin` for the installer |
| LemmaScript | `src/backends/lemmascript/pins.ts` | `lscPin`, `lscLock` (the SHA-256 of `lsc-lock.json`) |
| PAL, and the LLVM it builds with | `src/backends/pulse-c/pal.ts`, `src/backends/pulse-c/llvm.ts` | `palPin`, `palLlvmMajor`, `palLlvmAptKey`, `palLlvmDarwinX64`, `palWindowsSources` |
| pal-csharp, the F\* it builds and its Z3s, its .NET SDK and opam, and the .NET it runs on | `src/backends/pulse-csharp/setup.ts` | `palcsPin`, `palcsFStar`, `palcsFStarBuild`, `palcsSdkPin`, `opamPin`, `palcsPackages`, `dotnetRuntimePin` |
| F\* nightly and Pulse library for the C# verifier archives | `src/backends/pulse-csharp/nightly.ts` | `palcsNightly`, `palcsPulseCommit` |
| F\*, Z3 and KaRaMeL | `src/backends/pulse-c/toolchain.ts` | `fstarPin`, `fstarChecksums`, `fstarWindows`, `fstarReleases`, `fstarDarwinLibraries`, `fstarLicenseInputs`, `karamelPin` |
| TLA+ tools, Apalache and the Java runtime | `src/backends/tla/pins.ts`, `src/backends/java-kit/pin-data.ts` | `tlaToolsPin`, `apalachePin`, `javaRuntimePin` |
| Gobra, its Z3 solver, ANTLR, and sbt | `src/backends/gobra-kit/pin-data.ts`, `src/backends/gobra-kit/pins.ts` | `gobraPin`, `gobraZ3Pin`, `gobraJavaPin` |
| F\* for F#: pulse-c's F\* release and pulse-csharp's .NET SDK, and the same F\* as the trust gate's plain data | `src/backends/fstar-fsharp/pins.ts`, `src/backends/fstar-fsharp/pin-data.ts` | `fsharpPins`, `fsharpFStarPin` |

The backends use `src/backends/verifier-archives.ts` to select the release files at their pins. It builds the `artifacts` table (`PinnedTool` in `src/backends/install.ts`) for each relocatable tool. Each row is keyed by platform and architecture, such as `linux-x64` or `darwin-arm64`, and gives the file, its SHA-256 and its unpack folder. A row can list several parts, which all unpack into the one folder. The table's `base` URL names the host once.

PDD Kit unpacks the archive in a new folder beside the tool's folder, never through a link, then moves it into place. On a platform with no row, the install stops before it runs anything and names the platforms the tool has. A Linux row can name the oldest glibc its programs need; on an older Linux, the install stops before it downloads anything.

The `tools` workflow (`.github/workflows/tools.yml`, scripts in `scripts/tools/`) builds each pinned tool for each platform from these pins and publishes the set as one release. See [how to generate the archive pins from the verified manifest](../../scripts/tools/README.md#pin-a-published-tool-set).

`pdd-kit tool BACKEND source` gets a tool's source at its pinned commit. Never read the source from `main` or a README.

### Change a pinned tool

To move a proof tool to a new release, follow these steps:

1. Open the tool's pin file from the table, such as `src/backends/tla/pins.ts` for `tlaToolsPin`.
1. Set the new `version` and download `url`. When the pin also has a `commit`, set it to the commit that the release tag points to:

   ```bash
   git ls-remote https://github.com/OWNER/REPO "refs/tags/TAG^{}" "refs/tags/TAG"
   ```

   Replace `OWNER/REPO` with the tool's GitHub repository, such as `tlaplus/tlaplus`, and `TAG` with the release tag, such as `v1.7.4`. Use the `^{}` line when it is there: that is the commit of an annotated tag.
1. Set each `sha256` to the checksum of the file that the URL downloads:

   ```bash
   curl -fsSL URL | sha256sum        # macOS: shasum -a 256
   ```

   Replace `URL` with the pin's new download URL. For the Verus Rust pins, run `node packages/core/scripts/rust-pins.ts`. It checks every Rust pin against the checksums that the Rust release publishes.
1. Read the tool's source at the new pin, and check what the backend relies on: `node bin/pdd-kit.mjs tool BACKEND source`. Replace `BACKEND` with `verus`, `lemmascript`, `pulse-c`, `pulse-csharp`, `gobra` or `tla`.
1. Run `npm test`. The core's tests run offline, so also run one of the backend's checks on a small example. The check installs the new pin when it is missing, then runs it. For TLA+, run `node bin/pdd-kit.mjs tool tla tlc Spec.tla` on a small spec.
1. For LemmaScript, also write the lockfile again. The archive build installs `lsc` with `npm ci` from `src/backends/lemmascript/lsc-lock.json`, so every package that `lemmascript` depends on is pinned too:

   ```bash
   cd "$(mktemp -d)"
   printf '{"name":"pdd-kit-lsc","private":true,"dependencies":{"lemmascript":"VERSION"}}\n' > package.json
   npm install --package-lock-only --no-audit --no-fund
   ```

   Replace `VERSION` with the new `lscPin.version`. Copy the `package-lock.json` that this writes to `src/backends/lemmascript/lsc-lock.json`, and set `lscLock.sha256` to its SHA-256. Then run `node bin/pdd-kit.mjs tool lemmascript trust-gate`, which copies the lockfile to `.github/pdd-kit/lemmascript-lock.json`, where CI checks it against the pin.

1. Open the pull request. A pin change runs the `tools` workflow. It builds, on every platform, each family whose scripts read the pin, and smoke-tests it there.

A skill never names the version, so no skill changes.

## Trust gates

A trust gate is a check that a verified project commits as `.github/pdd-kit/trust-gate.mjs` and runs in CI. It lists every assumption that the proofs rely on, and fails unless each one has its reason. Its code is generated: see [Trust gates](backends.md#trust-gates).

## Tests

To run the core's tests, run:

```bash
node --test --test-force-exit "packages/core/test/**/*.test.ts"   # all of them
node --test --test-force-exit packages/core/test/tla-backend.test.ts   # one file
```

- Every `test/` file except the `ast_grep` and `pdd-kit mcp` tests first imports `test/support/setup.ts`. It sets `ATOMIC_OFFLINE=1` and a fresh temporary home and tools folder (`PDD_KIT_TOOLS_HOME`), and allows `fetch` only to loopback.
- Tests that need the native module skip off CI when it is not built, and fail on CI (`test/support/native-addon.ts`).
- After a change to `src/backends/trust-kit/` or a module that it imports, regenerate the committed trust-gate bodies, or `trust-gate.test.ts` fails:

  ```bash
  node packages/core/scripts/trust-gate.ts
  node packages/core/scripts/verus-trust-gate.ts
  ```

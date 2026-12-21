---
name: pdd-setup
description: >
  Set up Lean and Lake or each unit's proof backend (Verus, LemmaScript, Gobra, Pulse for C or C#, F* for F#, TLA+) and connect
  verified code to the host application or library. Use when setting up verification in a repository,
  installing a backend toolchain, setting a crate or package up for in-place proofs, or before planning
  or proving in a project that isn't set up.
license: MIT
---

# Make verified code usable in this project

Setup gives each unit's backend a working toolchain and sets the user's own code up to be proven where it
lives, so the code the host calls is the code that was proven. Verified code nothing calls protects nobody.

Setup ends there: when each backend's check runs on real code in the project's layout. It writes no
contracts, SPOTs or models for the units in scope, since `pdd-plan` settles what those must say first and a
spec written before that is a guess someone has to undo; and it wires no CI workflow or packaging, which
`pdd-ship` does.

Do setup inline and without asking: a request that needs formal verification already authorizes
installing what the backend needs. Never use `sudo` or a system package manager; when something needs
one, report the exact command for the user to run as a blocker. `pdd-kit tool <backend> install` reuses
installed tools and downloads missing verifier archives from the pinned public release without a sign-in.
If a download or checksum check fails, stop and report the tool, version, host and error.
Don't build a substitute or change the pin. Preserve the host's working toolchain,
existing behavior and unrelated changes. Don't commit, publish, launch, deploy or touch production
unless asked. Setup is complete only when the backend's real check command exits 0 on real code;
tests, `--version` and a successful binding build don't count.

For a new project or migration from scratch with no target language, start with the
[target choice](../pdd-plan/SKILL.md) before setup. For native Lean, follow
[Native Lean projects](../lean4/SKILL.md#native-lean-projects) instead of the backend commands below.
Reuse the target's Lake package. For a fresh native Lean target, run `pdd-kit tool lean install`
and use the exact toolchain it prints. Initialize the [Lake package](../lean4/SKILL.md#package-layout)
in the destination itself, without introducing a Rust workspace. Don't install LemmaScript for native Lean.

## 1. Learn each backend from the tool

Each unit goes to the backend `pdd-plan` chose for it. For each backend in scope, run
`pdd-kit tool <backend> knowledge <source file>`. It prints, from the backend's own definition, the
skills to load, the tools it installs, its ready check, its check and prove commands, its folder
layout, and what its CI installs and runs. Load those skills, run the ready check, and when it fails
run the install commands in order and the ready check again. Use the versions pdd-kit installs, never
ones from a guide or memory. For LemmaScript, run `pdd-kit tool lemmascript install` again after writing
the lakefile, so the package can find its prebuilt dependencies.

Record setup for the person (`pdd-kit-manual`, Show the person where the run is): before the installs,
`pdd-kit tool progress record --setup <backend> setup.install`; while you connect the code in steps 2 and 3,
`setup.connect`. Run the ready check as `pdd-kit tool <backend> ready`, which records its result, and once it
passes records `setup.ready` too; recording it again is harmless.

| Backend | Checks | Where the proof lives | How the host uses the verified code |
| --- | --- | --- | --- |
| `verus` | Rust, in place | On the functions in the crate, the crate's spec module, a `// TRUSTED:` comment above each assumption, and SPOTs in the crate's own tests | The host builds its own crate; plain `cargo build` erases the ghost code ([references/verus.md](references/verus.md)) |
| `lemmascript` | TypeScript, in place | `//@` on the functions where they are, Lean beside them, the Lake package at the package root beside `package.json`, and SPOTs in the package's `*.test.ts` | The host runs the same TypeScript: its `//@` annotations are comments |
| `gobra` | Go, in place | `//@` and `/*@ ... @*/` on functions and methods, [`<package>/gobra_specs.gobra`](../gobra/SKILL.md#where-things-go) for shared specs, and SPOTs in `*_spots_test.go` called by ordinary `*_test.go` tests | The project's Go toolchain builds the same package. `go build` ignores the annotations and the `.gobra` file. |
| `pulse-c` | C, in place through PAL, or a Pulse rewrite extracted to C | Annotations on each function's first declaration: its prototype in the library header, the declaration every caller includes, or its definition when it has no prototype; one `pal_specs.h` per library, a copy of PAL's `pal.h` beside the header that includes it, and SPOTs in the library's C tests | In place, the host builds the same annotated C; extracted, it builds the C the rewrite beside it produces |
| `fstar-fsharp` | F#, through an F* rewrite extracted to F# | The F* rewrite in [`<Module>/`](../fstar-fsharp/SKILL.md#where-things-go) beside the original F#, its SPOT lemmas in `<Module>.Spots.fst`, refuted twins in `<Module>/refute/`, and a `// TRUSTED:` comment above each `assume val` | The F# project references the extracted `<Module>/fsharp/<Module>.fsproj` and calls `<Module>.<name>`; the original F# stays as the crosscheck's reference |
| `pulse-csharp` | C#, in place through pal-csharp | Attributes on the C# members, one [`PalSpecs.cs`](../pulse-csharp/SKILL.md#where-things-go) per project, and SPOTs in the test project | Release builds without `PAL` but still resolves methods named in erased calls. Use `#if PAL` only for whole ghost declarations Release never needs. |
| `tla` | A model of a protocol or state machine | `<Module>.model/` beside the owning source | The host keeps its code; trace replay ties model and code by tests, not proof |

### Load PDD Kit's environment

`pdd-kit tool env` prints the shell lines that put the Verus pdd-kit installed first on `PATH`, name its Z3 in
`VERUS_Z3_PATH`, put the `lsc` pdd-kit installed for LemmaScript on `PATH`, and put the `pdd-kit` command on `PATH`.
The `lsc` they put there is PDD Kit's, which runs the lsc in pdd-kit's tools folder. They put it there only when that
install is the pinned one and the tools folder is outside the project, named by an absolute `PDD_KIT_TOOLS_HOME` if that is
set. When it isn't, they say why on standard error. Installing it again with the lines that
`pdd-kit tool lemmascript knowledge` prints puts a broken install right. When `lsc` stops with "PDD Kit runs no lsc here",
load the lines again. When your agent's PDD Kit integration loads them as a
session starts, every shell already has them. Otherwise, load them in the shell before a backend command, the
ready check included.

Run the `pdd-kit` that PDD Kit's installer put in `~/.local/bin` (on Windows, `%LOCALAPPDATA%\pdd-kit\bin`) by its full
path, so no file in the project can stand in for it, and load its lines only when it printed some: it always exits 0
and prints nothing when it can't read the environment.

```bash
env_lines="$("$HOME/.local/bin/pdd-kit" tool env)" && [ -n "$env_lines" ] && eval "$env_lines"
```

In PowerShell, run:

```powershell
$envLines = & "$env:LOCALAPPDATA\pdd-kit\bin\pdd-kit.cmd" tool env --shell powershell | Out-String
if (-not $envLines.Trim()) { throw "pdd-kit tool env printed nothing" }
Invoke-Expression -Command $envLines -ErrorAction Stop
```

Before a Verus command, check that the shell finds the pinned Verus and not another one. `pdd-kit tool env` puts a
folder first on `PATH` only after it found the pinned release there, with the same check the ready check makes, so
`verus` must come from the first folder on `PATH` once the lines are loaded. When it doesn't, the pinned Verus isn't
installed where pdd-kit looks: run the ready check and its install steps. Then run that folder's `cargo-verus` by its
path, as `"<folder>/cargo-verus" verus verify`, rather than `cargo verus verify`: Cargo looks for `cargo-verus` in
`$CARGO_HOME/bin` before `PATH`, so another copy there would run instead.

When each command runs in a fresh shell, put the same checks before the command itself:

```bash
env_lines="$("$HOME/.local/bin/pdd-kit" tool env)" && [ -n "$env_lines" ] && eval "$env_lines" && pinned="${PATH%%:*}" && if [ "$(command -v verus)" = "$pinned/verus" ]; then "$pinned/cargo-verus" verus verify; else echo "verus is not the pinned Verus pdd-kit found: run the ready check" >&2; false; fi
```

In PowerShell:

```powershell
$envLines = & "$env:LOCALAPPDATA\pdd-kit\bin\pdd-kit.cmd" tool env --shell powershell | Out-String
if (-not $envLines.Trim()) { throw "pdd-kit tool env printed nothing" }
Invoke-Expression -Command $envLines -ErrorAction Stop
$pinned = ($env:PATH -split [IO.Path]::PathSeparator)[0]
$verus = Get-Command verus -ErrorAction SilentlyContinue
if (-not $verus -or (Split-Path -Parent $verus.Source) -ne $pinned) { throw "verus is not the pinned Verus pdd-kit found: run the ready check" }
& (Join-Path $pinned 'cargo-verus') verus verify
```

The command installs nothing. After an install, load the lines again so the shell finds what was installed.

## 2. Lay out the project

In-place backends keep contracts, invariants and proof hints on the user's functions.
Each crate or package has one spec module, inside it, for shared lemmas and contracts for outside calls. In TypeScript, put
an import's contract beside the import on a declaration TypeScript erases. In C#, keep declarations
that Release must resolve visible in `PalSpecs.cs`. Use `#if PAL` only for declarations Release never needs.

Every assumption carries a `// TRUSTED: <why>` comment directly above it.
Mark a correct example `pdd_spot` so the verifier proves it and the test runner runs it.
Check its false twin (`pdd_refute`) outside the normal test run. The verifier must reject the wrong answer.

Keep each TLA+ model in `<Module>.model/` beside the code that owns the behavior. Use the
nearest common source owner for a shared protocol. Never copy code into a folder of its own and have the
host import a proven core from there. Readable plans and research
mirror the [target modules](../create-plan-artifact/references/layout.md) under `plans/` and `research/`,
not among source modules. Keep the host building, and never
change the host's toolchain to suit a backend.

Give a [standalone spec](../pdd-plan/SKILL.md#standalone-specifications) a domain name in the
production source tree. Include it in the project's verification target. Don't add a runtime dependency
or a dummy implementation to check it.

The backend's skill says what its spec module is and how its build leaves the proof out of what ships;
`pdd-kit tool verus scaffold --crate <dir>` sets up a Rust crate. Keep checking existing layouts where they are.
Move them only on request. Follow the backend's skill, including the [TLA+ migration steps](../tla/SKILL.md#the-units-folder).
Install missing host dependencies with the project's documented command so its build and tests run. Decide layout and toolchain questions yourself, naming how a popular, long-maintained
project handles the same case, and report each as an assumed decision the user can override.

## 3. Connect the verified code

In place there is nothing to connect: the host's route table, command table or view tree already calls the
function that was proven. Check that it does, so what callers reach is what was proven. A model backend
leaves the host's code as it is and ties model and code by tests. Add a focused integration test that
calls the verified code the way the host does. Marshalling and I/O are trusted unless separately verified,
and each trusted piece still gets a written contract, as the backend's skill shows.

If a standalone spec exists, check it and report exactly what was checked. Otherwise, if no behavior
is selected or the unit has no implementation yet, verify a small example instead.
Call it a setup smoke test, not a proof of application code. Leave integration tests that need the
missing implementation to `pdd-prove`. Don't call a planning stub from the host.

## 4. Verify, build, and write the setup guide

Run each backend's check command (exit 0, with output showing the intended code was checked), the host
build (which shows the ghost code is erased), and the integration test. Write each file the backend's
knowledge lists for CI with the command it names, so the project carries every check its CI runs. Then add
to `DEV_SETUP.md`, or the project's equivalent, only setup instructions: prerequisites and install
commands, where the proofs live, the check command and its directory, and the host build and integration
test commands. No walkthroughs, proof coverage, trust analysis, logs or results. For install commands,
point to `pdd-kit tool <backend> knowledge` rather than copying the versions it prints, here or in your
reply: a copied version goes stale when pdd-kit updates its tools.

[Show the system](../pdd-voice/SKILL.md#show-the-system) in the reply, not in the setup guide. Trace the
host call through any binding to the code being checked. Mark a proposed connection as not yet tested.

In the final response, report what changed, how the host uses the verified code, each command with its
exit code, what is trusted and unproven, and any blocker. `pdd-ship` covers wiring CI, running and
deploying.

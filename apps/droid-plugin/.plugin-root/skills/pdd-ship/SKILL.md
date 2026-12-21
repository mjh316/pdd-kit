---
name: pdd-ship
description: >
  Wire verified code into the project's build, packaging, and CI proof gates, and explain how to run
  the app or use the library for any proof backend. Use for shipping, releasing, deploying, adding CI
  proof gates, building from verified source, or showing how to run a project with verified code, and
  after a proof passes.
license: MIT
---

# Ship verified code and explain how to use it

A proof protects users only when the artifact they run is built from the verified code, and only while
a change that breaks the proof can't ship. This skill wires both into the project's own pipeline.

Start from the project's own build, verification and integration commands: read `DEV_SETUP.md` or its
equivalent first, and reuse its entry points, manifests, build directory and binding arrangement. In-place
backends prove the code where it lives, so what ships is the user's own code with its ghost parts erased,
and its positive SPOTs run in the project's own tests. Keep each TLA+ model beside its source. Exclude
the model and its replay harness from the release artifact. Plans are context, never build targets.

For native Lean, build the actual Lake targets and include every proof module in CI. Follow
[Native Lean projects](../lean4/SKILL.md#native-lean-projects) instead of the backend install,
trust-gate and progress commands. Run the project's integration tests on the artifact you ship.

For each registered backend in scope, `pdd-kit tool <backend> knowledge <source file>` prints its check and prove
commands and, for CI, the install steps, the files the project commits for CI to run, and the checks to
add, from the backend's own definition. If no verified implementation exists, say what is missing; if a
toolchain is missing, set it up with `pdd-setup` without asking.

| Backend | What ships | What CI checks, beside it |
| --- | --- | --- |
| `verus` | The crate itself, its contracts and its spec module erased by the plain build. | Every crate with `[package.metadata.verus]`, with `.github/pdd-kit/trust-gate.mjs verus`: each assumption's `// TRUSTED:` comment, the same items for build and verifier, the SPOTs in the crate's tests. |
| `lemmascript` | The TypeScript itself, `//@` annotations included. | The Lean files regenerated and compared, and built in each package's Lake package (beside its `package.json`) with no `sorry`. |
| `gobra` | The same Go package, built with `go build`. | The CI command from `knowledge` selects packages with a tracked Go annotation, `.gobra` file, `*_spots_test.go` or `*_refute_*.go`. It fails if none qualify. `node .github/pdd-kit/trust-gate.mjs gobra <files>…` checks each selected package and its SPOTs, refuting each false twin separately. Run `go test ./...` in each module to execute the tests. |
| `fstar-fsharp` | The F# Custard extracted from the F* rewrite, `<Module>/fsharp/`, which the F# project references. | The CI command from `knowledge` selects each rewrite whose tracked `<Module>/fsharp/<Module>.fsproj` Custard wrote, and fails if none does. `node .github/pdd-kit/trust-gate.mjs fstar-fsharp <files>…` verifies every module, refuses escape hatches, checks each refuted twin and requires the committed F# to be a fresh extraction; then each extracted project is built with the pinned SDK. Build and test the F# project itself too. |
| `pulse-c` | The annotated C itself, or the C a Pulse rewrite beside it produces. | Each library's `pal.h` copy against the installed PAL's, then PAL and F* on every C file that includes `pal.h`. |
| `pulse-csharp` | The annotated C# itself, `[Lemma]` calls erased. | Every `[Lemma]` erased, then palcs and F* on every C# file that uses PalLang. |
| `tla` | The host's own code, unchanged: the proof is about a model, tied to the code by trace replay tests. | Run TLC on every configuration directly in each `<Module>.model/` folder and in any older units. Replay implementation traces. |

Run the real verifier and the required build and integration checks before declaring the project
ready. A non-zero verifier or build result rules out any readiness, launch or deployment claim. Tests
and skipped verification are not proof, and a passing binding or host test is neither a proof nor a
cross-language equivalence. Report the exact command, directory, exit code and useful output.
Keep `DEV_SETUP.md` to setup instructions: no walkthroughs, logs, coverage, trust decisions or run
results. Preserve approved behavior and contracts, permissions, cancellation, budgets and unrelated
work. Don't launch an application without an explicit run or start request ("show me how to run it"
asks for instructions), and don't deploy or publish without explicit authorization.

## Wire it in

For registered backends, start `ship.build` only after `pdd-prove` records `proved` following both
independent reviews. A checker receipt alone isn't enough. Use the operation's path under `plans/`
without `.md` as its key, preserving casing. Record `ship.build` when you wire the build and `ship.ci`
when you add the CI gate with `pdd-kit tool progress record <key> <step>`.

- **Build and package.** Make the build the project releases from (its release command, package build,
  container image or deployment pipeline) compile the verified implementation into the artifact,
  through the boundary `pdd-setup` chose (a dependency or build step for a same-language host, bindings
  otherwise). The build must fail when the verified code doesn't build, never fall back to an
  unverified copy of the same logic. Don't retune the host's toolchain to fit; keep separate builds
  behind a compiled boundary when they conflict. A Rust crate that depends on `vstd` by git commit can't
  be published to crates.io, which refuses git dependencies: when the release is a crates.io publish,
  say so as a blocker rather than presenting the release as ready.
- **CI gate.** In the project's existing CI, add the backend's install steps (cached by the keys it names)
  and its check, failing the job on a non-zero exit, before any step that publishes or deploys. CI
  needs `pdd-kit` on `PATH` for `pdd-kit tool <backend> install`. For uncached tools, the runner needs
  system `curl` and network access to the pinned public release. Don't add a token for this download.
  The proof steps run the installed tools
  and the checks committed in the project: write each file the knowledge lists
  for CI with the command it names, beside the verified code, and include it in the change; write them
  again whenever pdd-kit or the backend's tools change. Put those steps in the workflow itself, their
  commands as the knowledge prints them, not behind a wrapper script: a wrapper drifts from pdd-kit's
  checks when pdd-kit changes, and reviewers can no longer see what the gate runs. Without CI, add the
  check to the project's build or test entry point and say that nothing enforces the proof yet. Lint each
  workflow file you add or change with the CI system's own linter (for GitHub Actions, `actionlint`): a
  file the CI can't parse fails before any job starts and shows no check on the pull request, so a passing
  pull request needs a run that started and passed, not just no failed check.
- **Setup guide.** Add the build, package and CI commands to `DEV_SETUP.md` or its equivalent. Leave the
  tools' versions to the CI steps and committed checks the knowledge writes, and point to
  `pdd-kit tool <backend> knowledge` for install commands: a version copied into prose, here or in your
  reply, goes stale when pdd-kit updates its tools.

Then check it locally: run the release or package build, confirm the built artifact calls the verified
code (an integration test against it), and run the CI step's commands. Editing CI files doesn't
authorize pushing them or starting a remote run.

For each in-place backend, run `pdd-kit tool <backend> trust-gate --check`. During shipping, a passing
check records `ship.done` when every required gate is current. Check `pdd-kit tool progress show` first
and record `ship.done` yourself if still missing after all checks pass, including for a TLA+-only plan.

## Run, use and deploy

Give concrete usage: for an application, its run command, required configuration names (never secret
values), endpoint if known, and how to stop it; for a library, how to import or link it and call the
verified API, with a small consumer example. Launch only when asked; report a running process by its
identity, output and stop command, never an invented exit code.

Deploy only on an explicit request, through the project's existing infrastructure, environments,
credentials, approvals and rollback path. Confirm unresolved production choices, never create new
infrastructure or deploy to a substitute target, and verify the deployed result before reporting it.

## Final report

Write it as [pdd-voice](../pdd-voice/SKILL.md) says, in [words a newcomer to the project follows](../pdd-voice/SKILL.md#words-from-inside-the-tools).

Lead with the release outcome. [Show the system](../pdd-voice/SKILL.md#show-the-system) as built, from
user action through the shipped entrypoint to the visible result. Label unchecked boundaries. Distinguish
measured performance and accessibility results from proposed targets and untested platforms.

- **Scope and evidence:** each command run, its directory, exit code and key output line.
- **Build and CI wiring:** how the release artifact calls the verified code, what CI installs, and which step gates the proof.
- **Usage:** the run command or the library import and call, even when the request didn't ask: shipping
  isn't done until someone can use what shipped.
- **Limits:** the code the proofs assume works without checking it, and behavior not proven yet, stated once.
- **Launch or deploy**, only if authorized: the running process and its stop command, or the verified deployment.

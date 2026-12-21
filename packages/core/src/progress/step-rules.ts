/**
 * The decisions of a project's verification progress, on plain values, proved with LemmaScript: which words are steps,
 * which step may follow which, how many tries a step may take, who the run waits on, which milestone a step belongs to,
 * when a claim fits its target, how tries move, and which evidence a step must show. progress-rules.ts names the steps
 * and milestones and asks these rules; progress-record.ts reads and writes the record and evidence.ts reads the
 * project's files.
 */

/** Whether `word` is a planning step, one of those before the person approves the plan. */
//@ pure
export function isPlanningStep(word: string): boolean {
  // Note: the call is the function itself, which the contracts that name it rely on.
  //@ ensures \result === isPlanningStep(word)
  return word === "plan.intent" || word === "plan.backend" || word === "plan.spec" || word === "plan.check" || word === "plan.review" || word === "plan.write" || word === "plan.intent-review" || word === "plan.ready";
}

/** Whether `word` is a proving step. */
//@ pure
export function isProvingStep(word: string): boolean {
  // Note: the call is the function itself, which the contracts that name it rely on.
  //@ ensures \result === isProvingStep(word)
  return word === "prove.implement" || word === "prove.attack" || word === "prove.repair";
}

/** Whether `word` is a proof's result. */
//@ pure
export function isResultStep(word: string): boolean {
  // Note: the call is the function itself, which the contracts that name it rely on.
  //@ ensures \result === isResultStep(word)
  return word === "proved" || word === "blocked" || word === "failed";
}

/** Whether `word` is a shipping step. */
//@ pure
export function isShippingStep(word: string): boolean {
  // Note: the call is the function itself, which the contracts that name it rely on.
  //@ ensures \result === isShippingStep(word)
  return word === "ship.build" || word === "ship.ci" || word === "ship.done";
}

/** Whether `word` is a step of a plan: planning, approval, proving, a result or shipping. */
//@ pure
export function isPlanStep(word: string): boolean {
  // Note: the call is the function itself, which the contracts that name it rely on.
  //@ ensures \result === isPlanStep(word)
  return isPlanningStep(word) || word === "approved" || isProvingStep(word) || isResultStep(word) || isShippingStep(word);
}

/** Whether `word` is a step of a backend's setup. */
//@ pure
export function isSetupStep(word: string): boolean {
  // Note: the call is the function itself, which the contracts that name it rely on.
  //@ ensures \result === isSetupStep(word)
  return word === "setup.install" || word === "setup.connect" || word === "setup.ready";
}

/** Whether `word` is a step of inline work, which has no plan. */
//@ pure
export function isQuickStep(word: string): boolean {
  // Note: the call is the function itself, which the contracts that name it rely on.
  //@ ensures \result === isQuickStep(word)
  return word === "quick.checking" || word === "quick.done";
}

/** Whether `word` is any step pdd-kit records. */
export function isStep(word: string): boolean {
  // A step is a plan's, a backend setup's or inline work's, and nothing else is
  //@ ensures \result <==> (isPlanStep(word) || isSetupStep(word) || isQuickStep(word))
  return isPlanStep(word) || isSetupStep(word) || isQuickStep(word);
}

/**
 * Why a plan can't move from its step `current` ("" when it has none) to `next`, or "" when it can. Planning steps may
 * follow any step, since a contract can change at any time and changing it sends the plan back to planning, which needs
 * approval again.
 */
export function transitionRefusal(current: string, next: string): string {
  // A plan needs approval before proving, a review round before proved, and proved before shipping. Planning can resume at any step
  //@ ensures \result === "" <==> (isPlanningStep(next) || (next === "approved" && current === "plan.ready") || (isProvingStep(next) && (current === "approved" || isProvingStep(current))) || (isResultStep(next) && isProvingStep(current) && (next !== "proved" || current === "prove.attack")) || (isShippingStep(next) && (current === "proved" || isShippingStep(current))))
  // Note: the reason each refusal gives.
  //@ ensures \result === (isPlanningStep(next) ? "" : next === "approved" ? (current === "plan.ready" ? "" : "the plan isn't waiting for approval: record plan.ready first, which needs the plan to pass pdd-kit tool plan check and start with Status: ready to prove") : isProvingStep(next) ? (current === "approved" || isProvingStep(current) ? "" : "proving starts only after the person approves the plan: record approved once they say to prove it") : next === "proved" && current !== "prove.attack" ? "record prove.attack --try N and finish both independent reviews in that round before recording proved" : isResultStep(next) ? (isProvingStep(current) ? "" : "a proof's result follows proving: record prove.implement first") : isShippingStep(next) ? (current === "proved" || isShippingStep(current) ? "" : "shipping follows a passing proof: record proved first") : "pdd-kit has no step " + next)
  if (isPlanningStep(next)) return "";
  if (next === "approved") {
    if (current === "plan.ready") return "";
    return "the plan isn't waiting for approval: record plan.ready first, which needs the plan to pass pdd-kit tool plan check and start with Status: ready to prove";
  }
  if (isProvingStep(next)) {
    if (current === "approved" || isProvingStep(current)) return "";
    return "proving starts only after the person approves the plan: record approved once they say to prove it";
  }
  if (next === "proved" && current !== "prove.attack") return "record prove.attack --try N and finish both independent reviews in that round before recording proved";
  if (isResultStep(next)) {
    if (isProvingStep(current)) return "";
    return "a proof's result follows proving: record prove.implement first";
  }
  if (isShippingStep(next)) {
    if (current === "proved" || isShippingStep(current)) return "";
    return "shipping follows a passing proof: record proved first";
  }
  return "pdd-kit has no step " + next;
}

/** The kind of try `step` counts: "review" for plan.review, "attack" for prove.attack, and "" for any other. */
export function tryKindOf(step: string): string {
  // Only the reviewers' step counts review tries and only the attackers' step counts attack tries
  //@ ensures \result === (step === "plan.review" ? "review" : step === "prove.attack" ? "attack" : "")
  if (step === "plan.review") return "review";
  if (step === "prove.attack") return "attack";
  return "";
}

/** How many tries of `kind` a plan may take before the skills stop and ask the person: 5 reviews, 10 attacks. */
//@ pure
export function tryCap(kind: string): number {
  // Note: the call is the function itself, which the contracts that name it rely on.
  //@ ensures \result === tryCap(kind)
  return kind === "review" ? 5 : 10;
}

/**
 * Why try `count` of `kind` can't follow `previous` tries, or "" when it can. A try may start over at 1, repeat the last
 * one, or be the next one, up to the cap.
 */
export function tryRefusal(kind: string, previous: number, count: number): string {
  // A try is refused unless it is from 1 up to its cap, 5 reviews and 10 attacks, and starts over at 1, repeats the last try or is the next one
  //@ ensures \result === "" <==> (1 <= count && count <= tryCap(kind) && (count === 1 || count === previous || count === previous + 1))
  // Note: the reason each refusal gives.
  //@ ensures \result === (count < 1 ? "--try takes a whole number from 1, not " + count : count > tryCap(kind) ? (kind === "review" ? "reviewers get" : "security testing gets") + " at most " + tryCap(kind) + " tries, and this is try " + count + ": stop and ask the person how to go on" : count !== 1 && count !== previous && count !== previous + 1 ? "try " + count + " doesn't follow try " + previous + ": the next try is " + (previous + 1) : "")
  if (count < 1) return "--try takes a whole number from 1, not " + count;
  if (count > tryCap(kind)) return (kind === "review" ? "reviewers get" : "security testing gets") + " at most " + tryCap(kind) + " tries, and this is try " + count + ": stop and ask the person how to go on";
  if (count !== 1 && count !== previous && count !== previous + 1) return "try " + count + " doesn't follow try " + previous + ": the next try is " + (previous + 1);
  return "";
}

/** Who the run waits on at `step`: "reviewers", "attackers", "you", "tools", "nobody" or "agent". */
export function waitingOn(step: string): string {
  // Who the run waits on depends on its step alone: reviewers at plan.review, attackers at prove.attack, you to read, approve or unblock, tools while installing, nobody when done, else the agent
  //@ ensures \result === (step === "plan.review" ? "reviewers" : step === "prove.attack" ? "attackers" : step === "plan.intent-review" || step === "plan.ready" || step === "blocked" || step === "failed" ? "you" : step === "setup.install" ? "tools" : step === "ship.done" || step === "quick.done" ? "nobody" : "agent")
  if (step === "plan.review") return "reviewers";
  if (step === "prove.attack") return "attackers";
  if (step === "plan.intent-review" || step === "plan.ready" || step === "blocked" || step === "failed") return "you";
  if (step === "setup.install") return "tools";
  if (step === "ship.done" || step === "quick.done") return "nobody";
  return "agent";
}

/** The index of the milestone a plan's checklist shows `step` under, 0 to 7, or -1 for a word that isn't a plan's step. */
export function milestoneOf(step: string): number {
  // Each of a plan's steps belongs to one of the eight milestones, in the order a plan goes through them, and nothing else belongs to any
  //@ ensures \result === (step === "plan.intent" || step === "plan.backend" ? 0 : step === "plan.spec" || step === "plan.check" ? 1 : step === "plan.review" ? 2 : step === "plan.write" || step === "plan.intent-review" ? 3 : step === "plan.ready" || step === "approved" ? 4 : step === "prove.implement" ? 5 : step === "prove.attack" || step === "prove.repair" || isResultStep(step) ? 6 : isShippingStep(step) ? 7 : -1)
  //@ ensures isPlanStep(step) <==> (0 <= \result && \result <= 7)
  if (step === "plan.intent" || step === "plan.backend") return 0;
  if (step === "plan.spec" || step === "plan.check") return 1;
  if (step === "plan.review") return 2;
  if (step === "plan.write" || step === "plan.intent-review") return 3;
  if (step === "plan.ready" || step === "approved") return 4;
  if (step === "prove.implement") return 5;
  if (step === "prove.attack" || step === "prove.repair" || isResultStep(step)) return 6;
  if (isShippingStep(step)) return 7;
  return -1;
}

/** Whether the milestone holding `step` is finished once the plan reaches `step`. */
export function finishesMilestone(step: string): boolean {
  // Only approval, a passing proof and a finished ship finish their milestone
  //@ ensures \result <==> (step === "approved" || step === "proved" || step === "ship.done")
  return step === "approved" || step === "proved" || step === "ship.done";
}

/**
 * Why a claim that the plan `slug` reached `step` doesn't fit, or "" when it does: `slugOk` is whether `slug` is a
 * plan's slug, `current` the plan's step ("" for none), `previousTries` its tries of the kind `step` counts,
 * `tryGiven` and `count` the claim's --try, `backendGiven` whether it names a backend, and `noteGiven` whether it gives
 * a note that isn't blank.
 */
export function planClaimRefusal(slugOk: boolean, slug: string, step: string, current: string, previousTries: number, tryGiven: boolean, count: number, backendGiven: boolean, noteGiven: boolean): string {
  // A plan's claim fits only a plan's step that follows its current one, with a try exactly when the step counts tries and within its rule, a backend for plan.backend and a reason for blocked or failed
  //@ ensures \result === "" <==> (slugOk && isPlanStep(step) && transitionRefusal(current, step) === "" && (tryKindOf(step) !== "" ? tryGiven && tryRefusal(tryKindOf(step), previousTries, count) === "" : !tryGiven) && (step !== "plan.backend" || backendGiven) && ((step !== "blocked" && step !== "failed") || noteGiven))
  // Note: the reason each refusal gives, the first that holds.
  //@ ensures \result === (!slugOk ? "\"" + slug + "\" isn't an operation path: use the path under plans/ without .md" : !isPlanStep(step) ? (isSetupStep(step) ? step + " belongs to a backend's setup: record it with --setup BACKEND" : step + " belongs to inline work: record it with --quick") : transitionRefusal(current, step) !== "" ? transitionRefusal(current, step) : tryKindOf(step) !== "" && !tryGiven ? step + " counts tries: give the try with --try N" : tryKindOf(step) !== "" && tryRefusal(tryKindOf(step), previousTries, count) !== "" ? tryRefusal(tryKindOf(step), previousTries, count) : tryKindOf(step) === "" && tryGiven ? step + " counts no tries, so it takes no --try" : step === "plan.backend" && !backendGiven ? "plan.backend names the backend the plan chose: give it with --backend BACKEND" : (step === "blocked" || step === "failed") && !noteGiven ? step + " says why: give the reason with --note TEXT" : "")
  if (!slugOk) return "\"" + slug + "\" isn't an operation path: use the path under plans/ without .md";
  if (!isPlanStep(step)) {
    if (isSetupStep(step)) return step + " belongs to a backend's setup: record it with --setup BACKEND";
    return step + " belongs to inline work: record it with --quick";
  }
  const moved = transitionRefusal(current, step);
  if (moved !== "") return moved;
  const kind = tryKindOf(step);
  if (kind !== "") {
    if (!tryGiven) return step + " counts tries: give the try with --try N";
    const tried = tryRefusal(kind, previousTries, count);
    if (tried !== "") return tried;
  } else if (tryGiven) return step + " counts no tries, so it takes no --try";
  if (step === "plan.backend" && !backendGiven) return "plan.backend names the backend the plan chose: give it with --backend BACKEND";
  if ((step === "blocked" || step === "failed") && !noteGiven) return step + " says why: give the reason with --note TEXT";
  return "";
}

/** Why a claim that a backend's setup reached `step` doesn't fit, or "" when it does: `tryGiven` is whether it gives a --try. */
export function setupClaimRefusal(step: string, tryGiven: boolean): string {
  // A backend's setup takes only its own steps, and never a try
  //@ ensures \result === "" <==> (isSetupStep(step) && !tryGiven)
  //@ ensures \result === (!isSetupStep(step) ? "a backend's setup records only setup.install, setup.connect, setup.ready, not " + step : tryGiven ? step + " counts no tries, so it takes no --try" : "")
  if (!isSetupStep(step)) return "a backend's setup records only setup.install, setup.connect, setup.ready, not " + step;
  if (tryGiven) return step + " counts no tries, so it takes no --try";
  return "";
}

/** Why a claim that inline work reached `step` doesn't fit, or "" when it does: `tryGiven` is whether it gives a --try. */
export function quickClaimRefusal(step: string, tryGiven: boolean): string {
  // Inline work takes only its own steps, and never a try
  //@ ensures \result === "" <==> (isQuickStep(step) && !tryGiven)
  //@ ensures \result === (!isQuickStep(step) ? "inline work records only quick.checking and quick.done, not " + step : tryGiven ? step + " counts no tries, so it takes no --try" : "")
  if (!isQuickStep(step)) return "inline work records only quick.checking and quick.done, not " + step;
  if (tryGiven) return step + " counts no tries, so it takes no --try";
  return "";
}

/** A plan's counts of reviewer and attacker tries. */
export type Tries = { review: number; attack: number };

/**
 * A plan's tries once a claim reaches `step`: the claim's try `count`, when it gives one (`tryGiven`), becomes the count
 * of the kind the step counts; approval sets the reviews back to 0, and a proof's result the attacks.
 */
export function triesAfter(step: string, tryGiven: boolean, count: number, review: number, attack: number): Tries {
  // A claim's try sets the count of the kind its step counts, approval sets reviews back to 0 and a proof's result sets attacks back to 0, and nothing else moves them
  //@ ensures \result.review === (step === "approved" ? 0 : step === "plan.review" && tryGiven ? count : review)
  //@ ensures \result.attack === (isResultStep(step) ? 0 : step === "prove.attack" && tryGiven ? count : attack)
  const reviews = step === "approved" ? 0 : step === "plan.review" && tryGiven ? count : review;
  const attacks = isResultStep(step) ? 0 : step === "prove.attack" && tryGiven ? count : attack;
  return { review: reviews, attack: attacks };
}

/**
 * The evidence a claim must show before it is recorded: "plan-ready" for a plan's plan.ready, "proved" for its proved,
 * "shipped" for its ship.done, "setup-ready" for a backend's setup.ready, and "" for any other step, which needs none
 * beyond the rules above. `target` is "plan", "setup" or "quick".
 */
export function evidenceNeeded(target: string, step: string): string {
  // Each of plan.ready, proved, ship.done and setup.ready is checked against its own evidence before it is recorded, and no other step needs evidence
  //@ ensures \result === (target === "plan" && step === "plan.ready" ? "plan-ready" : target === "plan" && step === "proved" ? "proved" : target === "plan" && step === "ship.done" ? "shipped" : target === "setup" && step === "setup.ready" ? "setup-ready" : "")
  if (target === "plan") {
    if (step === "plan.ready") return "plan-ready";
    if (step === "proved") return "proved";
    if (step === "ship.done") return "shipped";
    return "";
  }
  if (target === "setup" && step === "setup.ready") return "setup-ready";
  return "";
}

/**
 * What a backend's last run of a tool shows: "none" when no run is recorded (`found` false), "failed" when it exited
 * other than 0, "stale" when the project's files changed since (`sameFiles` false), "uncovered" when the passing runs'
 * targets leave a file the plan proves unchecked (`covered` false), and "" when it passed on the files as they are.
 */
export function receiptProblem(found: boolean, exitCode: number, sameFiles: boolean, covered: boolean): string {
  // A run shows a step only when it is recorded, exited 0, ran on the files as they are now and checked every file the plan proves
  //@ ensures \result === "" <==> (found && exitCode === 0 && sameFiles && covered)
  //@ ensures \result === (!found ? "none" : exitCode !== 0 ? "failed" : !sameFiles ? "stale" : !covered ? "uncovered" : "")
  if (!found) return "none";
  if (exitCode !== 0) return "failed";
  if (!sameFiles) return "stale";
  if (!covered) return "uncovered";
  return "";
}

/** The fingerprint of the project's files a receipt records: `worktree` for a run that exited 0, and "" for any other. */
export function recordedWorktree(exitCode: number, worktree: string): string {
  // A receipt records the files' fingerprint only for a run that passed, so a failed run's receipt matches no files
  //@ ensures \result === (exitCode === 0 ? worktree : "")
  if (exitCode === 0) return worktree;
  return "";
}

/**
 * Whether a gate's target covers `unit`, a file the plan proves, both as paths from the project's top with `/` between
 * names: the target is that file, a folder holding it (`folder`, "" for the top), or a file whose path without its
 * extension, `stem`, the unit's continues with a `.` in the same folder, as src/x.ts covers src/x.spec.lean.
 */
export function covers(target: string, folder: boolean, stem: string, unit: string): boolean {
  // A target covers a file when it is the file, a folder holding it, or a file it shares its name with up to a dot in the same folder, as x.ts covers x.spec.lean
  //@ ensures \result === (unit === target || (folder ? (target === "" || unit.slice(0, target.length + 1) === target + "/") : (stem !== "" && unit.slice(0, stem.length + 1) === stem + "." && unit.slice(stem.length + 1).indexOf("/") < 0)))
  if (unit === target) return true;
  if (folder) return target === "" || unit.slice(0, target.length + 1) === target + "/";
  return stem !== "" && unit.slice(0, stem.length + 1) === stem + "." && unit.slice(stem.length + 1).indexOf("/") < 0;
}

export function gateStep(gate: string, current: string): string {
  // Each gate records only its own step, and only from the steps before it in its stage
  //@ ensures \result === (gate === "plan check" && (current === "plan.intent" || current === "plan.backend" || current === "plan.spec") ? "plan.check" : gate === "trust-gate" && (current === "ship.build" || current === "ship.ci") ? "ship.done" : gate === "ready" && current !== "setup.ready" ? "setup.ready" : "")
  // A plan's step that a gate records may follow the plan's step, and never moves the plan back to an earlier milestone
  //@ ensures \result === "" || \result === "setup.ready" || (transitionRefusal(current, \result) === "" && milestoneOf(current) <= milestoneOf(\result))
  // Recording a gate's step once leaves the same gate no step to record again
  //@ ensures \result === "" || (\result !== current && gateStep(gate, \result) === "")
  if (gate === "plan check" && (current === "plan.intent" || current === "plan.backend" || current === "plan.spec")) return "plan.check";
  if (gate === "trust-gate" && (current === "ship.build" || current === "ship.ci")) return "ship.done";
  if (gate === "ready" && current !== "setup.ready") return "setup.ready";
  return "";
}

/** Whether a proof passed on the same readable files, both across its run and when the receipt is used. */
export function currentProof(exitCode: number, saved: string, now: string): boolean {
  // A proof counts only when it passed and both fingerprints are present and equal
  //@ ensures \result <==> (exitCode === 0 && saved === now && now !== "")
  if (saved === "") return false;
  return recordedWorktree(exitCode, now) === saved;
}

/** Applied both to the plan's backends that contributed a file and to the files their current runs covered together. */
export function allCovered(required: readonly string[], checked: readonly string[]): boolean {
  //@ type i nat
  // Coverage needs a nonempty list and a match for every required name, not merely the same number of names
  //@ ensures \result <==> (required.length > 0 && forall(k: nat, k < required.length ==> checked.includes(required[k])))
  let i = 0;
  while (i < required.length && checked.includes(required[i]!)) {
    //@ invariant i <= required.length
    //@ invariant forall(k: nat, k < i ==> checked.includes(required[k]))
    //@ decreases required.length - i
    i = i + 1;
  }
  return i > 0 && i === required.length;
}

/** The tool that writes a backend's proof receipt. */
export function proofToolOf(backend: string): string {
  // Note: the reader and the rule that credits the writer must agree on the tool.
  //@ ensures \result === (backend === "tla" ? "tlc" : "trust")
  return backend === "tla" ? "tlc" : "trust";
}

export function backendGate(tool: string, args: readonly string[], exitCode: number, inProject: boolean, recorded: boolean): string {
  // Only a passing setup check with a receipt or a passing trust gate check for this project can advance progress
  //@ ensures \result === "ready" <==> (inProject && exitCode === 0 && recorded && tool === "ready")
  //@ ensures \result === "trust-gate" <==> (inProject && exitCode === 0 && tool === "trust-gate" && args.includes("--check"))
  //@ ensures \result === "" || \result === "ready" || \result === "trust-gate"
  if (exitCode !== 0 || !inProject) return "";
  if (tool === "trust-gate" && args.includes("--check")) return tool;
  if (recorded && tool === "ready") return tool;
  return "";
}

/** Whether this gate concerns this plan. Its subject is the checked plan's slug or the backend that ran. */
export function planGate(gate: string, subject: string, slug: string, backends: readonly string[]): boolean {
  // A plan check concerns only the named plan, a trust gate only plans using that backend, and a setup check no plan
  //@ ensures \result <==> ((gate === "plan check" && subject === slug) || (gate === "trust-gate" && exists(i: nat, i < backends.length && backends[i] === subject)))
  if (gate === "plan check") return subject === slug;
  if (gate === "trust-gate") return backends.includes(subject);
  return false;
}

/** Credit a source target, given its stem, the module path lsc names and the closest Cargo package containing the linked file ("" at the top). */
export function sourceCovers(backend: string, target: string, folder: boolean, stem: string, unit: string, crate: string, lean: string): boolean {
  // Only Verus covers folders, only for Rust in the same crate; other source gates cover their exact inputs (an F* rewrite's .fst and .fsti for fstar-fsharp) and LemmaScript's own Lean files
  //@ ensures \result <==> ((backend === "verus" && unit.length >= 3 && unit.slice(unit.length - 3, unit.length) === ".rs" && (folder ? covers(target, true, "", unit) && covers(crate, true, "", target) : unit === target)) || (!folder && stem !== "" && ((backend === "lemmascript" && (target === stem + ".ts" || target === stem + ".mts" || target === stem + ".cts") && (unit === target || (lean !== "" && (unit === lean + ".types.lean" || unit === lean + ".def.lean" || unit === lean + ".spec.lean" || unit === lean + ".proof.lean")))) || (backend === "pulse-c" && (target === stem + ".c" || target === stem + ".h") && unit === target) || (backend === "pulse-csharp" && target === stem + ".cs" && unit === target) || (backend === "gobra" && (target === stem + ".go" || target === stem + ".gobra") && unit === target) || (backend === "fstar-fsharp" && (target === stem + ".fst" || target === stem + ".fsti") && unit === target))))
  if (backend === "verus") {
    if (unit.length < 3 || unit.slice(unit.length - 3, unit.length) !== ".rs") return false;
    if (!folder) return unit === target;
    return covers(crate, true, "", target) && covers(target, true, "", unit);
  }
  if (folder || stem === "") return false;
  if (backend === "pulse-c") return unit === target && (target === stem + ".c" || target === stem + ".h");
  if (backend === "pulse-csharp") return unit === target && target === stem + ".cs";
  if (backend === "gobra") return unit === target && (target === stem + ".go" || target === stem + ".gobra");
  if (backend === "fstar-fsharp") return unit === target && (target === stem + ".fst" || target === stem + ".fsti");
  if (backend !== "lemmascript") return false;
  if (target !== stem + ".ts" && target !== stem + ".mts" && target !== stem + ".cts") return false;
  return unit === target || (lean !== "" && (unit === lean + ".types.lean" || unit === lean + ".def.lean" || unit === lean + ".spec.lean" || unit === lean + ".proof.lean"));
}

/** The configuration proved by a current passing pair, given the spec path without its extension, or "". */
export function checkedConfig(spec: string, config: string, stem: string): string {
  // A TLC run credits only the configuration with its own same-named module beside it, never another pair in that folder
  //@ ensures \result !== "" <==> (stem !== "" && spec === stem + ".tla" && config === stem + ".cfg")
  //@ ensures \result === "" || \result === config
  if (stem === "" || spec !== stem + ".tla") return "";
  if (config !== stem + ".cfg") return "";
  return config;
}

// The spot functions sit here, beside the helpers the contracts name: lsc writes an imported function's contract into the
// tests module without those helpers, so a spot there couldn't build. step-rules.test.ts runs them in Node, and its
// refuted spots claim a wrong answer from a spot's proved contract.

// pdd_spot: proving before approval is refused.
//@ ensures \result === "proving starts only after the person approves the plan: record approved once they say to prove it"
export function spotProvingBeforeApproval(): string {
  return transitionRefusal("plan.write", "prove.implement");
}

// pdd_spot: approval follows plan.ready.
//@ ensures \result === ""
export function spotApprovalFromReady(): string {
  return transitionRefusal("plan.ready", "approved");
}

// pdd_spot: approval anywhere else is refused.
//@ ensures \result === "the plan isn't waiting for approval: record plan.ready first, which needs the plan to pass pdd-kit tool plan check and start with Status: ready to prove"
export function spotApprovalElsewhere(): string {
  return transitionRefusal("plan.review", "approved");
}

// pdd_spot: a planning step may follow a proof.
//@ ensures \result === ""
export function spotPlanningAnytime(): string {
  return transitionRefusal("proved", "plan.spec");
}

// pdd_spot: implementation alone cannot finish a proof.
//@ ensures \result === "record prove.attack --try N and finish both independent reviews in that round before recording proved"
export function spotNeedsReview(): string {
  return transitionRefusal("prove.implement", "proved");
}

// pdd_spot: a repair needs another review.
//@ ensures \result === "record prove.attack --try N and finish both independent reviews in that round before recording proved"
export function spotRepairNeedsReview(): string {
  return transitionRefusal("prove.repair", "proved");
}

// pdd_spot: the agent can report success after independent review.
//@ ensures \result === ""
export function spotResultAfterProving(): string {
  return transitionRefusal("prove.attack", "proved");
}

// pdd_spot: shipping before a passing proof is refused.
//@ ensures \result === "shipping follows a passing proof: record proved first"
export function spotShipBeforeProved(): string {
  return transitionRefusal("prove.repair", "ship.build");
}

// pdd_spot: shipping follows a passing proof.
//@ ensures \result === ""
export function spotShipAfterProved(): string {
  return transitionRefusal("proved", "ship.build");
}

// pdd_spot: a sixth review try is refused.
//@ ensures \result === "reviewers get at most 5 tries, and this is try 6: stop and ask the person how to go on"
export function spotReviewCap(): string {
  return tryRefusal("review", 5, 6);
}

// pdd_spot: a tenth attack try follows the ninth.
//@ ensures \result === ""
export function spotAttackTenth(): string {
  return tryRefusal("attack", 9, 10);
}

// pdd_spot: an eleventh attack try is refused.
//@ ensures \result === "security testing gets at most 10 tries, and this is try 11: stop and ask the person how to go on"
export function spotAttackCap(): string {
  return tryRefusal("attack", 10, 11);
}

// pdd_spot: a try that skips one is refused.
//@ ensures \result === "try 3 doesn't follow try 1: the next try is 2"
export function spotTrySkips(): string {
  return tryRefusal("review", 1, 3);
}

// pdd_spot: a try may repeat the last one.
//@ ensures \result === ""
export function spotTryRepeats(): string {
  return tryRefusal("review", 2, 2);
}

// pdd_spot: a try may start over at 1.
//@ ensures \result === ""
export function spotTryStartsOver(): string {
  return tryRefusal("review", 4, 1);
}

// pdd_spot: a try below 1 is refused.
//@ ensures \result === "--try takes a whole number from 1, not 0"
export function spotTryZero(): string {
  return tryRefusal("attack", 0, 0);
}

// pdd_spot: approval waits on you.
//@ ensures \result === "you"
export function spotWaitingOnYou(): string {
  return waitingOn("plan.ready");
}

// pdd_spot: reviews wait on the reviewers.
//@ ensures \result === "reviewers"
export function spotWaitingOnReviewers(): string {
  return waitingOn("plan.review");
}

// pdd_spot: writing the proof waits on the agent.
//@ ensures \result === "agent"
export function spotWaitingOnAgent(): string {
  return waitingOn("prove.implement");
}

// pdd_spot: security testing waits on the attackers.
//@ ensures \result === "attackers"
export function spotWaitingOnAttackers(): string {
  return waitingOn("prove.attack");
}

// pdd_spot: installing a backend waits on the tools.
//@ ensures \result === "tools"
export function spotWaitingOnTools(): string {
  return waitingOn("setup.install");
}

// pdd_spot: a shipped plan waits on nobody.
//@ ensures \result === "nobody"
export function spotWaitingOnNobody(): string {
  return waitingOn("ship.done");
}

// pdd_spot: approval finishes its milestone.
//@ ensures \result === true
export function spotApprovalFinishes(): boolean {
  return finishesMilestone("approved");
}

// pdd_spot: a blocked proof finishes no milestone.
//@ ensures \result === false
export function spotBlockedFinishesNothing(): boolean {
  return finishesMilestone("blocked");
}

// pdd_spot: a blocked proof sits under security testing.
//@ ensures \result === 6
export function spotMilestoneResult(): number {
  return milestoneOf("blocked");
}

// pdd_spot: a setup step has no plan milestone.
//@ ensures \result === -1
export function spotMilestoneNotAStep(): number {
  return milestoneOf("setup.ready");
}

// pdd_spot: a review claim needs its try.
//@ ensures \result === "plan.review counts tries: give the try with --try N"
export function spotClaimNeedsTry(): string {
  return planClaimRefusal(true, "refunds", "plan.review", "plan.check", 0, false, 0, false, false);
}

// pdd_spot: a blocked claim needs its reason.
//@ ensures \result === "blocked says why: give the reason with --note TEXT"
export function spotClaimNoteForBlocked(): string {
  return planClaimRefusal(true, "refunds", "blocked", "prove.attack", 0, false, 0, false, false);
}

// pdd_spot: a path outside the plan tree is refused.
//@ ensures \result === "\"../refunds\" isn't an operation path: use the path under plans/ without .md"
export function spotClaimBadSlug(): string {
  return planClaimRefusal(false, "../refunds", "plan.intent", "", 0, false, 0, false, false);
}

// pdd_spot: a first attack after writing the proof fits.
//@ ensures \result === ""
export function spotClaimFits(): string {
  return planClaimRefusal(true, "refunds", "prove.attack", "prove.implement", 0, true, 1, false, false);
}

// pdd_spot: a setup claim takes no try.
//@ ensures \result === "setup.ready counts no tries, so it takes no --try"
export function spotSetupClaimTry(): string {
  return setupClaimRefusal("setup.ready", true);
}

// pdd_spot: inline work may finish.
//@ ensures \result === ""
export function spotQuickClaim(): string {
  return quickClaimRefusal("quick.done", false);
}

// pdd_spot: proved needs a passing proof run.
//@ ensures \result === "proved"
export function spotEvidenceForProved(): string {
  return evidenceNeeded("plan", "proved");
}

// pdd_spot: approval needs no evidence beyond plan.ready.
//@ ensures \result === ""
export function spotEvidenceForApproved(): string {
  return evidenceNeeded("plan", "approved");
}

// pdd_spot: setup.ready needs a passing ready check.
//@ ensures \result === "setup-ready"
export function spotEvidenceForSetupReady(): string {
  return evidenceNeeded("setup", "setup.ready");
}

// pdd_spot: a run on files that changed since is stale.
//@ ensures \result === "stale"
export function spotReceiptStale(): string {
  return receiptProblem(true, 0, false, true);
}

// pdd_spot: a run that exited 1 failed.
//@ ensures \result === "failed"
export function spotReceiptFailed(): string {
  return receiptProblem(true, 1, true, true);
}

// pdd_spot: a passing run on the files as they are passes.
//@ ensures \result === ""
export function spotReceiptPasses(): string {
  return receiptProblem(true, 0, true, true);
}

// pdd_spot: ship.ci is a step.
//@ ensures \result === true
export function spotIsStep(): boolean {
  return isStep("ship.ci");
}

// pdd_spot: plan.done is no step.
//@ ensures \result === false
export function spotNotAStep(): boolean {
  return isStep("plan.done");
}

// pdd_spot: approval sets the reviews back to 0.
//@ ensures \result === 0
export function spotTriesResetOnApproval(): number {
  const tries = triesAfter("approved", false, 0, 3, 0);
  return tries.review;
}

// pdd_spot: an attack's try becomes the count.
//@ ensures \result === 4
export function spotTriesTakeTheTry(): number {
  const tries = triesAfter("prove.attack", true, 4, 0, 3);
  return tries.attack;
}

// pdd_spot: a failed proof sets the attacks back to 0.
//@ ensures \result === 0
export function spotTriesResetOnResult(): number {
  const tries = triesAfter("failed", false, 0, 0, 7);
  return tries.attack;
}

// pdd_spot: a passing run that left a file the plan proves unchecked shows it uncovered.
//@ ensures \result === "uncovered"
export function spotReceiptUncovered(): string {
  return receiptProblem(true, 0, true, false);
}

// pdd_spot: a failed run records no fingerprint.
//@ ensures \result === ""
export function spotFailedRunNoFingerprint(): string {
  return recordedWorktree(1, "f00d");
}

// pdd_spot: a passing run records the files' fingerprint.
//@ ensures \result === "f00d"
export function spotPassingRunFingerprint(): string {
  return recordedWorktree(0, "f00d");
}

// pdd_spot: a file covers itself.
//@ ensures \result === true
export function spotFileCoversItself(): boolean {
  return covers("src/a.ts", false, "src/a", "src/a.ts");
}

// pdd_spot: a file covers its proof's files beside it.
//@ ensures \result === true
export function spotFileCoversItsSpec(): boolean {
  return covers("src/a.ts", false, "src/a", "src/a.spec.lean");
}

// pdd_spot: a file doesn't cover another file.
//@ ensures \result === false
export function spotFileMissesOther(): boolean {
  return covers("src/a.ts", false, "src/a", "src/ab.ts");
}

// pdd_spot: a file doesn't cover a file in a folder named like it.
//@ ensures \result === false
export function spotFileMissesFolderLikeIt(): boolean {
  return covers("src/a.ts", false, "src/a", "src/a.d/b.ts");
}

// pdd_spot: a folder covers a file in it.
//@ ensures \result === true
export function spotFolderCoversFileIn(): boolean {
  return covers("models/tla/Handshake", true, "", "models/tla/Handshake/HandshakeSpec.tla");
}

// pdd_spot: a folder doesn't cover a folder named like it.
//@ ensures \result === false
export function spotFolderMissesSibling(): boolean {
  return covers("models/tla/Hand", true, "", "models/tla/Handshake/HandshakeSpec.tla");
}

// pdd_spot: the project's top covers every file.
//@ ensures \result === true
export function spotTopCoversAll(): boolean {
  return covers("", true, "", "crates/a/src/lib.rs");
}

// pdd_spot: a passing plan check records plan.check while the contracts are written.
//@ ensures \result === "plan.check"
export function spotGatePlanCheck(): string {
  return gateStep("plan check", "plan.spec");
}

// pdd_spot: a passing plan check never moves a plan that is proving back to planning.
//@ ensures \result === ""
export function spotGatePlanCheckKeepsProving(): string {
  return gateStep("plan check", "prove.implement");
}

// pdd_spot: a passing trust check leaves a repair open for another review.
//@ ensures \result === ""
export function spotGateTrustKeepsRepair(): string {
  return gateStep("trust", "prove.repair");
}

// pdd_spot: a passing trust account records nothing before the person approves the plan.
//@ ensures \result === ""
export function spotGateTrustBeforeApproval(): string {
  return gateStep("trust", "plan.ready");
}

// pdd_spot: a current trust gate records ship.done while CI is wired.
//@ ensures \result === "ship.done"
export function spotGateShips(): string {
  return gateStep("trust-gate", "ship.ci");
}

// pdd_spot: a passing ready check records setup.ready once.
//@ ensures \result === ""
export function spotGateReadyOnce(): string {
  return gateStep("ready", "setup.ready");
}

// pdd_spot: a passing trust check cannot finish an active review.
//@ ensures \result === ""
export function spotGateTrustKeepsReview(): string {
  return gateStep("trust", "prove.attack");
}

// pdd_spot: a passing run on identical readable files counts.
//@ ensures \result === true
export function spotProofCurrent(): boolean {
  return currentProof(0, "ab12", "ab12");
}

// pdd_spot: a passing run on changed files does not count.
//@ ensures \result === false
export function spotProofChanged(): boolean {
  return currentProof(0, "ab12", "ab13");
}

// pdd_spot: two missing fingerprints cannot show a proof current.
//@ ensures \result === false
export function spotProofUnreadable(): boolean {
  return currentProof(0, "", "");
}

// pdd_spot: separate runs cover both files in either order.
//@ ensures \result === true
export function spotCoverageTogether(): boolean {
  return allCovered(["lib.rs", "app.ts"], ["app.ts", "lib.rs"]);
}

// pdd_spot: two checks of one file do not cover the other file.
//@ ensures \result === false
export function spotCoverageGap(): boolean {
  return allCovered(["lib.rs", "app.ts"], ["lib.rs", "lib.rs"]);
}

// pdd_spot: an empty list is not evidence.
//@ ensures \result === false
export function spotCoverageEmpty(): boolean {
  return allCovered([], ["lib.rs"]);
}

// pdd_spot: a passing TLC run supplies evidence but does not finish review.
//@ ensures \result === ""
export function spotTlcLeavesReview(): string {
  return backendGate("tlc", ["Safety.tla"], 0, true, true);
}

// pdd_spot: a passing ready check with a receipt is a setup gate.
//@ ensures \result === "ready"
export function spotReadyCounts(): string {
  return backendGate("ready", [], 0, true, true);
}

// pdd_spot: a trust receipt does not finish review.
//@ ensures \result === ""
export function spotTrustLeavesReview(): string {
  return backendGate("trust", [], 0, true, true);
}

// pdd_spot: writing a trust gate does not check it.
//@ ensures \result === ""
export function spotGateWrite(): string {
  return backendGate("trust-gate", [], 0, true, false);
}

// pdd_spot: a trust gate check concerns a plan using the backend among several.
//@ ensures \result === true
export function spotPlanBackend(): boolean {
  return planGate("trust-gate", "tla", "refunds", ["verus", "tla"]);
}

// pdd_spot: checking a slug that names a backend does not check that backend’s plans.
//@ ensures \result === false
export function spotWrongPlan(): boolean {
  return planGate("plan check", "verus", "refunds", ["verus"]);
}

// pdd_spot: a crate covers one of its Rust files.
//@ ensures \result === true
export function spotCrateRust(): boolean {
  return sourceCovers("verus", "crate", true, "", "crate/src/lib.rs", "crate", "");
}

// pdd_spot: a root crate does not cover a TypeScript source.
//@ ensures \result === false
export function spotCrateOtherLanguage(): boolean {
  return sourceCovers("verus", "", true, "", "lib.ts", "", "");
}

// pdd_spot: a root crate does not cover another package below it.
//@ ensures \result === false
export function spotNestedCrate(): boolean {
  return sourceCovers("verus", "", true, "", "nested/lib.rs", "nested", "");
}

// pdd_spot: a named Rust file does not cover another file with its stem.
//@ ensures \result === false
export function spotScopedRust(): boolean {
  return sourceCovers("verus", "src/a.rs", false, "src/a", "src/a.test.rs", "", "");
}

// pdd_spot: a TypeScript source covers the proof of its named Lean module.
//@ ensures \result === true
export function spotLeanModule(): boolean {
  return sourceCovers("lemmascript", "src/file.ts", false, "src/file", "src/Sum.proof.lean", "", "src/Sum");
}

// pdd_spot: TLC credits the matching module and configuration.
//@ ensures \result === "model/Full.cfg"
export function spotMatchingConfig(): string {
  return checkedConfig("model/Full.tla", "model/Full.cfg", "model/Full");
}

// pdd_spot: checking another module with the same configuration does not count.
//@ ensures \result === ""
export function spotDifferentConfig(): string {
  return checkedConfig("model/Tiny.tla", "model/Full.cfg", "model/Tiny");
}

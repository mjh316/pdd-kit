/** Everything a backend implements, and the registry's resolution types. The registry and resolveBackend live in registry.ts and resolve.ts. */
export type BackendId = string;      // "verus" | "lemmascript" | "pulse-c" | "pulse-csharp" | "gobra" | "fstar-fsharp" | "tla"; unique in the registry
export type LanguageKey = string;    // normalizeLanguage() output: "rust", "c", "csharp", ...

/**
 * A command a backend runs. `lock` names the pinned tool and version an install command installs: pdd-setup runs it
 * holding that tool's install lock, the one pdd-kit's own install of the tool takes (src/backends/install.ts), so two
 * installs of it never run at once.
 */
export interface Command { argv: readonly string[]; cwd?: string; timeoutMs?: number; lock?: Pick<ToolPin, "tool" | "version"> }
export interface ToolPin { tool: string; version: string; source: string; sha256?: string }

import type { Subject } from "./route-rules.ts";

/**
 * What a unit's code is, which decides the verifier best at it: a protocol between several actors (a distributed
 * protocol, a workflow of actors, clients on shared state), one program's state machine (a UI screen's state handling, a
 * connection's lifecycle), one pure function, or other stateful or async code. Absent when the plan states none.
 */
export type UnitSubject = Subject;

/** One scoped unit: what a backend is told about it. */
/** A unit; `spots` are the files of its SPOTs, which a backend that translates them apart from the unit's files (pulse-c, pulse-csharp) verifies the SPOT way. */
export interface Unit { name: string; language: LanguageKey; source: string; files: readonly string[]; subject?: UnitSubject; spots?: readonly string[] }

/** How the formal artifact relates to the shipped source, per unit. */
export type ArtifactRelation =
  | { kind: "in-place"; erasure: Command }                         // Verus, LemmaScript, PAL, pal-csharp: the annotated source is what ships
  | { kind: "extraction"; extractor: Command; reference: Command }  // Pulse -> C by KaRaMeL; `reference` runs the original for differential testing
  | { kind: "model"; differential: Command };                      // TLA+: a model checked by trace replay

export type Support =
  | { ok: true; relation: ArtifactRelation; why?: string }         // why it takes the unit this way, which the plan quotes: pulse-c names the survey line that sent a unit to extraction
  | { ok: false; reasons: readonly string[]; fallback?: BackendId };  // TLA+ refuses a unit that is neither a protocol nor a state machine; with no fallback the unit stays a trusted boundary with tests

/**
 * Where a backend's formal files go in a project. `<Pkg>`, `<Unit>` and the other `<…>` names are placeholders. A model
 * backend's `root` is the unit's folder beside its source, and every path is under it. An in-place backend's `root` is the unit's own
 * crate or package (`<crate>`, `<package>`, ...): its `spec` is `unitSource`, the contract on the function in the user's
 * file, `specModule` is the one module per crate or package for outside specs and shared lemmas, and every path is in
 * that crate or package.
 */
export interface ProjectLayout {
  root: string;
  model?: string; env?: string;                  // absent for in-place backends, but for pulse-c's Pulse rewrite beside its C
  spec: string; spots: string; clients: string;
  specModule?: string;                           // in-place backends: the crate's or package's one spec module, inside it
  trust?: string;                                // where an assumption's reason is written, where the backend says
  crosscheck: string;
}

export interface Setup {
  pins: readonly ToolPin[];
  layout: ProjectLayout;
  install: readonly Command[];                   // pdd-setup runs these without asking
  ready: Command;                                // setup is done only when this real check exits 0
}

/** A tool that turns code into the backend's language (or back), run by an agent with the command it gets. Never a verdict. */
export interface Translator {
  id: string; tool: string; repository: string; pin: ToolPin;
  direction: "to-formal" | "to-source";          // lsc, PAL, palcs | KaRaMeL
  preference: "preferred" | "alternative";
  languages: readonly LanguageKey[];
  via?: { tool: string; repository: string };
  run(unit: Unit, out: string): Command;
  notes: string;
}

/**
 * The commands an agent runs in a backend's project, plain argv with a working directory. They print what the checker
 * says and exit as it does; nothing here judges a result.
 */
export interface BackendCommands {
  /**
   * Build or verify the project with the backend's own checker, the way a plan's stubs allow. `project` is the project's
   * root, which a backend that finds the unit's package on disk reads: the working directory when omitted.
   */
  check(unit: Unit, project?: string): Command;
  /** The same checker at its strictest: whatever stub, admit or assumption it can refuse, it refuses. */
  prove(unit: Unit, project?: string): Command;
  /** Write the shipped source from the formal one, when the backend has to (Pulse through KaRaMeL). */
  extract?(unit: Unit): Command;
  /**
   * Set when `check` compiles only the files it is given, so a file that calls into another file of its unit fails
   * alone (PAL, pal-csharp's palcs): a check then covers every file of the unit at once.
   */
  checksTogether?: true;
  /**
   * The files the backend's translator compiles as one unit with `unit`'s (pulse-csharp: its project's Compile items),
   * project-relative, when they can't be read from the unit alone, and `how` they were read, a phrase for mutate to
   * print; it throws when it can't tell them. Absent: the unit's own files.
   */
  sources?(unit: Unit, project: string, signal: AbortSignal): Promise<{ files: string[]; how: string }>;
  /**
   * A step of the check that runs in pdd-kit itself, after `check`'s line passes, when the backend's check needs one
   * (Verus: its refuted tests, each enabled alone and judged from cargo's and Verus's own output). Absent: the line is
   * the whole check. mutate runs it in each mutant's tree.
   */
  checkStep?(unit: Unit, project?: string): CheckStep | undefined;
}

/**
 * A step of a backend's check that runs in pdd-kit: what it does, as the mutation report names it, and the step itself,
 * run in `root`, a copy of the project, with `env` for the programs it starts. It gives back what it printed and the
 * exit status a check gives: 0 for a pass, 1 for a failure the backend's tool judged, 125 when it can't check what it
 * was given, anything from 126 up (or null for a signal) when it couldn't run.
 */
export interface CheckStep {
  describe: string;
  /** `onLeftRunning` is told what runProcess tells it of each program the step starts: what that started may still run. */
  run(root: string, env: Readonly<Record<string, string>>, signal: AbortSignal, onLeftRunning?: (why: string) => void): Promise<{ exitCode: number | null; output: string }>;
}

/**
 * A CI install step. `cachePath` is a folder, relative to the project, that the step builds and CI keeps between runs
 * under `cacheKey` and the runner's platform: restored before the install steps, and saved after this step when the
 * restore missed, so only a run with a new key builds it.
 */
export interface CiStep { name: string; run: Command; cacheKey?: readonly string[]; cachePath?: string }
/** A check a CI step runs that the project commits with its verified code, and the command that writes it, run once outside CI. */
export interface CiFile { path: string; write: Command; describe: string }
/**
 * What a project's CI runs: `install` once, then each of `steps` in order, every one a plain command that fails the job
 * when it exits non-zero. The steps run the backend's pinned tools and the `files` the project commits, so CI runs in any
 * repository.
 */
export interface Ci { install: readonly CiStep[]; files?: readonly CiFile[]; steps: readonly CiStep[] }

import type { ToolHelp } from "./tool-help.ts";

/**
 * An optional command, `pdd-kit tool <backend> <name> [args]`, that prints what a cheap check finds for an agent to
 * read. The agent decides what it means; it never exits as a verdict.
 */
export interface BackendTool {
  describe: string;
  help?: ToolHelp | ((backendId: string) => ToolHelp);
  writesProject?: true;
  /** It hands the options its help doesn't list to the program it runs (TLC, apalache-mc), so `pdd-kit tool` doesn't refuse them. */
  forwardsOptions?: true;
  run(args: readonly string[], signal: AbortSignal, context?: ToolContext): Promise<string>;
}

/** What `pdd-kit tool` tells a backend's tool about the backend it runs for. */
export interface ToolContext {
  /**
   * The backend's own check or prove command for a unit of `files` in the project at `project`: the sh line, run from
   * the project's root, that `knowledge <file>` shows for it, and the folder its `cd` enters, relative to the project.
   */
  command(name: "check" | "prove", files: readonly string[], project: string, spots?: readonly string[]): { line: string; cwd?: string; step?: CheckStep };
  /** Whether the command covers every file of a unit at once (`BackendCommands.checksTogether`). */
  together?: boolean;
  /** The files the backend compiles as one unit with `files` (`BackendCommands.sources`), when it tells them. */
  sources?(files: readonly string[], project: string, signal: AbortSignal): Promise<{ files: string[]; how: string }>;
}

/** A command that does decide: it prints what it judged and exits with its verdict, 0 for a pass. */
export interface BackendGate {
  describe: string;
  help?: ToolHelp | ((backendId: string) => ToolHelp);
  writesProject?: true;
  /** It hands the options its help doesn't list to the program it runs (TLC), so `pdd-kit tool` doesn't refuse them. */
  forwardsOptions?: true;
  run(args: readonly string[], signal: AbortSignal, context?: ToolContext): Promise<{ text: string; exitCode: number }>;
}

/** One line of source a reader should look at, with the reason and the line itself. A hit is for an agent to read, never a verdict. */
export interface SourceMarker { line: number; marker: string; text: string }

/** How questions to people speak of the backend and its formal text. */
export interface BackendTerms {
  /**
   * The verifier's own trusted base, by name: the prover, its solver, its standard library and the compiler. Every proof
   * in this backend rests on them by construction, so the plan states them as a fact in its trust section and never
   * asks a person to accept or decline them.
   */
  trustedBase: readonly string[];
  /**
   * What people and agents call the backend besides its id: its formal language, its prover and its translator. A
   * question that asks people to choose between backends names them, and pdd-kit never asks it: the registry decides
   * each unit's backend and the plan states the choice and why.
   */
  names: readonly string[];
}

/**
 * A proof backend is knowledge, not a gate: which languages it is the default for, whether it can take a unit,
 * how to set it up, the commands to run, the skills that teach modelling, specifying, proving and attacking in it,
 * and the words questions to people use for it. Nothing here decides that a proof holds.
 */
export interface ProofBackend {
  id: BackendId;
  title: string;
  languages: readonly LanguageKey[];             // the languages it is the default backend for
  /** Whether this backend can take the unit. `cwd` is the project the plan or the proof runs in, where the unit's files are: not always the process's working directory, which is the default when it is omitted. */
  supports(unit: Unit, signal: AbortSignal, cwd?: string): Promise<Support>;
  /**
   * Makes the backend's own tool, at the version pdd-kit pins, the one this process and what it starts use, installing
   * it first when it isn't there (see install.ts); throws ToolInstallStop when it can't. Absent when the backend's setup
   * installs what it needs itself.
   */
  ensureTool?(cwd: string, signal: AbortSignal): Promise<void>;
  setup: Setup;
  translators: readonly Translator[];
  commands: BackendCommands;
  ci: Ci;
  skills: readonly string[];                     // skills/<name>/SKILL.md, the backend's own teaching, ending in its cheat catalogue
  tools: Readonly<Record<string, BackendTool | BackendGate>>;
  terms: BackendTerms;
}

export interface BackendSettings { languages?: Readonly<Record<LanguageKey, BackendId>>; units?: Readonly<Record<string, BackendId>> }
export type Resolution =
  | { unit: string; backend: BackendId; relation: ArtifactRelation["kind"];
      chosenBy: "plan-override" | "project-setting" | "unit-subject" | "language-default" | "fallback";
      why: string; fellBackFrom?: BackendId }
  | { unit: string; backend: null; refusedBy?: BackendId; reasons: readonly string[]; why: string };  // no backend, or no fallback: a trusted boundary with tests

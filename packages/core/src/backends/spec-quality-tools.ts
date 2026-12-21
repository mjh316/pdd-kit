import { createHash, randomBytes } from "node:crypto";
import { constants, existsSync } from "node:fs";
import { cp, lstat, mkdir, open, readdir, readFile, readlink, realpath, rename, rm, symlink, writeFile } from "node:fs/promises";
import { availableParallelism, cpus, homedir } from "node:os";
import { basename, delimiter, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

import { Check } from "typebox/value";

import { mutantLanguage, mutantOrder, runMutants, applyMutant, type MutantLanguage } from "../workflows/lib/mutants.ts";
import { shQuote } from "../shell-words.ts";
import { runProcess, tail, type ProcessResult } from "../workflows/lib/processes.ts";
import {
    differentialReportSchemaId, gateReportSchemaId, judgeSpecQuality, mutationKinds, mutationReportSchemaId, mutationScore, readReport, specQualityThresholds, stoppedBecause,
    type DifferentialReport, type MutationKind, type MutationReport, type ReportedMutant, type SpecQualityJudgement, type UnitRuns,
} from "../workflows/lib/spec-quality.ts";
import { pathFrom, realPathAsStored } from "../workflows/lib/repository-paths.ts";
import { equivalenceReviewSchema, type EquivalenceReview } from "../workflows/lib/verdicts.ts";
import { containedFolder } from "./contained-writes.ts";
import { checkOutcome, reportedLength, rerunsAlone, stoppedReason, takesNext, workerCount } from "./mutate-job-rules.ts";
import { programOnPath } from "./path-program.ts";
import { posixSh, shArgv } from "./sh.ts";
import { UsageError, type ToolHelp } from "./tool-help.ts";
import type { ArtifactRelation, BackendGate, BackendTool, CheckStep, ToolContext, ToolPin } from "./types.ts";
import { printedPath, printedTail } from "../workflows/lib/printed-path.ts";

/**
 * The three tools every backend shares for judging a spec's quality: `mutate`, which runs a check on each small mutant
 * of a file in a copy of the project; `differential`, which runs a unit's crosscheck harness on seeded, generated inputs
 * and the edge cases and compares the real code with its model; and `spec-quality`, the gate, which reads what the two
 * wrote and says whether the unit's spec clears the bars. The first two measure and never decide; the gate decides from
 * their reports alone and runs nothing.
 */

const optionValue = (args: readonly string[], name: string) => {
    const at = args.indexOf(name);
    return at === -1 ? undefined : args[at + 1];
};
/** Every value of a repeatable option, in order. */
const optionValues = (args: readonly string[], name: string) => args.flatMap((argument, index) => argument === name && args[index + 1] !== undefined ? [args[index + 1]!] : []);
/** The arguments that aren't an option or an option's value. */
const positionals = (args: readonly string[], options: readonly string[]) =>
    args.filter((argument, index) => !options.includes(argument) && !options.includes(args[index - 1] ?? ""));

const sha256 = (text: string | Buffer) => createHash("sha256").update(text).digest("hex");
/**
 * A --check command line in this system's shell, which the argv names by its absolute path, so the folder the check
 * runs in can't hold one in its place: `posixSh`, or on Windows the cmd.exe of PATH's absolute folders.
 */
const shell = (command: string) => {
    if (process.platform !== "win32") return [posixSh, "-c", command];
    const cmd = programOnPath("cmd");
    if (cmd === undefined) throw new Error("--check runs in cmd.exe, and no folder that PATH names by its drive or share holds one.");
    return [cmd, "/d", "/s", "/c", command];
};
/** The longest delay Node's timers keep: a longer one fires after 1 ms, so a limit or budget can't be longer. */
const longestTimer = 2_147_483_647;
/** The most seconds a `--timeout` or `--budget` can give, whole: about 24.8 days. */
const mostSeconds = Math.floor(longestTimer / 1000);
/**
 * `--timeout <seconds>` in milliseconds; undefined when absent, not a positive number, or longer than Node's timers keep
 * (`mostSeconds`), for a run with no wall-clock limit.
 */
const seconds = (value: string | undefined) => {
    const parsed = value === undefined ? Number.NaN : Number(value);
    return Number.isFinite(parsed) && parsed > 0 && parsed <= mostSeconds ? parsed * 1000 : undefined;
};
/** Refuses a `--timeout` or `--budget` that isn't a number of seconds in the range a timer can keep. */
const secondsArgument = (name: string, value: string | undefined, usage: string) => {
    if (value !== undefined && seconds(value) === undefined) throw new UsageError(`${name} is a number of seconds above 0 and at most ${mostSeconds} (the longest Node's timers keep), not ${value}.\n${usage}`);
};

/** Directories never copied into a mutation tree: version control, and Rust's build output, which a check in the tree rebuilds. */
const skipped = new Set([".git", "target"]);
/**
 * What a check reads but never changes, linked into the tree rather than copied: dependency folders (a Lake package's,
 * and the earlier layout's under verified/lemmascript), and the tool checkouts pdd-setup vendors under .pdd-kit/vendor
 * (PAL's, with the pal its target/ holds).
 */
const linked = ["node_modules", ".venv", "venv", ".lake/packages", "verified/lemmascript/.lake/packages", ".pdd-kit/vendor"];

/**
 * A copy of `root` at `snapshot`, the run's own unchanging image of the project: everything but version control, build
 * output and the report, with dependency folders linked rather than copied. Returns the links it made, each path in the
 * copy with its target.
 */
async function copyProject(root: string, snapshot: string, out: string): Promise<ReadonlyMap<string, string>> {
    await rm(snapshot, { recursive: true, force: true });
    await mkdir(dirname(snapshot), { recursive: true });
    const linkedPaths = new Set(linked.map(path => resolve(root, path)));
    await cp(root, snapshot, {
        recursive: true, verbatimSymlinks: true,
        filter: source => {
            const path = resolve(source);
            if (linkedPaths.has(path) || path === resolve(out)) return false;
            return !skipped.has(basename(path)) || path === resolve(root);
        },
    });
    const made = new Map<string, string>();
    for (const path of linked) {
        const from = resolve(root, path);
        const exists = await lstat(from).then(() => true, () => false);
        // The folder the link goes in is reached through folders of the copy only: a link on the way would put the link,
        // and the folders made for it, outside the copy.
        if (!exists || !await throughFolders(snapshot, dirname(join(path)))) continue;
        await mkdir(dirname(join(snapshot, path)), { recursive: true });
        if (await symlink(from, join(snapshot, path)).then(() => true, () => false)) made.set(join(path), from);
    }
    return made;
}

/** Whether each part of `path` in `directory` that exists there is a folder, never a link or a file, so making the rest writes only in `directory`. */
async function throughFolders(directory: string, path: string): Promise<boolean> {
    let at = directory;
    for (const part of path.split(sep).filter(part => part !== "" && part !== ".")) {
        at = join(at, part);
        const entry = await lstat(at).catch(() => undefined);
        if (entry === undefined) return true;
        if (!entry.isDirectory()) return false;
    }
    return true;
}

/** `path` with the links of the part of it that exists followed: where a folder made there would really be. */
async function physicalPath(path: string): Promise<string> {
    const missing: string[] = [];
    for (let at = path; ; at = dirname(at)) {
        const real = await realpath(at).catch(() => undefined);
        if (real !== undefined) return join(real, ...missing.reverse());
        if (dirname(at) === at) return path;
        missing.push(basename(at));
    }
}

/** Throws unless `folder`, which mutate made in --work and is about to write into, is a folder itself and not a link to one. */
async function ownFolder(folder: string): Promise<void> {
    if (!(await lstat(folder)).isDirectory()) throw new Error(`${printedPath(basename(folder))}, which mutate made in --work, isn't a folder of its own, so mutate writes nothing into it: ${printedPath(folder)}.`);
}

/** `folder` in --work made anew, empty and the user's own: one left there by an earlier run is removed, but never through a link or as a file. */
async function freshFolder(folder: string): Promise<string> {
    const entry = await lstat(folder).catch(() => undefined);
    if (entry !== undefined) await ownFolder(folder);
    await rm(folder, { recursive: true, force: true });
    await mkdir(folder, { mode: 0o700 });
    await ownFolder(folder);
    return folder;
}

/** This pdd-kit's own command line program, the one running mutate, whatever is on PATH. */
const pddKitEntry = fileURLToPath(new URL("../../bin/pdd-kit.mjs", import.meta.url));

/**
 * A `pdd-kit` in `folder` that runs the pdd-kit running mutate (this Node and this pdd-kit's entry script, by their
 * absolute paths), for the backend's own commands, which call pdd-kit by name: an sh script, as those commands run in sh
 * on every system.
 */
async function ownPddKit(folder: string): Promise<void> {
    const quoted = (path: string) => shQuote(process.platform === "win32" ? path.replaceAll("\\", "/") : path);
    await writeFile(join(folder, "pdd-kit"), `#!/bin/sh\nexec ${quoted(process.execPath)} ${quoted(pddKitEntry)} "$@"\n`, { mode: 0o700 });
}

/**
 * `env` with `folder` first on its PATH: `PATH` on Linux and macOS, where a name's case is its own; on Windows, where it
 * isn't, the one `PATH` that replaces every other spelling of it. A folder whose name holds PATH's separator would be read
 * as two, so it is refused.
 */
const withFirstOnPath = (env: NodeJS.ProcessEnv, folder: string): NodeJS.ProcessEnv => {
    if (folder.includes(delimiter)) throw new Error(`${printedPath(folder)} holds ${delimiter}, PATH's separator, so it can't go on PATH: choose a --work whose path has none.`);
    if (process.platform !== "win32") return { ...env, PATH: env.PATH ? `${folder}${delimiter}${env.PATH}` : folder };
    const spellings = Object.keys(env).filter(key => key.toUpperCase() === "PATH");
    const path = spellings.map(key => env[key]).find(value => value !== undefined && value !== "");
    const rest = Object.fromEntries(Object.entries(env).filter(([key]) => key.toUpperCase() !== "PATH"));
    return { ...rest, PATH: path ? `${folder}${delimiter}${path}` : folder };
};

/** `folder` in --work, which mutate keeps from run to run (its cache, a worker's Rust builds), made when it isn't there: never a link or a file left there. */
async function keptFolder(folder: string): Promise<string> {
    await mkdir(folder, { recursive: true });
    await ownFolder(folder);
    return folder;
}

/**
 * Runs `remove`, the removal of a folder a check just used, until it succeeds. On Windows a folder can't go while a
 * handle on it is open, as one a check just ended may hold for a moment more: the whole removal is tried again up to 6
 * times, 100 ms, then 200 ms, … 600 ms apart, 2.1 s in all however deep the busy entry, before mutate stops. Node's own
 * retries are per entry, and a parent's restart them under it, so they aren't used.
 */
async function retryRemoval(remove: () => Promise<void>): Promise<void> {
    for (let attempt = 1; ; attempt++) {
        try {
            return await remove();
        } catch (error) {
            const code = (error as NodeJS.ErrnoException).code;
            if (attempt > 6 || (code !== "EBUSY" && code !== "EPERM" && code !== "ENOTEMPTY")) throw error;
            await new Promise(resolve => setTimeout(resolve, attempt * 100));
        }
    }
}

/** A fresh copy of the snapshot at `tree`, so what one check leaves there never reaches the next. */
async function freshTree(snapshot: string, tree: string): Promise<void> {
    await retryRemoval(() => rm(tree, { recursive: true, force: true }));
    await cp(snapshot, tree, { recursive: true, verbatimSymlinks: true });
    await ownFolder(tree);
}

/** Why mutate refuses a backend's own check whose folder, `cwd`, isn't one of the copy it checks. */
const outsideCopy = (cwd: string) => `the backend's own check runs in ${printedPath(cwd)}, which isn't a folder inside the project's copy, so it would check files mutate never changed: pass --check with a command of your own.`;

/** What mutate makes in --work, each removed and made again: the project must never be among them. */
const madeInWork = /^(snapshot|tree-\d+(-\d+)?|tmp-\d+(-\d+)?|cargo-\d+(-\d+)?(-[0-9a-f]{12})?|git|git-\d+(-\d+)?|bin|cache|in-use-\d+-\d+)$/;

/**
 * The folders each worker goes on in, as a run in --work `scratch` starts: for each in-use-<worker>-<k> file an earlier
 * run left there, the worker's folders numbered k may still be in use, so it goes on in those after the last such k.
 */
async function workerFolders(scratch: string): Promise<Map<number, number>> {
    const next = new Map<number, number>();
    for (const name of await readdir(scratch)) {
        const match = /^in-use-(\d+)-(\d+)$/.exec(name);
        if (match !== null) next.set(Number(match[1]), Math.max(next.get(Number(match[1])) ?? 0, Number(match[2]) + 1));
    }
    return next;
}

/** Whether `path` is `directory` or inside it; a name that merely starts with two dots, such as `..dep.js`, is inside. */
const inside = (directory: string, path: string) => {
    const from = relative(resolve(directory), resolve(path));
    return from !== ".." && !from.startsWith(`..${sep}`) && !isAbsolute(from);
};

/** Why mutate refuses a backend's own check when the copy holds a link, `link`, that leads out of it. */
const linkOutOfCopy = (link: string) => `${printedPath(link)} is a link out of the project's copy, so the backend's own check could read files there that mutate never changed: make it a folder or a link inside the project, or pass --check with a command of your own.`;

/** Why mutate refuses a backend's own check when the copy holds a link, `link`, whose end it can't read, as a loop's. */
const linkUnfollowed = (link: string) => `${printedPath(link)} is a link mutate can't follow to its end in the project's copy, so the backend's own check could read files mutate never changed: remove it, or pass --check with a command of your own.`;

/**
 * Where the link at `path` leads, every link on the way followed, as the system's own lookup says; null when that says
 * it leads to nothing (ENOENT); undefined when it can't say, which the caller refuses: a loop, a folder that can't be
 * read, or on Windows a link made for a file that leads to a folder, which Windows can't open and a check's sh follows
 * all the same.
 */
function linkTarget(path: string): string | null | undefined {
    try {
        return realPathAsStored(path, true);
    } catch (error) {
        return (error as NodeJS.ErrnoException).code === "ENOENT" ? null : undefined;
    }
}

/** Every symbolic link in `directory`, by its path there and its target, found without following any. */
async function linksIn(directory: string): Promise<{ path: string; target: string }[]> {
    const links: { path: string; target: string }[] = [];
    const walk = async (folder: string): Promise<void> => {
        for (const entry of await readdir(join(directory, folder), { withFileTypes: true })) {
            const path = join(folder, entry.name);
            if (entry.isSymbolicLink()) links.push({ path, target: await readlink(join(directory, path)) });
            else if (entry.isDirectory()) await walk(path);
        }
    };
    await walk("");
    return links;
}

/**
 * git's variables that name a repository or its config, which `git rev-parse --local-env-vars` lists: what mutate drops
 * from the backend's own check's environment, with whatever that git lists besides, when it finds no git to ask.
 */
const gitRepositoryVariables = ["GIT_ALTERNATE_OBJECT_DIRECTORIES", "GIT_CONFIG", "GIT_CONFIG_PARAMETERS", "GIT_CONFIG_COUNT", "GIT_OBJECT_DIRECTORY", "GIT_DIR", "GIT_WORK_TREE", "GIT_IMPLICIT_WORK_TREE", "GIT_GRAFT_FILE", "GIT_INDEX_FILE", "GIT_NO_REPLACE_OBJECTS", "GIT_REPLACE_REF_BASE", "GIT_PREFIX", "GIT_SHALLOW_FILE", "GIT_COMMON_DIR"];

/**
 * The project's git as the backend's own check reads it in a copy: a git folder made at `directory` with the project's
 * object format and its settings for reading files (line endings, case, links, file modes), its branch and commit, and
 * an index of its entries under `root`, their paths from `root`. The project's objects are read through an alternate
 * and never written. So `git ls-files` in a copy lists what it lists in the project, and nothing a check does in git
 * reaches the project's repository. The folder's config is mutate's own: it includes no file, names no command, points
 * at an empty hooks folder, turns off any file monitor, and never collects garbage. Undefined when `root` isn't in a
 * git work tree. `git` is git's absolute path, and `env` the environment without git's variables that name a
 * repository, so every call reads the repository at `root`.
 */
async function projectGit(root: string, directory: string, git: string, env: NodeJS.ProcessEnv, signal: AbortSignal): Promise<string | undefined> {
    const run = (args: string[], options: { input?: string; env?: NodeJS.ProcessEnv } = {}) => runProcess([git, ...args], { cwd: root, env, signal, ...options });
    const ran = async (what: string, args: string[], options: { input?: string; env?: NodeJS.ProcessEnv } = {}) => {
        const result = await run(args, options);
        if (result.exit_code !== 0 || result.stdout_truncated) throw new Error(`git can't ${what} for mutate's copies of ${printedPath(root)}: ${printedTail(tail(`${result.stdout}${result.stderr}`, 2_000))}`);
        return result.stdout;
    };
    if ((await run(["rev-parse", "--is-inside-work-tree"])).stdout.trim() !== "true") return undefined;
    const objects = (await ran("find the project's objects", ["rev-parse", "--path-format=absolute", "--git-path", "objects"])).trim();
    const format = (await ran("read the project's object format", ["rev-parse", "--show-object-format"])).trim();
    // Exit 1 is no such setting.
    const settings = await run(["config", "-z", "--get-regexp", "^core\\.(autocrlf|eol|safecrlf|ignorecase|precomposeunicode|symlinks|filemode)$"]);
    if (settings.exit_code !== 0 && settings.exit_code !== 1) throw new Error(`git can't read the project's config for mutate's copies of ${printedPath(root)}: ${printedTail(tail(settings.stderr, 2_000))}`);
    const branch = (await run(["symbolic-ref", "-q", "HEAD"])).stdout.trim();
    const commit = (await run(["rev-parse", "-q", "--verify", "HEAD"])).stdout.trim();
    // Its file monitor, a command the project's config may name, never runs for mutate's read of the index.
    const entries = await ran("read the project's index", ["-c", "core.fsmonitor=false", "ls-files", "-s", "-z"]);
    if (!objects || !format || (!branch && !commit)) throw new Error(`git can't read the project's repository at ${printedPath(root)} for mutate's copies.`);
    await rm(directory, { recursive: true, force: true });
    for (const folder of ["objects/info", "refs/heads", "refs/tags", "hooks"]) await mkdir(join(directory, folder), { recursive: true });
    const config = join(directory, "config");
    await writeFile(config, "");
    for (const [name, value] of [
        ["core.repositoryformatversion", format === "sha1" ? "0" : "1"], ...format === "sha1" ? [] : [["extensions.objectformat", format]],
        ["core.bare", "false"], ["core.hooksPath", join(directory, "hooks")], ["core.fsmonitor", "false"], ["gc.auto", "0"], ["maintenance.auto", "false"],
        ...settings.stdout.split("\0").filter(Boolean).map(entry => [entry.slice(0, entry.indexOf("\n")), entry.slice(entry.indexOf("\n") + 1)]),
    ]) await ran(`write ${name}`, ["config", "--file", config, name!, value!]);
    await writeFile(join(directory, "objects", "info", "alternates"), `${objects}\n`);
    if (branch && commit) {
        await mkdir(dirname(join(directory, branch)), { recursive: true });
        await writeFile(join(directory, branch), `${commit}\n`);
    }
    await writeFile(join(directory, "HEAD"), branch ? `ref: ${branch}\n` : `${commit}\n`);
    await ran("copy the project's index", ["update-index", "-z", "--index-info"], { input: entries, env: { ...env, GIT_DIR: directory } });
    return directory;
}

/**
 * Why `file` can't be mutated, or undefined when it can: mutate writes a mutant only to a regular file with one link,
 * reached from the project through no symbolic link and not in a folder it links, so a mutant can never be written to
 * the project or to any other name of the file.
 */
async function unsafeTarget(root: string, file: string): Promise<string | undefined> {
    const path = join(root, file);
    const entry = await lstat(path).catch(() => undefined);
    if (entry === undefined) return `${file} can't be read in ${root}`;
    if (entry.isSymbolicLink()) return `${file} is a symbolic link: name the file it points to, since mutate writes mutants only to a regular file`;
    if (!entry.isFile()) return `${file} isn't a regular file`;
    if (entry.nlink > 1) return `${file} has ${entry.nlink} hard links: mutate writes mutants only to a file with one link, so no mutant can reach another name of it`;
    if (await realpath(path) !== join(await realpath(root), file)) return `${file} is reached through a symbolic link to a folder: name its real path`;
    const link = linked.find(folder => inside(join(root, folder), path));
    if (link !== undefined) return `${file} is in ${link}, which mutate links into its copies rather than copying`;
    return undefined;
}

const kindArgument = (value: string | undefined): MutationKind | undefined =>
    (mutationKinds as readonly string[]).includes(value ?? "") ? value as MutationKind : undefined;

/** A whole number of at least 1, or undefined when it isn't one. */
const wholeNumber = (value: string | undefined) => {
    const parsed = Number(value);
    return value !== undefined && Number.isSafeInteger(parsed) && parsed >= 1 ? parsed : undefined;
};

/** Every file of `directory` by its path and its text's SHA-256, and every link by its target, in path order: the same tree has the same digest. */
async function treeDigest(directory: string): Promise<string> {
    const hash = createHash("sha256");
    const walk = async (folder: string): Promise<void> => {
        const entries = (await readdir(join(directory, folder), { withFileTypes: true })).sort((left, right) => left.name < right.name ? -1 : left.name > right.name ? 1 : 0);
        for (const entry of entries) {
            const path = folder ? `${folder}/${entry.name}` : entry.name;
            if (entry.isSymbolicLink()) hash.update(`link ${path} ${await readlink(join(directory, path))}\n`);
            else if (entry.isDirectory()) await walk(path);
            else if (entry.isFile()) hash.update(`file ${path} ${sha256(await readFile(join(directory, path)))}\n`);
        }
    };
    await walk("");
    return hash.digest("hex");
}

/** Opens a path to read without waiting on a FIFO's writer or taking a terminal as the process's own. */
const readWithoutBlocking = constants.O_RDONLY | (constants.O_NONBLOCK ?? 0) | (constants.O_NOCTTY ?? 0);

/** Every absolute path (or one under ~) the check's command names that is a file, with its text's SHA-256: a check script outside the project. */
async function namedFiles(check: string): Promise<string[]> {
    const named: string[] = [];
    for (const word of new Set(check.split(/[\s"'`;|&<>()=]+/))) {
        const path = word.startsWith("~/") ? join(homedir(), word.slice(2)) : word;
        if (!isAbsolute(path)) continue;
        const handle = await open(path, readWithoutBlocking).catch(() => undefined);
        if (handle === undefined) continue;
        try {
            if ((await handle.stat()).isFile()) named.push(`${path} ${sha256(await handle.readFile())}`);
        } finally {
            await handle.close();
        }
    }
    return named;
}

/** The environment's variables that are the shell's own bookkeeping, which no verifier reads. */
const bookkeeping = new Set(["PWD", "OLDPWD", "SHLVL", "_"]);

/**
 * What decides which verifier a check runs: the backend's pins, and the environment the check starts with (PATH and the
 * variables that point at a tool, such as PDD_KIT_TOOLS_HOME or PDD_KIT_PAL_HOME), hashed.
 */
const toolchainDigest = (pins: readonly ToolPin[], env: NodeJS.ProcessEnv) =>
    sha256(JSON.stringify({ pins, env: Object.entries(env).filter(([name]) => !bookkeeping.has(name)).sort(([left], [right]) => left < right ? -1 : left > right ? 1 : 0) }));

/** CPU seconds this process's finished children have used, from /proc/self/stat (cutime and cstime, in 1/100 s); undefined off Linux. */
async function childCpuSeconds(): Promise<number | undefined> {
    if (process.platform !== "linux") return undefined;
    const line = await readFile("/proc/self/stat", "utf8").catch(() => "");
    const fields = line.slice(line.lastIndexOf(")") + 2).split(" ");
    const ticks = Number(fields[13]) + Number(fields[14]);
    return Number.isFinite(ticks) ? ticks / 100 : undefined;
}

/** Whether /proc lists each process's children, so a process tree's memory can be read; Linux only. */
const procChildren = process.platform === "linux" && existsSync(`/proc/${process.pid}/task/${process.pid}/children`);

/** The peak resident memory (VmHWM) of `pid` and each of its descendants alive now, in bytes, summed. */
async function treeMemory(pid: number): Promise<number> {
    const status = await readFile(`/proc/${pid}/status`, "utf8").catch(() => undefined);
    if (status === undefined) return 0;
    let total = Number(/^VmHWM:\s+(\d+) kB/m.exec(status)?.[1] ?? 0) * 1024;
    for (const task of await readdir(`/proc/${pid}/task`).catch(() => [] as string[])) {
        const children = await readFile(`/proc/${pid}/task/${task}/children`, "utf8").catch(() => "");
        for (const child of children.split(" ").filter(Boolean)) total += await treeMemory(Number(child));
    }
    return total;
}

const idleMs = () => cpus().reduce((sum, cpu) => sum + cpu.times.idle, 0);
const availableMemory = () => process.availableMemory();

/** What the unmutated check took, and what the machine had to spare while it ran: what sizes the mutants run side by side. */
export interface CheckLoad {
    /** The cores the check kept busy, on average: its CPU time over its wall time, and 1 where that can't be read. */
    cores: number;
    /**
     * The most memory it held at once, in bytes, at least 256 MiB: on Linux the peak resident memory of its processes,
     * read from /proc every 50 ms; elsewhere, or when /proc saw none, the drop in available memory while it ran, which
     * other programs' memory moves too.
     */
    memory: number;
    /** The cores idle while it ran. */
    idleCores: number;
    /** Memory available to this process before it ran, in bytes. */
    freeMemory: number;
}

/** Runs `run`, the unmutated check, given the hook that learns its process id, and measures it. */
async function measured<T>(run: (onSpawn: (pid: number) => void) => Promise<T>): Promise<{ result: T; ms: number; load: CheckLoad }> {
    const freeMemory = availableMemory();
    let lowest = freeMemory;
    let peak = 0;
    let pid: number | undefined;
    let sampling = false;
    const sampler = setInterval(() => {
        lowest = Math.min(lowest, availableMemory());
        if (!procChildren || pid === undefined || sampling) return;
        sampling = true;
        void treeMemory(pid).then(bytes => { peak = Math.max(peak, bytes); }).finally(() => { sampling = false; });
    }, 50);
    const cpuBefore = await childCpuSeconds();
    const idleBefore = idleMs();
    const begun = Date.now();
    try {
        const result = await run(started => { pid = started; });
        const ms = Math.max(1, Date.now() - begun);
        const cpuAfter = await childCpuSeconds();
        const cores = cpuBefore === undefined || cpuAfter === undefined ? 1 : Math.max(1, (cpuAfter - cpuBefore) * 1000 / ms);
        return { result, ms, load: { cores, memory: Math.max(256 * 1024 ** 2, peak > 0 ? peak : freeMemory - lowest), idleCores: Math.max(0, (idleMs() - idleBefore) / ms), freeMemory } };
    } finally {
        clearInterval(sampler);
    }
}

/**
 * How many mutants to run side by side: as many checks as the idle cores take beside the one already running, and as
 * fit in the available memory with half as much again as the unmutated run took; never more than the cores or the
 * mutants, and at least one.
 */
export function mutantJobs(load: CheckLoad, mutants: number, cores = availableParallelism()): number {
    const byCores = Math.floor(load.idleCores / load.cores) + 1;
    const byMemory = Math.floor(load.freeMemory / (load.memory * 1.5));
    return Math.max(1, Math.min(byCores, byMemory, cores, mutants));
}

const gib = (bytes: number) => `${(bytes / 1024 ** 3).toFixed(1)} GiB`;

/**
 * A finished check's outcome: survived when it exited 0, unviable when it exited 125, as git bisect run's checks do for a
 * version they can't test (the backend's own check does when its tool refuses to read the mutated files, so no contract
 * judged the mutant), killed when it exited with any other failure status of its own (1 to 127), timeout when the
 * per-mutant limit ended it, and error when it ended any other way (a signal, an exit status of 128 or more, or a command
 * that couldn't start), which says nothing about the mutant. A check whose timeout couldn't be seen to end what it
 * started is an error too: what it left running may have read the next mutant's files.
 */
const outcomeOf = (result: ProcessResult): ReportedMutant["outcome"] =>
    checkOutcome(result.left_running !== undefined, result.timed_out, result.error !== undefined || result.exit_code === null, result.exit_code ?? 0);

/** `k/n` as part k of n, with 1 <= k <= n, or undefined when it isn't that. */
const shardOf = (text: string): { index: number; of: number } | undefined => {
    const match = /^([1-9]\d*)\/([1-9]\d*)$/.exec(text);
    if (match === null) return undefined;
    const index = Number(match[1]);
    const of = Number(match[2]);
    return Number.isSafeInteger(of) && index <= of ? { index, of } : undefined;
};

const usage = `Usage: pdd-kit tool <backend> mutate --kind {spec|model|code} --work <dir> --out <report.json> [--check '<command>' [--cwd <dir>]] [--input <file>]… [--root <dir>] [--max <n>] [--seed <seed>] [--shard <k>/<n>] [--timeout <seconds>] [--jobs <n>] [--sample <n> | --budget <seconds>] <file>…`;

const mutateSummary = "Runs mutation testing on spec, model, or code files in isolated copies and writes JSON.";

/**
 * Each backend's example: a unit, the file to mutate with the SPOTs its check reads, and a command of the project's own
 * that `--check` runs instead of the backend's check, when the backend has a short one.
 */
const mutateExample: Record<string, { unit: string; override?: string; source: string; file: string; input: string }> = {
    verus: { unit: "Refund", override: "cargo verus verify --test spots", source: "src/lib.rs", file: "src/lib.rs", input: "tests/spots.rs" },
    lemmascript: { unit: "LimitRange", source: "src/limit-range.ts", file: "src/limit-range.ts", input: "src/limit-range.test.ts" },
    "pulse-c": { unit: "Ring", source: "src/ring.c", file: "src/ring.c", input: "tests/ring_test.c" },
    "pulse-csharp": { unit: "Ledger", source: "src/Ledger.cs", file: "src/Ledger.cs", input: "tests/LedgerTests.cs" },
    gobra: { unit: "SafeMidpoint", source: "pkg/arith/arith.go", file: "pkg/arith/arith.go", input: "pkg/arith/arith_spots_test.go" },
    "fstar-fsharp": { unit: "Shipping", source: "src/Shipping.fs", file: "src/Shipping/Shipping.fst", input: "src/Shipping/Shipping.Spots.fst" },
    tla: { unit: "Handshake", override: 'pdd-kit tool tla tlc src/Handshake.model/MCHandshake.tla | grep -q "^PASS:"', source: "src/handshake.ts", file: "src/Handshake.model/HandshakeSpec.tla", input: "src/Handshake.model/HandshakeSpots.tla" },
};

const mutateHelp = (backend: string): ToolHelp => {
    const sample = mutateExample[backend] ?? mutateExample.verus!;
    return {
        summary: mutateSummary,
        usage: [
            `pdd-kit tool ${backend} mutate --kind {spec|model|code} \\`,
            "  --work <dir> --out <report.json> [options] <file>…",
        ],
        details: [
            `Copies the project into --work (outside --root), confirms that the check passes unmutated, then runs it in parallel on isolated single-site mutants (each with its own TMPDIR and CARGO_TARGET_DIR). Mutates only regular files with one hard link, never symlinks. Re-runs timed-out or abnormal mutants alone.`,
            `The check is ${backend}'s own command, the one \`pdd-kit tool ${backend} knowledge <file>\` names, run from the project root: its prove command for --kind code, as after the proof, and its check for --kind spec or model, as while planning. Each reads the contracts, which a plain build or test run never reads, so a contract's mutant can't pass unseen. By default each mutated file gets the command for that file alone. Gobra checks the Go and Gobra files together with their package sources and SPOTs. pulse-c and pulse-csharp, whose translators compile only the files they are given, get one over the unit's sources: the mutated files and the --input files that are neither a test nor a SPOT, or for pulse-csharp its project's files. Their check also translates the unit's SPOTs as their CI step does: the --input files holding pdd_spot, and every tracked one for pulse-c, or each its project compiles for pulse-csharp; a code run leaves out the --input SPOTs, since a SPOT pins a contract, never the code, and its prove verifies only the SPOTs it finds itself, as the CI step does. --check runs a command of your own instead; make it exit 1 to 127 when a mutant fails, and 125 when it can't check one.`,
            `A mutant whose check exits 125 is unviable, as git bisect run's checks exit for a version they can't test: ${backend}'s own command does when its tool refuses to read the mutated files, before any contract is checked. An unviable mutant is neither killed nor survived, and counts toward no score.`,

            "Partial runs (--sample or --budget) reuse outcomes cached in --work and stop at the first survivor. Run the full set once without either flag before calling spec-quality.",
        ],
        arguments: [
            { term: "<file>…", description: "One or more project-relative regular files to mutate." },
        ],
        options: [
            { term: "--kind {spec|model|code}", description: "Required. What is mutated: spec (the contracts, which the SPOTs pin), model (which the differential harness pins), or code. In a file that holds its own spec, spec mutates only that spec and code only the rest: LemmaScript's //@ lines in TypeScript, pal-csharp's spec attributes in C#, PAL's annotation macros in C, Gobra's annotations in Go and standalone .gobra specs, and in Rust, Verus's clauses, spec and proof functions and ghost code." },
            { term: "--check <command>", description: `A shell command to run against each mutant instead of ${backend}'s own command. Must exit 0 on pass, 125 when the mutant can't be checked, and another status from 1 to 127 on failure.` },
            { term: "--work <dir>", description: "Required. Scratch directory outside --root where isolated project copies and cache entries are created." },
            { term: "--out <report.json>", description: "Required. Output path for the JSON mutation report read by spec-quality." },
            { term: "--input <file>", description: "Repeatable. Additional file the check reads (for example, SPOTs, tests, harness manifest, or spec) so its hash is recorded." },
            { term: "--root <dir>", description: "The project root copied into --work. Default: the current directory." },
            { term: "--cwd <dir>", description: "With --check: the working directory inside --root where it runs. Default: ." },
            { term: "--max <count>", description: "Maximum number of mutants to run in seed order (whole number >= 1). Default: 3x the kind's threshold (30 for spec, 60 for model or code)." },
            { term: "--seed <seed>", description: "Seed controlling mutant selection order. Default: pdd-kit." },
            { term: "--shard <k>/<n>", description: "Runs only part k of n of the run's mutants: those at places k, k + n, k + 2n… in seed order, counting from 1, so n machines can share one run, each with the same --seed and --max. Give spec-quality the n reports together: it reads them as the one run. Not with --sample or --budget." },
            { term: "--timeout <seconds>", description: "Per-mutant wall-clock timeout in seconds (> 0, at most 2147483), used as given. Default: 10x the unmutated check's duration, at least 60; the unmutated check may reuse a build cache a mutant can't, so give one for a slow rebuild." },
            { term: "--jobs <count>", description: "Parallel mutant workers (whole number >= 1). Default: sized from idle CPU cores and free memory. Use 1 when the check writes a fixed external path." },
            { term: "--sample <count>", description: "Fast-iteration limit: test at most <count> mutants, reuse --work cache, and stop at the first survivor." },
            { term: "--budget <seconds>", description: "Fast-iteration time budget in seconds (> 0, at most 2147483): reuse --work cache and stop at the first survivor." },
        ],
        exitCodes: [
            { term: "0", description: "Ran and printed the mutation summary." },
            { term: "1", description: "The check fails on the unmutated files, a file or --input couldn't be read, or the run couldn't complete." },
            { term: "2", description: "An argument or option was missing, or wasn't recognized." },
        ],
        example: [
            `pdd-kit tool ${backend} mutate --kind spec \\`,
            "  --work /tmp/mut-work --out /tmp/mut-spec.json \\",
            `  --input ${sample.input} ${sample.file}`,
            `pdd-kit tool ${backend} mutate --kind spec \\`,
            `  --check '${sample.override ?? "<command>"}' \\`,
            "  --work /tmp/mut-work --out /tmp/mut-spec.json \\",
            `  --input ${sample.input} ${sample.file}`,
        ].join("\n"),
        expectedOutput: [
            "MUTATION spec: 24 mutants of 24 sites, 24 killed, 0 survived; score 100% ...",
            "Ran 4 at a time: ...",
            "Report: /tmp/mut-spec.json",
        ].join("\n"),
    };
};

const mutate = (pins: readonly ToolPin[]): BackendTool => ({
    describe: mutateSummary,
    help: mutateHelp,
    // It runs whatever --check says, which a read-only check must never do.
    writesProject: true,
    async run(args, signal, context?: ToolContext) {
        const begun = Date.now();
        const options = ["--kind", "--check", "--work", "--out", "--root", "--cwd", "--max", "--seed", "--shard", "--timeout", "--input", "--jobs", "--sample", "--budget"];
        const valueless = args.find((argument, index) => options.includes(argument) && (args[index + 1] === undefined || options.includes(args[index + 1]!)));
        if (valueless !== undefined) throw new UsageError(`${valueless} needs a value.\n${usage}`);
        const kind = kindArgument(optionValue(args, "--kind"));
        const given = optionValue(args, "--check");
        const work = optionValue(args, "--work");
        const out = optionValue(args, "--out");
        const files = positionals(args, options);
        if (kind === undefined || !work || !out || !files.length) throw new UsageError(`${kind === undefined ? "--kind spec, model or code is required" : !work ? "--work is required" : !out ? "--out is required" : "name the files to mutate"}.\n${usage}`);
        if (given !== undefined && !given.trim()) throw new UsageError(`--check needs a command.\n${usage}`);
        if (given === undefined && optionValue(args, "--cwd") !== undefined) throw new UsageError(`--cwd needs --check: without --check, mutate runs the backend's own command from the project root.\n${usage}`);
        const maxArgument = optionValue(args, "--max");
        const jobsArgument = optionValue(args, "--jobs");
        const sampleArgument = optionValue(args, "--sample");
        const budgetArgument = optionValue(args, "--budget");
        const sample = wholeNumber(sampleArgument);
        const budget = seconds(budgetArgument);
        for (const [name, value] of [["--max", maxArgument], ["--jobs", jobsArgument], ["--sample", sampleArgument]] as const) {
            if (value !== undefined && wholeNumber(value) === undefined) throw new UsageError(`${name} is a whole number of at least 1, not ${value}.\n${usage}`);
        }
        for (const [name, value] of [["--budget", budgetArgument], ["--timeout", optionValue(args, "--timeout")]] as const) secondsArgument(name, value, usage);
        const shardArgument = optionValue(args, "--shard");
        const shard = shardArgument === undefined ? undefined : shardOf(shardArgument);
        if (shardArgument !== undefined && shard === undefined) throw new UsageError(`--shard is k/n, part k of n with 1 <= k <= n, such as 2/4, not ${shardArgument}.\n${usage}`);
        if (shard !== undefined && (sampleArgument !== undefined || budgetArgument !== undefined)) throw new UsageError(`--shard runs a full part of a run, which --sample and --budget would cut short: use one or the other.\n${usage}`);
        // The project and --work as the file system has them, every link on the way followed, before mutate writes or
        // removes anything: through a link, a copy could be the project itself, or --work a folder inside it.
        const named = resolve(optionValue(args, "--root") ?? process.cwd());
        const root = await realpath(named).catch(() => undefined);
        if (root === undefined || !(await lstat(root)).isDirectory()) throw new UsageError(`--root ${printedPath(named)} isn't a folder.\n${usage}`);
        const scratch = await physicalPath(resolve(work));
        if (inside(root, scratch)) throw new UsageError(`--work ${printedPath(scratch)} is inside the project ${printedPath(root)}: put it outside, since mutate copies the project into it.\n${usage}`);
        if (inside(scratch, root) && madeInWork.test(relative(scratch, root).split(sep)[0] ?? "")) throw new UsageError(`The project ${printedPath(root)} is where mutate makes its copies in --work ${printedPath(scratch)}: choose another --work.\n${usage}`);
        const seed = optionValue(args, "--seed") ?? "pdd-kit";
        const max = wholeNumber(maxArgument) ?? specQualityThresholds.mutants[kind] * 3;
        const limit = seconds(optionValue(args, "--timeout"));
        /**
         * `file` as a path in the project: from the folder --root names when it is inside that, as a path through a link
         * --root is reads; else from the folder that is, the project's real one; else, for a file named through another
         * path to the project's folder (macOS's /var for /private/var, or another link to it), from the first folder on
         * its way down from the top whose real path is the project's. All the rest of its path is kept, every link inside
         * the project on it too, for the checks that follow. With / between names, as the gate and the plan name files on
         * every system. Undefined when it is outside the project.
         */
        const inProject = async (file: string) => {
            const path = resolve(named, file);
            const slashes = (from: string) => relative(from, path).split(sep).join("/");
            if (inside(named, path)) return slashes(named);
            if (inside(root, path)) return slashes(root);
            const above: string[] = [];
            for (let at = dirname(path); at !== dirname(at); at = dirname(at)) above.unshift(at);
            for (const at of above) if (await realpath(at).catch(() => undefined) === root) return slashes(at);
            return undefined;
        };
        /** Where `path` really is, every link followed, or `path` when it isn't there: what tells two names of one file apart. */
        const realPathOf = (path: string) => realpath(path).catch(() => path);
        // Every name a file is given by must be one mutate takes on its own: inside the project, and a regular file it can
        // write a mutant to. Then each file once, however many names it was given by: the first name of each real file.
        const placed = await Promise.all(files.map(async file => ({ file, path: await inProject(file) })));
        const outside = placed.filter(({ path }) => path === undefined).map(({ file }) => relative(named, resolve(named, file)).split(sep).join("/"));
        if (outside.length) throw new UsageError(`${outside.map(printedPath).join(", ")} ${outside.length === 1 ? "is" : "are"} outside the project ${printedPath(named)}: name files inside it, or set --root.`);
        const names = placed.map(({ path }) => path!);
        for (const file of names) {
            if (mutantLanguage(file) === undefined) throw new UsageError(`pdd-kit has no mutation operators for ${printedPath(file)}'s language.`);
            const unsafe = await unsafeTarget(root, file);
            if (unsafe !== undefined) throw new UsageError(`${unsafe}.`);
        }
        const relativeFiles: string[] = [];
        const mutated = new Set<string>();
        for (const path of names) {
            const real = await realPathOf(resolve(root, path));
            if (mutated.has(real)) continue;
            mutated.add(real);
            relativeFiles.push(path);
        }
        // What the check reads besides the mutated files, hashed as the run starts: inside the project relative to it, else absolute.
        const inputs: MutationReport["inputs"] = [];
        /** The --input files in the project that aren't a SPOT (one that holds pdd_spot): with the mutated files, the unit's sources, of which a unit leaves out a test. */
        const sources: string[] = [];
        /** The --input files in the project that are SPOTs, which the backend's own command verifies the SPOT way. */
        const spots: string[] = [];
        // Each --input once in the report, by where it really is: under a name inside the project when it was given one,
        // else its absolute path. Each name inside the project is told a source or a SPOT on its own, whatever came first.
        const recorded = new Map<string, number>();
        const classified = new Set<string>();
        for (const name of optionValues(args, "--input")) {
            // An --input is the project's own file only when its path places it in the project and its real path is there too;
            // else it is the file the caller named, outside.
            const placedInput = await inProject(name);
            const within = placedInput !== undefined && inside(root, await realPathOf(join(root, placedInput)));
            const path = within ? placedInput : "";
            const input = within ? join(root, path) : resolve(named, name);
            const text = await readFile(input).catch(() => undefined);
            if (text === undefined) throw new Error(`--input ${printedPath(input)} can't be read.`);
            const real = await realPathOf(input);
            const at = recorded.get(real);
            if (at === undefined) {
                recorded.set(real, inputs.length);
                inputs.push({ path: within ? path : input, sha256: sha256(text) });
            } else if (within && isAbsolute(inputs[at]!.path)) inputs[at] = { path, sha256: inputs[at]!.sha256 };
            // A SPOT is read by the SPOT step, never translated as one of the unit's sources (and a unit leaves out a test).
            // A file both mutated and named as --input is one of the unit's files once, as the mutated one.
            if (!within || classified.has(real) || mutated.has(real)) continue;
            classified.add(real);
            (text.includes("pdd_spot") ? spots : sources).push(path);
        }
        // Without --check, the backend's own command, which reads the contracts as no plain build or test run does: its
        // prove command for a code run, as after the proof, and its check otherwise, as while planning. It is the sh line
        // knowledge shows for the files, their paths with forward slashes, run in sh from the tree's root on every system
        // (Git for Windows' sh on Windows, never cmd). A backend whose command compiles only the files it is given (PAL,
        // palcs) gets one over the unit's sources: the mutated files, then the files the backend tells (its project's), or
        // else the --input files that are neither a SPOT nor a test, unchanged, of which it takes its own language's. The
        // --input SPOTs go to every backend's command, which verifies them the SPOT way. Any other gets the command for each mutated file alone,
        // since one for several files is their unit's, which can read only some of them (Verus's runs in the first file's
        // crate, LemmaScript's leaves out a test file). Files with the same command share it.
        type OwnCheck = { line: string; cwd?: string; argv: string[]; step?: CheckStep };
        const own = new Map<string, OwnCheck>();
        /** How the backend read the files its translator compiles with the mutated ones, when it told them. */
        let toldHow: string | undefined;
        if (given === undefined) {
            if (context === undefined) throw new UsageError(`--check is required: this mutate runs for no backend whose check it could run.\n${usage}`);
            const slashes = (paths: readonly string[]) => paths.map(path => path.split(sep).join("/"));
            // A backend that tells the files its translator compiles with the mutated ones (pulse-csharp's project) is
            // asked once, before anything is copied; it throws when it can't tell them.
            const told = context.sources === undefined ? undefined : await context.sources(slashes(relativeFiles), root, signal);
            toldHow = told?.how;
            const together = context.together ? [...new Set(slashes([...relativeFiles, ...told?.files ?? sources]))] : undefined;
            // A SPOT among the files the command covers already (one its project compiles) stays there, never twice, whatever
            // name it is given: files are one by their real path.
            const covered = new Set(await Promise.all((together ?? []).map(path => realPathOf(join(root, path)))));
            const ownSpots: string[] = [];
            for (const spot of slashes(spots)) if (!covered.has(await realPathOf(join(root, spot)))) ownSpots.push(spot);
            const byLine = new Map<string, OwnCheck>();
            for (const file of relativeFiles) {
                // A SPOT pins a contract, never the code, so a code run's prove leaves the --input SPOTs out, and verifies only
                // those it finds itself, as the CI step does: in pulse-csharp's, a SPOT of a test project would be compiled where
                // the project's own build never compiles it.
                const command = context.command(kind === "code" ? "prove" : "check", together ?? slashes([file]), root, kind === "code" ? [] : ownSpots);
                const argv = shArgv(command.line);
                if (argv === undefined) throw new Error("the backend's own check is an sh script, and this Windows has no Git for Windows sh.exe to run it: install Git for Windows, or pass --check with a command of your own.");
                if (!byLine.has(command.line)) byLine.set(command.line, { ...command, argv });
                own.set(file, byLine.get(command.line)!);
            }
        }
        /** The files' distinct checks, in the files' order. */
        const checks = [...new Set(own.values())];
        /** The check as the report and its cache key read it: the command given, or the backend's own lines, one for each distinct check, each with the step pdd-kit runs after it. */
        const check = given ?? checks.map(command => command.step === undefined ? command.line : `${command.line}\n# then, in pdd-kit: ${command.step.describe}`).join("\n");
        /** git by its absolute path, which mutate runs to give the backend's own check the project's git in each copy. */
        const git = given === undefined ? programOnPath("git") : undefined;
        // git's variables that name a repository, which would take the backend's own check's git past its copy's: those
        // its git lists, and the ones git documents when there is no git to ask.
        const variables = git === undefined ? undefined : await runProcess([git, "rev-parse", "--local-env-vars"], { cwd: root, signal });
        if (variables !== undefined && (variables.exit_code !== 0 || variables.stdout_truncated || !variables.stdout.trim())) throw new Error(`git can't list its repository variables for mutate's copies: ${printedTail(tail(`${variables.stdout}${variables.stderr}`, 2_000))}`);
        const dropped = new Set(["CDPATH", ...gitRepositoryVariables, ...variables?.stdout.split("\n").map(name => name.trim()).filter(Boolean) ?? []].map(name => name.toUpperCase()));
        /** `env` for the backend's own check: no CDPATH, which could take a script's cd to another checkout, and none of git's variables that name a repository, whatever their case (Windows reads names in any). */
        const ownEnv = (env: NodeJS.ProcessEnv = process.env) => Object.fromEntries(Object.entries(env).filter(([name]) => !dropped.has(name.toUpperCase())));
        /**
         * On Windows, the file that holds a backend's own command line, for sh to run: Windows hands a program its arguments as
         * one command line, and the one Git for Windows' sh reads back from it loses the line's newlines and the backslash of
         * its `'\''`. One file for each line, written once, whichever worker asks first, as a new file in the bin folder mutate
         * makes anew in --work for each run, so nothing left in --work can take what is written elsewhere.
         */
        const ownScripts = new Map<string, Promise<string>>();
        const ownScript = (line: string) => {
            let file = ownScripts.get(line);
            if (file === undefined) {
                const path = join(bin!, `own-check-${ownScripts.size}.sh`);
                file = writeFile(path, line, { flag: "wx" }).then(() => path);
                ownScripts.set(line, file);
            }
            return file;
        };
        /**
         * How a check runs in worker `worker`'s tree: the backend's own line in sh from the tree's root, or the given command in
         * --cwd. Just before the backend's own runs, the folder its cd enters and every link the copy holds are checked in this
         * very tree, since a link that stays inside the snapshot can lead out of a tree copied from it; and the tree gets a
         * fresh copy of the project's git.
         */
        const heldCheck = async (worker: number, command: OwnCheck | undefined, options: Omit<Parameters<typeof runProcess>[1], "cwd">) => {
            // Made before the check starts anything, and removed only once nothing it started is known to run on in its
            // process group or job: a check that left processes running, stopped or ending by itself, or a run that ends
            // before it can tell, leaves it, and the worker goes on in new folders, in this run and every later one in
            // --work. A process that left both, which runProcess can't see, isn't counted.
            const inUse = join(scratch, `in-use-${worker}-${generation.get(worker) ?? 0}`);
            await writeFile(inUse, "", { flag: "wx" });
            let leftRunning = false;
            try {
                return await runCheck(worker, command, { ...options, onLeftRunning: why => { leftRunning = true; options.onLeftRunning?.(why); } });
            } finally {
                if (leftRunning) generation.set(worker, (generation.get(worker) ?? 0) + 1);
                else await rm(inUse, { force: true });
            }
        };
        const runCheck = async (worker: number, command: OwnCheck | undefined, options: Omit<Parameters<typeof runProcess>[1], "cwd">) => {
            const tree = treeOf(worker);
            if (command === undefined) return await runProcess(shell(given!), { ...options, cwd: join(tree, within) });
            const real = await realpath(tree);
            if (command.cwd !== undefined) {
                const folder = await realpath(resolve(tree, command.cwd)).catch(() => undefined);
                if (folder === undefined || !inside(real, folder)) throw new Error(outsideCopy(command.cwd));
            }
            for (const link of links) {
                const target = linkTarget(join(tree, link));
                if (target === undefined) throw new Error(linkUnfollowed(pathFrom(tree, join(tree, link))));
                if (target !== null && !inside(real, target) && !shared.some(folder => inside(folder, target))) throw new Error(linkOutOfCopy(pathFrom(tree, join(tree, link))));
            }
            if (projectRepository !== undefined) {
                const folder = folderOf("git", worker);
                await retryRemoval(() => rm(folder, { recursive: true, force: true }));
                await cp(projectRepository, folder, { recursive: true });
                await writeFile(join(tree, ".git"), `gitdir: ${folder.split(sep).join("/")}\n`);
            }
            // With no git folder of its own, a tree's git stops at --work rather than finding a repository around it.
            // pdd-kit, which a prove command calls by name, is the one running mutate: its folder comes first on PATH.
            const argv = process.platform === "win32" ? [command.argv[0]!, await ownScript(command.line)] : command.argv;
            const env = { ...withFirstOnPath(ownEnv(options.env), bin!), GIT_CEILING_DIRECTORIES: realScratch };
            const started = Date.now();
            const result = await runProcess(argv, { ...options, cwd: tree, env });
            if (command.step === undefined || result.exit_code !== 0 || result.timed_out) return result;
            // The backend's step after its line runs in this tree too, within what is left of the mutant's time.
            const left = options.timeoutMs === undefined ? undefined : options.timeoutMs - (Date.now() - started);
            // A caller's abort comes first: a cancelled run records nothing, not even a timeout.
            options.signal?.throwIfAborted();
            if (left !== undefined && left <= 0) return { ...result, exit_code: null, timed_out: true };
            const limit = left === undefined ? undefined : AbortSignal.timeout(left);
            const stop = limit === undefined ? options.signal : options.signal === undefined ? limit : AbortSignal.any([options.signal, limit]);
            let stepped;
            try {
                stepped = await command.step.run(tree, Object.fromEntries(Object.entries(env).filter((entry): entry is [string, string] => entry[1] !== undefined)), stop ?? new AbortController().signal, options.onLeftRunning);
            } catch (error) {
                // A caller's abort, whenever it came, cancels the run, as runMutant handles a rejection. A step whose time ran
                // out rejects with the timeout's own reason, as runProcess rejects with its signal's: the mutant timed out,
                // only when the deadline won the signal the step ran under and that abort is what it rejected with. Any other
                // error stops mutate.
                options.signal?.throwIfAborted();
                if (limit?.aborted === true && stop?.reason === limit.reason && error === limit.reason) return { ...result, exit_code: null, timed_out: true };
                throw error;
            }
            // A step that resolves after a caller's abort, as one can while it reads or removes what it left, is cancelled
            // too, never an outcome. It timed out only when the deadline won the signal it ran under.
            options.signal?.throwIfAborted();
            const timedOut = limit?.aborted === true && stop?.reason === limit.reason;
            return { ...result, exit_code: timedOut ? null : stepped.exitCode, timed_out: timedOut, stdout: `${result.stdout}${stepped.output}` };
        };
        const texts = new Map<string, string>();
        const runFiles: { file: string; text: string; language: MutantLanguage }[] = [];
        for (const file of relativeFiles) {
            const language = mutantLanguage(file);
            if (language === undefined) throw new UsageError(`pdd-kit has no mutation operators for ${printedPath(file)}'s language.`);
            const text = await readFile(join(root, file), "utf8").catch(() => undefined);
            if (text === undefined) throw new Error(`${printedPath(file)} can't be read in ${printedPath(root)}.`);
            texts.set(file, text);
            runFiles.push({ file, text, language });
        }
        const all = runMutants(runFiles, kind);
        // The run's mutants, as indices into `all`, in the order it tries them: the seed's order, whose first --max are the ones a run of that size checks.
        const order = mutantOrder(all, seed).slice(0, max).filter((_, place) => shard === undefined || place % shard.of === shard.index - 1);
        const iterating = sample !== undefined || budget !== undefined;
        const tried = sample === undefined ? order : order.slice(0, sample);
        const deadline = budget === undefined ? undefined : begun + budget;
        const snapshot = join(scratch, "snapshot");
        const ownLinks = await copyProject(root, snapshot, out);
        await ownFolder(snapshot);
        // The backend's check enters its folder in the copy, which must be a folder of the copy itself, with its links and
        // `..` followed: a folder outside it would check files mutate never changed.
        for (const command of checks) {
            if (command.cwd === undefined) continue;
            const folder = resolve(snapshot, command.cwd);
            const real = await realpath(folder).catch(() => undefined);
            if (isAbsolute(command.cwd) || !inside(snapshot, folder) || real === undefined || !inside(await realpath(snapshot), real)) {
                throw new Error(outsideCopy(command.cwd));
            }
        }
        const realScratch = await realpath(scratch);
        const realRoot = await realpath(root);
        // Every link the copy holds must lead into the copy or into a dependency folder mutate links in, where no file is
        // mutated, for any cd or read of the backend's own check: one that leads out could take it to files mutate never
        // changed. A link that leads nowhere reads nothing. Only the links mutate made (each by its path and target) to a
        // dependency folder that holds neither the project nor --work go unchecked.
        const sharedOf = new Map<string, string>();
        for (const [path, target] of ownLinks) {
            const folder = await realpath(target).catch(() => undefined);
            if (folder !== undefined && !inside(folder, realRoot) && !inside(folder, realScratch)) sharedOf.set(path, folder);
        }
        const shared = [...sharedOf.values()];
        const links = given === undefined ? (await linksIn(snapshot)).filter(({ path, target }) => !(ownLinks.get(path) === target && sharedOf.has(path))).map(({ path }) => path) : [];
        const projectRepository = git === undefined ? undefined : await projectGit(root, join(scratch, "git"), git, ownEnv(), signal);
        const bin = given === undefined ? await freshFolder(join(scratch, "bin")) : undefined;
        if (bin !== undefined) await ownPddKit(bin);
        const within = optionValue(args, "--cwd") ?? ".";
        const started = new Date().toISOString();
        // A worker whose check left processes running, which may still hold or write its tree, temporary folder, git folder
        // and Cargo build folder, goes on in new ones, never in what they hold (heldCheck's in-use file).
        const generation = await workerFolders(scratch);
        const folderOf = (kind: string, worker: number) => join(scratch, `${kind}-${worker}${generation.get(worker) ? `-${generation.get(worker)}` : ""}`);
        const treeOf = (worker: number) => folderOf("tree", worker);
        /**
         * The environment worker `worker`'s check `command` runs in: a TMPDIR emptied for each check, and a CARGO_TARGET_DIR
         * that keeps Rust's builds between that worker's runs of that check, in this run and later ones in --work, and no
         * other check's, which could leave there what this one reads: its name holds the check's own digest.
         */
        const workerEnv = async (worker: number, mutant: string, command: OwnCheck | undefined) => {
            const temporary = folderOf("tmp", worker);
            await retryRemoval(() => rm(temporary, { recursive: true, force: true }));
            await mkdir(temporary, { recursive: true });
            const builds = `cargo-${worker}${generation.get(worker) ? `-${generation.get(worker)}` : ""}-${sha256(JSON.stringify(command === undefined ? ["given", within, given] : ["own", command.line])).slice(0, 12)}`;
            return { ...process.env, TMPDIR: temporary, TEMP: temporary, TMP: temporary, CARGO_TARGET_DIR: await keptFolder(join(scratch, builds)), PDD_KIT_MUTANT: mutant };
        };
        // Each distinct check once on the unmutated files, each in a fresh tree as a mutant's is, so none reads what another
        // left; the first that fails stops the run. The slowest sets each mutant's time limit, and the heaviest how many
        // run at once.
        let baselineMs = 0;
        const loads: CheckLoad[] = [];
        for (const command of given === undefined ? checks : [undefined]) {
            await freshTree(snapshot, treeOf(1));
            const measure = await measured(async onSpawn => heldCheck(1, command, { signal, env: await workerEnv(1, "", command), onSpawn }));
            const { result } = measure;
            if (result.exit_code !== 0) {
                throw new Error([`the check fails on the unmutated files (exit ${result.exit_code ?? "by signal"}), so no mutant can be judged. Fix the check first.`, `$ ${command?.line ?? given!}`, printedTail(tail(`${result.stdout}${result.stderr}`, 4_000))].join("\n"));
            }
            baselineMs = Math.max(baselineMs, measure.ms);
            loads.push(measure.load);
        }
        const load: CheckLoad = {
            cores: Math.max(...loads.map(each => each.cores)), memory: Math.max(...loads.map(each => each.memory)),
            idleCores: Math.min(...loads.map(each => each.idleCores)), freeMemory: Math.min(...loads.map(each => each.freeMemory)),
        };
        // An explicit --timeout is each mutant's time as given. Without one, ten times the unmutated check's, and at least a
        // minute: the unmutated check may reuse a build cache (Lean's .olean files, cargo's target) that a mutated rebuild
        // can't, so the report says how the limit was set, and a slow rebuild needs --timeout.
        const perMutant = limit ?? Math.max(60_000, baselineMs * 10);
        const jobs = wholeNumber(jobsArgument) ?? mutantJobs(load, tried.length);
        // Only an iteration run reads the cache, under a key of everything the check reads and runs with, and how many ran beside it.
        const cacheDirectory = await keptFolder(join(scratch, "cache"));
        const runKey = sha256(JSON.stringify({ check, cwd: within, project: await treeDigest(snapshot), git: projectRepository === undefined ? undefined : await treeDigest(projectRepository), inputs, named: await namedFiles(check), toolchain: toolchainDigest(pins, process.env), jobs }));
        const keys = tried.map(index => sha256(`${runKey}\n${all[index]!.file}\n${sha256(applyMutant(texts.get(all[index]!.file)!, all[index]!))}`));
        /**
         * The outcomes a check gives the same way however many run beside it, which the cache keeps and a rerun alone never
         * repeats. Each is kept with the report schema that names it, so an outcome an earlier pdd-kit read from the same exit
         * status another way (125 was killed before unviable existed) is never reused.
         */
        type Settled = "killed" | "survived" | "unviable";
        const settled = (outcome: unknown): outcome is Settled => outcome === "killed" || outcome === "survived" || outcome === "unviable";
        const reusable = new Map<number, Settled>();
        if (iterating) {
            for (const [position, key] of keys.entries()) {
                const value = await readFile(join(cacheDirectory, `${key}.json`), "utf8").then(text => JSON.parse(text) as { schema?: unknown; outcome?: unknown }, () => undefined);
                if (value?.schema === mutationReportSchemaId && settled(value.outcome)) reusable.set(position, value.outcome);
            }
        }
        const keep = async (key: string, outcome: Settled) => {
            await mkdir(cacheDirectory, { recursive: true });
            const temporary = join(cacheDirectory, `${key}.${process.pid}.${randomBytes(4).toString("hex")}.tmp`);
            await writeFile(temporary, `${JSON.stringify({ schema: mutationReportSchemaId, outcome })}\n`);
            await rename(temporary, join(cacheDirectory, `${key}.json`));
        };
        const workers = workerCount(jobs, tried.length, reusable.size);

        type Result = { outcome: ReportedMutant["outcome"]; cached: boolean };
        /**
         * One mutant's check on a fresh copy of the snapshot, the mutated file written anew so it is never a link; undefined
         * when `stop` ended it: a mutant after an iteration run's first survivor, or one running when its budget ran out.
         */
        const runMutant = async (worker: number, position: number, stop: AbortSignal): Promise<Result | undefined> => {
            // A caller's abort stops a mutant before mutate touches its tree, and after each wait on the way to writing it
            // (the copy's mode, its removal, the new file's opening), so a run cancelled as it turns to the next mutant, or
            // to one it runs again alone, writes no mutant, whenever those file system calls finish.
            signal.throwIfAborted();
            const mutant = all[tried[position]!]!;
            const tree = treeOf(worker);
            await freshTree(snapshot, tree);
            const path = join(tree, mutant.file);
            // The snapshot's mode, which the tree's copy has, so a mutated script stays as executable as the file it mutates.
            const { mode } = await lstat(join(snapshot, mutant.file));
            signal.throwIfAborted();
            await rm(path, { force: true });
            signal.throwIfAborted();
            const mutated = await open(path, "wx");
            try {
                signal.throwIfAborted();
                await mutated.writeFile(applyMutant(texts.get(mutant.file)!, mutant));
                await mutated.chmod(mode & 0o777);
            } finally {
                await mutated.close();
            }
            try {
                // A check, or its backend's step, whose time ran out while what it started may still run says nothing of the
                // mutant, as outcomeOf's left_running does. One that ended by itself is judged by its exit all the same.
                let leftRunning = false;
                const result = await heldCheck(worker, own.get(mutant.file), { timeoutMs: perMutant, signal: AbortSignal.any([signal, stop]), env: await workerEnv(worker, mutant.id, own.get(mutant.file)), onLeftRunning: () => { leftRunning = true; } });
                return { outcome: leftRunning && result.timed_out ? "error" : outcomeOf(result), cached: false };
            } catch (error) {
                if (signal.aborted || !stop.aborted) throw error;
                return undefined;
            }
        };
        const results = new Map<number, Result>();
        let next = 0;
        // An iteration run's first survivor's position; tried.length, past every mutant, while none has survived.
        let stopAt = tried.length;
        const timeUp = new AbortController();
        const running = new Map<number, AbortController>();
        const record = async (position: number, result: Result) => {
            results.set(position, result);
            if (!result.cached && settled(result.outcome)) await keep(keys[position]!, result.outcome);
            if (iterating && result.outcome === "survived" && position < stopAt) {
                stopAt = position;
                for (const [at, controller] of running) if (at > stopAt) controller.abort();
            }
        };
        const timer = deadline === undefined ? undefined : setTimeout(() => timeUp.abort(), Math.max(0, deadline - Date.now()));
        const worker = async (index: number) => {
            // After the caller cancels, no worker takes another mutant, so none copies a tree or writes a mutant for a run that already failed.
            for (;;) {
                const position = next;
                next++;
                if (!takesNext(position, tried.length, stopAt < tried.length, stopAt, timeUp.signal.aborted, signal.aborted)) break;
                const reused = reusable.get(position);
                if (reused !== undefined) {
                    await record(position, { outcome: reused, cached: true });
                    continue;
                }
                const controller = new AbortController();
                running.set(position, controller);
                try {
                    const result = await runMutant(index, position, AbortSignal.any([controller.signal, timeUp.signal]));
                    if (result !== undefined) await record(position, result);
                } finally {
                    running.delete(position);
                }
            }
        };
        /** How many the report lists: the mutants in the order tried, up to the first that didn't run and, when iterating, the first survivor. */
        const reportedCount = () => {
            const has = tried.map((_, position) => results.has(position));
            const outcomes = tried.map((_, position) => results.get(position)?.outcome ?? "error");
            return reportedLength(outcomes, has, iterating);
        };
        let rerun = 0;
        try {
            await Promise.all(Array.from({ length: workers }, (_, index) => worker(index + 1)));
            // Beside other checks a mutant can time out, or end abnormally for want of memory, where alone it wouldn't: each that
            // did runs again alone, within the budget; one the budget leaves no time for has no outcome, so the run is partial.
            if (workers > 1) {
                for (let position = 0, count = reportedCount(); position < count; position++) {
                    if (position > stopAt) break;
                    if (!rerunsAlone(workers, results.get(position)!.outcome)) continue;
                    // After the caller cancels, no rerun copies a tree or writes a mutant for a run that already failed.
                    signal.throwIfAborted();
                    const result = timeUp.signal.aborted ? undefined : await runMutant(1, position, timeUp.signal);
                    if (result === undefined) {
                        results.delete(position);
                        break;
                    }
                    rerun++;
                    await record(position, result);
                }
            }
            // The caller's cancel fails the run whenever it came before this point, even while no check ran to reject it,
            // so a cancelled run writes no report. A cancel that comes after it leaves the report to be written.
            signal.throwIfAborted();
        } finally {
            clearTimeout(timer);
        }
        const positions = Array.from({ length: reportedCount() }, (_, position) => position).sort((left, right) => tried[left]! - tried[right]!);
        const reported: ReportedMutant[] = positions.map(position => {
            const mutant = all[tried[position]!]!;
            return { id: `${mutant.file}:${mutant.id}`, file: mutant.file, operator: mutant.operator, line: mutant.line, before: mutant.before, after: mutant.after, outcome: results.get(position)!.outcome };
        });
        const cached = positions.filter(position => results.get(position)!.cached).length;
        const survivors = reported.filter(mutant => mutant.outcome === "survived");
        const timedOut = reported.filter(mutant => mutant.outcome === "timeout");
        const errors = reported.filter(mutant => mutant.outcome === "error");
        const unviable = reported.filter(mutant => mutant.outcome === "unviable");
        const killed = reported.filter(mutant => mutant.outcome === "killed").length + timedOut.length;
        // Partial when a mutant the run chose has no outcome: an iteration run that stopped at a survivor, its --sample or its --budget.
        const partial = reported.length < order.length;
        const reason = stoppedReason(reported.length, order.length, survivors.length, timeUp.signal.aborted);
        const stopped = reason === "none" ? undefined : reason;
        const report: MutationReport = {
            schema: mutationReportSchemaId, kind, root, files: relativeFiles.map(path => ({ path, sha256: sha256(texts.get(path)!) })), inputs,
            check, seed, available: all.length, generated: reported.length, killed, timed_out: timedOut.length, unviable: unviable.length,
            partial, planned: order.length, ...stopped === undefined ? {} : { stopped }, ...shard === undefined ? {} : { shard }, cached, jobs: workers,
            mutants: reported, started, finished: new Date().toISOString(),
        };
        await mkdir(dirname(resolve(out)), { recursive: true });
        await writeFile(resolve(out), `${JSON.stringify(report, null, 2)}\n`);
        const listed = (mutant: ReportedMutant) => `  ${mutant.id}  ${mutant.file}:${mutant.line}\n    - ${mutant.before.trim()}\n    + ${mutant.after.trim() || "(line removed)"}`;
        const byTimeout = timedOut.length ? ` (${timedOut.length} by timeout)` : "";
        const abnormal = `${unviable.length ? `, ${unviable.length} unviable` : ""}${errors.length ? `, ${errors.length} ended abnormally` : ""}`;
        return [
            stopped === undefined
                ? `MUTATION ${kind}: ${report.generated} mutants of ${report.available} sites, ${killed} killed${byTimeout}, ${survivors.length} survived${abnormal}; score ${Math.round(mutationScore(report, 0) * 100)}% before any equivalent is confirmed.`
                : `PARTIAL MUTATION ${kind}: ${stoppedBecause[stopped]}, after ${report.generated} of the run's ${order.length} mutants in seed ${seed}'s order: ${killed} killed${byTimeout}, ${survivors.length} survived${abnormal}. The gate never reads a partial run: run mutate without --sample and --budget once before spec-quality.`,
            ...survivors.length ? ["Survivors (each is a behavior nothing the check ran noticed, or an equivalent mutant):", ...survivors.map(listed)] : [],
            ...timedOut.length ? [`Timed out, even run alone (each counts as killed; the gate refuses a run where more than ${specQualityThresholds.timeoutShare * 100}% did, so raise --timeout if many did):`, ...timedOut.map(listed)] : [],
            ...unviable.length ? [`Unviable: the check exited 125, as when the backend's tool refuses to read the mutated files, so no contract judged them; they count toward no score, and the gate refuses a kind where more than ${specQualityThresholds.unviableShare * 100}% are:`, ...unviable.map(listed)] : [],
            ...errors.length ? ["Ended abnormally, even run alone (a signal, or an exit status of 128 or more), which says nothing about the mutant; the gate refuses this run, so make the check exit 1 to 127 when it fails (125 when it can't check the mutant):", ...errors.map(listed)] : [],
            ...stopped === undefined && survivors.length ? ["While you fix them, rerun with --sample <n> or --budget <seconds>, which stop at the first survivor; then run the full set once more before the gate."] : [],
            `Check: ${given ?? (checks.length === 1 ? `the backend's own ${kind === "code" ? "prove command" : "check"} for the files, the one knowledge names` : `the backend's own ${kind === "code" ? "prove command" : "check"} for each file, the one knowledge names for it: ${checks.length} commands`)} (in ${within}, ${baselineMs} ms unmutated, ${perMutant / 1000} s per mutant at most). Seed ${seed}.`,
            ...toldHow === undefined ? [] : [`Sources: ${toldHow}.`],
            limit === undefined
                ? `Time limit: ${Math.round(perMutant / 100) / 10} s per mutant, ten times the unmutated check's ${(baselineMs / 1000).toFixed(1)} s and at least 60 s; a mutant that rebuilds what the unmutated check found already built may need --timeout.`
                : `Time limit: ${Math.round(perMutant / 100) / 10} s per mutant (--timeout).`,
            `Ran ${workers} at a time${jobsArgument !== undefined ? " (--jobs)" : `: the unmutated check kept ${load.cores.toFixed(1)} cores busy and took ${gib(load.memory)}, with ${load.idleCores.toFixed(1)} cores idle and ${gib(load.freeMemory)} available`}${rerun ? `; ${rerun} that timed out or ended abnormally beside others ran again alone` : ""}.${iterating ? ` ${cached} of ${reported.length} outcomes reused from --work's cache.` : ""}`,
            `Report: ${resolve(out)}`,
        ].join("\n");
    },
});

/** What a crosscheck manifest names, as the differential tool reads it. */
interface Manifest {
    generate?: string[];
    run_original?: string[];
    run_model?: string[];
    run_extracted?: string[];
    edge_cases?: string;
    coverage?: string[];
    replay?: string[];
    /** Every file the harness reads, from the project root: the real code, the model or extracted code and the harness's own programs. */
    files?: string[];
}

const isArgv = (value: unknown): value is string[] => Array.isArray(value) && value.length > 0 && value.every(item => typeof item === "string");

/** A line as a comparable value: its JSON with object keys in order, or the trimmed text when it isn't JSON. */
function canonical(line: string): string {
    try {
        const sorted = (value: unknown): unknown => Array.isArray(value) ? value.map(sorted)
            : value !== null && typeof value === "object" ? Object.fromEntries(Object.keys(value).sort().map(key => [key, sorted((value as Record<string, unknown>)[key])]))
            : value;
        return JSON.stringify(sorted(JSON.parse(line)));
    } catch {
        return line.trim();
    }
}

const lines = (text: string) => text.split(/\r?\n/).filter(line => line.trim() !== "");

const differentialUsage = "Usage: pdd-kit tool <backend> differential <harness> --out <report.json> [--seed <seed>] [--cases <n>] [--timeout <seconds>] [--root <dir>]";

const differentialSummary = "Runs a unit's crosscheck differential harness and writes a JSON report.";

const differentialExample: Record<string, { harness: string; mode: string; count: string }> = {
    tla: { harness: "src/Handshake.model/crosscheck", mode: "replay", count: "100 generated traces" },
    verus: { harness: "crosscheck/Refund", mode: "pairwise", count: "1000 generated inputs" },
    lemmascript: { harness: "crosscheck/Clamp", mode: "pairwise", count: "1000 generated inputs" },
    "pulse-c": { harness: "crosscheck/Ring", mode: "pairwise", count: "1000 generated inputs" },
    "pulse-csharp": { harness: "crosscheck/Ledger", mode: "pairwise", count: "1000 generated inputs" },
    gobra: { harness: "crosscheck/SafeMidpoint", mode: "pairwise", count: "1000 generated inputs" },
    "fstar-fsharp": { harness: "src/Shipping/crosscheck", mode: "pairwise", count: "1000 generated inputs" },
};

const differentialHelp = (backend: string): ToolHelp => {
    const sample = differentialExample[backend] ?? differentialExample.verus!;
    return {
        summary: differentialSummary,
        usage: `pdd-kit tool ${backend} differential <harness> --out <report.json> [options]`,
        details: [
            "Reads manifest.json from <harness>. Pairwise harnesses run generate (PDD_CASES inputs for PDD_SEED), feed edge_cases and generated JSON lines to run_original and run_model (or run_extracted), and compare every output. Replay harnesses run replay over PDD_CASES traces and read a final JSON summary line, which counts as a replay only when its replayed equals cases plus edge_cases. An optional coverage command reports real-code line coverage (0 to 100).",
        ],
        arguments: [
            { term: "<harness>", description: "Path to the unit's crosscheck directory (containing manifest.json) or directly to its manifest.json." },
        ],
        options: [
            { term: "--out <report.json>", description: "Required. Output path for the JSON differential report read by spec-quality." },
            { term: "--seed <seed>", description: "Seed passed to the harness in PDD_SEED. Default: random 12-character hex string." },
            { term: "--cases <count>", description: `Number of generated inputs or traces passed in PDD_CASES. Default: ${specQualityThresholds.differentialCases} for pairwise, ${specQualityThresholds.replayCases} for replay.` },
            { term: "--timeout <seconds>", description: "Per-command timeout in seconds (> 0, at most 2147483). Default: no limit." },
            { term: "--root <dir>", description: "The project root used to resolve relative paths. Default: the current directory." },
        ],
        exitCodes: [
            { term: "0", description: "Ran and printed the differential summary, with any problem the run met." },
            { term: "1", description: "The harness's manifest couldn't be read or follows neither differential protocol, or the run couldn't complete." },
            { term: "2", description: "An argument or option was missing, or wasn't recognized." },
        ],
        example: [
            `pdd-kit tool ${backend} differential ${sample.harness} \\`,
            "  --out /tmp/diff-report.json --seed 42",
        ].join("\n"),
        expectedOutput: [
            `DIFFERENTIAL ${sample.mode}: ${sample.count} and 12 edge cases, seed 42: 0 disagreements; ...`,
            "Report: /tmp/diff-report.json",
        ].join("\n"),
    };
};

const differential: BackendTool = {
    describe: differentialSummary,
    help: differentialHelp,
    writesProject: true,
    async run(args, signal) {
        const options = ["--out", "--seed", "--cases", "--timeout", "--root"];
        const target = positionals(args, options)[0];
        const out = optionValue(args, "--out");
        if (target === undefined || !out) throw new UsageError(`${target === undefined ? "Name the harness" : "--out is required"}.\n${differentialUsage}`);
        secondsArgument("--timeout", optionValue(args, "--timeout"), differentialUsage);
        const root = resolve(optionValue(args, "--root") ?? process.cwd());
        const manifestPath = resolve(root, target.endsWith(".json") ? target : join(target, "manifest.json"));
        const manifestText = await readFile(manifestPath, "utf8").catch(() => undefined);
        if (manifestText === undefined) throw new Error(`${printedPath(manifestPath)} can't be read.`);
        let manifest: Manifest;
        try {
            manifest = JSON.parse(manifestText) as Manifest;
        } catch (error) {
            throw new Error(`${printedPath(manifestPath)} isn't JSON: ${(error as Error).message}`);
        }
        const dir = dirname(manifestPath);
        // What the run reads, hashed as it starts, so the gate can tell when the code, the model or the harness changed.
        const named = Array.isArray(manifest.files) && manifest.files.every(file => typeof file === "string") ? manifest.files : [];
        const edgeFile = typeof manifest.edge_cases === "string" ? pathFrom(root, resolve(dir, manifest.edge_cases)) : undefined;
        const hashed: DifferentialReport["files"] = [];
        const unread: string[] = [];
        for (const path of [...new Set([...named.map(file => pathFrom(root, resolve(root, file))), ...edgeFile === undefined ? [] : [edgeFile]])]) {
            const text = await readFile(resolve(root, path)).catch(() => undefined);
            if (text === undefined) unread.push(path);
            else hashed.push({ path, sha256: sha256(text) });
        }
        const limit = seconds(optionValue(args, "--timeout"));
        const seed = optionValue(args, "--seed") ?? randomBytes(6).toString("hex");
        const model = manifest.run_model ?? manifest.run_extracted;
        const pairwise = isArgv(manifest.generate) && isArgv(manifest.run_original) && isArgv(model);
        if (!pairwise && !isArgv(manifest.replay)) {
            throw new Error(`${printedPath(manifestPath)} follows neither differential protocol: name \`generate\`, \`run_original\` and \`run_model\` (or \`run_extracted\`) for a pairwise harness, or \`replay\` for a trace-replay one, each an argv array.`);
        }
        const cases = Number(optionValue(args, "--cases") ?? (pairwise ? specQualityThresholds.differentialCases : specQualityThresholds.replayCases));
        const env = { ...process.env, PDD_SEED: seed, PDD_CASES: String(cases) };
        const started = new Date().toISOString();
        const errors: string[] = unread.map(path => `${path}, which the manifest names, can't be read`);
        const examples: DifferentialReport["examples"] = [];
        let disagreements = 0;
        let edgeCount = 0;
        let caseCount = 0;
        let inputs: string[] = [];
        const run = async (argv: readonly string[], input: string, name: string) => {
            const result = await runProcess(argv, { cwd: dir, timeoutMs: limit, signal, env, input });
            if (result.timed_out) errors.push(`${name} timed out after ${(limit ?? 0) / 1000} s`);
            else if (result.exit_code !== 0) errors.push(`${name} exited ${result.exit_code ?? "by signal"}: ${printedTail(tail(result.stderr.trim() || result.stdout.trim(), 300))}`);
            return result;
        };
        if (pairwise) {
            const edges = manifest.edge_cases === undefined ? [] : lines(await readFile(resolve(dir, manifest.edge_cases), "utf8").catch(() => { errors.push(`the edge cases file ${manifest.edge_cases} can't be read`); return ""; }));
            const generated = lines((await run(manifest.generate!, "", "generate")).stdout);
            edgeCount = edges.length;
            caseCount = generated.length;
            inputs = [...edges, ...generated];
            const stdin = `${inputs.join("\n")}\n`;
            const [original, modelled] = await Promise.all([run(manifest.run_original!, stdin, "run_original"), run(model!, stdin, manifest.run_model ? "run_model" : "run_extracted")]);
            const left = lines(original.stdout);
            const right = lines(modelled.stdout);
            if (left.length !== inputs.length) errors.push(`run_original printed ${left.length} outputs for ${inputs.length} inputs`);
            if (right.length !== inputs.length) errors.push(`${manifest.run_model ? "run_model" : "run_extracted"} printed ${right.length} outputs for ${inputs.length} inputs`);
            for (let index = 0; index < Math.min(left.length, right.length, inputs.length); index++) {
                if (canonical(left[index]!) === canonical(right[index]!)) continue;
                disagreements++;
                if (examples.length < 5) examples.push({ input: inputs[index]!, original: left[index]!, model: right[index]! });
            }
        } else {
            const replayed = await run(manifest.replay!, "", "replay");
            const last = lines(replayed.stdout).at(-1);
            try {
                const summary = JSON.parse(last ?? "") as { cases?: unknown; edge_cases?: unknown; disagreements?: unknown; replayed?: unknown; examples?: unknown };
                const whole = (value: unknown): value is number => typeof value === "number" && Number.isInteger(value) && value >= 0;
                caseCount = whole(summary.cases) ? summary.cases : 0;
                edgeCount = whole(summary.edge_cases) ? summary.edge_cases : 0;
                disagreements = whole(summary.disagreements) ? summary.disagreements : 0;
                if (!whole(summary.cases) || !whole(summary.disagreements) || (summary.edge_cases !== undefined && !whole(summary.edge_cases))) errors.push("replay's last line names no whole, non-negative cases, edge_cases and disagreements");
                // A replay is evidence only over the traces TLC judged, so the summary must say it judged every one.
                else if (!whole(summary.replayed) || summary.replayed !== caseCount + edgeCount) {
                    errors.push(`replay's last line says TLC judged ${whole(summary.replayed) ? summary.replayed : "no number of"} traces, not all ${caseCount + edgeCount} (cases plus edge_cases): name them as "replayed"`);
                }
                if (Array.isArray(summary.examples)) for (const example of summary.examples.slice(0, 5)) examples.push({ input: JSON.stringify(example), original: "", model: "" });
            } catch {
                errors.push("replay's last line isn't the JSON summary {\"cases\",\"edge_cases\",\"disagreements\",\"replayed\"}");
            }
        }
        let coverage: number | null = null;
        if (isArgv(manifest.coverage)) {
            const measured = await run(manifest.coverage, `${inputs.join("\n")}\n`, "coverage");
            const value = Number(/(\d+(?:\.\d+)?)\s*%?\s*$/.exec(lines(measured.stdout).at(-1) ?? "")?.[1]);
            if (Number.isFinite(value) && value >= 0 && value <= 100) coverage = value;
            else errors.push("coverage printed no percentage from 0 to 100 last");
        }
        const report: DifferentialReport = {
            schema: differentialReportSchemaId, root, manifest: { path: pathFrom(root, manifestPath), sha256: sha256(manifestText) }, files: hashed,
            mode: pairwise ? "pairwise" : "replay", seed, cases: caseCount, edge_cases: edgeCount, disagreements, examples, coverage, errors, started, finished: new Date().toISOString(),
        };
        await mkdir(dirname(resolve(out)), { recursive: true });
        await writeFile(resolve(out), `${JSON.stringify(report, null, 2)}\n`);
        return [
            `DIFFERENTIAL ${report.mode}: ${caseCount} generated ${pairwise ? "inputs" : "traces"} and ${edgeCount} edge cases, seed ${seed}: ${disagreements} disagreement${disagreements === 1 ? "" : "s"}${coverage === null ? "; no coverage measured" : `; ${coverage}% line coverage of the real code`}.`,
            ...examples.map(example => pairwise ? `  input ${example.input}\n    code  ${example.original}\n    model ${example.model}` : `  ${example.input}`),
            ...errors.map(error => `PROBLEM ${error}`),
            ...named.length ? [] : ["PROBLEM the manifest names no files: list the real code, the model or extracted code and the harness's own programs in `files`, from the project root, so the gate can tell when they change."],
            `Report: ${resolve(out)}`,
        ].join("\n");
    },
};


const relations = ["in-place", "model", "extraction"] as const satisfies readonly ArtifactRelation["kind"][];

const gateUsage = "Usage: pdd-kit tool <backend> spec-quality --unit <name> --report <report.json>… [--phase {plan|prove}] [--relation {in-place|model|extraction}] [--source <file>]… [--spec <file>]… [--spot <file>]… [--proof <file>]… [--tests <n>] [--claims <claims.json>] [--review <review.json>]… [--coverage-note '<why>'] [--scratch <dir>] [--root <dir>] [--out <gate.json>]";

const headline: Record<SpecQualityJudgement["status"], string> = { pass: "PASS", fail: "FAIL", "pending-review": "PENDING REVIEW" };
const exitCodes: Record<SpecQualityJudgement["status"], number> = { pass: 0, fail: 1, "pending-review": 3 };

const gateSummary = "Evaluates mutation and differential reports against pdd-kit's spec-quality bars.";

const gateHelp = (relation: ArtifactRelation["kind"]) => (backend: string): ToolHelp => {
    const sample = mutateExample[backend] ?? mutateExample.verus!;
    const separate = relation === "model" || relation === "extraction";
    const diffSample = differentialExample[backend] ?? differentialExample.verus!;
    const example = separate
        ? [
            `pdd-kit tool ${backend} spec-quality --unit ${sample.unit} --phase plan \\`,
            "  --report /tmp/mut-spec.json --report /tmp/mut-model.json \\",
            `  --report /tmp/diff-report.json --source ${sample.source} \\`,
            `  --spec ${sample.file} --spot ${sample.input}`,
        ].join("\n")
        : [
            `pdd-kit tool ${backend} spec-quality --unit ${sample.unit} --phase plan \\`,
            `  --report /tmp/mut-spec.json --spec ${sample.file} --spot ${sample.input}`,
        ].join("\n");
    const expectedOutput = separate
        ? [
            `SPEC QUALITY PASS: ${sample.unit}, planning, ${relation}.`,
            `  ${sample.unit}: spec mutants: 12 of 12 killed, score 100%; model mutants: 20 of 20 killed,`,
            `  score 100%; differential: ${diffSample.count} and 4 edge cases, 0 disagreements, ...`,
        ].join("\n")
        : [
            `SPEC QUALITY PASS: ${sample.unit}, planning, ${relation}.`,
            `  ${sample.unit}: spec mutants: 12 of 12 killed, score 100%`,
        ].join("\n");
    return {
        summary: gateSummary,
        usage: `pdd-kit tool ${backend} spec-quality --unit <name> --report <report.json>… [options]`,
        details: [
            "Reads the JSON reports written by mutate and differential, checks file hashes, thresholds, and equivalence reviews, and prints PASS, FAIL, or PENDING REVIEW.",
            separate
                ? `With --relation ${relation}, --phase plan requires spec mutation, model mutation, and differential reports (plus --source so the real code is hashed).`
                : "With --relation in-place, --phase plan requires a spec mutation report covering the unit's --spec and --spot files.",
        ],
        options: [
            { term: "--unit <name>", description: "Required. The unit name being evaluated." },
            { term: "--report <report.json>", description: "Required, repeatable. Path to a mutation or differential JSON report." },
            { term: "--phase {plan|prove}", description: "The workflow phase to judge (plan checks spec/model runs; prove checks code/model runs after proof). Default: plan." },
            { term: "--relation {in-place|model|extraction}", description: `How the formal artifact relates to production code. Default: ${relation}.` },
            { term: "--source <file>", description: "Repeatable. Real source file of the unit that differential reports must hash." },
            { term: "--spec <file>", description: "Repeatable. Spec file that spec runs must mutate, model runs must not mutate, and code runs must list with --input." },
            { term: "--spot <file>", description: "Repeatable. Small Proof-Oriented Test (SPOT) file that spec runs must list with --input." },
            { term: "--proof <file>", description: "Repeatable. Proof or model-check config file that code runs must list with --input." },
            { term: "--tests <count>", description: "Number of intent-suite inputs required as differential edge cases (whole number >= 0). Default: 0." },
            { term: "--claims <claims.json>", description: "JSON list of [{\"id\", \"reason\"}] survivors claimed to be equivalent mutants." },
            { term: "--review <review.json>", description: "Repeatable. Independent reviewer decisions on equivalence claims." },
            { term: "--coverage-note <text>", description: "Explanation when the unit's language has no automated line-coverage tool." },
            { term: "--scratch <dir>", description: "Directory that every --report path must reside inside, and the one folder outside the project whose files, such as held-out checks, a report may name with --input." },
            { term: "--root <dir>", description: "The project root used to resolve relative paths. Default: the current directory." },
            { term: "--out <gate.json>", description: "Optional. Output path where the full JSON gate verdict is written." },
        ],
        exitCodes: [
            { term: "0", description: "PASS: every spec-quality bar is met." },
            { term: "1", description: "FAIL: one or more bars, hashes, or survivor checks failed." },
            { term: "2", description: "An argument or option was missing or invalid." },
            { term: "3", description: "PENDING REVIEW: only equivalence claims await an independent reviewer." },
        ],
        example,
        expectedOutput,
    };
};

/** The gate for one unit, with the backend's own relation of its formal artifact to the code as the default. */
const gate = (relation: ArtifactRelation["kind"]): BackendGate => ({
    describe: gateSummary,
    help: gateHelp(relation),
    // It writes --out wherever it is told, so a read-only check never offers it; a workflow calls judgeSpecQuality.
    writesProject: true,
    async run(args) {
        const options = ["--unit", "--report", "--phase", "--relation", "--source", "--spec", "--spot", "--proof", "--tests", "--claims", "--review", "--coverage-note", "--scratch", "--root", "--out"];
        const refuse = (problem: string): never => { throw new UsageError(`${problem}\n${gateUsage}`); };
        const unit = optionValue(args, "--unit");
        const reports = optionValues(args, "--report");
        const phase = optionValue(args, "--phase") ?? "plan";
        const chosen = optionValue(args, "--relation") ?? relation;
        const tests = Number(optionValue(args, "--tests") ?? 0);
        const stray = positionals(args, options);
        if (!unit) return refuse("--unit is required.");
        if (!reports.length) return refuse("Name at least one --report.");
        if (phase !== "plan" && phase !== "prove") return refuse(`--phase is plan or prove, not ${phase}.`);
        if (!(relations as readonly string[]).includes(chosen)) return refuse(`--relation is in-place, model or extraction, not ${chosen}.`);
        if (!Number.isInteger(tests) || tests < 0) return refuse("--tests is a whole number.");
        if (stray.length) return refuse(`Unexpected ${stray.join(" ")}: the gate takes only its options.`);
        const root = resolve(optionValue(args, "--root") ?? process.cwd());
        const claimsPath = optionValue(args, "--claims");
        let claims: { id: string; reason: string }[] = [];
        if (claimsPath !== undefined) {
            const value = await readFile(resolve(root, claimsPath), "utf8").then(text => JSON.parse(text) as unknown, () => undefined);
            if (!Array.isArray(value) || !value.every(entry => typeof entry?.id === "string" && typeof entry?.reason === "string")) return refuse(`${printedPath(claimsPath)} isn't a JSON list of {"id", "reason"}.`);
            claims = value as { id: string; reason: string }[];
        }
        const reviews: EquivalenceReview[] = [];
        for (const path of optionValues(args, "--review")) {
            const value = await readFile(resolve(root, path), "utf8").then(text => JSON.parse(text) as unknown, () => undefined);
            if (!Check(equivalenceReviewSchema, value)) return refuse(`${printedPath(path)} isn't an equivalence review: {"decisions": [{"key", "decision", "input", "reason", "evidence"}]}.`);
            reviews.push(value);
        }
        const coverageNote = optionValue(args, "--coverage-note") ?? "";
        const runs: UnitRuns = { unit, mutation: [], differential: [] };
        for (const report of reports.map(path => resolve(root, path))) {
            const read = await readReport(report);
            if ("differential" in read) (runs.differential as UnitRuns["differential"][number][]).push({ report, coverage_note: coverageNote });
            else {
                const survived = "mutation" in read ? new Set(read.mutation.mutants.filter(mutant => mutant.outcome === "survived").map(mutant => mutant.id)) : new Set<string>();
                (runs.mutation as UnitRuns["mutation"][number][]).push({ report, survivors: claims.filter(claim => survived.has(claim.id)).map(claim => ({ ...claim, disposition: "equivalent" as const })) });
            }
        }
        const scratch = optionValue(args, "--scratch");
        const judgement = await judgeSpecQuality({
            phase, cwd: root, contained: containedFolder, units: [{ name: unit, relation: chosen as ArtifactRelation["kind"], tests, files: optionValues(args, "--source").map(file => pathFrom(root, resolve(root, file))) }], reports: [runs],
            specFiles: optionValues(args, "--spec").map(file => pathFrom(root, resolve(root, file))),
            spotFiles: optionValues(args, "--spot").map(file => pathFrom(root, resolve(root, file))),
            proofFiles: optionValues(args, "--proof").map(file => pathFrom(root, resolve(root, file))), ...scratch === undefined ? {} : { scratch: resolve(root, scratch) }, reviews,
        });
        const unknown = claims.filter(claim => !judgement.survivors.some(survivor => survivor.mutant.id === claim.id));
        if (unknown.length) {
            judgement.problems.push(`${unit}: --claims names ${unknown.map(claim => claim.id).join(", ")}, which no report lists as a survivor.`);
            Object.assign(judgement, { status: "fail", pass: false });
        }
        const out = optionValue(args, "--out");
        if (out !== undefined) {
            await mkdir(dirname(resolve(out)), { recursive: true });
            await writeFile(resolve(out), `${JSON.stringify({ schema: gateReportSchemaId, unit, phase, relation: chosen, thresholds: specQualityThresholds, reports: reports.map(path => resolve(root, path)), ...judgement, judged: new Date().toISOString() }, null, 2)}\n`);
        }
        const section = (title: string, lines: readonly string[]) => lines.length ? [title, ...lines.map(line => `  - ${line}`)] : [];
        return {
            exitCode: exitCodes[judgement.status],
            text: [
                `SPEC QUALITY ${headline[judgement.status]}: ${unit}, ${phase === "plan" ? "planning" : "after the proof"}, ${chosen}.`,
                ...judgement.summary.map(line => `  ${line}`),
                ...section("Gaps (each a behavior nothing pinned or a disagreement: fix the spec, the SPOTs, the harness or the model, never the check):", judgement.gaps),
                ...section("Problems (runs to make again):", judgement.problems),
                ...section("Waiting for an independent reviewer (give it these keys; each it doesn't confirm is a gap):", judgement.pending),
                ...out === undefined ? [] : [`Gate report: ${resolve(out)}`],
            ].join("\n"),
        };
    },
});

/** The spec-quality tools every backend offers beside its own: mutate keying its cache on the backend's pins, and the gate defaulting to its relation. */
export const specQualityTools = (relation: ArtifactRelation["kind"], pins: readonly ToolPin[]) => ({ mutate: mutate(pins), differential, "spec-quality": gate(relation) }) satisfies Readonly<Record<string, BackendTool | BackendGate>>;

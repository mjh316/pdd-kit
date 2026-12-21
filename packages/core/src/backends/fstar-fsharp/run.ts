/**
 * How fstar-fsharp's trust gate and tools run F* and Custard: by absolute path (program-launch.ts), with only the
 * variables F* reads that can't change what it checks, every byte of output kept up to a limit. It imports only Node's
 * own modules and pdd-kit modules that do, since the committed trust gate carries it.
 */
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

import { programAt, spawnProgram } from "../../program-launch.ts";
import { fsharpFStarPin } from "./pin-data.ts";

/** What one run printed and how it ended: its exit code, or null with `error` when it couldn't start or was cut short. */
export type Ran = { code: number | null; stdout: string; stderr: string; error?: string };

/** The most bytes of output a run keeps from each stream; past it the run counts as cut short. */
const outputLimit = 64 * 1024 * 1024;

/** pdd-kit's tools folder, as tools-home.ts makes it: PDD_KIT_TOOLS_HOME trimmed, else ~/.pdd-kit/tools, absolute. */
export const toolsFolder = (env: NodeJS.ProcessEnv = process.env) => resolve(env.PDD_KIT_TOOLS_HOME?.trim() || join(homedir(), ".pdd-kit", "tools"));

/**
 * The pinned F*'s `fstar.exe` in pdd-kit's tools folder, where `pdd-kit tool fstar-fsharp install` and CI put it, or a
 * sentence saying it isn't there. No F* on PATH is ever taken: another release could check what this one refuses.
 */
export function pinnedFStar(env: NodeJS.ProcessEnv = process.env): string | { missing: string } {
    const bin = join(toolsFolder(env), fsharpFStarPin.tool, fsharpFStarPin.version, "bin");
    const exe = join(bin, "fstar.exe");
    return existsSync(exe) ? exe : { missing: `the pinned F* ${fsharpFStarPin.version} isn't in ${bin}: run \`pdd-kit tool fstar-fsharp install\`, or the CI install step, first` };
}

/**
 * The environment F* runs in: the caller's, without what changes what F* checks or which solver answers it (FSTAR_*,
 * OTHERFLAGS, ADMIT and Z3*; see fstar-kit's fstarEnvironmentNotes), and with LC_ALL=C, so its messages read alike.
 */
export function fstarEnvironment(env: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
    const kept = Object.fromEntries(Object.entries(env).filter(([name]) => !(name.startsWith("FSTAR_") || name === "OTHERFLAGS" || name === "ADMIT" || name.startsWith("Z3"))));
    return { ...kept, LC_ALL: "C" };
}

/** Runs the program at the absolute path `program` with `args` in `cwd`, and gives back what it printed and how it ended. */
export function runAt(program: string, args: readonly string[], cwd: string, env: NodeJS.ProcessEnv, signal?: AbortSignal): Promise<Ran> {
    return new Promise(done => {
        if (signal?.aborted) return done({ code: null, stdout: "", stderr: "", error: "stopped before it started" });
        let child;
        try {
            child = spawnProgram(programAt(program), args, { cwd, env, stdio: ["ignore", "pipe", "pipe"] });
        } catch (error) {
            return done({ code: null, stdout: "", stderr: "", error: error instanceof Error ? error.message : String(error) });
        }
        const out: Buffer[] = [];
        const err: Buffer[] = [];
        let sizes = [0, 0];
        let cut: string | undefined;
        const keep = (chunks: Buffer[], index: 0 | 1) => (chunk: Buffer) => {
            sizes[index]! += chunk.length;
            if (sizes[index]! > outputLimit) {
                cut = `printed more than ${outputLimit} bytes, so the rest of what it said wasn't read`;
                child.kill();
                return;
            }
            chunks.push(chunk);
        };
        child.stdout.on("data", keep(out, 0));
        child.stderr.on("data", keep(err, 1));
        const stop = () => {
            cut = "stopped";
            child.kill();
        };
        signal?.addEventListener("abort", stop, { once: true });
        child.on("error", error => {
            cut = error.message;
        });
        child.on("close", code => {
            signal?.removeEventListener("abort", stop);
            sizes = [0, 0];
            const stdout = Buffer.concat(out).toString("utf8");
            const stderr = Buffer.concat(err).toString("utf8");
            done(cut === undefined ? { code, stdout, stderr } : { code: null, stdout, stderr, error: cut });
        });
    });
}

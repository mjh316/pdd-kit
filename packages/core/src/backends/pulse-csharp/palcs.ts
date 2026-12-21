import { existsSync } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import { join, resolve } from "node:path";

import { printedPath, printedText } from "../../workflows/lib/printed-path.ts";
import { processFailure, runProcess, shellQuote } from "../../workflows/lib/processes.ts";
import { installRemedy, isBuiltCheckout, sessionOffline, setupCommand, ToolInstallStop, toolsHome } from "../install.ts";
import type { Command, Unit } from "../types.ts";
import { verifierText } from "../verifier-archives.ts";
import { dotnetEnv, dotnetSdkHome, pinnedDotnetProgram } from "./dotnet.ts";
import { dotnetInstall, palcsArchiveBuild, palcsCheckout, palcsPaths, palcsPin, palcsSdkPin } from "./setup.ts";

export function configuredArchive(cwd: string, env: NodeJS.ProcessEnv = process.env): string | undefined {
    if (!env.PDD_KIT_PALCS_HOME) return;
    const home = resolve(cwd, env.PDD_KIT_PALCS_HOME);
    if (existsSync(join(home, "pdd-kit-build.json"))) return home;
}

export function checkoutHome(cwd: string, env: NodeJS.ProcessEnv = process.env): string | undefined {
    if (configuredArchive(cwd, env)) return;
    const cache = resolve(toolsHome(env), palcsPin.tool, palcsPin.version);
    return [resolve(cwd, env.PDD_KIT_PALCS_HOME || palcsCheckout), join(cache, palcsCheckout), cache].find(dir =>
        !existsSync(join(dir, "pdd-kit-build.json")) && isBuiltCheckout(dir, palcsPin.version, palcsPaths(dir, false).palcsDll, false));
}

export function palcsHome(cwd: string, env: NodeJS.ProcessEnv = process.env): string {
    const cache = resolve(toolsHome(env), palcsPin.tool, palcsPin.version);
    return configuredArchive(cwd, env) ?? checkoutHome(cwd, env) ?? (existsSync(join(cache, "pdd-kit-build.json")) ? cache : resolve(cwd, env.PDD_KIT_PALCS_HOME || palcsCheckout));
}

/** One diagnostic palcs wrote to diagnostics.json: its severity, its PALCS id, where it is (1-based) and what it says. */
export interface PalcsDiagnostic { severity: string; code: string; message: string; file: string; line: number }

/** What one palcs run produced in `out`: the F* files it wrote, every interface before its implementation. */
export interface PalcsRun { command: string; program: string; exitCode: number | null; startError?: string; problems: string[]; diagnostics: PalcsDiagnostic[]; modules: string[]; out: string; output: string }

/** The pinned SDK as pdd-kit installs it: by setup's own install, from Microsoft's servers. */
const sdkTool = { tool: palcsSdkPin.tool, version: palcsSdkPin.version, hosts: ["builds.dotnet.microsoft.com"] };

/**
 * The tools folder's dotnet when it has the pinned SDK (see `pinnedDotnetProgram`), asked in `cwd`. Where it doesn't,
 * the SDK is installed there first by `install`, the backend's own setup command for it (pulse-csharp's `dotnetInstall`,
 * fstar-fsharp's), holding the SDK's install lock as pdd-setup does; where that can't run or fails, this stops with
 * ToolInstallStop, naming the SDK, its version and the failure. `who` says what runs on it, for that message. A dotnet on
 * PATH is never taken instead.
 */
export async function ensurePinnedDotnet(cwd: string, signal: AbortSignal, install: Command, who: string): Promise<string> {
    const pinned = await pinnedDotnetProgram(cwd);
    if (pinned !== undefined) return pinned;
    const missing = `${who} only on .NET SDK ${sdkTool.version} in ${dotnetSdkHome()}, which doesn't have it`;
    if (sessionOffline(process.env)) {
        throw new ToolInstallStop(sdkTool.tool, sdkTool.version, `${missing}, and this session is offline (ATOMIC_OFFLINE or PI_OFFLINE is set), so pdd-kit downloads nothing: install it with pdd-setup, or run online.`);
    }
    // pdd-setup's command, through install-lock.mjs, run by the Node.js running pdd-kit, whose warnings about loading
    // TypeScript would only stand between a failure and what the install said. It installs into the tools folder this
    // process reads, made absolute from where pdd-kit runs, not from `cwd`.
    const [, ...locked] = setupCommand(install).argv;
    const ran = await runProcess([process.execPath, ...locked], { cwd, signal, env: { ...process.env, PDD_KIT_TOOLS_HOME: resolve(toolsHome()), NODE_NO_WARNINGS: "1" } });
    signal.throwIfAborted();
    const installed = await pinnedDotnetProgram(cwd);
    if (installed !== undefined) return installed;
    const failure = processFailure(ran);
    throw new ToolInstallStop(sdkTool.tool, sdkTool.version, `${missing}, and installing it there ${failure === undefined ? "finished without it" : `failed: ${failure}`}. ${installRemedy(sdkTool, process.platform)}`);
}

/**
 * The dotnet palcs runs on, the only one: the tools folder's, when it has the pinned SDK (see `pinnedDotnetProgram`),
 * asked in `cwd`. Where it doesn't, the SDK is installed there first by setup's own install (`dotnetInstall`), holding
 * the SDK's install lock as pdd-setup does; where that can't run or fails, this stops with ToolInstallStop, naming the
 * SDK, its version and the failure. palcs's own launcher, which runs on whatever .NET the machine has, is never taken
 * instead, and neither is a dotnet on PATH.
 */
export const palcsDotnet = (cwd: string, signal: AbortSignal): Promise<string> => ensurePinnedDotnet(cwd, signal, dotnetInstall, "palcs runs");

/**
 * Runs the pinned `palcs` over `files`, one compilation, writing one Pulse module per translated C# member into `out`,
 * and reads diagnostics.json. palcs exits 0 with warnings only, and `[Admit]` (PALCS0900) and `Pal.Assume` (PALCS0902)
 * are warnings, so a reader looks at every diagnostic, not the exit code.
 */
export async function runPalcs(home: string, files: readonly string[], out: string, cwd: string, signal: AbortSignal): Promise<PalcsRun> {
    const archive = existsSync(join(home, "pdd-kit-build.json"));
    if (archive && !palcsArchiveBuild(await verifierText(home, "pdd-kit-build.json"))) {
        throw new ToolInstallStop(palcsPin.tool, palcsPin.version, `The pal-csharp archive in ${printedPath(home)} does not match the pinned tools. Run pdd-setup.`);
    }
    const dotnet = await palcsDotnet(cwd, signal);
    const argv = [dotnet, palcsPaths(home, archive).palcsDll, "-o", out, ...files];
    const run = await runProcess(argv, { cwd, signal, maxStdoutBytes: 1024 * 1024, env: { ...process.env, ...dotnetEnv(dotnet) } });
    const problems: string[] = [];
    // palcs exits 1 when it reports an error; that is read from its diagnostics, so only a crash is a problem here.
    if (run.error || (run.exit_code !== 0 && run.exit_code !== 1)) problems.push(`palcs ${processFailure(run) ?? "failed"}`);
    let diagnostics: PalcsDiagnostic[] = [];
    const text = await readFile(join(out, "diagnostics.json"), "utf8").catch(() => undefined);
    if (text === undefined) problems.push("palcs wrote no diagnostics.json");
    else {
        try {
            diagnostics = (JSON.parse(text) as { severity?: string; code?: string; message?: string; file?: string; range?: { start?: { line?: number } } }[]).map(entry => ({
                // The code and message are palcs's text, which each refusal and report quotes, so each control in them is written as \u{…}.
                severity: entry.severity ?? "error", code: printedText(entry.code ?? ""), message: printedText(entry.message ?? ""), file: resolve(cwd, entry.file ?? ""), line: (entry.range?.start?.line ?? -1) + 1,
            }));
        } catch (error) {
            problems.push(`palcs's diagnostics.json isn't a list of diagnostics: ${printedText(error instanceof Error ? error.message : String(error))}`);
        }
    }
    const written = (await readdir(out).catch(() => [] as string[])).filter(name => name.endsWith(".fst") || name.endsWith(".fsti")).sort();
    const modules = [...written.filter(name => name.endsWith(".fsti")), ...written.filter(name => name.endsWith(".fst"))];
    return { command: argv.map(shellQuote).join(" "), program: dotnet, exitCode: run.exit_code, ...run.error === undefined ? {} : { startError: run.error }, problems, diagnostics, modules, out, output: `${run.stdout}${run.stderr}` };
}

/** A diagnostic as one line to quote: its PALCS id, where it is and what palcs said. */
export const palcsLine = (diagnostic: PalcsDiagnostic, cwd: string) =>
    `${diagnostic.code} ${printedPath(diagnostic.file.startsWith(`${cwd}/`) ? diagnostic.file.slice(cwd.length + 1) : diagnostic.file)}:${diagnostic.line}: ${diagnostic.message}`;

/** The unit's C# files, absolute. */
export const csharpFiles = (unit: Pick<Unit, "files">, cwd: string) => unit.files.filter(file => file.endsWith(".cs")).map(file => resolve(cwd, file));

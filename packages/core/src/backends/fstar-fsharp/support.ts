import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import { printedPath, printedTail } from "../../workflows/lib/printed-path.ts";
import { readFStarMessages } from "../fstar-kit/report.ts";
import type { ArtifactRelation, Support, Unit } from "../types.ts";
import { extractorCommand, referenceCommand } from "./commands.ts";
import { ensureFStarFSharp } from "./pins.ts";
import { fstarEnvironment, pinnedFStar, runAt } from "./run.ts";
import { rewriteFiles } from "./rewrite-files.ts";
import { extractedFolder, isFSharpFile, isFStarFile, rewriteFolder, rootModule } from "./unit.ts";

/** What F* said, as the lines of its errors, by file and line; or its last lines, when it gave none it could read. */
function errorLines(output: string, label: string): string[] {
    const read = readFStarMessages(output);
    const errors = read.messages.filter(message => message.level.toLowerCase() === "error").map(message => `${label}: ${message.file === undefined ? "" : `${printedPath(message.file)}:${message.line}: `}${printedTail(message.text)}`);
    return errors.length ? errors : [`${label}: ${printedTail(output.trim().split("\n").slice(-4).join(" ")) || "it failed without saying why"}`];
}

/**
 * Whether fstar-fsharp takes the unit: F# has no verifier of its own, so every F# unit is an F* rewrite extracted with
 * Custard's F# backend. When the rewrite already exists, the pinned F* checks every module of it, its SMT queries
 * admitted (this asks whether F* reads and types it, not whether it is proven), and Custard extracts its root module to
 * F#: a module F* can't read and a definition Custard can't translate are refusals, with what they said. A unit whose
 * rewrite isn't written yet is taken, and the plan writes it. Only files that exist are given to a tool.
 */
export async function fstarFSharpSupports(unit: Unit, signal: AbortSignal, cwd = process.cwd()): Promise<Support> {
    const source = unit.source.split("::")[0]!;
    if (![source, ...unit.files].some(file => isFSharpFile(file) || isFStarFile(file))) {
        return { ok: false, reasons: [`${printedPath(source)} is neither F# (.fs, .fsi or .fsx) nor an F* rewrite (.fst or .fsti).`] };
    }
    const folder = rewriteFolder(unit);
    const module = rootModule(folder);
    const relation: ArtifactRelation = { kind: "extraction", extractor: extractorCommand(unit), reference: referenceCommand(unit) };
    const why = `F# has no verifier of its own, so ${unit.name} is an F* rewrite, ${printedPath(folder)}/${module}.fst, that F* proves and Custard's F# backend extracts into ${printedPath(folder)}/${extractedFolder}/${module}.fsproj, which the F# project references; its crosscheck tests the extracted F# against the original.`;
    const at = resolve(cwd, folder);
    const files = await rewriteFiles(cwd, at);
    if (!files.length) return { ok: true, relation, why: `${why} The rewrite isn't written yet.` };
    if (!files.includes(`${module}.fst`)) return { ok: false, reasons: [`${printedPath(folder)} holds F* files but not ${module}.fst, the root module named after the folder, which Custard extracts.`] };
    await ensureFStarFSharp(cwd, signal);
    const fstar = pinnedFStar();
    if (typeof fstar !== "string") throw new Error(`fstar-fsharp can't check ${unit.name}: ${fstar.missing}`);
    const env = fstarEnvironment();
    const scratch = await mkdtemp(join(tmpdir(), "pdd-kit-fstar-fsharp-support-"));
    try {
        const reasons: string[] = [];
        for (const file of files) {
            const ran = await runAt(fstar, ["--cache_checked_modules", "--cache_dir", scratch, "--include", at, "--admit_smt_queries", "true", "--message_format", "json", join(at, file)], at, env, signal);
            if (ran.code === null) throw new Error(`Could not run F* on ${printedPath(join(folder, file))}: ${printedTail(ran.error ?? "it didn't finish")}`);
            if (ran.code !== 0) reasons.push(...errorLines(`${ran.stdout}\n${ran.stderr}`, `F* can't read ${printedPath(join(folder, file))}`));
        }
        if (reasons.length) return { ok: false, reasons };
        const ran = await runAt(fstar, ["--cache_dir", scratch, "--include", at, "--codegen", "FSharp", "--custard_split", "--custard_entry_module", module, "--odir", join(scratch, extractedFolder), "-o", `${module}.fs`, join(at, `${module}.fst`)], at, env, signal);
        if (ran.code === null) throw new Error(`Could not run Custard on ${printedPath(folder)}: ${printedTail(ran.error ?? "it didn't finish")}`);
        if (ran.code !== 0) return { ok: false, reasons: errorLines(`${ran.stdout}\n${ran.stderr}`, `Custard's F# backend can't extract ${module}`) };
        return { ok: true, relation, why };
    } finally {
        await rm(scratch, { recursive: true, force: true });
    }
}

import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";

import { printedPath, printedTail } from "../../workflows/lib/printed-path.ts";
import { describeFStarOutput, fstarEnvironmentNotes, scanFStarSource } from "../fstar-kit/index.ts";
import { UsageError, type ToolHelp } from "../tool-help.ts";
import { justifiedLine } from "../../trust/ledger.ts";
import { containedFolder } from "../contained-writes.ts";
import { trustGateTool, trustTool } from "../trust-kit/tools.ts";
import type { BackendGate, BackendTool } from "../types.ts";
import { ensureFStarFSharp } from "./pins.ts";
import { fstarEnvironment, pinnedFStar, runAt } from "./run.ts";
import { isFStarFile } from "./unit.ts";

const reportHelp: ToolHelp = {
    summary: "Runs the pinned F* on a rewrite's modules and reports verification, errors and escapes.",
    usage: "pdd-kit tool fstar-fsharp report <file.fst|file.fsti>…",
    details: [
        "Checks each named module with the pinned F* (--report_assumes warn), interfaces first, sharing one cache, and lists what F* verified, each error, each escape hatch and admitted tactic goal it reported, each line of the source the scan marks (escape hatches, option pragmas, solver overrides, hidden characters), and the environment variables that change what F* checks. It decides nothing: run trust for the verdict.",
    ],
    arguments: [{ term: "<file.fst|file.fsti>…", description: "The F* files of a rewrite, such as src/Shipping/Shipping.fst." }],
    options: [],
    exitCodes: [
        { term: "0", description: "Ran F* and printed the report." },
        { term: "1", description: "The pinned F* isn't installed and couldn't be, or F* couldn't run." },
        { term: "2", description: "No F* file was named, or an option wasn't recognized." },
    ],
    example: "pdd-kit tool fstar-fsharp report src/Shipping/Shipping.fst",
    expectedOutput: "src/Shipping/Shipping.fst\n  verified Shipping\nscan: nothing marked",
};

const reportTool: BackendTool = {
    describe: reportHelp.summary,
    help: reportHelp,
    async run(args, signal) {
        const option = args.find(arg => arg.startsWith("-"));
        if (option !== undefined) throw new UsageError(`pdd-kit tool fstar-fsharp report has no option ${option}.`);
        const files = args.map(file => resolve(file));
        if (!files.length || files.some(file => !isFStarFile(file))) throw new UsageError("Name the .fst and .fsti files of a rewrite: pdd-kit tool fstar-fsharp report <file.fst|file.fsti>…");
        await ensureFStarFSharp(process.cwd(), signal);
        const fstar = pinnedFStar();
        if (typeof fstar !== "string") throw new Error(fstar.missing);
        const ordered = [...files.filter(file => file.endsWith(".fsti")), ...files.filter(file => file.endsWith(".fst"))];
        const cache = await mkdtemp(join(tmpdir(), "pdd-kit-fstar-fsharp-report-"));
        const out: string[] = [];
        try {
            for (const file of ordered) {
                const ran = await runAt(fstar, ["--cache_checked_modules", "--cache_dir", cache, "--include", dirname(file), "--report_assumes", "warn", "--message_format", "json", file], dirname(file), fstarEnvironment(), signal);
                if (ran.code === null) throw new Error(`F* didn't run on ${printedPath(file)}: ${printedTail(ran.error ?? "no exit status")}`);
                out.push(printedPath(file), ...describeFStarOutput(`${ran.stdout}\n${ran.stderr}`).map(line => `  ${line}`), `  F* exited ${ran.code}`);
                const handles = await containedFolder(process.cwd());
                const text = await handles.read(file).finally(() => handles.close());
                const marks = text === undefined ? [] : scanFStarSource(text.text);
                out.push(marks.length ? `scan of ${basename(file)}:\n${marks.map(mark => `  ${mark.line}: ${mark.marker}: ${mark.text}`).join("\n")}` : `scan of ${basename(file)}: nothing marked`);
            }
        } finally {
            await rm(cache, { recursive: true, force: true });
        }
        const notes = fstarEnvironmentNotes(process.env);
        if (notes.length) out.push(`environment that changes what F* checks (the trust gate runs without it): ${notes.join(", ")}`);
        return out.join("\n");
    },
};

const trustHelp: ToolHelp = {
    summary: "Runs fstar-fsharp's trust gate over F* rewrites and the F# Custard extracted from them.",
    usage: "pdd-kit tool fstar-fsharp trust [--root <dir>] <file.fst|file.fsti>…",
    details: [
        "Checks the folder of each named file as one rewrite, every .fst and .fsti in it: it refuses each escape hatch but a top-level `assume val`, each option beyond a solver limit, each solver override and hidden character, an interface without its implementation and a module named like F*'s own libraries; it requires a `// TRUSTED: <why>` comment directly above each `assume val`, and none elsewhere; it verifies every module with the pinned F* and counts it proven only when F* verified it with nothing admitted; and it extracts the root module with Custard afresh and requires the committed fsharp/ folder to be exactly that extraction.",
        "The committed .github/pdd-kit/trust-gate.mjs runs the same code in CI.",
    ],
    arguments: [{ term: "<file.fst|file.fsti>…", description: "Files of the rewrites to check; each one's folder is checked whole." }],
    options: [{ term: "--root <dir>", description: "The repository paths are shown from. Default: git's top level, else the current folder." }],
    exitCodes: [
        { term: "0", description: "The account ends `trust account: justified`." },
        { term: "1", description: "It doesn't: the lines above say why." },
        { term: "2", description: "An argument or option was missing, or wasn't recognized." },
    ],
    example: "pdd-kit tool fstar-fsharp trust src/Shipping/Shipping.fst",
    expectedOutput: `verified   src/Shipping/Shipping.fst\nextracted  src/Shipping/fsharp/FStarCustard.fs\nextracted  src/Shipping/fsharp/Shipping.fs\nextracted  src/Shipping/fsharp/Shipping.fsproj\n${justifiedLine}`,
};

const trust = trustTool("fstar-fsharp", trustHelp);

/** fstar-fsharp's own tools: the report, and the trust gate that installs the pinned F* first when it isn't there. */
export const fstarFSharpTools = {
    report: reportTool,
    trust: { ...trust, run: async (args, signal, context) => {
        await ensureFStarFSharp(process.cwd(), signal);
        return trust.run(args, signal, context);
    } } satisfies BackendGate,
    "trust-gate": trustGateTool("fstar-fsharp"),
} satisfies Readonly<Record<string, BackendTool | BackendGate>>;

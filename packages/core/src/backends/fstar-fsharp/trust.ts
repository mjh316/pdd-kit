/**
 * fstar-fsharp's trust gate, which `pdd-kit tool fstar-fsharp trust` runs for the prove command and the committed
 * trust-gate.mjs runs in CI. For each rewrite folder it is given (the folder of each .fst or .fsti file named), it:
 *
 * - scans every F* file there with F*'s own lexer (fstar-kit), refusing each escape hatch but a top-level `assume val`,
 *   each option pragma beyond a solver limit, each solver override and each hidden character;
 * - requires a `// TRUSTED: <why>` comment directly above each `assume val`, and none elsewhere;
 * - refuses an interface without its implementation, whose every `val` F* would take as an axiom, a module named
 *   like one of F*'s own libraries, which `--include` would let it stand in for, and an MSBuild file the extracted project
 *   would import;
 * - runs the pinned F* on every module with `--report_assumes`, and counts a module proven only on F*'s own word
 *   (evidence-rules.ts);
 * - extracts the root module with Custard's F# backend afresh and requires the committed `fsharp/` folder to be exactly
 *   that extraction, every file and nothing else;
 * - requires F* to refuse each refuted SPOT in the rewrite's `refute/` folder for a failed assertion, and nothing else.
 *
 * It prints the account and ends with `trust account: justified` only when every obligation has its evidence. It
 * imports only Node's own modules and pdd-kit modules that do, since the committed trust gate carries it.
 */
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";

import { TrustLedger } from "../../trust/ledger.ts";
import { printedText } from "../../workflows/lib/printed-path.ts";
import { shownPath } from "../../workflows/lib/repository-paths.ts";
import { escapeNames, escapeReport, readFStarMessages, scanFStarSource, tacticAdmit } from "../fstar-kit/report.ts";
import { matchTrusted, readSourceText, type Site, type SourceText } from "../trust-kit/sites.ts";
import { escapeStanding, extractedStanding, fstarModuleEvidence, refutationEvidence } from "./fsharp-evidence-rules.ts";
import { fstarEnvironment, pinnedFStar, runAt } from "./run.ts";
import { extractedFolder, isFStarFile, rootModule } from "./unit.ts";

export interface FStarFSharpTrustOptions {
    /** The .fst and .fsti files given; each one's folder is a rewrite the gate checks whole. */
    files: readonly string[];
    /** The repository, which paths are shown from. */
    root: string;
    signal?: AbortSignal;
    /** The F* to run, for tests; by default the pinned one in pdd-kit's tools folder (run.ts's pinnedFStar). */
    fstar?: string;
    env?: NodeJS.ProcessEnv;
}

/** The folder, inside a rewrite's, that holds its refuted SPOTs: each module states a wrong answer F* must refuse. */
export const refuteFolder = "refute";

/** F*'s error for a failed assertion or proof obligation: what refutes a refuted SPOT. */
const failedAssertion = 19;

/** A module name F*'s own libraries use, which a rewrite's file must not take: `--include` would let it stand in for F*'s. */
const libraryModule = /^(?:Prims|FStar|FStarC|Pulse|PulseCore)(?:\.|$)/;

/** The files MSBuild imports into every project in the folders below them. */
const msbuildImport = /^Directory\.(?:Build|Packages)\.(?:props|targets)$/i;

/** The F* module a file holds, as F* requires its name: the file's name without its extension. */
const moduleOf = (file: string) => basename(file).replace(/\.fsti?$/, "");

/**
 * The line of the attribute list (`[@@ ... ]`, such as a `custard_extern`) that sits directly on the declaration at
 * `line`, when one does: every line between it and the declaration holds code, as F* reads the source. A TRUSTED
 * comment may stand above it, as a C# one stands above an attribute. None when a blank or comment-only line comes first.
 */
function attributeAbove(source: SourceText, line: number): number[] {
    for (let at = line - 1; at >= 1 && at >= line - 20; at--) {
        const code = (source.code[at - 1] ?? "").trim();
        if (!code) return [];
        if (code.startsWith("[@@")) return [at];
    }
    return [];
}

/** Text as the comparison of an extraction reads it: each `\r\n` a `\n`, as a checkout on Windows can write either. */
const lineEndsAside = (text: string) => text.replaceAll("\r\n", "\n");

/** The regular files directly in `folder`, by name, or none when it isn't there. */
async function filesIn(folder: string): Promise<string[]> {
    try {
        return (await readdir(folder, { withFileTypes: true })).filter(entry => entry.isFile()).map(entry => entry.name).sort();
    } catch {
        return [];
    }
}

/**
 * fstar-fsharp's obligation source: for each F* file of a rewrite (`files`), F*'s proof of its module, and for the
 * rewrite (`folder`, enumerated from its root module `rootFile`), the extraction its committed F# must be, each named
 * as `show` shows a path from the repository. It gives back the lines naming an obligation from a source the account
 * wasn't given.
 */
export function fsharpObligations(ledger: TrustLedger, files: readonly string[], rootFile: string, folder: string, show: (path: string) => string): string[] {
    const lines: string[] = [];
    for (const file of files) {
        const error = ledger.obligation(show(file), "fstar-module", show(file), show(file));
        if (error) lines.push(error);
    }
    const error = ledger.obligation(show(rootFile), "extraction", show(folder), show(folder));
    if (error) lines.push(error);
    return lines;
}

/** fstar-fsharp's obligation source for a refuted SPOT (`file`, named as `show` shows it): F* must refuse its claim. */
export function fsharpRefuteObligation(ledger: TrustLedger, file: string, show: (path: string) => string): string | undefined {
    return ledger.obligation(show(file), "refuted-spot", show(file), show(file));
}

/** Runs the gate over the rewrites `options.files` name, and gives back the account and whether it holds. */
export async function fstarFSharpTrust(options: FStarFSharpTrustOptions): Promise<{ ok: boolean; text: string }> {
    const ledger = new TrustLedger();
    const lines: string[] = [];
    const root = resolve(options.root);
    const show = (path: string) => shownPath(root, path);
    const fail = (line: string) => { lines.push(ledger.refusal(line)); };
    const env = fstarEnvironment(options.env ?? process.env);
    const folders = new Set<string>();
    for (const file of options.files) {
        if (isFStarFile(file)) folders.add(dirname(resolve(file)));
        else fail(`NOT F*     ${show(resolve(file))} is not an .fst or .fsti file of a rewrite`);
    }
    const fstar = options.fstar ?? pinnedFStar(env);
    try {
        for (const folder of [...folders].sort()) await checkRewrite(folder);
    } catch (error) {
        lines.push(ledger.incomplete(`PROBLEM    ${printedText(error instanceof Error ? error.message : String(error))}`));
    }
    const verdict = ledger.verdict();
    lines.push(...verdict.lines);
    return { ok: verdict.justified, text: lines.join("\n") };

    async function checkRewrite(folder: string): Promise<void> {
        const module = rootModule(folder);
        const everything = await filesIn(folder);
        const names = everything.filter(isFStarFile);
        // MSBuild imports such a file into every project below it, so one here could add code to the extracted project.
        for (const name of everything.filter(name => msbuildImport.test(name))) fail(`REFUSED    ${show(join(folder, name))}: MSBuild imports it into the extracted project, which then builds more than Custard wrote`);
        // Interfaces first, as F* checks an implementation against its interface.
        const files = [...names.filter(name => name.endsWith(".fsti")), ...names.filter(name => name.endsWith(".fst"))].map(name => join(folder, name));
        const rootFile = join(folder, `${module}.fst`);
        for (const file of files) ledger.source(show(file));
        for (const line of fsharpObligations(ledger, files, rootFile, folder, show)) lines.push(line);
        if (!/^[A-Z][A-Za-z0-9_]*$/.test(module)) {
            fail(`NAME       ${show(folder)}: a rewrite's folder is named after its root module, which F# and F* both read as a capitalized name, not ${printedText(module)}`);
            return;
        }
        if (!files.includes(rootFile)) {
            fail(`MISSING    ${show(rootFile)}: the rewrite's root module, named after its folder, isn't there`);
            return;
        }
        const sites: Site[] = [];
        const sources: SourceText[] = [];
        for (const file of files) {
            const shown = show(file);
            const name = moduleOf(file);
            if (libraryModule.test(name)) fail(`REFUSED    ${shown}: ${printedText(name)} is a name F*'s own libraries use, and --include would let this file stand in for theirs`);
            if (file.endsWith(".fsti") && !files.includes(file.slice(0, -1))) fail(`ABSTRACT   ${shown} has no ${printedText(name)}.fst beside it, so F* would take each val it declares as an axiom`);
            const text = await readFile(file, "utf8");
            const source = readSourceText(file, text, "fstar");
            sources.push(source);
            for (const mark of scanFStarSource(text)) {
                const where = `${shown}:${mark.line}`;
                if (!escapeNames.includes(mark.marker)) {
                    fail(`REFUSED    ${where}  ${printedText(mark.marker)}: ${printedText(mark.text)}`);
                    continue;
                }
                const line = source.lines[mark.line - 1] ?? "";
                for (const column of mark.columns.length ? mark.columns : [-1]) {
                    const declaresVal = column >= 0 && /^assume\s+val\b/.test(line.slice(column));
                    if (escapeStanding(mark.marker === "assume", declaresVal) === "trusted") {
                        const declared = /^assume\s+val\s+([^\s:]+)/.exec(line.slice(column))?.[1] ?? "";
                        sites.push({ label: `assume val ${printedText(declared)}`, source, anchors: [mark.line, ...attributeAbove(source, mark.line)] });
                    } else fail(`REFUSED    ${where}  ${printedText(mark.marker)}, an escape hatch no comment justifies: ${printedText(mark.text)}`);
                }
            }
        }
        const trust = matchTrusted(sites, sources, () => true, root);
        for (const line of trust.lines) {
            if (/^(?:MISSING|STRAY) /.test(line)) fail(line);
            else lines.push(line);
        }
        if (typeof fstar !== "string") {
            lines.push(ledger.incomplete(`FSTAR      ${fstar.missing}`));
            return;
        }
        const cache = await mkdtemp(join(tmpdir(), "pdd-kit-fstar-fsharp-"));
        try {
            let rootVerified = false;
            for (const file of files) {
                const shown = show(file);
                const ran = await runAt(fstar, ["--cache_checked_modules", "--cache_dir", cache, "--include", folder, "--report_assumes", "warn", "--message_format", "json", file], folder, env, options.signal);
                if (ran.code === null) {
                    lines.push(ledger.incomplete(`FSTAR      ${shown}: F* didn't run to its end: ${printedText(ran.error ?? "no exit status")}`));
                    continue;
                }
                const read = readFStarMessages(`${ran.stdout}\n${ran.stderr}`);
                let errors = read.errorsReported;
                let escapes = 0;
                for (const message of read.messages) {
                    const at = `${message.file === undefined ? shown : show(resolve(folder, message.file))}:${message.line}`;
                    if (message.number === escapeReport || message.number === tacticAdmit) {
                        escapes++;
                        fail(`ESCAPE     ${at}  F* reports ${message.number === escapeReport ? "an escape hatch" : "a goal a tactic admitted"}: ${printedText(message.text)}`);
                    } else if (message.level.toLowerCase() === "error") {
                        errors = Math.max(errors, 1);
                        lines.push(`error      ${at}  ${printedText(message.text)}`);
                    }
                }
                for (const entry of read.unreadable) lines.push(ledger.unread(`UNREAD     ${shown}: ${printedText(entry)}`));
                const iface = file.endsWith(".fsti");
                if (fstarModuleEvidence(ran.code === 0, iface, read.verified.includes(moduleOf(file)), errors > 0, escapes > 0, read.unreadable.length > 0)) {
                    ledger.evidence("fstar-module", shown, `${shown} (F* verified)`);
                    lines.push(`verified   ${shown}`);
                    if (file === rootFile) rootVerified = true;
                } else lines.push(`failed     ${shown}  F* exited ${ran.code} with ${errors} error(s) and ${escapes} escape(s)`);
            }
            await checkRefuted(folder, cache);
            if (!rootVerified) {
                lines.push(`skipped    ${show(folder)}/${extractedFolder}: the root module didn't verify, so Custard can't extract it`);
                return;
            }
            const out = join(cache, extractedFolder);
            const ran = await runAt(fstar, ["--cache_dir", cache, "--include", folder, "--codegen", "FSharp", "--custard_split", "--custard_entry_module", module, "--odir", out, "-o", `${module}.fs`, rootFile], folder, env, options.signal);
            if (ran.code !== 0) {
                const said = `${ran.stdout}\n${ran.stderr}`.trim().split("\n").slice(-6).join(" ");
                fail(`EXTRACT    ${show(folder)}: Custard's F# backend didn't extract ${module}: ${printedText(ran.error ?? said)}`);
                return;
            }
            const fresh = await filesIn(out);
            const committedFolder = join(folder, extractedFolder);
            const committed = await filesIn(committedFolder);
            let holds = fresh.length > 0;
            if (!fresh.length) fail(`EXTRACT    ${show(folder)}: Custard wrote no F# for ${module}`);
            for (const name of [...new Set([...fresh, ...committed])].sort()) {
                const isFresh = fresh.includes(name);
                const isCommitted = committed.includes(name);
                const same = isFresh && isCommitted && lineEndsAside(await readFile(join(out, name), "utf8")) === lineEndsAside(await readFile(join(committedFolder, name), "utf8"));
                const standing = extractedStanding(isFresh, isCommitted, same);
                const shown = show(join(committedFolder, name));
                if (standing === "same") lines.push(`extracted  ${shown}`);
                else {
                    holds = false;
                    const why = standing === "EDITED" ? "differs from what Custard extracts from the rewrite: extract it again, never edit it by hand"
                        : standing === "MISSING" ? "is what Custard extracts from the rewrite, and isn't committed: extract it again"
                            : "isn't something Custard extracts from the rewrite: remove it, since the extracted folder holds Custard's files alone";
                    fail(`${standing.padEnd(10)} ${shown} ${why}`);
                }
            }
            if (holds) ledger.evidence("extraction", show(folder), `${show(folder)}/${extractedFolder} (the extraction of ${module}, file for file)`);
        } finally {
            await rm(cache, { recursive: true, force: true });
        }
    }

    /**
     * Each refuted SPOT in the rewrite's `refute/` folder, checked against the rewrite's modules in `cache`: it counts as
     * refuted only when F* refuses it for a failed assertion and for nothing else (fsharp-evidence-rules.ts).
     */
    async function checkRefuted(folder: string, cache: string): Promise<void> {
        if (typeof fstar !== "string") return;
        const at = join(folder, refuteFolder);
        for (const name of (await filesIn(at)).filter(name => name.endsWith(".fst"))) {
            const file = join(at, name);
            const shown = show(file);
            ledger.source(shown);
            const error = fsharpRefuteObligation(ledger, file, show);
            if (error) lines.push(error);
            for (const mark of scanFStarSource(await readFile(file, "utf8"))) fail(`REFUSED    ${shown}:${mark.line}  ${printedText(mark.marker)} in a refuted SPOT: ${printedText(mark.text)}`);
            // By its name, from its own folder: F* names a module by its path from an include folder, and the rewrite's
            // folder above would make this one `refute.<Name>`.
            const ran = await runAt(fstar, ["--cache_dir", cache, "--include", folder, "--report_assumes", "warn", "--message_format", "json", name], at, env, options.signal);
            if (ran.code === null) {
                lines.push(ledger.incomplete(`FSTAR      ${shown}: F* didn't run to its end: ${printedText(ran.error ?? "no exit status")}`));
                continue;
            }
            const read = readFStarMessages(`${ran.stdout}\n${ran.stderr}`);
            const errors = read.messages.filter(message => message.level.toLowerCase() === "error");
            const assertionFailed = errors.some(message => message.number === failedAssertion);
            const other = errors.filter(message => message.number !== failedAssertion);
            for (const entry of read.unreadable) lines.push(ledger.unread(`UNREAD     ${shown}: ${printedText(entry)}`));
            if (refutationEvidence(ran.code === 0, assertionFailed, other.length > 0, read.unreadable.length > 0)) {
                ledger.evidence("refuted-spot", shown, `${shown} (F* refused its assertion)`);
                lines.push(`refuted    ${shown}`);
            } else if (ran.code === 0) lines.push(`NOT REFUTED ${shown}: F* verified it, so the wrong answer it pins holds`);
            else lines.push(`NOT REFUTED ${shown}: F* refused it for something other than its claim: ${printedText(other.map(message => `error ${message.number}: ${message.text}`).join("; ") || "no failed assertion")}`);
        }
    }
}

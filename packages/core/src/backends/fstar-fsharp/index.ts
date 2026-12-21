import { join } from "node:path";

import { fstarSkills } from "../fstar-kit/index.ts";
import { unitSource } from "../layout.ts";
import { fstarPin } from "../pulse-c/toolchain.ts";
import { palcsSdkPin } from "../pulse-csharp/setup.ts";
import { sourceTool } from "../source.ts";
import { specQualityTools } from "../spec-quality-tools.ts";
import { trustGateFile, trustGateFolder } from "../trust-kit/file.ts";
import type { ProjectLayout, ProofBackend, Unit } from "../types.ts";
import { verifierInstall, verifierInstallCommand } from "../verifier-archives.ts";
import { ciCommand, extractorCommand, readyCommand, rewriteCommand } from "./commands.ts";
import { ensureFStarFSharp, fsharpPins } from "./pins.ts";
import { fstarFSharpSources } from "./sources.ts";
import { fstarFSharpSupports } from "./support.ts";
import { fstarFSharpTerms } from "./terms.ts";
import { fstarFSharpTools } from "./tools.ts";
import { rewriteFiles } from "./rewrite-files.ts";
import { extractedFolder, rewriteFolder } from "./unit.ts";

/**
 * Where fstar-fsharp's files go: each unit is an F* rewrite in a folder named by its module beside the original F#, and
 * Custard's F# backend writes the extracted project into that folder's fsharp/, which the F# project references. The
 * rewrite is the unit's own source from then on, since what ships is extracted from it: its spec is the refinement types,
 * pre- and postconditions and lemmas on each definition there.
 */
export const fstarFSharpLayout = {
    root: "<project>",
    model: `<project>/<Module>/<Module>.fst, beside the original F#, with any .fsti and helper modules in the same folder; Custard writes <Module>/${extractedFolder}/<Module>.fsproj from it`,
    spec: unitSource,
    specModule: "<project>/<Module>/<Module>.Spec.fst, for the specifications and lemmas the rewrite's modules share",
    spots: "<project>/<Module>/<Module>.Spots.fst: lemmas that pin the spec on concrete inputs, which the trust gate verifies with the rewrite",
    clients: `<project>'s own F# tests, calling the extracted <Module> through the project's ProjectReference to <Module>/${extractedFolder}/<Module>.fsproj`,
    trust: "<project>/<Module>/*.fst's // TRUSTED: <why> comments directly above each top-level assume val",
    crosscheck: "<project>/<Module>/crosscheck, beside the rewrite: runs the original F# and the extracted F# on the same inputs",
} as const satisfies ProjectLayout;

const install = verifierInstallCommand("fstar-fsharp");

/** The F* files of a unit's rewrite, relative to the project, interfaces first. */
async function rewriteSources(unit: Unit, project: string): Promise<{ files: string[]; how: string }> {
    const folder = rewriteFolder(unit);
    return { files: (await rewriteFiles(project, folder)).map(name => join(folder, name)), how: "the .fst and .fsti files of the unit's F* rewrite" };
}

/** fstar-fsharp: F# proven through an F* rewrite that Custard's F# backend extracts into an F# project the code references. */
export const fstarFsharp = {
    id: "fstar-fsharp",
    title: "F# proven in F* and extracted with Custard's F# backend",
    languages: ["fsharp"],
    supports: fstarFSharpSupports,
    ensureTool: ensureFStarFSharp,
    setup: { pins: fsharpPins, layout: fstarFSharpLayout, install: [install], ready: readyCommand },
    translators: [{
        id: "custard-fsharp",
        tool: "fstar.exe --codegen FSharp",
        repository: "https://github.com/FStarLang/FStar",
        pin: { tool: "fstar", version: fstarPin.version, source: `F* ${fstarPin.version}, commit ${fstarPin.commit}` },
        direction: "to-source",
        preference: "preferred",
        languages: ["fsharp"],
        run: unit => extractorCommand(unit),
        notes: `F*'s Custard extracts the rewrite's root module, every top-level definition of it, to one F# module per F* module (--custard_split) and a ${extractedFolder}/<Module>.fsproj targeting net10.0, with machine integers as .NET's own and nat and int as bigint. It refuses a definition it has no realization for (error 395). Extracting again writes the same bytes, so the trust gate's comparison with a fresh extraction shows a hand edit; crosscheck runs the extracted F# against the original.`,
    }],
    commands: {
        check: unit => rewriteCommand(unit, false),
        prove: unit => rewriteCommand(unit, true),
        extract: unit => extractorCommand(unit),
        checksTogether: true,
        sources: (unit, project) => rewriteSources(unit, project),
    },
    ci: {
        install: [{ name: `Install F* ${fstarPin.version} with Z3 ${fstarPin.z3}, and .NET SDK ${palcsSdkPin.version}`, run: install, cacheKey: [fstarPin.version, palcsSdkPin.version] }],
        files: [{
            path: `${trustGateFolder}/${trustGateFile}`,
            write: { argv: ["pdd-kit", "tool", "fstar-fsharp", "trust-gate"] },
            describe: "the trust gate `pdd-kit tool fstar-fsharp trust` runs, as one script that runs with Node.js 18 or later and the pinned F* in pdd-kit's tools folder: over each F* rewrite it refuses every escape hatch but a top-level `assume val`, which needs its own `// TRUSTED: <why>` comment, every option beyond a solver limit, an interface without its implementation and a module named like F*'s own libraries; it verifies every module with F*, and it extracts the root module with Custard afresh and requires the committed fsharp/ folder to be exactly that extraction. Write it again whenever pdd-kit changes",
        }],
        steps: [{
            name: `Run ${trustGateFolder}/${trustGateFile} over every F* rewrite whose <Module>/${extractedFolder}/<Module>.fsproj Custard wrote, then build each extracted project with the pinned .NET SDK; fail if no rewrite opts in`,
            run: ciCommand,
        }],
    },
    skills: ["fstar-fsharp", ...fstarSkills],
    tools: {
        ...fstarFSharpTools,
        ...specQualityTools("extraction", fsharpPins),
        install: verifierInstall("fstar-fsharp", ensureFStarFSharp),
        source: sourceTool("fstar-fsharp", fstarFSharpSources),
    },
    terms: fstarFSharpTerms,
} satisfies ProofBackend;

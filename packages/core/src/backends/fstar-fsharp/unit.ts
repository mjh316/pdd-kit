import { basename, dirname, join } from "node:path";

import type { Unit } from "../types.ts";

/** The extensions of F# source and project files, which a unit fstar-fsharp proves is written in. */
export const fsharpExtensions = [".fs", ".fsi", ".fsx"] as const;
/** The extensions of the F* files of a unit's rewrite: implementations and interfaces. */
export const fstarExtensions = [".fst", ".fsti"] as const;

export const isFSharpFile = (file: string) => fsharpExtensions.some(extension => file.endsWith(extension));
export const isFStarFile = (file: string) => fstarExtensions.some(extension => file.endsWith(extension));

/** The folder, inside a unit's rewrite folder, that Custard writes the F# project into and the project commits. */
export const extractedFolder = "fsharp";

/**
 * The F* module a unit's rewrite is: the unit's name with every character F* doesn't allow in a module name made `_`,
 * capitalized, as pulse-c names its Pulse rewrites. F# reaches it as the module of the same name.
 */
export function fsharpModule(unit: Pick<Unit, "name">): string {
    const name = [...unit.name].map(character => /[A-Za-z0-9_]/.test(character) ? character : "_").join("");
    return `${name.charAt(0).toUpperCase()}${name.slice(1)}`;
}

/**
 * Where a unit's F* rewrite lives: a folder named by its module beside the unit's original F#, `<folder of its first F#
 * file>/<Module>/`, or the folder of its first F* file when the unit names its rewrite itself. The extracted F# project
 * is that folder's `fsharp/`, so the rewrite sits beside the F# it produces and never overwrites a file of the user's.
 */
export function rewriteFolder(unit: Pick<Unit, "name" | "files" | "source">): string {
    const files = [unit.source.split("::")[0]!, ...unit.files];
    const fstar = files.find(isFStarFile);
    if (fstar !== undefined) return dirname(fstar);
    const fsharp = files.find(isFSharpFile) ?? files[0] ?? ".";
    return join(dirname(fsharp), fsharpModule(unit));
}

/** The F# project Custard writes for a unit's rewrite, relative to the rewrite's folder: `fsharp/<Module>.fsproj`. */
export const extractedProject = (module: string) => `${extractedFolder}/${module}.fsproj`;

/** The rewrite's root module, the one whose every top-level definition Custard extracts: the folder's own name. */
export const rootModule = (folder: string) => basename(folder);

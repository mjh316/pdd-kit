import { fstarSource } from "../fstar-kit/source.ts";
import { fixedSources, type ToolSource } from "../source.ts";
import { fstarPin } from "../pulse-c/toolchain.ts";

/**
 * F* at the release pdd-kit installs, with the places that say what its Custard F# backend takes: the printer, the
 * realizations it supports, its reference chapter and the F# tests.
 */
export const fsharpFStarSource: ToolSource = {
    ...fstarSource(fstarPin.version, fstarPin.commit),
    title: "F* and its Custard F# backend",
    places: [
        { path: "src/custard/FStarC.Custard.PrintFSharp.fst", holds: "Custard's F# printer: how each F* construct becomes F#, the support library it embeds, and the realizations it supports (anything else is error 395)" },
        { path: "src/custard/FStarC.Custard.Driver.fst", holds: "how --codegen FSharp, --custard_split, --odir and -o decide the files and the project Custard writes" },
        { path: "doc/ref/custard.md", holds: "Custard's reference: section 122 is the F# backend, how integers, names, the value restriction and split output come out" },
        { path: "fsharp/tests", holds: "F* programs extracted to F#, compiled and run" },
        { path: "tests/custard", holds: "Custard's tests, FS*.fst among them for the F# backend" },
        { path: "ulib", holds: "F*'s standard library, with the specification of each definition" },
        ...fstarSource(fstarPin.version, fstarPin.commit).places.filter(place => !place.path.startsWith("pulse") && place.path !== "ulib"),
    ],
    refusals: "git grep -n -E 'no realization|not supported|unsupported|cannot be extracted' -- src/custard",
};

/** fstar-fsharp's sources: F* with Custard at the release pdd-kit installs. */
export const fstarFSharpSources = fixedSources([fsharpFStarSource]);

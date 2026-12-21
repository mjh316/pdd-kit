/**
 * The shell commands fstar-fsharp's check, prove, extraction, ready check and CI run: plain `sh -c` lines over the pinned
 * F* in pdd-kit's tools folder and the pinned .NET SDK there, never one PATH names. Each prints what F*, Custard and
 * dotnet say and exits as they do; the trust gate (trust.ts) is what decides.
 */
import { sh } from "../../shell-lines.ts";
import { crosscheckCommand } from "../layout.ts";
import { pinnedDotnetLines, palcsSdkPin, sdkGlobalJson } from "../pulse-csharp/setup.ts";
import { trustGateFile, trustGateFolder } from "../trust-kit/file.ts";
import type { Command, Unit } from "../types.ts";
import { custardFSharpHeaders, fsharpFStarPin } from "./pin-data.ts";
import { extractedFolder, rewriteFolder, rootModule } from "./unit.ts";

/**
 * Shell lines that set `fstar` to the pinned F* in pdd-kit's tools folder and `dotnet` to the pinned SDK's dotnet there
 * (pulse-csharp's pinnedDotnetLines, which also computes `$tools`), and define `fail`. Either missing stops the run,
 * saying how to install it: an F* or a dotnet PATH names could be another release, which checks otherwise.
 */
export const toolLines = [
    'fail() { echo "$*" >&2; exit 1; }',
    ...pinnedDotnetLines,
    sh`[ "$dotnet" != dotnet ] || fail ${`fstar-fsharp builds the extracted F# only with .NET SDK ${palcsSdkPin.version} in pdd-kit's tools folder, which doesn't have it: install it with pdd-setup, or with the CI install step`}`.text,
    "MSBUILDDISABLENODEREUSE=1; export MSBUILDDISABLENODEREUSE",
    sh`fstar="$tools"/${`${fsharpFStarPin.tool}/${fsharpFStarPin.version}/bin/fstar.exe`}`.text,
    sh`[ -x "$fstar" ] || fail ${`the pinned F* ${fsharpFStarPin.version} isn't in pdd-kit's tools folder: install it with pdd-setup, or with the CI install step`}`.text,
];

/**
 * Shell lines, run in a rewrite's folder with `$m` its root module and `$w` a scratch folder, that check every module
 * there with F* (interfaces first), each escape hatch reported as `assumes` says (`warn` while planning, `error` for a
 * proof), then extract the root module with Custard's F# backend into `$w/fsharp`, and build that project with the pinned
 * SDK, so a construct Custard refuses or F# rejects fails the check.
 */
const verifyAndExtract = (assumes: "warn" | "error") => [
    sh`[ -f "$m.fst" ] || fail "$m.fst, the rewrite's root module, named after its folder, isn't in $(pwd)"`.text,
    "for f in ./*.fsti ./*.fst; do",
    '    [ -e "$f" ] || continue',
    sh`    "$fstar" --cache_checked_modules --cache_dir "$w/cache" --include . --report_assumes ${sh.raw(assumes)} "$f"`.text,
    "done",
    sh`"$fstar" --cache_dir "$w/cache" --include . --codegen FSharp --custard_split --custard_entry_module "$m" --odir "$w"/${extractedFolder} -o "$m.fs" "$m.fst"`.text,
    sh`printf '%s' ${sdkGlobalJson} > "$w/fsharp/global.json"`.text,
    '(cd "$w/fsharp" && "$dotnet" build "$m.fsproj" -nologo -v quiet -p:UseSharedCompilation=false)',
];

/** The command's preamble: stop at the first failure, find the pinned tools, name the module, and make a scratch folder removed on exit. */
const preamble = (module: string) => [
    "set -eu",
    ...toolLines,
    sh`m=${module}`.text,
    'w="$(mktemp -d)"',
    "trap 'rm -rf \"$w\"' EXIT",
];

/**
 * The check of a unit's rewrite, run in its folder: every module verified by the pinned F*, the root module extracted
 * to F# with Custard and built. With `strict`, the proof: F* fails on any escape hatch, then the trust gate (`pdd-kit
 * tool fstar-fsharp trust`) runs over the rewrite, and under CI (the CI variable set to anything but empty, 0 or false)
 * the committed trust gate must be the one this pdd-kit writes, since the CI step decides with it.
 */
export function rewriteCommand(unit: Pick<Unit, "name" | "files" | "source">, strict: boolean): Command {
    const folder = rewriteFolder(unit);
    return {
        argv: ["sh", "-c", [
            ...preamble(rootModule(folder)),
            ...verifyAndExtract(strict ? "error" : "warn"),
            ...strict ? [
                "set --",
                'for f in ./*.fsti ./*.fst; do [ -e "$f" ] && set -- "$@" "$f"; done',
                'pdd-kit tool fstar-fsharp trust "$@"',
                sh`case "\${CI:-}" in "" | 0 | false) ;; *) pdd-kit tool fstar-fsharp trust-gate --check --dir "$(git rev-parse --show-toplevel 2>/dev/null || pwd)"/${trustGateFolder} ;; esac`.text,
            ] : [],
        ].join("\n")],
        cwd: folder,
    };
}

/**
 * The command that writes a unit's committed F#: verify the rewrite, extract it with Custard into a scratch folder,
 * build it, then replace the F# files Custard wrote before in `fsharp/` (each one whose first line is Custard's header)
 * with the new ones. Run again on the same rewrite it writes the same bytes, so the trust gate's comparison with a fresh
 * extraction shows a hand edit.
 */
export function extractorCommand(unit: Pick<Unit, "name" | "files" | "source">): Command {
    const folder = rewriteFolder(unit);
    return {
        argv: ["sh", "-c", [
            ...preamble(rootModule(folder)),
            ...verifyAndExtract("warn"),
            sh`mkdir -p ${extractedFolder}`.text,
            sh`for f in ${extractedFolder}/*.fs ${extractedFolder}/*.fsproj; do [ -f "$f" ] || continue; case "$(head -n 1 "$f")" in ${custardFSharpHeaders[0]} | ${custardFSharpHeaders[1]}) rm -f "$f" ;; esac; done`.text,
            sh`for f in "$w"/${extractedFolder}/*.fs "$w"/${extractedFolder}/*.fsproj; do cp "$f" ${extractedFolder}/; done`.text,
        ].join("\n")],
        cwd: folder,
    };
}

/** The command that runs the original F# of a unit for differential testing: the `run_original` of the crosscheck harness beside its rewrite. */
export const referenceCommand = (unit: Pick<Unit, "name" | "files" | "source">): Command => crosscheckCommand("run_original", `${rewriteFolder(unit)}/crosscheck`, `crosscheck/${unit.name}`);

/**
 * The ready check: the pinned F* verifies a small module with a refinement, Custard extracts it to F#, and the pinned SDK
 * builds the project, all in a scratch folder.
 */
export const readyCommand: Command = {
    argv: ["sh", "-c", [
        ...preamble("Smoke"),
        'cd "$w"',
        `printf '%s\\n' 'module Smoke' 'let fee (amount: nat) : r:nat{amount >= 5000 ==> r == 0} = if amount >= 5000 then 0 else 500' > Smoke.fst`,
        ...verifyAndExtract("error"),
    ].join("\n")],
};

/**
 * Shell lines that list, in `$lists/fsproj`, each tracked `fsharp/<Module>.fsproj` Custard wrote (its first line is
 * Custard's header) whose folder is a rewrite `<Module>/`, and in `$lists/fstar` every tracked .fst and .fsti directly in
 * those rewrites. A name with a line break, which a line can't hold, stops the run.
 */
const trackedRewrites = [
    'lists="$(mktemp -d)"',
    "trap 'rm -rf \"$lists\"' EXIT",
    `git ls-files -z -- '*.fsproj' > "$lists/all.z" || fail "git can't list the files it tracks, so fstar-fsharp can't tell which rewrites there are"`,
    `[ "$(tr -cd '\\n' < "$lists/all.z" | wc -c)" -eq 0 ] || fail "a file git tracks has a line break in its name, which fstar-fsharp can't pass on as one name: rename it"`,
    `tr '\\000' '\\n' < "$lists/all.z" > "$lists/all"`,
    ': > "$lists/fsproj"; : > "$lists/fstar"',
    "while IFS= read -r p; do",
    sh`    case "$p" in */${extractedFolder}/*.fsproj | ${extractedFolder}/*.fsproj) ;; *) continue ;; esac`.text,
    '    d="$(dirname "$(dirname "$p")")"',
    `    n="\${p##*/}"; n="\${n%.fsproj}"`,
    '    [ "${d##*/}" = "$n" ] || continue',
    sh`    case "$(head -n 1 "$p")" in ${custardFSharpHeaders[0]} | ${custardFSharpHeaders[1]}) ;; *) continue ;; esac`.text,
    `    printf '%s\\n' "$p" >> "$lists/fsproj"`,
    `    git ls-files -z -- ":(glob)$d/*.fst" ":(glob)$d/*.fsti" | tr '\\000' '\\n' >> "$lists/fstar"`,
    'done < "$lists/all"',
    sh`[ -s "$lists/fstar" ] || fail ${`no F* rewrite opts in: fstar-fsharp's CI step found no tracked <Module>/${extractedFolder}/<Module>.fsproj that Custard wrote`}`.text,
];

/** CI's check: the committed trust gate over every tracked rewrite, then each extracted F# project built with the pinned SDK in a scratch copy. */
export const ciCommand: Command = {
    argv: ["sh", "-c", [
        "set -eu",
        ...toolLines,
        ...trackedRewrites,
        'set --; while IFS= read -r f; do set -- "$@" "$f"; done < "$lists/fstar"',
        sh`node ${`${trustGateFolder}/${trustGateFile}`} fstar-fsharp "$@"`.text,
        // Each extracted project built alone, in a scratch copy with the pinned SDK's global.json, so no global.json or
        // Directory.Build.props of the repository's changes what it builds.
        'i=0',
        'while IFS= read -r p; do',
        '    i=$((i + 1)); b="$lists/build/$i"; mkdir -p "$b"',
        `    cp "\${p%/*}"/*.fs "\${p%/*}"/*.fsproj "$b"/`,
        sh`    printf '%s' ${sdkGlobalJson} > "$b/global.json"`.text,
        '    (cd "$b" && "$dotnet" build "${p##*/}" -nologo -v quiet -p:UseSharedCompilation=false)',
        'done < "$lists/fsproj"',
    ].join("\n")],
};

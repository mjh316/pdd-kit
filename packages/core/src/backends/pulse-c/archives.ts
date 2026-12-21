import { constants, existsSync } from "node:fs";
import { access, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";

import { sha256Tree } from "../../../scripts/sha256-tree.mjs";
import { realPathAsStored } from "../../workflows/lib/repository-paths.ts";
import { splitOutput } from "../../readers/fstar-rules.ts";
import { sh } from "../../shell-lines.ts";
import { printedPath } from "../../workflows/lib/printed-path.ts";
import { runProcess } from "../../workflows/lib/processes.ts";
import { isBuiltCheckout, onPath, pinnedCheckout, pinnedToolHome, platformOf, ToolInstallStop, toolsHome } from "../install.ts";
import { programOnPath } from "../path-program.ts";
import { fileSha256, verifierText, verifierTool } from "../verifier-archives.ts";
import { externalPalArchive, palHome, palPaths, palPin } from "./pal.ts";
import { fstarPin, fstarReleases, type FStarChecksums, type FStarPlatform } from "./toolchain.ts";

const executable = async (path: string) => (await stat(path).catch(() => undefined))?.isFile() === true
    && await access(path, constants.X_OK).then(() => true, () => false);

export const palTool = verifierTool("pal", palPin.version, async dir => {
    const paths = palPaths(dir);
    const info = await verifierText(dir, "BUILDINFO");
    return info.split(/\r?\n/).includes(`pal_commit: ${palPin.version}`) && await executable(paths.pal)
        && existsSync(paths.header) && existsSync(paths.libraryCache);
}, async dir => isBuiltCheckout(dir, palPin.version, join(dir, "target", "debug", "pal")));

const z3 = (dir: string) => join(dir, "lib", "fstar", `z3-${fstarPin.z3}`, "bin", process.platform === "win32" ? "z3.exe" : "z3");
const krml = (dir: string) => join(dir, "bin", process.platform === "win32" ? "krml.exe" : "krml");

/** The pinned F* release as pdd-kit's tool set ships it, checked by the version and commit its `fstar.exe` prints. fstar-fsharp installs the same one. */
export const fstarRelease = verifierTool("fstar", fstarPin.version, async (dir, signal) => {
    const fstar = join(dir, "bin", "fstar.exe");
    if (!await executable(fstar) || !await executable(krml(dir)) || !await executable(z3(dir)) || !existsSync(join(dir, "lib", "krml"))) return false;
    const version = await runProcess([fstar, "--version"], { cwd: dir, signal, timeoutMs: 30_000, env: { ...process.env, LC_ALL: "C" } });
    const lines = splitOutput(version.stdout);
    return version.exit_code === 0 && lines[0] === `F* ${fstarPin.version}` && lines.includes(`commit=${fstarPin.commit}`);
});

export const releaseShell = [
    sh`release="\${PDD_KIT_TOOLS_HOME:-$HOME/.pdd-kit/tools}/fstar/"${fstarPin.version}`.text,
    'if [ ! -f "$release/bin/fstar.exe" ] && ! command -v fstar.exe >/dev/null; then release="$HOME/.local/fstar"; fi',
    'fstar=fstar.exe; krml=krml',
    'if [ -f "$release/bin/fstar.exe" ]; then',
    '    bin="$(CDPATH= cd -P -- "$release/bin" && pwd -P)"; fstar="$bin/fstar.exe"; krml="$bin/krml"',
    '    [ ! -f "$bin/krml.exe" ] || krml="$bin/krml.exe"',
    'fi',
];

const managedReleaseBin = () => {
    const bin = resolve(toolsHome(), fstarRelease.tool, fstarRelease.version, "bin");
    return existsSync(join(bin, "fstar.exe")) ? bin : undefined;
};

export const releaseBin = () => {
    const bin = managedReleaseBin();
    if (bin) return bin;
    const legacy = join(homedir(), ".local", "fstar", "bin");
    if (!programOnPath(process.platform === "win32" ? "fstar" : "fstar.exe") && existsSync(join(legacy, "fstar.exe"))) return legacy;
    return undefined;
};

export function releaseChecksums(): FStarChecksums | undefined {
    const platform = platformOf();
    return fstarReleases[platform === "win32-arm64" ? "win32-x64" : platform as FStarPlatform]?.checksums;
}

async function legacyRelease(): Promise<string | undefined> {
    if (managedReleaseBin()) return;
    const pinned = releaseChecksums();
    if (!pinned) return;
    const path = programOnPath(process.platform === "win32" ? "fstar" : "fstar.exe");
    try {
        const exe = realPathAsStored(path ?? join(homedir(), ".local", "fstar", "bin", "fstar.exe"));
        const dir = dirname(dirname(exe));
        if (path) {
            const onPath = programOnPath("krml");
            if (!onPath || realPathAsStored(onPath) !== realPathAsStored(krml(dir))) return;
        }
        if (await executable(exe) && await executable(krml(dir)) && await executable(z3(dir)) && await fileSha256(exe) === pinned["fstar.exe"]
            && await fileSha256(krml(dir)) === pinned.krml && await fileSha256(z3(dir)) === pinned.z3 && await sha256Tree(join(dir, "lib", "krml")) === pinned.krmllib) return dir;
    } catch {
        return;
    }
}

export async function ensurePulseC(cwd: string, signal: AbortSignal, purpose: "survey" | "proof" = "proof"): Promise<void> {
    const archive = externalPalArchive(cwd);
    if (archive) {
        if (!await palTool.installed(archive, signal)) {
            throw new ToolInstallStop(palPin.tool, palPin.version, `PDD_KIT_PAL_HOME at ${printedPath(archive)} does not contain the pinned PAL ${palPin.version} for ${platformOf()}. Set it to the unpacked archive or unset it to use pdd-kit's copy.`);
        }
    } else {
        const pal = await pinnedCheckout(palHome(cwd), "PDD_KIT_PAL_HOME", palTool, home => palPaths(home).pal, signal);
        if (purpose === "survey" && !existsSync(join(pal, "pdd-kit-build.json"))) return;
    }
    const dir = await legacyRelease() ?? await pinnedToolHome(fstarRelease, signal);
    onPath(join(dir, "bin"));
}

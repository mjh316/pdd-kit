import { join } from "node:path";

import { onPath, pinnedToolHome } from "../install.ts";
import { fstarRelease } from "../pulse-c/archives.ts";
import { fstarPin } from "../pulse-c/toolchain.ts";
import { ensurePinnedDotnet } from "../pulse-csharp/palcs.ts";
import { palcsSdkPin, sdkInstallCommand } from "../pulse-csharp/setup.ts";
import { buildGuardLine, systemLine, systemProgramLine } from "../system.ts";
import type { Command, ToolPin } from "../types.ts";
import { verifierHost } from "../verifier-archives.ts";

/**
 * The platforms fstar-fsharp installs on: those Microsoft ships the pinned .NET SDK for that pdd-kit pins
 * (pulse-csharp's palcsSdkPin), all of which pdd-kit's tool set has the pinned F* for: Linux with glibc and macOS, on
 * x64 and arm64.
 */
export const fsharpPlatforms = Object.keys(palcsSdkPin.archives);

/** fstar-fsharp's toolchain, as a refusal names it. */
const toolchain = `fstar-fsharp's toolchain (F* ${fstarPin.version} and .NET SDK ${palcsSdkPin.version})`;

/** The lines that stop an install first on a machine fstar-fsharp doesn't install on, before anything is downloaded. */
export const fsharpGuard = [systemProgramLine, systemLine, buildGuardLine(toolchain, fsharpPlatforms)];

/** The install of the pinned .NET SDK into pdd-kit's tools folder, as pulse-csharp's, behind fstar-fsharp's guard. */
export const fsharpSdkInstall: Command = sdkInstallCommand(fsharpGuard);

/** What fstar-fsharp pins: the F* release, with the Z3 it bundles and the Custard it builds in, and the .NET SDK. */
export const fsharpPins: readonly ToolPin[] = [
    { tool: "fstar", version: fstarPin.version, source: `F* release archive on ${verifierHost}, commit ${fstarPin.commit}; its Custard writes the F#` },
    { tool: "z3", version: fstarPin.z3, source: "bundled with the pinned F* release" },
    { tool: palcsSdkPin.tool, version: palcsSdkPin.version, source: palcsSdkPin.source },
];

/**
 * Makes the pinned F* the one this process and what it starts use, installing it from pdd-kit's tool set first when it
 * isn't in the tools folder, and installs the pinned .NET SDK there when it isn't (`fsharpSdkInstall`). Either install
 * failing throws ToolInstallStop, naming the tool, its version and why.
 */
export async function ensureFStarFSharp(cwd: string, signal: AbortSignal): Promise<void> {
    const dir = await pinnedToolHome(fstarRelease, signal);
    onPath(join(dir, "bin"));
    await ensurePinnedDotnet(cwd, signal, fsharpSdkInstall, "fstar-fsharp builds the extracted F#");
}

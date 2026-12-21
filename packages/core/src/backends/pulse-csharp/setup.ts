import { existsSync } from "node:fs";
import { join, resolve } from "node:path";

import { sh } from "../../shell-lines.ts";
import { absolutePathLines } from "../path-program.ts";
import { posixSh } from "../sh.ts";
import { toolsHome } from "../tools-home.ts";
import { buildGuardLine, platformsText, systemLine, systemProgramLine } from "../system.ts";
import type { Command, ToolPin } from "../types.ts";
import { palcsNightly, palcsPulseCommit } from "./nightly.ts";

/** pal-csharp at the commit the design pins; it has no tags. */
export const palcsPin = { tool: "pal-csharp", version: "b569258c78f65366a5591f75f82b558d6f3f52db", source: "https://github.com/FStarLang/pal-csharp" } as const satisfies ToolPin;

/**
 * The F* pal-csharp builds from source by its own `tools/fstar-source.txt`: F* PR #4798 (native Pulse exceptions) at
 * `head`, with master's `merged` merged in by tools/install-fstar.sh under a fixed identity and date, the merge it
 * checks being `commit`, and Z3 5.3.0. `fstar.exe --version` names no nightly for it, which records the commit it built
 * in tools/fstar/version.txt. `z3Builds` is the Z3 5.3.0 build for each platform, as system.ts names it, that F*'s
 * `.scripts/get_fstar_z3.sh` at `head` downloads for that build, as pal-csharp's `make tools` runs it, with no `--kernel`
 * or `--arch`: the release asset's `url` and its `sha256`, as the release lists it, and the SHA-256 of the `bin/z3` in it
 * (`z3`). `z3Downloads` are the other files that script downloads in make tools there: the Z3s F*'s own build runs with
 * (4.8.5, 4.13.3 and 4.15.3, the x64 4.8.5 on ARM64 too) and Z3 5.3.0's license, beside its Linux x64 wheel. The script
 * checks none of them, so palcsInstall runs make tools with a curl that keeps each only when its SHA-256 is the pinned
 * one, and checks the `bin/z3` make tools leaves in tools/fstar/lib/fstar.
 * There is none for a Linux whose C library is musl (its Linux builds need glibc), and none for Windows: the script
 * reads `uname -s` as Windows only under Cygwin, never under Git for Windows' sh, which pdd-kit runs, and has no ARM64
 * Windows build. So pal-csharp can't be installed there.
 */
export const palcsFStar = {
    version: "pal-csharp's source build of F* PR #4798",
    commit: "b6b10e72d9cd42a56e5b09c25208de61119bf484",
    head: "dae442be92f59010232789ec9d4eb4ce6fce6a5e",
    merged: "b09d608ca5a580ceebbb3ffae3d8cad4bbbfaf69",
    z3: "5.3.0",
    z3Builds: {
        "linux-x64": {
            url: "https://github.com/Z3Prover/z3/releases/download/z3-5.3.0/z3_solver-5.3.0.0-py3-none-manylinux_2_27_x86_64.whl",
            sha256: "b69e5ae0d82ecfc93cfdf19c4096daff479a1c59476590418d115b7f80d73a45",
            z3: "4da6a0f78424098b600a9112ebb9d8ce45de248a4913c26dd7d472e6dabef6d3",
        },
        "linux-arm64": {
            url: "https://github.com/Z3Prover/z3/releases/download/z3-5.3.0/z3-5.3.0-arm64-glibc-2.38.zip",
            sha256: "3a00e85d1ba7499e76050e99df9a8e368c790d39a9eb6367a392d68ce704aa7f",
            z3: "62cc90fbb1ce0d6310009a6feecf29ff719498950dbe5396ccff750130f1adcc",
        },
        "darwin-x64": {
            url: "https://github.com/Z3Prover/z3/releases/download/z3-5.3.0/z3-5.3.0-x64-osx-13.3.zip",
            sha256: "9c897e5aaef0fe0751fa692feb695ebde15aa5641ec7871ca2995e067f5bbd1a",
            z3: "ea476914a327d6efd95df296a71ac5c4cb227e35d18523d6686c92c8f2587b8f",
        },
        "darwin-arm64": {
            url: "https://github.com/Z3Prover/z3/releases/download/z3-5.3.0/z3-5.3.0-arm64-osx-13.3.zip",
            sha256: "ef56978326261537a3aaaceb788d2422d4c34daa4091cdb15af38abff56abfcb",
            z3: "001ead70f37fe61180213352b1887bab7ff3ac642a36082063d08827d1d80e0c",
        },
    },
    z3Downloads: [
        { url: "https://github.com/Z3Prover/z3/releases/download/Z3-4.8.5/z3-4.8.5-x64-ubuntu-16.04.zip", sha256: "53ec8466bc33cbf099b3322ca46770e9fa742e81f0e8433a720746ac0f617c7d" },
        { url: "https://github.com/Z3Prover/z3/releases/download/Z3-4.8.5/z3-4.8.5-x64-osx-10.14.2.zip", sha256: "c99b9d128f40efa8de1e1068aca11c097823715c099439de0d1b91f53ff18c77" },
        { url: "https://github.com/Z3Prover/z3/releases/download/z3-4.13.3/z3-4.13.3-x64-glibc-2.35.zip", sha256: "32c7377026733c9d7b33c21cd77a68f50ba682367207b031a6bfd80140a8722f" },
        { url: "https://github.com/Z3Prover/z3/releases/download/z3-4.13.3/z3-4.13.3-arm64-glibc-2.34.zip", sha256: "5bc5fd2c501445970de3b13d5699ff601ff51d3e496cb15ce67d7ee2a4a93b03" },
        { url: "https://github.com/Z3Prover/z3/releases/download/z3-4.13.3/z3-4.13.3-x64-osx-13.7.zip", sha256: "8d4103854c0b7a59a27ae206d5d0f0fca48b65dbbe4fd1c13eed396d75da092f" },
        { url: "https://github.com/Z3Prover/z3/releases/download/z3-4.13.3/z3-4.13.3-arm64-osx-13.7.zip", sha256: "2b2c6e23ff5488722bc93002e04c6d6f60d621af9d345f2e05a8691b40280e53" },
        { url: "https://github.com/Z3Prover/z3/releases/download/z3-4.15.3/z3-4.15.3-x64-glibc-2.39.zip", sha256: "94549c5e31a75b9c543fe6eea8f32927054765c2e92e696d2d6dde0eedf348a1" },
        { url: "https://github.com/Z3Prover/z3/releases/download/z3-4.15.3/z3-4.15.3-arm64-glibc-2.34.zip", sha256: "78b383374905a20af7f38cb3e8e9e8e38c5cb3d23a8c2fbf8f54ff4b41a9c605" },
        { url: "https://github.com/Z3Prover/z3/releases/download/z3-4.15.3/z3-4.15.3-x64-osx-13.7.6.zip", sha256: "82df675b8b7c4af2e7d8ef94056fcd6fb626198e2855d976134c878f243c96a0" },
        { url: "https://github.com/Z3Prover/z3/releases/download/z3-4.15.3/z3-4.15.3-arm64-osx-13.7.6.zip", sha256: "941659417b5464a361c49089658509f3118a0c3e8d4f8a1dc999f8b5cd1f3c71" },
        { url: "https://raw.githubusercontent.com/Z3Prover/z3/z3-5.3.0/LICENSE.txt", sha256: "e617cad2ab9347e3129c2b171e87909332174e17961c5c3412d0799469111337" },
    ],
} as const;

/**
 * What pdd-kit's own build of {@link palcsFStar} starts from: opam's release binary for each platform it builds on, with
 * the SHA-256 pdd-kit took of it (the release lists none), the opam-repository commit every package resolves from, and
 * the OCaml F* is compiled with, the one F*'s own builds use.
 */
export const palcsFStarBuild = {
    opam: {
        version: "2.3.0",
        sha256: {
            "linux-x64": "324e78e3f33efeba279aacf9f9610cfec7b2df7d7e0e1640f75f09de85f96cc9",
            "linux-arm64": "c363d070b1771b6830c6806eb9fd5ff1a54d0fe97bf389cd2dff20b6d203b2ad",
            "darwin-arm64": "b35efa25668996f8df807b57b571aaccb5a6f78395cbefd32a3860df6d3eef39",
            "darwin-x64": "9cf6031b599c862f0a0886f2b0354bb80cd8cad21a349c7894e55fac54209c83",
            "win32-x64": "925e7059ae6e5aefae729dd8ea66cd92b21450b50d8e6564d185443e41c1cd84",
        },
    },
    opamRepository: { url: "https://github.com/ocaml/opam-repository.git", commit: "2c0f4dd84bac53aa1843680ea8b083b78acdb0fc" },
    ocaml: "5.3.0",
} as const;

/**
 * The .NET runtime palcs runs on in pdd-kit's own tool set: Microsoft.NETCore.App 10.0.16 from Microsoft's archive for each
 * platform. `sha512` is the digest the release's releases.json lists
 * (https://builds.dotnet.microsoft.com/dotnet/release-metadata/10.0/releases.json), and `sha256` is the same file's.
 */
export const dotnetRuntimePin = {
    tool: "dotnet-runtime",
    version: "10.0.16",
    source: "https://builds.dotnet.microsoft.com/dotnet/release-metadata/10.0/releases.json",
    archives: {
        "linux-x64": { url: "https://builds.dotnet.microsoft.com/dotnet/Runtime/10.0.16/dotnet-runtime-10.0.16-linux-x64.tar.gz", sha256: "44eba45968ab7c657bb4eed34de8833c0e682703ab86d0748bb837f0e349f123", sha512: "b4cd850a1a2e35254220372ee825feca202df3f51d869c14e7b98ea348ee125c3bbc4f6fa41270f73041d3a167cac2010f148aa2e3070c7791eeb75ad706265d" },
        "linux-arm64": { url: "https://builds.dotnet.microsoft.com/dotnet/Runtime/10.0.16/dotnet-runtime-10.0.16-linux-arm64.tar.gz", sha256: "219cce608c7d8d1c80190c6417a7ebb92cd8889fab6c709bab765707fc8c580a", sha512: "b49e0acb2ec8c0c0d47b10d7aaef4d400f3bf621823bf3522e589fa3ffe2afd2728a1b8405ef5bc2df6ff5d04ec77389878bc0c0e351d2fe07bfac6e1b8895c7" },
        "darwin-arm64": { url: "https://builds.dotnet.microsoft.com/dotnet/Runtime/10.0.16/dotnet-runtime-10.0.16-osx-arm64.tar.gz", sha256: "fa832935df78a4fc7888645bc7adf7fa6ec402acb94b3b032e32d74904409b52", sha512: "33373e33c543962c02936761c1f5f0fa766896b503f878bc4b6bcb153175f1595e2788c40a9c8592bfc338cfc13080189668cc9b97dba396d8370dee1ba727f7" },
        "darwin-x64": { url: "https://builds.dotnet.microsoft.com/dotnet/Runtime/10.0.16/dotnet-runtime-10.0.16-osx-x64.tar.gz", sha256: "d8ff8ec4cf6d5b55f30a144e24b6127a0fcf14ba1a0f88eeee29a6c1fe1288d2", sha512: "d0ee2807121728e01e0520f8e87c6cec3f0b450c86e6ceb41e52b73df2a02cf5f13d9845f7c2df0085ae93346710c4de12c91ddafe079d336f5ce78b9a2fa5cb" },
        "win32-x64": { url: "https://builds.dotnet.microsoft.com/dotnet/Runtime/10.0.16/dotnet-runtime-10.0.16-win-x64.zip", sha256: "d1259eddbd6dcbceee3ec848373bbd22dffc49961807fea1912e2da29ce61e74", sha512: "49d59abed15d08c1369a9b8b4441dc472ef95a915d38c0c1090d0b2d6b5fa9e430cf4e6a410629afeab54dac4b3b0d102ebcdc07ae3930f5954dcf8fe0c30858" },
        "win32-arm64": { url: "https://builds.dotnet.microsoft.com/dotnet/Runtime/10.0.16/dotnet-runtime-10.0.16-win-arm64.zip", sha256: "ffb9ec249a03cbbc6dcd3218b1815c597c19a279ee18211a27e6cf99d199b3e1", sha512: "e72917884cf40bc236d201797916dda0d0f40a1f753163affaecd9b022f115f27bf37fa1e2d44a294370ff27c4233c1c8ef669c5ccf1ef781ef5b498cbf04caf" },
    },
} as const;

/**
 * The .NET SDK pdd-kit's own .NET projects build with (palcs, the trust account's TrustMarkers program, the il tool's stock
 * build, and the tool set's palcs), pinned in each one's global.json with no roll-forward. A user's own project builds
 * with whatever SDK its own global.json selects.
 */
export const palcsSdkPin = {
    tool: "dotnet-sdk",
    version: "10.0.405",
    source: "https://builds.dotnet.microsoft.com/dotnet/release-metadata/10.0/releases.json",
    // Microsoft's archive of the SDK for each platform pal-csharp installs on (see palcsGuard): `sha512` is the digest
    // releases.json lists for it, and `sha256` is the same file's, which dotnetInstall checks before it unpacks it.
    archives: {
        "linux-x64": { url: "https://builds.dotnet.microsoft.com/dotnet/Sdk/10.0.405/dotnet-sdk-10.0.405-linux-x64.tar.gz", sha256: "503f51433c556f1e9c7dacfd2f30d0c77fa4a4d0d9fb0d80859255a15f7fd56f", sha512: "04194d97c08e371b9a91fa0617ad23dc6b228d3f7c776201c01af1433d569f95f3f30c88c6617c3bbc70f54eb8b4c4333a8b02bdb3ec80fb684dce54e2a37da5" },
        "linux-arm64": { url: "https://builds.dotnet.microsoft.com/dotnet/Sdk/10.0.405/dotnet-sdk-10.0.405-linux-arm64.tar.gz", sha256: "3b0d8c79e3d1344218bc998a5e6bef2024a6d033826d246911a23d810097af69", sha512: "edd11c67120c01ca567547f5eaf018fbff6dad7f3bf09b2528b81f4e52c99aec931be3a486552578b988937ef3fabf7a097e9d9fdc91473c79503ae3cee8d7bb" },
        "darwin-x64": { url: "https://builds.dotnet.microsoft.com/dotnet/Sdk/10.0.405/dotnet-sdk-10.0.405-osx-x64.tar.gz", sha256: "760e29533f567fcf68635b7dcfb3518d268e2e1465986a50ce0a8f0a05a68610", sha512: "7bfabbb3225bf94932bbc22e2bd736b4198c4411845de25e0f20c890acc018d3748932e243110a378d328e4fef46869e484d74078b180fbf596f5ded22db77e5" },
        "darwin-arm64": { url: "https://builds.dotnet.microsoft.com/dotnet/Sdk/10.0.405/dotnet-sdk-10.0.405-osx-arm64.tar.gz", sha256: "e9a9245d260d7d1b988906d5758749454d2b1448fd3cabee219cf753eedcec32", sha512: "4930fde3d05c805ea811953d18fdad639dc5b06d865a24a5cbfa19552ec136b5cd30795d73c9cac5df4ec7e3f8c9236df154d2edb3ee3adbee0156f674cf4543" },
    },
} as const satisfies ToolPin & { archives: Readonly<Record<string, { url: string; sha256: string; sha512: string }>> };

/** The global.json pdd-kit writes in each .NET project of its own: `palcsSdkPin`'s SDK, and no other. */
export const sdkGlobalJson = `${JSON.stringify({ sdk: { version: palcsSdkPin.version, rollForward: "disable" } })}\n`;

/** Where pdd-setup and CI install the pinned SDK, as a shell word, for messages: its own folder in pdd-kit's tools folder, one per tool and version. */
export const dotnetSdkFolder = `"\${PDD_KIT_TOOLS_HOME:-$HOME/.pdd-kit/tools}/${palcsSdkPin.tool}/${palcsSdkPin.version}"`;

/**
 * The file an install of the pinned SDK writes in its folder once it has unpacked all of it, before it puts the folder in
 * place: the tools folder's SDK is taken, by setup and every build, only where it is.
 */
export const sdkInstalledMark = ".pdd-kit-installed";

/**
 * The folder, inside the pinned SDK's own, that its dotnet keeps its state in (DOTNET_CLI_HOME): the first-run setup it
 * does once, and NuGet's packages. Whatever HOME is, a fresh or sandboxed one included, no run of it sets itself up there.
 */
export const sdkCliHome = "cli-home";

/**
 * Shell lines that set `sdk` to that folder as tools-home.ts's `toolsHome` makes it: PDD_KIT_TOOLS_HOME without the
 * whitespace around it, else ~/.pdd-kit/tools when it is unset or blank, and absolute and normalized as `path.resolve` makes it;
 * and define `pinned_sdk`, which succeeds when `$sdk/dotnet --list-sdks`, run with the environment a build there gets
 * (`pinnedEnv`), exits 0 and lists the pinned SDK.
 */
// TMPDIR is the real path of the temporary folder: .NET opens it for a named mutex refusing a link, as NuGet's restore
// does on macOS (see dotnet.ts's dotnetEnv).
const pinnedEnv = sh`DOTNET_ROOT="$sdk" DOTNET_CLI_HOME="$sdk"/${sdkCliHome} DOTNET_NOLOGO=1 DOTNET_CLI_TELEMETRY_OPTOUT=1 DOTNET_SKIP_FIRST_TIME_EXPERIENCE=1 TMPDIR="$(cd -P -- "\${TMPDIR:-/tmp}" 2>/dev/null && pwd -P)"`.text;
const pinnedSdkLines = [
    'tools="${PDD_KIT_TOOLS_HOME:-}"',
    'tools="${tools#"${tools%%[![:space:]]*}"}"',
    'tools="${tools%"${tools##*[![:space:]]}"}"',
    '[ -n "$tools" ] || tools="$HOME/.pdd-kit/tools"',
    // Absolute from the real folder the script runs in, as Node's process.cwd() is, then as Node's path.resolve makes it:
    // each empty or `.` part dropped and each `..` taking away the part before it, never by following a link.
    'case "$tools" in (/*) ;; (*) tools="$(pwd -P)/$tools";; esac',
    `tools="$(IFS=/; set -f; norm=""; for part in $tools; do case "$part" in ("" | .) ;; (..) norm="\${norm%/*}";; (*) norm="$norm/$part";; esac; done; printf '%s' "\${norm:-/}")"`,
    `sdk="$tools/${palcsSdkPin.tool}/${palcsSdkPin.version}"`,
    // The listing read whole, as readers/dotnet-sdks.ts reads it: each line, trimmed, either blank or `<version> [<folder>]`,
    // and one of them the pinned version's; a line that is neither means the listing isn't taken.
    `listed_sdk() { awk '{ sub(/^[[:space:]]+/, ""); sub(/[[:space:]]+$/, "") } $0 != "" { if ($0 !~ /^[^[:space:]]+ \\[.+\\]$/) bad = 1; else if (index($0, "${palcsSdkPin.version} ") == 1) found = 1 } END { exit !(found && !bad) }'; }`,
    // Only a folder an install finished unpacking (sdkInstalledMark) counts: one an install left unfinished can list the
    // SDK all the same.
    `pinned_sdk() { [ -f "$sdk/${sdkInstalledMark}" ] && sdks="$(${pinnedEnv} "$sdk/dotnet" --list-sdks 2>/dev/null)" && printf '%s\\n' "$sdks" | listed_sdk; }`,
];

/**
 * Shell lines that set `dotnet` to the program pdd-kit's own .NET builds run: the pinned folder's, when it lists the
 * pinned SDK (`pinned_sdk`), with DOTNET_ROOT on that folder, its CLI's home inside it (`sdkCliHome`), and no logo,
 * telemetry or first-run setup, so no other installation's SDKs or workloads mix in and HOME plays no part; else
 * `dotnet` from PATH, whose SDK the build's global.json then checks.
 */
export const pinnedDotnetLines = [
    ...pinnedSdkLines,
    "if pinned_sdk; then",
    '    dotnet="$sdk/dotnet"',
    `    ${pinnedEnv}`,
    "    export DOTNET_ROOT DOTNET_CLI_HOME DOTNET_NOLOGO DOTNET_CLI_TELEMETRY_OPTOUT DOTNET_SKIP_FIRST_TIME_EXPERIENCE TMPDIR",
    "else",
    "    dotnet=dotnet",
    "fi",
];

/**
 * Shell lines, after `d` names a pal-csharp checkout, that define `palcs`: palcs.dll run by the tools folder's dotnet,
 * with DOTNET_ROOT on that folder (`pinnedEnv`), so the framework-dependent program runs on the .NET runtime that folder
 * holds, whatever DOTNET_ROOT or an architecture's DOTNET_ROOT_<arch> names. Where that folder doesn't have the pinned
 * SDK (`pinned_sdk`), palcs runs nothing: it says so and returns 127, as a program that can't run. Its own launcher
 * would run on whatever .NET the machine has, or none.
 */
export const palcsLines = [
    ...pinnedSdkLines,
    'if pinned_sdk; then palcs_dotnet="$sdk/dotnet"; else palcs_dotnet=""; fi',
    'dll="$d/src/Pal.Tool/bin/Debug/net10.0/palcs.dll"',
    sh`palcs() { if [ -n "$palcs_dotnet" ]; then ${sh.raw(pinnedEnv)} "$palcs_dotnet" "$dll" "$@"; else printf '%s %s%s\\n' ${`palcs runs only on .NET SDK ${palcsSdkPin.version} in`} "$sdk" ${", and that folder doesn't have it: run pdd-setup, which installs it there"} >&2; return 127; fi; }`.text,
];

/**
 * Every NuGet package restoring pal-csharp's palcs at `palcsPin` brings in, with the SHA-256 of its .nupkg from
 * api.nuget.org. A build of palcs for pdd-kit's tool set stops unless it restores exactly these.
 */
export const palcsPackages = [
    { id: "microsoft.bcl.asyncinterfaces", version: "8.0.0", sha256: "f5a5a68b03092ab2abf68843d4a4aea25dfbcbe8dd0f13c625cb779b6fc1927c" },
    { id: "microsoft.codeanalysis.analyzers", version: "3.11.0", sha256: "850da5e84e8f3b89bb8be66c7c5944c7ef7752c2cfa38218df00e4346d75fd2c" },
    { id: "microsoft.codeanalysis.common", version: "4.14.0", sha256: "9deff3c47dc6aa8181e0e7a69c4f28244946e666a2fbfebb01268aab098bd811" },
    { id: "microsoft.codeanalysis.csharp", version: "4.14.0", sha256: "e4cce3dd791860b9300d6875eebd4d11749b5f0c166103e23a6912325828d496" },
    { id: "microsoft.netcore.platforms", version: "1.1.0", sha256: "15e338d24b5c39b4099389cc612841eb51ff13c07bb4829f97d39b27420e7023" },
    { id: "netstandard.library", version: "2.0.3", sha256: "3eb87644f79bcffb3c0331dbdac3c7837265f2cdf58a7bfd93e431776f77c9ba" },
    { id: "system.buffers", version: "4.5.1", sha256: "c30b3dd2c7e2f4cee4b823d692fd42118309b42ab1f5007f923d329a5b0d6b12" },
    { id: "system.collections.immutable", version: "9.0.0", sha256: "fbaab954c7a87396e6e1616ca15ea705703d755e696bf3b8c96fa039d8bcc9a7" },
    { id: "system.memory", version: "4.5.5", sha256: "10f43da352a29fb2b3188e4edd4dcf5100194c8b526e4f61fe2e2b5623775a22" },
    { id: "system.numerics.vectors", version: "4.4.0", sha256: "6ae5d02b67e52ff2699c1feb11c01c526e2f60c09830432258e0809486aabb65" },
    { id: "system.numerics.vectors", version: "4.5.0", sha256: "a9d49320581fda1b4f4be6212c68c01a22cdf228026099c20a8eabefcf90f9cf" },
    { id: "system.reflection.metadata", version: "9.0.0", sha256: "6af1166dc0a1ed7829b127ac9d1dff4a0c568bfe82e4ec6347cf497ff49f4634" },
    { id: "system.runtime.compilerservices.unsafe", version: "4.5.3", sha256: "96764c52a44ee1161151e48ef07489f72047a851cb55b99e9f01d6908536d1a9" },
    { id: "system.runtime.compilerservices.unsafe", version: "6.0.0", sha256: "6c41b53e70e9eee298cff3a02ce5acdd15b04125589be0273f0566026720a762" },
    { id: "system.text.encoding.codepages", version: "7.0.0", sha256: "782293570ba60f4e7564472825c0d54469c8180b04bcaa5f1f7c9d2a5b87c66a" },
    { id: "system.text.encodings.web", version: "8.0.0", sha256: "21442442457da68d4b0b442caab8a5ab03733ef9dcfb8795beafa10afabc7ef1" },
    { id: "system.text.json", version: "8.0.5", sha256: "c8ac68e78c39a1d593ea73ebb9456c697e77a0f45efa02b31af2e79f1b703faf" },
    { id: "system.threading.tasks.extensions", version: "4.5.4", sha256: "a304a963cc0796c5179f9c6b7d8022bbce3b2fa7c029eb6196f631f7b462d678" },
] as const;

const palcsPlatforms = Object.keys(palcsSdkPin.archives).filter(platform => platform in palcsNightly.artifacts);
const palcsGuard = [systemProgramLine, systemLine, buildGuardLine(`pal-csharp's Z3 ${palcsNightly.z3}`, palcsPlatforms)];

export const palcsCheckout = ".pdd-kit/vendor/pal-csharp";

/**
 * The Homebrew formulae F*'s source build needs on macOS, as F*'s own macOS build installs them
 * (FStarLang/FStar's .github/workflows/build-macos.yml: `brew install opam bash gnu-getopt coreutils gnu-sed make`, then
 * `gmake`). Above all GNU make 4.2 or later: karamel's visitors.mk reads `.SHELLSTATUS`, which macOS's own make 3.81
 * never sets, so with it F*'s build stops at "'ocamlfind query' failed, please install OCaml". opam installs the
 * libraries' own system packages (GMP and the rest) through Homebrew too.
 */
const macosBuildFormulae = ["bash", "gnu-getopt", "coreutils", "gnu-sed", "make"] as const;

/**
 * The sh function that, on macOS, installs the {@link macosBuildFormulae} Homebrew lacks, saying which and why first,
 * and puts their GNU programs (`make`, coreutils', `sed`, `getopt` and `bash`) first on PATH for F*'s build. When none
 * is missing it installs nothing. A Mac with no brew on PATH stops it, with the commands that install them.
 */
const macosBuildToolsLine = [
    "macos_build_tools() {",
    sh`brew="$(command -v brew)" || { printf '%s\\n' "F*'s build on macOS needs GNU make 4.2 or later (macOS's own make 3.81 stops it) and GNU's bash, getopt, coreutils and sed, from Homebrew, and there is no brew on PATH, so pal-csharp was not installed. Install Homebrew (brew.sh), run: brew install "${macosBuildFormulae.join(" ")}", then run setup again." >&2; exit 1; };`.text,
    "missing=;",
    sh`for formula in ${macosBuildFormulae}; do "$brew" list --versions "$formula" >/dev/null 2>&1 || missing="$missing $formula"; done;`.text,
    `[ -z "$missing" ] || { printf '%s\\n' "F*'s build on macOS needs GNU make 4.2 or later (macOS's own make 3.81 stops it) and GNU's bash, getopt, coreutils and sed, so setup installs the Homebrew formulae of those that are missing:$missing"; HOMEBREW_NO_AUTO_UPDATE=1 "$brew" install $missing || {`,
    // Homebrew builds no packages for some Macs (Intel macOS 26, which it supports at Tier 3): what it couldn't pour, it
    // builds from source.
    'unpoured=; for formula in $missing; do "$brew" list --versions "$formula" >/dev/null 2>&1 || unpoured="$unpoured $formula"; done;',
    `[ -z "$unpoured" ] || { printf '%s\\n' "Homebrew has no ready-built package of$unpoured for this Mac, so setup builds them from source, which takes some minutes"; HOMEBREW_NO_AUTO_UPDATE=1 "$brew" install --build-from-source $unpoured; }; }; };`,
    // Each folder comes from its own `brew --prefix`, whose failure stops it, and goes on PATH only when that prefix is
    // absolute and not just "/", and the folder under it is there.
    `brew_folder() { prefix="$("$brew" --prefix "$1")" && case "$prefix" in (/?*) folder="$prefix/$2"; [ -d "$folder" ] ;; (*) false ;; esac || { printf '%s\\n' "Homebrew's $1 has no folder $2 under the prefix brew names for it ('$prefix'), so pal-csharp was not installed" >&2; exit 1; }; };`,
    'for formula in make coreutils gnu-sed; do brew_folder "$formula" libexec/gnubin; PATH="$folder:$PATH"; done;',
    'brew_folder gnu-getopt bin; PATH="$folder:$PATH";',
    'brew_folder bash bin; PATH="$folder:$PATH";',
    "export PATH;",
    "}",
].join(" ");

/** The opam switch pal-csharp's F* source build runs in, with the packages its CI installs. */
export const opamSwitch = "pal-csharp";
const opamPackages = ["ocamlfind", "batteries", "pprint", "ppx_deriving", "ppx_deriving_yojson", "stdint", "yojson", "zarith"];

const archivePins = { translator: palcsPin.version, pulse: palcsPulseCommit, fstar: palcsNightly.commit, sdk: palcsSdkPin.version, runtime: dotnetRuntimePin.version };

function matchesArchive(text: string, pins: typeof archivePins): boolean {
    let build;
    try { build = JSON.parse(text); } catch { return false; }
    if (build?.tool !== "pal-csharp" || build.version !== pins.translator || build.builtWith?.["dotnet-sdk"] !== pins.sdk) return false;
    const one = (entries: Record<string, string>[], key: string, value: string) => {
        const matches = Array.isArray(entries) && entries.filter(entry => entry?.[key] === value);
        return matches && matches.length === 1 ? matches[0] : undefined;
    };
    return one(build.inputs, "name", "FStarLang/pal-csharp")?.commit === pins.translator
        && one(build.inputs, "name", "FStarLang/pal-csharp/pulse")?.commit === pins.pulse
        && one(build.uses, "tool", "fstar")?.version === pins.fstar
        && one(build.uses, "tool", "dotnet-runtime")?.version === pins.runtime;
}

export const palcsArchiveBuild = (text: string) => matchesArchive(text, archivePins);
const checkArchive = [
    matchesArchive.toString(),
    'const text = require("node:fs").readFileSync(process.argv[1], "utf8");',
    'if (!matchesArchive(text, JSON.parse(process.argv[2]))) process.exit(1);',
].join("\n");

export const palcsRunLines = [
    ...absolutePathLines,
    'd="${PDD_KIT_PALCS_HOME:-}"',
    sh`[ -n "$d" ] || d=${palcsCheckout}`.text,
    ...palcsLines,
    sh`cache="$tools/"${palcsPin.tool}/${palcsPin.version}`.text,
    sh`built() { [ ! -e "$1/pdd-kit-build.json" ] && [ -f "$1/src/Pal.Tool/bin/Debug/net10.0/palcs.dll" ] && [ -f "$1/.git/HEAD" ] && [ "$(cat "$1/.git/HEAD")" = ${palcsPin.version} ]; }`.text,
    'configured_archive() { [ -n "${PDD_KIT_PALCS_HOME:-}" ] && [ -f "$d/pdd-kit-build.json" ]; }',
    'if ! configured_archive && ! built "$d"; then',
    sh`    if built "$cache/"${palcsCheckout}; then d="$cache/"${palcsCheckout}; else d="$cache"; fi`.text,
    'fi',
    'if [ -f "$d/pdd-kit-build.json" ]; then',
    sh`    node -e ${checkArchive} -- "$d/pdd-kit-build.json" ${JSON.stringify(archivePins)} || { echo "The pal-csharp archive does not match the pinned tools. Run pdd-setup." >&2; exit 1; }`.text,
    '    dll="$d/palcs/palcs.dll"',
    sh`    fs="$tools/fstar/"${palcsNightly.commit}`.text,
    sh`    z3="$fs/lib/fstar/z3-"${palcsNightly.z3}/bin/z3`.text,
    'else',
    '    built "$d" || { echo "The pinned pal-csharp is not installed. Run pdd-setup." >&2; exit 1; }',
    '    dll="$d/src/Pal.Tool/bin/Debug/net10.0/palcs.dll"',
    '    fs="$d/tools/fstar"',
    sh`    z3="$fs/lib/fstar/z3-"${palcsFStar.z3}/bin/z3`.text,
    'fi',
    'fstar="$fs/bin/fstar.exe"',
];

export const palcsPaths = (home: string, archive = existsSync(join(home, "pdd-kit-build.json"))) => {
    const bin = archive ? join(home, "palcs") : join(home, "src", "Pal.Tool", "bin", "Debug", "net10.0");
    const fs = archive ? resolve(toolsHome(), "fstar", palcsNightly.commit) : join(home, "tools", "fstar");
    return {
        palcs: join(bin, "palcs"),
        palcsDll: join(bin, "palcs.dll"),
        annotations: join(archive ? bin : join(home, "src", "Pal.Annotations", "bin", "Debug", "net10.0"), "Pal.Annotations.dll"),
        library: join(home, "pulse"),
        libraryCache: join(home, "pulse", "_cache"),
        fstar: join(fs, "bin", "fstar.exe"),
        fstarVersion: join(fs, "version.txt"),
        z3: join(fs, "lib", "fstar", `z3-${archive ? palcsNightly.z3 : palcsFStar.z3}`, "bin", "z3"),
    };
};

export const palcsPulsePin = { tool: "pal-csharp-pulse", version: palcsPulseCommit, source: palcsPin.source } as const satisfies ToolPin;

export const pins: readonly ToolPin[] = [
    palcsPin,
    palcsSdkPin,
    palcsPulsePin,
    { tool: "fstar", version: palcsNightly.commit, source: `FStarLang/fstar-nightly ${palcsNightly.tag}` },
    { tool: "z3", version: palcsNightly.z3, source: "PDD Kit's F* archive" },
];

export const checkoutPins: readonly ToolPin[] = [
    palcsPin,
    palcsSdkPin,
    { tool: "fstar", version: palcsFStar.commit, source: "pal-csharp's tools/fstar-source.txt: F* PR #4798 merged with master, with its own libraries' proofs admitted as in F* releases" },
    { tool: "z3", version: palcsFStar.z3, source: "pal-csharp's tools/fstar-source.txt" },
];

/** Microsoft's archive of the pinned SDK for `platform` (see palcsSdkPin). */
const sdkArchive = (platform: keyof typeof palcsSdkPin.archives) => palcsSdkPin.archives[platform];

/**
 * The .NET SDK pdd-kit pins (`palcsSdkPin`), for setup and CI alike, from Microsoft's archive of it for the machine, when
 * the tools folder doesn't have it, whatever SDKs a dotnet on PATH has, since palcs runs only on that folder's (see
 * palcsLines): the archive is checked against its pinned SHA-256 before it's unpacked. It's the first
 * of pal-csharp's installs, so on a machine its Z3 has no build for it stops first (see palcsGuard). It goes into its own folder in pdd-kit's tools folder (`dotnetSdkFolder`), where palcs, palcs's build and
 * pdd-kit's own .NET projects take it from, never onto PATH: a system dotnet without it can stay first there.
 */
export const dotnetInstall: Command = sdkInstallCommand(palcsGuard);

/**
 * The install of the pinned .NET SDK (see {@link dotnetInstall}) after `guard`, the lines that stop it first on a machine
 * the backend that installs it doesn't install on, such as fstar-fsharp's, whose F* and SDK archives pdd-kit pins.
 */
export function sdkInstallCommand(guard: readonly string[]): Command {
    return {
        lock: palcsSdkPin,
        argv: [posixSh, "-c", [
            ...guard,
            ...absolutePathLines,
            ...pinnedSdkLines,
            "pinned_sdk && exit 0",
            // Microsoft's archive of the pinned SDK for this machine, in a file of this run's own, unpacked into the pinned
            // folder only when it has the pinned SHA-256.
            sh`case "$system" in (Linux-x86_64) url=${sdkArchive("linux-x64").url} pinned=${sdkArchive("linux-x64").sha256} ;; (Linux-aarch64 | Linux-arm64) url=${sdkArchive("linux-arm64").url} pinned=${sdkArchive("linux-arm64").sha256} ;; (Darwin-x86_64) url=${sdkArchive("darwin-x64").url} pinned=${sdkArchive("darwin-x64").sha256} ;; (Darwin-arm64) url=${sdkArchive("darwin-arm64").url} pinned=${sdkArchive("darwin-arm64").sha256} ;; (*) printf '%s (%s)\\n' ${`.NET SDK ${palcsSdkPin.version} has no archive pdd-kit pins for this machine`} "$system" >&2; exit 1 ;; esac`.text,
            'archive="$(system_run mktemp)"',
            'staging=""',
            `trap 'system_run rm -f "$archive"; [ -z "$staging" ] || system_run rm -rf "$staging"' EXIT`,
            'curl -fsSL "$url" -o "$archive" || exit 1',
            'sum="$(system_run sha256sum "$archive" 2>/dev/null || system_run shasum -a 256 "$archive")" || sum=""',
            `[ "\${sum%% *}" = "$pinned" ] || { printf '%s has SHA-256 %s, not the %s pdd-kit pins, so the .NET SDK was not installed\\n' "$url" "\${sum%% *}" "$pinned" >&2; exit 1; }`,
            // Unpacked into a new folder beside the pinned one, marked finished once tar has unpacked all of it, and only then
            // put in the pinned one's place: an unpacking cut short leaves nothing there, and the next setup starts again.
            'system_run mkdir -p "${sdk%/*}" && staging="$(system_run mktemp -d "${sdk%/*}/.unpacking.XXXXXX")" || exit 1',
            `system_run tar -xzf "$archive" -C "$staging" || { printf '%s could not be unpacked whole, so the .NET SDK was not installed\\n' "$url" >&2; exit 1; }`,
            sh`: > "$staging"/${sdkInstalledMark} || exit 1`.text,
            '{ { [ ! -e "$sdk" ] && [ ! -L "$sdk" ]; } || system_run rm -rf "$sdk"; } && system_run mv "$staging" "$sdk" && staging="" || exit 1',
        ].join("\n")],
    };
}

/**
 * opam's own release binary for each platform pal-csharp's Z3 has a build for (see palcsFStar), by its SHA-256: what
 * pdd-kit downloads, checks and runs where a machine has no opam. Each file's SHA-512 is the one opam's own install
 * script lists for it (shell/install.sh at 670a1898880ff856291536db9c108f4aaa3bc34b). `commit` is the commit its tag names.
 */
export const opamPin = {
    tool: "opam",
    version: "2.3.0",
    commit: "e13109411952d4f723a165c2a24b8c03c4945041",
    source: "https://github.com/ocaml/opam/releases/tag/2.3.0",
    binaries: {
        "linux-x64": { url: "https://github.com/ocaml/opam/releases/download/2.3.0/opam-2.3.0-x86_64-linux", sha256: "324e78e3f33efeba279aacf9f9610cfec7b2df7d7e0e1640f75f09de85f96cc9" },
        "linux-arm64": { url: "https://github.com/ocaml/opam/releases/download/2.3.0/opam-2.3.0-arm64-linux", sha256: "c363d070b1771b6830c6806eb9fd5ff1a54d0fe97bf389cd2dff20b6d203b2ad" },
        "darwin-x64": { url: "https://github.com/ocaml/opam/releases/download/2.3.0/opam-2.3.0-x86_64-macos", sha256: "9cf6031b599c862f0a0886f2b0354bb80cd8cad21a349c7894e55fac54209c83" },
        "darwin-arm64": { url: "https://github.com/ocaml/opam/releases/download/2.3.0/opam-2.3.0-arm64-macos", sha256: "b35efa25668996f8df807b57b571aaccb5a6f78395cbefd32a3860df6d3eef39" },
    },
} as const;

const opamBinary = (platform: keyof typeof opamPin.binaries) => opamPin.binaries[platform];

/**
 * The lines that put opam in ~/.local/bin and on PATH where there is none: `opamPin`'s binary for the machine they run
 * on, read from `uname` and, on Linux, its C library (systemLine). A machine `opamPin` has no binary for stops them
 * before anything is downloaded, and so does a folder named ~/.local/bin/opam. Every program they run is the system's
 * own, found by system.ts's `system_program` and `system_run`, never by PATH. They download it with curl, reading no
 * curl configuration file (`--disable`, which curl takes only as its first argument), over https, into a new file
 * beside where it goes; check its SHA-256; and only when it is the one `opamPin` lists, rename it to ~/.local/bin/opam
 * with perl. Its rename is rename(2)'s, which replaces a file of that name whole and fails on a folder there, as `mv`
 * doesn't: `mv` moves a file into a folder. perl runs with an empty environment and no sitecustomize.pl (`env -i`,
 * `-f`), so no PERL5OPT, library path or startup file of the caller's runs any code.
 */
const opamLines = [
    "if ! command -v opam >/dev/null 2>&1; then",
    systemProgramLine,
    systemLine,
    sh`case "$system" in (Linux-x86_64) url=${opamBinary("linux-x64").url} pinned=${opamBinary("linux-x64").sha256} ;; (Linux-aarch64 | Linux-arm64) url=${opamBinary("linux-arm64").url} pinned=${opamBinary("linux-arm64").sha256} ;; (Darwin-x86_64) url=${opamBinary("darwin-x64").url} pinned=${opamBinary("darwin-x64").sha256} ;; (Darwin-arm64) url=${opamBinary("darwin-arm64").url} pinned=${opamBinary("darwin-arm64").sha256} ;; (*) printf '%s (%s)%s\\n' ${`opam ${opamPin.version} has no build for this machine`} "$system" ${`, so nothing was installed: pdd-kit installs it on ${platformsText(Object.keys(opamPin.binaries))}. Install opam yourself, then run this again`} >&2; exit 1 ;; esac`.text,
    `perl="$(system_program perl)" || { echo "there is no perl in the system's folders, which installs opam by its exact name, so opam was not installed" >&2; exit 1; }`,
    'bin="$HOME/.local/bin"',
    `[ ! -d "$bin/opam" ] || { printf '%s is a folder, so opam was not installed there\\n' "$bin/opam" >&2; exit 1; }`,
    'system_run mkdir -p "$bin"',
    'new="$(system_run mktemp "$bin/.opam.XXXXXX")"',
    `trap 'system_run rm -f "$new"' EXIT`,
    `system_run curl --disable --proto '=https' --tlsv1.2 -sSfL -o "$new" "$url"`,
    'sum="$(system_run sha256sum "$new" 2>/dev/null || system_run shasum -a 256 "$new")"',
    `[ "\${sum%% *}" = "$pinned" ] || { printf '%s has SHA-256 %s, not the %s pdd-kit pins, so it was not installed\\n' "$url" "\${sum%% *}" "$pinned" >&2; exit 1; }`,
    'system_run chmod +x "$new"',
    `system_run env -i "$perl" -f -e 'rename $ARGV[0], $ARGV[1] or die "$ARGV[1]: $!, so opam was not installed there\\n"' "$new" "$bin/opam" || exit 1`,
    'export PATH="$bin:$PATH"',
    "fi",
];

/**
 * The lines, after `d` names pal-csharp's checkout, that define `fstar_built`, which succeeds when pal-csharp's F* at the
 * pin is built there: its fstar.exe, an executable file, and the commit install-fstar.sh recorded in
 * tools/fstar/version.txt is palcsFStar's.
 * Then `make tools` builds nothing (install-fstar.sh checks the same), so neither OCaml nor opam is needed: in another
 * install in the same project, or in CI that restored tools/fstar from its cache (see index.ts's CI steps).
 */
const fstarBuiltLines = [
    // version.txt is read with the shell's own read, so no program is looked up on PATH: ocamlInstall calls this before
    // it keeps only PATH's absolute folders. It's read whole, as install-fstar.sh compares it (`$(cat …)`, trailing
    // newlines dropped): its first line is the pinned commit and every line after it is empty.
    sh`fstar_built() { [ -f "$d/tools/fstar/bin/fstar.exe" ] && [ -x "$d/tools/fstar/bin/fstar.exe" ] && [ -f "$d/tools/fstar/version.txt" ] || return 1; first=1; same=1; while IFS= read -r line || [ -n "$line" ]; do if [ "$first" = 1 ]; then [ "$line" = ${palcsFStar.commit} ] || same=0; first=0; else [ -z "$line" ] || same=0; fi; done < "$d/tools/fstar/version.txt"; [ "$first" = 0 ] && [ "$same" = 1 ]; }`.text,
];

/**
 * opam (see opamLines), a switch with OCaml 5.3.0, and the packages pal-csharp's CI installs before its F* source build;
 * nothing where pal-csharp's F* at the pin is already built (see fstarBuiltLines), which needs no OCaml.
 */
export const ocamlInstall: Command = {
    lock: { tool: "ocaml", version: "5.3.0" },
    argv: [posixSh, "-c", [
        "set -eu",
        sh`d=${palcsCheckout}`.text,
        ...fstarBuiltLines,
        "if fstar_built; then exit 0; fi",
        ...opamLines,
        "[ -d \"${OPAMROOT:-$HOME/.opam}\" ] || opam init --bare --yes --disable-sandboxing --no-setup",
        `opam switch list --short | grep -qx ${opamSwitch} || opam switch create ${opamSwitch} 5.3.0 --yes`,
        // `unsafe-yes` lets opam install the system packages they need (libgmp-dev for zarith) through the system's package manager instead of stopping to ask.
        `opam install --switch ${opamSwitch} --yes --confirm-level=unsafe-yes ${opamPackages.join(" ")}`,
    ].join("\n")],
};

/**
 * The curl make tools runs with, first on PATH: a Z3 file F*'s get_fstar_z3.sh asks for, from Z3's releases or its
 * repository, is downloaded only when palcsFStar pins it, by the curl `pdd_kit_curl` names (PATH's, from before make
 * tools), and kept only when its SHA-256 is the pinned one: else it's removed, and curl fails, before anything unpacks
 * it. Any other address, such as one of opam's, goes to that curl as it is.
 */
const z3Curl = [
    "#!/bin/sh",
    systemProgramLine,
    `[ -n "\${pdd_kit_curl:-}" ] || { echo "there is no curl on PATH, which downloads Z3 for F*'s build" >&2; exit 1; }`,
    'url=""',
    'out=""',
    'prev=""',
    'for arg in "$@"; do',
    '    [ "$prev" != -o ] || out="$arg"',
    '    case "$arg" in (https://github.com/Z3Prover/*|https://raw.githubusercontent.com/Z3Prover/*) url="$arg" ;; esac',
    '    prev="$arg"',
    "done",
    '[ -n "$url" ] || exec "$pdd_kit_curl" "$@"',
    'case "$url" in',
    ...[...Object.values(palcsFStar.z3Builds), ...palcsFStar.z3Downloads].map(file => sh`(${file.url}) pinned=${file.sha256} ;;`.text),
    `(*) printf '%s is a Z3 file pdd-kit doesn'"'"'t pin, so it wasn'"'"'t downloaded\\n' "$url" >&2; exit 1 ;;`,
    "esac",
    `[ -n "$out" ] || { printf '%s was asked for with no -o, so it wasn'"'"'t downloaded\\n' "$url" >&2; exit 1; }`,
    '"$pdd_kit_curl" "$@" || exit',
    'sum="$(system_run sha256sum "$out" 2>/dev/null || system_run shasum -a 256 "$out" 2>/dev/null)" || sum=""',
    `[ "\${sum%% *}" = "$pinned" ] || { system_run rm -f "$out"; printf '%s has SHA-256 %s, not the %s pdd-kit pins, so it was removed before anything unpacked it\\n' "$url" "\${sum%% *}" "$pinned" >&2; exit 1; }`,
];

/** The SHA-256 of the `bin/z3` in pal-csharp's Z3 build for `platform` (see palcsFStar). */
const z3Pinned = (platform: keyof typeof palcsFStar.z3Builds) => palcsFStar.z3Builds[platform].z3;

/** git's variables that name a repository or its config, as `git rev-parse --local-env-vars` lists them. */
const gitRepositoryVariables = ["GIT_ALTERNATE_OBJECT_DIRECTORIES", "GIT_CONFIG", "GIT_CONFIG_PARAMETERS", "GIT_CONFIG_COUNT", "GIT_OBJECT_DIRECTORY", "GIT_DIR", "GIT_WORK_TREE", "GIT_IMPLICIT_WORK_TREE", "GIT_GRAFT_FILE", "GIT_INDEX_FILE", "GIT_NO_REPLACE_OBJECTS", "GIT_REPLACE_REF_BASE", "GIT_PREFIX", "GIT_SHALLOW_FILE", "GIT_COMMON_DIR"];

/** pal-csharp at its pinned commit under .pdd-kit/vendor/pal-csharp, its F* built from source (`make tools`, about 35 minutes on a 4-core runner, and nothing when it is already built there), `palcs` (`dotnet build Pal.slnx`) and its Pulse library (`make lib`). */
export const palcsInstall: Command = {
    lock: palcsPin,
    argv: [posixSh, "-c", [
        "set -eu",
        // Every program below comes from PATH's absolute folders, so after the cd into the checkout a `dotnet` there never
        // runs; and with no CDPATH, that cd enters the checkout and no folder of the same name elsewhere.
        ...absolutePathLines,
        "unset CDPATH",
        `d=${palcsCheckout}`,
        // git reads the repository these name, wherever the folder it runs in is (git rev-parse --local-env-vars lists them):
        // none of them reaches git here.
        sh`unset ${gitRepositoryVariables}`.text,
        // Every write below goes into the checkout: none of the folders on the way to it, or to what git and F*'s install
        // write there, is a link that could take a write elsewhere.
        `stop_at_links() { for p in .pdd-kit .pdd-kit/vendor "$d" "$d/.git" "$d/tools" "$d/tools/fstar" "$d/tools/fstar/bin" "$d/tools/fstar/bin/fstar.exe" "$d/tools/fstar/version.txt" "$d/tools/fstar-src"; do if [ -L "$p" ]; then printf '%s is a link, so the install stopped before it wrote anything through it\\n' "$p" >&2; exit 1; fi; done; }`,
        "stop_at_links",
        // A .git that isn't a folder, such as a file naming another repository's, would have git write there.
        `[ ! -e "$d/.git" ] || [ -d "$d/.git" ] || { printf '%s is not a folder, so the install stopped before git wrote through it\\n' "$d/.git" >&2; exit 1; }`,
        // A repository made in place, not a clone, so a tools/fstar that CI restored from its cache into the folder first
        // stays: git ignores it, and a clone refuses a folder that isn't empty.
        `[ -d "$d/.git" ] || git init --quiet "$d"`,
        // The repository git finds in a folder is the folder's own: its work tree is the folder, and its git folder and
        // common folder are the folder's .git, so no core.worktree, commondir or .git file takes git's writes elsewhere.
        // Every path is absolute, so CDPATH plays no part: git's relative common folder is read from the folder's own path,
        // as `--path-format=absolute` (git 2.31 on) would print it.
        `git_own() { top="$(cd "$PWD/$1" && pwd -P)" && common="$(git -C "$PWD/$1" rev-parse --git-common-dir)" && case "$common" in (/*) ;; (*) common="$PWD/$1/$common" ;; esac && [ "$(git -C "$PWD/$1" rev-parse --show-toplevel)" = "$top" ] && [ "$(git -C "$PWD/$1" rev-parse --absolute-git-dir)" = "$top/.git" ] && [ "$(cd "$common" && pwd -P)" = "$top/.git" ] || { printf '%s is not a git repository of its own, so the install stopped before git wrote to it\\n' "$1" >&2; exit 1; }; }`,
        'git_own "$d"',
        `git -C "$d" remote get-url origin >/dev/null 2>&1 || git -C "$d" remote add origin https://github.com/FStarLang/pal-csharp`,
        `git -C "$d" fetch --quiet origin ${palcsPin.version}`,
        `git -C "$d" checkout --quiet --detach ${palcsPin.version}`,
        ...fstarBuiltLines,
        // make tools and install-fstar.sh write in the checkout's tools/fstar and build in its tools/fstar-src, after git
        // wrote the checkout: none of the folders on the way is a link that could take a write elsewhere (checked again
        // now that the checkout's files are there).
        "stop_at_links",
        // OCaml is needed only to build F*.
        "if ! fstar_built; then",
        `eval "$(opam env --switch ${opamSwitch} --set-switch)"`,
        "fi",
        // FSTAR_SRC, which would name another build folder, and git's variables are unset after opam's environment, which
        // could set them; and the F* source repository install-fstar.sh builds in again is the folder's own.
        "unset FSTAR_SRC",
        sh`unset ${gitRepositoryVariables}`.text,
        // opam's environment rewrites PATH: keep only its absolute folders again before anything else runs.
        ...absolutePathLines,
        // On macOS, F* builds with Homebrew's GNU make and GNU tools first on PATH (macosBuildFormulae).
        systemProgramLine,
        systemLine,
        macosBuildToolsLine,
        'if ! fstar_built; then case "$system" in Darwin-*) macos_build_tools ;; esac; fi',
        '[ ! -e "$d/tools/fstar-src/.git" ] || git_own "$d/tools/fstar-src"',
        // pal-csharp's F* build makes a merge commit with a fixed identity and date, so `fstar.exe --version` names the
        // pinned result; it runs without the user's global or system git configuration, which could sign the merge and
        // change its hash.
        // FSTAR_OPAM_DEPS=1 has pal-csharp's script install F*'s own opam dependencies (memtrace and the rest) first.
        // ADMIT=1 has F*'s build skip the proofs of its own libraries (ulib and Pulse's, `--admit_smt_queries true`), as the
        // F* team builds its release and nightly binaries (`make package ADMIT=1`): those libraries are trusted as F*
        // ships them. Every proof of the project's own, and of pal-csharp's Pulse library (`make lib`), is still checked.
        // make would decide by timestamps alone, and leave an F* that isn't the pinned build but is newer than the pin file.
        // `-W tools/install-fstar.sh` (which make never passes to the makes it starts) has it run install-fstar.sh each
        // time, which decides by the pinned commit: it builds nothing when F* at the pin is there, and the pinned F* when it
        // isn't.
        // F*'s get_fstar_z3.sh downloads Z3 in make tools, for F*'s own build and for tools/fstar, with no check of its
        // own: make tools runs with z3Curl first on PATH, which keeps a Z3 file only when it's the one pdd-kit pins.
        systemProgramLine,
        'pdd_kit_curl="$(command -v curl || :)"',
        "export pdd_kit_curl",
        'z3_curl="$(system_run mktemp -d)"',
        `trap 'system_run rm -rf "$z3_curl"' EXIT`,
        `system_run cat > "$z3_curl/curl" <<'PDD_KIT_Z3_CURL'`,
        ...z3Curl,
        "PDD_KIT_Z3_CURL",
        'system_run chmod +x "$z3_curl/curl"',
        'PATH="$z3_curl:$PATH" FSTAR_OPAM_DEPS=1 OPAMCONFIRMLEVEL=unsafe-yes GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_NOSYSTEM=1 ADMIT=1 make -C "$d" -W tools/install-fstar.sh tools',
        `fstar_built || { echo "pal-csharp's F* in $d/tools/fstar isn't the pinned build after make tools, so nothing more was installed" >&2; exit 1; }`,
        // palcs builds with the pinned SDK alone: its global.json in the checkout, read from there, by the pinned folder's
        // dotnet when it has that SDK. pal-csharp doesn't track global.json, so a checkout can hold a link of that name.
        // The system's perl enters the checkout once, so each name below is found in that folder, makes a new file there
        // (O_EXCL, so never one that is there, a link included), writes it through the handle it made it with, and renames
        // it to global.json with rename(2), which replaces a link of that name, never what it names, and fails on a folder
        // there.
        systemProgramLine,
        `perl="$(system_program perl)" || { echo "there is no perl in the system's folders, which writes palcs's global.json by its exact name, so palcs was not built" >&2; exit 1; }`,
        `system_run env -i "$perl" -f -e 'use Fcntl; my ($dir, $text) = @ARGV; chdir $dir or die "$dir: $!, so palcs was not built\\n"; my ($fh, $name); for (1 .. 100) { $name = ".global.json.$$." . int(rand(1e9)); last if sysopen($fh, $name, O_WRONLY | O_CREAT | O_EXCL | O_NOFOLLOW, 0644); die "$dir/$name: $!, so palcs was not built\\n" unless $!{EEXIST}; undef $fh; } die "$dir: no new file could be made there, so palcs was not built\\n" unless $fh; unless ((print {$fh} $text, "\\n") && close $fh) { my $e = $!; unlink $name; die "$dir/$name: $e, so palcs was not built\\n"; } rename $name, "global.json" or do { my $e = $!; unlink $name; die "$dir/global.json: $e, so palcs was not built\\n" };' "$d" '${sdkGlobalJson.trim()}' || exit 1`,
        // F* proves with the Z3 that make tools put in tools/fstar/lib/fstar/z3-5.3.0, which F*'s get_fstar_z3.sh downloads
        // with no check of its own, and which CI may restore from its cache: palcs is built only where its bin/z3 is the
        // one pdd-kit pins for this machine (palcsFStar's z3Builds).
        systemLine,
        sh`case "$system" in (Linux-x86_64) z3_pinned=${z3Pinned("linux-x64")} ;; (Linux-aarch64 | Linux-arm64) z3_pinned=${z3Pinned("linux-arm64")} ;; (Darwin-x86_64) z3_pinned=${z3Pinned("darwin-x64")} ;; (Darwin-arm64) z3_pinned=${z3Pinned("darwin-arm64")} ;; (*) z3_pinned="(none)" ;; esac`.text,
        sh`z3="$d/tools/fstar/lib/fstar/z3-"${palcsFStar.z3}"/bin/z3"`.text,
        'z3_sum="$(system_run sha256sum "$z3" 2>/dev/null || system_run shasum -a 256 "$z3" 2>/dev/null)" || z3_sum="(unreadable)"',
        sh`[ "\${z3_sum%% *}" = "$z3_pinned" ] || { printf '%s has SHA-256 %s, not the %s pdd-kit pins for Z3 %s on this machine, so palcs was not built\\n' "$z3" "\${z3_sum%% *}" "$z3_pinned" ${palcsFStar.z3} >&2; exit 1; }`.text,
        ...pinnedDotnetLines,
        // `command` runs the dotnet program itself, never a shell function of that name. No MSBuild node or compiler
        // server outlives the build (MSBuild reads UseSharedCompilation from the environment, as a property): the
        // install would wait for one, which holds what the install gives its commands.
        '(cd "$d" && export MSBUILDDISABLENODEREUSE=1 UseSharedCompilation=false && command "$dotnet" build Pal.slnx)',
        'make -C "$d" lib',
    ].join("\n")],
};

/** setup is done when `palcs` translates a smoke C# file with no error and pal-csharp's F* verifies every module it wrote. */
export const palcsSmoke: Command = {
    argv: [posixSh, "-c", [
        "set -eu",
        ...palcsRunLines,
        'w="$(mktemp -d)"',
        "trap 'rm -rf \"$w\"' EXIT",
        "printf '%s\\n' 'using PalLang;' 'public static class Smoke {' '  [Requires(\"x < 100\")]' '  [Ensures(\"Result == x + 1\")]' '  public static int Inc(int x) => x + 1;' '}' > \"$w/Smoke.cs\"",
        'palcs -o "$w/out" "$w/Smoke.cs"',
        'checked=0',
        `for f in "$w"/out/*.fsti "$w"/out/*.fst; do [ -e "$f" ] || continue; checked=1; "$fstar" --smt "$z3" --cache_checked_modules --cache_dir "$w/cache" --already_cached Prims,FStar,Pulse,Pulse.Main,Pulse.Nolib,Pulse.Class,Pulse.Lib,PulseCore --include "$d/pulse" --include "$d/pulse/_cache" --include "$w/out" "$f"; done`,
        '[ "$checked" = 1 ] || { echo "palcs generated no module for the smoke test." >&2; exit 1; }',
    ].join("\n")],
};

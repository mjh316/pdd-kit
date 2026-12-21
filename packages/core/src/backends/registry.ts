import { fstarFsharp } from "./fstar-fsharp/index.ts";
import { gobra } from "./gobra/index.ts";
import { lemmascript } from "./lemmascript/index.ts";
import { pulseC } from "./pulse-c/index.ts";
import { pulseCsharp } from "./pulse-csharp/index.ts";
import { tla } from "./tla/index.ts";
import { verus } from "./verus/index.ts";
import type { ProofBackend } from "./types.ts";

/** Every proof backend pdd-kit ships, one line each. A backend is its folder under src/backends/, an import and an entry here. */
export const registry = [verus, lemmascript, pulseC, pulseCsharp, gobra, fstarFsharp, tla] as const satisfies readonly ProofBackend[];

/** Every backend's own trusted base, each name once: what no question to people may ask them to trust. */
export const registryTrustedBase: readonly string[] = [...new Set(registry.flatMap(backend => backend.terms.trustedBase))];

/** Every backend's id and names: what no question to people may ask them to choose between. */
export const registryBackendNames: readonly { id: string; names: readonly string[] }[] = registry.map(backend => ({ id: backend.id, names: backend.terms.names }));

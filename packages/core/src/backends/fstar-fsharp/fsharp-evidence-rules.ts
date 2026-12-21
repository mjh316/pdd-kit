/**
 * The decisions fstar-fsharp's trust gate takes from what F* and Custard printed, as pure rules LemmaScript proves.
 * The gate reads the tools' output; these rules alone say what it counts for.
 */

/**
 * Whether F*'s run on one module of a rewrite counts as its proof: the run exited 0, F* said it verified the module (or,
 * for an interface, needs no such line), reported no error (`errored`), no escape hatch (`--report_assumes`, 335) and no goal a
 * tactic admitted (296), which `escaped` says it did, and every line of its output was read (`unread` when one wasn't).
 */
export function fstarModuleEvidence(exitedZero: boolean, iface: boolean, verifiedNamed: boolean, errored: boolean, escaped: boolean, unread: boolean): boolean {
  // A module counts only when F* checked it whole and took nothing on trust that the gate didn't see
  //@ ensures \result <==> (exitedZero && (iface || verifiedNamed) && !errored && !escaped && !unread)
  if (!exitedZero || errored || escaped || unread) return false;
  return iface || verifiedNamed;
}

/**
 * How one file of a rewrite's `fsharp/` folder stands against a fresh extraction of the rewrite: `same` when both have
 * it, byte for byte but for line ends; `EDITED` when both have it and they differ; `MISSING` when only the extraction
 * writes it; `EXTRA` when only the folder holds it; and "" for a name neither has.
 */
export function extractedStanding(fresh: boolean, committed: boolean, same: boolean): string {
  // The committed F# is the extraction's, every file and nothing else
  //@ ensures \result === "same" <==> (fresh && committed && same)
  //@ ensures \result === "EDITED" <==> (fresh && committed && !same)
  //@ ensures \result === "MISSING" <==> (fresh && !committed)
  //@ ensures \result === "EXTRA" <==> (!fresh && committed)
  //@ ensures \result === "" <==> (!fresh && !committed)
  if (fresh && committed) return same ? "same" : "EDITED";
  if (fresh) return "MISSING";
  if (committed) return "EXTRA";
  return "";
}

/**
 * How the F* scan's mark on a name stands in the trust account: a top-level `assume val`, the one axiom F# can be given
 * a body for by hand (`@@custard_extern`), is `trusted`, which needs a `// TRUSTED: <why>` comment; every other escape
 * hatch (`admit`, `assume` in an expression, `magic`, ...), and an `assume` the scan can't place, is `REFUSED`,
 * whatever comment it has.
 */
export function escapeStanding(isAssume: boolean, declaresVal: boolean): string {
  // Only an assumed declaration can be justified; an admitted proof never is
  //@ ensures \result === "trusted" <==> (isAssume && declaresVal)
  //@ ensures \result === "REFUSED" <==> !(isAssume && declaresVal)
  if (isAssume && declaresVal) return "trusted";
  return "REFUSED";
}

/**
 * Whether F*'s run on a refuted SPOT, a wrong answer pinned on concrete inputs in the rewrite's `refute/` folder, counts
 * as its refutation: F* failed, at least one of its errors is a failed assertion or proof obligation (error 19), no error
 * of any other kind (a typo, a name not found, a syntax error) came with it, and every line of its output was read.
 */
export function refutationEvidence(exitedZero: boolean, assertionFailed: boolean, otherError: boolean, unread: boolean): boolean {
  // A refutation counts only when the SPOT's claim itself is what F* refused
  //@ ensures \result <==> (!exitedZero && assertionFailed && !otherError && !unread)
  if (exitedZero || otherError || unread) return false;
  return assertionFailed;
}

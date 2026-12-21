import assert from "node:assert/strict";
import { test } from "node:test";
import { escapeStanding, extractedStanding, fstarModuleEvidence, refutationEvidence } from "./fsharp-evidence-rules.ts";

// pdd_spot: A module F* verified whole, with nothing admitted, counts as proven.
//@ ensures \result
export function spotVerifiedModule(): boolean {
  return fstarModuleEvidence(true, false, true, false, false, false);
}
test("spotVerifiedModule", () => assert.equal(spotVerifiedModule(), true));

// pdd_spot: An interface F* checked needs no "Verified module" line.
//@ ensures \result
export function spotCheckedInterface(): boolean {
  return fstarModuleEvidence(true, true, false, false, false, false);
}
test("spotCheckedInterface", () => assert.equal(spotCheckedInterface(), true));

// pdd_spot: An implementation F* never said it verified isn't proven, even when it exited 0.
//@ ensures !\result
export function spotUnnamedModule(): boolean {
  return fstarModuleEvidence(true, false, false, false, false, false);
}
test("spotUnnamedModule", () => assert.equal(spotUnnamedModule(), false));

// pdd_spot: One escape hatch F* reported undoes the proof.
//@ ensures !\result
export function spotReportedEscape(): boolean {
  return fstarModuleEvidence(true, false, true, false, true, false);
}
test("spotReportedEscape", () => assert.equal(spotReportedEscape(), false));

// pdd_spot: An error F* reported undoes the proof, whatever its exit code.
//@ ensures !\result
export function spotReportedError(): boolean {
  return fstarModuleEvidence(true, false, true, true, false, false);
}
test("spotReportedError", () => assert.equal(spotReportedError(), false));

// pdd_spot: A line of F*'s output the gate couldn't read undoes the proof.
//@ ensures !\result
export function spotUnreadOutput(): boolean {
  return fstarModuleEvidence(true, false, true, false, false, true);
}
test("spotUnreadOutput", () => assert.equal(spotUnreadOutput(), false));

// pdd_spot: A failed run of F* is no proof.
//@ ensures !\result
export function spotFailedRun(): boolean {
  return fstarModuleEvidence(false, false, true, false, false, false);
}
test("spotFailedRun", () => assert.equal(spotFailedRun(), false));

// pdd_spot: A committed file that is the extraction's is the same.
//@ ensures \result === "same"
export function spotSameFile(): string {
  return extractedStanding(true, true, true);
}
test("spotSameFile", () => assert.equal(spotSameFile(), "same"));

// pdd_spot: A committed file that differs from the extraction was edited.
//@ ensures \result === "EDITED"
export function spotEditedFile(): string {
  return extractedStanding(true, true, false);
}
test("spotEditedFile", () => assert.equal(spotEditedFile(), "EDITED"));

// pdd_spot: A file the extraction writes and the folder lacks is missing.
//@ ensures \result === "MISSING"
export function spotMissingFile(): string {
  return extractedStanding(true, false, false);
}
test("spotMissingFile", () => assert.equal(spotMissingFile(), "MISSING"));

// pdd_spot: A file of the folder the extraction never writes is extra, whatever it holds.
//@ ensures \result === "EXTRA"
export function spotExtraFile(): string {
  return extractedStanding(false, true, true);
}
test("spotExtraFile", () => assert.equal(spotExtraFile(), "EXTRA"));

// pdd_spot: A top-level assume val is a trust site a TRUSTED comment can justify.
//@ ensures \result === "trusted"
export function spotAssumeVal(): string {
  return escapeStanding(true, true);
}
test("spotAssumeVal", () => assert.equal(spotAssumeVal(), "trusted"));

// pdd_spot: An assume in an expression is refused.
//@ ensures \result === "REFUSED"
export function spotAssumeExpression(): string {
  return escapeStanding(true, false);
}
test("spotAssumeExpression", () => assert.equal(spotAssumeExpression(), "REFUSED"));

// pdd_spot: An admit is refused, whatever follows it.
//@ ensures \result === "REFUSED"
export function spotAdmit(): string {
  return escapeStanding(false, true);
}
test("spotAdmit", () => assert.equal(spotAdmit(), "REFUSED"));

// pdd_spot: A refuted SPOT whose assertion F* refused counts as refuted.
//@ ensures \result
export function spotRefutedAssertion(): boolean {
  return refutationEvidence(false, true, false, false);
}
test("spotRefutedAssertion", () => assert.equal(spotRefutedAssertion(), true));

// pdd_spot: A refuted SPOT that failed on a typo, not its claim, isn't refuted.
//@ ensures !\result
export function spotRefutedByTypo(): boolean {
  return refutationEvidence(false, true, true, false);
}
test("spotRefutedByTypo", () => assert.equal(spotRefutedByTypo(), false));

// pdd_spot: A refuted SPOT F* verified is no refutation.
//@ ensures !\result
export function spotRefutedButVerified(): boolean {
  return refutationEvidence(true, false, false, false);
}
test("spotRefutedButVerified", () => assert.equal(spotRefutedButVerified(), false));

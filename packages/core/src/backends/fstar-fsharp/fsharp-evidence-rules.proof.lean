import «fsharp-evidence-rules.def»

set_option velvet.semantics.termination "total"

prove_correct fstarModuleEvidence by
  velvet_vcgen [fstarModuleEvidence] with finish [Pure.fstarModuleEvidence]

prove_correct extractedStanding by
  velvet_vcgen [extractedStanding] with finish [Pure.extractedStanding]

prove_correct escapeStanding by
  velvet_vcgen [escapeStanding] with finish [Pure.escapeStanding]

prove_correct refutationEvidence by
  velvet_vcgen [refutationEvidence] with finish [Pure.refutationEvidence]

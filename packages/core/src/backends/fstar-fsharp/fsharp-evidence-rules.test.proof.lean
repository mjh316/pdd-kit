import «fsharp-evidence-rules.test.def»

set_option velvet.semantics.termination "total"

prove_correct spotVerifiedModule by
  velvet_vcgen [spotVerifiedModule] with finish [Pure.spotVerifiedModule]

prove_correct spotCheckedInterface by
  velvet_vcgen [spotCheckedInterface] with finish [Pure.spotCheckedInterface]

prove_correct spotUnnamedModule by
  velvet_vcgen [spotUnnamedModule] with finish [Pure.spotUnnamedModule]

prove_correct spotReportedEscape by
  velvet_vcgen [spotReportedEscape] with finish [Pure.spotReportedEscape]

prove_correct spotReportedError by
  velvet_vcgen [spotReportedError] with finish [Pure.spotReportedError]

prove_correct spotUnreadOutput by
  velvet_vcgen [spotUnreadOutput] with finish [Pure.spotUnreadOutput]

prove_correct spotFailedRun by
  velvet_vcgen [spotFailedRun] with finish [Pure.spotFailedRun]

prove_correct spotSameFile by
  velvet_vcgen [spotSameFile] with finish [Pure.spotSameFile]

prove_correct spotEditedFile by
  velvet_vcgen [spotEditedFile] with finish [Pure.spotEditedFile]

prove_correct spotMissingFile by
  velvet_vcgen [spotMissingFile] with finish [Pure.spotMissingFile]

prove_correct spotExtraFile by
  velvet_vcgen [spotExtraFile] with finish [Pure.spotExtraFile]

prove_correct spotAssumeVal by
  velvet_vcgen [spotAssumeVal] with finish [Pure.spotAssumeVal]

prove_correct spotAssumeExpression by
  velvet_vcgen [spotAssumeExpression] with finish [Pure.spotAssumeExpression]

prove_correct spotAdmit by
  velvet_vcgen [spotAdmit] with finish [Pure.spotAdmit]

prove_correct spotRefutedAssertion by
  velvet_vcgen [spotRefutedAssertion] with finish [Pure.spotRefutedAssertion]

prove_correct spotRefutedByTypo by
  velvet_vcgen [spotRefutedByTypo] with finish [Pure.spotRefutedByTypo]

prove_correct spotRefutedButVerified by
  velvet_vcgen [spotRefutedButVerified] with finish [Pure.spotRefutedButVerified]

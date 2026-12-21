import Lake
open Lake DSL

-- The LemmaScript proofs of this package's TypeScript, in place: `lsc gen --backend=lean <file>.ts` writes
-- `<file>.types.lean` and `<file>.def.lean` beside each file; `<file>.spec.lean` and `<file>.proof.lean` are written by hand.
require LemmaScript from "../../.pdd-kit/vendor/LemmaScript"

package «pdd-kit-core» where
  packagesDir := "../../.pdd-kit/vendor/LemmaScript/.lake/packages"
  -- A name a theorem's statement doesn't declare is an error, never a silent variable that weakens the statement.
  leanOptions := #[⟨`autoImplicit, false⟩, ⟨`relaxedAutoImplicit, false⟩]

-- src/backends/verus/account-folder-rules.ts and its tests
lean_lib AccountFolderRules where
  srcDir := "src/backends/verus"
  roots := #[`«account-folder-rules.types», `«account-folder-rules.def», `«account-folder-rules.proof», `«account-folder-rules.test.types»,
    `«account-folder-rules.test.def», `«account-folder-rules.test.proof»]

-- src/backends/verus/account-run-rules.ts and its tests
lean_lib AccountRunRules where
  srcDir := "src/backends/verus"
  roots := #[`«account-run-rules.types», `«account-run-rules.def», `«account-run-rules.spec», `«account-run-rules.proof», `«account-run-rules.test.def»]

-- src/agent-variable-rules.ts and its tests
lean_lib AgentVariableRules where
  srcDir := "src"
  roots := #[`«agent-variable-rules.types», `«agent-variable-rules.def», `«agent-variable-rules.spec», `«agent-variable-rules.proof», `«agent-variable-rules.test.def»]

-- src/backends/lemmascript/annotation-rules.ts and its tests
lean_lib AnnotationRules where
  srcDir := "src/backends/lemmascript"
  roots := #[`«annotation-rules.types», `«annotation-rules.def», `«annotation-rules.spec», `«annotation-rules.proof», `«annotation-rules.test.def»]

-- src/backends/artifact-rules.ts and its tests
lean_lib ArtifactRules where
  srcDir := "src/backends"
  roots := #[`«artifact-rules.types», `«artifact-rules.def», `«artifact-rules.spec», `«artifact-rules.proof», `«artifact-rules.test.types», `«artifact-rules.test.def», `«artifact-rules.test.proof»]

-- src/backends/verus/ascii-rules.ts and its tests
lean_lib AsciiRules where
  srcDir := "src/backends/verus"
  roots := #[`«ascii-rules.types», `«ascii-rules.def», `«ascii-rules.spec», `«ascii-rules.proof», `«ascii-rules.test.def»]

-- src/tools/ast-grep-paging.ts and its tests
lean_lib AstGrepPaging where
  srcDir := "src/tools"
  roots := #[`«ast-grep-paging.types», `«ast-grep-paging.def», `«ast-grep-paging.proof», `«ast-grep-paging.test.types», `«ast-grep-paging.test.def», `«ast-grep-paging.test.proof»]

-- src/backends/verus/attribute-rules.ts and its tests
lean_lib AttributeRules where
  srcDir := "src/backends/verus"
  roots := #[`«attribute-rules.types», `«attribute-rules.def», `«attribute-rules.spec», `«attribute-rules.proof», `«attribute-rules.test.def»]

-- src/backends/lean-kit/audit-rules.ts and its tests
lean_lib AuditRules where
  srcDir := "src/backends/lean-kit"
  roots := #[`«audit-rules.types», `«audit-rules.def», `«audit-rules.proof», `«audit-rules.test.types», `«audit-rules.test.def», `«audit-rules.test.proof»]

-- src/backends/trust-kit/body-rules.ts and its tests
lean_lib BodyRules where
  srcDir := "src/backends/trust-kit"
  roots := #[`«body-rules.types», `«body-rules.def», `«body-rules.proof», `«body-rules.test.def»]

-- src/tools/byte-rules.ts and its tests
lean_lib ByteRules where
  srcDir := "src/tools"
  roots := #[`«byte-rules.types», `«byte-rules.def», `«byte-rules.proof», `«byte-rules.test.types», `«byte-rules.test.def»,
    `«byte-rules.test.proof»]

-- src/workflows/lib/c-lex-rules.ts and its tests
lean_lib CLexRules where
  srcDir := "src/workflows/lib"
  roots := #[`«c-lex-rules.types», `«c-lex-rules.def», `«c-lex-rules.proof», `«c-lex-rules.test.def»]

-- src/backends/trust-kit/c-rules.ts and its tests
lean_lib CRules where
  srcDir := "src/backends/trust-kit"
  roots := #[`«c-rules.types», `«c-rules.def», `«c-rules.proof», `«c-rules.test.def»]

-- src/readers/clang-ast-rules.ts and its tests
lean_lib ClangAstRules where
  srcDir := "src/readers"
  roots := #[`«clang-ast-rules.types», `«clang-ast-rules.def», `«clang-ast-rules.spec», `«clang-ast-rules.proof», `«clang-ast-rules.test.def»]

-- src/cli-route.ts and its tests
lean_lib CliRoute where
  srcDir := "src"
  roots := #[`«cli-route.types», `«cli-route.def», `«cli-route.spec», `«cli-route.proof», `«cli-route.test.types», `«cli-route.test.def», `«cli-route.test.proof»]

-- src/backends/trust-kit/comment-rules.ts and its tests
lean_lib CommentRules where
  srcDir := "src/backends/trust-kit"
  roots := #[`«comment-rules.types», `«comment-rules.def», `«comment-rules.proof», `«comment-rules.test.def»]

-- src/plans/commit-link-rules.ts and its tests
lean_lib CommitLinkRules where
  srcDir := "src/plans"
  roots := #[`«commit-link-rules.types», `«commit-link-rules.def», `«commit-link-rules.spec», `«commit-link-rules.proof»,
    `«commit-link-rules.test.def»]

-- src/progress/compact.ts and its tests
lean_lib Compact where
  srcDir := "src/progress"
  roots := #[`«compact.types», `«compact.def», `«compact.spec», `«compact.proof», `«compact.test.types», `«compact.test.def»,
    `«compact.test.proof»]

-- src/progress/compact-rules.ts and its tests
lean_lib CompactRules where
  srcDir := "src/progress"
  roots := #[`«compact-rules.types», `«compact-rules.def», `«compact-rules.spec», `«compact-rules.proof», `«compact-rules.test.types»,
    `«compact-rules.test.def», `«compact-rules.test.proof»]

lean_lib CompletionDelay where
  srcDir := "src/progress"
  roots := #[`«completion-delay.types», `«completion-delay.def», `«completion-delay.proof», `«completion-delay.test.types», `«completion-delay.test.def», `«completion-delay.test.proof»]

-- src/plans/contract-name-rules.ts and its tests
lean_lib ContractNameRules where
  srcDir := "src/plans"
  roots := #[`«contract-name-rules.types», `«contract-name-rules.def», `«contract-name-rules.proof», `«contract-name-rules.test.def»]

-- src/readers/depfile-names.ts and its tests
lean_lib DepfileNames where
  srcDir := "src/readers"
  roots := #[`«depfile-names.types», `«depfile-names.def», `«depfile-names.spec», `«depfile-names.proof», `«depfile-names.test.def»]

-- src/backends/verus/derive-rules.ts and its tests
lean_lib DeriveRules where
  srcDir := "src/backends/verus"
  roots := #[`«derive-rules.types», `«derive-rules.def», `«derive-rules.spec», `«derive-rules.proof», `«derive-rules.test.def»]

-- src/backends/dispatch-rules.ts and its tests
lean_lib DispatchRules where
  srcDir := "src/backends"
  roots := #[`«dispatch-rules.types», `«dispatch-rules.def», `«dispatch-rules.proof», `«dispatch-rules.test.types», `«dispatch-rules.test.def», `«dispatch-rules.test.proof»]

-- src/readers/dotnet-sdk-lines.ts and its tests
lean_lib DotnetSdkLines where
  srcDir := "src/readers"
  roots := #[`«dotnet-sdk-lines.types», `«dotnet-sdk-lines.def», `«dotnet-sdk-lines.spec», `«dotnet-sdk-lines.proof», `«dotnet-sdk-lines.test.def»]

-- src/backends/lemmascript/drift-rules.ts and its tests
lean_lib DriftRules where
  srcDir := "src/backends/lemmascript"
  roots := #[`«drift-rules.types», `«drift-rules.def», `«drift-rules.proof», `«drift-rules.test.def»]

-- src/backends/verus/expand-rules.ts and its tests
lean_lib ExpandRules where
  srcDir := "src/backends/verus"
  roots := #[`«expand-rules.types», `«expand-rules.def», `«expand-rules.spec», `«expand-rules.proof», `«expand-rules.test.types», `«expand-rules.test.def»]

-- src/backends/fstar-fsharp/fsharp-evidence-rules.ts and its tests
lean_lib FSharpEvidenceRules where
  srcDir := "src/backends/fstar-fsharp"
  roots := #[`«fsharp-evidence-rules.types», `«fsharp-evidence-rules.def», `«fsharp-evidence-rules.proof», `«fsharp-evidence-rules.test.types»,
    `«fsharp-evidence-rules.test.def», `«fsharp-evidence-rules.test.proof»]

-- src/backends/fstar-kit/fstar-lexer-rules.ts and its tests
lean_lib FStarLexerRules where
  srcDir := "src/backends/fstar-kit"
  roots := #[`«fstar-lexer-rules.types», `«fstar-lexer-rules.def», `«fstar-lexer-rules.proof», `«fstar-lexer-rules.test.def»]

-- src/backends/fstar-kit/fstar-scan-rules.ts and its tests
lean_lib FStarScanRules where
  srcDir := "src/backends/fstar-kit"
  roots := #[`«fstar-scan-rules.types», `«fstar-scan-rules.def», `«fstar-scan-rules.proof», `«fstar-scan-rules.test.def»]

-- src/progress/file-link-rules.ts and its tests
lean_lib FileLinkRules where
  srcDir := "src/progress"
  roots := #[`«file-link-rules.types», `«file-link-rules.def», `«file-link-rules.proof», `«file-link-rules.test.types», `«file-link-rules.test.def», `«file-link-rules.test.proof»]

-- src/progress/flow-rules.ts and its tests
lean_lib FlowRules where
  srcDir := "src/progress"
  roots := #[`«flow-rules.types», `«flow-rules.def», `«flow-rules.spec», `«flow-rules.proof», `«flow-rules.test.types», `«flow-rules.test.def», `«flow-rules.test.proof»]

-- src/fstar-lib-rules.ts and its tests
lean_lib FstarLibRules where
  srcDir := "src"
  roots := #[`«fstar-lib-rules.types», `«fstar-lib-rules.def», `«fstar-lib-rules.spec», `«fstar-lib-rules.proof», `«fstar-lib-rules.test.types», `«fstar-lib-rules.test.spec», `«fstar-lib-rules.test.def», `«fstar-lib-rules.test.proof»]

-- src/readers/fstar-rules.ts and its tests
lean_lib FstarRules where
  srcDir := "src/readers"
  roots := #[`«fstar-rules.types», `«fstar-rules.def», `«fstar-rules.proof», `«fstar-rules.test.def»]

-- src/backends/trust-kit/gate-file-rules.ts and its tests
lean_lib GateFileRules where
  srcDir := "src/backends/trust-kit"
  roots := #[`«gate-file-rules.types», `«gate-file-rules.def», `«gate-file-rules.proof», `«gate-file-rules.test.def»]

-- src/readers/git-list-entries.ts and its tests
lean_lib GitListEntries where
  srcDir := "src/readers"
  roots := #[`«git-list-entries.types», `«git-list-entries.def», `«git-list-entries.spec», `«git-list-entries.proof», `«git-list-entries.test.def»]

-- src/glibc-floor-rules.ts and its tests
lean_lib GlibcFloorRules where
  srcDir := "src"
  roots := #[`«glibc-floor-rules.types», `«glibc-floor-rules.def», `«glibc-floor-rules.spec», `«glibc-floor-rules.proof», `«glibc-floor-rules.test.def»]

lean_lib GobraEvidenceRules where
  srcDir := "src/backends/gobra"
  roots := #[`«evidence-rules.types», `«evidence-rules.def», `«evidence-rules.proof», `«evidence-rules.test.types»,
    `«evidence-rules.test.def», `«evidence-rules.test.proof»]

-- src/progress/graph-rules.ts and its tests
lean_lib GraphRules where
  srcDir := "src/progress"
  roots := #[`«graph-rules.types», `«graph-rules.def», `«graph-rules.spec», `«graph-rules.proof», `«graph-rules.test.types», `«graph-rules.test.def», `«graph-rules.test.proof»]

-- src/backends/lemmascript/import-rules.ts and its tests
lean_lib ImportRules where
  srcDir := "src/backends/lemmascript"
  roots := #[`«import-rules.types», `«import-rules.def», `«import-rules.spec», `«import-rules.proof», `«import-rules.test.types», `«import-rules.test.spec», `«import-rules.test.def», `«import-rules.test.proof»]

-- src/backends/install-lock-rules.ts and its tests
lean_lib InstallLockRules where
  srcDir := "src/backends"
  roots := #[`«install-lock-rules.types», `«install-lock-rules.def», `«install-lock-rules.spec», `«install-lock-rules.proof», `«install-lock-rules.test.def»]

-- src/backends/install-rules.ts and its tests
lean_lib InstallRules where
  srcDir := "src/backends"
  roots := #[`«install-rules.types», `«install-rules.def», `«install-rules.spec», `«install-rules.proof», `«install-rules.test.def»]

-- src/backends/lemmascript/jsonc-rules.ts and its tests
lean_lib JsoncRules where
  srcDir := "src/backends/lemmascript"
  roots := #[`«jsonc-rules.types», `«jsonc-rules.def», `«jsonc-rules.spec», `«jsonc-rules.proof», `«jsonc-rules.test.def»]

-- src/launch-args-rules.ts and its tests
lean_lib LaunchArgsRules where
  srcDir := "src"
  roots := #[`«launch-args-rules.types», `«launch-args-rules.def», `«launch-args-rules.proof», `«launch-args-rules.test.def»]

-- src/readers/lean-commands-rules.ts and its tests
lean_lib LeanCommandsRules where
  srcDir := "src/readers"
  roots := #[`«lean-commands-rules.types», `«lean-commands-rules.def», `«lean-commands-rules.proof», `«lean-commands-rules.test.def»]

-- src/backends/lean-kit/marker-rules.ts and its tests
lean_lib LeanMarkerRules where
  srcDir := "src/backends/lean-kit"
  roots := #[`«marker-rules.types», `«marker-rules.def», `«marker-rules.spec», `«marker-rules.proof», `«marker-rules.test.def»]

-- src/trust/ledger-record-rules.ts and its tests
lean_lib LedgerRecordRules where
  srcDir := "src/trust"
  roots := #[`«ledger-record-rules.types», `«ledger-record-rules.def», `«ledger-record-rules.proof», `«ledger-record-rules.test.types», `«ledger-record-rules.test.def», `«ledger-record-rules.test.proof»]

-- src/trust/ledger-rules.ts and its tests
lean_lib LedgerRules where
  srcDir := "src/trust"
  roots := #[`«ledger-rules.types», `«ledger-rules.def», `«ledger-rules.proof», `«ledger-rules.test.types», `«ledger-rules.test.def», `«ledger-rules.test.proof»]

-- src/backends/lemmascript/lsc-package-rules.ts and its tests
lean_lib LscPackageRules where
  srcDir := "src/backends/lemmascript"
  roots := #[`«lsc-package-rules.types», `«lsc-package-rules.def», `«lsc-package-rules.spec», `«lsc-package-rules.proof», `«lsc-package-rules.test.types», `«lsc-package-rules.test.def», `«lsc-package-rules.test.proof»]

-- src/progress/marks.ts and its tests
lean_lib Marks where
  srcDir := "src/progress"
  roots := #[`«marks.types», `«marks.def», `«marks.proof», `«marks.test.types», `«marks.test.def», `«marks.test.proof»]

-- src/workflows/lib/mask-rules.ts and its tests
lean_lib MaskRules where
  srcDir := "src/workflows/lib"
  roots := #[`«mask-rules.types», `«mask-rules.def», `«mask-rules.proof», `«mask-rules.test.def»]

-- src/mcp/protocol-rules.ts and its tests
lean_lib McpProtocolRules where
  srcDir := "src/mcp"
  roots := #[`«protocol-rules.types», `«protocol-rules.def», `«protocol-rules.spec», `«protocol-rules.proof», `«protocol-rules.test.types», `«protocol-rules.test.def», `«protocol-rules.test.proof»]

-- src/progress/mermaid.ts and its tests
lean_lib Mermaid where
  srcDir := "src/progress"
  roots := #[`«mermaid.types», `«mermaid.def», `«mermaid.spec», `«mermaid.proof», `«mermaid.test.def»]

-- src/progress/metro-map.ts and its tests
lean_lib MetroMap where
  srcDir := "src/progress"
  roots := #[`«metro-map.types», `«metro-map.def», `«metro-map.spec», `«metro-map.proof», `«metro-map.test.def»]

-- src/progress/metro-rules.ts and its tests
lean_lib MetroRules where
  srcDir := "src/progress"
  roots := #[`«metro-rules.types», `«metro-rules.def», `«metro-rules.spec», `«metro-rules.proof», `«metro-rules.test.types», `«metro-rules.test.def», `«metro-rules.test.proof»]

-- src/workflows/lib/mutant-rules.ts and its tests
lean_lib MutantRules where
  srcDir := "src/workflows/lib"
  roots := #[`«mutant-rules.types», `«mutant-rules.def», `«mutant-rules.proof», `«mutant-rules.test.types», `«mutant-rules.test.def», `«mutant-rules.test.proof»]

-- src/backends/mutate-job-rules.ts and its tests
lean_lib MutateJobRules where
  srcDir := "src/backends"
  roots := #[`«mutate-job-rules.types», `«mutate-job-rules.def», `«mutate-job-rules.proof», `«mutate-job-rules.test.types», `«mutate-job-rules.test.def», `«mutate-job-rules.test.proof»]

-- src/backends/new-file-rules.ts and its tests
lean_lib NewFileRules where
  srcDir := "src/backends"
  roots := #[`«new-file-rules.types», `«new-file-rules.def», `«new-file-rules.proof», `«new-file-rules.test.types», `«new-file-rules.test.def», `«new-file-rules.test.proof»]

-- src/readers/nm-line.ts and its tests
lean_lib NmLine where
  srcDir := "src/readers"
  roots := #[`«nm-line.types», `«nm-line.def», `«nm-line.spec», `«nm-line.proof», `«nm-line.test.def»]

-- src/backends/pulse-csharp/nuget-rules.ts and its tests
lean_lib NugetRules where
  srcDir := "src/backends/pulse-csharp"
  roots := #[`«nuget-rules.types», `«nuget-rules.def», `«nuget-rules.proof», `«nuget-rules.test.types», `«nuget-rules.test.def», `«nuget-rules.test.proof»]

-- src/null-file.ts and its tests
lean_lib NullFile where
  srcDir := "src"
  roots := #[`«null-file.types», `«null-file.def», `«null-file.proof», `«null-file.test.types», `«null-file.test.def», `«null-file.test.proof»]

-- src/backends/option-rules.ts and its tests
lean_lib OptionRules where
  srcDir := "src/backends"
  roots := #[`«option-rules.types», `«option-rules.def», `«option-rules.proof», `«option-rules.test.def»]

-- src/plans/outline-rules.ts and its tests
lean_lib OutlineRules where
  srcDir := "src/plans"
  roots := #[`«outline-rules.types», `«outline-rules.def», `«outline-rules.spec», `«outline-rules.proof», `«outline-rules.test.def»]

-- src/pack-zip-rules.ts and its tests
lean_lib PackZipRules where
  srcDir := "src"
  roots := #[`«pack-zip-rules.types», `«pack-zip-rules.def», `«pack-zip-rules.spec», `«pack-zip-rules.proof», `«pack-zip-rules.test.types»,
    `«pack-zip-rules.test.def», `«pack-zip-rules.test.proof»]

-- src/backends/pulse-c/pal-annotation-rules.ts and its tests
lean_lib PalAnnotationRules where
  srcDir := "src/backends/pulse-c"
  roots := #[`«pal-annotation-rules.types», `«pal-annotation-rules.def», `«pal-annotation-rules.spec», `«pal-annotation-rules.proof», `«pal-annotation-rules.test.def»]

-- src/backends/pulse-c/pal-output-rules.ts and its tests
lean_lib PalOutputRules where
  srcDir := "src/backends/pulse-c"
  roots := #[`«pal-output-rules.types», `«pal-output-rules.def», `«pal-output-rules.spec», `«pal-output-rules.proof», `«pal-output-rules.test.def»]

-- src/readers/palcs-ranges-rules.ts and its tests
lean_lib PalcsRangesRules where
  srcDir := "src/readers"
  roots := #[`«palcs-ranges-rules.types», `«palcs-ranges-rules.def», `«palcs-ranges-rules.spec», `«palcs-ranges-rules.proof», `«palcs-ranges-rules.test.def»]

-- src/part-rules.ts and its tests
lean_lib PartRules where
  srcDir := "src"
  roots := #[`«part-rules.types», `«part-rules.def», `«part-rules.spec», `«part-rules.proof», `«part-rules.test.def»]

-- src/backends/path-folders.ts and its tests
lean_lib PathFolders where
  srcDir := "src/backends"
  roots := #[`«path-folders.types», `«path-folders.def», `«path-folders.spec», `«path-folders.proof», `«path-folders.test.def»]

-- src/path-rules.ts and its tests
lean_lib PathRules where
  srcDir := "src"
  roots := #[`«path-rules.types», `«path-rules.def», `«path-rules.spec», `«path-rules.proof», `«path-rules.test.def»]

-- src/backends/pinned-download-rules.ts and its tests
lean_lib PinnedDownloadRules where
  srcDir := "src/backends"
  roots := #[`«pinned-download-rules.types», `«pinned-download-rules.def», `«pinned-download-rules.proof», `«pinned-download-rules.test.types», `«pinned-download-rules.test.def», `«pinned-download-rules.test.proof»]

-- src/plans/plan-test-rules.ts and its tests
lean_lib PlanTestRules where
  srcDir := "src/plans"
  roots := #[`«plan-test-rules.types», `«plan-test-rules.def», `«plan-test-rules.spec», `«plan-test-rules.proof», `«plan-test-rules.test.types», `«plan-test-rules.test.spec», `«plan-test-rules.test.def», `«plan-test-rules.test.proof»]

-- src/plans/plan-verdict-rules.ts and its tests
lean_lib PlanVerdictRules where
  srcDir := "src/plans"
  roots := #[`«plan-verdict-rules.types», `«plan-verdict-rules.def», `«plan-verdict-rules.proof»,
    `«plan-verdict-rules.test.types», `«plan-verdict-rules.test.def», `«plan-verdict-rules.test.proof»]

-- src/backends/verus/platform-rules.ts and its tests
lean_lib PlatformRules where
  srcDir := "src/backends/verus"
  roots := #[`«platform-rules.types», `«platform-rules.def», `«platform-rules.proof», `«platform-rules.test.types», `«platform-rules.test.def», `«platform-rules.test.proof»]

-- src/process-group-rules.ts and its tests
lean_lib ProcessGroupRules where
  srcDir := "src"
  roots := #[`«process-group-rules.types», `«process-group-rules.def», `«process-group-rules.proof»,
    `«process-group-rules.test.types», `«process-group-rules.test.def», `«process-group-rules.test.proof»]

-- src/workflows/lib/process-result-rules.ts and its tests
lean_lib ProcessResultRules where
  srcDir := "src/workflows/lib"
  roots := #[`«process-result-rules.types», `«process-result-rules.def», `«process-result-rules.proof»,
    `«process-result-rules.test.types», `«process-result-rules.test.def», `«process-result-rules.test.proof»]

-- src/process-stat-rules.ts and its tests
lean_lib ProcessStatRules where
  srcDir := "src"
  roots := #[`«process-stat-rules.types», `«process-stat-rules.def», `«process-stat-rules.spec», `«process-stat-rules.proof», `«process-stat-rules.test.def»]

-- src/program-environment-rules.ts and its tests
lean_lib ProgramEnvironmentRules where
  srcDir := "src"
  roots := #[`«program-environment-rules.types», `«program-environment-rules.def», `«program-environment-rules.proof»,
    `«program-environment-rules.test.types», `«program-environment-rules.test.def», `«program-environment-rules.test.proof»]

-- src/plans/promise-rules.ts and its tests
lean_lib PromiseRules where
  srcDir := "src/plans"
  roots := #[`«promise-rules.types», `«promise-rules.def», `«promise-rules.spec», `«promise-rules.proof», `«promise-rules.test.types»,
    `«promise-rules.test.def», `«promise-rules.test.proof»]

-- src/backends/lemmascript/prove-correct-rules.ts and its tests
lean_lib ProveCorrectRules where
  srcDir := "src/backends/lemmascript"
  roots := #[`«prove-correct-rules.types», `«prove-correct-rules.def», `«prove-correct-rules.proof», `«prove-correct-rules.test.def»]

-- src/backends/registry-check-rules.ts and its tests
lean_lib RegistryCheckRules where
  srcDir := "src/backends"
  roots := #[`«registry-check-rules.types», `«registry-check-rules.def», `«registry-check-rules.proof», `«registry-check-rules.test.types», `«registry-check-rules.test.def», `«registry-check-rules.test.proof»]

-- src/release-rules.ts and its tests
lean_lib ReleaseRules where
  srcDir := "src"
  roots := #[`«release-rules.types», `«release-rules.def», `«release-rules.spec», `«release-rules.proof», `«release-rules.test.def»]

-- src/backends/tla/replay-rules.ts and its tests
lean_lib ReplayRules where
  srcDir := "src/backends/tla"
  roots := #[`«replay-rules.types», `«replay-rules.def», `«replay-rules.proof», `«replay-rules.test.types», `«replay-rules.test.def», `«replay-rules.test.proof»]

lean_lib ReviewMessage where
  srcDir := "src/progress"
  roots := #[`«review-message.types», `«review-message.def», `«review-message.proof», `«review-message.test.types», `«review-message.test.def», `«review-message.test.proof»]

-- src/backends/route-rules.ts and its tests
lean_lib RouteRules where
  srcDir := "src/backends"
  roots := #[`«route-rules.types», `«route-rules.def», `«route-rules.proof», `«route-rules.test.types», `«route-rules.test.def», `«route-rules.test.proof»]

-- src/workflows/lib/rust-lex-rules.ts and its tests
lean_lib RustLexRules where
  srcDir := "src/workflows/lib"
  roots := #[`«rust-lex-rules.types», `«rust-lex-rules.def», `«rust-lex-rules.spec», `«rust-lex-rules.proof», `«rust-lex-rules.test.def»]

-- src/backends/verus/rust-text-rules.ts and its tests
lean_lib RustTextRules where
  srcDir := "src/backends/verus"
  roots := #[`«rust-text-rules.types», `«rust-text-rules.def», `«rust-text-rules.spec», `«rust-text-rules.proof», `«rust-text-rules.test.def»]

-- src/backends/verus/scaffold-rules.ts and its tests
lean_lib ScaffoldRules where
  srcDir := "src/backends/verus"
  roots := #[`«scaffold-rules.types», `«scaffold-rules.def», `«scaffold-rules.spec», `«scaffold-rules.proof», `«scaffold-rules.test.def»]

-- src/plans/scenario-rules.ts and its tests
lean_lib ScenarioRules where
  srcDir := "src/plans"
  roots := #[`«scenario-rules.types», `«scenario-rules.def», `«scenario-rules.spec», `«scenario-rules.proof», `«scenario-rules.test.def»]

-- src/workflows/lib/score-rules.ts and its tests
lean_lib ScoreRules where
  srcDir := "src/workflows/lib"
  roots := #[`«score-rules.types», `«score-rules.def», `«score-rules.proof», `«score-rules.test.types», `«score-rules.test.def», `«score-rules.test.proof»]

-- src/secret-rules.ts and its tests
lean_lib SecretRules where
  srcDir := "src"
  roots := #[`«secret-rules.types», `«secret-rules.def», `«secret-rules.spec», `«secret-rules.proof», `«secret-rules.test.types», `«secret-rules.test.def», `«secret-rules.test.proof»]

-- src/session-rules.ts and its tests
lean_lib SessionRules where
  srcDir := "src"
  roots := #[`«session-rules.types», `«session-rules.def», `«session-rules.proof», `«session-rules.test.types», `«session-rules.test.def», `«session-rules.test.proof»]

-- src/shell-line-rules.ts and its tests
lean_lib ShellLineRules where
  srcDir := "src"
  roots := #[`«shell-line-rules.types», `«shell-line-rules.def», `«shell-line-rules.spec», `«shell-line-rules.proof», `«shell-line-rules.test.def»]

-- src/shell-words.ts and its tests
lean_lib ShellWords where
  srcDir := "src"
  roots := #[`«shell-words.types», `«shell-words.def», `«shell-words.spec», `«shell-words.proof», `«shell-words.test.def»]

-- src/backends/trust-kit/site-rules.ts and its tests
lean_lib SiteRules where
  srcDir := "src/backends/trust-kit"
  roots := #[`«site-rules.types», `«site-rules.def», `«site-rules.spec», `«site-rules.proof», `«site-rules.test.types», `«site-rules.test.def», `«site-rules.test.proof»]

-- src/backends/source-rules.ts and its tests
lean_lib SourceRules where
  srcDir := "src/backends"
  roots := #[`«source-rules.types», `«source-rules.def», `«source-rules.proof», `«source-rules.test.types», `«source-rules.test.def»,
    `«source-rules.test.proof»]

-- src/backends/lemmascript/spot-file-rules.ts and its tests
lean_lib SpotFileRules where
  srcDir := "src/backends/lemmascript"
  roots := #[`«spot-file-rules.types», `«spot-file-rules.def», `«spot-file-rules.proof», `«spot-file-rules.test.def»]

-- src/progress/step-rules.ts and its tests
lean_lib StepRules where
  srcDir := "src/progress"
  roots := #[`«step-rules.types», `«step-rules.def», `«step-rules.proof», `«step-rules.test.def»]

-- src/plans/subsection-rules.ts and its tests
lean_lib SubsectionRules where
  srcDir := "src/plans"
  roots := #[`«subsection-rules.types», `«subsection-rules.def», `«subsection-rules.spec», `«subsection-rules.proof», `«subsection-rules.test.def»]

-- src/backends/tla/tla-backend-rules.ts and its tests
lean_lib TlaBackendRules where
  srcDir := "src/backends/tla"
  roots := #[`«tla-backend-rules.types», `«tla-backend-rules.def», `«tla-backend-rules.spec», `«tla-backend-rules.proof», `«tla-backend-rules.test.def»]

-- src/backends/tla/tlc-config-rules.ts and its tests
lean_lib TlcConfigRules where
  srcDir := "src/backends/tla"
  roots := #[`«tlc-config-rules.types», `«tlc-config-rules.def», `«tlc-config-rules.spec», `«tlc-config-rules.proof»,
    `«tlc-config-rules.test.types», `«tlc-config-rules.test.def», `«tlc-config-rules.test.proof»]

-- src/backends/tla/tlc-outcome-rules.ts and its tests
lean_lib TlcOutcomeRules where
  srcDir := "src/backends/tla"
  roots := #[`«tlc-outcome-rules.types», `«tlc-outcome-rules.def», `«tlc-outcome-rules.proof», `«tlc-outcome-rules.test.types»,
    `«tlc-outcome-rules.test.def», `«tlc-outcome-rules.test.proof»]

-- src/tool-manifest-rules.ts and its tests
lean_lib ToolManifestRules where
  srcDir := "src"
  roots := #[`«tool-manifest-rules.types», `«tool-manifest-rules.def», `«tool-manifest-rules.proof», `«tool-manifest-rules.test.types», `«tool-manifest-rules.test.spec», `«tool-manifest-rules.test.def», `«tool-manifest-rules.test.proof»]

-- src/backends/tool-mark.ts and its tests
lean_lib ToolMark where
  srcDir := "src/backends"
  roots := #[`«tool-mark.types», `«tool-mark.def», `«tool-mark.spec», `«tool-mark.proof», `«tool-mark.test.types», `«tool-mark.test.def», `«tool-mark.test.proof»]

-- src/backends/lean-kit/toolchain-rules.ts and its tests
lean_lib ToolchainRules where
  srcDir := "src/backends/lean-kit"
  roots := #[`«toolchain-rules.types», `«toolchain-rules.def», `«toolchain-rules.spec», `«toolchain-rules.proof», `«toolchain-rules.test.types», `«toolchain-rules.test.spec», `«toolchain-rules.test.def», `«toolchain-rules.test.proof»]

-- src/tree-digest-rules.ts and its tests
lean_lib TreeDigestRules where
  srcDir := "src"
  roots := #[`«tree-digest-rules.types», `«tree-digest-rules.def», `«tree-digest-rules.spec», `«tree-digest-rules.proof», `«tree-digest-rules.test.def»]

-- src/backends/verus/trust-list-rules.ts and its tests
lean_lib TrustListRules where
  srcDir := "src/backends/verus"
  roots := #[`«trust-list-rules.types», `«trust-list-rules.def», `«trust-list-rules.proof», `«trust-list-rules.test.def»]

-- src/backends/trust-kit/trust-mask-rules.ts and its tests
lean_lib TrustMaskRules where
  srcDir := "src/backends/trust-kit"
  roots := #[`«trust-mask-rules.types», `«trust-mask-rules.def», `«trust-mask-rules.spec», `«trust-mask-rules.proof», `«trust-mask-rules.test.def»]

-- src/backends/lemmascript/ts-marker-rules.ts and its tests
lean_lib TsMarkerRules where
  srcDir := "src/backends/lemmascript"
  roots := #[`«ts-marker-rules.types», `«ts-marker-rules.def», `«ts-marker-rules.spec», `«ts-marker-rules.proof», `«ts-marker-rules.test.def»]

-- src/backends/unit-rules.ts and its tests
lean_lib UnitRules where
  srcDir := "src/backends"
  roots := #[`«unit-rules.types», `«unit-rules.def», `«unit-rules.spec», `«unit-rules.proof», `«unit-rules.test.def»]

-- src/unpack-rules.ts and its tests
lean_lib UnpackRules where
  srcDir := "src"
  roots := #[`«unpack-rules.types», `«unpack-rules.def», `«unpack-rules.spec», `«unpack-rules.proof», `«unpack-rules.test.def»]

-- src/backends/unzip-rules.ts and its tests
lean_lib UnzipRules where
  srcDir := "src/backends"
  roots := #[`«unzip-rules.types», `«unzip-rules.def», `«unzip-rules.proof», `«unzip-rules.test.types», `«unzip-rules.test.def», `«unzip-rules.test.proof»]

lean_lib UpdateRules where
  srcDir := "src"
  roots := #[`«update-rules.types», `«update-rules.def», `«update-rules.proof», `«update-rules.test.types», `«update-rules.test.def», `«update-rules.test.proof»]

-- src/backends/verifier-access-rules.ts and its tests
lean_lib VerifierAccessRules where
  srcDir := "src/backends"
  roots := #[`«verifier-access-rules.types», `«verifier-access-rules.def», `«verifier-access-rules.proof»,
    `«verifier-access-rules.test.types», `«verifier-access-rules.test.def», `«verifier-access-rules.test.proof»]

-- src/backends/verifier-selection-rules.ts and its tests
lean_lib VerifierSelectionRules where
  srcDir := "src/backends"
  roots := #[`«verifier-selection-rules.types», `«verifier-selection-rules.def», `«verifier-selection-rules.proof»,
    `«verifier-selection-rules.test.types», `«verifier-selection-rules.test.def», `«verifier-selection-rules.test.proof»]

-- src/backends/verus/backend-rules.ts and its tests
lean_lib VerusBackendRules where
  srcDir := "src/backends/verus"
  roots := #[`«backend-rules.types», `«backend-rules.def», `«backend-rules.spec», `«backend-rules.proof», `«backend-rules.test.def»]

-- src/backends/verus/verus-result-rules.ts and its tests
lean_lib VerusResultRules where
  srcDir := "src/backends/verus"
  roots := #[`«verus-result-rules.types», `«verus-result-rules.def», `«verus-result-rules.proof», `«verus-result-rules.test.def»]

-- src/backends/verus/toolset-rules.ts and its tests
lean_lib VerusToolsetRules where
  srcDir := "src/backends/verus"
  roots := #[`«toolset-rules.types», `«toolset-rules.def», `«toolset-rules.spec», `«toolset-rules.proof», `«toolset-rules.test.def»]

-- src/backends/verus/vir-rules.ts and its tests
lean_lib VirRules where
  srcDir := "src/backends/verus"
  roots := #[`«vir-rules.types», `«vir-rules.def», `«vir-rules.spec», `«vir-rules.proof», `«vir-rules.test.def»]

-- src/progress/watch-rules.ts and its tests
lean_lib WatchRules where
  srcDir := "src/progress"
  roots := #[`«watch-rules.types», `«watch-rules.def», `«watch-rules.proof», `«watch-rules.test.types», `«watch-rules.test.def», `«watch-rules.test.proof»]

-- src/zip-read-rules.ts and its tests
lean_lib ZipReadRules where
  srcDir := "src"
  roots := #[`«zip-read-rules.types», `«zip-read-rules.def», `«zip-read-rules.spec», `«zip-read-rules.proof», `«zip-read-rules.test.def»]

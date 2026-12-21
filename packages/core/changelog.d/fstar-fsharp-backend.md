### Added

- `fstar-fsharp` proves F# code. Each F# unit is an F\* rewrite beside its F#, which the pinned F\* proves and Custard's F# backend extracts into a `<Module>/fsharp/` project the F# code references. `pdd-kit tool fstar-fsharp trust` and the committed trust gate verify every module, refuse escape hatches, check refuted SPOTs, and require the committed F# to be a fresh extraction. The backend installs the F\* that Pulse for C pins and the .NET SDK that Pulse for C# pins, on Linux with glibc and on macOS.
- F# is a language of its own, `fsharp`, with its own divergence probes. It used to share OCaml's.

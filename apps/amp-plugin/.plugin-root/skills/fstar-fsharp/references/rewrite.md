# One F# unit, rewritten in F*

Part of the [fstar-fsharp](../SKILL.md) skill. The unit is `Shipping`, whose original F# is
`src/Shipping.fs`. Every file below is in the repository; `fsharp/` is written by the `extract` command.

```text
src/Shipping.fs                       the original F#, kept as the crosscheck's reference
src/Checkout.fsproj                   references Shipping/fsharp/Shipping.fsproj
src/Shipping/Shipping.fst             the rewrite's root module: what Custard extracts
src/Shipping/Shipping.Spots.fst       SPOT lemmas on concrete inputs
src/Shipping/refute/WrongFee.fst      a refuted twin: the same call, a wrong answer
src/Shipping/fsharp/Shipping.fsproj   extracted: never edit
src/Shipping/fsharp/FStarCustard.fs   extracted: Custard's support library
src/Shipping/fsharp/Shipping.fs       extracted: module Shipping
src/Shipping/crosscheck/manifest.json run_original and run_rewrite on the same inputs
```

`src/Shipping/Shipping.fst`:

```fstar
module Shipping
module U32 = FStar.UInt32

type order = { subtotal: U32.t; discount: U32.t }

let threshold : U32.t = 5000ul

// Orders of $50.00 or more ship free; all others pay $5.00.
let fee (amount: U32.t)
  : r:U32.t{(U32.v amount >= 5000 ==> U32.v r == 0) /\ (U32.v amount < 5000 ==> U32.v r == 500)} =
  if U32.gte amount threshold then 0ul else 500ul

let net_total (o: order{U32.v o.discount <= U32.v o.subtotal}) : U32.t =
  U32.sub o.subtotal o.discount
```

`src/Shipping/Shipping.Spots.fst`:

```fstar
module Shipping.Spots
open Shipping

let spot_fee_at_threshold () : Lemma (fee 5000ul == 0ul) = ()
let spot_fee_below_threshold () : Lemma (fee 4999ul == 500ul) = ()
```

`src/Shipping/refute/WrongFee.fst`:

```fstar
module WrongFee
open Shipping

let spot () : Lemma (fee 5000ul == 500ul) = ()
```

Custard extracts `fee` as `Shipping.fee : uint32 -> uint32` and `order` as an F# record, so the F#
code calls `Shipping.fee order.Subtotal` where it called its own function. The refinements are erased:
F# callers must meet `net_total`'s precondition themselves, which the plan states and the crosscheck
probes. An `assume val` stands for code the rewrite can't prove, and needs its own `// TRUSTED: <why>` above
it or above its attribute. The extracted project builds alone, so its `custard_extern` must name F# that
needs nothing but .NET itself; pass the project's own functions in as arguments instead:

```fstar
// TRUSTED: .NET's clock, never negative after 1970; tested in ClockTests.fs
[@@custard_extern "(fun () -> uint64 (System.DateTimeOffset.UtcNow.ToUnixTimeSeconds ()))"]
assume val now_seconds : unit -> FStar.UInt64.t
```

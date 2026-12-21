# What each part of the plan holds

Part of the [create-plan-artifact](../SKILL.md) skill. Read the part you are writing; the skeleton is in
[template.md](template.md).

**Contents**

- [Headings, folds and tests carry the plan](#headings-folds-and-tests-carry-the-plan)
- [Summary](#summary)
- [Entrypoints](#entrypoints)
- [Invariants](#invariants)
- [Decisions and open questions](#decisions-and-open-questions)
- [Glossary](#glossary)
- [Links to code](#links-to-code)
- [Worked invariants](#worked-invariants)

## Headings, folds and tests carry the plan

Start the operation plan with `Status: draft` or, after the readiness checks, `Status: ready to prove`.
After the title and author table come `# Summary` (including `## Decisions`), `# Entrypoints` and `# Glossary`.
Beyond the Summary and one-sentence Description, the plan holds headings, folds, links to
lines, diagrams, `Still open:` lines and Gherkin. An
entrypoint's heading names the function a caller reaches, a fold's title states one invariant, its formal spec
states it exactly, Gherkin shows it on real values and says how it is checked, and the Glossary gives each
term's meaning. A fact goes into one of these, or a comment the formal source carries. Every entrypoint's and
invariant's fold is closed completely, so a reader scans titles and opens the one they check.

Keep diagrams inline. Store supporting screenshots and recordings with the research evidence. Every figure has one caption: a line right after the picture
that opens with its bold label, `**Caption:** <what it shows, in plain words, and the one thing to notice>`. The
picture stands in no fold of its own. The caption is one or two sentences with real values, and names
each color the figure uses. A Mermaid `title:` stays a short heading, and an image's `alt` stays the screen-reader
text; the caption is what everyone reads.

The plan shows only formal code. Put a [link to the source lines](#links-to-code) above each formal block.

- In the entrypoint's `Formal spec` fold, show its full signature and whole contract with every promise comment.
  Repeat both under `**Formal spec**` for each invariant it states, keeping only that invariant's own promise comment.
  Include the [helper and trusted contracts](#the-formal-spec) the invariant relies on.
- For a model, use the entrypoint's `Formal model` fold and each affected invariant's `**Formal model**` group.

Keep implementation and proof bodies out of the plan. Gherkin scenarios and Mermaid diagrams describe behavior.
Put check commands and their results in the hand-off, not in the plan. `pdd-kit tool plan check plans/<key>.md`
refuses a description or code outside its place.

A plan calls a SPOT, a concrete example the checker proves from the spec alone, a test: the Gherkin tag
`@test`, the fold's `**Tests**` label and the Glossary say test, and the Glossary's Test entry lists SPOT
under `_Avoid_`.

## Summary

Two bullets, in this order, so anyone on the team finds each answer in the same place:

- **What it does:** one line on what the code does for its callers, in the team's words (a refund, an upload).
- **Entrypoints:** one nested bullet: the name exactly as its `##` heading writes it after the number, in code
  spans, then a colon and its Description, word for word.

```markdown
- **What it does:** gives a customer money back on a card charge.
- **Entrypoints:**
  - `POST /refunds` → `issue_refund`: The support page refunds part of a charge.
```

After the bullets, [link the local index, counterpart, proof strategy and shared material](layout.md#connect-every-level).
Then [show the system](../../pdd-voice/SKILL.md#show-the-system) along this operation's path, with an
inline diagram and `**Caption:**`. Don't add a third bullet or a new section. Link the wider map when
several operations share it. This overview doesn't replace the diagram for each invariant.

State the scope, what the caller must supply, what the operation returns or changes and what it leaves alone,
including failures and security boundaries. Use the team's words ("the worker keeps the job for 30 seconds" rather
than "the worker holds a lease"). Name what isn't covered. Each invariant's fold shows its own formal spec or model
and tests with status tags. The Glossary's Trusted Computing Base lists the assumptions. End the Summary with
[decisions and open questions](#decisions-and-open-questions).

Content a member added, such as a diagram, stays where they put it, anywhere in the plan. A member's own paragraph
opens with the bold label `**Note:**`; the plan never writes such a paragraph itself, so the
label marks a member's words and `pdd-kit tool plan check` accepts it wherever it stands, between a heading and its
Description or before an invariant's diagram included. A paragraph a member wrote without the label keeps its words:
add the label, and leave the text as they wrote it.

## Entrypoints

`# Entrypoints` has exactly one heading for the real entrypoint as its caller sees it (a route, a command,
an exported function, a screen's component), linked to its code at a commit (see [Links to code](#links-to-code)):
``## 1. `<route or command>` → [`<function>`](<permalink>)``. The heading names the function the caller reaches,
and each formal spec for a proof opens with that function's contract. For a protocol involving several operations,
state each one's own guarantee, cross-link the participants and [share the model reasoning](layout.md#write-the-pair).

The heading is about the entrypoint itself. Its invariants specify the function the caller reaches: the spec
is that function's contract, and the proof covers its own body, whatever kind of function it is (a handler, a
command, a screen's component). Whether the backend takes a construct the entrypoint uses is checked against
the installed tool (see [Trusted Computing Base](#trusted-computing-base)). A helper it calls may have invariants
of its own, and the entrypoint's still specify the entrypoint. Each call the entrypoint makes outside
verification (the database, the network, the framework, the browser) is a trusted piece with its own
contract. A reader can then trust the whole path a caller takes.

Right under the heading comes its Description, one bullet and one sentence ending with a period: what the entrypoint
does for its caller, in their words. The Summary's entry for the entrypoint repeats it word for word, so the two never
drift apart:

```markdown
## 1. `/` → [`Home`](https://github.com/<owner>/<repo>/blob/<commit>/src/pages/home.rs#L40-L80)

- **Description:** The home page, with its category, search and page controls.
```

Then come its subsections, in this order, as they apply:

- `### Formal Spec` holds the entrypoint's own fold, titled `Formal spec`, the label its invariants' folds give
  the same group. Link the entrypoint's lines, then show its full signature and whole contract.
  Each promise comment repeats the sentence of the invariant it states.
  An entrypoint whose own contract the proofs assume gets this fold too.
- `### Formal Model` holds the fold `Formal model`, for an entrypoint checked through a TLA+ model: the
  model's statement of each invariant, its comment that invariant's sentence.
- `### Invariants` holds the invariants' folds, one each, so a reader scans an entrypoint's promises as a list of
  closed folds and opens the one they check. An invariant that a callee's contract states, such as a trusted
  piece's, quotes it in its own fold.

Keep existing limits, such as an older plan's "Not promised" line, in scope and in the hand-off. A gap a caller
would notice stays visible even when only an empirical test checks it.

## Invariants

One fold per promise under its entrypoint's `### Invariants`, in the order the code checks them. The fold is a
closed `<details>` with the invariant in its `<summary>`, which shows its title alone until a reader opens it. A fold holds
no other fold but its tests' disclosures, so its parts are labelled inside it:

1. **Title**: the invariant as one plain sentence in the engineer's terms, at most 200 characters, such as
   "Refunds close 30 days after capture", in place of a theorem name, a fragment or a link. It carries what a
   summary would: the behavior a caller sees, with its condition. A fold's title shows as typed, so it holds
   plain text: code names without backticks, no emphasis, no links.
2. **Its diagram**, first, with its caption: any diagram that shows the invariant best (see
   [An invariant's diagram](#an-invariants-diagram)). A diagram or a picture a user adds or asks for is welcome too.
3. **`**Formal spec**`** for a check in place and **`**Formal model**`** for a check through a model, as they
   apply, each a bold label, never a fold (the folds titled so are the entrypoint's own), then links to lines and
   the code they link. Every invariant with a formal group
   shows its own, even when the invariant above it shows the same contract or model: repeat it.
   When repeating the entrypoint's contract, keep all clauses and only this invariant's promise comment
   (see [The invariants' own words](#the-invariants-own-words)).
4. **`**Tests**`**, last: one disclosure per test, `<details><summary>Scenario: <its name></summary>`, closed until a
   reader opens it. Each holds one `Scenario:` in Gherkin, named in plain words, with real values, the result that is
   forced, and what changes or stays the same; a computer use test's disclosure holds its captioned storyboard after it. The summary is `Scenario: `
   and the scenario's name, word for word. Each scenario's tags carry its evidence, one kind and one status of that
   kind, as the table below says; the fold holds no count of its tests.

An invariant that tests running the code check, unit, integration or computer use, still has a formal spec or
model in most plans: the contract the proofs assume rather than prove, such as a Verus `external_body` function,
a LemmaScript extern, a trusted PAL or pulse-csharp contract, a TLA+ assumption, or a trusted piece's
contract. Its fold has the same parts in the same order, its formal group quoting that contract with this
invariant's comment alone, and its tests' tags say what runs the code.
Look for that contract before you conclude there is none: search the formal source for the invariant's sentence
and for the contracts of the functions its tests run. Add missing annotations when writing the spec.
For approved contracts or a documentation-only request, report missing annotations instead of editing the source.

`pdd-kit tool plan check` looks for the invariant's sentence in contract and model comments in the repository.
If it finds the sentence, it refuses a fold with no formal group. If the entrypoint's contract has no invariant
comments, it asks whether that contract states the invariant. Only a rule with no contract or model anywhere
holds its diagram and tests alone.

An open question about the invariant is one `Still open:` line in its fold, as
[Decisions and open questions](#decisions-and-open-questions) says.

An invariant holds these parts alone, in this order: a source link goes in its formal group, an explanation in
its title, a Gherkin line or the Glossary, and what a proof rests on in the Glossary's Trusted Computing Base.

Each scenario's tags say how it is checked:

| Tags | What checks it | Its group |
| --- | --- | --- |
| `@test @proved`, or `@test @planned` until it is | the checker, against a formal spec on the code (Verus, LemmaScript, Gobra, PAL, F*); a test proven from the spec alone is `@proved` even while the entrypoint's body is a stub still to be proven | **Formal spec** |
| `@test @checked`, or `@test @planned` until it is | the TLA+ model checker, against a model of the code | **Formal model** |
| `@test @refuted` | a test that states a wrong result, which the proof must show can't happen; the checker refuses it, as the spec requires | the group of its check |
| `@unit`, `@integration`, `@property` or `@differential`, with `@planned`, `@passed` or `@failed` | running the real code | the contract the proofs assume, when there is one |
| `@agent-browser`, `@agent-desktop` or `@herdr`, with a status | driving a browser, an app or a terminal | the contract the proofs assume, when there is one, and a storyboard |

### Every test is a scenario

Across the unit's operation plans, cover all its tests. Use concrete Gherkin for each invariant. For security
guarantees include adversarial cases, with the expected refusal and unchanged state where applicable. Each SPOT
and refuted claim in the unit's tests files is a scenario under the invariant it checks. A client proof may appear the same way. A
`@test` scenario carries its test's own name as one more tag, as the code declares it: `@test @proved
@spot_over_refund_refused`. An empirical scenario may carry its test's name the same way, and a test that checks
several invariants has a scenario under each, with the same name. A SPOT of a TLA+ model is `@checked`,
and a property the model checker checked with no SPOT of its own is its own test: `@test @checked
@PaidOrReleasedOnce`. A `@planned` one names the test still to be written. A formal group the proofs check has a
`@test` scenario; one with none quotes the contract the proofs assume, which the tests that run the code check.
`pdd-kit tool plan check` finds each named test in the plan's repository, and names every test of
the files they sit in, or the formal groups link, that has no scenario.

A `@test` scenario is a SPOT, a concrete example the checker proves from the spec alone, so the scenarios show
the reader that the spec pins down the answers callers rely on; each line says only what the test asserts.
`@proved` and `@checked` hold once that check ran and passed. When no test pins this promise yet, its
scenarios are the ones still to be proven, tagged `@planned`: a visible gap, and the invariant stays.

A `@refuted` scenario is a test that states a wrong result, which the proof must show can't happen: its When states the wrong claim, and its Then
"Verus refuses the claim that a refund of 41 with 40 left succeeds". Its formal group shows the contract that
refuses it; the refuted claim itself stays a scenario.

An invariant outside what a checker can reach (a screen refresh, a timing bound, a third-party service), or
one the formal text admits a violation of, still gets its fold, and its empirical tests say how it is
checked; a passing test is evidence, and proof comes from a checker. Every Then is a concrete result the test
asserts ("the result is not stored"). When the spec holds only part of a promise, its invariant keeps its
formal spec, and its title says which part; a second invariant's empirical test checks the rest.

**Coverage.** Every promise the engineer gave appears: an invariant checked formally, an invariant tested, or
a trusted piece. One left out is reported in the hand-off with its reason. An unmet promise stays in the plan
as a visible gap.

### An invariant's diagram

Every invariant's fold opens with its diagram: a picture of the rule, with its caption, before `**Formal spec**`.
A reader sees what the rule does before reading how it is checked. Pick the kind that shows this invariant best;
a computer use test's storyboard, in its disclosure, is a picture of the test, not of the invariant.

Some diagrams that often fit, as starting points rather than a closed list:

| The rule is about | A diagram that often fits |
| --- | --- |
| a state, and the moves allowed between states | `stateDiagram-v2`, with the forbidden move shown as refused |
| an exchange between a caller and a service, an API or a protocol | `sequenceDiagram`, with the real request and reply |
| a decision ("only when", "refused unless") | `flowchart`, with the condition in a diamond and only the outcomes this rule states |
| data moving between components, or who owns what | `flowchart LR`, components as boxes and the data on the arrows |
| the calls one entrypoint makes, in order | a call tree, `flowchart TD` |
| a screen's structure | a component tree, `flowchart TD`, with the state that matters |
| a before and after, of a value or a layout | two subgraphs, "Before" and "After", with real values |

Any other diagram is welcome when it shows the invariant better: a timeline, a class or entity-relationship diagram,
a Gantt chart for timing, a quadrant, a grid of cases, a picture or a screenshot.
Whatever its kind:

- **One point.** It shows this invariant's rule, on one concrete scenario with the real values of its tests.
- **Small.** About 12 nodes at most; merge what behaves alike and keep apart the outcomes a caller can tell apart.
- **In the reader's words.** Name each state, box and arrow by what the caller sees or does ("Refused: 403", "the
  member submits"), in place of a variable or a function name; a guard reads `[the token is valid]`.
- **Captioned.** The caption says the one thing to notice and names each color: `**Caption:** One admin request,
  left to right. Green: proven with Verus. Amber: code the proofs assume works.`
- **No new claim.** It restates the invariant; a step or an outcome the invariant doesn't state stays out.
- **Drawn from the model when there is one.** States and moves come from a checked model, a forbidden state marked.

Data on its way, and the calls one entrypoint makes:

```mermaid
flowchart LR
    Page["support page"] -- "refund 40 on charge c-1" --> Refunds["issue_refund"] -- "row (c-1, 40)" --> Ledger[("refunds")]
```

**Caption:** A refund of 40 on charge c-1 reaches the ledger as one row, (c-1, 40).

```mermaid
flowchart TD
    claim["claim_job at now = 100"] --> pick["picks job 3, the oldest ready"] --> lease["leases job 3 until 130"]
```

**Caption:** `claim_job` picks the oldest ready job, then leases it for 30 seconds.

The worked invariants below show the other kinds: a decision, an exchange, a before and after, a state machine and a
screen's parts.

### The formal spec

Put `**Formal spec**` on a line of its own inside the invariant's fold. Under the label come links to lines
alone, each followed by the code it links, in a fence of the backend's own language, in this order:

1. **The entrypoint itself**: a link to its lines, then its full signature and its whole annotated
   contract, with every line shown as written, save the other invariants' comments (see
   [The invariants' own words](#the-invariants-own-words)). The signature is the whole declaration as the code has it: the
   attributes and modifiers that change what a caller gets (`#[...]`, `pub`, `async`, `export`), the
   name, every parameter with its type, and the return type. Every requires and ensures follows, with the
   comments the source carries. It is the contract on the function the caller reaches, the one the
   entrypoint's heading names, rather than on a stand-in such as a step function the entrypoint calls:

   ```rust
   pub async fn renew_loan(State(db): State<Db>, member: Member, Json(body): Json<RenewRequest>) -> Result<(StatusCode, Json<Loan>), ApiError>
       ensures
           // A loan that isn't overdue is due 14 days later; any other is refused unchanged.
           renew_post(old(db).loan(body.id), db.loan(body.id), r),
   ```

   In TypeScript that is `export async function …(…): Promise<…>` with its annotations; in Go, the
   annotations and full `func` signature, including a method's receiver; in C or C#, the full prototype
   or method declaration with its contract. For a shared invariant, start with this operation's
   own contract. An entrypoint the checker trusts rather than proves (Verus's `external_body` with
   its `// TRUSTED:` reason) shows its contract all the same, and tests that run the code check its invariants,
   which carry no `@test` scenario. A stub still to be proven carries no such reason. An entrypoint with no contract
   yet shows its proposed signature marked `// proposed`.
2. **A helper's contract**, when the entrypoint's contract or a test of this invariant relies on it, such as
   the `ensures` that ties a validation helper to the spec, or a trusted piece's contract that states this
   invariant; the group still opens with the entrypoint's. When only a callee's contract states an invariant that
   tests running the code check, as a trusted gateway's `external_body` contract under a proven entrypoint does,
   the group quotes that contract alone.
3. **The spec functions and lemmas** this promise uses, each linked to its lines: the definitions and proof
   functions the contracts rely on.

The tests stay in the Gherkin under `**Tests**`, after the formal groups: a function named `spot_…` or `refuted_…`, or marked `pdd_spot`
or `pdd_refute`, is a test, even when it is a `proof fn` or a `theorem`, so it is a scenario.

Copy exactly:
- keep the names, every binder and hypothesis, and the comments the source carries above them, since each
  hypothesis narrows the promise; leave out a comment that only cites an id, a review round or another
  document (`t14`, `Round 5`, "see the summary"), which the reader can't follow, and cut such a citation
  (`§2.1.1`) from a comment that says more;
- in a spec function or a lemma, and only there, show the clauses this promise is about and put `...` on its
  own line for the rest; the entrypoint's contract stays whole;
- show statements, and leave the proofs in the code; a definition's body is part of the spec, so keep it;
- keep each hypothesis, quantifier and implication whole when you shorten;
- one item per block;
- a definition sits in one fold, and its Glossary entry gives its meaning.

The entrypoints' and invariants' folds, the tests' disclosures and the Glossary are the plan's only folds: shorten or split any other long
block instead.
A formal group holds code alone: a proof still to write shows as `@planned` on its tests.

### The invariants' own words

A formal spec reads in the plan's own words, so the reader sees which clause states the invariant they opened. In
the source, the comment above each clause that promises (Verus's `ensures` and `returns`, LemmaScript's `//@ ensures`
and `//@ contract`, Gobra's `ensures` and `preserves`, PAL's `_ensures`, pal-csharp's `[Ensures]`) is the
sentence of the invariant that clause states, its fold's title, word for word. The entrypoint's own fold
shows the contract as the source has it, so its comments list the entrypoint's invariants. The first of the
[worked invariants](#worked-invariants) shows both views.

- **Each invariant's fold** shows the same lines with its own sentence alone: the comments of the other invariants
  come out, and their clauses stay, so the reader sees the clause that states the invariant they opened in the
  whole contract.
- **One invariant over several clauses**: its sentence goes above the first of them, and the clauses under it
  until the next comment belong to it.
- **One clause for several invariants**: each sentence on its own lines, stacked above the clause.
- **A helper's or a lemma's clause** in an invariant's fold keeps that invariant's sentence alone, as the
  entrypoint's does; its other promise comments come out of the fold. A helper several plans share may carry words of
  its own in the source, since it serves each plan's invariants. A clause of the entrypoint's that states no
  invariant by itself carries no promise comment.
- **A fact the build needs that promises nothing**, such as a clause the checker reads only when the result is
  named, opens with `Note:` (`// Note: Verus reads this ensures only when the result is named.`). A note ends at its
  line unless the next line goes on with its sentence in lower case.
- **A `requires` comment** says in plain words what callers must make true, and a doc comment what the function
  is for; neither is a promise.
- **A model** carries the invariant's sentence as the comment above the definition or theorem that states it.

The comments live in the formal source, so they are written with the spec, from the plan's sentences, and change
in the same edit as the sentence. `pdd-kit tool plan check` refuses an entrypoint's fold whose promise comments
aren't exactly its invariants' sentences, an invariant's fold that shows another comment or lacks its own, and one
whose code isn't the entrypoint's fold's code with the other comments taken out, naming both texts.

### The formal model

An invariant checked through a TLA+ model of its code, rather than in place, has the label `**Formal
model**` in its fold (`**Formal models**` when it shows several models, each from its own file). Such a model is
written by hand, in `<owner>/<Module>.model/`. The group holds the model's whole statement of the invariant, and of
the unit it models: a link to its lines, then its code, every line shown.
A plan whose units are all checked in place, where the backend checks the shipped code itself, has
no formal model. A Pulse rewrite extracted to C is no model either: the shipped C is generated from the proven
Pulse. Its invariant has a formal spec, and its extraction tool is a trusted piece.

A model's fidelity to the code is a trusted piece. Its entry in the Trusted Computing Base names the backend,
how the model was produced and every idealization, and links the model. The evidence that the model matches
the code comes from replaying real implementation traces. Put the empirical scenario under the operation and
record results, counts, seeds, mismatches and limitations in research. Use `@differential @passed` only after a
passing replay. A passing model check alone does not establish fidelity.

List every idealization, each a place the proof doesn't reach, such as a `number` modelled as an unbounded
integer, a fixed-width integer that can't overflow, time as whole ticks, or an exception as an error value.

### Computer use tests

A computer use test drives the running app: a browser driver (agent-browser) for web and Electron apps,
a desktop driver (agent-desktop) for native apps and OS dialogs, the platform's tools for mobile, or a
terminal driver (herdr or tmux) for CLIs. Its Gherkin carries the tool and its status (`@agent-browser @planned`).
Its storyboard follows: a Mermaid `sequenceDiagram` or `flowchart LR` of its steps until it has run, then
its screenshots from the latest run, each with alt text and a caption saying what the screen shows, or its screen
recording. A storyboard shows saved data, output or visible state, so the reader sees what the test saw.

## Decisions and open questions

Use `## Decisions` at the end of the operation's Summary. Keep the decision in the plan and its supporting
reasoning in research. Record the intent review here too. Never copy a private transcript into documentation.

- **A settled decision** changes the invariant's title to state the chosen behavior. Keep the question, options,
  answer and any chat link together in one top-level bullet. For example:
  `- **Refund deadline.** End of day or exact time? **Answer:** Exact time.`
- **An open question** records the options and assumption instead of `**Answer:**`. In the affected fold write
  "Still open: <question>. Until someone answers, the plan assumes <answer>." If the person explicitly requests
  proof under that assumption, record the request separately. It doesn't answer the question or replace the
  [readiness checks](../../pdd-plan/SKILL.md#6-write-the-plan).
- **Calls you made yourself** (a design choice no caller sees, a bound to check, which piece the proofs
  trust) are written as the behavior they chose. Report each in the hand-off with its reason and, when you
  know one well, a long-maintained project that handles the same case the same way, so the engineer can
  override it. Name a project, a practice and a link only when you know it or checked it here. Which backend
  checks a unit is such a call: decided, and reported in the hand-off.
- **Edits people made** to the plan win: their text stands as they left it, deletions included.

## Glossary

Use one closed fold under `# Glossary`: `<details>` with `<summary>Glossary</summary>`. When shared, put this
heading and fold at the nearest common owner. On each dependent plan put one relative link per line under
`# Glossary`, for example `[Glossary](../glossary.md)`, in place of the fold. The glossary follows the
GLOSSARY-FORMAT of Matt Pocock's skills, the vocabulary the people and the agents reading the plan share, in
this order:

1. The line "Shared vocabulary for humans and agents."
2. `##` clusters of terms, such as `## Screen` and `## Checking`, which defines **Invariant**, **Test**,
   **Formal spec** and **Formal model** in the template's words. Each term is `**Term**:` alone on its
   line, with the colon ending the line and one term to an entry (`r is Ok` and `r is Err` are two entries);
   an abbreviation or a code name goes inside the bold, as in `**RPE (Rate of Perceived Exertion)**:`. Then
   one or two sentences on what it IS, rather than what it does or how it is built, using the Glossary's
   other terms in **bold**, with a sample value. A last line, `_Avoid_:`, lists the aliases the plan sets
   aside: pick one word for each concept and use it everywhere.
3. `## Relationships`: a list of counted relations between terms, such as "A **visit** issues many
   **tickets**".
4. `## Flagged ambiguities`: a list of the words used loosely, each with how this plan settled it.
5. `## Trusted Computing Base`, described below.

One entry per term the plan uses that a teammate may not know: the domain's terms, the code names the
promises rest on, every spec function, predicate and spec type a formal spec's contract names (the entrypoint's, and a
helper's), and every term of art
(test and TCB whenever the plan uses them, and any other such as invariant, model checking, differential
test). General programming terms need no entry. `pdd-kit tool plan check plans/<key>.md` refuses a spec function
an entrypoint contract in a formal spec calls without an entry. Revise an entry in place as understanding
changes.

A formal term links a reference page or the heading that shows it. Put comparisons to other projects and
citations to papers in the [research](layout.md#write-the-pair) that uses them. Link there from the relevant term.

### Trusted Computing Base

Every proof also rests on the verifier's own tools (the checker, its solver, its standard library, the compiler):
the plan takes them as given, and the tests catch a fault in them only as a wrong result on an input a test runs.
They are a fact the hand-off names, outside the Glossary and the questions. A behavior of the verifier the build
must know, such as an `ensures` it reads only when the result is named, goes in a comment the formal source
carries beside the contract it concerns.

Each application trusted piece (a body the checker can't see, foreign code, a translator, a model's fidelity
to the code, for which a trace replay gives evidence, a dependency's behavior) gets one entry:
`**<piece>** *(assumed)*:` alone on its line, then the assumption in plain words, ending with `→` and the
link to its trusted contract in the code. A piece with no contract, such as a clock or the browser's
rendering, links the code that relies on it. A piece another plan proves is still assumed here, and its entry
says which plan proves it. `*(confirmed)*` replaces `*(assumed)*` once the engineer
confirms it. Keep the `// TRUSTED: <why>` comment directly above the contract in the source. Quote the declaration
and **whole contract** in the relevant invariant's formal spec. Keep every hypothesis and the conclusion, but omit
the implementation body.

A contract records an assumption about the real code. State what the code does, not what a proof needs.
A conclusion stronger than the real code delivers lets proofs succeed on a false fact.
A hypothesis weaker than the real code needs lets proven callers pass inputs the code mishandles.

An empirical test covers each clause under the invariant that rests on it. A trusted conclusion gets a test
that the real code delivers it on inputs meeting the hypotheses; a trusted hypothesis gets a case just inside
its edge and one just outside, in the same block. A mock of the trusted piece checks neither. A clause no test covers stays visible as a gap.

The build's gate fails on an assumption without a `// TRUSTED:` comment, and on a TRUSTED comment that sits
on nothing. Nobody is asked to accept a piece: each is an assumed decision the engineer can override in a
comment or in chat. A piece the checker can't express a contract for, such as a body whose result no
invariant uses, has its declaration alone. A trusted piece is code or a tool the application relies on, so a
project axiom is proven or removed rather than trusted. A trusted piece is something the entrypoint calls;
the entrypoint itself, and the code around its call to a verified core, are what the proof covers.

Make a piece trusted because the installed tool refuses it, as a probe or its source shows. What a formal
language supports is checked against the installed tool: run it on a small probe, or read its source; never
docs, memory or a list. `pdd-kit tool <backend> source` checks out the tool's source at the installed version
and prints where its tests and refusals live. Report the error the tool gave on the construct itself, or the
source line or test that refuses it, in the hand-off. An error about a missing import or crate names the
probe's setup, and the construct still needs its own probe.

## Links to code

A plan quotes code at one commit, so each link to code names that commit: a permalink such as
`https://github.com/<owner>/<repo>/blob/<commit>/<path>#L<a>-L<b>`, with the full commit the quoted lines come
from. That holds for an entrypoint's heading, each link in a fold, and each trusted piece in the
Glossary. A repository-relative link names no commit: GitHub opens it at whatever ref the reader is on, so its lines
drift as soon as that branch moves, and code still on another branch isn't there at all. The text of a link names the file and its lines (`` [`refunds.rs:38-52`](…) ``).
When the code changes, the plan's links move to the new commit with the lines they quote. `pdd-kit tool plan
check` refuses a link to code that names no commit.

## Worked invariants

Invented, in three backends; a real plan copies its own code and spec and links real lines at its own commit.
The first three show an entrypoint, and the last one invariant's fold with a computer use test. The comment above
each promising clause is the invariant's own sentence.

A Verus contract, in place, the entrypoint's own fold under `### Formal Spec`:

````markdown
## 1. `POST /refunds` → [`issue_refund`](https://github.com/<owner>/<repo>/blob/<commit>/src/refunds.rs#L38-L60)

- **Description:** The support page refunds part of a charge.

### Formal Spec

<details>
<summary>Formal spec</summary>

[`refunds.rs:38-48`](https://github.com/<owner>/<repo>/blob/<commit>/src/refunds.rs#L38-L48)

```rust
pub fn issue_refund(charge: &mut Charge, amount: u64) -> (r: Result<RefundId, RefundError>)
    requires
        // The charge never shows more refunded than captured.
        old(charge).refunded <= old(charge).captured,
    ensures
        // A refund larger than what is left on the charge is refused, and the charge is unchanged
        amount > old(charge).captured - old(charge).refunded ==> r == Err(RefundError::OverRefund) && *charge == *old(charge),
        // A refund of at most what is left is added to what the charge shows refunded
        amount <= old(charge).captured - old(charge).refunded ==> r is Ok && charge.refunded == old(charge).refunded + amount,
```

</details>

### Invariants

<details>
<summary>A refund larger than what is left on the charge is refused, and the charge is unchanged</summary>

```mermaid
flowchart LR
    ask["refund of 41 on a charge of 100, 60 refunded"] --> left{"41 at most the 40 left?"}
    left -- no --> refused["Refused: OverRefund, still 60 refunded"]
```

**Caption:** A refund of 41 with 40 left fails the check and is refused, and the charge still shows 60 refunded.

**Formal spec**

[`refunds.rs:38-48`](https://github.com/<owner>/<repo>/blob/<commit>/src/refunds.rs#L38-L48)

```rust
pub fn issue_refund(charge: &mut Charge, amount: u64) -> (r: Result<RefundId, RefundError>)
    requires
        // The charge never shows more refunded than captured.
        old(charge).refunded <= old(charge).captured,
    ensures
        // A refund larger than what is left on the charge is refused, and the charge is unchanged
        amount > old(charge).captured - old(charge).refunded ==> r == Err(RefundError::OverRefund) && *charge == *old(charge),
        amount <= old(charge).captured - old(charge).refunded ==> r is Ok && charge.refunded == old(charge).refunded + amount,
```

**Tests**

<details>
<summary>Scenario: a refund of more than is left is refused and changes nothing</summary>

```gherkin
@test @proved @spot_over_refund_refused
Scenario: a refund of more than is left is refused and changes nothing
  Given a charge of 100 with 60 already refunded
  When  issue_refund asks for 41
  Then  it returns OverRefund
  And   the charge still shows 60 refunded
```

</details>

</details>

<details>
<summary>A refund of at most what is left is added to what the charge shows refunded</summary>

```mermaid
sequenceDiagram
    participant Page as Support page
    participant Refunds as issue_refund
    Page->>Refunds: refund 40 on a charge of 100, 60 refunded
    Refunds-->>Page: accepted, the charge shows 100 refunded
```

**Caption:** The support page asks for the 40 that is left, and the charge then shows all 100 refunded.

**Formal spec**

[`refunds.rs:38-48`](https://github.com/<owner>/<repo>/blob/<commit>/src/refunds.rs#L38-L48)

```rust
pub fn issue_refund(charge: &mut Charge, amount: u64) -> (r: Result<RefundId, RefundError>)
    requires
        // The charge never shows more refunded than captured.
        old(charge).refunded <= old(charge).captured,
    ensures
        amount > old(charge).captured - old(charge).refunded ==> r == Err(RefundError::OverRefund) && *charge == *old(charge),
        // A refund of at most what is left is added to what the charge shows refunded
        amount <= old(charge).captured - old(charge).refunded ==> r is Ok && charge.refunded == old(charge).refunded + amount,
```

**Tests**

<details>
<summary>Scenario: a refund of 40 with 40 left is accepted</summary>

```gherkin
@test @proved @spot_refund_of_what_is_left
Scenario: a refund of 40 with 40 left is accepted
  Given a charge of 100 with 60 already refunded
  When  issue_refund asks for 40
  Then  it succeeds
  And   the charge shows 100 refunded
```

</details>

</details>
````

A LemmaScript contract with a refuted claim and an open question:

````markdown
## 1. [`clamp`](https://github.com/<owner>/<repo>/blob/<commit>/src/clamp.ts#L3-L12)

- **Description:** Keeps a sensor reading between the two limits a dashboard sets.

### Formal Spec

<details>
<summary>Formal spec</summary>

[`clamp.ts:3-7`](https://github.com/<owner>/<repo>/blob/<commit>/src/clamp.ts#L3-L7)

```typescript
//@ requires lo <= hi
// A clamped reading always falls between its two limits
//@ ensures \result >= lo && \result <= hi
export function clamp(x: number, lo: number, hi: number): number
```

</details>

### Invariants

<details>
<summary>A clamped reading always falls between its two limits</summary>

```mermaid
flowchart LR
    subgraph Before
        r["reading 12, limits 0 and 10"]
    end
    subgraph After
        c["clamped reading 10"]
    end
    Before -- clamp --> After
```

**Caption:** A reading of 12 above the limits 0 and 10 comes back as 10, the upper limit.

**Formal spec**

[`clamp.ts:3-7`](https://github.com/<owner>/<repo>/blob/<commit>/src/clamp.ts#L3-L7)

```typescript
//@ requires lo <= hi
// A clamped reading always falls between its two limits
//@ ensures \result >= lo && \result <= hi
export function clamp(x: number, lo: number, hi: number): number
```

**Tests**

<details>
<summary>Scenario: a reading of 12 between 0 and 10 becomes 10</summary>

```gherkin
@test @proved @spotClampAboveHigh
Scenario: a reading of 12 between 0 and 10 becomes 10
  Given the limits 0 and 10
  When  clamp receives 12
  Then  it returns 10
```

</details>

<details>
<summary>Scenario: a reading of 12 can't stay 12 between 0 and 10</summary>

```gherkin
@test @refuted @refuted_clamp_keeps_12
Scenario: a reading of 12 can't stay 12 between 0 and 10
  Given the limits 0 and 10
  When  a proof claims clamp(12, 0, 10) returns 12
  Then  LemmaScript refuses the claim
```

</details>

Still open: what should clamp return when the lower limit is above the upper one? Until someone answers, the plan assumes callers never send such limits.

</details>
````

A TLA+ model of a queue, checked through the model under `### Formal Model`:

````markdown
## 1. `renewal worker` → [`take_renewal`](https://github.com/<owner>/<repo>/blob/<commit>/src/worker.rs#L10-L42)

- **Description:** A worker takes the next queued renewal and applies it.

### Formal Model

<details>
<summary>Formal model</summary>

[`RenewQueue.tla:19-21`](https://github.com/<owner>/<repo>/blob/<commit>/src/loans/RenewQueue.model/RenewQueue.tla#L19-L21)

```tla
\* Two workers never apply the same renewal twice
AppliedOnce == \A r \in Renewals : applied[r] <= 1
```

</details>

### Invariants

<details>
<summary>Two workers never apply the same renewal twice</summary>

```mermaid
stateDiagram-v2
    state "r-1 queued" as Queued
    state "r-1 taken by w-1" as Taken
    state "r-1 applied once" as Applied
    Queued --> Taken: w-1 takes it
    Taken --> Applied: w-1 applies it
    Taken --> Taken: w-2 asks for it, refused
```

**Caption:** Once w-1 takes renewal r-1, a take by w-2 is refused, so r-1 is applied once.

**Formal model**

[`RenewQueue.tla:19-21`](https://github.com/<owner>/<repo>/blob/<commit>/src/loans/RenewQueue.model/RenewQueue.tla#L19-L21)

```tla
\* Two workers never apply the same renewal twice
AppliedOnce == \A r \in Renewals : applied[r] <= 1
```

**Tests**

<details>
<summary>Scenario: two workers take the same renewal</summary>

```gherkin
@test @checked @AppliedOnce
Scenario: two workers take the same renewal
  Given renewal r-1 is queued
  When  workers w-1 and w-2 both take it
  Then  r-1 is applied once
```

</details>

<details>
<summary>Scenario: a worker that crashes after applying r-1 doesn't apply it again</summary>

```gherkin
@test @planned @spot_retry_after_crash
Scenario: a worker that crashes after applying r-1 doesn't apply it again
  Given w-1 applied r-1 and crashed before acknowledging it
  When  w-2 takes r-1 on retry
  Then  r-1 is still applied once
```

</details>

</details>
````

A browser test with no formal check, its fold under `### Invariants`: its diagram, the screen's parts, opens it, and
its storyboard follows the scenario in the test's disclosure:

````markdown
<details>
<summary>The sign-up page shows each field's error beside the field</summary>

```mermaid
flowchart TD
    page["Sign-up page"] --> email["Email field: ana.example.com"] --> error["Enter an email like name@example.com"]
    page --> password["Password field"]
```

**Caption:** The sign-up page's fields, each with its own error under it: here the email's.

**Tests**

<details>
<summary>Scenario: an email without an at sign shows its error under the email field</summary>

```gherkin
@agent-browser @planned
Scenario: an email without an at sign shows its error under the email field
  Given the sign-up page is open
  When  the visitor types "ana.example.com" and presses Sign up
  Then  "Enter an email like name@example.com" shows under the email field
```

```mermaid
flowchart LR
    s1["1. open the sign-up page"] --> s2["2. type ana.example.com, press Sign up"] --> s3["3. the error shows under the email field"]
```

**Caption:** The planned test's three steps, from opening the page to the error beside the email field.

</details>

</details>
````

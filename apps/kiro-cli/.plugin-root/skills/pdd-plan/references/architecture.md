# Present a design the person can judge

Use this for a new project, a migration or an architecture request. Show the proposal in the conversation
before setup or source edits. For an existing system, first show the observed path and name the proposed
change separately. Don't redesign working code to make a proof easier.

## Lead with one user journey

1. **Recommendation.** Name the user's goal, the constraint that drives the design and your preferred
   direction in two sentences. Mark assumptions. Describe what would change your recommendation.
2. **End-to-end diagram.** [Show the system](../../pdd-voice/SKILL.md#show-the-system), not a list of
   tools. Follow a specific action through the interface, decision, storage or external effects and back
   to the user. Include the important failure and recovery. Label where authority or data changes hands.
3. **Options.** If real alternatives exist, compare two or three on the same task. Put the recommendation
   first. Give each a benefit, a cost and a reason to choose it. Draw another path only where the flow
   changes. If constraints settle the stack, compare designs within it or explain the single viable path.
   Include performance, accessibility and proof effort in that comparison, not in three more lists.
4. **Features.** [Check comparable products](../../pl-research/SKILL.md#compare-user-experiences).
   Propose a small first release and what to defer. For each idea, connect a friction point to a user
   benefit, a cost and a candidate guarantee. Separate requested behavior from optional ideas.
5. **Proof choices.** Show two scopes even in a short proposal. In one line each, contrast the first
   critical rule to prove with a path to proving most of the application. Name the extra work, the
   assumption it removes and what both designs still trust.
6. **Guarantees.** State a correctness rule and a security rule in user terms. Show a concrete denial:
   who tried what, what they learn and what stays unchanged. A box labeled “check access” isn't a rule.

Aim for one screen, roughly 200 words plus the diagram. Use one compact table. Don't repeat its rows
in prose. The worked example below gives the full reasoning, not the length of a first reply. Keep
sources beside the observations and move detail into research. Ask only about unsettled behavior, not
which checker to use. A recommendation doesn't authorize optional features, implementation or proof.
For a proposal alone, stop after showing the choices and candidate properties in chat.

When writing plans, [follow the code's logical modules](../../create-plan-artifact/references/layout.md)
in both `plans/` and `research/`. Use the same path below each root. Connect a cross-module journey
with links, not a separate tree by feature, diagram, architecture option or proof tool.

## Choose a pattern that fits the stack

Start with the decision that changes the user's experience. Check the destination's code, tests,
framework version and a maintained example or official guide. Use the project's names for the routes,
components, handlers, data types and tests that own the behavior. If the stack is new, check its usual
starter and conventions. Don't carry a pattern across languages just because the names sound similar.

Pick the relevant comparison, not the whole table. Show the simpler option first unless a real
constraint rules it out. Say what would make you switch and how to test that condition.

| Decision | When to choose each path | Property to check |
| --- | --- | --- |
| Where does a form get its state? | A server-rendered form can work without client scripts. Use a component or reducer for live previews, with a pending state and accessible feedback. | A late reply can't replace a newer edit. Only a committed change appears as saved. |
| How does the UI stay current? | Refresh on demand for occasional changes. Use a subscription for live collaboration if the cost of reconnecting and reconciling updates is justified. | After reconnecting, the client catches up without applying an edit twice. |
| Who can change a record? | A handler and database transaction often suffice. Use a version check when people edit the same record over time. | Check permission and the expected version at the write. Refusal leaves the record unchanged. |
| When is work complete? | Return the result directly for short requests. For slow work, accept a job, expose its status and make retries safe. | Accepted isn't finished. Retrying the same request doesn't duplicate the effect. |
| How are invalid states excluded? | Use the language's native variants, result types or validated constructors internally. Validate data at runtime where it enters from another system. | Malformed input can't reach the state change, even if the caller bypasses the UI. |

Translate the choice into the target's idioms. For example, represent pending, saved and refused with
a Lean inductive type, a Rust enum or a TypeScript discriminated union. In a React reducer or a native
view model, keep the transition separate from rendering. In a server action or API handler, check the
request again before committing. Static types alone don't validate a network reply. For a library or
CLI, follow its public calls or commands instead of adding a frontend or service.

## Compare complete paths

Honor the user's stack and the existing destination. Otherwise default to native Lean. Where useful,
compare it with annotated Rust and Verus, TypeScript and LemmaScript, Go and Gobra, C or C# and
Pulse, or F# extracted from F*. Check the actual code and toolchain before claiming support. A language, a UI framework and a
compilation target answer different questions. Compare deployable combinations, not a list of names.

Vary the decision that matters. If the question is how to build a service, keep its API and workload
fixed. Compare implementing the handler and proof together in Lean with annotating a handler in the
team's usual language. Weigh library fit, reuse and the cost of checking framework callbacks and I/O.
If the question is about rendering, keep the service fixed and compare clients, as below.

- **Performance.** Identify the likely bottleneck. Compare the same workload, device, build mode and
  data size. Separate cold start, interaction latency, memory and throughput as relevant. Report measured
  results with their conditions. Otherwise label predictions and propose a benchmark with a baseline.
- **Accessibility.** Trace the same task without a pointer and with a screen reader. Include labels,
  visible focus, status announcements and error recovery. State what the platform provides, what the
  application must supply and which platforms remain untested. For a library, consider the caller's
  interface and error handling instead of inventing a screen.
- **Delivery and proofs.** Compare team familiarity, integration, build and maintenance costs. Name
  the contracts, proof effort, tool limitations, bindings and assumptions each path adds or removes.
  A proof about source alone doesn't verify the compiler, a WebAssembly binary or the rendered UI.

## Minimize what must be trusted

For each important claim, name the **trusted computing base (TCB)**: the code and systems that must
work as assumed for that claim to hold. Include relevant proof tools, runtime, external services and
hardware. Name the exact promise needed from each. An unchecked component outside a claim isn't
automatically trusted for it. A single unchecked decision can matter more than thousands of proven lines.

Compare a design that proves more of the shipped path with one that needs less integration work.
Keep validation, permissions, state transitions, failure handling and observable responses in checked
code. Give adapters narrow inputs and outputs. Validate external results before relying on them.
Prove the actual entrypoints wherever possible. Name every remaining unchecked caller, not just the
helper it calls. Give each remaining assumption a boundary test and a way to reduce it, or explain why
it must remain. Never shrink the TCB by narrowing the requested behavior.

Aim to prove the majority of the application and every critical decision. Inventory all in-scope
entrypoints and distinguish whole, partial, model-only, tested-only and unchecked paths. For a claim
about code volume, also count covered implementation lines against all in-scope implementation lines.
State the counting method and exclusions. Don't count proof text, tests or a model as verified production
code. Mark targets as proposed. If there's no inventory or proof run, report the gap, not a percentage.

## From feature to invariant

For each requested or accepted feature, follow the arrows in both directions:

```text
User action → owning entrypoint → decision and effect → observable result
                         ↓
       correctness and security rules → contract or model → checks and limits
```

**Caption:** Every visible promise needs an owner and a check. Every proposed check must protect a promise.

- **Correctness:** relate the inputs and prior state to the exact reply, new state and unchanged data.
  Cover failures, cancellation, retries and overlapping operations when they matter.
- **Security:** name the actor, authority and protected resource. State who may see or change it, what
  must not be disclosed and what a refusal leaves intact. Explain a genuinely inapplicable concern.
- **Evidence:** give a concrete success, a boundary case and a denied or conflicting case. Name the
  proposed theorem, contract, model property or test, what it checks and what it assumes. Distinguish
  a functional property from an experience goal that needs observation or measurement.

Keep suggestions in research until accepted. Carry agreed rules into each operation's invariant folds,
formal statements, examples and linked proof strategy. For a port, map the original behavior to the new
entrypoint and compare both implementations. Matching examples aren't a proof of equivalence.

## Worked proposal: restore a shared page

**First view.** Start with a browser history view, a Lean service and a versioned store. Editors can
undo a change without silently replacing newer work.

```text
Editor previews 3 → asks to restore → service checks access → store checks current revision
  ├─ Still at 7 → append 8 with the content of 3 → announce success
  └─ Someone saved 8 first → no write → offer a new comparison
```

**Caption:** A restore adds a revision. It never overwrites someone else's edit. A reader without edit
access gets a refusal without page content and can't change the history.

**Options and evidence.** Expand only the comparisons that affect this decision. No checks have run yet.

### What happens at the write

```mermaid
sequenceDiagram
    actor Editor
    participant UI as History view
    participant Service as Restore handler
    participant Store as Page store
    Editor->>UI: Restore revision 3 of page A
    UI->>Service: Page A, revision 3, last seen 7
    Service->>Store: Read permissions, revision and current head
    Store-->>Service: Current snapshot
    alt No edit permission or revision belongs elsewhere
        Service-->>UI: Refused, no page content
        UI-->>Editor: Explain refusal
    else Valid request
        Service->>Store: Append only if page and permissions still match
        alt Committed
            Store-->>Service: Revision 8 saved
            Service-->>UI: Show revision 8
            UI-->>Editor: Announce success
        else Changed since preview
            Store-->>Service: Conflict, nothing written
            Service-->>UI: Reload required
            UI-->>Editor: Offer a fresh comparison
        end
    end
```

**Caption:** Restoring revision 3 creates revision 8 only if revision 7 is still current and the editor still has permission.

**Options for this workload.** Keep the Lean service and store authoritative in all three designs.
Start with browser controls unless the team needs a native editor or measurements show slow comparisons.
These are hypotheses, not benchmark results.

| Direction | User experience and performance | Proof work and remaining trust |
| --- | --- | --- |
| Lean service with server-rendered HTML | Browser controls provide a keyboard starting point. Round trips may delay large comparisons. | Prove the handler and revision rules together. Trust identity and conditional storage. Test the browser output. |
| Rust desktop client with [GPUI](https://www.gpui.rs/) and Verus | GPU rendering may help long histories. Supply roles, focus and actions. Test each supported OS. | Check the Rust state transitions and command handlers. Verify tool support on real code. Account for rendering and platform bindings. |
| TypeScript UI with a Rust comparison worker compiled to [WebAssembly](https://developer.mozilla.org/en-US/docs/WebAssembly/Guides/Concepts) | Moving comparisons off the UI thread may help typing. Loading and copying cost time. Keep controls in semantic HTML. | Check supported UI logic with LemmaScript. Check the worker source separately. Validate messages and account for compilation and bindings. |

**Proof choices.** Both rely on identity and the store's atomic write. Neither lets the UI authorize a restore.

- **Start with the handler.** Prove permission, revision, conflict and reply rules. Test the display separately.
- **Cover the full interaction.** Also prove the UI transitions reject replies for the wrong page. This costs
  a second set of contracts. The UI no longer assumes each reply matches the open page. Test rendering separately.

For a desktop-first editor, prototype the GPUI path. For expensive browser comparisons, measure the
same algorithm on the main thread, in a JavaScript worker and in a WebAssembly worker. This separates
the benefit of a worker from the choice of compilation target. Measure time to first comparison and
input delay on the same history. Try restoring with only the keyboard and confirm that a screen reader announces a conflict.

**Feature proposals.** [GitHub wikis](https://docs.github.com/en/communities/documenting-your-project-with-wikis/viewing-a-wikis-history-of-changes)
show a comparison before reverting. Propose a preview so editors can check the change, at the cost of
computing a diff. [Google Docs](https://support.google.com/docs/answer/190843?hl=en) lets editors name
versions. Defer labels until people need to find milestones. Labels add metadata that needs its own
access rules. Neither product establishes how this service stores revisions.

**Candidate guarantees for `restore`.**

| Rule | Example and proposed check |
| --- | --- |
| A successful restore appends the selected content and preserves prior revisions. | With head 7, restore 3. Prove revision 8 equals 3 in content and revisions 1 through 7 are unchanged. |
| A stale request makes no write. | Another editor saves 8 first. Test the conditional write and the conflict response. No revision 9 comes from this request. |
| Only a current editor may restore a revision of that page. | Revoke edit access after preview or supply a revision of page B. Check refusal, no write and no returned page content. |

**Proof boundary.** Prove the decision and response mapping in the handler. The store must check the
page and permission versions atomically with the append. Test that contract with two clients. A proof
of the handler alone doesn't establish the store's behavior. A preview is never permission to commit.

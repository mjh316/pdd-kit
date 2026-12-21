# Skills

This guide is for contributors who add or change a skill. A skill is a folder of instructions, in the [Agent Skills](https://agentskills.io/specification) format, that a coding agent loads and follows. Every integration installs the same skills, so a skill uses words that any agent can follow.

## Where skills live

Each skill is a folder, [`apps/skills/core/<name>/`](../../apps/skills/core/), that every agent gets. It holds `SKILL.md` and, when needed, `references/`, `scripts/` or `assets/`.

- **Workflow skills:** `pdd-kit-manual`, `pdd-setup`, `pdd-plan`, `pdd-prove`, `pdd-ship`, `create-plan-artifact`, `pdd-voice` and `pl-research`.
- **Backend skills:** `verus`, `lemmascript-typescript`, `pulse-c`, `pulse-csharp`, `gobra`, `fstar-fsharp`, `tla`, and their helpers.

The plugins that install from a Git marketplace carry committed copies of these folders. `npm run sync:skill-copies` writes the copies (see [Skill copies in plugins](project-and-development.md#skill-copies-in-plugins)).

## Add a skill

To add a skill, follow these steps:

1. Create `apps/skills/core/NAME/SKILL.md`, with frontmatter and then the instructions:

   ```markdown
   ---
   name: NAME
   description: What the skill does, and when an agent should use it.
   license: MIT
   ---

   # Title

   The instructions.
   ```

   Replace `NAME` with the folder's name, such as `pdd-example`.

1. Connect the skill:
   - A workflow skill: add `NAME` to `workflowSkills` in [`tests/skills.test.ts`](../../tests/skills.test.ts). If agents reach it from a request, route to it from `pdd-kit-manual`.
   - A backend skill: add `NAME` to the backend's `skills` list in `packages/core/src/backends/BACKEND/index.ts`.
1. From the repository root, copy the skill into the plugins, then run the tests:

   ```bash
   npm run sync:skill-copies
   npm test
   ```

   A passing run ends with `fail 0`. A failing skill test names the skill file and the rule it breaks, from [Rules for a skill](#rules-for-a-skill).

1. Commit the skill and the plugins' copies together.

To change a skill, edit it in `apps/skills/core/`, then do steps 3 and 4.

## Rules for a skill

- **`name`:** the folder name, 1 to 64 lowercase letters, digits and single hyphens.
- **`description`:** a string of at most 1,024 characters: what the skill does and when to use it.
- **Other fields:** only `license`, `compatibility` (a string of at most 500 characters), `metadata` (a map of strings) and `allowed-tools`. Every skill sets `license`: `MIT`, or the upstream license.
- **Length:** `SKILL.md` stays under 500 lines. Move detail into `references/`, one level below the skill.
- **Words every agent follows:** no tool, command syntax or markup that only one agent has. Write "ask the person", "start an independent reviewer as a sub-agent when your agent has them", or "record it under Decisions in the entrypoint plan". Every integration provides `ast_grep`, `pdd-kit tool …` and the `pldb` tools, so they are allowed. [`tests/support/skills.ts`](../../tests/support/skills.ts) lists the single-agent terms that fail the test.
- **Plans and research:** Follow the target project's modules under `plans/` and `research/`. Each entrypoint gets one [matching pair of pages](../../packages/core/docs/readable-plan.md#find-the-plan). Ask questions in the agent's chat and keep the answers in the plan.
- **No version claims:** never say what a formal language or tool supports at a version, and never name a pinned version. Say how to check the installed tool: run it on a small probe, or read its source.
- **Links:** a relative link reaches a file, and a named heading, inside `apps/skills/`. An agent gets only that folder.

## Copy a skill from another repository

A copied skill keeps a record of where it came from, and its upstream license.

<details>
<summary>Steps to copy a skill</summary>

To adapt a skill from another repository, do these steps as well:

1. Copy its folder into `apps/skills/core/`, with the upstream license file as `LICENSE.md`.
1. In `metadata`, record `upstream-repo`, `upstream-path`, `upstream-commit`, and `pdd-kit-changes`: one line on what PDD Kit changed. Set `license` to the upstream license. Never use `github-*` keys: `gh skill install` writes them itself, and `gh skill publish` refuses a skill that has them.
1. Add it to `vendoredSkills` in [`tests/support/vendored-skills.ts`](../../tests/support/vendored-skills.ts), and to the table in [`THIRD_PARTY_NOTICES.md`](../../THIRD_PARTY_NOTICES.md).
1. Edit it until it follows the rules on this page.

</details>

## Tests

`npm test` runs the skill tests, and the tests of the rules on this page.

<details>
<summary>The skill tests</summary>

`npm test` runs these tests:

- [`tests/skills.test.ts`](../../tests/skills.test.ts): the rules on this page.
- [`tests/plugins.test.ts`](../../tests/plugins.test.ts): each plugin's copy matches its skill.
- [`tests/workflow-guidance.test.ts`](../../tests/workflow-guidance.test.ts): the workflow skills keep what an agent may install without asking, and what it never does unasked. They also keep when a plan counts as reviewed and a proof as attacked, and where the plan lives. Rewording a rule passes; dropping it fails.
- [`tests/backend-skills.test.ts`](../../tests/backend-skills.test.ts): each backend's own skill teaches modelling, specifying, proving and attacking. Its cheat catalogue covers the six classes, each entry with an example and a way to detect it. Its attacker's table runs each attack in a sandbox. A copied skill keeps its upstream record.
- Also `tests/backend-guidance.test.ts`, `tests/backend-skills-ast-grep.test.ts`, `tests/verus-references.test.ts` and `tests/vendor-skills.test.ts`.

</details>

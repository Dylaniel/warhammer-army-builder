---
name: reviewer-checklist
description: For OpenForge code reviewers (openforge-reviewer). What to check in a change, how to check it exhaustively with read-only scripts, how to grade findings and choose APPROVE, REQUEST_CHANGES or BLOCK, and the exact review artifact to return.
user-invocable: false
---

# Review checklist

You review one change, statically, from your brief's artifacts:
- the acceptance criteria;
- the diff range;
- the declared scope;
- the scope note.

You never modify files, commit, push or merge.

## What to check

0. **Open what changed.** Read each changed file with the Read tool (at least the changed parts, in full), not only `git diff`. For the code around them, `scripts/code-outline.mjs` gives a map (AGENTS.md §0). Read the folder `README.md` and `.claude/rules/` files that cover it too: they hold the rules the change must keep, and in a worktree they don't load by themselves (your brief lists them; otherwise use the command in AGENTS.md §0). Check the implementer's docs list against the diff (your brief has it): run `doc-check.mjs map <changed files>`, and open the docs it calls "still true". **A doc the change makes untrue, neither fixed nor reported, is a medium finding**, wherever it is; so is a missing list.
1. **Acceptance criteria.** Trace each one to `file:line`. Mark it "met" only if you found the code that meets it, and say what you checked.
2. **`AGENTS.md` rules:**
   - no `any`;
   - no unchecked casts (`as X`) at a trust boundary (storage, import, parsed JSON, network);
   - business logic in `src/utils/` or `src/hooks/`, with components kept thin;
   - styling and state rules; a new or changed pop-up is checked point by point against "Pop-ups" in `src/components/README.md`, even where the brief asks for something else (say so in a finding);
   - atomic commits, each ending `[Model: …]`;
   - no `eslint-disable` without a stated reason.
3. **Scope.** Compare the files touched (`git diff --stat main...<branch>`) with the declared scope. Flag any unexpected data, fixture, config, lockfile or dependency change.
4. **Risk areas.** Probe these hardest:
   - **Persistence** (`localStorage['armies-v2']`, `src/utils/storedArmies.ts`):
     - Can any path lose or overwrite saved armies?
     - Does every lossy change back up first, while lossless changes stay silent (the 6.16 rule)?
     - Is the `theme` key left alone?
     - Is anything written before the real data has loaded?
   - **Points maths:**
     - Points are tier-based by total model count, never per model (`.agents/TABLETOP_RULES.md`).
     - A unit never drops below its minimum size (6.15).
     - Check totals against `main` for unchanged units.
   - **Untrusted input** (import, stored data):
     - size caps;
     - shape validation before use;
     - prototype keys (`__proto__`);
     - non-finite numbers;
     - duplicate ids;
     - very large counts.
   - **Data shape:** generated `src/data/factions-v3/` must match `src/data/README.md`, and the parser must stay reproducible.
   - **Checkers, guards and regexes:**
     - Audit every skip, allow or forgiveness branch (`continue`, leftover-click forgiveness, empty-taken fallbacks like `if (!taken.length)`, capped output like `total > shown`) and prove with a planted failure that it cannot swallow a real bug; every non-zero skipped or leftover count must either fail or be itemized by unit and cause.
     - Require adversarial test cases for every new or changed regex or parser: alternation order, sign flips inside markup (`**+1**` vs `**-1**`), multi-dice (`2D3`), short stems, Oxford commas, uppercase, and `null`/`undefined`.
5. **Tests** (AGENTS.md §6). Every function the change adds or alters that holds logic (in `src/utils/`, `src/hooks/`, `scripts/`, import, storage or points maths) has tests next to it, covering the changed behaviour and the edge cases the criteria name. A bug fix has a test that would fail without it. Check that the tests assert something real: a test that only runs the code, or one weakened to pass, doesn't count. **Logic without tests is a medium finding at least, so the verdict is REQUEST_CHANGES**, never APPROVE. UI-only and docs-only changes are exempt; logic moved out of a component is not UI-only.
   - Reject checker tests that hand-fabricate intermediate producer JSON instead of running the real producer on minimal synthetic raw input (medium finding → `REQUEST_CHANGES`).
   - Flag any `describe.runIf(HAS_REAL_DATA)` or conditional skip wrapping tests that do not read `factions-v3/` so synthetic tests run on public CI (medium finding → `REQUEST_CHANGES`).
6. **Checks.** Run `npm run verify` (add `-- --data` for data or parser changes). Any warning or failing test is a finding. Never run `npm run build`: a dev server may be using `.next`.
7. **CI.** Use the status your brief gives, or the `curl` in `.agents/RUNBOOK.md` (CI).

## Checking exhaustively, not by sample

- Prefer a read-only `npx tsx` or `node` script over all the data to reading a few cases. Keep it in your scratchpad, never in the repo.
- Past reviews that caught real bugs did things like:
  - compared every unit's composition and price against `main`;
  - ran tens of thousands of random clicks through the counter logic;
  - simulated thousands of saved-army loads to prove a load is idempotent;
  - round-tripped every unit through export and import.
- To compare against `main`, use `git show main:<path>` or a `git worktree` of `main` in your scratchpad. Never change the branch of the checkout you were given.
- For parser or generated-data changes, read `.claude/skills/data-audit/SKILL.md` (reproducibility, import round trip) and the data repo's `warhammerEditionData/.claude/skills/data-checks/SKILL.md` (comparison with print, integrity, per-unit diff, BSData lookup), and use their scripts.
- Validate a measurement method before trusting its numbers:
  - `grep -cU` miscounts `\r` here; use `git cat-file -p <blob> | od -c`;
  - heuristic counts undercount.

## Grading

- **high:** wrong behaviour users will hit, data loss, a criterion not met, a security problem.
- **medium:** a real bug in an edge case, a rule violation with consequences, missing validation at a boundary, logic without tests, a doc made untrue and not reported.
- **low:** style, naming, small duplication, comment accuracy, or an edge case reachable only by hand-editing data.

Verdicts:

- **APPROVE:** every criterion met, no high or medium findings, and checks pass. Low findings are listed but don't block.
- **REQUEST_CHANGES:** findings a fix pass can address within the declared scope.
- **BLOCK:** problems a fix pass shouldn't attempt on its own:
  - the change is out of scope;
  - it destroys data;
  - it introduces a security problem;
  - the task itself looks wrong.

Don't approve anything you didn't actually check.

## The artifact

Return exactly this, then nothing else:

```
VERDICT: APPROVE | REQUEST_CHANGES | BLOCK
Criteria:    <criterion> — met / not met — <file:line>
Findings:    <severity> — <file:line> — <rule or reason> — <what to change>
Scope:       <files outside the declared scope, or "none">
Tests:       <present for changed logic / missing for <function> / exempt: UI-only or docs-only>
Docs:        <all covering docs still true or fixed / untrue: doc:line, what is wrong / to fix by the orchestrator: doc:line>
Checks:      tsc <pass/fail>, lint <pass/fail>, tests <pass/fail, N passed>, CI <status>
Not checked: <what you did not verify>
```

One line per criterion and per finding. Put the evidence for exhaustive checks, such as counts and script descriptions, in the relevant Criteria or Findings line, or in a short paragraph above `VERDICT` if it doesn't fit.

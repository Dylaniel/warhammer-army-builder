---
name: orchestrator-qa-loop
description: Orchestrator only. Use to run OpenForge QA (ORCHESTRATOR.md §6) - the Pass 1 changelog and tester brief, and on failure the fix-and-reverify loop with its four-artifact hand-off, scope-note template, two-loop ceiling and hard-halt report.
user-invocable: false
---

# Running QA and the fix loop (ORCHESTRATOR.md §6)

The rules (QA after review for High tier, at most two fix loops per user prompt, fresh agents every loop, exactly four artifacts, no third loop) are in `.agents/ORCHESTRATOR.md` §6. This skill is the procedure.

## Pass 1

1. **Where it runs.**
   - Browser QA needs the dev server, which serves the **main checkout** at `http://localhost:3000`. Check the task branch out there for the duration: detach it from its worktree first (`orchestrator-worktree`), and keep the main checkout clean.
   - Only one browser-driving tester at a time. Data-only or static QA can run in a worktree, in parallel with anything.
2. **Changelog and test criteria.** Write a short bulleted list: exactly what UI elements, state changes or data mutations were built, plus the edge cases you most want attacked.
   - **Checkers, validators and guards:** the primary attack is constructing a real defect or dangerous command that still exits `0` or returns ALLOW (false negative), and verifying every non-zero ignored, skipped or leftover bucket is itemized by unit and cause.
3. **Spawn** a fresh `openforge-qa`.
   - `sonnet` for adversarial QA of High-tier work. `haiku` only for re-verifying a narrow, already-specified fix.
   - It preloads `qa-browser-harness`. For data QA, also name `.claude/skills/data-audit/SKILL.md`.
   - Template: `orchestrator-brief/templates.md` (QA tester, Pass 1).
4. **On PASS:** merge (`orchestrator-merge`), then report to the owner after the merge.
   - Route the minor findings to open tasks.
   - Put the QA record in the archive entry.

## On FAIL: one loop

Each loop is a fresh fixer, then a fresh tester. Budget: two loops per user prompt.

1. **Folder.** Create `<scratchpad>/qa-<task>-loop<N>/`.
2. **`1-failure-list.md`.** For each defect: an id (D1, D2, …), severity, file/function/line, repro steps, and observed against expected. Copy it from the tester's report, tightened. Mark findings you deliberately defer, and say where they go.
3. **Fixer.** Spawn a fresh `openforge-implementer` with the failure list, the diff so far, the acceptance criteria and a scope note. Template: Fixer.
4. **`2-fixes-changelog.md`.** From the fixer's report: per defect, what changed (file:line) and the commit hash. Check its claims against the diff yourself.
5. **`3-diff.patch` and `3-diff-stat.txt`.** These hold the actual change, not the changelog's description of it:
   ```
   git diff <pre-fix sha>..<branch> > 3-diff.patch
   git diff --stat <pre-fix sha>..<branch> > 3-diff-stat.txt
   ```
   For data branches, restrict the patch to code (`-- scripts src/types src/utils src/components ...`) and describe the data effect in the scope note; a regenerated-JSON patch is too large to read.
6. **`4-scope-note.md`.** Use the template below.
7. **Push and check CI.** Then, if `tasks/` or `.agents/` changed, merge `main` into the branch. Do this before the tester starts, never during its run.
8. **Re-verify tester.** Spawn a **fresh** `openforge-qa` with the folder path and nothing else from earlier passes: no transcripts, no prior tester's reasoning. Template: Re-verify tester.

### Scope note template

```
# Task <id> — QA loop <N> of 2: scope note

Branch `<branch>` at `<sha>` (pre-fix `<sha>`). Runtime: <main checkout + dev server | worktree, data only>.

## Re-verify (the burden of this loop)
- D1 <title>: <how to prove fixed; the exact repro to rerun>
- D2 ...

## Also check
- The diff matches the changelog; any change outside the stated scope.
- Earlier fixes still hold: <list from previous passes/review>.
- Invariants: <e.g. 0 diffs outside modelGroups; --validate shows only the 7 known errors; byte-identical regeneration>.
- <Changes the fixer made beyond the failure list, to judge: keep or flag.>

## Out of scope
Not assumed fine and not re-audited: flag anything suspicious noticed in passing.

## PASS / FAIL
PASS if every listed defect is fixed with evidence and no new critical or major defect is found in the changed code. Minor new findings are reported but don't fail the loop. FAIL otherwise. This is loop <N> of 2<, the last allowed>.
```

## After loop 2 fails: hard halt

- Don't merge, and don't start a third loop, however small the failure looks.
- Freeze background work on the task and report to the owner:
  - which defects survived two independent fix attempts;
  - whether loop 2's failure is a **narrow continuation** of loop 1's defect (e.g. a generalization that still misses cases) or a **fresh, unrelated** defect;
  - that this points to a scope or design gap rather than another patch.
- Also halt if QA fails with an unresolved critical bug that a loop can't address.
- No further automated fixing without a new owner prompt.

## Concurrency

- One agent owns each check for its whole life. Never put two testers on the same thing.
- Independent checks run concurrently, within the caps. Browser checks are serialized because the dev server and `localStorage` are shared. A tester that does share the runtime must re-check storage before every assertion and say so in its report.

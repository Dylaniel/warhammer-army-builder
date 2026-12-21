---
name: orchestrator-review-gate
description: Orchestrator only. Use when an OpenForge implementer finishes a change - deciding which gate applies (CI only, review, review then QA), briefing a fresh reviewer, and acting on APPROVE, REQUEST_CHANGES or BLOCK.
user-invocable: false
---

# Running the review gate (ORCHESTRATOR.md §7)

The rules (which gate applies, one revision round, nothing merges over a BLOCK) are in `.agents/ORCHESTRATOR.md` §7. This skill is the procedure.

## 1. Decide the gate

| Change | Gate |
|---|---|
| Docs only | None. Commit and push to `main` yourself. |
| Low tier, mechanical (rename, typo, comment) | CI passes on the pushed branch, and you check `tsc`, lint and `npm test` yourself. |
| Medium tier, or anything touching `src/`, `src/data/`, `scripts/`, dependencies or config (scripts under `.claude/` included; agent and skill markdown without scripts is docs) | Review. |
| High tier, or anything touching persistence, points maths, untrusted input or data regeneration | Review, then QA (`orchestrator-qa-loop`). |

## 2. Before the reviewer

- Check the implementer's report yourself first (`orchestrator-brief` §5): diff stat against scope, `tsc`, lint, `npm test`.
- Check that changed logic came with tests (`AGENTS.md` §6): every logic file in the diff has a `.test.ts` beside it that covers the change. If not, send it back to the implementer before spending a review on it.
- Push the branch so CI runs on the tip (`git push -u origin <branch>`), and check it: `node .claude/skills/orchestrator-merge/scripts/of-git.mjs ci <branch>` (exit 0 only when the latest run succeeded on the exact tip).
- If `.agents/`, `tasks/` or `.claude/` changed on `main` since the branch was cut, merge `main` into the branch first, so the reviewer reads current rules.

## 3. Brief a fresh reviewer

- Type `openforge-reviewer`, `model: sonnet` by default; `haiku` for a small, fully specified Medium change. Never the author, never a previous reviewer.
- It preloads `reviewer-checklist` (what to check, the artifact format), so the brief carries only the task specifics. Template: `orchestrator-brief/templates.md` (Reviewer).
- Give it: the acceptance criteria, the diff range (`git diff main...<branch>`), the declared scope, a scope note (intent, risk areas, owner decisions), and CI status. Nothing from the author's transcript.
- For data or parser changes, tell it to read `.claude/skills/data-audit/SKILL.md`.
- It is static: no browser, and no `npm run build` while a dev server is running.

## 4. Act on the verdict

**APPROVE.** Note its low findings. Then:
- High tier: QA next (`orchestrator-qa-loop`).
- Otherwise: merge (`orchestrator-merge`). Merge only on an APPROVE with checks passing.
- Decide each remaining finding: fix now (only if trivial and still pre-merge, through a fixer), route to an open task in `tasks/tasks.md`, or accept with a recorded reason.

**REQUEST_CHANGES** (one revision round per task, separate from QA's two loops):
1. Spawn a **fresh** fix implementer (not the author, not the reviewer). Give it the review artifact, the diff, the acceptance criteria and a scope note saying which findings to fix and which are deferred (and where they go). Template: Fixer.
2. Check its Fixes Changelog against the new diff, push, check CI.
3. Spawn a **fresh** reviewer with the same inputs plus the review artifact and the fix diff (`git diff <pre-fix sha>..<branch>`).
4. A second REQUEST_CHANGES counts as a BLOCK.

**BLOCK:**
1. Mark the task blocked in `tasks/tasks.md` and write your own assessment of the artifact.
2. Either resolve it within your scope (re-scope the brief, split the task, or commission one fresh re-review if the reviewer plainly misread the task), or escalate to the owner with the artifact and your assessment.
3. Nothing merges over a BLOCK.

## Notes

- Stop a reviewer that leaves background work running after it reports (TaskStop).
- After a review or QA run that used `repro-check.mjs`, look in the temp folder (`%TEMP%`) for `data-audit-repro-*`. Read-only agents can't delete a kept copy, and it holds a junction to the main checkout's `node_modules`. Remove that junction on its own first (PowerShell `[System.IO.Directory]::Delete("<folder>\node_modules")`), check that nothing inside is still a link, then delete the folder.
- Reviews are where exhaustive scripted checks pay off (e.g. comparing every unit against `main` with a read-only `tsx` script). Ask for them in the scope note when the change touches data, points or persistence.

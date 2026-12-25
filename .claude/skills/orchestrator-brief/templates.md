# Brief templates

Fill the `<...>` parts; delete lines that don't apply. Keep task-specific content; the agent definitions already carry the standing rules (commit format, no merging, no pushing to `main`, honesty).

## Implementer

```
You are the implementer for task <id>. Work on branch `<branch>`, checked out in the worktree `<absolute path>`; do all your work there. The main checkout (`<absolute path>`) is on `main`: don't change its branch or write files there. Commit on your branch; don't push. <If needed: Your brief explicitly allows you to edit `<path under .claude/ | tasks/ | .agents/>`.>

## Task
<What and why, in two to five sentences. Name the owner decision if there is one.>

Acceptance criteria:
1. <testable criterion>
2. ...
N. Tests (AGENTS.md §6): `<path>.test.ts` covers <the behaviours and edge cases, named>. <Or, only for UI-only or docs-only work: "No tests: UI-only, because <reason>".>

## Scope
In: <files/folders>. Out: <everything else, named where tempting>.

## Required reading
`.agents/AGENTS.md`; <the README and rule paths from `doc-check.mjs map <files in scope>`>; <only what else this task needs>.

## Constraints
<worktree, no build while the dev server runs, no new dependencies, data that must stay byte-identical, ...>

## Verification (report exact output excerpts)
1. <check + expected evidence>
2. `npm run verify` passes (report its output; add `-- --data` for data or parser work).
3. Docs: every doc that `doc-check.mjs map <changed files>` lists is read against the change (AGENTS.md §0, "Answer for the docs").
4. `git status` clean after commit; `git diff --stat main...HEAD` touches only the scope.

## Report
What you changed and where; evidence per criterion; one line per doc (changed | read, still true | now wrong: <what>); check output verbatim; what you couldn't verify. Honesty over a clean result. Keep tool calls proportionate and batch checks.
```

## Reviewer (see `orchestrator-review-gate`)

```
You are the reviewer for task <id>. Review branch `<branch>` (tip `<sha>`), read-only, from the worktree `<path>` (or the main checkout). Your checklist and artifact format are preloaded (`reviewer-checklist`).

Acceptance criteria: <list, copied from the implementer brief, including the tests criterion>
Diff: `git diff main...<branch>` (<N> files, +<a>/-<b>)
Declared scope: <files>
Required reading: `.agents/AGENTS.md`; <the README and rule paths from `doc-check.mjs map <changed files>`>.
Docs list from the implementer: <pasted: each covering doc, with "changed", "read, still true" or "now wrong">
Scope note: <what the change is meant to do and not do; risk areas to probe; owner decisions it implements>
<For data or parser changes: read `.claude/skills/data-audit/SKILL.md` and use its scripts.>
<Suggested exhaustive checks, e.g. run a read-only tsx script over every unit in `factions-v3/` comparing against `main`.>
CI on the tip: <status>.
```

## QA tester, Pass 1 (see `orchestrator-qa-loop`)

```
You are the QA tester for task <id>, Pass 1. The change is on branch `<branch>` at `<sha>`, checked out in <the main checkout, which serves http://localhost:3000 | worktree <path> for data-only QA>. Your browser harness is preloaded (`qa-browser-harness`). <Data-only: no browser; use `.claude/skills/data-audit/` and the data repo's `data-checks`.>

Changelog and test criteria:
- <what was built: UI elements, state changes, data mutations>

Try to break it: <specific edge cases, hostile inputs, boundaries, rapid clicks, reloads, corrupted storage relevant to this change>.
Regression sweep: <adjacent features to re-check>.
Required reading: `.agents/RUNBOOK.md`, `.agents/AGENTS.md`; <the README and rule paths from `doc-check.mjs map <changed files>`>.
Runtime: you are <the only agent using the browser | sharing the runtime with ...>.
```

## Fixer (review REQUEST_CHANGES or QA loop)

```
You are the fix implementer for task <id>, <review revision | QA loop N>. You did not write the original change. Work on branch `<branch>` in `<path>`; commit there; don't push.

Inputs (all you get): <the review artifact | the failure list at <path>>, the diff `git diff main...<branch>`, the acceptance criteria below, and this scope note.
Fix: <each finding/defect to address>. Each fix to logic adds or updates a test that fails without it (AGENTS.md §6); run `npm run verify`. Out of scope: <findings deliberately deferred, with where they go>.
Report a Fixes Changelog: per defect, what changed (file:line) and the commit hash. Add one line per doc that covers what you changed (AGENTS.md §0, "Answer for the docs").
```

## Re-verify tester (QA loop N)

```
You are a fresh QA tester for task <id>, loop <N> of 2. You have no memory of earlier passes, by design. Branch `<branch>` at `<sha>`.

Your four artifacts, and nothing else, are in `<scratchpad>/qa-<id>-loop<N>/`:
1-failure-list.md, 2-fixes-changelog.md, 3-diff.patch (+ 3-diff-stat.txt), 4-scope-note.md.
Confirm independently that the diff matches the changelog, re-verify each listed defect, and look for side effects outside the stated scope. Follow the PASS/FAIL rules in the scope note.
```

## Design agent or investigation (read-only)

```
You are the <design | investigation> sub-agent for task <id> in `<repo>` (on `main` at `<sha>`). Read-only apart from your output: don't edit anything else, delete anything, commit or run a dev server. Write only `<for a design: <repo>/tasks/taskImplDesign/<id>-<title>.md | for an investigation: <scratchpad path>>`. <For a design: follow the README in that folder. The repo is public, so no game text, stats or prices. Another agent builds from it, so it must stand on its own.>
Problem: <...>. What exists: <files>. Deliverable: <sections, length cap>. Flag what is genuinely the owner's call. Read the code in the codebase rather than relying on memory, and cite file:line. Be honest about uncertainty.
```

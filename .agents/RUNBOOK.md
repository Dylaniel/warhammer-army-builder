# OpenForge — Runbook

How to run, check and test the app in this environment. Read it before running the dev server, building, or driving the browser. These are hard-won quirks; following them avoids false failures.

## Running the app

- `.claude/launch.json` defines **`openforge-dev`** (`npm run dev`, port 3000). Start it with `mcp__Claude_Browser__preview_start` using `name: "openforge-dev"`, then `navigate` to http://localhost:3000.
- **Leave the dev server running when you finish.** Other agents may be using it; don't call `preview_stop` unless your brief says to.

## Reading and driving the page

- The browser pane often isn't displayed, so `screenshot` times out. Read the page as text instead.
- `read_page` and `find` can return an empty tree, and `get_page_text` can return stale text after a click. The reliable read is `javascript_tool` with `document.body.innerText` (or `textContent`), done in the same call as the action you're checking.
- To fill React inputs from `javascript_tool`, set the value through the native setter and dispatch `input` and `change` events; plain `.value = ...` is ignored by React.
- `.click()` on a disabled button does nothing. Buttons only become disabled after React re-renders, so several clicks fired in one synchronous burst can include no-op clicks on a button that was just disabled. Leave a render between clicks when testing a min/max boundary.

## Test data

- Armies live in `localStorage['armies-v2']` (`{schemaVersion, armies}`, units stored as references; see `.claude/rules/persistence.md`). The QA harness's `seed()` writes that key; reload after seeding.
- When you finish, restore what was there (the QA harness's `snapshot()`/`restore()`), or remove the test armies (`armies-v2` and any `armies-unreadable-backup…` keys you made). Leave the `theme` key alone; it's the owner's preference.

## Sharing the runtime with other agents

The dev server, the browser profile and `localStorage` are shared. Two agents driving the browser at once will clobber each other's seeded data. If you might be running alongside another agent: open your own tab, re-check `localStorage` immediately before every assertion, and say in your report that the runtime was shared.

## Type-check, lint, tests and build

- **Check code with `npm run verify`:** type-check, lint, tests, doc checks and the game-data check, all at once in about 20 seconds, one line each. It says so when the real-data tests were skipped because the data isn't linked: that is not a full check. Add `-- --data` for data or parser work. For one check alone: `npx tsc --noEmit`, `npx next lint --max-warnings 0` and `npm test`.
- **Tests:** `npm test` runs every Vitest test once (`vitest run`, config in `vitest.config.mts`: `src/**/*.test.ts` and `scripts/**/*.test.ts`, node environment, no globals). `npm run test:watch` reruns on change. Vitest needs Node `^22.12` or later; this machine and CI run Node 22.
- **After changing dependencies,** prove the lockfile installs the way CI does: copy only `package.json` and `package-lock.json` into an empty scratch folder and run `npm ci --ignore-scripts --no-audit --no-fund` there. `npm install` can pass where CI's `npm ci` fails: with a lockfile already present, npm 10 only warns about a peer conflict (`npm warn ERESOLVE overriding peer dependency`) and installs anyway, while `npm ci` on the same lockfile stops with ERESOLVE. That happened in 7.11 (Vitest 5 wants `@types/node` >= 22; the project had `^20`; reproduced with npm 10.9.2). Treat that warning as an error.
- **After pulling or merging a dependency change,** run `npm ci` in that checkout before the checks, or `npm test` and `tsc` run against stale `node_modules`.
- **Don't run `npm run build` while the dev server is running.** They share `.next`, and building corrupts it, giving spurious 500 errors and `ENOENT routes-manifest.json`. If that happens: stop the preview, delete `.next`, and restart the preview.
- **Lint must be clean:** zero warnings and zero errors. CI fails on any warning (task 7.6).

## Git hooks

`npm install` (or `npm run prepare`) points git at `.githooks/`, for the main checkout and every worktree. `.githooks/pre-commit` blocks direct non-`.md` commits and renames on `main` (allowing real merge commits with MERGE_HEAD and explicit `OPENFORGE_OWNER_WAIVER=1` with a notice) and runs `scripts/check-no-game-data.mjs --staged`; `.githooks/commit-msg` requires a non-empty `[Model: ...]` final line and a non-merge subject of at most 72 characters; `pre-push` runs `scripts/check-no-game-data.mjs`. If one blocks you, fix the issue or take the file out; if it blocks something legitimate, stop and report. Never pass `--no-verify`.

In Claude Code and Antigravity, `scripts/agent-guard/` also checks each command and file write before it runs, and blocks deletes that could reach the linked data, edits to that data, and skipping the git hooks. If it blocks you, do what its message says or report it; don't reach the same end another way. Its known gaps are in `scripts/README.md`.

## CI

- GitHub Actions (`.github/workflows/ci.yml`) runs `npm ci`, `npx tsc --noEmit`, `npx next lint --max-warnings 0`, `npm test`, the doc checks, the game-data check and `npm run build` on Linux for every push to `main` or a `task-*` branch, and for pull requests to `main`.
- Any lint warning fails the job, as does any error or failing test.
- The job log needs a GitHub sign-in, but step results don't: `curl -s ".../actions/runs/<run id>/jobs"` lists each step's `conclusion`, which is enough to see whether `npm ci`, a check or the build failed.
- The repository is public, so the result of a branch's latest run can be read without signing in:
  `curl -s "https://api.github.com/repos/Dylaniel/warhammer-army-builder/actions/runs?branch=<branch>&per_page=1"` (look at `head_sha`, `status` and `conclusion`).

## Shell and platform

- Windows. The Bash tool is Git Bash; PowerShell is also available. There's no `python3`: use `node` for scripts and JSON work.
- Git on this machine has `core.autocrlf=true`; `.gitattributes` pins source files to LF, which keeps prettier happy. Don't fight it. To check a committed file's line endings, use `git cat-file -p <blob> | od -c`, not `grep -cU` (it gives false positives here).
- There are no pull requests (owner decision 2026-12-16), so nothing needs the GitHub CLI (`gh`). Read CI results with `curl` as above.
- Data files: see `src/data/README.md` (which directory is live). Data quirks and the older formats: `warhammerEditionData/10th/DATA-NOTES.md` in the private data repo.

## Usage limits

Sub-agents can be cut off by the session usage limit partway through a task, sometimes leaving uncommitted work on their branch. The orchestrator checks for that before starting a replacement.

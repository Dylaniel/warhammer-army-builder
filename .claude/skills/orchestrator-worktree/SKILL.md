---
name: orchestrator-worktree
description: Orchestrator only. Use when starting an OpenForge task branch or running agents in parallel - creating, reusing, detaching and removing git worktrees, linking node_modules and raw-data, and moving a branch into the main checkout for browser QA.
user-invocable: false
---

# Task branches and worktrees

The rules are in `.agents/ORCHESTRATOR.md` §2 and §5: one branch per task, the single-checkout constraint, no two agents on the same files, and agents that commit get separate worktrees. This skill is the procedure.

**Script:** `node .claude/skills/orchestrator-worktree/scripts/worktree.mjs add|detach|remove ...` (`--help` for usage). It makes the junctions with `fs.symlinkSync`, checks status stays clean, refuses dirty worktrees and the main checkout, and removes junctions before the worktree. The manual steps below are the fallback.

## Layout

- **Main checkout.** `C:/Users/xboxl/projects/warhammerProject/warhammer-army-builder` normally stays on `main`. It is the only checkout the dev server (`openforge-dev`, port 3000) serves.
- **Worktrees.** They sit beside it as `../openforge-wt`, `../openforge-wt2`, and so on. Reuse a detached one before adding a new one.
- **Branch names.** `task-<id>-<slug>`, e.g. `task-8.02-model-type-wargear` (ids: `tasks/tasks.md` Process decisions).

## Start a task branch

- **In a new worktree:**
  ```
  git worktree add ../openforge-wt<N> -b task-<id>-<slug> main
  ```
- **In an existing detached worktree:**
  ```
  git -C ../openforge-wt<N> checkout -b task-<id>-<slug> main
  ```
- **`node_modules`.** A fresh worktree has none, and needs it for `tsc`, lint, `tsx` and the parser. Link the main checkout's:
  ```
  cmd //c "mklink /J ..\\openforge-wt<N>\\node_modules node_modules"
  ```
- **Game data.** It is gitignored, and `worktree.mjs add` doesn't link the live data, so the real-data tests are skipped until you run this **in the worktree** (tested 2026-12-21):
  ```
  npm run link:data
  ```
  It links `src/data/factions-v3`, `src/data/chapterOverlays.json`, `src/data/stat-corrections.json` and `raw-data` from the private data repo. The 10th parser refuses to run without the third (19.30), so link a checkout again if it was linked before that.
- **Check.** Run `git -C ../openforge-wt<N> status --short`. It must be empty: the junctions must not show as untracked.
- **Brief.** Give the agent the worktree's absolute path, and tell it never to touch the main checkout.

## Moving a branch between checkouts

A branch can be checked out in only one place.

- **Into the main checkout for browser QA:**
  1. Detach it from its worktree: `git -C <wt> checkout --detach`. The worktree must be clean.
  2. In the main checkout, run `git checkout <branch>`.
- **Back afterwards:** run `git checkout main` in the main checkout before merging, or before anything else needs `main` there.
- **While a task branch is in the main checkout,** the dev server serves that branch. Docs commits to `main` then have to go through another checkout, or wait until the branch is back.

## Detach and remove

- **Detach for reuse.** When a branch merges or moves, detach its worktree with `git -C <wt> checkout --detach`.
- **Remove a worktree.**
  1. Use `worktree.mjs remove <path>`. It takes every link off first.
  2. By hand, only if the script fails: remove **each** link with its own `cmd //c "rmdir ..\\openforge-wt<N>\\<link>"` (`node_modules`, `raw-data`, `src/data/factions-v3`; write the path with `\\`), which removes only the link. Check that none is left, then run `git worktree remove ../openforge-wt<N>`.
  
  `git worktree remove` **empties the folder a leftover link points to**, even without `--force` (tested 2026-12-21, Git for Windows 2.50.1). For `raw-data` and `factions-v3` that is the private data repo.
- **At the end of the work:** remove the worktrees, and run `git worktree prune`.

## Parallelism checklist

- **Files.** Do the tasks touch disjoint files? If not, run them one after the other.
- **Commits.** Does each agent need to commit? If so, give each its own worktree. Agents sharing a checkout contend on `.git/index.lock`.
- **Browser.** Does more than one agent need the browser? If so, serialize them.
- **Builds.** Does any agent need `npm run build`? It must not run in a checkout whose `.next` a running dev server uses.

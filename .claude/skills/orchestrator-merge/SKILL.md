---
name: orchestrator-merge
description: Orchestrator only. Use to merge a verified OpenForge task branch into main - preconditions, the merge commit message, checks, push and branch deletion, archiving the task in tasks/TASKS_ARCHIVE.md, syncing other open branches, and ending clean.
user-invocable: false
---

# Merging a task (ORCHESTRATOR.md merge checklist and §5)

The rules (merge only after the gate, QA where required and green CI; never force-push; no asking permission to merge) are in `.agents/ORCHESTRATOR.md`. This skill is the procedure.

**Scripts** (`scripts/of-git.mjs`). Use them instead of typing the steps; the manual steps below are the fallback and the spec. Subcommands:
- `ci`: CI status of a branch's tip.
- `status`: open branches, worktrees, and which branches need `main` merged in.
- `merge`: the whole merge sequence.
- `sync`: merge `main` into open branches.
- `archive`: moves a task from `tasks.md` into the archive.

Run `node .claude/skills/orchestrator-merge/scripts/of-git.mjs --help` for usage. `merge` refuses a stale local branch, deletes the remote branch only once it is contained in the pushed merge, and never runs a reset; read its summary, and act on any PROBLEM line. `sync` uses only the `[Model: …]` line of its message file.

## 1. Preconditions

- **Gate and QA.** The review gate passed (APPROVE), and QA passed where the tier requires it.
- **CI.** CI is green on the branch's **pushed tip**. Check that the run's `head_sha` equals the tip, not an older commit.
- **Up to date with `main`.** If `main` moved since the gate in a way that can interact with the branch (code under `src/`, `scripts/`, config or dependencies), merge `main` into the branch, push, and wait for CI again. Docs-only changes, or `.claude/` changes in folders the branch doesn't touch, don't need this round: CI on `main` checks the merged result after the push.
- **Clean.** The main checkout is clean.

## 2. Merge

Write the message to a file in the scratchpad:

```
Merge task <id>: <short title>

<What the change does, in plain terms, 3-8 lines: owner decisions it implements, behaviour users will notice.>

Review: <APPROVE, plus revision history>. <QA: passed (loops used) | not required>. CI green on <tip sha>.

Co-Authored-By: <as the tool supplies>
[Model: <your real model name>]
```

Then run these steps by hand, or use `of-git.mjs merge <branch> --message-file <file>`:

1. Run `git checkout main && git pull --ff-only origin main`.
2. Run `git merge --no-ff -F <file> <branch>`.
3. If the branch changed `package.json` or the lockfile, run `npm ci` in this checkout first; `of-git.mjs merge` doesn't, so its `npm test` and `tsc` would run against stale `node_modules` (7.11). Then run `npx tsc --noEmit`, `npx next lint --max-warnings 0` and `npm test`. **Read the output before pushing.**
4. Build:
   - Run `npm run build` only if no dev server is running on port 3000. They share `.next`, and building corrupts it.
   - If a dev server is running, skip the build: CI builds `main` on push.
   - If you did build over a running server and see 500 errors or `ENOENT routes-manifest.json`, recover: stop the preview, delete `.next`, then restart the preview.
5. Run `git push origin main`.
6. Delete the branch:
   - remotely with `git push origin --delete <branch>`;
   - locally with `git branch -d <branch>`.
   - If the branch is checked out in a worktree, detach that worktree first (`orchestrator-worktree`).

If `main` is checked out in another worktree, merge on a detached `origin/main` instead and run `git push origin HEAD:main`.

If a check fails after the merge commit, the merge is local only. Fix forward through a fixer. If it has to be undone, give the owner `git reset --hard ORIG_HEAD` to run: the owner's settings block it for agents. It is safe only while the commit is unpushed.

## 3. Archive

If this merge completes a full task (a primary task with no subtasks, or the last subtask of one; for older lettered ids such as 6.19a–f, the last part), run `orchestrator-doc-sync` first. Archive each subtask when it merges, and the primary task after its last subtask. Its commit comes before the archive commit, and the archive entry gets its `Docs:` line.

All of this is docs, so commit it directly to `main`.

1. **Extract first.** From the task's `tasks.md` block and its gate and QA reports, pull out:
   - follow-ups and leftover minor findings: route each into the relevant open task (a verified difference from the rules goes in `tasks/known-issues.md` instead: `ORCHESTRATOR.md`, "Where a finding goes"), adding to an existing bullet where one fits;
   - owner decisions: put these in the Decisions section of `tasks.md` if they aren't there yet.
2. **Index row** in `tasks/TASKS_ARCHIVE.md`, at its numeric position:
   `| <id> <title> | \`<merge sha>\` | <review history>; <QA record>; CI green on \`<tip>\`. |`
3. **Archive entry**, at its numeric position: `- [x] **<id> <title>** *(<owner decision date if any>; merged <date>)*`, followed by 2-4 sub-bullets:
   - what changed, with key files and functions;
   - why it was needed;
   - what review and QA checked, with numbers.
   
   Write it for a reader who comes back months later.
4. **Remove** the task block from `tasks.md`.
5. **Commit:**
   - Run `git diff --cached --name-status` before committing. A staged `git mv` or `git rm` can ride along.
   - Commit with `docs: archive <id>; <where its findings went>`, then push.

`of-git.mjs archive --id <id> --index-row-file <f> --entry-file <f> [--dry-run]` does steps 2-4. You write the text.

## 4. After the merge

- **Sync other branches.** If `tasks/`, `.agents/`, `.claude/` or `CLAUDE.md` changed, merge `main` into every other open task branch (`of-git.mjs sync <branch>...`). Skip any branch whose QA is running right now, and do it after that QA finishes.
- **Worktrees.** Remove a worktree whose branch merged, or detach it for reuse (`orchestrator-worktree`).
- **Report to the owner** after the merge, not before. Include the QA record and anything left unverified.
- **End clean.** Run `git status` in the main checkout and every worktree, then commit and push anything outstanding. Never end a session dirty.

# Batch 22 — automatic fresh-session handover

> **Draft (2026-12-25) — awaiting owner approval and placement in `Order of work`.**
> Keep this file as the spec for `24.00`. Do not edit active orchestrator rules or implement until the owner approves the task.
>
> **Taken out of it (owner, 2026-12-25): 24.01**, in Batch 18 (merged 2026-12-26, `8933322`): for Claude Code and Antigravity alike, and the trigger is **five auto compactions**, not 2–3 finished tasks (the owner first said four, then found that low enough to hit ordinary sessions). The scope ceiling and the hop cap below hold for it too. It hands over at a clean point even inside a long task, as long as a step was finished since the last hand-off. Hand-off prompts open with `/goal `, and Antigravity's native `ConversationService/CreateConversation` launch shipped in 24.01. The checking helper and the CLI wrapper stay here, not started.

## Why

Long multi-task batches cause orchestrator context to bloat and compact (a compacted session restarts at ~133k+ tokens vs ~91k for a fresh session, measured 2026-12-21). Today `.agents/ORCHESTRATOR.md` only suggests starting a new session manually after 2–3 tasks. This task adds a bounded, cross-tool fresh-session handover workflow that works for **both Antigravity and Claude Code** so a session does not stay stale on a batch for too long.

## Hard scope ceiling (non-negotiable owner rule)

- **Never provision beyond user-provided tasks.** A handover may ONLY carry forward unfinished tasks that were explicitly included in the batch or task list the user gave in the triggering prompt.
- **No rolling forward into the next batch.** Once the user-provided batch or task list finishes, the orchestrator must stop and report to the owner. It must **never** create a handover to start the next batch, pull in unasked tasks, or expand scope.
- **Strict subset invariant:** every handover carries an immutable `originalScope` (the exact task IDs the user assigned) and `remainingTasks` (a strict, non-empty subset of `originalScope`, excluding completed, merged, or blocked tasks).
- **Stop when empty or blocked:** if `remainingTasks` is empty, or every remaining task is blocked/waiting on the owner, **no handover is created** — the session stops and reports normally.
- **Progress and hop cap:** at least one task must finish/merge before handing off (`remainingTasks.length < previousRemaining.length`), and total handover hops cannot exceed `originalScope.length`, preventing infinite zero-progress chains.

## 24.00 Automatic fresh-session handover for Antigravity and Claude Code

*(High tier: orchestrator automation and scope-ceiling guards; fresh review + adversarial script QA.)*

### Shared cross-tool mechanism

1. **Skill & helper script:** add `.claude/skills/orchestrator-handover/SKILL.md` (with matching `.agents/skills/orchestrator-handover/SKILL.md` stub) and a deterministic helper script (e.g. `handover.mjs` with Vitest tests `handover.test.ts`).
2. **Mechanical precondition checks (fail closed, non-zero exit on any violation):**
   - All working trees across both repos are clean and all completed work is committed and pushed (`of-git.mjs status` + data repo `git status`).
   - `originalScope` is non-empty and every ID in `remainingTasks` is in `originalScope` (rejects empty `remainingTasks`, duplicate IDs, out-of-scope IDs, and tasks from any other batch).
   - Strict progress check (`remainingTasks.length < previousRemaining.length`) and hop cap (`hop <= originalScope.length`).
3. **Handover payload (`docs/handovers/` or gitignored scratch; `doc-check.mjs` already exempts `docs/handovers/`):**
   - Captures live git/worktree status, completed tasks and merge SHAs, immutable `originalScope`, narrowed `remainingTasks`, non-blocking notes, and a self-contained starter prompt carrying the exact same `originalScope` ceiling forward so the fresh session cannot widen scope either.

### Tool-specific launch paths

- **Antigravity (`.agents/ANTIGRAVITY.md`):** once the helper passes all checks and builds the bounded starter prompt, the orchestrator invokes the local Antigravity `ConversationService/CreateConversation` HTTP+JSON API (passing `$ANTIGRAVITY_PROJECT_ID`, the model setting, and the starter prompt), prints the new conversation ID, and stops the old session immediately.
- **Claude Code (`.agents/ORCHESTRATOR.md` + skill):**
  - **Interactive Claude Code** cannot replace its own chat tab from inside a running session, so it runs the same helper, writes the handover artifact, prints the ready-to-paste bounded starter prompt, and stops cleanly.
  - **CLI chaining (optional wrapper):** provide a thin cross-platform Node wrapper (e.g. inside the skill) for headless/CLI Claude Code runs that reads the handover marker written by the helper, spawns a fresh `claude` session with the narrowed starter prompt, and exits cleanly as soon as no handover marker is emitted (i.e. when `remainingTasks` is empty or blocked).

### Docs & process decision updates (shipped with `24.00`)

- Update `.agents/ORCHESTRATOR.md` ("Session start" and handover trigger after 2–3 completed tasks in a user-provided batch).
- Update `.agents/ANTIGRAVITY.md` with the Antigravity `CreateConversation` handover step.
- Narrow the `tasks/tasks.md` 2026-12-22 "No autonomous restarts" process decision to permit **bounded intra-batch fresh-session handovers only**, while still forbidding scheduled resumes, cron jobs, unrequested wake-ups, and cross-batch rollovers.

### Acceptance criteria & tests (`AGENTS.md` §6)

1. The helper enforces every scope-ceiling invariant mechanically and fails closed with clear errors on:
   - empty `remainingTasks` (batch complete — must stop, never hand over);
   - any task ID in `remainingTasks` not present in `originalScope` (including tasks from the next batch);
   - zero progress (`remainingTasks` not strictly smaller than `previousRemaining`);
   - hop count exceeding `originalScope.length`;
   - dirty working tree or unpushed commits in either repo.
2. Generated handover prompts carry `originalScope` and `remainingTasks` verbatim and explicitly forbid starting tasks outside `originalScope`.
3. Antigravity `CreateConversation` payload builder and Claude Code marker/wrapper loop are unit-tested (including clean exit when `remainingTasks` is empty and refusal on out-of-scope markers).
4. `npm run verify` passes (all checks including `doc-check.mjs sizes`, `rules`, `refs`, and skill stub parity).

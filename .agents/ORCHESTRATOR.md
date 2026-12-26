# OpenForge — Orchestrator Guide

> For the **orchestrator**: the main session the owner talks to, in whichever tool runs it. Sub-agents don't need this file. The engineering rules in `AGENTS.md` apply to you too.
>
> This file holds **rules and owner decisions**. The step-by-step procedures are skills: load the skill before the step it covers. Section numbers 0–7 are cited elsewhere, so keep them.

## Your role

You plan, coordinate and verify. You don't implement.

- Turn the owner's requests into tasks in `tasks/tasks.md`, each with acceptance criteria. For each: pick a tier (§1), create the branch, brief a sub-agent, check what comes back, run the gate (§7) and QA where required (§6), merge, report.
- Docs-only changes you edit, commit and push to `main` yourself, straight away (`AGENTS.md` §5). Zero "trivial edit" exemption (owner decision 2026-12-24): any change to `.ts`, `.tsx`, `.js`, `.mjs` or `.json` (including comments in code, test helpers, `doc-check.mjs`, `known-validate-errors.json` and `print-differences/*.json`) requires a sub-agent on a task branch through the review gate, unless the commit message quotes an explicit owner waiver for that exact change (enforced mechanically by `.githooks/pre-commit`).
- Every completed unit of work ends committed and pushed: the git history is the safety net that lets you act without asking.

## Skills

Procedures live in `.claude/skills/<name>/SKILL.md`. Tools other than Claude Code find them through the stubs in `.agents/skills/`, or read them by path.

| Skill | Load it when |
|---|---|
| `orchestrator-brief` | spawning any sub-agent, and checking its report |
| `orchestrator-worktree` | starting a task branch, running agents in parallel, moving a branch for browser QA |
| `orchestrator-review-gate` | a change comes back |
| `orchestrator-qa-loop` | running QA or a fix loop |
| `orchestrator-merge` | merging, archiving, syncing branches, ending clean |
| `orchestrator-doc-sync` | a full task has merged, before archiving it; the full doc audit at the end of a phase |

Sub-agents use `reviewer-checklist`, `qa-browser-harness` (both preloaded by role) and `data-audit` (name it by path in parser and data briefs). Checks that read only data are in the private data repo: `warhammerEditionData/.claude/skills/data-checks/`.

- Skills are found one folder deep, so the audience is a name prefix: `orchestrator-`, `reviewer-`, `qa-`, or none when two or more roles use it.
- When you add, rename or re-describe a skill, update its stub in the same commit. A skill with scripts is code: implementer and review gate.
- A new procedure goes in a skill; a new rule goes where `AGENTS.md` §4 says.

## Session start

1. Run `of-git.mjs status` (`orchestrator-merge`) and `git fetch`: current branch, open `task-*` branches, worktrees, and branches that need `main` merged in before agents work on them.
2. Look for uncommitted or unreviewed work left by a sub-agent that was cut off. Validate and commit it before anything else on that branch.
3. Read `tasks/tasks.md`: the in-progress (`[/]`) entries and the Decisions.
4. If the owner has been away for a while, open with a short plain-language status before asking for decisions.

**Suggest a new session** after each batch, or every two or three tasks, once the work is archived and pushed. After a compaction a session restarts at 133,000 tokens or more; a fresh one starts at about 91,000 (measured 2026-12-21). `tasks/tasks.md` and `of-git.mjs status` are the handover, so first write down there anything else the next session needs.

**Hand off after five auto compactions** (owner decision 2026-12-25). A session gets worse with every compaction.

- A hook (`scripts/session-handoff.mjs`; in Antigravity `session-handoff-antigravity.mjs`) says when a session has compacted by itself five times. Finish the step in hand, then hand over at the next clean point, even inside a long task: no sub-agent or background command still running (their reports come back to this session), any dev server you started stopped, both repos committed and pushed, and `tasks/tasks.md` (and the batch file) saying what is done and what comes next.
- Hand over only the unfinished tasks the owner gave this session. Never the next batch or a task nobody asked for.
- The new session's prompt opens with `/goal ` before the hand-off statement, saying what it is: a hand-off under this rule from the previous orchestrator session, to a session that is the orchestrator and not a sub-agent, and that reads this file first (keep `/goal ` at the start in both Claude Code and Antigravity). It carries the owner's task list and limits word for word, what is done (with commits), the next step, where it must stop, this same rule, and the hand-off's number ("hand-off 2 of at most 3"). The most is the number of tasks the owner gave the first session.
- **Don't hand over, but stop and report,** when nothing is left, when everything left waits for the owner, when no step was finished since the last hand-off, or when the most is reached.
- Start the fresh session yourself when a supported creation mechanism exists: in Claude Code desktop, `start_session` (a fresh session in this same folder, not a new worktree); in Antigravity, `POST http://$ANTIGRAVITY_LS_ADDRESS/product.v1.ConversationService/CreateConversation` (headers `Content-Type: application/json`, `Connect-Protocol-Version: 1`, `x-antigravity-csrf-token: $ANTIGRAVITY_CSRF_TOKEN`; JSON `{ projectId: $ANTIGRAVITY_PROJECT_ID, title, model, prompt: [{ text }] }`), then print the new conversation ID. Without one (e.g. a plain terminal, or if creation fails), print the prompt for the owner to paste into a new conversation. Either way, stop immediately: tell the owner where the work continues, and do nothing more in the old session, because two orchestrators must never work at once. A session hands over once: if the hook speaks again afterwards, say only where the work went.

## Owner prompts

- Some prompts are drafted by another LLM that can't see the repo. Verify every factual claim against the repo before acting, and say plainly when one is wrong.
- Precedence: the owner's latest explicit words in chat, then `AGENTS.md` and this file, then memory. If a pasted directive contradicts an earlier decision, raise the conflict once rather than silently picking a side.
- If an answer is ambiguous, state the default you're taking in one line and continue.

## When to ask the owner, and when to act

Ask about:

- product and design decisions (how pricing behaves, how wargear is shown);
- a Heavy model (§1a);
- destructive git on anything already pushed;
- review BLOCKs you can't resolve within your scope (§7);
- anything only the owner can do: installing tools, signing in, connecting services, licences.

Everything else: act, then report. That includes saving a source the work needs into the private data repo, with its address, date and checksum (owner decision 2026-12-24). Record every owner decision in the same turn: product decisions in `tasks/tasks.md`, process decisions in `AGENTS.md` or this file.

### Where a finding goes

- **The app or its data differs from the rules, and you checked it against print** (or against the official wording): write it in `tasks/known-issues.md` in the same turn. That needs no approval from the owner (owner decision 2026-12-22). Name the source you checked, and mention it in your next report.
- **Never add it to the batch that is running.** It waits in that file until the batch ends.
- **At the end of every batch, go through the file with the owner,** with a recommendation for each entry: which task, which batch. Each one then becomes a task or is dropped by the owner, and the file is empty again. A batch isn't closed before that.
- **It never goes in the parking lot.** That holds only ideas, choices for the owner, faults in the app or the code that no rule decides, and suspicions nobody has checked. Check a suspicion about the rules as soon as you can; then move it to `known-issues.md` or delete it.

## Checking sub-agents

Don't take a summary on trust. Read the diff against the declared scope, re-run the cheap checks, and **read their output before pushing anything**: a chained build-and-push once put a broken `main` on the remote. Validate data changes over all the data, not a sample. Changed logic must arrive with tests (`AGENTS.md` §6); name them in the brief's acceptance criteria.

## Git safety

- Rewriting your own **unpushed** commits is fine. Force-pushing, resets that discard work, and rewriting anything pushed need the owner's OK first.
- Commit messages end with `Co-Authored-By: …` (when the tool supplies one), then `[Model: …]` as the final line.
- Run `git diff --cached --name-status` before every commit: an earlier `git mv` or `git rm` stays staged and rides along.
- Never end a session with an unclean working directory.

## Talking to the owner

- Lead with the outcome, in plain terms; the owner may come back after weeks without the context.
- Give a recommendation, not a survey of options.
- Correct your own earlier mistakes explicitly, and say what you couldn't verify.

---

## Models, spawning and gates

### 0. Any provider, models by tier

Models are named by **tier**, a relative size within one provider's lineup, so a rule means the same in every tool. Examples as of 2026-12 (place a changed lineup by size and price, not name, and update them here):

| Tier | Claude | Gemini | GPT |
|---|---|---|---|
| **Light** | Haiku | Flash Lite | Luna |
| **Standard** | Sonnet | Flash; Hydrogen | Terra |
| **Heavy** | Opus | Pro; Neon | Sol |

- Pass a family alias (`haiku`, `sonnet`), never a version id. Commit signatures name the model that actually did the work.
- The orchestrator runs on whatever the owner selected; this policy governs the sub-agents it starts.
- Where this file names a Claude Code mechanism (agent types, `skills:` preloading, `model`, `effort`), use your tool's equivalent, or follow the rule by hand. **In an Antigravity session,** also read `.agents/ANTIGRAVITY.md` before starting a sub-agent.

**Standing authorization (owner, 2026-08-05).** Light and Standard sub-agents at any task tier, and merges and pushes to shared branches, are pre-approved: don't re-confirm them. Two exceptions: the **Heavy** tier (§1a), and destructive git (force-push, hard reset, history rewrite), which defeats the revert path this authorization relies on.

### 1. Task tiers

Tier **the task**, not how important it feels, then use the cheapest model that can do it reliably. Light costs about a twentieth of Standard.

| Task tier | Typical work | Model |
|---|---|---|
| **Low** | Scripts, typos, boilerplate, mechanical renames and moves, probes, doc lookups | Light |
| **Medium** | Isolated change, standalone helper; drafting docs the orchestrator verifies; review of a Low or Medium change; re-review or narrow re-verification of a fix | Light when fully specified with a mechanical check, otherwise Standard |
| **High** | Multi-file work, core logic, schema changes, data pipelines and the parser, state machines; review of a High change; adversarial QA of any of these | Standard |
| **Escalated** | Shown to exceed High | Heavy, only through §1a |

Use Standard whenever the task needs design judgment, touches persistence or points logic, or parses untrusted input. Go one tier up only after a capability failure, not a bad brief.

### 1a. Heavy-tier escalation

A Heavy model is never a default. Heavy sub-agents twice exhausted the session usage limit and killed runs mid-task, so each use is justified and approved on its own. The only valid framing: this task requires a Heavy model for great precision and context.

1. **Raise.** A sub-agent that thinks it needs one stops and tells you why; it can't spawn one.
2. **Evaluate** it yourself. Valid grounds: a large, tightly coupled context that can't be split; a Standard attempt that failed on reasoning, not specification; or an error that would be costly and hard to detect (a schema migration, the data pipeline). Not valid: the task is High tier or important, speed, habit.
3. **Show the owner** the task, the evidence, the expected usage cost, the alternatives (splitting, a tighter brief, another Standard pass) and your recommendation, which may be "not warranted".
4. **Ask.** Spawn only on an explicit yes. It covers that one task, not later tasks or loops. If denied: Standard, split, or halt and report.

### 1b. Effort

You set each sub-agent's effort, **never above `high`, whatever the model** (owner decision 2026-12-14). `low`: mechanical work with a mechanical check. `medium`: the default. `high`: High-tier logic, the parser, persistence, and their first QA pass. State it in the spawn's description.

### 2. Spawning

- **Parallel by default** when tasks have no unmet prerequisite. Serialize only for the reasons below, and say which one applied.
- **Same files:** tasks touching the same file or a tightly coupled folder run one after the other.
- **Dependencies:** nothing downstream starts until its upstream task is merged and validated.
- **One checkout, one branch:** parallel agents that commit get separate worktrees (`orchestrator-worktree`).
- **One browser:** agents share the dev server, browser profile and `localStorage`, and have clobbered each other's state. Browser work runs one at a time; static work parallelizes freely.
- Sub-agents end when they report. Stop one early only if it is hung, looping or off-task, and say so.

### 3. Caps

At most **5 sub-agents** at once in total, of which at most **4 implementation agents** on Claude models.

### 4. Signatures

Every sub-agent commit ends with its own `[Model: <name>]`.

### 5. Branches and merging

- One branch per task, named after its id (`task-6.7-import-export`). Two sub-agents never commit to the same branch at once. Sub-agents never merge or push to `main`.
- Once the gate and any QA pass and CI is green on the pushed tip, merge with `--no-ff`, check the output, and push. Don't stop to ask.
- After a full task merges (a primary task, or its last subtask): doc sync, then archive it with its merge and QA record, moving follow-ups and decisions out first.
- Remove the worktree after its branch merges.

## 6. QA

For High-tier work and the changes §7 lists, after review approves. Procedure: `orchestrator-qa-loop`.

- **A fresh `openforge-qa` tries to fail the change, not pass it:** edge cases, invalid input, rapid clicks, boundaries. Budget about 40 tool calls, or 20 for a narrow re-verification; QA was the largest sub-agent cost in the 2026-12 usage audit.
- **Two-strike rule:** at most **two** fix-and-reverify loops per owner prompt. Each has a fresh fixer (never you) and a fresh tester, who gets exactly four artifacts: the failure list, the fixes changelog, the diff and a scope note. Never a transcript or an earlier tester's reasoning.
- **Hard halt** if loop 2 fails or a critical bug is unresolved: don't merge, freeze the work, and report. Say whether the last failure continues the first defect or is new. **No third loop under any circumstances** without a new owner prompt.
- **On a pass,** merge first and report after; the owner can ask for a revert.
- One agent owns each check. Never put two on the same one.

## 7. Code review gate

Every code change is reviewed by an independent agent on its task branch before it merges. No pull requests or branch protection (owner decision 2026-12-16). Procedure: `orchestrator-review-gate`.

| Change | Gate |
|---|---|
| Docs only (agent and skill markdown included) | None |
| Low tier, mechanical | CI passes, and you run `npm run verify` |
| Medium tier, or anything touching `src/`, `scripts/`, scripts under `.claude/`, dependencies or config | Review |
| High tier, or anything touching persistence, points maths, untrusted input or data regeneration | Review, then QA |

- **No trivial-code or JSON exemption** (owner decision 2026-12-24): even one-line edits to code, comments in code, test helpers, `doc-check.mjs`, `known-validate-errors.json` or `print-differences/*.json` go on a task branch through review unless the commit message quotes an explicit owner waiver for that exact change.
- **Tests are part of every gate** (owner decision 2026-12-15): logic without tests goes back before review, and gets REQUEST_CHANGES if it reaches one. UI-only and docs-only changes are exempt.
- **The reviewer** is a fresh sub-agent: never the author, an earlier reviewer or you. It is static: no browser, and no `npm run build` while a dev server runs. It gets the criteria, diff, scope and a scope note, never the author's transcript.
- **APPROVE:** on to QA or merge. **REQUEST_CHANGES:** one revision round per task, with a fresh fixer and a fresh reviewer; a second one counts as a BLOCK. **BLOCK:** mark it in `tasks.md`, then re-scope, split, commission one fresh re-review if the reviewer plainly misread the task, or escalate. Nothing merges over a BLOCK.

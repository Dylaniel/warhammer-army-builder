---
name: orchestrator-doc-sync
description: Orchestrator only. Use after every full OpenForge task merges (a primary task such as 8.20, or the last subtask of one such as 8.04), before archiving it - checking the docs that cover the changed files against the code, recording new rules where they belong, and committing the fixes. Also the full doc audit at the end of each phase or when the owner asks.
user-invocable: false
---

# Keeping the docs true (ORCHESTRATOR.md, after a merge)

Docs live next to the code they describe (AGENTS.md §4). They are worth something only while they're true, so every full task ends with a doc sync. Docs-only fixes you commit to `main` yourself. A wrong code comment is code: note it as a follow-up for an implementer.

| Run | When | Covers |
|---|---|---|
| **Doc sync** | after a full task (e.g. 6.19, 7.4) merges, before `archive`; for a task split into lettered parts (6.19a-f), once when the last part merges, over the whole task's diff | the docs that cover the files the task changed |
| **Full audit** | end of each phase, or when the owner asks | every doc against the whole codebase and the layout |

## Where knowledge goes

The placement table is AGENTS.md §4; don't keep a second copy here. In short:
- rules for every agent go in AGENTS.md;
- one folder's workings go in its `README.md`, which its `CLAUDE.md` imports;
- a rule that spans folders goes in `.claude/rules/<topic>.md`, with `paths:`;
- procedures go in skills;
- history goes in the archive.

Size limits are in bytes, listed in `AGENTS.md` §4 and enforced by `doc-check.mjs sizes`.

## Doc sync

**Delegate the reading** when more than two docs cover the change: a read-only agent (`Explore`, Light; Standard for parser, storage or points docs) does steps 2 and 3 and returns only findings: doc and line, what it says, what the code does (`file:line`), the suggested wording. Check each finding against the code, then edit and commit yourself. With one or two docs, do it all yourself.

1. **The task's diff.** `BASE` is the first parent of the task's first merge commit (`git log --merges --oneline --grep "<id>"`). Then run `git diff --name-only $BASE..HEAD`. Leave out `tasks/` and the archive.
2. **Docs covering those files.** Run `node ${CLAUDE_SKILL_DIR}/scripts/doc-check.mjs map <changed files...>` (exits 0), or collect manually for each changed file:
   - the `README.md` of its folder or the nearest parent (follow the folder's `CLAUDE.md` import if it points elsewhere);
   - each `.claude/rules/*.md` whose `paths:` lists it: `grep -l "<path>" .claude/rules/*.md`;
   - every other doc that names it or one of its exported functions: `git grep -l -e "<file name>" -e "<exportedName>" -- '*.md' ':!tasks/' ':!docs/archive/'`;
   - skills whose scripts changed, and their `SKILL.md`.
3. **Check each doc against the code.** Run `node ${CLAUDE_SKILL_DIR}/scripts/doc-check.mjs refs` (exits 0 when clean, 1 if broken refs are found; checks backticked paths and symbols in active docs, excluding `tasks/`, `docs/archive/`, `.agents/skills/`, and `ALLOW_REFS` historical/example names). Then for every file path, function name, count, size and status in the covering docs:
   - Does the path exist (`git ls-files <path>`)?
   - Does the name exist (`git grep -w <name> -- src scripts .claude`)?
   - Does the number match (`wc -l`, a count over the data)?
   - Does a claim like "X happens in Y" match what Y's code does now?

   Read the code, not the task report.
4. **New paths for rules.** A file the task added that a rule governs (it reads or writes storage, prices units, parses an import) goes into that rule's `paths:`. If a rule covers it and isn't listed, the rule never loads for it. Run `node ${CLAUDE_SKILL_DIR}/scripts/doc-check.mjs rules` (exits 0 when clean, 1 on unmatched globs or rule-body files missing from `paths:`).
5. **New rules the task established.** Read the task's review artifacts, QA reports, owner decisions and the archive entry you're about to write. Look for:
   - an invariant the code now enforces;
   - an owner decision that changes behaviour;
   - a review or QA finding that would recur if an agent didn't know it;
   - a new coupling ("change X, also change Y").

   Write each one where AGENTS.md §4 puts it, naming the enforcing function. The task history itself goes only in the archive.
6. **Designs.** For each design in `tasks/taskImplDesign/` that this task used and no open task still needs: follow "When the work is finished" in the README there. You decide whether it belongs in `designs/` and write that yourself, reading the code in the codebase as you go, never from memory; a read-only agent then checks it against the code, however few docs there are, and only after that do you delete the original (owner decision 2026-12-23). Also correct anything in `designs/` that the task made untrue.
7. **Plans and lists in `tasks/`** (not the archive). No script checks these. Search them for the task's id and for the files and functions it changed, and read the parking lot's titles. Remove what the task finished or another task now covers, and correct what it made untrue: a size, a count, a pointer, a "waiting for".
8. **Size and duplicates.**
   - Run `node ${CLAUDE_SKILL_DIR}/scripts/doc-check.mjs sizes` (reports line counts against targets as informational, checks byte sizes against `SIZE_LIMITS`, and checks `.claude/skills/<name>/SKILL.md` vs `.agents/skills/<name>/SKILL.md` stub parity; exits 0 when every doc is within its byte limit and parity passes, 1 otherwise). A doc over its byte limit gets split, or loses history that belongs in the archive.
   - If the same fact now sits in two docs, keep it in the one closest to the code and point to it from the other.
9. **Commit and record.**
   - Commit with `docs: sync docs after <id>`, then push.
   - In the archive entry, add a `Docs:` line listing the docs changed, or "no change needed", and where each finished design went. Say who caught each outdated doc, for report 17.20: `Caught by: implementer <docs>; reviewer <docs>; sync <docs>`.
   - Code comments found wrong go into the entry's follow-ups.

Most tasks touch one or two docs. A task that changed nothing documented takes a minute: say so in the `Docs:` line.

## Full audit

Delegate the legwork to a read-only agent (`general-purpose`, Sonnet; or Haiku for a small repo), and check its findings before acting. Start by running the read-only checker (`node ${CLAUDE_SKILL_DIR}/scripts/doc-check.mjs --help` for options including `--repo <path>`):

- `node ${CLAUDE_SKILL_DIR}/scripts/doc-check.mjs sizes` — doc sizes against the line targets and byte limits, and skill stub parity (step 3 & 6);
- `node ${CLAUDE_SKILL_DIR}/scripts/doc-check.mjs rules` — rule `paths:` glob coverage and rule-body file coverage (step 3);
- `node ${CLAUDE_SKILL_DIR}/scripts/doc-check.mjs refs` — backticked paths and symbols across active docs (step 4).

Brief the agent to return a findings list covering:

1. **Inventory.** Every tracked doc (`git ls-files '*.md'`), and every code folder with its file count and line count (`git ls-files src scripts | xargs wc -l`).
2. **Gaps.** A code folder with several files or a few hundred lines and no README, or no `CLAUDE.md` importing one. A cross-folder rule that is written only in code comments or the archive.
3. **Loading.**
   - Every `.claude/skills/<name>/SKILL.md` has a stub in `.agents/skills/<name>/SKILL.md` with the same `name` and `description`, and no stub is left for a removed skill.
   - Each folder `CLAUDE.md` imports a README that exists.
   - Each rule's `paths:` patterns each match at least one file (`git ls-files ':(glob)<pattern>'`).
   - Files a rule's text names are in its `paths:`.
4. **Truth.** Step 3 of the doc sync, run over every doc except `docs/archive/` and the archive; for `tasks/`, step 7.
5. **Placement.**
   - AGENTS.md content that concerns only one folder should move there.
   - Folder-doc content that applies everywhere should move to AGENTS.md.
   - Procedures written in docs should become skills, and history should move to the archive.
6. **Duplication and size.** The same fact in two places, and docs over their size target.

Then fix the docs directly, put code-comment fixes and missing code checks into `tasks/tasks.md`, and tell the owner what changed.

## Checking that docs still load

Run this when the harness or the layout changes. Folder `CLAUDE.md` files and path-scoped rules load only when an agent opens a matching file with Read, Edit or Write (or `cat`/`head` on one file). They load only in the checkout the session started in: over 45 sub-agent runs in sibling worktrees they loaded once (audit 2026-12-21). So briefs list the covering docs (`doc-check.mjs map`).

To test:
1. Put a unique marker string in a temporary rule file (with `paths:` naming one file) and in a temporary folder `CLAUDE.md`.
2. Start a Haiku `openforge-reviewer` that reports, before and after reading one file from each, whether the markers reached it.
3. Delete the markers.

Verified on 2026-12-14 with a Haiku reviewer:
- Both markers reached it as system reminders right after the matching Read.
- In the real layout, each folder `CLAUDE.md` delivered the README its `@` import names, `../` imports included.
- HTML comments were stripped.
- Each rule loaded only for files in its `paths:`.

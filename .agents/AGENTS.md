# OpenForge — Agent Rules & Standards

These rules govern all AI-assisted work in this repository. They are **living standards**: update them when a better pattern emerges from the codebase, not on a schedule.

This file holds only the rules that apply everywhere. Knowledge about one part of the code lives next to that code (§4), and loads by itself when you work there.

---

## 0. Who reads what

- **Sub-agents** (started by the orchestrator with a task brief, usually as an `openforge-*` agent type): this file, your brief, and `.agents/RUNBOOK.md` if you run the app. The sub-agent rules below apply to you.
- **The orchestrator** (the main session the owner talks to): this file plus `.agents/ORCHESTRATOR.md`.
- **Everyone, automatically:** the first time you read or edit a file in a folder that has a `CLAUDE.md`, that folder's `README.md` is added to your context. The first time you read or edit a file that a rule in `.claude/rules/` lists, that rule is added too. Follow them as you follow this file. In Claude Code they only load through the Read, Edit and Write tools (or `cat`/`head` on one file): if you only saw a file in `git diff` or a search, read it before judging it. **Under any other tool** nothing loads by itself: read the `README.md` of each folder you change, and every `.claude/rules/` file whose `paths:` frontmatter lists a file you change.

### Sub-agent rules

- Work only on the branch named in your brief. Commit atomically there (§5); never merge, and never push to `main`.
- Stay inside the scope your brief declares. If the task needs files outside it, stop and report rather than expanding.
- Don't edit `tasks/`, `.agents/`, `CLAUDE.md` or `.claude/` unless your brief says to, and don't spawn other agents.
- **Keep the area docs true.** If your change makes something in the `README.md` of a folder you changed untrue (a file map, an invariant, a coupling), fix that README in the same branch. If a rule in `.claude/rules/` or this file is now wrong, don't edit it: name it and say what changed in your report.
- If you believe the task needs a heavier model (the Heavy tier: a provider's flagship, such as Opus), stop and say why; the orchestrator decides (ORCHESTRATOR.md §1a).
- **Never delete through a junction.** Worktrees link the main checkout's `node_modules` and `raw-data` as junctions. Never run `git worktree add` or `remove` yourself (the orchestrator manages worktrees), and never `rm -rf`, `git worktree remove --force` or otherwise recursively delete a folder that holds one: the delete follows the link into the main checkout (a 6.9c reviewer wiped half of its `node_modules` that way, 2026-12-16). For a scratch parser run use `data-audit`'s `repro-check.mjs`, which manages its own temp folder.
- Report honestly: what you changed, the evidence, check results verbatim, and what you could not verify. Never claim a result you didn't observe.

---

## 1. TypeScript & code structure

- **Prefer explicit types over inference** for all function signatures, props, and data-shape boundaries. `any` is banned; use `unknown` and narrow it.
- **Export types from `src/types/`** — never inline complex type definitions inside component files. The canonical source of truth for domain shapes is `army.ts`.
- **Component files are for rendering only.** Business logic (point calculations, validation, unit lookups, storage, import) belongs in `src/utils/`. Check `src/utils/README.md` before writing a helper: the logic may already exist.
- Component structure, styling and theming rules: `src/components/README.md`.

### Type evolution

- When a new field is needed across **3 or more units**, promote it to the `Unit` interface in `army.ts` (use `?:` if backward-compatible, required if non-nullable for all units).
- Never widen an existing field type (e.g. `number` → `any`). Introduce a proper union instead, following the existing pattern: `number | string` for dice-notation fields like `attacks` and `damage`.
- A change to the `Unit` or `Army` shape also changes what saved armies and imported files must be read into: see the coupling notes in `src/utils/README.md`.

---

## 2. Data

- **`src/data/factions-v3/` is the live unit data;** it is linked in from the owner's private data repo (`warhammerEditionData`) and never committed here. Read `src/data/README.md` before any data work: it covers the unit shape, chapter rosters and the data's known issues.
- The game rules behind the shapes are in `.agents/TABLETOP_RULES.md`. Points are tier-based by total model count, never per model, and a unit never has fewer models than its minimum.
- Ability and rules text is copied verbatim from the source. Nothing is invented.

---

## 3. State and storage

- Army state lives at the top of `OpenForgeApp.tsx` and is passed down as props. **Do not introduce a global store** (Redux, Zustand, Context for army state) without explicit discussion: the current prop-drilling depth is intentional and sufficient at this scale.
- **Saved armies live in the browser's `localStorage`** (there is no backend or account). Every read and write of saved armies goes through `src/utils/storedArmies.ts`, never `localStorage.getItem('armies')` directly: it validates what it reads, backs up stored data before any change that would lose information, and refuses to save when it couldn't. The full rules are in `.claude/rules/persistence.md`, which loads when you open any file that touches storage.

```typescript
// ✅ DO: load and save through storedArmies, inside effects (OpenForgeApp.tsx)
useEffect(() => {
  const storage = getBrowserStorage(window); // null when storage is blocked
  if (storage !== null) void loadArmiesFromStorage(storage).then(applyLoaded); // async; applyLoaded sets isLoaded
}, [applyLoaded]);

// ❌ DON'T: raw access. Skips validation and backups, and throws on the server
const armies = JSON.parse(localStorage.getItem('armies') ?? '[]');
```

---

## 4. Where documentation goes

Put each kind of knowledge in one place, as close to the code it describes as it can be, so an agent gets it when it works there and not otherwise.

| Knowledge | Where | Size |
|---|---|---|
| Rules for every agent in every area: sub-agent conduct, TypeScript, git, what needs review | this file | 13 KB |
| How one folder's code works: file map, data flow, invariants, "change X, check Y" | that folder's `README.md`, plus a `CLAUDE.md` that imports it (`@README.md`) so it loads automatically | 20 KB; aim for 10 |
| A rule that spans folders (storage, points, import) | `.claude/rules/<topic>.md`, with `paths:` frontmatter listing every file it governs | 13 KB |
| A repeatable procedure: checks, scripts, step lists | a skill, `.claude/skills/<role>-<name>/`, plus a discovery stub with the same name and description in `.agents/skills/<role>-<name>/SKILL.md` | |
| 10th edition game rules | `.agents/TABLETOP_RULES.md` | |
| Facts about the game data itself, data research, and checks that read only data | the private data repo: `warhammerEditionData/10th/DATA-NOTES.md`, `warhammerEditionData/docs/`, `warhammerEditionData/.claude/skills/data-checks/` | |
| Running and testing the app | `.agents/RUNBOOK.md` | |
| Why something was done, task history, accepted leftovers | `tasks/TASKS_ARCHIVE.md`, never the area docs | |
| How one function works | a comment on that function | |

Sizes are bytes, not lines, because these docs load into an agent's context every time (owner decision 2026-12-21). `doc-check.mjs sizes` fails when one is over its limit. A folder README is a map: how one module works belongs in that module's header comment.

When writing a rule:

- Write it where §4's table puts it, and update an existing section before creating a new one. Say it once: point to it from elsewhere instead of repeating it.
- Pull a **real example from this codebase**, not a hypothetical, and name the function that enforces it.
- State the **why**, not just the what.
- A new rule is warranted when a pattern appears in **3 or more files**, when the owner decides something, or when the same review or QA finding surfaces twice.

---

## 5. Git Discipline

Every commit made by an AI agent in this repository must follow this format:

```
<imperative summary line, ≤72 chars>

<optional body — what changed and why, wrapped at 72 chars>

[Model: <model name>]
```

### Rules

- **Commit atomically.** One logical change per commit. Do not bundle unrelated edits.
- **Always stage specific files** (`git add <file> <file>`). Never `git add .` or `git add -A` without first running `git status` to verify exactly what is staged.
- The `[Model: ...]` line is the **final line** of every commit message. It records which model authored the commit for traceability — it is not an assertion of correctness. Name the model that actually did the work at the time, e.g. `[Model: Claude Sonnet 5]` (see model currency in `ORCHESTRATOR.md`, routing policy §0).
- Code changes are reviewed before they merge: see `ORCHESTRATOR.md` §7 (Code Review Gate).

```bash
# ✅ DO: targeted staging, atomic commit, model tag
git status
git add src/utils/armyIO.ts src/components/NewArmyModal.tsx
git commit -m "feat: add Import Army from JSON flow to army creation

Parses and validates pasted army JSON in src/utils/armyIO.ts and
adds the import textarea to NewArmyModal.

[Model: Claude Sonnet 5]"

# ❌ DON'T: bulk-stage, vague message, no model tag
git add .
git commit -m "stuff"
```

### What needs a task branch

| Change | Route |
|---|---|
| Docs only: `.md` files (`AGENTS.md`, `tasks.md`, the archive, READMEs, folder `CLAUDE.md` files, `.claude/rules/`), and agent or skill markdown under `.claude/` with no scripts | Commit directly to `main`; no PR |
| Anything touching code, data, scripts, dependencies or config (`src/` apart from its `.md` files, `src/data/`, `scripts/`, scripts under `.claude/`, `package.json` and lockfile, `tsconfig.json`, `.gitattributes`, lint or build config), including moving, renaming or deleting such files: a move can change what the build compiles | A sub-agent implements it on a task branch, and it merges through the review gate in `ORCHESTRATOR.md` §7 |

- **The orchestrator plans and coordinates; it does not implement.** It never authors code changes as part of its own work.
- **Case-by-case exception:** the owner may tell the orchestrator in chat to make a specific small change itself instead of spawning a sub-agent. That permission covers only the change named, does not carry over to later changes, and the change still follows the routing in the table above.
- **No pull requests or branch protection** (owner decision 2026-12-16; task 7.2 dropped). Code changes go through a task branch and the review gate (`ORCHESTRATOR.md` §7), and the orchestrator merges locally and pushes once the gate passes. The GitHub CLI isn't needed.

---

## 6. Tests

**Every change that introduces or changes logic ships tests for it, in the same branch** (owner decision 2026-12-15). Logic means pure functions in `src/utils/` and `src/hooks/`, the parser and its helpers in `scripts/`, import and storage handling, and points maths. A change without them doesn't pass review (`ORCHESTRATOR.md` §7). UI-only and docs-only changes are exempt; moving logic out of a component into `src/utils/` is not UI-only.

- **Framework and command:** Vitest (config `vitest.config.mts`). `npm test` runs every test once; CI runs it on every push. Details in `.agents/RUNBOOK.md`.
- **Where:** next to the code they cover, as `<name>.test.ts` in the same folder: `src/utils/unitUtils.ts` is tested by `src/utils/unitUtils.test.ts`. Import `describe`, `it` and `expect` from `vitest`.
- **What:** the behaviour the change adds or alters, including the edge cases it handles (boundaries such as a unit's minimum size, invalid or hostile input, empty data). A bug fix adds a test that fails without the fix.
- **How:** fast and deterministic. No browser, network or real `localStorage`: pass a small fake `Storage` to functions that take one (`loadArmiesFromStorage`, `saveArmiesToStorage`). Build inputs in the test, or read a few real units from `src/data/factions-v3/` when the shape matters.
- **Don't weaken a test to make a change pass.** If the change alters intended behaviour, update the test and say why in the commit. If writing a test exposes a bug outside your scope, don't fix it: report it with the failing input.
- **Report** the `npm test` summary line (files and tests passed) with your other checks.

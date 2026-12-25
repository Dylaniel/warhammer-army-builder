# OpenForge — Agent Rules & Standards

These rules govern all AI-assisted work in this repository. They are **living standards**: update them when a better pattern emerges from the codebase, not on a schedule.

This file holds only the rules that apply everywhere. Knowledge about one part of the code lives next to that code (§4), and loads by itself when you work there.

---

## 0. Who reads what

- **Sub-agents** (started by the orchestrator with a task brief, usually as an `openforge-*` agent type): this file, your brief, and `.agents/RUNBOOK.md` if you run the app. The sub-agent rules below apply to you.
- **The orchestrator** (the main session the owner talks to): this file plus `.agents/ORCHESTRATOR.md`.
- **Everyone: read the docs that cover your files** before you change or judge them, and follow them as you follow this file: the folder's `README.md`, and every `.claude/rules/` file whose `paths:` lists the file. Your brief should list them; if it doesn't, `node .claude/skills/orchestrator-doc-sync/scripts/doc-check.mjs map <files>` prints them. Don't rely on them loading by themselves: Claude Code adds them only in the checkout the session started in, and only through Read, Edit and Write (or `cat`/`head` on one file), so in a task worktree they don't load (1 of 45 runs, audit 2026-12-21). No other tool loads them.

- **Everyone: map a big source file before reading it.** `node scripts/code-outline.mjs <file>` lists its functions, types and tests with line ranges, and `--symbol <name>` prints one in full (it also finds functions nested too deep for the outline). Then read only the ranges you need. It doesn't replace reading what you change or review: read those parts in full.

### Sub-agent rules

- Work only on the branch named in your brief. Commit atomically there (§5); never merge, and never push to `main`.
- Stay inside the scope your brief declares. If the task needs files outside it, stop and report rather than expanding.
- Don't edit `tasks/`, `designs/`, `.agents/`, `CLAUDE.md` or `.claude/` unless your brief says to, and don't spawn other agents.
- **Design documents** (owner decision 2026-12-23). The agent that designs a task never builds it. If your brief names a design in `tasks/taskImplDesign/`, build from it but don't edit it: where it is wrong or can't work, stop and say so in your report. Write one only if your brief asks for a design. Never delete, move or rename a design, and never write in `designs/`: the orchestrator does that. Rules: `tasks/taskImplDesign/README.md`.
- **Answer for the docs** (owner decision 2026-12-23). When your change is done, run `node .claude/skills/orchestrator-doc-sync/scripts/doc-check.mjs map <changed files>` and read each doc it lists against your change. Your report gives every one a line: "changed", "read, still true", or "now wrong: <what>". Fix a folder `README.md` in the same branch (a file map, an invariant, a coupling). Don't edit `.claude/`, `.agents/` or `designs/`: report what is wrong there. If you changed a count, a size or a name, also search the docs for the old one with `git grep`, because `map` can't find those.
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
- Never widen an existing field type (e.g. `number` → `any`). Introduce a proper union instead, following the existing pattern: `Characteristic` (`number | string | null`, `null` for unknown) for statline and weapon values.
- A change to the `Unit` or `Army` shape also changes what saved armies and imported files must be read into: see the coupling notes in `src/utils/README.md`.

---

## 2. Data

- **`src/data/factions-v3/` is the live unit data;** it is linked in from the owner's private data repo (`warhammerEditionData`) and never committed here: git hooks and CI block it, and you never bypass them. Read `src/data/README.md` before any data work: it covers the unit shape, chapter rosters and the data's known issues.
- The game rules behind the shapes are in `.agents/TABLETOP_RULES.md`. Points are tier-based by total model count, never per model, and a unit never has fewer models than its minimum.
- Datasheet ability and rules text is copied verbatim from the source. Nothing is invented. The Reference tab is the exception: its 11th edition guide is our own short summaries with section citations, never copied wording.

---

## 3. State and storage

- Army state lives at the top of `OpenForgeApp.tsx` and is passed down as props. **Do not introduce a global store** (Redux, Zustand, Context for army state) without explicit discussion.
- **Saved armies live in the browser's `localStorage`** (no backend, no accounts). Every read and write goes through `src/utils/storedArmies.ts`, never `localStorage` directly: it validates, backs up before any lossy change, and refuses to save when it couldn't. Full rules: `.claude/rules/persistence.md`.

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
| Facts about the game data itself, data research, and checks that read only data | the private data repo, starting at `warhammerEditionData/AGENTS.md`: `warhammerEditionData/10th/DATA-NOTES.md`, `warhammerEditionData/docs/`, `warhammerEditionData/.claude/skills/data-checks/` | |
| Running and testing the app | `.agents/RUNBOOK.md` | |
| Why a part of the app is built the way it is, when that is too long for a README or a comment | `designs/`, written only by the orchestrator, after the work is finished | |
| The design of a task that isn't finished | `tasks/taskImplDesign/` | |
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

```
<imperative summary line, ≤72 chars>

<optional body: what changed and why, wrapped at 72 chars>

[Model: <the model that actually did the work, e.g. Claude Sonnet 5>]
```

- **Commit atomically:** one logical change per commit.
- **Stage specific files** (`git add <file> <file>`), never `git add .` or `-A` without checking `git status` first.
- The `[Model: ...]` line is the **final line** of every commit message.

### What needs a task branch

| Change | Route |
|---|---|
| Docs only: `.md` files (`AGENTS.md`, `tasks.md`, the archive, READMEs, folder `CLAUDE.md` files, `.claude/rules/`), and agent or skill markdown under `.claude/` with no scripts | Commit directly to `main`; no PR |
| Anything touching code, data, scripts, dependencies or config (`src/` apart from its `.md` files, `src/data/`, `scripts/`, scripts under `.claude/`, `package.json` and lockfile, `tsconfig.json`, `.gitattributes`, lint or build config), including moving, renaming or deleting such files: a move can change what the build compiles | A sub-agent implements it on a task branch, and it merges through the review gate in `ORCHESTRATOR.md` §7 |

- The owner may let the orchestrator make one specific small code change itself. That covers only the change named.
- **No pull requests or branch protection** (owner decision 2026-12-16): the orchestrator merges locally and pushes once the gate passes.

---

## 6. Tests

**Every change that introduces or changes logic ships tests for it, in the same branch** (owner decision 2026-12-15). Logic means pure functions in `src/utils/`, `src/hooks/` and `src/editions/`, the parser and its helpers in `scripts/`, import and storage handling, and points maths. A change without them doesn't pass review (`ORCHESTRATOR.md` §7). UI-only and docs-only changes are exempt; moving logic out of a component into `src/utils/` is not UI-only.

- **Framework and command:** Vitest (config `vitest.config.mts`). `npm test` runs every test once; CI runs it on every push. Details in `.agents/RUNBOOK.md`.
- **Where:** next to the code they cover, as `<name>.test.ts` in the same folder: `src/utils/unitUtils.ts` is tested by `src/utils/unitUtils.test.ts`. Import `describe`, `it` and `expect` from `vitest`.
- **What:** the behaviour the change adds or alters, including the edge cases it handles (boundaries such as a unit's minimum size, invalid or hostile input, empty data). A bug fix adds a test that fails without the fix.
- **How:** fast and deterministic. No browser, network or real `localStorage`: pass a small fake `Storage` to functions that take one (`loadArmiesFromStorage`, `saveArmiesToStorage`). Build inputs in the test, or read a few real units from `src/data/factions-v3/` when the shape matters.
- **Don't weaken a test to make a change pass.** If the change alters intended behaviour, update the test and say why in the commit. If writing a test exposes a bug outside your scope, don't fix it: report it with the failing input.
- **Before you report,** run `npm run verify` (every check at once; `.agents/RUNBOOK.md`) and include its output.

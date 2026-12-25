# OpenForge — Task List

> **For AI agents and human contributors alike.** This is the canonical list of **open** work.
> Completed, verified tasks live in [`TASKS_ARCHIVE.md`](TASKS_ARCHIVE.md). Read it only when an open task points you there.
>
> **Status legend:** `[ ]` todo · `[/]` in progress · `[x]` done (stays here only until archived)
>
> **Rules for this file**
> - Task numbers: see Process decisions (from 8.00 on: two decimal places, primary tasks in the tenths place, subtasks in the hundredths).
> - Keep each task entry to about five lines: what, why, acceptance criteria, pointers. QA narratives, defect logs and fix histories go in commit messages and the archive, not here.
> - This file loads at the start of every orchestrator session: keep it to current state. A large batch that isn't being worked on has its own file, and history goes to the archive.
> - **Designs.** The design of an unfinished task goes in `tasks/taskImplDesign/`, and the task names the file. Its README says which tasks need one, who writes it, and how the orchestrator moves what is worth keeping to `designs/` and clears the rest away.
> - A task moves to the archive once **verified**: merged to `main`, its QA verdict recorded (or explicitly waived), any unfinished work found along the way split into its own task, and any owner decision moved into **Decisions** below. The orchestrator makes the move in the same commit that records the merge.
> - Each open batch has a `## Batch X …` header above its tasks and a `---` + `**Batch X (end)**` footer below them (the `---` keeps `of-git.mjs archive` from eating the footer when archiving a batch's last task).

---

## Start here

State on 2026-12-24: 21.70, the permanent print check, is merged and archived, so everything from here on is checked with it. 11.56 (11th edition) is half done and waits its turn.

**Batch 17 is running.** 20.40 (two small screen changes) is merged. The owner agreed to the screen of 20.00 (2026-12-24), so the design is settled. **20.10 (choosing) is merged** in both repos, and the app's data branch has it. **20.20 (effects and prices) is in progress** on branch `task-20.20-crucible-effects` in both repos (it contains `task-20.20-crucible-app`): it is built and pushed, but not reviewed; what is left stands in its entry below. 20.30 follows. The 21 faults 21.70 found are in the tasks of Batch 18 (owner, 2026-12-24). That batch comes from the full audit against print (21.60): findings in [`21.60-audit-log.md`](21.60-audit-log.md), values in the data repo, `docs/21.60-print-audit.md`.

**Order of work**

1. **Batch 17**, picks and prices for the [Crucible] characters: 20.20, 20.30. Plan: [`batch-17-crucible.md`](batch-17-crucible.md).
2. **Batch 21**, mechanical git/CI guards, guard and checker soundness, and verified audit fixes: 23.00–23.40 (`23.00` may start as soon as `20.20` merges).
3. **Batch 18**, the other faults where 10th edition differs from print, in this order: 21.00 (prices, sizes, statlines), 21.20 (missing weapons and options), 21.10 (limits), 21.80 (weapon numbers), 21.30 (rules), 21.40 (missing units), 21.90 (limits that hold). Plan: [`batch-18-10th-print-faults.md`](batch-18-10th-print-faults.md). Read its section "Code this batch makes obsolete" first.
4. **Batch 8**, 11th edition, approved as a whole (merge each task once its gate and CI pass): 11.56 (half done), 11.58, 11.57, 11.59, 11.30, 11.40, 11.60, 11.70 and last 11.52. All of the data comes before the app work that reads it. Plan, decisions and where 11.56 stands: [`batch-8-11th-edition.md`](batch-8-11th-edition.md). Then **21.50** (10th edition enhancements), which needs 11.42's picker.
5. **Batch 14**, reports and the fix pass: 17.00, 17.10, 17.20, 17.30.

The order of 1 to 4 is the owner's (2026-12-22, 23 and 24).

**Where things are** (live branches and free/dirty state: run `node .claude/skills/orchestrator-merge/scripts/of-git.mjs status` and, in the data repo, `git worktree list`; static link notes below, folders in `C:/Users/xboxl/projects/warhammerProject/`):

| Folder | Static role / link |
|---|---|
| `warhammer-army-builder` | App main checkout |
| `openforge-wt` | Paused 11th edition work until `23.40`; relink data after merging `main` |
| `openforge-wt2` | Linked to `warhammerEditionData-wt10` (10th parser work) |
| `openforge-wt3` | Data links point at main data repo below; relink before 10th parser work |
| `warhammerEditionData/warhammerEditionData` | Private data repo; app reads 10th data from its branch `task-11.56-all-factions` (merge data `main` into it after every data merge) |
| `warhammerEditionData-wt10` | Data worktree for 10th parser work (agent guard blocks deleting it) |
| `warhammerEditionData-wt` | Paused 11th edition checker until `23.40` |

**10th edition rules questions already looked up:** data repo `docs/10th-open-questions-lookup.md`, only on branch `task-11.56-all-factions`, so read it in the main data folder above.

**`git stash list` shows two entries** from March 2026. They hold only old `.next` build files; ignore them.

## Waiting on the owner

These block nothing.

- **One faction pack, when convenient:** Orks 1.2 (26 August 2026; perhaps only Legends units). The owner has the direct link; whether it still opens is unknown. Space Marines and Adeptus Custodes have no pack on the official site, only an 11th edition Codex, and nothing more is needed for them.
- **Defaults they can change any time:** three display choices, in [`parking-lot.md`](parking-lot.md).

---

## Open work, by batch

Tasks run in the order listed; numbering is in Process decisions.

## Batch 17 — picks and prices for [Crucible] characters

Plan, causes and rules: [`batch-17-crucible.md`](batch-17-crucible.md), which also holds 20.30 until it starts. Design: [`taskImplDesign/20.00-crucible-characters.md`](taskImplDesign/20.00-crucible-characters.md). Four entries wait in [`known-issues.md`](known-issues.md).

- [/] **20.20 Effects and prices** *(High tier: schema and points maths; review + data QA)*
  - What each pick does (abilities, statline, keywords, weapons it brings), the prices, the step from the third weapon on, and taking off picks that a click has made impossible. Shown in today's layout. The unit's own `abilities` then hold only the archetype's.
  - Data and app merge together: with the data alone, the text of a picked ability would vanish. One branch in each repo, in steps: types and parser; the app's functions and screens; `crucible-check` extended to prices, statlines, keywords, weapon profiles and texts, by an agent that reads only the page.
  - Also the points under "For 20.20" in the design's "Settled for 20.10", and the bolt pistol fault in `known-issues.md`.
  - Done when every price, statline change, keyword and weapon profile is compared with the saved rules page.
  - **State (2026-12-24, evening):** built on `task-20.20-crucible-effects`, app `77bc674` and data `91a1766`, both pushed. Worktrees: `openforge-wt2` and `warhammerEditionData-wt10`. `openforge-wt3` holds `task-20.20-crucible-app` (`f8faf8b`, local only), which is contained in it.
  - **Checked on app `ce9ac3a`** (the tip only adds docs from `main`): `verify -- --data` 8 of 9, tests fail (next point); `crucible-check` 7 new lines, all wrong (below); `print-check` 0 new; `integrity` 0. By the implementer: the five worked examples come out right, 90 units changed and none outside [Crucible], no limit or option id changed, `repro-check` 35 of 35 with the 7 known errors.
  - **Open: 5-second test timeouts under load.** `npm test` alone passes on both `main` (107 files, 2,546 passed) and `77bc674` (112 files, 2,659 passed), and CI on `77bc674` is green; load-flakiness is fixed separately in `20.21`.
  - **Open: pre-review Crucible & checker fixes.** 7 wrong `"Feel No Pain 3+"` lines in `crucible-check` (data repo, page-only agent); verified `20.10` bugs (`crucibleLimits.ts`, `crucibleRead.ts:isHidden`, `crucible.ts` givers & `once` weapons); `crucible-compare.mjs` `onlyLeftOver`/`warns` false passes.
  - **Then:** review, data QA, merge (data `main` first, then into `task-11.56-all-factions`, `npm run link:data`, then the app).
  - **For the reviewer:** `corrections.ts` marks an ability row as used through a getter, and Batch 18 reuses it; `typeWargear.property.test.ts` no longer checks "price changed" for these characters; no text correction was seen failing against the old code.
  - **For QA:** uneven BSData markup in some Leader lists (`^^**`), line breaks in corrected texts, values in ability names, the INV column, Leader of Skyrunner and Martial Agent.
  - **At the doc sync:** `.claude/rules/points-and-unit-size.md` lacks the weapon step and says a count over a limit is kept, which no longer holds for copies a click pushes over on these characters; the bolt pistol entry leaves `known-issues.md`; `scripts/bsdata/README.md` is at 19,981 of 20,000 bytes.

---

**Batch 17 (end)**

## Batch 21 — guards, checker soundness and audit fixes

Pre-approved (2026-12-24) from the independent audit since `cc97580b` / `49f7dfb4`. Every fix ships a regression test that fails without the fix and passes with it.

- [ ] **23.00 Mechanical git hooks, CI test visibility and validator fail-closed** *(High: scripts and hooks; review, then script QA)*
  - Add `.githooks/commit-msg` and the `main` non-`.md` guard in `.githooks/pre-commit` (mirrored in data repo); update `scripts/install-hooks.mjs` and `of-git.mjs sync` (`[Model: ...]`).
  - Fix `parse-bsdata.ts` (`--validate` exits non-zero on schema errors, aligned with `repro-check.mjs` for the 7 known non-schema errors; schema before writing; array guard), `validate.ts`, `repro-check.mjs` (capped output fails, `finally` cleanup unlinking `node_modules` first), and `schemaDrift.test.ts` (enum literals and types).
  - Remove `HAS_REAL_DATA` from synthetic-only tests in `storedArmies.test.ts`, `armyImport.test.ts`, and `storedArmyHydration.test.ts`; report skipped test counts in `verify.mjs`.
- [ ] **23.10 Harden `agent-guard` and `check-no-game-data`** *(High: safety scripts; review, then adversarial QA)*
  - Close verified bypasses in `scripts/agent-guard/` (`rules.mjs`, `antigravity.mjs` shell flag, `paths.mjs` `11th/faction-packs/`) and `scripts/check-no-game-data.mjs` (blocked dirs at any depth, 11th source/report JSON shapes), with blocked + allowed test rows.
- [ ] **23.20 Fix `print-check` false passes, `profilesOf` `<infoGroup>` loss and `unit-find` links** *(High: 10th parser and `data-checks`; review + data QA)*
  - App: `scripts/bsdata/common.ts` `profilesOf()` traverses `<infoGroups>` / `<infoLink type="infoGroup">` and prunes `print-differences/weapons.json`.
  - Data: `print-walks.mjs:judge()`, `print-text.mjs:sameText()`, `print-check-abilities.mjs`, `print-check-points.mjs`, and `unit-find-json.mjs` cross-folder `eligible_bodyguard_ids`.
- [ ] **23.30 Fix verified app-core bugs** *(High: persistence, Battle Mode, Reference, wargear and UI; review + browser QA)*
  - Roster predicate symmetry (`rosterLoader.ts`, `armyImport.ts`); `chapterOverlays.ts` array/prototype guards; `rulePhases.ts` 4 false-phase hiding bugs; `referenceData.ts` search (`timing`, `cpCost`, `Munitorum` typo); `typeWargear.ts`/`unitChanges.ts` ghost picks after drop-to-0; `useId()` and modal hygiene; `pointTiers.ts`/`unitUtils.ts` tier guards.
- [ ] **23.40 Fix 11th-edition parser and checker bugs on `task-11.56` branches** *(High: 11e pipeline and checker; review + data QA)*
  - Run on `openforge-wt` and `warhammerEditionData-wt` before `11.56` merges: `output.ts` protect `11th/faction-packs/`; `notation.ts` `titleCase`/`parseTag`; `check-11e` real producer shapes; `FORMAT.md` then 3 shared `kdcLimits.ts`/`composition.ts` bugs; `printedRules.ts`, `printedText.ts`, `invulnerable.ts`, `nulls.ts`, `build.ts`, `check-11e-sources.mjs`.

---

**Batch 21 (end)**

## Batch 14 — reports and the fix pass

Asked for by the owner on 2026-12-22, in this order, after Batch 8 and 21.50. Reports recommend only: they change no code, agent rules, skills or settings.

- [ ] **17.00 Report: gaps** *(report only)*: what is missing or weak in the app, the data for both editions, the tests and the plan, ranked by effect on users.
- [ ] **17.10 Parking-lot check and fix-pass task**: a fresh sub-agent (sonnet, high) that has seen none of the earlier work checks every item in `parking-lot.md` against the current code. Real issues become one fix-pass task here (verified differences from the rules are already tasks, in Batch 18); finished or irrelevant ones go; the owner's questions and ideas stay, each with a recommendation. **Show the owner the fix-pass task before starting it.**
- [ ] **17.20 Report: how the agents work** *(report only)*: where the process wastes effort, with 11.55 as the case study: which agent runs found real problems, and what could have been caught earlier or cheaper. Don't recommend dropping independent review or QA just to save usage. Later evidence: 11.11 (three reviews of wording until the criterion asked for correct entries, not just present ones) and 11.56 (parser and checker agreed on a wrong rule). Saved evidence: data repo `docs/17.20-evidence/` (context audit, usage audit, Antigravity trial, 11.55 QA notes), on branch `task-11.56-all-factions`; and who caught outdated docs, in the archive's `Docs:` lines from 22.00 on.
- [ ] **17.30 Report: other languages** *(report only)*: the app will have to run on hardware not yet named. State assumptions, show how the answer changes with the target, and ask. Compare TypeScript in a native shell, a shared core in another language, and a full rewrite, from current sources.

---

**Batch 14 (end)**

## Parking Lot

Unscheduled findings, ideas and open questions are in [`parking-lot.md`](parking-lot.md). Read it when planning a batch, or when a change touches wargear limits, the parser or the modals.

---

## Decisions

Owner rulings that constrain future work. Do not "fix" anything listed here without discussion.

### Product decisions

- **Tier round-up is intended.** Any total within each model group's min/max can be built; a total that isn't a priced squad size pays the next tier up. Never limit units to the priced sizes. *(2026-08-05)*
- **A unit can never have 0 models**, only its minimum size or more. *(2026-12-13)*
- **The rules are always followed; points are the only exception.** What the rules forbid can't be added or chosen, and picks that a click makes impossible are taken off at once, with a line that names them. Don't ask the owner whether to follow a rule. The army's own points limit stays a warning, because having to remove a unit before adding another is a nuisance. *(2026-12-24)* How the orchestrator applies it: something still missing (a required pick, a Warlord) stays a warning, since nobody can build a unit or army in one click; a saved or imported army that breaks a rule loads whole, with a warning, and can't be made worse. Tasks: 20.20, 20.30, 21.90, 11.40, 11.42.
- **4,000 points is the ceiling for any army**, the one hard points limit. The army's own points limit is only a warning. *(2026-12-14)*
- **`Max Point Tester` stays** in `src/data/units.json`, so the over-points warning can be tested. Before a public launch, put it behind a dev-only flag; don't delete it. *(2026-12-14)*
- **Wargear uses counters**, one per item per *type* of model (the unit's leader, its main models), defaults included; checkboxes only where the type is a single model. The model is the official app's Infernus Squad screen. *(2026-12-17; why: `designs/8.00-wargear-by-model-type.md`)*
- **A required wargear choice with no default stays unpicked**, with a warning that never blocks. Where print says what the unit starts with, that is the default. A chosen option that later leaves the data goes back to unpicked. *(2026-12-16, 2026-12-22)*
- **Wargear limits that BSData writes as modifiers count like any other limit** (a second special weapon at 10 models, an option lost once another is taken). *(2026-12-16)*
- **Sub-factions.** A faction that belongs to a larger one is its sub-faction: Ultramarines and the other chapters are sub-factions of Space Marines. Army creation asks for the faction, then the sub-faction if there is one, then the detachment. *(2026-12-13)*
- **Saves and exported files hold only the army's own choices**, never datasheet content or prices. A unit is known by its datasheet id and keeps its name. Export, import and export again must lose nothing. *(2026-12-14; why: `designs/6.19-stored-army-references.md`)*
- **Armies follow the data.** A saved army shows today's points and stats; a chosen option that no longer exists goes back to the default. *(2026-12-14)*
- **One readable save format.** Compression, one-letter keys, unlabelled lists and IndexedDB for armies were rejected. Saves from before 6.19 are not supported, because every army so far is test data. Once the app is live, saved armies must keep loading. *(2026-12-21)*
- **Importing always creates a new army**, even from the same file twice. Armies can be copied and pasted, or saved and loaded as JSON files. *(2026-12-13, 2026-12-14)*
- **A save that would overflow browser storage is refused with a warning**, not after the fact. An early warning must rest on a careful estimate and say so, showing current use and the expected limit. *(2026-12-14)*
- **Backups of unreadable saves** are listed on the Profile tab, to download or delete one by one. Never delete them automatically. *(2026-12-16)*
- **Deleting asks first when it loses work.** An army always asks; a unit asks only when it was changed from how it is added, or when its datasheet is missing. The question always appears in the same spot, in the centre of the screen: it names what is deleted, everything is centred, and "DELETE" stands above a slightly larger "CANCEL". *(2026-12-23)*
- **The app has no users yet**, so a change to how armies are saved needs no conversion of old saves. An army has a `note`; the idea of a "source" is dropped. Its card in the list shows at most three lines of the note, its own screen all of it. *(2026-12-23)*
- **Notices stay until dismissed**, and each shows only on the app tab it concerns. *(2026-12-16)*
- **Duplicate datasheets stay in the data**, so saved armies with either id still load; the picker lists identical ones once. *(2026-12-16)*
- **Dark mode is the default**, also in screenshots, and the green create buttons use the darker fill and lighter outline of the points counter and delete buttons. *(2026-12-19)*
- **All game data lives in the private repo** `Dylaniel/warhammerEditionData`. The public repo holds only code and a little made-up data for CI. *(2026-12-21)*
- **11th-edition decisions** are with the plan they constrain: [`batch-8-11th-edition.md`](batch-8-11th-edition.md). Read them before any 11th-edition work.

### Process decisions

- **No pull requests or branch protection.** Code goes through a task branch and the review gate, and the orchestrator merges locally and pushes. The GitHub CLI isn't needed. *(2026-12-16)*
- **Every change to logic ships tests** (Vitest) next to the code, or it doesn't pass review. UI-only and docs-only changes are exempt. *(2026-12-15)*
- **Each batch ends with a proposal for the next one**, and with how much open work is left and whether the list is running out, for the owner to approve. *(2026-12-16)* [`known-issues.md`](known-issues.md) is gone through with the owner then too, and no entry stays behind. *(2026-12-22)*
- **Task numbers, from 8.00 on,** always have two decimal places. A batch takes the next whole number after the highest one used. The tenths number its primary tasks (8.10, 8.20), the hundredths the subtasks of a large one (8.11, 8.12), typically four or fewer. A subtask stands right after its primary task and is archived when it merges; the primary task goes after its last subtask. Older tasks keep their ids (6.9b). *(2026-12-17)*
- **This project gives up artifacts, workflows and `/loop` self-pacing** to keep their tools out of context; implementers have no browser. *(2026-12-21)*
- **Ask the owner only what is theirs to choose:** how the app behaves, scope and risk. They know no 11th edition and little 10th, so look rules questions up first and never ask them to check a card. Don't ask again for work already approved. *(2026-12-22)*
- **No Opus sub-agents** until the owner decides that a collected set of questions is worth it. High effort is fine for research. *(2026-12-22)*
- **No more folders on the owner's machine:** no new worktrees or shared temp folder beside the repos. Reuse the free worktrees listed in Start here, and keep scratch files in the session's own scratchpad, without copies of `raw-data`. *(2026-12-23)*
- **No autonomous restarts:** no scheduled resumes, cron jobs or wake-ups unless the owner asks. *(2026-12-22)*
- **Zero "trivial edit" exemption** (Decision 1): any change to `.ts`, `.tsx`, `.js`, `.mjs` or `.json` (incl. comments, test helpers, `doc-check.mjs`, `known-validate-errors.json`, `print-differences/*.json`) requires a task branch and review gate unless the commit quotes an explicit owner waiver; enforced by `.githooks/pre-commit`. *(2026-12-24)*
- **Mechanical commit-message enforcement** (Decision 2): `.githooks/commit-msg` rejects commits without `[Model: ...]` as the final non-empty line or non-merge subjects over 72 chars, in both repos. *(2026-12-24)*
- **No opaque leftover/ignored counters in checkers** (Decision 3): `print-check`, `crucible-check` and `check-11e` must fail or break down every non-zero skipped/leftover count by unit and cause, with no silent forgiveness of self-violated limits or `min > max`. *(2026-12-24)*
- **No fabricated producer shapes in checker tests** (Decision 4): tests for checkers consuming repo parser/builder output must invoke the real producer on minimal synthetic raw input. *(2026-12-24)*
- **Import/reload predicate symmetry & prototype-safe JSON** (Decision 5): import guards (`isKnownRoster`, `sanitizeStoredUnit`) match storage reload (`loadRoster`, `toStoredUnit`); every JSON/Record parser in `src/` (incl. `src/editions/`) rejects arrays and `__proto__`/`constructor`/`prototype` keys. *(2026-12-24)*
- **Public CI runs all synthetic persistence/import tests** (Decision 6): only real-data-only tests stay behind `HAS_REAL_DATA`; synthetic unit tests never skip on public CI. *(2026-12-24)*


### Intentional Out-of-Scope Decisions

The following items appeared in earlier planning but have been **deliberately scoped out**. Do not re-implement them without explicit discussion.

| Item | Rationale |
|---|---|
| Hard points enforcement (blocking) | App warns but never blocks when an army goes over its own points limit. Homebrew flexibility is a core project value. The one exception is the 4,000-point absolute ceiling (Decisions, 2026-12-14). |
| Faction filter UI in unit picker | Faction is set at army creation and filters automatically. A separate UI adds complexity for no standard-play gain. Revisit if a homebrew/Allied category is added. |
| Category name overhaul | `Characters / Battleline / Dedicated Transports / Other Datasheets / Allied Units` deliberately matches the official GW app's terminology. |
| Multi-resolution / responsive layout | The 390×844 phone shell is the primary design target. Desktop works even if imperfect. Not a current priority. |

---

## Project facts

Context that shapes decisions but isn't a task. Keep it current.

- **The GitHub repository is public** (`Dylaniel/warhammer-army-builder`). Anything committed, including these docs, is world-readable.
- **Licensed under GPLv3 or later** (owner's choice, 2026-12-13; text in `LICENSE`, notice in `README.md`). Anyone may reuse and change the code, but what they distribute from it must be GPL too. It covers only the project's own code, never Games Workshop material or BSData-derived data.
- **10th-edition data moved to private `Dylaniel/warhammerEditionData` (2026-12-21).** The working tree contains zero GW/BSData game data; local dev links `warhammerEditionData/10th/` via `npm run link:data` and public CI uses `src/data/fallback/`. Older public git commits still retain historical `factions-v3/` unless history is rewritten with explicit owner approval. Its `10th/raw-data/` may be the only usable BSData copy left (the November 2026 DMCA notice removed the originals), so never run `scripts/fetch-data.js`.
- **Not yet deployed.** Vercel isn't connected (low priority, owner 2026-12-16). The app is static, with no backend or environment variables, so it needs no special configuration when it is. Vercel's free Hobby plan is for non-commercial use only.
- **10th edition data is final.** The game has moved to 11th edition, so 10th-edition points and stats no longer change upstream. The 11th-edition plan is `batch-8-11th-edition.md`.
- **No accounts or server.** Armies live in each user's browser `localStorage`; moving between devices relies on 6.7's import and export.

## Completed work

Everything numbered below 20.00 that isn't listed as open above, and 21.60 and 22.00, is done or was dropped: `TASKS_ARCHIVE.md` has the merge and QA record.

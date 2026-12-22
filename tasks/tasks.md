# OpenForge — Task List

> **For AI agents and human contributors alike.** This is the canonical list of **open** work.
> Completed, verified tasks live in [`TASKS_ARCHIVE.md`](TASKS_ARCHIVE.md). Read it only when an open task points you there.
> Earlier planning history: `docs/archive/REASSESSMENT.md` (2026-06-12) and `docs/archive/prd.md`.
>
> **Status legend:** `[ ]` todo · `[/]` in progress · `[x]` done (stays here only until archived)
>
> **Rules for this file**
> - Task numbers: see Process decisions (from 8.00 on: two decimal places, primary tasks in the tenths place, subtasks in the hundredths).
> - Keep each task entry to about five lines: what, why, acceptance criteria, pointers. QA narratives, defect logs and fix histories go in commit messages and the archive, not here.
> - This file loads at the start of every orchestrator session: keep it to current state. A large batch that hasn't started gets its own file, and history goes to the archive.
> - A task moves to the archive once **verified**: merged to `main`, its QA verdict recorded (or explicitly waived), any unfinished work found along the way split into its own task, and any owner decision moved into **Decisions** below. The orchestrator makes the move in the same commit that records the merge.
> - Each open batch has a `## Batch X …` header above its tasks and a `---` + `**Batch X (end)**` footer below them (the `---` keeps `of-git.mjs archive` from eating the footer when archiving a batch's last task).

---

## Decisions

Owner rulings that constrain future work. Do not "fix" anything listed here without discussion.

### Product decisions

- **Tier round-up is intended.** Any total within each model group's min/max is buildable; a total that isn't a priced squad size pays the next tier up. Never hard-constrain compositions to legal tier sizes. *(2026-08-05, from 6.6)*
- **`Max Point Tester` stays.** The fixture in `src/data/units.json` is kept deliberately so the over-points warning stays testable. 6.21 lowered it from 200,000 to 2,500 points (merged 2026-12-15) so it fits the army cap and still trips the warning on a 2,000-point list. Before any public launch, gate it behind a dev-only flag rather than deleting it. *(the earlier removal was reverted in `b1f60c8`; new size 2026-12-14)*
- **Wargear uses counters.** One counter per wargear option per model group; checkboxes only where the group is a single model (e.g. a Sergeant), matching the official app. *(from 6.9)* **Refined 2026-12-17 (task 8.00):** a model group here means a model *type* (the unit's leader, its main models), not BSData's loadout split. Each wargear item, defaults included, is listed once per type with a counter of how many models of that type carry it, so weapons mix and match within the group; the only repeat is a leader whose options differ. Reference: the official app's Infernus Squad screen.
- **Sub-factions.** A faction that belongs to a larger one is its sub-faction, not a separate faction: Ultramarines and the other chapters are sub-factions of Space Marines. Army creation asks for the faction, then the sub-faction if that faction has any, then the detachment. *(2026-12-13, from 6.11)*
- **A unit can never have 0 models.** Every unit has a minimum size under the rules, so the composition counters must never take a unit below it. Tier round-up still applies above the minimum. *(2026-12-13, from 6.15)*
- **Import/export includes files.** Add JSON file download and upload alongside copy and paste. *(2026-12-13, from 6.7)*
- **Saved armies and exported files hold only the army's own choices.** Save the army's details, then per unit: which datasheet, its model counts, its selected options with their counts, and wargear choices as counts. Never save datasheet content (stats, rules text, points tables): it comes from the app's data on load. An exported file exists to recreate the army exactly, whether to keep it, move it to another device or share it, so export, import and export again must lose nothing. *(2026-12-14, from 6.19; the owner's rule settles the export format as references)*
- **Armies follow the data.** When unit data changes, a saved army shows the current points and stats. A chosen option that no longer exists (e.g. a wargear option) resets to the default. *(2026-12-14, from 6.19)*
- **Importing always creates a new army**, even when the same file is imported twice. *(2026-12-14, from 6.19)*
- **A save that would overflow browser storage is refused with a warning**, instead of failing after the fact. Any early warning must rest on a conservative estimate and say so, showing current use and the expected limit. *(2026-12-14; details in 6.20)*
- **Saves: one readable format, and no support for pre-6.19 saves (2026-12-21).** The app isn't live and every army so far is test data, so code that only read old full-copy saves and files was removed (15.00). Saves and exports share one plain JSON shape that keeps unit names; compression, one-letter keys, unlabelled lists and IndexedDB for armies were rejected. Once the app is live, saved armies must keep loading.
- **4,000 points is the absolute ceiling for any army.** It's 1,000 above the largest army size under the rules (3,000), so it should never be met in play, and it bounds storage. The army's own points limit stays a warning; the ceiling is the one hard limit. *(2026-12-14; task 6.21)*
- **A stored unit is identified by its datasheet id and keeps its name.** The id, the name in a fixed form such as `intercessor-squad`, is the key: names alone aren't unique (Space Wolves has two datasheets called "Wolf Guard Headtakers"). The name stays as the readable label, and to re-find a unit if a parser change alters its id. Prices are never stored; they come from the data. *(2026-12-14, from 6.19)*
- **Unit tests use Vitest.** *(2026-12-14, from 6.19; task 7.11)*
- **Every task that introduces or changes logic ships tests for it** (pure functions in `src/utils/`, parser and import logic, points maths), next to the code. A change without them doesn't pass review. UI-only and docs-only changes are exempt. *(2026-12-15; set up by 7.11)*
- **Duplicate datasheets stay in the data; the picker lists identical ones once.** Space Wolves keeps both "Wolf Guard Headtakers" datasheets so saved armies referencing either id still load; task 8.20 hides identical duplicates in the unit picker. *(2026-12-16, from 6.11b; updated 2026-12-17 after 6.11c and 8.20)*
- **A required wargear choice with no default stays unpicked**, with a warning on the unit that never blocks anything (Battle Sisters Squad's weapon is one). A chosen option that later disappears from the data also goes back to unpicked. *(2026-12-16, from 6.9b)*
- **Wargear limits BSData expresses as modifiers come into the data** (e.g. a second special weapon at 10 models, an option lost once another is taken), and the wargear counters respect them like any other limit. This is 6.9c, done before the 6.9b UI. *(2026-12-16)*
- **Notices stay until dismissed**, never expiring, and each shows only on the app tab it concerns, not on every tab. *(2026-12-16, from 6.18)*
- **Backups of unreadable saves get a Backups section on the Profile tab**: download or delete each one. Never pruned automatically. *(2026-12-16, from 6.18)*
- **Dark mode is the default, and create buttons match the outlined style.** Dark mode is the default in the app (including SSR initial paint) and the first/default view in screenshots; green `create` buttons (`+ New Army`, category `+`) replicate the darker-fill, lighter-outline design of the points counter and delete buttons. *(2026-12-19, from 9.15)*
- **Private data repository for all 10th and 11th edition game data (replaces committing data in the public repo).** Scrape/collect all needed 11th edition data (with exact rules text) and move all 10th edition data (`src/data/factions-v3/`, `chapterOverlays.json`, historical `factions/` & `factions-v2/`, and `raw-data/` backup) into the **private GitHub repository `Dylaniel/warhammerEditionData`**, leaving the public `Dylaniel/warhammer-army-builder` repo code-only (plus minimal synthetic fallback fixtures for public CI) so agents have exact rules while removing DMCA exposure from the public repo. *(2026-12-21; 10th-edition migration completed `2026-12-21` into `warhammerEditionData/10th/`, linked locally via `npm run link:data`.)*

- **11th-edition decisions** are with the plan they constrain: [`batch-8-11th-edition.md`](batch-8-11th-edition.md). Read them before any 11th-edition work.

### Process decisions

- **No pull requests or branch protection.** Code goes through a task branch and the review gate, and the orchestrator merges locally and pushes. Task 7.2 is dropped and the GitHub CLI isn't needed. *(2026-12-16)*
- **Each batch ends with the orchestrator's proposal for the next batch**, plus an assessment of how much open work is left and whether the list is running out, for the owner to approve. *(2026-12-16)*
- **Task numbers, from 8.00 on.** Always two decimal places. A batch takes the next whole number after the highest finished task (batch 5 is 8, since 7.11 was the highest). The tenths place numbers its primary tasks (8.00, 8.10, 8.20). The hundredths place numbers the subtasks of a primary task large enough to need them (8.01–8.04): typically four or fewer, only as many as it takes to manage the work. A subtask is listed straight after its primary task and archived when it merges; the primary task is archived after its last subtask. Finished tasks keep their old ids (6.9b, 7.11b). *(2026-12-17)*
- **This project gives up artifacts, workflows and `/loop` self-pacing** to keep their tools out of context; implementers have no browser. *(2026-12-21, task 14.00)*
- **Ask the owner before starting any further Batch 8 work, planning included.** Approved so far: 11.53 (done), and 11.00 with 11.01, 11.02 and 11.03, including merging each once its review, any required QA and CI pass. 11.10 and later are not covered. *(2026-12-21)*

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
- **Licensed under GPLv3 or later** (owner's choice, 2026-12-13; full text in `LICENSE`, notice in `README.md`). Anyone may reuse and modify the code, but anything they distribute from it must also be GPL. Because the app runs entirely in the browser, its code is distributed to every user, so the share-alike terms apply without needing the AGPL. The licence covers only the project's own code, never Games Workshop material or BSData-derived data.
- **10th-edition data moved to private `Dylaniel/warhammerEditionData` (2026-12-21).** The working tree contains zero GW/BSData game data; local dev links `warhammerEditionData/10th/` via `npm run link:data` and public CI uses `src/data/fallback/`. Older public git commits still retain historical `factions-v3/` unless history is rewritten with explicit owner approval. Its `10th/raw-data/` may be the only usable BSData copy left (the November 2026 DMCA notice removed the originals), so never run `scripts/fetch-data.js`.
- **Not yet deployed.** Vercel isn't connected (low priority, owner 2026-12-16). The app is static, with no backend or environment variables, so it needs no special configuration when it is. Vercel's free Hobby plan is for non-commercial use only.
- **10th edition data is final.** The game has moved to 11th edition, so 10th-edition points and stats no longer change upstream. The 11th-edition plan is `batch-8-11th-edition.md`.
- **No accounts or server.** Armies live in each user's browser `localStorage`; moving between devices relies on 6.7's import and export.

## Waiting on the owner

- **Go-ahead for Batch 8 beyond 11.00 (2026-12-21):** 11.53 is done and 11.00 (with 11.01–11.03) is approved. The owner wants to be asked before 11.10 or anything later starts, planning included; the design questions are settled (`batch-8-11th-edition.md`).
- **Answered by default, change any time.** Three sets of display and wargear questions shipped on the recommended answers or are parked: 6.9c leave-outs, 8.00 display (Q1-Q3), leader wargear (Q4-Q7). Full text: [`parking-lot.md`](parking-lot.md).

---

## Completed phases

Phases 0–5, Phases 6–7 (Batches 1–4), Batch 5 (8.00–8.50), Batch 6 (9.00–9.32), Batch 6b (9.40–9.43), Batch 7 (10.00–10.50), 11.53, Batch 9 (12.00–12.02), Batch 10 (13.00–13.40), Batch 11 (14.00–14.10) and Batch 12 (15.00–15.10) are complete and archived in `TASKS_ARCHIVE.md`, each with its merge and QA record.

---

## Open work, by batch

Tasks run in the order listed; numbering is in Process decisions. **Batch 8 (11th edition)** is planned in [`batch-8-11th-edition.md`](batch-8-11th-edition.md): when one of its primary tasks starts, move its block here first.

## Batch 8 — 11th edition (in progress: 11.00 only)

Approved by the owner 2026-12-21: 11.00 and its subtasks, merging each once its review, any required QA and CI pass. The 11th-edition toggle stays disabled until 11.60.

- [/] **11.00 Edition architecture, storage v6 migration & Edition Picker UI** *(from `10.40` & Parking Lot "Edition Picker"; High tier — review + QA on `11.02` & `11.03`)*
  - Isolates today's implicit 10th-edition rules/data behind `src/editions/` so 10th and 11th armies coexist cleanly without breaking `OpenForgeApp` prop-drilling (`AGENTS.md` §3).
  - Subtasks: `11.01`–`11.03`. Design: `tasks/designs/10.40-edition-architecture.md`.
- [/] **11.01 Edition type, registry & 10th-edition extraction** *(Standard tier; review)*
  - Add `ArmyEdition = '10th' | '11th'` to `src/types/army.ts`, create `src/editions/{types,tenth,eleventh,registry}.ts` (`DEFAULT_LEGACY_EDITION = '10th'`, `DEFAULT_NEW_ARMY_EDITION = '10th'` and `eleventh.selectable = false` until `11.60`), and move 10th factions, sub-factions, detachments, chapter overlays, pricing hook (`calculateArmyPoints`), and composition warnings into `tenth.ts` with backward-compatible defaults on `subFactions.ts` / `unitUtils.ts`.
  - Acceptance criteria: 10th behavior is unchanged; `getEdition('10th')` exposes complete 10th tables/hooks; `src/editions/registry.test.ts` verifies lookup, defaults, and parity with existing 10th exports.
- [ ] **11.02 Per-edition roster loading, schema v6 migration & import/export** *(High tier — persistence & untrusted input; review + QA)*
  - Key `rosterLoader.ts` caches and `useFactionUnits(edition, faction, subFaction)` by `(edition, roster)` / `(edition, slug)`; bump `ARMIES_SCHEMA_VERSION` `5 -> 6` (15.10 took 5) with `edition: ArmyEdition` on `Army` / `StoredArmy`; default absent `edition` silently and losslessly to `'10th'` across v1–v5 `armies-v2` and pre-v6 exports (15.01 removed the `armies` key and full-copy files); a unit with no `roster` takes the army's own (`withRoster`), so look rosters up by edition there; a chapter removed or renamed in either edition needs a migration step (`.claude/rules/persistence.md`) (`noteLoss` + backup on corrupt `edition` in storage; inline refusal on invalid `edition` on JSON import); update `storedArmyHydration.ts` (`collectRosters`), `armyIO.ts`, `armyImport.ts`, and `import-roundtrip.ts`.
  - Acceptance criteria: mixed 10th/11th lists load without cache collision; v1–v5 saves upgrade silently with zero backups/notices; corrupt storage triggers backup; invalid import `edition` is refused; Vitest suites (`rosterLoader.test.ts`, `storedArmyShape.test.ts`, `storedArmies.test.ts`, `storedArmyHydration.test.ts`, `armyIO.test.ts`, `armyImport.test.ts`) pass plus `import-roundtrip.ts` 1,653/0.
- [ ] **11.03 Per-tab Edition Toggle UI (`OpenForgeTab`, `ArmyCard` bookmark, `EditArmyModal`, `Header`)** *(Medium/Standard tier, UI + form logic; review + browser QA at 390×844 light/dark)*
  - Add `10th Ed` / `11th Ed` toggle on `OpenForgeTab` filtering the visible army list so `+ New Army` creates armies in the active tab's edition (no edition dropdown in `NewArmyModal`); keep right-edge grey sideways bookmark (`10th` / `11th`) on `ArmyCard` vertically between `PointsBadge` and Edit/View buttons; lock `edition` read-only in `EditArmyModal` and display on `ArmyHeaderCard`; keep global `MAX_ARMIES = 10` with per-edition count breakdown when hit; implement guaranteed cross-edition JSON import flow (import under file's own edition and auto-switch the Armies tab with a notice); contextual `Header` pill (active army/reference edition; hidden on neutral Armies list & Profile).
  - Acceptance criteria: zero horizontal overflow on 390×844 light/dark; Armies tab hides the inactive edition and creates in the active edition; importing the other edition switches the tab with a notice; `armyForm.test.ts` covers edition-scoped creation/validation helpers.

---

**Batch 8 (end)**

## Parking Lot

Unscheduled findings, ideas and open questions are in [`parking-lot.md`](parking-lot.md). Read it when planning a batch, or when a change touches wargear limits, the parser or the modals.

# OpenForge — Task List

> **For AI agents and human contributors alike.** This is the canonical list of **open** work.
> Completed, verified tasks live in [`TASKS_ARCHIVE.md`](TASKS_ARCHIVE.md). Read it only when an open task points you there.
> Earlier planning history: `docs/archive/REASSESSMENT.md` (2026-06-12) and `docs/archive/prd.md`.
>
> **Status legend:** `[ ]` todo · `[/]` in progress · `[x]` done (stays here only until archived)
>
> **Rules for this file**
> - Task numbers: see Process decisions (from 8.00 on: two decimal places, primary tasks in the tenths place, subtasks in the hundredths).
> - Keep each task entry to about five lines: what, why, acceptance criteria, pointers. QA narratives, defect logs and fix histories go in commit messages and PR descriptions, not here.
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

### Process decisions

- **No pull requests or branch protection.** Code goes through a task branch and the review gate, and the orchestrator merges locally and pushes. Task 7.2 is dropped and the GitHub CLI isn't needed. *(2026-12-16)*
- **Each batch ends with the orchestrator's proposal for the next batch**, plus an assessment of how much open work is left and whether the list is running out, for the owner to approve. *(2026-12-16)*
- **Task numbers, from 8.00 on.** Always two decimal places. A batch takes the next whole number after the highest finished task (batch 5 is 8, since 7.11 was the highest). The tenths place numbers its primary tasks (8.00, 8.10, 8.20). The hundredths place numbers the subtasks of a primary task large enough to need them (8.01–8.04): typically four or fewer, only as many as it takes to manage the work. A subtask is listed straight after its primary task and archived when it merges; the primary task is archived after its last subtask. Finished tasks keep their old ids (6.9b, 7.11b). *(2026-12-17)*
- **Batches 5 and 6: more care, higher cost accepted.** For these two batches only, the orchestrator takes more time over each brief, verdict and merge. Sub-agents use Standard over Light, except for purely mechanical work, at high effort by default (the cap stays at high). QA Pass 1 runs on every code task, with about 60 steps, and about 30 for a re-verify. Heavy still needs the owner's yes for each task (ORCHESTRATOR.md §1a), but may be asked for in advance where a subtle error is costly (8.01, 8.03). This ends after batch 6 unless the owner extends it. *(2026-12-17)*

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
- **The app ships Games Workshop rules text and BSData-derived datasheets.** That content is Games Workshop's intellectual property. Weigh this before promoting the app publicly or monetising it.
- **Not yet deployed.** Vercel isn't connected (low priority, owner 2026-12-16). The app is static, with no backend or environment variables, so it needs no special configuration when it is. Vercel's free Hobby plan is for non-commercial use only.
- **10th edition data is final.** The game has moved to 11th edition, so 10th-edition points and stats no longer change upstream. Supporting 11th is scheduled for Batches 7–8.
- **No accounts or server.** Armies live in each user's browser `localStorage`; moving between devices relies on 6.7's import and export.

## Order of work (owner-approved 2026-12-15)

~~7.11~~, ~~7.8~~, ~~6.20~~, ~~6.21~~ and ~~6.11b~~ (done 2026-12-15) → 6.19a–f → 6.9b. 6.18 fits in alongside. Batch 2 (~~6.19a~~, ~~7.10~~) done 2026-12-16. Batch 3: ~~6.19b→f~~ (done 2026-12-16), with ~~6.9b's parser fixes~~ (done 2026-12-16) alongside. **Batch 4** (owner-approved 2026-12-16 to run to the end without check-ins, stopping only if a problem comes up): ~~6.18~~ and ~~6.9c~~ (both merged 2026-12-16) in parallel (different files), then ~~6.9b~~ (merged 2026-12-16) on 6.9c's data, and last ~~6.11c~~ (read-only investigation, done 2026-12-16; owner: it is the batch's final task). Finish with a proposal for batch 5 (Process decisions): after batch 4 only 7.9 and the Parking Lot remain. From 7.11 on, each task's brief includes its tests.

**Batch 5** (owner-approved 2026-12-17; completed 2026-12-17): ~~8.00~~ (~~8.01~~–~~8.04~~; ~~8.40~~ absorbed), ~~8.10~~ (~~8.11~~–~~8.12~~), ~~8.20~~, ~~8.30~~ (~~8.31~~–~~8.32~~), and ~~8.50~~. **Batch 6** (owner's order, 2026-12-17): 9.00 → 9.10 → 9.20 → 9.30. **Batch 7:** the 11th edition research tasks 10.00–10.40, then 10.50, which writes batch 8. **Batch 8:** the 11th edition implementation as 10.50 writes it, numbered from 11.00; its final task is datasheet and wargear hydration for the 11th edition rules (owner 2026-12-17). Open tasks were renumbered on 2026-12-17 (Process decisions); each entry gives its old number.

## Waiting on the owner

- **6.9c leave-outs (reported 2026-12-16, not blocking):** some BSData wargear modifiers can't be evaluated from a unit's own state, so 6.9c leaves them out and counts them in the parser report: army-level conditions (detachment, Warlord, other units; 80 modifiers, 177 units), Legends identity checks (8, 18 units), limits on loadout entries the parser doesn't emit as options (58, 31 units), unit-size pools (17, 18 units) and a few one-offs. Details: `tasks/designs/6.9c-wargear-limit-modifiers.md` §6 and §9. The owner may ask for any of them to become its own task.
- **8.00 display questions (asked 2026-12-17; design §10).** 8.00 shipped on the recommended answers (2026-12-17); a different answer is a small change in one place: Q1 and Q2 in `ITEM_PRESENTATION` (`src/components/WargearItemRow.tsx`), Q3 in `MODEL_TYPE_OVERRIDES` (`scripts/bsdata/modelTypes.ts`), each a new task. **Q1:** should an item nothing can change (Infernus bolt pistol) show as a counter with both buttons off (recommended, as in the official app), as a plain count, or not at all? **Q2:** should a default item's own buttons be read-only, with the count following the other picks (recommended), or should "+" undo the latest swap? **Q3:** should named models that share one statline (Cadian Command Squad's four veterans, Missionaries; 13 types) be one fixed-size type with item counts (recommended; the design's rule), or one block each?
- **Leader wargear decisions (asked 2026-12-17; 8.11 design `tasks/designs/8.10-leader-wargear-rules.md` §2, §3.1, §5, §6).** 8.12 shipped the faithful fixes (A, C, D); the remaining questions wait here. **Q4, option bundles:** a Captain's "Wargear" is a pick of three bundles, and the pistol and melee choices inside a bundle aren't offered (Captain, Lieutenant, Watch Sergeant, Chaos champions, some Dreadnoughts; 19 rows). Offer the inner choices (recommended; a data shape and screen change, its own task in batch 6 or later), or leave bundles as they are? **Q5, the same weapon in two slots:** BSData caps some items per model (Hive Tyrant: one Heavy venom cannon, not one per arm; Aspiring Champion's Plasma pistol). Add a per-model cap (recommended; parser plus engine, its own task), or allow it? **Q6, Sister Superior:** she carries a bolt pistol and may also pick "Bolt pistol" in place of her boltgun. Is a second bolt pistol allowed by the printed datasheet? **Q7, required options:** about 7 groups give one option its own minimum (Breaka Boyz Boss Nob's Rokkit pistol, Dakkajet, Gladiator Valiant multi-melta); treat it as part of the default (recommended), or leave the warning? The 14-leader sample in §5 is there for you to check against your datasheets when you have time.
- **BSData backup (2026-12-17):** a secondary report says a Games Workshop DMCA notice (2026-11-12) took down BSData's repositories, `wh40k-10e` included. Not verified. If true, our local `raw-data/` (a shallow clone of `wh40k-10e` at `52914f2`, 2026-06-24) may be the only copy the parser can use, and `scripts/fetch-data.js` deletes it before re-cloning. Owner: keep a copy of `raw-data/` somewhere safe, and don't run `fetch-data.js`. See 9.31.

---

## Completed phases

Phases 0–5, Phases 6–7 (Batches 1–4), Batch 5 (8.00–8.50), and Batch 6 (9.00–9.32) are complete and archived in `TASKS_ARCHIVE.md`, each with its merge and QA record.

---

## Open work, by batch

Tasks are listed in the order they run. Numbering (Process decisions, 2026-12-17): always two decimal places. Each batch has a whole number (batch 5 is 8, batch 6 is 9, batch 7 is 10, batch 8 is 11). The tenths place numbers its primary tasks (8.00, 8.10, 8.20). The hundredths place numbers the subtasks of a large primary task (8.01–8.04). Subtasks are listed straight after their primary task. Each primary task gives its old number ("was 6.9d") for the history.

## Batch 6 (from the Parking Lot, owner's order 2026-12-17)

---
**Batch 6 (end)**

## Batch 6b: 10th edition parser fixes

- [ ] **9.40 10th edition BSData parser fixes** *(from 9.32 audit, 2026-12-19; owner requested before Batch 7, then stop)*
  - Fixes the three functional parser bugs documented in `tasks/designs/9.32-10th-edition-data-audit.md` (`9.41`–`9.43`). Cosmetic cross-faction `typeName` plural/case variants (#4) stay in the Parking Lot to protect saved-army `typeId`s.
- [ ] **9.41 Unconstrained model bounds and missing follower `Unit` profiles** *(High; review + QA)*
  - Extract model-entry, cost-modifier, and squad-bound helpers into `scripts/bsdata/modelEntries.ts` (zero-diff refactor commit first), then read scoped non-negative model bounds, inherit tightest enclosing wrapper `max`, and resolve unambiguous missing follower `Unit` profiles (fixes `Strike Squad`, `Purifier Squad`, `Grot Tanks [Legends]`, WE `Khorne Berzerkers`, `Seekers`, `Brôkhyr Iron-master`, etc.).
- [ ] **9.42 Hierarchical group bounds and `[1..1]` upgrade composition wrappers** *(High; review + QA)*
  - Replace flat `buckets` with bottom-up `selectionEntryGroup` tree bounds, handle `[1..1]` `upgrade`-typed composition wrappers (merging branch model entries and mapping branch cost modifiers), clamp optional upgrade-wrapped model minimums to `0`, and make `compositionFor` tree-aware (fixes `Raptors`, `Crusader Squad`, `Jakhals`, `Death Korps of Krieg`, `Gretchin`, `Lootas`, `Decimus`/`Aquila Kill Team`, `Indomitor Kill Team`, etc.).
- [ ] **9.43 Death Guard & World Eaters `Chaos Rhino` duplicate `Combi-bolter`** *(Low-medium; review + QA)*
  - Extend 8.12 change D in `scripts/bsdata/wargear.ts` to absorb a redundant defaulted 1-option optional-addition group when a `[0..1]` multi-option group with no default offers that carried item (fixes DG and WE `Chaos Rhino` only).

---
**Batch 6b (end)**

## Batch 7: 11th edition research

> Batch 7 is research: it works out what 11th edition changes for the app and writes the implementation tasks, which batch 8 carries out (owner 2026-12-17).
>
> How each research task works:
> - Read-only, by a Plan agent at the Standard tier.
> - Output: one design doc, `tasks/designs/<number>-…md`. It sets out how 11th differs from 10th in its area, what the app would change (files and functions), the open questions for the owner, and proposed batch 8 tasks.
> - Sources are cited, with official Games Workshop material (rules, Munitorum Field Manual, Faction Packs, the official app) over fan and retailer summaries, which disagree with each other. Say plainly what can't be confirmed.
> - 10.00–10.40 touch no shared files and can run in parallel.

- [ ] **10.00 Where 11th edition data and rules come from** *(was 8.1)*
  - Sources for datasheets, points, detachments and rules text, and what our parser could read.
  - The status of BSData (see "Waiting on the owner"), and what the 10th pipeline (`scripts/parse-bsdata.ts`, `raw-data/`, `factions-v3`) can reuse.
  - Licensing and IP (Project facts).
- [ ] **10.10 Army construction in 11th vs what the app models** *(was 8.2)*
  - Battle sizes and points limits, detachments (how many, how chosen; the Parking Lot's "Multiple detachments"), unit copy limits, Battleline, characters and attaching, enhancements, allied units.
  - Which app rules change: army form, categories, the warnings from 9.20, the Warlord check, the 4,000-point ceiling.
- [ ] **10.20 Datasheets, unit sizes, points and wargear in 11th** *(was 8.3)*
  - Stats, keywords, abilities, unit-size tiers, wargear options and limits, and whether any wargear costs points.
  - What changes in the `factions-v3` format, `src/types/`, pricing (`unitUtils.ts`) and 8.00's wargear screen.
- [ ] **10.30 Rules text in the app** *(was 8.4)*
  - The Reference tab and Battle Mode (phases, core abilities, stratagems): what 11th changes and how that content is sourced and stored.
- [ ] **10.40 Edition architecture** *(was 8.5; the Parking Lot's "Edition Picker" notes are the owner's input)*
  - An edition on each army: a creation field, the card label, and what an edit of the edition does.
  - Separating today's 10th logic and data into an edition module, per-edition data loading.
  - Storage, import and export with an edition field, and migrating existing saves (all 10th).
- [ ] **10.50 Write batch 8** *(was 8.6; orchestrator, after 10.00–10.40)*
  - Turn the five design docs into implementation tasks with acceptance criteria, tiers, tests and order, and put the owner questions to the owner. The owner approves batch 8 before it starts.
  - The last task of batch 8 is datasheet and wargear hydration for the 11th edition rules (owner 2026-12-17).

---
**Batch 7 (end)**

## Batch 8: 11th edition implementation

Written by 10.50 and numbered from 11.00. Its last task is datasheet and wargear hydration for the 11th edition rules.

---
**Batch 8 (end)**

## Parking Lot

- **Stacked limit modifiers in `getPotentialBounds`** *(from 8.03, 2026-12-17)*: two "+1 max" modifiers on one group take the larger, not the sum, so a group's potential maximum can be lower than its effective one (Sword Brethren: a second pair of twin lightning claws at 10 models is legal by the effective bounds, but load clamps it). `moveModel` refuses such moves; `applyModelGroupDelta` and `normalizeModelGroupComposition` still have the gap. Logic fix with tests, review then QA.
- **Junk stored `wargear` passes through some clicks** *(from 8.03 QA, minor)*: a non-object or malformed `unit.wargear` survives a header or one-model click unchanged, and `null` throws in `ownEntry`, in the old and the new wargear views alike. Not reachable from the app, since load runs `sanitizeWargear`; a guard in the wrappers would close it.
- **Unused per-group wargear code** *(from 8.04 review, 2026-12-17)*: since 8.04 `unitWargear.ts`, `unitWarnings.ts` and `getModelGroupCounterState` (`unitUtils.ts`) have no screen caller; only tests and each other use them. The type layer copies some of their helpers (`typeFindings.ts`), and `typeFindings.parity.test.ts` compares against `unitWarnings.ts`, so removing them means moving that baseline first. Small refactor with review.
- **Minor modal & notice cleanups** *(from 8.32 review and QA, 2026-12-17)*: neither `NewArmyModal` nor `EditArmyModal` trims leading/trailing whitespace on army names (`NewArmyModal.tsx` also relies on native `required` `<select>` validation instead of `noValidate` + `getArmyFormError`); and after a lossy migration sets `loadNotice`, running Clear All on Profile removes the retained old copy without auto-clearing `loadNotice` on the Armies tab.
- **Minor UI refresh polish notes** *(from 9.10 screenshots, 2026-12-19)*: in `NewArmyModal` (`390px`), `"Select a Detachment..."` truncates slightly inside the select (`formOv: false`, no horizontal overflow); `ArmyTopBar`, `UnitDetailTab`, and `BattleModeTab` sticky headers sit inside `<main>`'s `px-4` padding showing 16 px canvas side strips rather than edge-to-edge bars; `UnitStatsCard` weapons grid leaves `D6+1` tight against `S6 AP-1` in `col-span-1`; and dev server logs a single 404 (no `favicon.ico` in repo).
- **10th edition BSData `typeName` variants (cosmetic)** *(from 9.32 audit, 2026-12-19; full details in `tasks/designs/9.32-10th-edition-data-audit.md`)*: optional normalization of `7` cross-faction singular/plural/case `typeName` variants (`scripts/bsdata/modelTypes.ts`); kept deferred to avoid altering `typeId` stability for saved armies (functional bugs 1–3 moved to `9.40`–`9.43`).

Ideas that came up and need more discussion before scheduling:

- **Homebrew / Allied category** 
  - Give it its own per-category faction filter to handle cross-faction complex detachments.
- **Multiple detachments** *(11th edition reportedly builds armies from several detachments; researched in 10.10)*
  - Supporting multiple detachments within a single army list.

- **Edition Picker** *(researched in 10.40; these notes are the owner's input to it)*
  - With 11th edition, points and stats follow the official updates as they're published. Saved armies already follow the data (decision 2026-12-14), so an update reaches existing armies on its own.
  - Major task that would warrant being it's own phase due to complexity of overhaul and implementation.
  - Army should be designated as under a certain edition which indicates what rules the app should follow.
  - Support would start at 10th edition and future editions, the latest is 11th.
  - Should be a field during army creation.
  - Should display briefly (10th or 11th) on army card on right side, vertically between the points box and the two bottom buttons for edit and view army. Display like sideways bookmark coming from right edge and coloured grey.
  - This feature would require a prerequisite task of designating all current rules as being under 10th edition, and being seperated from hard logic of app functions. Unit options and such may be different and so rules should be identified as a certain edition as seperate logic that is plugged in when an army is of such an edition.
  - Would also require a special scenario for editing an army where if the edition is changed the user should be warned it will wipe all of that armies data (Perhaps not even allow it to be edited) if the edit is made.

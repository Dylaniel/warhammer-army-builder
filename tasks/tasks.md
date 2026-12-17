# OpenForge — Task List

> **For AI agents and human contributors alike.** This is the canonical list of **open** work.
> Completed, verified tasks live in [`TASKS_ARCHIVE.md`](TASKS_ARCHIVE.md). Read it only when an open task points you there.
> Earlier planning history: `docs/archive/REASSESSMENT.md` (2026-06-12) and `docs/archive/prd.md`.
>
> **Status legend:** `[ ]` todo · `[/]` in progress · `[x]` done (stays here only until archived)
>
> **Rules for this file**
> - Keep each task entry to about five lines: what, why, acceptance criteria, pointers. QA narratives, defect logs and fix histories go in commit messages and PR descriptions, not here.
> - A task moves to the archive once **verified**: merged to `main`, its QA verdict recorded (or explicitly waived), any unfinished work found along the way split into its own task, and any owner decision moved into **Decisions** below. The orchestrator makes the move in the same commit that records the merge.

---

## Decisions

Owner rulings that constrain future work. Do not "fix" anything listed here without discussion.

### Product decisions

- **Tier round-up is intended.** Any total within each model group's min/max is buildable; a total that isn't a priced squad size pays the next tier up. Never hard-constrain compositions to legal tier sizes. *(2026-08-05, from 6.6)*
- **`Max Point Tester` stays.** The fixture in `src/data/units.json` is kept deliberately so the over-points warning stays testable. 6.21 lowered it from 200,000 to 2,500 points (merged 2026-12-15) so it fits the army cap and still trips the warning on a 2,000-point list. Before any public launch, gate it behind a dev-only flag rather than deleting it. *(the earlier removal was reverted in `b1f60c8`; new size 2026-12-14)*
- **Wargear uses counters.** One counter per wargear option per model group; checkboxes only where the group is a single model (e.g. a Sergeant), matching the official app. *(from 6.9)*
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
- **Duplicate datasheets stay for now.** Space Wolves keeps both "Wolf Guard Headtakers" datasheets, as BSData has them; 6.11c looks for a friendlier way to show one. *(2026-12-16, from 6.11b)*
- **A required wargear choice with no default stays unpicked**, with a warning on the unit that never blocks anything (Battle Sisters Squad's weapon is one). A chosen option that later disappears from the data also goes back to unpicked. *(2026-12-16, from 6.9b)*
- **Wargear limits BSData expresses as modifiers come into the data** (e.g. a second special weapon at 10 models, an option lost once another is taken), and the wargear counters respect them like any other limit. This is 6.9c, done before the 6.9b UI. *(2026-12-16)*
- **Notices stay until dismissed**, never expiring, and each shows only on the app tab it concerns, not on every tab. *(2026-12-16, from 6.18)*
- **Backups of unreadable saves get a Backups section on the Profile tab**: download or delete each one. Never pruned automatically. *(2026-12-16, from 6.18)*

### Process decisions

- **No pull requests or branch protection.** Code goes through a task branch and the review gate, and the orchestrator merges locally and pushes. Task 7.2 is dropped and the GitHub CLI isn't needed. *(2026-12-16)*
- **Each batch ends with the orchestrator's proposal for the next batch**, plus an assessment of how much open work is left and whether the list is running out, for the owner to approve. *(2026-12-16)*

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
- **10th edition data is final.** The game has moved to 11th edition, so 10th-edition points and stats no longer change upstream. Supporting 11th is a Parking Lot item.
- **No accounts or server.** Armies live in each user's browser `localStorage`; moving between devices relies on 6.7's import and export.

## Order of work (owner-approved 2026-12-15)

~~7.11~~, ~~7.8~~, ~~6.20~~, ~~6.21~~ and ~~6.11b~~ (done 2026-12-15) → 6.19a–f → 6.9b. 6.18 fits in alongside. Batch 2 (~~6.19a~~, ~~7.10~~) done 2026-12-16. Batch 3: ~~6.19b→f~~ (done 2026-12-16), with ~~6.9b's parser fixes~~ (done 2026-12-16) alongside. **Batch 4** (owner-approved 2026-12-16 to run to the end without check-ins, stopping only if a problem comes up): ~~6.18~~ and ~~6.9c~~ (both merged 2026-12-16) in parallel (different files), then ~~6.9b~~ (merged 2026-12-16) on 6.9c's data, and last ~~6.11c~~ (read-only investigation, done 2026-12-16; owner: it is the batch's final task). Finish with a proposal for batch 5 (Process decisions): after batch 4 only 7.9 and the Parking Lot remain. From 7.11 on, each task's brief includes its tests.

## Waiting on the owner

- **6.9c leave-outs (reported 2026-12-16, not blocking):** some BSData wargear modifiers can't be evaluated from a unit's own state, so 6.9c leaves them out and counts them in the parser report: army-level conditions (detachment, Warlord, other units; 80 modifiers, 177 units), Legends identity checks (8, 18 units), limits on loadout entries the parser doesn't emit as options (58, 31 units), unit-size pools (17, 18 units) and a few one-offs. Details: `tasks/designs/6.9c-wargear-limit-modifiers.md` §6 and §9. The owner may ask for any of them to become its own task.
- **Batch 5 (owner-approved 2026-12-17, not started: the owner asked to discuss the Parking Lot first):** 6.23 and 6.22 in parallel, then 6.11d, the light-theme item, and 7.9.

---

## Completed phases

Phases 0–5 and tasks 6.1, 6.2, 6.3, 6.4, 6.5, 6.6 and 6.10 are complete and archived in `TASKS_ARCHIVE.md`, each with its merge and QA record.

---

## Phase 6 — Data Serialization & Portability (open work)

> List sharing and JSON ecosystem integration.

- [ ] **6.22 Storage and form follow-ups** *(from 6.18, 2026-12-16; persistence, so review then QA)*
  - **Read-only list while saving is blocked** (left from 6.18): today a load that sets `saveBlocked` because a backup couldn't be made returns before hydrating, so the list shows empty although some armies were readable. It needs a `readOnly` field on `LoadOutcome` (`saveBlocked` also covers unavailable storage and newer-version data, which must stay as they are), hydration before the blocked return, and the flag passed down. Recommended: start list-only (cards shown, Create/Edit/Delete/Import off, "View Army" disabled, one line saying why) rather than threading read-only through the army and unit screens (about ten components).
  - **Clear All removes the old copy even when the save is refused** (6.18 QA, predates 6.18): with a quota-refused `armies-v2` write, "Clear All Armies" still deleted the retained legacy `armies` key while the armies were reverted. Remove the old copy only after the cleared list was saved (`ProfileTab.tsx`, `deleteLegacyArmies`).
  - **Two identical alerts** at 10 armies when an import error is showing and the create form is then submitted (6.18 QA, cosmetic): clear one when the other shows (`NewArmyModal.tsx`, `ImportArmyPanel.tsx`).
  - `NewArmyModal` doesn't use `getArmyFormError`, so a whitespace-only army name passes (pre-existing; review low).
  - `src/styles/globals.css` styles `body.dark`/`body.light`, but the theme class is on `<html>`: check whether those rules are dead and remove or retarget them.

- [ ] **6.23 Swap models in a fixed-size unit** *(from 6.9b QA, 2026-12-16; points and composition logic, so review then QA)*
  - A unit whose only point tier is its full size (Battle Sisters Squad: 10 models, one tier) can't change its mix: "−" on Battle Sister stops at the unit minimum (10) and "+" on "Battle Sister w/ Special or Heavy Weapon" stops at the ceiling (10). So the special and heavy weapon sisters, and their wargear (6.9b), can't be reached from the screen. This predates 6.9b (`applyModelGroupDelta`, same on `main`); found by 6.9b QA. The same holds for any unit at its top tier whose groups trade models (Sternguard at 10 models can't turn a bolt-rifle veteran into a special-weapon one in one step).
  - **Owner decision 2026-12-17: the recommended automatic swap below.** When "+" on a group is blocked only by the unit ceiling, take one model from another group that is above its own minimum (the unit's "plain" group: the largest count above its min, ties by data order), so the total stays the same and the price is unchanged; "+" stays disabled when no group can give one. Show the swap in the counter state (`getModelGroupCounterState`) so button and click agree. Alternative: a separate "swap" control per group (more UI, clearer). Tests next to the logic (`unitUtils.test.ts`), including Battle Sisters and Sternguard at 10.

- [ ] **6.11d Unit picker lists identical datasheets once** *(owner decision 2026-12-17: option (b) of 6.11c; UI plus a small pure helper, so implementer and review)*
  - Collapse units whose datasheet is equal apart from `id`, keeping the first, in the picker only (`useFactionUnits.ts` or `CategorySection.tsx`). No data or save change: both Headtakers ids stay in the roster, so saved armies holding either still load by id. Generic (deep compare minus id), not a Headtakers special case. Tests next to the helper, including the real Space Wolves roster (one Headtakers row) and a roster with no duplicates (unchanged). Details: `tasks/designs/6.11c-duplicate-datasheets.md` §2b.

---

## Phase 7 — Process & Infrastructure

> From the agent-context and PR audit (2026-12). Code-side items follow the task-branch rules in AGENTS.md §5.

- [ ] **7.9 Doc-check script for `orchestrator-doc-sync`** *(low priority; code, so implementer and review)*
  - `.claude/skills/orchestrator-doc-sync/scripts/doc-check.mjs`, read-only:
    - `refs`: backticked paths and function names in docs that no longer exist (paths relative to the repo or the doc's folder; history mentions can be allow-listed);
    - `rules`: `paths:` patterns that match no file;
    - `map <files>`: which docs cover each changed file (folder README, rules, docs naming it or its exports);
    - `sizes`: docs over their size target.
  - A shell prototype of `refs` from the 2026-12-14 audit worked but was noisy on relative paths.
---

## Parking Lot

Ideas that came up but need more discussion before committing to. + above marks worthy of addition to Phase 4 of primary tasks. Number next to plust indicates recommended sub task number eg. 4.x.:

- **Soft Army Composition Warnings**
  - Warn (non-blocking) when the army violates common composition guidelines (e.g., no Battleline units).
  - Enforce standard 10th edition rules: Max 3 of any given datasheet, Max 6 if Battleline or Dedicated Transport.
  - Flag if the army is missing a Character to serve as the Warlord.
  - Display as a soft-warning banner or badge — never a hard block.

- **Army Import/Export via JSON Extended Future**
  - Implement source feature that utilizes a future account system to list a source for an army as seperate componenet of description. Pureley username in text.

  - **User Account System**
    - Stores user army info for use on different devices seamlessly.
    - Simpler solution is account data export/import similar to armies to avoid complexity of being responsible for user data/authentication, circumventing need for real accounts.

- **Homebrew / Allied category** 
  - Give it its own per-category faction filter to handle cross-faction complex detachments.
- **Light theme on the unit screen** *(from 6.9b screenshots, 2026-12-16)*
  - The unit screen's accordions (Unit Composition, Wargear Options, Abilities) use fixed dark colours, so they stay dark in the light theme; only the wargear warning box switches. Give them `dark:` variants. Also from 6.9b QA: disabled controls (counter "−", dimmed wargear rows) measure about 1.9:1 and 3.7:1 in light. Disabled controls are outside WCAG 1.4.3, so this is optional polish.

- **Multiple detachments**
  - Supporting multiple detachments within a single army list.

- **10th edition data check-up**
  - Confirm our data matches the final state of 10th edition (the last points update and datasheet changes before 11th), and list what differs. The BSData `wh40k-10e` catalogues we parse may themselves lag or have stopped at some point.
  - Known oddities to include (from 6.9c QA, pre-existing): Grot Tanks [Legends] `grot-tank-w-additional-weapon` has `maxQuantity` 1 where the BSData group allows 2 (so its limit modifiers can never apply); Strike Squad (Grey Knights) has a single point tier. From 6.9b QA: Battle Sisters Squad's Sister Superior lists "Bolt pistol" as default wargear while "Bolt pistol" is also an option in its Ranged Weapons choice (where Boltgun is the default), so the default line names an item a choice could replace; check how the parser matches loadout entries to choice groups.

- **Edition Picker**
  - With 11th edition, points and stats follow the official updates as they're published. Saved armies already follow the data (decision 2026-12-14), so an update reaches existing armies on its own.
  - Major task that would warrant being it's own phase due to complexity of overhaul and implementation.
  - Army should be designated as under a certain edition which indicates what rules the app should follow.
  - Support would start at 10th edition and future editions, the latest is 11th.
  - Should be a field during army creation.
  - Should display briefly (10th or 11th) on army card on right side, vertically between the points box and the two bottom buttons for edit and view army. Display like sideways bookmark coming from right edge and coloured grey.
  - This feature would require a prerequisite task of designating all current rules as being under 10th edition, and being seperated from hard logic of app functions. Unit options and such may be different and so rules should be identified as a certain edition as seperate logic that is plugged in when an army is of such an edition.
  - Would also require a special scenario for editing an army where if the edition is changed the user should be warned it will wipe all of that armies data (Perhaps not even allow it to be edited) if the edit is made.

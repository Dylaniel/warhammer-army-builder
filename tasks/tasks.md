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

~~7.11~~, ~~7.8~~, ~~6.20~~, ~~6.21~~ and ~~6.11b~~ (done 2026-12-15) → 6.19a–f → 6.9b. 6.18 fits in alongside. Batch 2 (~~6.19a~~, ~~7.10~~) done 2026-12-16. Batch 3: ~~6.19b→f~~ (done 2026-12-16), with ~~6.9b's parser fixes~~ (done 2026-12-16) alongside. **Batch 4** (owner-approved 2026-12-16 to run to the end without check-ins, stopping only if a problem comes up): 6.18 and 6.9c in parallel (different files), then the 6.9b UI on 6.9c's data, and last 6.11c (read-only investigation; owner: it is the batch's final task). Finish with a proposal for batch 5 (Process decisions): after batch 4 only 7.9 and the Parking Lot remain. From 7.11 on, each task's brief includes its tests.

## Waiting on the owner

- **6.9c leave-outs (reported 2026-12-16, not blocking):** some BSData wargear modifiers can't be evaluated from a unit's own state, so 6.9c leaves them out and counts them in the parser report: army-level conditions (detachment, Warlord, other units; 80 modifiers, 177 units), Legends identity checks (8, 18 units), limits on loadout entries the parser doesn't emit as options (58, 31 units), unit-size pools (17, 18 units) and a few one-offs. Details: `tasks/designs/6.9c-wargear-limit-modifiers.md` §6 and §9. The owner may ask for any of them to become its own task.
- 6.11c ends with options for the owner to choose from.

---

## Completed phases

Phases 0–5 and tasks 6.1, 6.2, 6.3, 6.4, 6.5, 6.6 and 6.10 are complete and archived in `TASKS_ARCHIVE.md`, each with its merge and QA record.

---

## Phase 6 — Data Serialization & Portability (open work)

> List sharing and JSON ecosystem integration.

- [ ] **6.11c Duplicate datasheets shown once (investigation)** *(owner, 2026-12-16; small and read-only: no code until the owner chooses)*
  - Space Wolves has two "Wolf Guard Headtakers" datasheets, identical in our data apart from the id (BSData's root link to the second is commented "Crusade variant"). Both stay for now. Find friendlier ways to offer one, e.g. the parser drops a datasheet identical to another, or the picker lists identical datasheets once, and check all factions for other identical pairs.
  - Saved armies reference a datasheet by id, so every option must keep armies that hold a removed id loading (hydration re-links by name only when exactly one datasheet has that name). Report the options and a recommendation to the owner.

- [/] **6.9c Wargear limits from BSData modifiers (parser)** *(owner decision 2026-12-16; High tier: parser and data regeneration; before the 6.9b UI)*
  - BSData expresses some wargear limits as modifiers that our data drops: Sternguard Veteran Squad's second Special Weapon veteran at 10 models, and its sergeant losing the melee option once a combi-weapon is taken. Carry them into `factions-v3` so the 6.9b counters can respect them.
  - First a read-only survey of every modifier on wargear and model-group entries across all factions (kinds, counts, examples) and a proposed data shape; then the parser change and regeneration, with tests and the data-audit checks. If a kind proves impractical to carry, report it to the owner before leaving it out.
  - Data only: limits come from the data and are never stored, so no stored-army change.

- [ ] **6.9b Per-Model Wargear — UI** *(6.9a merged 2026-12-15; builds on 6.9c's data)*
  - **Owner inspection (2026-12-16):** no mock-up before building. When it's done, send the owner screenshots of the wargear section for Sternguard Veteran Squad and Battle Sisters Squad (weapon unpicked and picked), in light and dark, with SendUserFile, so they can inspect it without running the app.
  - **No default:** a required choice with no default (Battle Sisters Squad's weapon) stays unpicked, with a non-blocking warning on the unit (Decisions).
  - **Parser fixes done** (merged `1046037`, 2026-12-16): helpers in `scripts/bsdata/` with tests; capped groups follow group links (Battle Sisters Squad "Weapon" now lists its 6 real weapons; min 1, no default, so the UI must make the user pick); case-insensitive default match (4 groups); optional additions have bare ids (373 ids, 272 units). Review APPROVE, data QA PASS. Left to the UI: the 21 groups with `min` > 1 and one default, which the UI fills with copies of the default (no new data field). Choice-group option ids keep the `<group>-<choice>` form by design.
  - Also: store each unit's wargear selections. Since 6.19 armies are stored and exported as references, so this means adding `wargear` (counts per model group and option) to `StoredUnit` in `src/types/storedArmy.ts`, `sanitizeStoredUnit`, `toStoredUnit` and `hydrateUnit`, and bumping `ARMIES_SCHEMA_VERSION` to 3 with a no-op step for 2, so an older build blocks instead of dropping selections. Import shares that shape; 6.9a's datasheet fields come from data. Selections the data no longer has reset to the default (owner decision). See `tasks/designs/6.19-stored-army-references.md`, the paragraph on 6.9b.
  - Reference behaviour, from the official GW app (owner-supplied screenshots): wargear is shown **per model group**, and the widget shape follows the group's size — **checkboxes when the group is a single model** (e.g. Infernus Sergeant), **counters when it has several** (e.g. "Bolt pistol ×4" across 4 Infernus Marines). A "Default Wargear" heading separates the carried loadout from any swaps.
  - Owner's stated concern is clutter — repeating identical rows across five model groups. Mitigations to apply: render nothing for groups with no options; keep the loadout inside the existing collapsed "Wargear Options" accordion rather than expanding every group; surface swap options only where they exist.
  - **DECIDED (2026-08-05): use counters, not per-model checklists.** Owner confirmed after reviewing Sternguard Veteran Squad, which has genuinely complex options ("Any number of models can each have their Sternguard bolt rifle replaced with 1 combi-weapon"; "For every 5 models in this unit, 1 Sternguard bolt rifle can be replaced with one of the following"). A counter per option scales to those "any number" / "1 per 5 models" rules and stays compact; a checklist repeated per model would not. Keep checkboxes only where the group is a single model (the Sergeant), matching the official app.
  - Note the earlier Infernus Squad screenshots were a unit with **no** real options — its three entries are simply its full fixed loadout. Sternguard is the correct reference for what the UI must handle.
  - **From 6.9a QA (read before designing):** choose the widget per wargear group, not per model count: 80 single-model groups are "pick N" choices (Wraithknight secondary weapons 0–2, Telemon arms 2–2) that need a counter even though the model group is one model; only 9 have every option capped at 1. Sternguard's real choices are mostly *model-group quantities* (Bolt Rifle vs Combi-weapon veterans, 0–9 each, plus a 0–1 Special Weapon veteran), so the "counter per option" the owner chose maps onto those model-group counts; nothing in the data ties them to the 5–10 unit size except `pointTiers`, so the UI must keep the total. BSData modifiers (the second Special Weapon veteran at 10 models, the sergeant losing the melee option once a combi-weapon is chosen) come into the data with 6.9c, and the counters respect them. Wargear selections must be stored per unit (see the bullet above).

- [/] **6.18 Army list polish** *(minor; follow-ups from 6.16 review and QA)*
  - **Theme (from 7.10, 2026-12-16):** `ArmyHeaderCard.tsx` (~14) has `bg-gray-800 dark:bg-gray-800 bg-gray-100` and white text, so it stays dark in light mode; fix it as `ArmyCard` was. `Header.tsx` and the app shell pick classes with `useTheme()` because the `dark` class is set on `<html>` by an effect after first paint; setting it before paint (an init script in `layout.tsx`) would let them use `dark:` variants.
  - **Notices (owner decision 2026-12-16):** notices stay until dismissed, and each shows only on the app tab it concerns, not on every tab. Today the save, storage and load notices render in `OpenForgeApp` above whichever tab is open; they concern armies, so they belong on the Armies tab (`OpenForgeTab`) and stay there while the user visits other tabs.
  - **Import polish (from 6.19e QA, minor):** an import into a full list (10 armies, reachable from a second tab or a stale panel) shows the file's warning alert, then creates nothing with no error; show "Army limit reached" instead. The stub warning reads "kept as unavailable placeholder that count 0 points" (fix the article and verb agreement in `armyImport.ts` ~83/~88). The textarea and file picker stay editable while "Importing…".
  - **One notice for two closes (from 6.19b QA):** when the Edit modal is open inside the army view and that army changes in another tab, both close but only the view's notice shows. Cosmetic.
  - Two app tabs loading the same unreadable value can each make an identical backup (a check-then-create race; harmless clutter). Backup keys are never pruned, and there's no way in the app to restore or delete one. **Owner decision (2026-12-16):** add a Backups section to the Profile tab listing each backup with Download and Delete; no automatic pruning. Backup keys are read and removed only through `storedArmies.ts` (persistence rules).
  - While saving is blocked (a backup couldn't be made), the list shows empty even though some stored armies were readable; showing them read-only would be clearer.
  - A unit with `id: ""` keeps it, on load and (since 6.15 keeps imported ids) on import, and then can't be opened: `ArmyDetailTab.tsx` treats `selectedUnitId` `""` as no selection. Re-id empty or whitespace ids in `ensureUniqueUnitIds`.
  - Hand-edited stored units can still crash the app after a safe load (6.15 QA): a point tier with `composition: null` or a non-array `pointTiers` crashes `getUnitModelCeiling` when the unit opens, and `modelGroups: {x: null}` crashes `normalizeModelGroupComposition` in the army list. Load keeps any unit with a string `id` and `name`; sanitise model groups and tiers on load the way import does.
  - Legacy `profiles` units (no data has them; only old saves): "−" isn't greyed out at the floor, and one with no stored composition and profile minimums of 0 loads at 0 models (load normalising covers only units with `modelGroups`).
  - Edit Army's points field accepts 5,000,000,000 and turns `1.5` and `1e3` into `1`, while `0`, `-5` and empty are silently ignored, so its "bad points" message can't be reached (pre-existing).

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
- **Multiple detachments**
  - Supporting multiple detachments within a single army list.

- **10th edition data check-up**
  - Confirm our data matches the final state of 10th edition (the last points update and datasheet changes before 11th), and list what differs. The BSData `wh40k-10e` catalogues we parse may themselves lag or have stopped at some point.

- **Edition Picker**
  - With 11th edition, points and stats follow the official updates as they're published. Saved armies already follow the data (decision 2026-12-14), so an update reaches existing armies on its own.
  - Major task that would warrant being it's own phase due to complexity of overhaul and implementation.
  - Army should be designated as under a certain edition which indicates what rules the app should follow.
  - Support would start at 10th edition and future editions, the latest is 11th.
  - Should be a field during army creation.
  - Should display briefly (10th or 11th) on army card on right side, vertically between the points box and the two bottom buttons for edit and view army. Display like sideways bookmark coming from right edge and coloured grey.
  - This feature would require a prerequisite task of designating all current rules as being under 10th edition, and being seperated from hard logic of app functions. Unit options and such may be different and so rules should be identified as a certain edition as seperate logic that is plugged in when an army is of such an edition.
  - Would also require a special scenario for editing an army where if the edition is changed the user should be warned it will wipe all of that armies data (Perhaps not even allow it to be edited) if the edit is made.

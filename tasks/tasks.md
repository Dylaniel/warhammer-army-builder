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
- **Not yet deployed.** Vercel isn't connected. The app is static, with no backend or environment variables, so it needs no special configuration when it is. Vercel's free Hobby plan is for non-commercial use only.
- **10th edition data is final.** The game has moved to 11th edition, so 10th-edition points and stats no longer change upstream. Supporting 11th is a Parking Lot item.
- **No accounts or server.** Armies live in each user's browser `localStorage`; moving between devices relies on 6.7's import and export.

## Order of work (owner-approved 2026-12-15)

~~7.11~~, ~~7.8~~, ~~6.20~~, ~~6.21~~ and ~~6.11b~~ (done 2026-12-15) → 6.19a–f → 6.9b. 6.18 fits in alongside. Batch 2 (~~6.19a~~, ~~7.10~~) done 2026-12-16. Batch 3: ~~6.19b→f~~ (done 2026-12-16), with ~~6.9b's parser fixes~~ (done 2026-12-16) alongside; then batch 4: 6.18 and the 6.9b UI. From 7.11 on, each task's brief includes its tests.

## Waiting on the owner

- **Install the GitHub CLI and sign in:** unblocks PR enforcement (7.2).
- **Connect Vercel** when ready to deploy.
- **Space Wolves "Wolf Guard Headtakers" twice** (from 6.11b, 2026-12-15): BSData has two separate datasheets, identical in our data apart from the id; the root link to the second carries the comment "Crusade variant". Both are kept for now. Keep both (recommended: it matches BSData), or have the parser skip root links commented "Crusade variant" (it may hide other Crusade-only entries, so it needs a check across all factions first).

---

## Completed phases

Phases 0–5 and tasks 6.1, 6.2, 6.3, 6.4, 6.5, 6.6 and 6.10 are complete and archived in `TASKS_ARCHIVE.md`, each with its merge and QA record.

---

## Phase 6 — Data Serialization & Portability (open work)

> List sharing and JSON ecosystem integration.

- [ ] **6.9b Per-Model Wargear — UI** *(6.9a merged 2026-12-15)*
  - **Parser fixes done** (merged `1046037`, 2026-12-16): helpers in `scripts/bsdata/` with tests; capped groups follow group links (Battle Sisters Squad "Weapon" now lists its 6 real weapons; min 1, no default, so the UI must make the user pick); case-insensitive default match (4 groups); optional additions have bare ids (373 ids, 272 units). Review APPROVE, data QA PASS. Left to the UI: the 21 groups with `min` > 1 and one default, which the UI fills with copies of the default (no new data field). Choice-group option ids keep the `<group>-<choice>` form by design.
  - Also: store each unit's wargear selections in the army, and extend `src/utils/armyIO.ts` so import keeps 6.9a's new fields and the selections (until then, import drops `wargearGroups` and `wargearNames` from units).
  - Reference behaviour, from the official GW app (owner-supplied screenshots): wargear is shown **per model group**, and the widget shape follows the group's size — **checkboxes when the group is a single model** (e.g. Infernus Sergeant), **counters when it has several** (e.g. "Bolt pistol ×4" across 4 Infernus Marines). A "Default Wargear" heading separates the carried loadout from any swaps.
  - Owner's stated concern is clutter — repeating identical rows across five model groups. Mitigations to apply: render nothing for groups with no options; keep the loadout inside the existing collapsed "Wargear Options" accordion rather than expanding every group; surface swap options only where they exist.
  - **DECIDED (2026-08-05): use counters, not per-model checklists.** Owner confirmed after reviewing Sternguard Veteran Squad, which has genuinely complex options ("Any number of models can each have their Sternguard bolt rifle replaced with 1 combi-weapon"; "For every 5 models in this unit, 1 Sternguard bolt rifle can be replaced with one of the following"). A counter per option scales to those "any number" / "1 per 5 models" rules and stays compact; a checklist repeated per model would not. Keep checkboxes only where the group is a single model (the Sergeant), matching the official app.
  - Note the earlier Infernus Squad screenshots were a unit with **no** real options — its three entries are simply its full fixed loadout. Sternguard is the correct reference for what the UI must handle.
  - **From 6.9a QA (read before designing):** choose the widget per wargear group, not per model count: 80 single-model groups are "pick N" choices (Wraithknight secondary weapons 0–2, Telemon arms 2–2) that need a counter even though the model group is one model; only 9 have every option capped at 1. Sternguard's real choices are mostly *model-group quantities* (Bolt Rifle vs Combi-weapon veterans, 0–9 each, plus a 0–1 Special Weapon veteran), so the "counter per option" the owner chose maps onto those model-group counts; nothing in the data ties them to the 5–10 unit size except `pointTiers`, so the UI must keep the total. The data doesn't express BSData modifiers: the second Special Weapon veteran at 10 models, the sergeant losing the melee option once a combi-weapon is chosen. Wargear selections must be stored per unit, which makes 6.19 more pressing.

- [ ] **6.18 Army list polish** *(minor; follow-ups from 6.16 review and QA)*
  - **Theme (from 7.10, 2026-12-16):** `ArmyHeaderCard.tsx` (~14) has `bg-gray-800 dark:bg-gray-800 bg-gray-100` and white text, so it stays dark in light mode; fix it as `ArmyCard` was. `Header.tsx` and the app shell pick classes with `useTheme()` because the `dark` class is set on `<html>` by an effect after first paint; setting it before paint (an init script in `layout.tsx`) would let them use `dark:` variants.
  - Notices never expire: a stale "changed elsewhere" notice stays until dismissed.
  - **Import polish (from 6.19e QA, minor):** an import into a full list (10 armies, reachable from a second tab or a stale panel) shows the file's warning alert, then creates nothing with no error; show "Army limit reached" instead. The stub warning reads "kept as unavailable placeholder that count 0 points" (fix the article and verb agreement in `armyImport.ts` ~83/~88). The textarea and file picker stay editable while "Importing…".
  - **One notice for two closes (from 6.19b QA):** when the Edit modal is open inside the army view and that army changes in another tab, both close but only the view's notice shows. Cosmetic.
  - Two app tabs loading the same unreadable value can each make an identical backup (a check-then-create race; harmless clutter). Backup keys are never pruned, and there's no way in the app to restore or delete one.
  - While saving is blocked (a backup couldn't be made), the list shows empty even though some stored armies were readable; showing them read-only would be clearer.
  - A unit with `id: ""` keeps it, on load and (since 6.15 keeps imported ids) on import, and then can't be opened: `ArmyDetailTab.tsx` treats `selectedUnitId` `""` as no selection. Re-id empty or whitespace ids in `ensureUniqueUnitIds`.
  - Hand-edited stored units can still crash the app after a safe load (6.15 QA): a point tier with `composition: null` or a non-array `pointTiers` crashes `getUnitModelCeiling` when the unit opens, and `modelGroups: {x: null}` crashes `normalizeModelGroupComposition` in the army list. Load keeps any unit with a string `id` and `name`; sanitise model groups and tiers on load the way import does.
  - Legacy `profiles` units (no data has them; only old saves): "−" isn't greyed out at the floor, and one with no stored composition and profile minimums of 0 loads at 0 models (load normalising covers only units with `modelGroups`).
  - Edit Army's points field accepts 5,000,000,000 and turns `1.5` and `1e3` into `1`, while `0`, `-5` and empty are silently ignored, so its "bad points" message can't be reached (pre-existing).

- [ ] **6.19 Saved armies store a full copy of every unit** *(MAJOR, pre-existing; found by 6.9a QA)*
  - **6.19a done** (merged `800bbb6`, 2026-12-15): `src/utils/rosterLoader.ts` (`loadRoster`, cached per roster and per file; a failed load rejects and is evicted; `createRosterLoader(importFile)` for tests); `useFactionUnits` wraps it; `createArmyUnit` sets `datasheetId` and `roster`. Review APPROVE, runtime smoke check passed, CI green incl. build. Import still drops the two fields (6.19e). 
  - **6.19b done** (merged `23130c8`, 2026-12-16): `Army.id` required; `armyId.ts` (`generateArmyId`, `withNewArmyId`); load repairs ids silently to `legacy-<index>` (`assignArmyIds`); import mints a new id; view, edit and delete by id; `decideArmyView` keeps the view and Edit modal open unless their own army changed or is gone; Edit modal keeps typed text across unrelated reloads; the two `eslint-disable` lines are gone. Review APPROVE; QA Pass 1 found one minor defect (fixed, loop 1 PASS); CI green.
  - **6.19c done** (merged `5935385`, 2026-12-16): `types/storedArmy.ts`, `storedArmyHydration.ts` (toStored*, hydrate*, stubs, name re-link, `legacyArmyToStored`, `compareArmyChoices` with a `roster-unavailable` kind), `storedArmyShape.ts` (shared sanitizer, envelope ok/newer/unreadable); `normalizeStoredUnit` skips stubs. Not wired. Decided by the implementer, accepted in review: a stored unit's unknown fields are dropped and counted lossy (a unit is rebuilt from memory on save, so extras can't survive; the count triggers the backup); army fields are kept. Review APPROVE (round trip over 2,386 real units byte-stable, no roster mutation). Routed: blank `datasheetId` and a `__proto__` composition key in the sanitizer, and every `ChoiceLoss` counting as lossy, to 6.19d; validating unit `quantity` to 6.19e.
  - **6.19d done** (merged `f2cf99b`, 2026-12-16): armies saved to `armies-v2` as references; async load rebuilds units from faction data; legacy `armies` migrates (removed only when every choice carried over, else kept with a notice and "Delete old copy", also on the Profile tab); newer `schemaVersion` blocks saving; 0-point stubs for missing datasheets; saves wait during a cross-tab reload; Clear All removes the old copy. Review APPROVE plus a fix pass for its lows; QA Pass 1 PASS. Startup with 10 big-faction armies about 2 s on the dev server, so eager hydration stays (no per-army fallback). Accepted: an edit made while another tab's save is reloading is replaced by that save; counts above a unit's maximum are clamped silently in migration as the old loader always did. Rules and docs updated after merge (6.19f's docs part, except import/export, which waits for 6.19e).
  - **6.19e done** (merged `dfcd6a4`, 2026-12-16): reference export (`format: 'openforge-army'`, `schemaVersion` 2, choices only); dual-format async import (`importArmy`, `armyImport.ts`) rebuilt from current data; 4,000-point ceiling at current prices; fresh id; unknown rosters and missing datasheets become 0-point stubs with a warning; a known roster that fails to load refuses the import (review finding, fixed: stubs would hide points from the ceiling); untrusted roster names reach only known rosters (`isKnownRoster`); `quantity` must be a whole number ≥ 1. Review APPROVE, QA Pass 1 PASS; four minor findings to 6.18.
  - **6.19f done** (2026-12-16): delete-all clearing the legacy key shipped in 6.19d; the doc check was done after 6.19d and 6.19e merged (`persistence.md`, `army-import.md`, `AGENTS.md` §3, `src/data/README.md`, `src/utils/README.md`).
  - Each unit added to an army is stored in `localStorage['armies']` as a full copy of its datasheet, with every model group, weapon, ability and option. Space Marines units average about 7 KB and many characters are 55–65 KB, so ten average random 2000-point Space Marines armies measured about 3.45 million characters (an estimate from 300 seeded random armies; the 95th percentile was 5.6 million), around or over the usual 5 MB per-site storage limit. Since 6.16 a failed save shows a notice instead of failing silently, but the armies still can't be saved.
  - Store a reference instead (faction, unit id, the unit's own state: composition, wargear selections, warlord, enhancement), and rebuild the full unit from the faction data when an army loads. Needs a migration for saved armies and for import/export (`armyIO.ts`), and must keep units whose datasheet no longer exists. Plan it before 6.9b, which adds wargear selections to the stored unit. (The Claude desktop browser pane allowed over 20 million characters, so its quota isn't representative; measure in a stock browser.)
  - **Design (2026-12-13):** `tasks/designs/6.19-stored-army-references.md`, with the owner's answers of 2026-12-14 folded into its body (2026-12-15). Keep full units in memory and convert at the storage boundary. Per unit, save only `{instanceId, datasheetId, roster, name, composition, selectedOptions, quantity?, isWarlord?}`: no prices and no datasheet content (Decisions). Use a new `armies-v2` key with a `schemaVersion` envelope, rebuild units from faction data on load (a cached `loadRoster` extracted from `useFactionUnits`), and keep a unit whose datasheet is gone as a stub. An option that no longer exists resets to the default. The old `armies` key is removed once every choice carries over, and kept as the backup only when one can't. About 300 K characters per Space Marines army becomes about 4 K. Folds in 6.18's stable army ids.
  - **Phases** (each ships alone, in order): **6.19a** extract `rosterLoader.ts`; `createArmyUnit` records `datasheetId` and `roster` (additive). **6.19b** stable army ids; view, edit and delete by id (high, persistence). **6.19c** pure stored-shape, hydration and sanitiser modules with Vitest tests, not wired (after 7.11). **6.19d** wire `armies-v2`, async load and migration (high). **6.19e** import and export: same choices-only format, files from before 6.19 still import, export then import then export loses nothing (high). **6.19f** delete-all clears the legacy key; docs. 6.9b then adds wargear selections to the stored unit, as counts, and bumps `schemaVersion`.

---

## Phase 7 — Process & Infrastructure

> From the agent-context and PR audit (2026-12). Code-side items follow the PR rules in AGENTS.md §5.

- [ ] **7.2 PR enforcement on `main`** *(needs the owner: install the GitHub CLI and sign in)*
  - Protect `main`: require a pull request, require the 7.1 check (`CI / check`), block force-pushes. Docs-only commits are exempt by policy, but GitHub can't exempt by file type, so the owner account keeps bypass and the code/docs split stays a convention. Required approvals stay off: every agent works under the owner's login (see `ORCHESTRATOR.md` §7).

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

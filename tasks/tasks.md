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
- **`Max Point Tester` stays.** The fixture in `src/data/units.json` is kept deliberately so the over-points warning stays testable. 6.21 lowers it from 200,000 to 2,500 points so it fits the army cap and still trips the warning on a 2,000-point list. Before any public launch, gate it behind a dev-only flag rather than deleting it. *(the earlier removal was reverted in `b1f60c8`; new size 2026-12-14)*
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

7.11 (tests first) → 7.8 → 6.20 and 6.21 → 6.19a–f → 6.9b. 6.11b, 6.18 and 7.10 fit in alongside. From 7.11 on, each task's brief includes its tests.

## Waiting on the owner

- **Install the GitHub CLI and sign in:** unblocks PR enforcement (7.2).
- **Connect Vercel** when ready to deploy.

---

## Completed phases

Phases 0–5 and tasks 6.1, 6.2, 6.3, 6.4, 6.5, 6.6 and 6.10 are complete and archived in `TASKS_ARCHIVE.md`, each with its merge and QA record.

---

## Phase 6 — Data Serialization & Portability (open work)

> List sharing and JSON ecosystem integration.

- [ ] **6.9b Per-Model Wargear — UI** *(6.9a merged 2026-12-15)*
  - **Parser fixes first, from 6.9a QA** (minor, not regressions): (1) Battle Sisters Squad, model group `battle-sister-w-special-or-heavy-weapon`, group "Weapon": its options are the library-group links "Special Weapons" / "Heavy Weapons", so the real weapons are lost; group links inside a capped group are emitted as options (`classifyContainerEntry` handles only containers). (2) The default-name fallback is case-sensitive (`choices[i].name === defaultName`), so 4 groups get no default or `replaces` (listed in `src/data/README.md`). (3) Cosmetic: recovered wrapper slots keep the wrapper prefix in ids (`wargear-options-hunter-killer-missile`). Also handle the 21 groups with `min` > 1 and one default (README).
  - Also: store each unit's wargear selections in the army, and extend `src/utils/armyIO.ts` so import keeps 6.9a's new fields and the selections (until then, import drops `wargearGroups` and `wargearNames` from units).
  - Reference behaviour, from the official GW app (owner-supplied screenshots): wargear is shown **per model group**, and the widget shape follows the group's size — **checkboxes when the group is a single model** (e.g. Infernus Sergeant), **counters when it has several** (e.g. "Bolt pistol ×4" across 4 Infernus Marines). A "Default Wargear" heading separates the carried loadout from any swaps.
  - Owner's stated concern is clutter — repeating identical rows across five model groups. Mitigations to apply: render nothing for groups with no options; keep the loadout inside the existing collapsed "Wargear Options" accordion rather than expanding every group; surface swap options only where they exist.
  - **DECIDED (2026-08-05): use counters, not per-model checklists.** Owner confirmed after reviewing Sternguard Veteran Squad, which has genuinely complex options ("Any number of models can each have their Sternguard bolt rifle replaced with 1 combi-weapon"; "For every 5 models in this unit, 1 Sternguard bolt rifle can be replaced with one of the following"). A counter per option scales to those "any number" / "1 per 5 models" rules and stays compact; a checklist repeated per model would not. Keep checkboxes only where the group is a single model (the Sergeant), matching the official app.
  - Note the earlier Infernus Squad screenshots were a unit with **no** real options — its three entries are simply its full fixed loadout. Sternguard is the correct reference for what the UI must handle.
  - **From 6.9a QA (read before designing):** choose the widget per wargear group, not per model count: 80 single-model groups are "pick N" choices (Wraithknight secondary weapons 0–2, Telemon arms 2–2) that need a counter even though the model group is one model; only 9 have every option capped at 1. Sternguard's real choices are mostly *model-group quantities* (Bolt Rifle vs Combi-weapon veterans, 0–9 each, plus a 0–1 Special Weapon veteran), so the "counter per option" the owner chose maps onto those model-group counts; nothing in the data ties them to the 5–10 unit size except `pointTiers`, so the UI must keep the total. The data doesn't express BSData modifiers: the second Special Weapon veteran at 10 models, the sergeant losing the melee option once a combi-weapon is chosen. Wargear selections must be stored per unit, which makes 6.19 more pressing.

- [ ] **6.11b Sub-factions: the remaining chapters and Emperor's Children** *(6.11a merged 2026-12-13; parser work, so after 6.9a)*
  - Add the six chapters with no data yet (Ultramarines 16 own units, Imperial Fists 3, Iron Hands 2, Raven Guard 2, Salamanders 2, White Scars 2) as Space Marines sub-factions, with parser overlays and own-unit files. Add Emperor's Children (26 units in BSData) as its own top-level faction: its catalogue is a standalone codex like Death Guard, not an overlay on Chaos Space Marines. Check whether Ynnari (which imports the Aeldari library) should be an Aeldari sub-faction. Also: `composeChapterRoster` stamps only base units, so chapter units rely on their own JSON `faction` matching the chapter name (true today, unenforced); stamp them too, and fix the stale filter comment in `src/utils/chapterRoster.ts`. Move `space-wolves.json`'s duplicate `Wolf Guard Headtakers` (from 6.15) here, since it is chapter data.
  - Background: chapters in BSData are additive overlays on `Imperium - Space Marines.cat` (base 129 units in BSData; 158 in our data including Legends). Thousand Sons, Death Guard and World Eaters are full codexes, so they stay top-level factions.

- [ ] **6.18 Army list polish** *(minor; follow-ups from 6.16 review and QA)*
  - **Stable army ids** *(moved to 6.19b)*: the army detail view still tracks the army by list position. 6.16 closes it (and any open Edit modal) whenever another tab writes, so no edit can land on the wrong army, but that also closes them when another tab changed some other army. Give each army a stable id (assigned on load, kept on save and export) and track the detail view and Edit modal by id; then only close them when their own army changes.
  - `OpenForgeApp.tsx` has two `eslint-disable-next-line react-hooks/exhaustive-deps` comments (the load and storage-listener effects). They hide no bug today; refactor them away (`useCallback` or a ref).
  - Notices never expire: a stale "changed elsewhere" notice stays until dismissed.
  - Two app tabs loading the same unreadable value can each make an identical backup (a check-then-create race; harmless clutter). Backup keys are never pruned, and there's no way in the app to restore or delete one.
  - While saving is blocked (a backup couldn't be made), the list shows empty even though some stored armies were readable; showing them read-only would be clearer.
  - A unit with `id: ""` keeps it, on load and (since 6.15 keeps imported ids) on import, and then can't be opened: `ArmyDetailTab.tsx` treats `selectedUnitId` `""` as no selection. Re-id empty or whitespace ids in `ensureUniqueUnitIds`.
  - Hand-edited stored units can still crash the app after a safe load (6.15 QA): a point tier with `composition: null` or a non-array `pointTiers` crashes `getUnitModelCeiling` when the unit opens, and `modelGroups: {x: null}` crashes `normalizeModelGroupComposition` in the army list. Load keeps any unit with a string `id` and `name`; sanitise model groups and tiers on load the way import does.
  - Legacy `profiles` units (no data has them; only old saves): "−" isn't greyed out at the floor, and one with no stored composition and profile minimums of 0 loads at 0 models (load normalising covers only units with `modelGroups`).
  - Edit Army's points field accepts 5,000,000,000 and turns `1.5` and `1e3` into `1`, while `0`, `-5` and empty are silently ignored, so its "bad points" message can't be reached (pre-existing).

- [ ] **6.19 Saved armies store a full copy of every unit** *(MAJOR, pre-existing; found by 6.9a QA)*
  - Each unit added to an army is stored in `localStorage['armies']` as a full copy of its datasheet, with every model group, weapon, ability and option. Space Marines units average about 7 KB and many characters are 55–65 KB, so ten average random 2000-point Space Marines armies measured about 3.45 million characters (an estimate from 300 seeded random armies; the 95th percentile was 5.6 million), around or over the usual 5 MB per-site storage limit. Since 6.16 a failed save shows a notice instead of failing silently, but the armies still can't be saved.
  - Store a reference instead (faction, unit id, the unit's own state: composition, wargear selections, warlord, enhancement), and rebuild the full unit from the faction data when an army loads. Needs a migration for saved armies and for import/export (`armyIO.ts`), and must keep units whose datasheet no longer exists. Plan it before 6.9b, which adds wargear selections to the stored unit. (The Claude desktop browser pane allowed over 20 million characters, so its quota isn't representative; measure in a stock browser.)
  - **Design (2026-12-13):** `tasks/designs/6.19-stored-army-references.md`, with the owner's answers of 2026-12-14 at the top of its section 8, which override the rest. Keep full units in memory and convert at the storage boundary. Per unit, save only `{instanceId, datasheetId, roster, name, composition, selectedOptions, quantity?, isWarlord?}`: no prices and no datasheet content (Decisions). Use a new `armies-v2` key with a `schemaVersion` envelope, rebuild units from faction data on load (a cached `loadRoster` extracted from `useFactionUnits`), and keep a unit whose datasheet is gone as a stub. An option that no longer exists resets to the default. The old `armies` key is removed once every choice carries over, and kept as the backup only when one can't. About 300 K characters per Space Marines army becomes about 4 K. Folds in 6.18's stable army ids.
  - **Phases** (each ships alone, in order): **6.19a** extract `rosterLoader.ts`; `createArmyUnit` records `datasheetId` and `roster` (additive). **6.19b** stable army ids; view, edit and delete by id (high, persistence). **6.19c** pure stored-shape, hydration and sanitiser modules with Vitest tests, not wired (after 7.11). **6.19d** wire `armies-v2`, async load and migration (high). **6.19e** import and export: same choices-only format, files from before 6.19 still import, export then import then export loses nothing (high). **6.19f** delete-all clears the legacy key; docs. 6.9b then adds wargear selections to the stored unit, as counts, and bumps `schemaVersion`.

- [ ] **6.20 Refuse a save that would overflow browser storage** *(persistence: review and QA; independent of 6.19)*
  - Today a save that hits the storage limit fails after the fact. `saveArmiesToStorage` returns an error, a notice says so, and the change stays on screen, unsaved, until a reload loses it. The owner wants the user warned and the save prevented (2026-12-14).
  - Agreed with the owner: browsers don't report the room left, so try the save. If the browser refuses it, undo the change that caused it, so the screen matches what's saved, and warn that it wasn't saved and that exporting or deleting an army frees space.
  - An early warning only if it rests on a conservative estimate. It must say it's an estimate, show current use (characters across all of this site's storage keys) and the expected limit, e.g. "about 4.1M of an estimated 5M characters". Pick the estimate from browsers' documented localStorage limits and say which one in the code.
  - Matters most before 6.19, while armies store full datasheets (ten large Space Marines armies reach the limit). It stays as a safety net after.
- [ ] **6.21 4,000-point ceiling on any army** *(owner decision 2026-12-14; touches points and import, so review and QA)*
  - An army's points limit can't be set above 4,000, in the new army form, the edit form or an import.
  - Adding a unit, or raising a unit's model count, that would take the army's total past 4,000 is refused with a message. Up to 4,000, the existing over-limit warning is unchanged.
  - A saved army already over either bound loads untouched (saved data is never cut), but can't grow until it's back under. An import over either bound is refused with a clear message.
  - The `Max Point Tester` fixture drops from 200,000 to 2,500 points (Decisions).

---

## Phase 7 — Process & Infrastructure

> From the agent-context and PR audit (2026-12). Code-side items follow the PR rules in AGENTS.md §5.

- [ ] **7.2 PR enforcement on `main`** *(needs the owner: install the GitHub CLI and sign in)*
  - Protect `main`: require a pull request, require the 7.1 check (`CI / check`), block force-pushes. Docs-only commits are exempt by policy, but GitHub can't exempt by file type, so the owner account keeps bypass and the code/docs split stays a convention. Required approvals stay off: every agent works under the owner's login (see `ORCHESTRATOR.md` §7).

- [ ] **7.8 Parser docs next to the parser** *(docs; after 6.9a merges, because 6.9a edits `src/data/README.md`)*
  - Split `src/data/README.md`: it keeps what the data is (files, unit shape, chapter rosters, known data issues), and a new `scripts/README.md` explains how `parse-bsdata.ts` produces it (steps, what it models and what it doesn't, how to check a run with `data-audit`, and where parser tests live, moving the tests line added to `src/data/README.md` by 7.11). Then point `scripts/CLAUDE.md` at `@README.md` as well as the data README.
  - Done when: both READMEs are under ~120 lines, say each fact once, and pass the doc-sync truth check.
- [ ] **7.9 Doc-check script for `orchestrator-doc-sync`** *(low priority; code, so implementer and review)*
  - `.claude/skills/orchestrator-doc-sync/scripts/doc-check.mjs`, read-only:
    - `refs`: backticked paths and function names in docs that no longer exist (paths relative to the repo or the doc's folder; history mentions can be allow-listed);
    - `rules`: `paths:` patterns that match no file;
    - `map <files>`: which docs cover each changed file (folder README, rules, docs naming it or its exports);
    - `sizes`: docs over their size target.
  - A shell prototype of `refs` from the 2026-12-14 audit worked but was noisy on relative paths.
- [ ] **7.10 Code comments and small gaps found by the doc audit** *(Low tier; touches `src/` and `scripts/`, so review)*
  - Stale comments:
    - `scripts/parse-bsdata.ts` header still calls `factions-v3/` a staging folder that the app doesn't use;
    - the `armyIO.ts` header points to a QuotaExceededError guard in `OpenForgeApp.tsx` that now lives in `saveArmiesToStorage`;
    - the `resolveModelGroupPoints` comment says it takes the cheapest tier at or above the total, but equal totals keep data order.
  - Import accepts an army `points` of 0 or below with only a warning, while storage load defaults a negative value to 0 (with a backup and notice on the next load). Import should apply the same rule as load.
  - **Confirmed by 7.11:** a unit whose `pointTiers` has a tier with `composition: null` throws `TypeError` in `getUnitModelCeiling`, `resolveModelGroupPoints` (unguarded `Object.values(tier.composition)`) and `applyModelGroupDelta`; `normalizeModelGroupComposition` doesn't (`getSmallestTier` skips bad tiers). Reachable by hand-editing stored data (load keeps such units; see 6.18). Guard them, and turn the three `it.todo` entries in `src/utils/unitUtils.test.ts` into real tests (one sits outside its `describe`; move it in).
  - UI rules: `Header` picks classes with `useTheme()` instead of `dark:` variants, and `ArmyCard` and some modal class lists stack conflicting colour classes. Fix only where it's a small change.
- [/] **7.11 Unit tests with Vitest** *(owner approved 2026-12-14; before 6.19c; code on `task-7.11-vitest`, briefed 2026-12-15)*
  - Add Vitest as a dev dependency, an `npm test` script, and a test step in CI. Start with tests for the existing pure functions with the most risk: stored-army parsing (`parseStoredArmies`), pricing and minimum size (`unitUtils.ts`), and import validation (`parseAndValidateArmyJson`). 6.19c then adds tests for the conversion and rebuild functions.
  - Done when: `npm test` passes locally and in CI, and tests sit next to the code they cover.
  - **Make tests part of every later task** (owner decision 2026-12-15): AGENTS.md says every change that introduces or changes logic ships tests and how to run them; the implementer definition and brief template list the tests in acceptance criteria; the reviewer checklist returns REQUEST_CHANGES when logic arrives without tests; the review gate in ORCHESTRATOR.md checks for them; the relevant folder READMEs say where tests live. **Done 2026-12-15** (docs on `main`: AGENTS.md §6, implementer and reviewer definitions, brief templates, reviewer checklist, ORCHESTRATOR.md §7, the review-gate and merge skills, the `src/utils`, `src/components` and `src/data` READMEs). At merge, the doc sync adds `npm test` to RUNBOOK's checks and CI lines.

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

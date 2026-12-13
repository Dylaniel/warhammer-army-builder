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
- **`Max Point Tester` stays.** The 200,000-point fixture in `src/data/units.json` is kept deliberately so the over-points warning stays testable. Before any public launch, gate it behind a dev-only flag rather than deleting it. *(the earlier removal was reverted in `b1f60c8`)*
- **Wargear uses counters.** One counter per wargear option per model group; checkboxes only where the group is a single model (e.g. a Sergeant), matching the official app. *(from 6.9)*

### Intentional Out-of-Scope Decisions

The following items appeared in earlier planning but have been **deliberately scoped out**. Do not re-implement them without explicit discussion.

| Item | Rationale |
|---|---|
| Hard points enforcement (blocking) | App warns but never blocks. Homebrew flexibility is a core project value. |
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
- **No accounts or server.** Armies live in each user's browser `localStorage`; moving between devices relies on 6.7's import and export.

## Waiting on the owner

- **Install the GitHub CLI and sign in:** unblocks PR enforcement (7.2).
- **6.7:** decide whether to add file download/upload alongside copy and paste.
- **Connect Vercel** when ready to deploy.

---

## Completed phases

Phases 0–5 and tasks 6.1, 6.2, 6.3, 6.4, 6.5, 6.6 and 6.10 are complete and archived in `TASKS_ARCHIVE.md`, each with its merge and QA record.

---

## Phase 6 — Data Serialization & Portability (open work)

> List sharing and JSON ecosystem integration.

- [/] **6.4a Fix lost updates on army-list actions** *(found by 6.4 QA)*
  - `OpenForgeTab.tsx` built new state from the render-time `armies` prop in `handleCreateArmy`, the army card's delete handler and the `EditArmyModal` submit, so two actions landing together could drop one.
  - **Fixed on the 6.7 branch** (`d3cbc72`: all three now use `setArmies(prev => ...)`). Closes when 6.7 merges.

- [ ] **6.4b Sanitize legacy composition display values** *(found by Task 6.4 Pass 2 QA — minor)*
  - `describeUnitComposition`'s legacy fallback in `unitUtils.ts` (~lines 151-155) interpolates `count` with no type/finite check, so a corrupted legacy `composition` renders literal roster text like `-3x Sergeant, nullx Marine, notanumberx Garbage`. No crash and no `NaN`, but inconsistent with the `modelGroups` path, which coerces defensively via `normalizeModelGroupComposition`.

- [/] **6.7 Army Import / Export via JSON** — *in progress on `task-6.7-import-export` (pushed, not merged)*
  - Built: clipboard export with a textarea fallback (`ArmyDetailTab`), paste-to-import during army creation (`NewArmyModal`), all parsing and validation in `src/utils/armyIO.ts`.
  - QA: Pass 1 failed (six defects, two of them app crashes from unchecked nested import data). Loop 1 fixes committed (`e47cab8`, `3598524`, `d3cbc72`, `932d286`). The final pass was interrupted twice and has not run.
  - Next: static review and final QA under the review gate in `ORCHESTRATOR.md` §7. Owner raised adding file download/upload alongside copy/paste — undecided.

- [ ] **6.8 Per-Model Wargear — parser hydration** *(prerequisite for 6.9)*
  - `ModelGroup.equippedWargear` and `ModelGroup.availableOptions` exist in `army.ts` but are **empty for all 1597 units** — `parse-bsdata.ts` never populated them. Extend the parser to resolve BSData `entryLink`/`infoLink` references (including into the shared `* Library.cat` catalogues) and fill both fields, keeping the two concepts distinct: `equippedWargear` = what this group already carries (display), `availableOptions` = what it may swap (choice), with `exclusiveWith` for conflicting selections.
  - Attempted to measure how often rank-and-file models (vs. leaders) have real wargear choices, in order to size the UI clutter risk. **The measurement failed and its numbers must not be trusted** — an ad-hoc script reached only 60-169 of 1597 units because it did not resolve `entryLink`s, so its "88% have no wargear choice" reflects unresolved links rather than genuine absence. The owner's own screenshot of the official app shows Infernus Marine (rank-and-file) carrying Bolt pistol / Pyreblaster / Close combat weapon, directly contradicting it. The real frequency distribution falls out of this task as a by-product; decide 6.9's UI only once it exists.

- [ ] **6.9 Per-Model Wargear — UI** *(blocked on 6.8)*
  - Reference behaviour, from the official GW app (owner-supplied screenshots): wargear is shown **per model group**, and the widget shape follows the group's size — **checkboxes when the group is a single model** (e.g. Infernus Sergeant), **counters when it has several** (e.g. "Bolt pistol ×4" across 4 Infernus Marines). A "Default Wargear" heading separates the carried loadout from any swaps.
  - Owner's stated concern is clutter — repeating identical rows across five model groups. Mitigations to apply: render nothing for groups with no options; keep the loadout inside the existing collapsed "Wargear Options" accordion rather than expanding every group; surface swap options only where they exist.
  - **DECIDED (2026-08-05): use counters, not per-model checklists.** Owner confirmed after reviewing Sternguard Veteran Squad, which has genuinely complex options ("Any number of models can each have their Sternguard bolt rifle replaced with 1 combi-weapon"; "For every 5 models in this unit, 1 Sternguard bolt rifle can be replaced with one of the following"). A counter per option scales to those "any number" / "1 per 5 models" rules and stays compact; a checklist repeated per model would not. Keep checkboxes only where the group is a single model (the Sergeant), matching the official app.
  - Note the earlier Infernus Squad screenshots were a unit with **no** real options — its three entries are simply its full fixed loadout. Sternguard is the correct reference for what the UI must handle.

- [ ] **6.11 Space Marine Chapter selection (and sub-faction gating generally)**
  - Owner request: the army builder never asks which **Chapter** a Space Marines army belongs to, but Chapter gates which named characters are legal (Roboute Guilliman / Marneus Calgar for Ultramarines, Lion El'Jonson for Dark Angels, etc.).
  - **Verified against BSData — chapters are ADDITIVE overlays, not separate rosters.** Base `Imperium - Space Marines.cat` has 129 units; each chapter catalogue adds only its own named characters on top: Ultramarines 16, Space Wolves 49, Blood Angels 27, Black Templars 20, Dark Angels 19, Deathwatch 16, Imperial Fists 3 (Lysander, Tor Garadon, Pedro Kantor), Iron Hands 2, Raven Guard 2, Salamanders 2, White Scars 2.
  - Six chapters have **no representation at all** in `SUPPORTED_FACTIONS` today: Ultramarines, Imperial Fists, Iron Hands, Raven Guard, Salamanders, White Scars.
  - **Answering the owner's question about other factions:** Thousand Sons is already correct — it is its own full codex catalogue (`Chaos - Thousand Sons.cat`, 68 shipped units), not a sub-faction of Chaos Space Marines, so it needs no gating. Death Guard and World Eaters likewise. The only genuine sub-faction/overlay structure found is Space Marine chapters. (Aeldari has `Craftworlds`/`Drukhari`/`Ynnari` catalogues, but an ad-hoc extraction returned 0 units for all three because they resolve via `entryLink`s — **unverified, do not treat as assessed**. Shipped Aeldari 100 / Drukhari 48 look healthy.)
  - `Chaos - Emperor's Children.cat` (26 units) exists in BSData but is **missing entirely** from `SUPPORTED_FACTIONS`.

- [ ] **6.12 BUG (MAJOR): chapter factions ship without the core Space Marine roster**
  - Direct consequence of the overlay structure found in 6.11, and it is live right now. `blood-angels.json` (27), `dark-angels.json` (19), `black-templars.json` (20), `space-wolves.json` (42) and `deathwatch.json` (11) each contain **only** that chapter's own characters — none of the ~129 core Space Marine datasheets.
  - So a Blood Angels army today cannot add Intercessors, Terminators, a basic Captain, or any core unit; the picker offers only Death Company / Sanguinor / Dante and similar. Five of 27 factions are effectively unusable for real list-building.
  - Fix direction: model a chapter as `base Space Marines roster + chapter overlay` rather than as a standalone faction, which resolves 6.11 and 6.12 together.

- [ ] **6.13 BUG (MAJOR): T'au Empire never loads** *(found by 6.6 QA)*
  - `useFactionUnits.ts` (~line 33) turns `T'au Empire` into `t'au-empire`, but the data file is `t-au-empire.json`, so every category in a T'au army is empty. Normalize the apostrophe and confirm the other 26 factions still resolve.

- [ ] **6.14 BUG (MAJOR): saved armies can be wiped on app start** *(found by 6.6 QA)*
  - `OpenForgeApp.tsx` (~lines 33-37): the save effect runs on mount while `armies` is still the initial `[]`, before the load effect has applied, and can overwrite a saved roster. Skip saving until the initial load has happened. (The 6.7 branch wraps the save in try/catch but does not fix this.)

- [ ] **6.15 Small fixes bundle** *(minor, from 6.6 QA)*
  - Unused `getAllUnits` / `getUnitsByRole` / `getUnitById` in `unitUtils.ts`: delete or document. Fractional composition counts (e.g. `3.7x`) pass validation. A unit zeroed to 0 models still costs its cheapest tier — confirm whether the round-up decision covers this. `toFinitePoints` accepts negative and scientific-notation totals. `scripts/hydrate-units.js` help text says `units.json` but it writes to `src/data/factions/`.

---

## Phase 7 — Process & Infrastructure

> From the agent-context and PR audit (2026-12). Code-side items follow the PR rules in AGENTS.md §5.

- [ ] **7.1 CI workflow**
  - GitHub Actions on pull requests to `main`: `npm ci`, `npx tsc --noEmit`, `npx next lint`, `npm run build`, on Linux (matching Vercel's build environment). No CI exists today.

- [ ] **7.2 PR enforcement on `main`** *(needs the owner: install the GitHub CLI and sign in)*
  - Protect `main`: require a pull request, require the 7.1 checks, block force-pushes. Docs-only commits are exempt by policy, but GitHub can't exempt by file type, so the owner account keeps bypass and the code/docs split stays a convention. Required approvals stay off: every agent works under the owner's login (see `ORCHESTRATOR.md` §7).

- [ ] **7.3 Take `geminiUnitInterfacesExample.ts` out of the build**
  - Historical design reference at the repo root that `tsc` still compiles (it broke the build once). Move it to `docs/archive/` under a non-`.ts` name, or exclude it in `tsconfig.json`.

- [ ] **7.4 Split oversized components** *(blocked until 6.7 merges, since 6.7 edits `ArmyDetailTab`)*
  - `ArmyDetailTab.tsx` (730 lines) and `UnitDetailTab.tsx` (446) break the ~150-line rule, and every UI task has to read them whole. Start by moving `WarlordWarningBanner`, `ExportArmyControl` and `AvailableUnitRow` into their own files.

- [ ] **7.5 Verify role wiring in a fresh session** *(do first in the next session; orchestrator only, no code)*
  - `CLAUDE.md` and the `.claude/agents/` types are read at session start, so they couldn't be tested in the session that created them. Check that a fresh orchestrator states its role unprompted, that `openforge-implementer`, `openforge-reviewer` and `openforge-qa` appear as agent types, and whether sub-agents receive `CLAUDE.md` (probe with a Haiku agent told nothing about its role). If sub-agents don't get it, keep the role line in every brief (`ORCHESTRATOR.md`, Briefing). Also confirm sub-agents no longer read the orchestrator's memory notes as their own.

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

- **Edition Picker**
  - Major task that would warrant being it's own phase due to complexity of overhaul and implementation.
  - Army should be designated as under a certain edition which indicates what rules the app should follow.
  - Support would start at 10th edition and future editions, the latest is 11th.
  - Should be a field during army creation.
  - Should display briefly (10th or 11th) on army card on right side, vertically between the points box and the two bottom buttons for edit and view army. Display like sideways bookmark coming from right edge and coloured grey.
  - This feature would require a prerequisite task of designating all current rules as being under 10th edition, and being seperated from hard logic of app functions. Unit options and such may be different and so rules should be identified as a certain edition as seperate logic that is plugged in when an army is of such an edition.
  - Would also require a special scenario for editing an army where if the edition is changed the user should be warned it will wipe all of that armies data (Perhaps not even allow it to be edited) if the edit is made.

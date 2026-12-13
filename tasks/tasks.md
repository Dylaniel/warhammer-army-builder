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
- **Army import/export:** decide whether to add file download/upload alongside copy and paste (6.7 shipped copy and paste only).
- **Connect Vercel** when ready to deploy.
- **Space Marine chapters (6.11):** add Ultramarines, Imperial Fists, Iron Hands, Raven Guard, Salamanders and White Scars (and Emperor's Children) as separate factions, or ask for a Chapter inside a Space Marines army? The orchestrator recommends separate factions: it reuses 6.12's composed rosters and the existing faction filter.
- **Zero-model pricing (6.15):** should a unit whose counters are all set to 0 still cost its cheapest tier, or 0 pts (or be blocked)?

---

## Completed phases

Phases 0–5 and tasks 6.1, 6.2, 6.3, 6.4, 6.5, 6.6 and 6.10 are complete and archived in `TASKS_ARCHIVE.md`, each with its merge and QA record.

---

## Phase 6 — Data Serialization & Portability (open work)

> List sharing and JSON ecosystem integration.

- [ ] **6.8 Per-Model Wargear — parser hydration gaps** *(prerequisite for 6.9; re-scoped 2026-12-13)*
  - **The old premise is stale.** The 6.6 parser already fills these fields: in `factions-v3`, `ModelGroup.equippedWargear` is set on 391 of 1597 units (1098 of 2804 groups) and `availableOptions` on 935 units (1052 groups), with `exclusiveWith` (Sternguard Veteran Sergeant, for example, has combi-weapon / bolt rifle options). 510 units have neither, and 374 of those are single-model units (characters, vehicles, monsters), so the gap is mostly there.
  - Scope now: find why those 510 units come out empty (likely loadouts reached through `entryLink`s into the shared `* Library.cat` catalogues, or selections on the unit rather than on a model entry), fill both fields where BSData has the data, and leave units that genuinely have no wargear empty. Keep the two concepts distinct: `equippedWargear` = what the group carries (display), `availableOptions` = what it may swap (choice).
  - **Status (2026-12-13):** implemented on `task-6.8-wargear-hydration` (pushed, not merged; tip `c33b420`). Review passed after one revision round. **QA Pass 1 FAILED on data** (runtime passed: no text change from `main`, all factions load, lossless export/import). This is QA loop 1 of 2. Next step: a fresh fix sub-agent, then a fresh re-verify tester with the §6 four artifacts.
    - F1 (major): flat selection groups with no max of their own whose entries are all `min 1` (fixed gear) are emitted as mutually exclusive options. 6.8 also equips them, so about 363-373 groups (two scripts differ) say two items are both equipped and exclusive. Examples: Dialogus (`Adepta Sororitas.cat` ~2160), Dogmata, Death Jester, Brôkhyr Iron-master, Mek Gunz. Fix direction: in any group without its own max, classify entries one by one like `classifyContainerEntry`; keep pick-one exclusivity only for groups with their own max. This also covers Land Raider and Leman Russ.
    - F2 (minor): `addMandatoryLinks` ignores bounds on the link target, so 12 groups have options but nothing equipped (Skorpius Dunerider, Daemon Prince of Nurgle). Use the merged link-plus-target bounds.
    - F3 (minor): Death Company Marine w/ Eviscerator's linked `Replace Pistol` group is neither option nor default.
    - Out of scope: pick-N groups (Boss Nob, Dakkajet, Support Systems); Brôkhyr E-COG variants share one model-group id; equipped ids don't match option ids.
  - **6.9 needs more data than 6.8 gives** (orchestrator plan): readable names for equipped ids, which equipped item an option replaces, and per-option limits. BSData encodes "1 per N models" as `increment` modifiers with `repeat`. Split 6.9 into 6.9a (parser: additive optional fields on `WargearOption`) and 6.9b (UI and persistence per the owner's counters decision).
  - Deliverable alongside the code: a frequency distribution (units and groups with a real choice, split leader / follower / single-model) so 6.9's UI can be sized from real numbers. The earlier ad-hoc measurement ("88% have no choice") is unreliable and must not be used.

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
  - Since 6.12, chapter rosters are composed at load time (`src/utils/chapterRoster.ts` + `src/data/chapterOverlays.json`), so adding a chapter as a faction only needs its parser overlay entry, its own-units file and a `SUPPORTED_FACTIONS` entry. **Needs the owner's choice** of separate factions versus a Chapter dropdown (Waiting on the owner).

- [ ] **6.15 Small fixes bundle** *(minor; what remains after the 6.4b/6.15 merge, 2026-12-13)*
  - **Needs the owner:** a unit zeroed to 0 models still costs its cheapest tier (Waiting on the owner).
  - **Duplicate unit ids:** React's "two children with the same key" warnings come from units with duplicate `id`s in saved or imported data (rows are keyed on `unit.id` in `CategorySection` and `ArmyUnitRow`; 7.4 and 6.4b QA). Normal add and duplicate actions always make unique ids, so re-id duplicates on import and on load.
  - **Points edge cases left by the 6.15 fix:** the legacy `pointsTiers` branch of `calculateUnitPoints` still sums raw `composition` values from stored data (a `{A:5.5, B:2}` composition prices at the 10-model tier); clamp it like the model-group path. Import drops a single bad count inside a point tier's `composition`, which leaves that tier unmatchable (an Intercessor Squad then prices 160 at 5 models after a click); drop or reject the whole tier instead. A stored `totalPoints` isn't recalculated until the next +/- click, so a stale price survives load. The legacy display path has no upper bound (`1e9` renders as `1000000000x Sergeant`).
  - **Army detail UI:** in `ArmyUnitRow`, clicking the invisible overlay that closes the ⋮ menu also opens the unit detail view (no `stopPropagation`; pre-existing). Duplicating the Warlord gives two units marked HQ; check whether the copy should drop `isWarlord`.
  - **Data:** `space-wolves.json` has two `Wolf Guard Headtakers` entries (`wolf-guard-headtakers` and `-2`, same name and points), so the picker lists it twice (6.12 QA); check BSData and de-duplicate or label them.

- [ ] **6.16 Army list edit-modal follow-ups** *(minor, from 6.7 Loop 2 and 6.14 QA; not regressions)*
  - `OpenForgeTab.tsx`: `editingArmy` isn't cleared when the army detail view opens, so an Edit modal left open behind it reappears after View then Back. If the edited army changes underneath the modal, the modal closes and the user's unsaved typing is lost without notice. A failed save (`QuotaExceededError`) is only logged to the console, never shown to the user.
  - Stored `armies` that parse but aren't an array crash the app on load (6.14 QA): `{}` and `5` throw `armies is not iterable`, `null` throws at `OpenForgeTab.tsx:203`, and `"x"` renders a blank card. Validate the parsed value is an array in `OpenForgeApp`'s load effect (and drop malformed entries), as import already does.
  - Two open tabs overwrite each other: each tab saves its own in-memory list, so a stale tab's next change brings back an army the other tab deleted (6.14 QA; never handled, not a regression). Listen for the `storage` event, or at least reload the list from storage before writing.
  - Unverified: with two armies of the same name, the tester reported that editing the second card renamed the first stored army. By the code that shouldn't happen (edit is identity-based since `c0ae5e0`); confirm or rule out at runtime. The detail view still keys on `viewingArmyIndex`, but the tester couldn't reach a failure through the UI.

---

## Phase 7 — Process & Infrastructure

> From the agent-context and PR audit (2026-12). Code-side items follow the PR rules in AGENTS.md §5.

- [ ] **7.2 PR enforcement on `main`** *(needs the owner: install the GitHub CLI and sign in)*
  - Protect `main`: require a pull request, require the 7.1 check (`CI / check`), block force-pushes. Docs-only commits are exempt by policy, but GitHub can't exempt by file type, so the owner account keeps bypass and the code/docs split stays a convention. Required approvals stay off: every agent works under the owner's login (see `ORCHESTRATOR.md` §7).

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

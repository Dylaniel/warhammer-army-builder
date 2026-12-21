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
- **Per-tab edition toggle for 10th and 11th edition.** Relevant tabs (`Armies` / `OpenForgeTab` and `Reference` / `ReferenceTab`) each have a `10th Ed` / `11th Ed` toggle. The Armies tab hides the other edition's armies, creates new armies under the active tab's edition (no edition dropdown in `NewArmyModal`), and `EditArmyModal` locks `edition` read-only; `ProfileTab` remains global across editions. *(2026-12-20)*
- **Keep the right-edge grey edition bookmark on `ArmyCard`.** Even with the Armies tab filtered by edition, each `ArmyCard` keeps the grey sideways bookmark (`10th` / `11th`) between `PointsBadge` and the Edit/View buttons so the edition stays obvious at a glance. *(2026-12-20)*
- **Global 10-army cap & cross-edition JSON import.** `MAX_ARMIES = 10` stays global across both editions (showing a per-edition breakdown when reached on a filtered tab). Guaranteed user flow: importing a single-army JSON file of the other edition imports it under its file's own edition and automatically switches the Armies tab to show it (with a notice). *(2026-12-20)*
- **Private data repository for all 10th and 11th edition game data (replaces committing data in the public repo).** Scrape/collect all needed 11th edition data (with exact rules text) and move all 10th edition data (`src/data/factions-v3/`, `chapterOverlays.json`, historical `factions/` & `factions-v2/`, and `raw-data/` backup) into the **private GitHub repository `Dylaniel/warhammerEditionData`**, leaving the public `Dylaniel/warhammer-army-builder` repo code-only (plus minimal synthetic fallback fixtures for public CI) so agents have exact rules while removing DMCA exposure from the public repo. *(2026-12-21; 10th-edition migration completed `2026-12-21` into `warhammerEditionData/10th/`, linked locally via `npm run link:data`.)*
- **Edition field on army JSONs, contextual `Header` pill & rollout gating.** Add `edition` to `Army` and `StoredArmy` (`ARMIES_SCHEMA_VERSION` bump); old saves/exports without `edition` silently default to `'10th'`, while unrecognized `edition` strings (e.g. `"9th"`) on JSON import are refused with an error. `Header`'s pill follows the active tab's edition (hidden on Profile), and `'11th'` stays disabled on the toggles until `11.60` hydrates 11th data. *(2026-12-21)*
- **11th custom army points (>2,000 pts) carry no soft warnings; 4,000-pt hard ceiling stays.** Keep `ARMY_POINTS_CEILING = 4000`. Apply 11th Incursion (`<= 1,000`) and Strike Force (`1,001–2,000`) soft warnings, and emit **no** DP/Enhancement/copy-cap warnings for custom armies above `2,000` pts. *(2026-12-21)*
- **Include all 30 official 11th MFM factions.** Support every official 11th MFM roster (including `Imperial Agents`, `Deathwatch`, `Titan Legions`, `Chaos Titan Legions`, and explicit Space Marine chapters). *(2026-12-21)*
- **Guided "Port to 11th Edition" & direct 10th-JSON → 11th import translation.** Non-destructive guided translator creating an 11th copy of any 10th army (resolving: detachments/DP, split/renamed/removed datasheets, wargear/size/paid-wargear changes, and 11th-only requirements such as mandatory `Support` attachment, Battle Size copy limits, and optional Enhancements/`(Upgrade)`s), plus allowing a 10th-edition JSON file to route directly into that translator flow on import without first saving it as a 10th army. *(2026-12-20; scheduled as `11.70`)*
- **11th Reference tab covers everything.** All 37 Core Abilities and all 10 Core Stratagems, not a highlights subset. *(2026-12-21, Q3)*
- **11th repeat-unit pricing follows list order.** Copies of a datasheet count in the order they appear in the army list, with a `Copy #N` badge; never auto-optimized. *(2026-12-21, Q7)*
- **Paid wargear follows the official data and rules, never our preference.** What is charged, and whether a default item is, comes from the 11th points data and datasheets for each unit. Where the sources don't settle a case, ask the owner instead of picking a rule. *(2026-12-21, Q8)*
- **11th stat grid and split datasheets.** Invulnerable save shows as a seventh stat column on 11th units only, and loadout-split datasheets (e.g. the Eradicator Squads) count separately towards copy limits. *(2026-12-21, Q8)*

### Process decisions

- **No pull requests or branch protection.** Code goes through a task branch and the review gate, and the orchestrator merges locally and pushes. Task 7.2 is dropped and the GitHub CLI isn't needed. *(2026-12-16)*
- **Each batch ends with the orchestrator's proposal for the next batch**, plus an assessment of how much open work is left and whether the list is running out, for the owner to approve. *(2026-12-16)*
- **Task numbers, from 8.00 on.** Always two decimal places. A batch takes the next whole number after the highest finished task (batch 5 is 8, since 7.11 was the highest). The tenths place numbers its primary tasks (8.00, 8.10, 8.20). The hundredths place numbers the subtasks of a primary task large enough to need them (8.01–8.04): typically four or fewer, only as many as it takes to manage the work. A subtask is listed straight after its primary task and archived when it merges; the primary task is archived after its last subtask. Finished tasks keep their old ids (6.9b, 7.11b). *(2026-12-17)*
- **Batches 5 and 6: more care, higher cost accepted.** For these two batches only, the orchestrator takes more time over each brief, verdict and merge. Sub-agents use Standard over Light, except for purely mechanical work, at high effort by default (the cap stays at high). QA Pass 1 runs on every code task, with about 60 steps, and about 30 for a re-verify. Heavy still needs the owner's yes for each task (ORCHESTRATOR.md §1a), but may be asked for in advance where a subtle error is costly (8.01, 8.03). This ends after batch 6 unless the owner extends it. *(2026-12-17; ended after batch 6 — standard `ORCHESTRATOR.md` routing resumed for batch 7+, 2026-12-19.)*
- **Ask the owner before starting any further Batch 8 work, planning included.** Only 11.53 (11th source capture) was approved, and it is done. *(2026-12-21)*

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
- **10th-edition data moved to private `Dylaniel/warhammerEditionData` (2026-12-21).** The working tree contains zero GW/BSData game data; local dev links `warhammerEditionData/10th/` via `npm run link:data` and public CI uses `src/data/fallback/`. Older public git commits still retain historical `factions-v3/` unless history is rewritten with explicit owner approval.
- **Not yet deployed.** Vercel isn't connected (low priority, owner 2026-12-16). The app is static, with no backend or environment variables, so it needs no special configuration when it is. Vercel's free Hobby plan is for non-commercial use only.
- **10th edition data is final.** The game has moved to 11th edition, so 10th-edition points and stats no longer change upstream. Supporting 11th is scheduled for Batches 7–8.
- **No accounts or server.** Armies live in each user's browser `localStorage`; moving between devices relies on 6.7's import and export.

## Order of work (owner-approved 2026-12-15)

~~7.11~~, ~~7.8~~, ~~6.20~~, ~~6.21~~ and ~~6.11b~~ (done 2026-12-15) → 6.19a–f → 6.9b. 6.18 fits in alongside. Batch 2 (~~6.19a~~, ~~7.10~~) done 2026-12-16. Batch 3: ~~6.19b→f~~ (done 2026-12-16), with ~~6.9b's parser fixes~~ (done 2026-12-16) alongside. **Batch 4** (owner-approved 2026-12-16 to run to the end without check-ins, stopping only if a problem comes up): ~~6.18~~ and ~~6.9c~~ (both merged 2026-12-16) in parallel (different files), then ~~6.9b~~ (merged 2026-12-16) on 6.9c's data, and last ~~6.11c~~ (read-only investigation, done 2026-12-16; owner: it is the batch's final task). Finish with a proposal for batch 5 (Process decisions): after batch 4 only 7.9 and the Parking Lot remain. From 7.11 on, each task's brief includes its tests.

**Batch 5** (owner-approved 2026-12-17; completed 2026-12-17): ~~8.00~~ (~~8.01~~–~~8.04~~; ~~8.40~~ absorbed), ~~8.10~~ (~~8.11~~–~~8.12~~), ~~8.20~~, ~~8.30~~ (~~8.31~~–~~8.32~~), and ~~8.50~~. **Batch 6** (owner's order, 2026-12-17): 9.00 → 9.10 → 9.20 → 9.30. **Batch 7** (completed 2026-12-19): ~~10.00~~–~~10.40~~ (read-only 11th edition research), ~~10.50~~ (wrote Batch 8). **Batch 8** (drafted 2026-12-19, updated 2026-12-20, awaiting owner approval): 11.00 → 11.10 → 11.20 → 11.30 → 11.40 → 11.50 → 11.60 → 11.70; `11.60` is datasheet and wargear hydration for the 11th edition rules (owner 2026-12-17) and `11.70` is the guided Port to 11th / direct 10th-JSON translator (owner 2026-12-20). Open tasks were renumbered on 2026-12-17 (Process decisions); each entry gives its old number.

## Waiting on the owner

- **6.9c leave-outs (reported 2026-12-16, not blocking):** some BSData wargear modifiers can't be evaluated from a unit's own state, so 6.9c leaves them out and counts them in the parser report: army-level conditions (detachment, Warlord, other units; 80 modifiers, 177 units), Legends identity checks (8, 18 units), limits on loadout entries the parser doesn't emit as options (58, 31 units), unit-size pools (17, 18 units) and a few one-offs. Details: `tasks/designs/6.9c-wargear-limit-modifiers.md` §6 and §9. The owner may ask for any of them to become its own task.
- **8.00 display questions (asked 2026-12-17; design §10).** 8.00 shipped on the recommended answers (2026-12-17); a different answer is a small change in one place: Q1 and Q2 in `ITEM_PRESENTATION` (`src/components/WargearItemRow.tsx`), Q3 in `MODEL_TYPE_OVERRIDES` (`scripts/bsdata/modelTypes.ts`), each a new task. **Q1:** should an item nothing can change (Infernus bolt pistol) show as a counter with both buttons off (recommended, as in the official app), as a plain count, or not at all? **Q2:** should a default item's own buttons be read-only, with the count following the other picks (recommended), or should "+" undo the latest swap? **Q3:** should named models that share one statline (Cadian Command Squad's four veterans, Missionaries; 13 types) be one fixed-size type with item counts (recommended; the design's rule), or one block each?
- **Leader wargear decisions (asked 2026-12-17; 8.11 design `tasks/designs/8.10-leader-wargear-rules.md` §2, §3.1, §5, §6).** 8.12 shipped the faithful fixes (A, C, D); the remaining questions wait here. **Q4, option bundles:** a Captain's "Wargear" is a pick of three bundles, and the pistol and melee choices inside a bundle aren't offered (Captain, Lieutenant, Watch Sergeant, Chaos champions, some Dreadnoughts; 19 rows). Offer the inner choices (recommended; a data shape and screen change, its own task in batch 6 or later), or leave bundles as they are? **Q5, the same weapon in two slots:** BSData caps some items per model (Hive Tyrant: one Heavy venom cannon, not one per arm; Aspiring Champion's Plasma pistol). Add a per-model cap (recommended; parser plus engine, its own task), or allow it? **Q6, Sister Superior:** she carries a bolt pistol and may also pick "Bolt pistol" in place of her boltgun. Is a second bolt pistol allowed by the printed datasheet? **Q7, required options:** about 7 groups give one option its own minimum (Breaka Boyz Boss Nob's Rokkit pistol, Dakkajet, Gladiator Valiant multi-melta); treat it as part of the default (recommended), or leave the warning? The 14-leader sample in §5 is there for you to check against your datasheets when you have time.
- **BSData backup (2026-12-17):** a secondary report says a Games Workshop DMCA notice (2026-11-12) took down BSData's repositories, `wh40k-10e` included. Verified 2026-12-19 (`10.00`): `github/dmca` `2026-11-12-warhammer.md` confirms Games Workshop took down 37 BSData repositories (including `wh40k-10e`, `wh40k-11e`, and `wh40k-11e-mfm`) and `api.github.com/orgs/BSData` returns 404. Wayback Machine check (2026-12-20): `BSData/wh40k-11e`, `wh40k-11e-mfm`, raw files, and zip archives have 0 snapshots; `wh40k-10e` has only HTML repo landing pages up to `2026-05-06`, older than local `52914f2`. If true, our local `raw-data/` (a shallow clone of `wh40k-10e` at `52914f2`, 2026-06-24) may be the only copy the parser can use, and `scripts/fetch-data.js` deletes it before re-cloning. Owner: keep a copy of `raw-data/` somewhere safe, and don't run `fetch-data.js`. See 9.31.
- **Go-ahead for Batch 8 beyond 11.53 (2026-12-21):** all its design questions are settled (Product decisions), and the sources are captured (`11.53`, done 2026-12-21), but the owner wants to be asked before anything else in the batch starts, planning included.

---

## Completed phases

Phases 0–5, Phases 6–7 (Batches 1–4), Batch 5 (8.00–8.50), Batch 6 (9.00–9.32), Batch 6b (9.40–9.43), and Batch 7 (10.00–10.50) are complete and archived in `TASKS_ARCHIVE.md`, each with its merge and QA record.

---

## Open work, by batch

Tasks are listed in the order they run. Numbering (Process decisions, 2026-12-17): always two decimal places. Each batch has a whole number (batch 5 is 8, batch 6 is 9, batch 7 is 10, batch 8 is 11). The tenths place numbers its primary tasks (8.00, 8.10, 8.20). The hundredths place numbers the subtasks of a large primary task (8.01–8.04). Subtasks are listed straight after their primary task. Each primary task gives its old number ("was 6.9d") for the history.

## Batch 6 (from the Parking Lot, owner's order 2026-12-17)

---
**Batch 6 (end)**

## Batch 6b: 10th edition parser fixes

---
**Batch 6b (end)**

## Batch 7: 11th edition research

---
**Batch 7 (end)**

## Batch 8: 11th edition implementation

> Drafted by `10.50` (2026-12-19) from `tasks/designs/10.00-11th-data-sources.md` through `tasks/designs/10.40-edition-architecture.md`; updated `2026-12-20` and `2026-12-21` with owner decisions (per-tab `10th Ed`/`11th Ed` toggles, private data repo for both 10th and 11th data, `edition` JSON/header/refusal, `>2,000 pts` no soft warnings, all 30 MFM factions, and `11.70` Port-to-11th translator). **Only `11.53` was approved, and it is done (2026-12-21); ask the owner before starting anything else.** `Q3`/`Q7`/`Q8` are settled (Product decisions). Standard `ORCHESTRATOR.md` routing applies. Canonical edition type is `ArmyEdition = '10th' | '11th'`, edition wiring lives in `src/editions/`, and per-edition game data targets the planned private data repository (linked locally, keeping the public repo code-only).

- [ ] **11.00 Edition architecture, storage v5 migration & Edition Picker UI** *(from `10.40` & Parking Lot "Edition Picker"; High tier — review + QA on `11.02` & `11.03`)*
  - Isolates today's implicit 10th-edition rules/data behind `src/editions/` so 10th and 11th armies coexist cleanly without breaking `OpenForgeApp` prop-drilling (`AGENTS.md` §3).
  - Subtasks: `11.01`–`11.03`. Design: `tasks/designs/10.40-edition-architecture.md`.
- [ ] **11.01 Edition type, registry & 10th-edition extraction** *(Standard tier; review)*
  - Add `ArmyEdition = '10th' | '11th'` to `src/types/army.ts`, create `src/editions/{types,tenth,eleventh,registry}.ts` (`DEFAULT_LEGACY_EDITION = '10th'`, `DEFAULT_NEW_ARMY_EDITION = '10th'` and `eleventh.selectable = false` until `11.60`), and move 10th factions, sub-factions, detachments, chapter overlays, pricing hook (`calculateArmyPoints`), and composition warnings into `tenth.ts` with backward-compatible defaults on `subFactions.ts` / `unitUtils.ts`.
  - Acceptance criteria: 10th behavior is unchanged; `getEdition('10th')` exposes complete 10th tables/hooks; `src/editions/registry.test.ts` verifies lookup, defaults, and parity with existing 10th exports.
- [ ] **11.02 Per-edition roster loading, schema v5 migration & import/export** *(High tier — persistence & untrusted input; review + QA)*
  - Key `rosterLoader.ts` caches and `useFactionUnits(edition, faction, subFaction)` by `(edition, roster)` / `(edition, slug)`; bump `ARMIES_SCHEMA_VERSION` `4 -> 5` with `edition: ArmyEdition` on `Army` / `StoredArmy`; default absent `edition` silently and losslessly to `'10th'` across v1–v4 `armies-v2`, legacy `armies`, and pre-v5 exports (`noteLoss` + backup on corrupt `edition` in storage; inline refusal on invalid `edition` on JSON import); update `storedArmyHydration.ts` (`collectRosters`), `armyIO.ts`, `armyImport.ts`, and `import-roundtrip.ts`.
  - Acceptance criteria: mixed 10th/11th lists load without cache collision; v1–v4 saves upgrade silently with zero backups/notices; corrupt storage triggers backup; invalid import `edition` is refused; Vitest suites (`rosterLoader.test.ts`, `storedArmyShape.test.ts`, `storedArmies.test.ts`, `storedArmyHydration.test.ts`, `armyIO.test.ts`, `armyImport.test.ts`) pass plus `import-roundtrip.ts` 1,653/0.
- [ ] **11.03 Per-tab Edition Toggle UI (`OpenForgeTab`, `ArmyCard` bookmark, `EditArmyModal`, `Header`)** *(Medium/Standard tier, UI + form logic; review + browser QA at 390×844 light/dark)*
  - Add `10th Ed` / `11th Ed` toggle on `OpenForgeTab` filtering the visible army list so `+ New Army` creates armies in the active tab's edition (no edition dropdown in `NewArmyModal`); keep right-edge grey sideways bookmark (`10th` / `11th`) on `ArmyCard` vertically between `PointsBadge` and Edit/View buttons; lock `edition` read-only in `EditArmyModal` and display on `ArmyHeaderCard`; keep global `MAX_ARMIES = 10` with per-edition count breakdown when hit; implement guaranteed cross-edition JSON import flow (import under file's own edition and auto-switch the Armies tab with a notice); contextual `Header` pill (active army/reference edition; hidden on neutral Armies list & Profile).
  - Acceptance criteria: zero horizontal overflow on 390×844 light/dark; Armies tab hides the inactive edition and creates in the active edition; importing the other edition switches the tab with a notice; `armyForm.test.ts` covers edition-scoped creation/validation helpers.
- [ ] **11.10 Per-edition Reference Tab & Battle Mode rules engine** *(from `10.30`; can run after `11.01`, independent of 11th datasheets)*
  - Updates Reference Tab for official Core Rules v1.7 (concise IP-safe original summaries + section citations) and extracts Battle Mode rules logic into a tested pure module.
  - Subtasks: `11.11`–`11.12`. Design: `tasks/designs/10.30-11th-rules-text.md`.
- [ ] **11.11 Per-edition Reference data (`10th` & `11th` v1.7) & `ReferenceTab` switcher** *(Standard tier; review + light/dark screenshot check)*
  - Add `src/types/reference.ts`, `src/data/editions/10th/reference.ts` (migrated 10th cards), and `src/data/editions/11th/reference.ts` (v1.7 Turn/Phase sequence, Attack/Cover `-1 BS`/Terrain, Army Construction/DP/Reserves `50%`/`>8"`, 10 Core Stratagems, 37 Core Abilities — original concise summaries with section citations); refactor `ReferenceTab.tsx` with `10th Ed` / `11th Ed` toggle, `AccordionCard`, and in-card search/filter for Core Abilities & Stratagems on 390px width.
  - Acceptance criteria: all 5 phases, 10 Core Stratagems, and 37 Core Abilities present with citations in `11th`; `src/utils/referenceData.test.ts` verifies schema, counts, citations, and unique IDs; zero overflow at 390×844.
- [ ] **11.12 Pure `battleModeRules.ts` engine, phase grouping & 11th Core Stratagems** *(Standard tier; review)*
  - Extract `getBattleModeRules` into `src/utils/battleModeRules.ts` (trimming `BattleModeTab.tsx` under 150 lines), separate phase-matched abilities (conservative phrase inference) from passive/untagged abilities, accept single or multiple detachment keys, and surface phase-relevant 11th Core Stratagems for 11th armies.
  - Acceptance criteria: `src/utils/battleModeRules.test.ts` covers phase filtering, passive grouping, `missingDatasheet` stubs, single/multi-detachment matching, and 10th vs 11th Core Stratagem filtering.
- [ ] **11.20 11th datasheet schema extensions, `InSv`/weapons UI & paid wargear pricing** *(from `10.20`; High tier — points maths & wargear engine)*
  - Adds additive 11th datasheet fields (`InSv`, bracketed weapon abilities, `CopyPointBracket`, paid wargear, `LEADER`/`SUPPORT` metadata) and wires MFM `- per <Item> <N> pts` wargear costs into the `8.00` engine.
  - Subtasks: `11.21`–`11.22`. Design: `tasks/designs/10.20-11th-datasheets-wargear.md`.
- [ ] **11.21 11th datasheet schema extensions, `InSv` 7th stat & weapon ability UI** *(Standard tier; review + screenshot check)*
  - Extend `src/types/army.ts` & `src/utils/armyIO.ts` with optional `UnitStats.invulnerableSave`, optional `Weapon.type` + `profileGroup`/`targetKeywords`, `WargearOption.points`, `Unit.wargearPoints`, `CopyPointBracket` / `Unit.copyPointTiers`, and `keywords`/`leaderTargets`/`supportTargets`/`isEpicHero`/`isSupport`; render 7th `InSv` column in `StatGrid.tsx` when present (preserving 6-col 10th layout) and weapon ability tags in `UnitStatsCard.tsx` / `AvailableUnitRow.tsx`.
  - Acceptance criteria: 10th units render identically; 11th fixtures show `InSv` and weapon tags cleanly at 390px; `armyIO.test.ts` covers round-trip and hostile input for all new fields.
- [ ] **11.22 Paid wargear pricing engine & wargear screen badges** *(High tier — points maths; review + QA)*
  - Add `calculateUnitWargearPoints` to `src/utils/unitUtils.ts` (`calculateUnitPoints`), reprice on wargear edits in `unitTypeWargear.ts` / `unitWargear.ts`, expose `points` on `TypeItemView` (`typeWargear.ts`) and `WargearOptionView` (`wargearSelection.ts`), show `+N pts` chips in `WargearItemRow.tsx` / `WargearGroupBlock.tsx`, and verify 4,000-pt ceiling refusal on paid wargear clicks.
  - Acceptance criteria: 10th units stay 0-pt wargear unchanged; paid option and `move`-provider swaps add/refund points accurately and refuse growth past 4,000 pts; tests in `unitUtils.test.ts`, `unitWargear.test.ts`, and `typeWargear.test.ts`.
- [ ] **11.30 Army-context scaling duplicate-unit pricing & ceiling checks** *(from `10.10` & `10.20`; High tier — points maths & hydration; review + QA)*
  - Add pure `src/utils/armyPricing.ts` (`repriceArmyUnits`, `getNextCopyBracket`, `getArmyPickerPrice`) supporting all 3 MFM copy-bracket patterns (`1st/2nd+`, `1st-2nd/3rd+`, `1st-3rd/4th+`) in roster order plus paid wargear and enhancement costs; wire into `EditionDefinition.calculateArmyPoints`, `ArmyDetailTab` add/duplicate/delete/edit before `keepWithinCeiling`, `hydrateArmyWithRosters` before `importArmy` ceiling checks, `AvailableUnitRow` ("next copy" price), and `ArmyUnitRow` (`Copy #N` badge).
  - Acceptance criteria: adding/duplicating/deleting copies reprices remaining copies live and checks true army delta against 4,000 pts; 10th armies keep existing prices bit-for-bit; tests in `armyPricing.test.ts`, `armyImport.test.ts`, and `storedArmies.test.ts`. Design: `tasks/designs/10.10-11th-army-construction.md`, `10.20-11th-datasheets-wargear.md`.
- [ ] **11.40 11th army construction: DP multi-detachments, Enhancements, attachments & warnings** *(from `10.10` & Parking Lot "Multiple detachments"; High tier — storage, validation & UI)*
  - Models 11th Detachment Points, multiple detachments, Force Dispositions, `UNIQUE:` tags, Battle Size presets, Enhancements/`(Upgrade)`, muster-time `Leader`/`Support` attachments, MFM allies, and non-blocking 11th composition warnings.
  - Subtasks: `11.41`–`11.43`. Design: `tasks/designs/10.10-11th-army-construction.md`.
- [ ] **11.41 11th multi-detachment schema, Battle Size presets & picker UI** *(High tier — storage bump & forms; review + QA)*
  - Add 11th detachment metadata shape (`dpCost`, `forceDispositions`, `uniqueTags`, `enhancements`, explicit per-chapter lists avoiding the BA/BT Space Marines union bug), `Army.detachments` + `battleSize` (`incursion` / `strike-force` / `custom`) with `StoredArmy` schema bump & lossless migration, and compact 390px multi-detachment picker with live `DP: X / Y` display in `NewArmyModal`, `EditArmyModal`, `ArmyHeaderCard`, and `ArmyCard`.
  - Acceptance criteria: 11th armies select 1+ detachments and battle-size presets, persist/import/export cleanly, and leave 10th armies untouched; tests in `subFactions.test.ts`, `armyForm.test.ts`, `storedArmyShape.test.ts`, `armyIO.test.ts`.
- [ ] **11.42 Enhancements, `(Upgrade)` assignment & 11th composition warnings** *(Standard/High tier — validation & points; review + QA)*
  - Add `enhancement` on `Unit` / `StoredUnit` and selector on `UnitDetailTab` (Character vs non-Character `(Upgrade)`, Epic Hero exclusion, `LEADER:` grants, cost summed in `armyPricing.ts`); implement `get11thCompositionWarnings` in `src/editions/eleventh.ts` (DP overage with Incursion single-3DP exception, `UNIQUE:` tag collision, duplicate detachments, Incursion 2/4 vs Strike Force 3/6 & Epic Hero 1, Enhancement caps with 2nd/3rd `(Upgrade)` exemption, Warlord faction check, no mandatory Battleline).
  - Acceptance criteria: `WarlordWarningBanner` reports every 11th warning non-blockingly and stays silent on legal lists; `armyCompositionWarnings11e.test.ts` covers all boundaries and exemptions.
- [ ] **11.43 Muster-time `Leader`/`Support` attachment & MFM Allied Units** *(Standard tier; review + QA)*
  - Add `attachedToUnitId` on `Unit` / `StoredUnit` with `⋮` attach/detach action on `ArmyUnitRow`, MFM `LEADER`/`SUPPORT` + enhancement `LEADER:` eligibility validation, unattached `Support` advisory warning, and orphan cleanup on Bodyguard delete; wire `Allied Units` category for MFM-verified allies (`EVERY MODEL HAS THE IMPERIUM KEYWORD` higher points, `BLOOD LEGIONS`, `HARLEQUINS`/`YNNARI`, `Deathwatch Support`).
  - Acceptance criteria: Bodyguards accept 1 Leader + 1 Support cleanly, deleting a Bodyguard clears orphan links, and verified allied units display/price accurately; tests in `unitAttachment.test.ts` and `alliedUnits.test.ts`.
- [ ] **11.50 Private data repo migration (10th + 11th) & 11th data ingestion pipeline** *(from `10.00`, updated 2026-12-21; High tier — parser, data loading, tests & storage; `11.53`, the source capture, is done)*
  - Moves all 10th data out of the public repo and builds the 11th data scraper/parser targeting the new private GitHub data repo so agents have exact rules while the public repo stays code-only (minimal synthetic fixtures for public CI).
  - Subtasks: `11.51`–`11.53`. Design: `tasks/designs/10.00-11th-data-sources.md` (§9).
- [ ] **11.51 11th data scraper/parser pipeline & private data repo layout** *(High tier — parser; review + data QA)*
  - Build pure testable `scripts/ed11/` ingestion modules + `scripts/parse-11e.ts` collecting complete 11th edition data across all 30 official factions (exact stats/`InSv`, weapons/`Hunter`, structured wargear swap trees + paid wargear, scaling copy costs, detachments/DP/Force Dispositions/`UNIQUE:`, enhancements/`(Upgrade)`, `Leader`/`Support` attachments, allies, and exact rules/abilities/stratagems from official GW `40k-rules` v1.7 + `wn-mitch/40kdc-data` + Wahapedia/`game-datacards` as needed) targeting the **private data repo** (gitignored local mount/link from the public repo). Keep `scripts/parse-bsdata.ts` working against the private repo's 10th `raw-data/` backup.
  - Acceptance criteria: deterministic reproducible generation across all 30 official MFM factions into the private data repo; Vitest tests in `scripts/ed11/` covering ordinal brackets, paid wargear, SM chapter exclusions, `Hunter` profiles, and malformed inputs.
  - Input: the pinned captures in the private repo's `11th/sources/` (11.53), never the live sites. Known gaps there: `40kdc-data` has no Legends units (the other three do); game-datacards and Wahapedia lack Chaos Titan Legions; some Wahapedia text fields contain line breaks, so split records by field count, and `Datasheets_models_cost.csv` repeats some rows.
- [ ] **11.52 Optional browser-local IndexedDB Data Pack import** *(10th-edition migration to private `Dylaniel/warhammerEditionData` and public-CI synthetic fallback completed `2026-12-21`; remaining scope: optional IndexedDB `dataPackStore.ts` / `dataPackImport.ts` for users running a public static build without bundled data. Note: older public git commits retain historical `factions-v3/` unless history is rewritten with explicit owner approval.)*
- [ ] **11.60 11th edition datasheet & wargear hydration** *(owner mandate 2026-12-17; High tier — data hydration, storage & end-to-end QA; review + browser/data QA)*
  - Wire complete 11th edition datasheet + wargear hydration in `storedArmyHydration.ts`, `unitNormalize.ts`, `armyImport.ts`, and `src/editions/eleventh.ts` against the private data repo's 11th datasets across all 30 factions (full statlines, weapons, wargear swap trees, exact rules/abilities, ordinal copy repricing, paid wargear, `InSv`, enhancements, `Leader`/`Support` attachments, distinct "data pack not linked/installed" vs "missing datasheet" stub handling), extend `data-audit` scripts for 11th integrity & round-trip checks, enable `eleventh.selectable = true`, and unlock `'11th'` on the per-tab toggles.
  - Acceptance criteria: every 11th faction loads, creates, edits (detachments, scaling copies, paid wargear, enhancements, attachments), persists across reloads, and round-trips through single & all-armies JSON export/import with 0 failures; 10th armies remain 100% intact (`import-roundtrip.ts` 1,653/0); Vitest tests cover full 11th hydration/round-trip/stub flows; live 390×844 light/dark QA Pass 1 passes with 0 defects. Designs: `tasks/designs/10.00-11th-data-sources.md`–`10.40-edition-architecture.md`.
- [ ] **11.70 Guided "Port to 11th Edition" & direct 10th-JSON → 11th import translator** *(owner decision 2026-12-20; High tier — army transformation, untrusted JSON import & multi-step UI; review + browser QA at 390×844 light/dark)*
  - Non-destructive guided translator (`src/utils/portToEleventh.ts`) that takes either an existing saved 10th army or a 10th-edition JSON import directly on the `11th Ed` tab (alongside the guaranteed import-as-10th-and-switch flow from `11.03`), auto-maps matching faction/sub-faction (`Agents of the Imperium` → `Imperial Agents`), battle size, units, valid model counts, matching wargear, and Warlord, and walks the user through resolving 4 gap categories before saving a new 11th copy (respecting `MAX_ARMIES` and the 4,000-pt ceiling): (1) 11th detachments & DP budget, (2) split/renamed/removed datasheets (e.g. `Eradicator Squad` variants), (3) wargear/squad-size/paid-wargear deltas, and (4) 11th-only requirements (attaching mandatory `Support` units, Battle Size copy limits, optional Enhancements/`(Upgrade)`s).
  - Acceptance criteria: original 10th army is untouched; direct 10th-JSON import on the 11th tab can translate into 11th without first saving a 10th army; `src/utils/portToEleventh.test.ts` covers exact/renamed/split/removed unit mapping, detachment mapping, wargear/points recalculation, `Support` gap flagging, and ceiling/10-army refusal; 390×844 light/dark QA passes with 0 defects. Design: `tasks/designs/10.40-edition-architecture.md`.

---
**Batch 8 (end)**

## Batch 9: context cleanup

- [/] **12.00 Cut what loads into context, and move data tooling to the data repo** *(owner-approved 2026-12-21; subtasks 12.01-12.02)*
- [/] **12.01 Split `data-audit`; enforce doc sizes** *(Standard tier; review)*
  - Move `integrity.mjs`, `bsdata-find.mjs` and `diff-units.mjs` to a `data-checks` skill in `Dylaniel/warhammerEditionData`, and fix `diff-units.mjs`, which reads data this repo no longer holds. `repro-check.mjs` and `import-roundtrip.ts` stay: they run this repo's parser and app code. Add a byte-size check to `doc-check.mjs`.
  - Acceptance criteria: the moved scripts give the known baseline (1,653 units, 0 findings); `diff-units.mjs` fails loudly when its base holds no data; tests cover both changes.
- [/] **12.02 Trim the auto-loaded docs** *(docs only)*
  - `src/utils/README.md` to about a third; `tasks/tasks.md` and `.agents/ORCHESTRATOR.md` slimmed; data facts and data research moved to the data repo.
  - Acceptance criteria: no rule lost (each cut line is stated elsewhere, in the code, or moved); `doc-check.mjs refs` clean.

---
**Batch 9 (end)**

## Parking Lot

- **Stacked limit modifiers in `getPotentialBounds`** *(from 8.03, 2026-12-17)*: two "+1 max" modifiers on one group take the larger, not the sum, so a group's potential maximum can be lower than its effective one (Sword Brethren: a second pair of twin lightning claws at 10 models is legal by the effective bounds, but load clamps it). `moveModel` refuses such moves; `applyModelGroupDelta` and `normalizeModelGroupComposition` still have the gap. Logic fix with tests, review then QA.
- **Junk stored `wargear` passes through some clicks** *(from 8.03 QA, minor)*: a non-object or malformed `unit.wargear` survives a header or one-model click unchanged, and `null` throws in `ownEntry`, in the old and the new wargear views alike. Not reachable from the app, since load runs `sanitizeWargear`; a guard in the wrappers would close it.
- **Unused per-group wargear code** *(from 8.04 review, 2026-12-17)*: since 8.04 `unitWargear.ts`, `unitWarnings.ts` and `getModelGroupCounterState` (`unitUtils.ts`) have no screen caller; only tests and each other use them. The type layer copies some of their helpers (`typeFindings.ts`), and `typeFindings.parity.test.ts` compares against `unitWarnings.ts`, so removing them means moving that baseline first. Small refactor with review.
- **Minor modal & notice cleanups** *(from 8.32 review and QA, 2026-12-17)*: neither `NewArmyModal` nor `EditArmyModal` trims leading/trailing whitespace on army names (`NewArmyModal.tsx` also relies on native `required` `<select>` validation instead of `noValidate` + `getArmyFormError`); and after a lossy migration sets `loadNotice`, running Clear All on Profile removes the retained old copy without auto-clearing `loadNotice` on the Armies tab.
- **Minor UI refresh polish notes** *(from 9.10 screenshots, 2026-12-19)*: in `NewArmyModal` (`390px`), `"Select a Detachment..."` truncates slightly inside the select (`formOv: false`, no horizontal overflow); `ArmyTopBar`, `UnitDetailTab`, and `BattleModeTab` sticky headers sit inside `<main>`'s `px-4` padding showing 16 px canvas side strips rather than edge-to-edge bars; `UnitStatsCard` weapons grid leaves `D6+1` tight against `S6 AP-1` in `col-span-1`; and dev server logs a single 404 (no `favicon.ico` in repo).
- **10th edition BSData `typeName` variants (cosmetic)** *(from 9.32 audit, 2026-12-19; full details in `tasks/designs/9.32-10th-edition-data-audit.md`)*: optional normalization of `7` cross-faction singular/plural/case `typeName` variants (`scripts/bsdata/modelTypes.ts`); kept deferred to avoid altering `typeId` stability for saved armies (functional bugs 1–3 moved to `9.40`–`9.43`).
- **`Grot Tanks [Legends]` dual-weapon variant selection** *(from 9.41 QA, pre-existing 8.04 type-layer behavior)*: starting from a fresh squad, single-weapon `+` clicks route tanks into single-weapon variants rather than `grot-tank-w-additional-weapon` (2 weapons per tank), though imported/saved squads with `grot-tank-w-additional-weapon: 2` persist and scale cleanly.
- **Unit-size wrapper-pool runtime bounds (`scripts/bsdata/limits.ts`)** *(from 9.42 QA, pre-existing scope documented in `scripts/README.md`)*: modifiers/bounds on wrapper `selectionEntryGroup` pools are not emitted as runtime `limitModifiers`, so clicks can push `Jakhals` `Dishonoured` up to 4 (both variants carry `maxQuantity: 2`) and `Crusader Squad` `Neophyte`/`Initiate` to `10`/`0`.
- **`[0..1]` defaulted choice-group unselect snaps back to default** *(from 9.43 QA, pre-existing `src/utils/wargearSelection.ts:78-106`)*: `derivedDefaults` re-derives `group.defaultOptionIds` whenever no non-default pick is stored, so unchecking a swapped pick in a `[0..1]` defaulted group (such as `Chaos Rhino` `Pintle weapon` across CSM/EC/TS/DG/WE) reverts to the default rather than `0` selected.

Ideas that came up and need more discussion before scheduling:

- **Homebrew / Allied category** 
  - Give it its own per-category faction filter to handle cross-faction complex detachments.
- **Multiple detachments** *(11th edition builds armies from multiple detachments via DP; researched in `10.10`, scheduled in Batch 8 `11.40`)*
  - Supporting multiple detachments within a single army list.

- **Edition Picker** *(researched in `10.40`, scheduled in Batch 8 `11.00`; these notes are the owner's input to it)*
  - With 11th edition, points and stats follow the official updates as they're published. Saved armies already follow the data (decision 2026-12-14), so an update reaches existing armies on its own.
  - Major task that would warrant being it's own phase due to complexity of overhaul and implementation.
  - Army should be designated as under a certain edition which indicates what rules the app should follow.
  - Support would start at 10th edition and future editions, the latest is 11th.
  - Should be a field during army creation.
  - Should display briefly (10th or 11th) on army card on right side, vertically between the points box and the two bottom buttons for edit and view army. Display like sideways bookmark coming from right edge and coloured grey.
  - This feature would require a prerequisite task of designating all current rules as being under 10th edition, and being seperated from hard logic of app functions. Unit options and such may be different and so rules should be identified as a certain edition as seperate logic that is plugged in when an army is of such an edition.
  - Would also require a special scenario for editing an army where if the edition is changed the user should be warned it will wipe all of that armies data (Perhaps not even allow it to be edited) if the edit is made.

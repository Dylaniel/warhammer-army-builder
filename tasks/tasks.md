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
- **All of Batch 8 is approved (2026-12-22):** 11.10 to 11.70 with their subtasks, merging each once its gate and CI pass. This replaces the stop after 11.55. Questions the sources don't settle still go to the owner.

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

- **Asked 2026-12-22:** whether printed wargear limits win over 40kdc's when both text sources agree (recommended: yes); Aleya's `Anathema Psykana` keyword, where two sources disagree on which list it is in (recommended: a plain keyword, as on the five other Sisters units); Legends units found in one source only, 11.58 (recommended: use it, marked as not cross-checked); whether the 11th Reference tab may be switched on before 11.60 (default: no).
- **Answered by default, change any time.** Three sets of display and wargear questions shipped on the recommended answers or are parked: 6.9c leave-outs, 8.00 display (Q1-Q3), leader wargear (Q4-Q7). Full text: [`parking-lot.md`](parking-lot.md).

---

## Completed phases

Phases 0–5, Phases 6–7 (Batches 1–4), Batch 5 (8.00–8.50), Batch 6 (9.00–9.32), Batch 6b (9.40–9.43), Batch 7 (10.00–10.50), 11.00–11.03 and 11.53 of Batch 8, Batch 9 (12.00–12.02), Batch 10 (13.00–13.40), Batch 11 (14.00–14.10) and Batch 12 (15.00–15.10) are complete and archived in `TASKS_ARCHIVE.md`, each with its merge and QA record.

---

## Open work, by batch

Tasks run in the order listed; numbering is in Process decisions. **Batch 8 (11th edition)** is planned in [`batch-8-11th-edition.md`](batch-8-11th-edition.md): when one of its primary tasks starts, move its block here first.

## Batch 8 — 11th edition (11.51 and 11.10 in progress)

11.00 (edition support) and 11.53 are done. **In progress: 11.51** (11th data parser), one step at a time: 11.54 and 11.55 are done; 11.56 is next, starting with its fix-first list. **11.11** runs beside it (branch `task-11.11-edition-reference`), then 11.12. The 11th-edition toggle stays disabled until 11.60, and 11.51 changes nothing under `src/`. The whole batch is approved (2026-12-22).

- [/] **11.50 Private data repo migration (10th + 11th) & 11th data ingestion pipeline** *(from `10.00`, updated 2026-12-21; High tier — parser, data loading, tests & storage; `11.53`, the source capture, is done)*
  - Moves all 10th data out of the public repo and builds the 11th data scraper/parser targeting the new private GitHub data repo so agents have exact rules while the public repo stays code-only (minimal synthetic fixtures for public CI).
  - Subtasks: `11.51` (steps `11.54`–`11.59`) and `11.52` (still in the batch file). Design: `warhammerEditionData/docs/10.00-11th-data-sources.md` (§9).
- [/] **11.51 11th data scraper/parser pipeline & private data repo layout** *(High tier — parser; review + data QA)*
  - Build pure testable `scripts/ed11/` ingestion modules + `scripts/parse-11e.ts` collecting complete 11th edition data across all 30 official factions (exact stats/`InSv`, weapons/`Hunter`, structured wargear swap trees + paid wargear, scaling copy costs, detachments/DP/Force Dispositions/`UNIQUE:`, enhancements/`(Upgrade)`, `Leader`/`Support` attachments, allies, and exact rules/abilities/stratagems from official GW `40k-rules` v1.7 + `wn-mitch/40kdc-data` + Wahapedia/`game-datacards` as needed) targeting the **private data repo** (gitignored local mount/link from the public repo). Keep `scripts/parse-bsdata.ts` working against the private repo's 10th `raw-data/` backup.
  - Acceptance criteria: deterministic reproducible generation across all 30 official MFM factions into the private data repo; Vitest tests in `scripts/ed11/` covering ordinal brackets, paid wargear, SM chapter exclusions, `Hunter` profiles, and malformed inputs.
  - Input: the pinned captures in the private repo's `11th/sources/` (11.53), never the live sites. Known gaps there: `40kdc-data` has no Legends units (the other three do); game-datacards and Wahapedia lack Chaos Titan Legions; some Wahapedia text fields contain line breaks, so split records by field count, and `Datasheets_models_cost.csv` repeats some rows.
  - **Plan approved by the owner 2026-12-21**, including merging each step once its gate and CI pass. The planned stop after 11.55 was lifted on 2026-12-22; still show the owner its results. The source rules are in the batch file's Owner decisions.
    - Sources: official site for points, sizes, copy brackets, paid wargear, ally prices, detachments, enhancement names/prices and leader/support links. 40kdc-data for structured wargear. game-datacards, then Wahapedia, for rules wording. Stats, saves and weapons by the two-of-three rule.
    - Joins: 40kdc-data carries the official site's ids (`external_refs`, namespace `mfm`). Match the other two by faction and name, not by 40kdc-data's game-datacards ids (some point at another faction's unit), and pair the Black Templars versions of shared vehicles separately.
    - Traps: 40kdc-data's `models` is the smallest squad paying a price, not the printed size; it drops most conditional invulnerable saves; its Combat Patrol records must be filtered out. Wolf Guard Headtakers have two 6-model squads at different prices, so model count alone can't price them. About 52 units have wargear rules the current app shape can't express: store the full rule and count it.
    - Double-check: in the planning comparison 40kdc-data was the odd one out in about 60 of the roughly 70 invulnerable-save differences, but not usually for statlines or weapon profiles.
    - Output: one generated file per official faction in the private repo, chapters holding only their own units, plus a gaps-and-conflicts report. Nothing under `src/` changes.
- [/] **11.56 All 30 factions** *(approved 2026-12-22; High tier; review + data QA)*
  - **State 2026-12-22:** branch `task-11.56-all-factions` in both repos (worktree `openforge-wt`; the main data checkout is on it, because the parser writes there); the checker is built apart on data branch `task-11.56-checker` (worktree `warhammerEditionData-wt`).
  - **Specification done** (data `24119a7`, read and accepted by the orchestrator): a survey of all 30 factions (1,299 units, 284 of them Legends, no crashes) and rules in `11th/FORMAT.md` for every item of the old fix-first list, plus the cases it missed. Most of the noise came from the format: game-datacards' `◦` lists weren't split (370 sentences), and one Damaged ability is titled two ways on 182 units.
  - **Steps, each updated in parser and checker separately from `FORMAT.md`, then compared over all 30 factions, reviewed and merged into the branch:**
    1. **Running: unit values.** Names, main card, composition lines, splitting "N models", rows sharing a name, weapon suffixes, saves, one record for two units, Leader targets, abilities, tags, movement, paid item ids.
       - Parser done (app `b259874`, data `99a28ab`, pushed): the two built factions are byte-identical; over all 30, report items went from 9,921 to 8,943. New: `npm run parse:11e -- --factions all --out <folder outside the repos>`. Still needed: a test for the bracketed-remark rule in `statlines.ts`.
       - Checker done (data branch `task-11.56-checker`, `8888de3`, pushed): 0 differences on the two built factions, 264 tests. On the parser's 30-faction output it reports 4,317 differences from a few causes, on both sides. All were traced to 23 causes (2,769 lines for this step, 1,548 for steps 2 and 3) and `FORMAT.md` made exact (data `7d0f963` and the commit after it). Both corrected (app `c0e3aec`, data `cc65915`, checker `task-11.56-checker`, all pushed). **Compared again: every unit value of all 30 factions agrees**; 1,642 differences are left, all in steps 2 and 3. **Reviewed:** checker APPROVE; parser REQUEST_CHANGES (this step's one round): no wrong unit value found, but `--out` can write into the data repo through a worktree or a linked subfolder, three branches have no failing test, and three cases were silent in `FORMAT.md` (now ruled, data `task-11.56-all-factions` tip). **Fixes and step 2, parser side: done** (app `591cf09`, pushed; no unit value changed; `wargear-option` disagreements 2,040 to 726; 1,166 of 1,378 distinct option sentences read). **Checker side: done** (data `task-11.56-checker`, 367 tests). Compared over all 30: 246 differences, traced to seven causes and ruled in `FORMAT.md` (the data commit "settle where parser and checker read printed wargear differently"). The main one was wrong on both sides: 46 `wargear-limit` items in 26 units showed the same words for every source, because 40kdc writes one swap once for each model type. **Aligned on both sides** (app `0de9ef9`, checker `4e51b92`, both pushed; unit files unchanged). Compared again over all 30: **59 differences** left: 3 units settled in `FORMAT.md` (data `ab31176`), 2 where the checker splits item names at commas, the rest known checker gaps of step 3. **Step 3 is running on both sides (2026-12-22, 09:30)** and includes them. **Next:** compare again, then one review for each side of everything since the step 1 review (its fixes, steps 2 and 3), then step 4.
    2. Printed text and comparison (report only): the sentence table, equipment lines, limits that pair a new item with a kept one. Also item names holding "and" (Deathwatch "Knives and Fists"), and "Each X is equipped with" lines neither side can read (Sisters Repentia).
    3. Rulings, report wording and labels, update pages, input checks. The checker can't match the readable `composition-line-not-read` lines, nor tell a gap from a disagreement at one path (Paladin Squad). Checker only: no false differences on legitimate rulings (unused ones, dice, line breaks, the `ability-wording` detail); `max_model_count` out of PENDING; ignore `detachment_pricing`; notice a changed line description or "Not named on the official update page" line. The Custodes report changes in three places (new `no-structured-wargear` label, Blade Champion's update-page lines).
    4. All 30 in `BUILT`, run, checker at 0 differences, READMEs, data QA, merge both repos.
  - **Open with the owner** (none blocks steps 1-3): printed limits against 40kdc's; Aleya's keyword; single-source units (206 Legends and the 4 Chaos Titans have empty statlines until answered); the special save of Judiciar and Drukhari Wyches, where the sources differ and one prints only its condition (recommended: the owner reads the card); Oan Mkoll's special save, which only 40kdc gives (recommended: none); four Torrent weapons printed with ballistic skill 7+ where 40kdc has no roll to hit (Talonstrike Hand Flamer, Iron Priest's Helfrost Pistol, Murderfang's and Wulfen Dreadnought's Heavy Flamer; recommended: a ruling to no roll). The Chaos Titans would also have no abilities.
- [ ] **11.57 Detachments, enhancements, stratagems, army rules, allies**
  - **Surveyed 2026-12-22** (private data repo, branch `task-11.56-all-factions`: `docs/11.57-rules-survey.md`, `docs/11.57-format-proposal.md`): 256 detachments, 817 enhancements, 1,213 stratagems. The sources agree on every Detachment Point, disposition, unique tag, enhancement price and stratagem cost; they differ on wording, stratagem phase (21) and turn (11), and who may take 58 enhancements.
  - Shape: `11th/rules/<slug>.json` and `core.json` beside the unit files. Steps: (1) official cards, enhancements, chapters; (2) detachment rules and stratagems; (3) army rules, who may take an enhancement, its weapons; (4) allies; (5) rulings, report, all 30, review. Start after 11.56 merges (it changes `gwPage.ts`, `match.ts`, `run.ts`, `report.ts`, `rulings.ts`).
  - Open with the owner (recommendation): use Wahapedia's text where game-datacards' is only part of it, 25 detachment rules and Battle Focus (yes); ally limits only 40kdc gives as data, marked not cross-checked (yes); stratagems whose wording differs in meaning keep game-datacards' and are listed for the owner to check (yes); about 70 stratagem types only 40kdc gives stay unknown (yes).
- [ ] **11.58 Legends units**, flagged; those with no datasheet in any source are listed as gaps
  - The gaps report should say when a unit is a Legends unit: all 7 units without a 40kdc entry in the first two factions are.
  - Of 284 Legends units, 1 is in three sources, 46 in two, 206 in one and 31 in none, so the two-of-three rule can't cover most. Ask the owner; the recommendation is to use the single source and mark the unit as not cross-checked.
- [ ] **11.59 Final audit**
- [/] **11.20 11th datasheet schema extensions, `InSv`/weapons UI & paid wargear pricing** *(from `10.20`; High tier — points maths & wargear engine)*
  - Adds additive 11th datasheet fields (`InSv`, bracketed weapon abilities, `CopyPointBracket`, paid wargear, `LEADER`/`SUPPORT` metadata) and wires MFM `- per <Item> <N> pts` wargear costs into the `8.00` engine.
  - Subtasks: `11.21`–`11.22`. Design: `tasks/designs/10.20-11th-datasheets-wargear.md`.
- [/] **11.21 11th datasheet schema extensions, `InSv` 7th stat & weapon ability UI** *(Standard tier; review + screenshot check)*
  - **Re-scoped 2026-12-22 (orchestrator):** saved armies and exports hold references, not stats or weapons, so `armyIO.ts` has nothing to clean; the 11th values come from the private data repo's `11th/FORMAT.md`, where a value can be text (`20+"`, `D6+1`, `-`) or unknown (`null`). Turning those files into units is 11.60.
  - Add the optional 11th fields to `src/types/army.ts` (`invulnerableSave` and its condition, text and unknown characteristics, `Weapon.type` optional, `profileGroup`, `WargearOption.points`, `Unit.wargearPoints`, `CopyPointBracket` / `Unit.copyPointTiers`, `leaderTargets`, `supportTargets`, `isLegends`); a tested helper that formats characteristics; a 7th `InSv` column in `StatGrid.tsx` only when a statline of the unit has one; weapon ability tags and roll to hit in `UnitStatsCard.tsx` / `AvailableUnitRow.tsx` for 11th units.
  - Acceptance criteria: 10th units render identically; 11th fixtures show `InSv`, its condition, unknown values and weapon tags cleanly at 390px, light and dark; the helper's tests cover text, unknown and missing values.
  - Running since 2026-12-22, 09:40: branch `task-11.21-datasheet-fields`, worktree `openforge-wt3`.
- [ ] **11.22 Paid wargear pricing engine & wargear screen badges** *(High tier — points maths; review + QA)*
  - Add `calculateUnitWargearPoints` to `src/utils/unitUtils.ts` (`calculateUnitPoints`), reprice on wargear edits in `unitTypeWargear.ts` / `unitWargear.ts`, expose `points` on `TypeItemView` (`typeWargear.ts`) and `WargearOptionView` (`wargearSelection.ts`), show `+N pts` chips in `WargearItemRow.tsx` / `WargearGroupBlock.tsx`, and verify 4,000-pt ceiling refusal on paid wargear clicks.
  - Acceptance criteria: 10th units stay 0-pt wargear unchanged; paid option and `move`-provider swaps add/refund points accurately and refuse growth past 4,000 pts; tests in `unitUtils.test.ts`, `unitWargear.test.ts`, and `typeWargear.test.ts`.
- [/] **11.10 Per-edition Reference Tab & Battle Mode rules engine** *(from `10.30`; can run after `11.01`, independent of 11th datasheets)*
  - Updates Reference Tab for official Core Rules v1.7 (concise IP-safe original summaries + section citations) and extracts Battle Mode rules logic into a tested pure module.
  - Subtasks: `11.11`–`11.12`. Design: `tasks/designs/10.30-11th-rules-text.md`.
- [/] **11.11 Per-edition Reference data (`10th` & `11th` v1.7) & `ReferenceTab` switcher** *(Standard tier; review + light/dark screenshot check)*
  - Add `src/types/reference.ts`, `src/data/editions/10th/reference.ts` (migrated 10th cards), and `src/data/editions/11th/reference.ts` (v1.7 Turn/Phase sequence, Attack/Cover `-1 BS`/Terrain, Army Construction/DP/Reserves `50%`/`>8"`, 10 Core Stratagems, 37 Core Abilities — original concise summaries with section citations); refactor `ReferenceTab.tsx` with `10th Ed` / `11th Ed` toggle, `AccordionCard`, and in-card search/filter for Core Abilities & Stratagems on 390px width.
  - Acceptance criteria: all 5 phases, 10 Core Stratagems, and 37 Core Abilities present with citations in `11th`; `src/utils/referenceData.test.ts` verifies schema, counts, citations, and unique IDs; zero overflow at 390×844.
  - **Blocked 2026-12-22, re-scoped by the orchestrator.** Review 1 and review 2 (tip `5b3f521`) both returned REQUEST_CHANGES for 11th wording only; the code, the 10th text and the tests were found good twice. Review 2's findings, both confirmed in the captured text: `end-of-turn` leaves out that objective control is settled first (14.02.01), and `terrain-types` reads as if vehicles and monsters can't climb dense terrain above 2" (13.06). Low: `support` should also cite 25.04.
    - **Cause:** the criteria asked for entries that are present and cited, never for correct ones, so each reviewer sampled differently and found different gaps. Both new errors come from text outside what the entry was checked against.
    - **New criterion:** following only the entry never leads to a wrong play. Evidence: a table with every 11th entry, every rule section that affects it (found by searching its terms, not only the cited one), and each condition left out with the reason it is safe to leave out.
    - **Done:** all 76 entries checked, 60 rewritten (`98fd880`, pushed). Screen check at 390 px passed again: no overflow, no console errors.
    - **Review 3 (`98fd880`, CI green): REQUEST_CHANGES. Still blocked; waiting for the owner's choice (asked 2026-12-22), so don't start another round before the answer.** Recommended: fix the list below, have a fresh reviewer check only those fixes, add one line to the tab saying the official rules decide, then merge. Alternative: cut the guide back to short prompts with section numbers.
    - **Medium:** `fight-phase`: a consolidating model must end engaged with the closest chosen enemy if it can (12.08). `movement-phase`: a unit that uses the 6" disembark makes no move afterwards (18.04). `terrain-types` and `charge-phase`: taking to the skies is declared before any advance or charge roll, only for Normal, Advance, fall-back and charge moves (21.03).
    - **Low:** `heroic-intervention` (cap of 6 applies after modifiers); `movement-phase` (coherency's 5" vertical limit; cite 06.03 and 20.03); `fight-phase` (each model ends in range of the objective if it can, else closer); `command-phase` (only a pass in your Battle-shock step ends it; cite 01.02.01); `deadly-demise` (waits until the attacking unit's attacks are resolved); `hidden` (enemies only); `inflict-damage` (mortal wounds come "after" normal damage); stratagem footnote ("at most once"; out-of-phase list omits fighting); ability footnote ("unless the entry says otherwise"); `battle-sizes` repeats `unit-limits` and `detachments`; `charge-phase` (cite 18.04). Not covered at all: emergency disembark when a TRANSPORT is destroyed.
    - After merging, limit `.agents/AGENTS.md` §2's "copied verbatim" line to datasheets, since the Reference tab uses original summaries.
- [ ] **11.12 Pure `battleModeRules.ts` engine, phase grouping & 11th Core Stratagems** *(Standard tier; review)*
  - Extract `getBattleModeRules` into `src/utils/battleModeRules.ts` (trimming `BattleModeTab.tsx` under 150 lines), separate phase-matched abilities (conservative phrase inference) from passive/untagged abilities, accept single or multiple detachment keys, and surface phase-relevant 11th Core Stratagems for 11th armies.
  - Acceptance criteria: `src/utils/battleModeRules.test.ts` covers phase filtering, passive grouping, `missingDatasheet` stubs, single/multi-detachment matching, and 10th vs 11th Core Stratagem filtering.
  - From 11.11: a stratagem's `phases` says which phase but not whose turn (only its `timing` text does), so filtering by turn needs another field.
  - From 11.11's screen check: the 11th entries are about 45% longer after the accuracy pass, and bullets have no indent or spacing, so the Movement and Fight phases read as a wall of text on a phone. In the shared bullet renderer (`ReferenceEntries.tsx`), add a hanging indent and space between bullets, with a before/after screenshot in both editions.

---

**Batch 8 (end)**

## Parking Lot

Unscheduled findings, ideas and open questions are in [`parking-lot.md`](parking-lot.md). Read it when planning a batch, or when a change touches wargear limits, the parser or the modals.

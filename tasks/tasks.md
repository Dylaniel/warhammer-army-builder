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

## Start here

State on 2026-12-22, evening: nothing is running (no agents, dev server or scheduled jobs), and both repos are clean and pushed.

**Next: Batch 13.** The owner approved it and hands it to a fresh session. That session does Batch 13 only, then reports. Batch 8 is approved too and comes next, in a session of its own.

**Order of work**

1. **Batch 13**, 10th edition fixes: 16.00, 16.10, 16.20, one after another, because all three change the same parser and data files.
2. **Batch 8**, 11th edition: 11.56 (half done), 11.58, 11.57, 11.59, then from the batch file 11.30, 11.40, 11.60, 11.70 and last 11.52. All of the data comes before the app work that reads it.
3. **Batch 14**, reports and the fix pass: 17.00, 17.10, 17.20, 17.30.

**Where things are** (folders beside this checkout, in `C:/Users/xboxl/projects/warhammerProject/`)

| Folder | Holds |
|---|---|
| `warhammer-army-builder` | This repo, on `main` |
| `openforge-wt` | App branch `task-11.56-all-factions` (`69efa4c`, pushed, CI green); merge `main` into it before going on |
| `openforge-wt2`, `openforge-wt3` | Free worktrees, detached; their data links point at the data repo below, so relink before 10th parser work (Batch 13, Setup) |
| `warhammerEditionData/warhammerEditionData` | Private data repo, on branch `task-11.56-all-factions`, not `main`: the 11th parser writes there, and the app reads its 10th data from there |
| `warhammerEditionData-wt` | Data branch `task-11.56-checker` (`31be7dc`): the separately built checker |

**Research already done** (data repo `docs/`, only on branch `task-11.56-all-factions`, so read it in the main data folder above): `11th-open-questions-lookup.md`, `10th-open-questions-lookup.md`, `11.57-rules-survey.md`, `11.57-format-proposal.md`.

## Waiting on the owner

Nothing here blocks work.

- **Two faction packs, when convenient:** Chaos Daemons 1.2 (promised) and Orks 1.2 (26 August 2026; perhaps only Legends units). The owner has direct links to both; whether they still open is unknown. Space Marines and Adeptus Custodes have no pack on the official site, only an 11th edition Codex, and nothing more is needed for them.
- **Defaults they can change any time:** two wargear display choices, in [`parking-lot.md`](parking-lot.md).

---

## Open work, by batch

Tasks run in the order listed; numbering is in Process decisions.

## Batch 13 — 10th edition fixes

Approved 2026-12-22, merging each task once its gate and CI pass. All three change `scripts/bsdata/` and regenerate `10th/factions-v3/` in the data repo. Read the `data-audit` skill and the data repo's `data-checks` skill first. Printed rules: `10th-open-questions-lookup.md`.

**Setup (don't skip):** `npm run link:data` on its own links a worktree to the main data folder, which is on the 11.56 branch, and the parser writes through that link. So:
- add a data worktree on a task branch from the data repo's `main`, and link the app worktree to it with `npm run link:data -- --source <data worktree>`; check with `--status`;
- first run the parser unchanged (`repro-check.mjs`): it must reproduce the committed data;
- merge the data branch into the data repo's `main`, then the app branch into the app's `main`, then merge the data `main` into `task-11.56-all-factions`, because the app reads its data from that folder. Browser QA before the merge needs the main checkout linked to the data worktree, and linked back afterwards.

- [/] **16.00 Lost price steps (Harlequin Troupe)** *(High tier: parser; review + data QA)*
  - The Troupe is always 12 models for 85 points (`aeldari.json`, `drukhari.json`). Printed: 5 for 85, 6 for 100, 11 for 190, 12 for 205. BSData has the steps (`Aeldari - Aeldari Library.cat`, from line 12106: cost modifiers inside a `modifierGroup`), so the parser loses them. *Corrected 2026-12-22:* the group isn't the cause; conditions written as "equal to" or as a range are dropped, in about a dozen other units too. In progress on `task-16.00-lost-price-steps` in both repos (`openforge-wt2` and `warhammerEditionData-wt10`).
  - Done when: the cause is fixed; the Troupe has 5 to 12 models and the four prices; every other unit is checked for lost steps by comparing BSData's cost modifiers with the generated tiers over all 1,653 units; each changed unit is listed and explained; tests cover the cause; saved armies still load (`import-roundtrip.ts`, 0 failures).
- [ ] **16.10 Fill required weapons from the printed starting loadout** *(High tier: parser; review + data QA)*
  - Some required picks stay empty with a warning because the data seemed not to say what the unit starts with. BSData seems to: it writes an option's minimum, then sets it to 0. That matched print in all 6 units compared (Deff Dread: 2 big shootas, 2 dread klaws). Lookup, question 19.
  - **Owner: yes, if it fits the rules.** Check every affected unit against its printed loadout; fill only those that match, and leave the rest as they are, listed.
  - **Print check done 2026-12-22** (Wahapedia; 125 empty groups, 108 distinct): 6 have BSData evidence that matches print, 52 have none but print names one of the options, 41 start with something that isn't an option (leave empty), 1 contradicts, 8 have no page to check. Also 6 Pack Leader picks to fill. Fill the first two kinds, the second through a table of BSData ids; a pick of two different weapons twice (Deff Dread) needs a count per default, in the data and in `src/utils/`.
  - Known exceptions: Chaos Lord on Steed of Slaanesh starts with a bolt pistol (BSData is wrong); Gladiator Valiant (Black Templars) must not reach three multi-meltas. Check 8.12's change C for Wolf Guard Pack Leader, who seems to start with both weapons. Update `DATA-NOTES.md`, which says BSData doesn't record this.
- [ ] **16.20 A separate block for each named model** *(Standard tier: parser and unit screen; review + QA)*
  - 13 model types put named models that share a statline in one block (Cadian Command Squad's four veterans, Missionaries), which hides who carries what and lists "Flamer" beside "Flamer and close combat weapon". Split them with entries in `MODEL_TYPE_OVERRIDES` (`scripts/bsdata/modelTypes.ts`), which is empty today; design `tasks/designs/8.00-wargear-by-model-type.md` §10, Q3 (the 13 are named in its B3 list).
  - **Owner: yes, if it fits the rules.** Go through all 13 against print: split where the datasheet gives each model its own loadout, keep one block where any of them may take any option. All 13 checked against print 2026-12-22 (Wahapedia): split 12, keep Canoptek Tomb Crawlers in one block, because either model may take its swap.
  - Done when: each of the 13 has a recorded decision with its reason; saved wargear is unchanged after load; checked at 390 px.

---

**Batch 13 (end)**

## Batch 8 — 11th edition (11.51 in progress)

Plan, owner's 11th-edition decisions and the later tasks: [`batch-8-11th-edition.md`](batch-8-11th-edition.md); move a primary task's block here when it starts. The whole batch is approved, merging each task once its gate and CI pass. **The 11th edition stays switched off until 11.60, Reference tab included** (owner, 2026-12-22), and 11.51 with its steps changes nothing under `src/`.

- [/] **11.50 Private data repo and 11th data pipeline** *(High tier)*: 11.53 (source capture) is done; open are 11.51 and 11.52 (in the batch file). Design: `warhammerEditionData/docs/10.00-11th-data-sources.md` §9.
- [/] **11.51 11th data parser** *(High tier; steps 11.54 to 11.59, the first two done)*
  - `scripts/ed11/` turns the captures in the data repo's `11th/sources/` (never the live sites) into one file per official faction plus a gaps-and-conflicts report, the same bytes on every run. Rules, joins and traps: `11th/FORMAT.md`. Source order: the batch file's Owner decisions.
  - **Method that works:** change `FORMAT.md` first; update parser and checker from it separately, neither seeing the other; compare over all 30 factions; then have a reviewer read real sentences. No differences doesn't prove a rule right: both sides once followed the same wrong rule.
- [/] **11.56 Unit files for all 30 factions** *(High tier; review + data QA)*
  - **Done:** 1,299 units (284 Legends) built; parser `69efa4c` and checker `31be7dc` agree with 0 differences; report committed (6,867 items). The parser's last review: APPROVE (3 low, in 11.59).
  - **Left, in this order:**
    1. **Official faction packs: saved 2026-12-22** in the data repo, `11th/faction-packs/` (text of 23 packs, with versions and checksums in its `README.md`). Outside `11th/sources/` on the owner's OK, because the agent guard blocks that folder. Add the Chaos Daemons pack there when it comes. The PDFs themselves are not in git.
    2. **`FORMAT.md` rules** (orchestrator). The packs' datasheets come first for stats, saves, weapons, keywords and wargear text of the units they hold. Chaos Titans use the loyalist titan cards with the keywords swapped (the Titanicus pack says so). 40kdc's `invuln_sv_melee` and `invuln_sv_ranged` are read, and a game-datacards save note counts when its value is empty (Judiciar, Wyches). The printed limit wins where the text sources agree, and limits of one swap in two sentences add up (Cadian Recon Squad: two long-las, confirmed by its official card). Rulings: Aleya's `Anathema Psykana` is an ordinary keyword, Oan Mkoll has no special save, the four Torrent weapons have no roll to hit.
    3. **Parser and checker** updated separately; compare over all 30 factions.
    4. **Reviews:** the parser's change; and the checker from `b210251` on, never reviewed since its fixes. The checker's one REQUEST_CHANGES is used: anything but APPROVE is a BLOCK.
    5. **Data QA**, then merge both repos (checker branch into the data branch first), docs, archive.
  - **What a first comparison with the packs showed:** 81 cards with the same stats as ours, 0 contradictions; 181 units whose empty stats a card fills; 18 cards the quick script couldn't read. Of 210 units found in one source only, 196 now have an official card; with the Chaos Titans, only 10 Chaos Daemons are left. Units whose card is only in a Codex (Wyches, Gaunt's Ghosts, Oan Mkoll) are not in the packs.
- [ ] **11.58 Legends units** *(Standard tier; review; straight after 11.56, to finish the unit files)*
  - Flag them in the data and the report. Use the packs' Legends cards; mark a unit as not cross-checked only where no official card exists. Of 284, 31 were in no source: 10 Blood Angels, 3 Dark Angels and 18 Space Wolves units. The three chapter packs supplied on 2026-12-22 hold a card for every one of them, so 11.56's step 2 can fill them.
- [ ] **11.57 Detachments, enhancements, stratagems, army rules, allies** *(High tier; review + data QA; after 11.56, whose files it changes)*
  - 256 detachments, 817 enhancements, 1,213 stratagems. Survey and proposed format: see Start here. Output: `11th/rules/<slug>.json` and `core.json`. Steps: (1) official cards, enhancements, chapters; (2) detachment rules and stratagems; (3) army rules, who may take an enhancement; (4) allies; (5) rulings, report, all 30, review.
  - Settled by the lookup (Q8 to Q11): the official text first, now including the packs' detachments and rules updates; then Wahapedia for nine named stratagems and wherever game-datacards has only part of the text; then game-datacards with its `secondary_effect` fields. 40kdc's "no enhancements" for Harlequins and Anathema Psykana and "no Warlord" for Ynnari are wrong. Stratagem types aren't printed in 11th: record none.
  - Open: 21 phase and 11 turn differences between sources, and four stratagems with no official wording found (Combat Embarkation is in the Adepta Sororitas pack).
- [ ] **11.59 Final audit** *(High tier)*
  - 68 `weapon-missing` items (29 units): at least two are one weapon under two names (Defiler, Acolyte Hybrids). Needs hand-confirmed weapon names, like `wargearNames`, before 11.60.
  - 170 `wargear-option` items: some differ only in what a source calls the model (Paladin Squad's banner), and about 17 are printed swaps chained together, so "(no row)" doesn't mean "not allowed". Check them against the packs.
  - From the parser's last review, low: several `uniform` rules for one pick read as a contradiction (Wraithblades); no test covers what the text sources say on a `uniform` item (`compareWargear.ts:553`).

---

**Batch 8 (end)**

## Batch 14 — reports and the fix pass

Asked for by the owner on 2026-12-22, in this order, after Batch 8. Reports recommend only: they change no code, agent rules, skills or settings.

- [ ] **17.00 Report: gaps** *(report only)*: what is missing or weak in the app, the data for both editions, the tests and the plan, ranked by effect on users.
- [ ] **17.10 Parking-lot check and fix-pass task**: a fresh sub-agent (sonnet, high) that has seen none of the earlier work checks every item in `parking-lot.md` against the current code. Real issues become one fix-pass task here; finished or irrelevant ones go; the owner's questions and ideas stay, each with a recommendation. **Show the owner the fix-pass task before starting it.**
- [ ] **17.20 Report: how the agents work** *(report only)*: where the process wastes effort, with 11.55 as the case study: which agent runs found real problems, and what could have been caught earlier or cheaper. Don't recommend dropping independent review or QA just to save usage. Later evidence: 11.11 (three reviews of wording until the criterion asked for correct entries, not just present ones) and 11.56 (parser and checker agreed on a wrong rule).
- [ ] **17.30 Report: other languages** *(report only)*: the app will have to run on hardware not yet named. State assumptions, show how the answer changes with the target, and ask. Compare TypeScript in a native shell, a shared core in another language, and a full rewrite, from current sources.

---

**Batch 14 (end)**

## Parking Lot

Unscheduled findings, ideas and open questions are in [`parking-lot.md`](parking-lot.md). Read it when planning a batch, or when a change touches wargear limits, the parser or the modals.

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
- **A required wargear choice with no default stays unpicked**, with a warning on the unit that never blocks anything (Battle Sisters Squad's weapon is one). **Refined 2026-12-22:** where the printed datasheet says what the unit starts with, that is the default instead (16.10). A chosen option that later disappears from the data also goes back to unpicked. *(2026-12-16, from 6.9b)*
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
- **Ask the owner only what is theirs to choose (2026-12-22):** how the app behaves, scope and risk. They know no 11th edition and little 10th, so look rules questions up first and never ask them to check a card. Don't ask again for work already approved.
- **No Opus sub-agents (2026-12-22)** until the owner decides that a collected set of questions is worth it. High effort is fine for research.
- **No autonomous restarts (2026-12-22):** no scheduled resumes, cron jobs or wake-ups unless the owner asks.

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

## Completed phases

Phases 0–5, Phases 6–7 (Batches 1–4), Batch 5 (8.00–8.50), Batch 6 (9.00–9.32), Batch 6b (9.40–9.43), Batch 7 (10.00–10.50), Batch 9 (12.00–12.02), Batch 10 (13.00–13.40), Batch 11 (14.00–14.10) and Batch 12 (15.00–15.10), and of Batch 8 11.00–11.03, 11.10–11.12, 11.20–11.22 and 11.53–11.55, are complete and archived in `TASKS_ARCHIVE.md`, each with its merge and QA record.

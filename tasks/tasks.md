# OpenForge — Task List

> **For AI agents and human contributors alike.** This is the canonical list of **open** work.
> Completed, verified tasks live in [`TASKS_ARCHIVE.md`](TASKS_ARCHIVE.md). Read it only when an open task points you there.
>
> **Status legend:** `[ ]` todo · `[/]` in progress · `[x]` done (stays here only until archived)
>
> **Rules for this file**
> - Task numbers: see Process decisions (from 8.00 on: two decimal places, primary tasks in the tenths place, subtasks in the hundredths).
> - Keep each task entry to about five lines: what, why, acceptance criteria, pointers. QA narratives, defect logs and fix histories go in commit messages and the archive, not here.
> - This file loads at the start of every orchestrator session: keep it to current state. A large batch that isn't being worked on has its own file, and history goes to the archive.
> - **Designs.** The design of an unfinished task goes in `tasks/taskImplDesign/`, and the task names the file. Its README says which tasks need one, who writes it, and how the orchestrator moves what is worth keeping to `designs/` and clears the rest away.
> - A task moves to the archive once **verified**: merged to `main`, its QA verdict recorded (or explicitly waived), any unfinished work found along the way split into its own task, and any owner decision moved into **Decisions** below. The orchestrator makes the move in the same commit that records the merge.
> - Each open batch has a `## Batch X …` header above its tasks and a `---` + `**Batch X (end)**` footer below them (the `---` keeps `of-git.mjs archive` from eating the footer when archiving a batch's last task).

---

## Start here

State on 2026-12-23: Batches 19 (22.00, 22.10, 22.20) and 20 (22.30) are merged and archived. **21.70 is halted after QA and waits for the owner's word** (below). 11.56 (11th edition) is half done and waits its turn.

**Now: 21.70.** Five questions for the owner are at the end of [`batch-18-10th-print-faults.md`](batch-18-10th-print-faults.md); none blocks work. That batch comes from the full audit against print (21.60): findings in [`21.60-audit-log.md`](21.60-audit-log.md), values in the data repo, `docs/21.60-print-audit.md`, only on its `main`, so read it in `warhammerEditionData-wt10`.

**Order of work**

1. **21.70**, a permanent print check (from Batch 18), so that Batch 17 and everything after it is checked with it.
2. **Batch 17**, first two small screen changes (20.40), then picks and prices for the [Crucible] characters: 20.00, 20.10, 20.20, 20.30. Plan: [`batch-17-crucible.md`](batch-17-crucible.md). Start it in a new session. The owner sees the screen design after 20.00, before anything is built.
3. **Batch 18**, the other faults where 10th edition differs from print, in this order: 21.00 (prices, sizes, statlines), 21.20 (missing weapons and options), 21.10 (limits), 21.80 (weapon numbers), 21.30 (rules), 21.40 (missing units). Plan: [`batch-18-10th-print-faults.md`](batch-18-10th-print-faults.md). Read its section "Code this batch makes obsolete" first.
4. **Batch 8**, 11th edition, approved as a whole (merge each task once its gate and CI pass): 11.56 (half done), 11.58, 11.57, 11.59, 11.30, 11.40, 11.60, 11.70 and last 11.52. All of the data comes before the app work that reads it. Plan, decisions and where 11.56 stands: [`batch-8-11th-edition.md`](batch-8-11th-edition.md). Then **21.50** (10th edition enhancements), which needs 11.42's picker.
5. **Batch 14**, reports and the fix pass: 17.00, 17.10, 17.20, 17.30.

The order of 1 to 4 is the owner's (2026-12-22 and 23).

**Where things are** (folders beside this checkout, in `C:/Users/xboxl/projects/warhammerProject/`)

| Folder | Holds |
|---|---|
| `warhammer-army-builder` | This repo, on `main` |
| `openforge-wt` | App branch `task-11.56-all-factions` (`69efa4c`, pushed, CI green); merge `main` into it before going on, then link its data again (19.30 added a file) |
| `openforge-wt2` | Free worktree, detached and clean, linked to `warhammerEditionData-wt10`: reuse it for the next 10th parser task |
| `openforge-wt3` | Free worktree, detached; its data links point at the data repo below, so relink before 10th parser work (setup steps in `parking-lot.md`) |
| `warhammerEditionData/warhammerEditionData` | Private data repo, on branch `task-11.56-all-factions` (pushed; data `main` merged in up to 19.30, so the 21.60 documents are still missing: merge it again after the next data merge), not `main`: the 11th parser writes there, and the app reads its 10th data from there |
| `warhammerEditionData-wt10` | Free data worktree on the data `main`, clean, and the only folder with the 21.60 documents and scripts; reuse it for the next 10th parser task. The agent guard blocks agents from deleting it |
| `warhammerEditionData-wt` | Data branch `task-11.56-checker` (`31be7dc`): the separately built checker |

**10th edition rules questions already looked up:** data repo `docs/10th-open-questions-lookup.md`, only on branch `task-11.56-all-factions`, so read it in the main data folder above.

**`git stash list` shows two entries** from March 2026. They hold only old `.next` build files; ignore them.

## Waiting on the owner

Nothing here blocks work.

- **One faction pack, when convenient:** Orks 1.2 (26 August 2026; perhaps only Legends units). The owner has the direct link; whether it still opens is unknown. Space Marines and Adeptus Custodes have no pack on the official site, only an 11th edition Codex, and nothing more is needed for them.
- **Defaults they can change any time:** three display choices, in [`parking-lot.md`](parking-lot.md).

---

## Open work, by batch

Tasks run in the order listed; numbering is in Process decisions.

## Batch 18, first task — a permanent print check

The rest of Batch 18 is in [`batch-18-10th-print-faults.md`](batch-18-10th-print-faults.md) and runs after Batch 17.

- [/] **21.70 A permanent print check** *(Standard tier: data repo scripts and the validation list; review + data QA; owner-approved 2026-12-23, before Batch 17)*. Done when: one command compares all 34 files with the saved print export and lists only differences that are not already accepted or recorded, and no validation error is accepted without a reason checked against print.
  - **HALTED 2026-12-24, waiting for the owner: QA loop 2 of 2 failed on one narrow point.** Nothing is merged. Both halves are pushed, clean and reviewed: data repo `task-21.70-print-check` (`94c6f94`, in `warhammerEditionData-wt10`), app repo the same branch name (`193ac27`, in `openforge-wt2`, CI green, passed QA). No third loop without the owner's word.
  - **What is left:** (1) a unit with an empty `modelGroups` stops the run (exit 2) with an error that names the unit but not the file or field: `UNIT` in `print-lib.mjs` allows an empty map, and `print-walks.mjs:115` then fails. A narrow continuation of pass 1's D4, there before the fixes; no unit in the data is like that. (2) A melee weapon's `range` is not compared, and SKILL.md doesn't say so; all 3,917 say "Melee" today. (3) SKILL.md says a fault in a field only the app reads shows as "the app's code failed"; most show nothing. All else passed: exit 0 on the real data, 307 tests, every other fix confirmed.
  - **Recommended:** merge as it is, correct the two sentences in SKILL.md, and fix (1) and (2) with the next task that changes the check.
  - **After the merge:** data `main` into `task-11.56-all-factions`; then the docs: `21.60-audit-log.md` (where the scripts are, B-06 and D-06 not complete, transport 33 shown and 137 not, the drones in A-11, P-01 done), `batch-18-10th-print-faults.md` (the exact command, the `docs/21.60-scripts/` row), the data repo's `docs/21.60-print-audit.md` (its line on the scripts, D-06); then archive.

- **Keep the audit's comparison** (P-01): move the scripts worth keeping from `docs/21.60-scripts/` into the data repo's `data-checks` skill, with a list of today's differences, each marked as accepted (with its reason) or as belonging to a task. Run it after every parser change. Remove `docs/21.60-starters/`. [Crucible] characters aren't in the export, so it can't check Batch 17's result; that needs their book.
- **Clear out the seven "known" validation errors** (`known-validate-errors.json`): three are real faults (A-01, fixed in 21.00), four are the helper datasheets (A-12).
- **Cut on purpose (owner, 2026-12-23):** making the parser report everything it skips. 10th edition's source is final, so there is no new input to guard against, and the comparison with print shows more. The parser stays only to apply our own fixes: teach it where a fault repeats over many units, use `stat-corrections.json` for single slips, and retire it when 10th edition is done.

---

**Batch 18, first task (end)**

## Batch 14 — reports and the fix pass

Asked for by the owner on 2026-12-22, in this order, after Batch 8 and 21.50. Reports recommend only: they change no code, agent rules, skills or settings.

- [ ] **17.00 Report: gaps** *(report only)*: what is missing or weak in the app, the data for both editions, the tests and the plan, ranked by effect on users.
- [ ] **17.10 Parking-lot check and fix-pass task**: a fresh sub-agent (sonnet, high) that has seen none of the earlier work checks every item in `parking-lot.md` against the current code. Real issues become one fix-pass task here (verified differences from the rules are already tasks, in Batch 18); finished or irrelevant ones go; the owner's questions and ideas stay, each with a recommendation. **Show the owner the fix-pass task before starting it.**
- [ ] **17.20 Report: how the agents work** *(report only)*: where the process wastes effort, with 11.55 as the case study: which agent runs found real problems, and what could have been caught earlier or cheaper. Don't recommend dropping independent review or QA just to save usage. Later evidence: 11.11 (three reviews of wording until the criterion asked for correct entries, not just present ones) and 11.56 (parser and checker agreed on a wrong rule). Saved evidence: data repo `docs/17.20-evidence/` (context audit, usage audit, Antigravity trial, 11.55 QA notes), on branch `task-11.56-all-factions`; and who caught outdated docs, in the archive's `Docs:` lines from 22.00 on.
- [ ] **17.30 Report: other languages** *(report only)*: the app will have to run on hardware not yet named. State assumptions, show how the answer changes with the target, and ask. Compare TypeScript in a native shell, a shared core in another language, and a full rewrite, from current sources.

---

**Batch 14 (end)**

## Parking Lot

Unscheduled findings, ideas and open questions are in [`parking-lot.md`](parking-lot.md). Read it when planning a batch, or when a change touches wargear limits, the parser or the modals.

---

## Decisions

Owner rulings that constrain future work. Do not "fix" anything listed here without discussion.

### Product decisions

- **Tier round-up is intended.** Any total within each model group's min/max can be built; a total that isn't a priced squad size pays the next tier up. Never limit units to the priced sizes. *(2026-08-05)*
- **A unit can never have 0 models**, only its minimum size or more. *(2026-12-13)*
- **4,000 points is the ceiling for any army**, the one hard limit. The army's own points limit is only a warning. *(2026-12-14)*
- **`Max Point Tester` stays** in `src/data/units.json`, so the over-points warning can be tested. Before a public launch, put it behind a dev-only flag; don't delete it. *(2026-12-14)*
- **Wargear uses counters**, one per item per *type* of model (the unit's leader, its main models), defaults included; checkboxes only where the type is a single model. The model is the official app's Infernus Squad screen. *(2026-12-17; why: `designs/8.00-wargear-by-model-type.md`)*
- **A required wargear choice with no default stays unpicked**, with a warning that never blocks. Where print says what the unit starts with, that is the default. A chosen option that later leaves the data goes back to unpicked. *(2026-12-16, 2026-12-22)*
- **Wargear limits that BSData writes as modifiers count like any other limit** (a second special weapon at 10 models, an option lost once another is taken). *(2026-12-16)*
- **Sub-factions.** A faction that belongs to a larger one is its sub-faction: Ultramarines and the other chapters are sub-factions of Space Marines. Army creation asks for the faction, then the sub-faction if there is one, then the detachment. *(2026-12-13)*
- **Saves and exported files hold only the army's own choices**, never datasheet content or prices. A unit is known by its datasheet id and keeps its name. Export, import and export again must lose nothing. *(2026-12-14; why: `designs/6.19-stored-army-references.md`)*
- **Armies follow the data.** A saved army shows today's points and stats; a chosen option that no longer exists goes back to the default. *(2026-12-14)*
- **One readable save format.** Compression, one-letter keys, unlabelled lists and IndexedDB for armies were rejected. Saves from before 6.19 are not supported, because every army so far is test data. Once the app is live, saved armies must keep loading. *(2026-12-21)*
- **Importing always creates a new army**, even from the same file twice. Armies can be copied and pasted, or saved and loaded as JSON files. *(2026-12-13, 2026-12-14)*
- **A save that would overflow browser storage is refused with a warning**, not after the fact. An early warning must rest on a careful estimate and say so, showing current use and the expected limit. *(2026-12-14)*
- **Backups of unreadable saves** are listed on the Profile tab, to download or delete one by one. Never delete them automatically. *(2026-12-16)*
- **Deleting asks first when it loses work.** An army always asks; a unit asks only when it was changed from how it is added, or when its datasheet is missing. The question always appears in the same spot, in the centre of the screen: it names what is deleted, everything is centred, and "DELETE" stands above a slightly larger "CANCEL". *(2026-12-23)*
- **The app has no users yet**, so a change to how armies are saved needs no conversion of old saves. An army has a `note`; the idea of a "source" is dropped. *(2026-12-23)*
- **Notices stay until dismissed**, and each shows only on the app tab it concerns. *(2026-12-16)*
- **Duplicate datasheets stay in the data**, so saved armies with either id still load; the picker lists identical ones once. *(2026-12-16)*
- **Dark mode is the default**, also in screenshots, and the green create buttons use the darker fill and lighter outline of the points counter and delete buttons. *(2026-12-19)*
- **All game data lives in the private repo** `Dylaniel/warhammerEditionData`. The public repo holds only code and a little made-up data for CI. *(2026-12-21)*
- **11th-edition decisions** are with the plan they constrain: [`batch-8-11th-edition.md`](batch-8-11th-edition.md). Read them before any 11th-edition work.

### Process decisions

- **No pull requests or branch protection.** Code goes through a task branch and the review gate, and the orchestrator merges locally and pushes. The GitHub CLI isn't needed. *(2026-12-16)*
- **Every change to logic ships tests** (Vitest) next to the code, or it doesn't pass review. UI-only and docs-only changes are exempt. *(2026-12-15)*
- **Each batch ends with a proposal for the next one**, and with how much open work is left and whether the list is running out, for the owner to approve. *(2026-12-16)* [`known-issues.md`](known-issues.md) is gone through with the owner then too, and no entry stays behind. *(2026-12-22)*
- **Task numbers, from 8.00 on,** always have two decimal places. A batch takes the next whole number after the highest one used. The tenths number its primary tasks (8.10, 8.20), the hundredths the subtasks of a large one (8.11, 8.12), typically four or fewer. A subtask stands right after its primary task and is archived when it merges; the primary task goes after its last subtask. Older tasks keep their ids (6.9b). *(2026-12-17)*
- **This project gives up artifacts, workflows and `/loop` self-pacing** to keep their tools out of context; implementers have no browser. *(2026-12-21)*
- **Ask the owner only what is theirs to choose:** how the app behaves, scope and risk. They know no 11th edition and little 10th, so look rules questions up first and never ask them to check a card. Don't ask again for work already approved. *(2026-12-22)*
- **No Opus sub-agents** until the owner decides that a collected set of questions is worth it. High effort is fine for research. *(2026-12-22)*
- **No more folders on the owner's machine:** no new worktrees or shared temp folder beside the repos. Reuse the free worktrees listed in Start here, and keep scratch files in the session's own scratchpad, without copies of `raw-data`. *(2026-12-23)*
- **No autonomous restarts:** no scheduled resumes, cron jobs or wake-ups unless the owner asks. *(2026-12-22)*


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
- **Licensed under GPLv3 or later** (owner's choice, 2026-12-13; text in `LICENSE`, notice in `README.md`). Anyone may reuse and change the code, but what they distribute from it must be GPL too. It covers only the project's own code, never Games Workshop material or BSData-derived data.
- **10th-edition data moved to private `Dylaniel/warhammerEditionData` (2026-12-21).** The working tree contains zero GW/BSData game data; local dev links `warhammerEditionData/10th/` via `npm run link:data` and public CI uses `src/data/fallback/`. Older public git commits still retain historical `factions-v3/` unless history is rewritten with explicit owner approval. Its `10th/raw-data/` may be the only usable BSData copy left (the November 2026 DMCA notice removed the originals), so never run `scripts/fetch-data.js`.
- **Not yet deployed.** Vercel isn't connected (low priority, owner 2026-12-16). The app is static, with no backend or environment variables, so it needs no special configuration when it is. Vercel's free Hobby plan is for non-commercial use only.
- **10th edition data is final.** The game has moved to 11th edition, so 10th-edition points and stats no longer change upstream. The 11th-edition plan is `batch-8-11th-edition.md`.
- **No accounts or server.** Armies live in each user's browser `localStorage`; moving between devices relies on 6.7's import and export.

## Completed work

Everything numbered below 20.00 that isn't listed as open above, and 21.60 and 22.00, is done or was dropped: `TASKS_ARCHIVE.md` has the merge and QA record.

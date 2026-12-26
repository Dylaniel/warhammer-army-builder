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

State on 2026-12-25: 21.00 (prices, unit sizes and statlines) is merged and archived. **Next is 21.20, once the owner says go.** 24.01 waits for one answer of theirs (its entry below). Every data change is checked with the permanent print check (21.70). 11.56 (11th edition) is half done and waits its turn.

**Batch 17 is done** and its walkthrough of [`known-issues.md`](known-issues.md) held (owner, 2026-12-24): the faction change is on hold there as provisional; the two notes on the [Crucible] rules page stay until someone can look in the book. **Batch 21 is done and archived** (`23.00`–`23.40`, including `23.30`, `23.31`, and `23.32`; `23.40` stays on `task-11.56-all-factions` until 11.56 finishes): summary in [`batch-21-guards-and-audit-fixes.md`](batch-21-guards-and-audit-fixes.md). **Batch 18 is running:** 21.00 is done; its other tasks wait for the owner's go-ahead. The 21 faults 21.70 found are in the tasks of Batch 18 (owner, 2026-12-24). That batch comes from the full audit against print (21.60): findings in [`21.60-audit-log.md`](21.60-audit-log.md), values in the data repo, `docs/21.60-print-audit.md`.

**Order of work**

1. **Batch 21** (done): [`batch-21-guards-and-audit-fixes.md`](batch-21-guards-and-audit-fixes.md).
2. **Batch 18** (running), the other faults where 10th edition differs from print, in this order: 21.00 (prices, sizes, statlines; done), 21.20 (missing weapons and options), 21.10 (limits), 21.80 (weapon numbers), 21.30 (rules), 21.40 (missing units), 21.90 (limits that hold). Plan: [`batch-18-10th-print-faults.md`](batch-18-10th-print-faults.md). Read its section "Code this batch makes obsolete" first.
3. **Batch 8**, 11th edition, approved as a whole (merge each task once its gate and CI pass): 11.56 (half done), 11.58, 11.57, 11.59, 11.30, 11.40, 11.60, 11.70 and last 11.52. All of the data comes before the app work that reads it. Plan, decisions and where 11.56 stands: [`batch-8-11th-edition.md`](batch-8-11th-edition.md). Then **21.50** (10th edition enhancements), which needs 11.42's picker.
4. **Batch 14**, reports and the fix pass: 17.00, 17.10, 17.20, 17.30.

The order of 1 to 3 is the owner's (2026-12-22, 23 and 24).

**Where things are** (live branches and free/dirty state: run `node .claude/skills/orchestrator-merge/scripts/of-git.mjs status` and, in the data repo, `git worktree list`; static link notes below, folders in `C:/Users/xboxl/projects/warhammerProject/`):

| Folder | Static role / link |
|---|---|
| `warhammer-army-builder` | App main checkout |
| `openforge-wt` | Paused 11th edition work until `23.40`; relink data after merging `main` |
| `openforge-wt2`, `openforge-wt3` | Free worktrees. Their data links may point at the main data folder, where a parser run would write into the 11.56 branch: check with `node scripts/link-data.mjs --status`, and relink before 10th parser work |
| `warhammerEditionData/warhammerEditionData` | Private data repo; app reads 10th data from its branch `task-11.56-all-factions` (merge data `main` into it after every data merge) |
| `warhammerEditionData-wt10` | Data worktree for 10th parser work (agent guard blocks deleting it) |
| `warhammerEditionData-wt` | Paused 11th edition checker until `23.40` |

**10th edition rules questions already looked up:** data repo `docs/10th-open-questions-lookup.md`, only on branch `task-11.56-all-factions`, so read it in the main data folder above.

**`git stash list` shows two entries** from March 2026. They hold only old `.next` build files; ignore them.

## Waiting on the owner

These block nothing.

- **One faction pack, when convenient:** Orks 1.2 (26 August 2026; perhaps only Legends units). The owner has the direct link; whether it still opens is unknown. Space Marines and Adeptus Custodes have no pack on the official site, only an 11th edition Codex, and nothing more is needed for them.
- **Defaults they can change any time:** three display choices, in [`parking-lot.md`](parking-lot.md).

---

## Open work, by batch

Tasks run in the order listed; numbering is in Process decisions.

## Batch 18 — where 10th edition differs from print

The other tasks of this batch, and what applies to all of them: [`batch-18-10th-print-faults.md`](batch-18-10th-print-faults.md). 21.00 is done (2026-12-25, in the archive); **21.20 and what follows wait for the owner's go-ahead.** 24.01 (a small process task) is open beside it.

- [/] **21.00 Prices, unit sizes and statlines** *(High tier: points maths and parser; review + data QA)*. Done when: Every price, legal size and statline matches print.

- **Three units cost nothing** *(A-01, high)*: Kravek Morne, Celestian Sacresant Aveline [Legends], Land Speeder Storm [Legends]. BSData has the price on the link that puts the unit in the faction.
- **The second kind of model shows the first one's statline** *(A-02, high)*: Wolf Guard Headtakers' wolves, Kroot Farstalkers' hounds, Grimaldus' servitors, four Wardens of Ultramar.
- **The largest size is one model short** *(A-06, high)*: Neurogaunts, Atalan Jackals.
- **The Tidewall Shieldline's platform is free** *(A-07, high)*: an option's own cost isn't read; the same family as the next item.
- **Three optional extra models are never charged for their own cost** *(from 16.00, 2026-12-22)*: Outrider Squad's ATV, Bike Squad [Legends]' Attack Bike and Shadow Spectres [Legends]' Exarch. A model entry's own cost is ignored when the datasheet has one, and the squad's step is read as the size of the whole unit, so sizes with the extra model are priced wrongly. Crusader Squad [Legends]' price depends on two model counts with too many combinations to list, so it keeps its old steps.
- **Smallest size above the printed minimum** *(from 16.00, 2026-12-22)*: where one price covers a range of sizes the only tier is the largest, and the app takes it as the minimum: Deathwatch Spectrus Kill Team, Victrix Honour Guard, the Sanctifiers above.
- **Sanctifiers are built two models too large** *(from the 16.20 print check, 2026-12-22)*: the one size in `adepta-sororitas.json` and `agents-of-the-imperium.json` counts both optional loadout models on top of the four Sanctifiers, where print has them among the four. The plasma gun Missionary's extra weapon isn't offered either. Not traced into BSData.
- **Units over their own group limits** *(from 16.00 QA, 2026-12-22; there before)*: a fresh Sanctifiers squad is over a limit when added (4 hand flamers, limit 2; see above), and Wolf Scouts [Legends] and Proteus Kill Team [Legends] can pass a group limit through the header buttons. Hand-edited storage only: load clamps each model group but not the unit's total.
- **Allied prices** *(from 16.00)*: 15 Agents of the Imperium units have another price when another faction takes them as allies. The app doesn't model allies' prices.

**From the print check** *(21.70, 2026-12-23; there before; placed here by the owner 2026-12-24)*. The title in bold is in the note of the check's entries, which hold every unit and value:
- **A unit stands in the wrong section of the army**: Chaplain Grimaldus and Kill Team Cassius [Legends] (Agents of the Imperium, Deathwatch) stand under Other Datasheets, so they can't be the Warlord; print has them under Characters. Masters of the Maelstrom and Wardens of Ultramar are the reverse: the app lets them be the Warlord, though they are Epic Heroes without being Characters (the 11th edition captures agree on both). Cause: `roleFor` in `scripts/parse-bsdata.ts` reads the unit's keywords only, where BSData has Character on one model, and takes Epic Hero for a Character. High priority.
- **Leadership slip in BSData (third source agrees with print)**: Corsair Voidscarred, Scourges with Shardcarbines. Low priority.

- [/] **24.01 Hand off to a fresh session after five auto compactions, in Claude Code and in Antigravity** *(Standard: hook script and rule; review. Split from 24.00 and placed here by the owner, 2026-12-25)*. A long session gets worse with every compaction. Done when: once a main session has compacted by itself five times, a hook tells the orchestrator so, in both tools; `.agents/ORCHESTRATOR.md` says how it then hands over at the next clean point: everything committed and pushed, only the unfinished tasks the owner gave this session, never the next batch, then a fresh session is started (where the tool can't do that itself, the owner pastes the prompt) and the old one stops. Tests cover the count (manual compactions and sub-agents don't count) and that the hook never fails a session. **Blocked, waiting for the owner** *(2026-12-25)*: built and pushed on `task-24.01-auto-handoff`, not merged. Two reviews found no fault left in the code. The second asked for one more change: the root `AGENTS.md` calls a session whose first message comes from another agent a sub-agent, so a handed-off session could take itself for one and neither merge nor push. The hand-off rule now makes the prompt say what it is; whether `AGENTS.md` gets an exception for it is the owner's choice, because it decides who may merge. Then a last short review, and merge.

---

**Batch 18 (end)**

## Batch 14 — reports and the fix pass

Asked for by the owner on 2026-12-22, in this order, after Batch 8 and 21.50. Reports recommend only: they change no code, agent rules, skills or settings.

- [ ] **17.00 Report: gaps** *(report only)*: what is missing or weak in the app, the data for both editions, the tests and the plan, ranked by effect on users.
- [ ] **17.10 Parking-lot check and fix-pass task**: a fresh sub-agent (sonnet, high) that has seen none of the earlier work checks every item in `parking-lot.md` against the current code. Real issues become one fix-pass task here (verified differences from the rules are already tasks, in Batch 18); finished or irrelevant ones go; the owner's questions and ideas stay, each with a recommendation. **Show the owner the fix-pass task before starting it.**
- [ ] **17.20 Report: how the agents work** *(report only)*: where the process wastes effort, with 11.55 as the case study: which agent runs found real problems, and what could have been caught earlier or cheaper. Don't recommend dropping independent review or QA just to save usage. Later evidence: 11.11 (three reviews of wording until the criterion asked for correct entries, not just present ones) and 11.56 (parser and checker agreed on a wrong rule). Saved evidence: data repo `docs/17.20-evidence/` (context audit, usage audit, Antigravity trial, 11.55 QA notes), on branch `task-11.56-all-factions`; and who caught outdated docs, in the archive's `Docs:` lines from 22.00 on.
- [ ] **17.30 Report: other languages** *(report only)*: the app will have to run on hardware not yet named. State assumptions, show how the answer changes with the target, and ask. Compare TypeScript in a native shell, a shared core in another language, and a full rewrite, from current sources.

---

**Batch 14 (end)**

## Batch 22 — automatic fresh-session handover

*Draft (2026-12-25) — awaiting owner approval and placement in Order of work.* The owner took only the trigger and the hand-off rule out of it, for both tools (24.01, in Batch 18); the rest is not started. Detail: [`batch-22-session-handover.md`](batch-22-session-handover.md).

- [ ] **24.00 Automatic fresh-session handover for Antigravity and Claude Code** *(High: orchestrator workflow and scope-ceiling guards; review + script QA)*. Prevent stale orchestrator sessions on long batches by handing off to a fresh session after 2–3 completed tasks, supporting both Antigravity (`ConversationService/CreateConversation`) and Claude Code (shared handover file + ready-to-paste prompt + optional CLI chaining wrapper). **Hard scope ceiling:** a handover may carry forward **only** unfinished tasks explicitly provided by the user in the triggering prompt — when that batch or task list finishes (or only blocked tasks remain), the orchestrator must stop and report and **never** create a handover to start the next batch or any unasked task. Done when: a tested handover helper mechanically refuses empty `remainingTasks`, out-of-scope / next-batch IDs, zero-progress hops, exceeded hop caps, and dirty/unpushed trees; both tool paths are documented in `.agents/ORCHESTRATOR.md`, `.agents/ANTIGRAVITY.md`, and `.claude/skills/orchestrator-handover/`; and the 2026-12-22 restart rule is narrowed to intra-batch handovers only.

---

**Batch 22 (end)**

## Parking Lot

Unscheduled findings, ideas and open questions are in [`parking-lot.md`](parking-lot.md). Read it when planning a batch, or when a change touches wargear limits, the parser or the modals.

---

## Decisions

Owner rulings that constrain future work. Do not "fix" anything listed here without discussion.

### Product decisions

- **Tier round-up is intended.** Any total within each model group's min/max can be built; a total that isn't a priced squad size pays the next tier up. Never limit units to the priced sizes. *(2026-08-05)*
- **A unit can never have 0 models**, only its minimum size or more. *(2026-12-13)*
- **The rules are always followed; points are the only exception.** What the rules forbid can't be added or chosen, and picks that a click makes impossible are taken off at once, with a line that names them. Never ask the owner about a fix that makes the app follow the rules: make it (said again 2026-12-24). The army's own points limit stays a warning, because having to remove a unit before adding another is a nuisance. *(2026-12-24)* How the orchestrator applies it: something still missing (a required pick, a Warlord) stays a warning, since nobody can build a unit or army in one click; a saved or imported army that breaks a rule loads whole, with a warning, and can't be made worse. On hold by the owner's word (2026-12-24): a change of faction or chapter that leaves units behind, provisional in [`known-issues.md`](known-issues.md). Tasks: 21.90, 11.40, 11.42.
- **4,000 points is the ceiling for any army**, the one hard points limit. The army's own points limit is only a warning. *(2026-12-14)*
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
- **The app has no users yet**, so a change to how armies are saved needs no conversion of old saves. An army has a `note`; the idea of a "source" is dropped. Its card in the list shows at most three lines of the note, its own screen all of it. *(2026-12-23)*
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
- **No autonomous restarts:** no scheduled resumes, cron jobs or wake-ups unless the owner asks. *(2026-12-22)* One exception: after five auto compactions a session hands its own unfinished tasks to a fresh one, never the next batch (24.01). *(owner, 2026-12-25)*
- **Zero "trivial edit" exemption** (Decision 1): any change to `.ts`, `.tsx`, `.js`, `.mjs` or `.json` (incl. comments, test helpers, `doc-check.mjs`, `known-validate-errors.json`, `print-differences/*.json`) requires a task branch and review gate unless the commit quotes an explicit owner waiver; enforced by `.githooks/pre-commit`. *(2026-12-24)*
- **Mechanical commit-message enforcement** (Decision 2): `.githooks/commit-msg` rejects commits without `[Model: ...]` as the final non-empty line or non-merge subjects over 72 chars, in both repos. *(2026-12-24)*
- **No opaque leftover/ignored counters in checkers** (Decision 3): `print-check`, `crucible-check` and `check-11e` must fail or break down every non-zero skipped/leftover count by unit and cause, with no silent forgiveness of self-violated limits or `min > max`. *(2026-12-24)*
- **No fabricated producer shapes in checker tests** (Decision 4): tests for checkers consuming repo parser/builder output must invoke the real producer on minimal synthetic raw input. *(2026-12-24)*
- **Import/reload predicate symmetry & prototype-safe JSON** (Decision 5): import guards (`isKnownRoster`, `sanitizeStoredUnit`) match storage reload (`loadRoster`, `toStoredUnit`); every JSON/Record parser in `src/` (incl. `src/editions/`) rejects arrays and `__proto__`/`constructor`/`prototype` keys. *(2026-12-24)*
- **Public CI runs all synthetic persistence/import tests** (Decision 6): only real-data-only tests stay behind `HAS_REAL_DATA`; synthetic unit tests never skip on public CI. *(2026-12-24)*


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

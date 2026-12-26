# Known issues

> Verified faults waiting for the end of the batch that found them. Not a parking lot: **every entry leaves at the end of the batch**, when the owner and the orchestrator go through the list together and give each one a task and a batch, or drop it. Rule: `.agents/ORCHESTRATOR.md`, "Where a finding goes".

What belongs here: the app or its data differs from the rules, checked against print or the official wording. Add it in the same turn it is confirmed, without asking. An unchecked suspicion goes in [`parking-lot.md`](parking-lot.md) until it is checked. This repo is public: name units and faults, never stats, prices or rules text; the values go in the data repo.

One entry each, in this form:

- **What is wrong, for a player** *(found in task, date; new or there before)*: units affected; source checked; likely cause; severity; recommended task.

## Waiting

The two entries on the rules page wait for someone to look in the physical book (walkthrough of 2026-12-24); until then the page's version stays. An entry marked **provisional** is on hold by the owner's word: it stays here past the end of a batch, and nobody builds it until the owner takes it up again.

- **The meltagun of the three Emperor's Children [Crucible] characters may be a mistake on the rules page** *(found in 20.10, 2026-12-24; new: BSData doesn't offer them the weapon at all)*: Champion of Excess, Excruciator, Flawless Champion. We follow the page (owner's rule: where it and BSData differ, the page wins). But it gives this meltagun the numbers of the plasma gun two rows below it, unlike every other faction's meltagun on the same page and unlike this faction's own printed one. The page is a transcription, so a copying mistake is likely; only the book can settle it. Severity: low. Recommended: keep the page's numbers until someone can look in the book, then change four rows per character in the data repo's `10th/stat-corrections.json`.

- **The rules page for the [Crucible] characters has more details that look like slips** *(found in 20.20, 2026-12-24; the page's, not ours)*: the Death Guard's supercharged plasma pistol, the World Eaters combi-bolter, the army rule of the Null Maiden, and the three Chaos Daemons characters, which have no invulnerable save on their cards although ordinary daemons have one. We follow the page in all of them. The full list with values: the data repo's `docs/20.20-page-oddities.md`. Severity: low, but the missing save matters in play. Recommended: keep the page's version until someone can look in the book; then a row each in `10th/stat-corrections.json`.

- **Provisional, on hold (owner, 2026-12-24): changing an army's faction or chapter keeps units the new one can't take** *(found in 20.10's QA, 2026-12-24; there before)*: every faction. Example: an army of Blood Angels changed to Space Wolves keeps its Blood Angels units, without a warning. Reproduced in the app on `main` (2026-12-24): Blood Angels with Commander Dante, an Intercessor Squad and Sanguinary Guard, changed under Edit to Space Wolves and then to Orks, kept all three at the same points, with no message, also after a reload. In the code: `EditArmyModal.tsx` only stores the new faction, each unit keeps its own roster, and `armyCompositionWarnings.ts` doesn't look at factions. Severity: medium. It was briefly in 23.32. The design so far, not decided:
  - The change is refused while the army holds units the new roster doesn't have, and the message names them; the other fields can still be saved. The alternative is to take those units out and name them.
  - A unit belongs when the unit picker of the new faction or chapter would offer its datasheet. Stand-ins for a missing datasheet don't block the change.
  - A saved or imported army that already holds such units loads whole, with a warning that names them.
  - If the new roster can't be loaded, the change is refused with a message that says so, and can be tried again.

- **Crusader Squad [Legends] is priced wrongly at several sizes and can't reach its largest size** *(found in 16.00, 2026-12-22, confirmed again in 21.00, 2026-12-25; there before)*: Black Templars. Print prices this squad by how many Initiates and how many Neophytes it has; the app prices it by the number of models alone and stops it short of print's largest squad. Checked against the printed datasheet and BSData; the values are in the print check's entries. Likely cause: the parser prices a squad one combination of model loadouts at a time and gives up above 100 combinations, and this squad has far more; it then keeps the old steps (kept on purpose in 21.00). A way out: price it by the number of each kind of model, not by each loadout, which needs a small change to the tiers' shape and to the lookup in the app. Severity: medium for an army that uses it, but it is one Legends unit. Recommended task: a point of 21.10, which works on the same model groups.

The 21 faults of 21.70 went to the tasks of [Batch 18](batch-18-10th-print-faults.md) on 2026-12-24.

A fault the print check lists has its title here as `waiting` in the data repo's `.claude/skills/data-checks/print-differences/`, so **don't change a title here alone**: when an entry gets a task, change its groups there to that task in the same turn.

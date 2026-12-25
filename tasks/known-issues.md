# Known issues

> Verified faults waiting for the end of the batch that found them. Not a parking lot: **every entry leaves at the end of the batch**, when the owner and the orchestrator go through the list together and give each one a task and a batch, or drop it. Rule: `.agents/ORCHESTRATOR.md`, "Where a finding goes".

What belongs here: the app or its data differs from the rules, checked against print or the official wording. Add it in the same turn it is confirmed, without asking. An unchecked suspicion goes in [`parking-lot.md`](parking-lot.md) until it is checked. This repo is public: name units and faults, never stats, prices or rules text; the values go in the data repo.

One entry each, in this form:

- **What is wrong, for a player** *(found in task, date; new or there before)*: units affected; source checked; likely cause; severity; recommended task.

## Waiting

- **The bolt pistol of three Death Guard [Crucible] characters has the wrong range** *(found in 20.00, 2026-12-24; there before)*: Plague Lord, Plague Sorcerer, Tri-lobe Vectors; the five ordinary Death Guard units with one are right. Checked against the source in [`batch-17-crucible.md`](batch-17-crucible.md). Cause: BSData's own profile for these three. Severity: low. Recommended task: 20.20, which compares every weapon of these characters with print. The print check can't see it (these characters aren't in its export).

- **The meltagun of the three Emperor's Children [Crucible] characters may be a mistake on the rules page** *(found in 20.10, 2026-12-24; new: BSData doesn't offer them the weapon at all)*: Champion of Excess, Excruciator, Flawless Champion. We follow the page (owner's rule: where it and BSData differ, the page wins). But it gives this meltagun the numbers of the plasma gun two rows below it, unlike every other faction's meltagun on the same page and unlike this faction's own printed one. The page is a transcription, so a copying mistake is likely; only the book can settle it. Severity: low. Recommended: keep the page's numbers until someone can look in the book, then change four rows per character in the data repo's `10th/stat-corrections.json`.

- **The rules page for the [Crucible] characters has more details that look like slips** *(found in 20.20, 2026-12-24; the page's, not ours)*: the Death Guard's supercharged plasma pistol, the World Eaters combi-bolter, the army rule of the Null Maiden, and the three Chaos Daemons characters, which have no invulnerable save on their cards although ordinary daemons have one. We follow the page in all of them. The full list with values: the data repo's `docs/20.20-page-oddities.md`. Severity: low, but the missing save matters in play. Recommended: keep the page's version until someone can look in the book; then a row each in `10th/stat-corrections.json`.

- **Changing an army's faction or chapter keeps units the new one can't take** *(found in 20.10's QA, 2026-12-24; there before)*: every faction. Example: an army of Blood Angels changed to Space Wolves keeps its Blood Angels units, without a warning. Checked in the code: `EditArmyModal.tsx` only stores the new faction, each unit keeps its own roster, and `armyCompositionWarnings.ts` doesn't look at factions. Severity: medium, since the app follows the rules everywhere else. Recommended: a small task of its own. The owner decides what the app does with those units: refuse the change while they are in the army (recommended: nothing is lost by a click), or take them out and name them.

The 21 faults of 21.70 went to the tasks of [Batch 18](batch-18-10th-print-faults.md) on 2026-12-24.

A fault the print check lists has its title here as `waiting` in the data repo's `.claude/skills/data-checks/print-differences/`, so **don't change a title here alone**: when an entry gets a task, change its groups there to that task in the same turn.

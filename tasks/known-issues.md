# Known issues

> Verified faults waiting for the end of the batch that found them. Not a parking lot: **every entry leaves at the end of the batch**, when the owner and the orchestrator go through the list together and give each one a task and a batch, or drop it. Rule: `.agents/ORCHESTRATOR.md`, "Where a finding goes".

What belongs here: the app or its data differs from the rules, checked against print or the official wording. Add it in the same turn it is confirmed, without asking. An unchecked suspicion goes in [`parking-lot.md`](parking-lot.md) until it is checked. This repo is public: name units and faults, never stats, prices or rules text; the values go in the data repo.

One entry each, in this form:

- **What is wrong, for a player** *(found in task, date; new or there before)*: units affected; source checked; likely cause; severity; recommended task.

## Waiting

- **The bolt pistol of three Death Guard [Crucible] characters has the wrong range** *(found in 20.00, 2026-12-24; there before)*: Plague Lord, Plague Sorcerer, Tri-lobe Vectors; the five ordinary Death Guard units with one are right. Checked against the source in [`batch-17-crucible.md`](batch-17-crucible.md). Cause: BSData's own profile for these three. Severity: low. Recommended task: 20.20, which compares every weapon of these characters with print. The print check can't see it (these characters aren't in its export).

The 21 faults of 21.70 went to the tasks of [Batch 18](batch-18-10th-print-faults.md) on 2026-12-24.

A fault the print check lists has its title here as `waiting` in the data repo's `.claude/skills/data-checks/print-differences/`, so **don't change a title here alone**: when an entry gets a task, change its groups there to that task in the same turn.

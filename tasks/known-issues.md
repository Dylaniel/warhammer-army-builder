# Known issues

> Verified faults waiting for the end of the batch that found them. Not a parking lot: **every entry leaves at the end of the batch**, when the owner and the orchestrator go through the list together and give each one a task and a batch, or drop it. Rule: `.agents/ORCHESTRATOR.md`, "Where a finding goes".

What belongs here: the app or its data differs from the rules, checked against print or the official wording. Add it in the same turn it is confirmed, without asking. An unchecked suspicion goes in [`parking-lot.md`](parking-lot.md) until it is checked. This repo is public: name units and faults, never stats, prices or rules text; the values go in the data repo.

One entry each, in this form:

- **What is wrong, for a player** *(found in task, date; new or there before)*: units affected; source checked; likely cause; severity; recommended task.

## Waiting for the end of Batch 16

What this batch found before this file existed is already in Batches 17 and 18.

- **The Zzap gun shows Strength 0** *(found in 19.30, 2026-12-22; there before)*: Battlewagon, Big Gunz [Legends] and Deff Rolla Battle Fortress [Legends] (Orks). Print gives a dice roll. Checked per unit against Wahapedia's export; no other weapon in the 34 files has Strength 0. Cause: the unit shape (`src/data/unit.schema.json`, `src/types/army.ts`) holds only a whole number for Strength, so the parser writes 0. Severity: medium, a wrong number on the card with no sign that it is wrong. Recommended: a small task of its own in Batch 18: let Strength hold dice, as Attacks and Damage do, and make the parser stop on a characteristic it can't read instead of writing 0.
- **No weapon shows its Ballistic or Weapon Skill** *(found in 19.30 QA, 2026-12-22; there before)*: every 10th edition unit, on the unit card and in the unit picker. Print gives the roll to hit for each weapon (Wahapedia's export, column `BS_WS`). The data has it; the 10th row in `src/components/WeaponRows.tsx` leaves it out, and the 11th row in the same file shows it. No decision to leave it out was found in `tasks/`. Severity: high, a player can't read the roll to hit from the app. Recommended: a small task of its own, early in Batch 18, because it is only a display change; include the cut-off weapon names on a phone, which are in the parking lot and need the same row changed.

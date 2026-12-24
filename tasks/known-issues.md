# Known issues

> Verified faults waiting for the end of the batch that found them. Not a parking lot: **every entry leaves at the end of the batch**, when the owner and the orchestrator go through the list together and give each one a task and a batch, or drop it. Rule: `.agents/ORCHESTRATOR.md`, "Where a finding goes".

What belongs here: the app or its data differs from the rules, checked against print or the official wording. Add it in the same turn it is confirmed, without asking. An unchecked suspicion goes in [`parking-lot.md`](parking-lot.md) until it is checked. This repo is public: name units and faults, never stats, prices or rules text; the values go in the data repo.

One entry each, in this form:

- **What is wrong, for a player** *(found in task, date; new or there before)*: units affected; source checked; likely cause; severity; recommended task.

## Waiting

- **A 10th edition weapon's keywords are shown nowhere** *(found in 22.00, 2026-12-23; there before)*: Torrent, Heavy, Blast, Twin-linked and the rest, so the card leaves out part of what the weapon does. 1,661 of 1,768 units, 8,182 of 11,454 weapon entries. Source: print lists them with every weapon, the data has them (`Weapon.abilities`; 21.60 compared them with print), and `WeaponRows.tsx` draws them for 11th weapons only. B-03 in the audit log said the card shows them; corrected there. Severity: medium. Recommended: a small task of its own, **22.10**, before 21.70: the row can already draw them, so it is a display change with review and QA. 21.80 then corrects the 15 misspelled ones, and 21.30 adds what the special ones do.
- **One dice value is in lower case** *(found in 22.00's QA, 2026-12-23; there before)*: the superfrag profile of Hammerfall Bunker's missile launcher, the only one in the 34 files; print writes dice with a capital. Severity: cosmetic. Recommended: an item of **21.80**, which already corrects two other weapons of this unit.

# Batch 17 — picks and prices for [Crucible] characters

> Planned 2026-12-22 at the owner's request (split off from 19.30). It runs after 22.00 and 21.70, in a new session (owner, 2026-12-22 and 23). Work the parser tasks as `parking-lot.md`'s "Setup for any 10th parser work" says.
> **When a task starts,** move its block into `tasks.md`, under a batch header and footer; `of-git.mjs archive` reads tasks from there.

## What is wrong

A [Crucible] character is one the player builds: an archetype, then at most one specialism, exactly one ability, and weapons. The data has 62 of them, 80 entries in 21 faction files. None works in the app:

- **77 of the 80 offer nothing to pick.** The other three (Space Marines) offer weapons only.
- **Every pick is shown at once:** all weapons, all specialisms and all abilities of the archetype.
- **The price is always the archetype's own.** Picks with a price, and the extra cost from the third weapon on, are never added. The extra cost applies to nearly all of them, not only to the three Daemons that 18.00 added.
- **The statline never changes,** although armour, mounts and jump packs change it for good.

Six ordinary units lack options for the first cause below: Reavers and Ynnari Reavers, Broadside Battlesuits, XV9 Hazard Battlesuits [Legends], and the heavy weapon of both Deathwatch Terminator squads.

**What the print check sees of this batch** (data repo, `data-checks` skill; run it after every parser run): not the [Crucible] characters, which aren't in the export, so compare those with the book's rules below. For the six ordinary units it lists 16 lines under task 20.10 (Broadside Battlesuits, both Deathwatch Terminator squads); the missing gear of both Reavers and the XV9 stands under 21.21 and 21.22. Lines that 20.10 clears show as gone: take them off with `--prune`.

## Causes

1. **Weapons:** they sit in a linked "Weapons" group that holds only groups. `wargearGroupsOf` (`scripts/bsdata/wargear.ts`) follows a link on the model only when every direct entry of its target is a weapon.
2. **Specialisms, abilities, Mark of Chaos, patron god:** linked groups of picks without a weapon profile, which the parser never reads as choices. `collectAbilities` therefore lists them all as the unit's own.
3. **Prices:** costs on picks aren't read. `wargearPoints` (built for 11th in 11.20 to 11.22) can hold a price per item, but not "from the third weapon on".
4. **Dependencies:** many picks exist only with another pick (a god's weapons, a mount's weapons), for one archetype, or for one chapter. BSData writes this as `hidden` conditions. `LimitModifier` can express "only with another pick"; the parser doesn't read `hidden` for options.
5. **Statlines and keywords:** picks change them through modifiers the parser doesn't read (Move in 46 characters, Toughness 42, Save 38, Wounds 36, keywords 60).

## Rules (checked 2026-12-22)

Source: *The Maelstrom: Lair of the Tyrant*, January 2026, a 10th edition book, as transcribed on Wahapedia (`wh40k11ed/the-rules/crucible-of-champions`; no GW document was read). It lists every archetype, specialism, ability, weapon and price, so the result can be checked against print.

- At most one specialism; exactly one ability; at least one melee weapon. The usual limits are one ranged weapon, two pistols and two melee weapons, but some archetypes and specialisms change them.
- The first two weapons are free unless a price stands beside them; each further one adds a fixed amount, unless stated otherwise.
- A specialism's changes are part of the datasheet, not modifiers in play. It can also change the units the character may lead.
- An army may include up to three [Crucible] units, and they can't take Enhancements. All players must agree to their use.

## How the app should behave

Follows from decisions already made in `tasks.md`; no new ruling needed.

- Picks use the same rows as wargear, with their price. A required pick with no default stays unpicked, with a warning that never blocks.
- The unit page, Battle Mode and the price show only what was picked: its abilities, weapons and changed statline.
- A pick that isn't available (wrong god, chapter or mount) isn't offered. In a chapter's army only that chapter's picks show; in the four god armies the god is fixed.
- More than three [Crucible] units in an army gives a warning, not a block.
- Saved armies load with nothing lost. A saved unit without picks loads as unpicked. The weapon ids of the three Space Marines characters stay as they are.

- Three Space Marines characters have a required weapon choice with no default. The book names none, so it stays unpicked, with the warning.

## Tasks, in this order

- [ ] **20.40 Two small screen changes** *(Low tier: UI only; review, then a look at 390 px; owner-approved 2026-12-23, first in this batch)*. Nothing to do with [Crucible]; placed here so it isn't forgotten. Done when:
  - the title "Edit Army" is centred, like "Create New Army" (`EditArmyModal.tsx`, `NewArmyModal.tsx`);
  - an army's card in the list shows at most three lines of its note, ending in "…" when there is more (`ArmyCard.tsx`); a shorter note looks as it does now, the army's own screen still shows all of it, and nothing stored changes.
- [ ] **20.00 Design** *(High tier; design only, no code)*
  - The data shape for a pick that isn't a weapon, for its effects (abilities, statline, keywords), for the price step by number of weapons, and for picks tied to a chapter. One screen design at 390 px. How saves hold the picks: `StoredUnit` already stores choices as counts, so aim for no new save format.
  - Check it against 11th edition: 11.42 (enhancements) and 11.60 may need the same shape. The 10th edition enhancement picker (21.50, Batch 18) could use it too.
  - Done when five characters are worked through by hand against print: Daemonic Herald (god, mount), Champion of the Chapter (chapters, armour), Ghost Warrior (own weapon limits), Venerable Battle-Brother (priced weapons), and Tri-lobe Vectors, the only one built as a unit. **Show the owner the screen before 20.10 starts.**
- [ ] **20.10 Weapons** *(High tier: parser; review + data QA)*
  - Read linked groups that hold only groups, with the dependencies between picks. Fixes the weapon picks of the 77 and the six ordinary units. Enhancements, Crusade and Weapon Modifications must stay out.
  - Done when all 80 entries offer the weapons and limits print gives, the six units match their datasheets, and no other unit in the 34 files changes.
- [ ] **20.20 Specialisms, abilities and prices in the data** *(High tier: parser and schema; review + data QA)*
  - The picks, their effects and all prices, as 20.00 designs them. The unit's own `abilities` then hold only the archetype's. Every price is compared with print.
- [ ] **20.30 Building the character in the app** *(High tier: points maths, storage and UI; review + browser QA)*
  - Pick rows, the changed statline and abilities, the total, the warnings, export and import. Depends on 20.20.
  - Done when the five characters of 20.00 can be built at 390 px with print's statline, abilities and price, and armies saved before the change load unchanged.

20.10 changes something users see by itself: the weapons can be picked, though the price stays too low until 20.30. Merge it on its own.

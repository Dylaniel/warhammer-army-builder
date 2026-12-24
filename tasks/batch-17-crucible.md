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

Source: *The Maelstrom: Lair of the Tyrant*, January 2026, a 10th edition book, as transcribed on Wahapedia (`wh40k11ed/the-rules/crucible-of-champions`; no GW document was read; saved in the data repo, `10th/print-sources/crucible-of-champions/`). It lists every archetype, specialism, ability, weapon and price, so the result can be checked against print.

- At most one specialism; exactly one ability; at least one melee weapon. The usual limits are one ranged weapon, two pistols and two melee weapons, but some archetypes and specialisms change them.
- The first two weapons are free unless a price stands beside them; each further one adds a fixed amount, unless stated otherwise.
- A specialism's changes are part of the datasheet, not modifiers in play. It can also change the units the character may lead.
- An army may include up to three [Crucible] units, and they can't take Enhancements. All players must agree to their use.

## How the app should behave

Follows from decisions already made in `tasks.md`; no new ruling needed.

- Picks use the same rows as wargear, with their price. A required pick with no default stays unpicked, with a warning that never blocks.
- The unit page, Battle Mode and the price show only what was picked: its abilities, weapons and changed statline.
- A pick that isn't available (wrong god, chapter or mount) isn't offered. In a chapter's army only that chapter's picks show; in the four god armies the god is fixed.
- A fourth [Crucible] unit can't be added (owner's ruling, 2026-12-24: rules are always followed).
- Saved armies load with nothing lost. A saved unit without picks loads as unpicked. The weapon ids of the three Space Marines characters stay as they are.

- Three Space Marines characters have a required weapon choice with no default. The book names none, so it stays unpicked, with the warning.

## Tasks, in this order

The design of 20.00 is [`taskImplDesign/20.00-crucible-characters.md`](taskImplDesign/20.00-crucible-characters.md): read it before any of these. It holds the data shape, the screen, the warnings and each task's tests. Its five characters are worked through with values in the data repo, `docs/20.00-crucible-worked-examples.md`, with the screen beside it.

20.00 regrouped the tasks. Weapons can't go first alone: many need a god, a specialism or a mount. Each part merges by itself, data branch and app together.

- **20.40** (two small screen changes) is done. **20.00** has started: its entry is in [`tasks.md`](tasks.md).
- [ ] **20.10 Choosing** *(High tier: parser; review + data QA)*. **Starts only after the owner has agreed to the screen.**
  - Every pick (god, specialism, ability, weapons) as an option with its limits and dependencies, one copy per chapter or god army, Tri-lobe Vectors as three models, and the six ordinary units. Enhancements, Crusade and Weapon Modifications stay out. No effects or prices yet.
  - Done when all 80 entries offer the picks and limits print gives, the six units match their datasheets, and no other unit in the 34 files changes.
- [ ] **20.20 Effects and prices** *(High tier: schema and points maths; review + data QA)*
  - What each pick does (abilities, statline, keywords, weapons it brings), the prices, the step from the third weapon on, and taking off picks that a click has made impossible. Shown in today's layout. The unit's own `abilities` then hold only the archetype's.
  - Done when every price, statline change and weapon profile is compared with print.
- [ ] **20.30 Screen and warnings** *(High tier: UI; review + browser QA)*
  - The sections, the changed statline, the row texts, the warnings on the unit, and the two army limits, which refuse. Depends on 20.20.
  - Done when the five characters of 20.00 can be built at 390 px with print's statline, abilities and price, and armies saved before the change load unchanged.

After 20.10 users can choose, but price and statline follow only with 20.20.

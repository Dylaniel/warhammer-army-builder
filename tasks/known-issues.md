# Known issues

> Verified faults waiting for the end of the batch that found them. Not a parking lot: **every entry leaves at the end of the batch**, when the owner and the orchestrator go through the list together and give each one a task and a batch, or drop it. Rule: `.agents/ORCHESTRATOR.md`, "Where a finding goes".

What belongs here: the app or its data differs from the rules, checked against print or the official wording. Add it in the same turn it is confirmed, without asking. An unchecked suspicion goes in [`parking-lot.md`](parking-lot.md) until it is checked. This repo is public: name units and faults, never stats, prices or rules text; the values go in the data repo.

One entry each, in this form:

- **What is wrong, for a player** *(found in task, date; new or there before)*: units affected; source checked; likely cause; severity; recommended task.

## Waiting

All from 21.70, 2026-12-23: faults the new print check found, there before, that no finding of the 21.60 audit names. Checked against the print export in the data repo; "third source" means the 11th edition captures. In bold is the title the check's lists use (`waiting` in the data repo's `.claude/skills/data-checks/print-differences/`), so **don't change a title here alone**: when an entry gets a task, change its groups there to that task in the same turn. The lists have every unit, file and value.

### Limits and squad sizes

- **More than print allows, with no warning**: three causes. (1) A shared minimum or maximum on a group of models isn't carried: Sicarian Infiltrators, Sicarian Ruststalkers, Inquisitorial Agents (Gun Servitors), Fortis Kill Team (both versions), Indomitor Kill Team, Bike Squad [Legends], Corsair Reaver and Skyreaver Bands [Legends]. The same cause as the "wrapper-pool" point of 21.10. (2) A limit BSData keeps on a category isn't carried: Deathwatch Veterans (several Watch Sergeants), Indomitor Kill Team [Legends]. (3) Print's two squad compositions are merged, so a large squad can have one leader or one wolf too few: Cadian Shock Troops, Catachan Jungle Fighters, Death Korps of Krieg, Wolf Scouts. Also single weapons: Cadian Recon Squad (meltagun with plasma gun), Devastator Squad's sergeant (two of the same), Legionaries' champion (two plasma pistols), Wolf Guard Pack Leader [Legends] (two pairs of claws), Broadside Battlesuits (seeker missile, support system and twin plasma rifle together; the check can't list this one). High. Recommended: 21.10.
- **Fewer models of a kind than print requires, with no warning**: Corsair Cloud Dancer Band [Legends], Shadow Spectres [Legends]: the leader can take the place of a model print requires. Same cause as (1) above. Low. Recommended: 21.10.
- **Unsettled: a kill team may be built with fewer Veterans than print requires**: Proteus Kill Team [Legends]; the same with the plain models of Fortis and Indomitor Kill Team [Legends], which the check can't list. BSData and print count differently. Low. Recommended: look at it in 21.10.
- **Deathwatch Veterans have no Watch Sergeant at the start**: a new squad has none and shows no warning; print always has one. BSData gives no minimum. Medium. Recommended: 21.24.

### Which section a unit is in

- **A unit stands in the wrong section of the army**: Chaplain Grimaldus and Kill Team Cassius [Legends] (Agents of the Imperium, Deathwatch) stand under Other Datasheets, so they can't be the Warlord; print has them under Characters. Masters of the Maelstrom and Wardens of Ultramar are the reverse: the app lets them be the Warlord, though they are Epic Heroes without being Characters (the 11th edition captures agree on both). Cause: `roleFor` in `scripts/parse-bsdata.ts` reads the unit's keywords only, where BSData has Character on one model, and takes Epic Hero for a Character. High. Recommended: 21.00.

### Options and starting gear

- **A printed option that cannot be taken**: an extra or exchanged weapon isn't offered, or not to the leader: Deathshroud Terminators' champion, Chaos Rhino (three factions) and Grey Knights Rhino (second gun), Veteran Bike Squad [Legends], Decimator [Legends], Reiver Squad, Relic Terminator Squad [Legends], Wolf Scouts [Legends], Wolf Guard Battle Leader on Thunderwolf [Legends], Nobz' Boss Nob (loses the close combat weapon). Medium. Recommended: 21.21. The Inquisitor's psychic weapon, a choice inside a bundle: 21.23.
- **T'au drones offered that print's option list does not have**: Missile, Guardian or Shield Drones on Breacher, Strike and Pathfinder Teams, Cadre Fireblade, Ethereal, Stealth Battlesuits, Broadside Battlesuits, three Commanders; XV9 Hazard Battlesuits [Legends] have the drone's weapon. Cause: BSData's shared drone list. More units with the drone point of 21.24. Medium. Recommended: 21.24.
- **Starting gear that differs from print**: a model lacks a weapon print gives it, or starts with another: Seraphim, Scout Bike Squad [Legends], Proteus Kill Team [Legends], Sisters Novitiate Squad, Agathae Dolan, Crusader Squad [Legends], Wasp Assault Walker [Legends], Vindicator Laser Destroyer [Legends], Havocs, Troupe Master, Death Guard Helbrute, Deathwing Strikemaster [Legends], Hemlock Wraithfighter, Hornet [Legends]. The Ethereal's hover drone is there on purpose (`DATA-NOTES.md`): keep it, or follow print. Medium. Recommended: 21.24.

- **A weapon is in the name of a kind of model, not in its gear**: Corsair Reaver Band [Legends] and Corsair Skyreaver Band [Legends] (spar-glaive; the Skyreavers also shardcarbine and shuriken catapult), both factions. The app takes the weapon from the model's name, so it can be picked and counted, but it is written in lower case, one of them as "sparglaive". Cause: BSData lists the weapon on the model without a minimum, and the parser skips such an entry (`addMandatoryWeapons` in `scripts/bsdata/wargear.ts` needs one; `addUnconstrainedWeaponLinks` takes only links). Low. Recommended: 21.21.

### Statlines, weapon numbers and names

- **Leadership slip in BSData (third source agrees with print)**: Corsair Voidscarred, Scourges with Shardcarbines. Low. Recommended: 21.00.
- **Weapon numbers and keywords that print and nearly every other copy of the weapon have otherwise**: one weapon each on Corsair Skyreaver Band [Legends], Crusader Squad [Legends], Death Company Captain (both), Fellblade [Legends], Kratos [Legends], Techmarine on Bike [Legends] and Plague Marines (Chaos Space Marines); a misspelt keyword on Valkyrie Sky Talon [Legends] and Ancient in Terminator Armor. Cause: BSData. Low. Recommended: 21.80.
- **Weapons and gear under a name that is not print's**: Daemonifuge, Fortis Kill Team, Proteus Kill Team [Legends], Goliath Truck, Knight Preceptor, Chronomancer, Kommandos, Krootox Rampagers, Chaos Thunderhawk [Legends]. On the last one and Proteus a number differs too. More units with D-08. Cause: BSData; some have the 11th edition's name. Low. Recommended: 21.80.

- **A melee weapon's skill is shown as ballistic skill**: the plague probe of Greater Blight Drone [Legends] (Chaos Space Marines, Death Guard). The number is right, the label isn't. Cause: BSData lists it among the ranged weapons. Low. Recommended: 21.80, with A-09.

### Rules texts

- **More units with B-06: the rule differs from print and the 11th edition has print's**: Ynnari Succubus, Inquisitor Eisenhorn [Legends], Inquisitorial Agents, Spectrus Kill Team [Legends], Kasrkin, High Marshal Helbrecht, Traitor Enforcer, Lord of Poxes, Magus, Brôkhyr Iron-master, Grimnyr, Hexmark Destroyer, Helbrute and Screamers (Thousand Sons), Tervigon, Chaos Terminators (World Eaters), Pink Horrors (Chaos Daemons). Cause: BSData. Medium. Recommended: 21.30.
- **More units with B-07: a rule print does not give**: Parasite of Mortrex, Crisis Battlesuits [Legends], Chaos Spawn (Flesh Change). Low. Recommended: 21.30.
- **Invulnerable save shown without its condition**: Proteus Kill Team [Legends], Wazbom Blastajet. Medium. Recommended: 21.30.
- **A printed statline for models added during play is not on the unit**: Pink Horrors (the Blue and Brimstone Horrors they turn into). Low. Recommended: 21.30.
- **A designer's note that adds a ruling is not shown**: Hellblaster Squad. Low. Recommended: 21.30.

### Unsettled: no third source decides

- **Unsettled: a rule differs from print and the 11th edition matches neither**: Terminator Squad, Ravenwing Dark Talon, Attack Bike Squad [Legends], Librarian with Jump Pack [Legends], Harpy. Low. Recommended: follow print, in 21.30.
- **Unsettled: a once-per-turn limit is per model in one text and per army in the other**: Land Speeder Vengeance, Invictor Tactical Warsuit. Low. Recommended: follow print, in 21.30.
- **Unsettled: a unit offered to a faction print does not give it to**: Sorcerer on Disc of Tzeentch [Legends], in Thousand Sons. Low. Recommended: 21.40.

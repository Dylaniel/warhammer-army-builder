# Batch 18 — where 10th edition differs from print

> Faults checked against print, moved here from the parking lot on 2026-12-22 because a verified fault never stays there. 21.70 is done (2026-12-24, in the archive); the rest, except 21.50, runs after Batch 17 and before Batch 8; 21.50 after Batch 8 (owner, 2026-12-22). New ones wait in [`known-issues.md`](known-issues.md) until the end of the batch that found them; the 21 that 21.70 found are in the tasks below since 2026-12-24. "Print" means Wahapedia's 10th edition pages or export, and BSData where an entry says so; no GW document was read.
> **When a task starts,** move its whole section (the task, its subtasks and the points below them) into `tasks.md`, under a batch header and footer; `of-git.mjs archive` reads tasks from there.

Before planning a task, check each of its items against the current code: later tasks may have fixed or changed some. The parser setup is in `parking-lot.md`, "Setup for any 10th parser work". For every task: compare old and new data over all 34 files, explain every change, and check that saved armies load with nothing lost. A task with many items may be split into subtasks (21.01, 21.02).

**Grouped after the audit** (owner, 2026-12-23): each finding of 21.60 is in exactly one task below, by its id in [`21.60-audit-log.md`](21.60-audit-log.md), which has the full unit lists and causes; the values are in the data repo, `docs/21.60-print-audit.md`. Order: 21.00, 21.20, 21.10, 21.80, 21.30, 21.40, 21.90. 21.50 waits for 11.42, which builds the enhancement picker. "Sources disagree" in the log is not a list of faults: leave those as they are unless a third source turns up.

**Every task after 21.70 also** runs the print check in the data repo, `node .claude/skills/data-checks/scripts/print-check.mjs --task <id>`, shows that its differences are gone and nothing new appeared, then takes them off the lists with `--prune`. How to read it, and what it can't see: `data-checks/SKILL.md` there.

**Cut on purpose (owner, 2026-12-23):** making the parser report everything it skips. 10th edition's source is final, so there is no new input to guard against, and the comparison with print shows more. The parser stays only to apply our own fixes: teach it where a fault repeats over many units, use `stat-corrections.json` for single slips, and retire it when 10th edition is done.

## Code this batch makes obsolete (read before starting)

From the dead-code scan of 2026-12-23 and the owner's decisions of that day. "Obsolete" here means *after* the step named; nothing in this list is removed earlier, and each removal is a code change with its own review.

| Code | State now | When it can go |
|---|---|---|
| Old weapon-picking code: `unitWargear.ts`, `unitWarnings.ts`, `getWargearWarnings` with its helper `chooseLabel` (`wargearSelection.ts`), `getModelGroupCounterState` (`unitUtils.ts`), all in `src/utils/` | No screen has called it since 8.04. **Keep it during this batch**: `typeFindings.parity.test.ts`, `typeWargear.property.test.ts`, `typeWargear.test.ts` and `typeWarnings.test.ts` check the current code against it, over every real unit | After the last task here that changes limits or options (21.10, 21.20). Then bring the owner the choice: keep the comparison, or remove it with the old code and its own tests (`unitWargear.test.ts`, `unitWarnings.test.ts`, parts of `wargearSelection.test.ts`) |
| The 10th edition parser: `scripts/parse-bsdata.ts`, `scripts/bsdata/`, `scripts/fetch-data.js`, the `data-audit` skill's `repro-check` and `known-validate-errors.json`, and what `scripts/agent-guard/` and `package.json` say about them | In use: this batch's fixes go through it. The 11th edition parser (`scripts/ed11/`) imports none of it | When 10th edition is finished: after this batch **and** 21.50, which may still need data from it. The finished files in the data repo stay |
| `docs/21.60-scripts/` (data repo) | What 21.70 left for tracing the causes of findings; the comparisons moved to the print check | At the end of this batch |
| `10th/factions/` and `10th/factions-v2/` (data repo) | Old formats, kept as history; the app reads only `factions-v3/` | With the parser |

**If a comparison test fails during 21.10 or 21.20,** find out which side is right first. If the task changed the rule on purpose, change the old code to match, or limit the comparison to what still applies, and say so in the report. Never loosen the test just to make it pass.

**Not dead, although a scan says so:** `CategoriesMatchArmy` and `CategoriesMatchStoredArmy` (`armyDefinitions.ts`) are compile-time checks. `getPointsTextError` (`armyForm.ts`) and `collectModelEntries` (`scripts/bsdata/modelEntries.ts`) are one-line shortcuts through which tests reach live code. `StoredArmiesEnvelope` (`storedArmy.ts`) describes the saved format for tests.

**At the end of the batch:** repeat the search for unused code, because its own changes may leave some behind, and put this table's open rows to the owner in the closing summary.

## 21.00 Prices, unit sizes and statlines

- [ ] **21.00 Prices, unit sizes and statlines** *(High tier: points maths and parser; review + data QA)*. Done when: Every price, legal size and statline matches print.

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

## 21.10 Wargear limits

- [ ] **21.10 Wargear limits** *(High tier: parser and engine; review, then QA)*. Done when: A list print forbids can't be built, and every list print allows can.

- **57 units can go over a printed limit with no warning** *(D-05, high; full list in the log, and the items below are part of it)*: BSData has the limit in a form the parser doesn't carry, or as a plain maximum on a shared group. Thunderwolf Cavalry is BSData's own gap.
- **Illegal 10th lists the app accepts** *(same lookup, simulated with the app's engine)*: Troupe 12 fusion pistols; Necron Overlord's orb with the tachyon arrow; two heavy venom cannons on a Hive Tyrant; Kasrkin 7 special weapons (print 4) and Death Korps 4 at 10 models (print 2), whose shared maximum is a plain number the 6.9c count misses; Chosen, Khorne Berzerkers and Chaos Terminators over their special weapon limits. Army-level conditions hardly matter in normal play.
- **One weapon taken twice on one model** *(`taskImplDesign/8.10-leader-wargear-rules.md` Q5, answered by the lookup)*: add a per-model cap for the capped items only, because print allows some doubles (Havoc Champion's power fists). A Hive Tyrant can't take one of each cannon either, which a plain maximum doesn't catch. Parser and engine.
- **Knight Destrier can take two of the same melee weapon** *(from 18.00)*: print allows one bellatus reaper chainsword and one thundershock spear; BSData's limit has scope "model", which the data doesn't express (4 other options have the same).
- **Sword Brethren's Thunder Hammer has no limit** *(from 16.00 QA, 2026-12-22; there before)*: every model can take one, where BSData allows none below 5 models, one from 5 and two from 10. The data has the two increases but no base limit; perhaps `unitMaxOf` (`scripts/bsdata/wargear.ts`) drops a base of 0. The only option with this shape.
- **Limits 6.9c leaves out** *(2026-12-16)*: counted in the parser's report: army-level conditions (80 modifiers, 177 units; these hardly matter in normal play), limits on loadout entries (58, 31 units) and unit-size pools (17, 18 units), which matter most, and identity checks (8, 18 units), which also cover current Crisis teams' drones. Details: `tasks/taskImplDesign/6.9c-wargear-limit-modifiers.md` §6 and §9.
- **Unit-size wrapper-pool runtime bounds (`scripts/bsdata/limits.ts`)** (the print check doesn't look for too few models of a kind, so try that side by hand) *(from 9.42 QA, pre-existing scope documented in `scripts/README.md`)*: modifiers/bounds on wrapper `selectionEntryGroup` pools are not emitted as runtime `limitModifiers`, so clicks can push `Jakhals` `Dishonoured` up to 4 (both variants carry `maxQuantity: 2`) and `Crusader Squad` `Neophyte`/`Initiate` to `10`/`0`.
- **Stacked limit modifiers in `getPotentialBounds`** *(from 8.03, 2026-12-17)*: two "+1 max" modifiers on one group take the larger, not the sum, so a group's potential maximum can be lower than its effective one (Sword Brethren: a second pair of twin lightning claws at 10 models is legal by the effective bounds, but load clamps it). `moveModel` refuses such moves; `applyModelGroupDelta` and `normalizeModelGroupComposition` still have the gap. Logic fix with tests, review then QA.

**From the print check** *(21.70, 2026-12-23; there before; placed here by the owner 2026-12-24)*. The title in bold is in the note of the check's entries, which hold every unit and value:
- **More than print allows, with no warning**: three causes. (1) A shared minimum or maximum on a group of models isn't carried: Sicarian Infiltrators, Sicarian Ruststalkers, Inquisitorial Agents (Gun Servitors), Fortis Kill Team (both versions), Indomitor Kill Team, Bike Squad [Legends], Corsair Reaver and Skyreaver Bands [Legends]. The same cause as the "wrapper-pool" point of 21.10. (2) A limit BSData keeps on a category isn't carried: Deathwatch Veterans (several Watch Sergeants), Indomitor Kill Team [Legends]. (3) Print's two squad compositions are merged, so a large squad can have one leader or one wolf too few: Cadian Shock Troops, Catachan Jungle Fighters, Death Korps of Krieg, Wolf Scouts. Also single weapons: Cadian Recon Squad (meltagun with plasma gun), Devastator Squad's sergeant (two of the same), Legionaries' champion (two plasma pistols), Wolf Guard Pack Leader [Legends] (two pairs of claws), Broadside Battlesuits (seeker missile, support system and twin plasma rifle together; the check can't list this one). High priority.
- **Fewer models of a kind than print requires, with no warning**: Corsair Cloud Dancer Band [Legends], Shadow Spectres [Legends]: the leader can take the place of a model print requires. Same cause as (1) above. Low priority.
- **Unsettled: a kill team may be built with fewer Veterans than print requires**: Proteus Kill Team [Legends]; the same with the plain models of Fortis and Indomitor Kill Team [Legends], which the check can't list. BSData and print count differently. Low priority. Settle first which count is right.

## 21.20 Missing options and wrong starting gear

- [ ] **21.20 Missing options and wrong starting gear** *(High tier: parser, data shape and screens; review, then QA)*. Done when: Each unit named starts with print's gear and offers print's options.

The audit made this the largest task, so it runs as four subtasks, each with its own review and QA:
- [ ] **21.21 Weapons the parser doesn't reach** *(parser)*: special weapons missing from a whole kind of model, such as Cadian Shock Troops *(D-01, high)*, and extras that stand on their own *(D-03, high)*. The cause of D-01 is also that of 20.10 in Batch 17: fix it once, in whichever comes first.
- [ ] **21.22 Gear that belongs to the unit** *(parser, data shape, screens)*: instruments, icons and the like, about 70 units *(D-02)*. The god choice of Furies and "Instruments and icons" below belong here.
- [ ] **21.23 Choices inside a bundle** *(parser, data shape, screens)*: *(D-04, high)*, first item below.
- [ ] **21.24 Buttons and starting gear** *(app and starting loadouts)*: six units with models or gear no click can reach *(C-01, high)*; a fixed weapon left out of the gear list *(C-02)*; new units that start with a warning *(C-05)*; choices that can't be given back *(C-06)*; six units that start with another weapon than print *(D-06)*. The other items below belong here.

- **Choices inside an option bundle aren't offered** *(`taskImplDesign/8.10-leader-wargear-rules.md` Q4, answered by the lookup)*: print allows the pistol and melee choices inside a Captain's bundles, and the same for Lieutenant, Watch Sergeant, Chaos champions and some Dreadnoughts (19 rows). Exception: a Chosen Champion with a power fist keeps the boltgun. Needs a data shape and screen change.
- **Instruments and icons are offered nowhere** *(from 18.00; there before)*: "Instrument of Chaos" and "Daemonic Icon" hang on the unit in BSData, not on a model, and the parser reads wargear per model. Affects the eight Daemon squads that may take them in Chaos Daemons, and the same squads in the Chaos factions that list them. Check other factions for unit-level options at the same time.
- **Starting weapons 16.10 couldn't fill** *(2026-12-22; print names them)*: the three Wolf Guard Pack Leaders [Legends] start with nothing, because their groups allow zero and a default there can't be given up (see the `[0..1]` item below); the T'au "Support Systems (1-4)" groups (both Commanders, Crisis Battlesuits [Legends]) stay empty, because a default would double the weapon in armies already saved. Both need a small data flag and a screen change.
- **An optional model's pre-set weapon can't be picked or given back** *(from 19.20 QA, 2026-12-22; there before)*: where a loadout model that may be absent has a weapon choice with a default, the default's buttons are off. On Dominion Squad the artificer-crafted storm bolter only appears after adding and removing a meltagun, and then stays for good; print lets the player pick it, or none. 30 units have this shape (Terminator Squad, Troupe, Seraphim Squad and others); only Dominion Squad and Hand of the Archon were tried, so check each. A choice without a default works. App engine: `typeItems.ts` and `typeWargear.ts` class it as `default`. 19.20 works around it for Hand of the Archon alone; remove that entry with the fix.
- **`[0..1]` defaulted choice-group unselect snaps back to default** *(from 9.43 QA, pre-existing `src/utils/wargearSelection.ts:78-106`)*: `derivedDefaults` re-derives `group.defaultOptionIds` whenever no non-default pick is stored, so unchecking a swapped pick in a `[0..1]` defaulted group (such as `Chaos Rhino` `Pintle weapon` across CSM/EC/TS/DG/WE) reverts to the default rather than `0` selected.
- **Crisis suits can't trade weapons in a block of two or more** *(from 16.10 QA, 2026-12-22; there before)*: Starscythe and Fireknife Shas'ui have both starting weapons' buttons off, though print allows two of one weapon and the Shas'vre can do it. `changeWargear` allows the trade; `typeWargear.ts` offers nothing for two items that are both defaults. Their drones: the app offers missile and guardian drones that the printed option list lacks.
- **`Grot Tanks [Legends]` dual-weapon variant selection** *(from 9.41 QA, pre-existing 8.04 type-layer behavior)*: starting from a fresh squad, single-weapon `+` clicks route tanks into single-weapon variants rather than `grot-tank-w-additional-weapon` (2 weapons per tank), though imported/saved squads with `grot-tank-w-additional-weapon: 2` persist and scale cleanly.
- **Two identical starting weapons show as one** *(from 16.10)*: Gladiator Valiant's two multi-meltas are fixed gear, and `equippedWargear` has no count. Needs a count in the data and on the screen.
- **Four units carry the wrong gear** *(from the 16.10 print check, 2026-12-22; not traced in the parser)*: the Space Wolves Venerable and Wulfen Dreadnoughts lack their storm bolter, the Wulfen Dreadnought its heavy flamer option too; Death Company Dreadnought carries another datasheet's (Brutalis) weapons, and its melee pick stays empty for that reason; Command Squad [Legends] Company Veterans start with twin lightning claws; Wolf Guard Pack Leader with Jump Pack [Legends] has an extra close combat weapon.
- **More named models in one block** *(same check; outside the 13 types 16.20 covers)*: Brôkhyr Iron-master's three E-COGs each have their own fixed gear in print, so by 16.20's rule they would split too (`MODEL_TYPE_OVERRIDES` can do it). Imperial Navy Breachers would split in part, which the table can't express today.
- **Furies [Legends] has no god to choose** *(from 18.00; checked 2026-12-22)*: print makes the player pick one of the four gods' keywords ("Daemonic Allegiance"), and BSData has the choice as a required group "Allegiance" on the unit. The parser reads choices per model, so it is lost, like the instruments and icons above. The pick is a keyword, not gear.
- **"Warlord" is listed as gear** on 12 leaders who must be the Warlord *(from 18.00; there before except Be'lakor)*: Abaddon, Guilliman, Angron, Magnus and others.

**From the print check** *(21.70, 2026-12-23; there before; placed here by the owner 2026-12-24)*. The title in bold is in the note of the check's entries, which hold every unit and value:
- **A printed option that cannot be taken** → 21.21: an extra or exchanged weapon isn't offered, or not to the leader: Deathshroud Terminators' champion, Chaos Rhino (three factions) and Grey Knights Rhino (second gun), Veteran Bike Squad [Legends], Decimator [Legends], Reiver Squad, Relic Terminator Squad [Legends], Wolf Scouts [Legends], Wolf Guard Battle Leader on Thunderwolf [Legends], Nobz' Boss Nob (loses the close combat weapon). Medium priority. The Inquisitor's psychic weapon, a choice inside a bundle: 21.23.
- **A weapon is in the name of a kind of model, not in its gear** → 21.21: Corsair Reaver Band [Legends] and Corsair Skyreaver Band [Legends] (spar-glaive; the Skyreavers also shardcarbine and shuriken catapult), both factions. The app takes the weapon from the model's name, so it can be picked and counted, but it is written in lower case, one of them as "sparglaive". Cause: BSData lists the weapon on the model without a minimum, and the parser skips such an entry (`addMandatoryWeapons` in `scripts/bsdata/wargear.ts` needs one; `addUnconstrainedWeaponLinks` takes only links). Low priority.
- **Deathwatch Veterans have no Watch Sergeant at the start** → 21.24: a new squad has none and shows no warning; print always has one. BSData gives no minimum. Medium priority.
- **T'au drones offered that print's option list does not have** → 21.24: Missile, Guardian or Shield Drones on Breacher, Strike and Pathfinder Teams, Cadre Fireblade, Ethereal, Stealth Battlesuits, Broadside Battlesuits, three Commanders; XV9 Hazard Battlesuits [Legends] have the drone's weapon. Cause: BSData's shared drone list. More units with the drone point of 21.24. Medium priority.
- **A click that replaces two weapons** (C-04, decision 5 below) → 21.24: worse than the audit says. Its text has the player clear the other weapon by hand, but "-" can't: its group needs at least one (pressed by script on Decimator, Chaos Lord with Jump Pack and Venerable Dreadnought, 2026-12-24). So 19 printed choices can't be had without a warning. The print check lists them under 21.24 once 23.20 is merged. Medium priority.
- **Starting gear that differs from print** → 21.24: a model lacks a weapon print gives it, or starts with another: Seraphim, Scout Bike Squad [Legends], Proteus Kill Team [Legends], Sisters Novitiate Squad, Agathae Dolan, Crusader Squad [Legends], Wasp Assault Walker [Legends], Vindicator Laser Destroyer [Legends], Havocs, Troupe Master, Death Guard Helbrute, Deathwing Strikemaster [Legends], Hemlock Wraithfighter, Hornet [Legends]. The Ethereal's hover drone is there on purpose (`DATA-NOTES.md`): decide in the task whether to keep it. Medium priority.

## 21.80 Weapon numbers and keywords

- [ ] **21.80 Weapon numbers and keywords** *(High tier: parser, data shape and corrections; review + data QA)*. Done when: Every weapon a printed datasheet lists is on the unit with print's numbers and keywords.

- **A weapon's fixed change is not applied** *(A-03)*: 39 units, 54 entries, mostly the skill of Captains, Sorcerers and Tech-Priests with a shared weapon. The parser reads no modifiers on weapons. Techmarine on Bike [Legends] is the one case where BSData's change is wrong.
- **Numbers and keywords BSData has wrong** *(A-04)*: 121 entries, one row each in `stat-corrections.json`. That file corrects numbers only, so keywords need it extended; close its small gaps in `parking-lot.md` at the same time.
- **Keywords spelled so that nothing recognises them** *(A-05, low)*: 15 entries, corrected in one place.
- **One dice value in lower case** *(from 22.00's QA; owner-approved for this task 2026-12-23)*: the superfrag profile of Hammerfall Bunker's missile launcher.
- **The Deathstrike missile is listed as a melee weapon** *(A-09)*: a range that isn't a plain number becomes "Melee". Make the parser stop on a value it can't read, here and for the Zzap gun.
- **Weapons print has and the unit lacks, and the reverse** *(A-10, A-11)*, **and weapons under another name** *(D-08, low)*: BSData's gaps; decide per unit whether a correction is worth it.
- **Two versions of one weapon show as one** *(from 19.00, 2026-12-22; there before)*: where two profiles of the same kind share a name but not their numbers, the weapon table has only the first (46 units, most of them [Crucible] characters or Legends). Seen on Centurion Devastators (grav-cannon), the T'au Commanders (missile pod: suit and drone), Bike Squad [Legends], Deathwatch Terminator Squad [Legends]. Parser (`collectWeapons`).
- **The Zzap gun shows Strength 0** *(from 19.30, 2026-12-22; there before; owner-approved for this task 2026-12-23)*: Battlewagon, Big Gunz [Legends] and Deff Rolla Battle Fortress [Legends] (Orks). Print gives a dice roll. The unit shape (`src/data/unit.schema.json`, `src/types/army.ts`) holds only a whole number for Strength, so the parser writes 0. Let it hold dice, as Attacks and Damage do, and make the parser stop on a characteristic it can't read.
- **The Tesseract Vault has no C'tan powers** *(from 19.10 QA, 2026-12-22; there before)*: BSData gives these weapons a profile type of their own (`C'tan Powers`), which `collectWeapons` doesn't read.

**From the print check** *(21.70, 2026-12-23; there before; placed here by the owner 2026-12-24)*. The title in bold is in the note of the check's entries, which hold every unit and value:
- **Weapon numbers and keywords that print and nearly every other copy of the weapon have otherwise**: one weapon each on Corsair Skyreaver Band [Legends], Crusader Squad [Legends], Death Company Captain (both), Fellblade [Legends], Kratos [Legends], Techmarine on Bike [Legends] and Plague Marines (Chaos Space Marines); a misspelt keyword on Valkyrie Sky Talon [Legends] and Ancient in Terminator Armor. Cause: BSData. Low priority.
- **Weapons and gear under a name that is not print's**: Daemonifuge, Fortis Kill Team, Proteus Kill Team [Legends], Goliath Truck, Knight Preceptor, Chronomancer, Kommandos, Krootox Rampagers, Chaos Thunderhawk [Legends]. On the last one and Proteus a number differs too. More units with D-08. Cause: BSData; some have the 11th edition's name. Low priority.
- **A melee weapon's skill is shown as ballistic skill**: the plague probe of Greater Blight Drone [Legends] (Chaos Space Marines, Death Guard). The number is right, the label isn't. Cause: BSData lists it among the ranged weapons. Low priority.

## 21.30 Rules and datasheet parts not shown

- [ ] **21.30 Rules and datasheet parts not shown** *(High tier: parser and screens; review, then QA)*. Done when: Each unit shows every rule and value its datasheet prints.

- **The "Damaged" rule is missing** *(B-02)*, **and an invulnerable save** on Nightwing [Legends], Wulfen with Storm Shields and Cerastus Knight Acheron *(A-08)*: not in BSData, or not where the app looks. The text needs a place in the private repo, as `stat-corrections.json` is for numbers.
- **What a weapon's special rule does is shown nowhere** *(B-03)*: 19.10 took these texts out of the abilities; they belong with the weapon.
- **Texts that say something else than print** *(B-06)*, **rules print doesn't give** *(B-07, low)* **and other names** *(B-08, low)*.
- The items below are B-01 (lost numbers), B-04 (whole rules missing) and B-05 (missing boxes) in the log, which has the current lists.
- **About 55 units still lack a rule print gives them** *(from 19.10's print check, 2026-12-22; there before)*: BSData doesn't attach it. The Pact rules on the Daemons that Death Guard, Emperor's Children, Thousand Sons and World Eaters borrow (22 or so; the text is nowhere in BSData), a faction rule on about ten others, and a core rule on a dozen Legends units (Deep Strike, Hover). List in the data repo's `docs/19.10-print-check.md`. Needs a small table of additions, with the texts in the private repo.
- **Rules lose their value** *(from 19.10, 2026-12-22; there before)*: "Deadly Demise", "Scouts" and "Feel No Pain" are listed without the number print gives. BSData adds it with a modifier on the name (about 830), which the parser doesn't read.
- **Space Marines units list both Oath of Moment and Templar Vows** *(from 19.10; there before)*: a base unit keeps what any chapter could show, and the app doesn't narrow it to the army's chapter. Black Templars should see only the Vows, everyone else only the Oath.
- **Canis Rex's pilot is shown nowhere** *(from 18.00 review)*: Sir Hekhtur's statline and weapons apply once the Knight is destroyed. He is left out as a model (`EXCLUDED_MODEL_ENTRIES`), or he would count as a second one. The comment there says he has his own datasheet: true in print, not in the app.
- **Transport capacity and officers' Orders are shown nowhere** *(same)*: print has a box for each; BSData has them as profile types `Transport` (148 units) and `Orders` (28). The parser's run report counts them.

**From the print check** *(21.70, 2026-12-23; there before; placed here by the owner 2026-12-24)*. The title in bold is in the note of the check's entries, which hold every unit and value:
- **More units with B-06: the rule differs from print and the 11th edition has print's**: Ynnari Succubus, Inquisitor Eisenhorn [Legends], Inquisitorial Agents, Spectrus Kill Team [Legends], Kasrkin, High Marshal Helbrecht, Traitor Enforcer, Lord of Poxes, Magus, Brôkhyr Iron-master, Grimnyr, Hexmark Destroyer, Helbrute and Screamers (Thousand Sons), Tervigon, Chaos Terminators (World Eaters), Pink Horrors (Chaos Daemons). Cause: BSData. Medium priority.
- **More units with B-07: a rule print does not give**: Parasite of Mortrex, Crisis Battlesuits [Legends], Chaos Spawn (Flesh Change). Low priority.
- **Invulnerable save shown without its condition**: Proteus Kill Team [Legends], Wazbom Blastajet. Medium priority.
- **A printed statline for models added during play is not on the unit**: Pink Horrors (the Blue and Brimstone Horrors they turn into). Low priority.
- **A designer's note that adds a ruling is not shown**: Hellblaster Squad. Low priority.
- **Unsettled: a rule differs from print and the 11th edition matches neither**: Terminator Squad, Ravenwing Dark Talon, Attack Bike Squad [Legends], Librarian with Jump Pack [Legends], Harpy. Low priority. Follow print.
- **Unsettled: a once-per-turn limit is per model in one text and per army in the other**: Land Speeder Vengeance, Invictor Tactical Warsuit. Low priority. Follow print.

## 21.40 Missing units: Titans and Unaligned Forces

- [ ] **21.40 Missing units: Titans and Unaligned Forces** *(Standard tier: parser; review + data QA)*. Done when: The four Titans and the Legends fortifications and creatures are in the factions that may take them.

- **The audit's list is A-13:** what print has and no file of ours holds.
- **Titans and Unaligned Forces are in no 10th file** *(2026-12-22)*: four Titan names from `Library - Titans`, and 23 entries of `Unaligned Forces` (mostly Legends fortifications). Many factions import both. 18.00 left them out: it gave Chaos Daemons and both Knights factions their own units only.

**From the print check** *(21.70, 2026-12-23; there before; placed here by the owner 2026-12-24)*. The title in bold is in the note of the check's entries, which hold every unit and value:
- **Unsettled: a unit offered to a faction print does not give it to**: Sorcerer on Disc of Tzeentch [Legends], in Thousand Sons. Low priority.

## 21.50 10th edition enhancements

- [ ] **21.50 10th edition enhancements** *(High tier: storage, points maths and screens; review, then QA)*. Done when: A character can take an enhancement of the army's detachment, with its price and text, within the printed limits.

- **10th edition enhancements can't be picked or read** *(from 19.10, 2026-12-22)*: units carry each enhancement's name and price in `options`, but no screen offers them. Their text was only in the overlong ability lists 19.10 cleaned up, so whatever offers them (11.42 adds a picker for 11th) must have the parser read it again.

## 21.90 Limits that hold

- [ ] **21.90 Limits that hold** *(High tier: army screen and wargear engine; review, then QA)*. From the owner's ruling of 2026-12-24 (Decisions in `tasks.md`): what the rules forbid can't be added or chosen. Done when: no click can make a list the rules forbid, except by points.

- **Copies of a unit:** a copy over the limit is refused when added or duplicated, with the reason, where the points ceiling shows its message. Today `armyCompositionWarnings.ts` only warns. Look the limits up first: 3 per datasheet, 6 for Battleline and Dedicated Transports, and whether an Epic Hero may be taken only once, which the app doesn't check at all.
- **A click that lowers a limit** (a smaller squad, another choice) leaves an ordinary unit's picks over it, with a warning. Take them off and name them, as 20.20 does for [Crucible] characters.
- A saved or imported army that breaks a limit still loads whole, with the warning, and can't be made worse. Reuse what 20.30 builds for its two army limits.

## Questions of the audit, answered

Settled on 2026-12-24 by the owner's ruling that rules are always followed. None needs the owner any more.

1. **Helper datasheets** (A-12: Ripper Swarms, Mucolid Spores, Spore Mines from another unit; only for models that appear in play): not offered in the unit list; a saved army that holds one still loads. → 21.00
2. **Three older Ultramarines characters** (A-14: Captain Sicarius, Lieutenant Titus, Marneus Calgar) print no longer has: look up whether they may still be used, and follow that. → 21.40
3. **Mark of Chaos and other paid extras that belong to detachments:** offered only with their detachment, together with the enhancements. → 21.50
4. **"Up to two of the following"** on Wraithlord and Wraithknights, whether the two may be the same: look it up and follow it. → 21.10
5. **A click that replaces two weapons** (C-04, 50 units) clears both. → 21.24

C-03 (an item on Transcendent C'tan that can never be used) is no fault and needs no task. [Crucible] characters were not compared with their book: that is Batch 17's job.

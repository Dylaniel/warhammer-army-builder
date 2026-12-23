# Batch 18 — where 10th edition differs from print

> Faults checked against print, moved here from the parking lot on 2026-12-22 because a verified fault never stays there. 21.60 runs first of all, ahead of Batches 19 and 17 (owner, 2026-12-23); 21.00 to 21.40 run after Batch 17, before Batch 8; 21.50 after Batch 8 (owner, 2026-12-22). New ones wait in [`known-issues.md`](known-issues.md) until the end of the batch that found them. "Print" means Wahapedia's 10th edition pages or export, and BSData where an entry says so; no GW document was read.

Before planning a task, check each of its items against the current code: later tasks may have fixed or changed some. The parser setup is in `parking-lot.md`, "Setup for any 10th parser work". For every task: compare old and new data over all 34 files, explain every change, and check that saved armies load with nothing lost. A task with many items may be split into subtasks (21.01, 21.02).

**21.60 runs first.** The groups below are provisional: after the audit the owner and the orchestrator decide together how its findings and these items are grouped into tasks. 21.50 waits for 11.42, which builds the enhancement picker.

## 21.60 Full audit against print (first)

- [ ] **21.60 Full audit against print** *(run and merged 2026-12-23, log in `21.60-audit-log.md`; [Crucible] not compared; open until the findings are grouped)* *(report only; one Opus sub-agent at high effort, approved by the owner on 2026-12-22 for this task alone)*. Done when: every 10th edition unit has been compared with print on every point below, and every difference is in the log.

**Why:** the parser skips what it doesn't recognise, and until 2026-12-22 the checks compared the data with itself or with BSData, never with print. Faults have therefore turned up one topic at a time.

**Output, two files:**
- `tasks/21.60-audit-log.md`, in this public repo: every finding with an id, the units and files, what is wrong in words, the likely cause (parser, app, data shape, BSData, left out on purpose), severity for a player, and how it was found. **No stats, prices or rules text.**
- `docs/21.60-print-audit.md` in the private data repo: the values behind each id, app against print.

**What to compare,** by script over all units, never a sample:
1. **Data against print:** which units exist, statlines, invulnerable saves, weapons with every number and keyword, unit sizes, prices, starting gear, options and their limits, abilities and rules with their values, transport, leaders, and factions that may take the unit. The options in print are sentences: parse what can be parsed, read the rest, and list what was not compared.
2. **Data against BSData:** everything in the source that the parser drops without reporting it, by kind and count. The parser's report should name each kind afterwards.
3. **The app against the data:** run every option of every unit through the app's own functions (`src/utils/typeWargear.ts`, `wargearSelection.ts`, `unitUtils.ts`). Can each be picked from a fresh unit and given back? Do price, model count and limits hold? 19.20's blaster fault was of this kind: the data was right and the buttons were not.
4. **[Crucible] characters** against their own book, for whatever Batch 17 has not already checked.

**Rules for the audit:** change no code or data. Include the items below and Batch 17's under their existing task ids, marked as known, so the log is complete. Group findings that share one cause, with the full list of units. Say plainly what was not checked. Keep the scripts in the private data repo's `data-checks` skill if they are fit to stay as a permanent print check, and propose that as a finding.

**Print source:** Wahapedia's 10th edition data export, saved in the private data repo under `10th/print-sources/wahapedia/` (on its `main`; the `README.md` there says what it lacks). Anything further to download needs the owner's yes. The orchestrator checks the log before it is used: a sample of findings against print, and a sample of units reported as clean.

### Running 21.60

The owner wants it done overnight (2026-12-23) and may be asleep, so nothing may wait for an answer. The weekly usage limit was at 89% when this was written: **expect to be cut off, and lose nothing when it happens.**

- **Folders:** reuse `openforge-wt2` (app) and `warhammerEditionData-wt10` (data), already linked to each other. Put both on a new branch `task-21.60-audit` from their up-to-date `main`. No new worktrees, no copies of `raw-data`, no deletes.
- **One sub-agent:** `general-purpose`, model `opus`, effort `high`. The orchestrator itself stays light: it doesn't repeat the audit.
- **Order, most useful first:** (a) weapons, statlines, saves, prices and sizes against print; (b) abilities, rules and their values, transport, leaders; (c) the app's buttons, point 3 above; (d) starting gear, options and limits; (e) what the parser drops, point 2; (f) [Crucible], only if usage is left.
- **After each part:** write its findings in both files, update the "Progress" table at the top of the log (part, done or not, units compared, not compared, script used), and commit in both repos. The scripts are committed too, so a later session carries on at the first part not done.
- **Starting points:** `docs/21.60-starters/` in the data repo has this batch's comparison scripts (matching names between the data and the export is the slow part, and they do much of it). The older print checks in `docs/*print-check.md` list differences already judged right.
- **Judging a difference:** Wahapedia is a transcription. Where BSData and it disagree and no third source settles it, log it as "sources disagree", not as a fault.
- **Nothing that needs a yes:** no downloads, no questions, no messages, no scheduled restarts. Write open questions in the log.
- **At the end:** the orchestrator checks ten findings from different parts against print and five units reported as clean, runs `check-no-game-data.mjs --all` and reads the public log for stats, prices and rules text, merges both branches (docs and check scripts only; no parser or app change), and updates Start here. Grouping the findings into tasks waits for the owner. If cut off, the next session starts at "Session start" step 2 and the Progress table.

## 21.00 Prices and unit sizes

- [ ] **21.00 Prices and unit sizes** *(High tier: points maths and parser; review + data QA)*. Done when: Every price and legal size matches print.

- **Three optional extra models are never charged for their own cost** *(from 16.00, 2026-12-22)*: Outrider Squad's ATV, Bike Squad [Legends]' Attack Bike and Shadow Spectres [Legends]' Exarch. A model entry's own cost is ignored when the datasheet has one, and the squad's step is read as the size of the whole unit, so sizes with the extra model are priced wrongly. Crusader Squad [Legends]' price depends on two model counts with too many combinations to list, so it keeps its old steps.
- **Smallest size above the printed minimum** *(from 16.00, 2026-12-22)*: where one price covers a range of sizes the only tier is the largest, and the app takes it as the minimum: Deathwatch Spectrus Kill Team, Victrix Honour Guard, the Sanctifiers above.
- **Sanctifiers are built two models too large** *(from the 16.20 print check, 2026-12-22)*: the one size in `adepta-sororitas.json` and `agents-of-the-imperium.json` counts both optional loadout models on top of the four Sanctifiers, where print has them among the four. The plasma gun Missionary's extra weapon isn't offered either. Not traced into BSData.
- **Units over their own group limits** *(from 16.00 QA, 2026-12-22; there before)*: a fresh Sanctifiers squad is over a limit when added (4 hand flamers, limit 2; see above), and Wolf Scouts [Legends] and Proteus Kill Team [Legends] can pass a group limit through the header buttons. Hand-edited storage only: load clamps each model group but not the unit's total.
- **Allied prices** *(from 16.00)*: 15 Agents of the Imperium units have another price when another faction takes them as allies. The app doesn't model allies' prices.

## 21.10 Wargear limits

- [ ] **21.10 Wargear limits** *(High tier: parser and engine; review, then QA)*. Done when: A list print forbids shows its warning, and every list print allows can be built.

- **Illegal 10th lists the app accepts** *(same lookup, simulated with the app's engine)*: Troupe 12 fusion pistols; Necron Overlord's orb with the tachyon arrow; two heavy venom cannons on a Hive Tyrant; Kasrkin 7 special weapons (print 4) and Death Korps 4 at 10 models (print 2), whose shared maximum is a plain number the 6.9c count misses; Chosen, Khorne Berzerkers and Chaos Terminators over their special weapon limits. Army-level conditions hardly matter in normal play.
- **One weapon taken twice on one model** *(8.10 design Q5, answered by the lookup)*: add a per-model cap for the capped items only, because print allows some doubles (Havoc Champion's power fists). A Hive Tyrant can't take one of each cannon either, which a plain maximum doesn't catch. Parser and engine.
- **Knight Destrier can take two of the same melee weapon** *(from 18.00)*: print allows one bellatus reaper chainsword and one thundershock spear; BSData's limit has scope "model", which the data doesn't express (4 other options have the same).
- **Sword Brethren's Thunder Hammer has no limit** *(from 16.00 QA, 2026-12-22; there before)*: every model can take one, where BSData allows none below 5 models, one from 5 and two from 10. The data has the two increases but no base limit; perhaps `unitMaxOf` (`scripts/bsdata/wargear.ts`) drops a base of 0. The only option with this shape.
- **Limits 6.9c leaves out** *(2026-12-16)*: counted in the parser's report: army-level conditions (80 modifiers, 177 units; these hardly matter in normal play), limits on loadout entries (58, 31 units) and unit-size pools (17, 18 units), which matter most, and identity checks (8, 18 units), which also cover current Crisis teams' drones. Details: `tasks/designs/6.9c-wargear-limit-modifiers.md` §6 and §9.
- **Unit-size wrapper-pool runtime bounds (`scripts/bsdata/limits.ts`)** *(from 9.42 QA, pre-existing scope documented in `scripts/README.md`)*: modifiers/bounds on wrapper `selectionEntryGroup` pools are not emitted as runtime `limitModifiers`, so clicks can push `Jakhals` `Dishonoured` up to 4 (both variants carry `maxQuantity: 2`) and `Crusader Squad` `Neophyte`/`Initiate` to `10`/`0`.
- **Stacked limit modifiers in `getPotentialBounds`** *(from 8.03, 2026-12-17)*: two "+1 max" modifiers on one group take the larger, not the sum, so a group's potential maximum can be lower than its effective one (Sword Brethren: a second pair of twin lightning claws at 10 models is legal by the effective bounds, but load clamps it). `moveModel` refuses such moves; `applyModelGroupDelta` and `normalizeModelGroupComposition` still have the gap. Logic fix with tests, review then QA.

## 21.20 Missing options and wrong starting gear

- [ ] **21.20 Missing options and wrong starting gear** *(High tier: parser, data shape and screens; review, then QA)*. Done when: Each unit named starts with print's gear and offers print's options.

- **Choices inside an option bundle aren't offered** *(8.10 design Q4, answered by the lookup)*: print allows the pistol and melee choices inside a Captain's bundles, and the same for Lieutenant, Watch Sergeant, Chaos champions and some Dreadnoughts (19 rows). Exception: a Chosen Champion with a power fist keeps the boltgun. Needs a data shape and screen change.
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

## 21.30 Rules, weapons and datasheet parts not shown

- [ ] **21.30 Rules, weapons and datasheet parts not shown** *(High tier: parser and screens; review, then QA)*. Done when: Each unit shows every rule, value and weapon profile its datasheet prints.

- **About 55 units still lack a rule print gives them** *(from 19.10's print check, 2026-12-22; there before)*: BSData doesn't attach it. The Pact rules on the Daemons that Death Guard, Emperor's Children, Thousand Sons and World Eaters borrow (22 or so; the text is nowhere in BSData), a faction rule on about ten others, and a core rule on a dozen Legends units (Deep Strike, Hover). List in the data repo's `docs/19.10-print-check.md`. Needs a small table of additions, with the texts in the private repo.
- **Rules lose their value** *(from 19.10, 2026-12-22; there before)*: "Deadly Demise", "Scouts" and "Feel No Pain" are listed without the number print gives. BSData adds it with a modifier on the name (about 830), which the parser doesn't read.
- **Space Marines units list both Oath of Moment and Templar Vows** *(from 19.10; there before)*: a base unit keeps what any chapter could show, and the app doesn't narrow it to the army's chapter. Black Templars should see only the Vows, everyone else only the Oath.
- **Two versions of one weapon show as one** *(from 19.00, 2026-12-22; there before)*: where two profiles of the same kind share a name but not their numbers, the weapon table has only the first (46 units, most of them [Crucible] characters or Legends). Seen on Centurion Devastators (grav-cannon), the T'au Commanders (missile pod: suit and drone), Bike Squad [Legends], Deathwatch Terminator Squad [Legends]. Parser (`collectWeapons`).
- **The Zzap gun shows Strength 0** *(from 19.30, 2026-12-22; there before; owner-approved for this task 2026-12-23)*: Battlewagon, Big Gunz [Legends] and Deff Rolla Battle Fortress [Legends] (Orks). Print gives a dice roll. The unit shape (`src/data/unit.schema.json`, `src/types/army.ts`) holds only a whole number for Strength, so the parser writes 0. Let it hold dice, as Attacks and Damage do, and make the parser stop on a characteristic it can't read.
- **The Tesseract Vault has no C'tan powers** *(from 19.10 QA, 2026-12-22; there before)*: BSData gives these weapons a profile type of their own (`C'tan Powers`), which `collectWeapons` doesn't read.
- **Canis Rex's pilot is shown nowhere** *(from 18.00 review)*: Sir Hekhtur's statline and weapons apply once the Knight is destroyed. He is left out as a model (`EXCLUDED_MODEL_ENTRIES`), or he would count as a second one. The comment there says he has his own datasheet: true in print, not in the app.
- **Transport capacity and officers' Orders are shown nowhere** *(same)*: print has a box for each; BSData has them as profile types `Transport` (148 units) and `Orders` (28). The parser's run report counts them.

## 21.40 Missing units: Titans and Unaligned Forces

- [ ] **21.40 Missing units: Titans and Unaligned Forces** *(Standard tier: parser; review + data QA)*. Done when: The four Titans and the Legends fortifications and creatures are in the factions that may take them.

- **Titans and Unaligned Forces are in no 10th file** *(2026-12-22)*: four Titan names from `Library - Titans`, and 23 entries of `Unaligned Forces` (mostly Legends fortifications). Many factions import both. 18.00 left them out: it gave Chaos Daemons and both Knights factions their own units only.

## 21.50 10th edition enhancements

- [ ] **21.50 10th edition enhancements** *(High tier: storage, points maths and screens; review, then QA)*. Done when: A character can take an enhancement of the army's detachment, with its price and text, within the printed limits.

- **10th edition enhancements can't be picked or read** *(from 19.10, 2026-12-22)*: units carry each enhancement's name and price in `options`, but no screen offers them. Their text was only in the overlong ability lists 19.10 cleaned up, so whatever offers them (11.42 adds a picker for 11th) must have the parser read it again.

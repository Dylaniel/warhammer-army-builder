/**
 * 11th edition quick reference. This repo is public and the rules are copyrighted: every text
 * here is our own short summary with its section number. Never paste rules wording.
 */
import type {
  AbilityEntry,
  AbilityGroup,
  ReferenceEntry,
  ReferenceGuide,
  StratagemEntry,
} from '../../../types/reference';

const cite = (sections: string): string => `Core Rules v1.7 §${sections}`;

const entry = (
  id: string,
  heading: string,
  section: string,
  body: string,
  bullets?: string[]
): ReferenceEntry => ({ id, heading, body, bullets, citation: cite(section) });

const turnSequence: ReferenceEntry[] = [
  entry(
    'battle-round',
    'Battle round:',
    '07.01–07.03, 14.02.01',
    'Start-of-round rules, one turn each (same player first every round), then end-of-round rules, mission scoring last. A turn has the seven parts below. As each phase or turn ends, first check who controls each objective, before other end-of-phase or end-of-turn rules.'
  ),
  entry('start-of-turn', '1. Start of Turn:', '07.02', 'Trigger anything timed for this moment.'),
  entry(
    'command-phase',
    '2. Command Phase:',
    '08.01–08.05, 01.02.01, 01.06, 01.07, 14.02.01',
    'In order:',
    [
      'Start-of-phase rules',
      'Both players gain 1 CP',
      'Battle-shock: roll 2D6 for each of your units, even off the battlefield, that is battle-shocked, or at half-strength or less (a unit that started as one model counts wounds)',
      'A total of at least the lowest Ld number in the unit passes and ends battle-shock',
      'A fail means battle-shocked until it passes in a later Battle-shock step of yours: no OC or actions, and you cannot target it with Stratagems',
      'Command abilities',
      'End of the phase: check objective control, then other end-of-phase rules, then mission scoring',
    ]
  ),
  entry(
    'movement-phase',
    '3. Movement Phase:',
    '03.01, 03.03, 03.04, 06.03, 09.02–09.07, 17.01, 18.02, 18.03, 18.04, 20.03, 20.04, 23.02',
    'Pick each of your units once, including reserves and passengers, and choose a move type. Engaged means within 2" of an enemy (5" vertically). End each move in coherency: every model within 2" of another in its unit and within 9" of all of them, both also within 5" vertically.',
    [
      'Remain stationary',
      'Normal move: up to M, start and end unengaged',
      'Advance: up to M + D6, start and end unengaged; no charge or new action this turn',
      'Models can pass through friends and AIRCRAFT, but not other enemies. On a Normal move or Advance, MONSTER/VEHICLE models also pass enemies that are not MONSTER/VEHICLE. For FLY, see Terrain types',
      'AIRCRAFT can only ingress. Being engaged with nothing but AIRCRAFT does not stop a Normal move or Advance',
      'Fall back: engaged units, up to M, must end unengaged. No shooting, charge or new action this turn',
      'Desperate Escape fall back (optional, but compulsory if battle-shocked): first a hazard roll per model (1–2: 1 mortal wound, or 3 if all MONSTER/VEHICLE). Its models can move through enemy models',
      'After Desperate Escape, a unit that is not battle-shocked takes a battle-shock roll',
      'Embark: after a Normal move, Advance or fall back, if every model is within 3" of a friendly TRANSPORT with room that may carry the unit. Not if the unit was set up this turn',
      'Disembark: not if the TRANSPORT Advanced or fell back this phase, or the unit embarked this phase. Set up unengaged, wholly within 3" of it',
      'If the TRANSPORT has made its Normal or ingress move, disembarkers cannot move again this phase or charge this turn; after an ingress they also obey its arrival limits',
      'If it is stationary or has not moved yet, a unit that disembarks within 3" then makes a Normal move or Advance',
      'Same case, but the unit cannot fit: 6" instead, and may engage only enemies already engaging the TRANSPORT; hazard roll per model, then battle-shocked, no other move this phase, no charge this turn',
      'Ingress: arrive from reserves, from round 2 (see Strategic Reserves)',
    ]
  ),
  entry(
    'shooting-phase',
    '4. Shooting Phase:',
    '10.02–10.07, 09.07, 16.01, 24.07',
    'Each unit on the battlefield may shoot once, by one type below. Not after falling back. Not after starting an action, unless TITANIC. A unit that shoots cannot then start an action that phase.',
    [
      'Normal: unengaged and did not Advance',
      'Assault: unengaged after an Advance, [ASSAULT] weapons only',
      'Close-quarters: engaged, did not Advance, and is MONSTER/VEHICLE or has [CLOSE-QUARTERS] weapons',
      'Close-quarters, non-MONSTER/VEHICLE models: only [CLOSE-QUARTERS] weapons, only at units engaged with their unit. In the other types they fire these or their other guns, not both',
      'Close-quarters, MONSTER/VEHICLE models: any weapons (no [BLAST] at a unit engaged with theirs); -1 to hit unless firing [CLOSE-QUARTERS] at such a unit',
      'Indirect: unengaged, did not Advance, has [INDIRECT FIRE] weapons (see that ability)',
    ]
  ),
  entry(
    'charge-phase',
    '5. Charge Phase:',
    '11.02, 11.04, 16.01, 18.04, 21.03, 23.04',
    'Each of your units within 12" of an enemy may declare once. Not if it is engaged or AIRCRAFT, or if this turn it Advanced, fell back or started an action. Some disembarks also bar it.',
    [
      'A FLY unit that takes to the skies must say so before the roll: its charge distance, also for picking targets, is 2" shorter',
      'Roll 2D6, then pick targets within 12" and within the roll. You may choose not to move',
      'Each model ends closer to a target: within 1" of one if it can, failing that engaged with one if it can',
      'End in coherency, engaged with every target and no other enemy. If that is impossible, the unit does not move',
      'A charge move gives Fights First until the turn ends',
      'Only FLY units can charge AIRCRAFT',
    ]
  ),
  entry(
    'fight-phase',
    '6. Fight Phase:',
    '12.01–12.09, 14.02.01, 23.02',
    'The five sub-steps, in order. The turn player is the one whose turn it is. Units that cannot FLY ignore AIRCRAFT when piling in or consolidating. Both kinds of move end in coherency.',
    [
      'Start of the phase',
      'Pile in: one optional 3" move each for engaged units and units that made a charge move, all of the turn player’s first. Targets: every enemy engaged with it; if unengaged, ones you pick within 5"',
      'Each model moved ends nearer the closest target, and engaged with that one if it can; models in base contact with an enemy stay put. The unit must end engaged, and each model stays engaged with the units it was',
      'Fight: units that made a charge move, or are engaged (now or when this step began), once each. Alternate Fights First units, turn player first; then alternate the rest, starting with whoever was due to pick',
      'Newly eligible Fights First units are picked before the rest. If all your units able to fight are over 5" from enemies, you may pass',
      'Overrun: a unit unengaged now, or when this step began, may make an extra pile-in before attacking',
      'Consolidate: one optional 3" move each for units that were eligible to fight, all of the turn player’s first. Use the first case that applies; if none does, no move:',
      'Engaged: each model moved ends nearer the closest enemy its unit is engaged with, and engaged with that enemy if it can; models in base contact with an enemy stay put, and no model may break an engagement',
      'Else an enemy within 3": pick one or more of those. Each model moved ends nearer the closest one picked, and engaged with it if it can. The unit must end engaged with all picked',
      'Else an objective within 3": pick it. Each model moved ends in range of it if it can, else closer. The unit must end in range and unengaged',
      'Then the opponent must fight with each of their units now engaged with the mover that has not yet been picked',
      'End of the phase: check objective control, then other end-of-phase rules',
    ]
  ),
  entry('end-of-turn', '7. End of Turn:', '07.02, 14.02.01, 03.03, 23.02', 'In this order:', [
    'Check who controls each objective, before anything else',
    'Other rules. Either player’s units out of coherency lose models, one at a time, until coherent (destroyed, but no on-destroyed rules trigger)',
    'Also among other rules: AIRCRAFT of the player not taking this turn return to reserves',
    'Score the mission',
  ]),
];

const attackSequence: ReferenceEntry[] = [
  entry(
    'weapons-targets',
    'Weapons and targets:',
    '04.01–04.03, 17.03, 23.04, 24.11',
    'Choose each model’s weapons (one profile each), then every target, before rolling any dice.',
    [
      'Ranged: one target per gun, visible to and in range of the model holding it, and unengaged unless a rule says otherwise (see [CLOSE-QUARTERS] for limits on guns)',
      'In your Shooting phase, engaged MONSTER/VEHICLE units can also be targeted: -1 to hit (not for [CLOSE-QUARTERS] from a unit engaged with it), never with [BLAST]',
      'Melee: one weapon per model (plus any [EXTRA ATTACKS]), only at units engaged with that model. With several targets, split that weapon’s attacks',
      'Only FLY models can fight AIRCRAFT, and AIRCRAFT can fight only FLY units',
    ]
  ),
  entry(
    'hit-roll',
    '1. Hit Roll:',
    '05.01, 15.09',
    'One D6 per attack; your BS (ranged) or WS (melee) or higher hits. A natural 1 misses; a natural 6 hits and is critical (not in snap shooting: see Fire Overwatch).'
  ),
  entry(
    'wound-roll',
    '2. Wound Roll:',
    '05.02, 19.02',
    'One D6 per hit, comparing S with T. A natural 1 fails; a natural 6 always wounds and is critical. Mixed T: use the highest (in an attached unit, the highest bodyguard T while any bodyguard lives).',
    [
      'S at least double T: 2+',
      'S above T, under double: 3+',
      'S equals T: 4+',
      'S below T, over half: 5+',
      'S half T or less: 6+',
    ]
  ),
  entry(
    'save-roll',
    '3. Save Roll:',
    '05.03, 24.28',
    'The defender groups the unit (each CHARACTER model alone; others by matching W, Sv and InSv), orders the groups, then rolls one D6 per wound.',
    [
      'Non-CHARACTER groups with a wounded model go first',
      'CHARACTER groups go last; among them, wounded before unwounded',
      '[PRECISION] can override this order',
    ]
  ),
  entry(
    'inflict-damage',
    '4. Inflict Damage:',
    '05.04, 06.02, 24.28.01',
    'Apply save rolls from the lowest up, to the first group in the order until it is destroyed, then the next.',
    [
      'Take a model that has already lost wounds, if there is one',
      'A natural 1 fails. Otherwise the save holds if the roll is at least the InSv (ignoring AP), or at least Sv once AP is applied',
      'A failed save costs that model D wounds; any excess does not carry over',
      'Mortal wounds get no save. Those from attacks come after the same attacks’ normal damage. Each takes 1 wound from: a wounded non-CHARACTER, else any non-CHARACTER, else a wounded CHARACTER, else a CHARACTER ([PRECISION] can override this)',
      'Once the unit is destroyed, leftover attacks are lost',
    ]
  ),
  entry(
    'destroyed-transport',
    'Destroyed TRANSPORT:',
    '03.02, 05.04.04, 06.03, 18.03, 18.05',
    'Each unit aboard must make an emergency disembark before the model is removed (if attacks destroyed it, once the attacking unit’s attacks are resolved).',
    [
      'First a hazard roll per model (1–2: 1 mortal wound, or 3 if all MONSTER/VEHICLE)',
      'Set up in coherency and unengaged, wholly within 6" of the TRANSPORT, and within 3" if possible',
      'A model that fits nowhere unengaged in that 6" goes in engaged instead, again within 3" if possible. One that fits nowhere is destroyed',
      'The unit is then battle-shocked, and cannot charge until the turn ends',
    ]
  ),
  entry(
    'modifier-limits',
    'Modifier limits:',
    '02.02.01, 01.05.02',
    'Limits on changing rolls and values:',
    [
      'Hit and wound rolls: +1 or -1 at most, after adding all their modifiers together',
      'Changes to BS or WS, such as cover, are not roll modifiers, so they do not count towards that cap',
      'A charge roll cannot exceed 12',
      'Detection range and Lone Operative stay between 9" and 30"',
      'Re-roll before modifying; no die is re-rolled twice',
    ]
  ),
];

const terrain: ReferenceEntry[] = [
  entry(
    'terrain-types',
    'Terrain types:',
    '13.03–13.06, 21.03',
    'Exposed, light and dense. All models can move through exposed and light. Dense:',
    [
      'INFANTRY, BEASTS and SWARM can move through it, both horizontally and vertically',
      'MOBILE models can move through it horizontally',
      'Others go straight through only parts 2" or lower. To pass taller parts they climb up and down them, not through floors or ceilings',
      'Any model climbing any terrain stays within ½" of it, and the height moved, up and down, counts as distance',
      'On any terrain, only INFANTRY, BEASTS, SWARM, FLY or MONSTER may end above ground level, stable and with no base overhang. If a FLY or MONSTER model climbed dense terrain to get there, the rules are unclear: agree with your opponent first',
      'FLY units may take to the skies on Normal, Advance, fall-back and charge moves only, declared before any advance or charge roll: 2" less distance, and their FLY models pass all models and terrain, ignoring height',
    ]
  ),
  entry(
    'cover',
    'Benefit of Cover:',
    '13.08, 24.33',
    'Cover makes a ranged attack’s BS 1 worse, once only, however many sources. Some rules, such as Stealth, give it outright. From terrain, every model in the target needs one of these (they can differ):',
    [
      'INFANTRY, BEASTS or SWARM within a terrain area',
      'Partly hidden from the attacking model by terrain or an obscuring area',
    ]
  ),
  entry(
    'plunging-fire',
    'Plunging Fire:',
    '22.05, 23.03',
    'Ranged BS improves by 1 against a visible unit with any model at ground level, if the shooter is on terrain 3" or more up, or is TOWERING and within 12" of it. Never by or against AIRCRAFT.'
  ),
  entry(
    'hidden',
    'Hidden:',
    '13.09, 13.09.01',
    'An INFANTRY, BEASTS or SWARM model within a terrain area holding light or dense terrain can be seen by enemies only from within 15", if its unit made no ranged attacks this turn or the turn before (either player’s).'
  ),
  entry(
    'gone-to-ground',
    'Gone to Ground:',
    '13.11.01, 02.02.01',
    'If an enemy cannot fully see a hidden model because of dense terrain in between, the model’s detection range against that enemy is 3" shorter (never under 9"). Not if its unit made ranged attacks this turn or the turn before, even if a rule keeps it hidden.'
  ),
  entry(
    'obscuring',
    'Obscuring:',
    '13.10',
    'Two models cannot see each other if every line between them crosses a terrain area, holding light or dense terrain, that neither is in. Different lines may cross different areas.'
  ),
  entry(
    'solid',
    'Solid:',
    '13.11, 13.06.01',
    'No sight through enclosed gaps in dense terrain, such as windows, 3" or less above the ground. No model may end a move with any part of it poking through one.'
  ),
];

const armyConstruction: ReferenceEntry[] = [
  entry(
    'battle-sizes',
    'Battle sizes:',
    '25.03, 25.04',
    'The size sets points, Detachment Points (DP), enhancements and the unit limit. The entries below give the exceptions.',
    [
      'Incursion: 1000 pts, 2 DP, 2 enhancements, unit limit 2',
      'Strike Force: 2000 pts, 3 DP, 4 enhancements, unit limit 3',
    ]
  ),
  entry(
    'unit-limits',
    'Unit limits:',
    '25.03, 18.01',
    'The limit counts units sharing a datasheet name. BATTLELINE and DEDICATED TRANSPORT get twice as many; each EPIC HERO only one. A DEDICATED TRANSPORT that starts the battle with no unit aboard is destroyed.'
  ),
  entry(
    'detachments',
    'Detachments:',
    '25.04',
    'Spend DP on your faction’s detachments, each only once, obeying any units or detachments they require or ban. In Incursion, you may instead take one 3 DP detachment as your only one.'
  ),
  entry(
    'enhancements',
    'Enhancements:',
    '25.04',
    'From your detachments, paid for in points. Normally for one CHARACTER model, never an EPIC HERO; one per unit (attached units included); no duplicates. Upgrades differ (below).'
  ),
  entry(
    'upgrades',
    'Upgrades:',
    '25.04',
    'Enhancements that non-CHARACTER units may also take, still one per unit and never on an EPIC HERO model. Up to three of the same Upgrade: every copy costs points, but only the first counts towards the enhancement limit.'
  ),
  entry(
    'warlord',
    'Warlord:',
    '25.04',
    'Choose a CHARACTER unit with your army faction keyword, then one CHARACTER model in it. If you include units that must be Warlord, pick one of them. A model barred from being Warlord never is.'
  ),
  entry(
    'attached-units',
    'Leader and Support:',
    '19.01, 24.22, 25.04',
    'Before battle, a Leader or Support joins only a unit listed for it (the Munitorium Field Manual overrides the datasheet). A bodyguard unit normally takes one of each. Leaders may stay alone; every Support must join.'
  ),
  entry(
    'reserves',
    'Strategic Reserves:',
    '20.01–20.04, 23.01',
    'Chosen before battle: at most 50% of your points limit, counting passengers. No FORTIFICATIONS. AIRCRAFT must start here.',
    [
      'Arrive in your Movement phase (or by Rapid Ingress) from round 2, wholly within 6" of a battlefield edge and more than 8" horizontally from enemies',
      'Not in the enemy deployment zone before round 3 (Deep Strike differs)',
      'At the end of round 3, units that never arrived are destroyed, except repositioned units and passengers of a TRANSPORT that arrived. Any unit still in reserves when the battle ends is destroyed',
      'Passengers arrive inside their TRANSPORT, not separately',
      'After arriving, no other move until the next Charge phase',
    ]
  ),
];

const stratagem = (
  id: string,
  heading: string,
  section: string,
  cpCost: number,
  phases: StratagemEntry['phases'],
  turn: StratagemEntry['turn'],
  timing: string,
  body: string,
  bullets?: string[]
): StratagemEntry => ({
  ...entry(id, heading, section, body, bullets),
  cpCost,
  phases,
  turn,
  timing,
});

const stratagems: StratagemEntry[] = [
  stratagem(
    'command-reroll',
    'Command Re-Roll',
    '15.02, 01.05.02',
    1,
    'Any',
    'either',
    'Any phase, right after your roll',
    'Re-roll an Advance, Charge, Damage, Hazard, Hit, Save, Wound or number-of-attacks roll for your unit or model. Of dice rolled together, pick one (a charge re-rolls both). Not a die already re-rolled, or one that may not be re-rolled.'
  ),
  stratagem(
    'epic-challenge',
    'Epic Challenge',
    '15.03',
    1,
    ['Fight'],
    'either',
    'Fight phase, when your CHARACTER unit is picked to fight',
    'One CHARACTER model in that unit gets [PRECISION] on its melee weapons until the phase ends.'
  ),
  stratagem(
    'insane-bravery',
    'Insane Bravery',
    '15.04',
    1,
    ['Command'],
    'yours',
    'Your Battle-shock step, before the roll',
    'The roll passes automatically. Once per battle. Not usable on a unit already battle-shocked.'
  ),
  stratagem(
    'crushing-impact',
    'Crushing Impact',
    '15.05',
    1,
    ['Charge'],
    'yours',
    'Your Charge phase, after your MONSTER/VEHICLE unit makes a charge move',
    'Pick an enemy unit engaged with it, then a model in your charging unit that is engaged with that enemy. Roll as many D6 as that model’s T: each 1 is a mortal wound on your unit, each 5+ one on the enemy (max 6 per unit).'
  ),
  stratagem(
    'explosives',
    'Explosives',
    '15.06, 10.02',
    1,
    ['Shooting'],
    'yours',
    'Your Shooting phase',
    'Your unengaged EXPLOSIVES or GRENADES unit, still able to shoot and with no Advance, picks a model with that keyword, then an unengaged enemy within 8" and visible to that model. Roll 6D6: each 4+ is 1 mortal wound.'
  ),
  stratagem(
    'rapid-ingress',
    'Rapid Ingress',
    '15.07',
    1,
    ['Movement'],
    'enemy',
    'End of the enemy Movement phase',
    'One of your reserve units (not AIRCRAFT) makes an ingress move under the usual arrival rules. Not in the first battle round.'
  ),
  stratagem(
    'fire-overwatch',
    'Fire Overwatch',
    '15.08, 15.09, 04.02, 24.37, 01.05.01',
    1,
    ['Movement'],
    'enemy',
    'End of the enemy Movement phase',
    'Your unengaged, non-TITANIC unit uses snap shooting:',
    [
      'All attacks at one unengaged enemy unit, visible and within 24" (weapons still need range)',
      'Hit rolls succeed only on a natural 6, and are never critical hits. [TORRENT] makes no hit roll; the rules do not say outright that it still hits here, so agree with your opponent first',
      'No hit re-rolls',
    ]
  ),
  stratagem(
    'smokescreen',
    'Smokescreen',
    '15.10',
    1,
    ['Shooting'],
    'enemy',
    'Start of the enemy Shooting phase',
    'One of your SMOKE units has cover until the phase ends, as does any target an attacker cannot fully see because of that unit’s models.'
  ),
  stratagem(
    'heroic-intervention',
    'Heroic Intervention',
    '15.11, 11.02',
    1,
    ['Charge'],
    'enemy',
    'End of the enemy Charge phase',
    'Your unengaged unit within 12" of an enemy resolves a charge, under the normal charge rules. A VEHICLE must be CHARACTER or WALKER. Pick one mode before rolling:',
    [
      'Leap to Defend: targets only enemies that made a charge move this phase, within the roll',
      'Into the Fray (+1 CP): a roll still over 6 after modifiers counts as 6; targets any enemy within 6" and within the roll',
    ]
  ),
  stratagem(
    'counteroffensive',
    'Counteroffensive',
    '15.12',
    2,
    ['Fight'],
    'enemy',
    'Enemy Fight step, just after an enemy unit attacks',
    'One of your units able to fight gains Fights First until the phase ends and must be the next one you pick to fight.'
  ),
];

const ability = (
  group: AbilityGroup,
  id: string,
  heading: string,
  section: string,
  body: string
): AbilityEntry => ({ ...entry(id, heading, section, body), group });

const weapon = (id: string, heading: string, section: string, body: string): AbilityEntry =>
  ability('Weapon', id, heading, section, body);

const model = (id: string, heading: string, section: string, body: string): AbilityEntry =>
  ability('Unit/Model', id, heading, section, body);

const abilities: AbilityEntry[] = [
  weapon(
    'anti',
    '[ANTI-X Y+]',
    '24.03',
    'Against a target with keyword X, a natural Y+ to wound counts as a critical wound, so it succeeds.'
  ),
  weapon(
    'assault',
    '[ASSAULT]',
    '24.04, 10.05',
    'Lets an unengaged unit shoot after Advancing (assault shooting), with [ASSAULT] weapons only.'
  ),
  weapon(
    'blast',
    '[BLAST] / [BLAST X]',
    '24.05, 04.02, 17.03',
    '1 (or X) extra attack dice per full five models in the target when targets are picked. Cannot target engaged units.'
  ),
  weapon(
    'cleave',
    '[CLEAVE X]',
    '24.06',
    'If all the weapon’s attacks go into one unit, X extra dice per full five models in it when targets are picked.'
  ),
  weapon(
    'close-quarters',
    '[CLOSE-QUARTERS]',
    '24.07, 10.06',
    'Lets an engaged unit that did not Advance shoot; non-MONSTER/VEHICLE models then fire only these, at units engaged with theirs. In other shooting, such a model fires these or its other guns, not both.'
  ),
  weapon(
    'devastating-wounds',
    '[DEVASTATING WOUNDS]',
    '24.10',
    'A critical wound allows no save: it becomes mortal wounds equal to D, applied after normal damage. Each critical wound can damage only one model; the excess is lost.'
  ),
  weapon(
    'extra-attacks',
    '[EXTRA ATTACKS]',
    '24.11',
    'Must all be used when fighting, on top of one other melee weapon if the model has one.'
  ),
  weapon(
    'hazardous',
    '[HAZARDOUS]',
    '24.15, 06.03',
    'After the unit attacks, roll a D6 per such weapon used. Each 1–2 costs the unit 1 mortal wound, or 3 if every model in it is MONSTER/VEHICLE.'
  ),
  weapon(
    'heavy',
    '[HEAVY]',
    '24.16',
    '+1 to hit in your Shooting phase if the unit is unengaged, was not set up this turn and no model moved over 3".'
  ),
  weapon(
    'ignores-cover',
    '[IGNORES COVER]',
    '24.18',
    'The target cannot have cover. Against a unit with Stealth, this ability does nothing.'
  ),
  weapon(
    'indirect-fire',
    '[INDIRECT FIRE]',
    '24.19, 10.07',
    'Indirect shooting (unengaged, no Advance) lets it target unseen units. Each such attack, even at a visible target: target has cover, no hit re-rolls, natural 1–5 always miss (1–3 if the unit remained stationary and a friendly unit sees the target; higher rolls still need your BS).'
  ),
  weapon('lance', '[LANCE]', '24.21', '+1 to wound on a turn the unit made a charge move.'),
  weapon(
    'lethal-hits',
    '[LETHAL HITS]',
    '24.23',
    'You may turn a critical hit into an automatic wound. That gives up any chance of a critical wound.'
  ),
  weapon(
    'melta',
    '[MELTA X]',
    '24.25',
    'D goes up by X if the target is within half range when targets are picked.'
  ),
  weapon('one-shot', '[ONE SHOT]', '24.26', 'Each such weapon is used once per battle.'),
  weapon('pistol', '[PISTOL]', '24.27', 'The older name for [CLOSE-QUARTERS]; works the same way.'),
  weapon(
    'precision',
    '[PRECISION]',
    '24.28, 24.28.01',
    'Before saves, you may make a CHARACTER group that an attacker can see take these attacks, until that group is destroyed. Mortal wounds from their [DEVASTATING WOUNDS] also go to it first.'
  ),
  weapon(
    'psychic',
    '[PSYCHIC]',
    '24.29',
    'May ignore any modifiers to BS, WS or the hit roll. Counts as a psychic attack.'
  ),
  weapon(
    'rapid-fire',
    '[RAPID FIRE X]',
    '24.30',
    'X extra attack dice if the target is within half range when targets are picked.'
  ),
  weapon('sustained-hits', '[SUSTAINED HITS X]', '24.36', 'A critical hit scores X more hits.'),
  weapon(
    'torrent',
    '[TORRENT]',
    '24.37, 01.05.01',
    'No hit roll: attacks hit automatically and are never critical hits. A weapon with this cannot have [INDIRECT FIRE] or [PRECISION].'
  ),
  weapon('twin-linked', '[TWIN-LINKED]', '24.38', 'The wound roll can be re-rolled.'),
  model(
    'deadly-demise',
    'Deadly Demise X',
    '24.08, 03.03, 05.04.04',
    'When the model is destroyed, roll D6, after any passengers get out. If attacks destroyed it, first resolve all the attacking unit’s attacks. On a 6, every unit within 6" takes X mortal wounds, rolled per unit if random. No roll for coherency removals.'
  ),
  model(
    'deep-strike',
    'Deep Strike',
    '24.09, 20.03',
    'If all models have it, an ingress move can set the unit up anywhere more than 8" horizontally from enemies, even in their deployment zone. Arrival rounds are unchanged.'
  ),
  model(
    'feel-no-pain',
    'Feel No Pain X+',
    '24.12',
    'Roll D6 for each wound a model with this is about to lose; X+ saves it.'
  ),
  model(
    'fights-first',
    'Fights First',
    '24.13',
    'A unit whose models all have it fights in the first group of combats.'
  ),
  model(
    'firing-deck',
    'Firing Deck X',
    '24.14',
    'When your TRANSPORT is picked to shoot in your Shooting phase, it borrows one gun (not [ONE SHOT]) from each of up to X passengers whose units have not shot, without bonuses from those units’ rules. No unit aboard can then shoot this turn.'
  ),
  model('hover', 'Hover', '24.17', 'Taking to the skies costs none of the usual 2" of movement.'),
  model(
    'infiltrators',
    'Infiltrators',
    '24.20',
    'If all models have it, deploy anywhere more than 8" horizontally from the enemy deployment zone and all enemy units.'
  ),
  model(
    'leader',
    'Leader',
    '24.22, 19.01',
    'Before battle, may join a bodyguard unit it is allowed to lead, forming one attached unit. Normally one Leader per unit.'
  ),
  model(
    'lone-operative',
    'Lone Operative (X")',
    '24.24, 24.24.01',
    'Enemy models see it only from within 12" (or X"; mixed values use the largest), and [INDIRECT FIRE] cannot target it from further. Off in an attached unit unless all its models have it.'
  ),
  model(
    'scouts',
    'Scouts X"',
    '24.31, 24.32, 24.02',
    'All models need it. Before battle: Scout Move if wholly in your deployment zone, or set up there from reserves. A DEDICATED TRANSPORT there may move if all aboard have it. Differing X: use the lowest, unless all share a higher one.'
  ),
  model(
    'scout-move',
    'Scout Move',
    '24.32, 24.31',
    'The pre-battle move from Scouts: up to X", starting wholly in your deployment zone and ending more than 8" horizontally from all enemies. Players alternate, starting with whoever has the first turn.'
  ),
  model(
    'stealth',
    'Stealth',
    '24.33',
    'If all models have it, the unit has cover against ranged attacks.'
  ),
  model(
    'support',
    'Support',
    '24.34, 25.04',
    'Must join a bodyguard unit it is allowed to lead, forming one attached unit. Normally one Support per unit, alongside any Leader.'
  ),
  model(
    'super-heavy-walker',
    'Super-Heavy Walker',
    '24.35',
    'On normal, Advance and fall-back moves it passes through non-TITANIC enemies and, horizontally, terrain up to 4" high. It may gain MOBILE before moving; then roll D6 after: on a 1, D3 mortal wounds.'
  ),
  model(
    'damaged',
    'Damaged X',
    '24.39',
    'At X wounds or fewer, the model’s own attacks have -1 to hit.'
  ),
];

export const ELEVENTH_REFERENCE: ReferenceGuide = {
  edition: '11th',
  sections: [
    { kind: 'text', id: 'turn-sequence', title: 'Turn Sequence (11th Ed)', entries: turnSequence },
    { kind: 'text', id: 'attack-sequence', title: 'Attack Sequence', entries: attackSequence },
    { kind: 'text', id: 'terrain', title: 'Terrain & Cover', entries: terrain },
    {
      kind: 'text',
      id: 'army-construction',
      title: 'Army Construction',
      entries: armyConstruction,
    },
    {
      kind: 'stratagems',
      id: 'core-stratagems',
      title: 'Core Stratagems',
      entries: stratagems,
      footnote:
        'Use each Stratagem at most once per phase; normally a unit takes only one per phase. You cannot target your Battle-shocked units. Out-of-phase moves, shooting, charges and fights cannot use phase-specific rules. (Core Rules v1.7 §15.01, §01.07, §07.02.01)',
    },
    {
      kind: 'abilities',
      id: 'core-abilities',
      title: 'Core Abilities',
      entries: abilities,
      footnote:
        'Copies of an ability do not stack, even with different numbers or keywords: pick one, unless the entry says otherwise. A weapon ability naming keywords, e.g. [LETHAL HITS: VEHICLE], works only against targets with one of them. (Core Rules v1.7 §24.01, §24.02)',
    },
  ],
};

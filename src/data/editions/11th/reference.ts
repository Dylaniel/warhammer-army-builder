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
    '07.02',
    'Each player takes one turn, in the same order every round. A turn has the seven parts below.'
  ),
  entry('start-of-turn', '1. Start of Turn:', '07.02', 'Trigger anything timed for this moment.'),
  entry('command-phase', '2. Command Phase:', '08.01–08.05', 'In order:', [
    'Start-of-phase rules',
    'Both players gain 1 CP',
    'Battle-shock: roll 2D6 against Ld for each of your units already battle-shocked or down to half-strength or less. A failed unit is battle-shocked: no OC, Stratagems or actions',
    'Command abilities',
    'End-of-phase rules',
  ]),
  entry(
    'movement-phase',
    '3. Movement Phase:',
    '09.02–09.07',
    'Pick each of your units once, including reserves and passengers, and choose a move type:',
    [
      'Remain stationary',
      'Normal move (up to M; start and end unengaged)',
      'Advance (M + D6, start and end unengaged; no charge or action afterwards)',
      'Fall back (engaged units, must end unengaged; no shooting, charge or action afterwards). Battle-shocked units must use Desperate Escape, others may: a hazard roll per model, models can move through enemies, and an unshocked unit then takes a battle-shock roll',
      'Disembark',
      'Ingress (arrive from reserves)',
    ]
  ),
  entry(
    'shooting-phase',
    '4. Shooting Phase:',
    '10.02–10.07',
    'Each eligible unit picks one shooting type:',
    [
      'Normal: unengaged and did not Advance',
      'Assault: unengaged after an Advance, [ASSAULT] weapons only',
      'Close-quarters: engaged, did not Advance, has [CLOSE-QUARTERS] weapons or is MONSTER/VEHICLE. Other models fire only [CLOSE-QUARTERS], only at units engaged with them',
      'MONSTER/VEHICLE models doing so: any weapons (no [BLAST] into units engaged with them), -1 to hit unless a [CLOSE-QUARTERS] weapon at such a unit',
      'Indirect: unengaged, did not Advance, has [INDIRECT FIRE] weapons (see that ability)',
    ]
  ),
  entry(
    'charge-phase',
    '5. Charge Phase:',
    '11.02, 11.04',
    'A unit within 12" of an enemy can declare, unless it is engaged, Advanced or fell back. Roll 2D6 first, then pick targets within that distance and 12". You must finish engaged with every target and no other enemy. Chargers gain Fights First for the turn.'
  ),
  entry('fight-phase', '6. Fight Phase:', '12.01–12.09', 'The five sub-steps, in order:', [
    'Start of the phase',
    'Pile in: 3" moves by engaged units and chargers, all of the active player’s first',
    'Fight: units that charged or are engaged (now or when this step began). Fights First units alternate (active player begins), then the rest. An unengaged one gets an extra pile-in first (overrun)',
    'Consolidate: optional 3" moves by units that could fight, active player first. You must stay with enemies you are engaged with, else engage one within 3", else head for an objective within 3". Enemies now engaged with the mover that have not fought then fight',
    'End of the phase',
  ]),
  entry(
    'end-of-turn',
    '7. End of Turn:',
    '07.02, 03.03',
    'In this order: resolve other rules, including removing models from units out of coherency until they are back in it; then score the mission.'
  ),
];

const attackSequence: ReferenceEntry[] = [
  entry(
    'weapons-targets',
    'Weapons and targets:',
    '04.01–04.02, 17.03',
    'Choose weapons (one melee weapon per model), then targets. Ranged targets must be visible, in range and unengaged, unless a rule says otherwise. Engaged MONSTER/VEHICLE units can still be shot, at -1 to hit (not for [CLOSE-QUARTERS] attacks by a unit engaged with them) and never by [BLAST]. Melee targets must be engaged with the attacker.'
  ),
  entry(
    'hit-roll',
    '1. Hit Roll:',
    '05.01',
    'D6 against BS or WS. A natural 1 misses; a natural 6 is a critical hit.'
  ),
  entry(
    'wound-roll',
    '2. Wound Roll:',
    '05.02, 19.02',
    'D6, comparing S with T. A natural 1 fails; a natural 6 is a critical wound. Mixed T: use the highest (of the bodyguard models, if attached).',
    [
      'S at least double T: 2+',
      'S above T: 3+',
      'S equals T: 4+',
      'S below T: 5+',
      'S half T or less: 6+',
    ]
  ),
  entry(
    'save-roll',
    '3. Save Roll:',
    '05.03',
    'The defender splits the unit into allocation groups (one per CHARACTER, the rest by W, Sv and InSv) and sets their order before rolling. A wounded non-CHARACTER group goes first; CHARACTER groups go last, wounded ones ahead of the rest.'
  ),
  entry(
    'inflict-damage',
    '4. Inflict Damage:',
    '05.04',
    'Work from the lowest save roll up. A natural 1 never saves; otherwise meet Sv after AP, or the invulnerable save, which ignores AP. A failed save costs D wounds. A wounded model in the current group is chosen first. Once the unit is gone, leftover attacks are lost.'
  ),
  entry(
    'modifier-limits',
    'Modifier limits:',
    '02.02.01',
    'Hit and wound rolls change by no more than +1 or -1 in total. A charge roll cannot exceed 12.'
  ),
];

const terrain: ReferenceEntry[] = [
  entry(
    'terrain-types',
    'Terrain types:',
    '13.03–13.06',
    'Exposed, light and dense. Everyone crosses exposed and light freely. In dense, INFANTRY, BEASTS and SWARM pass through; MOBILE models do so only sideways; others cross parts no higher than 2".'
  ),
  entry(
    'cover',
    'Benefit of Cover:',
    '13.08',
    'A ranged attack’s BS gets 1 worse. Every model in the target must qualify, either way:',
    [
      'INFANTRY, BEASTS or SWARM inside a terrain area',
      'Not fully visible to the attacker because of terrain or an obscuring area',
    ]
  ),
  entry(
    'plunging-fire',
    'Plunging Fire:',
    '22.05, 23.03',
    'BS improves by 1 against a visible unit with models on the ground, if the shooter is on terrain 3" or more up, or is TOWERING and within 12". Never by or against AIRCRAFT.'
  ),
  entry(
    'hidden',
    'Hidden:',
    '13.09',
    'INFANTRY, BEASTS and SWARM in an area with light or dense terrain, whose unit has not shot this turn or last, are seen only within 15".'
  ),
  entry(
    'gone-to-ground',
    'Gone to Ground:',
    '13.11.01',
    'A hidden model partly blocked by dense terrain has its detection range cut by 3".'
  ),
  entry(
    'obscuring',
    'Obscuring:',
    '13.10',
    'Areas with light or dense terrain block sight when every line passes through one that neither model is in.'
  ),
  entry(
    'solid',
    'Solid:',
    '13.11',
    'On dense terrain, there is no sight through enclosed gaps, such as windows, 3" or less above the ground.'
  ),
];

const armyConstruction: ReferenceEntry[] = [
  entry(
    'battle-sizes',
    'Battle sizes:',
    '25.03',
    'The size sets points, Detachment Points (DP), enhancements and copies of a unit.',
    [
      'Incursion: 1000 pts, 2 DP, 2 enhancements, unit limit 2',
      'Strike Force: 2000 pts, 3 DP, 4 enhancements, unit limit 3',
    ]
  ),
  entry(
    'unit-limits',
    'Unit limits:',
    '25.03',
    'The limit counts units sharing a datasheet name. BATTLELINE and DEDICATED TRANSPORT get twice as many; each EPIC HERO only one.'
  ),
  entry(
    'detachments',
    'Detachments:',
    '25.04',
    'Spend DP on any mix of your faction’s detachments, each only once. In Incursion, a single 3 DP detachment is also allowed, alone.'
  ),
  entry(
    'enhancements',
    'Enhancements:',
    '25.04',
    'From your detachments. CHARACTER units only, never an EPIC HERO. One per unit (attached units included) and no repeats.'
  ),
  entry(
    'upgrades',
    'Upgrades:',
    '25.04',
    'Enhancements that non-CHARACTER units may also take. Up to three copies; copies two and three cost points but do not count to the limit.'
  ),
  entry(
    'warlord',
    'Warlord:',
    '25.04',
    'One CHARACTER model from a unit of your army faction. If you include a unit that must be Warlord, pick one of those.'
  ),
  entry(
    'attached-units',
    'Leader and Support:',
    '19.01, 25.04',
    'A bodyguard unit can take one Leader and one Support. Every Support unit has to join a unit.'
  ),
  entry(
    'reserves',
    'Strategic Reserves:',
    '20.01, 20.03, 20.04, 23.01',
    'Before battle, at most 50% of your points limit. No FORTIFICATIONS. AIRCRAFT must start here.',
    [
      'Arrive from round 2, wholly within 6" of a battlefield edge and more than 8" from enemies',
      'Not in the enemy deployment zone before round 3',
      'Units still waiting after round 3 are destroyed (repositioned units and passengers of an arrived TRANSPORT are exempt)',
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
  timing: string,
  body: string,
  bullets?: string[]
): StratagemEntry => ({ ...entry(id, heading, section, body, bullets), cpCost, phases, timing });

const stratagems: StratagemEntry[] = [
  stratagem(
    'command-reroll',
    'Command Re-Roll',
    '15.02',
    1,
    'Any',
    'Any phase, right after the roll',
    'Re-roll an Advance, Charge, Damage, Hazard, Hit, Save, Wound or number-of-attacks roll. With several dice, re-roll just one, except a charge, which is re-rolled whole.'
  ),
  stratagem(
    'epic-challenge',
    'Epic Challenge',
    '15.03',
    1,
    ['Fight'],
    'Fight phase, when your CHARACTER unit is picked to fight',
    'One CHARACTER model’s melee weapons get [PRECISION] for the phase.'
  ),
  stratagem(
    'insane-bravery',
    'Insane Bravery',
    '15.04',
    1,
    ['Command'],
    'Your Battle-shock step, before the roll',
    'The roll passes automatically. Once per battle. Not usable on a unit already battle-shocked.'
  ),
  stratagem(
    'crushing-impact',
    'Crushing Impact',
    '15.05',
    1,
    ['Charge'],
    'Your Charge phase, after a MONSTER/VEHICLE ends its charge',
    'Pick an engaged enemy unit and one of your models engaged with it. Roll D6 equal to that model’s T: each 1 wounds your unit, each 5+ the enemy (mortal wounds, at most 6).'
  ),
  stratagem(
    'explosives',
    'Explosives',
    '15.06',
    1,
    ['Shooting'],
    'Your Shooting phase',
    'An unengaged EXPLOSIVES or GRENADES unit that can shoot and did not Advance picks one of its models with that keyword, then an unengaged enemy visible to it within 8". Roll 6D6: each 4+ is 1 mortal wound.'
  ),
  stratagem(
    'rapid-ingress',
    'Rapid Ingress',
    '15.07',
    1,
    ['Movement'],
    'End of the enemy Movement phase',
    'A non-AIRCRAFT unit in reserves makes an ingress move. Not in the first battle round.'
  ),
  stratagem(
    'fire-overwatch',
    'Fire Overwatch',
    '15.08, 15.09',
    1,
    ['Movement'],
    'End of the enemy Movement phase',
    'An unengaged, non-TITANIC unit uses snap shooting:',
    [
      'One visible target within 24"',
      'Only natural 6s hit, and they are not critical',
      'No hit re-rolls',
    ]
  ),
  stratagem(
    'smokescreen',
    'Smokescreen',
    '15.10',
    1,
    ['Shooting'],
    'Start of the enemy Shooting phase',
    'Pick a SMOKE unit. For the phase it has cover, as does any unit its models partly screen.'
  ),
  stratagem(
    'heroic-intervention',
    'Heroic Intervention',
    '15.11',
    1,
    ['Charge'],
    'End of the enemy Charge phase',
    'An unengaged unit within 12" of an enemy charges. A VEHICLE needs to be CHARACTER or WALKER. Choose a mode before rolling:',
    [
      'Leap to Defend: target only enemies that charged this phase',
      'Into the Fray (+1 CP): any enemy within 6", and the roll counts as 6 at most',
    ]
  ),
  stratagem(
    'counteroffensive',
    'Counteroffensive',
    '15.12',
    2,
    ['Fight'],
    'Enemy Fight step, after an enemy unit attacks',
    'A unit able to fight gains Fights First and has to be your next pick.'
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
    'Against keyword X, a natural wound roll of Y+ is critical.'
  ),
  weapon(
    'assault',
    '[ASSAULT]',
    '24.04',
    'Lets the unit shoot after Advancing (assault shooting), with [ASSAULT] weapons only.'
  ),
  weapon(
    'blast',
    '[BLAST] / [BLAST X]',
    '24.05, 17.03',
    '1 (or X) extra attack dice per five models in the target. Cannot target engaged units.'
  ),
  weapon(
    'cleave',
    '[CLEAVE X]',
    '24.06',
    'If all the weapon’s attacks go into one unit, X extra dice per five models in it.'
  ),
  weapon(
    'close-quarters',
    '[CLOSE-QUARTERS]',
    '24.07',
    'Lets the unit shoot while engaged. Otherwise, a model other than a MONSTER/VEHICLE fires these or its other guns, not both.'
  ),
  weapon(
    'devastating-wounds',
    '[DEVASTATING WOUNDS]',
    '24.10',
    'A critical wound becomes mortal wounds equal to D, applied after normal damage. Each critical wound can damage only one model; the excess is lost.'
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
    'After the unit attacks, one hazard roll per such weapon used. A 1–2 costs 1 mortal wound, or 3 if the unit is all MONSTER/VEHICLE.'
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
    'The target gets no cover. Has no effect on a unit with Stealth.'
  ),
  weapon(
    'indirect-fire',
    '[INDIRECT FIRE]',
    '24.19, 10.07',
    'With indirect shooting, can target unseen units. All its attacks, even at visible targets: the target has cover, no hit re-rolls, natural 1–5 miss (only 1–3 if you stayed still and a friendly unit sees the target).'
  ),
  weapon('lance', '[LANCE]', '24.21', '+1 to wound on a turn the unit charged.'),
  weapon(
    'lethal-hits',
    '[LETHAL HITS]',
    '24.23',
    'You may turn a critical hit into an automatic wound. That gives up any chance of a critical wound.'
  ),
  weapon('melta', '[MELTA X]', '24.25', 'D goes up by X against a target within half range.'),
  weapon('one-shot', '[ONE SHOT]', '24.26', 'Each such weapon is used once per battle.'),
  weapon('pistol', '[PISTOL]', '24.27', 'The older name for [CLOSE-QUARTERS]; works the same way.'),
  weapon(
    'precision',
    '[PRECISION]',
    '24.28',
    'You may direct the attacks at a visible CHARACTER group.'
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
    'X extra attack dice against a target within half range.'
  ),
  weapon('sustained-hits', '[SUSTAINED HITS X]', '24.36', 'A critical hit scores X more hits.'),
  weapon(
    'torrent',
    '[TORRENT]',
    '24.37',
    'Hits automatically. Never combined with [INDIRECT FIRE] or [PRECISION].'
  ),
  weapon('twin-linked', '[TWIN-LINKED]', '24.38', 'The wound roll can be re-rolled.'),
  model(
    'deadly-demise',
    'Deadly Demise X',
    '24.08',
    'When the model is destroyed, after any passengers get out, roll D6. On a 6, every unit within 6" takes X mortal wounds.'
  ),
  model(
    'deep-strike',
    'Deep Strike',
    '24.09',
    'If all models have it, the unit may arrive anywhere more than 8" from enemies, their deployment zone included.'
  ),
  model(
    'feel-no-pain',
    'Feel No Pain X+',
    '24.12',
    'Roll D6 for each wound about to be lost; X+ saves it.'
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
    'In your Shooting phase, the TRANSPORT borrows one ranged weapon (not [ONE SHOT]) from each of up to X passengers whose unit has not shot. Units aboard then cannot shoot that turn.'
  ),
  model('hover', 'Hover', '24.17', 'Taking to the skies costs none of the usual 2" of movement.'),
  model(
    'infiltrators',
    'Infiltrators',
    '24.20',
    'If all models have it, deploy anywhere more than 8" from the enemy zone and enemy units.'
  ),
  model(
    'leader',
    'Leader',
    '24.22',
    'Joins a permitted bodyguard unit before battle, forming one attached unit.'
  ),
  model(
    'lone-operative',
    'Lone Operative (X")',
    '24.24, 24.24.01',
    'Enemies see it only within 12" (or X"), and [INDIRECT FIRE] cannot target it from further. Off in an attached unit unless all its models have it.'
  ),
  model(
    'scouts',
    'Scouts X"',
    '24.31',
    'If all models have it, before battle: a unit wholly in your zone can move up to X", or one in reserves can set up wholly in your zone. A DEDICATED TRANSPORT wholly in your zone can move if every model aboard has Scouts.'
  ),
  model(
    'scout-move',
    'Scout Move',
    '24.32',
    'The pre-battle move that Scouts grants: it starts wholly in your zone and ends more than 8" from enemies.'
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
    '24.34',
    'Like Leader, but fills a second slot beside it, and has to join a unit.'
  ),
  model(
    'super-heavy-walker',
    'Super-Heavy Walker',
    '24.35',
    'On normal, Advance and fall-back moves, passes through non-TITANIC enemies and terrain up to 4" high. Optionally gains MOBILE for that move; then a D6 roll of 1 causes D3 mortal wounds.'
  ),
  model('damaged', 'Damaged X', '24.39', 'At X wounds or fewer, the model has -1 to hit.'),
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
        'Each stratagem once per phase, and normally only one per unit per phase. Battle-shocked units cannot be targeted. (Core Rules v1.7 §15.01, §01.07)',
    },
    {
      kind: 'abilities',
      id: 'core-abilities',
      title: 'Core Abilities',
      entries: abilities,
      footnote: 'Copies of the same ability do not stack. (Core Rules v1.7 §24.02)',
    },
  ],
};

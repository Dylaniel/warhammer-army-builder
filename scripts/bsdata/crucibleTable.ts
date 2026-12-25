/**
 * What print says about the [Crucible] characters' picks that BSData doesn't (task 20.10): names
 * of picks, weapons and keywords and BSData datasheet ids only, never rules text or numbers from
 * a statline or a price list. `crucible.ts` reads it. **A row or a name that matches nothing
 * fails the parser run** (`unusedCrucibleRows`), so check the printed page before adding one.
 *
 * Source: the Crucible of Champions page saved in the private data repo
 * (`print-sources/crucible-of-champions/`), and its character builder where the text is silent.
 */

import type { LooseWeapon } from './crucibleRead';

/** The most picks of each weapon group. A row names only what differs from `USUAL_LIMITS`. */
export interface CrucibleLimits {
  ranged: number;
  pistols: number;
  melee: number;
}

export const USUAL_LIMITS: CrucibleLimits = { ranged: 1, pistols: 2, melee: 2 };

/**
 * "Not more than N of these options": one limit over all of them; `once` also one of each.
 * It names two weapons at least (the run fails otherwise): with one name, another was missed.
 */
export interface CrucibleJoint {
  max: number;
  once?: boolean;
  names: string[];
}

/** A weapon that must be carried together with another one. */
export interface CrucibleCompanion {
  weapon: string;
  with: string;
}

/** The choice of one weapon a specialism brings, listed by BSData as a sub-group of weapons. */
export interface CrucibleBroughtChoice {
  /** The group it becomes: exactly one while `with` is held, shut otherwise. */
  slot: 'ravenwing-weapons';
  /** BSData's sub-group. Its weapons stay in the list they are in as well. */
  subgroup: string;
  with: string;
}

/** A pick print offers, or bars, differently from BSData. */
export interface CruciblePagePick {
  slot: 'abilities' | 'specialisms' | 'ranged-weapons' | 'psychic-weapon' | 'pistols' | 'melee-weapons';
  name: string;
  /**
   * The datasheets print offers it to, whatever BSData hides or lists: every other one goes
   * without. Where BSData doesn't list it for one of them, the pick is made from this row.
   * Absent: whom BSData offers it to.
   */
  to?: string[];
  /** Offered only while this specialism is held. */
  with?: string;
  /** Keywords print asks for on top. */
  needs?: string[];
  /** Keywords of which print asks for one on top. */
  needsAny?: string[];
  /**
   * The BSData entry the pick is taken from, for one no datasheet entry of the character holds:
   * its weapon profiles join the unit's `weapons`. Only with `to`.
   */
  from?: string;
}

export interface CrucibleDatasheet {
  /** For messages and for the reader of this table; matching is by BSData id. */
  name: string;
  limits?: Partial<CrucibleLimits>;
  /** A specialism that changes the limits while it is held. */
  specialismLimits?: Record<string, Partial<CrucibleLimits>>;
  /** Up to `max` of these ranged weapons instead of up to one other ranged weapon. */
  instead?: { max: number; names: string[] };
  /** The only weapons it can be equipped with. */
  only?: string[];
  /** Weapons it must have: each has `min` 1 and `max` 1. */
  required?: string[];
  /** Weapons it can have one of, where the section's other datasheets aren't held to that. */
  once?: string[];
  /** Weapon groups BSData hides from this datasheet although print doesn't bar them. */
  unhidden?: ('ranged' | 'pistols')[];
  /** An ability group of BSData of which two may be held instead of one of any kind. */
  pairedAbilities?: string;
  /** A unit of this many models that each have an ability and weapons of their own. */
  splitModels?: number;
  /** Print asks nothing for further weapons, whatever BSData adds (task 20.20). */
  noStep?: true;
  /** BSData rule ids print's card has and BSData's datasheet doesn't link (task 20.20). */
  rules?: string[];
  /** Names of abilities BSData gives the datasheet and print's card doesn't. */
  without?: string[];
}

/** Keywords of print's page a pick gives or takes where BSData says otherwise (task 20.20). */
export interface CrucibleKeywordRow {
  add?: string[];
  remove?: string[];
  /** BSData's change that print doesn't have. */
  drop?: string[];
}

export interface CrucibleSection {
  /** The page's faction section. */
  section: string;
  /** By BSData datasheet id. */
  datasheets: Record<string, CrucibleDatasheet>;
  /** "Not more than one of this weapon", one of each. */
  once?: string[];
  joint?: CrucibleJoint[];
  companions?: CrucibleCompanion[];
  /** Weapons BSData lists outside its weapon groups. */
  loose?: LooseWeapon[];
  broughtChoice?: CrucibleBroughtChoice;
  page?: CruciblePagePick[];
  /** By the pick's name. */
  keywords?: Record<string, CrucibleKeywordRow>;
  /** Weapons the page says a pick brings and BSData's entry doesn't hold, by the pick's name. */
  brings?: Record<string, string[]>;
  /** Picks print allows once in an army, by name. */
  armyMax?: string[];
  /** Keywords BSData names otherwise than print: BSData's name to print's, in what a pick changes. */
  printed?: Record<string, string>;
  /**
   * BSData infoLink ids on a pick whose rule only explains the pick's text: print gives the
   * ability under a condition, so it is no ability of the model (as `EXPLAINING_RULE_LINKS`).
   */
  explains?: string[];
}

/** The "Crucible" rule, which every character's card has. */
export const CRUCIBLE_RULE_ID = '5ce6-a3cf-e871-f081';

/**
 * The page's name of a specialism or ability BSData names otherwise, by BSData entry id: the
 * option's name and its id. Weapons keep BSData's names, which the unit's `weapons` share.
 */
export const CRUCIBLE_NAMES: Record<string, string> = {
  'da0c-c8dc-5755-e0cc': 'Perfect Poise',
  '7f8e-a5d8-c980-88e5': 'Obsessive Annunciation',
  'f304-3b21-c5da-357f': 'Doom siren',
  'dc0e-8c41-40ae-e0b8': 'Glutted with Infection',
  'ce87-bab3-f153-a4b2': 'Pseudoavian Form',
  '7535-5b09-8df8-05c7': "Skyrunner's Heavy Aspect Armour",
  'd643-7189-fe30-9d40': 'Terminator Armour',
  '114a-3c12-f652-f0a6': 'Terminator Armour',
  'd252-9434-2e7b-36e6': 'Fenrisian Terminator Armour',
  '2128-65e1-ff33-27c7': 'Rot Fly',
  '5d0b-4ab7-a50f-9885': 'Juggernaut of Khorne',
  '6214-e31b-a966-ba78': 'Forwards, for Blood!',
};

export const CRUCIBLE_TABLE: CrucibleSection[] = [
  {
    section: 'Adepta Sororitas',
    datasheets: {
      '8f3c-d887-6e18-02e8': { name: 'Militant Commander' },
      '622e-1e15-13f1-601a': { name: 'Inspiring Devotee' },
      '1b8d-2b8b-084a-feba': {
        name: 'Reliquant Knight',
        instead: {
          max: 2,
          names: ['Multi-melta', 'Paragon storm bolters', 'Paragon grenade launchers', 'Heavy bolter', 'Ministorum heavy flamer'],
        },
        unhidden: ['ranged'],
      },
    },
    // The page marks only the first of the two; its builder and BSData both bar the pair.
    joint: [{ max: 1, names: ['Multi-melta', 'Ministorum heavy flamer'] }],
  },
  {
    section: 'Adeptus Custodes',
    datasheets: {
      'de0b-37e9-b9f5-d3a6': { name: 'Guardian of the Throne' },
      'c11a-f70a-2877-ed27': { name: 'Kataphraktoi Exemplar', limits: { ranged: 2 } },
      'e58d-17d4-71f8-4137': {
        name: 'Null Maiden',
        rules: ['e348-7090-3aff-ee2c'],
        only: ['Master-crafted boltgun', 'Witchseeker flamer', 'Close combat weapon', 'Executioner greatblade'],
      },
    },
    joint: [{ max: 1, names: ['Salvo launcher', 'Vertus hurricane bolter'] }],
  },
  {
    section: 'Adeptus Mechanicus',
    datasheets: {
      '18e0-96d4-7d85-2b3b': { name: 'Magos' },
      '7d17-4620-8dbf-4ef6': { name: 'Cohort Commander' },
      '6b3e-11ad-7a9d-ca5d': { name: 'Ironstrider Alpha' },
    },
    joint: [{ max: 1, names: ['Ironstrider feet', 'Taser lance', 'Twin cognis autocannon', 'Twin cognis lascannon'] }],
  },
  {
    section: 'Aeldari',
    datasheets: {
      '8e2c-2234-8595-f191': { name: 'Craftworld Warleader' },
      '915f-4ee6-3358-31ca': { name: 'Skyrunner' },
      '5578-f918-6e88-3d0e': {
        name: 'Ghost Warrior',
        instead: { max: 4, names: ['Bright Lance', 'Flamer', 'Shuriken Catapult', 'Starcannon'] },
        unhidden: ['pistols'],
      },
    },
    joint: [{ max: 2, names: ['Bright Lance', 'Missile Launcher', 'Scatter Laser', 'Shuriken Cannon', 'Starcannon'] }],
  },
  {
    section: 'Astra Militarum',
    datasheets: {
      '4fc5-184d-b305-3551': { name: 'Front-line Commander' },
      '7280-8daf-312a-b01d': { name: "Augmented Bone 'Ead", unhidden: ['pistols'] },
      'a040-9715-5d3a-52af': { name: 'Sentinel Commander', unhidden: ['pistols'] },
    },
  },
  {
    section: 'Chaos Daemons',
    // World Eaters lacks the god's Faction keyword on these three.
    keywords: { 'Daemon of Blood': { add: ['Blood Legions'] } },
    datasheets: {
      '3a39-0b56-25e0-eff8': { name: 'Daemonic Herald' },
      '8597-d6dd-511e-80ae': { name: 'Daemonic Charioteer' },
      '3594-bf68-4a46-fbf8': { name: 'Immortal Champion' },
    },
    // Collar of Khorne and Swallow Energy: "against Psychic Attacks".
    explains: ['ebf4-91be-f643-b7e0', 'fbdf-c3cb-dac4-dd9c'],
    once: [
      'Acidic maw',
      "Attendant's hellblades",
      'Bladed axle',
      'Foul mouthparts',
      "Juggernaut's bladed horn",
      'Lashing tongue',
      'Screamer bites',
      'Seeker tongues',
    ],
    page: [{ slot: 'abilities', name: 'Rage-fuelled Strength', needs: ['Infantry'] }],
  },
  {
    section: 'Chaos Space Marines',
    datasheets: {
      'b9a4-a9c4-5f8d-ed3a': { name: 'Exalted Champion' },
      'b6c0-4be6-7487-73dc': { name: 'Sorcerous Champion' },
      '9573-8b24-3796-d9d9': { name: 'Soul Forge Tyrant', limits: { ranged: 2, melee: 3 } },
    },
    joint: [{ max: 1, names: ['Baleflamer', 'Helstalker autocannon'] }],
  },
  {
    section: 'Death Guard',
    datasheets: {
      'd037-162a-ac85-9c88': { name: 'Plague Sorcerer' },
      '89d8-7e90-be47-59b6': { name: 'Plague Lord' },
      'fa2a-1b44-a513-318d': { name: 'Tri-lobe Vectors', splitModels: 3, rules: ['ea42-7d15-fd81-73d6'] },
    },
    page: [
      {
        slot: 'melee-weapons',
        name: 'Cursed plague bell',
        to: ['Plague Sorcerer', 'Plague Lord', 'Tri-lobe Vectors'],
        from: 'c5c6-f655-f2f-90b',
      },
    ],
  },
  {
    section: 'Drukhari',
    keywords: {
      Jetbike: { drop: ['Infantry'] },
      Skyboard: { drop: ['Infantry'] },
    },
    datasheets: {
      '62f8-6a75-5ffb-e83b': { name: 'Archtormentor' },
      'b5a1-7e2b-7a1d-bbda': { name: 'Flesh Crafter' },
    },
  },
  {
    section: "Emperor's Children",
    datasheets: {
      'eeac-c9b8-3904-11a5': { name: 'Excruciator' },
      'cc4d-41d6-dfea-414f': { name: 'Champion of Excess' },
      '2334-eccf-6ea5-562e': { name: 'Flawless Champion' },
    },
    page: [
      {
        slot: 'ranged-weapons',
        name: 'Meltagun',
        to: ['Excruciator', 'Champion of Excess', 'Flawless Champion'],
        from: 'b717-8754-263b-3a20',
      },
    ],
  },
  {
    section: 'Genestealer Cults',
    datasheets: {
      '0f8d-ba1b-c2cf-c8e7': { name: 'Cult Insurrectionist', limits: { pistols: 3, melee: 3 } },
      '5138-978e-c8e6-b90c': { name: 'Cult Guerrilla', limits: { pistols: 3, melee: 3 } },
      '678c-b59c-f85d-0a43': { name: 'Voice of the Patriarch', limits: { pistols: 3, melee: 3 } },
    },
    once: ['Toxin injector claw'],
  },
  {
    section: 'Grey Knights',
    // Sanctic Hood: "against Psychic Attacks".
    explains: ['103d-ff8a-b80d-e848'],
    datasheets: {
      '9782-7a59-9b65-21e4': { name: 'Champion of Titan' },
      '2a2d-1f49-9373-4084': { name: 'Venerable Daemon Slayer', limits: { ranged: 2 }, unhidden: ['pistols'] },
      'e60e-8ccf-41b2-292e': { name: 'Dreadknight Champion', limits: { ranged: 3 }, unhidden: ['pistols'] },
    },
    joint: [
      {
        max: 2,
        once: true,
        names: ['Assault cannon', 'Gatling psilencer', 'Heavy incinerator', 'Heavy plasma cannon', 'Heavy psycannon', 'Sublimator', 'Twin lascannon'],
      },
    ],
  },
  {
    section: 'Imperial Agents',
    datasheets: {
      '90e0-c5a9-17c5-fba4': { name: 'Martial Agent' },
      '9a75-f3a2-bff5-9f08': { name: 'Deathwatch Agent' },
      '2b47-b5e8-b297-7bd8': { name: 'Enthroned Agent', limits: { ranged: 2 } },
    },
    page: [{ slot: 'abilities', name: 'High-handed Authority', to: ['Deathwatch Agent', 'Enthroned Agent', 'Martial Agent'] }],
    printed: { 'Agents of the Imperium': 'Imperial Agents' },
  },
  {
    section: 'Leagues of Votann',
    datasheets: {
      '0039-5b91-2e96-0e08': { name: 'Living Ancestor' },
      '05b6-7622-edbe-7a9a': { name: 'Kinhost Commander' },
      '4eaf-78d5-9195-0e36': { name: 'Steeljack Elder' },
    },
    page: [
      { slot: 'pistols', name: 'Bolt revolver', to: ['Steeljack Elder'] },
      { slot: 'ranged-weapons', name: 'Exo-armour grenade launcher', to: ['Kinhost Commander'], with: 'Exoarmour' },
    ],
  },
  {
    section: 'Necrons',
    datasheets: {
      'be60-a5ae-6c7c-df47': { name: 'Dynastic Conqueror' },
      'e884-dd7a-a1cd-bad8': { name: 'Hyperscientist', pairedAbilities: 'Cryptek Abilities' },
      '50cd-aa29-f506-8ed1': { name: 'Triarchal Overseer', limits: { ranged: 2 } },
    },
  },
  {
    section: 'Orks',
    // Dok's Toolz: "while this model is leading a unit".
    explains: ['ad6e-4a10-70e5-572a'],
    datasheets: {
      '2ba9-e97a-909d-3ac5': { name: 'Hordeboss' },
      '54de-2004-bbc1-3ac6': { name: 'Warphead' },
      '6a69-8e75-49ae-408f': {
        name: 'Upstart Gretchin',
        only: ['Grot blasta', 'Attack squig', 'Close combat weapon'],
        // Its own ability gives both only while it leads a unit.
        without: ['Infiltrators', 'Stealth'],
        required: ['Close combat weapon'],
        once: ['Attack squig'],
      },
    },
    once: ['Saddlegit weapons'],
  },
  {
    section: "T'au Empire",
    datasheets: {
      '2e61-8399-60bf-1c85': { name: "Shas'nel" },
      'ed9c-6a08-c915-c757': {
        name: 'Battlesuit Veteran',
        specialismLimits: { 'Broadside Battlesuit': { ranged: 3 } },
        unhidden: ['pistols'],
      },
      '86c3-1150-ef4d-d870': { name: 'Kinband Champion' },
    },
    companions: [{ weapon: 'Semi-automatic grenade launcher', with: 'Pulse carbine' }],
  },
  {
    section: 'Thousand Sons',
    datasheets: {
      '8e43-1b14-4d87-7d17': { name: 'Magister' },
      'd288-821d-7fef-f3ae': { name: 'Brayherd Chieftain', without: ['Cabal of Sorcerers'] },
      'f75a-a5e6-f478-6f55': { name: 'Brayherd Shaman' },
    },
  },
  {
    section: 'Tyranids',
    datasheets: {
      '527c-d3c6-c620-c7c6': { name: 'Node Organism' },
      '6f46-0c77-acd0-3f5d': { name: 'Prime Organism', limits: { ranged: 2 } },
      'a89f-8ad1-3d79-174f': { name: 'Macro Organism' },
    },
    // BSData hides these three in a Genestealer Cults army.
    page: [
      { slot: 'specialisms', name: 'Armoured Shell', to: ['Macro Organism'] },
      { slot: 'specialisms', name: 'Floating Horror', to: ['Node Organism'] },
      { slot: 'specialisms', name: 'Leader-beast', to: ['Macro Organism', 'Node Organism', 'Prime Organism'] },
    ],
  },
  {
    section: 'World Eaters',
    datasheets: {
      '85e5-721a-d505-3881': { name: 'Butcherlord' },
      '71ad-8562-f833-5872': { name: 'Eight-blessed Lord' },
      '544e-3db3-4878-3db3': { name: 'Bloodcult Champion' },
    },
  },
  {
    section: 'Space Marines',
    datasheets: {
      '74ba-6762-ef01-32d6': { name: 'Champion of the Chapter' },
      '0385-0e03-0eac-d91c': { name: 'Librarius Adept' },
      '3fe2-9d72-8251-adb4': { name: 'Venerable Battle-Brother', noStep: true },
    },
    once: ['Astartes Grenade Launcher', 'Black Sword'],
    armyMax: ['Black Sword'],
    keywords: {
      'Terminator Armour': { remove: ['Tacticus'], drop: ['Deathwing'] },
      'Fenrisian Terminator Armour': { remove: ['Tacticus'] },
      'Mk X Gravis Armour': { remove: ['Tacticus'] },
      'Heavy Jump Pack and Mk X Gravis Armour': { remove: ['Tacticus'] },
      'Mk X Phobos Armour': { remove: ['Tacticus'] },
      'Raider-pattern Bike': { remove: ['Infantry', 'Tacticus'] },
      'Ravenwing Bike': { remove: ['Infantry', 'Tacticus'] },
      'Thunderwolf Mount': { remove: ['Infantry'] },
    },
    brings: {
      'Raider-pattern Bike': ['Twin bolt rifle'],
      'Thunderwolf Mount': ['Teeth and claws'],
    },
    loose: [{ name: 'Twin bolt rifle', slot: 'ranged-weapons' }, { name: 'Teeth and claws' }],
    broughtChoice: { slot: 'ravenwing-weapons', subgroup: 'Ravenwing Weapons', with: 'Ravenwing Bike' },
    page: [
      { slot: 'ranged-weapons', name: 'Twin bolt rifle', to: ['Champion of the Chapter', 'Librarius Adept'], needs: ['Mounted'] },
      { slot: 'abilities', name: 'Armour of Faith', needsAny: ['Infantry', 'Mounted'] },
      // The Venerable Librarian's additional weapon.
      {
        slot: 'psychic-weapon',
        name: 'Smite',
        to: ['Venerable Battle-Brother'],
        with: 'Venerable Librarian',
        from: '4aaa-f353-5fa5-fd92',
      },
    ],
  },
];

// An invented unit as each of the four sources would hold it, for the tests. A "Keeper Watch":
// one Warden and two to four Keepers.

import type { GdcUnit } from '../gdc';
import type { GwUnit } from '../gwPage';
import type { JsonObject } from '../json';
import type { KdcUnit } from '../kdc';
import type { OfficialUnit } from '../official';
import type { CsvRow } from '../csv';
import type { WahaUnit } from '../wahapedia';

export function gwCard(change: Partial<GwUnit> = {}): GwUnit {
  const line = (squad: string, points: number) => ({
    key: squad,
    squad,
    points,
    change: null,
    price: `${points} pts`,
  });
  return {
    id: 'official-1',
    name: 'KEEPER WATCH',
    page: 'orks',
    section: '',
    area: 'units',
    legends: false,
    changeMark: '',
    headerColour: 'slate-500',
    costBlocks: [
      {
        key: 'a',
        heading: 'YOUR 1ST TO 2ND UNITS COST',
        copies: { from: 1, to: 2 },
        lines: [line('1 Warden, 2 Keepers', 70), line('1 Warden, 4 Keepers', 120)],
      },
      {
        key: 'b',
        heading: 'YOUR 3RD + UNIT COSTS',
        copies: { from: 3, to: null },
        lines: [line('1 Warden, 2 Keepers', 80), line('1 Warden, 4 Keepers', 130)],
      },
    ],
    wargear: [
      {
        id: 'paid-1',
        label: 'per Tin Lamp',
        item: 'Tin Lamp',
        points: 3,
        change: null,
        price: '3 pts',
      },
    ],
    leader: [],
    support: [],
    notices: [],
    unknownBlocks: [],
    ...change,
  };
}

export function officialUnit(change: Partial<GwUnit> = {}): OfficialUnit {
  const card = gwCard(change);
  return {
    id: card.id,
    name: card.name,
    faction: card.page,
    legends: card.legends,
    listings: [card],
  };
}

const profile = (name: string, save: number, invuln: number | null = null): JsonObject => ({
  name,
  M: 5,
  T: 3,
  Sv: save,
  W: 1,
  Ld: 7,
  OC: 1,
  invuln_sv: invuln,
});

const kdcWeapon = (id: string, name: string, stats: JsonObject, range: number | 'Melee') => ({
  id,
  name,
  type: range === 'Melee' ? 'melee' : 'ranged',
  profiles: [{ name, range, stats, keywords: [{ keyword_id: 'torrent' }] }],
});

export function kdcUnit(change: Partial<KdcUnit> = {}): KdcUnit {
  const lamp = { A: 2, S: 4, AP: -1, D: 1, BS: 3 };
  return {
    folder: 'orks',
    id: 'keeper-watch',
    name: 'Keeper Watch',
    officialIds: ['official-1'],
    externalRefs: [],
    profiles: [profile('Keeper', 4)],
    points: [],
    modelCount: { min: 3, max: 5 },
    keywords: ['Infantry'],
    factionKeywords: ['Orks'],
    record: {},
    compositions: [
      {
        unit_id: 'keeper-watch',
        models: [
          {
            name: 'Warden',
            profile_name: 'Keeper',
            min: 1,
            max: 1,
            default_weapon_ids: ['staff'],
          },
          { name: 'Keeper', min: 2, max: 4, default_weapon_ids: ['tin-lamp', 'tin-lamp'] },
        ],
        loadout: {
          limits: [],
          slots: [],
          uniform: [],
        },
      },
    ],
    wargearOptions: [
      {
        id: 'o1',
        unit_id: 'keeper-watch',
        replaces: ['staff'],
        replacement: ['wand'],
        model_constraint: { model_name: 'Warden', any_number: true },
      },
    ],
    wargear: [],
    weapons: [
      kdcWeapon('staff', 'Staff', { A: 3, S: 5, AP: 0, D: 2, WS: 3 }, 'Melee'),
      kdcWeapon('wand', 'Wand', { A: 1, S: 2, AP: 0, D: 1, WS: 4 }, 'Melee'),
      kdcWeapon('tin-lamp', 'Tin lamp', lamp, 9),
    ],
    abilities: [],
    leaderAttachments: [],
    unresolved: [],
    ...change,
  };
}

const gdcWeapon = (
  name: string,
  range: string,
  a: string,
  skill: string,
  s: string,
  d: string
) => ({
  profiles: [
    {
      name,
      range,
      attacks: a,
      skill,
      strength: s,
      ap: range === 'Melee' ? '0' : '-1',
      damage: d,
      keywords: ['TORRENT'],
    },
  ],
});

export function gdcUnit(card: JsonObject = {}): GdcUnit {
  return {
    file: 'orks',
    id: 'g1',
    name: 'Keeper Watch',
    factionId: 'f',
    factions: ['Orks'],
    points: [],
    additionalCost: null,
    card: {
      keywords: ['Infantry'],
      composition: ['\u2022 1 Warden model', '\u2022 2-4 Keeper models'],
      loadout: 'The Warden is equipped with: 1 Staff.\nEvery Keeper is equipped with: 2 Tin Lamp.',
      stats: [{ name: 'Keeper', m: '5"', t: '3', sv: '4+', w: '1', ld: '7+', oc: '1' }],
      rangedWeapons: [gdcWeapon('Tin Lamp', '9"', '2', '3+', '4', '1')],
      meleeWeapons: [
        gdcWeapon('Staff', 'Melee', '3', '3+', '5', '2'),
        gdcWeapon('Wand', 'Melee', '1', '4+', '2', '1'),
      ],
      wargear: ['The Warden can have their Staff replaced with 1 Wand.'],
      abilities: {
        other: [{ name: 'Glow', description: 'This unit <b>glows</b>.' }],
      },
      ...card,
    },
  };
}

const row = (fields: Record<string, string>): CsvRow => fields;

export function wahaUnit(change: Partial<WahaUnit> = {}): WahaUnit {
  const model = (name: string) =>
    row({
      name,
      M: '5"',
      T: '3',
      Sv: '4+',
      inv_sv: '-',
      inv_sv_descr: '',
      W: '1',
      Ld: '7+',
      OC: '1',
    });
  const weapon = (name: string, range: string, a: string, skill: string, s: string, d: string) =>
    row({
      name,
      range,
      type: range === 'Melee' ? 'Melee' : 'Ranged',
      A: a,
      BS_WS: skill,
      S: s,
      AP: range === 'Melee' ? '0' : '-1',
      D: d,
      description: 'Torrent',
    });
  return {
    id: 'w1',
    name: 'Keeper Watch',
    factionId: 'ORK',
    sourceName: 'Book',
    legends: false,
    keywords: [
      { keyword: 'Infantry', model: '', faction: false },
      { keyword: 'Orks', model: '', faction: true },
    ],
    sheet: row({
      loadout:
        'The Warden is equipped with: 1 Staff.<br>Every Keeper is equipped with: 2 Tin Lamp.',
      damaged_w: '',
      transport: '',
    }),
    models: [model('Warden'), model('Keeper')],
    wargear: [
      weapon('Tin Lamp', '9', '2', '3', '4', '1'),
      weapon('Staff', 'Melee', '3', '3', '5', '2'),
      weapon('Wand', 'Melee', '1', '4', '2', '1'),
    ],
    abilities: [
      {
        row: row({
          type: 'Datasheet',
          name: 'Glow',
          description: 'This unit glows.',
          parameter: '',
        }),
        ability: null,
      },
    ],
    options: [row({ description: 'The Warden can have their Staff replaced with 1 Wand.' })],
    composition: [
      row({ description: '1 Warden model' }),
      row({ description: '2-4 Keeper models' }),
    ],
    costRows: [],
    costs: [],
    leads: [],
    ...change,
  };
}

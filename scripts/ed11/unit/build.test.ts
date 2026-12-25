import { describe, expect, it } from 'vitest';
import type { MatchResult } from '../match';
import { buildUnit } from './build';
import type { UnitInput } from './build';
import { buildFactions, unitSlugs } from './faction';
import type { FactionInput } from './faction';
import { uncovered } from './nulls';
import { parseRulings } from './rulings';
import type { Ruling } from './rulings';
import { gdcUnit, gwCard, kdcUnit, officialUnit, wahaUnit } from './unitFixture';

const input = (change: Partial<UnitInput> = {}): UnitInput => ({
  official: officialUnit(),
  id: 'keeper-watch',
  kdc: kdcUnit(),
  gdc: gdcUnit(),
  waha: wahaUnit(),
  ...change,
});

const build = (change: Partial<UnitInput> = {}, rulings: Ruling[] = []) => {
  const unit = input(change);
  return buildUnit(unit, { official: [unit.official], slugs: new Map(), rulings });
};

const kinds = (built: ReturnType<typeof build>, category: string): string[] =>
  built.findings.list.filter((f) => f.category === category).map((f) => `${f.kind} ${f.path}`);

const oneStat = (sv: string) => ({ name: 'Keeper', m: '5', t: '3', sv, w: '1', ld: '7', oc: '1' });

describe('buildUnit', () => {
  it('has no gaps when the sources agree, whatever their notation', () => {
    const built = build();
    expect(kinds(built, 'gap')).toEqual([]);
    expect(uncovered(built.record, built.findings.list)).toEqual([]);
  });

  it('gives a model that borrows a statline, and one with its own row, the right one', () => {
    const { record } = build();
    expect(record.models).toEqual([
      { id: 'warden', name: 'Warden', min: 1, max: 1, statlineId: 'warden' },
      { id: 'keeper', name: 'Keeper', min: 2, max: 4, statlineId: 'keeper' },
    ]);
    expect(record.statlines.map((s) => [s.id, s.save])).toEqual([
      ['warden', 4],
      ['keeper', 4],
    ]);
  });

  it('shares one statline between models when no source tells them apart', () => {
    const waha = wahaUnit();
    const { record } = build({ waha: { ...waha, models: [waha.models[1]] } });
    expect(record.statlines).toHaveLength(1);
    expect(record.models.map((m) => m.statlineId)).toEqual(['warden', 'warden']);
  });

  it('reads mixed squad sizes and copy brackets from the official card', () => {
    const { record } = build();
    expect(record.squadSizes.map((s) => s.composition)).toEqual([
      { warden: 1, keeper: 2 },
      { warden: 1, keeper: 4 },
    ]);
    expect(
      record.copyPointTiers.map((b) => [b.minCopy, b.maxCopy, b.pointTiers.map((t) => t.points)])
    ).toEqual([
      [1, 2, [70, 120]],
      [3, undefined, [80, 130]],
    ]);
  });

  it('tells two squads of one size apart by their make-up', () => {
    const card = gwCard();
    card.costBlocks = [
      {
        ...card.costBlocks[0],
        lines: ['1 Warden, 4 Keepers', '2 Wardens, 3 Keepers'].map((squad, i) => ({
          key: squad,
          squad,
          points: 90 + i,
          change: null,
          price: '',
        })),
      },
    ];
    const { record } = build({ official: { ...officialUnit(), listings: [card] } });
    expect(record.copyPointTiers[0].pointTiers.map((t) => [t.composition, t.points])).toEqual([
      [{ warden: 1, keeper: 4 }, 90],
      [{ warden: 2, keeper: 3 }, 91],
    ]);
  });

  it('counts the paid items a unit starts with, for each squad size', () => {
    const { record } = build();
    expect(record.paidWargear[0]).toMatchObject({
      id: 'tin-lamp',
      points: 3,
      itemIds: ['tin-lamp'],
      defaultPerModel: [{ modelId: 'keeper', count: 2 }],
      defaultCopies: [4, 8],
    });
  });

  it('keeps a Legends unit with no structured record, and lists what is missing', () => {
    const built = build({ official: officialUnit({ legends: true, area: 'legends' }), kdc: null });
    expect(built.record.legends).toBe(true);
    expect(built.record.wargear.structured).toBeNull();
    expect(built.findings.list.find((f) => f.kind === 'no-structured-wargear')?.detail).toBe(
      '40kdc has no entry for this unit, and only it gives these rules as data; ' +
        'the printed text is kept'
    );
    expect(built.record.wargear.printed.options).toHaveLength(1);
    expect(built.record.paidWargear[0].defaultCopies).toEqual([null, null]);
    expect(kinds(built, 'gap')).toEqual(
      expect.arrayContaining([
        'no-record sourceRefs.kdc',
        'no-structured-wargear wargear.structured',
      ])
    );
    expect(uncovered(built.record, built.findings.list)).toEqual([]);
  });

  it('says no swap is printed for a unit 40kdc lacks that has none', () => {
    const { record, findings } = build({ kdc: null, gdc: gdcUnit({ wargear: [] }) });
    expect(record.wargear.printed.options).toEqual([]);
    expect(findings.list.filter((f) => f.path === 'wargear.structured')).toEqual([
      {
        category: 'gap',
        kind: 'no-structured-loadout',
        path: 'wargear.structured',
        detail:
          '40kdc has no entry for this unit; no weapon swap is printed for it, ' +
          'and the printed starting equipment is kept',
      },
    ]);
  });

  it('says no source prints the equipment when a unit 40kdc lacks has none printed', () => {
    const { record, findings } = build({ kdc: null, gdc: null, waha: null });
    expect(record.wargear.printed).toMatchObject({ options: [], loadout: [] });
    expect(findings.list.filter((f) => f.path === 'wargear.structured')).toMatchObject([
      {
        kind: 'no-structured-loadout',
        detail: '40kdc has no entry for this unit, and no source prints its equipment',
      },
    ]);
  });

  it('lists a weapon row one source lacks, and leaves a single-source one unknown', () => {
    const waha = wahaUnit();
    const without = build({ waha: { ...waha, wargear: waha.wargear.slice(1) } });
    expect(kinds(without, 'disagreement')).toContain('weapon-missing weapons[tin-lamp]');
    expect(without.record.weapons.find((w) => w.id === 'tin-lamp')!.strength).toBe(4);

    const extra = { ...waha.wargear[1], name: 'Rake' };
    const alone = build({ waha: { ...waha, wargear: [...waha.wargear, extra] } });
    expect(alone.record.weapons.find((w) => w.id === 'rake')).toMatchObject({ strength: null });
    expect(kinds(alone, 'gap')).toContain('weapon-single-source weapons[rake]');
    expect(uncovered(alone.record, alone.findings.list)).toEqual([]);
  });

  it('lists a model row one source lacks', () => {
    const waha = wahaUnit();
    const built = build({ waha: { ...waha, composition: waha.composition.slice(1) } });
    expect(kinds(built, 'disagreement')).toContain('model-missing models[warden]');
  });

  it('votes a save down when one source drops it, and keeps a condition', () => {
    const plain = build({
      gdc: gdcUnit({ abilities: { invul: { value: '5+' } } }),
      waha: wahaUnit({ models: wahaUnit().models.map((m) => ({ ...m, inv_sv: '5' })) }),
    });
    expect(plain.record.statlines[0].invulnerableSave).toBe(5);
    expect(plain.findings.list.find((f) => f.kind === 'invulnerable-save')).toMatchObject({
      odd: ['kdc'],
    });

    const conditional = build({
      gdc: gdcUnit({ abilities: { invul: { value: '5+', info: '*Against arrows*' } } }),
    });
    const [first] = conditional.record.statlines;
    // Only one source gives it: the others are silent about a conditional save, or say none.
    expect(first.invulnerableSaveCondition).toBe('Against arrows');
    expect(first.invulnerableSave).toBeNull();
    const found = conditional.findings.list.find((f) => f.kind === 'invulnerable-save');
    expect(found?.values).toMatchObject({ kdc: 'silent', gdc: '5 (Against arrows)' });
    expect(uncovered(conditional.record, conditional.findings.list)).toEqual([]);
  });

  it('leaves a value two sources dispute unknown, until a ruling settles it', () => {
    const change = { kdc: null, gdc: gdcUnit({ stats: [oneStat('3+')] }) };
    expect(build(change).record.statlines.find((s) => s.id === 'keeper')!.save).toBeNull();

    const rulings = parseRulings(
      JSON.stringify({
        rulings: [
          {
            unit: 'official-1',
            field: 'statlines[keeper].save',
            value: 3,
            source: 's',
            reason: 'r',
          },
        ],
      }),
      'rulings.json'
    );
    const ruled = build(change, rulings);
    expect(ruled.record.statlines.find((s) => s.id === 'keeper')!.save).toBe(3);
  });

  it('keeps weapons only added models have apart from the rest', () => {
    const kdc = kdcUnit();
    const composition = {
      ...kdc.compositions[0],
      added_models: [{ name: 'Lantern Imp', default_weapon_ids: ['claws'] }],
    };
    const claws = {
      id: 'claws',
      name: 'Claws',
      profiles: [{ name: 'Claws', range: 'Melee', stats: { A: 1, S: 1, AP: 0, D: 1, WS: 5 } }],
    };
    const { record } = build({
      kdc: { ...kdc, compositions: [composition], weapons: [...kdc.weapons, claws] },
    });
    expect(record.addedModelWeapons?.map((w) => w.id)).toEqual(['claws']);
    expect(record.weapons.map((w) => w.id)).not.toContain('claws');
    expect(record.addedModels).toEqual([
      { id: 'lantern-imp', name: 'Lantern Imp', weaponIds: ['claws'] },
    ]);
  });

  it('leaves out a min or max of an added model that is null, and keeps a 0', () => {
    const kdc = kdcUnit();
    const added = (name: string, min: number | null, max: number | null) => ({
      name,
      min,
      max,
      default_weapon_ids: [],
    });
    const composition = {
      ...kdc.compositions[0],
      added_models: [added('Lantern Imp', null, null), added('Wick Imp', 0, 2)],
    };
    const { record } = build({ kdc: { ...kdc, compositions: [composition] } });
    expect(record.addedModels).toEqual([
      { id: 'lantern-imp', name: 'Lantern Imp', weaponIds: [] },
      { id: 'wick-imp', name: 'Wick Imp', min: 0, max: 2, weaponIds: [] },
    ]);
  });

  it('lists a limit the printed text has and the structured data lacks', () => {
    // One text source, so that only it and the data are compared.
    const built = build({
      waha: null,
      gdc: gdcUnit({
        wargear: [
          'The Warden can have their Staff replaced with 1 Wand.',
          'For every 4 models in this unit, 1 Keeper model can have their Tin Lamp replaced with 1 Wand.',
        ],
      }),
    });
    expect(kinds(built, 'disagreement')).toEqual(['wargear-option wargear.structured']);

    const kdc = kdcUnit();
    const open = {
      id: 'o2',
      replaces: ['tin-lamp'],
      replacement: ['wand'],
      model_constraint: { model_name: 'Keeper', any_number: true },
    };
    const limited = build({
      waha: null,
      kdc: { ...kdc, wargearOptions: [...kdc.wargearOptions, open] },
      gdc: gdcUnit({
        wargear: [
          'The Warden can have their Staff replaced with 1 Wand.',
          'For every 4 models in this unit, 1 Keeper model can have their Tin Lamp replaced with 1 Wand.',
        ],
      }),
    });
    expect(kinds(limited, 'disagreement')).toEqual(['wargear-limit wargear.structured']);
  });

  it('lists a different starting loadout', () => {
    const built = build({
      gdc: gdcUnit({
        loadout: 'The Warden is equipped with: 1 Wand.\nEvery Keeper is equipped with: 2 Tin Lamp.',
      }),
    });
    expect(kinds(built, 'disagreement')).toContain('wargear-default wargear.structured.defaults');
  });

  it('resolves links within the faction, elsewhere, or not at all', () => {
    const unit = input({
      official: officialUnit({ leader: ['LAMP BEARERS', 'FAR COUSINS', 'NOBODY'] }),
    });
    const other = (id: string, name: string, faction: string) => ({
      ...officialUnit(),
      id,
      name,
      faction,
    });
    const official = [
      unit.official,
      other('o2', 'LAMP BEARERS', 'orks'),
      other('o3', 'LAMP BEARERS', 'necrons'),
      other('o4', 'FAR COUSINS', 'necrons'),
    ];
    const built = buildUnit(unit, { official, slugs: unitSlugs(official), rulings: [] });
    expect(built.record.leader.map((l) => [l.targetOfficialId, l.targetFaction])).toEqual([
      ['o2', 'orks'],
      ['o4', 'necrons'],
      [null, null],
    ]);
    expect(kinds(built, 'gap')).toEqual(['link-target leader[2]']);
    expect(kinds(built, 'note')).toContain('link-other-faction leader[1]');
  });
});

describe('the unit record', () => {
  it('keeps a printed starting sentence character for character', () => {
    const sentence = 'Every Keeper is equipped with: 1 Tin\u2011hook.';
    const gdc = gdcUnit();
    const { record } = build({ gdc: { ...gdc, card: { ...gdc.card, loadout: sentence } } });
    expect(record.wargear.printed.loadout).toContain(sentence);
  });

  it('lists both keyword lists before both unresolved lists', () => {
    const gdc = gdcUnit();
    const card = { ...gdc.card, keywords: ['Lantern'] };
    const { record } = build({ gdc: { ...gdc, card, factions: ['Moth'] }, waha: null });
    expect(Object.keys(record).filter((key) => /keywords$/i.test(key))).toEqual([
      'keywords',
      'factionKeywords',
      'unresolvedKeywords',
      'unresolvedFactionKeywords',
    ]);
  });
});

describe('a ruling in the report', () => {
  const rule = (field: string, value: number) =>
    parseRulings(
      JSON.stringify({
        rulings: [{ unit: 'official-1', field, value, source: 'page 2', reason: 'It says so.' }],
      }),
      'rulings.json'
    );

  it('lists a ruling that was applied, with its value, reason and source', () => {
    const built = build({}, rule('models[keeper].max', 6));
    expect(built.record.models[1].max).toBe(6);
    expect(built.findings.list.filter((f) => f.kind === 'ruling-applied')).toEqual([
      {
        category: 'note',
        kind: 'ruling-applied',
        path: 'models[keeper].max',
        detail: 'set to "6" by rulings.json. It says so. Source: page 2',
      },
    ]);
  });

  it('does not list a ruling nothing used', () => {
    const built = build({}, rule('models[nobody].max', 6));
    expect(kinds(built, 'note').filter((k) => k.startsWith('ruling'))).toEqual([]);
  });
});

describe('a hand-confirmed wargear name', () => {
  const card = gdcUnit().card;
  const gdc = gdcUnit({
    loadout: String(card.loadout).replace('1 Staff', '1 Long Pole'),
  });
  const name = { unit: 'official-1', printed: 'Long Pole', name: 'Staff', reason: 'Same.' };
  const run = (unit: string) => {
    const change = input({ gdc, waha: null });
    return buildUnit(change, {
      official: [change.official],
      slugs: new Map(),
      rulings: [],
      wargearNames: [{ ...name, unit }],
    });
  };

  it('applies to the unit it names and to no other', () => {
    const differs = 'wargear-default wargear.structured.defaults';
    expect(kinds(run('official-1'), 'disagreement')).not.toContain(differs);
    expect(kinds(run('official-2'), 'disagreement')).toContain(differs);
  });
});

describe('buildFactions', () => {
  it('notes a wargear name no built unit used', () => {
    const { items } = buildFactions(
      {
        match: { units: [] } as unknown as MatchResult,
        official: [],
        kdc: [],
        gdc: [],
        waha: [],
        updates: {},
        rulings: [],
        wargearNames: [{ unit: 'u9', printed: 'Pole', name: 'Staff', reason: 'r' }],
      },
      []
    );
    expect(items.map((i) => [i.kind, i.detail])).toEqual([
      ['wargear-name-unused', 'no built unit used the wargear name u9 "Pole"'],
    ]);
  });
});

describe('buildUnit with an item cap under a name two rows share', () => {
  it('counts it in the comparison for the row the swap is made on', () => {
    const row = (name: string, weapon: string, min: number) => ({
      name,
      min,
      max: min,
      default_weapon_ids: [weapon],
    });
    const slot = { model: 'Keeper', picks: 1, choices: [[{ id: 'flag', count: 1 }]] };
    const kdc = kdcUnit({
      compositions: [
        {
          models: [row('Keeper', 'staff', 1), row('Keeper', 'wand', 2)],
          loadout: {
            slots: [slot],
            // Three models in all, so the cap is not one for each model.
            stock: [{ model: 'Keeper', models: 3, items: [] }],
            options: [{ model: 'Keeper', id: 'flag', input: 'checkbox', default: 0 }],
          },
        },
      ],
      wargear: [{ id: 'flag', name: 'Flag' }],
      wargearOptions: [
        {
          id: 'o1',
          replaces: ['wand'],
          replacement: ['flag'],
          model_constraint: { model_name: 'Keeper', any_number: true },
        },
      ],
    });
    const sentence = 'Any number of Keeper models can each have their Wand replaced with 1 Flag.';
    const { record, findings } = build({ kdc, gdc: gdcUnit({ wargear: [sentence] }), waha: null });
    // The unit file gives the cap to the first of the rows.
    expect(record.wargear.structured?.itemCaps.map((c) => c.modelId)).toEqual(['keeper']);
    expect(findings.list.find((f) => f.kind === 'wargear-limit')?.values).toEqual({
      kdc: 'at most 1',
      gdc: 'no limit',
    });
  });
});

describe('buildUnit with rulings stored', () => {
  const ruled = (field: string, value: string): Ruling =>
    parseRulings(
      JSON.stringify({
        rulings: [{ unit: 'official-1', field, value, source: 's', reason: 'r' }],
      }),
      'rulings.json'
    )[0];

  it('keeps a movement with a "+" as that text', () => {
    const { record } = build({}, [ruled('statlines[keeper].movement', '20+')]);
    expect(record.statlines.find((s) => s.id === 'keeper')?.movement).toBe('20+');
  });

  it.each(['N/A', '-'])('omits a skill ruled "%s"', (value) => {
    const { record, findings } = build({}, [ruled('weapons[staff].skill', value)]);
    const staff = record.weapons.find((w) => w.id === 'staff')!;
    expect(staff).not.toHaveProperty('weaponSkill');
    expect(staff).not.toHaveProperty('ballisticSkill');
    expect(uncovered(record, findings.list)).toEqual([]);
    expect(findings.list.find((f) => f.kind === 'ruling-applied')?.detail).toContain(
      `set to "${value}"`
    );
  });
});

describe('buildFactions with rulings', () => {
  const ruling = (field: string, value: string | number, unit = 'official-1'): Ruling => ({
    unit,
    field,
    value,
    source: 's',
    reason: 'r',
  });
  const run = (rulings: Ruling[], change: Partial<FactionInput> = {}) => {
    const official = officialUnit();
    const match = (ref: string) => ({ status: 'matched', refs: [ref] });
    const unit = {
      unit: official,
      matches: { kdc: match('orks/keeper-watch'), gdc: match('orks:g1'), wahapedia: match('w1') },
    };
    return buildFactions(
      {
        match: { units: [unit] } as unknown as MatchResult,
        official: [official],
        kdc: [kdcUnit()],
        gdc: [gdcUnit()],
        waha: [wahaUnit()],
        updates: {},
        rulings,
        ...change,
      },
      ['orks']
    ).items;
  };
  const about = (items: ReturnType<typeof run>, kind: string) =>
    items
      .filter((i) => i.kind === kind)
      .map((i) => [i.faction, i.unit, i.unitName, i.path, i.detail]);

  it('notes a ruling applied to a unit, with its field', () => {
    expect(about(run([ruling('statlines[keeper].save', 3)]), 'ruling-applied')).toEqual([
      [
        'orks',
        'keeper-watch',
        'Keeper Watch',
        'statlines[keeper].save',
        'set to "3" by rulings.json. r Source: s',
      ],
    ]);
  });

  it('files an unused ruling under a built unit, and any other under none', () => {
    const items = run([
      ruling('statlines[moth].save', 3),
      ruling('keywords[lantern]', 'present', 'official-9'),
    ]);
    expect(about(items, 'ruling-unused')).toEqual([
      [
        '',
        '',
        '',
        'keywords[lantern]',
        'no built unit used the ruling official-9 keywords[lantern] = "present"',
      ],
      [
        'orks',
        'keeper-watch',
        'Keeper Watch',
        'statlines[moth].save',
        'no built unit used the ruling official-1 statlines[moth].save = "3"',
      ],
    ]);
  });

  it('stops on a structured option that gives an item the unit does not have', () => {
    const { weapons } = kdcUnit();
    const kdc = kdcUnit({ weapons: weapons.filter((w) => w.id !== 'wand') });
    expect(() => run([], { kdc: [kdc] })).toThrow(
      "orks/keeper-watch: wargear.structured names item ids that are none of the unit's items: wand"
    );
  });

  it.each(['', ' \n\t\n', '\ufeff'])('notes an update page with no text (%#)', (page) => {
    expect(about(run([], { updates: { orks: page } }), 'no-update-page')).toEqual([
      ['orks', '', '', '', 'no official update page was read'],
    ]);
  });

  it('notes nothing of an update page with text', () => {
    expect(about(run([], { updates: { orks: 'Nothing changed.' } }), 'no-update-page')).toEqual([]);
  });

  it('notes a missing update page, also for a faction with no unit', () => {
    expect(about(run([]), 'no-update-page')).toHaveLength(1);
    const { items } = buildFactions(
      {
        match: { units: [] } as unknown as MatchResult,
        official: [],
        kdc: [],
        gdc: [],
        waha: [],
        updates: {},
        rulings: [],
      },
      ['necrons']
    );
    expect(items.map((i) => [i.faction, i.unit, i.kind])).toEqual([
      ['necrons', '', 'no-update-page'],
    ]);
  });

  it.each([
    [[ruling('models[keeper].min', 5)], 'models[keeper].min leaves min 5 above max 4'],
    [[ruling('models[keeper].max', 1)], 'models[keeper].max leaves min 2 above max 1'],
    [
      [ruling('models[keeper].min', 3), ruling('models[keeper].max', 2)],
      'models[keeper].min and models[keeper].max leaves min 3 above max 2',
    ],
  ])('refuses rulings that leave a min above its max (%#)', (rulings, problem) => {
    expect(() => run(rulings)).toThrow(`11th/rulings.json: the ruling official-1 ${problem}`);
  });

  it('accepts a min equal to its max', () => {
    expect(() => run([ruling('models[keeper].min', 4)])).not.toThrow();
  });
});

describe('unitSlugs', () => {
  it('numbers a repeated name within a faction, in official id order', () => {
    const unit = (id: string, faction: string) => ({ ...officialUnit(), id, faction });
    const slugs = unitSlugs([unit('b', 'orks'), unit('a', 'orks'), unit('c', 'necrons')]);
    expect(slugs.get('a')).toBe('keeper-watch');
    expect(slugs.get('b')).toBe('keeper-watch-2');
    expect(slugs.get('c')).toBe('keeper-watch');
  });
});

describe('buildUnit rules about the card and the shared record', () => {
  const noteKinds = (built: ReturnType<typeof build>) => kinds(built, 'note');

  it('says why a 40kdc record with the unit\u2019s id is not used', () => {
    const built = build({ kdc: null, kdcNotUsed: 'k/x describes another unit' });
    expect(noteKinds(built)).toContain('record-not-used sourceRefs.kdc');
    expect(noteKinds(build({ kdc: null }))).not.toContain('record-not-used sourceRefs.kdc');
  });

  it('lets the squads give a minimum of 0, and splits "N models" with it', () => {
    const card = gwCard();
    card.costBlocks = [
      {
        ...card.costBlocks[0],
        lines: ['4 Keepers', '5 models'].map((squad) => ({
          key: squad,
          squad,
          points: 90,
          change: null,
          price: '',
        })),
      },
    ];
    const official = { ...officialUnit(), listings: [card] };
    const { record } = build({ official });
    expect(record.models.map((m) => [m.id, m.min])).toEqual([
      ['warden', 0],
      ['keeper', 2],
    ]);
    expect(record.squadSizes[1].composition).toEqual({ warden: 1, keeper: 4 });
  });

  it('compares 40kdc\u2019s cap with the squads', () => {
    const built = build({ kdc: kdcUnit({ record: { max_model_count: 4 } }) });
    expect(noteKinds(built)).toContain('squad-outside-composition squadSizes[1].composition');
    expect(noteKinds(build())).toEqual([]);
  });

  it('notes another card whose Leader list differs', () => {
    const official = {
      ...officialUnit(),
      listings: [gwCard({ leader: [] }), gwCard({ page: 'necrons', leader: ['MOTH'] })],
    };
    expect(noteKinds(build({ official }))).toContain('listing-links-differ leader');
  });
});

import { describe, expect, it } from 'vitest';
import { Findings } from './findings';
import { kdcSheet } from './fromKdc';
import { buildModels } from './models';
import { buildStatlines } from './statlines';
import type { Sheet, SheetStatline } from './sheet';
import { kdcUnit } from './unitFixture';

type Source = Sheet['source'];

const sheet = (source: Source, change: Partial<Sheet> = {}): Sheet => ({
  source,
  name: 'Keeper Watch',
  statlines: [],
  weapons: [],
  models: [],
  keywords: [],
  factionKeywords: [],
  abilities: [],
  options: [],
  loadout: [],
  ...change,
});

const of = (...names: string[]) => names.map((name) => ({ name, min: 1, max: 1 }));

const line = (
  name: string,
  stats: SheetStatline['stats'] = {},
  invulnerable: SheetStatline['invulnerable'] = null
): SheetStatline => ({
  name,
  stats: {
    movement: '5',
    toughness: '3',
    save: '4',
    wounds: '1',
    leadership: '7',
    objectiveControl: '1',
    ...stats,
  },
  invulnerable,
});

const kinds = (findings: Findings) => findings.list.map((f) => `${f.category}:${f.kind}:${f.path}`);

const models = (sheets: Sheet[]) => {
  const findings = new Findings();
  return { out: buildModels(sheets, findings), findings };
};

const paired = (lead: string[], other: string[]) =>
  models([
    sheet('gdc', { models: of(...lead) }),
    sheet('wahapedia', { models: of(...other) }),
  ]).out.map((m) => m.names.wahapedia);

describe('buildModels', () => {
  it('pairs by name, then by a name that only adds "with ..."', () => {
    expect(paired(['Warden', 'Keeper'], ['Keeper', 'Warden'])).toEqual(['Warden', 'Keeper']);
    expect(paired(['Warden', 'Keeper'], ['Keeper with lamp', 'Warden with hook'])).toEqual([
      'Warden with hook',
      'Keeper with lamp',
    ]);
  });

  it('pairs the last two left over, only when there is exactly one on each side', () => {
    expect(paired(['Warden', 'Keeper'], ['Lantern', 'Keeper'])).toEqual(['Lantern', 'Keeper']);
    expect(paired(['Warden', 'Keeper'], ['Lantern'])).toEqual([undefined, undefined]);
    expect(paired(['Warden'], ['Lantern', 'Moth'])).toEqual([undefined]);
  });

  it('takes the model list from 40kdc, unless it has none', () => {
    const gdc = sheet('gdc', { models: of('Warden') });
    const kdc = sheet('kdc', { models: of('Warden', 'Keeper') });
    expect(models([gdc, kdc]).out.map((m) => m.id)).toEqual(['warden', 'keeper']);
    expect(models([sheet('kdc'), gdc]).out.map((m) => m.id)).toEqual(['warden']);
  });

  it('reports a unit no source gives models for', () => {
    const { out, findings } = models([sheet('gdc'), sheet('wahapedia')]);
    expect(out).toEqual([]);
    expect(kinds(findings)).toEqual(['gap:no-composition:models']);
  });

  it('leaves a disputed count null, and reports a row the lead does not have', () => {
    const { out, findings } = models([
      sheet('gdc', { models: [{ name: 'Warden', min: 1, max: 2 }] }),
      sheet('wahapedia', { models: [{ name: 'Warden', min: 1, max: 3 }, ...of('Moth', 'Kite')] }),
    ]);
    expect(out.map((m) => [m.min, m.max])).toEqual([[1, null]]);
    expect(kinds(findings).filter((k) => k.includes('model-extra'))).toEqual([
      'disagreement:model-extra:models[moth]',
      'disagreement:model-extra:models[kite]',
    ]);
  });
});

describe('buildModels with a count 40kdc does not give', () => {
  const kdc = (...rows: [string, unknown, unknown][]): Sheet =>
    kdcSheet(
      {
        ...kdcUnit(),
        compositions: [{ models: rows.map(([name, min, max]) => ({ name, min, max })) }],
      },
      () => undefined
    );
  const text = (source: 'gdc' | 'wahapedia', ...rows: [string, number, number][]): Sheet =>
    sheet(source, { models: rows.map(([name, min, max]) => ({ name, min, max })) });

  it('states nothing of it, and keeps a 0', () => {
    for (const none of [null, undefined, '']) {
      const { out, findings } = models([kdc(['Warden', none, 0]), text('gdc', ['Warden', 1, 0])]);
      expect(
        out.map((m) => [m.min, m.max]),
        String(none)
      ).toEqual([[null, 0]]);
      expect(out[0].mins).toEqual({ gdc: '1' });
      expect(kinds(findings)).toEqual(['gap:model-count:models[warden].min']);
    }
  });

  it('takes what the two text sources agree on', () => {
    const { out, findings } = models([
      kdc(['Warden', null, null]),
      text('gdc', ['Warden', 1, 2]),
      text('wahapedia', ['Warden', 1, 2]),
    ]);
    expect(out.map((m) => [m.min, m.max])).toEqual([[1, 2]]);
    expect(findings.list).toEqual([]);
  });

  it('shows it as "?" where the source is quoted', () => {
    const { findings } = models([
      kdc(['Warden', 1, 1], ['Moth', null, 2]),
      text('gdc', ['Warden', 1, 1]),
    ]);
    expect(findings.list.find((f) => f.kind === 'model-missing')?.values).toEqual({
      gdc: '(no row)',
      kdc: '?-2',
    });
  });

  it('lets no line for several rows add up to it', () => {
    const { out, findings } = models([
      kdc(['Keeper', null, 1], ['Keeper', 1, 1]),
      text('gdc', ['Keeper', 1, 2]),
    ]);
    expect(out.map((m) => [m.min, m.max])).toEqual([
      [null, null],
      [null, null],
    ]);
    expect(findings.list.every((f) => f.category === 'gap')).toBe(true);
  });
});

const statlines = (
  sheets: Sheet[],
  names = ['Warden'],
  profiles = new Map<string, string>(),
  rulings = new Map<string, unknown>()
) => {
  const findings = new Findings(rulings);
  const types = buildModels(
    [sheet('gdc', { models: of(...names) }), sheet('wahapedia')],
    new Findings()
  );
  const out = buildStatlines(sheets, types, profiles, findings);
  return { out, types, findings };
};

const both = (gdc: SheetStatline[], waha: SheetStatline[]) => [
  sheet('gdc', { statlines: gdc }),
  sheet('wahapedia', { statlines: waha }),
];

describe('buildStatlines rows', () => {
  it('uses the row 40kdc names for a model, in 40kdc only', () => {
    const profiles = new Map([['warden', 'Moth']]);
    const { out, findings } = statlines(
      [
        sheet('kdc', { statlines: [line('Lantern'), line('Moth')] }),
        sheet('gdc', { statlines: [line('Lantern'), line('Moth')] }),
      ],
      ['Warden'],
      profiles
    );
    // game-datacards has neither a row of the name nor a single row, so only 40kdc has one.
    expect(findings.list.find((f) => f.kind === 'statline-single-source')?.values).toHaveProperty(
      'kdc'
    );
    expect(out.map((s) => s.name)).toEqual(['Warden', 'Lantern', 'Moth']);
  });

  it('looks the 40kdc profile up by the model, whatever 40kdc calls it', () => {
    const findings = new Findings();
    const sheets = [
      sheet('gdc', { models: of('Warden') }),
      sheet('kdc', { models: of('Old Warden'), statlines: [line('Lantern'), line('Moth')] }),
    ];
    const types = buildModels(sheets, new Findings());
    buildStatlines(sheets, types, new Map([['warden', 'Moth']]), findings);
    expect(types[0].statlineId).toBe('warden');
  });

  it('manages a 40kdc sheet that names no profile for a model', () => {
    const { types } = statlines([sheet('kdc', { statlines: [line('Lantern'), line('Moth')] })]);
    expect(types[0].statlineId).toBeNull();
  });

  it('falls back to the only row when 40kdc names no row that exists', () => {
    const { types } = statlines(
      [sheet('kdc', { statlines: [line('Lantern')] })],
      ['Warden'],
      new Map([['warden', 'Nobody']])
    );
    expect(types[0].statlineId).toBe('warden');
  });

  it('gives no statline, and a gap, when several rows fit no model', () => {
    const rows = [line('Lantern'), line('Moth')];
    const { out, types, findings } = statlines(both(rows, rows));
    expect(types[0].statlineId).toBeNull();
    expect(kinds(findings).filter((k) => k.startsWith('gap'))).toEqual([
      'gap:no-statline:models[warden].statlineId',
    ]);
    // Each unused name is recorded once, from the sources' rows of that name.
    expect(out.map((s) => [s.id, s.save])).toEqual([
      ['lantern', 4],
      ['moth', 4],
    ]);
  });

  it('reports a source without the row, and lists what a lone row says', () => {
    const { out, findings } = statlines(both([line('Warden', { save: undefined })], []));
    expect(out[0].save).toBeNull();
    expect(kinds(findings)).toEqual([
      'disagreement:statline-missing:statlines[warden]',
      'gap:statline-single-source:statlines[warden]',
    ]);
    expect(findings.list[1].values).toEqual({
      gdc: 'movement 5, toughness 3, save ?, wounds 1, leadership 7, objectiveControl 1, invulnerable none',
    });
  });

  it('does not count a source silent on a characteristic as disagreeing', () => {
    const sheets = [
      ...both([line('Warden')], [line('Warden')]),
      sheet('kdc', { statlines: [line('Warden', { save: undefined })] }),
    ];
    expect(statlines(sheets).findings.list).toEqual([]);
  });
});

const save = (value: string, condition = '') => ({ value, condition });

const invulnerable = (
  gdc: SheetStatline['invulnerable'],
  waha: SheetStatline['invulnerable'],
  ruled?: string
) => {
  const rulings = new Map<string, unknown>();
  if (ruled) rulings.set('statlines[warden].invulnerableSave', ruled);
  const sheets = both([line('Warden', {}, gdc)], [line('Warden', {}, waha)]);
  const { out, findings } = statlines(sheets, ['Warden'], new Map(), rulings);
  return { out: out[0], findings: findings.list };
};

describe('buildStatlines invulnerable save', () => {
  it('writes an agreed save with no finding and no condition', () => {
    const { out, findings } = invulnerable(save('5'), save('5'));
    expect(out.invulnerableSave).toBe(5);
    expect('invulnerableSaveCondition' in out).toBe(false);
    expect(findings).toEqual([]);
  });

  it('omits a save the sources agree there is none of', () => {
    const { out, findings } = invulnerable(null, null);
    expect('invulnerableSave' in out).toBe(false);
    expect(findings).toEqual([]);
  });

  it('lets a ruling set the save, or remove it', () => {
    expect(invulnerable(save('5'), save('6'), '4').out.invulnerableSave).toBe(4);
    expect('invulnerableSave' in invulnerable(save('5'), save('6'), 'none').out).toBe(false);
  });

  it('shows what each source says, with its condition if it has one', () => {
    const { findings } = invulnerable(save('5'), save('6', 'at night'));
    expect(findings[0].values).toEqual({ gdc: '5', wahapedia: '6 (at night)' });
  });

  it('remarks on the wording only when two conditions differ in more than punctuation', () => {
    const detail = (a: string, b: string) =>
      invulnerable(save('5', a), save('6', b)).findings[0].detail;
    expect(detail('At night.', 'at night')).toBeUndefined();
    expect(detail('At night', '')).toBe('the condition wording differs');
    expect(detail('At night', 'At dawn')).toBe('the condition wording differs');
  });
});

describe('pairing by the end of a name', () => {
  it('pairs a name that ends, in whole words, with the whole of the other', () => {
    expect(
      paired(['Iron Keeper Warden', 'Lamp', 'Hook'], ['Moth', 'Keeper Warden', 'Net'])
    ).toEqual(['Keeper Warden', undefined, undefined]);
    expect(paired(['Warden', 'Lamp', 'Hook'], ['Moth', 'Iron Warden', 'Net'])).toEqual([
      'Iron Warden',
      undefined,
      undefined,
    ]);
    expect(paired(['Warden', 'Lamp'], ['Ironwarden', 'Net'])).toEqual([undefined, undefined]);
  });

  it('does not choose between two that fit', () => {
    expect(paired(['Iron Warden', 'Tin Warden'], ['Warden', 'Net'])).toEqual([
      undefined,
      undefined,
    ]);
    expect(paired(['Warden', 'Net'], ['Iron Warden', 'Tin Warden'])).toEqual([
      undefined,
      undefined,
    ]);
  });
});

describe('a source without composition lines', () => {
  it('is not one that lacks a model type', () => {
    const gdc = sheet('gdc', { models: of('Warden') });
    const alone = models([gdc, sheet('wahapedia')]).findings;
    expect(kinds(alone)).not.toContain('disagreement:model-missing:models[warden]');
    const kdc = sheet('kdc', { models: of('Warden', 'Keeper') });
    const [missing] = models([gdc, sheet('wahapedia'), kdc]).findings.list.filter(
      (f) => f.kind === 'model-missing'
    );
    expect(missing.values).toEqual({ gdc: '(no row)', kdc: '1-1' });
  });
});

describe('statlines of rows that share a name', () => {
  const rows = [line('Lantern'), line('Warden', { toughness: '6' })];
  const run = (names: string[]) => {
    const sheets = [
      sheet('gdc', { statlines: rows }),
      sheet('kdc', { models: of(...names), statlines: rows }),
    ];
    const findings = new Findings();
    const types = buildModels(sheets, findings);
    const out = buildStatlines(sheets, types, new Map(), findings);
    return types.map((t) => out.find((s) => s.id === t.statlineId)?.toughness);
  };

  it('are found by the common name', () => {
    expect(run(['Warden with lamp', 'Warden with hook'])).toEqual([6, 6]);
  });

  it('are not for a row that shares no name', () => {
    expect(run(['Warden with lamp', 'Keeper'])).toEqual([undefined, undefined]);
  });
});

describe('a statline named without a model\u2019s bracketed remark', () => {
  it('is that model\u2019s', () => {
    const rows = [line('Lantern'), line('Warden', { toughness: '6' })];
    const sheets = [
      sheet('gdc', { models: of('Warden (lamp)'), statlines: rows }),
      sheet('wahapedia', { statlines: rows }),
    ];
    const findings = new Findings();
    const types = buildModels(sheets, findings);
    const out = buildStatlines(sheets, types, new Map(), findings);
    expect(out.find((s) => s.id === types[0].statlineId)?.toughness).toBe(6);
  });
});

describe('the invulnerable save in the report', () => {
  const items = (gdc: ReturnType<typeof save> | null, waha: ReturnType<typeof save> | null) =>
    invulnerable(gdc, waha).findings.filter((f) => f.category === 'disagreement');

  it('has nothing for a silent source', () => {
    expect(items(save('5', 'At night'), null)).toEqual([]);
  });

  it('has two texts for one save, also when only one source has a condition', () => {
    expect(items(save('5', 'At night'), save('5'))[0].detail).toBe('the condition wording differs');
  });

  it('has nothing for 40kdc\u2019s lack of a condition', () => {
    const sheets = both(
      [line('Warden', {}, save('5', 'At night'))],
      [line('Warden', {}, save('5', 'at night'))]
    );
    sheets.push(sheet('kdc', { statlines: [line('Warden', {}, save('5'))] }));
    const { findings } = statlines(sheets, ['Warden']);
    expect(findings.list.filter((f) => f.category === 'disagreement')).toEqual([]);
  });
});

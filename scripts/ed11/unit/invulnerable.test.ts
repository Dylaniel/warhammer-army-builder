import { describe, expect, it } from 'vitest';
import { Findings } from './findings';
import { cardSave, namedOnly, scoped, voteSave } from './invulnerable';
import type { SaveFields } from './invulnerable';
import { buildStatlines } from './statlines';
import { KINDS } from './gapReport';
import { buildModels } from './models';
import type { Sheet, SheetStatline } from './sheet';

const row = (name: string, invulnerable: SheetStatline['invulnerable'] = null): SheetStatline => ({
  name,
  stats: { toughness: '3' },
  invulnerable,
});

const sheetOf = (source: Sheet['source'], statlines: SheetStatline[]): Sheet => ({
  source,
  name: 'Keeper Watch',
  statlines,
  weapons: [],
  models: [],
  keywords: [],
  factionKeywords: [],
  abilities: [],
  options: [],
  loadout: [],
});

describe('a save for a model the unit does not have', () => {
  const info = 'Moth model only';
  const card = row('Keeper', { value: '4', condition: info });
  const run = (others: SheetStatline['invulnerable']) => {
    const findings = new Findings();
    const sheets = [
      sheetOf('gdc', [card]),
      sheetOf('kdc', [row('Keeper', others)]),
      sheetOf('wahapedia', [row('Keeper', others)]),
    ];
    const [out] = buildStatlines(sheets, buildModels(sheets, findings), new Map(), findings);
    return { out, list: findings.list };
  };

  it('leaves game-datacards silent for every statline, and says so once', () => {
    const { out, list } = run(null);
    expect(out.invulnerableSave).toBeUndefined();
    expect(out.invulnerableSaveCondition).toBeUndefined();
    expect(list.filter((f) => f.kind === 'save-model-unknown')).toMatchObject([
      { category: 'note', path: 'statlines', detail: expect.stringContaining(info) },
    ]);
    expect(list.filter((f) => f.kind === 'invulnerable-save')).toEqual([]);
  });

  it('takes the save the other two give', () => {
    const { out, list } = run({ value: '5', condition: '' });
    expect(out.invulnerableSave).toBe(5);
    expect(list.filter((f) => f.kind === 'invulnerable-save')).toEqual([]);
  });

  it('shows the card as silent where it cannot be voted', () => {
    const findings = new Findings();
    const sheets = [sheetOf('gdc', [card])];
    buildStatlines(sheets, buildModels(sheets, findings), new Map(), findings);
    expect(findings.list.find((f) => f.kind === 'statline-single-source')?.values?.gdc).toContain(
      'invulnerable silent'
    );
  });
});

describe('the report rows of the new notes', () => {
  it('have plain words', () => {
    for (const kind of ['save-model-unknown', 'statline-rows-differ'])
      expect(KINDS[kind], kind).toBeTruthy();
  });
});

describe('rows of one name that differ, used by no model', () => {
  const spare = (toughness: string): SheetStatline => ({
    ...row('Moth'),
    stats: { toughness },
  });
  const run = (gdc: SheetStatline[]) => {
    const findings = new Findings();
    const sheets = [
      { ...sheetOf('gdc', [row('Keeper'), ...gdc]), models: [{ name: 'Keeper', min: 1, max: 1 }] },
      sheetOf('kdc', [row('Keeper'), spare('3')]),
    ];
    const statlines = buildStatlines(sheets, buildModels(sheets, findings), new Map(), findings);
    return { statlines, notes: findings.list.filter((f) => f.kind === 'statline-rows-differ') };
  };

  it('takes each source\u2019s first, and says what its others have', () => {
    const { statlines, notes } = run([spare('3'), spare('7')]);
    expect(statlines.find((s) => s.id === 'moth')?.toughness).toBe(3);
    expect(notes.map((n) => [n.category, n.path])).toEqual([['note', 'statlines[moth]']]);
    expect(notes[0].detail).toContain('game-datacards');
    expect(notes[0].detail).toContain('toughness 7');
  });

  it('says nothing of rows that agree', () => {
    expect(run([spare('3'), spare('3')]).notes).toEqual([]);
  });
});

describe('cardSave', () => {
  it('keeps a condition that has no value, and drops an empty pair', () => {
    expect(cardSave({ value: null, info: '*At night*' })).toEqual({
      invulnerable: { value: null, condition: 'At night' },
    });
    expect(cardSave({ value: '-', info: '' })).toEqual({ invulnerable: null });
    expect(cardSave(undefined)).toEqual({ invulnerable: null });
    expect(cardSave({ value: '5+' })).toEqual({ invulnerable: { value: '5', condition: '' } });
  });
});

describe('namedOnly', () => {
  it('reads "A and B models only", and no other wording', () => {
    expect(namedOnly('Warden model only.')).toEqual(['warden']);
    expect(namedOnly('Warden, Moth and Kite models only')).toEqual(['warden', 'moth', 'kite']);
    expect(namedOnly('Warden, Moth, and Kite models only')).toEqual(['warden', 'moth', 'kite']);
    expect(namedOnly('Warden AND Moth MODELS ONLY')).toEqual(['warden', 'moth']);
    expect(namedOnly('Warden, Moth, models only')).toEqual(['warden', 'moth']);
    expect(namedOnly('Excluding the Moth.')).toBeNull();
    expect(namedOnly('Against ranged attacks only')).toBeNull();
  });
});

const saves = (condition: string, waha?: SheetStatline['invulnerable']) => {
  const sheet = (source: Sheet['source'], rows: SheetStatline[]): Sheet => ({
    source,
    name: 'Keeper Watch',
    statlines: rows,
    weapons: [],
    models: ['Warden', 'Keeper'].map((name) => ({ name, min: 1, max: 1 })),
    keywords: [],
    factionKeywords: [],
    abilities: [],
    options: [],
    loadout: [],
  });
  const own = cardSave({ value: '5', info: condition }).invulnerable;
  const sheets = [
    sheet('gdc', [row('Warden', own), row('Keeper', own)]),
    sheet('wahapedia', [row('Warden', waha ?? own), row('Keeper')]),
  ];
  const findings = new Findings();
  const models = buildModels(sheets, new Findings());
  const out = buildStatlines(sheets, models, new Map(), findings);
  return { out, findings: findings.list.filter((f) => f.kind === 'invulnerable-save') };
};

describe('a save for named models only', () => {
  it('is for their statlines, the card saying "none" of the others', () => {
    const { out, findings } = saves('Warden model only');
    expect(out.map((s) => [s.id, s.invulnerableSave])).toEqual([
      ['warden', 5],
      ['keeper', undefined],
    ]);
    expect(out[1].invulnerableSaveCondition).toBeUndefined();
    expect(findings).toEqual([]);
  });

  it('is not counted at all when a name is none of the unit’s', () => {
    const { out } = saves('Moth model only', cardSave({ value: '5' }).invulnerable);
    // One other source cannot settle either statline.
    expect(out.map((s) => [s.invulnerableSave, s.invulnerableSaveCondition])).toEqual([
      [null, undefined],
      [null, undefined],
    ]);
  });

  it('leaves a row with a condition of its own out of it', () => {
    const row1 = row('Keeper', { value: '5', condition: 'Warden model only' });
    const known = new Set(['warden', 'keeper']);
    expect(scoped(row1, new Set(['warden']), known)).toBe(row1);
    expect(scoped(row1, new Set(['keeper']), known)).toMatchObject({
      invulnerable: null,
      statesNone: true,
    });
  });
});

describe('voteSave with a condition and no value', () => {
  const vote = (rows: Parameters<typeof voteSave>[0]) => {
    const out: SaveFields = {};
    const findings = new Findings();
    voteSave(rows, 'p', out, findings);
    return { out, findings: findings.list };
  };
  const only = row('Keeper', cardSave({ info: 'At night' }).invulnerable);

  it('counts neither the card nor a source with no value', () => {
    const { out, findings } = vote({ gdc: only, kdc: row('Keeper') });
    expect(out).toEqual({ invulnerableSave: null, invulnerableSaveCondition: 'At night' });
    expect(findings[0].category).toBe('gap');
    expect(findings[0].values).toEqual({ gdc: 'silent', kdc: 'silent' });
  });

  it('takes the value two others give', () => {
    const five = row('Keeper', { value: '5', condition: '' });
    const { out } = vote({ gdc: only, kdc: five, wahapedia: five });
    expect(out).toEqual({ invulnerableSave: 5, invulnerableSaveCondition: 'At night' });
  });

  it('writes no condition where there is no save', () => {
    const none = { ...row('Keeper'), statesNone: true };
    const waha = row('Keeper', { value: '5', condition: 'At night' });
    const { out } = vote({ gdc: none, kdc: row('Keeper'), wahapedia: waha });
    expect(out.invulnerableSaveCondition).toBe('At night');
    expect(vote({ gdc: none, wahapedia: { ...none } }).out).toEqual({});
  });

  it('counts "none" for a statline a named save leaves out, though others give a condition', () => {
    const none = { ...row('Keeper'), statesNone: true };
    const five = row('Keeper', { value: '5', condition: '' });
    const waha = row('Keeper', { value: '5', condition: 'At night' });
    const agreed = vote({ gdc: none, kdc: five, wahapedia: waha });
    expect(agreed.out.invulnerableSave).toBe(5);
    expect(agreed.findings[0]).toMatchObject({ values: { gdc: 'none' }, odd: ['gdc'] });
    // Against one other source it leaves the save unsettled, and is listed.
    const split = vote({ gdc: none, wahapedia: waha });
    expect(split.out.invulnerableSave).toBeNull();
    expect(split.findings.map((f) => [f.category, f.values])).toEqual([
      ['disagreement', { gdc: 'none', wahapedia: '5 (At night)' }],
      ['gap', { gdc: 'none', wahapedia: '5 (At night)' }],
    ]);
  });
});

describe('a ruling for an invulnerable save', () => {
  const vote = (rows: Parameters<typeof voteSave>[0], ruling: string) => {
    const out: SaveFields = {};
    const findings = new Findings(new Map([['p', ruling]]));
    voteSave(rows, 'p', out, findings);
    return { out, findings: findings.list, ruled: findings.ruled.has('p') };
  };
  const bare = row('Keeper');
  const save = (value: string, condition = '') => row('Keeper', { value, condition });

  it('adds a save when every source says there is none', () => {
    const { out, findings, ruled } = vote({ gdc: bare, kdc: bare, wahapedia: bare }, '4');
    expect(out).toEqual({ invulnerableSave: 4 });
    expect(ruled).toBe(true);
    expect(findings).toEqual([]);
  });

  it('changes a save, outvoting nobody', () => {
    const { out, findings } = vote({ gdc: save('5'), kdc: save('5'), wahapedia: save('6') }, '4');
    expect(out).toEqual({ invulnerableSave: 4 });
    expect(findings).toHaveLength(1);
    expect(findings[0]).toMatchObject({ result: '4', detail: 'settled by a ruling' });
    expect(findings[0].odd).toBeUndefined();
  });

  it('removes a save, and its condition', () => {
    const rows = { gdc: save('5', 'At night'), wahapedia: save('5', 'At night') };
    const { out, findings, ruled } = vote(rows, 'none');
    expect(out).toEqual({});
    expect(ruled).toBe(true);
    expect(findings).toEqual([]);
  });

  it('leaves no gap where the vote could not settle it', () => {
    const { out, findings } = vote({ gdc: save('5'), kdc: save('6') }, '4');
    expect(out).toEqual({ invulnerableSave: 4 });
    expect(findings.map((f) => f.category)).toEqual(['disagreement']);
  });

  it('does not settle a difference of wording between equal values', () => {
    const rows = { gdc: save('5', 'At night'), wahapedia: save('5', 'By day') };
    expect(vote(rows, '4').findings[0]).toMatchObject({
      result: '4',
      detail: 'settled by a ruling; the condition wording differs',
    });
  });

  it('says both when it settles the value and the two conditions differ too', () => {
    const rows = { gdc: save('5', 'At night'), wahapedia: save('6', 'By day') };
    const [item] = vote(rows, '4').findings;
    expect(item).toMatchObject({
      result: '4',
      detail: 'settled by a ruling; the condition wording differs',
    });
    expect(item.odd).toBeUndefined();
  });

  it('words the gap of an unsettled disagreement as the other gaps are', () => {
    const detail = (rows: Parameters<typeof voteSave>[0]) => {
      const findings = new Findings();
      voteSave(rows, 'p', {}, findings);
      return findings.list.find((f) => f.category === 'gap')?.detail;
    };
    expect(detail({ gdc: save('5'), kdc: save('6') })).toBe('no two sources agree');
    expect(detail({ gdc: save('5') })).toBe('no two sources give it');
  });
});

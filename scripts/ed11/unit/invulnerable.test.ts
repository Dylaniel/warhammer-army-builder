import { describe, expect, it } from 'vitest';
import { Findings } from './findings';
import { cardSave, namedOnly, scoped, voteSave } from './invulnerable';
import type { SaveFields } from './invulnerable';
import { buildStatlines } from './statlines';
import { buildModels } from './models';
import type { Sheet, SheetStatline } from './sheet';

const row = (name: string, invulnerable: SheetStatline['invulnerable'] = null): SheetStatline => ({
  name,
  stats: { toughness: '3' },
  invulnerable,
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

  it('stays on every statline when a name is none of the unit’s', () => {
    const { out } = saves('Moth model only');
    expect(out[1].invulnerableSave).toBeNull();
    expect(out[1].invulnerableSaveCondition).toBe('Moth model only');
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

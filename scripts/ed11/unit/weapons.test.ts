import { describe, expect, it } from 'vitest';
import { Findings } from './findings';
import type { Sheet, SheetWeapon } from './sheet';
import { bareNames, buildWeapons } from './weapons';

const row = (
  name: string,
  values: SheetWeapon['values'] = {},
  change: Partial<SheetWeapon> = {}
): SheetWeapon => ({
  name,
  kind: 'ranged',
  values: {
    range: '9',
    attacks: '2',
    skill: '3',
    strength: '4',
    armourPenetration: '-1',
    damage: '1',
    ...values,
  },
  tags: [],
  ...change,
});

const sheet = (source: Sheet['source'], weapons: SheetWeapon[]): Sheet => ({
  source,
  name: 'Keeper Watch',
  statlines: [],
  weapons,
  models: [],
  keywords: [],
  factionKeywords: [],
  abilities: [],
  options: [],
  loadout: [],
});

const build = (gdc: SheetWeapon[], waha: SheetWeapon[]) => {
  const findings = new Findings();
  const out = buildWeapons([sheet('gdc', gdc), sheet('wahapedia', waha)], findings);
  return { out, findings: findings.list };
};

const weak = () => row('Tin Lamp', { strength: '3', damage: '1' });
const strong = () => row('Tin Lamp', { strength: '8', damage: '3' });

describe('buildWeapons pairing', () => {
  it('pairs two differing profiles of one name whatever order each source lists them', () => {
    const { out, findings } = build([weak(), strong()], [strong(), weak()]);
    expect(out.map((w) => [w.id, w.strength, w.damage])).toEqual([
      ['tin-lamp', 3, 1],
      ['tin-lamp-2', 8, 3],
    ]);
    expect(findings).toEqual([]);
  });

  it('gives one entry for a repeated profile whose tags a source lists in another order', () => {
    const tagged = (...keys: string[]) =>
      row('Tin Lamp', {}, { tags: keys.map((key) => ({ key, value: '' })) });
    const { out } = build([tagged('glow', 'hum'), tagged('hum', 'glow')], [tagged('glow', 'hum')]);
    expect(out.map((w) => w.id)).toEqual(['tin-lamp']);
  });

  it('reads an identical repeated profile once, keeping both item ids', () => {
    const { out } = build(
      [row('Tin Lamp', {}, { itemId: 'b' }), row('Tin Lamp', {}, { itemId: 'a' })],
      [row('Tin Lamp')]
    );
    expect(out.map((w) => [w.id, w.itemIds])).toEqual([['tin-lamp', ['a', 'b']]]);
  });

  it('reports an extra profile only one source has', () => {
    const { out, findings } = build([weak()], [weak(), strong()]);
    expect(out.map((w) => [w.id, w.strength])).toEqual([
      ['tin-lamp', 3],
      ['tin-lamp-2', null],
    ]);
    expect(findings.map((f) => `${f.category}:${f.kind}:${f.path}`)).toEqual([
      'disagreement:weapon-missing:weapons[tin-lamp-2]',
      'gap:weapon-single-source:weapons[tin-lamp-2]',
    ]);
  });

  it('pairs the closest profile when the extra one is listed first', () => {
    const { out } = build([weak()], [strong(), weak()]);
    expect(out.map((w) => [w.id, w.strength])).toEqual([
      ['tin-lamp', 3],
      ['tin-lamp-2', null],
    ]);
  });
});

describe('buildWeapons pairing by ability tags', () => {
  const tagged = (change: SheetWeapon['values'], ...tags: string[]) =>
    row('Tin Lamp', change, { tags: tags.map((key) => ({ key, value: '' })) });
  const shown = (out: ReturnType<typeof build>['out']) => out.map((w) => w.abilities);

  it('pairs profiles that differ only in tags when the sources order them differently', () => {
    const { out, findings } = build(
      [tagged({}, 'glow'), tagged({}, 'hum')],
      [tagged({}, 'hum'), tagged({}, 'glow')]
    );
    expect(shown(out)).toEqual([['Glow'], ['Hum']]);
    expect(findings).toEqual([]);
  });

  it('prefers the row with no further tags when two share as many', () => {
    const { out } = build([tagged({}, 'glow', 'hum'), tagged({}, 'glow')], [tagged({}, 'glow')]);
    expect(out.map((w) => [w.abilities, w.strength])).toEqual([
      [[], null],
      [['Glow'], 4],
    ]);
  });

  it('counts the tags two rows share before the tags only one has', () => {
    const { out } = build(
      [tagged({}, 'glow'), tagged({}, 'glow', 'hum', 'kite', 'moth')],
      [tagged({}, 'glow', 'hum')]
    );
    expect(out.map((w) => w.strength)).toEqual([null, 4]);
  });

  it('never puts shared tags above a shared characteristic', () => {
    const { out } = build(
      [tagged({ strength: '3' }, 'glow', 'hum'), tagged({ strength: '8' })],
      [tagged({ strength: '8' }, 'glow', 'hum')]
    );
    expect(out.map((w) => w.strength)).toEqual([null, 8]);
  });
});

describe('buildWeapons ability tags', () => {
  const glow = (value = '') => row('Tin Lamp', {}, { tags: [{ key: 'glow', value }] });
  const three = (a: SheetWeapon, b: SheetWeapon, c: SheetWeapon) => {
    const findings = new Findings();
    const sheets = [sheet('gdc', [a]), sheet('wahapedia', [b]), sheet('kdc', [c])];
    return { out: buildWeapons(sheets, findings)[0], findings: findings.list };
  };

  it('writes an agreed tag with its rating, and lists nothing unresolved', () => {
    const [out] = build([glow('2')], [glow('2')]).out;
    expect(out.abilities).toEqual(['Glow 2']);
    expect('unresolvedAbilities' in out).toBe(false);
  });

  it('leaves a tag two ratings dispute unresolved', () => {
    const [out] = build([glow('1')], [glow('2')]).out;
    expect(out.abilities).toEqual([]);
    expect(out.unresolvedAbilities).toEqual(['Glow 1']);
  });

  it('says "present" or "absent" for an unrated tag', () => {
    const { out, findings } = build([glow()], [row('Tin Lamp')]);
    expect(out[0].unresolvedAbilities).toEqual(['Glow']);
    expect(findings[0].values).toEqual({ gdc: 'present', wahapedia: 'absent' });
  });

  it('drops a tag the other two sources lack', () => {
    const { out } = three(glow(), row('Tin Lamp'), row('Tin Lamp'));
    expect(out.abilities).toEqual([]);
    expect('unresolvedAbilities' in out).toBe(false);
  });

  it('votes no tags for a profile only one source has', () => {
    const { out, findings } = build([glow('2')], []);
    expect(out[0].unresolvedAbilities).toEqual(['Glow 2']);
    expect(findings.map((f) => f.kind)).toEqual(['weapon-missing', 'weapon-single-source']);
  });
});

describe('buildWeapons record', () => {
  it('writes weaponSkill for melee, and no profile group for a plain name', () => {
    const hook = row('Hook', { range: 'Melee' }, { kind: 'melee' });
    const [weapon] = build([hook], [hook]).out;
    expect(weapon.weaponSkill).toBe(3);
    expect('ballisticSkill' in weapon).toBe(false);
    expect('profileGroup' in weapon).toBe(false);
  });

  it('shows a lone profile with "?" for what it does not give', () => {
    const { findings } = build(
      [row('Tin Lamp', { damage: undefined }, { tags: [{ key: 'glow', value: '' }] })],
      []
    );
    expect(findings[1].values).toEqual({
      gdc: 'range 9, attacks 2, skill 3, strength 4, armourPenetration -1, damage ?, [Glow]',
    });
  });
});

describe('buildWeapons ids and values', () => {
  it('adds -melee and -ranged when both kinds share a name, then -2', () => {
    const melee = (values: SheetWeapon['values']) =>
      row('Hook', { range: 'Melee', ...values }, { kind: 'melee' });
    const rows = [melee({ damage: '1' }), melee({ damage: '5', strength: '9' }), row('Hook')];
    expect(build(rows, rows).out.map((w) => w.id)).toEqual([
      'hook-melee',
      'hook-melee-2',
      'hook-ranged',
    ]);
  });

  it('keeps dice as text in every characteristic and names the profile group', () => {
    const dice = row('Lamp - flare', {
      range: 'D6',
      attacks: 'D3',
      skill: 'D6+1',
      strength: 'D6+2',
      armourPenetration: '-D3',
      damage: 'D6+3',
    });
    expect(build([dice], [dice]).out[0]).toMatchObject({
      profileGroup: 'Lamp',
      range: 'D6',
      attacks: 'D3',
      ballisticSkill: 'D6+1',
      strength: 'D6+2',
      armourPenetration: '-D3',
      damage: 'D6+3',
    });
  });

  it('omits the skill of a weapon that does not roll to hit', () => {
    const auto = row('Lamp', { skill: '-' });
    const [weapon] = build([auto], [auto]).out;
    expect('ballisticSkill' in weapon || 'weaponSkill' in weapon).toBe(false);
  });
});

describe('a " - Ranged" or " - Melee" ending', () => {
  const names = (...rows: SheetWeapon[]) => bareNames(rows).map((r) => r.name);
  const melee = (name: string) => row(name, {}, { kind: 'melee' });

  it('is not part of the name on a row of its own kind', () => {
    expect(names(row('Glow Fists - Ranged'), melee('Glow Fists - Melee'))).toEqual([
      'Glow Fists',
      'Glow Fists',
    ]);
    expect(names(row('Glow Fists - Melee'), melee('Glow Fists - Ranged'))).toEqual([
      'Glow Fists - Melee',
      'Glow Fists - Ranged',
    ]);
  });

  it('stays where another row of the kind starts with the rest of the name', () => {
    expect(names(row('Glow Fists - Ranged'), row('Glow Fists - Close'))).toEqual([
      'Glow Fists - Ranged',
      'Glow Fists - Close',
    ]);
    expect(names(row('Glow Fists - Ranged'), row('Glow Fists - Ranged'))).toEqual([
      'Glow Fists',
      'Glow Fists',
    ]);
  });

  it('pairs the source that has the ending with the one that has not', () => {
    const { out, findings } = build([row('Glow Fists - Ranged')], [row('Glow Fists')]);
    expect(out.map((w) => [w.id, w.name, w.profileGroup])).toEqual([
      ['glow-fists', 'Glow Fists', undefined],
    ]);
    expect(findings).toEqual([]);
  });
});

describe('bareNames and name keys', () => {
  it('compares the other row\u2019s name by its name key', () => {
    const names = (other: string) =>
      bareNames([row('Glow-Fist - Ranged'), row(other)]).map((w) => w.name);
    expect(names('Glow Fist: Close')[0]).toBe('Glow-Fist - Ranged');
    expect(names('Glow Fist - ranged')[0]).toBe('Glow-Fist');
  });
});

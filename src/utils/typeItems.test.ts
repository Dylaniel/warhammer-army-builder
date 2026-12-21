import { describe, expect, it } from 'vitest';

import type { ModelGroup, Unit, WargearOption } from '@/types/army';
import { getModelTypes } from './modelTypes';
import type { ModelType } from './modelTypes';
import { buildItems, countItem, itemKeyOf, loadoutTail } from './typeItems';
import type { ItemModel } from './typeItems';
import { effectiveWargear } from './wargearSelection';
import { HAS_REAL_DATA, loadRealFactionSync } from './testRealData';

const STATS = {
  movement: 6,
  toughness: 4,
  save: '3+',
  wounds: 2,
  leadership: '6+',
  objectiveControl: 1,
};

const option = (id: string, groupId: string, name: string): WargearOption => ({
  id,
  description: name,
  name,
  groupId,
});

const member = (id: string, name: string, extra: Partial<ModelGroup> = {}): ModelGroup => ({
  id,
  name,
  category: 'follower',
  stats: STATS,
  minQuantity: 0,
  maxQuantity: 10,
  availableOptions: [],
  equippedWargear: [],
  wargearNames: {},
  typeId: 'trooper',
  typeName: 'Trooper',
  ...extra,
});

const typeOf = (members: ModelGroup[], name = 'Trooper'): ModelType => ({
  id: 'trooper',
  name,
  members,
});

const unitOf = (members: ModelGroup[]): Unit => ({
  id: 'fixture',
  name: 'Fixture',
  faction: 'Test',
  role: 'TROOPS',
  basePoints: 50,
  stats: STATS,
  options: [],
  weapons: [],
  abilities: [],
  modelGroups: Object.fromEntries(members.map((m) => [m.id, m])),
  pointTiers: [{ composition: { [members[0].id]: 5 }, points: 50 }],
});

const keyed = (items: ItemModel[]): Record<string, string> =>
  Object.fromEntries(items.map((i) => [i.key, i.itemClass]));

describe('itemKeyOf', () => {
  it('lowercases and folds every run of non-alphanumerics to one space', () => {
    expect(itemKeyOf('  Twin Lightning-Claws (x2) ')).toBe('twin lightning claws x2');
    expect(itemKeyOf('2x Ministorum hand flamers')).toBe('2x ministorum hand flamers');
    expect(itemKeyOf('')).toBe('');
  });
});

describe('loadoutTail', () => {
  const type = typeOf([], 'Trooper');
  const tail = (name: string): string => loadoutTail(member('m', name), type);

  it('reads the text after "w/", with or without a space, and after "with"', () => {
    expect(tail('Trooper w/ Flamer')).toBe('Flamer');
    expect(tail('Trooper w/Flamer')).toBe('Flamer');
    expect(tail('Trooper W/ Flamer and Sword')).toBe('Flamer and Sword');
    expect(tail('Trooper with Flamer')).toBe('Flamer');
    expect(tail('Trooper With  Vox Caster ')).toBe('Vox Caster');
  });

  it('reads a trailing parenthesis', () => {
    expect(tail('Trooper (Heavy Weapon)')).toBe('Heavy Weapon');
    expect(tail('Trooper (Heavy Weapon) ')).toBe('Heavy Weapon');
  });

  it('a member named only by its loadout is its own tail; the base name has none', () => {
    expect(tail('Chainfist and Combi-bolter')).toBe('Chainfist and Combi-bolter');
    expect(tail('Trooper')).toBe('');
    expect(tail('  trooper ')).toBe('');
  });

  it('does not take "w/" or "with" from the middle of a word', () => {
    expect(tail('Swordsman')).toBe('Swordsman');
    expect(tail('Trooper without Flamer')).toBe('Trooper without Flamer');
  });
});

describe('buildItems: classes and providers on a fixture', () => {
  const FLAMER = option('flamer', 'special', 'Flamer');
  const MELTA = option('melta', 'special', 'Meltagun');
  const LAS = option('las', 'weapon', 'Lasgun');
  const base = member('base', 'Trooper', {
    equippedWargear: ['las', 'ccw'],
    wargearNames: { las: 'Lasgun', ccw: 'Close combat weapon' },
    availableOptions: [LAS, option('plasma', 'weapon', 'Plasma gun')],
    wargearGroups: [
      {
        id: 'weapon',
        name: 'Weapon',
        min: 1,
        max: 1,
        defaultOptionIds: ['las'],
        replaces: ['las'],
      },
    ],
  });
  // A variant with one extra piece of equipment only it carries.
  const banner = member('banner', 'Trooper w/ Banner', {
    equippedWargear: ['las', 'ccw', 'banner'],
    wargearNames: { las: 'Lasgun', ccw: 'Close combat weapon', banner: 'Banner' },
  });
  // Two members that can take the Flamer: one that offers only it, one that offers two weapons.
  const narrow = member('narrow', 'Trooper w/ Flamer', {
    equippedWargear: ['ccw'],
    wargearNames: { ccw: 'Close combat weapon' },
    availableOptions: [FLAMER],
    wargearGroups: [{ id: 'special', name: 'Special', min: 0, max: 1, defaultOptionIds: [] }],
  });
  const wide = member('wide', 'Trooper w/ Special Weapon', {
    equippedWargear: ['ccw'],
    wargearNames: { ccw: 'Close combat weapon' },
    availableOptions: [FLAMER, MELTA],
    wargearGroups: [{ id: 'special', name: 'Special', min: 0, max: 1, defaultOptionIds: [] }],
  });
  const members = [base, wide, narrow, banner];
  const unit = unitOf(members);
  const items = buildItems(unit, typeOf(members));

  it('class: fixed when every member equips it and no option names it, default for a derived default', () => {
    const classes = keyed(items);
    // The close combat weapon: carried by all four members, no option anywhere.
    expect(classes['close combat weapon']).toBe('fixed');
    // A default option of the base (replacing the equipped lasgun) is derived, not clickable.
    expect(classes.lasgun).toBe('default');
  });

  it('class: option when some member offers it or only a variant carries it', () => {
    const classes = keyed(items);
    expect(classes.flamer).toBe('option');
    expect(classes.meltagun).toBe('option');
    expect(classes['plasma gun']).toBe('option');
    expect(classes.banner).toBe('option');
  });

  it('class: fixed when every member of the type carries it and no option names it', () => {
    const all = [
      member('a', 'Trooper', {
        equippedWargear: ['ccw'],
        wargearNames: { ccw: 'Close combat weapon' },
      }),
      member('b', 'Trooper w/ Vox', {
        equippedWargear: ['ccw'],
        wargearNames: { ccw: 'Close combat weapon' },
      }),
    ];
    expect(keyed(buildItems(unitOf(all), typeOf(all)))['close combat weapon']).toBe('fixed');
  });

  it('class: default, not fixed, for an item the base and some variants carry but not every member', () => {
    // The lasgun is carried by the base and the banner variant, not by the third member, and no
    // option names it: nothing can add it (no provider, since the base carries it), so it is not
    // clickable, yet it is not "fixed" either (it is not on every model of the type).
    const carrier = member('carrier', 'Trooper w/ Banner', {
      equippedWargear: ['las', 'banner'],
      wargearNames: { las: 'Lasgun', banner: 'Banner' },
    });
    const sparse = member('sparse', 'Trooper w/ Pistol', {
      equippedWargear: ['pistol'],
      wargearNames: { pistol: 'Pistol' },
    });
    const only = member('base', 'Trooper', {
      equippedWargear: ['las'],
      wargearNames: { las: 'Lasgun' },
    });
    const members = [only, carrier, sparse];
    const items = buildItems(unitOf(members), typeOf(members));
    const lasgun = items.find((i) => i.key === 'lasgun') as ItemModel;
    expect(lasgun.itemClass).toBe('default');
    expect(lasgun.providers).toEqual([]);
    expect(lasgun.equippedBy.map((m) => m.id)).toEqual(['base', 'carrier']);
  });

  it('orders the items fixed, default, option, label', () => {
    const rank: Record<string, number> = { fixed: 0, default: 1, option: 2, label: 3 };
    const ranks = items.map((i) => rank[i.itemClass]);
    expect(ranks).toEqual(ranks.slice().sort((a, b) => a - b));
  });

  it('providers: the narrowest member (fewest item keys) first, then data order', () => {
    const flamer = items.find((i) => i.key === 'flamer') as ItemModel;
    expect(flamer.providers.map((p) => [p.kind, p.member.id])).toEqual([
      ['option', 'narrow'],
      ['option', 'wide'],
    ]);
    const meltagun = items.find((i) => i.key === 'meltagun') as ItemModel;
    expect(meltagun.providers.map((p) => p.member.id)).toEqual(['wide']);
    // A variant that carries an item the base lacks provides it by moving a model there.
    const banners = items.find((i) => i.key === 'banner') as ItemModel;
    expect(banners.providers.map((p) => [p.kind, p.member.id])).toEqual([['move', 'banner']]);
    // A default option has no provider (it cannot be added), nor does an item the base carries.
    expect((items.find((i) => i.key === 'lasgun') as ItemModel).providers).toEqual([]);
  });

  it('countItem: equipped models, derived and picked options', () => {
    const composition = { base: 4, wide: 1, narrow: 1, banner: 1 };
    const picks = { wide: { melta: 1 }, narrow: { flamer: 1 } };
    const effective = effectiveWargear(unit, composition, picks);
    const count = (key: string): number =>
      countItem(items.find((i) => i.key === key) as ItemModel, composition, effective);
    expect(count('meltagun')).toBe(1);
    expect(count('flamer')).toBe(1);
    expect(count('banner')).toBe(1);
    expect(count('close combat weapon')).toBe(7);
    // The base's default option (4) plus the banner member's equipped lasgun (1).
    expect(count('lasgun')).toBe(5);
  });
});

describe('buildItems: labels', () => {
  it('a variant that only has a name (same equipment as the base) is a label item', () => {
    const base = member('base', 'Trooper', {
      equippedWargear: ['las'],
      wargearNames: { las: 'Lasgun' },
    });
    const vox = member('vox', 'Trooper w/ Vox Caster', {
      equippedWargear: ['las'],
      wargearNames: { las: 'Lasgun' },
    });
    const members = [base, vox];
    const items = buildItems(unitOf(members), typeOf(members));
    const label = items.find((i) => i.key === 'vox caster') as ItemModel;
    expect(label.itemClass).toBe('label');
    expect(label.labelOf).toBe(vox);
    expect(label.providers.map((p) => [p.kind, p.member.id])).toEqual([['move', 'vox']]);
    // Counted by the models of its member.
    expect(countItem(label, { base: 3, vox: 2 }, {})).toBe(2);
    expect(keyed(items).lasgun).toBe('fixed');
  });

  it('no label when the tail is already an item, repeats, or the variant has an item of its own', () => {
    const base = member('base', 'Trooper', {
      equippedWargear: ['las'],
      wargearNames: { las: 'Lasgun' },
    });
    const sameName = member('flamer-man', 'Trooper w/ Lasgun', {
      equippedWargear: ['las'],
      wargearNames: { las: 'Lasgun' },
    });
    const own = member('own', 'Trooper w/ Banner', {
      equippedWargear: ['las', 'banner'],
      wargearNames: { las: 'Lasgun', banner: 'Banner' },
    });
    const members = [base, sameName, own];
    const items = buildItems(unitOf(members), typeOf(members));
    expect(items.filter((i) => i.itemClass === 'label')).toEqual([]);
    expect(keyed(items).banner).toBe('option');
  });

  it.runIf(HAS_REAL_DATA)(
    'real data: Sisters Novitiate Squad names its Sacred Banner model',
    () => {
      const adeptaSororitas = loadRealFactionSync('adepta-sororitas');
      const sheet = adeptaSororitas.find((u) => u.id === 'sisters-novitiate-squad') as Unit;
      const type = getModelTypes(sheet).find((t) => t.id === 'sister-novitiate') as ModelType;
      const banner = buildItems(sheet, type).find((i) => i.key === 'sacred banner') as ItemModel;
      expect(banner.itemClass).toBe('label');
      expect(banner.labelOf?.id).toBe('novitiate-with-sacred-banner');
      expect(banner.providers.map((p) => p.member.id)).toEqual(['novitiate-with-sacred-banner']);
    }
  );
});

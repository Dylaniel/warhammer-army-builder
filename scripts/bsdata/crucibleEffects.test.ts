import { describe, expect, it } from 'vitest';

import type { Weapon } from '../../src/types/army';
import { itemKeyOf } from '../../src/utils/itemPrice';
import type { AbilitySurvey } from './abilities';
import { attr, isNode, slug } from './common';
import { unusedCrucibleRows } from './crucible';
import { build, category, condition, datasheetOf, entry, group, melee, ranged, wrap } from './crucibleFixture';
import type { Options } from './crucibleFixture';
import { priceKey } from './cruciblePrices';
import { finishCrucible, saveCondition } from './crucibleUnit';

/** The weapons beneath a node, as much of them as the finishing reads. */
const weaponsIn = (node: unknown, out: Weapon[] = []): Weapon[] => {
  if (Array.isArray(node)) node.forEach((child) => weaponsIn(child, out));
  if (!isNode(node)) return out;
  const type = attr(node, 'typeName') ?? '';
  if (/Weapons$/.test(type)) {
    const name = attr(node, 'name') ?? '';
    const strength = /"S"[^}]*?"#text":"(\d+)"|"#text":"(\d+)"[^}]*?"@_name":"S"/.exec(JSON.stringify(node));
    const weapon = { id: slug(name), name, type: type.startsWith('Melee') ? 'Melee' : 'Ranged', strength: Number(strength?.[1] ?? strength?.[2]) };
    if (!out.some((other) => JSON.stringify(other) === JSON.stringify(weapon))) out.push(weapon as unknown as Weapon);
  }
  Object.entries(node).forEach(([key, child]) => {
    if (!key.startsWith('@_')) weaponsIn(child, out);
  });
  return out;
};

const finish = (datasheet: string, options: Options = {}, extra: Weapon[] = []) => {
  const built = build(datasheet, options);
  const unit = finishCrucible({
    index: built.index,
    catalogueId: 'cat',
    context: 'Test / Test Hero',
    datasheet: built.sheet,
    row: built.row,
    run: built.run,
    built: built.full,
    survey: { ordered: [] } as unknown as AbilitySurvey,
    weapons: weaponsIn(built.sheet).concat(extra),
    weaponsOf: (part) => weaponsIn(part.node),
  });
  const group0 = Object.values(unit.modelGroups)[0];
  const option = (id: string) => {
    const found = group0.availableOptions.find((o) => o.id === id);
    if (found === undefined) throw new Error('no option ' + id);
    return found;
  };
  return { built, unit, group: group0, option };
};

const stat = (type: string, field: string, value: string): string =>
  `<modifier type="${type}" value="${value}" field="${field}" affects="profiles.Unit"/>`;
const price = (points: number): string => `<costs><cost typeId="pts" value="${points}"/></costs>`;
const text = (name: string, description: string): string =>
  `<profiles><profile typeName="Abilities" name="${name}"><characteristics>` +
  `<characteristic name="Description">${description}</characteristic></characteristics></profile></profiles>`;
const further = (at: number, points: number): string =>
  `<modifier type="increment" value="${points}" field="pts"><conditions>` +
  `<condition type="atLeast" value="${at}" field="selections" scope="self" childId="g-weapons"/>` +
  '</conditions></modifier>';

const picks = (specialisms: string, weapons: string, abilities = entry('a-one', 'One Trick')): string =>
  group('g-spec', 'Specialisms', specialisms) +
  group('g-abl', 'Abilities', abilities) +
  group('g-weapons', 'Weapons', weapons);
const stick = group('g-melee', 'Melee weapons', melee('w-stick', 'Stick'));
const third = entry('s-mind', 'Third Eye', { modifiers: category('add', 'c-psy'), extra: text('Third Eye', 'Sees.') });

/** A datasheet with a step, and a Unit profile that one specialism changes. */
const hero = (specialisms: string, weapons = stick, step = wrap('modifiers', further(3, 5) + further(4, 5))): string =>
  datasheetOf(
    picks(specialisms, weapons),
    step +
      '<profiles><profile typeName="Unit" name="Test Hero"><modifiers><modifier type="set" value="2+" field="SV">' +
      `<conditions>${condition('atLeast', 's-beast', 'ds')}</conditions></modifier></modifiers></profile></profiles>`
  );

describe('what a pick does', () => {
  const beast = entry('s-beast', 'Big Beast', {
    modifiers: stat('set', 'T', '6') + stat('increment', 'W', '1') + category('remove', 'c-inf') + category('add', 'c-mnt'),
    extra: price(10),
  });
  const { unit, option } = finish(hero(third + beast));

  it('sets what BSData sets and adds what it raises', () => {
    expect(option('specialisms-big-beast').effect?.set).toEqual({ toughness: 6, save: '2+' });
    expect(option('specialisms-big-beast').effect?.add).toEqual({ wounds: 1 });
  });

  it('gives a change of the datasheet profile only to the pick it waits for', () => {
    expect(option('specialisms-third-eye').effect?.set).toBeUndefined();
  });

  it('carries the keywords, the text and the weapon', () => {
    expect(option('specialisms-big-beast').effect?.keywords).toEqual({ add: ['Mounted'], remove: ['Infantry'] });
    expect(option('specialisms-third-eye').effect?.abilities).toEqual([{ name: 'Third Eye', description: 'Sees.' }]);
    expect(option('melee-weapons-stick').effect?.weaponIds).toEqual(['stick']);
  });

  it('prices the pick under its item key and reads the step', () => {
    expect(unit.wargearPoints).toEqual({ 'big beast': 10 });
    expect(Object.values(unit.modelGroups)[0].weaponStep).toEqual({ groupIds: ['melee-weapons'], free: 2, points: 5 });
    expect(priceKey('Heavy Aspect-armour (Mk X)')).toBe(itemKeyOf('Heavy Aspect-armour (Mk X)'));
  });

  it('takes the keyword changes of the table', () => {
    const changed = finish(hero(third + beast), {
      section: { keywords: { 'Third Eye': { add: ['Gadget'], drop: ['Psyker'] } } },
    });
    expect(changed.option('specialisms-third-eye').effect?.keywords).toEqual({ add: ['Gadget'] });
    expect(unusedCrucibleRows(changed.built.run, changed.built.table).filter((row) => /keyword/.test(row))).toEqual([]);
  });

  it('throws on a statline modifier it does not read', () => {
    const odd = entry('s-odd', 'Odd Shape', { modifiers: stat('append', 'T', '1') });
    expect(() => finish(hero(third + odd))).toThrow('statline modifier not read: Odd Shape append T');
  });
});

describe('the datasheet as a whole', () => {
  it('keeps the weapons something names and the fixed equipment', () => {
    const horn =
      '<selectionEntries>' +
      melee('w-horn', 'Horn', { extra: '<constraints><constraint type="min" value="1" field="selections" scope="parent"/></constraints>' }) +
      '</selectionEntries>';
    const spare = { id: 'spare', name: 'Spare', type: 'Ranged' } as unknown as Weapon;
    const { unit } = finish(datasheetOf(picks(third, stick), horn + wrap('modifiers', further(3, 5))), {}, [spare]);
    expect(unit.weapons.map((w) => w.id).sort()).toEqual(['horn', 'stick']);
  });

  it('makes one weapon of each profile where the gods differ', () => {
    const guns = group(
      'g-ranged',
      'Ranged weapons',
      group('g-red', 'Red', ranged('w-a', 'Cannon', { strength: '4' })) +
        group('g-green', 'Green', ranged('w-b', 'Cannon', { strength: '6' }))
    );
    const { unit, group: model } = finish(datasheetOf(picks(third, guns), wrap('modifiers', further(3, 5))));
    const named = model.availableOptions.flatMap((o) => (o.groupId === 'ranged-weapons' ? o.effect?.weaponIds ?? [] : []));
    expect(new Set(named).size).toBe(2);
    expect(unit.weapons.map((w) => w.id)).toEqual(named);
  });

  it('fails on one priced name for two picks', () => {
    const twin = entry('s-twin', 'Twin', { extra: price(5) });
    const again = entry('a-twin', 'Twin', { extra: price(10) });
    const sheet = datasheetOf(picks(twin, stick, again), wrap('modifiers', further(3, 5)));
    expect(() => finish(sheet)).toThrow('two prices');
  });

  it('needs a step unless the table says there is none', () => {
    const sheet = hero(third, stick, '');
    expect(() => finish(sheet)).toThrow('no price for further weapons');
    expect(finish(sheet, { datasheet: { noStep: true } }).group.weaponStep).toBeUndefined();
  });

  it('limits a pick of the table to one per army', () => {
    const { option } = finish(hero(third), { section: { armyMax: ['Stick'] } });
    expect(option('melee-weapons-stick').armyMax).toBe(1);
    expect(option('specialisms-third-eye').armyMax).toBeUndefined();
  });
});

describe('the archetype save', () => {
  it.each([
    'This model has a 4+ invulnerable save.',
    'A Craftworld Warleader has a 4+ Invulnerable save.',
    'An Archtormentor has a 4+ Invulnerable save',
  ])('has no condition in "%s"', (description) => {
    expect(saveCondition(description)).toBeUndefined();
  });

  it('keeps a text that says when it holds', () => {
    const against = 'This model has a 4+ invulnerable save against ranged attacks.';
    expect(saveCondition('^^' + against + '^^')).toBe(against);
  });
});

describe('keyword changes BSData puts where they are not read', () => {
  const changes = { modifiers: category('add', 'c-psy') };
  const carried = { ...changes, extra: '<constraints><constraint type="min" value="1" field="selections" scope="parent"/></constraints>' };
  const plain = picks(third, stick);
  const cases: [string, string, Options][] = [
    ['a group inside a pick group', datasheetOf(picks(third, group('g-melee', 'Melee weapons', melee('w-stick', 'Stick'), category('add', 'c-psy')))), {}],
    ['a loose weapon', datasheetOf(plain, wrap('selectionEntries', melee('w-fang', 'Fang', changes))), { section: { loose: [{ name: 'Fang' }] } }],
    ['fixed equipment', datasheetOf(plain, wrap('selectionEntries', melee('w-horn', 'Horn', carried))), {}],
    ['what a chapter holds', datasheetOf(plain + group('g-chapter', 'Chapter', entry('ch', 'Red Chapter', { extra: wrap('selectionEntries', entry('in', 'Inner', changes)) }))), {}],
    [
      'a link to the model',
      datasheetOf(
        plain,
        '<entryLinks><entryLink id="l-model" type="selectionEntry" targetId="m" name="Body">' +
          wrap('modifiers', category('add', 'c-psy')) +
          '</entryLink></entryLinks>' +
          '<selectionEntries><selectionEntry type="model" id="m" name="Body"/></selectionEntries>'
      ),
      {},
    ],
  ];
  it.each(cases)('throws on one on %s', (_where, sheet, options) => {
    expect(() => build(sheet, options)).toThrow('keyword change not read');
  });
});

import { beforeAll, describe, expect, it } from 'vitest';

import type { ModelGroup, Unit, WargearChoiceGroup, WargearOption } from '@/types/army';
import {
  changeWargear,
  defaultCopies,
  derivedDefaults,
  effectiveWargear,
  getWargearView,
  getWargearWarnings,
  isFilledByDefaults,
} from './wargearSelection';
import type { WargearCounts } from './wargearSelection';
import { buildRosterIndex, hydrateUnit, toStoredUnit } from './storedArmyHydration';
import { newShapeContext, sanitizeStoredUnit } from './storedArmyShape';
import { HAS_REAL_DATA, loadRealFactionSync } from './testRealData';

const STATS = {
  movement: 6,
  toughness: 4,
  save: '3+',
  wounds: 2,
  leadership: '6+',
  objectiveControl: 1,
};

const realUnit = (list: unknown, id: string): Unit => {
  const found = (list as Unit[]).find((u) => u.id === id);
  if (found === undefined) throw new Error(`no unit ${id}`);
  return found;
};

let sternguard: Unit;
let battleSisters: Unit;

beforeAll(() => {
  if (!HAS_REAL_DATA) return;
  sternguard = realUnit(loadRealFactionSync('space-marines'), 'sternguard-veteran-squad');
  battleSisters = realUnit(loadRealFactionSync('adepta-sororitas'), 'battle-sisters-squad');
});

/** Sternguard ids. */
const SERGEANT = 'sternguard-veteran-sergeant';
const SPECIAL = 'sternguard-veteran-w-special-weapon';
const BOLT_RIFLE = 'sternguard-veteran-w-bolt-rifle';
const COMBI = 'weapon-option-combi-weapon';
const SERGEANT_BOLT_RIFLE = 'weapon-option-sternguard-bolt-rifle';
const POWER_FIST = 'melee-option-power-fist';
const POWER_WEAPON = 'melee-option-power-weapon';

/** Battle Sisters ids. */
const HEAVY_SISTER = 'battle-sister-w-special-or-heavy-weapon';

const sternguardAt = (models: number, specials = 0): Record<string, number> => ({
  [SERGEANT]: 1,
  [BOLT_RIFLE]: models - 1 - specials,
  [SPECIAL]: specials,
  'sternguard-veteran-w-combi-weapon': 0,
});

const sistersWith = (heavy: number): Record<string, number> => ({
  'sister-superior': 1,
  'battle-sister': 9 - heavy,
  'battle-sister-w-simulacrum-imperialis': 0,
  [HEAVY_SISTER]: heavy,
  'battle-sister-w-special-weapon': 0,
});

/** A model group with one choice group of the given options, for the rules the real data can't show. */
const fixtureUnit = (
  group: Partial<WargearChoiceGroup>,
  options: Partial<WargearOption>[],
  modelGroup: Partial<ModelGroup> = {}
): Unit => {
  const full: WargearChoiceGroup = {
    id: 'g',
    name: 'Weapon',
    min: 1,
    max: 1,
    defaultOptionIds: [],
    ...group,
  };
  const mg: ModelGroup = {
    id: 'm',
    name: 'Model',
    category: 'follower',
    stats: STATS,
    minQuantity: 0,
    maxQuantity: 10,
    availableOptions: options.map((o) => ({
      id: 'x',
      description: 'x',
      groupId: full.id,
      ...o,
    })),
    equippedWargear: [],
    wargearGroups: [full],
    ...modelGroup,
  };
  return {
    id: 'fixture',
    name: 'Fixture',
    faction: 'Test',
    role: 'ELITES',
    basePoints: 10,
    stats: STATS,
    options: [],
    weapons: [],
    abilities: [],
    modelGroups: { m: mg },
  };
};

const opt = (id: string, extra: Partial<WargearOption> = {}): Partial<WargearOption> => ({
  id,
  description: id,
  name: id,
  ...extra,
});

describe('derived defaults', () => {
  it.runIf(HAS_REAL_DATA)('gives each model of the group one copy of its default', () => {
    expect(derivedDefaults(sternguard, sternguardAt(5), undefined)).toEqual({
      [SERGEANT]: { [SERGEANT_BOLT_RIFLE]: 1 },
    });
  });

  it('follows the model count', () => {
    const unit = fixtureUnit({ defaultOptionIds: ['a'] }, [opt('a'), opt('b')]);
    expect(derivedDefaults(unit, { m: 1 }, undefined)).toEqual({ m: { a: 1 } });
    expect(derivedDefaults(unit, { m: 4 }, undefined)).toEqual({ m: { a: 4 } });
    expect(derivedDefaults(unit, { m: 0 }, undefined)).toEqual({});
  });

  it('carries min copies of a single default when min is above 1', () => {
    const unit = fixtureUnit({ min: 2, max: 2, defaultOptionIds: ['a'] }, [opt('a'), opt('b')]);
    expect(derivedDefaults(unit, { m: 1 }, undefined)).toEqual({ m: { a: 2 } });
    expect(derivedDefaults(unit, { m: 3 }, undefined)).toEqual({ m: { a: 6 } });
  });

  it('carries one copy of each of several defaults', () => {
    const unit = fixtureUnit({ min: 2, max: 2, defaultOptionIds: ['a', 'b'] }, [
      opt('a'),
      opt('b'),
      opt('c'),
    ]);
    expect(derivedDefaults(unit, { m: 2 }, undefined)).toEqual({ m: { a: 2, b: 2 } });
  });

  it('does not carry more copies than the default option allows', () => {
    const group: Partial<WargearChoiceGroup> = { min: 2, max: 2, defaultOptionIds: ['a'] };
    const unit = fixtureUnit(group, [opt('a', { max: 1 }), opt('b')]);
    expect(
      defaultCopies({ id: 'g', name: 'g', min: 2, max: 2, defaultOptionIds: ['a'] }, [
        { id: 'a', description: 'a', max: 1 },
      ])
    ).toBe(1);
    expect(derivedDefaults(unit, { m: 1 }, undefined)).toEqual({ m: { a: 1 } });
    // The rest of the minimum is a choice the data does not name: it stays unpicked.
    expect(getWargearWarnings(unit, { m: 1 }, undefined)).toEqual(['Choose a weapon for Model']);
  });

  it.runIf(HAS_REAL_DATA)('has no default for a group without one', () => {
    expect(derivedDefaults(battleSisters, sistersWith(1), undefined)[HEAVY_SISTER]).toBeUndefined();
  });

  it('lets swapped-in picks displace the defaults, first default first', () => {
    const unit = fixtureUnit({ min: 2, max: 2, defaultOptionIds: ['a', 'b'] }, [
      opt('a'),
      opt('b'),
      opt('c'),
    ]);
    expect(effectiveWargear(unit, { m: 1 }, { m: { c: 1 } })).toEqual({ m: { b: 1, c: 1 } });
    expect(effectiveWargear(unit, { m: 1 }, { m: { c: 2 } })).toEqual({ m: { c: 2 } });
  });
});

describe.runIf(HAS_REAL_DATA)('effective wargear', () => {
  it('is the defaults plus the stored picks', () => {
    expect(
      effectiveWargear(sternguard, sternguardAt(5), { [SERGEANT]: { [POWER_FIST]: 1 } })
    ).toEqual({
      [SERGEANT]: { [SERGEANT_BOLT_RIFLE]: 1, [POWER_FIST]: 1 },
    });
  });

  it('drops a default that a pick replaced', () => {
    expect(effectiveWargear(sternguard, sternguardAt(5), { [SERGEANT]: { [COMBI]: 1 } })).toEqual({
      [SERGEANT]: { [COMBI]: 1 },
    });
  });

  it('counts nothing for a model group with no models, and restores its picks at 1 model', () => {
    const picks: WargearCounts = { [HEAVY_SISTER]: { 'weapon-meltagun': 1 } };
    expect(effectiveWargear(battleSisters, sistersWith(0), picks)[HEAVY_SISTER]).toBeUndefined();
    expect(effectiveWargear(battleSisters, sistersWith(1), picks)[HEAVY_SISTER]).toEqual({
      'weapon-meltagun': 1,
    });
    expect(getWargearView(battleSisters, sistersWith(0), picks).map((v) => v.id)).toEqual([
      'sister-superior',
    ]);
  });

  it('ignores ids the datasheet does not have and hostile counts', () => {
    const picks = {
      nope: { x: 1 },
      [SERGEANT]: { 'not-an-option': 3, [POWER_FIST]: -2, [POWER_WEAPON]: NaN },
    } as WargearCounts;
    expect(effectiveWargear(sternguard, sternguardAt(5), picks)).toEqual({
      [SERGEANT]: { [SERGEANT_BOLT_RIFLE]: 1 },
    });
  });
});

describe.runIf(HAS_REAL_DATA)('Sternguard Veteran Squad', () => {
  const view = (composition: Record<string, number>, picks?: WargearCounts) =>
    getWargearView(sternguard, composition, picks);

  it('shows the sergeant only, with the bolt rifle selected by default', () => {
    const sections = view(sternguardAt(5));
    expect(sections.map((s) => s.id)).toEqual([SERGEANT]);
    const weapon = sections[0].groups[0];
    expect(weapon.name).toBe('Weapon Option');
    expect(weapon.kind).toBe('select');
    expect(weapon.options.map((o) => [o.name, o.count])).toEqual([
      ['Combi-weapon', 0],
      ['Sternguard Bolt Rifle', 1],
    ]);
    // The carried bolt rifle is the group's default: not listed twice.
    expect(sections[0].defaultWargear).toEqual(['Sternguard Bolt Pistol', 'Close combat weapon']);
  });

  it('replaces the default when the combi-weapon is chosen, and back', () => {
    const picked = changeWargear(sternguard, sternguardAt(5), undefined, SERGEANT, COMBI, 'select');
    expect(picked).toEqual({ [SERGEANT]: { [COMBI]: 1 } });
    const back = changeWargear(
      sternguard,
      sternguardAt(5),
      picked,
      SERGEANT,
      SERGEANT_BOLT_RIFLE,
      'select'
    );
    expect(back).toBeUndefined();
  });

  it('makes the melee option unavailable once a combi-weapon is chosen', () => {
    const combi: WargearCounts = { [SERGEANT]: { [COMBI]: 1 } };
    const melee = view(sternguardAt(5), combi)[0].groups.find((g) => g.id === 'melee-option');
    expect(melee?.unavailable).toBe(true);
    expect(melee?.options.every((o) => !o.canAdd)).toBe(true);
    expect(changeWargear(sternguard, sternguardAt(5), combi, SERGEANT, POWER_FIST, 'select')).toBe(
      combi
    );
    // Before the combi-weapon, the melee option can be picked.
    const free = view(sternguardAt(5))[0].groups.find((g) => g.id === 'melee-option');
    expect(free?.unavailable).toBe(false);
    expect(free?.options.every((o) => o.canAdd)).toBe(true);
  });

  it('warns, and keeps the pick, when a combi-weapon follows a melee option', () => {
    const melee: WargearCounts = { [SERGEANT]: { [POWER_FIST]: 1 } };
    const both = changeWargear(sternguard, sternguardAt(5), melee, SERGEANT, COMBI, 'select');
    expect(both).toEqual({ [SERGEANT]: { [POWER_FIST]: 1, [COMBI]: 1 } });
    expect(getWargearWarnings(sternguard, sternguardAt(5), both)).toEqual([
      'Sternguard Veteran Sergeant: Melee Option has 1 chosen, over its limit of 0',
    ]);
    // The user can still take it back.
    const removed = changeWargear(
      sternguard,
      sternguardAt(5),
      both,
      SERGEANT,
      POWER_FIST,
      'remove'
    );
    expect(getWargearWarnings(sternguard, sternguardAt(5), removed)).toEqual([]);
  });

  it('lets a melee option be chosen and swapped, one at a time', () => {
    const fist = changeWargear(
      sternguard,
      sternguardAt(5),
      undefined,
      SERGEANT,
      POWER_FIST,
      'select'
    );
    const sword = changeWargear(
      sternguard,
      sternguardAt(5),
      fist,
      SERGEANT,
      POWER_WEAPON,
      'select'
    );
    expect(sword).toEqual({ [SERGEANT]: { [POWER_WEAPON]: 1 } });
    expect(
      changeWargear(sternguard, sternguardAt(5), sword, SERGEANT, POWER_WEAPON, 'remove')
    ).toBeUndefined();
  });

  it('cannot remove a derived default, only swap it', () => {
    const bolt = view(sternguardAt(5))[0].groups[0].options.find(
      (o) => o.id === SERGEANT_BOLT_RIFLE
    );
    expect(bolt?.canRemove).toBe(false);
    expect(
      changeWargear(sternguard, sternguardAt(5), undefined, SERGEANT, SERGEANT_BOLT_RIFLE, 'remove')
    ).toBeUndefined();
  });

  it('asks for a weapon on a special-weapon veteran, with counters for two of them at 10 models', () => {
    const at10 = sternguardAt(10, 2);
    const special = view(at10).find((s) => s.id === SPECIAL);
    expect(special?.models).toBe(2);
    expect(special?.groups[0].kind).toBe('counter');
    expect(special?.groups[0].limit).toBe(2);
    expect(getWargearWarnings(sternguard, at10, undefined)).toEqual([
      'Choose a weapon option (2 more) for Sternguard Veteran w/ Special Weapon',
    ]);
    let picks: WargearCounts | undefined;
    picks = changeWargear(sternguard, at10, picks, SPECIAL, 'weapon-option-pyrecannon', 'add');
    picks = changeWargear(
      sternguard,
      at10,
      picks,
      SPECIAL,
      'weapon-option-sternguard-heavy-bolter',
      'add'
    );
    expect(picks).toEqual({
      [SPECIAL]: { 'weapon-option-pyrecannon': 1, 'weapon-option-sternguard-heavy-bolter': 1 },
    });
    expect(getWargearWarnings(sternguard, at10, picks)).toEqual([]);
    // Both slots are taken: a third pick is refused.
    expect(changeWargear(sternguard, at10, picks, SPECIAL, 'weapon-option-pyrecannon', 'add')).toBe(
      picks
    );
  });

  it('keeps the picks of two special weapon veterans when the squad drops to 9 models', () => {
    const picks: WargearCounts = {
      [SPECIAL]: { 'weapon-option-pyrecannon': 1, 'weapon-option-sternguard-heavy-bolter': 1 },
    };
    expect(getWargearWarnings(sternguard, sternguardAt(10, 2), picks)).toEqual([]);
    // Nine models: the model group's maximum is back to 1 (`getUnitWarnings` says so), the picks stay.
    expect(effectiveWargear(sternguard, sternguardAt(9, 2), picks)[SPECIAL]).toEqual(
      picks[SPECIAL]
    );
  });
});

describe.runIf(HAS_REAL_DATA)('Battle Sisters Squad', () => {
  const sections = (heavy: number, picks?: WargearCounts) =>
    getWargearView(battleSisters, sistersWith(heavy), picks);
  const chosen = (name: string) => `weapon-${name}`;

  it('shows six unpicked weapons for one special or heavy weapon sister, and a warning', () => {
    const view = sections(1).find((s) => s.id === HEAVY_SISTER);
    const weapon = view?.groups[0];
    expect(weapon?.kind).toBe('select');
    expect(weapon?.options).toHaveLength(6);
    expect(weapon?.options.every((o) => o.count === 0 && o.canAdd)).toBe(true);
    expect(getWargearWarnings(battleSisters, sistersWith(1), undefined)).toEqual([
      'Choose a weapon for Battle Sister w/ Special or Heavy Weapon',
    ]);
  });

  it('clears the warning once a weapon is picked, and replaces it when another is picked', () => {
    const melta = changeWargear(
      battleSisters,
      sistersWith(1),
      undefined,
      HEAVY_SISTER,
      chosen('meltagun'),
      'select'
    );
    expect(melta).toEqual({ [HEAVY_SISTER]: { [chosen('meltagun')]: 1 } });
    expect(getWargearWarnings(battleSisters, sistersWith(1), melta)).toEqual([]);
    const heavy = changeWargear(
      battleSisters,
      sistersWith(1),
      melta,
      HEAVY_SISTER,
      chosen('heavy-bolter'),
      'select'
    );
    expect(heavy).toEqual({ [HEAVY_SISTER]: { [chosen('heavy-bolter')]: 1 } });
    const none = changeWargear(
      battleSisters,
      sistersWith(1),
      heavy,
      HEAVY_SISTER,
      chosen('heavy-bolter'),
      'remove'
    );
    expect(none).toBeUndefined();
    expect(getWargearWarnings(battleSisters, sistersWith(1), none)).toHaveLength(1);
  });

  it('warns for nothing when no such sister is in the unit', () => {
    expect(getWargearWarnings(battleSisters, sistersWith(0), undefined)).toEqual([]);
  });

  it('shows counters when there are two, and refuses a third pick', () => {
    const two = sections(2).find((s) => s.id === HEAVY_SISTER)?.groups[0];
    expect(two?.kind).toBe('counter');
    expect(two?.limit).toBe(2);
    expect(getWargearWarnings(battleSisters, sistersWith(2), undefined)).toEqual([
      'Choose a weapon (2 more) for Battle Sister w/ Special or Heavy Weapon',
    ]);
    let picks: WargearCounts | undefined;
    picks = changeWargear(
      battleSisters,
      sistersWith(2),
      picks,
      HEAVY_SISTER,
      chosen('meltagun'),
      'add'
    );
    picks = changeWargear(
      battleSisters,
      sistersWith(2),
      picks,
      HEAVY_SISTER,
      chosen('meltagun'),
      'add'
    );
    expect(picks).toEqual({ [HEAVY_SISTER]: { [chosen('meltagun')]: 2 } });
    expect(
      changeWargear(
        battleSisters,
        sistersWith(2),
        picks,
        HEAVY_SISTER,
        chosen('multi-melta'),
        'add'
      )
    ).toBe(picks);
  });

  it('keeps a pick that no longer fits when the count drops, and warns', () => {
    const picks: WargearCounts = { [HEAVY_SISTER]: { [chosen('meltagun')]: 2 } };
    expect(getWargearWarnings(battleSisters, sistersWith(1), picks)).toEqual([
      'Battle Sister w/ Special or Heavy Weapon: Weapon has 2 chosen, over its limit of 1',
    ]);
  });
});

describe('counters and limits', () => {
  it('limits a pick-N group to max times the models', () => {
    const unit = fixtureUnit({ min: 0, max: 2 }, [opt('a'), opt('b')]);
    let picks: WargearCounts | undefined;
    picks = changeWargear(unit, { m: 1 }, picks, 'm', 'a', 'add');
    picks = changeWargear(unit, { m: 1 }, picks, 'm', 'b', 'add');
    expect(picks).toEqual({ m: { a: 1, b: 1 } });
    expect(changeWargear(unit, { m: 1 }, picks, 'm', 'a', 'add')).toBe(picks);
    // Three models allow six.
    expect(changeWargear(unit, { m: 3 }, picks, 'm', 'a', 'add')).toEqual({ m: { a: 2, b: 1 } });
  });

  it('limits an option to its own max per model, inside a roomier group', () => {
    const unit = fixtureUnit({ min: 0, max: 3 }, [opt('a', { max: 1 }), opt('b')]);
    const one = changeWargear(unit, { m: 1 }, undefined, 'm', 'a', 'add');
    expect(changeWargear(unit, { m: 1 }, one, 'm', 'a', 'add')).toBe(one);
    expect(changeWargear(unit, { m: 2 }, one, 'm', 'a', 'add')).toEqual({ m: { a: 2 } });
  });

  it('limits an option across the whole unit with unitMax', () => {
    const base = fixtureUnit({ min: 0, max: 1 }, [opt('a', { unitMax: 1 })]);
    const second: ModelGroup = {
      ...(base.modelGroups as Record<string, ModelGroup>).m,
      id: 'n',
      name: 'Other',
    };
    const unit: Unit = { ...base, modelGroups: { ...base.modelGroups, n: second } };
    const composition = { m: 1, n: 1 };
    const first = changeWargear(unit, composition, undefined, 'm', 'a', 'add');
    expect(first).toEqual({ m: { a: 1 } });
    expect(changeWargear(unit, composition, first, 'n', 'a', 'add')).toBe(first);
    const over: WargearCounts = { m: { a: 1 }, n: { a: 1 } };
    expect(getWargearWarnings(unit, composition, over)).toEqual([
      'a: 2 in the unit, over its limit of 1 per unit',
    ]);
  });

  it('reads perModels as max per block of that many models in the unit', () => {
    const unit = fixtureUnit({ min: 0, max: 1, perModels: 5 }, [opt('a')]);
    expect(changeWargear(unit, { m: 4 }, undefined, 'm', 'a', 'add')).toBeUndefined();
    const picks = changeWargear(unit, { m: 5 }, undefined, 'm', 'a', 'add');
    expect(picks).toEqual({ m: { a: 1 } });
    expect(changeWargear(unit, { m: 9 }, picks, 'm', 'a', 'add')).toBe(picks);
    expect(changeWargear(unit, { m: 10 }, picks, 'm', 'a', 'add')).toEqual({ m: { a: 2 } });
    expect(getWargearWarnings(unit, { m: 4 }, picks)).toEqual([
      'Model: Weapon has 1 chosen, over its limit of 0',
    ]);
  });

  it('enables a group whose base max is 0 only while its modifier holds', () => {
    const unit = fixtureUnit(
      {
        min: 0,
        max: 0,
        limitModifiers: [
          {
            field: 'max',
            op: 'set',
            value: 1,
            when: { count: { kind: 'models' }, op: 'atLeast', value: 3 },
          },
        ],
      },
      [opt('a')]
    );
    expect(getWargearView(unit, { m: 2 }, undefined)).toEqual([]);
    const at3 = getWargearView(unit, { m: 3 }, undefined);
    expect(at3[0].groups[0].limit).toBe(3); // 1 per model, three models
    expect(at3[0].groups[0].options[0].canAdd).toBe(true);
  });

  it('hides an option whose own max is 0, unless it is carried', () => {
    const unit = fixtureUnit({ min: 0, max: 2 }, [opt('a'), opt('b', { max: 0 })]);
    expect(getWargearView(unit, { m: 1 }, undefined)[0].groups[0].options.map((o) => o.id)).toEqual(
      ['a']
    );
    expect(
      getWargearView(unit, { m: 1 }, { m: { b: 1 } })[0].groups[0].options.map((o) => o.id)
    ).toEqual(['a', 'b']);
  });

  it('refuses an unknown id, an empty model group and a remove with nothing stored', () => {
    const unit = fixtureUnit({ min: 0, max: 2 }, [opt('a')]);
    expect(changeWargear(unit, { m: 1 }, undefined, 'm', 'zzz', 'add')).toBeUndefined();
    expect(changeWargear(unit, { m: 1 }, undefined, 'nope', 'a', 'add')).toBeUndefined();
    expect(changeWargear(unit, { m: 0 }, undefined, 'm', 'a', 'add')).toBeUndefined();
    expect(changeWargear(unit, { m: 1 }, undefined, 'm', 'a', 'remove')).toBeUndefined();
    expect(changeWargear(unit, { m: 1 }, undefined, '__proto__', 'a', 'add')).toBeUndefined();
  });

  it('keeps counters apart: removing lowers only the stored copies', () => {
    const unit = fixtureUnit({ min: 0, max: 3 }, [opt('a')]);
    const two: WargearCounts = { m: { a: 2 } };
    expect(changeWargear(unit, { m: 1 }, two, 'm', 'a', 'remove')).toEqual({ m: { a: 1 } });
  });

  it('a counter group with defaults swaps: adding another option displaces a default', () => {
    const unit = fixtureUnit({ min: 2, max: 2, defaultOptionIds: ['a'] }, [opt('a'), opt('b')]);
    let picks: WargearCounts | undefined;
    picks = changeWargear(unit, { m: 1 }, picks, 'm', 'b', 'add');
    expect(effectiveWargear(unit, { m: 1 }, picks)).toEqual({ m: { a: 1, b: 1 } });
    picks = changeWargear(unit, { m: 1 }, picks, 'm', 'b', 'add');
    expect(effectiveWargear(unit, { m: 1 }, picks)).toEqual({ m: { b: 2 } });
    expect(changeWargear(unit, { m: 1 }, picks, 'm', 'b', 'add')).toBe(picks);
    // Adding another copy of the default is not a swap: the group is full.
    expect(changeWargear(unit, { m: 1 }, undefined, 'm', 'a', 'add')).toBeUndefined();
  });
});

describe('view', () => {
  it.runIf(HAS_REAL_DATA)(
    'renders nothing for a model group with no choice groups and no options',
    () => {
      expect(getWargearView(sternguard, sternguardAt(5), undefined).map((s) => s.id)).toEqual([
        SERGEANT,
      ]);
    }
  );

  it('renders nothing for a unit with no model groups', () => {
    expect(getWargearView({ modelGroups: undefined }, {}, undefined)).toEqual([]);
  });
});

describe('a group its defaults fill', () => {
  /** Two arms, each starting with a different one of three weapons. */
  const arms = (group: Partial<WargearChoiceGroup> = {}): Unit =>
    fixtureUnit({ min: 2, max: 2, defaultOptionIds: ['a', 'b'], ...group }, [
      opt('a'),
      opt('b'),
      opt('c'),
    ]);
  const one = { m: 1 };
  const click = (
    unit: Unit,
    picks: WargearCounts | undefined,
    id: string,
    action: 'add' | 'remove' = 'add',
    models = one
  ) => changeWargear(unit, models, picks, 'm', id, action);

  it('is one the group holds exactly, with no rule that can raise its max', () => {
    const unit = arms();
    const mg = unit.modelGroups?.m as ModelGroup;
    const [group] = mg.wargearGroups as WargearChoiceGroup[];
    expect(isFilledByDefaults(group, mg.availableOptions)).toBe(true);
    expect(isFilledByDefaults({ ...group, max: 4 }, mg.availableOptions)).toBe(false);
    expect(isFilledByDefaults({ ...group, defaultOptionIds: [] }, mg.availableOptions)).toBe(false);
    expect(
      isFilledByDefaults(
        { ...group, limitModifiers: [{ field: 'max', op: 'set', value: 3 }] },
        mg.availableOptions
      )
    ).toBe(false);
  });

  it('carries one copy of each default for each model', () => {
    expect(effectiveWargear(arms(), one, undefined)).toEqual({ m: { a: 1, b: 1 } });
    expect(effectiveWargear(arms(), { m: 3 }, undefined)).toEqual({ m: { a: 3, b: 3 } });
  });

  it('carries two copies of an option listed twice, not min copies of each listing', () => {
    const unit = arms({ defaultOptionIds: ['a', 'a'] });
    expect(effectiveWargear(unit, one, undefined)).toEqual({ m: { a: 2 } });
    expect(effectiveWargear(unit, { m: 2 }, undefined)).toEqual({ m: { a: 4 } });
    expect(getWargearWarnings(unit, one, undefined)).toEqual([]);
  });

  it('swaps a default for another option, first default first', () => {
    const picks = click(arms(), undefined, 'c');
    expect(effectiveWargear(arms(), one, picks)).toEqual({ m: { b: 1, c: 1 } });
    expect(click(arms(), picks, 'c', 'remove')).toBeUndefined();
  });

  it('trades one default for another copy of the other, either way round, and back', () => {
    const unit = arms();
    const moreB = click(unit, undefined, 'b');
    expect(effectiveWargear(unit, one, moreB)).toEqual({ m: { b: 2 } });
    // A stored pick takes its own derived copy first, so two copies are stored as two.
    expect(moreB).toEqual({ m: { b: 2 } });
    const moreA = click(unit, undefined, 'a');
    expect(effectiveWargear(unit, one, moreA)).toEqual({ m: { a: 2 } });
    // Back to one of each, from two of one.
    const back = click(unit, moreA, 'b');
    expect(effectiveWargear(unit, one, back)).toEqual({ m: { a: 1, b: 1 } });
    expect(effectiveWargear(unit, one, click(unit, moreB, 'b', 'remove'))).toEqual({
      m: { a: 1, b: 1 },
    });
  });

  it('refuses a click that would change nothing carried', () => {
    const unit = arms();
    const moreB = click(unit, undefined, 'b');
    expect(click(unit, moreB, 'b')).toBe(moreB);
  });

  it('counts a stored pick of a default as one of the copies, never as an extra one', () => {
    // A unit saved when the option was not a default yet, and picked by hand.
    const unit = arms();
    expect(effectiveWargear(unit, one, { m: { a: 1 } })).toEqual({ m: { a: 1, b: 1 } });
    expect(effectiveWargear(unit, one, { m: { a: 1, b: 1 } })).toEqual({ m: { a: 1, b: 1 } });
    expect(effectiveWargear(unit, one, { m: { a: 1, c: 1 } })).toEqual({ m: { a: 1, c: 1 } });
    // Stored picks past what the group holds are not counted.
    expect(effectiveWargear(unit, one, { m: { b: 5 } })).toEqual({ m: { b: 2 } });
  });

  it('keeps every split of the copies over several models reachable', () => {
    const unit = arms();
    const two = { m: 2 };
    let picks = click(unit, undefined, 'b', 'add', two);
    expect(effectiveWargear(unit, two, picks)).toEqual({ m: { a: 1, b: 3 } });
    picks = click(unit, picks, 'b', 'add', two);
    expect(effectiveWargear(unit, two, picks)).toEqual({ m: { b: 4 } });
    picks = click(unit, picks, 'c', 'add', two);
    expect(effectiveWargear(unit, two, picks)).toEqual({ m: { b: 3, c: 1 } });
  });

  it('keeps a trade through save and reload', () => {
    const unit = arms();
    const picks = click(unit, undefined, 'b');
    const stored = toStoredUnit({ ...unit, composition: one, wargear: picks } as Unit);
    const read = sanitizeStoredUnit(JSON.parse(JSON.stringify(stored)), newShapeContext());
    const loaded = hydrateUnit(
      { ...(read as NonNullable<typeof read>), roster: unit.faction },
      buildRosterIndex([unit]),
      'characters'
    ).unit;
    expect(loaded.wargear).toEqual(picks);
    expect(effectiveWargear(loaded, one, loaded.wargear)).toEqual({ m: { b: 2 } });
  });

  it('leaves a group with room beyond its default alone: a stored pick is an extra copy', () => {
    const unit = fixtureUnit({ min: 1, max: 4, defaultOptionIds: ['a'] }, [opt('a'), opt('b')]);
    expect(effectiveWargear(unit, one, { m: { a: 1 } })).toEqual({ m: { a: 2 } });
  });
});

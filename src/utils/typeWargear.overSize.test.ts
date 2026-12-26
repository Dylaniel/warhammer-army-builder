import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import type { ModelGroup, Unit, UnitPointTier } from '@/types/army';
import { HAS_REAL_DATA, REAL_DATA_DIR } from './testRealData';
import { getHeaderReasons } from './typeReasons';
import type { TypeView } from './typeWargear';
import { normalizeStoredUnit } from './unitNormalize';
import { applyTypeCountChange, getUnitTypeView, getUnitTypeWarnings } from './unitTypeWargear';
import { createArmyUnit, getUnitModelCeiling } from './unitUtils';

/** A saved unit above its size: which headers get a counter, and that it brings the unit down. */

const group = (
  id: string,
  typeId: string,
  min: number,
  max: number,
  extra: Partial<ModelGroup> = {}
): ModelGroup => ({
  id,
  name: id,
  category: 'follower',
  stats: {} as ModelGroup['stats'],
  minQuantity: min,
  maxQuantity: max,
  availableOptions: [],
  equippedWargear: [id],
  wargearNames: { [id]: id },
  typeId,
  typeName: typeId,
  ...extra,
});

const sheet = (groups: ModelGroup[], compositions: Array<Record<string, number>>): Unit => {
  const pointTiers: UnitPointTier[] = compositions.map((composition, i) => ({
    composition,
    points: i + 1,
  }));
  return {
    id: 'made-up',
    name: 'Made Up',
    role: 'Troops',
    basePoints: 1,
    modelGroups: Object.fromEntries(groups.map((g) => [g.id, g])),
    pointTiers,
  } as unknown as Unit;
};

const saved = (unit: Unit, composition: Record<string, number>): Unit =>
  normalizeStoredUnit({ ...createArmyUnit(unit), composition });

const view = (unit: Unit, typeId: string): TypeView =>
  getUnitTypeView(unit).find((v) => v.id === typeId) as TypeView;

const sizeOf = (unit: Unit): number =>
  Object.values(unit.composition ?? {}).reduce((sum, n) => sum + n, 0);

// Four acolytes in every tier (a `fixed` type); the bigger unit adds three hounds.
const retinue = sheet(
  [
    group('leader', 'leader', 1, 1),
    group('rod', 'acolyte', 0, 4),
    group('flame', 'acolyte', 0, 4),
    group('banner', 'acolyte', 0, 1),
    group('hound', 'hound', 0, 3),
  ],
  [
    { leader: 1, rod: 4 },
    { leader: 1, rod: 4, hound: 3 },
  ]
);
const overFull = { leader: 1, rod: 4, flame: 1, banner: 1, hound: 3 };

describe('the header counter of a fixed type', () => {
  it('shows while the type holds more than its number, with "+" refused', () => {
    const unit = saved(retinue, overFull);
    const v = view(unit, 'acolyte');
    expect(v).toMatchObject({ kind: 'fixed', models: 6, showsCounter: true });
    expect([v.canDecrease, v.canIncrease]).toEqual([true, false]);
    expect(applyTypeCountChange(unit, 'acolyte', 1)).toBe(unit);
    expect(getHeaderReasons(unit, getUnitTypeView(unit)).acolyte).toEqual({
      increase: 'At the most models for this unit',
    });
  });

  it('refuses "+" on an over-number type even when the unit has room', () => {
    const unit = saved(retinue, { leader: 1, rod: 4, flame: 2 });
    const v = view(unit, 'acolyte');
    expect(v).toMatchObject({ showsCounter: true, canIncrease: false });
    expect(applyTypeCountChange(unit, 'acolyte', 1)).toBe(unit);
    expect(getHeaderReasons(unit, getUnitTypeView(unit)).acolyte?.increase).toBe(
      'At the most models of this type'
    );
  });

  it('does not show at the number, below it, or in a bigger unit where "-" would work', () => {
    const at = saved(retinue, { leader: 1, rod: 4 });
    const below = saved(retinue, { leader: 1, rod: 3, hound: 3 });
    const bigger = saved(retinue, { leader: 1, rod: 4, hound: 3 });
    for (const unit of [at, below, bigger]) {
      expect(view(unit, 'acolyte').showsCounter).toBe(false);
    }
    expect(view(bigger, 'acolyte').canDecrease).toBe(true);
    expect(view(bigger, 'hound').showsCounter).toBe(true);
  });

  it('clicks down to the legal size, one model at a time, with no warning left', () => {
    let unit = saved(retinue, overFull);
    expect(getUnitTypeWarnings(unit).length).toBeGreaterThan(0);
    const sizes: number[] = [];
    while (view(unit, 'acolyte').showsCounter) {
      unit = applyTypeCountChange(unit, 'acolyte', -1);
      sizes.push(sizeOf(unit));
    }
    expect(sizes).toEqual([9, 8]);
    expect(view(unit, 'acolyte').models).toBe(4);
    expect(getUnitTypeWarnings(unit)).toEqual([]);
  });
});

describe('other types of a unit above its size', () => {
  const squad = sheet(
    [group('champ-a', 'champ', 0, 1), group('champ-b', 'champ', 0, 1), group('man', 'man', 0, 4)],
    [
      { 'champ-a': 1, man: 2 },
      { 'champ-a': 1, man: 4 },
    ]
  );

  it('gives a one-model type that holds two the counter, down to one', () => {
    let unit = saved(squad, { 'champ-a': 1, 'champ-b': 1, man: 4 });
    expect(view(unit, 'champ')).toMatchObject({
      kind: 'oneModel',
      showsCounter: true,
      canIncrease: false,
    });
    unit = applyTypeCountChange(unit, 'champ', -1);
    expect(view(unit, 'champ')).toMatchObject({ models: 1, showsCounter: false });
    expect(sizeOf(unit)).toBe(5);
  });

  const shooters = sheet(
    [
      group('plain', 'shooter', 0, 3, {
        limitModifiers: [
          {
            field: 'max',
            op: 'add',
            value: -1,
            perCount: { kind: 'models', modelGroupIds: ['special'] },
          },
        ],
      }),
      group('special', 'shooter', 0, 4),
    ],
    [{ plain: 2 }, { plain: 3 }]
  );

  it('lets "-" take a swapped model when no "Remove" can move it back', () => {
    const unit = saved(shooters, { special: 4 });
    expect(view(unit, 'shooter').items.some((i) => i.canRemove)).toBe(false);
    expect(view(unit, 'shooter').canDecrease).toBe(true);
    expect(sizeOf(applyTypeCountChange(unit, 'shooter', -1))).toBe(3);
  });

  it('still keeps the swapped models of a unit at its size', () => {
    const unit = saved(shooters, { special: 3 });
    expect(view(unit, 'shooter').canDecrease).toBe(false);
  });
});

describe.runIf(HAS_REAL_DATA)('over-size units of the real data', { timeout: 120_000 }, () => {
  const sheets = (): Unit[] =>
    readdirSync(REAL_DATA_DIR)
      .filter((file) => file.endsWith('.json'))
      .flatMap((file) => JSON.parse(readFileSync(path.join(REAL_DATA_DIR, file), 'utf8')) as Unit[])
      .filter((u) => u.modelGroups !== undefined);

  /** A header "-" the screen draws: the counter's, or a ticked optional single's checkbox. */
  const shownDecrease = (unit: Unit): TypeView | undefined =>
    getUnitTypeView(unit).find(
      (v) => v.canDecrease && (v.showsCounter || (v.kind === 'optionalOne' && v.models > 0))
    );

  it('can all be brought down to their largest size by controls the screen shows', () => {
    const stuck: string[] = [];
    for (const raw of sheets()) {
      const ceiling = getUnitModelCeiling(raw);
      if (ceiling === undefined) continue;
      const most = Object.fromEntries(Object.keys(raw.modelGroups ?? {}).map((id) => [id, 999]));
      let unit = saved(raw, most);
      while (sizeOf(unit) > ceiling) {
        const shown = shownDecrease(unit);
        if (shown === undefined) {
          stuck.push(`${raw.id} ${sizeOf(unit)}>${ceiling}`);
          break;
        }
        unit = applyTypeCountChange(unit, shown.id, -1);
      }
    }
    expect(stuck).toEqual([]);
  });

  it('never include a freshly made unit with a counter on a fixed or one-model type', () => {
    const shown = sheets().flatMap((raw) =>
      getUnitTypeView(createArmyUnit(raw))
        .filter((v) => v.kind !== 'pool' && v.showsCounter)
        .map((v) => `${raw.id} ${v.id}`)
    );
    expect(shown).toEqual([]);
  });
});

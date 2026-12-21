import { beforeAll, describe, expect, it } from 'vitest';

import type { Unit } from '@/types/army';
import { getUnitWarnings } from './unitWarnings';
import { HAS_REAL_DATA, loadRealFactionSync } from './testRealData';

const find = (list: unknown, id: string): Unit => {
  const found = (list as Unit[]).find((u) => u.id === id);
  if (found === undefined) throw new Error(`no unit ${id}`);
  return found;
};

let adeptaSororitas: Unit[] = [];
let sternguard: Unit;
const SPECIAL = 'sternguard-veteran-w-special-weapon';
const BOLT = 'sternguard-veteran-w-bolt-rifle';
const SERGEANT = 'sternguard-veteran-sergeant';

const squadOf = (models: number, specials: number, wargear?: Unit['wargear']): Unit => ({
  ...sternguard,
  composition: { [SERGEANT]: 1, [BOLT]: models - 1 - specials, [SPECIAL]: specials },
  wargear,
});

describe.runIf(HAS_REAL_DATA)('getUnitWarnings', () => {
  beforeAll(() => {
    adeptaSororitas = loadRealFactionSync('adepta-sororitas');
    sternguard = find(loadRealFactionSync('space-marines'), 'sternguard-veteran-squad');
  });
  const picks = {
    [SPECIAL]: { 'weapon-option-pyrecannon': 1, 'weapon-option-sternguard-heavy-bolter': 1 },
  };

  it('is empty for a fresh Sternguard Veteran Squad', () => {
    expect(getUnitWarnings(squadOf(5, 0))).toEqual([]);
  });

  it('is empty for two special weapon veterans at exactly 10 models, once they have weapons', () => {
    expect(getUnitWarnings(squadOf(10, 2, picks))).toEqual([]);
  });

  it('names the over-limit model group at 9 models with two, and keeps the wargear quiet', () => {
    expect(getUnitWarnings(squadOf(9, 2, picks))).toEqual([
      'Sternguard Veteran w/ Special Weapon: 2 models, over its limit of 1',
    ]);
  });

  it('adds the unpicked required choice', () => {
    expect(getUnitWarnings(squadOf(10, 2))).toEqual([
      'Choose a weapon option (2 more) for Sternguard Veteran w/ Special Weapon',
    ]);
  });

  it('warns for a fresh Battle Sisters Squad only once a special or heavy weapon sister is in', () => {
    const squad = find(adeptaSororitas, 'battle-sisters-squad');
    const composition = (heavy: number): Record<string, number> => ({
      'sister-superior': 1,
      'battle-sister': 9 - heavy,
      'battle-sister-w-special-or-heavy-weapon': heavy,
    });
    expect(getUnitWarnings({ ...squad, composition: composition(0) })).toEqual([]);
    expect(getUnitWarnings({ ...squad, composition: composition(1) })).toEqual([
      'Choose a weapon for Battle Sister w/ Special or Heavy Weapon',
    ]);
    expect(
      getUnitWarnings({
        ...squad,
        composition: composition(1),
        wargear: { 'battle-sister-w-special-or-heavy-weapon': { 'weapon-meltagun': 1 } },
      })
    ).toEqual([]);
  });

  it('does not warn for a count a priced tier has itself (Sanctifiers hand flamers)', () => {
    const sanctifiers = find(adeptaSororitas, 'sanctifiers');
    expect(getUnitWarnings(sanctifiers)).toEqual([]);
  });

  it('is empty for a stand-in and for a unit without model groups', () => {
    expect(getUnitWarnings({ ...sternguard, missingDatasheet: true })).toEqual([]);
    expect(getUnitWarnings({ ...sternguard, modelGroups: undefined })).toEqual([]);
  });
});

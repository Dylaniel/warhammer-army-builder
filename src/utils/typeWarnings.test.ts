import { beforeAll, describe, expect, it } from 'vitest';

import type { ModelGroup, Unit, WargearChoiceGroup, WargearOption } from '@/types/army';
import { getTypeWarnings } from './typeWarnings';
import { getUnitTypeWarnings } from './unitTypeWargear';
import { createArmyUnit } from './unitUtils';
import { getUnitWarnings } from './unitWarnings';
import { HAS_REAL_DATA, loadRealFactionSync } from './testRealData';

// Real units from factions-v3: fast, but with an explicit timeout so a loaded suite cannot trip the default.
const realUnit = (list: unknown, id: string): Unit => {
  const found = (list as Unit[]).find((u) => u.id === id);
  if (found === undefined) throw new Error(`no unit ${id}`);
  return found;
};

describe.runIf(HAS_REAL_DATA)(
  'getTypeWarnings names the type, not the loadout group',
  { timeout: 30_000 },
  () => {
    let sisters: Unit;
    let sternguard: Unit;
    let warriors: Unit;
    beforeAll(() => {
      sisters = realUnit(loadRealFactionSync('adepta-sororitas'), 'battle-sisters-squad');
      sternguard = realUnit(loadRealFactionSync('space-marines'), 'sternguard-veteran-squad');
      warriors = realUnit(
        loadRealFactionSync('tyranids'),
        'tyranid-warriors-with-ranged-bio-weapons'
      );
    });
    it('has nothing to say about a fresh unit that has nothing to choose', () => {
      expect(getUnitTypeWarnings(createArmyUnit(sternguard))).toEqual([]);
      expect(getUnitTypeWarnings(createArmyUnit(sisters))).toEqual([]);
    });

    it('a required choice unpicked: "Choose special weapons for 1 Battle Sister"', () => {
      const unit: Unit = {
        ...createArmyUnit(sisters),
        composition: {
          'sister-superior': 1,
          'battle-sister': 8,
          'battle-sister-w-simulacrum-imperialis': 0,
          'battle-sister-w-special-or-heavy-weapon': 0,
          'battle-sister-w-special-weapon': 1,
        },
      };
      expect(getUnitWarnings(unit)).toEqual([
        'Choose special weapons for Battle Sister w/ Special Weapon',
      ]);
      expect(getUnitTypeWarnings(unit)).toEqual(['Choose special weapons for 1 Battle Sister']);
    });

    it('one sentence per type and choice, summing the members, with a plural type name', () => {
      const unit: Unit = {
        ...createArmyUnit(sisters),
        composition: {
          'sister-superior': 1,
          'battle-sister': 7,
          'battle-sister-w-simulacrum-imperialis': 0,
          'battle-sister-w-special-or-heavy-weapon': 1,
          'battle-sister-w-special-weapon': 1,
        },
      };
      // Two different choice groups ("Weapon" and "Special Weapons"): two sentences.
      expect(getUnitTypeWarnings(unit)).toEqual([
        'Choose a weapon for 1 Battle Sister',
        'Choose special weapons for 1 Battle Sister',
      ]);
    });

    it('a model count over its limit names the type and the loadout', () => {
      const unit: Unit = {
        ...createArmyUnit(sternguard),
        composition: {
          'sternguard-veteran-sergeant': 1,
          'sternguard-veteran-w-bolt-rifle': 6,
          'sternguard-veteran-w-special-weapon': 2,
          'sternguard-veteran-w-combi-weapon': 0,
        },
        wargear: {
          'sternguard-veteran-w-special-weapon': {
            'weapon-option-pyrecannon': 1,
            'weapon-option-sternguard-heavy-bolter': 1,
          },
        },
      };
      expect(getUnitWarnings(unit)).toEqual([
        'Sternguard Veteran w/ Special Weapon: 2 models, over its limit of 1',
      ]);
      expect(getUnitTypeWarnings(unit)).toEqual([
        'Sternguard Veteran (Special Weapon): 2 models, over its limit of 1',
      ]);
    });

    it('a choice group over its cap', () => {
      const unit: Unit = {
        ...createArmyUnit(sisters),
        composition: {
          'sister-superior': 1,
          'battle-sister': 8,
          'battle-sister-w-simulacrum-imperialis': 0,
          'battle-sister-w-special-or-heavy-weapon': 0,
          'battle-sister-w-special-weapon': 1,
        },
        wargear: {
          'battle-sister-w-special-weapon': { 'special-weapons-meltagun': 2 },
        },
      };
      expect(getUnitTypeWarnings(unit)).toContain(
        'Battle Sister (Special Weapon): Special Weapons has 2 chosen, over its limit of 1'
      );
    });

    it('a unit-wide option cap names the item, not the type', () => {
      const base = createArmyUnit(warriors);
      const unit: Unit = {
        ...base,
        wargear: {
          'tyranid-prime': { 'wargear-venom-cannon': 1 },
          'tyranid-warrior': { 'wargear-venom-cannon': 1 },
        },
      };
      expect(getUnitTypeWarnings(unit)).toEqual([
        'Venom cannon: 2 in the unit, over its limit of 1 per unit',
      ]);
      expect(getUnitWarnings(unit)).toEqual(getUnitTypeWarnings(unit));
    });

    it('is empty for a stand-in and for a unit without model groups', () => {
      expect(
        getUnitTypeWarnings({ ...createArmyUnit(sternguard), missingDatasheet: true })
      ).toEqual([]);
      expect(getUnitTypeWarnings({ ...sternguard, modelGroups: undefined })).toEqual([]);
    });
  }
);

describe(
  'getTypeWarnings on a fixture: option caps and counts below a minimum',
  { timeout: 30_000 },
  () => {
    const STATS = {
      movement: 6,
      toughness: 4,
      save: '3+',
      wounds: 2,
      leadership: '6+',
      objectiveControl: 1,
    };
    const option: WargearOption = {
      id: 'flamer',
      description: 'flamer',
      name: 'Flamer',
      groupId: 'special',
      max: 1,
    };
    const choice: WargearChoiceGroup = {
      id: 'special',
      name: 'Special',
      min: 0,
      max: 2,
      defaultOptionIds: [],
    };
    const trooper: ModelGroup = {
      id: 'trooper',
      name: 'Trooper',
      category: 'follower',
      stats: STATS,
      minQuantity: 1,
      maxQuantity: 4,
      availableOptions: [option],
      equippedWargear: [],
      wargearGroups: [choice],
      typeId: 'trooper',
      typeName: 'Trooper',
    };
    const sheet: Unit = {
      id: 'fixture',
      name: 'Fixture',
      faction: 'Test',
      role: 'TROOPS',
      basePoints: 10,
      stats: STATS,
      options: [],
      weapons: [],
      abilities: [],
      modelGroups: { trooper },
    };

    it('an option over its own cap', () => {
      expect(getTypeWarnings(sheet, { trooper: 3 }, { trooper: { flamer: 2 } })).toEqual([]);
      expect(getTypeWarnings(sheet, { trooper: 1 }, { trooper: { flamer: 2 } })).toEqual([
        'Trooper: Flamer 2, over its limit of 1',
      ]);
    });

    it('a count below its minimum', () => {
      expect(getTypeWarnings(sheet, { trooper: 0 }, undefined)).toEqual([
        'Trooper: 0 models, below its minimum of 1',
      ]);
    });
  }
);

describe('getTypeWarnings for [Crucible] units', () => {
  const stats = {
    movement: 6,
    toughness: 4,
    save: '3+',
    wounds: 4,
    leadership: '6+',
    objectiveControl: 1,
  };
  const mkGroup = (id: string, name: string, min: number, max: number): WargearChoiceGroup => ({
    id,
    name,
    min,
    max,
    defaultOptionIds: [],
  });
  const mkCrucible = (groups: WargearChoiceGroup[]): Unit => ({
    id: 'crucible-fixture',
    name: 'Fixture [Crucible]',
    faction: 'Test',
    role: 'HQ',
    basePoints: 60,
    crucible: true,
    stats,
    options: [],
    weapons: [],
    abilities: [],
    modelGroups: {
      hero: {
        id: 'hero',
        name: 'Fixture [Crucible]',
        category: 'leader',
        stats,
        minQuantity: 1,
        maxQuantity: 1,
        availableOptions: groups.map((g) => ({
          id: `${g.id}-opt`,
          groupId: g.id,
          name: `${g.name} Opt`,
          description: `${g.name} Opt`,
        })),
        equippedWargear: [],
        wargearGroups: groups,
        typeId: 'hero',
        typeName: 'Fixture [Crucible]',
      },
    },
  });

  it('uses plain wording for god, ability, melee weapons, and other required groups', () => {
    const unit = mkCrucible([
      mkGroup('god', 'God', 1, 1),
      mkGroup('specialisms', 'Specialism', 0, 1),
      mkGroup('abilities', 'Ability', 1, 1),
      mkGroup('weapon-arm-1', 'Weapon Arm 1', 1, 1),
      mkGroup('melee-weapons', 'Melee weapons', 1, 2),
    ]);
    expect(getTypeWarnings(unit, { hero: 1 }, undefined)).toEqual([
      'Choose a god.',
      'Choose an ability.',
      'Choose: Weapon Arm 1.',
      'Choose at least one melee weapon.',
    ]);
  });

  it('prefixes Vector N: on multi-model [Crucible] units without duplicating lines', () => {
    const base = mkCrucible([
      mkGroup('abilities', 'Vector 1: Ability', 1, 1),
      mkGroup('melee-weapons', 'Vector 1: Melee weapons', 1, 2),
    ]);
    const trio: Unit = {
      ...base,
      modelGroups: {
        v1: { ...base.modelGroups!.hero, id: 'v1', typeId: 'v1', typeName: 'Vector 1' },
        v2: {
          ...base.modelGroups!.hero,
          id: 'v2',
          typeId: 'v2',
          typeName: 'Vector 2',
          wargearGroups: [
            mkGroup('abilities', 'Vector 2: Ability', 1, 1),
            mkGroup('melee-weapons', 'Vector 2: Melee weapons', 1, 2),
          ],
        },
      },
    };
    expect(getTypeWarnings(trio, { v1: 1, v2: 1 }, undefined)).toEqual([
      'Vector 1: Choose an ability.',
      'Vector 1: Choose at least one melee weapon.',
      'Vector 2: Choose an ability.',
      'Vector 2: Choose at least one melee weapon.',
    ]);
  });
});

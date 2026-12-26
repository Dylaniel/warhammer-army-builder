import { beforeAll, describe, expect, it } from 'vitest';

import type { Army, ModelGroup, Unit, WargearChoiceGroup, WargearOption } from '@/types/army';
import { getArmyTotalPoints, getCeilingGrowthError, keepWithinCeiling } from './armyLimits';
import { buildRosterIndex, hydrateUnit, toStoredArmy, toStoredUnit } from './storedArmyHydration';
import { CHIEF, HOOK, paidUnit, WALKER } from './testPaidUnit';
import { normalizeStoredUnit } from './unitNormalize';
import type { WargearOptionView } from './wargearSelection';
import { itemKeyOf } from './itemPrice';
import { getModelTypes } from './modelTypes';
import { countUnitItems } from './typeItems';
import { effectiveWargear } from './wargearSelection';
import { changeTypeCount, changeTypeItem, getTypeViews } from './typeWargear';
import type { TypeItemView, TypeView } from './typeWargear';
import {
  applyTypeCountChange,
  applyTypeItemChange,
  applyTypeWargearChange,
  getUnitTypeView,
  getUnitTypeWarnings,
} from './unitTypeWargear';
import { applyWargearChange } from './unitWargear';
import { calculateUnitPoints, createArmyUnit, normalizeModelGroupComposition } from './unitUtils';
import { getUnitWarnings } from './unitWarnings';
import { isUnitChanged } from './unitChanges';
import { HAS_REAL_DATA, loadRealFactionSync } from './testRealData';

let adeptaSororitas: Unit[] = [];
let astraMilitarum: Unit[] = [];
let chaosSpaceMarines: Unit[] = [];
let spaceMarines: Unit[] = [];
let aeldari: Unit[] = [];
let adeptusCustodes: Unit[] = [];
let adeptusMechanicus: Unit[] = [];
let tyranids: Unit[] = [];
let tauEmpire: Unit[] = [];

beforeAll(() => {
  if (!HAS_REAL_DATA) return;
  adeptaSororitas = loadRealFactionSync('adepta-sororitas');
  astraMilitarum = loadRealFactionSync('astra-militarum');
  chaosSpaceMarines = loadRealFactionSync('chaos-space-marines');
  spaceMarines = loadRealFactionSync('space-marines');
  aeldari = loadRealFactionSync('aeldari');
  adeptusCustodes = loadRealFactionSync('adeptus-custodes');
  adeptusMechanicus = loadRealFactionSync('adeptus-mechanicus');
  tyranids = loadRealFactionSync('tyranids');
  tauEmpire = loadRealFactionSync('t-au-empire');
});

// Every block below builds real units from `factions-v3`; they run in about a second alone, but the
// blocks carry an explicit timeout so a loaded suite cannot trip Vitest's 5 s default.
const realUnit = (list: unknown, id: string): Unit => {
  const found = (list as Unit[]).find((u) => u.id === id);
  if (found === undefined) throw new Error(`no unit ${id}`);
  return found;
};

const typeOf = (unit: Unit, typeId: string): TypeView => {
  const view = getUnitTypeView(unit).find((t) => t.id === typeId);
  if (view === undefined) throw new Error(`no type ${typeId}`);
  return view;
};

const itemOf = (unit: Unit, typeId: string, key: string): TypeItemView => {
  const item = typeOf(unit, typeId).items.find((i) => i.key === key);
  if (item === undefined) throw new Error(`no item ${key} in ${typeId}`);
  return item;
};

/** Item key to count for a whole block, to read it in one assertion. */
const counts = (unit: Unit, typeId: string): Record<string, number> => {
  const result: Record<string, number> = {};
  typeOf(unit, typeId).items.forEach((i) => {
    result[i.key] = i.count;
  });
  return result;
};

const add = (unit: Unit, typeId: string, key: string): Unit =>
  applyTypeItemChange(unit, typeId, key, 'add');
const remove = (unit: Unit, typeId: string, key: string): Unit =>
  applyTypeItemChange(unit, typeId, key, 'remove');

// ---------------------------------------------------------------------------
// Sternguard Veteran Squad (design section 4)
// ---------------------------------------------------------------------------

describe.runIf(HAS_REAL_DATA)('Sternguard Veteran Squad by type', { timeout: 30_000 }, () => {
  let sheet: Unit;
  beforeAll(() => {
    sheet = realUnit(spaceMarines, 'sternguard-veteran-squad');
  });
  const VET = 'sternguard-veteran';
  const SGT = 'sternguard-veteran-sergeant';
  const SPECIAL = 'sternguard-veteran-w-special-weapon';
  const BOLT = 'sternguard-veteran-w-bolt-rifle';
  const COMBI = 'sternguard-veteran-w-combi-weapon';
  const HEAVY = 'sternguard heavy bolter';
  const PYRE = 'pyrecannon';

  /** The squad at `models` models in all, by header clicks from its minimum. */
  const squadAt = (models: number): Unit => {
    let unit = createArmyUnit(sheet);
    while ((unit.composition ?? {})[BOLT] + 1 < models) {
      const next = applyTypeCountChange(unit, VET, 1);
      if (next === unit) throw new Error('cannot reach');
      unit = next;
    }
    return unit;
  };

  it('lists the veteran items once, defaults included, with counts', () => {
    const unit = squadAt(10);
    const view = typeOf(unit, VET);
    expect(view.kind).toBe('pool');
    expect(view.models).toBe(9);
    expect(counts(unit, VET)).toEqual({
      'sternguard bolt pistol': 9,
      'close combat weapon': 9,
      'sternguard bolt rifle': 9,
      'sternguard heavy bolter': 0,
      pyrecannon: 0,
      'combi weapon': 0,
    });
    expect(view.items.map((i) => i.itemClass)).toEqual([
      'fixed',
      'fixed',
      'default',
      'option',
      'option',
      'option',
    ]);
    // Fixed and default items cannot be clicked (owner questions Q1 and Q2 are open).
    view.items
      .filter((i) => i.itemClass === 'fixed' || i.itemClass === 'default')
      .forEach((i) => expect([i.canAdd, i.canRemove]).toEqual([false, false]));
  });

  it('at 10 models: a special weapon is a move plus a pick; total and price stay', () => {
    const unit = squadAt(10);
    expect(unit.totalPoints).toBe(200);
    const one = add(unit, VET, HEAVY);
    expect(one.composition).toMatchObject({ [BOLT]: 8, [SPECIAL]: 1, [COMBI]: 0, [SGT]: 1 });
    expect(one.wargear).toEqual({ [SPECIAL]: { 'weapon-option-sternguard-heavy-bolter': 1 } });
    expect(typeOf(one, VET).models).toBe(9);
    expect(one.totalPoints).toBe(200);
    expect(counts(one, VET)).toMatchObject({
      'sternguard bolt rifle': 8,
      'sternguard heavy bolter': 1,
      pyrecannon: 0,
    });
  });

  it('at 10 models a second special weapon is allowed and a third is refused', () => {
    const one = add(squadAt(10), VET, HEAVY);
    const two = add(one, VET, PYRE);
    expect(two).not.toBe(one);
    expect(two.composition?.[SPECIAL]).toBe(2);
    expect(counts(two, VET)).toMatchObject({ 'sternguard heavy bolter': 1, pyrecannon: 1 });
    // The third, of either weapon, is refused and the buttons say so.
    expect(add(two, VET, HEAVY)).toBe(two);
    expect(add(two, VET, PYRE)).toBe(two);
    expect(itemOf(two, VET, HEAVY).canAdd).toBe(false);
    expect(itemOf(two, VET, PYRE).canAdd).toBe(false);
    // The combi-weapon is another group and still free.
    expect(itemOf(two, VET, 'combi weapon').canAdd).toBe(true);
  });

  it('at 10 models the header "-" is refused with two special weapons, and allowed with one', () => {
    const one = add(squadAt(10), VET, HEAVY);
    const two = add(one, VET, PYRE);
    expect(typeOf(two, VET).canDecrease).toBe(false);
    expect(applyTypeCountChange(two, VET, -1)).toBe(two);
    expect(typeOf(one, VET).canDecrease).toBe(true);
    const nine = applyTypeCountChange(one, VET, -1);
    expect(typeOf(nine, VET).models).toBe(8);
    expect(nine.wargear).toEqual(one.wargear);
    // Removing a special weapon first frees the header again.
    const back = remove(two, VET, PYRE);
    expect(back.composition?.[SPECIAL]).toBe(1);
    expect(applyTypeCountChange(back, VET, -1)).not.toBe(back);
  });

  it('at 9 and at 5 models only one special weapon exists', () => {
    [9, 5].forEach((models) => {
      const unit = squadAt(models);
      const one = add(unit, VET, HEAVY);
      expect(one.composition?.[SPECIAL]).toBe(1);
      expect(add(one, VET, PYRE)).toBe(one);
      expect(itemOf(one, VET, PYRE).canAdd).toBe(false);
    });
    expect(squadAt(5).totalPoints).toBe(100);
    expect(squadAt(9).totalPoints).toBe(200);
  });

  it('header "+" from 9 to 10 models makes the second special weapon possible, and reprices', () => {
    const nine = add(squadAt(9), VET, HEAVY);
    expect(nine.totalPoints).toBe(200);
    expect(itemOf(nine, VET, PYRE).canAdd).toBe(false);
    const ten = applyTypeCountChange(nine, VET, 1);
    expect(typeOf(ten, VET).models).toBe(9);
    expect(itemOf(ten, VET, PYRE).canAdd).toBe(true);
  });

  it('takes combi-weapons up to the whole type (9) and then refuses', () => {
    let unit = squadAt(10);
    for (let i = 1; i <= 9; i += 1) {
      const next = add(unit, VET, 'combi weapon');
      expect(next, `combi ${i}`).not.toBe(unit);
      unit = next;
    }
    expect(counts(unit, VET)).toMatchObject({ 'combi weapon': 9, 'sternguard bolt rifle': 0 });
    expect(unit.composition?.[COMBI]).toBe(9);
    expect(add(unit, VET, 'combi weapon')).toBe(unit);
    expect(unit.totalPoints).toBe(200);
    // Removing one gives the model back to the base group.
    const less = remove(unit, VET, 'combi weapon');
    expect(less.composition).toMatchObject({ [COMBI]: 8, [BOLT]: 1 });
  });

  it('removes from the provider that holds the item and returns the model to the base', () => {
    const unit = add(squadAt(10), VET, HEAVY);
    const back = remove(unit, VET, HEAVY);
    expect(back.composition).toMatchObject({ [BOLT]: 9, [SPECIAL]: 0 });
    expect('wargear' in back).toBe(false);
    expect(remove(back, VET, HEAVY)).toBe(back);
  });

  it('the Sergeant keeps checkboxes: a combi-weapon switches the melee group off', () => {
    const unit = squadAt(10);
    const view = typeOf(unit, SGT);
    expect(view.kind).toBe('oneModel');
    expect(view.groups?.map((g) => [g.name, g.kind, g.unavailable])).toEqual([
      ['Weapon Option', 'select', false],
      ['Melee Option', 'select', false],
    ]);
    // The items of a one-model type are only the fixed ones.
    expect(view.items.every((i) => i.itemClass === 'fixed')).toBe(true);
    const combi = applyTypeWargearChange(unit, SGT, 'weapon-option-combi-weapon', 'select');
    expect(combi.wargear).toEqual({ [SGT]: { 'weapon-option-combi-weapon': 1 } });
    const melee = typeOf(combi, SGT).groups?.find((g) => g.name === 'Melee Option');
    expect(melee?.unavailable).toBe(true);
    expect(melee?.options.every((o) => !o.canAdd)).toBe(true);
    // Back to the default bolt rifle: ticking the default again is a select.
    const bolt = applyTypeWargearChange(
      combi,
      SGT,
      'weapon-option-sternguard-bolt-rifle',
      'select'
    );
    expect('wargear' in bolt).toBe(false);
  });

  it('takes the Sergeant a combi-weapon while a melee pick is held, and warns (a cascade is warned)', () => {
    const unit = applyTypeWargearChange(squadAt(10), SGT, 'melee-option-power-fist', 'select');
    expect(unit.wargear).toEqual({ [SGT]: { 'melee-option-power-fist': 1 } });
    const combi = typeOf(unit, SGT).groups?.[0].options.find((o) => o.id.endsWith('combi-weapon'));
    expect(combi?.canAdd).toBe(true);
    const taken = applyTypeWargearChange(unit, SGT, 'weapon-option-combi-weapon', 'select');
    // Exactly what today's checkbox does on that group.
    expect(taken).not.toBe(unit);
    expect(taken.wargear).toEqual(
      applyWargearChange(unit, SGT, 'weapon-option-combi-weapon', 'select').wargear
    );
    expect(taken.wargear?.[SGT]).toMatchObject({
      'melee-option-power-fist': 1,
      'weapon-option-combi-weapon': 1,
    });
    // The melee pick stays and is warned, in the old wording and the type wording alike.
    expect(getUnitWarnings(taken).join('|')).toContain('over its limit of 0');
    expect(getUnitTypeWarnings(taken).join('|')).toContain('over its limit of 0');
    // The one-model view follows: nothing else is refused beyond changeWargear's own limits.
    const remove = typeOf(taken, SGT).groups?.[1].options.find((o) => o.id.endsWith('power-fist'));
    expect(remove?.canRemove).toBe(true);
  });

  it('a one-model type refuses header clicks and item clicks', () => {
    const unit = squadAt(10);
    expect(typeOf(unit, SGT).canIncrease).toBe(false);
    expect(typeOf(unit, SGT).canDecrease).toBe(false);
    expect(applyTypeCountChange(unit, SGT, 1)).toBe(unit);
    expect(applyTypeItemChange(unit, SGT, 'close combat weapon', 'add')).toBe(unit);
  });

  it('works on the state level too and never touches its input', () => {
    const unit = squadAt(10);
    const state = { composition: unit.composition ?? {}, wargear: unit.wargear };
    const next = changeTypeItem(unit, state, VET, HEAVY, 'add');
    expect(next).not.toBe(state);
    expect(state.composition[BOLT]).toBe(9);
    expect(changeTypeItem(unit, state, VET, 'nope', 'add')).toBe(state);
    expect(changeTypeCount(unit, state, VET, 2)).toBe(state);
    expect(getTypeViews(unit, state.composition, state.wargear, VET)).toHaveLength(1);
  });
});

// ---------------------------------------------------------------------------
// Battle Sisters Squad at 10
// ---------------------------------------------------------------------------

describe.runIf(HAS_REAL_DATA)('Battle Sisters Squad by type', { timeout: 30_000 }, () => {
  let sheet: Unit;
  beforeAll(() => {
    sheet = realUnit(adeptaSororitas, 'battle-sisters-squad');
  });
  const SISTER = 'battle-sister';
  const SIMULACRUM = 'battle-sister-w-simulacrum-imperialis';
  const HEAVY_GROUP = 'battle-sister-w-special-or-heavy-weapon';
  const SPECIAL_GROUP = 'battle-sister-w-special-weapon';

  it('is a fixed type of 9 with the Boltgun derived and every weapon an option', () => {
    const unit = createArmyUnit(sheet);
    const view = typeOf(unit, SISTER);
    expect(view.kind).toBe('fixed');
    expect(view.models).toBe(9);
    expect([view.canIncrease, view.canDecrease]).toEqual([false, false]);
    expect(counts(unit, SISTER)).toMatchObject({ boltgun: 9, 'bolt pistol': 9 });
    expect(itemOf(unit, SISTER, 'boltgun').itemClass).toBe('default');
    expect(itemOf(unit, SISTER, 'simulacrum imperialis').itemClass).toBe('option');
    expect(unit.totalPoints).toBe(105);
  });

  it('reaches one of each singleton loadout: Simulacrum, a special weapon, a heavy weapon', () => {
    let unit = createArmyUnit(sheet);
    unit = add(unit, SISTER, 'simulacrum imperialis');
    unit = add(unit, SISTER, 'meltagun');
    unit = add(unit, SISTER, 'multi melta');
    expect(unit.composition).toEqual({
      'sister-superior': 1,
      [SISTER]: 6,
      [SIMULACRUM]: 1,
      [HEAVY_GROUP]: 1,
      [SPECIAL_GROUP]: 1,
    });
    expect(unit.wargear).toEqual({
      [SPECIAL_GROUP]: { 'special-weapons-meltagun': 1 },
      [HEAVY_GROUP]: { 'weapon-multi-melta': 1 },
    });
    // The Boltgun is derived: 9 minus the two weapons (the Simulacrum carries one too).
    expect(counts(unit, SISTER)).toMatchObject({
      boltgun: 7,
      'simulacrum imperialis': 1,
      meltagun: 1,
      'multi melta': 1,
      'bolt pistol': 9,
    });
    expect(typeOf(unit, SISTER).models).toBe(9);
    expect(unit.totalPoints).toBe(105);
    expect(calculateUnitPoints(unit, unit.selectedOptions)).toBe(105);
    // Everything is taken: nothing more can be added, each taken item can be removed.
    ['ministorum flamer', 'heavy bolter', 'simulacrum imperialis'].forEach((key) =>
      expect(itemOf(unit, SISTER, key).canAdd, key).toBe(false)
    );
    ['meltagun', 'multi melta', 'simulacrum imperialis'].forEach((key) =>
      expect(itemOf(unit, SISTER, key).canRemove, key).toBe(true)
    );
  });

  it('the augmenting step: a Meltagun in the wide group moves to the narrow one for a Heavy bolter', () => {
    // A flamer first fills the narrow group, so the Meltagun goes to the wide one.
    let unit = add(createArmyUnit(sheet), SISTER, 'ministorum flamer');
    unit = add(unit, SISTER, 'meltagun');
    expect(unit.wargear).toEqual({
      [SPECIAL_GROUP]: { 'special-weapons-ministorum-flamer': 1 },
      [HEAVY_GROUP]: { 'weapon-meltagun': 1 },
    });
    // The flamer goes: the Meltagun still sits in the wide group.
    unit = remove(unit, SISTER, 'ministorum flamer');
    expect(unit.wargear).toEqual({ [HEAVY_GROUP]: { 'weapon-meltagun': 1 } });
    expect(unit.composition?.[SPECIAL_GROUP]).toBe(0);
    // A Heavy bolter needs the wide group: the Meltagun is re-homed to the narrow one.
    expect(itemOf(unit, SISTER, 'heavy bolter').canAdd).toBe(true);
    const heavy = add(unit, SISTER, 'heavy bolter');
    expect(heavy).not.toBe(unit);
    expect(heavy.wargear).toEqual({
      [SPECIAL_GROUP]: { 'special-weapons-meltagun': 1 },
      [HEAVY_GROUP]: { 'weapon-heavy-bolter': 1 },
    });
    expect(counts(heavy, SISTER)).toMatchObject({ meltagun: 1, 'heavy bolter': 1, boltgun: 7 });
    expect(heavy.totalPoints).toBe(105);
  });

  it('refuses a third weapon when both weapon slots are used', () => {
    let unit = add(createArmyUnit(sheet), SISTER, 'ministorum flamer');
    unit = add(unit, SISTER, 'meltagun');
    expect(add(unit, SISTER, 'heavy bolter')).toBe(unit);
    expect(add(unit, SISTER, 'multi melta')).toBe(unit);
  });

  it('removing a weapon returns the model to the base so nothing is left unpicked', () => {
    const unit = add(createArmyUnit(sheet), SISTER, 'meltagun');
    const back = remove(unit, SISTER, 'meltagun');
    expect(back.composition?.[SISTER]).toBe(9);
    expect('wargear' in back).toBe(false);
  });

  it('the Superior is a one-model type with checkboxes', () => {
    const view = typeOf(createArmyUnit(sheet), 'sister-superior');
    expect(view.kind).toBe('oneModel');
    expect(view.groups?.map((g) => g.kind)).toEqual(['select', 'select']);
  });
});

// ---------------------------------------------------------------------------
// Other real shapes
// ---------------------------------------------------------------------------

describe.runIf(HAS_REAL_DATA)('Infernus Squad by type', { timeout: 30_000 }, () => {
  let unit: Unit;
  beforeAll(() => {
    unit = createArmyUnit(realUnit(spaceMarines, 'infernus-squad'));
  });

  it('has only fixed items, and a header counter from 4 to 9', () => {
    const marines = typeOf(unit, 'infernus-marines');
    expect(marines.items.map((i) => [i.key, i.itemClass, i.count])).toEqual([
      ['pyreblaster', 'fixed', 4],
      ['bolt pistol', 'fixed', 4],
      ['close combat weapon', 'fixed', 4],
    ]);
    marines.items.forEach((i) => expect([i.canAdd, i.canRemove]).toEqual([false, false]));
    let current = unit;
    for (let n = 5; n <= 9; n += 1) {
      current = applyTypeCountChange(current, 'infernus-marines', 1);
      expect(typeOf(current, 'infernus-marines').models).toBe(n);
    }
    expect(typeOf(current, 'infernus-marines').canIncrease).toBe(false);
    expect(applyTypeCountChange(current, 'infernus-marines', 1)).toBe(current);
    expect(current.totalPoints).toBe(180);
    expect(typeOf(unit, 'infernus-marines').canDecrease).toBe(false);
  });
});

describe.runIf(HAS_REAL_DATA)('Cadian Command Squad by type', { timeout: 30_000 }, () => {
  const STANDARD = 'cadian-veteran-guardsman-w-regimental-standard';
  const PLAIN = 'cadian-veteran-guardsman';
  const VOX = 'cadian-veteran-guardsman-w-master-vox';
  const MEDI = 'cadian-veteran-guardsman-w-medi-pack';
  let unit: Unit;
  beforeAll(() => {
    unit = createArmyUnit(realUnit(astraMilitarum, 'cadian-command-squad'));
  });
  const choices = (typeId: string): string[][] =>
    (typeOf(unit, typeId).groups ?? []).map((g) => g.options.map((o) => o.id).sort());

  it('draws each veteran as a one-model type that the header cannot change', () => {
    [STANDARD, PLAIN, VOX, MEDI].forEach((typeId) => {
      const view = typeOf(unit, typeId);
      expect([view.kind, view.models, view.canIncrease, view.canDecrease]).toEqual([
        'oneModel',
        1,
        false,
        false,
      ]);
    });
  });

  it('offers each veteran only the choices of that model', () => {
    expect(choices(PLAIN)).toEqual([
      [
        'chainsword-chainsword',
        'chainsword-flamer-and-close-combat-weapon',
        'chainsword-grenade-launcher-and-close-combat-weapon',
        'chainsword-meltagun-and-close-combat-weapon',
        'chainsword-plasma-gun-and-close-combat-weapon',
        'chainsword-power-fist',
        'chainsword-power-weapon',
      ],
      ['laspistol-bolt-pistol', 'laspistol-laspistol', 'laspistol-plasma-pistol'],
    ]);
    expect(choices(STANDARD)).toEqual([
      [
        'wargear-options-flamer',
        'wargear-options-grenade-launcher',
        'wargear-options-meltagun',
        'wargear-options-plasma-gun',
        'wargear-options-regimental-standard-and-lasgun',
      ],
    ]);
    expect(choices(VOX)).toEqual([]);
    expect(choices(MEDI)).toEqual([]);
    expect(itemOf(unit, VOX, 'master vox').itemClass).toBe('fixed');
    expect(itemOf(unit, MEDI, 'medi pack').itemClass).toBe('fixed');
  });

  it('keeps a swap on the veteran that made it', () => {
    const taken = applyTypeWargearChange(unit, STANDARD, 'wargear-options-flamer', 'select');
    expect(taken.wargear).toEqual({ [STANDARD]: { 'wargear-options-flamer': 1 } });
    expect(taken.composition).toEqual(unit.composition);
    expect(applyTypeWargearChange(taken, VOX, 'wargear-options-flamer', 'select')).toBe(taken);
  });
});

// A made-up fixed type of four single-model groups, each carrying its own item (the shape the real
// Cadian veterans had before they became four types): the items are listed but cannot change.
describe('a fixed type of single-model groups', () => {
  const stats = {
    movement: 6,
    toughness: 4,
    save: '3+',
    wounds: 1,
    leadership: '7+',
    objectiveControl: 1,
  };
  const member = (n: number, item: string): ModelGroup => ({
    id: `aide-${n}`,
    name: `Aide w/ ${item}`,
    category: 'follower',
    stats,
    minQuantity: 1,
    maxQuantity: 1,
    equippedWargear: [item],
    availableOptions: [],
    typeId: 'aide',
    typeName: 'Aide',
  });
  const groups = [member(1, 'gong'), member(2, 'horn'), member(3, 'drum'), member(4, 'flute')];
  const sheet: Unit = {
    id: 'aides',
    name: 'Aides',
    faction: 'Test',
    role: 'ELITES',
    basePoints: 50,
    stats,
    options: [],
    weapons: [],
    abilities: [],
    modelGroups: Object.fromEntries(groups.map((g) => [g.id, g])),
    pointTiers: [
      { composition: { 'aide-1': 1, 'aide-2': 1, 'aide-3': 1, 'aide-4': 1 }, points: 50 },
    ],
  };

  it('counts each item once and refuses every click', () => {
    const unit = createArmyUnit(sheet);
    const view = typeOf(unit, 'aide');
    expect([view.kind, view.models]).toEqual(['fixed', 4]);
    expect([view.canIncrease, view.canDecrease]).toEqual([false, false]);
    const horn = itemOf(unit, 'aide', 'horn');
    expect([horn.count, horn.itemClass, horn.canAdd, horn.canRemove]).toEqual([
      1,
      'option',
      false,
      false,
    ]);
    expect(itemOf(unit, 'aide', 'drum').count).toBe(1);
    expect(add(unit, 'aide', 'horn')).toBe(unit);
    expect(remove(unit, 'aide', 'horn')).toBe(unit);
  });
});

describe.runIf(HAS_REAL_DATA)('Chaos Terminator Squad by type', { timeout: 30_000 }, () => {
  let sheet: Unit;
  let unit: Unit;
  beforeAll(() => {
    sheet = realUnit(chaosSpaceMarines, 'chaos-terminator-squad');
    unit = createArmyUnit(sheet);
  });

  it('is one type of eight loadout groups; a heavy weapon is a move plus a pick', () => {
    const view = typeOf(unit, 'chaos-terminator');
    expect(view.kind).toBe('pool');
    expect(view.memberIds).toHaveLength(8);
    const heavy = add(unit, 'chaos-terminator', 'heavy flamer');
    expect(heavy.composition).toMatchObject({
      'accursed-weapon-and-combi-bolter': 3,
      'heavy-weapon': 1,
    });
    expect(heavy.wargear).toEqual({ 'heavy-weapon': { 'ranged-weapon-heavy-flamer': 1 } });
    expect(typeOf(heavy, 'chaos-terminator').models).toBe(4);
    expect(heavy.totalPoints).toBe(unit.totalPoints);
    // Under 10 models the heavy weapon group allows 1.
    expect(add(heavy, 'chaos-terminator', 'reaper autocannon')).toBe(heavy);
  });

  it('a loadout-named group is an item by its real equipment, and the champion is apart', () => {
    const chainfist = add(unit, 'chaos-terminator', 'chainfist');
    expect(chainfist.composition?.['chainfist-and-combi-bolter']).toBe(1);
    expect(counts(chainfist, 'chaos-terminator')).toMatchObject({
      chainfist: 1,
      'combi bolter': 4,
    });
    expect(typeOf(unit, 'terminator-champion').kind).toBe('oneModel');
  });
});

describe.runIf(HAS_REAL_DATA)(
  'Tyranid Warriors with Ranged Bio-weapons by type (unitMax across two types)',
  { timeout: 30_000 },
  () => {
    let sheet: Unit;
    let unit: Unit;
    beforeAll(() => {
      sheet = realUnit(tyranids, 'tyranid-warriors-with-ranged-bio-weapons');
      unit = createArmyUnit(sheet);
    });

    it('shares the Venom cannon cap between the Prime and the Warriors', () => {
      expect(itemOf(unit, 'tyranid-warrior', 'venom cannon').canAdd).toBe(true);
      const prime = applyTypeWargearChange(unit, 'tyranid-prime', 'wargear-venom-cannon', 'select');
      expect(prime.wargear).toEqual({ 'tyranid-prime': { 'wargear-venom-cannon': 1 } });
      // The cap is 1 unit-wide at this size: the Warriors' "+" is blocked.
      expect(itemOf(prime, 'tyranid-warrior', 'venom cannon').canAdd).toBe(false);
      expect(add(prime, 'tyranid-warrior', 'venom cannon')).toBe(prime);
      // And the other way round.
      const warrior = add(unit, 'tyranid-warrior', 'venom cannon');
      expect(warrior.wargear).toEqual({ 'tyranid-warrior': { 'wargear-venom-cannon': 1 } });
      const primeOption = typeOf(warrior, 'tyranid-prime').groups?.[0].options.find(
        (o) => o.id === 'wargear-venom-cannon'
      );
      expect(primeOption?.canAdd).toBe(false);
      expect(
        applyTypeWargearChange(warrior, 'tyranid-prime', 'wargear-venom-cannon', 'select')
      ).toBe(warrior);
    });
  }
);

// ---------------------------------------------------------------------------
// A perModels fixture through the type layer
// ---------------------------------------------------------------------------

describe('perModels through the type layer', { timeout: 30_000 }, () => {
  const STATS = {
    movement: 6,
    toughness: 4,
    save: '3+',
    wounds: 2,
    leadership: '6+',
    objectiveControl: 1,
  };
  const option = (id: string): WargearOption => ({
    id,
    description: id,
    name: id,
    groupId: 'special',
  });
  const choice: WargearChoiceGroup = {
    id: 'special',
    name: 'Special',
    min: 0,
    max: 1,
    perModels: 5,
    defaultOptionIds: [],
  };
  const member: ModelGroup = {
    id: 'trooper',
    name: 'Trooper',
    category: 'follower',
    stats: STATS,
    minQuantity: 5,
    maxQuantity: 10,
    availableOptions: [option('flamer'), option('melta')],
    equippedWargear: ['las'],
    wargearGroups: [choice],
    wargearNames: { las: 'Lasgun' },
    typeId: 'trooper',
    typeName: 'Trooper',
  };
  const sheet: Unit = {
    id: 'fixture',
    name: 'Fixture',
    faction: 'Test',
    role: 'TROOPS',
    basePoints: 50,
    stats: STATS,
    options: [],
    weapons: [],
    abilities: [],
    modelGroups: { trooper: member },
    pointTiers: [
      { composition: { trooper: 5 }, points: 50 },
      { composition: { trooper: 10 }, points: 100 },
    ],
  };

  it('gives one pick per five models and moves with the unit size', () => {
    let unit = createArmyUnit(sheet);
    expect(itemOf(unit, 'trooper', 'flamer').canAdd).toBe(true);
    unit = add(unit, 'trooper', 'flamer');
    expect(unit.wargear).toEqual({ trooper: { flamer: 1 } });
    expect(add(unit, 'trooper', 'melta')).toBe(unit);
    for (let i = 0; i < 5; i += 1) unit = applyTypeCountChange(unit, 'trooper', 1);
    expect(typeOf(unit, 'trooper').models).toBe(10);
    unit = add(unit, 'trooper', 'melta');
    expect(unit.wargear).toEqual({ trooper: { flamer: 1, melta: 1 } });
    expect(add(unit, 'trooper', 'flamer')).toBe(unit);
    // At 10 models with 2 picks, the header "-" would put the group over its cap: refused.
    expect(applyTypeCountChange(unit, 'trooper', -1)).toBe(unit);
    const less = remove(unit, 'trooper', 'melta');
    expect(applyTypeCountChange(less, 'trooper', -1)).not.toBe(less);
  });
});

// ---------------------------------------------------------------------------
// Stale picks, hostile input
// ---------------------------------------------------------------------------

describe.runIf(HAS_REAL_DATA)('stale picks on members with no models', { timeout: 30_000 }, () => {
  let sheet: Unit;
  beforeAll(() => {
    sheet = realUnit(spaceMarines, 'sternguard-veteran-squad');
  });
  const VET = 'sternguard-veteran';
  const SPECIAL = 'sternguard-veteran-w-special-weapon';
  const SGT = 'sternguard-veteran-sergeant';

  it('are pruned before an action on their type, so the new pick is the only one', () => {
    const base = createArmyUnit(sheet);
    const stale: Unit = {
      ...base,
      wargear: {
        [SPECIAL]: { 'weapon-option-pyrecannon': 1 },
        [SGT]: { 'melee-option-power-fist': 1 },
      },
    };
    // Invisible: the special group has no models, so the type shows no Pyrecannon.
    expect(itemOf(stale, VET, 'pyrecannon').count).toBe(0);
    const next = add(stale, VET, 'sternguard heavy bolter');
    expect(next.composition?.[SPECIAL]).toBe(1);
    expect(next.wargear).toEqual({
      [SPECIAL]: { 'weapon-option-sternguard-heavy-bolter': 1 },
      // Another type's picks are never touched.
      [SGT]: { 'melee-option-power-fist': 1 },
    });
  });

  it('are kept when the click is refused', () => {
    const base = createArmyUnit(sheet);
    const stale: Unit = { ...base, wargear: { [SPECIAL]: { 'weapon-option-pyrecannon': 1 } } };
    // The squad is at its minimum (4 veterans): a "-" on the type is refused, nothing changes.
    expect(applyTypeCountChange(stale, VET, -1)).toBe(stale);
    expect(add(stale, VET, 'nope')).toBe(stale);
    expect(stale.wargear).toEqual({ [SPECIAL]: { 'weapon-option-pyrecannon': 1 } });
  });

  it('are dropped by an accepted header click too, but only on the clicked type', () => {
    const base = createArmyUnit(sheet);
    const stale: Unit = {
      ...base,
      wargear: {
        [SPECIAL]: { 'weapon-option-pyrecannon': 1 },
        'sternguard-veteran-w-combi-weapon': { x: 1 },
      },
    };
    const next = applyTypeCountChange(stale, VET, 1);
    expect(next).not.toBe(stale);
    expect(next.wargear).toBeUndefined();
    const other = applyTypeCountChange(
      { ...base, wargear: { [SGT]: { 'melee-option-power-fist': 1 } } },
      VET,
      1
    );
    expect(other.wargear).toEqual({ [SGT]: { 'melee-option-power-fist': 1 } });
  });
});

describe.runIf(HAS_REAL_DATA)('hostile input', { timeout: 30_000 }, () => {
  let sheet: Unit;
  let unit: Unit;
  beforeAll(() => {
    sheet = realUnit(spaceMarines, 'sternguard-veteran-squad');
    unit = createArmyUnit(sheet);
  });

  it('unknown or inherited type and item keys change nothing and never throw', () => {
    const keys = ['', 'nope', '__proto__', 'constructor', 'toString', 'sternguard-veteran '];
    keys.forEach((key) => {
      expect(applyTypeItemChange(unit, key, 'pyrecannon', 'add')).toBe(unit);
      expect(applyTypeItemChange(unit, 'sternguard-veteran', key, 'add')).toBe(unit);
      expect(applyTypeItemChange(unit, 'sternguard-veteran', key, 'remove')).toBe(unit);
      expect(applyTypeCountChange(unit, key, 1)).toBe(unit);
      expect(applyTypeWargearChange(unit, key, 'x', 'select')).toBe(unit);
    });
    expect(applyTypeItemChange(unit, 'sternguard-veteran', 'pyrecannon', 'swap' as 'add')).toBe(
      unit
    );
    expect(applyTypeCountChange(unit, 'sternguard-veteran', 0)).toBe(unit);
    expect(applyTypeCountChange(unit, 'sternguard-veteran', NaN)).toBe(unit);
    expect(applyTypeWargearChange(unit, 'sternguard-veteran-sergeant', '__proto__', 'select')).toBe(
      unit
    );
  });

  it('negative, fractional or non-numeric stored counts are read safely', () => {
    const hostile = {
      ...unit,
      composition: {
        'sternguard-veteran-w-bolt-rifle': 'nine' as unknown as number,
        'sternguard-veteran-sergeant': -4,
        'sternguard-veteran-w-special-weapon': 1e9,
        'sternguard-veteran-w-combi-weapon': 2.7,
      },
      wargear: {
        'sternguard-veteran-w-special-weapon': { 'weapon-option-pyrecannon': -3, x: NaN },
        constructor: { y: 1 },
      } as unknown as Unit['wargear'],
    };
    expect(() => getUnitTypeView(hostile)).not.toThrow();
    expect(() =>
      applyTypeItemChange(hostile, 'sternguard-veteran', 'pyrecannon', 'add')
    ).not.toThrow();
    expect(() =>
      applyTypeItemChange(hostile, 'sternguard-veteran', 'combi weapon', 'remove')
    ).not.toThrow();
    expect(() => applyTypeCountChange(hostile, 'sternguard-veteran', -1)).not.toThrow();
    const view = getUnitTypeView(hostile).find((t) => t.id === 'sternguard-veteran');
    expect(view?.models).toBeGreaterThanOrEqual(0);
    expect(Number.isFinite(view?.models)).toBe(true);
  });

  it('a unit with a group missing from its composition still works', () => {
    const thin = { ...unit, composition: { 'sternguard-veteran-sergeant': 1 } };
    expect(() => getUnitTypeView(thin)).not.toThrow();
    expect(typeOf(thin, 'sternguard-veteran').models).toBeGreaterThanOrEqual(0);
  });
});

describe.runIf(HAS_REAL_DATA)(
  'one-model types follow today’s checkbox, cascades are warned',
  { timeout: 30_000 },
  () => {
    it('Relic Contemptor Dreadnought: an arm weapon is taken and the newly required fist choice is warned', () => {
      const id = 'relic-contemptor-dreadnought-legends';
      const unit = createArmyUnit(realUnit(spaceMarines, id));
      const taken = applyTypeWargearChange(unit, id, 'arm-weapons-dreadnought-chainfist', 'select');
      expect(taken).not.toBe(unit);
      expect(taken.wargear).toEqual(
        applyWargearChange(unit, id, 'arm-weapons-dreadnought-chainfist', 'select').wargear
      );
      expect(getUnitWarnings(taken)).toEqual([
        'Choose fist weapons for Relic Contemptor Dreadnought [Legends]',
      ]);
      expect(getUnitTypeWarnings(taken).join('|')).toContain('Choose fist weapons');
      const option = typeOf(unit, id)
        .groups?.flatMap((g) => g.options)
        .find((o) => o.id.endsWith('chainfist'));
      expect(option?.canAdd).toBe(true);
    });
  }
);

describe.runIf(HAS_REAL_DATA)(
  'item "+" from a member other than the base (found by the brute-force search)',
  { timeout: 30_000 },
  () => {
    it('a model of another variant is swapped when the base cannot give one and nothing visible is lost', () => {
      const id = 'militarum-tempestus-command-squad';
      const sheet = createArmyUnit(realUnit(astraMilitarum, id));
      const unit: Unit = {
        ...sheet,
        composition: {
          'tempestus-scion': 3,
          'tempestus-scion-w-regimental-standard': 0,
          'tempestus-scion-w-master-vox': 0,
          'tempestus-scion-w-medi-pack': 1,
          'tempestor-prime': 1,
        },
        wargear: {
          'tempestus-scion': {
            'hot-shot-lasgun-hot-shot-volley-gun': 1,
            'hot-shot-lasgun-meltagun': 1,
            'hot-shot-lasgun-plasma-gun': 1,
          },
        },
      };
      // Every base model carries a special weapon, so none can become the vox carrier; the
      // Medi-pack model (no item of its own) does.
      const next = applyTypeItemChange(unit, 'tempestus-scion', 'master vox', 'add');
      expect(next).not.toBe(unit);
      expect(next.composition).toMatchObject({
        'tempestus-scion': 3,
        'tempestus-scion-w-master-vox': 1,
        'tempestus-scion-w-medi-pack': 0,
      });
      expect(next.wargear).toEqual(unit.wargear);
    });
  }
);

describe.runIf(HAS_REAL_DATA)(
  'clean first, bundle only when the data allows nothing else',
  { timeout: 30_000 },
  () => {
    const effects = (list: { key: string; delta: number }[]): Record<string, number> =>
      Object.fromEntries(list.map((e) => [e.key, e.delta]));

    it('Storm Guardians: a clean power sword while one exists, the bundled one only after, listed', () => {
      const id = 'storm-guardian';
      let unit = createArmyUnit(realUnit(aeldari, 'storm-guardians'));
      expect(itemOf(unit, id, 'power sword').addEffects).toEqual([]);
      unit = add(unit, id, 'power sword');
      expect(itemOf(unit, id, 'power sword').addEffects).toEqual([]);
      unit = add(unit, id, 'power sword');
      expect(unit.composition).toMatchObject({ 'storm-guardian-with-power-sword': 2 });
      // The two plain sword models are used; the third has to be the flamer-and-sword model.
      const third = itemOf(unit, id, 'power sword');
      expect(third.canAdd).toBe(true);
      expect(effects(third.addEffects)).toEqual({ flamer: 1 });
      expect(third.addEffects[0].name).toBe('Flamer');
      const bundled = add(unit, id, 'power sword');
      expect(bundled.composition).toMatchObject({ 'storm-guardian-with-flamer-power-sword': 1 });
      expect(counts(bundled, id)).toMatchObject({ flamer: 1, 'power sword': 3 });
      // Taking the Flamer back also takes the sword, and says so beforehand.
      expect(effects(itemOf(bundled, id, 'flamer').removeEffects)).toEqual({ 'power sword': -1 });
      // Clean items and fixed items carry no effects.
      expect(
        itemOf(createArmyUnit(realUnit(aeldari, 'storm-guardians')), id, 'flamer').addEffects
      ).toEqual([]);
    });

    it('Storm Guardians: "- Fusion gun" keeps the sword when a sibling model carries the gun alone', () => {
      const id = 'storm-guardian';
      const base = createArmyUnit(realUnit(aeldari, 'storm-guardians'));
      const withBoth: Unit = {
        ...base,
        composition: {
          ...base.composition,
          'storm-guardian': 8,
          'storm-guardian-with-fusion-gun': 1,
          'storm-guardian-with-fusion-gun-power-sword': 1,
        },
      };
      const fusion = itemOf(withBoth, id, 'fusion gun');
      expect(fusion.count).toBe(2);
      expect(fusion.removeEffects).toEqual([]);
      const after = remove(withBoth, id, 'fusion gun');
      expect(after.composition).toMatchObject({
        'storm-guardian-with-fusion-gun': 0,
        'storm-guardian-with-fusion-gun-power-sword': 1,
      });
      expect(counts(after, id)).toMatchObject({ 'fusion gun': 1, 'power sword': 1 });
    });

    it('Kataphron Breachers: "- Torsion cannon" moves the model to a sibling that keeps the claw', () => {
      const id = 'kataphron-breacher';
      let unit = createArmyUnit(realUnit(adeptusMechanicus, 'kataphron-breachers'));
      ['torsion cannon', 'hydraulic claw', 'torsion cannon', 'hydraulic claw'].forEach((key) => {
        unit = add(unit, id, key);
      });
      expect(counts(unit, id)).toMatchObject({ 'torsion cannon': 2, 'hydraulic claw': 2 });
      expect(itemOf(unit, id, 'torsion cannon').removeEffects).toEqual([]);
      unit = remove(unit, id, 'torsion cannon');
      expect(counts(unit, id)).toMatchObject({ 'torsion cannon': 1, 'hydraulic claw': 2 });
      // The last torsion cannon sits on a model with a hydraulic claw; a sibling with the claw and
      // a heavy arc rifle takes that model, so the claw stays.
      expect(itemOf(unit, id, 'torsion cannon').removeEffects).toEqual([]);
      unit = remove(unit, id, 'torsion cannon');
      expect(counts(unit, id)).toMatchObject({ 'torsion cannon': 0, 'hydraulic claw': 2 });
    });

    it('Storm Guardians: "- Power sword" goes to a sibling that keeps the gun (QA defect 2)', () => {
      const id = 'storm-guardian';
      const base = createArmyUnit(realUnit(aeldari, 'storm-guardians'));
      const unit: Unit = {
        ...base,
        composition: {
          ...base.composition,
          'storm-guardian': 8,
          'storm-guardian-with-fusion-gun': 1,
          'storm-guardian-with-fusion-gun-power-sword': 1,
        },
      };
      expect(itemOf(unit, id, 'power sword').removeEffects).toEqual([]);
      const after = remove(unit, id, 'power sword');
      expect(after.composition).toMatchObject({
        'storm-guardian': 8,
        'storm-guardian-with-fusion-gun': 2,
        'storm-guardian-with-fusion-gun-power-sword': 0,
      });
      expect(counts(after, id)).toMatchObject({ 'fusion gun': 2, 'power sword': 0 });
    });

    it('Storm Guardians: when the sibling is full the bundle is listed and taken', () => {
      const id = 'storm-guardian';
      const base = createArmyUnit(realUnit(aeldari, 'storm-guardians'));
      const unit: Unit = {
        ...base,
        composition: {
          ...base.composition,
          'storm-guardian': 7,
          'storm-guardian-with-flamer': 2,
          'storm-guardian-with-flamer-power-sword': 1,
        },
      };
      const item = itemOf(unit, id, 'power sword');
      expect(item.canRemove).toBe(true);
      expect(effects(item.removeEffects)).toEqual({ flamer: -1 });
      const after = remove(unit, id, 'power sword');
      expect(counts(after, id)).toMatchObject({ flamer: 2, 'power sword': 0 });
    });

    it('Chosen: "- Plasma pistol" keeps the Power fist (QA defect 3)', () => {
      const id = 'chosen';
      const base = createArmyUnit(realUnit(chaosSpaceMarines, 'chosen'));
      const unit: Unit = {
        ...base,
        composition: {
          ...base.composition,
          'chosen-w-boltgun': 2,
          'chosen-w-power-fist-and-bolt-pistol': 1,
          'chosen-w-power-fist-and-plasma-pistol': 1,
        },
      };
      expect(counts(unit, id)).toMatchObject({ 'plasma pistol': 1, 'power fist': 2 });
      const item = itemOf(unit, id, 'plasma pistol');
      expect(item.removeEffects).toEqual([]);
      const after = remove(unit, id, 'plasma pistol');
      expect(counts(after, id)).toMatchObject({ 'plasma pistol': 0, 'power fist': 2 });
    });

    it('Chosen: with the sibling full, taking the plasma pistol off lists the Power fist going too', () => {
      const id = 'chosen';
      const base = createArmyUnit(realUnit(chaosSpaceMarines, 'chosen'));
      const unit: Unit = {
        ...base,
        composition: {
          ...base.composition,
          'chosen-w-boltgun': 1,
          'chosen-w-power-fist-and-bolt-pistol': 2,
          'chosen-w-power-fist-and-plasma-pistol': 1,
        },
      };
      expect(effects(itemOf(unit, id, 'plasma pistol').removeEffects)).toEqual({
        'power fist': -1,
      });
    });

    it('Kataphron Destroyers: the Phosphor / culverin / Cognis loadout is reachable by clicks', () => {
      const sheet = createArmyUnit(realUnit(adeptusMechanicus, 'kataphron-destroyers'));
      const type = getModelTypes(sheet)[0];
      const key = (u: Unit): string => JSON.stringify(u.composition);
      // One heavy grav cannon with Cognis flamer, one with Phosphor blaster, one plasma culverin
      // with Cognis flamer: from the default (culverin with Phosphor blaster) it needs a move
      // between two siblings that changes no clickable item beyond the culverin's blaster.
      const goal = JSON.stringify({
        'kataphron-destroyer-heavy-grav-cannon-cognis-flamer': 1,
        'kataphron-destroyer-heavy-grav-cannon-phosphor-blaster': 1,
        'kataphron-destroyer-kataphron-plasma-culverin-phosphor-blaster': 0,
        'kataphron-destroyer-kataphron-plasma-culverin-cognis-flamer': 1,
      });
      const wanted = (u: Unit): boolean => key(u) === goal;
      const seen = new Set<string>([key(sheet)]);
      const queue: Unit[] = [sheet];
      let found = false;
      for (let i = 0; i < queue.length && !found && queue.length < 3000; i += 1) {
        const u = queue[i];
        if (wanted(u)) found = true;
        typeOf(u, type.id).items.forEach((item) =>
          (['add', 'remove'] as const).forEach((action) => {
            if (!(action === 'add' ? item.canAdd : item.canRemove)) return;
            const next = applyTypeItemChange(u, type.id, item.key, action);
            if (next !== u && !seen.has(key(next))) {
              seen.add(key(next));
              queue.push(next);
            }
          })
        );
      }
      expect(found).toBe(true);
    });

    it('capped base siblings: the header "+" lands on a variant carrier and lists what comes with it', () => {
      const id = 'aquilon-custodian';
      const raw = realUnit(adeptusCustodes, 'aquilon-custodians');
      // 9.41 inherited wrapper maxQuantity: 6 on Aquilon Custodians; cap each loadout at 1 here
      // to exercise the case where a header "+" cannot fit in the base group and lands on a variant.
      const capped: Unit = {
        ...raw,
        modelGroups: Object.fromEntries(
          Object.entries(raw.modelGroups ?? {}).map(([k, g]) => [k, { ...g, maxQuantity: 1 }])
        ),
        pointTiers: [
          {
            composition: {
              'aquilon-custodian-gauntlet-lastrum-bolter': 1,
              'aquilon-custodian-gauntlet-twin-adrathic-destructor': 1,
              'aquilon-custodian-gauntlet-infernus-firepike': 1,
              'aquilon-custodian-talon-infernus-firepike': 0,
              'aquilon-custodian-talon-lastrum-bolter': 0,
              'aquilon-custodian-talon-twin-adrathic-destructor': 0,
            },
            points: 195,
          },
          {
            composition: {
              'aquilon-custodian-gauntlet-lastrum-bolter': 1,
              'aquilon-custodian-gauntlet-twin-adrathic-destructor': 1,
              'aquilon-custodian-gauntlet-infernus-firepike': 1,
              'aquilon-custodian-talon-infernus-firepike': 1,
              'aquilon-custodian-talon-lastrum-bolter': 1,
              'aquilon-custodian-talon-twin-adrathic-destructor': 1,
            },
            points: 390,
          },
        ],
      };
      const unit = createArmyUnit(capped);
      const view = typeOf(unit, id);
      expect(view.canIncrease).toBe(true);
      expect(effects(view.increaseEffects)).toEqual({
        'infernus firepike': 1,
        'solerite power talon': 1,
      });
      expect(view.decreaseEffects).toEqual([]);
      const next = applyTypeCountChange(unit, id, 1);
      expect(typeOf(next, id).models).toBe(4);
      expect(counts(next, id)).toMatchObject({ 'infernus firepike': 2, 'solerite power talon': 1 });
    });
  }
);

const emptyArmy = (): Army => ({
  id: 'a',
  armyName: 'Test',
  faction: 'Test',
  detachment: 'Test',
  points: 2000,
  edition: '10th',
  characters: [],
  battleline: [],
  dedicatedTransports: [],
  otherDatasheets: [],
  alliedUnits: [],
});

// ---------------------------------------------------------------------------
// Paid items (made-up unit)
// ---------------------------------------------------------------------------

describe('paid items by type', () => {
  const TYPE = 'walker';
  const fresh = (): Unit => createArmyUnit(paidUnit());
  const total = (unit: Unit): number => unit.totalPoints as number;
  /** A one-model type's option, as its choice groups list it. */
  const optionView = (unit: Unit, optionId: string): WargearOptionView => {
    const found = typeOf(unit, CHIEF)
      .groups?.flatMap((g) => g.options)
      .find((o) => o.id === optionId);
    if (found === undefined) throw new Error(`no option ${optionId}`);
    return found;
  };

  it('gives a price to paid items only, the ones that cannot be changed included', () => {
    const unit = fresh();
    const prices = Object.fromEntries(typeOf(unit, TYPE).items.map((i) => [i.key, i.points]));
    expect(prices).toEqual({
      'glow lamp': 2,
      'prism gun': 5,
      'flat gun': undefined,
      'ember hook': 10,
      'dawn shield': 7,
    });
    expect('points' in itemOf(unit, TYPE, 'flat gun')).toBe(false);
    expect(itemOf(unit, TYPE, 'glow lamp').itemClass).toBe('fixed');
    expect(itemOf(unit, TYPE, 'prism gun').itemClass).toBe('default');
    expect(itemOf(unit, CHIEF, 'glow lamp').points).toBe(2);
    expect(optionView(unit, 'star-blade').points).toBe(15);
    expect(optionView(unit, 'bone-charm').points).toBe(1);
    expect('points' in optionView(unit, 'plain-blade')).toBe(false);
  });

  it('gives no price on an item without `wargearPoints`', () => {
    const unit = createArmyUnit({ ...paidUnit(), wargearPoints: undefined });
    getUnitTypeView(unit).forEach((view) => {
      view.items.forEach((item) => expect('points' in item).toBe(false));
      view.groups?.forEach((g) => g.options.forEach((o) => expect('points' in o).toBe(false)));
    });
  });

  /** Copies on screen by item key: the rows plus the choice groups, over every type. */
  const shownCopies = (unit: Unit): Record<string, number> => {
    const shown: Record<string, number> = {};
    const put = (key: string, n: number): void => {
      if (n > 0) shown[key] = (shown[key] ?? 0) + n;
    };
    getUnitTypeView(unit).forEach((view) => {
      view.items.forEach((item) => put(item.key, item.count));
      view.groups?.forEach((g) => g.options.forEach((o) => put(itemKeyOf(o.name), o.count)));
    });
    return shown;
  };
  const chargedCopies = (unit: Unit): Record<string, number> => {
    const composition = normalizeModelGroupComposition(unit, unit.composition);
    const effective = effectiveWargear(unit, composition, unit.wargear);
    return Object.fromEntries(countUnitItems(unit, composition, effective));
  };

  it('shows every charged copy once, however it arrives', () => {
    const start = fresh();
    const starred = applyTypeWargearChange(start, CHIEF, 'star-blade', 'select');
    const charmed = applyTypeWargearChange(starred, CHIEF, 'bone-charm', 'add');
    [
      start,
      add(start, TYPE, 'ember hook'),
      add(start, TYPE, 'dawn shield'),
      add(start, TYPE, 'flat gun'),
      applyTypeCountChange(start, TYPE, 1),
      starred,
      charmed,
      applyTypeWargearChange(charmed, CHIEF, 'salt-charm', 'add'),
    ].forEach((unit, i) => {
      if (i > 0) expect(unit).not.toBe(start);
      expect(shownCopies(unit)).toEqual(chargedCopies(unit));
    });
  });

  it('lists a one-model type’s equipped copy of a paid item its groups offer too', () => {
    const sheet = paidUnit();
    const chief = (sheet.modelGroups as Record<string, ModelGroup>)[CHIEF];
    chief.wargearGroups?.push({ id: 'spare', name: 'spare', min: 0, max: 1, defaultOptionIds: [] });
    chief.availableOptions.push(
      { id: 'spare-lamp', name: 'Glow Lamp', groupId: 'spare', description: 'Glow Lamp' },
      { id: 'spare-rope', name: 'Rope', groupId: 'spare', description: 'Rope' }
    );
    const before = createArmyUnit(sheet);
    const lamps = (unit: Unit): number | undefined => chargedCopies(unit)['glow lamp'];
    expect(itemOf(before, CHIEF, 'glow lamp')).toMatchObject({
      count: 1,
      points: 2,
      itemClass: 'fixed',
      canAdd: false,
      canRemove: false,
    });
    expect(optionView(before, 'spare-lamp').count).toBe(0);
    expect(shownCopies(before)).toEqual(chargedCopies(before));

    const after = applyTypeWargearChange(before, CHIEF, 'spare-lamp', 'select');
    expect(itemOf(after, CHIEF, 'glow lamp').count).toBe(1);
    expect(optionView(after, 'spare-lamp').count).toBe(1);
    expect(lamps(after)).toBe((lamps(before) as number) + 1);
    expect(total(after)).toBe(total(before) + 2);
    expect(shownCopies(after)).toEqual(chargedCopies(after));

    // Without a price the type keeps its groups only, as before.
    const free = createArmyUnit({ ...sheet, wargearPoints: undefined });
    expect(typeOf(free, CHIEF).items.map((i) => i.key)).not.toContain('glow lamp');
  });

  it('reprices a swap by moving a model, for equipment and for a loadout name', () => {
    const unit = fresh();
    // A walker becomes a hook walker: the same Glow Lamps and Prism Guns, one Ember Hook more.
    const hooked = add(unit, TYPE, 'ember hook');
    expect(hooked.composition).toMatchObject({ [WALKER]: 2, [HOOK]: 1 });
    expect(total(hooked)).toBe(total(unit) + 10);
    expect(total(remove(hooked, TYPE, 'ember hook'))).toBe(total(unit));
    const shielded = add(unit, TYPE, 'dawn shield');
    expect(total(shielded)).toBe(total(unit) + 7);
    expect(total(remove(shielded, TYPE, 'dawn shield'))).toBe(total(unit));
  });

  it('reprices a paid default swapped away and back by item clicks', () => {
    const unit = fresh();
    const swapped = add(unit, TYPE, 'flat gun');
    expect(total(swapped)).toBe(total(unit) - 5);
    expect(total(remove(swapped, TYPE, 'flat gun'))).toBe(total(unit));
  });

  it('charges a paid default for each model the header adds, and stops when it goes', () => {
    const unit = fresh();
    const four = applyTypeCountChange(unit, TYPE, 1);
    // 4 walkers cost the 6-walker tier, plus one more Glow Lamp and Prism Gun.
    expect(total(four)).toBe(180 + 5 * 2 + 4 * 5);
    expect(total(applyTypeCountChange(four, TYPE, -1))).toBe(total(unit));
  });

  it('reprices picks on a one-model type', () => {
    const unit = fresh();
    const starred = applyTypeWargearChange(unit, CHIEF, 'star-blade', 'select');
    expect(total(starred)).toBe(total(unit) + 15);
    const back = applyTypeWargearChange(starred, CHIEF, 'star-blade', 'remove');
    expect(total(back)).toBe(total(unit));
  });

  it('loads with repaired picks priced on what remains, and never stores the prices', () => {
    const sheet = paidUnit();
    const picked = applyTypeWargearChange(fresh(), CHIEF, 'star-blade', 'select');
    const stored = toStoredUnit(picked);
    expect(JSON.stringify(stored)).not.toContain('wargearPoints');
    const army = { ...emptyArmy(), otherDatasheets: [picked] };
    expect(JSON.stringify(toStoredArmy(army))).not.toContain('wargearPoints');
    const loaded = hydrateUnit(
      {
        ...stored,
        roster: 'Test',
        wargear: { [CHIEF]: { 'star-blade': 1, 'gone-option': 2 }, 'gone-group': { x: 1 } },
      },
      buildRosterIndex([sheet]),
      'otherDatasheets'
    ).unit;
    expect(loaded.wargear).toEqual({ [CHIEF]: { 'star-blade': 1 } });
    expect(loaded.totalPoints).toBe(123 + 15);
    // A stale stored price does not survive either.
    expect(normalizeStoredUnit({ ...loaded, totalPoints: 1 }).totalPoints).toBe(123 + 15);
  });

  it('is refused above the army ceiling, and a cheaper pick is allowed there', () => {
    const armyOf = (units: Unit[]): Army => ({ ...emptyArmy(), otherDatasheets: units });
    const unit = fresh();
    const filler: Unit = { ...unit, id: 'filler', totalPoints: 4000 - total(unit) };
    const atCeiling = armyOf([filler, unit]);
    const dearer = applyTypeWargearChange(unit, CHIEF, 'star-blade', 'select');
    expect(keepWithinCeiling(atCeiling, armyOf([filler, dearer]))).toBe(atCeiling);
    expect(getCeilingGrowthError(4000, getArmyTotalPoints(armyOf([filler, dearer])))).toContain(
      '4,015'
    );
    const over = armyOf([{ ...filler, totalPoints: 4100 }, unit]);
    const cheaper = armyOf([{ ...filler, totalPoints: 4100 }, add(unit, TYPE, 'flat gun')]);
    expect(keepWithinCeiling(over, cheaper)).toBe(cheaper);
    expect(getCeilingGrowthError(getArmyTotalPoints(over), getArmyTotalPoints(cheaper))).toBeNull();
  });
});

describe('no leftover wargear picks after add -> pick -> remove across model-type kinds', () => {
  const baseStats = {
    movement: 6,
    toughness: 4,
    save: '3+',
    wounds: 2,
    leadership: '6+',
    objectiveControl: 1,
  };

  it('optionalOne: adding an optional model, picking gear, and removing it leaves wargear undefined and isUnitChanged false', () => {
    const sheet: Unit = {
      id: 'opt-one-unit',
      name: 'Opt One Unit',
      faction: 'Test',
      role: 'TROOPS',
      basePoints: 50,
      stats: baseStats,
      options: [],
      weapons: [],
      abilities: [],
      modelGroups: {
        leader: {
          id: 'leader',
          name: 'Leader',
          category: 'leader',
          stats: baseStats,
          minQuantity: 1,
          maxQuantity: 1,
          availableOptions: [],
          equippedWargear: ['rifle'],
          typeId: 'leader',
          typeName: 'Leader',
        },
        companion: {
          id: 'companion',
          name: 'Companion',
          category: 'follower',
          stats: baseStats,
          minQuantity: 0,
          maxQuantity: 1,
          equippedWargear: ['carbine'],
          wargearGroups: [
            { id: 'main', name: 'Main', min: 1, max: 1, defaultOptionIds: ['carbine-opt'] },
            { id: 'extra', name: 'Extra', min: 0, max: 1, defaultOptionIds: [] },
          ],
          availableOptions: [
            { id: 'carbine-opt', name: 'Carbine', groupId: 'main', description: 'Carbine' },
            { id: 'blaster-opt', name: 'Blaster', groupId: 'main', description: 'Blaster' },
            { id: 'scope-opt', name: 'Scope', groupId: 'extra', description: 'Scope' },
          ],
          typeId: 'companion',
          typeName: 'Companion',
        },
      },
      pointTiers: [
        { composition: { leader: 1, companion: 0 }, points: 50 },
        { composition: { leader: 1, companion: 1 }, points: 90 },
      ],
    };
    const fresh = createArmyUnit(sheet);
    const added = applyTypeCountChange(fresh, 'companion', 1);
    const pickedSwap = applyTypeWargearChange(added, 'companion', 'blaster-opt', 'select');
    const pickedBoth = applyTypeWargearChange(pickedSwap, 'companion', 'scope-opt', 'add');
    expect(pickedBoth.wargear).toEqual({ companion: { 'blaster-opt': 1, 'scope-opt': 1 } });

    const back = applyTypeCountChange(pickedBoth, 'companion', -1);
    expect(back.wargear).toBeUndefined();
    expect(isUnitChanged(back)).toBe(false);
  });

  it('pool (single member): adding a model, picking items, and removing it leaves wargear undefined and isUnitChanged false', () => {
    const sheet: Unit = {
      id: 'single-pool-unit',
      name: 'Single Pool Unit',
      faction: 'Test',
      role: 'HEAVY_SUPPORT',
      basePoints: 80,
      stats: baseStats,
      options: [],
      weapons: [],
      abilities: [],
      modelGroups: {
        leader: {
          id: 'leader',
          name: 'Leader',
          category: 'leader',
          stats: baseStats,
          minQuantity: 1,
          maxQuantity: 1,
          availableOptions: [],
          equippedWargear: ['rifle'],
          typeId: 'leader',
          typeName: 'Leader',
        },
        wingman: {
          id: 'wingman',
          name: 'Wingman',
          category: 'follower',
          stats: baseStats,
          minQuantity: 0,
          maxQuantity: 2,
          equippedWargear: ['carbine'],
          wargearGroups: [
            { id: 'main', name: 'Main', min: 1, max: 1, defaultOptionIds: ['carbine-opt'] },
            { id: 'extra', name: 'Extra', min: 0, max: 1, defaultOptionIds: [] },
          ],
          availableOptions: [
            { id: 'carbine-opt', name: 'Carbine', groupId: 'main', description: 'Carbine' },
            { id: 'missile-opt', name: 'Missile', groupId: 'main', description: 'Missile' },
            { id: 'drone-opt', name: 'Drone', groupId: 'extra', description: 'Drone' },
          ],
          typeId: 'wingman',
          typeName: 'Wingman',
        },
      },
      pointTiers: [
        { composition: { leader: 1, wingman: 0 }, points: 80 },
        { composition: { leader: 1, wingman: 1 }, points: 160 },
        { composition: { leader: 1, wingman: 2 }, points: 240 },
      ],
    };
    const fresh = createArmyUnit(sheet);
    const added = applyTypeCountChange(fresh, 'wingman', 1);
    const picked = applyTypeItemChange(added, 'wingman', 'missile', 'add');
    const pickedExtra = applyTypeItemChange(picked, 'wingman', 'drone', 'add');
    expect(pickedExtra.wargear).toBeDefined();

    const back = applyTypeCountChange(pickedExtra, 'wingman', -1);
    expect(back.wargear).toBeUndefined();
    expect(isUnitChanged(back)).toBe(false);
  });

  it('pool (multi-member) and fixed (multi-member): removing a variant item leaves no 0-model picks and isUnitChanged false', () => {
    const sheet: Unit = {
      id: 'multi-pool-unit',
      name: 'Multi Pool Unit',
      faction: 'Test',
      role: 'TROOPS',
      basePoints: 60,
      stats: baseStats,
      options: [],
      weapons: [],
      abilities: [],
      modelGroups: {
        plain: {
          id: 'plain',
          name: 'Trooper',
          category: 'follower',
          stats: baseStats,
          minQuantity: 2,
          maxQuantity: 4,
          availableOptions: [],
          equippedWargear: ['lasgun'],
          typeId: 'trooper',
          typeName: 'Trooper',
        },
        special: {
          id: 'special',
          name: 'Trooper w/ Special',
          category: 'follower',
          stats: baseStats,
          minQuantity: 0,
          maxQuantity: 1,
          equippedWargear: [],
          wargearGroups: [
            { id: 'special-gun', name: 'Special Gun', min: 1, max: 1, defaultOptionIds: [] },
          ],
          availableOptions: [
            { id: 'flamer-opt', name: 'Flamer', groupId: 'special-gun', description: 'Flamer' },
            { id: 'plasma-opt', name: 'Plasma', groupId: 'special-gun', description: 'Plasma' },
          ],
          typeId: 'trooper',
          typeName: 'Trooper',
        },
      },
      pointTiers: [
        { composition: { plain: 2, special: 0 }, points: 60 },
        { composition: { plain: 4, special: 0 }, points: 110 },
      ],
    };
    const fresh = createArmyUnit(sheet);
    const added = applyTypeCountChange(fresh, 'trooper', 1);
    const picked = applyTypeItemChange(added, 'trooper', 'flamer', 'add');
    expect(picked.wargear).toEqual({ special: { 'flamer-opt': 1 } });
    const removedItem = applyTypeItemChange(picked, 'trooper', 'flamer', 'remove');
    expect(removedItem.wargear).toBeUndefined();
    const back = applyTypeCountChange(removedItem, 'trooper', -1);
    expect(back.wargear).toBeUndefined();
    expect(isUnitChanged(back)).toBe(false);

    // Fixed multi-member type (min = max = 2) where a model can move between plain and special
    const fixedSheet: Unit = {
      ...sheet,
      id: 'fixed-multi-unit',
      modelGroups: {
        ...sheet.modelGroups,
        plain: { ...sheet.modelGroups!.plain, minQuantity: 0, maxQuantity: 2 },
      },
      pointTiers: [{ composition: { plain: 2, special: 0 }, points: 60 }],
    };
    const fixedFresh = createArmyUnit(fixedSheet);
    const fixedPicked = applyTypeItemChange(fixedFresh, 'trooper', 'plasma', 'add');
    expect(fixedPicked.wargear).toEqual({ special: { 'plasma-opt': 1 } });
    const fixedBack = applyTypeItemChange(fixedPicked, 'trooper', 'plasma', 'remove');
    expect(fixedBack.wargear).toBeUndefined();
    expect(isUnitChanged(fixedBack)).toBe(false);
  });

  it('oneModel: toggling a pick back to default leaves wargear undefined and isUnitChanged false', () => {
    const sheet: Unit = {
      id: 'one-model-unit',
      name: 'One Model Unit',
      faction: 'Test',
      role: 'HQ',
      basePoints: 70,
      stats: baseStats,
      options: [],
      weapons: [],
      abilities: [],
      modelGroups: {
        boss: {
          id: 'boss',
          name: 'Boss',
          category: 'leader',
          stats: baseStats,
          minQuantity: 1,
          maxQuantity: 1,
          equippedWargear: ['pistol'],
          wargearGroups: [
            { id: 'melee', name: 'Melee', min: 1, max: 1, defaultOptionIds: ['sword-opt'] },
            { id: 'gear', name: 'Gear', min: 0, max: 1, defaultOptionIds: [] },
          ],
          availableOptions: [
            { id: 'sword-opt', name: 'Sword', groupId: 'melee', description: 'Sword' },
            { id: 'axe-opt', name: 'Axe', groupId: 'melee', description: 'Axe' },
            { id: 'crest-opt', name: 'Crest', groupId: 'gear', description: 'Crest' },
          ],
          typeId: 'boss',
          typeName: 'Boss',
        },
      },
      pointTiers: [{ composition: { boss: 1 }, points: 70 }],
    };
    const fresh = createArmyUnit(sheet);
    const picked = applyTypeWargearChange(
      applyTypeWargearChange(fresh, 'boss', 'axe-opt', 'select'),
      'boss',
      'crest-opt',
      'add'
    );
    expect(picked.wargear).toEqual({ boss: { 'axe-opt': 1, 'crest-opt': 1 } });
    const back = applyTypeWargearChange(
      applyTypeWargearChange(picked, 'boss', 'sword-opt', 'select'),
      'boss',
      'crest-opt',
      'remove'
    );
    expect(back.wargear).toBeUndefined();
    expect(isUnitChanged(back)).toBe(false);
  });
});

describe.runIf(HAS_REAL_DATA)(
  'Broadside Battlesuits add -> pick -> remove regression',
  { timeout: 30_000 },
  () => {
    it('leaves wargear undefined and isUnitChanged false after adding Broadside Shas-ui, picking each item, and removing it', () => {
      const sheet = realUnit(tauEmpire, 'broadside-battlesuits');
      const fresh = createArmyUnit(sheet);
      const withModel = applyTypeCountChange(fresh, 'broadside-shasui', 1);
      const view = getUnitTypeView(withModel, 'broadside-shasui')[0];
      expect(view.models).toBe(1);

      const addableItems = view.items.filter((item) => item.canAdd);
      expect(addableItems.length).toBeGreaterThan(0);

      for (const item of addableItems) {
        const picked = applyTypeItemChange(withModel, 'broadside-shasui', item.key, 'add');
        expect(picked, item.key).not.toBe(withModel);
        expect(picked.wargear, item.key).toBeDefined();

        const back = applyTypeCountChange(picked, 'broadside-shasui', -1);
        expect(back.wargear, item.key).toBeUndefined();
        expect(isUnitChanged(back), item.key).toBe(false);
      }
    });
  }
);

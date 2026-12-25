/**
 * A [Crucible] character as its picks make it (task 20.20; design
 * `tasks/taskImplDesign/20.00-crucible-characters.md`): the statline, abilities and weapon list
 * that follow from the held options' `effect`s. Pure, no React; nothing here mutates its input.
 *
 * **The result is for drawing only and never goes into army state:** it has lost the datasheet's
 * own abilities and unheld weapons, and resolving it again would add its `add`s twice. It carries
 * a mark that makes `resolveUnit` return it as it is and `unitTypeWargear.ts` refuse its clicks.
 */

import type {
  PickChanges,
  PickEffect,
  Statline,
  Unit,
  UnitStats,
  WargearOption,
} from '../types/army';
import { getModelTypes } from './modelTypes';
import { normalizeModelGroupComposition } from './unitUtils';
import { countAt, effectiveWargear } from './wargearSelection';

/** A symbol key, so a spread copy keeps the mark and JSON never carries it. */
const RESOLVED = Symbol('resolvedUnit');

type MarkedUnit = Unit & { [RESOLVED]?: true };

/** Whether the unit is a result of `resolveUnit`, which no writer may take. */
export const isResolvedUnit = (unit: Unit): boolean => (unit as MarkedUnit)[RESOLVED] === true;

/** Whether the unit's sheet follows its picks: a [Crucible] datasheet that was found. */
const followsPicks = (unit: Unit): boolean =>
  unit.crucible === true && unit.missingDatasheet !== true;

interface HeldPick {
  name: string;
  effect: PickEffect;
}

/** The effects of the options the unit holds, defaults included, in data order. */
const heldPicks = (unit: Unit): HeldPick[] => {
  const composition = normalizeModelGroupComposition(unit, unit.composition);
  const effective = effectiveWargear(unit, composition, unit.wargear);
  return Object.entries(unit.modelGroups ?? {}).flatMap(([groupId, group]) =>
    group.availableOptions.flatMap((option: WargearOption) =>
      option.effect !== undefined && countAt(effective, groupId, option.id) > 0
        ? [{ name: option.name ?? option.description, effect: option.effect }]
        : []
    )
  );
};

const RAISED = ['movement', 'toughness', 'wounds'] as const;

/**
 * Every `set`, then every `add`. A pick's change applies to every statline of the unit (a shared
 * pick of a unit with several model groups applies to all of them). A new invulnerable save brings
 * its own condition or none. A characteristic that is not a number is not raised.
 */
const changedStats = (stats: UnitStats, effects: readonly PickEffect[]): UnitStats => {
  const next: UnitStats = { ...stats };
  effects.forEach((effect) => {
    if (effect.set?.invulnerableSave !== undefined) delete next.invulnerableSaveCondition;
    Object.assign(next, effect.set);
  });
  effects.forEach((effect) => {
    RAISED.forEach((key) => {
      const value = next[key];
      const raise = effect.add?.[key];
      if (raise !== undefined && typeof value === 'number') next[key] = value + raise;
    });
  });
  return next;
};

const abilityName = (ability: Unit['abilities'][number]): string =>
  typeof ability === 'string' ? ability : ability.name;

/** The datasheet's abilities without the removed ones, then the picks', replacing by name. */
const changedAbilities = (unit: Unit, effects: readonly PickEffect[]): Unit['abilities'] => {
  const removed = new Set(effects.flatMap((effect) => effect.removeAbilities ?? []));
  const byName = new Map<string, Unit['abilities'][number]>();
  unit.abilities
    .filter((ability) => !removed.has(abilityName(ability)))
    .forEach((ability) => byName.set(abilityName(ability), ability));
  effects
    .flatMap((effect) => effect.abilities ?? [])
    .forEach((ability) => byName.set(ability.name, ability));
  return Array.from(byName.values());
};

/** Fixed equipment (the weapons no option names) and the weapons the held options name. */
const changedWeapons = (unit: Unit, effects: readonly PickEffect[]): Unit['weapons'] => {
  const named = new Set(
    Object.values(unit.modelGroups ?? {}).flatMap((group) =>
      group.availableOptions.flatMap((option) => option.effect?.weaponIds ?? [])
    )
  );
  const held = new Set(effects.flatMap((effect) => effect.weaponIds ?? []));
  return unit.weapons.filter((weapon) => !named.has(weapon.id) || held.has(weapon.id));
};

/**
 * The unit with its held picks applied to `stats`, every model group's `stats`, `abilities` and
 * `weapons`. Returns `unit` itself unless it is a [Crucible] one with a datasheet. For drawing
 * only (see the top of this file).
 */
export const resolveUnit = (unit: Unit): Unit => {
  if (!followsPicks(unit) || isResolvedUnit(unit)) return unit;
  const effects = heldPicks(unit).map((pick) => pick.effect);
  const resolved: MarkedUnit = {
    ...unit,
    stats: changedStats(unit.stats, effects),
    abilities: changedAbilities(unit, effects),
    weapons: changedWeapons(unit, effects),
    [RESOLVED]: true,
  };
  if (unit.modelGroups !== undefined) {
    resolved.modelGroups = Object.fromEntries(
      Object.entries(unit.modelGroups).map(([id, group]) => [
        id,
        { ...group, stats: changedStats(group.stats, effects) },
      ])
    );
  }
  return resolved;
};

const unique = (values: readonly string[]): string[] => Array.from(new Set(values));

/**
 * What the held picks changed: the characteristics that differ from the datasheet's, the picks
 * that change them, and the keywords gained and lost (one both gained and lost is neither).
 * Takes the unit as stored, not a resolved one.
 */
export const describePickChanges = (unit: Unit): PickChanges => {
  const picks = followsPicks(unit) && !isResolvedUnit(unit) ? heldPicks(unit) : [];
  const effects = picks.map((pick) => pick.effect);
  const statlines = [unit.stats, ...Object.values(unit.modelGroups ?? {}).map((g) => g.stats)];
  const changed = new Set<keyof UnitStats>();
  statlines.forEach((stats) => {
    const after = changedStats(stats, effects);
    const keys = Object.keys({ ...stats, ...after }) as (keyof UnitStats)[];
    keys.forEach((key) => {
      if (after[key] === stats[key]) return;
      // The condition is part of the save: the card marks the INV column.
      changed.add(key === 'invulnerableSaveCondition' ? 'invulnerableSave' : key);
    });
  });
  const changes = (effect: PickEffect): boolean =>
    Array.from(changed).some(
      (key) => effect.set?.[key] !== undefined || RAISED.some((r) => r === key && effect.add?.[r])
    );
  const gained = unique(effects.flatMap((effect) => effect.keywords?.add ?? []));
  const lost = unique(effects.flatMap((effect) => effect.keywords?.remove ?? []));
  return {
    characteristics: Array.from(changed),
    changedBy: unique(picks.filter((pick) => changes(pick.effect)).map((pick) => pick.name)),
    keywordsGained: gained.filter((keyword) => !lost.includes(keyword)),
    keywordsLost: lost.filter((keyword) => !gained.includes(keyword)),
  };
};

const sameStats = (a: UnitStats, b: UnitStats): boolean =>
  (Object.keys({ ...a, ...b }) as (keyof UnitStats)[]).every((key) => a[key] === b[key]);

/**
 * The statlines of a unit with model groups, one per model type (task 8.04). A [Crucible] unit
 * shows identical ones once (Tri-lobe Vectors), named by the types it stands for, or unnamed
 * when it stands for all of them.
 */
export const getStatlines = (unit: Unit, typeLabels: Record<string, string>): Statline[] => {
  const all = getModelTypes(unit).map((type) => ({
    key: type.id,
    label: typeLabels[type.id] ?? type.name,
    // A type's members share their profile by construction: the first stands for the type.
    stats: type.members[0].stats,
  }));
  if (unit.crucible !== true || all.length < 2) return all;
  const merged: { key: string; labels: string[]; stats: UnitStats }[] = [];
  all.forEach(({ key, label, stats }) => {
    const found = merged.find((line) => sameStats(line.stats, stats));
    if (found === undefined) merged.push({ key, labels: [label], stats });
    else found.labels.push(label);
  });
  if (merged.length === 1) return [{ key: merged[0].key, stats: merged[0].stats }];
  return merged.map(({ key, labels, stats }) => ({ key, label: labels.join(', '), stats }));
};

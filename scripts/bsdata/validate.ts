/**
 * The parser's per-unit checks, run on a normal parse and by `--validate`. No side effects.
 */
import type { Unit, UnitRole, UnitStats, Weapon } from '../../src/types/army';
import { isNode } from './common';

export const isValidStats = (value: unknown): boolean => {
  if (!isNode(value)) return false;
  const s = value as unknown as UnitStats;
  return (
    typeof s.movement === 'number' &&
    Number.isFinite(s.movement) &&
    typeof s.toughness === 'number' &&
    Number.isFinite(s.toughness) &&
    typeof s.wounds === 'number' &&
    Number.isFinite(s.wounds) &&
    typeof s.objectiveControl === 'number' &&
    Number.isFinite(s.objectiveControl) &&
    (typeof s.save === 'number' || typeof s.save === 'string') &&
    (typeof s.leadership === 'number' || typeof s.leadership === 'string')
  );
};

export const validateUnit = (unit: Unit, errors: string[], wrapperNames?: Set<string>): void => {
  const where = unit.faction + ' / ' + unit.name + ': ';
  if (typeof unit.id !== 'string' || unit.id === '') errors.push(where + 'missing id');
  if (typeof unit.name !== 'string' || unit.name === '') errors.push(where + 'missing name');
  if (typeof unit.faction !== 'string' || unit.faction === '') errors.push(where + 'missing faction');
  const roles: UnitRole[] = [
    'HQ',
    'TROOPS',
    'ELITES',
    'FAST_ATTACK',
    'HEAVY_SUPPORT',
    'FLYER',
    'DEDICATED_TRANSPORT',
  ];
  if (roles.indexOf(unit.role) === -1) errors.push(where + 'invalid role ' + String(unit.role));
  if (typeof unit.basePoints !== 'number' || !Number.isFinite(unit.basePoints)) {
    errors.push(where + 'basePoints is not a finite number');
  }
  if (!isValidStats(unit.stats)) errors.push(where + 'malformed stats');
  if (!Array.isArray(unit.options)) errors.push(where + 'options is not an array');
  if (!Array.isArray(unit.weapons)) errors.push(where + 'weapons is not an array');
  if (!Array.isArray(unit.abilities)) errors.push(where + 'abilities is not an array');

  const weaponTypes: Weapon['type'][] = ['Pistol', 'Assault', 'Rapid Fire', 'Heavy', 'Melee', 'Grenade'];
  for (let i = 0; i < unit.weapons.length; i += 1) {
    const w = unit.weapons[i];
    if (weaponTypes.indexOf(w.type) === -1) errors.push(where + 'weapon ' + w.name + ' invalid type');
    if (typeof w.strength !== 'number' || !Number.isFinite(w.strength)) {
      errors.push(where + 'weapon ' + w.name + ' invalid strength');
    }
    if (typeof w.armourPenetration !== 'number' || !Number.isFinite(w.armourPenetration)) {
      errors.push(where + 'weapon ' + w.name + ' invalid AP');
    }
    if (!Array.isArray(w.abilities)) errors.push(where + 'weapon ' + w.name + ' abilities not array');
  }

  const groups = unit.modelGroups;
  if (groups === undefined || Object.keys(groups).length === 0) {
    errors.push(where + 'no modelGroups');
  } else {
    const ids = Object.keys(groups);
    for (let i = 0; i < ids.length; i += 1) {
      const g = groups[ids[i]];
      if (g.id !== ids[i]) errors.push(where + 'modelGroup key/id mismatch on ' + ids[i]);
      if (g.category !== 'leader' && g.category !== 'follower') {
        errors.push(where + 'modelGroup ' + g.id + ' invalid category');
      }
      if (!isValidStats(g.stats)) errors.push(where + 'modelGroup ' + g.id + ' malformed stats');
      if (typeof g.minQuantity !== 'number' || typeof g.maxQuantity !== 'number') {
        errors.push(where + 'modelGroup ' + g.id + ' invalid quantities');
      } else if (g.minQuantity > g.maxQuantity) {
        errors.push(where + 'modelGroup ' + g.id + ' min > max');
      }
      if (!Array.isArray(g.availableOptions)) errors.push(where + 'modelGroup ' + g.id + ' options not array');
      if (!Array.isArray(g.equippedWargear)) errors.push(where + 'modelGroup ' + g.id + ' wargear not array');
      if (Array.isArray(g.availableOptions) && Array.isArray(g.equippedWargear)) {
        const groupIds = new Set<string>((g.wargearGroups || []).map((w) => w.id));
        if (groupIds.size !== (g.wargearGroups || []).length) errors.push(where + 'modelGroup ' + g.id + ' has duplicate wargear group ids');
        const optionIds = new Set<string>(g.availableOptions.map((o) => o.id));
        if (optionIds.size !== g.availableOptions.length) errors.push(where + 'modelGroup ' + g.id + ' has duplicate option ids');
        const wrappers = wrapperNames;
        for (let o = 0; o < g.availableOptions.length; o += 1) {
          const option = g.availableOptions[o];
          if (option.name === undefined || option.name === '') errors.push(where + 'option ' + option.id + ' has no name');
          if (wrappers !== undefined && option.name !== undefined && wrappers.has(option.name)) {
            errors.push(where + 'option ' + option.id + ' is named like a wrapper group (' + option.name + ')');
          }
          const excl = option.exclusiveWith || [];
          for (let x = 0; x < excl.length; x += 1) {
            if (!optionIds.has(excl[x])) errors.push(where + 'option ' + option.id + ' exclusiveWith dangling ' + excl[x]);
          }
          if (option.unitMax !== undefined && !(Number.isInteger(option.unitMax) && option.unitMax > 0)) {
            errors.push(where + 'option ' + option.id + ' has invalid unitMax');
          }
          if (option.groupId === undefined || !groupIds.has(option.groupId)) {
            errors.push(where + 'option ' + option.id + ' has unresolved groupId');
          }
        }
        const choiceGroups = g.wargearGroups || [];
        for (let w = 0; w < choiceGroups.length; w += 1) {
          // A group's min must be reachable: its options' caps (own max, else the group's) must sum to it.
          // An option whose max a modifier can raise (limitModifiers) counts at the group's cap: its own max is only the base.
          const cg = choiceGroups[w];
          if (cg.min > 0 && cg.max !== null) {
            let capSum = 0;
            for (let o = 0; o < g.availableOptions.length; o += 1) {
              if (g.availableOptions[o].groupId !== cg.id) continue;
              const own = g.availableOptions[o].max;
              const raised = (g.availableOptions[o].limitModifiers || []).some((m) => m.field === 'max' && (m.op === 'add' || m.value > 0));
              capSum += own !== undefined && !raised ? own : cg.max;
            }
            if (cg.min > capSum) errors.push(where + 'group ' + cg.id + ' min ' + String(cg.min) + ' exceeds option caps ' + String(capSum));
          }
          for (let d = 0; d < cg.defaultOptionIds.length; d += 1) {
            const hit = g.availableOptions.filter((o) => o.id === cg.defaultOptionIds[d]);
            if (hit.length === 0) errors.push(where + 'group ' + cg.id + ' default is not an option');
            else if (hit[0].groupId !== cg.id) errors.push(where + 'group ' + cg.id + ' default belongs to another group');
          }
          const replaced = cg.replaces || [];
          for (let r = 0; r < replaced.length; r += 1) {
            if (g.equippedWargear.indexOf(replaced[r]) === -1) errors.push(where + 'group ' + cg.id + ' replaces ' + replaced[r] + ' which is not equipped');
          }
        }
        for (let e = 0; e < g.equippedWargear.length; e += 1) {
          if (g.wargearNames === undefined || g.wargearNames[g.equippedWargear[e]] === undefined) {
            errors.push(where + 'equipped ' + g.equippedWargear[e] + ' has no wargearNames entry');
          }
        }
      }
    }
  }

  const tiers = unit.pointTiers;
  if (tiers === undefined || tiers.length === 0) {
    errors.push(where + 'no pointTiers');
  } else {
    for (let i = 0; i < tiers.length; i += 1) {
      if (typeof tiers[i].points !== 'number' || !Number.isFinite(tiers[i].points) || tiers[i].points <= 0) {
        errors.push(where + 'pointTier ' + String(i) + ' has non-positive/NaN points');
      }
      const compKeys = Object.keys(tiers[i].composition);
      if (compKeys.length === 0) errors.push(where + 'pointTier ' + String(i) + ' empty composition');
      for (let k = 0; k < compKeys.length; k += 1) {
        if (groups === undefined || groups[compKeys[k]] === undefined) {
          errors.push(where + 'pointTier references unknown group ' + compKeys[k]);
        }
      }
    }
  }
};

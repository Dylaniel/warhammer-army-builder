import { Army, Unit } from '../types/army';
import { CATEGORIES, getArmyUnits } from './armyDefinitions';
import type { UnitCategory } from './armyDefinitions';
import { itemKeyOf } from './itemPrice';
import { countUnitItems } from './typeItems';
import { getWarlordStatus, normalizeModelGroupComposition, WarlordStatus } from './unitUtils';
import { effectiveWargear } from './wargearSelection';

export const MAX_CRUCIBLE_UNITS = 3;

export const CRUCIBLE_LIMIT_MESSAGE = 'An army can have no more than three [Crucible] units.';

export type ArmyCompositionWarningKind =
  | 'no-characters'
  | 'no-warlord-designated'
  | 'no-battleline'
  | 'datasheet-limit'
  | 'crucible-limit'
  | 'army-item-limit';

export interface ArmyCompositionWarning {
  kind: ArmyCompositionWarningKind;
  message: string;
  datasheetName?: string;
  count?: number;
  limit?: number;
}

export interface ArmyItemLimit {
  max: number;
  displayName: string;
}

/** Number of [Crucible] units currently in `army`. */
export const countCrucibleUnits = (army: Army): number =>
  getArmyUnits(army).filter(
    (unit) => unit !== null && typeof unit === 'object' && unit.crucible === true
  ).length;

/**
 * Counts every item carried across `units` by normalised item key (`countUnitItems`), including
 * fixed/default gear and picked options. Skips units without `modelGroups` or missing datasheets.
 */
export const countArmyItems = (units: readonly Unit[]): Map<string, number> => {
  const totals = new Map<string, number>();
  for (const unit of units) {
    if (!unit || typeof unit !== 'object') continue;
    if (unit.missingDatasheet === true || unit.modelGroups === undefined) continue;
    const composition = normalizeModelGroupComposition(unit, unit.composition);
    const effective = effectiveWargear(unit, composition, unit.wargear);
    countUnitItems(unit, composition, effective).forEach((count, key) => {
      totals.set(key, (totals.get(key) ?? 0) + count);
    });
  }
  return totals;
};

/** Tightest `armyMax` limit per item key across `units`. */
export const collectArmyItemLimits = (units: readonly Unit[]): Map<string, ArmyItemLimit> => {
  const limits = new Map<string, ArmyItemLimit>();
  for (const unit of units) {
    if (!unit || typeof unit !== 'object') continue;
    if (unit.missingDatasheet === true || unit.modelGroups === undefined) continue;
    Object.values(unit.modelGroups).forEach((group) => {
      group.availableOptions.forEach((option) => {
        if (
          option.armyMax === undefined ||
          !Number.isFinite(option.armyMax) ||
          option.armyMax < 0
        ) {
          return;
        }
        const displayName = option.name ?? option.description;
        const key = itemKeyOf(displayName);
        const existing = limits.get(key);
        if (existing === undefined) {
          limits.set(key, { max: option.armyMax, displayName });
        } else if (option.armyMax < existing.max) {
          limits.set(key, { max: option.armyMax, displayName: existing.displayName });
        }
      });
    });
  }
  return limits;
};

interface DatasheetCountEntry {
  displayName: string;
  count: number;
  isSixLimit: boolean;
}

const isSixLimitUnit = (category: UnitCategory, unit: Unit): boolean =>
  category === 'battleline' ||
  category === 'dedicatedTransports' ||
  unit.role === 'TROOPS' ||
  unit.role === 'DEDICATED_TRANSPORT';

/**
 * Pure, non-blocking 10th edition army composition checks:
 * - Warlord designation (delegates to `getWarlordStatus`)
 * - Battleline presence
 * - Rule of 3 (or Rule of 6 for Battleline / Dedicated Transport datasheets)
 * Never mutates `army` and never blocks building or saving.
 */
export const getArmyCompositionWarnings = (army: Army): ArmyCompositionWarning[] => {
  const warnings: ArmyCompositionWarning[] = [];

  const armyForWarlord: Army = Array.isArray(army.characters) ? army : { ...army, characters: [] };
  const warlordStatus: WarlordStatus = getWarlordStatus(armyForWarlord);

  if (warlordStatus.state === 'no-characters') {
    warnings.push({
      kind: 'no-characters',
      message:
        'No Warlord designated. Add a Character unit to the Characters section — one of them will need to be your Warlord.',
    });
  } else if (warlordStatus.state === 'no-warlord-designated') {
    warnings.push({
      kind: 'no-warlord-designated',
      message:
        'No Warlord designated. Open a Character unit’s ⋮ menu and select "Make Warlord (HQ)" to designate one.',
    });
  }

  if (!Array.isArray(army.battleline) || army.battleline.length === 0) {
    warnings.push({
      kind: 'no-battleline',
      message: 'No Battleline units in this army.',
    });
  }

  const datasheetCounts = new Map<string, DatasheetCountEntry>();

  for (const category of CATEGORIES) {
    const list = army[category];
    if (!Array.isArray(list)) continue;

    for (const unit of list) {
      if (!unit || typeof unit !== 'object') continue;

      const rawName = typeof unit.name === 'string' ? unit.name.trim() : '';
      // Copies are counted by name; a unit with a blank one by its datasheet. The unit's own
      // `id` says nothing about which datasheet it is.
      const fallbackId =
        typeof unit.datasheetId === 'string' ? unit.datasheetId.trim().toLowerCase() : '';
      const key = rawName !== '' ? rawName.toLowerCase() : fallbackId;

      if (key === '') continue;

      const sixLimit = isSixLimitUnit(category, unit);
      const existing = datasheetCounts.get(key);
      if (existing) {
        existing.count += 1;
        if (sixLimit) {
          existing.isSixLimit = true;
        }
      } else {
        datasheetCounts.set(key, {
          displayName: rawName || fallbackId,
          count: 1,
          isSixLimit: sixLimit,
        });
      }
    }
  }

  datasheetCounts.forEach((entry) => {
    const limit = entry.isSixLimit ? 6 : 3;
    if (entry.count > limit) {
      warnings.push({
        kind: 'datasheet-limit',
        datasheetName: entry.displayName,
        count: entry.count,
        limit,
        message: `${entry.displayName}: ${entry.count} copies in army (10th ed limit is ${limit}).`,
      });
    }
  });

  const crucibleCount = countCrucibleUnits(army);
  if (crucibleCount > MAX_CRUCIBLE_UNITS) {
    warnings.push({
      kind: 'crucible-limit',
      count: crucibleCount,
      limit: MAX_CRUCIBLE_UNITS,
      message: CRUCIBLE_LIMIT_MESSAGE,
    });
  }

  const allUnits = getArmyUnits(army);
  const itemLimits = collectArmyItemLimits(allUnits);
  if (itemLimits.size > 0) {
    const itemCounts = countArmyItems(allUnits);
    itemLimits.forEach(({ max, displayName }, key) => {
      const count = itemCounts.get(key) ?? 0;
      if (count > max) {
        warnings.push({
          kind: 'army-item-limit',
          datasheetName: displayName,
          count,
          limit: max,
          message: `${displayName}: ${count} copies in army (limit is ${max}).`,
        });
      }
    });
  }

  return warnings;
};

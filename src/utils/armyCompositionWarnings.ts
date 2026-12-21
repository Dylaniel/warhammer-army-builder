import { Army, Unit } from '../types/army';
import { CATEGORIES } from './armyDefinitions';
import type { UnitCategory } from './armyDefinitions';
import { getWarlordStatus, stripUniqueSuffix, WarlordStatus } from './unitUtils';

export type ArmyCompositionWarningKind =
  | 'no-characters'
  | 'no-warlord-designated'
  | 'no-battleline'
  | 'datasheet-limit';

export interface ArmyCompositionWarning {
  kind: ArmyCompositionWarningKind;
  message: string;
  datasheetName?: string;
  count?: number;
  limit?: number;
}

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
      const rawFallback =
        typeof unit.datasheetId === 'string' && unit.datasheetId.trim() !== ''
          ? unit.datasheetId.trim()
          : typeof unit.id === 'string'
            ? stripUniqueSuffix(unit.id).trim()
            : '';
      const fallbackId = rawFallback.toLowerCase();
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

  return warnings;
};

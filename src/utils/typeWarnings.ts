/**
 * What is over a limit or still to choose, as short sentences that name the model type (task
 * 8.03): the counterpart of `getUnitWarnings` / `getWargearWarnings` for the screen by type,
 * where the user no longer sees the loadout groups ("Sternguard Veteran w/ Special Weapon").
 * Same rules, same findings (`typeFindings.ts`); only the wording differs. Never blocks. A
 * member of a type with several members is named by its loadout in brackets ("Sternguard
 * Veteran (Special Weapon): 2 models, over its limit of 1").
 */

import type { ModelGroup, Unit, WargearChoiceGroup } from '@/types/army';
import { getModelTypes } from './modelTypes';
import type { ModelType } from './modelTypes';
import { loadoutTail } from './typeItems';
import { collectFindings, optionLabel } from './typeFindings';
import type { WargearCounts } from './wargearSelection';

/** "Weapon" -> "a weapon"; a plural name ("Arm Weapons") -> "arm weapons". */
const chooseLabel = (groupName: string): string => {
  const lower = groupName.trim().toLowerCase();
  return lower.endsWith('s') ? lower : `a ${lower}`;
};

const plural = (name: string, n: number): string =>
  n === 1 || /s$/i.test(name) ? name : `${name}s`;

/** Plain missing-pick wording for [Crucible] characters (`20.00-crucible-characters.md`). */
const crucibleChooseWarning = (group: WargearChoiceGroup): string => {
  const vectorMatch = group.name.trim().match(/^(Vector\s+\d+:\s*)(.+)$/i);
  const prefix = vectorMatch ? vectorMatch[1] : '';
  const bareName = vectorMatch ? vectorMatch[2].trim() : group.name.trim();
  if (group.id === 'god') return `${prefix}Choose a god.`;
  if (group.id === 'abilities') return `${prefix}Choose an ability.`;
  if (group.id === 'melee-weapons') return `${prefix}Choose at least one melee weapon.`;
  return `${prefix}Choose: ${bareName}.`;
};

export const getTypeWarnings = (
  unit: Unit,
  composition: Record<string, number>,
  picks: WargearCounts | undefined
): string[] => {
  const types = getModelTypes(unit);
  const isCrucible = unit.crucible === true;
  const typeOf = (groupId: string): { type: ModelType; member: ModelGroup } | undefined => {
    for (let i = 0; i < types.length; i += 1) {
      const member = types[i].members.find((m) => m.id === groupId);
      if (member !== undefined) return { type: types[i], member };
    }
    return undefined;
  };
  const where = (groupId: string): string => {
    const found = typeOf(groupId);
    if (found === undefined) return groupId;
    const tail = found.type.members.length > 1 ? loadoutTail(found.member, found.type) : '';
    return tail === '' ? found.type.name : `${found.type.name} (${tail})`;
  };
  /** A finished sentence, or a missing choice whose count is still being summed. */
  type Line = string | { missing: number; label: string; typeName: string };
  const lines: Line[] = [];
  // Several loadout groups of one type missing the same choice make one sentence.
  const chooseAt = new Map<string, { missing: number; label: string; typeName: string }>();
  const seenCrucibleChoose = new Set<string>();
  collectFindings(unit, composition, picks).forEach((f) => {
    switch (f.kind) {
      case 'totalOver':
        lines.push(`Unit: ${f.count} models, over its limit of ${f.limit}`);
        break;
      case 'modelsOver':
        lines.push(`${where(f.groupId)}: ${f.count} models, over its limit of ${f.limit}`);
        break;
      case 'modelsUnder':
        lines.push(`${where(f.groupId)}: ${f.count} models, below its minimum of ${f.limit}`);
        break;
      case 'choose': {
        const found = typeOf(f.groupId);
        const group = found?.member.wargearGroups?.find((g) => g.id === f.choiceGroupId);
        if (found === undefined || group === undefined) break;
        if (isCrucible) {
          const text = crucibleChooseWarning(group);
          const key = `${found.type.id}|${group.id}`;
          if (!seenCrucibleChoose.has(key)) {
            seenCrucibleChoose.add(key);
            lines.push(text);
          }
          break;
        }
        const label = chooseLabel(group.name);
        const key = `${found.type.id}|${label}`;
        const line = chooseAt.get(key) ?? {
          missing: 0,
          label,
          typeName: found.type.name,
        };
        if (!chooseAt.has(key)) {
          chooseAt.set(key, line);
          lines.push(line);
        }
        line.missing += f.missing;
        break;
      }
      case 'groupOver': {
        const found = typeOf(f.groupId);
        const group = found?.member.wargearGroups?.find((g) => g.id === f.choiceGroupId);
        lines.push(
          `${where(f.groupId)}: ${group?.name ?? f.choiceGroupId} has ${f.total} chosen, over its limit of ${f.limit}`
        );
        break;
      }
      case 'optionOver': {
        const option = typeOf(f.groupId)?.member.availableOptions.find((o) => o.id === f.optionId);
        lines.push(
          `${where(f.groupId)}: ${option === undefined ? f.optionId : optionLabel(option)} ${f.count}, over its limit of ${f.limit}`
        );
        break;
      }
      case 'unitOptionOver': {
        const option = unit.modelGroups
          ? Object.values(unit.modelGroups)
              .flatMap((g) => g.availableOptions)
              .find((o) => o.id === f.optionId)
          : undefined;
        lines.push(
          `${option === undefined ? f.optionId : optionLabel(option)}: ${f.count} in the unit, over its limit of ${f.limit} per unit`
        );
        break;
      }
    }
  });
  return lines.map((line) =>
    typeof line === 'string'
      ? line
      : `Choose ${line.label} for ${line.missing} ${plural(line.typeName, line.missing)}`
  );
};

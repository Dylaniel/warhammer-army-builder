/**
 * View models and plain text helpers for the [Crucible] character screen (task 20.30; design
 * `tasks/taskImplDesign/20.00-crucible-characters.md`). Pure, no React; reads the stored unit and
 * the precomputed `TypeView[]` once per render so rows never compute views or rules themselves.
 */

import type {
  Ability,
  ModelGroup,
  PickEffect,
  Unit,
  WargearChoiceGroup,
  WargearOption,
  Weapon,
} from '../types/army';
import { formatCharacteristic, formatHitRoll } from './characteristics';
import { itemKeyOf } from './itemPrice';
import { groupCap, optionCap } from './typeFindings';
import type { TypeView } from './typeWargear';
import { getUnitWeaponStepPoints, normalizeModelGroupComposition } from './unitUtils';
import { countAt, effectiveWargear } from './wargearSelection';
import type { WargearCounts, WargearGroupView, WargearOptionView } from './wargearSelection';

export interface CrucibleOptionDetail {
  changeLines: string[];
  abilities: Ability[];
  weaponProfiles: string[];
  blockedReason: string | null;
}

export interface WeaponStepFooter {
  ruleLine: string;
  extraLine: string | null;
}

export interface CrucibleSectionView {
  key: string;
  typeId: string;
  title: string;
  subtitle: string;
  groupView: WargearGroupView | null;
  emptyMessage: string | null;
  limitNote: string | null;
  stepFooter: WeaponStepFooter | null;
  optionDetails: Record<string, CrucibleOptionDetail>;
}

const NON_WEAPON_GROUP_IDS = new Set(['god', 'specialisms', 'abilities']);

/** Formats a pick's `set` and `add` statline changes into one ` · `-joined line, or `null`. */
export const formatPickStatChanges = (effect: PickEffect | undefined): string | null => {
  if (effect === undefined) return null;
  const parts: string[] = [];
  const set = effect.set;
  if (set !== undefined) {
    if (set.movement !== undefined)
      parts.push(`M ${formatCharacteristic(set.movement, 'distance')}`);
    if (set.toughness !== undefined)
      parts.push(`T ${formatCharacteristic(set.toughness, 'plain')}`);
    if (set.save !== undefined) parts.push(`SV ${formatCharacteristic(set.save, 'roll')}`);
    if (set.invulnerableSave !== undefined) {
      parts.push(`INV ${formatCharacteristic(set.invulnerableSave, 'roll')}`);
    }
    if (set.wounds !== undefined) parts.push(`W ${formatCharacteristic(set.wounds, 'plain')}`);
    if (set.leadership !== undefined)
      parts.push(`LD ${formatCharacteristic(set.leadership, 'roll')}`);
    if (set.objectiveControl !== undefined) {
      parts.push(`OC ${formatCharacteristic(set.objectiveControl, 'plain')}`);
    }
  }
  const add = effect.add;
  if (add !== undefined) {
    if (add.movement !== undefined) {
      parts.push(`M ${add.movement >= 0 ? `+${add.movement}` : add.movement}"`);
    }
    if (add.toughness !== undefined) {
      parts.push(`T ${add.toughness >= 0 ? `+${add.toughness}` : add.toughness}`);
    }
    if (add.wounds !== undefined) {
      parts.push(`W ${add.wounds >= 0 ? `+${add.wounds}` : add.wounds}`);
    }
  }
  return parts.length > 0 ? parts.join(' · ') : null;
};

/** Formats one pick's keyword gains and losses (`Gains: ... Loses: ...`), or `null` when empty. */
export const formatPickKeywords = (keywords: PickEffect['keywords'] | undefined): string | null => {
  const add = keywords?.add ?? [];
  const remove = keywords?.remove ?? [];
  if (add.length === 0 && remove.length === 0) return null;
  if (add.length > 0 && remove.length > 0) {
    return `Gains: ${add.join(', ')}. Loses: ${remove.join(', ')}.`;
  }
  if (add.length > 0) return `Gains: ${add.join(', ')}.`;
  return `Loses: ${remove.join(', ')}.`;
};

/** Formats abilities a pick removes without replacing, or `null` when none. */
export const formatRemovedAbilities = (effect: PickEffect | undefined): string | null => {
  if (effect === undefined) return null;
  const added = new Set((effect.abilities ?? []).map((ability) => ability.name));
  const removed = (effect.removeAbilities ?? []).filter((name) => !added.has(name));
  return removed.length > 0 ? `Removes: ${removed.join(', ')}.` : null;
};

/** Formats the stats card's combined keyword line (`Keywords gained: ... Lost: ...`), or `null`. */
export const formatStatsCardKeywords = (
  gained: readonly string[],
  lost: readonly string[]
): string | null => {
  if (gained.length === 0 && lost.length === 0) return null;
  if (gained.length > 0 && lost.length > 0) {
    return `Keywords gained: ${gained.join(', ')}. Lost: ${lost.join(', ')}.`;
  }
  if (gained.length > 0) return `Keywords gained: ${gained.join(', ')}.`;
  return `Keywords lost: ${lost.join(', ')}.`;
};

/** Formats one weapon profile as a compact summary line using `formatCharacteristic` / `formatHitRoll`. */
export const formatWeaponProfileLine = (weapon: Weapon, profileLabel?: string): string => {
  const hit = formatHitRoll(weapon);
  const stats = [
    formatCharacteristic(weapon.range, 'distance'),
    `A ${formatCharacteristic(weapon.attacks, 'plain')}`,
    `${hit.label} ${hit.value}`,
    `S ${formatCharacteristic(weapon.strength, 'plain')}`,
    `AP ${formatCharacteristic(weapon.armourPenetration, 'plain')}`,
    `D ${formatCharacteristic(weapon.damage, 'plain')}`,
  ];
  const base =
    weapon.abilities.length > 0
      ? `${stats.join(' · ')} · ${weapon.abilities.join(', ')}`
      : stats.join(' · ');
  return profileLabel ? `${profileLabel}: ${base}` : base;
};

const stripBulletPrefix = (name: string): string => name.replace(/^➤\s*/, '').trim();

const profileLabelFor = (weaponName: string, optionName: string | undefined): string => {
  const clean = stripBulletPrefix(weaponName);
  if (optionName !== undefined) {
    const prefix = `${optionName} - `;
    if (clean.toLowerCase().startsWith(prefix.toLowerCase())) {
      return clean.slice(prefix.length);
    }
  }
  return clean;
};

/** Profile lines for all weapons referenced by an option's `effect.weaponIds`. */
export const getOptionWeaponProfiles = (
  option: WargearOption,
  weaponsById: ReadonlyMap<string, Weapon>
): string[] => {
  const weapons = (option.effect?.weaponIds ?? [])
    .map((id) => weaponsById.get(id))
    .filter((weapon): weapon is Weapon => weapon !== undefined);
  if (weapons.length === 0) return [];
  if (weapons.length === 1) return [formatWeaponProfileLine(weapons[0])];
  const optName = option.name ?? option.description;
  return weapons.map((weapon) =>
    formatWeaponProfileLine(weapon, profileLabelFor(weapon.name, optName))
  );
};

/** Weapon step footer text for a group in `modelGroup.weaponStep.groupIds`, or `null`. */
export const getWeaponStepFooter = (
  unit: Unit,
  modelGroupId: string,
  groupId: string,
  unitExtraWeaponPoints: number = getUnitWeaponStepPoints(unit)
): WeaponStepFooter | null => {
  const step = unit.modelGroups?.[modelGroupId]?.weaponStep;
  if (step === undefined || !step.groupIds.includes(groupId)) return null;
  const unitWord = step.free === 1 ? 'weapon is' : 'weapons are';
  const ruleLine = `First ${step.free} ${unitWord} free; each further one adds ${step.points} pts.`;
  const extraLine =
    unitExtraWeaponPoints > 0
      ? `This unit pays +${unitExtraWeaponPoints} pts for extra weapons.`
      : null;
  return { ruleLine, extraLine };
};

/** Empty-section text when a choice group has nothing to offer under the current picks. */
export const getEmptyGroupMessage = (unit: Unit, effective: WargearCounts): string => {
  const groups = Object.entries(unit.modelGroups ?? {});
  const hasGodGroup = groups.some(([, mg]) =>
    (mg.wargearGroups ?? []).some((group) => group.id === 'god')
  );
  if (hasGodGroup) {
    const hasGodPick = groups.some(([mgId, mg]) =>
      mg.availableOptions.some(
        (option) => option.groupId === 'god' && countAt(effective, mgId, option.id) > 0
      )
    );
    if (!hasGodPick) return 'Choose a god first.';
  }
  return 'Nothing to choose with your current picks.';
};

/**
 * Explains when holding an option in `group` changes the group's effective `max` or hides peer
 * options in the same group (e.g. a companion weapon that raises the ranged limit and shuts
 * unrelated ranged options). Returns `null` when nothing shifted.
 */
export const describeGroupLimitNote = (
  unit: Unit,
  modelGroupId: string,
  group: WargearChoiceGroup,
  effective: WargearCounts,
  composition: Record<string, number>,
  currentLimit: number | null,
  currentOptionIds: readonly string[]
): string | null => {
  const modelGroup = unit.modelGroups?.[modelGroupId];
  if (modelGroup === undefined) return null;
  const groupOptions = modelGroup.availableOptions.filter((option) => option.groupId === group.id);
  const heldOptions = groupOptions.filter(
    (option) => countAt(effective, modelGroupId, option.id) > 0
  );
  if (heldOptions.length === 0) return null;

  const clearedGroupCounts: Record<string, number> = { ...(effective[modelGroupId] ?? {}) };
  groupOptions.forEach((option) => {
    delete clearedGroupCounts[option.id];
  });
  const clearedEffective: WargearCounts = { ...effective, [modelGroupId]: clearedGroupCounts };
  const clearedCtx = { composition, wargear: clearedEffective };

  const baseLimit = groupCap(unit, modelGroupId, group, clearedCtx);
  const baseOptionIds = groupOptions
    .filter((option) => optionCap(unit, modelGroupId, option, clearedCtx) !== 0)
    .map((option) => option.id);

  const limitShifted = currentLimit !== null && baseLimit !== null && currentLimit !== baseLimit;
  const peersHidden = baseOptionIds.some((id) => !currentOptionIds.includes(id));
  if (!limitShifted && !peersHidden) return null;

  const heldNames = heldOptions.map((option) => option.name ?? option.description).join(', ');
  if (limitShifted && peersHidden) {
    return `With ${heldNames}: limit is ${currentLimit} (normally ${baseLimit}); other options are unavailable while held.`;
  }
  if (limitShifted) {
    return `With ${heldNames}: limit is ${currentLimit} (normally ${baseLimit}).`;
  }
  return `With ${heldNames}: some other options are unavailable while held.`;
};

const sectionSubtitle = (
  rawGroup: WargearChoiceGroup,
  groupView: WargearGroupView | undefined,
  limit: number | null
): string => {
  const total = groupView?.total ?? 0;
  if (NON_WEAPON_GROUP_IDS.has(rawGroup.id)) {
    if (total > 0 && groupView !== undefined) {
      const heldNames = groupView.options
        .filter((option) => option.count > 0)
        .map((option) => option.name);
      if (heldNames.length > 0) return heldNames.join(', ');
    }
    return rawGroup.id === 'specialisms' ? 'Optional' : 'Not chosen';
  }
  return limit !== null ? `${total} of ${limit} chosen` : `${total} chosen`;
};

const applyArmyMax = (
  optionView: WargearOptionView,
  option: WargearOption,
  otherArmyItemCounts: ReadonlyMap<string, number> | undefined,
  thisUnitCounts: ReadonlyMap<string, number>
): { view: WargearOptionView; blockedReason: string | null } => {
  if (option.armyMax === undefined || otherArmyItemCounts === undefined) {
    return { view: optionView, blockedReason: null };
  }
  const key = itemKeyOf(option.name ?? option.description);
  const otherCount = otherArmyItemCounts.get(key) ?? 0;
  const thisCount = thisUnitCounts.get(key) ?? optionView.count;
  const atElsewhere = otherCount >= option.armyMax;
  const atCombined = otherCount + thisCount >= option.armyMax;
  if (!atElsewhere && !atCombined) return { view: optionView, blockedReason: null };
  return {
    view: { ...optionView, canAdd: false },
    blockedReason: atElsewhere ? 'Already in this army.' : null,
  };
};

const buildOptionDetails = (
  modelGroup: ModelGroup,
  groupView: WargearGroupView,
  weaponsById: ReadonlyMap<string, Weapon>,
  otherArmyItemCounts: ReadonlyMap<string, number> | undefined,
  thisUnitCounts: ReadonlyMap<string, number>
): { options: WargearOptionView[]; details: Record<string, CrucibleOptionDetail> } => {
  const optionsById = new Map(modelGroup.availableOptions.map((option) => [option.id, option]));
  const details: Record<string, CrucibleOptionDetail> = {};
  const updatedOptions = groupView.options.map((optView) => {
    const rawOpt = optionsById.get(optView.id);
    if (rawOpt === undefined) {
      details[optView.id] = {
        changeLines: [],
        abilities: [],
        weaponProfiles: [],
        blockedReason: null,
      };
      return optView;
    }
    const { view, blockedReason } = applyArmyMax(
      optView,
      rawOpt,
      otherArmyItemCounts,
      thisUnitCounts
    );
    const changeLines = [
      formatPickStatChanges(rawOpt.effect),
      formatPickKeywords(rawOpt.effect?.keywords),
      formatRemovedAbilities(rawOpt.effect),
    ].filter((line): line is string => line !== null);
    details[optView.id] = {
      changeLines,
      abilities: rawOpt.effect?.abilities ?? [],
      weaponProfiles: getOptionWeaponProfiles(rawOpt, weaponsById),
      blockedReason,
    };
    return view;
  });
  return { options: updatedOptions, details };
};

/**
 * Builds the ordered list of collapsible choice-group sections for a [Crucible] character screen.
 * Preserves every choice group in `modelGroup.wargearGroups` data order, even when currently empty.
 */
export const getCrucibleSections = (
  unit: Unit,
  typeViews: readonly TypeView[],
  otherArmyItemCounts?: ReadonlyMap<string, number>
): CrucibleSectionView[] => {
  if (unit.crucible !== true || unit.missingDatasheet === true || unit.modelGroups === undefined) {
    return [];
  }
  const composition = normalizeModelGroupComposition(unit, unit.composition);
  const effective = effectiveWargear(unit, composition, unit.wargear);
  const ctx = { composition, wargear: effective };
  const weaponsById = new Map(unit.weapons.map((weapon) => [weapon.id, weapon]));
  const unitExtraWeaponPoints = getUnitWeaponStepPoints(unit);

  const thisUnitCounts = new Map<string, number>();
  Object.entries(unit.modelGroups).forEach(([mgId, mg]) => {
    mg.availableOptions.forEach((option) => {
      const count = countAt(effective, mgId, option.id);
      if (count > 0) {
        const key = itemKeyOf(option.name ?? option.description);
        thisUnitCounts.set(key, (thisUnitCounts.get(key) ?? 0) + count);
      }
    });
  });

  const sections: CrucibleSectionView[] = [];
  typeViews.forEach((typeView) => {
    const modelGroupId = typeView.memberIds[0];
    const modelGroup = modelGroupId ? unit.modelGroups?.[modelGroupId] : undefined;
    if (modelGroup === undefined) return;
    const viewByGroupId = new Map((typeView.groups ?? []).map((group) => [group.id, group]));
    (modelGroup.wargearGroups ?? []).forEach((rawGroup) => {
      const rawGroupView = viewByGroupId.get(rawGroup.id);
      const effectiveLimit =
        rawGroupView !== undefined
          ? rawGroupView.limit
          : groupCap(unit, modelGroup.id, rawGroup, ctx);
      const isEmpty =
        rawGroupView === undefined ||
        rawGroupView.options.length === 0 ||
        (rawGroupView.unavailable && rawGroupView.total === 0);

      let groupView: WargearGroupView | null = null;
      let optionDetails: Record<string, CrucibleOptionDetail> = {};
      if (!isEmpty && rawGroupView !== undefined) {
        const built = buildOptionDetails(
          modelGroup,
          rawGroupView,
          weaponsById,
          otherArmyItemCounts,
          thisUnitCounts
        );
        groupView = { ...rawGroupView, options: built.options };
        optionDetails = built.details;
      }

      sections.push({
        key: `${typeView.id}:${rawGroup.id}`,
        typeId: typeView.id,
        title: rawGroup.name,
        subtitle: sectionSubtitle(rawGroup, rawGroupView, effectiveLimit),
        groupView,
        emptyMessage: isEmpty ? getEmptyGroupMessage(unit, effective) : null,
        limitNote: isEmpty
          ? null
          : describeGroupLimitNote(
              unit,
              modelGroup.id,
              rawGroup,
              effective,
              composition,
              effectiveLimit,
              (rawGroupView?.options ?? []).map((option) => option.id)
            ),
        stepFooter: getWeaponStepFooter(unit, modelGroup.id, rawGroup.id, unitExtraWeaponPoints),
        optionDetails,
      });
    });
  });

  return sections;
};

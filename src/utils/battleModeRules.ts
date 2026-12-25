/**
 * What Battle Mode lists for an army in a phase. Pure: no I/O, no React.
 *
 * A rule's phases are its own `phase` field when the data has one, else what its text says
 * (`readPhases`, deliberately narrow). A rule with neither belongs to no phase and is listed in
 * every one. "All" lists everything in one group, in the army's order.
 */
import type { Army, DetachmentBonus, GamePhase, Unit } from '../types/army';
import type { StratagemEntry } from '../types/reference';
import { getArmyUnits } from './armyDefinitions';
import { getReferenceGuide } from './referenceData';
import { resolveUnit } from './resolveUnit';
import { isGamePhase, readPhases } from './rulePhases';

export type RuleSource = 'Ability' | 'Unit Detachment Bonus' | 'Weapon Detachment Bonus';

export interface BattleModeRule {
  unitName: string;
  ruleName: string;
  description: string;
  source: RuleSource;
  weaponName?: string;
  /** Empty when the rule is tied to no phase. */
  phases: GamePhase[];
}

export interface BattleModeRules {
  /** The rules for the chosen phase; every rule when the choice is "All". */
  forPhase: BattleModeRule[];
  /** The rules tied to no phase, which apply to whichever one is chosen; empty for "All". */
  noPhase: BattleModeRule[];
  /** The Core Stratagems usable then; only an 11th edition army has any. */
  stratagems: StratagemEntry[];
}

/** An explicit phase wins over the text. "Any" in the data is no phase. */
const resolvePhases = (explicit: readonly string[] | undefined, text: string): GamePhase[] => {
  if (explicit === undefined || explicit.length === 0) return readPhases(text).phases;
  return explicit.includes('Any') ? [] : explicit.filter(isGamePhase);
};

const bonusRules = (
  bonuses: DetachmentBonus[] | undefined,
  keys: readonly string[],
  unitName: string,
  source: RuleSource,
  weaponName?: string
): BattleModeRule[] =>
  (bonuses ?? [])
    .filter((bonus) => bonus.validationKeys.some((key) => keys.includes(key)))
    .map((bonus) => ({
      unitName,
      ruleName: bonus.name,
      description: bonus.description,
      source,
      ...(weaponName === undefined ? {} : { weaponName }),
      phases: resolvePhases(bonus.phase, bonus.description),
    }));

const unitRules = (stored: Unit, keys: readonly string[]): BattleModeRule[] => {
  // A stand-in for a datasheet that wasn't found has no rules to show.
  if (stored.missingDatasheet) return [];
  // A [Crucible] character's abilities and weapons are the ones its picks give it.
  const unit = resolveUnit(stored);
  const abilities: BattleModeRule[] = (unit.abilities ?? []).map((ability) => {
    const { name, description, phase } =
      typeof ability === 'string'
        ? { name: ability, description: 'See datasheet for details.', phase: undefined }
        : ability;
    return {
      unitName: unit.name,
      ruleName: name,
      description,
      source: 'Ability',
      phases: resolvePhases(phase, description),
    };
  });
  return [
    ...abilities,
    ...bonusRules(unit.detachmentBonuses, keys, unit.name, 'Unit Detachment Bonus'),
    ...(unit.weapons ?? []).flatMap((weapon) =>
      bonusRules(weapon.detachmentBonuses, keys, unit.name, 'Weapon Detachment Bonus', weapon.name)
    ),
  ];
};

const coreStratagems = (army: Army, phase: GamePhase | 'All'): StratagemEntry[] => {
  if (army.edition !== '11th') return [];
  const all = getReferenceGuide('11th').sections.flatMap((section) =>
    section.kind === 'stratagems' ? section.entries : []
  );
  if (phase === 'All') return all;
  return all.filter(({ phases }) => phases === 'Any' || phases.includes(phase));
};

export const getBattleModeRules = (
  army: Army,
  phase: GamePhase | 'All',
  detachment: string | readonly string[] = army.detachment
): BattleModeRules => {
  const keys = typeof detachment === 'string' ? [detachment] : detachment;
  const rules = getArmyUnits(army).flatMap((unit) => unitRules(unit, keys));
  const stratagems = coreStratagems(army, phase);
  if (phase === 'All') return { forPhase: rules, noPhase: [], stratagems };
  return {
    forPhase: rules.filter((rule) => rule.phases.includes(phase)),
    noPhase: rules.filter((rule) => rule.phases.length === 0),
    stratagems,
  };
};

import React, { useState, useMemo } from 'react';
import { Army, GamePhase } from '../types/army';
import ActionButton from './ActionButton';
import SurfaceCard from './SurfaceCard';

interface BattleModeTabProps {
  army: Army;
  onBack: () => void;
}

interface BattleModeRule {
  unitName: string;
  ruleName: string;
  description: string;
  source: 'Ability' | 'Unit Detachment Bonus' | 'Weapon Detachment Bonus';
  weaponName?: string;
  phase: string[];
}

export function useBattleModeRules(army: Army, activePhase: GamePhase | 'All') {
  return useMemo(() => {
    const rules: BattleModeRule[] = [];
    const allUnits = [
      ...(army.characters || []),
      ...(army.battleline || []),
      ...(army.dedicatedTransports || []),
      ...(army.otherDatasheets || []),
      ...(army.alliedUnits || []),
    ];

    allUnits.forEach((unit) => {
      // 1. Abilities
      if (unit.abilities) {
        unit.abilities.forEach((ability) => {
          if (typeof ability === 'string') {
            rules.push({
              unitName: unit.name,
              ruleName: ability,
              description: 'See datasheet for details.',
              source: 'Ability',
              phase: [],
            });
          } else {
            rules.push({
              unitName: unit.name,
              ruleName: ability.name,
              description: ability.description,
              source: 'Ability',
              phase: ability.phase || [],
            });
          }
        });
      }

      // 2. Unit Detachment Bonuses
      if (unit.detachmentBonuses) {
        unit.detachmentBonuses.forEach((bonus) => {
          if (bonus.validationKeys.includes(army.detachment)) {
            rules.push({
              unitName: unit.name,
              ruleName: bonus.name,
              description: bonus.description,
              source: 'Unit Detachment Bonus',
              phase: bonus.phase || [],
            });
          }
        });
      }

      // 3. Weapon Detachment Bonuses
      if (unit.weapons) {
        unit.weapons.forEach((weapon) => {
          if (weapon.detachmentBonuses) {
            weapon.detachmentBonuses.forEach((bonus) => {
              if (bonus.validationKeys.includes(army.detachment)) {
                rules.push({
                  unitName: unit.name,
                  ruleName: bonus.name,
                  description: bonus.description,
                  source: 'Weapon Detachment Bonus',
                  weaponName: weapon.name,
                  phase: bonus.phase || [],
                });
              }
            });
          }
        });
      }
    });

    if (activePhase === 'All') {
      return rules;
    }

    return rules.filter((rule) => {
      return (
        !rule.phase ||
        rule.phase.length === 0 ||
        rule.phase.includes('Any') ||
        rule.phase.includes(activePhase)
      );
    });
  }, [army, activePhase]);
}

const PHASES: (GamePhase | 'All')[] = ['All', 'Command', 'Movement', 'Shooting', 'Charge', 'Fight'];

const SOURCE_ACCENT: Record<BattleModeRule['source'], string> = {
  Ability: 'bg-blue-500',
  'Unit Detachment Bonus': 'bg-purple-500',
  'Weapon Detachment Bonus': 'bg-emerald-500',
};

const SOURCE_BADGE: Record<BattleModeRule['source'], string> = {
  Ability: 'bg-blue-100 text-blue-800 dark:bg-blue-900/50 dark:text-blue-200',
  'Unit Detachment Bonus':
    'bg-purple-100 text-purple-800 dark:bg-purple-900/50 dark:text-purple-200',
  'Weapon Detachment Bonus':
    'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-200',
};

export default function BattleModeTab({ army, onBack }: BattleModeTabProps) {
  const [activePhase, setActivePhase] = useState<GamePhase | 'All'>('All');
  const rules = useBattleModeRules(army, activePhase);

  return (
    <div className="relative flex min-h-full flex-col bg-of-canvas pb-4 text-of-ink dark:bg-of-canvas-dark dark:text-of-ink-dark">
      {/* Sticky Top Header & Phase Selector */}
      <div className="sticky top-0 z-30 border-b border-of-border bg-of-surface/95 backdrop-blur-sm dark:border-of-border-dark dark:bg-of-surface-dark/95">
        <div className="flex items-center justify-between px-4 py-2.5">
          <ActionButton variant="secondary" size="sm" onClick={onBack}>
            &larr; Back
          </ActionButton>
          <h2 className="text-base font-bold uppercase tracking-widest text-of-danger-ink dark:text-of-danger-ink-dark">
            Battle Mode
          </h2>
        </div>

        <div className="border-t border-of-border px-4 py-2.5 dark:border-of-border-dark">
          <label className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-of-subtle dark:text-of-subtle-dark">
            Active Game Phase
          </label>
          <div className="no-scrollbar flex space-x-2 overflow-x-auto pb-0.5">
            {PHASES.map((phase) => (
              <button
                key={phase}
                type="button"
                onClick={() => setActivePhase(phase)}
                className={
                  'whitespace-nowrap rounded-control px-3.5 py-1.5 text-xs font-bold transition-colors ' +
                  (activePhase === phase
                    ? 'bg-of-primary text-of-primary-ink dark:bg-of-primary-dark dark:text-of-primary-ink-dark'
                    : 'border border-of-border bg-of-inset text-of-muted hover:bg-of-border dark:border-of-border-dark dark:bg-of-inset-dark dark:text-of-muted-dark dark:hover:bg-of-border-strong-dark')
                }
              >
                {phase}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Rules List */}
      <div className="flex-1 space-y-3 overflow-y-auto px-4 py-4">
        {rules.length === 0 ? (
          <div className="py-10 text-center text-of-subtle dark:text-of-subtle-dark">
            <p>No rules or abilities active in this phase.</p>
          </div>
        ) : (
          rules.map((rule, idx) => (
            <SurfaceCard key={idx} padding="sm" className="relative overflow-hidden">
              <div className={`absolute bottom-0 left-0 top-0 w-1 ${SOURCE_ACCENT[rule.source]}`} />
              <div className="ml-2">
                <div className="mb-1 flex items-start justify-between gap-2">
                  <h3 className="text-sm font-bold text-of-ink dark:text-of-ink-dark">
                    {rule.ruleName}
                  </h3>
                  <span className="shrink-0 rounded border border-of-border bg-of-inset px-1.5 py-0.5 text-[10px] font-bold uppercase text-of-muted dark:border-of-border-dark dark:bg-of-inset-dark dark:text-of-muted-dark">
                    {rule.unitName}
                  </span>
                </div>

                <div className="mb-2 flex flex-wrap items-center gap-1.5 text-xs font-medium">
                  <span
                    className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${SOURCE_BADGE[rule.source]}`}
                  >
                    {rule.source}
                  </span>
                  {rule.weaponName && (
                    <span className="rounded border border-of-danger-border bg-of-danger-bg px-1.5 py-0.5 text-[10px] font-semibold text-of-danger-ink dark:border-of-danger-border-dark dark:bg-of-danger-bg-dark dark:text-of-danger-ink-dark">
                      Weapon: {rule.weaponName}
                    </span>
                  )}
                </div>

                <p className="whitespace-pre-wrap text-sm leading-relaxed text-of-muted dark:text-of-muted-dark">
                  {rule.description}
                </p>
              </div>
            </SurfaceCard>
          ))
        )}
      </div>
    </div>
  );
}

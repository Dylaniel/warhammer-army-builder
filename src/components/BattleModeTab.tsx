import { useMemo, useState } from 'react';
import type { Army, GamePhase } from '../types/army';
import { getBattleModeRules } from '../utils/battleModeRules';
import ActionButton from './ActionButton';
import BattleModeNoPhaseRules from './BattleModeNoPhaseRules';
import BattleModePhaseSelector from './BattleModePhaseSelector';
import BattleModeRuleCard from './BattleModeRuleCard';
import BattleModeStratagems from './BattleModeStratagems';

interface BattleModeTabProps {
  army: Army;
  onBack: () => void;
}

export default function BattleModeTab({ army, onBack }: BattleModeTabProps) {
  const [activePhase, setActivePhase] = useState<GamePhase | 'All'>('All');
  const { forPhase, noPhase, stratagems } = useMemo(
    () => getBattleModeRules(army, activePhase),
    [army, activePhase]
  );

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
        <BattleModePhaseSelector activePhase={activePhase} onSelect={setActivePhase} />
      </div>

      {/* Rules List */}
      <div className="flex-1 space-y-3 overflow-y-auto px-4 py-4">
        {activePhase !== 'All' && forPhase.length > 0 && (
          <h3 className="text-xs font-bold uppercase tracking-wider text-of-subtle dark:text-of-subtle-dark">
            Rules for the {activePhase} phase
          </h3>
        )}
        {forPhase.map((rule, idx) => (
          <BattleModeRuleCard key={idx} rule={rule} />
        ))}
        {forPhase.length === 0 && (
          <p className="py-4 text-center text-of-subtle dark:text-of-subtle-dark">
            {activePhase === 'All'
              ? 'No rules or abilities in this army.'
              : `No unit rules are tied to the ${activePhase} phase.`}
          </p>
        )}
        {stratagems.length > 0 && <BattleModeStratagems entries={stratagems} />}
        {noPhase.length > 0 && (
          <BattleModeNoPhaseRules
            key={activePhase}
            rules={noPhase}
            openByDefault={forPhase.length === 0}
          />
        )}
      </div>
    </div>
  );
}

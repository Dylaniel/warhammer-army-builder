'use client';

import { useState } from 'react';
import type { BattleModeRule } from '../utils/battleModeRules';
import AccordionCard from './AccordionCard';
import BattleModeRuleCard from './BattleModeRuleCard';

interface BattleModeNoPhaseRulesProps {
  rules: BattleModeRule[];
  /** Until the player opens or closes it; give it a `key` per phase so each starts afresh. */
  openByDefault: boolean;
}

/** The rules tied to no phase, reachable whichever phase is chosen. */
export default function BattleModeNoPhaseRules({
  rules,
  openByDefault,
}: BattleModeNoPhaseRulesProps) {
  const [chosen, setChosen] = useState<boolean | null>(null);
  const open = chosen ?? openByDefault;

  return (
    <AccordionCard
      open={open}
      onToggle={() => setChosen(!open)}
      title="Passive or no set phase"
      subtitle={`${rules.length} to check in any phase`}
    >
      <div className="space-y-3">
        {rules.map((rule, idx) => (
          <BattleModeRuleCard key={idx} rule={rule} />
        ))}
      </div>
    </AccordionCard>
  );
}

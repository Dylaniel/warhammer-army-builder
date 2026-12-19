import React, { useState } from 'react';
import { Unit } from '../types/army';
import AccordionCard from './AccordionCard';

interface UnitAbilitiesSectionProps {
  abilities: Unit['abilities'];
}

export default function UnitAbilitiesSection({ abilities }: UnitAbilitiesSectionProps) {
  const [isAbilitiesOpen, setIsAbilitiesOpen] = useState(true);

  return (
    <AccordionCard
      title="Abilities"
      open={isAbilitiesOpen}
      onToggle={() => setIsAbilitiesOpen(!isAbilitiesOpen)}
    >
      <div className="rounded-control border border-of-border bg-of-inset p-3 dark:border-of-border-dark dark:bg-of-inset-dark">
        <ul className="list-inside list-disc space-y-1.5 text-sm text-of-muted dark:text-of-muted-dark">
          {abilities.map((ability, idx) =>
            typeof ability === 'string' ? (
              <li key={idx} className="text-of-ink dark:text-of-ink-dark">
                {ability}
              </li>
            ) : (
              <li key={idx}>
                <span className="font-bold text-of-ink dark:text-of-ink-dark">{ability.name}:</span>{' '}
                {ability.description}
              </li>
            )
          )}
        </ul>
      </div>
    </AccordionCard>
  );
}

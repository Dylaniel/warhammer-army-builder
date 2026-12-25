'use client';

import type { ArmyEdition } from '../types/army';
import { REFERENCE_NOTE, getReferenceGuide } from '../utils/referenceData';
import EditionToggle from './EditionToggle';
import ReferenceSectionCard from './ReferenceSectionCard';

interface ReferenceTabProps {
  /** This tab's own choice, separate from the Armies toggle. */
  edition: ArmyEdition;
  onChooseEdition: (edition: ArmyEdition) => void;
}

export default function ReferenceTab({ edition, onChooseEdition }: ReferenceTabProps) {
  return (
    <section className="mx-4 pb-20">
      <h2 className="text-2xl font-bold uppercase mb-4 text-of-ink dark:text-of-ink-dark">
        Quick Reference
      </h2>
      <EditionToggle edition={edition} onChoose={onChooseEdition} />
      <p className="mb-3 text-sm text-of-muted dark:text-of-muted-dark">
        <em>{REFERENCE_NOTE}</em>
      </p>
      {getReferenceGuide(edition).sections.map((section) => (
        // Keyed by edition too, so a switch closes the cards and clears the searches.
        <ReferenceSectionCard key={`${edition}-${section.id}`} section={section} />
      ))}
    </section>
  );
}

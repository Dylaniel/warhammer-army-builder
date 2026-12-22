'use client';

import { useState } from 'react';
import type { ReferenceSection } from '../types/reference';
import { searchReferenceEntries } from '../utils/referenceData';
import ReferenceAbilities from './ReferenceAbilities';
import ReferenceStratagems from './ReferenceStratagems';

interface ReferenceSearchListProps {
  section: Extract<ReferenceSection, { kind: 'stratagems' | 'abilities' }>;
}

/** A search box over one card's entries. The search is forgotten when the card closes. */
export default function ReferenceSearchList({ section }: ReferenceSearchListProps) {
  const [query, setQuery] = useState('');
  const stratagems =
    section.kind === 'stratagems' ? searchReferenceEntries(section.entries, query) : [];
  const abilities =
    section.kind === 'abilities' ? searchReferenceEntries(section.entries, query) : [];
  const shown = stratagems.length + abilities.length;

  return (
    <>
      <input
        type="search"
        aria-label={`Search ${section.title}`}
        placeholder={`Search ${section.title}`}
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        className="w-full min-w-0 rounded-control border border-of-border bg-of-canvas px-3 py-2 text-sm text-of-ink dark:border-of-border-dark dark:bg-of-canvas-dark dark:text-of-ink-dark"
      />
      <p role="status" className={shown > 0 ? 'sr-only' : ''}>
        {shown > 0 ? `${shown} shown` : 'No matches.'}
      </p>
      {section.kind === 'stratagems' ? (
        <ReferenceStratagems entries={stratagems} />
      ) : (
        <ReferenceAbilities entries={abilities} />
      )}
    </>
  );
}

'use client';

import { useState } from 'react';
import type { ReferenceSection } from '../types/reference';
import AccordionCard from './AccordionCard';
import ReferenceEntries from './ReferenceEntries';
import ReferenceSearchList from './ReferenceSearchList';

/** One collapsible card of the guide; stratagems and abilities get a search box. */
export default function ReferenceSectionCard({ section }: { section: ReferenceSection }) {
  const [open, setOpen] = useState(false);

  return (
    <AccordionCard
      open={open}
      onToggle={() => setOpen((prev) => !prev)}
      title={section.title}
      className="mb-2.5"
    >
      <div className="space-y-3 break-words text-sm text-of-muted dark:text-of-muted-dark">
        {section.kind === 'text' ? (
          <ReferenceEntries entries={section.entries} />
        ) : (
          <ReferenceSearchList section={section} />
        )}
        {section.footnote !== undefined && (
          <p>
            <em>{section.footnote}</em>
          </p>
        )}
      </div>
    </AccordionCard>
  );
}

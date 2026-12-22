import type { ReferenceEntry } from '../types/reference';
import ReferenceExtras from './ReferenceExtras';

/** Plain entries: the heading runs into its text. */
export default function ReferenceEntries({ entries }: { entries: ReferenceEntry[] }) {
  return (
    <>
      {entries.map((entry) => (
        <div key={entry.id}>
          <p>
            <strong>{entry.heading}</strong> {entry.body}
          </p>
          <ReferenceExtras entry={entry} />
        </div>
      ))}
    </>
  );
}

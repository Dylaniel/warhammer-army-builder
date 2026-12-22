import type { ReferenceEntry } from '../types/reference';

/** What can follow an entry's text: its bullet lines and its citation. */
export default function ReferenceExtras({ entry }: { entry: ReferenceEntry }) {
  return (
    <>
      {entry.bullets !== undefined && (
        <ul className="mt-1 list-disc space-y-1 pl-5">
          {entry.bullets.map((bullet) => (
            <li key={bullet}>{bullet}</li>
          ))}
        </ul>
      )}
      {entry.citation !== undefined && <p className="mt-0.5 text-xs">{entry.citation}</p>}
    </>
  );
}

import type { ReferenceEntry } from '../types/reference';

/** What can follow an entry's text: its bullet lines and its citation. */
export default function ReferenceExtras({ entry }: { entry: ReferenceEntry }) {
  return (
    <>
      {entry.bullets !== undefined && (
        <ul>
          {entry.bullets.map((bullet) => (
            <li key={bullet}>- {bullet}</li>
          ))}
        </ul>
      )}
      {entry.citation !== undefined && <p className="mt-0.5 text-xs">{entry.citation}</p>}
    </>
  );
}

import type { StratagemEntry } from '../types/reference';
import ReferenceExtras from './ReferenceExtras';

/** Stratagems: name and CP cost, then when and what. */
export default function ReferenceStratagems({ entries }: { entries: StratagemEntry[] }) {
  return (
    <>
      {entries.map((entry) => (
        <div key={entry.id}>
          <p className="flex items-start justify-between gap-2">
            <strong className="min-w-0 uppercase">{entry.heading}</strong>
            <span className="shrink-0 font-semibold">{entry.cpCost} CP</span>
          </p>
          <p className="italic">{entry.timing}</p>
          <p>{entry.body}</p>
          <ReferenceExtras entry={entry} />
        </div>
      ))}
    </>
  );
}

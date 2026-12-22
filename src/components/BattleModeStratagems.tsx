import type { StratagemEntry } from '../types/reference';
import ReferenceStratagems from './ReferenceStratagems';
import SurfaceCard from './SurfaceCard';

/** The Core Stratagems for the chosen phase, drawn as the Reference tab draws them. */
export default function BattleModeStratagems({ entries }: { entries: StratagemEntry[] }) {
  return (
    <SurfaceCard padding="sm">
      <h3 className="mb-2 text-sm font-bold uppercase tracking-wider text-of-ink dark:text-of-ink-dark">
        Core Stratagems
      </h3>
      <div className="space-y-3 break-words text-sm text-of-muted dark:text-of-muted-dark">
        <ReferenceStratagems entries={entries} showTurn />
      </div>
    </SurfaceCard>
  );
}

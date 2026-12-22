import type { GamePhase } from '../types/army';

const PHASES: (GamePhase | 'All')[] = ['All', 'Command', 'Movement', 'Shooting', 'Charge', 'Fight'];

interface BattleModePhaseSelectorProps {
  activePhase: GamePhase | 'All';
  onSelect: (phase: GamePhase | 'All') => void;
}

/** The row of phase buttons under Battle Mode's title. */
export default function BattleModePhaseSelector({
  activePhase,
  onSelect,
}: BattleModePhaseSelectorProps) {
  return (
    <div className="border-t border-of-border px-4 py-2.5 dark:border-of-border-dark">
      <label className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-of-subtle dark:text-of-subtle-dark">
        Active Game Phase
      </label>
      <div className="no-scrollbar flex space-x-2 overflow-x-auto pb-0.5">
        {PHASES.map((phase) => (
          <button
            key={phase}
            type="button"
            aria-pressed={activePhase === phase}
            onClick={() => onSelect(phase)}
            className={
              'whitespace-nowrap rounded-control px-3.5 py-1.5 text-xs font-bold transition-colors ' +
              (activePhase === phase
                ? 'bg-of-primary text-of-primary-ink dark:bg-of-primary-dark dark:text-of-primary-ink-dark'
                : 'border border-of-border bg-of-inset text-of-muted hover:bg-of-border dark:border-of-border-dark dark:bg-of-inset-dark dark:text-of-muted-dark dark:hover:bg-of-border-strong-dark')
            }
          >
            {phase}
          </button>
        ))}
      </div>
    </div>
  );
}

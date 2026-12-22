interface HeaderProps {
  /** The active tab's edition (`headerPillLabel`); null shows no pill. */
  editionLabel: string | null;
}

export default function Header({ editionLabel }: HeaderProps) {
  return (
    <header className="h-10 bg-of-surface dark:bg-of-surface-dark border-b border-of-border dark:border-of-border-dark px-4 flex items-center justify-between">
      <div className="flex items-center gap-2">
        <span
          aria-hidden="true"
          className="h-2.5 w-2.5 rounded-[3px] bg-of-primary dark:bg-of-primary-dark"
        />
        <h1 className="text-base font-extrabold tracking-tight text-of-ink dark:text-of-ink-dark">
          OpenForge
        </h1>
      </div>
      {editionLabel !== null && (
        <span className="rounded-full border border-of-border dark:border-of-border-dark bg-of-inset dark:bg-of-inset-dark px-2 py-0.5 text-[10px] font-semibold text-of-muted dark:text-of-muted-dark">
          {editionLabel}
        </span>
      )}
    </header>
  );
}

import type { ReactNode } from 'react';
import SurfaceCard from './SurfaceCard';

interface AccordionCardProps {
  open: boolean;
  onToggle: () => void;
  title: string;
  subtitle?: string;
  headerRight?: ReactNode;
  children: ReactNode;
  className?: string;
}

/** Collapsible card with a theme-aware inset header strip and accessible toggle button. */
export default function AccordionCard({
  open,
  onToggle,
  title,
  subtitle,
  headerRight,
  children,
  className = '',
}: AccordionCardProps) {
  return (
    <SurfaceCard padding="none" className={`overflow-hidden ${className}`.trim()}>
      <div className="flex items-center justify-between gap-2 bg-of-inset px-4 py-3 dark:bg-of-inset-dark">
        <button
          type="button"
          aria-expanded={open}
          onClick={onToggle}
          className="flex min-w-0 flex-1 items-center justify-between gap-2 text-left text-of-ink transition-opacity hover:opacity-80 dark:text-of-ink-dark"
        >
          <span className="min-w-0">
            <span className="block truncate text-sm font-bold uppercase tracking-wider">
              {title}
            </span>
            {subtitle !== undefined && subtitle !== '' && (
              <span className="mt-0.5 block truncate text-xs font-normal normal-case tracking-normal text-of-muted dark:text-of-muted-dark">
                {subtitle}
              </span>
            )}
          </span>
          <svg
            aria-hidden="true"
            viewBox="0 0 20 20"
            fill="currentColor"
            className={`h-4 w-4 shrink-0 text-of-muted transition-transform dark:text-of-muted-dark ${open ? 'rotate-90' : ''}`}
          >
            <path
              fillRule="evenodd"
              d="M7.21 14.77a.75.75 0 01.02-1.06L11.168 10 7.23 6.29a.75.75 0 111.04-1.08l4.5 4.25a.75.75 0 010 1.08l-4.5 4.25a.75.75 0 01-1.06-.02z"
              clipRule="evenodd"
            />
          </svg>
        </button>
        {headerRight !== undefined && <div className="shrink-0">{headerRight}</div>}
      </div>
      {open && (
        <div className="border-t border-of-border p-4 dark:border-of-border-dark">{children}</div>
      )}
    </SurfaceCard>
  );
}

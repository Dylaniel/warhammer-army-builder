import React from 'react';

interface CrucibleNoticeBannerProps {
  notice: string | null;
  onDismiss: () => void;
}

/**
 * Persistent `role="status"` / `aria-live="polite"` region for removed-pick notices on [Crucible]
 * characters: stays mounted so screen readers reliably announce updates, and sticks below the unit
 * header so phone users scrolled to lower sections never miss it.
 */
export default function CrucibleNoticeBanner({ notice, onDismiss }: CrucibleNoticeBannerProps) {
  if (notice === null) {
    return <div role="status" aria-live="polite" aria-atomic="true" className="sr-only" />;
  }
  return (
    <div
      role="status"
      aria-live="polite"
      aria-atomic="true"
      className="sticky top-14 z-30 mx-4 mb-3 flex items-start justify-between gap-2 rounded-card border border-of-warning-border bg-of-warning-bg px-3 py-2 text-xs text-of-warning-ink shadow-card dark:border-of-warning-border-dark dark:bg-of-warning-bg-dark dark:text-of-warning-ink-dark dark:shadow-card-dark"
    >
      <span className="min-w-0 flex-1 break-words">{notice}</span>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Dismiss removed picks notice"
        className="shrink-0 rounded-control px-1.5 py-0.5 font-semibold hover:opacity-80"
      >
        Dismiss
      </button>
    </div>
  );
}

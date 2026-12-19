'use client';

interface DismissibleNoticeProps {
  message: string;
  onDismiss: () => void;
  /** An optional button under the message (the "Delete old copy" button after a lossy migration). */
  action?: { label: string; onClick: () => void };
}

export default function DismissibleNotice({ message, onDismiss, action }: DismissibleNoticeProps) {
  return (
    <div
      role="alert"
      className="mx-4 mt-2 flex items-start justify-between rounded-card border border-of-danger-border bg-of-danger-bg p-3 text-sm text-of-danger-ink dark:border-of-danger-border-dark dark:bg-of-danger-bg-dark dark:text-of-danger-ink-dark"
    >
      <div className="pr-2">
        <span>{message}</span>
        {action !== undefined && (
          <button
            type="button"
            onClick={action.onClick}
            className="mt-2 block rounded-control border border-of-danger-border bg-of-surface px-2.5 py-1 text-xs font-bold text-of-danger-ink hover:opacity-90 dark:border-of-danger-border-dark dark:bg-of-surface-dark dark:text-of-danger-ink-dark"
          >
            {action.label}
          </button>
        )}
      </div>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Dismiss message"
        className="px-1 font-bold leading-none hover:opacity-75"
      >
        ×
      </button>
    </div>
  );
}

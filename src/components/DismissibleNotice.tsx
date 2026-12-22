'use client';

interface DismissibleNoticeProps {
  message: string;
  onDismiss: () => void;
}

export default function DismissibleNotice({ message, onDismiss }: DismissibleNoticeProps) {
  return (
    <div
      role="alert"
      className="mx-4 mt-2 flex items-start justify-between rounded-card border border-of-danger-border bg-of-danger-bg p-3 text-sm text-of-danger-ink dark:border-of-danger-border-dark dark:bg-of-danger-bg-dark dark:text-of-danger-ink-dark"
    >
      <span className="pr-2">{message}</span>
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

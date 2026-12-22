'use client';

type NoticeTone = 'danger' | 'info';

interface DismissibleNoticeProps {
  message: string;
  onDismiss: () => void;
  /** `danger` (the default) is for problems; `info` only says what happened. */
  tone?: NoticeTone;
}

const TONES: Record<NoticeTone, { role: 'alert' | 'status'; className: string }> = {
  danger: {
    role: 'alert',
    className:
      'border-of-danger-border bg-of-danger-bg text-of-danger-ink dark:border-of-danger-border-dark dark:bg-of-danger-bg-dark dark:text-of-danger-ink-dark',
  },
  info: {
    role: 'status',
    className:
      'border-of-border-strong bg-of-inset text-of-ink dark:border-of-border-strong-dark dark:bg-of-inset-dark dark:text-of-ink-dark',
  },
};

export default function DismissibleNotice({
  message,
  onDismiss,
  tone = 'danger',
}: DismissibleNoticeProps) {
  const { role, className } = TONES[tone];
  return (
    <div
      role={role}
      className={`mx-4 mt-2 flex items-start justify-between rounded-card border p-3 text-sm ${className}`}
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

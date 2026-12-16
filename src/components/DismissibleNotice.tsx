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
      className="mx-4 mt-2 flex items-start justify-between rounded bg-red-700 p-2 text-sm text-white"
    >
      <div className="pr-2">
        <span>{message}</span>
        {action !== undefined && (
          <button
            onClick={action.onClick}
            className="mt-2 block rounded bg-white px-2 py-1 font-bold text-red-800 hover:bg-gray-200"
          >
            {action.label}
          </button>
        )}
      </div>
      <button
        onClick={onDismiss}
        aria-label="Dismiss message"
        className="font-bold hover:text-gray-200"
      >
        ×
      </button>
    </div>
  );
}

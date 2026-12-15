'use client';

interface DismissibleNoticeProps {
  message: string;
  onDismiss: () => void;
}

export default function DismissibleNotice({ message, onDismiss }: DismissibleNoticeProps) {
  return (
    <div
      role="alert"
      className="mx-4 mt-2 flex items-start justify-between rounded bg-red-700 p-2 text-sm text-white"
    >
      <span className="pr-2">{message}</span>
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

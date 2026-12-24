import React, { useId, useLayoutEffect, useRef } from 'react';
import ActionButton from './ActionButton';
import SurfaceCard from './SurfaceCard';

interface ConfirmDialogProps {
  heading: string;
  message: string;
  onConfirm: () => void;
  onCancel: () => void;
}

/** Clicks this soon after opening are the second half of a double tap on the button that asked. */
const IGNORE_CLICKS_MS = 500;

/**
 * The one delete question of the app: a modal `<dialog>` in the centre of the screen. Mount it only
 * while asking. Escape cancels; a tap on the dimmed background does nothing. No click reaches the
 * elements it is rendered in.
 */
export default function ConfirmDialog({
  heading,
  message,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  // On the clock of `event.timeStamp`.
  const openedAt = useRef(0);
  const headingId = useId();
  const messageId = useId();

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (dialog === null) return;
    openedAt.current = performance.now();
    dialog.showModal();
    dialog.querySelector<HTMLButtonElement>('[data-initial-focus]')?.focus();
    return () => dialog.close();
  }, []);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={headingId}
      aria-describedby={messageId}
      onClickCapture={(e) => {
        if (e.timeStamp - openedAt.current < IGNORE_CLICKS_MS) e.stopPropagation();
      }}
      onClick={(e) => e.stopPropagation()}
      onCancel={(e) => {
        e.preventDefault();
        onCancel();
      }}
      className="m-auto w-[calc(100%-2rem)] max-w-sm cursor-default overflow-visible bg-transparent p-0 text-center text-of-ink backdrop:bg-black/50 dark:text-of-ink-dark"
    >
      <SurfaceCard className="flex max-h-[calc(100dvh-3rem)] flex-col">
        <div className="min-h-0 overflow-y-auto break-words">
          <h2 id={headingId} className="mb-2 text-xl font-bold">
            {heading}
          </h2>
          <p id={messageId} className="text-sm text-of-muted dark:text-of-muted-dark">
            {message}
          </p>
        </div>
        <div className="mt-4 flex shrink-0 flex-col items-center gap-2">
          <ActionButton variant="danger" size="md" className="w-40" onClick={onConfirm}>
            DELETE
          </ActionButton>
          <ActionButton
            variant="secondary"
            size="lg"
            className="w-48"
            onClick={onCancel}
            data-initial-focus
          >
            CANCEL
          </ActionButton>
        </div>
      </SurfaceCard>
    </dialog>
  );
}

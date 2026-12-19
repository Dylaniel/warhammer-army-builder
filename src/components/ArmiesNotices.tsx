'use client';

import DismissibleNotice from './DismissibleNotice';
import { READ_ONLY_LIST_NOTICE } from '../utils/readOnlyList';

interface ArmiesNoticesProps {
  /** A save the browser refused (or a failed "Delete old copy"). */
  saveError: string | null;
  onDismissSaveError: () => void;
  /** The storage-nearly-full warning. */
  usageNotice: string | null;
  onDismissUsage: () => void;
  /** The load or migration notice; offers "Delete old copy" while the old copy is kept. */
  loadNotice: string | null;
  onDismissLoad: () => void;
  onDeleteOldCopy: (() => void) | null;
  /** The army view or edit closed because another tab changed the army. */
  viewNotice: string | null;
  onDismissView: () => void;
  /** The list is read-only (task 8.31): one line says why, and it stays while that is true. */
  readOnly: boolean;
}

/**
 * The notices about the saved armies. They concern the Armies tab, so `OpenForgeApp` shows them
 * only there; their state lives in `OpenForgeApp`, so a visit to another tab loses none of them.
 * Each stays until dismissed.
 */
export default function ArmiesNotices({
  saveError,
  onDismissSaveError,
  usageNotice,
  onDismissUsage,
  loadNotice,
  onDismissLoad,
  onDeleteOldCopy,
  viewNotice,
  onDismissView,
  readOnly,
}: ArmiesNoticesProps) {
  return (
    <>
      {readOnly && (
        <p
          role="status"
          className="mx-4 mt-4 rounded-card border border-of-warning-border bg-of-warning-bg p-3 text-sm text-of-warning-ink dark:border-of-warning-border-dark dark:bg-of-warning-bg-dark dark:text-of-warning-ink-dark"
        >
          {READ_ONLY_LIST_NOTICE}
        </p>
      )}
      {saveError !== null && (
        <DismissibleNotice message={saveError} onDismiss={onDismissSaveError} />
      )}
      {usageNotice !== null && (
        <DismissibleNotice message={usageNotice} onDismiss={onDismissUsage} />
      )}
      {loadNotice !== null && (
        <DismissibleNotice
          message={loadNotice}
          onDismiss={onDismissLoad}
          action={
            onDeleteOldCopy === null
              ? undefined
              : { label: 'Delete old copy', onClick: onDeleteOldCopy }
          }
        />
      )}
      {viewNotice !== null && <DismissibleNotice message={viewNotice} onDismiss={onDismissView} />}
    </>
  );
}

'use client';

import DismissibleNotice from './DismissibleNotice';
import { READ_ONLY_LIST_NOTICE } from '../utils/readOnlyList';

interface ArmiesNoticesProps {
  /** A save the browser refused. */
  saveError: string | null;
  onDismissSaveError: () => void;
  /** The storage-nearly-full warning. */
  usageNotice: string | null;
  onDismissUsage: () => void;
  /** What the load has to say: a backup made, a roster that failed, or a problem. */
  loadNotice: string | null;
  onDismissLoad: () => void;
  /** The army view or edit closed because another tab changed the army. */
  viewNotice: string | null;
  onDismissView: () => void;
  /** An import switched the edition toggle. */
  importNotice: string | null;
  onDismissImport: () => void;
  /** The list is read-only (task 8.31): one line says why, and it stays while that is true. */
  readOnly: boolean;
}

/**
 * The notices about the saved armies. They concern the Armies tab, so `OpenForgeApp` shows them
 * only there; their state lives in `OpenForgeApp`, so a visit to another tab loses none of them.
 * Each stays until dismissed; the import one also goes when a refused save undoes the list.
 */
export default function ArmiesNotices({
  saveError,
  onDismissSaveError,
  usageNotice,
  onDismissUsage,
  loadNotice,
  onDismissLoad,
  viewNotice,
  onDismissView,
  importNotice,
  onDismissImport,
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
      {loadNotice !== null && <DismissibleNotice message={loadNotice} onDismiss={onDismissLoad} />}
      {viewNotice !== null && <DismissibleNotice message={viewNotice} onDismiss={onDismissView} />}
      {importNotice !== null && (
        <DismissibleNotice message={importNotice} onDismiss={onDismissImport} tone="info" />
      )}
    </>
  );
}

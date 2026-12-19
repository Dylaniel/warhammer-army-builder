'use client';

import { useCallback, useEffect, useState } from 'react';
import { getBrowserStorage } from '../utils/browserStorage';
import { backupFileName, formatBackupSize } from '../utils/backupDisplay';
import { deleteBackup, listBackups, readBackup } from '../utils/storedArmies';
import type { BackupInfo } from '../utils/storedArmies';
import { READ_ONLY_REASON, listPermissions } from '../utils/readOnlyList';
import ActionButton from './ActionButton';
import SurfaceCard from './SurfaceCard';

/** Saves `text` as a `.json` file with a Blob and a temporary link (as `DownloadArmyButton` does). */
const saveTextFile = (name: string, text: string): void => {
  let url: string | null = null;
  let link: HTMLAnchorElement | null = null;
  try {
    url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    link = document.createElement('a');
    link.href = url;
    link.download = name;
    document.body.appendChild(link);
    link.click();
  } finally {
    if (link && link.parentNode) link.parentNode.removeChild(link);
    if (url) {
      const toRevoke = url;
      window.setTimeout(() => URL.revokeObjectURL(toRevoke), 1000);
    }
  }
};

/**
 * Profile tab: the backups made when stored armies could not be fully read, each with its date
 * and size, a Download button (the raw text as a .json file) and a Delete button with a confirm.
 * Backups are never pruned automatically (owner decision 2026-12-16). All reads and removals go
 * through `storedArmies.ts`.
 */
interface BackupsSectionProps {
  /** Changes when stored data may have changed (another tab replaced the armies): the list is read again. */
  refreshOn: unknown;
  /** The list is read-only (task 8.31): Download stays, Delete is off. */
  readOnly: boolean;
}

export default function BackupsSection({ refreshOn, readOnly }: BackupsSectionProps) {
  const { canDeleteStored } = listPermissions(readOnly);
  const [backups, setBackups] = useState<BackupInfo[]>([]);
  const [confirmKey, setConfirmKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(() => {
    const storage = getBrowserStorage(window);
    setBackups(storage === null ? [] : listBackups(storage));
  }, []);

  useEffect(refresh, [refresh, refreshOn]);

  const handleDownload = (backup: BackupInfo) => {
    const storage = getBrowserStorage(window);
    const text = storage === null ? null : readBackup(storage, backup.key);
    if (text === null) {
      setError('That backup could not be read, so it was not downloaded.');
      return;
    }
    try {
      saveTextFile(backupFileName(backup), text);
      setError(null);
    } catch {
      setError('Download failed. Try again.');
    }
  };

  const handleDelete = (key: string) => {
    if (!canDeleteStored) return;
    const storage = getBrowserStorage(window);
    setError(storage === null ? 'Storage is not available.' : deleteBackup(storage, key));
    setConfirmKey(null);
    refresh();
  };

  const mutedCls = 'text-sm text-of-muted dark:text-of-muted-dark';
  const errCls = 'text-sm text-of-danger-ink dark:text-of-danger-ink-dark';

  return (
    <SurfaceCard className="mb-6">
      <h3 className="text-lg font-semibold mb-3 text-of-ink dark:text-of-ink-dark">Backups</h3>
      <p className={`${mutedCls} mb-3`}>
        Copies of saved armies OpenForge could not fully read are kept here. They are never deleted
        automatically.
      </p>
      {error !== null && (
        <p role="alert" className={`${errCls} mb-3`}>
          {error}
        </p>
      )}
      {backups.length === 0 ? (
        <p className={mutedCls}>No backups.</p>
      ) : (
        <ul className="space-y-3">
          {backups.map((b) => (
            <li
              key={b.key}
              className="rounded-control border border-of-border bg-of-inset p-3 text-sm text-of-muted dark:border-of-border-dark dark:bg-of-inset-dark dark:text-of-muted-dark"
            >
              <div className="font-semibold text-of-ink dark:text-of-ink-dark">
                {b.savedAt === null ? 'Unknown date' : new Date(b.savedAt).toLocaleString()}
              </div>
              <div className="mb-2">{formatBackupSize(b.size)}</div>
              {confirmKey === b.key && canDeleteStored ? (
                <div className="rounded-control border border-of-danger-border bg-of-danger-bg p-3 dark:border-of-danger-border-dark dark:bg-of-danger-bg-dark">
                  <p className={`mb-2 ${errCls}`}>Delete this backup? This cannot be undone.</p>
                  <div className="flex gap-2">
                    <ActionButton size="sm" variant="danger" onClick={() => handleDelete(b.key)}>
                      Yes, delete backup
                    </ActionButton>
                    <ActionButton size="sm" variant="secondary" onClick={() => setConfirmKey(null)}>
                      Cancel
                    </ActionButton>
                  </div>
                </div>
              ) : (
                <div className="flex gap-2">
                  <ActionButton size="sm" variant="secondary" onClick={() => handleDownload(b)}>
                    Download
                  </ActionButton>
                  <ActionButton
                    size="sm"
                    variant="danger"
                    onClick={() => setConfirmKey(b.key)}
                    disabled={!canDeleteStored}
                    title={canDeleteStored ? undefined : READ_ONLY_REASON}
                  >
                    Delete
                  </ActionButton>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </SurfaceCard>
  );
}

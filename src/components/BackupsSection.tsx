'use client';

import { useCallback, useEffect, useState } from 'react';
import { getBrowserStorage } from '../utils/browserStorage';
import { backupFileName, formatBackupSize } from '../utils/backupDisplay';
import { deleteBackup, listBackups, readBackup } from '../utils/storedArmies';
import type { BackupInfo } from '../utils/storedArmies';
import { READ_ONLY_REASON, listPermissions } from '../utils/readOnlyList';

const buttonClass =
  'px-3 py-1 rounded text-xs font-bold text-white transition-colors disabled:opacity-60';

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

  useEffect(() => {
    refresh();
  }, [refresh, refreshOn]);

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

  return (
    <div className="mb-6 p-4 rounded-lg bg-gray-100 dark:bg-gray-800 border border-gray-200 dark:border-gray-700">
      <h3 className="text-lg font-semibold mb-3 dark:text-white text-gray-900">Backups</h3>
      <p className="text-sm dark:text-gray-300 text-gray-700 mb-3">
        Copies of saved armies OpenForge could not fully read are kept here. They are never deleted
        automatically.
      </p>
      {error !== null && (
        <p role="alert" className="text-sm text-red-700 dark:text-red-300 mb-3">
          {error}
        </p>
      )}
      {backups.length === 0 ? (
        <p className="text-sm dark:text-gray-300 text-gray-700">No backups.</p>
      ) : (
        <ul className="space-y-3">
          {backups.map((backup) => (
            <li key={backup.key} className="text-sm dark:text-gray-300 text-gray-700">
              <div className="font-semibold dark:text-white text-gray-900">
                {backup.savedAt === null
                  ? 'Unknown date'
                  : new Date(backup.savedAt).toLocaleString()}
              </div>
              <div className="mb-2">{formatBackupSize(backup.size)}</div>
              {confirmKey === backup.key && canDeleteStored ? (
                <div className="p-3 bg-red-100 dark:bg-red-900/30 border border-red-300 dark:border-red-800 rounded-md">
                  <p className="text-sm text-red-800 dark:text-red-200 mb-2">
                    Delete this backup? This cannot be undone.
                  </p>
                  <div className="flex space-x-2">
                    <button
                      onClick={() => handleDelete(backup.key)}
                      className={`${buttonClass} bg-red-600 hover:bg-red-700`}
                    >
                      Yes, delete backup
                    </button>
                    <button
                      onClick={() => setConfirmKey(null)}
                      className={`${buttonClass} bg-gray-600 hover:bg-gray-700`}
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex space-x-2">
                  <button
                    onClick={() => handleDownload(backup)}
                    className={`${buttonClass} bg-purple-600 hover:bg-purple-700`}
                  >
                    Download
                  </button>
                  <button
                    onClick={() => setConfirmKey(backup.key)}
                    disabled={!canDeleteStored}
                    title={canDeleteStored ? undefined : READ_ONLY_REASON}
                    className={`${buttonClass} bg-red-600 hover:bg-red-700`}
                  >
                    Delete
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

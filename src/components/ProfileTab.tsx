import { useCallback, useEffect, useState } from 'react';
import { useTheme } from './ThemeContext';
import BackupsSection from './BackupsSection';
import { Army } from '../types/army';
import { getBrowserStorage } from '../utils/browserStorage';
import { deleteLegacyArmies, retainedLegacyCopySize } from '../utils/storedArmies';
import ExportAllArmiesControl from './ExportAllArmiesControl';
import ImportAllArmiesPanel from './ImportAllArmiesPanel';
import {
  READ_ONLY_REASON,
  clearAllDisabledReason,
  listPermissions,
  profileLockNotice,
} from '../utils/readOnlyList';

interface ProfileTabProps {
  armies: Army[];
  /**
   * Empties the list. `OpenForgeApp` then removes a retained old-format copy only once the empty
   * list is really saved (task 8.32), so a refused save loses nothing.
   */
  onClearAll: () => void;
  /** Changes when the app removed the old copy after a save, so this tab reads storage again. */
  oldCopyRemovals: number;
  /** The list is read-only (task 8.31): nothing that deletes stored data may run. */
  readOnly: boolean;
  /** Saving is blocked (read-only, storage unavailable, newer-version or unreadable data). */
  saveBlocked: boolean;
  /** Error deleting the retained old copy after Clear All Armies saved. */
  oldCopyError: string | null;
  /** Clears `oldCopyError` when a manual "Delete old copy" succeeds. */
  onClearOldCopyError: () => void;
  /** Appends armies imported from an all-armies JSON file. */
  onImportArmies: (imported: Army[]) => void;
  /** Save failure from `OpenForgeApp`, shown when an import is reverted. */
  saveError: string | null;
}

export default function ProfileTab(props: ProfileTabProps) {
  const { armies, readOnly, saveBlocked } = props;
  const { canDeleteStored, canClearAll } = listPermissions(readOnly, saveBlocked);
  const lockNotice = profileLockNotice(readOnly, saveBlocked);
  const { theme, toggleTheme } = useTheme();
  const [showConfirm, setShowConfirm] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  // Size of an old-format copy kept next to the saved armies, or null. A fact read from storage
  // (not from the migration's load result), so it is still shown after that notice is gone.
  const [oldCopySize, setOldCopySize] = useState<number | null>(null);

  const refreshOldCopy = useCallback(() => {
    const storage = getBrowserStorage(window);
    setOldCopySize(storage === null ? null : retainedLegacyCopySize(storage));
  }, []);

  // On mount, and whenever the list changes (another tab's change, or a clear) or the app removed
  // the old copy after saving a clear.
  useEffect(refreshOldCopy, [armies, props.oldCopyRemovals, refreshOldCopy]);

  const handleDeleteOldCopy = () => {
    if (!canDeleteStored) return;
    const storage = getBrowserStorage(window);
    const failure = storage === null ? null : deleteLegacyArmies(storage);
    setDeleteError(failure);
    if (failure === null) props.onClearOldCopyError();
    refreshOldCopy();
  };

  // "Delete all" also removes a retained old-format copy (`armies`), or it would outlive the
  // request (task 6.19d), but not from here: the app removes it after the empty list is saved.
  const handleClearArmies = () => {
    if (!canClearAll) return;
    setDeleteError(null);
    props.onClearAll();
    setShowConfirm(false);
  };

  // An old copy still counts as something to clear, even with no armies.
  const nothingToClear = !canClearAll || (armies.length === 0 && oldCopySize === null);
  const grayBtn =
    'px-4 py-2 bg-gray-300 hover:bg-gray-400 dark:bg-gray-700 dark:hover:bg-gray-600 text-gray-900 dark:text-white text-sm font-bold rounded';
  const modeCls = (on: boolean, light: boolean) =>
    `font-semibold transition-colors ${on ? (light ? 'text-gray-900' : 'text-gray-100') : 'text-gray-400'}`;

  return (
    <section className="mx-4 mt-4 mb-20">
      <h2 className="text-2xl font-bold uppercase mb-4 dark:text-white text-gray-900">Profile</h2>

      {/* The disabled buttons below explain themselves only by `title`, which touch screens don't show. */}
      {lockNotice !== null && (
        <p
          role="status"
          className="mb-4 p-3 rounded-lg text-sm bg-yellow-100 text-yellow-900 border border-yellow-300 dark:bg-yellow-900/30 dark:text-yellow-100 dark:border-yellow-700"
        >
          {lockNotice}
        </p>
      )}

      {/* Settings section */}
      <div className="mb-6 p-4 rounded-lg bg-gray-100 dark:bg-gray-800 border border-gray-200 dark:border-gray-700">
        <h3 className="text-lg font-semibold mb-4 dark:text-white text-gray-900">App Settings</h3>
        <div className="flex items-center space-x-4">
          <span className={modeCls(theme === 'dark', false)}>DARK</span>
          <button
            onClick={toggleTheme}
            aria-label="Toggle light/dark mode"
            className="relative w-20 h-10 rounded-full bg-gray-200 dark:bg-gray-700 flex items-center transition-colors focus:outline-none border border-gray-400 dark:border-gray-600"
          >
            {/* Circle */}
            <span
              className={`absolute top-1 left-1 w-8 h-8 rounded-full bg-gray-700 dark:bg-gray-200 shadow-md transition-all duration-300 ${theme === 'light' ? 'translate-x-10 bg-gray-700' : 'translate-x-0 bg-gray-200 dark:bg-gray-200'}`}
              style={{ transform: theme === 'light' ? 'translateX(40px)' : 'translateX(0)' }}
            />
          </button>
          <span className={modeCls(theme === 'light', true)}>LIGHT</span>
        </div>
      </div>

      {/* Data Management section */}
      <div className="mb-6 p-4 rounded-lg bg-gray-100 dark:bg-gray-800 border border-gray-200 dark:border-gray-700">
        <h3 className="text-lg font-semibold mb-3 dark:text-white text-gray-900">
          Data Management
        </h3>
        <p className="dark:text-gray-300 text-gray-700 mb-4">
          You currently have <strong>{armies.length}</strong>{' '}
          {armies.length === 1 ? 'army' : 'armies'} saved.
        </p>
        <ExportAllArmiesControl armies={armies} />
        <ImportAllArmiesPanel
          armyCount={armies.length}
          onImported={props.onImportArmies}
          readOnly={readOnly}
          saveBlocked={saveBlocked}
          saveError={props.saveError}
        />

        {oldCopySize !== null && (
          <div className="mb-4 text-sm dark:text-gray-300 text-gray-700">
            <p className="mb-2">
              An old-format copy of your armies is kept as a backup (about {oldCopySize}{' '}
              characters).
            </p>
            <button
              onClick={handleDeleteOldCopy}
              disabled={!canDeleteStored}
              title={canDeleteStored ? undefined : READ_ONLY_REASON}
              className={`${grayBtn} disabled:opacity-50 disabled:cursor-not-allowed`}
            >
              Delete old copy
            </button>
          </div>
        )}

        {showConfirm && canClearAll ? (
          <div className="p-3 bg-red-100 dark:bg-red-900/30 border border-red-300 dark:border-red-800 rounded-md">
            <p className="text-sm text-red-800 dark:text-red-200 mb-3">
              Are you sure you want to delete all armies? This action cannot be undone.
            </p>
            <div className="flex space-x-3">
              <button
                onClick={handleClearArmies}
                className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white text-sm font-bold rounded"
              >
                Yes, Delete All
              </button>
              <button onClick={() => setShowConfirm(false)} className={grayBtn}>
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <>
            {(deleteError ?? props.oldCopyError) !== null && (
              <p role="alert" className="text-sm text-red-700 dark:text-red-300 mb-3">
                {deleteError ?? props.oldCopyError}
              </p>
            )}
            <button
              onClick={() => setShowConfirm(true)}
              disabled={nothingToClear}
              title={clearAllDisabledReason(readOnly, saveBlocked)}
              className={`px-4 py-2 rounded text-sm font-bold ${nothingToClear ? 'bg-gray-300 text-gray-500 dark:bg-gray-700 dark:text-gray-500 cursor-not-allowed' : 'bg-red-600 hover:bg-red-700 text-white'}`}
            >
              Clear All Armies
            </button>
          </>
        )}
      </div>

      <BackupsSection refreshOn={armies} readOnly={readOnly} />
    </section>
  );
}

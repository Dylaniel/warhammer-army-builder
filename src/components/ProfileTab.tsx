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
import ActionButton from './ActionButton';
import SurfaceCard from './SurfaceCard';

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
  const modeCls = (on: boolean) =>
    `text-sm font-semibold transition-colors ${on ? 'text-of-ink dark:text-of-ink-dark' : 'text-of-subtle dark:text-of-subtle-dark'}`;
  const inkCls = 'text-of-ink dark:text-of-ink-dark';
  const dangerTextCls = 'text-sm text-of-danger-ink dark:text-of-danger-ink-dark';

  return (
    <section className="mx-4 mt-4 mb-20">
      <h2 className={`text-2xl font-bold uppercase mb-4 ${inkCls}`}>Profile</h2>

      {/* The disabled buttons below explain themselves only by `title`, which touch screens don't show. */}
      {lockNotice !== null && (
        <p
          role="status"
          className="mb-4 rounded-card border border-of-warning-border bg-of-warning-bg p-3 text-sm text-of-warning-ink dark:border-of-warning-border-dark dark:bg-of-warning-bg-dark dark:text-of-warning-ink-dark"
        >
          {lockNotice}
        </p>
      )}

      {/* Settings section */}
      <SurfaceCard className="mb-6">
        <h3 className={`text-lg font-semibold mb-4 ${inkCls}`}>App Settings</h3>
        <div className="flex items-center space-x-4">
          <span className={modeCls(theme === 'dark')}>DARK</span>
          <button
            onClick={toggleTheme}
            aria-label="Toggle light/dark mode"
            className="relative flex h-8 w-14 items-center rounded-full border border-of-border bg-of-inset px-[3px] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-of-primary dark:border-of-border-dark dark:bg-of-inset-dark dark:focus-visible:ring-of-primary-dark"
          >
            {/* Circle */}
            <span
              className={`h-6 w-6 rounded-full bg-of-primary transition-transform dark:bg-of-primary-dark ${theme === 'light' ? 'translate-x-6' : 'translate-x-0'}`}
            />
          </button>
          <span className={modeCls(theme === 'light')}>LIGHT</span>
        </div>
      </SurfaceCard>

      {/* Data Management section */}
      <SurfaceCard className="mb-6">
        <h3 className={`text-lg font-semibold mb-3 ${inkCls}`}>Data Management</h3>
        <p className="text-of-muted dark:text-of-muted-dark mb-4">
          You currently have <strong className={inkCls}>{armies.length}</strong>{' '}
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
          <div className="mb-4 text-sm text-of-muted dark:text-of-muted-dark">
            <p className="mb-2">
              An old-format copy of your armies is kept as a backup (about {oldCopySize}{' '}
              characters).
            </p>
            <ActionButton
              variant="secondary"
              onClick={handleDeleteOldCopy}
              disabled={!canDeleteStored}
              title={canDeleteStored ? undefined : READ_ONLY_REASON}
            >
              Delete old copy
            </ActionButton>
          </div>
        )}

        {showConfirm && canClearAll ? (
          <div className="rounded-control border border-of-danger-border bg-of-danger-bg p-3 dark:border-of-danger-border-dark dark:bg-of-danger-bg-dark">
            <p className="mb-3 text-sm text-of-danger-ink dark:text-of-danger-ink-dark">
              Are you sure you want to delete all armies? This action cannot be undone.
            </p>
            <div className="flex gap-3">
              <ActionButton variant="danger" onClick={handleClearArmies}>
                Yes, Delete All
              </ActionButton>
              <ActionButton variant="secondary" onClick={() => setShowConfirm(false)}>
                Cancel
              </ActionButton>
            </div>
          </div>
        ) : (
          <>
            {(deleteError ?? props.oldCopyError) !== null && (
              <p role="alert" className={`mb-3 ${dangerTextCls}`}>
                {deleteError ?? props.oldCopyError}
              </p>
            )}
            <ActionButton
              variant="danger"
              onClick={() => setShowConfirm(true)}
              disabled={nothingToClear}
              title={clearAllDisabledReason(readOnly, saveBlocked)}
            >
              Clear All Armies
            </ActionButton>
          </>
        )}
      </SurfaceCard>

      <BackupsSection refreshOn={armies} readOnly={readOnly} />
    </section>
  );
}

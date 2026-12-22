import { useState } from 'react';
import { useTheme } from './ThemeContext';
import BackupsSection from './BackupsSection';
import { Army } from '../types/army';
import ExportAllArmiesControl from './ExportAllArmiesControl';
import ImportAllArmiesPanel from './ImportAllArmiesPanel';
import { clearAllDisabledReason, listPermissions, profileLockNotice } from '../utils/readOnlyList';
import ActionButton from './ActionButton';
import SurfaceCard from './SurfaceCard';

interface ProfileTabProps {
  armies: Army[];
  /** Empties the list. */
  onClearAll: () => void;
  /** The list is read-only (task 8.31): nothing that deletes stored data may run. */
  readOnly: boolean;
  /** Saving is blocked (read-only, storage unavailable, newer-version or unreadable data). */
  saveBlocked: boolean;
  /** Appends armies imported from an all-armies JSON file. */
  onImportArmies: (imported: Army[]) => void;
  /** Save failure from `OpenForgeApp`, shown when an import is reverted. */
  saveError: string | null;
}

export default function ProfileTab(props: ProfileTabProps) {
  const { armies, readOnly, saveBlocked } = props;
  const { canClearAll } = listPermissions(readOnly, saveBlocked);
  const lockNotice = profileLockNotice(readOnly, saveBlocked);
  const { theme, toggleTheme } = useTheme();
  const [showConfirm, setShowConfirm] = useState(false);

  const handleClearArmies = () => {
    if (!canClearAll) return;
    props.onClearAll();
    setShowConfirm(false);
  };

  const nothingToClear = !canClearAll || armies.length === 0;
  const modeCls = (on: boolean) =>
    `text-sm font-semibold transition-colors ${on ? 'text-of-ink dark:text-of-ink-dark' : 'text-of-subtle dark:text-of-subtle-dark'}`;
  const inkCls = 'text-of-ink dark:text-of-ink-dark';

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
          <ActionButton
            variant="danger"
            onClick={() => setShowConfirm(true)}
            disabled={nothingToClear}
            title={clearAllDisabledReason(readOnly, saveBlocked)}
          >
            Clear All Armies
          </ActionButton>
        )}
      </SurfaceCard>

      <BackupsSection refreshOn={armies} readOnly={readOnly} />
    </section>
  );
}

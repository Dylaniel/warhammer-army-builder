'use client';

import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import Header from './Header';
import ReferenceTab from './ReferenceTab';
import OpenForgeTab from './OpenForgeTab';
import ProfileTab from './ProfileTab';
import BottomNavigation from './BottomNavigation';
import { Army } from '../types/army';
import ArmiesNotices from './ArmiesNotices';
import {
  LoadOutcome,
  blockedOutcome,
  deleteLegacyArmies,
  finishRefusedMigration,
  loadArmiesFromStorage,
  shouldReloadForStorageEvent,
} from '../utils/storedArmies';
import {
  SaveTracker,
  runSave,
  settleAfterSave,
  settleOldCopyRequest,
  trackerAfterLoad,
} from '../utils/saveOutcome';
import { guardArmiesSetter } from '../utils/readOnlyList';
import { withNewArmyId } from '../utils/armyId';
import { appendImportedArmies } from '../utils/armyLimits';
import { createLatestRequest, createPendingTracker } from '../utils/latestRequest';
import { STORAGE_UNAVAILABLE_NOTICE, getBrowserStorage } from '../utils/browserStorage';

type TabType = 'reference' | 'openForge' | 'profile';

export default function OpenForgeApp() {
  const [activeTab, setActiveTab] = useState<TabType>('openForge');
  const [armies, setArmies] = useState<Army[]>([]);
  // Becomes true only after the initial load has been applied. The save effect
  // is gated on it so the initial `[]` never overwrites stored data (including
  // under StrictMode's double-invoked mount effects). It must be state, not a
  // ref: a ref set in the load effect would already be true when the save
  // effect runs in the same commit.
  const [isLoaded, setIsLoaded] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [usageNotice, setUsageNotice] = useState<string | null>(null);
  const dismissedUsage = useRef<string | null>(null);
  // What storage holds as far as this tab knows, used to undo a save the browser refuses.
  const tracker = useRef<SaveTracker>(trackerAfterLoad([]));
  const [loadNotice, setLoadNotice] = useState<string | null>(null);
  // Why the army view or edit closed (another tab changed the army). Kept here, not in the tab,
  // so it is still there after a visit to another tab.
  const [viewNotice, setViewNotice] = useState<string | null>(null);
  // True while a lossy migration's notice offers "Delete old copy" (the old `armies` key kept).
  const [oldCopyKept, setOldCopyKept] = useState(false);
  const [saveBlocked, setSaveBlocked] = useState(false);
  // True while the list is shown but read-only (the backup a lossy load needed could not be
  // made, task 8.31). State for the screens; the ref is what `setArmiesGuarded` reads at call time.
  const [readOnly, setReadOnly] = useState(false);
  const readOnlyRef = useRef(false);
  const [replaceToken, setReplaceToken] = useState(0);
  // Only the newest load may apply its result: loads are async, so a slow older one can finish late.
  const latestLoad = useRef(createLatestRequest()).current;
  // True while a reload started by another tab's change is in flight. The save effect waits, so
  // an edit made here cannot be written over what the other tab just saved, only to be replaced
  // on screen when the reload applies. State (the effect must re-run when it clears); the tracker
  // keeps it true while any reload is pending, so a superseded one cannot clear it early or leave it stuck.
  const [reloading, setReloading] = useState(false);
  const pendingReloads = useRef(createPendingTracker()).current;
  // The first load, shared when StrictMode runs the mount effect twice (one migration, one notice).
  const firstLoad = useRef<Promise<LoadOutcome> | null>(null);
  // Text of the old `armies` copy still to remove once a later save has written `armies-v2`.
  const pendingOldCopy = useRef<string | null>(null);
  // Set by "Clear All Armies": the retained old `armies` copy goes only once the cleared list is
  // really saved (the save effect), never ahead of it (task 8.32). Any load drops the request.
  const clearOldCopyAfterSave = useRef(false);
  // Counts removals of the old copy made by the save effect, so Profile re-reads storage after it.
  const [oldCopyRemovals, setOldCopyRemovals] = useState(0);
  // Error deleting the retained old copy after Clear All saved; shown on Profile.
  const [oldCopyError, setOldCopyError] = useState<string | null>(null);

  // Stable (only refs and state setters inside), so the effects below can list it as their
  // one dependency and still run once. Applies a load and, only then, marks armies as loaded.
  const applyLoaded = useCallback((outcome: LoadOutcome) => {
    tracker.current = trackerAfterLoad(outcome.armies, outcome.saveError !== null);
    pendingOldCopy.current = outcome.pendingOldCopyRemoval;
    clearOldCopyAfterSave.current = false;
    setOldCopyError(null);
    setArmies(outcome.armies);
    setLoadNotice(outcome.notice);
    setOldCopyKept(outcome.oldCopyKept);
    setSaveBlocked(outcome.saveBlocked);
    readOnlyRef.current = outcome.readOnly;
    setReadOnly(outcome.readOnly);
    // A load never clears a save warning (6.20: only a later save or a dismiss does).
    if (outcome.saveError !== null) setSaveError(outcome.saveError);
    setIsLoaded(true);
  }, []);

  // Load armies from localStorage on mount, through the safe-load path (async: it loads the
  // factions' data). `isLoaded` becomes true only when the result is applied, so the save effect
  // never runs on the initial `[]`. If the browser blocks storage (reading it throws), work in
  // memory and never save.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const storage = getBrowserStorage(window);
    if (storage === null) {
      applyLoaded(blockedOutcome(STORAGE_UNAVAILABLE_NOTICE));
      return;
    }
    const request = latestLoad.next();
    firstLoad.current ??= loadArmiesFromStorage(storage).finally(() => {
      firstLoad.current = null;
    });
    void firstLoad.current.then((outcome) => {
      if (latestLoad.isLatest(request)) applyLoaded(outcome);
    });
    return () => latestLoad.cancel();
  }, [applyLoaded, latestLoad]);

  // Another tab changed the stored list (`armies-v2`; the legacy `armies` only while no v2
  // exists). Ignore the event payload and re-read CURRENT storage through the safe-load path,
  // asynchronously; the request counter makes sure a slower, older load never applies after a
  // newer one. Loop-free: `storage` events never fire in the writing tab, and the save below
  // writes nothing when its JSON already equals storage. Loading normalises at most once (the
  // result is stable under a second load), so at worst one extra write/reload settles it.
  useEffect(() => {
    const storage = getBrowserStorage(window);
    if (storage === null) return;
    const onStorage = (event: StorageEvent) => {
      if (event.storageArea !== storage) return;
      if (!shouldReloadForStorageEvent(storage, event.key)) return;
      const request = latestLoad.next();
      pendingReloads.begin();
      setReloading(true);
      // One settle path for applied, dropped and failed loads. The state updates share a tick,
      // so the save effect sees the new armies and the cleared flag together.
      const settle = (outcome: LoadOutcome | null) => {
        pendingReloads.end();
        if (outcome !== null && latestLoad.isLatest(request)) {
          applyLoaded(outcome);
          setReplaceToken((n) => n + 1);
        }
        setReloading(pendingReloads.isPending());
      };
      void loadArmiesFromStorage(storage).then(settle, () => settle(null));
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [applyLoaded, latestLoad, pendingReloads]);

  // Save armies whenever they change (`runSave` decides the outcome). If the browser refuses
  // the write (storage full or blocked), the change is undone so the screen matches what is
  // saved, and the user is warned. Never saves while unreadable stored data could not be
  // backed up, or while another tab's change is being reloaded (it runs again once that clears).
  // The effect re-runs after a revert and then writes nothing (see `runSave`).
  useEffect(() => {
    if (!isLoaded || saveBlocked || reloading || typeof window === 'undefined') return;
    const storage = getBrowserStorage(window);
    if (storage === null) return;
    const step = runSave(storage, armies, tracker.current);
    tracker.current = step.tracker;
    const oldCopy = settleOldCopyRequest(step, clearOldCopyAfterSave.current);
    clearOldCopyAfterSave.current = oldCopy.requested;
    let oldCopyFailure: string | null = null;
    if (oldCopy.removeOldCopy) {
      // The cleared list is saved: the old copy goes with it.
      oldCopyFailure = deleteLegacyArmies(storage);
      setOldCopyRemovals((n) => n + 1);
    }
    const after = settleAfterSave(step, {
      attempted: oldCopy.removeOldCopy,
      failure: oldCopyFailure,
    });
    if (after.saveError !== undefined) setSaveError(after.saveError);
    if (after.oldCopyError !== undefined) setOldCopyError(after.oldCopyError);
    if (after.revertArmies !== null) setArmies(after.revertArmies);
    if (after.finishMigration && pendingOldCopy.current !== null) {
      // A migration that lost nothing but could not write `armies-v2` finishes now it is written.
      finishRefusedMigration(storage, pendingOldCopy.current);
      pendingOldCopy.current = null;
    }
    if (after.usageNotice !== undefined) {
      if (after.usageNotice === null) dismissedUsage.current = null;
      setUsageNotice(after.usageNotice === dismissedUsage.current ? null : after.usageNotice);
    }
  }, [armies, isLoaded, saveBlocked, reloading]);

  // What the screens get instead of `setArmies`: while read-only every change is dropped.
  // (The load and the save effect's revert use the raw `setArmies`.)
  const setArmiesGuarded = useMemo(
    () => guardArmiesSetter(setArmies, () => readOnlyRef.current),
    []
  );

  // "Clear All Armies": empty the list; the save effect then removes the old copy, if the save worked.
  const handleClearAll = () => {
    if (readOnlyRef.current || saveBlocked) return;
    setOldCopyError(null);
    clearOldCopyAfterSave.current = true;
    setArmiesGuarded([]);
  };

  const handleImportArmies = (imported: Army[]) => {
    setArmiesGuarded((prev) => appendImportedArmies(prev, imported.map(withNewArmyId)));
  };

  const handleDeleteOldCopy = () => {
    if (readOnlyRef.current) return;
    const storage = typeof window === 'undefined' ? null : getBrowserStorage(window);
    const failure = storage === null ? STORAGE_UNAVAILABLE_NOTICE : deleteLegacyArmies(storage);
    if (failure !== null) {
      setSaveError(failure);
      return;
    }
    setOldCopyError(null);
    setOldCopyKept(false);
    setLoadNotice(null);
  };

  // The notices about the saved armies belong to this tab alone (owner decision 2026-12-16).
  const armiesTab = (
    <>
      <ArmiesNotices
        saveError={saveError}
        onDismissSaveError={() => setSaveError(null)}
        usageNotice={usageNotice}
        onDismissUsage={() => {
          dismissedUsage.current = usageNotice;
          setUsageNotice(null);
        }}
        loadNotice={loadNotice}
        onDismissLoad={() => setLoadNotice(null)}
        onDeleteOldCopy={oldCopyKept && !readOnly ? handleDeleteOldCopy : null}
        readOnly={readOnly}
        viewNotice={viewNotice}
        onDismissView={() => setViewNotice(null)}
      />
      <OpenForgeTab
        armies={armies}
        setArmies={setArmiesGuarded}
        readOnly={readOnly}
        replaceToken={replaceToken}
        onNotice={setViewNotice}
      />
    </>
  );

  const renderActiveTab = () => {
    // Components only ever see hydrated armies, so they wait for the load.
    if (!isLoaded && activeTab !== 'reference') {
      return (
        <p role="status" className="mx-4 mt-4">
          Loading armies…
        </p>
      );
    }
    switch (activeTab) {
      case 'reference':
        return <ReferenceTab />;
      case 'openForge':
        return armiesTab;
      case 'profile':
        return (
          <ProfileTab
            armies={armies}
            onClearAll={handleClearAll}
            readOnly={readOnly}
            saveBlocked={saveBlocked}
            oldCopyRemovals={oldCopyRemovals}
            oldCopyError={oldCopyError}
            onClearOldCopyError={() => setOldCopyError(null)}
            onImportArmies={handleImportArmies}
            saveError={saveError}
          />
        );
      default:
        return armiesTab;
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-[#f5f5dc]">
      {' '}
      {/* Always beige */}
      <div
        className={
          'font-sans w-[390px] h-[844px] shadow-lg grid overflow-hidden bg-gray-200 text-gray-900 dark:bg-gray-900 dark:text-white'
        }
        style={{
          borderRadius: '1.5rem',
          boxShadow: '0 0 0 1px #222',
          display: 'grid',
          gridTemplateRows: '20px 40px 1fr 64px',
          gridTemplateAreas: `
            "banner"
            "header"
            "content"
            "navigation"
          `,
        }}
      >
        {/* Spacer Banner - Row 1: Fixed height */}
        <div
          className="bg-yellow-500 text-gray-900 flex items-center justify-center"
          style={{ gridArea: 'banner' }}
        ></div>

        {/* App Bar - Row 2: Fixed height */}
        <div style={{ gridArea: 'header', height: '40px' }}>
          <Header />
        </div>

        {/* Main Content Area - Row 3: Fixed height, scrollable */}
        <div style={{ gridArea: 'content', position: 'relative', minHeight: 0, zIndex: 1 }}>
          <main className="no-scrollbar overflow-y-auto absolute inset-0 h-full w-full z-[1]">
            {renderActiveTab()}
          </main>
        </div>

        {/* Bottom Navigation - Row 4: Fixed height, anchored to bottom */}
        <div style={{ gridArea: 'navigation', height: '64px', zIndex: 2 }}>
          <BottomNavigation activeTab={activeTab} onTabChange={setActiveTab} />
        </div>
      </div>
    </div>
  );
}

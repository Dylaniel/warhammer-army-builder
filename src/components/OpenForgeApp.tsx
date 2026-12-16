'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import Header from './Header';
import ReferenceTab from './ReferenceTab';
import OpenForgeTab from './OpenForgeTab';
import ProfileTab from './ProfileTab';
import BottomNavigation from './BottomNavigation';
import { Army } from '../types/army';
import DismissibleNotice from './DismissibleNotice';
import { ARMIES_KEY, LoadOutcome, loadArmiesFromStorage } from '../utils/storedArmies';
import { SaveTracker, runSave, trackerAfterLoad } from '../utils/saveOutcome';
import { STORAGE_UNAVAILABLE_NOTICE, getBrowserStorage } from '../utils/browserStorage';
import { useTheme } from './ThemeContext';

type TabType = 'reference' | 'openForge' | 'profile';

export default function OpenForgeApp() {
  const { theme } = useTheme();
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
  const [saveBlocked, setSaveBlocked] = useState(false);
  const [replaceToken, setReplaceToken] = useState(0);

  // Stable (only a ref and state setters inside), so the effects below can list it as their
  // one dependency and still run once.
  const applyLoaded = useCallback((outcome: LoadOutcome) => {
    tracker.current = trackerAfterLoad(outcome.armies);
    setArmies(outcome.armies);
    setLoadNotice(outcome.notice);
    setSaveBlocked(outcome.saveBlocked);
  }, []);

  // Load armies from localStorage on mount, through the safe-load path. If the browser blocks
  // storage (reading it throws), treat it as unreadable: work in memory and never save.
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const storage = getBrowserStorage(window);
      applyLoaded(
        storage === null
          ? { armies: [], notice: STORAGE_UNAVAILABLE_NOTICE, saveBlocked: true }
          : loadArmiesFromStorage(storage)
      );
    }
    setIsLoaded(true);
  }, [applyLoaded]);

  // Another tab changed the stored list. Ignore the event payload and re-read CURRENT
  // storage through the safe-load path, so state always matches what storage holds now
  // (a rapid v1 then v2 write can never leave this tab applying stale v1). Loop-free:
  // `storage` events never fire in the writing tab, and the save below writes nothing
  // when its JSON already equals storage. Loading normalises at most once (the result is
  // stable under a second load), so at worst one extra write/reload settles it.
  useEffect(() => {
    const storage = getBrowserStorage(window);
    if (storage === null) return;
    const onStorage = (event: StorageEvent) => {
      if (event.storageArea !== storage) return;
      if (event.key !== null && event.key !== ARMIES_KEY) return;
      applyLoaded(loadArmiesFromStorage(storage));
      setReplaceToken((n) => n + 1);
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [applyLoaded]);

  // Save armies whenever they change (`runSave` decides the outcome). If the browser refuses
  // the write (storage full or blocked), the change is undone so the screen matches what is
  // saved, and the user is warned. Never saves while unreadable stored data could not be
  // backed up. The effect re-runs after a revert and then writes nothing (see `runSave`).
  useEffect(() => {
    if (!isLoaded || saveBlocked || typeof window === 'undefined') return;
    const storage = getBrowserStorage(window);
    if (storage === null) return;
    const step = runSave(storage, armies, tracker.current);
    tracker.current = step.tracker;
    if (step.kind === 'reverted') {
      setSaveError(step.message);
      setArmies(step.armies);
    } else if (step.kind === 'saved') {
      setSaveError(null);
      if (step.usageNotice === null) dismissedUsage.current = null;
      setUsageNotice(step.usageNotice === dismissedUsage.current ? null : step.usageNotice);
    }
  }, [armies, isLoaded, saveBlocked]);

  const renderActiveTab = () => {
    switch (activeTab) {
      case 'reference':
        return <ReferenceTab />;
      case 'openForge':
        return <OpenForgeTab armies={armies} setArmies={setArmies} replaceToken={replaceToken} />;
      case 'profile':
        return <ProfileTab armies={armies} setArmies={setArmies} />;
      default:
        return <OpenForgeTab armies={armies} setArmies={setArmies} replaceToken={replaceToken} />;
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-[#f5f5dc]">
      {' '}
      {/* Always beige */}
      <div
        className={`font-sans w-[390px] h-[844px] shadow-lg grid overflow-hidden ${theme === 'light' ? 'bg-gray-200 text-gray-900' : 'bg-gray-900 text-white'}`}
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
          style={{
            gridArea: 'banner',
          }}
        ></div>

        {/* App Bar - Row 2: Fixed height */}
        <div
          style={{
            gridArea: 'header',
            height: '40px',
          }}
        >
          <Header />
        </div>

        {/* Main Content Area - Row 3: Fixed height, scrollable */}
        <div
          style={{
            gridArea: 'content',
            position: 'relative',
            minHeight: 0,
            zIndex: 1,
          }}
        >
          <main className="no-scrollbar overflow-y-auto absolute inset-0 h-full w-full z-[1]">
            {saveError !== null && (
              <DismissibleNotice message={saveError} onDismiss={() => setSaveError(null)} />
            )}
            {usageNotice !== null && (
              <DismissibleNotice
                message={usageNotice}
                onDismiss={() => {
                  dismissedUsage.current = usageNotice;
                  setUsageNotice(null);
                }}
              />
            )}
            {loadNotice !== null && (
              <DismissibleNotice message={loadNotice} onDismiss={() => setLoadNotice(null)} />
            )}
            {renderActiveTab()}
          </main>
        </div>

        {/* Bottom Navigation - Row 4: Fixed height, anchored to bottom */}
        <div
          style={{
            gridArea: 'navigation',
            height: '64px',
            zIndex: 2,
          }}
        >
          <BottomNavigation activeTab={activeTab} onTabChange={setActiveTab} />
        </div>
      </div>
    </div>
  );
}

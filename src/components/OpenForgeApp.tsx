'use client';

import { useState, useEffect } from 'react';
import Header from './Header';
import ReferenceTab from './ReferenceTab';
import OpenForgeTab from './OpenForgeTab';
import ProfileTab from './ProfileTab';
import BottomNavigation from './BottomNavigation';
import { Army } from '../types/army';
import DismissibleNotice from './DismissibleNotice';
import {
  ARMIES_KEY,
  LoadOutcome,
  loadArmiesFromStorage,
  saveArmiesToStorage,
} from '../utils/storedArmies';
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
  const [loadNotice, setLoadNotice] = useState<string | null>(null);
  const [saveBlocked, setSaveBlocked] = useState(false);
  const [replaceToken, setReplaceToken] = useState(0);

  const applyLoaded = (outcome: LoadOutcome) => {
    setArmies(outcome.armies);
    setLoadNotice(outcome.notice);
    setSaveBlocked(outcome.saveBlocked);
  };

  // Load armies from localStorage on mount, through the safe-load path.
  useEffect(() => {
    if (typeof window !== 'undefined') applyLoaded(loadArmiesFromStorage(localStorage));
    setIsLoaded(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Another tab changed the stored list. Ignore the event payload and re-read CURRENT
  // storage through the safe-load path, so state always matches what storage holds now
  // (a rapid v1 then v2 write can never leave this tab applying stale v1). Loop-free:
  // `storage` events never fire in the writing tab, and the save below writes nothing
  // when its JSON already equals storage. Loading normalises at most once (the result is
  // stable under a second load), so at worst one extra write/reload settles it.
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.storageArea !== localStorage) return;
      if (event.key !== null && event.key !== ARMIES_KEY) return;
      applyLoaded(loadArmiesFromStorage(localStorage));
      setReplaceToken((n) => n + 1);
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Save armies whenever they change. A failure (e.g. QuotaExceededError) is shown to
  // the user and never crashes the tree; the user can keep working in memory. Never
  // saves while unreadable stored data could not be backed up.
  useEffect(() => {
    if (!isLoaded || saveBlocked || typeof window === 'undefined') return;
    setSaveError(saveArmiesToStorage(localStorage, armies));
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

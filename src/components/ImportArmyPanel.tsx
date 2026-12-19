'use client';

import { useEffect, useRef, useState } from 'react';
import { Army } from '../types/army';
import ImportFileControl from './ImportFileControl';
import { importArmy } from '../utils/armyImport';
import { ARMY_LIMIT_MESSAGE, isArmyListFull } from '../utils/armyLimits';
import ActionButton from './ActionButton';

interface ImportArmyPanelProps {
  /** How many armies the list holds now; at the maximum the import is refused. */
  armyCount: number;
  /** Called with the imported army (it has a fresh id), through the same path as a manual create. */
  onImported: (army: Army) => void;
  /**
   * The message the form above is already showing. The same text is not shown a second time here
   * (at the army limit both would say so), and it comes back if the form's alert goes away.
   */
  duplicateOf?: string | null;
}

/**
 * The "Import Army from JSON" panel of the New Army card: paste box, file picker and button.
 * All parsing, hydration and validation live in `importArmy` (`armyImport.ts`). Async because the
 * army's datasheets are loaded from the faction data; the box, the picker and the button are
 * locked meanwhile. `importArmy` never rejects, and the try/catch is a last-resort guard so a
 * pasted payload can never propagate an unhandled exception into the React tree.
 */
export default function ImportArmyPanel({
  armyCount,
  onImported,
  duplicateOf = null,
}: ImportArmyPanelProps) {
  const [showImport, setShowImport] = useState(false);
  const [importText, setImportText] = useState('');
  const [importError, setImportError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  // A ref as well as state: state alone lets a second click in the same render start a second import.
  const importingRef = useRef(false);
  // False once the panel is gone (the card was closed), so an import that finishes after Cancel
  // creates nothing.
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);
  // The latest count, read after the import finishes: the list can fill while it runs.
  const armyCountRef = useRef(armyCount);
  armyCountRef.current = armyCount;

  const handleImport = async () => {
    if (importingRef.current) return;
    if (isArmyListFull(armyCountRef.current)) {
      setImportError(ARMY_LIMIT_MESSAGE);
      return;
    }
    importingRef.current = true;
    setImporting(true);
    setImportError(null);
    try {
      const result = await importArmy(importText);
      // The card was closed while the import ran: do nothing, as if it had been cancelled.
      if (!mountedRef.current) return;
      if (!result.ok) {
        setImportError(result.error);
        return;
      }
      // Refuse before the warning: a full list creates nothing, so the file's caveats are moot.
      if (isArmyListFull(armyCountRef.current)) {
        setImportError(ARMY_LIMIT_MESSAGE);
        return;
      }
      if (result.warning) {
        // Per Task 6.7 a caveat (unknown faction, an unavailable datasheet, a choice that
        // didn't carry over) warns but never blocks the import. window.alert guarantees the
        // user sees it even though this card closes immediately after onImported.
        window.alert(result.warning);
      }
      onImported(result.army);
      setImportText('');
      setShowImport(false);
    } catch {
      if (mountedRef.current) {
        setImportError(
          'Something went wrong importing this army. Please check the JSON and try again.'
        );
      }
    } finally {
      importingRef.current = false;
      if (mountedRef.current) setImporting(false);
    }
  };

  return (
    <div className="mt-6 pt-4 border-t border-of-border dark:border-of-border-dark">
      <button
        type="button"
        onClick={() => setShowImport((prev) => !prev)}
        className="text-sm font-medium text-of-primary dark:text-of-primary-dark hover:underline"
      >
        {showImport ? 'Hide Import' : 'Import Army from JSON'}
      </button>

      {showImport && (
        <div className="mt-3 space-y-2">
          <label
            className="block text-sm font-medium mb-1 text-of-muted dark:text-of-muted-dark"
            htmlFor="importJson"
          >
            Paste an exported army JSON string
          </label>
          <textarea
            id="importJson"
            value={importText}
            onChange={(e) => {
              setImportText(e.target.value);
              if (importError) setImportError(null);
            }}
            disabled={importing}
            rows={6}
            placeholder="Paste JSON exported from another army here..."
            className="w-full px-3 py-2 rounded-control border border-of-border dark:border-of-border-dark bg-of-inset dark:bg-of-inset-dark text-of-ink dark:text-of-ink-dark placeholder:text-of-subtle dark:placeholder:text-of-subtle-dark text-xs font-mono focus:outline-none focus:ring-2 focus:ring-of-primary dark:focus:ring-of-primary-dark disabled:cursor-not-allowed disabled:bg-of-disabled-bg disabled:text-of-disabled-ink disabled:border-of-disabled-border dark:disabled:bg-of-disabled-bg-dark dark:disabled:text-of-disabled-ink-dark dark:disabled:border-of-disabled-border-dark"
          />
          <ImportFileControl
            onText={(text) => {
              setImportText(text);
              setImportError(null);
            }}
            onError={setImportError}
            disabled={importing}
          />
          {importError && importError !== duplicateOf && (
            <div role="alert" className="text-sm text-of-danger-ink dark:text-of-danger-ink-dark">
              {importError}
            </div>
          )}
          <ActionButton
            type="button"
            variant="primary"
            fullWidth
            onClick={() => void handleImport()}
            disabled={!importText.trim() || importing}
          >
            {importing ? 'Importing…' : 'Import Army'}
          </ActionButton>
        </div>
      )}
    </div>
  );
}

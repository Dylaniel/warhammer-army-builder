'use client';

import { useEffect, useRef, useState } from 'react';
import { Army } from '../types/army';
import ImportFileControl from './ImportFileControl';
import { importAllArmies } from '../utils/armyImport';
import { getArmiesImportLimitError } from '../utils/armyLimits';
import { READ_ONLY_REASON, listPermissions } from '../utils/readOnlyList';
import ActionButton from './ActionButton';

interface Props {
  armyCount: number;
  onImported: (armies: Army[]) => void;
  readOnly: boolean;
  saveBlocked: boolean;
  saveError: string | null;
}

const c = {
  link: 'text-sm font-medium text-of-primary dark:text-of-primary-dark hover:underline disabled:opacity-50 disabled:cursor-not-allowed disabled:no-underline',
  area: 'w-full px-3 py-2 rounded-control border border-of-border dark:border-of-border-dark bg-of-inset dark:bg-of-inset-dark text-of-ink dark:text-of-ink-dark placeholder:text-of-subtle dark:placeholder:text-of-subtle-dark text-xs font-mono focus:outline-none focus:ring-2 focus:ring-of-primary dark:focus:ring-of-primary-dark disabled:cursor-not-allowed disabled:bg-of-disabled-bg disabled:text-of-disabled-ink disabled:border-of-disabled-border dark:disabled:bg-of-disabled-bg-dark dark:disabled:text-of-disabled-ink-dark dark:disabled:border-of-disabled-border-dark',
  lbl: 'block text-sm font-medium text-of-muted dark:text-of-muted-dark',
  err: 'mt-2 text-sm text-of-danger-ink dark:text-of-danger-ink-dark',
};

const note = (role: 'status' | 'alert', text: string | null, cls: string) =>
  text ? (
    <p role={role} className={cls}>
      {text}
    </p>
  ) : null;

/** Collapsible Profile panel that validates, hydrates, and appends an `openforge-armies` JSON export. */
export default function ImportAllArmiesPanel(props: Props) {
  const { armyCount, onImported, readOnly, saveBlocked, saveError } = props;
  const { canCreate } = listPermissions(readOnly, saveBlocked);
  const [showImport, setShowImport] = useState(false);
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [lastImport, setLastImport] = useState<{ count: number; minCount: number } | null>(null);
  const [importing, setImporting] = useState(false);
  const refs = useRef({ importing: false, mounted: true, count: armyCount, canCreate });
  refs.current.count = armyCount;
  refs.current.canCreate = canCreate;
  useEffect(() => {
    const current = refs.current;
    current.mounted = true;
    return () => void (current.mounted = false);
  }, []);
  useEffect(() => {
    if (canCreate) return;
    setShowImport(false);
    setLastImport(null);
  }, [canCreate]);

  const updateText = (value: string) => {
    setText(value);
    setError(null);
    setLastImport(null);
  };
  const toggle = () => {
    if (!canCreate) return;
    setShowImport((p) => !p);
    setLastImport(null);
  };

  const handleImport = async () => {
    if (refs.current.importing || !refs.current.canCreate) return;
    const preError = getArmiesImportLimitError(refs.current.count, 1);
    if (preError !== null) return setError(preError);
    refs.current.importing = true;
    setImporting(true);
    setError(null);
    setLastImport(null);
    try {
      const result = await importAllArmies(text);
      if (!refs.current.mounted) return;
      if (!result.ok) return setError(result.error);
      if (!refs.current.canCreate) return setError(READ_ONLY_REASON);
      const postError = getArmiesImportLimitError(refs.current.count, result.armies.length);
      if (postError !== null) return setError(postError);
      if (result.warning) window.alert(result.warning);
      onImported(result.armies);
      setLastImport({
        count: result.armies.length,
        minCount: refs.current.count + result.armies.length,
      });
      setText('');
      setShowImport(false);
    } catch {
      if (refs.current.mounted) setError('Import failed. Please check the JSON and try again.');
    } finally {
      refs.current.importing = false;
      if (refs.current.mounted) setImporting(false);
    }
  };

  const canSubmit = canCreate && text.trim().length > 0 && !importing;
  const tip = canCreate ? undefined : READ_ONLY_REASON;
  const status =
    lastImport !== null && saveError === null && armyCount >= lastImport.minCount
      ? `Imported ${lastImport.count} ${lastImport.count === 1 ? 'army' : 'armies'}.`
      : null;

  return (
    <div className="mb-4">
      <button type="button" onClick={toggle} disabled={!canCreate} title={tip} className={c.link}>
        {showImport ? 'Hide Import' : 'Import All Armies from JSON'}
      </button>
      {note('status', status, 'mt-2 text-sm text-emerald-700 dark:text-emerald-400')}
      {note('alert', lastImport !== null ? saveError : null, c.err)}
      {showImport && canCreate && (
        <div className="mt-3 space-y-2">
          <label className={c.lbl} htmlFor="importAllArmiesJson">
            Paste an exported all-armies JSON string
          </label>
          <textarea
            id="importAllArmiesJson"
            value={text}
            onChange={(e) => updateText(e.target.value)}
            disabled={importing}
            rows={5}
            placeholder="Paste all-armies JSON exported from Profile here..."
            className={c.area}
          />
          <ImportFileControl
            id="importAllArmiesFile"
            label="Or choose an exported all-armies .json file"
            onText={updateText}
            onError={setError}
            disabled={importing}
          />
          {note('alert', error, c.err)}
          <ActionButton
            type="button"
            variant="primary"
            fullWidth
            onClick={() => void handleImport()}
            disabled={!canSubmit}
            title={tip}
          >
            {importing ? 'Importing…' : 'Import All Armies'}
          </ActionButton>
        </div>
      )}
    </div>
  );
}

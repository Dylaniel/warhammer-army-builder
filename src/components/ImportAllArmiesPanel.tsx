'use client';

import { useEffect, useRef, useState } from 'react';
import { Army } from '../types/army';
import ImportFileControl from './ImportFileControl';
import { importAllArmies } from '../utils/armyImport';
import { getArmiesImportLimitError } from '../utils/armyLimits';
import { READ_ONLY_REASON, listPermissions } from '../utils/readOnlyList';

interface Props {
  armyCount: number;
  onImported: (armies: Army[]) => void;
  readOnly: boolean;
  saveBlocked: boolean;
}

const c = {
  link: 'text-sm font-medium text-blue-600 dark:text-blue-400 hover:underline disabled:opacity-50 disabled:cursor-not-allowed disabled:no-underline',
  area: 'w-full px-3 py-2 rounded bg-gray-200 dark:bg-gray-700 focus:outline-none focus:ring text-gray-900 dark:text-white text-xs font-mono disabled:opacity-60',
};

const note = (role: 'status' | 'alert', text: string | null, cls: string) =>
  text ? (
    <p role={role} className={cls}>
      {text}
    </p>
  ) : null;

/** Collapsible Profile panel that validates, hydrates, and appends an `openforge-armies` JSON export. */
export default function ImportAllArmiesPanel(props: Props) {
  const { armyCount, onImported, readOnly, saveBlocked } = props;
  const { canCreate } = listPermissions(readOnly, saveBlocked);
  const [showImport, setShowImport] = useState(false);
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const refs = useRef({ importing: false, mounted: true, count: armyCount, canCreate });
  refs.current.count = armyCount;
  refs.current.canCreate = canCreate;

  useEffect(() => {
    const r = refs.current;
    r.mounted = true;
    return () => void (r.mounted = false);
  }, []);

  useEffect(() => (!canCreate ? setShowImport(false) : undefined), [canCreate]);

  const updateText = (value: string) => {
    setText(value);
    setError(null);
    setStatus(null);
  };

  const toggle = () => {
    if (!canCreate) return;
    setShowImport((p) => !p);
    setStatus(null);
  };

  const handleImport = async () => {
    const r = refs.current;
    if (r.importing || !r.canCreate) return;
    const preError = getArmiesImportLimitError(r.count, 1);
    if (preError !== null) return setError(preError);
    r.importing = true;
    setImporting(true);
    setError(null);
    setStatus(null);
    try {
      const result = await importAllArmies(text);
      if (!r.mounted) return;
      if (!result.ok) return setError(result.error);
      if (!r.canCreate) return setError(READ_ONLY_REASON);
      const postError = getArmiesImportLimitError(r.count, result.armies.length);
      if (postError !== null) return setError(postError);
      if (result.warning) window.alert(result.warning);
      onImported(result.armies);
      setStatus(
        `Imported ${result.armies.length} ${result.armies.length === 1 ? 'army' : 'armies'}.`
      );
      setText('');
      setShowImport(false);
    } catch {
      if (r.mounted) setError('Import failed. Please check the JSON and try again.');
    } finally {
      r.importing = false;
      if (r.mounted) setImporting(false);
    }
  };

  const canSubmit = canCreate && text.trim().length > 0 && !importing;
  const tip = canCreate ? undefined : READ_ONLY_REASON;
  const submitCls = `w-full px-4 py-2 rounded text-sm font-bold transition-colors ${canSubmit ? 'bg-blue-600 hover:bg-blue-700 text-white' : 'bg-gray-300 text-gray-500 dark:bg-gray-700 dark:text-gray-400 cursor-not-allowed'}`;

  return (
    <div className="mb-4">
      <button type="button" onClick={toggle} disabled={!canCreate} title={tip} className={c.link}>
        {showImport ? 'Hide Import' : 'Import All Armies from JSON'}
      </button>
      {note('status', status, 'mt-2 text-sm text-green-700 dark:text-green-400')}
      {showImport && canCreate && (
        <div className="mt-3 space-y-2">
          <label
            className="block text-sm font-medium dark:text-gray-300 text-gray-700"
            htmlFor="importAllArmiesJson"
          >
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
          {note('alert', error, 'text-sm text-red-700 dark:text-red-400')}
          <button
            type="button"
            onClick={() => void handleImport()}
            disabled={!canSubmit}
            title={tip}
            className={submitCls}
          >
            {importing ? 'Importing…' : 'Import All Armies'}
          </button>
        </div>
      )}
    </div>
  );
}

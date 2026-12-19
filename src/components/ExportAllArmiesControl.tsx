'use client';

import { useEffect, useRef, useState } from 'react';
import { Army } from '../types/army';
import { serializeAllArmies } from '../utils/armyIO';
import { toAllArmiesFileName } from '../utils/armyFileName';

const c = {
  btn: 'px-3 py-2 bg-purple-600 hover:bg-purple-700 text-white text-sm font-bold rounded transition-colors disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-purple-600',
  overlay: 'fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4',
  box: 'bg-white dark:bg-gray-800 rounded-lg shadow-xl p-4 w-full max-w-xs',
  area: 'w-full h-40 text-[10px] font-mono p-2 rounded bg-gray-100 dark:bg-gray-900 text-gray-900 dark:text-gray-100 border border-gray-300 dark:border-gray-700',
  close:
    'mt-2 w-full px-3 py-1.5 text-sm bg-gray-600 text-white rounded hover:bg-gray-700 transition-colors',
  err: 'mt-2 text-sm text-red-700 dark:text-red-300 break-words',
};
const COPY_LABELS = { idle: 'Copy All JSON', ok: 'Copied!', err: 'Copy Failed' } as const;

const downloadJson = (name: string, json: string): void => {
  const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
  const link = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.appendChild(link);
  try {
    link.click();
  } finally {
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
};

/** Downloads or copies all armies as one `openforge-armies` JSON file (stays on during readOnly/saveBlocked). */
export default function ExportAllArmiesControl({ armies }: { armies: Army[] }) {
  const [copied, setCopied] = useState<'idle' | 'ok' | 'err'>('idle');
  const [showFallback, setShowFallback] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const timers = useRef<{ copy?: number; err?: number }>({});

  useEffect(() => () => Object.values(timers.current).forEach(clearTimeout), []);

  const resetSoon = (key: 'copy' | 'err', fn: () => void, ms: number) => {
    window.clearTimeout(timers.current[key]);
    timers.current[key] = window.setTimeout(fn, ms);
  };

  const isEmpty = armies.length === 0;
  const close = () => setShowFallback(false);
  const dlTip = isEmpty ? 'No armies to export.' : 'Download all armies as a .json file';
  const cpTip = isEmpty ? 'No armies to export.' : 'Copy all armies as JSON';

  const handleDownload = () => {
    if (isEmpty) return;
    try {
      downloadJson(toAllArmiesFileName(), serializeAllArmies(armies));
      setDownloadError(null);
    } catch {
      setDownloadError('Download failed. Use Copy All JSON instead.');
      resetSoon('err', () => setDownloadError(null), 4000);
    }
  };

  const onCopyDone = (ok: boolean) => {
    setCopied(ok ? 'ok' : 'err');
    setShowFallback(!ok);
    resetSoon('copy', () => setCopied('idle'), 2000);
  };

  const handleCopy = () => {
    if (isEmpty) return;
    const write = typeof navigator !== 'undefined' ? navigator.clipboard?.writeText : undefined;
    if (typeof write !== 'function') return setShowFallback(true);
    navigator.clipboard.writeText(serializeAllArmies(armies)).then(
      () => onCopyDone(true),
      () => onCopyDone(false)
    );
  };

  const shared = { type: 'button' as const, disabled: isEmpty, className: c.btn };
  const errBox = downloadError && (
    <p role="alert" className={c.err}>
      {downloadError}
    </p>
  );

  return (
    <div className="mb-4">
      <div className="flex flex-wrap gap-2">
        <button {...shared} onClick={handleDownload} title={dlTip}>
          Download All JSON
        </button>
        <button {...shared} onClick={handleCopy} title={cpTip}>
          {COPY_LABELS[copied]}
        </button>
      </div>
      {errBox}
      {showFallback && (
        <div className={c.overlay} onClick={close}>
          <div className={c.box} onClick={(e) => e.stopPropagation()}>
            <p className="mb-2 text-xs text-gray-700 dark:text-gray-300">
              Automatic clipboard copy isn&apos;t available here. Select the text below and copy it
              manually.
            </p>
            <textarea
              readOnly
              value={serializeAllArmies(armies)}
              onFocus={(e) => e.currentTarget.select()}
              className={c.area}
            />
            <button type="button" onClick={close} className={c.close}>
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

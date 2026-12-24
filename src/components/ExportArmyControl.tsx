import React, { useState } from 'react';
import { Army } from '../types/army';
import { serializeArmy } from '../utils/armyIO';
import ActionButton from './ActionButton';
import DownloadArmyButton from './DownloadArmyButton';
import SurfaceCard from './SurfaceCard';

interface ExportArmyControlProps {
  army: Army;
}

/**
 * Copies the current army to the clipboard as a JSON string (Task 6.7
 * export). Feature-detects the async Clipboard API rather than assuming
 * it's available — non-secure origins and older browsers don't expose
 * `navigator.clipboard`, and even where it exists the write can reject
 * (e.g. missing permission). Either case falls back to a selectable
 * textarea overlay so the user can still copy the JSON by hand, instead of
 * letting an unavailable/failed clipboard throw an unhandled rejection.
 */
export default function ExportArmyControl({ army }: ExportArmyControlProps) {
  const [status, setStatus] = useState<'idle' | 'copied' | 'failed'>('idle');
  const [showFallback, setShowFallback] = useState(false);

  const handleExport = () => {
    const json = serializeArmy(army);
    const canUseClipboard =
      typeof navigator !== 'undefined' &&
      !!navigator.clipboard &&
      typeof navigator.clipboard.writeText === 'function';

    if (!canUseClipboard) {
      setShowFallback(true);
      return;
    }

    navigator.clipboard.writeText(json).then(
      () => {
        setStatus('copied');
        setShowFallback(false);
        window.setTimeout(() => setStatus('idle'), 2000);
      },
      () => {
        setStatus('failed');
        setShowFallback(true);
        window.setTimeout(() => setStatus('idle'), 2000);
      }
    );
  };

  return (
    <>
      <ActionButton
        variant="secondary"
        size="sm"
        onClick={handleExport}
        title="Copy this army as JSON"
      >
        {status === 'copied' ? 'Copied!' : status === 'failed' ? 'Copy Failed' : 'Export JSON'}
      </ActionButton>
      <DownloadArmyButton army={army} />

      {showFallback && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={() => setShowFallback(false)}
        >
          <div className="w-full max-w-xs" onClick={(e) => e.stopPropagation()}>
            <SurfaceCard>
              <p className="mb-2 text-center text-xs text-of-muted dark:text-of-muted-dark">
                Automatic clipboard copy isn&apos;t available here. Select the text below and copy
                it manually.
              </p>
              <textarea
                readOnly
                value={serializeArmy(army)}
                onFocus={(e) => e.currentTarget.select()}
                className="h-40 w-full rounded-control border border-of-border bg-of-inset p-2 font-mono text-[10px] text-of-ink dark:border-of-border-dark dark:bg-of-inset-dark dark:text-of-ink-dark"
              />
              <ActionButton
                variant="secondary"
                size="sm"
                fullWidth
                onClick={() => setShowFallback(false)}
                className="mt-2"
              >
                Close
              </ActionButton>
            </SurfaceCard>
          </div>
        </div>
      )}
    </>
  );
}

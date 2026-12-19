import React, { useEffect, useRef, useState } from 'react';
import { Army } from '../types/army';
import { serializeArmy } from '../utils/armyIO';
import { toArmyFileName } from '../utils/armyFileName';
import ActionButton from './ActionButton';

interface DownloadArmyButtonProps {
  army: Army;
}

/**
 * Saves the army as a `.json` file (Task 6.17). Uses a Blob + temporary
 * object URL + anchor `download`, so it works without the Clipboard API.
 * Failures show a visible error instead of failing silently.
 */
export default function DownloadArmyButton({ army }: DownloadArmyButtonProps) {
  const [error, setError] = useState<string | null>(null);
  const errorTimer = useRef<number | null>(null);

  const clearErrorTimer = () => {
    if (errorTimer.current !== null) {
      window.clearTimeout(errorTimer.current);
      errorTimer.current = null;
    }
  };

  useEffect(() => clearErrorTimer, []);

  const handleDownload = () => {
    clearErrorTimer();
    let url: string | null = null;
    let link: HTMLAnchorElement | null = null;
    try {
      const blob = new Blob([serializeArmy(army)], { type: 'application/json' });
      url = URL.createObjectURL(blob);
      link = document.createElement('a');
      link.href = url;
      link.download = toArmyFileName(army.armyName);
      document.body.appendChild(link);
      link.click();
      setError(null);
    } catch {
      setError('Download failed. Use Export JSON to copy the army instead.');
      errorTimer.current = window.setTimeout(() => setError(null), 4000);
    } finally {
      if (link && link.parentNode) link.parentNode.removeChild(link);
      if (url) {
        const toRevoke = url;
        window.setTimeout(() => URL.revokeObjectURL(toRevoke), 1000);
      }
    }
  };

  return (
    <>
      <ActionButton
        variant="secondary"
        size="sm"
        onClick={handleDownload}
        title="Download this army as a .json file"
      >
        Download JSON
      </ActionButton>
      {error && (
        <span
          role="alert"
          className="w-full basis-full break-words text-xs text-of-danger-ink dark:text-of-danger-ink-dark"
        >
          {error}
        </span>
      )}
    </>
  );
}

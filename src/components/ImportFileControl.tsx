import React, { useEffect, useRef } from 'react';
import { MAX_IMPORT_JSON_LENGTH } from '../utils/armyIO';

// Byte pre-check only: rejects oversize files before reading them. The
// character cap in armyIO.ts stays authoritative for whatever text is read
// (a multi-byte file can be rejected here while under the character cap, which
// the message below reports honestly in bytes).
interface ImportFileControlProps {
  /** Receives the file's text so it can fill the paste box for review. */
  onText: (text: string) => void;
  onError: (message: string) => void;
  /** True while an import runs: the picker is locked so the text can't change underneath it. */
  disabled?: boolean;
  /** Input element id (paired with the label's `htmlFor`). */
  id?: string;
  /** Label text displayed above the file input. */
  label?: string;
}

/** File picker for army JSON (Task 6.17). Feeds the same paste box as manual input. */
export default function ImportFileControl({
  onText,
  onError,
  disabled = false,
  id = 'importJsonFile',
  label = 'Or choose an exported .json file',
}: ImportFileControlProps) {
  // Latest-request counter: ignores stale reads and anything after unmount.
  const requestId = useRef(0);
  useEffect(() => {
    return () => {
      requestId.current += 1;
    };
  }, []);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    // Reset so choosing the same file again still fires onChange.
    e.target.value = '';
    if (!file) return;
    const myId = ++requestId.current;

    if (file.size > MAX_IMPORT_JSON_LENGTH) {
      const bytes = (n: number) => `${n.toLocaleString('en-US')} bytes`;
      onError(
        `That file is too large to import (${bytes(file.size)}, limit ${bytes(MAX_IMPORT_JSON_LENGTH)}). Exported armies are typically a few KB.`
      );
      return;
    }
    if (file.size === 0) {
      onError('That file is empty.');
      return;
    }

    file.text().then(
      (text) => {
        if (myId !== requestId.current) return;
        if (!text.trim()) {
          onError('That file is empty.');
          return;
        }
        onText(text);
      },
      () => {
        if (myId === requestId.current) onError('Could not read that file. Please try again.');
      }
    );
  };

  return (
    <div>
      <label
        className="block text-sm font-medium mb-1 text-of-muted dark:text-of-muted-dark"
        htmlFor={id}
      >
        {label}
      </label>
      <input
        id={id}
        type="file"
        accept=".json,application/json"
        onChange={handleChange}
        disabled={disabled}
        className="block w-full text-xs text-of-muted dark:text-of-muted-dark file:mr-2 file:px-2.5 file:py-1 file:rounded-control file:border-0 file:font-semibold file:bg-of-primary file:text-of-primary-ink dark:file:bg-of-primary-dark dark:file:text-of-primary-ink-dark hover:file:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
      />
    </div>
  );
}

import React from 'react';
import { parseAndValidateArmyJson } from '../utils/armyIO';

// Mirrors the character cap in armyIO.ts (not exported). Only used to reject
// oversize files before reading them; armyIO still enforces the real cap on
// whatever text is read. File size is in bytes (>= characters), so a file
// at or below this can never be wrongly rejected here.
const MAX_IMPORT_FILE_BYTES = 2_000_000;
const MAX_REPORTED_SIZE = 64_000_000;

interface ImportFileControlProps {
  /** Receives the file's text so it can fill the paste box for review. */
  onText: (text: string) => void;
  onError: (message: string) => void;
}

/** File picker for army JSON (Task 6.17). Feeds the same paste box as manual input. */
export default function ImportFileControl({ onText, onError }: ImportFileControlProps) {
  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    // Reset so choosing the same file again still fires onChange.
    e.target.value = '';
    if (!file) return;

    if (file.size > MAX_IMPORT_FILE_BYTES) {
      // Reuse the parser's own oversize message so wording never drifts.
      const probe = parseAndValidateArmyJson('x'.repeat(Math.min(file.size, MAX_REPORTED_SIZE)));
      onError(probe.ok ? 'That file is too large to import.' : probe.error);
      return;
    }
    if (file.size === 0) {
      onError('That file is empty.');
      return;
    }

    file.text().then(
      (text) => {
        if (!text.trim()) {
          onError('That file is empty.');
          return;
        }
        onText(text);
      },
      () => onError('Could not read that file. Please try again.')
    );
  };

  return (
    <div>
      <label
        className="block text-sm font-medium mb-1 dark:text-gray-300 text-gray-700"
        htmlFor="importJsonFile"
      >
        Or choose an exported .json file
      </label>
      <input
        id="importJsonFile"
        type="file"
        accept=".json,application/json"
        onChange={handleChange}
        className="block w-full text-xs text-gray-300 file:mr-2 file:px-2 file:py-1 file:rounded file:border-0 file:bg-purple-600 file:text-white hover:file:bg-purple-700"
      />
    </div>
  );
}

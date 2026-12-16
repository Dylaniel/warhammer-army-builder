'use client';

import { useEffect, useRef, useState } from 'react';
import { Unit } from '../types/army';
import FactionSelects from './FactionSelects';
import ImportFileControl from './ImportFileControl';
import { importArmy } from '../utils/armyImport';
import { getPointsLimitError } from '../utils/armyLimits';

interface NewArmyModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (formData: {
    armyName: string;
    faction: string;
    subFaction?: string;
    detachment: string;
    points: number;
    characters: Unit[];
    battleline: Unit[];
    dedicatedTransports: Unit[];
    otherDatasheets: Unit[];
    alliedUnits: Unit[];
  }) => void;
}

export default function NewArmyModal({ isOpen, onClose, onSubmit }: NewArmyModalProps) {
  const [formData, setFormData] = useState({
    armyName: '',
    faction: '',
    subFaction: undefined as string | undefined,
    detachment: '',
    points: 2000,
  });
  const [showImport, setShowImport] = useState(false);
  const [importText, setImportText] = useState('');
  const [importError, setImportError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  // A ref as well as state: state alone lets a second click in the same render start a second import.
  const importingRef = useRef(false);
  // False once the modal is closed, so an import that finishes after Cancel creates nothing.
  const isOpenRef = useRef(true);
  useEffect(() => {
    isOpenRef.current = true;
    return () => {
      isOpenRef.current = false;
    };
  }, []);
  const [pointsError, setPointsError] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const problem = getPointsLimitError(formData.points);
    setPointsError(problem);
    if (problem !== null) return;
    onSubmit({
      ...formData,
      characters: [],
      battleline: [],
      dedicatedTransports: [],
      otherDatasheets: [],
      alliedUnits: [],
    });
    setFormData({ armyName: '', faction: '', subFaction: undefined, detachment: '', points: 2000 });
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;

    if (name === 'points') {
      setPointsError(null);
      // Only allow positive integers
      const numValue = parseInt(value);
      if (isNaN(numValue) || numValue < 1) {
        // If invalid input, don't update the state
        return;
      }
      setFormData((prev) => ({
        ...prev,
        [name]: numValue,
      }));
    } else {
      setFormData((prev) => ({
        ...prev,
        [name]: value,
      }));
    }
  };

  // Imports the pasted JSON through armyIO/armyImport (all parsing, hydration and validation
  // logic lives there, not here) and, on success, reconstructs the army through the same
  // `onSubmit` path as manual creation. Async because the army's datasheets are loaded from the
  // faction data; the button is disabled meanwhile. `importArmy` never rejects, and the
  // try/catch is a last-resort guard so a pasted payload can never propagate an unhandled
  // exception into the React tree.
  const handleImport = async () => {
    if (importingRef.current) return;
    importingRef.current = true;
    setImporting(true);
    setImportError(null);
    try {
      const result = await importArmy(importText);
      // The modal was closed while the import ran: do nothing, as if it had been cancelled.
      if (!isOpenRef.current) return;
      if (!result.ok) {
        setImportError(result.error);
        return;
      }
      if (result.warning) {
        // Per Task 6.7 a caveat (unknown faction, an unavailable datasheet, a choice that
        // didn't carry over) warns but never blocks the import. window.alert guarantees the
        // user sees it even though this modal closes immediately after onSubmit.
        window.alert(result.warning);
      }
      onSubmit(result.army);
      setImportText('');
      setShowImport(false);
    } catch {
      if (isOpenRef.current) {
        setImportError(
          'Something went wrong importing this army. Please check the JSON and try again.'
        );
      }
    } finally {
      importingRef.current = false;
      if (isOpenRef.current) setImporting(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="rounded-lg p-6 w-full max-w-md mx-auto mb-4 shadow-lg bg-gray-800 dark:bg-gray-800 bg-white text-white dark:text-white text-gray-900">
      <h3 className="text-xl font-bold mb-4 dark:text-white text-gray-900">Create New Army</h3>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="flex items-center mb-2">
          <label
            className="w-32 text-sm font-medium mr-2 dark:text-gray-300 text-gray-700"
            htmlFor="armyName"
          >
            {'Army Name'}
          </label>
          <input
            id="armyName"
            name="armyName"
            type="text"
            value={formData.armyName}
            onChange={handleInputChange}
            className="flex-1 px-3 py-2 rounded bg-gray-700 dark:bg-gray-700 bg-gray-100 focus:outline-none focus:ring text-white dark:text-white text-gray-900"
            placeholder="Enter army name"
            required
          />
        </div>
        <FactionSelects
          value={{
            faction: formData.faction,
            subFaction: formData.subFaction,
            detachment: formData.detachment,
          }}
          onChange={(next) =>
            setFormData((prev) => ({ ...prev, ...next, subFaction: next.subFaction }))
          }
        />
        <div className="flex items-center mb-2">
          <label
            className="w-32 text-sm font-medium mr-2 dark:text-gray-300 text-gray-700"
            htmlFor="points"
          >
            {'Points'}
          </label>
          <input
            id="points"
            name="points"
            type="number"
            min="1"
            step="1"
            value={formData.points}
            onChange={handleInputChange}
            className="flex-1 px-3 py-2 rounded bg-gray-700 dark:bg-gray-700 bg-gray-100 focus:outline-none focus:ring text-white dark:text-white text-gray-900"
            placeholder="2000"
            required
          />
        </div>
        {pointsError && (
          <div role="alert" className="text-sm text-red-400 dark:text-red-400">
            {pointsError}
          </div>
        )}
        <div className="flex justify-end space-x-2 mt-4">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 bg-red-600 rounded hover:bg-gray-500 text-white dark:text-white text-gray-900"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="px-4 py-2 bg-green-600 rounded text-black dark:text-black text-white"
          >
            Create
          </button>
        </div>
      </form>

      <div className="mt-6 pt-4 border-t border-gray-600 dark:border-gray-600">
        <button
          type="button"
          onClick={() => setShowImport((prev) => !prev)}
          className="text-sm font-medium text-blue-400 hover:text-blue-300 underline"
        >
          {showImport ? 'Hide Import' : 'Import Army from JSON'}
        </button>

        {showImport && (
          <div className="mt-3 space-y-2">
            <label
              className="block text-sm font-medium mb-1 dark:text-gray-300 text-gray-700"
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
              rows={6}
              placeholder="Paste JSON exported from another army here..."
              className="w-full px-3 py-2 rounded bg-gray-700 dark:bg-gray-700 bg-gray-100 focus:outline-none focus:ring text-white dark:text-white text-gray-900 text-xs font-mono"
            />
            <ImportFileControl
              onText={(text) => {
                setImportText(text);
                setImportError(null);
              }}
              onError={setImportError}
            />
            {importError && (
              <div role="alert" className="text-sm text-red-400 dark:text-red-400">
                {importError}
              </div>
            )}
            <button
              type="button"
              onClick={() => void handleImport()}
              disabled={!importText.trim() || importing}
              className={`w-full px-4 py-2 rounded font-bold transition-colors ${
                importText.trim() && !importing
                  ? 'bg-blue-600 hover:bg-blue-700 text-white'
                  : 'bg-gray-600 text-gray-400 cursor-not-allowed'
              }`}
            >
              {importing ? 'Importing…' : 'Import Army'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

'use client';

import { useState, useEffect, Dispatch, SetStateAction } from 'react';
import { formatFactionLabel } from '../utils/subFactions';
import NewArmyModal from './NewArmyModal';
import { Army, Unit } from '../types/army';
import ArmyDetailTab from './ArmyDetailTab';
import EditArmyModal from './EditArmyModal';
import DismissibleNotice from './DismissibleNotice';
import { calculateArmyPoints } from '../utils/unitUtils';

interface OpenForgeTabProps {
  armies: Army[];
  setArmies: Dispatch<SetStateAction<Army[]>>;
}

function ArmyCard({
  army,
  onDelete,
  onView,
  onEdit,
}: {
  army: Army;
  onDelete: () => void;
  onView: () => void;
  onEdit: () => void;
}) {
  const allArmyUnits = [
    ...(army.characters || []),
    ...(army.battleline || []),
    ...(army.dedicatedTransports || []),
    ...(army.otherDatasheets || []),
    ...(army.alliedUnits || []),
  ];
  const currentPoints = calculateArmyPoints(allArmyUnits);
  const isOverPoints = currentPoints > army.points;

  return (
    <div
      className="bg-gray-800 dark:bg-gray-800 bg-gray-100 rounded-lg p-4 mb-4"
      style={{ boxShadow: '0 0 0 2px #000' }}
    >
      <div>
        <div className="flex justify-between items-start mb-1">
          <h2 className="text-lg font-bold uppercase text-white pr-2">{army.armyName}</h2>
          <span
            className={`px-2 py-1 rounded text-sm font-bold ${isOverPoints ? 'bg-red-500 text-white' : 'bg-yellow-400 text-gray-900 dark:text-gray-900'}`}
          >
            {currentPoints} / {army.points} pts
          </span>
        </div>
        <div className="text-sm mb-1 text-gray-300">Faction: {formatFactionLabel(army)}</div>
        <div className="text-sm mb-1 text-gray-300">Detachment: {army.detachment}</div>
        <div className="flex justify-between items-center mt-4">
          <button
            onClick={onDelete}
            className="px-3 py-1 bg-red-600 text-sm rounded text-white hover:bg-red-700 transition-colors"
            title="Delete Army"
          >
            Delete Army
          </button>
          <div className="flex space-x-2">
            <button
              onClick={onEdit}
              className="px-3 py-1 bg-gray-600 text-sm rounded text-white hover:bg-gray-700 transition-colors"
              title="Edit Army"
            >
              Edit
            </button>
            <button
              onClick={onView}
              className="px-3 py-1 bg-blue-600 text-sm rounded text-white hover:bg-blue-700 transition-colors"
              title="View Army"
            >
              View Army
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function OpenForgeTab({ armies, setArmies }: OpenForgeTabProps) {
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [viewingArmyIndex, setViewingArmyIndex] = useState<number | null>(null);
  // Track the army being edited by object identity, not list position, so a
  // list change while the modal is open can't retarget it to another army.
  const [editingArmy, setEditingArmy] = useState<Army | null>(null);
  const [editNotice, setEditNotice] = useState<string | null>(null);
  const MAX_ARMIES = 10;

  // If the army being edited is no longer in the list (e.g. another tab changed the
  // stored list), close the modal and say so rather than losing typing silently.
  useEffect(() => {
    if (editingArmy !== null && !armies.includes(editingArmy)) {
      setEditingArmy(null);
      setEditNotice(
        'The army you were editing was changed elsewhere, so the edit was closed and not saved.'
      );
    }
  }, [armies, editingArmy]);

  const handleCreateArmy = (formData: {
    armyName: string;
    faction: string;
    detachment: string;
    points: number;
    characters: Unit[];
    battleline: Unit[];
    dedicatedTransports: Unit[];
    otherDatasheets: Unit[];
    alliedUnits: Unit[];
  }) => {
    if (armies.length < MAX_ARMIES) {
      // Functional updater — resolves against the latest committed armies
      // state rather than the `armies` prop closed over at render time, so
      // a concurrent update (e.g. a Delete Army click landing in the same
      // tick) isn't silently overwritten. See the same fix in
      // `onArmyUpdate` below and in `ArmyDetailTab.tsx:22-28`.
      setArmies((prevArmies) =>
        prevArmies.length < MAX_ARMIES ? [...prevArmies, formData] : prevArmies
      );
      setIsModalOpen(false);
    }
  };

  if (viewingArmyIndex !== null && armies[viewingArmyIndex]) {
    return (
      <ArmyDetailTab
        army={armies[viewingArmyIndex]}
        onBack={() => setViewingArmyIndex(null)}
        onArmyUpdate={(update) => {
          // Resolve against the latest committed `armies` state (the
          // functional form of setArmies), not the `armies` prop closed
          // over at render time — otherwise N rapid updates collapse into
          // 1 because each one is computed from the same stale snapshot.
          setArmies((prevArmies) => {
            const prevArmy = prevArmies[viewingArmyIndex];
            if (!prevArmy) return prevArmies;
            const updatedArmies = [...prevArmies];
            updatedArmies[viewingArmyIndex] = update(prevArmy);
            return updatedArmies;
          });
        }}
      />
    );
  }

  return (
    <section className="mx-4 mt-4">
      <button
        onClick={() => setIsModalOpen(true)}
        disabled={armies.length >= MAX_ARMIES}
        className={`w-full px-6 py-3 rounded-lg font-bold text-lg transition-colors shadow-lg mb-4 ${
          armies.length >= MAX_ARMIES
            ? 'bg-gray-600 text-gray-400 cursor-not-allowed'
            : 'bg-green-600 text-black dark:text-black hover:bg-green-700'
        }`}
      >
        {armies.length >= MAX_ARMIES ? `Army Limit Reached (${MAX_ARMIES})` : 'Create Army'}
      </button>

      {editNotice !== null && (
        <DismissibleNotice message={editNotice} onDismiss={() => setEditNotice(null)} />
      )}

      {isModalOpen && (
        <NewArmyModal
          isOpen={true}
          onClose={() => setIsModalOpen(false)}
          onSubmit={handleCreateArmy}
        />
      )}

      <div>
        {[...armies].reverse().map((army, index) => {
          // Reverse index to match delete logic
          const realIndex = armies.length - 1 - index;
          return (
            <ArmyCard
              key={index}
              army={army}
              // Resolve against the army this card renders (object identity),
              // not a render-time index, so several updates queued in one tick
              // each hit their own army.
              onDelete={() => setArmies((prevArmies) => prevArmies.filter((a) => a !== army))}
              onView={() => {
                setEditingArmy(null);
                setViewingArmyIndex(realIndex);
              }}
              onEdit={() => setEditingArmy(army)}
            />
          );
        })}
      </div>

      {editingArmy !== null && armies.includes(editingArmy) && (
        <EditArmyModal
          isOpen={true}
          onClose={() => setEditingArmy(null)}
          onSubmit={(updatedData) => {
            // Functional updater, same reasoning as handleCreateArmy/onDelete
            // above. Replace only the entry that is the army this modal was
            // opened for (object identity); if it is gone, change nothing.
            const editedArmy = editingArmy;
            setArmies((prevArmies) =>
              prevArmies.map((a) => (a === editedArmy ? { ...a, ...updatedData } : a))
            );
            setEditingArmy(null);
          }}
          army={editingArmy}
        />
      )}
    </section>
  );
}

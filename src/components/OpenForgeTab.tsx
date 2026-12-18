'use client';

import { useState, Dispatch, SetStateAction } from 'react';
import { useArmyViewState } from '../hooks/useArmyViewState';
import { formatFactionLabel } from '../utils/subFactions';
import NewArmyModal from './NewArmyModal';
import { Army } from '../types/army';
import ArmyDetailTab from './ArmyDetailTab';
import EditArmyModal from './EditArmyModal';
import { applyArmyEdit } from '../utils/armyForm';
import { calculateArmyPoints } from '../utils/unitUtils';
import { withNewArmyId } from '../utils/armyId';
import { MAX_ARMIES } from '../utils/armyLimits';
import { READ_ONLY_REASON, listPermissions, shouldCloseScreens } from '../utils/readOnlyList';

interface OpenForgeTabProps {
  armies: Army[];
  setArmies: Dispatch<SetStateAction<Army[]>>;
  /** Changes only when another tab replaced the stored list. */
  replaceToken: number;
  /** Shows a notice on this tab (the army view or edit closed because another tab changed the army). */
  onNotice: (message: string) => void;
  /** The list is shown but nothing may change (task 8.31). */
  readOnly: boolean;
}

function ArmyCard({
  army,
  onDelete,
  onView,
  onEdit,
  readOnly,
}: {
  army: Army;
  onDelete: () => void;
  onView: () => void;
  onEdit: () => void;
  readOnly: boolean;
}) {
  const { canChange, canView } = listPermissions(readOnly);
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
      className="bg-gray-100 dark:bg-gray-800 rounded-lg p-4 mb-4"
      style={{ boxShadow: '0 0 0 2px #000' }}
    >
      <div>
        <div className="flex justify-between items-start mb-1">
          <h2 className="text-lg font-bold uppercase text-gray-900 dark:text-white pr-2">
            {army.armyName}
          </h2>
          <span
            className={`px-2 py-1 rounded text-sm font-bold ${isOverPoints ? 'bg-red-500 text-white' : 'bg-yellow-400 text-gray-900 dark:text-gray-900'}`}
          >
            {currentPoints} / {army.points} pts
          </span>
        </div>
        <div className="text-sm mb-1 text-gray-600 dark:text-gray-300">
          Faction: {formatFactionLabel(army)}
        </div>
        <div className="text-sm mb-1 text-gray-600 dark:text-gray-300">
          Detachment: {army.detachment}
        </div>
        {army.source && (
          <div className="text-sm mb-1 text-gray-600 dark:text-gray-300 break-words">
            Source: {army.source}
          </div>
        )}
        <div className="flex justify-between items-center mt-4">
          <button
            onClick={onDelete}
            disabled={!canChange}
            className="px-3 py-1 bg-red-600 text-sm rounded text-white hover:bg-red-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-red-600"
            title={canChange ? 'Delete Army' : READ_ONLY_REASON}
          >
            Delete Army
          </button>
          <div className="flex space-x-2">
            <button
              onClick={onEdit}
              disabled={!canChange}
              className="px-3 py-1 bg-gray-600 text-sm rounded text-white hover:bg-gray-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-gray-600"
              title={canChange ? 'Edit Army' : READ_ONLY_REASON}
            >
              Edit
            </button>
            <button
              onClick={onView}
              disabled={!canView}
              className="px-3 py-1 bg-blue-600 text-sm rounded text-white hover:bg-blue-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-blue-600"
              title={canView ? 'View Army' : READ_ONLY_REASON}
            >
              View Army
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function OpenForgeTab({
  armies,
  setArmies,
  replaceToken,
  onNotice,
  readOnly,
}: OpenForgeTabProps) {
  const { canCreate, canChange, canView } = listPermissions(readOnly);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const { viewingArmyId, setViewingArmyId, editingArmyId, setEditingArmyId } = useArmyViewState(
    armies,
    replaceToken,
    onNotice
  );

  // When a reload turns read-only on, close whatever was open. Their ids and flag are kept state,
  // so without this they would reappear if a later reload turned read-only off (task 8.32). Set
  // during render (React's way to adjust state when a prop changes), so there is no effect to loop.
  const [wasReadOnly, setWasReadOnly] = useState(readOnly);
  if (wasReadOnly !== readOnly) {
    setWasReadOnly(readOnly);
    if (shouldCloseScreens(wasReadOnly, readOnly)) {
      setIsModalOpen(false);
      setViewingArmyId(null);
      setEditingArmyId(null);
    }
  }

  const handleCreateArmy = (formData: Omit<Army, 'id'>) => {
    if (armies.length < MAX_ARMIES) {
      // Functional updater — resolves against the latest committed armies
      // state rather than the `armies` prop closed over at render time, so
      // a concurrent update (e.g. a Delete Army click landing in the same
      // tick) isn't silently overwritten. See the same fix in
      // `onArmyUpdate` below and in `ArmyDetailTab.tsx:22-28`.
      // Every created or imported army gets a fresh id here (`withNewArmyId`), whatever the
      // form data carries.
      const created = withNewArmyId(formData);
      setArmies((prevArmies) =>
        prevArmies.length < MAX_ARMIES ? [...prevArmies, created] : prevArmies
      );
      setIsModalOpen(false);
    }
  };

  // A reload can turn read-only on while a screen is open: then the screens are not shown at all.
  const viewingArmy =
    viewingArmyId === null || !canView
      ? undefined
      : armies.find((army) => army.id === viewingArmyId);
  const editingArmy =
    editingArmyId === null || !canChange
      ? undefined
      : armies.find((army) => army.id === editingArmyId);

  if (viewingArmyId !== null && viewingArmy !== undefined) {
    return (
      <ArmyDetailTab
        army={viewingArmy}
        onBack={() => {
          setEditingArmyId(null);
          setViewingArmyId(null);
        }}
        // The Edit modal opened from the army screen is tracked here, by army id, so it closes
        // with the view and the notice names both.
        isEditing={editingArmyId === viewingArmy.id}
        onEditStart={() => setEditingArmyId(viewingArmy.id)}
        onEditEnd={() => setEditingArmyId(null)}
        onArmyUpdate={(update) => {
          // Resolve against the latest committed `armies` state (the
          // functional form of setArmies), not the `armies` prop closed
          // over at render time — otherwise N rapid updates collapse into
          // 1 because each one is computed from the same stale snapshot.
          setArmies((prevArmies) => {
            const prevArmy = prevArmies.find((a) => a.id === viewingArmyId);
            if (!prevArmy) return prevArmies;
            const updated = update(prevArmy);
            return prevArmies.map((a) => (a === prevArmy ? updated : a));
          });
        }}
      />
    );
  }

  return (
    <section className="mx-4 mt-4">
      <button
        onClick={() => setIsModalOpen(true)}
        disabled={!canCreate || armies.length >= MAX_ARMIES}
        title={canCreate ? undefined : READ_ONLY_REASON}
        className={`w-full px-6 py-3 rounded-lg font-bold text-lg transition-colors shadow-lg mb-4 ${
          !canCreate || armies.length >= MAX_ARMIES
            ? 'bg-gray-600 text-gray-400 cursor-not-allowed'
            : 'bg-green-600 text-black dark:text-black hover:bg-green-700'
        }`}
      >
        {canCreate && armies.length >= MAX_ARMIES
          ? `Army Limit Reached (${MAX_ARMIES})`
          : 'Create Army'}
      </button>

      {isModalOpen && canCreate && (
        <NewArmyModal
          isOpen={true}
          onClose={() => setIsModalOpen(false)}
          armyCount={armies.length}
          onSubmit={handleCreateArmy}
        />
      )}

      <div>
        {[...armies].reverse().map((army) => (
          <ArmyCard
            key={army.id}
            army={army}
            // Resolve against the army this card renders by its id, not a render-time
            // index, so several updates queued in one tick each hit their own army.
            onDelete={() => setArmies((prevArmies) => prevArmies.filter((a) => a.id !== army.id))}
            onView={() => {
              setEditingArmyId(null);
              setViewingArmyId(army.id);
            }}
            onEdit={() => setEditingArmyId(army.id)}
            readOnly={readOnly}
          />
        ))}
      </div>

      {editingArmyId !== null && editingArmy !== undefined && (
        <EditArmyModal
          key={editingArmy.id}
          isOpen={true}
          onClose={() => setEditingArmyId(null)}
          onSubmit={(updatedData) => {
            // Functional updater, same reasoning as handleCreateArmy/onDelete
            // above. Replace only the entry with the id this modal was opened for
            // (the id is kept: the form data has none); if it is gone, change nothing.
            const editedId = editingArmyId;
            setArmies((prevArmies) =>
              prevArmies.map((a) => (a.id === editedId ? applyArmyEdit(a, updatedData) : a))
            );
            setEditingArmyId(null);
          }}
          army={editingArmy}
        />
      )}
    </section>
  );
}

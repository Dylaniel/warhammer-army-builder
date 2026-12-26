'use client';

import { useState, Dispatch, SetStateAction } from 'react';
import ArmyCard from './ArmyCard';
import EditionToggle from './EditionToggle';
import { useArmyViewState } from '../hooks/useArmyViewState';
import NewArmyModal from './NewArmyModal';
import { Army, ArmyEdition } from '../types/army';
import ArmyDetailTab from './ArmyDetailTab';
import EditArmyModal from './EditArmyModal';
import { applyArmyEdit } from '../utils/armyForm';
import { withNewArmyId } from '../utils/armyId';
import { describeFullList, MAX_ARMIES } from '../utils/armyLimits';
import {
  armiesOfEdition,
  chooseEdition,
  findArmyInEdition,
  hiddenArmiesMessages,
  showAddedArmy,
} from '../utils/editionView';
import type { EditionViewState } from '../utils/editionView';
import { READ_ONLY_REASON, listPermissions, shouldCloseScreens } from '../utils/readOnlyList';
import ActionButton from './ActionButton';

interface OpenForgeTabProps {
  armies: Army[];
  setArmies: Dispatch<SetStateAction<Army[]>>;
  /** Changes only when another tab replaced the stored list. */
  replaceToken: number;
  /** Shows a notice on this tab (the army view or edit closed because another tab changed the army). */
  onNotice: (message: string) => void;
  /** The list is shown but nothing may change (task 8.31). */
  readOnly: boolean;
  /** The edition toggle's choice: only its armies are listed, opened and created. */
  edition: ArmyEdition;
  onEditionViewChange: Dispatch<SetStateAction<EditionViewState>>;
}

export default function OpenForgeTab({
  armies,
  setArmies,
  replaceToken,
  onNotice,
  readOnly,
  edition,
  onEditionViewChange,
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

  // A New Army card or Edit modal never carries over to the other edition.
  const [lastEdition, setLastEdition] = useState(edition);
  if (lastEdition !== edition) {
    setLastEdition(edition);
    setIsModalOpen(false);
    setEditingArmyId(null);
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
      // An imported file may be of the other edition: the toggle follows it.
      onEditionViewChange((view) => showAddedArmy(view, created));
    }
  };

  // A reload can turn read-only on while a screen is open: then the screens are not shown at all.
  const viewingArmy = canView ? findArmyInEdition(armies, viewingArmyId, edition) : undefined;
  const editingArmy = canChange ? findArmyInEdition(armies, editingArmyId, edition) : undefined;
  const fullList = describeFullList(armies);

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
      <EditionToggle
        edition={edition}
        onChoose={(next) => onEditionViewChange((view) => chooseEdition(view, next))}
      />
      <ActionButton
        variant="create"
        fullWidth
        onClick={() => {
          setEditingArmyId(null);
          setIsModalOpen(true);
        }}
        disabled={!canCreate || armies.length >= MAX_ARMIES}
        title={canCreate ? undefined : READ_ONLY_REASON}
        className="mb-4 py-3 text-base font-bold shadow-card dark:shadow-card-dark"
      >
        {canCreate && armies.length >= MAX_ARMIES
          ? `Army Limit Reached (${MAX_ARMIES})`
          : 'Create Army'}
      </ActionButton>
      {[...(fullList === null ? [] : [fullList]), ...hiddenArmiesMessages(armies)].map((line) => (
        <p key={line} className="mb-3 text-sm text-of-muted dark:text-of-muted-dark">
          {line}
        </p>
      ))}

      {isModalOpen && canCreate && (
        <NewArmyModal
          isOpen={true}
          onClose={() => setIsModalOpen(false)}
          armyCount={armies.length}
          edition={edition}
          onSubmit={handleCreateArmy}
        />
      )}

      <div>
        {armiesOfEdition(armies, edition)
          .reverse()
          .map((army) => (
            <ArmyCard
              key={army.id}
              army={army}
              // Resolve against the army this card renders by its id, not a render-time
              // index, so several updates queued in one tick each hit their own army.
              onDelete={() => setArmies((prevArmies) => prevArmies.filter((a) => a.id !== army.id))}
              onView={() => {
                setIsModalOpen(false);
                setEditingArmyId(null);
                setViewingArmyId(army.id);
              }}
              onEdit={() => {
                setIsModalOpen(false);
                setEditingArmyId(army.id);
              }}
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

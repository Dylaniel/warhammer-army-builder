import { useEffect, useRef, useState } from 'react';
import { Army } from '../types/army';

/**
 * Holds which army is being viewed (by list index) or edited (by object identity) and
 * closes them, with a visible notice, when the list is replaced from another tab.
 * `replaceToken` changes only on an external replace, never on a same-tab save.
 */
export function useArmyViewState(armies: Army[], replaceToken: number) {
  const [viewingArmyIndex, setViewingArmyIndex] = useState<number | null>(null);
  const [editingArmy, setEditingArmy] = useState<Army | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const lastToken = useRef(replaceToken);

  // Indexes can point at a different army after an external replace: drop the detail view.
  useEffect(() => {
    if (lastToken.current === replaceToken) return;
    lastToken.current = replaceToken;
    if (viewingArmyIndex !== null) {
      setViewingArmyIndex(null);
      setNotice('The armies were changed in another tab, so the army view was closed.');
    }
  }, [replaceToken, viewingArmyIndex]);

  // A stale index must not survive after the view falls back to the list.
  useEffect(() => {
    if (viewingArmyIndex !== null && !armies[viewingArmyIndex]) setViewingArmyIndex(null);
  }, [armies, viewingArmyIndex]);

  // If the army being edited is gone, close the modal and say so.
  useEffect(() => {
    if (editingArmy !== null && !armies.includes(editingArmy)) {
      setEditingArmy(null);
      setNotice(
        'The army you were editing was changed elsewhere, so the edit was closed and not saved.'
      );
    }
  }, [armies, editingArmy]);

  return { viewingArmyIndex, setViewingArmyIndex, editingArmy, setEditingArmy, notice, setNotice };
}

import { useEffect, useRef, useState } from 'react';
import { Army } from '../types/army';
import { decideArmyView, describeArmyViewClose } from './armyViewDecision';
import type { ArmyViewVerdict } from './armyViewDecision';

/**
 * Holds which army is being viewed or edited, both by army id, and closes one of them only when
 * its own army changed or is gone (`decideArmyView`). What closed is reported once, through
 * `onNotice` (`describeArmyViewClose`): the Edit modal opened from the army screen closes with
 * the view, and one message gives both reasons. The notice lives with the caller, not here, so it
 * survives a visit to another app tab (this hook's component is unmounted meanwhile).
 * `replaceToken` changes only on an external replace (another tab wrote), never on a same-tab
 * save, so a same-tab edit never closes either. After a replace an unrelated army changing, or
 * the same record reloaded as new objects, keeps both open.
 */
export function useArmyViewState(
  armies: Army[],
  replaceToken: number,
  onNotice: (message: string) => void
) {
  const [viewingArmyId, setViewingArmyId] = useState<string | null>(null);
  const [editingArmyId, setEditingArmyId] = useState<string | null>(null);
  const lastToken = useRef(replaceToken);
  // The list as of the previous run of the effect: the "before" of a replace.
  const lastArmies = useRef(armies);

  useEffect(() => {
    const before = lastArmies.current;
    lastArmies.current = armies;
    const replaced = lastToken.current !== replaceToken;
    lastToken.current = replaceToken;

    const view: ArmyViewVerdict =
      viewingArmyId === null ? 'keep' : decideArmyView(viewingArmyId, before, armies, replaced);
    const edit: ArmyViewVerdict =
      editingArmyId === null ? 'keep' : decideArmyView(editingArmyId, before, armies, replaced);
    if (view !== 'keep') setViewingArmyId(null);
    if (edit !== 'keep') setEditingArmyId(null);
    const message = describeArmyViewClose(view, edit, viewingArmyId === editingArmyId);
    if (message !== null) onNotice(message);
  }, [armies, replaceToken, viewingArmyId, editingArmyId, onNotice]);

  return { viewingArmyId, setViewingArmyId, editingArmyId, setEditingArmyId };
}

import { useEffect, useRef, useState } from 'react';
import { Army } from '../types/army';
import { decideArmyView } from './armyViewDecision';

const VIEW_CHANGED =
  'The army you were viewing was changed in another tab, so the view was closed.';
const VIEW_GONE = 'The army you were viewing was removed, so the view was closed.';
const EDIT_CHANGED =
  'The army you were editing was changed elsewhere, so the edit was closed and not saved.';
const EDIT_GONE = 'The army you were editing was removed, so the edit was closed and not saved.';

/**
 * Holds which army is being viewed or edited, both by army id, and closes one of them, with a
 * visible notice, only when its own army changed or is gone (`decideArmyView`).
 * `replaceToken` changes only on an external replace (another tab wrote), never on a same-tab
 * save, so a same-tab edit never closes either. After a replace an unrelated army changing, or
 * the same record reloaded as new objects, keeps both open.
 */
export function useArmyViewState(armies: Army[], replaceToken: number) {
  const [viewingArmyId, setViewingArmyId] = useState<string | null>(null);
  const [editingArmyId, setEditingArmyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const lastToken = useRef(replaceToken);
  // The list as of the previous run of the effect: the "before" of a replace.
  const lastArmies = useRef(armies);

  useEffect(() => {
    const before = lastArmies.current;
    lastArmies.current = armies;
    const replaced = lastToken.current !== replaceToken;
    lastToken.current = replaceToken;

    if (viewingArmyId !== null) {
      const verdict = decideArmyView(viewingArmyId, before, armies, replaced);
      if (verdict !== 'keep') {
        setViewingArmyId(null);
        setNotice(verdict === 'gone' ? VIEW_GONE : VIEW_CHANGED);
      }
    }
    if (editingArmyId !== null) {
      const verdict = decideArmyView(editingArmyId, before, armies, replaced);
      if (verdict !== 'keep') {
        setEditingArmyId(null);
        setNotice(verdict === 'gone' ? EDIT_GONE : EDIT_CHANGED);
      }
    }
  }, [armies, replaceToken, viewingArmyId, editingArmyId]);

  return { viewingArmyId, setViewingArmyId, editingArmyId, setEditingArmyId, notice, setNotice };
}

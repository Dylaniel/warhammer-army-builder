import { Army } from '../types/army';
import { saveArmiesToStorage } from './storedArmies';
import { getStorageUsageNotice } from './storageUsage';

/**
 * What the app knows about storage, between saves. `lastSaved` is the list most recently
 * written to, or read from, storage by this tab. `revertedTo` is set right after a refused
 * save has put `lastSaved` back on screen: that list must not be written again.
 */
export interface SaveTracker {
  lastSaved: Army[];
  revertedTo: Army[] | null;
}

export type SaveStep =
  | { kind: 'skipped'; tracker: SaveTracker }
  | { kind: 'saved'; tracker: SaveTracker; usageNotice: string | null }
  | { kind: 'reverted'; tracker: SaveTracker; armies: Army[]; message: string };

/**
 * Tracker for a list just read from storage (mount, or another tab's change). `unsaved` is true
 * when the load could not write what it built (the migration's `armies-v2` write was refused):
 * the list is then held as already "reverted to", so the save effect does not retry it at once
 * and replace the load's warning; the next change the user makes is saved as usual.
 */
export const trackerAfterLoad = (loaded: Army[], unsaved: boolean = false): SaveTracker => ({
  lastSaved: loaded,
  revertedTo: unsaved ? loaded : null,
});

/**
 * Shown when the browser refused a save. The `saveArmiesToStorage` message comes first
 * (storage may be full or blocked); this says what happened to the change and what helps.
 */
export const saveRefusedMessage = (reason: string): string =>
  `${reason} That change was undone, so what you see matches what is saved. Export or delete an army to free space.`;

/**
 * One run of the save effect, as a decision:
 * - `skipped`: `armies` is the list a refused save was just reverted to. Nothing is written,
 *   so a revert can never overwrite what another tab saved in the meantime, and the warning
 *   the revert showed stays. (Another tab's change arrives as a `storage` event, which
 *   reloads and resets the tracker.)
 * - `saved`: written, or storage already held the same text. Clears the warning, and
 *   carries the early-warning notice when storage is near its estimated limit.
 * - `reverted`: the browser refused the write. Storage is unchanged (a throwing `setItem`
 *   leaves the old value). The caller puts `armies` (the last saved list) back on screen.
 */
export const runSave = (storage: Storage, armies: Army[], tracker: SaveTracker): SaveStep => {
  if (tracker.revertedTo !== null && armies === tracker.revertedTo) {
    return { kind: 'skipped', tracker };
  }
  const reason = saveArmiesToStorage(storage, armies);
  if (reason === null) {
    return {
      kind: 'saved',
      tracker: { lastSaved: armies, revertedTo: null },
      usageNotice: getStorageUsageNotice(storage),
    };
  }
  return {
    kind: 'reverted',
    tracker: { lastSaved: tracker.lastSaved, revertedTo: tracker.lastSaved },
    armies: tracker.lastSaved,
    message: saveRefusedMessage(reason),
  };
};

/**
 * What a save step means for a pending "Clear All Armies" that also asks for the retained old
 * `armies` copy to go (task 8.32). The old copy may be removed only once the cleared list is
 * really saved: if the browser refused the write the armies come back, and the old copy must too
 * (it may be the only other copy). Whatever the step, the request is spent: a refused or skipped
 * save never leaves it pending to fire after some later, unrelated save.
 */
export const settleOldCopyRequest = (
  step: SaveStep,
  requested: boolean
): { removeOldCopy: boolean; requested: false } => ({
  removeOldCopy: requested && step.kind === 'saved',
  requested: false,
});

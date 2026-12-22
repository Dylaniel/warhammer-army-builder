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

/** Tracker for a list just read from storage (mount, or another tab's change). */
export const trackerAfterLoad = (loaded: Army[]): SaveTracker => ({
  lastSaved: loaded,
  revertedTo: null,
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

export interface AfterSaveOutcome {
  /** Next `saveError` state, or `undefined` to leave it unchanged. */
  saveError: string | null | undefined;
  /** List to restore on screen when the browser refused the save, else `null`. */
  revertArmies: Army[] | null;
  /** Usage notice from a successful save, or `undefined` when not a save. */
  usageNotice: string | null | undefined;
}

/** Turns a `runSave` step into the app's state updates. */
export const settleAfterSave = (step: SaveStep): AfterSaveOutcome => {
  if (step.kind === 'reverted') {
    return { saveError: step.message, revertArmies: step.armies, usageNotice: undefined };
  }
  if (step.kind === 'saved') {
    return { saveError: null, revertArmies: null, usageNotice: step.usageNotice };
  }
  return { saveError: undefined, revertArmies: null, usageNotice: undefined };
};

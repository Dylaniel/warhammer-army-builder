import { Army } from '../types/army';
import { toStoredArmy } from '../utils/storedArmyHydration';

/** What to do with an open army view or edit modal after the list changed. */
export type ArmyViewVerdict = 'keep' | 'changed' | 'gone';

/**
 * Pure decision behind `useArmyViewState`: should the view of army `id` stay open?
 * `before` is the list as it was the last time the hook looked, `after` the list now.
 *
 * - The army is not in `after`: `gone`.
 * - A same-tab change (`replaced` false): `keep`. The user's own edits never close the view.
 * - Another tab replaced the list (`replaced` true): `keep` only if the stored record is the same.
 *   A reload makes new objects (the armies are rebuilt from faction data), so the records are
 *   compared by value, not by identity. "The stored record" is what `toStoredArmy` gives, the
 *   army's own choices (task 6.19d): about 4 KB to serialise instead of the whole hydrated
 *   army with its datasheets, and exactly what another tab can have changed. A different
 *   record, or an army that wasn't in `before` at all, is `changed`.
 */
export const decideArmyView = (
  id: string,
  before: Army[],
  after: Army[],
  replaced: boolean
): ArmyViewVerdict => {
  const now = after.find((army) => army.id === id);
  if (now === undefined) return 'gone';
  if (!replaced) return 'keep';
  const was = before.find((army) => army.id === id);
  if (was === undefined) return 'changed';
  return JSON.stringify(toStoredArmy(was)) === JSON.stringify(toStoredArmy(now))
    ? 'keep'
    : 'changed';
};

import { Army } from '../types/army';

/** What to do with an open army view or edit modal after the list changed. */
export type ArmyViewVerdict = 'keep' | 'changed' | 'gone';

/**
 * Pure decision behind `useArmyViewState`: should the view of army `id` stay open?
 * `before` is the list as it was the last time the hook looked, `after` the list now.
 *
 * - The army is not in `after`: `gone`.
 * - A same-tab change (`replaced` false): `keep`. The user's own edits never close the view.
 * - Another tab replaced the list (`replaced` true): `keep` only if the stored record is the same.
 *   A reload makes new objects, so the records are compared by their serialised form, not by
 *   identity. A different record, or an army that wasn't in `before` at all, is `changed`.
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
  return JSON.stringify(was) === JSON.stringify(now) ? 'keep' : 'changed';
};

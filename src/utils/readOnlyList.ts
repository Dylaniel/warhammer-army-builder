/**
 * The read-only army list (task 8.31). When a load found armies it could read but could not make
 * the backup it needed (`LoadOutcome.readOnly`), the list is shown but nothing may change or be
 * written: saving stays blocked, and every action that would change an army or storage is off.
 * Pure: no I/O, no React, so the rules are tested here and the components only follow them.
 */
import type { Dispatch, SetStateAction } from 'react';
import type { Army } from '../types/army';

/** The one line shown above the list while it is read-only. */
export const READ_ONLY_LIST_NOTICE =
  "Saving is off because a backup of your stored armies couldn't be made; your armies are shown read-only.";

/** Why a disabled button is disabled (its title). */
export const READ_ONLY_REASON = 'Unavailable while saving is off (your armies are read-only).';

/** Shown on Profile when saving is blocked without the list being read-only (Clear All is off). */
export const SAVE_BLOCKED_CLEAR_NOTICE =
  'Saving is off because storage is unavailable or existing stored armies could not be read safely; Clear All Armies is unavailable.';

/** Why Clear All Armies is disabled (its title) when saving is blocked without read-only. */
export const SAVE_BLOCKED_CLEAR_REASON = 'Unavailable while saving is blocked.';

export interface ListPermissions {
  /** Create Army, and the import panel inside it. */
  canCreate: boolean;
  /** Edit and Delete on an army card, and every change on an army or unit screen. */
  canChange: boolean;
  /** "View Army": opens the army and unit screens, which only exist to change armies. */
  canView: boolean;
  /** Profile: Delete old copy and deleting a backup. Downloading stays on. */
  canDeleteStored: boolean;
  /** Profile: Clear All Armies (saves an empty list, then removes any retained old copy). */
  canClearAll: boolean;
}

/**
 * What the army list and Profile may do. Read-only turns off everything but looking and
 * downloading. When saving is blocked without read-only, Clear All Armies is off too (it waits
 * on saving the empty list), while Delete old copy and backup Delete stay enabled.
 */
export const listPermissions = (
  readOnly: boolean,
  saveBlocked: boolean = false
): ListPermissions => ({
  canCreate: !readOnly,
  canChange: !readOnly,
  canView: !readOnly,
  canDeleteStored: !readOnly,
  canClearAll: !readOnly && !saveBlocked,
});

/**
 * The visible notice on Profile explaining disabled actions (touch screens don't show `title`).
 * Read-only takes precedence over a plain blocked save.
 */
export const profileLockNotice = (readOnly: boolean, saveBlocked: boolean): string | null => {
  if (readOnly) return READ_ONLY_LIST_NOTICE;
  if (saveBlocked) return SAVE_BLOCKED_CLEAR_NOTICE;
  return null;
};

/** Why Clear All Armies is disabled (its `title`), or `undefined` when it is allowed. */
export const clearAllDisabledReason = (
  readOnly: boolean,
  saveBlocked: boolean
): string | undefined => {
  if (readOnly) return READ_ONLY_REASON;
  if (saveBlocked) return SAVE_BLOCKED_CLEAR_REASON;
  return undefined;
};

/**
 * Whether the open army screen, Edit modal and Create card must be closed after `readOnly`
 * changed from `wasReadOnly`. Only turning read-only on closes them: they cannot be used then,
 * and left set they would reappear on screen when a later reload turned read-only off (task 8.32).
 */
export const shouldCloseScreens = (wasReadOnly: boolean, readOnly: boolean): boolean =>
  !wasReadOnly && readOnly;

/**
 * Wraps the armies setter so that, while `isReadOnly()` is true, a call changes nothing. A button
 * that is stale or reached some way not thought of still cannot change the list. `isReadOnly` is
 * read at call time, so the guard follows a reload that turns read-only on or off.
 */
export const guardArmiesSetter = (
  setArmies: Dispatch<SetStateAction<Army[]>>,
  isReadOnly: () => boolean
): Dispatch<SetStateAction<Army[]>> => {
  return (action) => {
    if (isReadOnly()) return;
    setArmies(action);
  };
};

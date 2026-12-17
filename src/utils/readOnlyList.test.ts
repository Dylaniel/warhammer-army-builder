import { describe, expect, it, vi } from 'vitest';
import type { Army } from '../types/army';
import {
  guardArmiesSetter,
  listPermissions,
  READ_ONLY_LIST_NOTICE,
  shouldCloseScreens,
} from './readOnlyList';

describe('listPermissions', () => {
  it('allows everything when the list is not read-only', () => {
    expect(listPermissions(false)).toEqual({
      canCreate: true,
      canChange: true,
      canView: true,
      canDeleteStored: true,
    });
  });

  it('turns off create, change, view and stored-data deletion when read-only', () => {
    expect(listPermissions(true)).toEqual({
      canCreate: false,
      canChange: false,
      canView: false,
      canDeleteStored: false,
    });
  });
});

describe('shouldCloseScreens', () => {
  it('closes the screens only when read-only turns on', () => {
    expect(shouldCloseScreens(false, true)).toBe(true);
  });

  it('leaves them alone when read-only stays on, stays off, or turns off', () => {
    expect(shouldCloseScreens(true, true)).toBe(false);
    expect(shouldCloseScreens(false, false)).toBe(false);
    expect(shouldCloseScreens(true, false)).toBe(false);
  });
});

describe('guardArmiesSetter', () => {
  it('passes updates through while not read-only', () => {
    const set = vi.fn();
    const guarded = guardArmiesSetter(set, () => false);
    guarded([]);
    guarded((prev) => prev);
    expect(set).toHaveBeenCalledTimes(2);
  });

  it('drops every update, value or function, while read-only', () => {
    const set = vi.fn();
    const guarded = guardArmiesSetter(set, () => true);
    guarded([]);
    guarded((prev: Army[]) => prev);
    expect(set).not.toHaveBeenCalled();
  });

  it('reads the flag at call time, so a reload that clears it re-enables changes', () => {
    const set = vi.fn();
    let readOnly = true;
    const guarded = guardArmiesSetter(set, () => readOnly);
    guarded([]);
    readOnly = false;
    guarded([]);
    expect(set).toHaveBeenCalledTimes(1);
  });
});

describe('READ_ONLY_LIST_NOTICE', () => {
  it('says why saving is off and that the armies are read-only', () => {
    expect(READ_ONLY_LIST_NOTICE).toContain('backup');
    expect(READ_ONLY_LIST_NOTICE).toContain('read-only');
  });
});

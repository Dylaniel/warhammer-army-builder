import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import type { Army } from '../types/army';
import { FakeStorage } from './fakeStorage';
import { ARMIES_V2_KEY } from '../types/storedArmy';
import { serializeStoredArmies } from './storedArmies';
import {
  runSave,
  settleAfterSave,
  settleOldCopyRequest,
  trackerAfterLoad,
  type SaveStep,
} from './saveOutcome';
import { ARMIES_KEY, deleteLegacyArmies } from './storedArmies';

const army = (armyName: string, pad = 0): Army => ({
  id: `id-${armyName}`,
  armyName,
  faction: 'Orks',
  detachment: 'War Horde',
  points: 2000,
  characters: [],
  battleline: [],
  dedicatedTransports: [],
  otherDatasheets: [],
  alliedUnits: [],
  // Padding so a list can be made to outgrow a small quota.
  ...(pad > 0 ? { notes: 'x'.repeat(pad) } : {}),
});

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
});

/** A storage that already holds `saved`, with a tracker as the app has it after loading it. */
const loaded = (saved: Army[]) => {
  const storage = new FakeStorage();
  storage.setItem(ARMIES_V2_KEY, serializeStoredArmies(saved));
  storage.writes.length = 0;
  storage.setItemCalls.length = 0;
  return { storage, tracker: trackerAfterLoad(saved) };
};

describe('trackerAfterLoad', () => {
  it('starts a loaded list as saved, with nothing to revert to', () => {
    const list = [army('A')];
    expect(trackerAfterLoad(list)).toEqual({ lastSaved: list, revertedTo: null });
  });

  it('holds a list the load could not write as reverted-to, so the first run does not retry it', () => {
    // The migration's armies-v2 write was refused (task 6.19d): its warning must stay, and the
    // next change the user makes is saved normally.
    const list = [army('A')];
    const storage = new FakeStorage();
    const tracker = trackerAfterLoad(list, true);
    const first = runSave(storage, list, tracker);
    expect(first.kind).toBe('skipped');
    expect(storage.setItemCalls).toEqual([]);
    const next = runSave(storage, [army('A'), army('B')], tracker);
    expect(next.kind).toBe('saved');
    expect(storage.setItemCalls).toEqual([ARMIES_V2_KEY]);
  });
});

describe('runSave', () => {
  it('saves a changed list, remembers it as the last saved, and clears any revert', () => {
    const saved = [army('A')];
    const { storage, tracker } = loaded(saved);
    const next = [army('A'), army('B')];
    const step = runSave(storage, next, tracker);
    expect(step.kind).toBe('saved');
    expect(step.tracker).toEqual({ lastSaved: next, revertedTo: null });
    expect(storage.getItem(ARMIES_V2_KEY)).toBe(serializeStoredArmies(next));
  });

  it('reports no usage notice for a small storage', () => {
    const { storage, tracker } = loaded([army('A')]);
    const step = runSave(storage, [army('A'), army('B')], tracker);
    expect(step).toMatchObject({ kind: 'saved', usageNotice: null });
  });

  it('reports a usage notice, saying it is an estimate, when storage is near its limit', () => {
    const { storage, tracker } = loaded([army('A')]);
    storage.setItem('someone-elses-data', 'x'.repeat(4_100_000));
    const step = runSave(storage, [army('A'), army('B')], tracker);
    expect(step.kind).toBe('saved');
    if (step.kind !== 'saved') return;
    expect(step.usageNotice).toMatch(/estimate/i);
    expect(step.usageNotice).toContain('4.1M');
    expect(step.usageNotice).toContain('5M');
  });

  describe('when the browser refuses the save', () => {
    const lastSaved = [army('A')];
    const tooBig = [army('A'), army('B', 600)];
    const quotaFor = (saved: Army[]) =>
      serializeStoredArmies(saved).length + ARMIES_V2_KEY.length + 50;

    const refuse = () => {
      const { storage, tracker } = loaded(lastSaved);
      storage.quota = quotaFor(lastSaved);
      return { storage, tracker, step: runSave(storage, tooBig, tracker) };
    };

    it('reverts to the last saved list and warns that it was not saved', () => {
      const { step, tracker } = refuse();
      expect(step.kind).toBe('reverted');
      if (step.kind !== 'reverted') return;
      expect(step.armies).toBe(lastSaved);
      expect(step.tracker).toEqual({ lastSaved, revertedTo: lastSaved });
      expect(tracker.revertedTo).toBeNull();
      expect(step.message).toMatch(/could not be saved/i);
      expect(step.message).toMatch(/undone/i);
      expect(step.message).toMatch(/export or delete/i);
    });

    it('leaves the stored value unchanged and writes nothing partial', () => {
      const { storage } = refuse();
      expect(storage.getItem(ARMIES_V2_KEY)).toBe(serializeStoredArmies(lastSaved));
      expect(storage.setItemCalls).toEqual([ARMIES_V2_KEY]); // one refused attempt, nothing else
      expect(storage.writes.filter((w) => w.op !== 'setItem')).toEqual([]);
    });

    it('writes nothing when the save effect re-runs with the reverted list', () => {
      const { storage, step } = refuse();
      storage.setItemCalls.length = 0;
      const next = runSave(storage, lastSaved, step.tracker);
      expect(next.kind).toBe('skipped');
      expect(next.tracker).toBe(step.tracker);
      expect(storage.setItemCalls).toEqual([]);
    });

    it('does not overwrite another tab that saved after the revert target was captured', () => {
      const { storage, step } = refuse();
      const otherTab = JSON.stringify([army('From another tab')]);
      storage.quota = null;
      storage.setItem(ARMIES_V2_KEY, otherTab);
      storage.setItemCalls.length = 0;
      const next = runSave(storage, lastSaved, step.tracker);
      expect(next.kind).toBe('skipped');
      expect(storage.setItemCalls).toEqual([]);
      expect(storage.getItem(ARMIES_V2_KEY)).toBe(otherTab);
    });

    it('tries a new change again, and a later successful save clears the warning', () => {
      const { storage, step } = refuse();
      // The user frees space (here: the quota grows), and a new list is attempted.
      storage.quota = quotaFor(lastSaved) + 1000;
      const smaller = [army('A'), army('C')];
      const retry: SaveStep = runSave(storage, smaller, step.tracker);
      expect(retry.kind).toBe('saved'); // the component clears saveError on 'saved'
      expect(retry.tracker).toEqual({ lastSaved: smaller, revertedTo: null });
      expect(storage.getItem(ARMIES_V2_KEY)).toBe(serializeStoredArmies(smaller));
    });

    it('keeps refusing, and keeps the last saved list, while the change still does not fit', () => {
      const { storage, step } = refuse();
      const stillTooBig = [army('A'), army('D', 700)];
      const again = runSave(storage, stillTooBig, step.tracker);
      expect(again.kind).toBe('reverted');
      if (again.kind !== 'reverted') return;
      expect(again.armies).toBe(lastSaved);
      expect(storage.getItem(ARMIES_V2_KEY)).toBe(serializeStoredArmies(lastSaved));
    });
  });

  it("after loading another tab's data, the same list counts as saved without a write", () => {
    const fromOtherTab = [army('Other')];
    const { storage, tracker } = loaded(fromOtherTab);
    const step = runSave(storage, fromOtherTab, tracker);
    expect(step.kind).toBe('saved');
    expect(storage.setItemCalls).toEqual([]);
  });
});

describe('settleOldCopyRequest (Clear All and the retained old copy, task 8.32)', () => {
  // The app's save effect, reduced: save the cleared list, then remove the old copy only if asked
  // and only if the save went through.
  const clearAll = (storage: FakeStorage, tracker: ReturnType<typeof trackerAfterLoad>) => {
    const step = runSave(storage, [], tracker);
    const settled = settleOldCopyRequest(step, true);
    if (settled.removeOldCopy) deleteLegacyArmies(storage);
    return { step, settled };
  };

  it('removes the old copy once the cleared list is saved', () => {
    const { storage, tracker } = loaded([army('A')]);
    storage.setItem(ARMIES_KEY, '[{"old":true}]');
    const { step, settled } = clearAll(storage, tracker);
    expect(step.kind).toBe('saved');
    expect(settled).toEqual({ removeOldCopy: true, requested: false });
    expect(storage.getItem(ARMIES_KEY)).toBeNull();
    expect(storage.getItem(ARMIES_V2_KEY)).toBe(serializeStoredArmies([]));
  });

  it('keeps the old copy when the save is refused (the armies come back)', () => {
    const saved = [army('A')];
    const { storage, tracker } = loaded(saved);
    storage.setItem(ARMIES_KEY, '[{"old":true}]');
    storage.failSet = (key) => key === ARMIES_V2_KEY;
    const { step, settled } = clearAll(storage, tracker);
    expect(step.kind).toBe('reverted');
    expect(settled).toEqual({ removeOldCopy: false, requested: false });
    expect(storage.getItem(ARMIES_KEY)).toBe('[{"old":true}]');
    expect(storage.getItem(ARMIES_V2_KEY)).toBe(serializeStoredArmies(saved));
  });

  it('keeps the old copy when the save is skipped, and drops the request', () => {
    const list = [army('A')];
    const step = runSave(new FakeStorage(), list, trackerAfterLoad(list, true));
    expect(step.kind).toBe('skipped');
    expect(settleOldCopyRequest(step, true)).toEqual({ removeOldCopy: false, requested: false });
  });

  it('removes nothing when no clear was requested, even after a successful save', () => {
    const { storage, tracker } = loaded([army('A')]);
    const step = runSave(storage, [army('A'), army('B')], tracker);
    expect(step.kind).toBe('saved');
    expect(settleOldCopyRequest(step, false)).toEqual({ removeOldCopy: false, requested: false });
  });

  it('removes the old copy when clearing an already empty list that still has one', () => {
    const { storage, tracker } = loaded([]);
    storage.setItem(ARMIES_KEY, '[{"old":true}]');
    const { step, settled } = clearAll(storage, tracker);
    expect(step.kind).toBe('saved');
    expect(settled.removeOldCopy).toBe(true);
    expect(storage.getItem(ARMIES_KEY)).toBeNull();
  });

  it('keeps the old copy when the saved list is not empty (another change landed in the same render)', () => {
    const { storage, tracker } = loaded([army('A')]);
    storage.setItem(ARMIES_KEY, '[{"old":true}]');
    const step = runSave(storage, [army('B')], tracker);
    expect(step.kind).toBe('saved');
    expect(settleOldCopyRequest(step, true)).toEqual({ removeOldCopy: false, requested: false });
    expect(storage.getItem(ARMIES_KEY)).toBe('[{"old":true}]');
  });
});

describe('settleAfterSave (after-save error and state decisions, task 8.32)', () => {
  it('keeps an old-copy delete failure visible in oldCopyError and does not route it into saveError', () => {
    const { storage, tracker } = loaded([army('A')]);
    storage.setItem(ARMIES_KEY, '[{"old":true}]');
    const step = runSave(storage, [], tracker);
    expect(step.kind).toBe('saved');
    const settled = settleOldCopyRequest(step, true);
    expect(settled.removeOldCopy).toBe(true);

    // Simulate removeItem throwing while armies-v2 already saved cleanly.
    vi.spyOn(storage, 'removeItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    const failure = deleteLegacyArmies(storage);
    expect(failure).not.toBeNull();

    const after = settleAfterSave(step, { attempted: settled.removeOldCopy, failure });
    expect(after.saveError).toBeNull();
    expect(after.oldCopyError).toBe(failure);
    expect(after.revertArmies).toBeNull();
    expect(after.finishMigration).toBe(true);
  });

  it('clears both saveError and oldCopyError when the cleared save and old-copy delete succeed', () => {
    const { storage, tracker } = loaded([army('A')]);
    storage.setItem(ARMIES_KEY, '[{"old":true}]');
    const step = runSave(storage, [], tracker);
    const settled = settleOldCopyRequest(step, true);
    const failure = deleteLegacyArmies(storage);
    expect(failure).toBeNull();

    const after = settleAfterSave(step, { attempted: settled.removeOldCopy, failure });
    expect(after.saveError).toBeNull();
    expect(after.oldCopyError).toBeNull();
  });

  it('leaves oldCopyError untouched on an unrelated save', () => {
    const { storage, tracker } = loaded([army('A')]);
    const step = runSave(storage, [army('A'), army('B')], tracker);
    const after = settleAfterSave(step);
    expect(after.saveError).toBeNull();
    expect(after.oldCopyError).toBeUndefined();
    expect(after.finishMigration).toBe(true);
  });

  it('sets saveError and revertArmies when the save was refused', () => {
    const saved = [army('A')];
    const { storage, tracker } = loaded(saved);
    storage.failSet = (key) => key === ARMIES_V2_KEY;
    const step = runSave(storage, [], tracker);
    expect(step.kind).toBe('reverted');
    if (step.kind !== 'reverted') return;

    const after = settleAfterSave(step);
    expect(after.saveError).toBe(step.message);
    expect(after.oldCopyError).toBeUndefined();
    expect(after.revertArmies).toBe(saved);
    expect(after.finishMigration).toBe(false);
    expect(after.usageNotice).toBeUndefined();
  });

  it('leaves state untouched when the save was skipped', () => {
    const list = [army('A')];
    const step = runSave(new FakeStorage(), list, trackerAfterLoad(list, true));
    expect(step.kind).toBe('skipped');

    expect(settleAfterSave(step)).toEqual({
      saveError: undefined,
      oldCopyError: undefined,
      revertArmies: null,
      finishMigration: false,
      usageNotice: undefined,
    });
  });
});

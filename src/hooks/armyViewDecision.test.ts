import { describe, expect, it } from 'vitest';
import type { Army, Unit } from '../types/army';
import { createRealDataLoader, HAS_REAL_DATA } from '../utils/testRealData';
import { hydrateArmies, toStoredArmy } from '../utils/storedArmyHydration';
import { createArmyUnit } from '../utils/unitUtils';
import { decideArmyView, describeArmyViewClose } from './armyViewDecision';

const army = (id: string, extra: Partial<Army> = {}): Army => ({
  id,
  armyName: `Army ${id}`,
  edition: '10th',
  faction: 'Orks',
  detachment: 'War Horde',
  points: 2000,
  characters: [],
  battleline: [],
  dedicatedTransports: [],
  otherDatasheets: [],
  alliedUnits: [],
  ...extra,
});

/** A reload makes new objects with the same content. */
const reloaded = (armies: Army[]): Army[] => JSON.parse(JSON.stringify(armies)) as Army[];

describe('decideArmyView after another tab replaced the list', () => {
  it('keeps the view open when the army has the same content in new objects', () => {
    const before = [army('a'), army('b')];
    const after = reloaded(before);
    expect(after[0]).not.toBe(before[0]);
    expect(decideArmyView('a', before, after, true)).toBe('keep');
  });

  it('closes the view when its army changed', () => {
    const before = [army('a'), army('b')];
    const after = [army('a', { armyName: 'Renamed' }), army('b')];
    expect(decideArmyView('a', before, after, true)).toBe('changed');
  });

  it('closes the view when a unit inside its army changed', () => {
    const before = [army('a')];
    const unit = { id: 'u1', name: 'Squad' } as unknown as Army['battleline'][number];
    expect(decideArmyView('a', before, [army('a', { battleline: [unit] })], true)).toBe('changed');
  });

  it('closes the view when its army is gone', () => {
    expect(decideArmyView('a', [army('a'), army('b')], [army('b')], true)).toBe('gone');
  });

  it('keeps the view when only an unrelated army changed, was added or was removed', () => {
    const before = [army('a'), army('b'), army('c')];
    const after = [army('b', { points: 500 }), army('a'), army('d')];
    expect(decideArmyView('a', before, after, true)).toBe('keep');
  });

  it('keeps the view when the army moved position', () => {
    const before = [army('a'), army('b')];
    expect(decideArmyView('b', before, [before[1], before[0]], true)).toBe('keep');
  });

  it('treats an army that was not in the earlier list as changed', () => {
    expect(decideArmyView('a', [], [army('a')], true)).toBe('changed');
  });
});

describe('decideArmyView without a replace (same-tab changes)', () => {
  it('never closes the view for a same-tab edit of its own army', () => {
    const before = [army('a')];
    expect(decideArmyView('a', before, [army('a', { armyName: 'Edited here' })], false)).toBe(
      'keep'
    );
  });

  it('closes only when the army no longer exists', () => {
    expect(decideArmyView('a', [army('a')], [], false)).toBe('gone');
  });
});

describe.runIf(HAS_REAL_DATA)(
  'decideArmyView with armies that were rebuilt from faction data (task 6.19d)',
  () => {
    const real = createRealDataLoader();
    const withUnits = async (): Promise<Army[]> => {
      const sheets: Unit[] = await real.loadRoster('Orks', '10th');
      const sheet = sheets.find((u) => u.id === 'beast-snagga-boyz') as Unit;
      const boyz: Unit = createArmyUnit(sheet);
      return [army('a', { battleline: [boyz] }), army('b')];
    };
    const reload = async (armies: Army[]): Promise<Army[]> =>
      (await hydrateArmies(armies.map(toStoredArmy), real.loadRoster)).armies;

    it('keeps the view open after an asynchronous reload that rebuilt the same army', async () => {
      const before = await withUnits();
      const after = await reload(before);
      expect(after[0].battleline[0]).not.toBe(before[0].battleline[0]);
      expect(decideArmyView('a', before, after, true)).toBe('keep');
    });

    it('closes the view when the other tab changed a unit count', async () => {
      const before = await withUnits();
      const changed = before.map(toStoredArmy);
      changed[0].battleline[0] = {
        ...changed[0].battleline[0],
        composition: { ...changed[0].battleline[0].composition, 'beast-snagga-boy': 19 },
      };
      const after = (await hydrateArmies(changed, real.loadRoster)).armies;
      expect(decideArmyView('a', before, after, true)).toBe('changed');
    });

    it('compares the stored record: a price that follows new data is not a change to the army', async () => {
      const before = await withUnits();
      const after = await reload(before);
      after[0].battleline[0] = { ...after[0].battleline[0], totalPoints: 1 };
      expect(decideArmyView('a', before, after, true)).toBe('keep');
    });
  }
);

describe('describeArmyViewClose (one notice for what closed)', () => {
  it('says nothing when nothing closed', () => {
    expect(describeArmyViewClose('keep', 'keep', false)).toBeNull();
    expect(describeArmyViewClose('keep', 'keep', true)).toBeNull();
  });

  it('describes a view that closed, or an edit that closed, alone', () => {
    expect(describeArmyViewClose('changed', 'keep', false)).toBe(
      'The army you were viewing was changed in another tab, so the view was closed.'
    );
    expect(describeArmyViewClose('gone', 'keep', false)).toBe(
      'The army you were viewing was removed, so the view was closed.'
    );
    expect(describeArmyViewClose('keep', 'changed', false)).toBe(
      'The army you were editing was changed elsewhere, so the edit was closed and not saved.'
    );
    expect(describeArmyViewClose('keep', 'gone', false)).toBe(
      'The army you were editing was removed, so the edit was closed and not saved.'
    );
  });

  it('gives one sentence with both reasons when the view and its Edit modal close together', () => {
    const changed = describeArmyViewClose('changed', 'changed', true) ?? '';
    expect(changed).toContain('viewing and editing');
    expect(changed).toContain('the view was closed');
    expect(changed).toContain('the edit was closed and not saved');
    const gone = describeArmyViewClose('gone', 'gone', true) ?? '';
    expect(gone).toContain('removed');
    expect(gone).toContain('the edit was closed and not saved');
  });

  it('joins both messages when the reasons or the armies differ, so neither is lost', () => {
    const different = describeArmyViewClose('changed', 'gone', true) ?? '';
    expect(different).toContain('viewing was changed');
    expect(different).toContain('editing was removed');
    const otherArmy = describeArmyViewClose('changed', 'changed', false) ?? '';
    expect(otherArmy).toContain('viewing was changed');
    expect(otherArmy).toContain('editing was changed');
  });
});

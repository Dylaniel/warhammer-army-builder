import { describe, expect, it } from 'vitest';
import type { Army } from '../types/army';
import { decideArmyView } from './armyViewDecision';

const army = (id: string, extra: Partial<Army> = {}): Army => ({
  id,
  armyName: `Army ${id}`,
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

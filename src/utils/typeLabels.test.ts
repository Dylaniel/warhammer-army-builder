import { describe, expect, it } from 'vitest';
import type { ModelGroup, Unit } from '../types/army';
import { getTypeLabels } from './typeLabels';
import { HAS_REAL_DATA, loadRealFactionSync } from './testRealData';

const stats = {
  movement: 6,
  toughness: 4,
  save: '3+',
  wounds: 2,
  leadership: '6+',
  objectiveControl: 2,
};

const group = (id: string, name: string, typeId?: string, typeName?: string): ModelGroup => ({
  id,
  name,
  category: 'follower',
  stats,
  minQuantity: 0,
  maxQuantity: 5,
  availableOptions: [],
  equippedWargear: [],
  ...(typeId === undefined ? {} : { typeId, typeName }),
});

const find = (roster: unknown, id: string): Unit =>
  (roster as Unit[]).find((u) => u.id === id) as Unit;

describe('getTypeLabels', () => {
  it.runIf(HAS_REAL_DATA)('uses the type name, once per type, for a real unit', () => {
    const spaceMarines = loadRealFactionSync('space-marines');
    const labels = getTypeLabels(find(spaceMarines, 'sternguard-veteran-squad'));
    expect(labels).toEqual({
      'sternguard-veteran': 'Sternguard Veteran',
      'sternguard-veteran-sergeant': 'Sternguard Veteran Sergeant',
    });
  });

  it.runIf(HAS_REAL_DATA)(
    'tells the two Kill Team Heavy Intercessor types of the Indomitor Kill Team apart',
    () => {
      const agentsOfTheImperium = loadRealFactionSync('agents-of-the-imperium');
      const labels = getTypeLabels(find(agentsOfTheImperium, 'indomitor-kill-team-legends'));
      expect(labels['kill-team-heavy-intercessor']).toBe('Kill Team Heavy Intercessor');
      expect(labels['kill-team-heavy-intercessor-2']).toBe('Kill Team Heavy Intercessor (2)');
    }
  );

  it('numbers a third type of the same name, and skips a name that is already taken', () => {
    const unit = {
      modelGroups: {
        a: group('a', 'A', 't1', 'Guard'),
        b: group('b', 'B', 't2', 'Guard'),
        c: group('c', 'C', 't3', 'Guard'),
        d: group('d', 'D', 't4', 'Guard (2)'),
      },
    };
    const labels = getTypeLabels(unit);
    expect(labels).toEqual({ t1: 'Guard', t2: 'Guard (2)', t3: 'Guard (3)', t4: 'Guard (2) (2)' });
  });

  it('labels a group without typeId by its own name', () => {
    expect(getTypeLabels({ modelGroups: { a: group('a', 'Lone Wolf') } })).toEqual({
      a: 'Lone Wolf',
    });
    expect(getTypeLabels({ modelGroups: undefined })).toEqual({});
  });
});

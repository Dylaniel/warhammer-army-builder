import { describe, expect, it } from 'vitest';

import type { ModelGroup, Unit, WargearChoiceGroup, WargearOption } from '@/types/army';
import { collectFindings, introducesUnpicked, introducesViolation } from './typeFindings';
import type { Finding } from './typeFindings';

const over = (groupId: string, count: number, limit: number): Finding => ({
  kind: 'modelsOver',
  groupId,
  count,
  limit,
});
const under = (groupId: string, count: number, limit: number): Finding => ({
  kind: 'modelsUnder',
  groupId,
  count,
  limit,
});
const choose = (groupId: string, missing: number, choiceGroupId = 'weapon'): Finding => ({
  kind: 'choose',
  groupId,
  choiceGroupId,
  missing,
});
const groupOver = (groupId: string, total: number, limit: number): Finding => ({
  kind: 'groupOver',
  groupId,
  choiceGroupId: 'weapon',
  total,
  limit,
});
const optionOver = (groupId: string, optionId: string, count: number, limit: number): Finding => ({
  kind: 'optionOver',
  groupId,
  optionId,
  count,
  limit,
});
const unitOver = (optionId: string, count: number, limit: number): Finding => ({
  kind: 'unitOptionOver',
  optionId,
  count,
  limit,
});

describe('introducesViolation', () => {
  it('allows no change, an empty state and a state that got better', () => {
    expect(introducesViolation([], [])).toBe(false);
    expect(introducesViolation([over('a', 3, 2)], [over('a', 3, 2)])).toBe(false);
    expect(introducesViolation([over('a', 3, 2)], [])).toBe(false);
  });

  it('allows a violation that shrinks', () => {
    expect(introducesViolation([over('a', 5, 2)], [over('a', 3, 2)])).toBe(false);
    expect(introducesViolation([under('a', 1, 4)], [under('a', 3, 4)])).toBe(false);
  });

  it('refuses a violation that grows, over or under', () => {
    expect(introducesViolation([over('a', 3, 2)], [over('a', 4, 2)])).toBe(true);
    expect(introducesViolation([under('a', 3, 4)], [under('a', 2, 4)])).toBe(true);
    // The limit moving counts as well as the count: 3 over 2 became 3 over 1.
    expect(introducesViolation([over('a', 3, 2)], [over('a', 3, 1)])).toBe(true);
  });

  it('refuses a new violation of any kind', () => {
    expect(introducesViolation([], [over('a', 3, 2)])).toBe(true);
    expect(introducesViolation([], [under('a', 0, 1)])).toBe(true);
    expect(introducesViolation([], [groupOver('a', 2, 1)])).toBe(true);
    expect(introducesViolation([], [optionOver('a', 'x', 2, 1)])).toBe(true);
    expect(introducesViolation([], [unitOver('x', 2, 1)])).toBe(true);
    // Another group's violation is a new one even when this group's shrank.
    expect(introducesViolation([over('a', 5, 2)], [over('a', 3, 2), over('b', 2, 1)])).toBe(true);
  });

  it('keeps each key apart: two groups never net out', () => {
    expect(introducesViolation([over('a', 3, 2), over('b', 2, 1)], [over('a', 2, 2)])).toBe(false);
    expect(
      introducesViolation([over('a', 4, 2), over('b', 2, 1)], [over('a', 2, 2), over('b', 4, 1)])
    ).toBe(true);
    expect(introducesViolation([optionOver('a', 'x', 2, 1)], [optionOver('a', 'y', 2, 1)])).toBe(
      true
    );
  });

  it('does not count an unpicked choice as a limit violation', () => {
    expect(introducesViolation([], [choose('a', 2)])).toBe(false);
  });
});

describe('introducesUnpicked', () => {
  it('refuses a required choice newly unpicked, and one that grows (1 missing to 2)', () => {
    expect(introducesUnpicked([], [choose('a', 1)])).toBe(true);
    expect(introducesUnpicked([choose('a', 1)], [choose('a', 2)])).toBe(true);
    expect(introducesUnpicked([choose('a', 1)], [choose('a', 1), choose('b', 1)])).toBe(true);
    expect(introducesUnpicked([choose('a', 1)], [choose('a', 1, 'melee')])).toBe(true);
  });

  it('allows one that stays, shrinks or goes', () => {
    expect(introducesUnpicked([choose('a', 2)], [choose('a', 2)])).toBe(false);
    expect(introducesUnpicked([choose('a', 2)], [choose('a', 1)])).toBe(false);
    expect(introducesUnpicked([choose('a', 2)], [])).toBe(false);
    expect(introducesUnpicked([], [])).toBe(false);
  });

  it('ignores limit violations', () => {
    expect(introducesUnpicked([], [over('a', 3, 2), groupOver('a', 2, 1)])).toBe(false);
  });
});

describe('collectFindings on a fixture', () => {
  const STATS = {
    movement: 6,
    toughness: 4,
    save: '3+',
    wounds: 2,
    leadership: '6+',
    objectiveControl: 1,
  };
  const options: WargearOption[] = ['a', 'b'].map((id) => ({
    id,
    description: id,
    name: id.toUpperCase(),
    groupId: 'weapon',
  }));
  const group: WargearChoiceGroup = {
    id: 'weapon',
    name: 'Weapon',
    min: 1,
    max: 1,
    defaultOptionIds: [],
  };
  const trooper: ModelGroup = {
    id: 'trooper',
    name: 'Trooper',
    category: 'follower',
    stats: STATS,
    minQuantity: 1,
    maxQuantity: 3,
    availableOptions: options,
    equippedWargear: [],
    wargearGroups: [group],
    typeId: 'trooper',
    typeName: 'Trooper',
  };
  const unit: Unit = {
    id: 'fixture',
    name: 'Fixture',
    faction: 'Test',
    role: 'TROOPS',
    basePoints: 10,
    stats: STATS,
    options: [],
    weapons: [],
    abilities: [],
    modelGroups: { trooper },
  };

  it('reports every kind and nothing for a legal state', () => {
    expect(collectFindings(unit, { trooper: 2 }, { trooper: { a: 1, b: 1 } })).toEqual([]);
    // One pick per model is within the group's cap of 1 per model; only the count is over.
    expect(collectFindings(unit, { trooper: 5 }, { trooper: { a: 5 } })).toEqual([
      over('trooper', 5, 3),
    ]);
    expect(collectFindings(unit, { trooper: 2 }, { trooper: { a: 3 } })).toEqual([
      groupOver('trooper', 3, 2),
    ]);
    expect(collectFindings(unit, { trooper: 0 }, undefined)).toEqual([under('trooper', 0, 1)]);
    expect(collectFindings(unit, { trooper: 2 }, undefined)).toEqual([choose('trooper', 2)]);
  });

  it('the boundary of each judge on real findings: one more pick is a worse group', () => {
    const before = collectFindings(unit, { trooper: 3 }, { trooper: { a: 4 } });
    const same = collectFindings(unit, { trooper: 3 }, { trooper: { a: 4 } });
    const worse = collectFindings(unit, { trooper: 3 }, { trooper: { a: 5 } });
    const better = collectFindings(unit, { trooper: 3 }, { trooper: { a: 3 } });
    expect(introducesViolation(before, same)).toBe(false);
    expect(introducesViolation(before, worse)).toBe(true);
    expect(introducesViolation(before, better)).toBe(false);
    const unpicked = collectFindings(unit, { trooper: 3 }, { trooper: { a: 1 } });
    const more = collectFindings(unit, { trooper: 3 }, undefined);
    expect(introducesUnpicked(unpicked, more)).toBe(true);
    expect(introducesUnpicked(more, unpicked)).toBe(false);
  });
});

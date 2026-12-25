import { describe, expect, it } from 'vitest';

import type { Unit } from '../../src/types/army';
import { composeChapterRoster } from '../../src/utils/chapterRoster';
import { effectiveGroupBounds } from '../../src/utils/wargearLimits';
import { effectiveWargear, getWargearWarnings } from '../../src/utils/wargearSelection';
import type { WargearCounts } from '../../src/utils/wargearSelection';
import type { XmlNode } from './common';
import { unusedCrucibleRows } from './crucible';
import { chapterCopies } from './crucibleChapters';
import {
  HERO,
  build,
  category,
  condition,
  datasheetOf,
  entry,
  group,
  hiddenIf,
  ids,
  melee,
  most,
  pick,
  ranged,
  wrap,
} from './crucibleFixture';
import type { Built } from './crucibleFixture';

/* A character with chapters, a bike, loose weapons and Dreadnought arms: made-up BSData. */

const chapters = group(
  'g-chap',
  'Chapter',
  entry('ch-red', 'Red Chapter', {
    modifiers: hiddenIf(condition('notInstanceOf', 'cat-red', 'primary-catalogue')),
  })
);
const onlyRed = hiddenIf(condition('lessThan', 'ch-red', 'root-entry'));
const stick = group('g-weapons', 'Weapons', group('g-melee', 'Melee weapons', melee('w-stick', 'Stick')));

const bounds = (built: Built, picks: WargearCounts | undefined, groupId: string): { min: number; max: number | null } | undefined =>
  effectiveGroupBounds(built.unit, HERO, groupId, {
    composition: built.composition,
    wargear: effectiveWargear(built.unit, built.composition, picks),
  });

/** The app's warnings that name the group. */
const warnings = (built: Built, picks: WargearCounts | undefined, groupName: string): string[] =>
  getWargearWarnings(built.unit, built.composition, picks).filter((w) =>
    w.toLowerCase().includes(groupName.toLowerCase())
  );

const groupIds = (built: Built): string[] => built.unit.modelGroups?.[HERO].wargearGroups?.map((g) => g.id) ?? [];

describe('a chapter', () => {
  const sheet = datasheetOf(
    chapters +
      group('g-abl', 'Abilities', entry('a-plain', 'Plain Trick') + entry('a-red', 'Red Trick', { modifiers: onlyRed })) +
      stick
  );

  it('opens its picks in its own catalogue only, and is no pick itself', () => {
    expect(ids(build(sheet))).toEqual(['abilities-plain-trick', 'melee-weapons-stick']);
    const red = build(sheet, { catalogueId: 'cat-red' });
    expect(ids(red)).toEqual(['abilities-plain-trick', 'abilities-red-trick', 'melee-weapons-stick']);
    expect(groupIds(red)).toEqual(['abilities', 'melee-weapons']);
  });

  it('counts a keyword of the whole army as not taken', () => {
    const limited = datasheetOf(
      group(
        'g-abl',
        'Abilities',
        entry('a-lone', 'Lone Trick', { modifiers: hiddenIf(condition('atLeast', 'c-army', 'roster')) })
      ) + stick
    );
    expect(ids(build(limited))).toContain('abilities-lone-trick');
  });

  it('asks for one of several keywords where print does', () => {
    const rule = { slot: 'abilities' as const, name: 'Red Trick', needsAny: ['Mounted', 'Psyker'] };
    const built = build(
      datasheetOf(
        chapters +
          group('g-spec', 'Specialisms', entry('s-mind', 'Third Eye', { modifiers: category('add', 'c-psy') })) +
          group('g-abl', 'Abilities', entry('a-red', 'Red Trick', { modifiers: onlyRed })) +
          stick
      ),
      { catalogueId: 'cat-red', section: { page: [rule] } }
    );
    expect(most(built, undefined, 'abilities-red-trick')).toBe(0);
    expect(most(built, pick(built, ['specialisms-third-eye']), 'abilities-red-trick')).toBeNull();
  });
});

describe("a chapter's copy", () => {
  const sheets = {
    hero: datasheetOf(
      chapters +
        group('g-abl', 'Abilities', entry('a-plain', 'Plain Trick') + entry('a-red', 'Red Trick', { modifiers: onlyRed })) +
        stick
    ),
    plain: datasheetOf(chapters + stick),
  };
  const unitOf = (id: string, faction: string, built: Built): Unit =>
    ({ id, name: id, faction, modelGroups: built.unit.modelGroups }) as Unit;
  const base = (['hero', 'plain'] as const).map((id) => ({
    datasheet: { id } as XmlNode,
    unit: unitOf(id, 'Base', build(sheets[id])),
  }));
  /** The chapter catalogue gives a unit its own id suffix, as a second build would. */
  const inRed = (datasheet: XmlNode): Unit => {
    const id = datasheet['id'] as 'hero' | 'plain';
    return unitOf(id + '-2', 'Red', build(sheets[id], { catalogueId: 'cat-red' }));
  };

  it('is written under the base id only where it differs, and takes the base place', () => {
    const copies = chapterCopies(base, [], [], inRed);
    expect(copies.map((unit) => unit.id)).toEqual(['hero']);
    const roster = composeChapterRoster(base.map((b) => b.unit), copies, [], 'Red');
    expect(roster.map((unit) => unit.id).sort()).toEqual(['hero', 'plain']);
    const hero = roster.find((unit) => unit.id === 'hero');
    expect(hero?.modelGroups?.[HERO].availableOptions.map((o) => o.name)).toContain('Red Trick');
    expect(base[0].unit.modelGroups?.[HERO].availableOptions.map((o) => o.name)).not.toContain('Red Trick');
  });

  it('is written where only the abilities differ', () => {
    const vow = [{ name: 'Red Vow', description: 'Made up.' }];
    const same = base.filter((b) => b.unit.id === 'plain');
    const red = (datasheet: XmlNode): Unit => ({ ...inRed(datasheet), abilities: vow });
    expect(chapterCopies(same, [], [], inRed)).toEqual([]);
    expect(chapterCopies(same, [], [], red).map((unit) => unit.abilities)).toEqual([vow]);
  });

  it('is left out for a unit the chapter cannot take', () => {
    expect(chapterCopies(base, ['hero'], [], inRed)).toEqual([]);
  });

  it('never doubles a unit of the chapter file', () => {
    expect(() => chapterCopies(base, [], [base[0].unit], inRed)).toThrow(/already has a unit hero/);
  });
});

describe('the weapon a bike brings', () => {
  const needsBike = hiddenIf(condition('lessThan', 's-bike', 'parent'));
  const sheet = datasheetOf(
    group('g-spec', 'Specialisms', entry('s-bike', 'Bike', { modifiers: category('add', 'c-mnt') })) +
      group(
        'g-weapons',
        'Weapons',
        group(
          'g-ranged',
          'Ranged weapons',
          ranged('r-a', 'Alpha') +
            group('g-bike', 'Bike Weapons', ranged('r-talon', 'Talon') + ranged('r-lob', 'Lobber', { modifiers: needsBike }))
        ) + group('g-melee', 'Melee weapons', melee('w-stick', 'Stick'))
      )
  );
  const built = build(sheet, {
    section: {
      once: ['Lobber'],
      broughtChoice: { slot: 'ravenwing-weapons', subgroup: 'Bike Weapons', with: 'Bike' },
    },
  });
  const [bike, talon, lobber] = ['specialisms-bike', 'ravenwing-weapons-talon', 'ravenwing-weapons-lobber'];

  it('is shut without the bike and asks for nothing', () => {
    expect(bounds(built, undefined, 'ravenwing-weapons')).toEqual({ min: 0, max: 0 });
    expect(warnings(built, undefined, 'ravenwing')).toEqual([]);
    expect(pick(built, [talon])).toBeUndefined();
  });

  it('is exactly one of the two with the bike, beside the usual ranged weapon', () => {
    const riding = pick(built, [bike]);
    expect(bounds(built, riding, 'ravenwing-weapons')).toEqual({ min: 1, max: 1 });
    expect(warnings(built, riding, 'ravenwing')).toHaveLength(1);
    const both = pick(built, [bike, talon, lobber, 'ranged-weapons-alpha']);
    expect(both?.[HERO]).toEqual({ [bike]: 1, [lobber]: 1, 'ranged-weapons-alpha': 1 });
    expect(warnings(built, both, 'ravenwing')).toEqual([]);
  });

  it('stays in the list it comes from, one of a marked weapon in all', () => {
    expect(ids(built)).toEqual(expect.arrayContaining(['ranged-weapons-talon', 'ranged-weapons-lobber']));
    const carried = pick(built, [bike, lobber]);
    expect(most(built, carried, 'ranged-weapons-lobber')).toBe(0);
    expect(most(built, carried, 'ranged-weapons-talon')).toBeNull();
    expect(most(built, pick(built, [bike, 'ranged-weapons-lobber']), lobber)).toBe(0);
    expect(unusedCrucibleRows(built.run, built.table, {})).toEqual([]);
  });
});

describe('weapons outside the weapon groups', () => {
  const sheet = datasheetOf(
    group('g-spec', 'Specialisms', entry('s-bike', 'Bike', { modifiers: category('add', 'c-mnt') })) +
      group(
        'g-weapons',
        'Weapons',
        melee('w-fangs', 'Fangs') + group('g-ranged', 'Ranged weapons', ranged('r-a', 'Alpha'))
      ),
    wrap(
      'selectionEntries',
      ranged('w-twin', 'Twin gun', { modifiers: hiddenIf(condition('lessThan', 's-bike', 'parent')) })
    )
  );
  const built = build(sheet, {
    section: {
      loose: [{ name: 'Twin gun', slot: 'ranged-weapons' }, { name: 'Fangs' }],
      page: [{ slot: 'ranged-weapons', name: 'Twin gun', to: ['Test Hero'], needs: ['Mounted'] }],
    },
  });

  it('offers one in its group under the id of its name, and never offers another', () => {
    const options = built.unit.modelGroups?.[HERO].availableOptions ?? [];
    expect(options.find((o) => o.id === 'twin-gun')).toMatchObject({ groupId: 'ranged-weapons' });
    expect(options.map((o) => o.name)).not.toContain('Fangs');
    expect(groupIds(built)).toEqual(['specialisms', 'ranged-weapons']);
    expect(most(built, undefined, 'twin-gun')).toBe(0);
    expect(most(built, pick(built, ['specialisms-bike']), 'twin-gun')).toBeNull();
    expect(unusedCrucibleRows(built.run, built.table, {})).toEqual([]);
  });

  it('fails on one with no row', () => {
    expect(() => build(sheet)).toThrow(/neither a pick group nor a carried weapon: Twin gun/);
  });
});

describe('the arms of a Dreadnought', () => {
  const eitherOf = (first: string, second: string): string =>
    hiddenIf(condition('atLeast', first, 'parent') + condition('atLeast', second, 'parent'), 'true', 'or');
  const sheet = datasheetOf(
    group(
      'g-weapons',
      'Weapons',
      group('g-arm1', 'Weapon Arm 1', ranged('w-claw', 'Claw') + ranged('w-talons', 'Talons') + ranged('w-rifles', 'Rifles')) +
        group('g-arm2', 'Weapon Arm 2', ranged('w-cannon', 'Cannon') + ranged('w-beam', 'Beam'), eitherOf('w-talons', 'w-rifles')) +
        group('g-aux', 'Aux Weapons', ranged('w-bolter', 'Bolter') + ranged('w-stub', 'Stubber Pair')) +
        group(
          'g-pod',
          'Icarus Rocket Pod',
          ranged('w-pod', 'Icarus rocket pod', { modifiers: hiddenIf(condition('atLeast', 'w-stub', 'parent')) })
        )
    )
  );
  const built = build(sheet);
  const [claw, talons, cannon] = ['weapon-arm-1-claw', 'weapon-arm-1-talons', 'weapon-arm-2-cannon'];

  it('offers each group with its own ids', () => {
    expect(groupIds(built)).toEqual(['weapon-arm-1', 'weapon-arm-2', 'aux-weapons', 'icarus-rocket-pod']);
    expect(ids(built)).toContain('icarus-rocket-pod');
  });

  it('shuts the second arm while the first pick takes both, and frees it again', () => {
    const open = pick(built, [claw]);
    expect(bounds(built, open, 'weapon-arm-2')).toEqual({ min: 1, max: 1 });
    expect(warnings(built, open, 'weapon arm 2')).toHaveLength(1);
    for (const both of [talons, 'weapon-arm-1-rifles']) {
      const shut = pick(built, [both]);
      expect(bounds(built, shut, 'weapon-arm-2')).toEqual({ min: 0, max: 0 });
      expect(warnings(built, shut, 'weapon arm 2')).toEqual([]);
      expect(pick(built, [both, cannon])).toEqual(shut);
    }
    expect(pick(built, [talons, claw, cannon])?.[HERO]).toEqual({ [claw]: 1, [cannon]: 1 });
  });

  it('shuts the rocket pod while a stubber pick is held', () => {
    expect(most(built, pick(built, ['aux-weapons-bolter']), 'icarus-rocket-pod')).toBeNull();
    const stubber = pick(built, ['aux-weapons-stubber-pair']);
    expect(bounds(built, stubber, 'icarus-rocket-pod')).toEqual({ min: 0, max: 0 });
    expect(pick(built, ['aux-weapons-stubber-pair', 'icarus-rocket-pod'])).toEqual(stubber);
  });
});

describe('the additional Psychic weapon', () => {
  const sheet = datasheetOf(
    chapters + group('g-spec', 'Specialisms', entry('s-lib', 'Librarian', { modifiers: onlyRed })) + stick
  );
  const options = {
    section: {
      page: [
        { slot: 'psychic-weapon' as const, name: 'Zap', to: ['Test Hero'], with: 'Librarian', from: 'x-zap' },
      ],
    },
  };
  const zap = ranged('x-zap', 'Zap');

  it('is a group of its own, shut without the specialism', () => {
    const red = build(sheet, { ...options, catalogueId: 'cat-red' }, 1, zap);
    expect(bounds(red, undefined, 'psychic-weapon')).toEqual({ min: 0, max: 0 });
    expect(bounds(red, pick(red, ['specialisms-librarian']), 'psychic-weapon')).toEqual({ min: 0, max: 1 });
    expect(pick(red, ['specialisms-librarian', 'psychic-weapon-zap'])?.[HERO]).toHaveProperty('psychic-weapon-zap', 1);
    expect(red.added).toHaveLength(1);
  });

  it('is left out where the specialism cannot be held', () => {
    const plain = build(sheet, options, 1, zap);
    expect(groupIds(plain)).toEqual(['melee-weapons']);
    expect(plain.added).toEqual([]);
  });
});

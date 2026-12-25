import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';
import { describe, expect, it } from 'vitest';

import type { LimitModifier, Unit, Weapon } from '../types/army';
import {
  describeGroupLimitNote,
  formatPickKeywords,
  formatPickStatChanges,
  formatRemovedAbilities,
  formatStatsCardKeywords,
  formatWeaponProfileLine,
  getCrucibleSections,
  getEmptyGroupMessage,
  getOptionWeaponProfiles,
  getWeaponStepFooter,
} from './crucibleView';
import { HERO, crucibleUnit, heroWith } from './testCrucibleUnit';
import { HAS_REAL_DATA, REAL_DATA_DIR } from './testRealData';
import { getUnitTypeView } from './unitTypeWargear';

describe('formatPickStatChanges', () => {
  it('returns null when there is no effect or no stat change', () => {
    expect(formatPickStatChanges(undefined)).toBeNull();
    expect(formatPickStatChanges({ keywords: { add: ['Alpha'] } })).toBeNull();
  });

  it('formats set and add stat changes in order', () => {
    expect(
      formatPickStatChanges({
        set: { movement: 5, toughness: 5, save: '2+', invulnerableSave: '4+', wounds: 5 },
      })
    ).toBe('M 5" · T 5 · SV 2+ · INV 4+ · W 5');
    expect(formatPickStatChanges({ add: { movement: 4, toughness: 3, wounds: 2 } })).toBe(
      'M +4" · T +3 · W +2'
    );
  });
});

describe('keyword and removed-ability lines', () => {
  it('formats pick keyword lines for neither, gained only, lost only, and both', () => {
    expect(formatPickKeywords(undefined)).toBeNull();
    expect(formatPickKeywords({ add: [], remove: [] })).toBeNull();
    expect(formatPickKeywords({ add: ['Winged'] })).toBe('Gains: Winged.');
    expect(formatPickKeywords({ remove: ['Walker'] })).toBe('Loses: Walker.');
    expect(formatPickKeywords({ add: ['Rider', 'Fast'], remove: ['Walker'] })).toBe(
      'Gains: Rider, Fast. Loses: Walker.'
    );
  });

  it('formats stats card keyword lines for neither, gained only, lost only, and both', () => {
    expect(formatStatsCardKeywords([], [])).toBeNull();
    expect(formatStatsCardKeywords(['Winged'], [])).toBe('Keywords gained: Winged.');
    expect(formatStatsCardKeywords([], ['Walker'])).toBe('Keywords lost: Walker.');
    expect(formatStatsCardKeywords(['Winged', 'Rider'], ['Walker'])).toBe(
      'Keywords gained: Winged, Rider. Lost: Walker.'
    );
  });

  it('lists only abilities removed without being replaced', () => {
    expect(formatRemovedAbilities(undefined)).toBeNull();
    expect(
      formatRemovedAbilities({
        removeAbilities: ['Leader', 'Old Rule'],
        abilities: [{ name: 'Leader', description: 'New text' }],
      })
    ).toBe('Removes: Old Rule.');
    expect(
      formatRemovedAbilities({
        removeAbilities: ['Leader'],
        abilities: [{ name: 'Leader', description: 'New text' }],
      })
    ).toBeNull();
  });
});

describe('weapon profile lines', () => {
  const ranged: Weapon = {
    id: 'test-blaster',
    name: 'Test Blaster',
    type: 'Rapid Fire',
    range: 24,
    attacks: 2,
    ballisticSkill: 3,
    strength: 4,
    armourPenetration: -1,
    damage: 1,
    abilities: ['Rapid Fire 1', 'Heavy'],
  };
  const meleeStrike: Weapon = {
    id: 'test-blade-strike',
    name: '➤ Test Blade - strike',
    type: 'Melee',
    range: 'Melee',
    attacks: 5,
    weaponSkill: 2,
    strength: 6,
    armourPenetration: -2,
    damage: 2,
    abilities: ['Lethal Hits'],
  };
  const meleeSweep: Weapon = {
    id: 'test-blade-sweep',
    name: '➤ Test Blade - sweep',
    type: 'Melee',
    range: 'Melee',
    attacks: 8,
    weaponSkill: 2,
    strength: 4,
    armourPenetration: -1,
    damage: 1,
    abilities: [],
  };

  it('formats a single profile with range, A, BS/WS, S, AP, D, and abilities', () => {
    expect(formatWeaponProfileLine(ranged)).toBe(
      '24" · A 2 · BS 3+ · S 4 · AP -1 · D 1 · Rapid Fire 1, Heavy'
    );
    expect(formatWeaponProfileLine(meleeSweep)).toBe('Melee · A 8 · WS 2+ · S 4 · AP -1 · D 1');
  });

  it('prefixes profile labels when an option holds multiple weapon profiles', () => {
    const map = new Map([
      [ranged.id, ranged],
      [meleeStrike.id, meleeStrike],
      [meleeSweep.id, meleeSweep],
    ]);
    const singleOpt = {
      id: 'opt-blaster',
      name: 'Test Blaster',
      description: 'Test Blaster',
      effect: { weaponIds: [ranged.id] },
    };
    const multiOpt = {
      id: 'opt-blade',
      name: 'Test Blade',
      description: 'Test Blade',
      effect: { weaponIds: [meleeStrike.id, meleeSweep.id] },
    };
    expect(getOptionWeaponProfiles(singleOpt, map)).toEqual([
      '24" · A 2 · BS 3+ · S 4 · AP -1 · D 1 · Rapid Fire 1, Heavy',
    ]);
    expect(getOptionWeaponProfiles(multiOpt, map)).toEqual([
      'strike: Melee · A 5 · WS 2+ · S 6 · AP -2 · D 2 · Lethal Hits',
      'sweep: Melee · A 8 · WS 2+ · S 4 · AP -1 · D 1',
    ]);
  });
});

describe('getWeaponStepFooter', () => {
  it('shows rule line at 0 and at free, and adds extra-weapon cost above free', () => {
    expect(getWeaponStepFooter(heroWith(), HERO, 'path')).toBeNull();
    expect(getWeaponStepFooter(heroWith(), HERO, 'arms')).toEqual({
      ruleLine: 'First 1 weapon is free; each further one adds 7 pts.',
      extraLine: null,
    });
    expect(getWeaponStepFooter(heroWith('knife'), HERO, 'arms')).toEqual({
      ruleLine: 'First 1 weapon is free; each further one adds 7 pts.',
      extraLine: null,
    });
    expect(getWeaponStepFooter(heroWith('knife', 'spear'), HERO, 'arms')).toEqual({
      ruleLine: 'First 1 weapon is free; each further one adds 7 pts.',
      extraLine: 'This unit pays +7 pts for extra weapons.',
    });
  });

  it('handles free = 0 and free = 2 wording', () => {
    const zeroFree = heroWith('knife');
    zeroFree.modelGroups![HERO].weaponStep = { groupIds: ['arms'], free: 0, points: 5 };
    expect(getWeaponStepFooter(zeroFree, HERO, 'arms')).toEqual({
      ruleLine: 'First 0 weapons are free; each further one adds 5 pts.',
      extraLine: 'This unit pays +5 pts for extra weapons.',
    });
    const twoFree = heroWith('knife', 'spear');
    twoFree.modelGroups![HERO].weaponStep = { groupIds: ['arms'], free: 2, points: 5 };
    expect(getWeaponStepFooter(twoFree, HERO, 'arms')).toEqual({
      ruleLine: 'First 2 weapons are free; each further one adds 5 pts.',
      extraLine: null,
    });
  });
});

describe('getEmptyGroupMessage', () => {
  it('asks for a god first when a god group exists with no god picked', () => {
    const unit = crucibleUnit();
    unit.modelGroups![HERO].wargearGroups = [
      { id: 'god', name: 'God', min: 1, max: 1, defaultOptionIds: [] },
      ...(unit.modelGroups![HERO].wargearGroups ?? []),
    ];
    unit.modelGroups![HERO].availableOptions.push({
      id: 'god-one',
      groupId: 'god',
      name: 'God One',
      description: 'God One',
    });
    expect(getEmptyGroupMessage(unit, {})).toBe('Choose a god first.');
    expect(getEmptyGroupMessage(unit, { [HERO]: { 'god-one': 1 } })).toBe(
      'Nothing to choose with your current picks.'
    );
  });

  it('falls back to current-picks wording when there is no god group', () => {
    expect(getEmptyGroupMessage(heroWith(), {})).toBe('Nothing to choose with your current picks.');
  });
});

describe('describeGroupLimitNote', () => {
  it('explains when a companion pick shifts the group limit and shuts unrelated peers', () => {
    const companionMod: LimitModifier = {
      field: 'max',
      op: 'set',
      value: 1,
      when: {
        count: {
          kind: 'option',
          refs: [
            { modelGroupId: HERO, optionId: 'pair-a' },
            { modelGroupId: HERO, optionId: 'pair-b' },
          ],
        },
        op: 'lessThan',
        value: 1,
      },
    };
    const peerShutMod: LimitModifier = {
      field: 'max',
      op: 'set',
      value: 0,
      when: {
        count: {
          kind: 'option',
          refs: [
            { modelGroupId: HERO, optionId: 'pair-a' },
            { modelGroupId: HERO, optionId: 'pair-b' },
          ],
        },
        op: 'atLeast',
        value: 1,
      },
    };
    const unit: Unit = {
      ...crucibleUnit(),
      modelGroups: {
        [HERO]: {
          ...crucibleUnit().modelGroups![HERO],
          wargearGroups: [
            {
              id: 'ranged',
              name: 'Ranged',
              min: 0,
              max: 2,
              defaultOptionIds: [],
              limitModifiers: [companionMod],
            },
          ],
          availableOptions: [
            { id: 'pair-a', groupId: 'ranged', name: 'Pair A', description: 'Pair A' },
            { id: 'pair-b', groupId: 'ranged', name: 'Pair B', description: 'Pair B' },
            {
              id: 'solo',
              groupId: 'ranged',
              name: 'Solo Gun',
              description: 'Solo Gun',
              limitModifiers: [peerShutMod],
            },
          ],
        },
      },
    };
    const group = unit.modelGroups![HERO].wargearGroups![0];
    expect(
      describeGroupLimitNote(unit, HERO, group, {}, { [HERO]: 1 }, 1, ['pair-a', 'pair-b', 'solo'])
    ).toBeNull();
    expect(
      describeGroupLimitNote(unit, HERO, group, { [HERO]: { 'pair-a': 1 } }, { [HERO]: 1 }, 2, [
        'pair-a',
        'pair-b',
      ])
    ).toBe('With Pair A: limit is 2 (normally 1); other options are unavailable while held.');
  });
});

describe('getCrucibleSections', () => {
  it('returns empty for non-crucible or missing-datasheet units', () => {
    const nonCrucible = { ...heroWith('sky'), crucible: undefined };
    expect(getCrucibleSections(nonCrucible, getUnitTypeView(nonCrucible))).toEqual([]);
    const missing = { ...heroWith('sky'), missingDatasheet: true as const };
    expect(getCrucibleSections(missing, getUnitTypeView(missing))).toEqual([]);
  });

  it('builds sections in data order with headers, option details, and armyMax lock', () => {
    const unit = heroWith('sky', 'knife');
    unit.modelGroups![HERO].wargearGroups = [
      { id: 'specialisms', name: 'Specialism', min: 0, max: 1, defaultOptionIds: [] },
      { id: 'abilities', name: 'Ability', min: 1, max: 1, defaultOptionIds: [] },
      { id: 'melee-weapons', name: 'Melee weapons', min: 1, max: 2, defaultOptionIds: [] },
    ];
    unit.modelGroups![HERO].availableOptions = [
      {
        id: 'spec-1',
        groupId: 'specialisms',
        name: 'Test Spec',
        description: 'Test Spec',
        effect: { add: { toughness: 1 }, keywords: { add: ['Fast'], remove: ['Slow'] } },
      },
      {
        id: 'ab-1',
        groupId: 'abilities',
        name: 'Test Ability',
        description: 'Test Ability',
        effect: { abilities: [{ name: 'Test Ability', description: 'Invented.' }] },
      },
      {
        id: 'mw-1',
        groupId: 'melee-weapons',
        name: 'Unique Relic',
        description: 'Unique Relic',
        armyMax: 1,
        effect: { weaponIds: ['knife'] },
      },
    ];
    const otherCounts = new Map<string, number>([['unique relic', 1]]);
    const sections = getCrucibleSections(unit, getUnitTypeView(unit), otherCounts);
    expect(sections.map((s) => s.title)).toEqual(['Specialism', 'Ability', 'Melee weapons']);
    expect(sections.map((s) => s.subtitle)).toEqual(['Optional', 'Not chosen', '0 of 2 chosen']);
    expect(sections[0].optionDetails['spec-1'].changeLines).toEqual([
      'T +1',
      'Gains: Fast. Loses: Slow.',
    ]);
    expect(sections[1].optionDetails['ab-1'].abilities).toEqual([
      { name: 'Test Ability', description: 'Invented.' },
    ]);
    const relicOpt = sections[2].groupView!.options.find((o) => o.id === 'mw-1');
    expect(relicOpt?.canAdd).toBe(false);
    expect(sections[2].optionDetails['mw-1'].blockedReason).toBe('Already in this army.');
  });
});

describe.runIf(HAS_REAL_DATA)('getCrucibleSections on real [Crucible] datasheets', () => {
  it('builds every section of every [Crucible] unit cleanly', () => {
    let checked = 0;
    readdirSync(REAL_DATA_DIR)
      .filter((file) => file.endsWith('.json'))
      .forEach((file) => {
        const units = JSON.parse(readFileSync(join(REAL_DATA_DIR, file), 'utf8')) as Unit[];
        units.forEach((unit) => {
          if (unit.crucible !== true) return;
          const sections = getCrucibleSections(unit, getUnitTypeView(unit));
          expect(sections.length).toBeGreaterThan(0);
          checked += 1;
        });
      });
    expect(checked).toBeGreaterThanOrEqual(80);
  });
});

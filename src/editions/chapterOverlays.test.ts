import { describe, expect, it } from 'vitest';
import { parseChapterOverlays } from './chapterOverlays';

describe('parseChapterOverlays', () => {
  it('parses valid overlays and isolates excludedBaseUnitIds copies', () => {
    const excluded = ['unit-a', 'unit-b'];
    const raw = {
      'Blood Angels': {
        baseFaction: 'Space Marines',
        excludedBaseUnitIds: excluded,
      },
    };
    const parsed = parseChapterOverlays(raw);
    expect(parsed['Blood Angels']).toEqual({
      baseFaction: 'Space Marines',
      excludedBaseUnitIds: ['unit-a', 'unit-b'],
    });
    excluded.push('unit-c');
    expect(parsed['Blood Angels'].excludedBaseUnitIds).toEqual(['unit-a', 'unit-b']);
  });

  it('rejects outer arrays, arrays with string properties, and array entries', () => {
    expect(
      parseChapterOverlays([{ baseFaction: 'Space Marines', excludedBaseUnitIds: [] }])
    ).toEqual({});

    const arrayWithProp: unknown[] = [];
    (arrayWithProp as unknown as Record<string, unknown>)['Blood Angels'] = {
      baseFaction: 'Space Marines',
      excludedBaseUnitIds: [],
    };
    expect(parseChapterOverlays(arrayWithProp)).toEqual({});

    const arrayEntry: unknown[] = [];
    (arrayEntry as unknown as Record<string, unknown>).baseFaction = 'Space Marines';
    (arrayEntry as unknown as Record<string, unknown>).excludedBaseUnitIds = [];
    const parsed = parseChapterOverlays({
      'Bad Chapter': arrayEntry,
      'Good Chapter': { baseFaction: 'Space Marines', excludedBaseUnitIds: ['x'] },
    });
    expect(Object.keys(parsed)).toEqual(['Good Chapter']);
  });

  it('ignores hostile JSON keys without polluting result or Object.prototype', () => {
    const hostileJson =
      '{"__proto__":{"baseFaction":"Space Marines","excludedBaseUnitIds":["p"],"polluted":true},' +
      '"constructor":{"baseFaction":"Space Marines","excludedBaseUnitIds":["c"]},' +
      '"prototype":{"baseFaction":"Space Marines","excludedBaseUnitIds":["pr"]},' +
      '"Blood Angels":{"baseFaction":"Space Marines","excludedBaseUnitIds":["unit-a"]}}';
    const parsed = parseChapterOverlays(JSON.parse(hostileJson) as unknown);

    expect(Object.getPrototypeOf(parsed)).toBeNull();
    expect(Object.keys(parsed)).toEqual(['Blood Angels']);
    expect(Object.getOwnPropertyDescriptor(parsed, '__proto__')).toBeUndefined();
    expect(Object.getOwnPropertyDescriptor(parsed, 'constructor')).toBeUndefined();
    expect(Object.getOwnPropertyDescriptor(parsed, 'prototype')).toBeUndefined();
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect((Object.prototype as Record<string, unknown>).polluted).toBeUndefined();
    expect(parsed['Blood Angels']).toEqual({
      baseFaction: 'Space Marines',
      excludedBaseUnitIds: ['unit-a'],
    });
  });

  it('rejects entries whose fields are only inherited via prototype', () => {
    const inheritedAll = Object.create({
      baseFaction: 'Space Marines',
      excludedBaseUnitIds: ['unit-a'],
    });
    const inheritedExcluded = Object.create({ excludedBaseUnitIds: ['unit-a'] });
    inheritedExcluded.baseFaction = 'Space Marines';
    const inheritedBase = Object.create({ baseFaction: 'Space Marines' });
    inheritedBase.excludedBaseUnitIds = ['unit-a'];

    const parsed = parseChapterOverlays({
      AllInherited: inheritedAll,
      ExcludedInherited: inheritedExcluded,
      BaseInherited: inheritedBase,
      Valid: { baseFaction: 'Space Marines', excludedBaseUnitIds: [] },
    });
    expect(Object.keys(parsed)).toEqual(['Valid']);
  });

  it('drops non-object and malformed entries cleanly', () => {
    for (const top of [null, undefined, 42, 'string', true]) {
      expect(parseChapterOverlays(top)).toEqual({});
    }
    const sparse: string[] = [];
    sparse[1] = 'u1';
    const parsed = parseChapterOverlays({
      NullEntry: null,
      NumberEntry: 123,
      MissingBase: { excludedBaseUnitIds: [] },
      NonStringBase: { baseFaction: 99, excludedBaseUnitIds: [] },
      MissingExcluded: { baseFaction: 'Space Marines' },
      NonArrayExcluded: { baseFaction: 'Space Marines', excludedBaseUnitIds: 'unit-a' },
      NonStringItem: { baseFaction: 'Space Marines', excludedBaseUnitIds: ['ok', 42] },
      SparseExcluded: { baseFaction: 'Space Marines', excludedBaseUnitIds: sparse },
      Valid: { baseFaction: 'Space Marines', excludedBaseUnitIds: ['ok'] },
    });
    expect(Object.keys(parsed)).toEqual(['Valid']);
  });
});

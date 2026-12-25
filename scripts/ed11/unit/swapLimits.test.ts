import { describe, expect, it } from 'vitest';
import {
  capLimits,
  countLimit,
  describeWays,
  modelsOf,
  mostAt,
  ratioLimit,
  squadsOf,
} from './swapLimits';

const squad = { size: 6, composition: { keeper: 5, warden: 1 } };

describe('squadsOf', () => {
  it('takes the size from the composition, else from the printed counts', () => {
    expect(
      squadsOf([
        { printed: '6 models', composition: { keeper: 5, warden: 1 } },
        { printed: '7 models', composition: null },
        { printed: '1 Elder, 4 Keepers and 2 Wardens', composition: null },
        { printed: 'a few models', composition: null },
      ])
    ).toEqual([squad, { size: 7, composition: null }, { size: 7, composition: null }]);
  });
});

describe('modelsOf', () => {
  it('counts one type, or every model for no type or an unknown composition', () => {
    expect(modelsOf(squad, 'warden')).toBe(1);
    expect(modelsOf(squad, 'gone')).toBe(0);
    expect(modelsOf(squad, null)).toBe(6);
    expect(modelsOf({ size: 6, composition: null }, 'warden')).toBe(6);
  });
});

describe('ways of making a swap', () => {
  it('takes the largest, each held to its own model type', () => {
    const ways = [
      { modelId: 'warden', limits: [] },
      { modelId: null, limits: [ratioLimit(1, 3)] },
    ];
    expect(mostAt(ways, squad)).toBe(2);
    expect(describeWays(ways, [squad])).toBe('1 for every 3 models');
  });

  it('words a printed cap, and no limit for any number', () => {
    expect(capLimits({ kind: 'free' })).toEqual([]);
    expect(capLimits({ kind: 'ratio', n: 2, per: 5 })[0].words).toBe('2 for every 5 models');
    expect(describeWays([{ modelId: null, limits: capLimits({ kind: 'count', n: 1 }) }], [])).toBe(
      'at most 1'
    );
    expect(describeWays([{ modelId: null, limits: [countLimit(1), countLimit(1)] }], [])).toBe(
      'at most 1'
    );
  });
});

describe('squadsOf a text listed with "AND"', () => {
  it('counts its models', () => {
    const sizes = [{ printed: '1 WARDEN, AND 4 KEEPERS AND 1 MOTH', composition: null }];
    expect(squadsOf(sizes)).toEqual([{ size: 6, composition: null }]);
  });
});

describe('squadsOf a text listed with ", and "', () => {
  it('counts its models', () => {
    const sizes = [{ printed: '1 Warden, 4 Keepers, and 1 Moth', composition: null }];
    expect(squadsOf(sizes)).toEqual([{ size: 6, composition: null }]);
  });
});

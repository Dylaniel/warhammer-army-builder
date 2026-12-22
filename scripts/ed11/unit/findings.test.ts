import { describe, expect, it } from 'vitest';
import { Findings } from './findings';

const statements = { kdc: '3', gdc: '4', wahapedia: '4' };

describe('Findings.settle', () => {
  it('names who is outvoted when the vote decides', () => {
    const findings = new Findings();
    expect(findings.settle('stat', 'p', statements)).toBe('4');
    expect(findings.list).toEqual([
      {
        category: 'disagreement',
        kind: 'stat',
        path: 'p',
        values: statements,
        odd: ['kdc'],
        result: '4',
      },
    ]);
  });

  it('outvotes nobody when a ruling settles the disagreement', () => {
    const findings = new Findings(new Map([['p', 5]]));
    expect(findings.settle('stat', 'p', statements)).toBe('5');
    expect(findings.list).toEqual([
      {
        category: 'disagreement',
        kind: 'stat',
        path: 'p',
        values: statements,
        result: '5',
        detail: 'settled by a ruling',
      },
    ]);
  });
});

import { describe, expect, it } from 'vitest';
import type { Finding } from './findings';
import { uncovered } from './nulls';

const gap = (path: string): Finding => ({ category: 'gap', kind: 'stat', path });

describe('uncovered', () => {
  it('reports a null, NaN, infinity or empty string no gap explains, lists by id or index', () => {
    const record = {
      a: null,
      b: NaN,
      c: '',
      d: Infinity,
      e: [{ id: 'keeper', save: null }],
      f: [null],
      ok: { zero: 0, no: false, text: 'x' },
    };
    expect(uncovered(record, [])).toEqual(['a', 'b', 'c', 'd', 'e[keeper].save', 'f[0]']);
  });

  it('accepts a gap on the path itself or on a prefix ending before . or [', () => {
    const record = { weapons: [{ id: 'staff', damage: null }], size: { max: NaN } };
    for (const paths of [
      ['weapons[staff].damage', 'size.max'],
      ['weapons[staff]', 'size'],
      ['weapons', 'size'],
    ]) {
      expect(uncovered(record, paths.map(gap))).toEqual([]);
    }
  });

  it('does not accept a prefix that only shares letters', () => {
    const record = { weapons: [{ id: 'staff', damage: null }], maxCopy: null };
    const paths = ['weapon', 'weapons[sta', 'max'];
    expect(uncovered(record, paths.map(gap))).toEqual(['weapons[staff].damage', 'maxCopy']);
  });

  it('does not let a disagreement or a note stand in for a gap', () => {
    const others: Finding[] = [
      { category: 'disagreement', kind: 'stat', path: 'a' },
      { category: 'note', kind: 'stat', path: 'a' },
    ];
    expect(uncovered({ a: null }, others)).toEqual(['a']);
  });
});

describe('uncovered in a rule the app cannot express', () => {
  it('needs no gap for a null inside a constraint, in one rule or a list of them', () => {
    const rule = { id: 'o1', modelId: null, constraint: { max_count: null, when: [null] } };
    const record = { wargear: { inexpressible: [{ rule }, { rule: [rule, rule] }] } };
    expect(uncovered(record, [])).toEqual([]);
  });

  it('still needs one for a null anywhere else there', () => {
    const inexpressible = [
      { reason: null, rule: { count: null, constraints: { a: null } } },
      { reason: 'r', rule: [{ replaces: [null], note: { constraint: null } }] },
    ];
    expect(uncovered({ wargear: { inexpressible } }, [])).toEqual([
      'wargear.inexpressible[0].reason',
      'wargear.inexpressible[0].rule.count',
      'wargear.inexpressible[0].rule.constraints.a',
      'wargear.inexpressible[1].rule[0].replaces[0]',
      'wargear.inexpressible[1].rule[0].note.constraint',
    ]);
  });
});

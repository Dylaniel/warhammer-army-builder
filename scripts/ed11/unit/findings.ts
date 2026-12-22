// Collects what the report lists: disagreements between sources, gaps (unknown values) and
// notes. A gap's `path` says which `null` of the unit it explains.

import { ruledValue } from './rulingValues';
import { vote } from './vote';
import type { Source, Statements, Vote } from './vote';

export type Category = 'disagreement' | 'gap' | 'note';

export interface Finding {
  category: Category;
  kind: string;
  /** Where in the unit record, e.g. `weapons[blade].strength`. */
  path: string;
  /** What each source says; "(no row)" for a source that has the unit but not this thing. */
  values?: Statements;
  /** Sources outvoted. */
  odd?: Source[];
  /** What was written to the unit record. */
  result?: unknown;
  detail?: string;
}

export const NO_ROW = '(no row)';
/** The detail of a disagreement a hand-kept ruling settled. */
export const RULED = 'settled by a ruling';

export class Findings {
  readonly list: Finding[] = [];
  private readonly rulings: ReadonlyMap<string, unknown>;
  readonly ruled = new Set<string>();
  /** The hand-confirmed wargear names applied. */
  readonly namesUsed = new Set<object>();

  /** `rulings` are this unit's, by path. */
  constructor(rulings: ReadonlyMap<string, unknown> = new Map()) {
    this.rulings = rulings;
  }

  gap(kind: string, path: string, detail?: string, values?: Statements): void {
    this.list.push({ category: 'gap', kind, path, ...(values && { values }), detail });
  }

  /** Something that outranks the vote set the value: it is no gap, and the result is this. */
  override(path: string, result: string): void {
    for (let i = this.list.length - 1; i >= 0; i -= 1) {
      const finding = this.list[i];
      if (finding.path !== path) continue;
      if (finding.category === 'gap') this.list.splice(i, 1);
      // Nobody is outvoted on a value the vote did not set.
      else if (finding.category === 'disagreement')
        this.list[i] = { ...finding, odd: undefined, result };
    }
  }

  note(kind: string, path: string, detail: string): void {
    this.list.push({ category: 'note', kind, path, detail });
  }

  differ(kind: string, path: string, values: Statements, rest: Partial<Finding> = {}): void {
    this.list.push({ category: 'disagreement', kind, path, values, ...rest });
  }

  /** The hand-kept ruling for a path, as a string; undefined when there is none. */
  ruling(path: string): string | undefined {
    if (!this.rulings.has(path)) return undefined;
    this.ruled.add(path);
    return ruledValue(path, String(this.rulings.get(path)));
  }

  /**
   * Votes, lists the disagreement and the gap, and applies a ruling. `present` are the sources
   * that have the thing the value belongs to.
   */
  settle(kind: string, path: string, statements: Statements): string | null {
    const result: Vote = vote(statements);
    const ruling = this.ruling(path);
    const value = ruling ?? result.value;
    const said = Object.values(statements);
    if (new Set(said).size > 1) {
      // A ruling settles it: nobody is outvoted on a value the vote did not set.
      const settled =
        ruling === undefined
          ? { odd: result.odd, result: value }
          : { result: value, detail: RULED };
      this.differ(kind, path, statements, settled);
    }
    if (value === null) {
      const why = said.length < 2 ? 'fewer than two sources give it' : 'no two sources agree';
      this.gap(kind, path, why, statements);
    }
    return value;
  }
}

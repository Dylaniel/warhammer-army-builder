// Which of a source's model lines is which model of the unit, also for 40kdc rows that share a
// name. Pure.

import { commonName, looseKey } from './notation';
import type { SheetModel } from './sheet';

/** Lines naming rows by their common name: they speak for those rows together. */
export interface Together {
  lines: SheetModel[];
  /** Indexes into the lead's models. */
  rows: number[];
}

export interface Pairing {
  /** The counterpart of each of the lead's models. */
  each: (SheetModel | undefined)[];
  together: Together[];
}

/** Rows of each common name that two or more rows have. */
export function sharedNames(models: SheetModel[]): Map<string, number[]> {
  const out = new Map<string, number[]>();
  models.forEach((model, index) => {
    const name = commonName(model.name);
    out.set(name, [...(out.get(name) ?? []), index]);
  });
  return new Map(Array.from(out).filter(([, rows]) => rows.length > 1));
}

/** Whether one name ends, in whole words, with the whole of the other. */
const endsWithOther = (a: string, b: string): boolean => a.endsWith(` ${b}`) || b.endsWith(` ${a}`);

/**
 * Pairs still open models and lines where one name ends with the other, when neither fits a
 * second one. Takes the paired lines out of `left`.
 */
function pairByEnding(keys: string[], open: number[], left: SheetModel[]): Map<number, SheetModel> {
  const out = new Map<number, SheetModel>();
  const fits = (index: number, line: SheetModel): boolean =>
    endsWithOther(keys[index], looseKey(line.name));
  for (const index of open) {
    const lines = left.filter((line) => fits(index, line));
    if (lines.length === 1 && open.filter((i) => fits(i, lines[0])).length === 1)
      out.set(index, lines[0]);
  }
  // Taken out only now, so that the order of the models decides nothing.
  for (const line of Array.from(out.values())) left.splice(left.indexOf(line), 1);
  return out;
}

/**
 * The counterpart of each of `base` in `other`: by name; else, for a name `shared` by rows (when
 * the base is 40kdc's) that no single row has, the lines of that name for those rows together;
 * else by a name that only adds "with ..."; else by a name ending with the whole of the other;
 * else the only one left over.
 */
export function pair(base: SheetModel[], other: SheetModel[], shared: boolean): Pairing {
  const left = [...other];
  const take = (fits: (name: string) => boolean): SheetModel | undefined => {
    const at = left.findIndex((o) => fits(looseKey(o.name)));
    return at < 0 ? undefined : left.splice(at, 1)[0];
  };
  const keys = base.map((model) => looseKey(model.name));
  const alone = (key: string): boolean => keys.filter((k) => k === key).length === 1;
  const exact = keys.map((key) =>
    !shared || alone(key) ? take((name) => name === key) : undefined
  );
  const together: Together[] = [];
  for (const [common, rows] of Array.from(shared ? sharedNames(base) : [])) {
    if (alone(common)) continue;
    const open = rows.filter((index) => !exact[index]);
    const lines: SheetModel[] = [];
    let line = take((name) => name === common);
    while (line) {
      lines.push(line);
      line = take((name) => name === common);
    }
    if (lines.length && open.length) together.push({ lines, rows: open });
    else left.push(...lines);
  }
  const grouped = new Set(together.flatMap((t) => t.rows));
  const added = exact.map((match, i) =>
    match || grouped.has(i) ? match : take((name) => name.startsWith(`${keys[i]} with `))
  );
  const unpaired = (list: (SheetModel | undefined)[]): number[] =>
    keys.map((_, i) => i).filter((i) => list[i] === undefined && !grouped.has(i));
  const ending = pairByEnding(keys, unpaired(added), left);
  const found = added.map((match, i) => match ?? ending.get(i));
  const last = unpaired(found).length === 1 && left.length === 1 ? left[0] : undefined;
  return {
    each: found.map((f, i) => f ?? (grouped.has(i) ? undefined : last)),
    together,
  };
}

// Name and sort helpers. Locale-independent, so output is the same on every machine.

const COMBINING_MARKS = /[\u0300-\u036f]/g;
const APOSTROPHES = /['\u2018\u2019\u02bc\u0060\u00b4]/g;

/** Lower case, no accents or apostrophes, any other run of punctuation or space as one space. */
export function normaliseName(name: string): string {
  return name
    .normalize('NFKD')
    .replace(COMBINING_MARKS, '')
    .replace(APOSTROPHES, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** Code-unit order (never `localeCompare`, which depends on the machine). */
export function compareText(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

/** Compare by several keys in turn. */
export function compareBy<T>(...keys: ((item: T) => string)[]): (a: T, b: T) => number {
  return (a, b) => {
    for (const key of keys) {
      const order = compareText(key(a), key(b));
      if (order !== 0) return order;
    }
    return 0;
  };
}

export function sorted(values: Iterable<string>): string[] {
  return Array.from(values).sort(compareText);
}

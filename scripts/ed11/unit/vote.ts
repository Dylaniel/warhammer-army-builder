// The value vote (owner decision): a value stands when at least two sources share it; when no
// two do, it is unknown. With only two sources speaking, both must therefore agree.

export type Source = 'kdc' | 'gdc' | 'wahapedia';

export const SOURCES: Source[] = ['kdc', 'gdc', 'wahapedia'];

/** What each source that speaks says. A source that is silent has no key. */
export type Statements = Partial<Record<Source, string>>;

export interface Vote {
  /** null when no two sources share a value. */
  value: string | null;
  /** Sources that speak and do not share the value; empty when nothing is settled. */
  odd: Source[];
  /** Whether every source that speaks says the same, and at least two speak. */
  unanimous: boolean;
}

export function vote(statements: Statements): Vote {
  const speaking = SOURCES.filter((source) => statements[source] !== undefined);
  for (const source of speaking) {
    const value = statements[source]!;
    const sharing = speaking.filter((other) => statements[other] === value);
    if (sharing.length >= 2) {
      const odd = speaking.filter((other) => statements[other] !== value);
      return { value, odd, unanimous: odd.length === 0 };
    }
  }
  return { value: null, odd: [], unanimous: false };
}

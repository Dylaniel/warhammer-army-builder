// Test helper: an in-memory `Storage` for tests that pass one to the storage functions. Not used by the app.
/** One write to the fake storage, in the order it happened. `key` is null for `clear`. */
export interface WriteRecord {
  op: 'setItem' | 'removeItem' | 'clear';
  key: string | null;
}

/**
 * Small in-memory Storage. `failSet` makes setItem throw for chosen keys; `quota` makes it throw once the total would pass a size, like a real full browser. Every write, including
 * removeItem and clear, is recorded in `writes` in order; `setItemCalls` lists setItem keys only.
 */
export class FakeStorage implements Storage {
  private data = new Map<string, string>();
  setItemCalls: string[] = [];
  writes: WriteRecord[] = [];
  failSet: ((key: string) => boolean) | null = null;
  /** When set, setItem throws if the characters held (keys plus values) would pass this. */
  quota: number | null = null;
  get length(): number {
    return this.data.size;
  }
  clear(): void {
    this.writes.push({ op: 'clear', key: null });
    this.data.clear();
  }
  getItem(key: string): string | null {
    return this.data.has(key) ? (this.data.get(key) as string) : null;
  }
  key(index: number): string | null {
    return Array.from(this.data.keys())[index] ?? null;
  }
  removeItem(key: string): void {
    this.writes.push({ op: 'removeItem', key });
    this.data.delete(key);
  }
  setItem(key: string, value: string): void {
    this.writes.push({ op: 'setItem', key });
    this.setItemCalls.push(key);
    if (this.failSet?.(key)) throw new Error('QuotaExceededError');
    if (this.quota !== null && this.charsAfterSet(key, value) > this.quota) {
      throw new Error('QuotaExceededError');
    }
    this.data.set(key, value);
  }
  private charsAfterSet(key: string, value: string): number {
    let total = key.length + value.length;
    this.data.forEach((v, k) => {
      if (k !== key) total += k.length + v.length;
    });
    return total;
  }
  [name: string]: unknown;
}

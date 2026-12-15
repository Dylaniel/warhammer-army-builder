import { describe, it, expect } from 'vitest';
import { FakeStorage } from './fakeStorage';
import {
  ESTIMATED_STORAGE_LIMIT_CHARS,
  formatCharCount,
  formatStorageUsageNotice,
  getStorageUsage,
  getStorageUsageNotice,
  isStorageNearLimit,
} from './storageUsage';

const LIMIT = ESTIMATED_STORAGE_LIMIT_CHARS;
const THRESHOLD = (LIMIT * 80) / 100;

/** A storage holding exactly `chars` characters (key length plus value length) under one key. */
const storageWithUse = (chars: number): FakeStorage => {
  const storage = new FakeStorage();
  const key = 'armies';
  storage.setItem(key, 'x'.repeat(chars - key.length));
  return storage;
};

describe('getStorageUsage', () => {
  it('is 0 for empty storage', () => {
    expect(getStorageUsage(new FakeStorage())).toBe(0);
  });

  it('counts key length plus value length', () => {
    const storage = new FakeStorage();
    storage.setItem('armies', '[1,2]');
    expect(getStorageUsage(storage)).toBe('armies'.length + '[1,2]'.length);
  });

  it('counts every key, not just the armies key', () => {
    const storage = new FakeStorage();
    storage.setItem('armies', 'aaaa');
    storage.setItem('theme', 'dark');
    storage.setItem('armies-unreadable-backup', 'raw text');
    storage.setItem('someone-elses-key', '');
    expect(getStorageUsage(storage)).toBe(
      'armies'.length +
        4 +
        'theme'.length +
        4 +
        'armies-unreadable-backup'.length +
        8 +
        'someone-elses-key'.length
    );
  });

  it('returns 0, and does not throw, when the storage cannot be read', () => {
    const broken = {
      get length(): number {
        throw new Error('SecurityError');
      },
    } as unknown as Storage;
    expect(getStorageUsage(broken)).toBe(0);
  });
});

describe('isStorageNearLimit (80% boundary)', () => {
  it('is false just below 80% of the limit', () => {
    expect(isStorageNearLimit(THRESHOLD - 1)).toBe(false);
  });

  it('is true exactly at 80%', () => {
    expect(isStorageNearLimit(THRESHOLD)).toBe(true);
  });

  it('is true above 80% and beyond the limit', () => {
    expect(isStorageNearLimit(THRESHOLD + 1)).toBe(true);
    expect(isStorageNearLimit(LIMIT * 2)).toBe(true);
  });

  it('is false for empty storage', () => {
    expect(isStorageNearLimit(0)).toBe(false);
  });

  it('uses an explicit limit when given one', () => {
    expect(isStorageNearLimit(79, 100)).toBe(false);
    expect(isStorageNearLimit(80, 100)).toBe(true);
  });
});

describe('getStorageUsageNotice', () => {
  it('is null for empty storage and just below the threshold', () => {
    expect(getStorageUsageNotice(new FakeStorage())).toBeNull();
    expect(getStorageUsageNotice(storageWithUse(THRESHOLD - 1))).toBeNull();
  });

  it('gives a notice at and above the threshold', () => {
    expect(getStorageUsageNotice(storageWithUse(THRESHOLD))).not.toBeNull();
    expect(getStorageUsageNotice(storageWithUse(THRESHOLD + 1))).not.toBeNull();
  });
});

describe('formatStorageUsageNotice', () => {
  it('says it is an estimate and shows both current use and the limit', () => {
    const text = formatStorageUsageNotice(4_100_000, 5_000_000);
    expect(text).toMatch(/estimate/i);
    expect(text).toContain('4.1M');
    expect(text).toContain('5M');
    expect(text).toMatch(/export or delete/i);
  });

  it('shows the real use for the default limit', () => {
    const text = formatStorageUsageNotice(THRESHOLD);
    expect(text).toContain(formatCharCount(THRESHOLD));
    expect(text).toContain(formatCharCount(LIMIT));
  });
});

describe('formatCharCount', () => {
  it('formats millions, thousands and small numbers', () => {
    expect(formatCharCount(5_000_000)).toBe('5M');
    expect(formatCharCount(4_100_000)).toBe('4.1M');
    expect(formatCharCount(820_000)).toBe('820K');
    expect(formatCharCount(900)).toBe('900');
    expect(formatCharCount(0)).toBe('0');
  });
});

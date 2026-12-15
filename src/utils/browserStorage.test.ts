import { describe, it, expect } from 'vitest';
import { FakeStorage } from './fakeStorage';
import { getBrowserStorage, STORAGE_UNAVAILABLE_NOTICE, type StorageHost } from './browserStorage';

describe('getBrowserStorage', () => {
  it('returns the host storage when reading it works', () => {
    const storage = new FakeStorage();
    expect(getBrowserStorage({ localStorage: storage })).toBe(storage);
  });

  it('returns null, without throwing, when the localStorage getter throws', () => {
    const blocked = {} as StorageHost;
    Object.defineProperty(blocked, 'localStorage', {
      get: () => {
        throw new DOMException('The operation is insecure.', 'SecurityError');
      },
    });
    expect(() => getBrowserStorage(blocked)).not.toThrow();
    expect(getBrowserStorage(blocked)).toBeNull();
  });

  it('returns null when there is no host or no storage object', () => {
    expect(getBrowserStorage(undefined)).toBeNull();
    expect(getBrowserStorage({ localStorage: null as unknown as Storage })).toBeNull();
  });

  it('has a notice that says nothing will be saved', () => {
    expect(STORAGE_UNAVAILABLE_NOTICE).toContain('nothing will be saved');
  });
});

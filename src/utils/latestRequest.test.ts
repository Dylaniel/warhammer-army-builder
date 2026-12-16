import { describe, expect, it } from 'vitest';
import { createLatestRequest } from './latestRequest';

describe('createLatestRequest', () => {
  it('numbers requests, and only the newest is latest', () => {
    const latest = createLatestRequest();
    const first = latest.next();
    expect(latest.isLatest(first)).toBe(true);
    const second = latest.next();
    expect(second).not.toBe(first);
    expect(latest.isLatest(first)).toBe(false);
    expect(latest.isLatest(second)).toBe(true);
  });

  it('cancel makes every pending request stale', () => {
    const latest = createLatestRequest();
    const pending = latest.next();
    latest.cancel();
    expect(latest.isLatest(pending)).toBe(false);
    expect(latest.isLatest(latest.next())).toBe(true);
  });

  it('keeps an older, slower load from applying after a newer one', async () => {
    // The shape of OpenForgeApp's effect: each load applies only if it is still the latest.
    const latest = createLatestRequest();
    const applied: string[] = [];
    const run = (label: string, delayMs: number): Promise<void> => {
      const request = latest.next();
      return new Promise<string>((resolve) => setTimeout(() => resolve(label), delayMs)).then(
        (result) => {
          if (latest.isLatest(request)) applied.push(result);
        }
      );
    };
    await Promise.all([run('older but slow', 30), run('newer and quick', 1)]);
    expect(applied).toEqual(['newer and quick']);
  });
});

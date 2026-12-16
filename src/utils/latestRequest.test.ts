import { describe, expect, it } from 'vitest';
import { createLatestRequest, createPendingTracker } from './latestRequest';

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

describe('createPendingTracker', () => {
  it('is pending from begin until the matching end', () => {
    const pending = createPendingTracker();
    expect(pending.isPending()).toBe(false);
    pending.begin();
    expect(pending.isPending()).toBe(true);
    pending.end();
    expect(pending.isPending()).toBe(false);
  });

  it('stays pending while a newer operation runs, when an older, superseded one settles', () => {
    const pending = createPendingTracker();
    pending.begin(); // reload A
    pending.begin(); // reload B supersedes A
    pending.end(); // A settles (dropped)
    expect(pending.isPending()).toBe(true);
    pending.end(); // B settles (applied)
    expect(pending.isPending()).toBe(false);
  });

  it('never goes below zero, so one stray end cannot hide a later operation', () => {
    const pending = createPendingTracker();
    pending.end();
    pending.begin();
    expect(pending.isPending()).toBe(true);
  });
});

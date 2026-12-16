/**
 * A counter for async loads where only the newest request may apply its result (task 6.19d):
 * an older, slower load must never overwrite a newer one. `cancel` makes every request that is
 * still pending stale (for an unmounted component).
 */
export interface LatestRequest {
  /** Starts a request: returns its number, and makes every earlier request stale. */
  next: () => number;
  /** True while `request` is the newest and has not been cancelled. */
  isLatest: (request: number) => boolean;
  /** Makes every request started so far stale. */
  cancel: () => void;
}

export const createLatestRequest = (): LatestRequest => {
  let latest = 0;
  return {
    next: (): number => {
      latest += 1;
      return latest;
    },
    isLatest: (request: number): boolean => request === latest,
    cancel: (): void => {
      latest += 1;
    },
  };
};

/**
 * Counts async operations still in flight, so a flag such as "reloading" stays true while any
 * is pending: a superseded one that settles must not clear it while a newer one still runs.
 */
export interface PendingTracker {
  /** An operation starts. */
  begin: () => void;
  /** An operation settles (applied, dropped or failed). Never goes below zero. */
  end: () => void;
  /** True while at least one operation has begun and not yet ended. */
  isPending: () => boolean;
}

export const createPendingTracker = (): PendingTracker => {
  let count = 0;
  return {
    begin: (): void => {
      count += 1;
    },
    end: (): void => {
      count = Math.max(0, count - 1);
    },
    isPending: (): boolean => count > 0,
  };
};

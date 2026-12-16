/**
 * Getting the browser's `localStorage` without letting a blocked store crash the app.
 *
 * When a browser blocks storage (for example "block all cookies" in Chrome), merely
 * reading `window.localStorage` throws a `SecurityError`, so a bare `localStorage`
 * anywhere outside a `try` stops the app from starting. Components read it through
 * `getBrowserStorage` instead and treat `null` as "storage unavailable". Armies are still
 * only read and written through `storedArmies.ts`; this only hands it the `Storage`.
 */

/** Shown when the browser blocks storage: the app works in memory and saves nothing. */
export const STORAGE_UNAVAILABLE_NOTICE =
  "Your browser is blocking this site's storage, so your saved armies could not be read. Armies you make will work for now, but nothing will be saved.";

/** The part of `window` this needs, so a test can pass a small fake. */
export interface StorageHost {
  readonly localStorage: Storage;
}

/** The host's `localStorage`, or `null` if reading it throws or gives nothing. Never throws. */
export const getBrowserStorage = (host: StorageHost | undefined): Storage | null => {
  if (host === undefined) return null;
  try {
    return host.localStorage ?? null;
  } catch {
    return null;
  }
};

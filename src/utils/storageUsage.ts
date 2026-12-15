/**
 * Estimating how full this site's `localStorage` is. Browsers do not report the room
 * left, so everything here is an estimate and says so to the user.
 *
 * The limit: the Web Storage specification recommends about 5 MB per origin, and the
 * major engines follow it. Chromium and Firefox cap an origin's `localStorage` at roughly
 * 5 MiB of UTF-16 text, which is about 5.2 million characters (Chromium counts key plus
 * value). Safari has been reported to allow the same or, on some older versions, less. The
 * constant is 5,000,000 characters, a little under those documented figures, so the early
 * warning errs on the side of showing early. It is a warning threshold only: the real
 * protection is that a refused save is undone (`runSave`).
 */
export const ESTIMATED_STORAGE_LIMIT_CHARS = 5_000_000;

/** Show the early warning once use reaches this share of the estimated limit. */
export const STORAGE_WARN_PERCENT = 80;

/**
 * Characters used across every key of this site's storage: key length plus value length,
 * summed. Counts keys that are not ours too (theme, backups), since they share the quota.
 * Returns 0 if the storage cannot be read.
 */
export const getStorageUsage = (storage: Storage): number => {
  try {
    let total = 0;
    for (let i = 0; i < storage.length; i++) {
      const key = storage.key(i);
      if (key === null) continue;
      total += key.length + (storage.getItem(key) ?? '').length;
    }
    return total;
  } catch {
    return 0;
  }
};

/** True when `used` is at or above 80% of `limit`. Integer maths, so the boundary is exact. */
export const isStorageNearLimit = (
  used: number,
  limit: number = ESTIMATED_STORAGE_LIMIT_CHARS
): boolean => used * 100 >= limit * STORAGE_WARN_PERCENT;

/** 4,100,000 -> "4.1M", 5,000,000 -> "5M", 820,000 -> "820K", 900 -> "900". */
export const formatCharCount = (chars: number): string => {
  const trim = (n: number): string => n.toFixed(1).replace(/\.0$/, '');
  if (chars >= 1_000_000) return `${trim(chars / 1_000_000)}M`;
  if (chars >= 1_000) return `${Math.round(chars / 1_000)}K`;
  return String(chars);
};

/** The early-warning text. States that the figures are an estimate and shows both. */
export const formatStorageUsageNotice = (
  used: number,
  limit: number = ESTIMATED_STORAGE_LIMIT_CHARS
): string =>
  `Storage is about ${formatCharCount(used)} of an estimated ${formatCharCount(limit)} characters (an estimate: browsers don't report the real limit). Export or delete armies to free space.`;

/** The early-warning notice for this storage, or null while use is below the threshold. */
export const getStorageUsageNotice = (storage: Storage): string | null => {
  const used = getStorageUsage(storage);
  return isStorageNearLimit(used) ? formatStorageUsageNotice(used) : null;
};

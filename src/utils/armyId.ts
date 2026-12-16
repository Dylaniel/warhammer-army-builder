import { Army } from '../types/army';

let fallbackCounter = 0;

/**
 * A new army id. Uses `crypto.randomUUID()` when the browser has it (it only exists in secure
 * contexts: https or localhost). Otherwise falls back to the time, a per-session counter and a
 * random part: the counter alone makes ids unique within one tab, the rest keeps two tabs apart.
 */
export const generateArmyId = (): string => {
  const cryptoApi: Crypto | undefined = (globalThis as { crypto?: Crypto }).crypto;
  if (cryptoApi !== undefined && typeof cryptoApi.randomUUID === 'function') {
    return cryptoApi.randomUUID();
  }
  fallbackCounter += 1;
  const random = Math.random().toString(36).slice(2, 10);
  return `army-${Date.now().toString(36)}-${fallbackCounter.toString(36)}-${random}`;
};

/**
 * Turns army data into a new army with a fresh id. The id is set last, so an `id` that sneaked
 * into `data` (a file, a form) can never survive: creating and importing always make a new army.
 */
export const withNewArmyId = (data: Omit<Army, 'id'>): Army => ({
  ...data,
  id: generateArmyId(),
});

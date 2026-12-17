import { toArmyFileName } from './armyFileName';
import type { BackupInfo } from './storedArmies';

/**
 * The download file name for a backup: "OpenForge backup 2026-12-16 18-00-00.json", or without
 * the time when the key has none. Made safe for every file system by `toArmyFileName`.
 */
export const backupFileName = (backup: BackupInfo): string =>
  toArmyFileName(
    backup.savedAt === null
      ? 'OpenForge backup'
      : `OpenForge backup ${backup.savedAt.slice(0, 19).replace('T', ' ').replace(/:/g, '-')}`
  );

/** A backup's size for people: "850 characters", "12.3k characters". */
export const formatBackupSize = (chars: number): string =>
  chars < 1000 ? `${chars} characters` : `${(chars / 1000).toFixed(1)}k characters`;

import { describe, it, expect } from 'vitest';
import { backupFileName, formatBackupSize } from './backupDisplay';

describe('backupFileName', () => {
  it('names a backup by its time, safe for every file system', () => {
    const name = backupFileName({
      key: 'armies-unreadable-backup-2026-12-16T18:00:00.000Z',
      savedAt: '2026-12-16T18:00:00.000Z',
      size: 10,
    });
    expect(name).toBe('OpenForge backup 2026-12-16 18-00-00.json');
    expect(name).not.toMatch(/[:/\\*?"<>|]/);
  });

  it('falls back to a plain name when the key has no time', () => {
    expect(backupFileName({ key: 'armies-unreadable-backup', savedAt: null, size: 1 })).toBe(
      'OpenForge backup.json'
    );
  });
});

describe('formatBackupSize', () => {
  it('shows small sizes exactly and larger ones in thousands', () => {
    expect(formatBackupSize(0)).toBe('0 characters');
    expect(formatBackupSize(999)).toBe('999 characters');
    expect(formatBackupSize(1000)).toBe('1.0k characters');
    expect(formatBackupSize(12345)).toBe('12.3k characters');
  });
});

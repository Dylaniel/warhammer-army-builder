import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

import { getLinkStatus, linkData, resolveDataSource, unlinkData } from './link-data.mjs';

const tempDirs: string[] = [];

const makeTempDir = (): string => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'openforge-link-data-'));
  tempDirs.push(dir);
  return dir;
};

const writeFakeTenthData = (tenthDir: string, includeRawData = true): void => {
  fs.mkdirSync(path.join(tenthDir, 'factions-v3'), { recursive: true });
  fs.writeFileSync(path.join(tenthDir, 'factions-v3', 'space-marines.json'), '[{"id":"test"}]');
  fs.writeFileSync(path.join(tenthDir, 'chapterOverlays.json'), '{"Ultramarines":{}}');
  if (includeRawData) {
    fs.mkdirSync(path.join(tenthDir, 'raw-data'), { recursive: true });
    fs.writeFileSync(path.join(tenthDir, 'raw-data', 'sample.gst'), '<gameSystem/>');
  }
};

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop() as string;
    const appDir = path.join(dir, 'warhammer-army-builder');
    if (fs.existsSync(appDir)) {
      try {
        unlinkData(appDir);
      } catch {
        // Test may have created a non-link directory to test refusal; remove it after.
      }
    }
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('link-data.mjs', () => {
  it('auto-detects flat sibling warhammerEditionData/10th', () => {
    const ws = makeTempDir();
    const app = path.join(ws, 'warhammer-army-builder');
    const tenth = path.join(ws, 'warhammerEditionData', '10th');
    fs.mkdirSync(app, { recursive: true });
    writeFakeTenthData(tenth);

    expect(resolveDataSource(app)).toBe(tenth);
  });

  it('auto-detects nested sibling warhammerEditionData/warhammerEditionData/10th', () => {
    const ws = makeTempDir();
    const app = path.join(ws, 'warhammer-army-builder');
    const tenth = path.join(ws, 'warhammerEditionData', 'warhammerEditionData', '10th');
    fs.mkdirSync(app, { recursive: true });
    writeFakeTenthData(tenth);

    expect(resolveDataSource(app)).toBe(tenth);
  });

  it('accepts explicit source pointing at either repo root or 10th/', () => {
    const ws = makeTempDir();
    const app = path.join(ws, 'warhammer-army-builder');
    const repoRoot = path.join(ws, 'custom-data');
    const tenth = path.join(repoRoot, '10th');
    fs.mkdirSync(app, { recursive: true });
    writeFakeTenthData(tenth);

    expect(resolveDataSource(app, repoRoot)).toBe(tenth);
    expect(resolveDataSource(app, tenth)).toBe(tenth);
  });

  it('links, reports status, re-links idempotently, and unlinks without touching source files', () => {
    const ws = makeTempDir();
    const app = path.join(ws, 'warhammer-army-builder');
    const tenth = path.join(ws, 'warhammerEditionData', '10th');
    fs.mkdirSync(app, { recursive: true });
    writeFakeTenthData(tenth);

    const first = linkData(app);
    expect(first.sourceDir).toBe(tenth);
    expect(first.actions.map((a) => a.path)).toEqual([
      'src/data/factions-v3',
      'src/data/chapterOverlays.json',
      'raw-data',
    ]);

    const status = getLinkStatus(app);
    expect(status[0].state).toBe('linked');
    expect(status[1].state).toBe('file');
    expect(status[2].state).toBe('missing'); // this source has no stat corrections
    expect(status[3].state).toBe('linked');

    // Re-linking should be idempotent.
    linkData(app);
    expect(fs.readFileSync(path.join(app, 'src/data/factions-v3/space-marines.json'), 'utf8')).toBe(
      '[{"id":"test"}]'
    );

    const unlinked = unlinkData(app);
    expect(unlinked.removed).toEqual([
      'src/data/factions-v3',
      'raw-data',
      'src/data/chapterOverlays.json',
    ]);
    expect(getLinkStatus(app).every((s) => s.state === 'missing')).toBe(true);

    // Source files stay intact after unlink.
    expect(fs.existsSync(path.join(tenth, 'factions-v3', 'space-marines.json'))).toBe(true);
    expect(fs.existsSync(path.join(tenth, 'chapterOverlays.json'))).toBe(true);
    expect(fs.existsSync(path.join(tenth, 'raw-data', 'sample.gst'))).toBe(true);
  });

  it('links the stat corrections when the source has them, and unlinks them', () => {
    const ws = makeTempDir();
    const app = path.join(ws, 'warhammer-army-builder');
    const tenth = path.join(ws, 'warhammerEditionData', '10th');
    const linked = path.join(app, 'src', 'data', 'stat-corrections.json');
    fs.mkdirSync(app, { recursive: true });
    writeFakeTenthData(tenth);
    fs.writeFileSync(path.join(tenth, 'stat-corrections.json'), '[]');

    expect(linkData(app).actions.map((a) => a.path)).toContain('src/data/stat-corrections.json');
    expect(fs.readFileSync(linked, 'utf8')).toBe('[]');
    expect(getLinkStatus(app).find((s) => s.path === 'src/data/stat-corrections.json')?.state).toBe('file');

    expect(unlinkData(app).removed).toContain('src/data/stat-corrections.json');
    expect(fs.existsSync(linked)).toBe(false);
    expect(fs.existsSync(path.join(tenth, 'stat-corrections.json'))).toBe(true);
  });

  it('leaves no stat corrections behind when the source has none', () => {
    const ws = makeTempDir();
    const app = path.join(ws, 'warhammer-army-builder');
    const linked = path.join(app, 'src', 'data', 'stat-corrections.json');
    fs.mkdirSync(path.dirname(linked), { recursive: true });
    fs.writeFileSync(linked, '[]');
    writeFakeTenthData(path.join(ws, 'warhammerEditionData', '10th'));

    linkData(app);
    expect(fs.existsSync(linked)).toBe(false);
  });

  it('refuses to overwrite a real non-link directory', () => {
    const ws = makeTempDir();
    const app = path.join(ws, 'warhammer-army-builder');
    const tenth = path.join(ws, 'warhammerEditionData', '10th');
    const realFactions = path.join(app, 'src', 'data', 'factions-v3');
    fs.mkdirSync(realFactions, { recursive: true });
    fs.writeFileSync(path.join(realFactions, 'keep.json'), '[]');
    writeFakeTenthData(tenth);

    expect(() => linkData(app)).toThrow(/Refusing to overwrite non-link path/);
    expect(fs.existsSync(path.join(realFactions, 'keep.json'))).toBe(true);
  });

  it('throws a clear error when no data source exists', () => {
    const ws = makeTempDir();
    const app = path.join(ws, 'warhammer-army-builder');
    fs.mkdirSync(app, { recursive: true });

    expect(() => resolveDataSource(app, path.join(ws, 'does-not-exist'))).toThrow(
      /Could not locate 10th-edition data/
    );
  });
});

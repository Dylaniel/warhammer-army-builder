import { execFileSync } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { pathToFileURL } from 'url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { fetchData, hasBsdataFiles, runCli } from './fetch-data';

function listLeftovers(parentDir: string): string[] {
  return fs
    .readdirSync(parentDir)
    .filter((name) => name.startsWith('.raw-data-fetch-') || name.startsWith('.raw-data-old-'));
}

function makeTempSandbox(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'openforge-fetch-data-test-'));
}

describe('hasBsdataFiles', () => {
  let sandboxDir = '';

  beforeEach(() => {
    sandboxDir = makeTempSandbox();
  });

  afterEach(() => {
    if (sandboxDir) {
      fs.rmSync(sandboxDir, { recursive: true, force: true, maxRetries: 3, retryDelay: 50 });
    }
  });

  it('returns true when .cat or .gst files exist and false otherwise', () => {
    const emptyDir = path.join(sandboxDir, 'empty');
    fs.mkdirSync(emptyDir);
    expect(hasBsdataFiles(emptyDir)).toBe(false);

    const txtDir = path.join(sandboxDir, 'txt-only');
    fs.mkdirSync(txtDir);
    fs.writeFileSync(path.join(txtDir, 'README.md'), 'hi');
    expect(hasBsdataFiles(txtDir)).toBe(false);

    const catDir = path.join(sandboxDir, 'with-cat');
    fs.mkdirSync(catDir);
    fs.writeFileSync(path.join(catDir, 'Orks.cat'), '<catalogue/>');
    expect(hasBsdataFiles(catDir)).toBe(true);

    const gstDir = path.join(sandboxDir, 'with-gst');
    fs.mkdirSync(gstDir);
    fs.writeFileSync(path.join(gstDir, 'Warhammer 40,000.gst'), '<gameSystem/>');
    expect(hasBsdataFiles(gstDir)).toBe(true);

    expect(hasBsdataFiles(path.join(sandboxDir, 'missing'))).toBe(false);
  });
});

describe('fetchData', () => {
  let sandboxDir = '';

  beforeEach(() => {
    sandboxDir = makeTempSandbox();
  });

  afterEach(() => {
    if (sandboxDir) {
      fs.rmSync(sandboxDir, { recursive: true, force: true, maxRetries: 3, retryDelay: 50 });
    }
  });

  it('preserves existing targetDir byte-for-byte when cloneFn throws and leaves no temp/backup dirs', () => {
    const targetDir = path.join(sandboxDir, 'raw-data');
    fs.mkdirSync(targetDir);
    const existingBytes = Buffer.from([0x3c, 0x67, 0x73, 0x74, 0x2f, 0x3e, 0x0a]);
    fs.writeFileSync(path.join(targetDir, 'Existing.gst'), existingBytes);

    expect(() =>
      fetchData({
        targetDir,
        cloneFn: (_url, destDir) => {
          fs.writeFileSync(path.join(destDir, 'partial.tmp'), 'incomplete');
          throw new Error('network down');
        },
      })
    ).toThrow(/preserved/i);

    expect(fs.readdirSync(targetDir)).toEqual(['Existing.gst']);
    expect(fs.readFileSync(path.join(targetDir, 'Existing.gst'))).toEqual(existingBytes);
    expect(listLeftovers(sandboxDir)).toEqual([]);
  });

  it('fails and preserves existing targetDir byte-for-byte when clone produces no .cat or .gst files', () => {
    const targetDir = path.join(sandboxDir, 'raw-data');
    fs.mkdirSync(targetDir);
    const existingBytes = Buffer.from('original-catalogue-bytes', 'utf8');
    fs.writeFileSync(path.join(targetDir, 'Original.cat'), existingBytes);

    expect(() =>
      fetchData({
        targetDir,
        cloneFn: (_url, destDir) => {
          fs.writeFileSync(path.join(destDir, 'README.md'), 'not bsdata');
        },
      })
    ).toThrow(/preserved/i);

    expect(fs.readdirSync(targetDir)).toEqual(['Original.cat']);
    expect(fs.readFileSync(path.join(targetDir, 'Original.cat'))).toEqual(existingBytes);
    expect(listLeftovers(sandboxDir)).toEqual([]);
  });

  it('replaces existing targetDir with valid stubbed clone contents and cleans up temp/backup dirs', () => {
    const targetDir = path.join(sandboxDir, 'raw-data');
    fs.mkdirSync(targetDir);
    fs.writeFileSync(path.join(targetDir, 'Old.cat'), 'old-data');

    const result = fetchData({
      targetDir,
      cloneFn: (_url, destDir) => {
        fs.writeFileSync(path.join(destDir, 'New.cat'), '<catalogue name="New"/>');
      },
    });

    expect(result).toEqual({ targetDir, replaced: true });
    expect(fs.readdirSync(targetDir)).toEqual(['New.cat']);
    expect(fs.readFileSync(path.join(targetDir, 'New.cat'), 'utf8')).toBe(
      '<catalogue name="New"/>'
    );
    expect(listLeftovers(sandboxDir)).toEqual([]);
  });

  it('replaces existing targetDir via default git clone of a local git repo containing Test.gst', () => {
    const sourceRepoDir = path.join(sandboxDir, 'local-bsdata-repo');
    fs.mkdirSync(sourceRepoDir);
    const gstContent = '<?xml version="1.0" encoding="UTF-8"?><gameSystem id="test" name="Test"/>';
    fs.writeFileSync(path.join(sourceRepoDir, 'Test.gst'), gstContent, 'utf8');

    execFileSync('git', ['init'], { cwd: sourceRepoDir, stdio: 'pipe' });
    execFileSync('git', ['config', 'user.email', 'test@example.com'], {
      cwd: sourceRepoDir,
      stdio: 'pipe',
    });
    execFileSync('git', ['config', 'user.name', 'OpenForge Test'], {
      cwd: sourceRepoDir,
      stdio: 'pipe',
    });
    execFileSync('git', ['add', 'Test.gst'], { cwd: sourceRepoDir, stdio: 'pipe' });
    execFileSync('git', ['commit', '-m', 'Add Test.gst'], { cwd: sourceRepoDir, stdio: 'pipe' });

    const targetDir = path.join(sandboxDir, 'raw-data');
    fs.mkdirSync(targetDir);
    fs.writeFileSync(path.join(targetDir, 'Stale.cat'), 'stale');

    const result = fetchData({
      targetDir,
      repoUrl: pathToFileURL(sourceRepoDir).href,
    });

    expect(result).toEqual({ targetDir, replaced: true });
    expect(fs.existsSync(path.join(targetDir, 'Stale.cat'))).toBe(false);
    expect(fs.readFileSync(path.join(targetDir, 'Test.gst'), 'utf8')).toBe(gstContent);
    expect(fs.existsSync(path.join(targetDir, '.git'))).toBe(true);
    expect(listLeftovers(sandboxDir)).toEqual([]);
  }, 30_000);

  it('succeeds for a fresh install when targetDir and its parent directory do not exist yet', () => {
    const nestedParent = path.join(sandboxDir, 'nested', 'parent');
    const targetDir = path.join(nestedParent, 'raw-data');

    const result = fetchData({
      targetDir,
      cloneFn: (_url, destDir) => {
        fs.writeFileSync(path.join(destDir, 'Fresh.gst'), '<gameSystem/>');
      },
    });

    expect(result).toEqual({ targetDir, replaced: false });
    expect(fs.readFileSync(path.join(targetDir, 'Fresh.gst'), 'utf8')).toBe('<gameSystem/>');
    expect(listLeftovers(nestedParent)).toEqual([]);
  });

  it('refuses when targetDir is a symlink or junction without deleting the target or the link', () => {
    const realDir = path.join(sandboxDir, 'real-raw-data');
    fs.mkdirSync(realDir);
    fs.writeFileSync(path.join(realDir, 'Important.gst'), 'keep-me', 'utf8');

    const linkPath = path.join(sandboxDir, 'raw-data-link');
    const linkType = process.platform === 'win32' ? 'junction' : 'dir';
    fs.symlinkSync(realDir, linkPath, linkType);

    const cloneSpy = vi.fn();

    expect(() =>
      fetchData({
        targetDir: `${linkPath}${path.sep}`,
        cloneFn: cloneSpy,
      })
    ).toThrow(/symbolic link or junction/i);

    expect(cloneSpy).not.toHaveBeenCalled();
    expect(fs.lstatSync(linkPath).isSymbolicLink()).toBe(true);
    expect(fs.readFileSync(path.join(realDir, 'Important.gst'), 'utf8')).toBe('keep-me');
    expect(listLeftovers(sandboxDir)).toEqual([]);
  });
});

describe('runCli', () => {
  let sandboxDir = '';

  beforeEach(() => {
    sandboxDir = makeTempSandbox();
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
    fs.rmSync(sandboxDir, { recursive: true, force: true, maxRetries: 3, retryDelay: 50 });
  });

  // cloneFn and targetDir are stubbed so a broken guard still cannot reach the network or raw-data/.
  it('refuses without --force-live-fetch, before cloning or touching the target', () => {
    const cloneFn = vi.fn();
    const targetDir = path.join(sandboxDir, 'raw-data');

    expect(runCli([], { targetDir, cloneFn })).toBe(1);
    expect(runCli(['--force'], { targetDir, cloneFn })).toBe(1);

    expect(cloneFn).not.toHaveBeenCalled();
    expect(fs.readdirSync(sandboxDir)).toEqual([]);
    expect(console.error).toHaveBeenCalledWith(expect.stringMatching(/DMCA.*[\s\S]*pinned/));
  });

  it('fetches as before with --force-live-fetch', () => {
    const targetDir = path.join(sandboxDir, 'raw-data');
    const cloneFn = (_url: string, destDir: string) =>
      fs.writeFileSync(path.join(destDir, 'New.cat'), '<catalogue/>');

    expect(runCli(['--force-live-fetch'], { targetDir, cloneFn })).toBe(0);
    expect(fs.readdirSync(targetDir)).toEqual(['New.cat']);
  });
});

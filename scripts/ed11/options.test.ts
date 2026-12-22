import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { FACTIONS, FACTION_SLUGS } from './factions';
import { outputFolder, parseOptions } from './options';
import { writeFolder } from './output';

const made: string[] = [];
const tempDir = (): string => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ed11-options-'));
  made.push(dir);
  return dir;
};
afterEach(() => {
  for (const dir of made.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

describe('parseOptions', () => {
  it('builds every official faction into the data repo when nothing is asked', () => {
    expect(parseOptions([])).toEqual({ data: undefined, factions: FACTION_SLUGS, out: undefined });
  });

  it('has 30 official factions, each once', () => {
    expect(FACTION_SLUGS).toEqual(FACTIONS.map((f) => f.slug));
    expect(new Set(FACTION_SLUGS).size).toBe(30);
  });

  it('takes all factions, or a list, into another folder', () => {
    expect(parseOptions(['--factions', 'all', '--out', 'x']).factions).toHaveLength(
      FACTIONS.length
    );
    expect(parseOptions(['--out', 'x', '--factions', 'orks,necrons']).factions).toEqual([
      'orks',
      'necrons',
    ]);
    expect(parseOptions(['--out', 'x']).factions).toEqual(FACTION_SLUGS);
  });

  it('refuses factions for the data repo, an unknown faction and a malformed list', () => {
    expect(() => parseOptions(['--factions', 'all'])).toThrow('usage:');
    expect(() => parseOptions(['--factions', 'moths', '--out', 'x'])).toThrow('called moths');
    expect(() => parseOptions(['--nope', 'x'])).toThrow('usage:');
    expect(() => parseOptions(['--out'])).toThrow('usage:');
    expect(() => parseOptions(['--out', 'x', '--out', 'y'])).toThrow('usage:');
  });
});

describe('outputFolder', () => {
  /** A repository with a second checkout outside it, as a worktree is. */
  const repos = () => {
    const main = tempDir();
    const tree = tempDir();
    const own = path.join(main, '.git', 'worktrees', 'tree');
    fs.mkdirSync(own, { recursive: true });
    fs.writeFileSync(path.join(own, 'commondir'), '../..\n');
    fs.writeFileSync(path.join(tree, '.git'), `gitdir: ${own}\n`);
    return { main, tree, data: tempDir() };
  };

  it('takes a folder outside both repositories, whether or not it exists', () => {
    const { tree, data } = repos();
    const out = path.join(tempDir(), 'new', 'folder');
    expect(outputFolder(out, tree, data)).toBe(
      path.join(fs.realpathSync.native(path.dirname(path.dirname(out))), 'new', 'folder')
    );
  });

  it('refuses every checkout of the public repo, and the data repo', () => {
    const { main, tree, data } = repos();
    for (const out of [tree, path.join(tree, 'out'), main, path.join(main, 'deep', 'out')]) {
      expect(() => outputFolder(out, tree, data)).toThrow('public repo');
    }
    expect(() => outputFolder(path.join(tree, 'out'), main, data)).toThrow('public repo');
    expect(() => outputFolder(path.join(data, '11th'), tree, data)).toThrow('data repo');
  });

  it('refuses every checkout of the data repo, also one outside its folder', () => {
    const publicRepo = repos().tree;
    const { main, tree } = repos();
    for (const out of [tree, path.join(tree, 'deep', 'out')]) {
      expect(() => outputFolder(out, publicRepo, main), out).toThrow('data repo');
    }
    expect(() => outputFolder(path.join(main, 'out'), publicRepo, tree)).toThrow('data repo');
    // A repository of its own is neither.
    const clone = tempDir();
    fs.mkdirSync(path.join(clone, '.git'));
    expect(() => outputFolder(path.join(clone, 'out'), publicRepo, main)).not.toThrow();
  });

  it('follows a link into the public repo', () => {
    const { tree, data } = repos();
    const link = path.join(tempDir(), 'link');
    fs.symlinkSync(tree, link, 'junction');
    expect(() => outputFolder(path.join(link, 'out'), tree, data)).toThrow('public repo');
    fs.unlinkSync(link);
  });
});

describe('writeFolder', () => {
  it('writes the files into the folder, making its parts', () => {
    const folder = fs.realpathSync.native(tempDir());
    writeFolder(folder, [{ relative: 'factions/a.json', content: 'x\n' }]);
    expect(fs.readFileSync(path.join(folder, 'factions', 'a.json'), 'utf8')).toBe('x\n');
  });

  it('writes no new file through a linked folder, and no file at all', () => {
    const folder = fs.realpathSync.native(tempDir());
    const elsewhere = tempDir();
    const link = path.join(folder, 'factions');
    fs.symlinkSync(elsewhere, link, 'junction');
    const outputs = ['a.json', 'factions/b.json'].map((relative) => ({ relative, content: 'x' }));
    expect(() => writeFolder(folder, outputs)).toThrow('it is a link');
    expect(fs.readdirSync(elsewhere)).toEqual([]);
    expect(fs.readdirSync(folder)).toEqual(['factions']);
    fs.unlinkSync(link);
  });

  it('refuses a link that leads nowhere', () => {
    const folder = fs.realpathSync.native(tempDir());
    const gone = path.join(tempDir(), 'gone');
    fs.mkdirSync(gone);
    const link = path.join(folder, 'reports');
    fs.symlinkSync(gone, link, 'junction');
    fs.rmdirSync(gone);
    expect(() => writeFolder(folder, [{ relative: 'reports', content: 'x' }])).toThrow(
      'it is a link'
    );
    expect(fs.lstatSync(link).isSymbolicLink()).toBe(true);
    fs.unlinkSync(link);
  });
});

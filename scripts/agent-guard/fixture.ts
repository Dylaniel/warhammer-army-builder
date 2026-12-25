// Temp folders with real junctions (plain symlinks on Linux) for the guard's tests. Every link
// points inside the temp root, so removing the root can't reach anything else.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/**
 * root/main  an app checkout with a real node_modules and the data linked in
 * root/wt    a worktree of it, whose node_modules is a junction into main
 * root/data  the private data repo
 * root/unlinked  a worktree with its junctions removed and its hard links still there
 * root/parsed    a worktree holding a real raw-data folder
 * root/...   folders with and without links
 */
export function makeTree(): string {
  const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'openforge-guard-')));
  const at = (name: string): string => path.join(root, name);
  const dir = (name: string): void => {
    fs.mkdirSync(at(name), { recursive: true });
  };
  const file = (name: string): void => {
    dir(path.dirname(name));
    fs.writeFileSync(at(name), '{}');
  };
  const link = (target: string, name: string): void => {
    dir(path.dirname(name));
    fs.symlinkSync(at(target), at(name), 'junction');
  };

  file('data/10th/factions-v3/space-marines.json');
  file('data/10th/chapterOverlays.json');
  file('data/10th/stat-corrections.json');
  file('data/11th/rulings.json');
  file('data/11th/aliases.json');
  file('data/10th/raw-data/game.gst');
  file('data/10th/DATA-NOTES.md');
  file('data/11th/sources/index.md');
  file('data/11th/faction-packs/pack.txt');
  file('data/11th/factions/orks.json');
  file('data/11th/reports/matching.json');
  file('data/10th/print-sources/pages/one.txt');
  file('data/10th/print-sources/list.txt');
  file('data/docs/notes.md');
  dir('data/.git/objects');

  for (const app of ['main', 'wt']) {
    file(`${app}/scripts/parse-bsdata.ts`);
    file(`${app}/src/data/units.json`);
    file(`${app}/README.md`);
    fs.linkSync(at('data/10th/chapterOverlays.json'), at(`${app}/src/data/chapterOverlays.json`));
    fs.linkSync(at('data/10th/stat-corrections.json'), at(`${app}/src/data/stat-corrections.json`));
    link('data/10th/factions-v3', `${app}/src/data/factions-v3`);
    link('data/10th/raw-data', `${app}/raw-data`);
  }
  dir('main/.git');
  const scripts = {
    fetch: 'node scripts/fetch-data.js',
    'fetch-bare': 'node scripts/fetch-data',
    test: 'vitest run',
  };
  fs.writeFileSync(at('main/package.json'), JSON.stringify({ scripts }));
  file('wt/.git');
  file('main/node_modules/pkg/index.js');
  link('main/node_modules', 'wt/node_modules');

  // A link that stays inside its checkout, and one from outside any checkout into one.
  file('wt/inside/real/file.txt');
  link('wt/inside/real', 'wt/inside/alias');
  link('main/node_modules', 'scratch/into');

  for (const app of ['unlinked', 'parsed']) {
    file(`${app}/scripts/parse-bsdata.ts`);
    file(`${app}/src/data/units.json`);
    file(`${app}/.git`);
    fs.linkSync(at('data/10th/chapterOverlays.json'), at(`${app}/src/data/chapterOverlays.json`));
    fs.linkSync(at('data/10th/stat-corrections.json'), at(`${app}/src/data/stat-corrections.json`));
  }
  file('parsed/raw-data/game.gst');

  file('target/keep.txt');
  link('target', 'link');
  link('target', 'with space/link');
  link('target', 'deep/a/b/link');
  file('plain/sub/file.txt');
  file('plain/chapterOverlays.json');
  // A folder that holds what a copy of its contents would put over the data.
  file('backup/factions-v3/space-marines.json');
  // A link that stays inside the folder being deleted takes nothing else with it.
  file('inner/real/file.txt');
  link('inner/real', 'inner/alias');
  // The same names without the layout are not protected.
  file('other/raw-data/notes.txt');
  file('nogit/10th/factions-v3/a.json');
  dir('nogit/11th/sources');
  return root;
}

export function removeTree(root: string): void {
  fs.rmSync(root, { recursive: true, force: true });
}

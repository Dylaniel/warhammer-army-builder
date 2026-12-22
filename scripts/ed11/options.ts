// The arguments of `npm run parse:11e`, and the check on where `--out` may write.

import fs from 'node:fs';
import path from 'node:path';
import { FACTIONS } from './factions';
import { realPath, within } from './output';
import { BUILT } from './unit/faction';

export const USAGE =
  'usage: npm run parse:11e -- [--data <data repo dir>] [--factions <all|slug,...> --out <dir>]';

export interface Options {
  data?: string;
  /** The factions whose unit files are written. */
  factions: string[];
  /** Write here instead of into the data repo's `11th/`. */
  out?: string;
}

const factionList = (value: string): string[] => {
  const known = FACTIONS.map((f) => f.slug);
  if (value === 'all') return known;
  const slugs = value.split(',');
  const unknown = slugs.filter((slug) => !known.includes(slug));
  if (unknown.length) throw new Error(`no faction is called ${unknown.join(', ')}; ${USAGE}`);
  return Array.from(new Set(slugs));
};

/** `--factions` needs `--out`: factions that are not built never reach the data repo. */
export function parseOptions(args: string[]): Options {
  const given = new Map<string, string>();
  for (let i = 0; i < args.length; i += 2) {
    const [name, value] = [args[i], args[i + 1]];
    if (!['--data', '--factions', '--out'].includes(name) || !value || given.has(name))
      throw new Error(USAGE);
    given.set(name, value);
  }
  const factions = given.get('--factions');
  const out = given.get('--out');
  if (factions !== undefined && out === undefined) throw new Error(USAGE);
  return {
    data: given.get('--data'),
    factions: factions === undefined ? BUILT : factionList(factions),
    out,
  };
}

/** The `.git` folder a checkout shares with its repository's other checkouts; null when none. */
function gitCommonDir(folder: string): string | null {
  const entry = path.join(folder, '.git');
  if (!fs.existsSync(entry)) return null;
  if (fs.statSync(entry).isDirectory()) return realPath(entry);
  const pointer = /^gitdir: (.+)$/m.exec(fs.readFileSync(entry, 'utf8'));
  if (!pointer) return null;
  const own = path.resolve(folder, pointer[1].trim());
  const shared = path.join(own, 'commondir');
  if (!fs.existsSync(shared)) return realPath(own);
  return realPath(path.resolve(own, fs.readFileSync(shared, 'utf8').trim()));
}

/**
 * The folder `--out` names, links followed. Refused inside any checkout of the public repo, which
 * must never hold game data, and inside the data repo, whose files only a plain run writes.
 */
export function outputFolder(out: string, repoRoot: string, dataRoot: string): string {
  const target = realPath(out);
  const inside = (root: string): boolean => {
    const real = realPath(root);
    return target === real || within(real, target);
  };
  const repository = gitCommonDir(repoRoot);
  let folder = target;
  let ofThisRepo = false;
  while (!ofThisRepo && path.dirname(folder) !== folder) {
    ofThisRepo = repository !== null && gitCommonDir(folder) === repository;
    folder = path.dirname(folder);
  }
  if (ofThisRepo || inside(repoRoot))
    throw new Error(`refusing to write into ${out}: it is inside the public repo`);
  if (inside(dataRoot))
    throw new Error(`refusing to write into ${out}: it is inside the data repo`);
  return target;
}

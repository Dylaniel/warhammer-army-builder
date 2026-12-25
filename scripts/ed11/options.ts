// The arguments of `npm run parse:11e`, and the check on where `--out` may write.

import fs from 'node:fs';
import path from 'node:path';
import { FACTION_SLUGS } from './factions';
import { realPath, within } from './output';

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
  if (value === 'all') return FACTION_SLUGS;
  const slugs = value.split(',');
  const unknown = slugs.filter((slug) => !FACTION_SLUGS.includes(slug));
  if (unknown.length) throw new Error(`no faction is called ${unknown.join(', ')}; ${USAGE}`);
  return Array.from(new Set(slugs));
};

/** `--factions` needs `--out`: a subset run never writes into the data repo. */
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
    factions: factions === undefined ? FACTION_SLUGS : factionList(factions),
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

/** Whether `target` lies in any checkout of the repository that `root` is a checkout of. */
function inCheckoutOf(root: string, target: string): boolean {
  const repository = gitCommonDir(root);
  if (repository === null) return false;
  for (let folder = target; path.dirname(folder) !== folder; folder = path.dirname(folder))
    if (gitCommonDir(folder) === repository) return true;
  return false;
}

/**
 * Whether a path, as text, is not on a drive letter: `\\server\share`, and the same spelled behind
 * `\\?\UNC\` or another device name. `\\?\C:\` and `\\.\C:\` name a drive.
 */
export const isNetworkPath = (text: string): boolean => /^[\\/]{2}(?![?.][\\/][a-z]:)/i.test(text);

/**
 * Whether the first part of `target` that seems not to be there is there after all: a link that
 * cannot be followed, so what it leads to cannot be judged. Neither a stat nor an lstat sees a
 * Windows junction to a network path; only the listing of its folder does.
 */
function throughDeadLink(target: string): boolean {
  let at = target;
  let missing = '';
  while (!fs.existsSync(at) && path.dirname(at) !== at) {
    missing = path.basename(at);
    at = path.dirname(at);
  }
  if (!missing || !fs.statSync(at).isDirectory()) return false;
  const spelled = (name: string): string =>
    process.platform === 'win32' ? name.toLowerCase() : name;
  return fs
    .readdirSync(at, { withFileTypes: true })
    .some((entry) => entry.isSymbolicLink() && spelled(entry.name) === spelled(missing));
}

/**
 * The folder `--out` names, links followed. Refused inside any checkout of the public repo, which
 * must never hold game data, and inside any checkout of the data repo, whose files only a plain
 * run writes. A separate clone of either has a `.git` of its own and is not recognised. Refused
 * also where that cannot be told: on a network path, however spelled or reached, and behind a
 * link that cannot be followed.
 */
export function outputFolder(out: string, repoRoot: string, dataRoot: string): string {
  const refuse = (why: string): never => {
    throw new Error(`refusing to write into ${out}: ${why}`);
  };
  const network = 'it is a network path, so it cannot be told whether it lies in a checkout';
  // Judged as text first: the file system can be slow to answer for a network path.
  const asked = path.resolve(out);
  if (isNetworkPath(asked)) refuse(network);
  if (throughDeadLink(asked)) refuse('it goes through a link that cannot be followed');
  const target = realPath(asked);
  // A mapped drive or a link can lead to one.
  if (isNetworkPath(target)) refuse(network);
  // The roots are matched with the target by spelling, which says nothing across a network.
  if ([repoRoot, dataRoot].some((root) => isNetworkPath(realPath(root))))
    refuse('the repo or --data is on a network path, so no checkout of it can be recognised');
  const inside = (root: string): boolean => {
    const real = realPath(root);
    return target === real || within(real, target);
  };
  if (inCheckoutOf(repoRoot, target) || inside(repoRoot)) refuse('it is inside the public repo');
  if (inCheckoutOf(dataRoot, target) || inside(dataRoot)) refuse('it is inside the data repo');
  return target;
}

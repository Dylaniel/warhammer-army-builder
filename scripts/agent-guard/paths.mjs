// The filesystem side of the guard: resolving the paths a command names, finding protected data,
// and looking for links under a folder. Read-only.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const WINDOWS = process.platform === 'win32';

/** The private data repo, recognised by layout: `10th/`, `11th/sources/` and a git checkout. */
const DATA_REPO = [
  '10th/factions-v3',
  '10th/chapterOverlays.json',
  '10th/raw-data',
  '11th/sources',
  '11th/faction-packs',
  '11th/factions',
  '11th/reports',
];
/** Of the data repo: every folder in these is one no recursive delete takes, and so is `.git`. */
const DATA_EDITIONS = ['10th', '11th'];
/** A checkout of this app. chapterOverlays.json is a hard link, so it is matched by path. */
const APP_REPO = ['src/data/factions-v3', 'src/data/chapterOverlays.json', 'raw-data'];
/**
 * Files kept by hand: a file-edit tool changes them, but no shell command overwrites or deletes
 * them. stat-corrections.json is one file under a name in each repository, hard linked.
 */
const DATA_BY_HAND = ['10th/stat-corrections.json', '11th/rulings.json', '11th/aliases.json'];
const APP_BY_HAND = ['src/data/stat-corrections.json'];
const NEITHER = { written: [], byHand: [] };

const SKIP_DIRS = new Set(['node_modules', '.git', '.next']);
const MAX_DEPTH = 8;
export const MAX_ENTRIES = 20000;
const MAX_MATCHES = 500;
/** Longer than any path in use: resolving one costs the square of its length. */
const MAX_PATH_LENGTH = 4096;
/** More `*` than this in one part of a glob can make matching it take minutes. */
const MAX_STARS = 4;

/** For comparing: forward slashes, no trailing slash, and no case on Windows. */
function key(file) {
  const unified = file.replace(/\\/g, '/').replace(/(?<=.)\/$/, '');
  return WINDOWS ? unified.toLowerCase() : unified;
}

function isInside(child, parent) {
  const a = key(child);
  const b = key(parent);
  return a === b || a.startsWith(b.endsWith('/') ? b : `${b}/`);
}

export function lstat(file) {
  try {
    return fs.lstatSync(file);
  } catch {
    return null;
  }
}

export function isDirectory(file) {
  try {
    return fs.statSync(file).isDirectory();
  } catch {
    return false;
  }
}

/**
 * The absolute path a command means, or null when it is relative and the folder isn't known, or it
 * is longer than MAX_PATH_LENGTH.
 * Takes either slash, Git Bash's `/c/...` and `/tmp`, `~`, `file:` URLs and PowerShell's
 * `FileSystem::` prefix, with or without its module name.
 * @param {string} file
 * @param {string | null} cwd
 */
export function absolute(file, cwd) {
  if (!file) return null;
  let name = file.replace(/^(microsoft\.powershell\.core[\\/])?filesystem::/i, '');
  if (name.startsWith('file://')) name = fileURLToPath(name);
  if (name.length > MAX_PATH_LENGTH) return null;
  name = name.replace(/\\/g, '/').replace(/^\/\/\?\//, '');
  if (name === '~' || name.startsWith('~/')) name = os.homedir() + name.slice(1);
  if (WINDOWS) {
    name = name.replace(/^\/([a-z])(\/|$)/i, '$1:/');
    name = name.replace(/^\/tmp(?=\/|$)/, () => os.tmpdir());
  }
  if (!path.isAbsolute(name) && !cwd) return null;
  const resolved = path.isAbsolute(name) ? path.resolve(name) : path.resolve(cwd, name);
  return resolved.length > MAX_PATH_LENGTH ? null : resolved;
}

/**
 * Whether `core.hooksPath` set to `value` keeps the project's own hooks: `.githooks`, or the
 * absolute path of that folder in a checkout of this app.
 */
export function isProjectHooks(value) {
  if (/^(\.[\\/])*\.githooks[\\/]*$/i.test(value)) return true;
  const file = absolute(value, null);
  if (!file || path.basename(file).toLowerCase() !== '.githooks') return false;
  return fs.existsSync(path.join(path.dirname(file), 'scripts/parse-bsdata.ts'));
}

/** `file` with every link resolved, including when its last parts don't exist. */
export function realOf(file) {
  try {
    return fs.realpathSync.native(file);
  } catch {
    const parent = path.dirname(file);
    return parent === file ? file : path.join(realOf(parent), path.basename(file));
  }
}

function ancestors(file) {
  const all = [file];
  while (path.dirname(all[all.length - 1]) !== all[all.length - 1])
    all.push(path.dirname(all[all.length - 1]));
  return all;
}

/** The nearest folder at or above `dir` that is a git checkout or worktree, or null. */
export const checkoutOf = (dir) =>
  ancestors(dir).find((folder) => fs.existsSync(path.join(folder, '.git'))) ?? null;

/** `leadsAway` by folder, as the matches of a glob share their parents. */
const crossings = new Map();

/** Whether `dir` is a link out of the checkout it lies in, or from outside any checkout into one. */
function leadsAway(dir) {
  let found = crossings.get(dir);
  if (found !== undefined) return found;
  found = Boolean(lstat(dir)?.isSymbolicLink()) && isDirectory(dir);
  if (found) {
    const target = realOf(dir);
    const home = checkoutOf(path.dirname(dir));
    found = home ? !isInside(target, realOf(home)) : checkoutOf(target) !== null;
  }
  crossings.set(dir, found);
  return found;
}

/**
 * A link above `file` through which a delete of it would reach another place (`leadsAway`). So a
 * worktree's `node_modules` counts, and a linked home or temp folder with no checkout around it
 * doesn't.
 * @param {string} file
 */
export const linkAbove = (file) => ancestors(path.dirname(file)).find(leadsAway) ?? null;

/** `protectedIn` by folder, so that many targets don't ask about their shared parents again. */
const layouts = new Map();

/** Call before each check: the folders may have changed since the last one. */
export function forgetLayouts() {
  layouts.clear();
  crossings.clear();
}

/** The protected paths of the repository rooted at `dir`; none if it is neither repository. */
function protectedIn(dir) {
  let found = layouts.get(dir);
  if (!found) layouts.set(dir, (found = layoutOf(dir)));
  return found;
}

function layoutOf(dir) {
  const has = (name) => fs.existsSync(path.join(dir, name));
  if (has('10th') && has('11th/sources') && has('.git'))
    return { written: DATA_REPO, byHand: DATA_BY_HAND };
  if (has('scripts/parse-bsdata.ts') && has('src/data'))
    return { written: APP_REPO, byHand: APP_BY_HAND };
  return NEITHER;
}

/**
 * Whether `file`, as written or with its links resolved, is protected data.
 * @param {string} file
 * @param {{ edit?: boolean }} [by] `edit`: a file-edit tool writes it, which hand-kept files allow.
 */
export function isProtected(file, { edit = false } = {}) {
  return [file, realOf(file)].some((candidate) =>
    ancestors(path.dirname(candidate)).some((dir) => {
      const { written, byHand } = protectedIn(dir);
      return [...written, ...(edit ? [] : byHand)].some((name) =>
        isInside(candidate, path.join(dir, name))
      );
    })
  );
}

/**
 * Whether no recursive delete may take the folder `file`: one in `10th/` or `11th/` of the data
 * repo, or that repo's `.git`.
 */
export function isDataFolder(file) {
  return [file, realOf(file)].some((candidate) =>
    ancestors(path.dirname(candidate)).some(
      (dir) =>
        protectedIn(dir).written === DATA_REPO &&
        (key(candidate) === key(path.join(dir, '.git')) ||
          DATA_EDITIONS.some((name) => isInside(candidate, path.join(dir, name))))
    )
  );
}

/**
 * Protected data below the folder `dir` that deleting it would lose, or null. A file with another
 * hard link (a checkout's chapterOverlays.json) survives the delete under its other name.
 */
export function protectedBelow(dir) {
  for (const candidate of [dir, realOf(dir)]) {
    for (const root of ancestors(candidate)) {
      const { written, byHand } = protectedIn(root);
      for (const name of [...written, ...byHand]) {
        const file = path.join(root, name);
        const found = isInside(file, candidate) ? lstat(file) : null;
        if (found && !(found.isFile() && found.nlink > 1)) return file;
      }
    }
  }
  return null;
}

/**
 * Looks, shallowest first, for what a recursive delete of `dir` must not reach: a link to a
 * directory outside `dir`, or a repository holding protected data. Does not follow links or enter
 * node_modules, .git or .next, and gives up (null) once the budget is spent or its time is up.
 * @param {string} dir A real directory.
 * @param {{ left: number, until?: number }} budget Entries still to read, and the time to stop at,
 *   shared by the targets of one command.
 * @returns {{ link: string } | { data: string } | null}
 */
export function findHazard(dir, budget) {
  const root = realOf(dir);
  const queue = [{ dir, depth: 0 }];
  let data = null;
  for (let i = 0; i < queue.length && budget.left > 0; i += 1) {
    if (Date.now() > (budget.until ?? Infinity)) break;
    const { dir: current, depth } = queue[i];
    let entries;
    try {
      entries = fs.readdirSync(current, { withFileTypes: true });
    } catch {
      continue;
    }
    budget.left -= entries.length;
    const names = new Set(entries.map((e) => e.name));
    if (names.has('10th') || names.has('scripts')) data ??= protectedBelow(current);
    for (const entry of entries) {
      const full = path.join(current, entry.name);
      if (entry.isSymbolicLink()) {
        if (isDirectory(full) && !isInside(realOf(full), root)) return { link: full };
      } else if (entry.isDirectory() && depth < MAX_DEPTH && !SKIP_DIRS.has(entry.name)) {
        queue.push({ dir: full, depth: depth + 1 });
      }
    }
  }
  return data ? { data } : null;
}

export const isSkipped = (file) => SKIP_DIRS.has(path.basename(file));

export const hasGlob = (text) => /[*?[]/.test(text);

/** A PowerShell pattern as the path it spells: a backtick takes the next character as it is. */
export const unescapeGlob = (text) => text.replace(/`(.)/g, '$1');

/** @param {boolean} [escapes] Whether a backtick escapes, as in PowerShell's patterns. */
export const isPattern = (text, escapes = false) =>
  hasGlob(escapes ? text.replace(/`./g, '') : text);

/** A `[...]` at the start of the text: its `!` or `^`, and what is between. */
const BRACKETS = /^\[([!^]?)(\]?(?:\[:[a-z]+:\]|[^\]])*)\]/;

/**
 * @param {boolean} negates Whether `[!...]` and `[^...]` mean "none of these", as in bash.
 * @param {boolean} escapes See `isPattern`.
 */
function segmentPattern(segment, negates, escapes) {
  let source = '';
  let stars = 0;
  for (let i = 0; i < segment.length; i += 1) {
    const escaped = escapes && segment[i] === '`' && i + 1 < segment.length;
    if (escaped) i += 1;
    const char = segment[i];
    const set = !escaped && char === '[' ? BRACKETS.exec(segment.slice(i)) : null;
    if (set) {
      const [whole, mark, body] = set;
      const not = negates && mark !== '';
      const members = `${not ? '' : mark}${body}`;
      // A named class such as `[[:alpha:]]` is read as any character.
      if (body.includes('[:')) source += '.';
      else if (members === '') source += '\\[\\]';
      else source += `[${not ? '^' : ''}${members.replace(/[\\[\]^]/g, '\\$&')}]`;
      i += whole.length - 1;
    } else if (char === '*' && !escaped) {
      if (segment[i - 1] === '*') continue;
      stars += 1;
      source += '.*';
    } else if (char === '?' && !escaped) source += '.';
    else source += char.replace(/[.*?+^${}()|[\]\\]/, '\\$&');
  }
  if (stars > MAX_STARS) return null;
  try {
    return new RegExp(`^${source}$`, WINDOWS ? 'i' : '');
  } catch {
    return null;
  }
}

/**
 * Splits an absolute path with wildcards into the literal folder before the first one and the
 * existing paths it matches (at most MAX_MATCHES; none once the deadline passes).
 * @param {string} file
 * @param {number} deadline
 * @param {boolean} [negates] See `segmentPattern`.
 * @param {boolean} [escapes] See `isPattern`.
 */
export function expand(file, deadline, negates = false, escapes = false) {
  const parts = file.split(path.sep);
  const wild = (segment) => isPattern(segment, escapes);
  const plain = (segment) => (escapes ? unescapeGlob(segment) : segment);
  const first = parts.findIndex(wild);
  const base = parts.slice(0, first).map(plain).join(path.sep) + path.sep;
  let matches = [path.resolve(base)];
  for (const segment of parts.slice(first)) {
    const pattern = segmentPattern(segment, negates, escapes);
    const next = [];
    for (const dir of matches) {
      if (Date.now() > deadline) return { base: path.resolve(base), matches: [] };
      if (!wild(segment)) {
        if (lstat(path.join(dir, plain(segment)))) next.push(path.join(dir, plain(segment)));
        continue;
      }
      let names = [];
      try {
        names = fs.readdirSync(dir);
      } catch {
        // Not a folder: nothing under it can match.
      }
      for (const name of names) if (pattern?.test(name)) next.push(path.join(dir, name));
    }
    matches = next.slice(0, MAX_MATCHES);
  }
  return { base: path.resolve(base), matches };
}

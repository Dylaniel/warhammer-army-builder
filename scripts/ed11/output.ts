// The only module that writes. It writes inside the data repo's `11th/` and never inside the
// captures, `11th/sources/` and `11th/faction-packs/`, following links so that none of this can
// be got round through one.

import fs from 'node:fs';
import path from 'node:path';

export const within = (parent: string, child: string): boolean => {
  const relative = path.relative(parent, child);
  return (
    relative !== '' &&
    relative !== '..' &&
    !relative.startsWith(`..${path.sep}`) &&
    !path.isAbsolute(relative)
  );
};

/** The path with every existing part of it resolved through links. */
export function realPath(target: string): string {
  const absolute = path.resolve(target);
  let existing = absolute;
  const rest: string[] = [];
  while (!fs.existsSync(existing) && path.dirname(existing) !== existing) {
    rest.unshift(path.basename(existing));
    existing = path.dirname(existing);
  }
  return path.join(fs.realpathSync.native(existing), ...rest);
}

/** The folders of `11th/` that hold byte-exact captures. */
const CAPTURES = ['sources', 'faction-packs'];

export function assertWritable(dataRoot: string, target: string): void {
  const edition = realPath(path.join(dataRoot, '11th'));
  const real = realPath(target);
  const link = fs.existsSync(target) && fs.lstatSync(target).isSymbolicLink();
  const captured = CAPTURES.some((name) => {
    const folder = realPath(path.join(dataRoot, '11th', name));
    return real === folder || within(folder, real);
  });
  if (link || !within(edition, real) || captured) {
    throw new Error(
      `refusing to write ${target}: output goes inside 11th/ and never inside 11th/sources/ ` +
        'or 11th/faction-packs/'
    );
  }
}

export interface Output {
  /** Path inside `11th/` (or the `--out` folder), with `/`. */
  relative: string;
  content: string;
}

interface File {
  target: string;
  content: string;
}

/**
 * Writes the files as one set. Each goes to a temporary file first and is renamed into place;
 * if anything fails, those already replaced are put back and no temporary file is left.
 */
function writeSet(set: File[], rename: (from: string, to: string) => void): void {
  const files = set.map((file) => ({ ...file, temp: `${file.target}.${process.pid}.tmp` }));
  const temps: string[] = [];
  const replaced: { target: string; before: Buffer | null }[] = [];
  try {
    for (const { target, temp, content } of files) {
      fs.mkdirSync(path.dirname(target), { recursive: true });
      // 'wx' fails on anything already there, a link included.
      fs.writeFileSync(temp, content, { encoding: 'utf8', flag: 'wx' });
      temps.push(temp);
    }
    for (const { target, temp } of files) {
      const before = fs.existsSync(target) ? fs.readFileSync(target) : null;
      rename(temp, target);
      replaced.push({ target, before });
    }
  } catch (error) {
    for (const { target, before } of replaced) {
      if (before === null) fs.rmSync(target, { force: true });
      else fs.writeFileSync(target, before);
    }
    throw error;
  } finally {
    for (const temp of temps) fs.rmSync(temp, { force: true });
  }
}

const under = (base: string, relative: string): string => path.join(base, ...relative.split('/'));

export function writeOutputs(
  dataRoot: string,
  outputs: Output[],
  rename: (from: string, to: string) => void = fs.renameSync
): void {
  const files = outputs.map(({ relative, content }) => {
    const target = under(path.join(dataRoot, '11th'), relative);
    assertWritable(dataRoot, target);
    return { target, content };
  });
  writeSet(files, rename);
}

/** Whether `target`, or a folder between it and `folder`, is a link, also one leading nowhere. */
function linked(folder: string, target: string): boolean {
  for (let at = target; at !== folder && path.dirname(at) !== at; at = path.dirname(at))
    if (fs.lstatSync(at, { throwIfNoEntry: false })?.isSymbolicLink()) return true;
  return false;
}

/** The `--out` form. `folder` has passed `outputFolder`, which decides where it may be. */
export function writeFolder(folder: string, outputs: Output[]): void {
  const files = outputs.map(({ relative, content }) => {
    const target = under(folder, relative);
    // A link already in the folder could lead anywhere, also for a file not yet there.
    if (linked(folder, target)) throw new Error(`refusing to write ${target}: it is a link`);
    return { target, content };
  });
  writeSet(files, fs.renameSync);
}

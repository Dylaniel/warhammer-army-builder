// The only module that writes. It writes inside the data repo's `11th/` and never inside
// `11th/sources/`, following links so that neither can be reached through one.

import fs from 'node:fs';
import path from 'node:path';

const within = (parent: string, child: string): boolean => {
  const relative = path.relative(parent, child);
  return (
    relative !== '' &&
    relative !== '..' &&
    !relative.startsWith(`..${path.sep}`) &&
    !path.isAbsolute(relative)
  );
};

/** The path with every existing part of it resolved through links. */
function realPath(target: string): string {
  const absolute = path.resolve(target);
  let existing = absolute;
  const rest: string[] = [];
  while (!fs.existsSync(existing) && path.dirname(existing) !== existing) {
    rest.unshift(path.basename(existing));
    existing = path.dirname(existing);
  }
  return path.join(fs.realpathSync.native(existing), ...rest);
}

export function assertWritable(dataRoot: string, target: string): void {
  const edition = realPath(path.join(dataRoot, '11th'));
  const sources = realPath(path.join(dataRoot, '11th', 'sources'));
  const real = realPath(target);
  const link = fs.existsSync(target) && fs.lstatSync(target).isSymbolicLink();
  if (link || !within(edition, real) || real === sources || within(sources, real)) {
    throw new Error(
      `refusing to write ${target}: output goes inside 11th/ and never inside 11th/sources/`
    );
  }
}

export interface Output {
  /** Path inside `11th/`, with `/`. */
  relative: string;
  content: string;
}

/**
 * Writes the files as one set. Each goes to a temporary file first and is renamed into place;
 * if anything fails, those already replaced are put back and no temporary file is left.
 */
export function writeOutputs(
  dataRoot: string,
  outputs: Output[],
  rename: (from: string, to: string) => void = fs.renameSync
): void {
  const files = outputs.map(({ relative, content }) => {
    const target = path.join(dataRoot, '11th', ...relative.split('/'));
    assertWritable(dataRoot, target);
    return { target, temp: `${target}.${process.pid}.tmp`, content };
  });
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

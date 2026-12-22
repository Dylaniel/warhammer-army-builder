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

export function writeOutput(dataRoot: string, relative: string, content: string): void {
  const target = path.join(dataRoot, '11th', ...relative.split('/'));
  assertWritable(dataRoot, target);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, content, 'utf8');
}

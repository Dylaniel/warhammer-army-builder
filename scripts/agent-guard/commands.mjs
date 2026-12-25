// Which arguments of a tool name what it writes and what it deletes: one table, `TOOLS`, read by
// rules.mjs, which checks the paths. A source that is only read is left out. Nothing here looks at
// a file.

/** @typedef {import('./rules.mjs').Arg} Arg */
/**
 * @typedef {{ writes?: Arg[], into?: { to: Arg, from: Arg[], contents: (from: Arg) => boolean },
 *   purges?: Arg, deletes?: Arg[], recursive?: boolean }} Effects
 *   `writes`: files and folders written. `into`: what arrives in the folder `to`, if it is one,
 *   under the name of each of `from`, or of each thing in it where `contents` says so. `purges`: a
 *   folder whose other files go. `deletes`: what is removed, with what is below if `recursive`.
 */

/** A flag of the Unix tools, and a switch of robocopy and xcopy, which Git Bash writes `//E`. */
const DASH = /^-./;
const SWITCH = /^\/\/?[A-Za-z0-9]+([:+-].*)?$/;

/** The same argument with another text. */
const worded = (like, value) => ({ ...like, value });
/** The folder the command runs in, for a tool that unpacks there unless told where. */
const here = (like) => ({ value: '.', known: true, glob: false, at: like?.at ?? 0 });

/**
 * @param {Arg[]} args
 * @param {RegExp} flag What a flag looks like.
 * @param {RegExp} [valued] The flags that take the next word, or `=value`.
 */
function split(args, flag, valued) {
  const flags = [];
  const rest = [];
  const values = new Map();
  for (let i = 0; i < args.length; i += 1) {
    const { value } = args[i];
    if (value === '--') {
      rest.push(...args.slice(i + 1));
      break;
    }
    if (!flag.test(value)) {
      rest.push(args[i]);
      continue;
    }
    const [name, glued] = value.split(/=([\s\S]*)/);
    flags.push(name);
    if (glued !== undefined) values.set(name, worded(args[i], glued));
    else if (valued?.test(name)) values.set(name, args[(i += 1)]);
  }
  return { flags, rest, values, has: (pattern) => flags.some((name) => pattern.test(name)) };
}

/** robocopy and xcopy: `source destination`, the source's contents arriving in the destination. */
function windowsCopy(args) {
  const { rest, has } = split(args, SWITCH);
  const [from, to] = rest;
  // `/L` only lists what it would do.
  if (!to || has(/^\/\/?l$/i)) return {};
  return {
    writes: [to],
    into: { to, from: [from], contents: () => true },
    purges: has(/^\/\/?(mir|purge)$/i) ? to : undefined,
    deletes: has(/^\/\/?move?$/i) ? [from] : [],
    recursive: true,
  };
}

const RSYNC_VALUED =
  /^(-[efBT]|--(rsh|filter|exclude|include|exclude-from|include-from|files-from|chmod|chown|log-file|backup-dir|partial-dir|temp-dir|link-dest|compare-dest|copy-dest|max-size|min-size|bwlimit|timeout|suffix|port|password-file))$/;

function rsync(args) {
  const { rest, has } = split(args, DASH, RSYNC_VALUED);
  if (rest.length < 2 || has(/^(--dry-run|-(?!-)[A-Za-z]*n[A-Za-z]*)$/)) return {};
  const to = rest[rest.length - 1];
  const from = rest.slice(0, -1);
  return {
    writes: [to],
    // `folder/` sends what is in it, `folder` sends the folder.
    into: { to, from, contents: (source) => /[\\/]$/.test(source.value) },
    purges: has(/^--del/) ? to : undefined,
    deletes: has(/^--remove-(source|sent)-files$/) ? from : [],
    recursive: true,
  };
}

function tar(args) {
  let extracts = false;
  let changes = false;
  let stdout = false;
  let archive;
  let folder;
  for (let i = 0; i < args.length; i += 1) {
    const { value } = args[i];
    if (value.startsWith('--')) {
      const [name, glued] = value.split(/=([\s\S]*)/);
      const given = () => (glued === undefined ? args[(i += 1)] : worded(args[i], glued));
      if (name === '--directory') folder = given();
      else if (name === '--file') archive = given();
      else if (name === '--extract' || name === '--get') extracts = true;
      else if (/^--(create|append|update|delete)$/.test(name)) changes = true;
      else if (name === '--to-stdout') stdout = true;
      continue;
    }
    // A cluster of flags, which may stand first without its dash: `xf a.tar`.
    const dashed = value.startsWith('-');
    if (!dashed && i > 0) continue;
    const letters = dashed ? value.slice(1) : value;
    const word = args[i];
    for (let k = 0; k < letters.length; k += 1) {
      const letter = letters[k];
      extracts ||= letter === 'x';
      changes ||= 'cruA'.includes(letter);
      stdout ||= letter === 'O';
      if (!'fCbXTIgKNH'.includes(letter)) continue;
      const glued = dashed && k < letters.length - 1;
      const given = glued ? worded(word, letters.slice(k + 1)) : args[(i += 1)];
      if (letter === 'f') archive = given;
      if (letter === 'C') folder = given;
      if (glued) break;
    }
  }
  if (extracts) return stdout ? {} : { writes: [folder ?? here(args[0])] };
  return changes && archive && archive.value !== '-' ? { writes: [archive] } : {};
}

function unzip(args) {
  let folder;
  for (let i = 0; i < args.length; i += 1) {
    const { value } = args[i];
    if (value === '-d') folder = args[(i += 1)];
    else if (value.startsWith('-d')) folder = worded(args[i], value.slice(2));
    // Listing, testing and printing unpack nothing.
    else if (/^-[A-Za-z]*[lptvzZ]/.test(value)) return {};
  }
  return { writes: [folder ?? here(args[0])] };
}

/** PowerShell's `Expand-Archive [-Path] archive [[-DestinationPath] folder]`. */
function expandArchive(args) {
  let folder;
  let archive = false;
  const rest = [];
  for (let i = 0; i < args.length; i += 1) {
    const [, flag, bound] = /^(-[A-Za-z]+)(?::([\s\S]*))?$/.exec(args[i].value) ?? [];
    if (!flag) rest.push(args[i]);
    else if (/^-des/i.test(flag)) folder = bound ? worded(args[i], bound) : args[(i += 1)];
    else if (/^-(pa|li|psp|lp$)/i.test(flag)) {
      archive = true;
      if (!bound) i += 1;
    }
  }
  folder ??= rest[archive ? 0 : 1];
  return { writes: [folder ?? here(args[0])] };
}

/** `ln` replaces what stands at the link's name only when forced. */
function ln(args) {
  const { rest, values, has } = split(args, DASH, /^(-t|--target-directory|-S|--suffix)$/);
  if (!has(/^(--force|-(?!-)[A-Za-z]*f[A-Za-z]*)$/)) return {};
  let to = values.get('-t') ?? values.get('--target-directory');
  let from = rest;
  if (!to && rest.length > 1) {
    to = rest[rest.length - 1];
    from = rest.slice(0, -1);
  } else if (!to) {
    // With a target alone, the link takes its name, here.
    const [only] = rest;
    return only ? { writes: [worded(only, only.value.split(/[\\/]/).pop())] } : {};
  }
  return { writes: [to], into: { to, from, contents: () => false } };
}

/** `perl -i` rewrites the files after its script. */
function perl(args) {
  let inPlace = false;
  let script = false;
  const files = [];
  for (let i = 0; i < args.length; i += 1) {
    const { value } = args[i];
    if (value === '--') {
      files.push(...args.slice(i + 1));
      break;
    }
    if (!DASH.test(value)) files.push(args[i]);
    else if (/^-[acflnpsStTuUwWX0-9]*i/.test(value)) inPlace = true;
    else if (/^-[acflnpsStTuUwWX0-9]*[eE]$/.test(value)) {
      script = true;
      i += 1;
    } else if (/^-[IMm]$/.test(value)) i += 1;
  }
  // Without `-e`, the first of them is the script.
  return inPlace ? { writes: script ? files : files.slice(1) } : {};
}

const removes = (recursive) => (args) => ({ deletes: split(args, DASH).rest, recursive });

/** By command name, as `commandName` in rules.mjs spells it. */
export const TOOLS = {
  robocopy: windowsCopy,
  xcopy: windowsCopy,
  rsync,
  tar,
  bsdtar: tar,
  unzip,
  'expand-archive': expandArchive,
  ln,
  perl,
  rimraf: removes(true),
  unlink: removes(false),
};

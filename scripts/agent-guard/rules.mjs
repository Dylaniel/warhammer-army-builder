// What a coding agent's tool call must not do, whichever tool runs the agent. A guard against
// accidents, not a security boundary: when it can't tell, it allows. Adapters call `checkCommand`
// for a shell command, `checkWrite` for a file-edit tool and `checkRemove` for a tool that deletes a
// folder; each returns why to deny, or null.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { TOOLS } from './commands.mjs';
import { MAX_VALUES, loopAt } from './loops.mjs';
import {
  MAX_ENTRIES,
  absolute,
  expand,
  findHazard,
  forgetLayouts,
  hasGlob,
  isDataFolder,
  isDirectory,
  isPattern,
  isProjectHooks,
  isProtected,
  isSkipped,
  linkAbove,
  lstat,
  protectedBelow,
  realOf,
  unescapeGlob,
} from './paths.mjs';
import { expandBraces, parse } from './shell.mjs';
import { MAX_LENGTH, resolveWord, resolveWords } from './words.mjs';

/**
 * @typedef {{ value: string, known: boolean }} Variable
 * @typedef {{ cwd: string | null, vars: Map<string, string>, env: Map<string, Variable>,
 *   dialect: import('./shell.mjs').Dialect, source: string, deep: boolean,
 *   budget: { left: number, until: number },
 *   braces: { left: number }, turns: { left: number }, nested: number,
 *   deadline: number, resume?: string | null, cmdletsStand: boolean,
 *   quoted: (word: import('./shell.mjs').Word) => boolean, stack: (string | null)[],
 *   previous: string | null }} State
 *   `deep`: folders are looked through for links. `stack` and `previous`: the folders `popd` and `cd -` go back to.
 *   `env`: the environment variables the command line sets, by upper-case name. `resume`: the
 *   folder to go back to where an `&&` chain ends, after a `cd` in it that fails.
 * @typedef {{ value: string, known: boolean, glob: boolean, at: number, listed?: boolean }} Arg
 *   `glob`: it holds a wildcard outside quotes.
 */

/**
 * Past this or `MAX_LENGTH` the call is allowed. The hooks give up after 10 s
 * (`.claude/settings.json`, `.agents/hooks.json`): this is that, less 3 s for node to start on a
 * busy machine and 1.5 s for a folder read under way, which can't be cut short.
 */
const TIME_LIMIT_MS = 5500;
/** Of that, what one command may spend looking through folders: the next still has 2.5 s. */
const WALK_MS = 3000;
const MAX_BRACE_STEPS = 2000;
/** Of all the loops in a line, the turns read; past it each loop gets one. */
const MAX_TURNS = 200;
/** Loops nested past this are read once, as they stand. */
const MAX_NESTED_LOOPS = 8;
/** Of a folder copied by its contents, the names checked. */
const MAX_ARRIVALS = 500;
const isLate = (state) => Date.now() > state.deadline;
/** What one command may read of the folders it deletes. */
const walkBudget = (deadline) => ({
  left: MAX_ENTRIES,
  until: Math.min(deadline, Date.now() + WALK_MS),
});

// The same in Git Bash, PowerShell and cmd, and it fails on a real folder that holds anything.
const REMOVE_LINK =
  "to remove only a link, use `node -e \"require('fs').rmdirSync('<link>')\"` (forward slashes)";

/** git's worktree removal does follow a junction; other deletes only in some versions. */
const linkReason = (target, link, byGit, recursive = true) => {
  const action = byGit ? 'git worktree remove of' : `${recursive ? 'recursive ' : ''}delete of`;
  return (
    `Blocked: ${action} ${target}, because it ${byGit ? 'would' : 'can'} go through the link ` +
    `${link} and erase the files in the folder it points to. Instead: for a worktree, only the ` +
    'orchestrator removes it, with `node .claude/skills/orchestrator-worktree/scripts/' +
    `worktree.mjs remove <path>\` (a sub-agent reports it instead); ${REMOVE_LINK}; otherwise ` +
    'ask the owner.'
  );
};

const dataReason = (action, target) =>
  `Blocked: ${action} ${target}, because it is or holds private game data that only the parser ` +
  'and `npm run link:data` write. Instead: change the parser and rerun it ' +
  `(\`npm run parse:bsdata\`), or ask the owner; ${REMOVE_LINK}.`;

const verifyReason = (command) =>
  `Blocked: ${command} skipping the git hooks, because they keep game data out of this public ` +
  'repo. Instead: leave the hooks on; if a hook blocks something legitimate, ask the owner.';

const FETCH_REASON =
  'Blocked: fetch-data.js --force-live-fetch, because upstream was removed and a live fetch can ' +
  'replace the pinned raw-data snapshot. Instead: use the pinned data (`npm run link:data`), or ' +
  'ask the owner.';

/** Words that run what follows them; the pattern is their flags that take a separate value. */
const PREFIXES = {
  if: null,
  then: null,
  elif: null,
  else: null,
  do: null,
  while: null,
  until: null,
  '!': null,
  '{': null,
  '}': null,
  time: null,
  nohup: null,
  winpty: null,
  stdbuf: /^-[ioe]$/,
  command: null,
  builtin: null,
  call: null,
  exec: /^-a$/,
  nice: /^-n$/,
  sudo: /^-[ugphCrt]$/,
  env: /^-[uSC]$/,
  xargs: /^-[InLPdaEs]$/,
  timeout: /^-[sk]$/,
  // They run a package's command: `npx rimraf`.
  npx: /^(-p|--package)$/,
  bunx: /^(-p|--package)$/,
};

const DELETES = new Set(['rm', 'ri', 'remove-item', 'rd', 'rmdir', 'del', 'erase']);
const CHANGE_DIR = new Set(['cd', 'chdir', 'pushd', 'sl', 'set-location', 'push-location']);
const COPIES = new Set(['cp', 'mv', 'copy', 'move', 'cpi', 'mi', 'copy-item', 'move-item']);
const CONTENT_WRITERS = new Set(
  (
    'set-content sc add-content ac out-file clear-content clc clear-item cli ' +
    'rename-item rni ren new-item ni'
  ).split(' ')
);
const FILE_WRITERS = new Set(['tee', 'tee-object', 'sed', 'truncate']);
const ENV_SETTERS = new Set(['set-item', 'si', 'new-item', 'ni', 'set-content', 'sc']);
/** PowerShell's own names for the above: bash has no command called any of these. */
const CMDLETS = new Set(
  [...DELETES, ...COPIES, ...CONTENT_WRITERS, ...FILE_WRITERS, ...ENV_SETTERS].filter((name) =>
    name.includes('-')
  )
);
/** `-Path`, `-LiteralPath` and `-PSPath`, shortened as far as PowerShell takes them. */
/** PowerShell's `-WhatIf`, shortened or not: the cmdlet only says what it would do. */
const WHAT_IF = /^-(wi|wha(t(i(f)?)?)?)(:\$?true)?$/i;
const PATH_FLAG = /^-(p(a(t(h)?)?)?|psp(a(t(h)?)?)?|li(t(e(r(a(l(p(a(t(h)?)?)?)?)?)?)?)?)?|lp)$/i;
const FILE_PATH_FLAG = /^-fi(l(e(p(a(t(h)?)?)?)?)?)?$/i;
/** Of the path flags, those that take the path as written: `-LiteralPath` and `-PSPath`. */
const LITERAL_FLAG = /^-(l|psp)/i;
/** cmd's switches: `/s`, `/q /f`, `/S/Q`, `/a:h`; Git Bash writes them `//s`. */
const CMD_SWITCHES = /^(\/\/?([sqfp]|a(:[a-z-]*|-[a-z])?))+$/i;
const FETCH_SCRIPT = /^fetch-data(\.js)?$/;
const HOOKS_PATH = /^core\.hookspath$/i;

const commandName = (value) =>
  value
    .replace(/\\/g, '/')
    .split('/')
    .pop()
    .toLowerCase()
    .replace(/\.(exe|cmd|bat)$/, '');

/** The words that a PowerShell comma joins to `args[i]`: the rest of one value. */
function listedAfter(args, i) {
  let end = i + 1;
  while (args[end]?.listed) end += 1;
  return args.slice(i + 1, end);
}

/**
 * PowerShell's `-Name:value`: the flag, and the value bound to it, which is then not the next word.
 * @param {Arg} arg
 * @returns {{ flag: string, bound: Arg | null }}
 */
function splitColon(arg, state) {
  const found = state.dialect === 'powershell' ? /^(-[A-Za-z]+):/.exec(arg.value) : null;
  if (!found) return { flag: arg.value, bound: null };
  const value = arg.value.slice(found[0].length);
  // A variable that isn't known leaves nothing to read, but is still the flag's value.
  return { flag: found[1], bound: value || !arg.known ? { ...arg, value } : null };
}

/** The target of a delete, checked as one existing or missing path. */
function deletionOf(file, shown, options, state) {
  const stat = lstat(file);
  const above = stat ? linkAbove(file) : null;
  if (above && !isProtected(file))
    return linkReason(shown, `${above} (to ${realOf(above)})`, options.byGit, options.recursive);
  if (stat?.isSymbolicLink()) {
    // Without a recursive flag only the link goes, except with cmd's `del`, which deletes the
    // files in the folder it points to.
    if (!(options.recursive || options.into) || !isDirectory(file)) return null;
    if (isProtected(file)) return dataReason('recursive delete of', shown);
    // `rm -rf link` removes the link; `link/` and `link/*` go through it, and PowerShell's
    // -Recurse on the link can in some versions.
    const through = options.into || options.trailing || options.psRecurse || options.fromGlob;
    return through ? linkReason(shown, `${file} (to ${realOf(file)})`, options.byGit) : null;
  }
  if (isProtected(file))
    return dataReason(options.recursive ? 'recursive delete of' : 'delete of', shown);
  // cmd's `del` empties the folder it names without a flag.
  if ((options.recursive || options.into) && stat?.isDirectory() && isDataFolder(file))
    return dataReason('recursive delete of', shown);
  if (!options.recursive || !stat?.isDirectory()) return null;
  const held = protectedBelow(file);
  // Looking through folders is the slow part, which the first reading of a line leaves out unless
  // it denies here anyway.
  const walks = !isSkipped(file) && (state.deep || held);
  const hazard = walks ? findHazard(file, state.budget) : null;
  if (hazard && 'link' in hazard) return linkReason(shown, hazard.link, options.byGit);
  const data = held ?? hazard?.data;
  return data ? dataReason('recursive delete of', `${shown} (holds ${data})`) : null;
}

/**
 * How a command takes the wildcards in a word. A shell expands only those outside quotes, but
 * PowerShell's cmdlets expand them in whatever string they get, unless a backtick in it escapes
 * them, and cmd's `del` and `ren` expand them inside quotes too.
 * @param {Arg} target
 * @param {State} state
 * @param {{ cmdlet?: boolean, cmdBuiltin?: boolean, literal?: boolean }} command `cmdlet`: in
 *   PowerShell it is one. `cmdBuiltin`: in cmd it is `del`, `erase` or `ren`. `literal`: it was
 *   given `-LiteralPath`.
 * @returns {{ value: string, wild: boolean, escapes: boolean }} `value`: the path, or the pattern.
 */
function readWildcards(target, state, { cmdlet, cmdBuiltin, literal }) {
  const { value, glob } = target;
  if (literal) return { value, wild: false, escapes: false };
  if (cmdlet && state.dialect === 'powershell') {
    const wild = isPattern(value, true);
    return { value: wild ? value : unescapeGlob(value), wild, escapes: true };
  }
  const quoted = cmdBuiltin && state.dialect === 'cmd' && /[*?]/.test(value);
  return { value, wild: glob || quoted, escapes: false };
}

/** @param {Arg} target @param {State} state */
function checkDelete(target, options, state, cwd = state.cwd) {
  if (!target.known) return null;
  // Every delete's name is an alias of Remove-Item in PowerShell; `into` marks cmd's `del`.
  const how = { cmdlet: true, cmdBuiltin: options.into, literal: options.literal };
  const { value, wild, escapes } = readWildcards(target, state, how);
  const file = absolute(value, cwd);
  if (!file) return null;
  const trailing = /[^\\/:][\\/]+$/.test(value);
  if (wild) {
    const negates = state.dialect === 'bash';
    const { base, matches } = expand(file, state.deadline, negates, escapes);
    const enters = options.recursive || options.into;
    if (enters && lstat(base)?.isSymbolicLink() && isDirectory(base))
      return linkReason(target.value, `${base} (to ${realOf(base)})`);
    // `folder/*` takes everything a kept folder holds, its files too.
    const empties = enters && file === path.join(base, '*') && isDataFolder(base);
    if (isProtected(base) || empties) return dataReason('delete in', target.value);
    for (const match of matches) {
      if (isLate(state)) return null;
      if (trailing && !isDirectory(match)) continue;
      // A pattern of cmd's `del` matches files, so a link to a folder beside them stays.
      const filesOnly = options.into && !options.recursive;
      if (filesOnly && lstat(match)?.isSymbolicLink() && isDirectory(match)) continue;
      const reason = deletionOf(
        match,
        target.value,
        { ...options, trailing, fromGlob: true },
        state
      );
      if (reason) return reason;
    }
    if (matches.length > 0) return null;
  }
  return deletionOf(file, target.value, { ...options, trailing }, state);
}

/** The paths a write's pattern names. A last part without wildcards may be a new file. */
function writtenBy(file, state, escapes) {
  const negates = state.dialect === 'bash';
  const name = path.basename(file);
  if (isPattern(name, escapes)) return expand(file, state.deadline, negates, escapes).matches;
  const last = escapes ? unescapeGlob(name) : name;
  const folders = expand(path.dirname(file), state.deadline, negates, escapes).matches;
  return folders.map((folder) => path.join(folder, last));
}

/**
 * @param {Arg | undefined} target A file that is written.
 * @param {State} state
 * @param {Parameters<typeof readWildcards>[2]} [how]
 */
function checkTarget(target, state, how = {}) {
  if (!target?.known) return null;
  const { value, wild, escapes } = readWildcards(target, state, how);
  const file = absolute(value, state.cwd);
  if (!file) return null;
  const written = wild ? [...writtenBy(file, state, escapes), file] : [file];
  const found = written.some((name) => !isLate(state) && isProtected(name));
  return found ? dataReason('write to', target.value) : null;
}

/** cmd's `del /s` looks for its pattern in the folder it names and in every folder below that. */
function searchedFolder(target, cwd) {
  const file = target.known ? absolute(target.value, cwd) : null;
  if (!file || (!target.glob && isDirectory(file))) return target;
  const folder = path.dirname(file);
  // The slash says what is in the folder goes, so that a link to it is gone through.
  return { ...target, value: `${folder}/`, glob: hasGlob(folder) };
}

function deleteCommand(name, args, state) {
  const options = { recursive: false, psRecurse: false, literal: false, into: false };
  const eraser = name === 'del' || name === 'erase';
  // cmd's `del`, told from PowerShell's (an alias of Remove-Item) by the shell or by a switch.
  options.into = eraser && state.dialect === 'cmd';
  let searches = false;
  const targets = [];
  for (let i = 0; i < args.length; i += 1) {
    const { value } = args[i];
    if (value === '--') {
      targets.push(...args.slice(i + 1));
      break;
    }
    if (value.startsWith('-')) {
      const { flag, bound } = splitColon(args[i], state);
      const recurse = /^-r(e(c(u(r(s(e)?)?)?)?)?)?(:.*)?$/i.exec(value);
      if (recurse) {
        if (/:\$?false$/i.test(value)) continue;
        options.recursive = true;
        // Remove-Item -Recurse on a junction can follow it in some versions of PowerShell.
        if (state.dialect === 'powershell' || /^-rec/i.test(value)) options.psRecurse = true;
      } else if (
        /^--r/.test(value) ||
        (name === 'rm' && /^-[dfiIrRv]*[rR][dfiIrRv]*$/.test(value))
      ) {
        options.recursive = true;
      } else if (PATH_FLAG.test(flag)) {
        if (LITERAL_FLAG.test(flag)) options.literal = true;
        if (bound) targets.push(bound);
      } else if (/^-(exc|inc|fil|erroraction|ea$|errorv|wa|str|cred)/i.test(flag)) {
        if (!bound) i += 1;
        // `-Exclude a, b`: the whole list is the flag's value, not targets.
        i += listedAfter(args, i).length;
      }
    } else if (name !== 'rm' && CMD_SWITCHES.test(value)) {
      if (/(^|\/)s(\/|$)/i.test(value) && (eraser || name === 'rd' || name === 'rmdir')) {
        options.recursive = true;
        searches = eraser;
      }
      options.into ||= eraser;
    } else {
      targets.push(args[i]);
    }
  }
  for (const target of targets) {
    if (isLate(state)) return null;
    const reason = checkDelete(
      searches ? searchedFolder(target, state.cwd) : target,
      options,
      state
    );
    if (reason) return reason;
  }
  return null;
}

/**
 * The folder `git worktree remove <name>` means. Besides a path, git accepts the last parts of a
 * worktree's path when only one worktree ends with them.
 */
function worktreeFolder(name, cwd, deadline) {
  const file = absolute(name, cwd);
  if (!file || !cwd || lstat(file)) return file;
  let list;
  try {
    const timeout = Math.max(1, deadline - Date.now());
    const options = { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout };
    list = execFileSync('git', ['-C', cwd, 'worktree', 'list', '--porcelain'], options);
  } catch {
    return file;
  }
  const tail = `/${name.replace(/\\/g, '/').replace(/\/+$/, '')}`.toLowerCase();
  const matches = list
    .split(/\r?\n/)
    .filter((line) => line.startsWith('worktree ') && line.toLowerCase().endsWith(tail))
    .map((line) => line.slice('worktree '.length));
  return matches.length === 1 ? matches[0] : file;
}

/** `core.hooksPath` pointed anywhere but the project's own hooks, or unset. */
function hooksConfig(args) {
  const key = args.findIndex((a) => HOOKS_PATH.test(a.value));
  if (key < 0 || args.some((a) => /^(--get(-all)?|get|--list|-l)$/.test(a.value))) return null;
  const value = args[key + 1]?.value;
  const unset = args.some((a) => /^(--unset(-all)?|unset)$/.test(a.value));
  return unset || (value !== undefined && !value.startsWith('-') && !isProjectHooks(value))
    ? verifyReason('git config core.hooksPath is')
    : null;
}

/** Records an environment variable; a later command in the line sees it. */
const setEnv = (env, name, value, known) => env.set(name.toUpperCase(), { value, known });

/** Whether a variable's value keeps the project's own hooks. One that isn't known doesn't. */
const keepsHooks = (variable) => Boolean(variable?.known) && isProjectHooks(variable.value);

/**
 * Whether git's config variables, as this command line sets them, switch the hooks off:
 * `GIT_CONFIG_PARAMETERS` (a quoted list of `'key=value'` or `'key'='value'`) or a
 * `GIT_CONFIG_KEY_n` with its `GIT_CONFIG_VALUE_n`.
 * @param {Map<string, Variable>} env
 */
function envSkipsHooks(env) {
  const list = env.get('GIT_CONFIG_PARAMETERS')?.value ?? '';
  for (const [, , value] of list.matchAll(/core\.hookspath('?='?([^']*))?/gi))
    if (value === undefined || !isProjectHooks(value)) return true;
  return [...env].some(([name, key]) => {
    const index = /^GIT_CONFIG_KEY_(\d+)$/.exec(name)?.[1];
    if (index === undefined || !HOOKS_PATH.test(key.value)) return false;
    return !keepsHooks(env.get(`GIT_CONFIG_VALUE_${index}`));
  });
}

/** Git's options that take the next word as their value; the long ones also take `=value`. */
const GIT_VALUED =
  /^(-C|-c|--(git-dir|work-tree|namespace|config-env|attr-source|super-prefix|shallow-file))$/;

/** `git commit`, `push` and `merge` without their hooks, and `git worktree remove`. */
function gitCommand(args, state, env) {
  let cwd = state.cwd;
  let hooksOff = false;
  let i = 0;
  for (; i < args.length && args[i].value.startsWith('-'); i += 1) {
    const option = args[i].value;
    const next = args[i + 1]?.value ?? '';
    if (option === '-C') cwd = args[i + 1]?.known ? absolute(next, cwd) : null;
    if (option === '-c') {
      // Without `=` git sets the key to "true", which is no hooks folder either.
      const set = /^core\.hookspath(=[\s\S]*)?$/i.exec(next);
      hooksOff ||= set !== null && (!set[1] || !isProjectHooks(set[1].slice(1)));
    }
    const fromEnv = option === '--config-env' ? next : /^--config-env=([\s\S]*)$/.exec(option)?.[1];
    const named = /^core\.hookspath=([\s\S]*)$/i.exec(fromEnv ?? '');
    if (named) hooksOff ||= !keepsHooks(env.get(named[1].toUpperCase()));
    if (GIT_VALUED.test(option)) i += 1;
  }
  const sub = args[i]?.value;
  const rest = args.slice(i + 1);
  if (sub === 'worktree' && rest[0]?.value === 'remove') {
    // With or without --force: the ignored junctions of a clean worktree are followed either way.
    const target = rest.slice(1).find((a) => !a.value.startsWith('-'));
    const folder = target?.known ? worktreeFolder(target.value, cwd, state.deadline) : null;
    if (!folder) return null;
    const negates = state.dialect === 'bash';
    const named = target.glob ? expand(folder, state.deadline, negates).matches : [folder];
    for (const match of named) {
      const reason = deletionOf(match, target.value, { recursive: true, byGit: true }, state);
      if (reason) return reason;
    }
    return null;
  }
  if (sub === 'config') return hooksConfig(rest);
  if (sub !== 'commit' && sub !== 'push' && sub !== 'merge') return null;
  if (hooksOff) return verifyReason(`git -c core.hooksPath=... ${sub} is`);
  if (envSkipsHooks(env))
    return verifyReason(`git ${sub} with GIT_CONFIG_* variables that set core.hooksPath is`);
  const longWithValue =
    /^--(message|file|author|date|reuse-message|reedit-message|template|trailer|fixup|squash|strategy|strategy-option|push-option|repo)$/;
  for (let j = 0; j < rest.length; j += 1) {
    const { value } = rest[j];
    if (value === '--') break;
    if (/^--no-veri(f(y)?)?$/.test(value)) return verifyReason(`git ${sub} ${value} is`);
    if (longWithValue.test(value)) {
      j += 1;
    } else if (/^-[^-]/.test(value)) {
      // A cluster such as -qnm: a flag that takes a value swallows the rest of it, or the next word.
      const valued = sub === 'commit' ? 'mFCct' : 'mFsXo';
      for (let k = 1; k < value.length; k += 1) {
        if (sub === 'commit' && value[k] === 'n') return verifyReason('git commit -n is');
        if (valued.includes(value[k])) {
          if (k === value.length - 1) j += 1;
          break;
        }
        if (sub === 'commit' && 'Su'.includes(value[k])) break;
      }
    }
  }
  return null;
}

/** cp, mv, Copy-Item and Move-Item: only the destination is a write. */
function copyCommand(name, args, state) {
  const positional = [];
  let destination;
  for (let i = 0; i < args.length; i += 1) {
    const { value } = args[i];
    const { flag, bound } = splitColon(args[i], state);
    if (value === '-t' || /^-des/i.test(flag)) destination = bound ?? args[(i += 1)];
    else if (value.startsWith('--target-directory='))
      destination = { ...args[i], value: value.slice('--target-directory='.length) };
    else if (bound && PATH_FLAG.test(flag)) positional.unshift(bound);
    else if (/^-(filt|exc|inc|erroraction|ea$|cred)/i.test(flag)) {
      if (!bound) i += 1;
    } else if (
      value.startsWith('-') ||
      ((name === 'copy' || name === 'move') && /^\/[a-z-]$/i.test(value))
    )
      continue;
    else positional.push(args[i]);
  }
  if (!destination && positional.length > 1) destination = positional.pop();
  if (!destination?.known) return null;
  return checkTarget(destination, state) ?? checkInto(destination, positional, state);
}

/**
 * The names `source` arrives under in a folder it is copied into: its own, or, where its contents
 * are what is copied, those of what is in it.
 * @param {Arg} source
 * @param {boolean} contents
 * @param {State} state
 */
function arrivals(source, contents, state) {
  const written = source.value.replace(/\\/g, '/');
  const folder = contents ? absolute(written, state.cwd) : null;
  if (!folder || !isDirectory(folder)) return [path.basename(written)];
  try {
    return fs.readdirSync(folder).slice(0, MAX_ARRIVALS);
  } catch {
    return [];
  }
}

/**
 * Into an existing folder, the file written is named after the source.
 * @param {Arg} destination
 * @param {Arg[]} sources
 * @param {State} state
 * @param {(source: Arg) => boolean} [contents] See `arrivals`.
 */
function checkInto(destination, sources, state, contents = () => false) {
  const folder = destination.known ? absolute(destination.value, state.cwd) : null;
  if (!folder || !isDirectory(folder)) return null;
  for (const source of sources) {
    if (!source.known || source.glob) continue;
    for (const name of arrivals(source, contents(source), state)) {
      if (isLate(state)) return null;
      const file = path.join(folder, name);
      if (isProtected(file)) return dataReason('write to', file);
    }
  }
  return null;
}

/** The tools of `TOOLS`: what each writes and deletes, checked. */
function toolCommand(name, args, state) {
  const { writes = [], into, purges, deletes = [], recursive = false } = TOOLS[name](args);
  for (const target of writes) {
    if (isLate(state)) return null;
    const reason = checkTarget(target, state);
    if (reason) return reason;
  }
  if (into) {
    const reason = checkInto(into.to, into.from, state, into.contents);
    if (reason) return reason;
  }
  const how = { recursive, psRecurse: false, literal: false, into: false };
  // A purge goes through a link to the folder, as `folder/*` would.
  const gone = purges ? [[purges, { ...how, into: true }]] : [];
  for (const [target, options] of [...gone, ...deletes.map((t) => [t, how])]) {
    if (isLate(state)) return null;
    const reason = checkDelete(target, options, state);
    if (reason) return reason;
  }
  return null;
}

/** The PowerShell cmdlets (and `ren`) that write, empty or rename the file they name. */
function contentCommand(name, args, state) {
  /** @type {Arg[] | undefined} */
  let targets;
  let leaf;
  let kind = '';
  let force = false;
  let literal = false;
  const positional = [];
  for (let i = 0; i < args.length; i += 1) {
    const { value } = args[i];
    const { flag, bound } = splitColon(args[i], state);
    // The flag's value, with the rest of it where it is a comma list.
    const given = () => {
      const first = bound ?? args[(i += 1)];
      const rest = listedAfter(args, i);
      i += rest.length;
      return first ? [first, ...rest] : [];
    };
    if (PATH_FLAG.test(flag) || FILE_PATH_FLAG.test(flag)) {
      literal ||= LITERAL_FLAG.test(flag);
      targets = given();
    } else if (/^-(itemtype|type$)/i.test(flag)) kind = given()[0]?.value ?? '';
    else if (/^-name$/i.test(flag)) [leaf] = given();
    else if (/^-(va|en|inp|wid|str|erroraction|ea$|filt|inc|exc|cred|new|ta)/i.test(flag)) given();
    else if (/^-fo/i.test(flag)) force = !/^\$?false$/i.test(bound?.value ?? '');
    else if (!value.startsWith('-')) positional.push(args[i]);
  }
  const first = positional[0];
  targets ??= first ? [first, ...listedAfter(args, args.indexOf(first))] : [];
  if (name === 'new-item' || name === 'ni') {
    // Only -Force overwrites a file; making a folder or a link leaves contents alone.
    if (!force || /^(dir|junction|symboliclink|hardlink)/i.test(kind)) return null;
    if (leaf) {
      const folders = targets.length ? targets : [undefined];
      targets = folders.map((t) => ({ ...leaf, value: `${t?.value ?? '.'}/${leaf.value}` }));
    }
  }
  const how = { cmdlet: true, cmdBuiltin: name === 'ren', literal };
  for (const target of targets) {
    if (isLate(state)) return null;
    const reason = checkTarget(target, state, how);
    if (reason) return reason;
  }
  return null;
}

/** tee, sed -i and truncate write to the files they name. */
function filesCommand(name, args, state) {
  if (name === 'sed' && !args.some((a) => /^(-[a-zA-Z]*i|--in-place)/.test(a.value))) return null;
  const valued = { sed: /^-e$/, truncate: /^(-[sr]|--size|--reference)$/ }[name];
  // `tee` in PowerShell is Tee-Object; sed and truncate get their names as the shell leaves them.
  const cmdlet = name.startsWith('tee');
  const literal = cmdlet && args.some((a) => LITERAL_FLAG.test(splitColon(a, state).flag));
  const how = { cmdlet, literal };
  for (let i = 0; i < args.length; i += 1) {
    if (isLate(state)) return null;
    const { value } = args[i];
    const { flag, bound } = splitColon(args[i], state);
    if (valued?.test(value)) i += 1;
    else {
      const named = bound && (PATH_FLAG.test(flag) || FILE_PATH_FLAG.test(flag)) ? bound : null;
      const target = named ?? (value.startsWith('-') ? undefined : args[i]);
      const reason = checkTarget(target, state, how);
      if (reason) return reason;
    }
  }
  return null;
}

/** `npm run <script> -- --force-live-fetch`, when that script runs fetch-data.js. */
function npmCommand(args, state) {
  // npm's own options may stand before `run` and before the script's name.
  const word = (from) => {
    let i = from;
    while (args[i]?.value.startsWith('-'))
      i += /^(--prefix|-C|--workspace|-w)$/.test(args[i].value) ? 2 : 1;
    return i;
  };
  const run = word(0);
  const asked = args[word(run + 1)];
  if (!/^(run(-script)?|rum|urn)$/.test(args[run]?.value ?? '') || !asked?.known || !state.cwd)
    return null;
  let folder = state.cwd;
  while (!lstat(path.join(folder, 'package.json')) && path.dirname(folder) !== folder)
    folder = path.dirname(folder);
  let script;
  try {
    const manifest = fs.readFileSync(path.join(folder, 'package.json'), 'utf8');
    script = JSON.parse(manifest).scripts?.[asked.value];
  } catch {
    return null;
  }
  const flagged = (text) => text.includes('--force-live-fetch');
  const fetches = typeof script === 'string' && /fetch-data(\.js)?(?![\w.-])/i.test(script);
  return fetches && (flagged(script) || args.some((a) => flagged(a.value))) ? FETCH_REASON : null;
}

/** Records `X=value` (bash) and `$x = value` (PowerShell), and returns the words after it. */
function takeAssignments(words, args, state) {
  const first = words[0]?.parts[0];
  if (first?.variable !== undefined) {
    // `$x=v`, `$x= v`, `$x =v` and `$x = v`.
    const glued = resolveWord({ parts: words[0].parts.slice(1) }, state);
    const [head, after] = glued.value.startsWith('=') ? [glued, 1] : [args[1], 2];
    if (head?.value.startsWith('=')) {
      const value = head.value.slice(1);
      const values = value ? [{ ...head, value }, ...args.slice(after)] : args.slice(after);
      const [only] = values;
      const known = values.length === 1 && only.known;
      if (known) state.vars.set(first.variable.toLowerCase(), only.value);
      else state.vars.delete(first.variable.toLowerCase());
      const variable = /^env:(\w+)$/i.exec(first.variable)?.[1];
      if (variable) setEnv(state.env, variable, values.map((v) => v.value).join(' '), known);
      return values.length === 1 ? [] : values;
    }
  }
  // Only an assignment with no command after it lasts: where that run of assignments starts.
  let lasting = words.length;
  while (lasting > 0 && /^[A-Za-z_]\w*=/.test(words[lasting - 1].parts[0]?.text ?? ''))
    lasting -= 1;
  let i = 0;
  for (; i < words.length; i += 1) {
    const part = words[i].parts[0];
    const match = part?.text !== undefined && !part.quoted && /^([A-Za-z_]\w*)=/.exec(part.text);
    if (!match) break;
    if (i + 1 < lasting) continue;
    const name = match[1].toLowerCase();
    const value = args[i].value.slice(match[0].length);
    if (args[i].known) state.vars.set(name, value);
    else state.vars.delete(name);
    // An exported variable stays exported when it is set again.
    if (state.env.has(match[1].toUpperCase())) setEnv(state.env, match[1], value, args[i].known);
  }
  return args.slice(i);
}

/**
 * How many words cmd's `if` and its condition are; the command follows. The forms are `exist x`,
 * `defined x`, `errorlevel n`, `a==b` and `a equ b`, each after any of `/i` and `not`.
 * @param {Arg[]} words
 */
function conditionLength(words) {
  let i = 1;
  while (/^(\/\/?i|not)$/i.test(words[i]?.value ?? '')) i += 1;
  const value = words[i]?.value ?? '';
  const next = words[i + 1]?.value ?? '';
  if (/^(exist|defined|errorlevel|cmdextversion)$/i.test(value)) return i + 2;
  if (/^(==|equ|neq|lss|leq|gtr|geq)$/i.test(next)) return i + 3;
  // `a ==b`, else one word, such as `"%x%"==""`.
  return next.startsWith('==') ? i + 2 : i + 1;
}

/**
 * Drops keywords and wrappers so that the first word is the command that runs. `assigned` holds the
 * `X=value` words they were given, which are the command's environment.
 * @param {Arg[]} args
 * @param {boolean} cmd Whether cmd reads the line: its `if` takes a condition.
 */
function commandPosition(args, cmd) {
  let words = args;
  const assigned = [];
  while (words.length > 0) {
    // cmd's `else` follows the bracket of the first branch, which is checked as a command of its own
    // and stands here as an unknown word.
    if (cmd && !words[0].known && /^else$/i.test(words[1]?.value ?? '')) {
      words = words.slice(2);
      continue;
    }
    if (!words[0].known) break;
    const written = commandName(words[0].value);
    const name = cmd ? written.replace(/^@/, '') : written;
    if (cmd && name === 'if') {
      words = words.slice(conditionLength(words));
      continue;
    }
    if (!Object.hasOwn(PREFIXES, name)) break;
    if (name === 'command' && /^-[vV]$/.test(words[1]?.value ?? '')) return { words: [], assigned };
    const valued = PREFIXES[name];
    let i = 1;
    while (i < words.length && /^-|^[A-Za-z_]\w*=/.test(words[i].value)) {
      if (!words[i].value.startsWith('-')) assigned.push(words[i]);
      i += valued?.test(words[i].value) ? 2 : 1;
    }
    if (name === 'timeout') i += 1;
    words = words.slice(i);
  }
  return { words, assigned };
}

/** bash's script: the first word after its options, when one of them holds a `c`. */
function bashScript(args) {
  const flag = args.findIndex((a) => /^-[A-Za-z]*c[A-Za-z]*$/.test(a.value));
  if (flag < 0) return undefined;
  // `-o` and `-O` take a word each, wherever in a cluster they stand.
  const taken = (value) => (/^[-+][^-]/.test(value) ? value.split(/[oO]/).length - 1 : 0);
  let i = flag + 1 + taken(args[flag].value);
  while (/^[-+]./.test(args[i]?.value ?? '')) {
    if (args[i].value === '--') return args[i + 1];
    i += 1 + taken(args[i].value);
  }
  return args[i];
}

/** powershell.exe's and pwsh's parameters that take a value, each of which may be shortened. */
const HOST_VALUED = [
  'executionpolicy',
  'windowstyle',
  'outputformat',
  'version',
  'psconsolefile',
  'configurationname',
  'configurationfile',
  'custompipename',
  'settingsfile',
  'workingdirectory',
];
const takesValue = (name) =>
  ['ep', 'if', 'of', 'wd', 'inp', 'inputformat'].includes(name) ||
  HOST_VALUED.some((full) => full.startsWith(name));

/**
 * The words of the command `powershell` or `pwsh` is asked to run, or null.
 * @param {string} name
 * @param {Arg[]} args
 */
function powershellWords(name, args) {
  for (let i = 0; i < args.length; i += 1) {
    const found = /^(?:--?|\/|[\u2013-\u2015])([A-Za-z]+)(?::([\s\S]*))?$/.exec(args[i].value);
    // A bare word: pwsh runs it as a file, Windows PowerShell as the command.
    if (!found) return name === 'pwsh' ? null : args.slice(i);
    const [, written, value] = found;
    const flag = written.toLowerCase();
    if ('command'.startsWith(flag) || flag === 'cwa' || flag === 'commandwithargs') {
      const bound = value ? [{ ...args[i], value }] : [];
      return [...bound, ...args.slice(i + 1)];
    }
    if ('file'.startsWith(flag) || 'encodedcommand'.startsWith(flag) || flag === 'ec') return null;
    if (!value && takesValue(flag)) i += 1;
  }
  return null;
}

/** The command line another shell is asked to run, or null. */
function innerCommand(name, args) {
  if (name === 'cmd') {
    const flag = args.findIndex((a) => /^\/\/?[ck](?![\\/])/i.test(a.value));
    if (flag < 0) return null;
    // `/c"del x"` has the command in the same word.
    const glued = args[flag].value.replace(/^\/\/?[ck]/i, '');
    const words = [...(glued ? [{ ...args[flag], value: glued }] : []), ...args.slice(flag + 1)];
    const quote = (a) => {
      if (!a.known) return '%__unknown%';
      return words.length > 1 && /[\s&|<>^]/.test(a.value) ? `"${a.value}"` : a.value;
    };
    return { source: words.map(quote).join(' '), dialect: 'cmd' };
  }
  if (/^(bash|sh|zsh|dash)$/.test(name)) {
    const script = bashScript(args);
    return script?.known ? { source: script.value, dialect: 'bash' } : null;
  }
  if (name === 'powershell' || name === 'pwsh') {
    const words = powershellWords(name, args);
    return words && { source: words.map((a) => a.value).join(' '), dialect: 'powershell' };
  }
  return null;
}

/**
 * `cd` into a folder that isn't there fails, and what `;` or a new line puts after it then runs in
 * the folder it was in.
 * @param {string} target As the command writes it.
 * @param {number} at Where the `cd` starts in the source.
 * @param {'&&' | '||' | undefined} chain
 * @param {State} state
 */
function changeFolder(target, at, chain, state) {
  const folder = absolute(target, state.cwd);
  const last = folder ? path.basename(folder).toLowerCase() : '';
  const fails =
    state.cwd &&
    last &&
    !hasGlob(folder) &&
    !isDirectory(folder) &&
    // Something earlier in the line may make it (`mkdir x; cd x`) or test for it.
    !state.source.slice(0, at).toLowerCase().includes(last) &&
    // Git Bash has folders such as /usr that can't be resolved here.
    !(state.dialect === 'bash' && /^\/(?!([a-z]|tmp)(\/|$))/i.test(target));
  if (fails && !chain) return false;
  if (fails && chain === '&&') state.resume ??= state.cwd;
  state.cwd = folder;
  return true;
}

/**
 * `cd`, `pushd` and their PowerShell names: where the line is afterwards, and the way back.
 * @param {string} name
 * @param {Arg | undefined} target
 * @param {number} at Where the command starts in the source.
 * @param {'&&' | '||' | undefined} chain
 * @param {State} state
 */
function goTo(name, target, at, chain, state) {
  const from = state.cwd;
  const pushes = name === 'pushd' || name === 'push-location';
  if (!target) {
    // PowerShell's push without a folder stays; bash's swaps with the last one pushed.
    if (name === 'push-location' || (pushes && state.dialect === 'powershell'))
      state.stack.push(from);
    else if (name === 'pushd' && state.stack.length) {
      state.cwd = state.stack.pop() ?? null;
      state.stack.push(from);
    } else state.cwd = name === 'cd' ? os.homedir() : null;
  } else {
    if (target.value === '-') state.cwd = state.previous;
    else if (!target.known || /^[+-]\d+$/.test(target.value)) state.cwd = null;
    else if (!changeFolder(target.value, at, chain, state)) return;
    if (pushes) state.stack.push(from);
  }
  if (state.cwd !== from) state.previous = from;
}

/** `Set-Item env:NAME value` and the like set an environment variable as `$env:NAME =` does. */
function setEnvItem(args, state) {
  const named = args.map((arg) => splitColon(arg, state).bound ?? arg);
  const at = named.findIndex((a) => /^env:/i.test(a.value));
  const variable = /^env:[\\/]*(\w+)$/i.exec(named[at]?.value ?? '')?.[1];
  if (!variable) return;
  const flag = args.findIndex((a) => /^-va(l(u(e)?)?)?(:|$)/i.test(a.value));
  const value =
    flag < 0
      ? args.slice(at + 1).find((a) => !a.value.startsWith('-'))
      : (splitColon(args[flag], state).bound ?? args[flag + 1]);
  if (value) setEnv(state.env, variable, value.value, value.known);
}

const isAssignment = (word) =>
  !word.parts[0]?.quoted && /^[A-Za-z_]\w*\+?=/.test(word.parts[0]?.text ?? '');

/** @param {State} state */
function checkSimple(node, state) {
  state.budget = walkBudget(state.deadline);
  const code = (word) => !state.quoted(word);
  for (const word of node.writes.filter(code)) {
    if (isLate(state)) return null;
    const reason = checkTarget(resolveWord(word, state), state, { cmdlet: true });
    if (reason) return reason;
  }
  // A destructive cmdlet at a command position isn't text in bash's quotes: see `checkCommand`.
  const first = node.words[0]?.parts[0];
  const stands =
    state.cmdletsStand && !first?.quoted && CMDLETS.has(commandName(first?.text ?? ''));
  const kept = stands ? node.words : node.words.filter(code);
  const made =
    state.dialect === 'bash'
      ? kept.flatMap((w) => (isAssignment(w) ? [w] : expandBraces(w, state.braces)))
      : kept;
  // bash splits no assignment's value.
  const resolved = made.flatMap((w) =>
    isAssignment(w) ? [resolveWord(w, state)] : resolveWords(w, state)
  );
  // PowerShell also takes an en or em dash before a parameter's name.
  if (state.dialect === 'powershell')
    for (const arg of resolved) arg.value = arg.value.replace(/^[\u2013-\u2015]/, '-');
  const after = takeAssignments(made, resolved, state);
  const { words, assigned } = commandPosition(after, state.dialect === 'cmd');
  if (words.length === 0 || !words[0].known) return null;
  // What stands before the command, or is given to `env`, is in its environment only.
  const env = new Map(state.env);
  for (const { value, known } of [
    ...resolved.slice(0, resolved.length - after.length),
    ...assigned,
  ]) {
    const set = /^([A-Za-z_]\w*)=([\s\S]*)$/.exec(value);
    if (set) setEnv(env, set[1], set[2], known);
  }
  let name = commandName(words[0].value);
  let args = words.slice(1);
  // In cmd, `@` only stops the line being echoed, and `del/s/q` is `del /s/q`.
  if (state.dialect === 'cmd') name = name.replace(/^@/, '');
  const glued =
    state.dialect === 'cmd' ? /^@?(del|erase|rd|rmdir)(\/[\s\S]*)$/i.exec(words[0].value) : null;
  if (glued) {
    name = glued[1].toLowerCase();
    args = [{ ...words[0], value: glued[2] }, ...args];
  }

  // A loop or `read` gives the variable a value this command line doesn't show.
  if (name === 'for' || name === 'read' || name === 'unset') {
    for (const arg of name === 'for' ? args.slice(0, 1) : args) {
      state.vars.delete(arg.value.toLowerCase());
      if (name === 'unset') state.env.delete(arg.value.toUpperCase());
    }
    return null;
  }
  if (name === 'export' || name === 'local' || name === 'declare' || name === 'typeset') {
    const unexports = name === 'export' && args.some((a) => a.value === '-n');
    const exports = name === 'export' ? !unexports : args.some((a) => /^-[A-Za-z]*x/.test(a.value));
    for (const arg of args) {
      const match = /^([A-Za-z_]\w*)(?:=([\s\S]*))?$/.exec(arg.value);
      if (!match) continue;
      const [, variable, value] = match;
      if (value !== undefined && arg.known) state.vars.set(variable.toLowerCase(), value);
      const held = value ?? state.vars.get(variable.toLowerCase());
      if (unexports) state.env.delete(variable.toUpperCase());
      else if (held !== undefined && (exports || state.env.has(variable.toUpperCase())))
        setEnv(state.env, variable, held, value === undefined || arg.known);
    }
    return null;
  }
  // cmd's `set NAME=value`.
  if (name === 'set' && state.dialect === 'cmd') {
    const set = /^([A-Za-z_]\w*)=([\s\S]*)$/.exec(args.map((a) => a.value).join(' '));
    if (set)
      setEnv(
        state.env,
        set[1],
        set[2],
        args.every((a) => a.known)
      );
    return null;
  }
  if (CHANGE_DIR.has(name)) {
    // `-Path:x` names the folder; no other `-Name:value` does.
    const named = args.flatMap((arg) => {
      const { flag, bound } = splitColon(arg, state);
      if (!bound) return [arg];
      return PATH_FLAG.test(flag) ? [bound] : [];
    });
    const target = named.find((a) => !/^(--|-[LP]|-path|-literalpath|\/d)$/i.test(a.value));
    goTo(name, target, words[0].at, node.chain, state);
    return null;
  }
  if (name === 'popd' || name === 'pop-location') {
    // `popd +1` drops another folder than the one it is in.
    const counted = args.some((a) => /^[+-]\d/.test(a.value));
    state.previous = state.cwd;
    state.cwd = (!counted && state.stack.pop()) || null;
    return null;
  }
  const inner = innerCommand(name, args);
  if (inner) {
    const { dialect } = inner;
    const within = {
      ...state,
      dialect,
      source: inner.source,
      env: new Map(env),
      stack: [],
      previous: null,
      resume: undefined,
      cmdletsStand: false,
      quoted: () => false,
    };
    return checkNodes(parse(inner.source, dialect).nodes, within);
  }

  // In PowerShell the other names are aliases of cmdlets.
  const cmdlet =
    CMDLETS.has(name) ||
    name === 'expand-archive' ||
    (state.dialect === 'powershell' &&
      (DELETES.has(name) || COPIES.has(name) || CONTENT_WRITERS.has(name)));
  if (cmdlet && args.some((a) => WHAT_IF.test(a.value))) return null;
  if (DELETES.has(name)) return deleteCommand(name, args, state);
  if (name === 'git') return gitCommand(args, state, env);
  if (ENV_SETTERS.has(name) && state.dialect === 'powershell') setEnvItem(args, state);
  if (COPIES.has(name)) return copyCommand(name, args, state);
  if (CONTENT_WRITERS.has(name) && !(name === 'sc' && state.dialect === 'cmd'))
    return contentCommand(name, args, state);
  if (FILE_WRITERS.has(name)) return filesCommand(name, args, state);
  if (name === 'npm') return npmCommand(args, state);
  // `npx rimraf@5` names a version.
  const tool = name.replace(/(?<=.)@[\w.^~*-]+$/, '');
  if (Object.hasOwn(TOOLS, tool)) return toolCommand(tool, args, state);

  const runsFetch = /^(node|nodejs|bun|npx|tsx)$/.test(name)
    ? args.some((a) => FETCH_SCRIPT.test(commandName(a.value)))
    : FETCH_SCRIPT.test(name);
  return runsFetch && args.some((a) => a.value === '--force-live-fetch') ? FETCH_REASON : null;
}

/**
 * PowerShell's `foreach ($d in ...)` gives `$d` values this command line doesn't show. The header
 * is parsed as a group of its own, so the variable is forgotten for the commands around it.
 */
function forgetLoopVariable(header, vars) {
  for (const { words } of header) {
    const name = words?.[0]?.parts[0].variable;
    if (name && words[1]?.parts[0].text?.toLowerCase() === 'in') vars.delete(name.toLowerCase());
  }
}

/** @param {State} state */
function checkNode(node, state) {
  if (node.block) return checkNodes(node.block, state);
  if (!node.nested) return checkSimple(node, state);
  forgetLoopVariable(node.nested, state.vars);
  // A subshell or substitution keeps its folder and variables to itself.
  return checkNodes(node.nested, {
    ...state,
    vars: new Map(state.vars),
    env: new Map(state.env),
    stack: [...state.stack],
  });
}

/**
 * Reads a loop's body once for each value of its list.
 * @param {import('./loops.mjs').Loop} loop
 * @param {State} state
 */
function checkLoop(loop, state) {
  const turns = Math.max(1, Math.min(MAX_VALUES, state.turns.left));
  for (const value of loop.values.slice(0, turns)) {
    if (isLate(state)) return null;
    state.turns.left -= 1;
    for (const name of loop.names) state.vars.set(name, value);
    state.nested += 1;
    const reason = checkNodes(loop.body, state);
    state.nested -= 1;
    if (reason) return reason;
  }
  if (loop.piped) for (const name of loop.names) state.vars.delete(name);
  return null;
}

/** @param {State} state */
function checkNodes(nodes, state) {
  let i = 0;
  while (i < nodes.length) {
    if (isLate(state)) return null;
    const node = nodes[i];
    const reason = checkNode(node, state);
    if (reason) return reason;
    // The end of an `&&` chain: what follows runs whether or not its `cd` worked.
    if (!node.nested && !node.chain && state.resume !== undefined) {
      state.cwd = state.resume;
      state.resume = undefined;
    }
    const loop = state.nested < MAX_NESTED_LOOPS ? loopAt(nodes, i, state, DELETES) : null;
    const inLoop = loop && checkLoop(loop, state);
    if (inLoop) return inLoop;
    i = loop ? loop.next : i + 1;
  }
  return null;
}

/**
 * Marks of the shell a command was written for, where bash and PowerShell quote differently. Of
 * bash: `$'`, `'\''`, `\"` before a letter, an escaped quote that starts a word, a heredoc.
 */
const BASH_MARKS = /\$'|'\\''|\\"(?=\w)|(^|[\s;|&(=])\\["']|<<-?[ \t]*['"\\]?[A-Za-z_]/;
/** Of PowerShell: a block comment, or a quoted Windows path that ends in a backslash. */
const POWERSHELL_MARKS =
  /(^|[\s;|({])<#|(?<![\\\w])"(?:(?:[A-Za-z]:|\.{1,2}|~|\$(?:env:)?\w+)\\(?:[^"\\\r\n]*\\)*|(?:[^"\\\s]*\\)+)(?<!\\\\)"(?=[\s;|&),]|$)/;

/**
 * With an unknown shell the command is read as bash and as PowerShell:
 * - A reading its own shell would refuse to run (an open quote) doesn't count, unless both are.
 * - Either remaining reading can deny, but a word the other one holds inside quoted text is not
 *   code: the two disagree on whether it runs at all, so it can't be told.
 * - Except that a reading can't hide words once the command shows it was written for the other
 *   shell, by the marks above, and bash's quotes can't hide a destructive PowerShell cmdlet.
 *
 * @param {string} command A shell command line.
 * @param {{ shell: 'bash' | 'powershell' | 'unknown', cwd: string | null, since?: number }} context
 *   `since`: when the hook's call began, if it makes more than one check: all share its time.
 * @returns {string | null}
 */
export function checkCommand(command, { shell, cwd, since = Date.now() }) {
  if (command.length > MAX_LENGTH) return null;
  forgetLayouts();
  const deadline = since + TIME_LIMIT_MS;
  const dialects = shell === 'unknown' ? ['bash', 'powershell'] : [shell];
  const readings = dialects.map((dialect) => ({ dialect, ...parse(command, dialect) }));
  const sound = readings.filter((reading) => !reading.broken);
  const forBash = BASH_MARKS.test(command);
  const mayHide = { bash: !POWERSHELL_MARKS.test(command), powershell: !forBash };
  // The line is read twice, first without looking through folders: what it names outright is then
  // denied however long an earlier target takes.
  const passes = [false, true].flatMap((deep) =>
    (sound.length ? sound : readings).map((reading) => ({ deep, reading }))
  );
  for (const { deep, reading } of passes) {
    const others = sound.filter((other) => other !== reading && mayHide[other.dialect]);
    const quoted = (word) => others.some((other) => other.isText(word.at));
    const cmdletsStand = shell === 'unknown' && reading.dialect === 'powershell' && !forBash;
    // PowerShell's constants, so that `-Recurse:$false` reads as written.
    const vars = new Map(['true', 'false'].map((name) => [name, `$${name}`]));
    const braces = { left: MAX_BRACE_STEPS };
    const state = {
      cwd,
      dialect: reading.dialect,
      source: command,
      vars,
      env: new Map(),
      stack: [],
      previous: null,
      deep,
      budget: walkBudget(deadline),
      braces,
      turns: { left: MAX_TURNS },
      nested: 0,
      deadline,
      cmdletsStand,
      quoted,
    };
    const reason = checkNodes(reading.nodes, state);
    if (reason) return reason;
  }
  return null;
}

/**
 * @param {string} file The file a file-edit tool is about to write.
 * @param {{ cwd: string | null }} context
 * @returns {string | null}
 */
export function checkWrite(file, { cwd }) {
  forgetLayouts();
  const target = absolute(file, cwd);
  return target && isProtected(target, { edit: true }) ? dataReason('write to', file) : null;
}

/**
 * @param {string} folder A folder a tool is about to delete with everything in it.
 * @param {{ cwd: string | null, since?: number, after?: number }} context `since`: see
 *   `checkCommand`. `after`: the folders the same call has still to check after this one.
 * @returns {string | null}
 */
export function checkRemove(folder, { cwd, since = Date.now(), after = 0 }) {
  forgetLayouts();
  const deadline = since + TIME_LIMIT_MS;
  // An equal share of the time left, so that a slow folder leaves the others a turn.
  const now = Date.now();
  const until = now + (deadline - now) / (after + 1);
  const state = { deep: true, budget: { left: MAX_ENTRIES, until }, deadline };
  const target = { value: folder, known: true, glob: false };
  return checkDelete(target, { recursive: true }, state, cwd);
}

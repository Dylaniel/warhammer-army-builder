// What a coding agent's tool call must not do, whichever tool runs the agent. A guard against
// accidents, not a security boundary: when it can't tell, it allows. Adapters call `checkCommand`
// for a shell command, `checkWrite` for a file-edit tool and `checkRemove` for a tool that deletes a
// folder; each returns why to deny, or null.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  MAX_ENTRIES,
  absolute,
  expand,
  findHazard,
  forgetLayouts,
  hasGlob,
  isDirectory,
  isProjectHooks,
  isProtected,
  isSkipped,
  lstat,
  protectedBelow,
  realOf,
} from './paths.mjs';
import { parse } from './shell.mjs';

/**
 * @typedef {{ cwd: string | null, vars: Map<string, string>, dialect: import('./shell.mjs').Dialect,
 *   budget: { left: number }, deadline: number,
 *   quoted: (word: import('./shell.mjs').Word) => boolean }} State
 * @typedef {{ value: string, known: boolean, glob: boolean }} Arg
 */

/** Past either limit the call is allowed: the hook itself is given up on after 10 seconds. */
const MAX_LENGTH = 100_000;
const TIME_LIMIT_MS = 2000;
const isLate = (state) => Date.now() > state.deadline;

// The same in Git Bash, PowerShell and cmd, and it fails on a real folder that holds anything.
const REMOVE_LINK =
  "to remove only a link, use `node -e \"require('fs').rmdirSync('<link>')\"` (forward slashes)";

/** git's worktree removal does follow a junction; other recursive deletes only in some versions. */
const linkReason = (target, link, byGit) =>
  `Blocked: ${byGit ? 'git worktree remove of' : 'recursive delete of'} ${target}, because it ` +
  `${byGit ? 'would' : 'can'} go through the link ${link} and erase the files in the folder it ` +
  'points to. Instead: for a worktree, only the orchestrator removes it, with ' +
  '`node .claude/skills/orchestrator-worktree/scripts/worktree.mjs remove <path>` (a sub-agent ' +
  `reports it instead); ${REMOVE_LINK}; otherwise ask the owner.`;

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
  command: null,
  builtin: null,
  exec: /^-a$/,
  nice: /^-n$/,
  sudo: /^-[ugphCrt]$/,
  env: /^-[uSC]$/,
  xargs: /^-[InLPdaEs]$/,
  timeout: /^-[sk]$/,
};

const DELETES = new Set(['rm', 'ri', 'remove-item', 'rd', 'rmdir', 'del', 'erase']);
const CHANGE_DIR = new Set(['cd', 'chdir', 'pushd', 'sl', 'set-location', 'push-location']);
const COPIES = new Set(['cp', 'mv', 'copy', 'move', 'cpi', 'mi', 'copy-item', 'move-item']);
const CONTENT_WRITERS = new Set(
  'set-content sc add-content ac out-file clear-content clc rename-item rni ren new-item ni'.split(
    ' '
  )
);
const FILE_WRITERS = new Set(['tee', 'tee-object', 'sed', 'truncate']);

const commandName = (value) =>
  value
    .replace(/\\/g, '/')
    .split('/')
    .pop()
    .toLowerCase()
    .replace(/\.(exe|cmd|bat)$/, '');

/** @returns {Arg} */
function resolveWord(word, vars) {
  let value = '';
  let known = true;
  let glob = false;
  for (const part of word.parts) {
    if (part.text !== undefined) {
      value += part.text;
      if (!part.quoted && hasGlob(part.text)) glob = true;
    } else {
      const found = part.variable === undefined ? undefined : vars.get(part.variable.toLowerCase());
      // Variables that repeat each other can grow past any real argument.
      if (found === undefined || value.length + found.length > MAX_LENGTH) known = false;
      else value += found;
    }
  }
  return { value, known, glob };
}

/** The target of a delete, checked as one existing or missing path. */
function deletionOf(file, shown, options, state) {
  const stat = lstat(file);
  if (stat?.isSymbolicLink()) {
    // Without a recursive flag only the link goes.
    if (!options.recursive || !isDirectory(file)) return null;
    if (isProtected(file)) return dataReason('recursive delete of', shown);
    // `rm -rf link` removes the link; `link/` and `link/*` go through it, and PowerShell's
    // -Recurse on the link can in some versions.
    const through = options.trailing || options.psRecurse || options.fromGlob;
    return through ? linkReason(shown, `${file} (to ${realOf(file)})`, options.byGit) : null;
  }
  if (isProtected(file))
    return dataReason(options.recursive ? 'recursive delete of' : 'delete of', shown);
  if (!options.recursive || !stat?.isDirectory()) return null;
  const hazard = isSkipped(file) ? null : findHazard(file, state.budget);
  if (hazard && 'link' in hazard) return linkReason(shown, hazard.link, options.byGit);
  const data = protectedBelow(file) ?? hazard?.data;
  return data ? dataReason('recursive delete of', `${shown} (holds ${data})`) : null;
}

/** @param {Arg} target @param {State} state */
function checkDelete(target, options, state, cwd = state.cwd) {
  if (!target.known) return null;
  const file = absolute(target.value, cwd);
  if (!file) return null;
  const trailing = /[^\\/:][\\/]+$/.test(target.value);
  if (target.glob && !options.literal) {
    const { base, matches } = expand(file, state.deadline);
    if (options.recursive && lstat(base)?.isSymbolicLink() && isDirectory(base))
      return linkReason(target.value, `${base} (to ${realOf(base)})`);
    if (isProtected(base)) return dataReason('delete in', target.value);
    for (const match of matches) {
      if (isLate(state)) return null;
      if (trailing && !isDirectory(match)) continue;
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

/** @param {Arg | undefined} target @param {State} state */
function checkTarget(target, state, action = 'write to') {
  if (!target?.known) return null;
  const file = absolute(target.value, state.cwd);
  return file && isProtected(file) ? dataReason(action, target.value) : null;
}

function deleteCommand(name, args, state) {
  const options = { recursive: false, psRecurse: false, literal: false };
  const targets = [];
  for (let i = 0; i < args.length; i += 1) {
    const { value } = args[i];
    if (value === '--') {
      targets.push(...args.slice(i + 1));
      break;
    }
    if (value.startsWith('-')) {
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
      } else if (/^-(lit|lp$)/i.test(value)) {
        options.literal = true;
      } else if (/^-(exc|inc|fil|erroraction|ea$|errorv|wa|str|cred)/i.test(value)) {
        i += 1;
      }
    } else if (name !== 'rm' && /^\/\/?[sq](\/[sq])*$/i.test(value)) {
      if (/s/i.test(value) && (name === 'rd' || name === 'rmdir')) options.recursive = true;
    } else {
      targets.push(args[i]);
    }
  }
  for (const target of targets) {
    if (isLate(state)) return null;
    const reason = checkDelete(target, options, state);
    if (reason) return reason;
  }
  return null;
}

/**
 * The folder `git worktree remove <name>` means. Besides a path, git accepts the last parts of a
 * worktree's path when only one worktree ends with them.
 */
function worktreeFolder(name, cwd) {
  const file = absolute(name, cwd);
  if (!file || !cwd || lstat(file)) return file;
  let list;
  try {
    const options = { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 2000 };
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
  const key = args.findIndex((a) => /^core\.hookspath$/i.test(a.value));
  if (key < 0 || args.some((a) => /^(--get(-all)?|get|--list|-l)$/.test(a.value))) return null;
  const value = args[key + 1]?.value;
  const unset = args.some((a) => /^(--unset(-all)?|unset)$/.test(a.value));
  return unset || (value !== undefined && !value.startsWith('-') && !isProjectHooks(value))
    ? verifyReason('git config core.hooksPath is')
    : null;
}

/** `git commit`, `push` and `merge` without their hooks, and `git worktree remove`. */
function gitCommand(args, state) {
  let cwd = state.cwd;
  let hooksOff = false;
  let i = 0;
  for (; i < args.length && args[i].value.startsWith('-'); i += 1) {
    const option = args[i].value;
    if (option === '-C') cwd = args[i + 1]?.known ? absolute(args[i + 1].value, cwd) : null;
    if (option === '-c') {
      const set = /^core\.hookspath=([\s\S]*)$/i.exec(args[i + 1]?.value ?? '');
      hooksOff ||= set !== null && !isProjectHooks(set[1]);
    }
    if (/^(-C|-c|--git-dir|--work-tree|--namespace)$/.test(option)) i += 1;
  }
  const sub = args[i]?.value;
  const rest = args.slice(i + 1);
  if (sub === 'worktree' && rest[0]?.value === 'remove') {
    // With or without --force: the ignored junctions of a clean worktree are followed either way.
    const target = rest.slice(1).find((a) => !a.value.startsWith('-'));
    const folder = target?.known ? worktreeFolder(target.value, cwd) : null;
    if (!folder) return null;
    return deletionOf(folder, target.value, { recursive: true, byGit: true }, state);
  }
  if (sub === 'config') return hooksConfig(rest);
  if (sub !== 'commit' && sub !== 'push' && sub !== 'merge') return null;
  if (hooksOff) return verifyReason(`git -c core.hooksPath=... ${sub} is`);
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
    if (value === '-t' || /^-des/i.test(value)) destination = args[(i += 1)];
    else if (value.startsWith('--target-directory='))
      destination = { ...args[i], value: value.slice('--target-directory='.length) };
    else if (/^-(filt|exc|inc|erroraction|ea$|cred)/i.test(value)) i += 1;
    else if (
      value.startsWith('-') ||
      ((name === 'copy' || name === 'move') && /^\/[a-z-]$/i.test(value))
    )
      continue;
    else positional.push(args[i]);
  }
  if (!destination && positional.length > 1) destination = positional.pop();
  if (!destination?.known) return null;
  const reason = checkTarget(destination, state);
  if (reason) return reason;
  // Into an existing folder, the file written is named after the source.
  const folder = absolute(destination.value, state.cwd);
  if (!folder || !isDirectory(folder)) return null;
  for (const source of positional) {
    if (isLate(state)) return null;
    const file = path.join(folder, path.basename(source.value.replace(/\\/g, '/')));
    if (source.known && !source.glob && isProtected(file)) return dataReason('write to', file);
  }
  return null;
}

/** The PowerShell cmdlets (and `ren`) that write, empty or rename the file they name. */
function contentCommand(name, args, state) {
  let target;
  let leaf;
  let kind = '';
  let force = false;
  const positional = [];
  for (let i = 0; i < args.length; i += 1) {
    const { value } = args[i];
    if (/^-(path|pspath|literalpath|lp$|filepath)/i.test(value)) target = args[(i += 1)];
    else if (/^-(itemtype|type$)/i.test(value)) kind = args[(i += 1)]?.value ?? '';
    else if (/^-name$/i.test(value)) leaf = args[(i += 1)];
    else if (/^-(va|en|inp|wid|str|erroraction|ea$|filt|inc|exc|cred|new|ta)/i.test(value)) i += 1;
    else if (/^-fo/i.test(value)) force = true;
    else if (!value.startsWith('-')) positional.push(args[i]);
  }
  target ??= positional[0];
  if (name === 'new-item' || name === 'ni') {
    // Only -Force overwrites a file; making a folder or a link leaves contents alone.
    if (!force || /^(dir|junction|symboliclink|hardlink)/i.test(kind)) return null;
    if (leaf) target = { ...leaf, value: `${target?.value ?? '.'}/${leaf.value}` };
  }
  return checkTarget(target, state);
}

/** tee, sed -i and truncate write to the files they name. */
function filesCommand(name, args, state) {
  if (name === 'sed' && !args.some((a) => /^(-[a-zA-Z]*i|--in-place)/.test(a.value))) return null;
  const valued = { sed: /^-e$/, truncate: /^(-[sr]|--size|--reference)$/ }[name];
  for (let i = 0; i < args.length; i += 1) {
    if (isLate(state)) return null;
    if (valued?.test(args[i].value)) i += 1;
    else if (!args[i].value.startsWith('-')) {
      const reason = checkTarget(args[i], state);
      if (reason) return reason;
    }
  }
  return null;
}

/** `npm run <script> -- --force-live-fetch`, when that script runs fetch-data.js. */
function npmCommand(args, state) {
  if (!/^run(-script)?$/.test(args[0]?.value ?? '') || !args[1]?.known || !state.cwd) return null;
  let folder = state.cwd;
  while (!lstat(path.join(folder, 'package.json')) && path.dirname(folder) !== folder)
    folder = path.dirname(folder);
  let script;
  try {
    const manifest = fs.readFileSync(path.join(folder, 'package.json'), 'utf8');
    script = JSON.parse(manifest).scripts?.[args[1].value];
  } catch {
    return null;
  }
  const flagged = (text) => text.includes('--force-live-fetch');
  const fetches = typeof script === 'string' && script.includes('fetch-data.js');
  return fetches && (flagged(script) || args.some((a) => flagged(a.value))) ? FETCH_REASON : null;
}

/** Records `X=value` (bash) and `$x = value` (PowerShell), and returns the words after it. */
function takeAssignments(words, args, state) {
  const first = words[0]?.parts[0];
  if (first?.variable !== undefined) {
    // `$x=v`, `$x= v`, `$x =v` and `$x = v`.
    const glued = resolveWord({ parts: words[0].parts.slice(1) }, state.vars);
    const [head, after] = glued.value.startsWith('=') ? [glued, 1] : [args[1], 2];
    if (head?.value.startsWith('=')) {
      const value = head.value.slice(1);
      const values = value ? [{ ...head, value }, ...args.slice(after)] : args.slice(after);
      const [only] = values;
      if (values.length === 1 && only.known)
        state.vars.set(first.variable.toLowerCase(), only.value);
      else state.vars.delete(first.variable.toLowerCase());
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
    if (args[i].known) state.vars.set(name, args[i].value.slice(match[0].length));
    else state.vars.delete(name);
  }
  return args.slice(i);
}

/** Drops keywords and wrappers so that the first word is the command that runs. */
function commandPosition(args) {
  let words = args;
  while (words.length > 0 && words[0].known) {
    const name = commandName(words[0].value);
    if (!Object.hasOwn(PREFIXES, name)) break;
    if (name === 'command' && /^-[vV]$/.test(words[1]?.value ?? '')) return [];
    const valued = PREFIXES[name];
    let i = 1;
    while (i < words.length && /^-|^[A-Za-z_]\w*=/.test(words[i].value))
      i += valued?.test(words[i].value) ? 2 : 1;
    if (name === 'timeout') i += 1;
    words = words.slice(i);
  }
  return words;
}

/** The command line another shell is asked to run, or null. */
function innerCommand(name, args) {
  if (name === 'cmd') {
    const flag = args.findIndex((a) => /^\/\/?[ck]$/i.test(a.value));
    if (flag < 0) return null;
    const words = args.slice(flag + 1);
    const quote = (a) => {
      if (!a.known) return '%__unknown%';
      return words.length > 1 && /[\s&|<>^]/.test(a.value) ? `"${a.value}"` : a.value;
    };
    return { source: words.map(quote).join(' '), dialect: 'cmd' };
  }
  if (/^(bash|sh|zsh|dash)$/.test(name)) {
    const flag = args.findIndex((a) => /^-[a-z]*c$/.test(a.value));
    const script = flag < 0 ? undefined : args[flag + 1];
    return script?.known ? { source: script.value, dialect: 'bash' } : null;
  }
  if (name === 'powershell' || name === 'pwsh') {
    const flag = args.findIndex((a) => /^-c(o(m(m(a(n(d)?)?)?)?)?)?$/i.test(a.value));
    if (flag < 0) return null;
    const script = args.slice(flag + 1).map((a) => a.value);
    return { source: script.join(' '), dialect: 'powershell' };
  }
  return null;
}

/** @param {State} state */
function checkSimple(node, state) {
  const code = (word) => !state.quoted(word);
  for (const word of node.writes.filter(code)) {
    if (isLate(state)) return null;
    const reason = checkTarget(resolveWord(word, state.vars), state);
    if (reason) return reason;
  }
  const kept = node.words.filter(code);
  const resolved = kept.map((w) => resolveWord(w, state.vars));
  const words = commandPosition(takeAssignments(kept, resolved, state));
  if (words.length === 0 || !words[0].known) return null;
  const name = commandName(words[0].value);
  const args = words.slice(1);

  // A loop or `read` gives the variable a value this command line doesn't show.
  if (name === 'for' || name === 'read' || name === 'unset') {
    for (const arg of name === 'for' ? args.slice(0, 1) : args)
      state.vars.delete(arg.value.toLowerCase());
    return null;
  }
  if (name === 'export' || name === 'local' || name === 'declare') {
    for (const arg of args) {
      const match = /^([A-Za-z_]\w*)=(.*)$/s.exec(arg.value);
      if (match && arg.known) state.vars.set(match[1].toLowerCase(), match[2]);
    }
    return null;
  }
  if (CHANGE_DIR.has(name)) {
    const target = args.find((a) => !/^(--|-[LP]|-path|-literalpath|\/d)$/i.test(a.value));
    if (!target) state.cwd = name === 'cd' ? os.homedir() : null;
    else
      state.cwd = target.known && target.value !== '-' ? absolute(target.value, state.cwd) : null;
    return null;
  }
  if (name === 'popd' || name === 'pop-location') {
    state.cwd = null;
    return null;
  }
  const inner = innerCommand(name, args);
  if (inner) {
    const { dialect } = inner;
    const within = { ...state, dialect, quoted: () => false };
    return checkNodes(parse(inner.source, dialect).nodes, within);
  }

  if (DELETES.has(name)) return deleteCommand(name, args, state);
  if (name === 'git') return gitCommand(args, state);
  if (COPIES.has(name)) return copyCommand(name, args, state);
  if (CONTENT_WRITERS.has(name) && !(name === 'sc' && state.dialect === 'cmd'))
    return contentCommand(name, args, state);
  if (FILE_WRITERS.has(name)) return filesCommand(name, args, state);
  if (name === 'npm') return npmCommand(args, state);

  const runsFetch = /^(node|nodejs|bun|npx|tsx)$/.test(name)
    ? args.some((a) => commandName(a.value) === 'fetch-data.js')
    : name === 'fetch-data.js';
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
function checkNodes(nodes, state) {
  for (const node of nodes) {
    if (isLate(state)) return null;
    if (node.nested) forgetLoopVariable(node.nested, state.vars);
    // A subshell or substitution keeps its folder and variables to itself.
    const reason = node.nested
      ? checkNodes(node.nested, { ...state, vars: new Map(state.vars) })
      : checkSimple(node, state);
    if (reason) return reason;
  }
  return null;
}

/**
 * With an unknown shell the command is read as bash and as PowerShell:
 * - A reading its own shell would refuse to run (an open quote) doesn't count, unless both are.
 * - Either remaining reading can deny, but a word the other one holds inside quoted text is not
 *   code: the two disagree on whether it runs at all, so it can't be told.
 *
 * @param {string} command A shell command line.
 * @param {{ shell: 'bash' | 'powershell' | 'unknown', cwd: string | null }} context
 * @returns {string | null}
 */
export function checkCommand(command, { shell, cwd }) {
  if (command.length > MAX_LENGTH) return null;
  forgetLayouts();
  const deadline = Date.now() + TIME_LIMIT_MS;
  const dialects = shell === 'unknown' ? ['bash', 'powershell'] : [shell];
  const readings = dialects.map((dialect) => ({ dialect, ...parse(command, dialect) }));
  const sound = readings.filter((reading) => !reading.broken);
  for (const reading of sound.length ? sound : readings) {
    const others = sound.filter((other) => other !== reading);
    const quoted = (word) => others.some((other) => other.isText(word.at));
    // PowerShell's constants, so that `-Recurse:$false` reads as written.
    const vars = new Map(['true', 'false'].map((name) => [name, `$${name}`]));
    const budget = { left: MAX_ENTRIES };
    const state = { cwd, dialect: reading.dialect, vars, budget, deadline, quoted };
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
  return target && isProtected(target) ? dataReason('write to', file) : null;
}

/**
 * @param {string} folder A folder a tool is about to delete with everything in it.
 * @param {{ cwd: string | null }} context
 * @returns {string | null}
 */
export function checkRemove(folder, { cwd }) {
  forgetLayouts();
  const state = { budget: { left: MAX_ENTRIES }, deadline: Date.now() + TIME_LIMIT_MS };
  const target = { value: folder, known: true, glob: false };
  return checkDelete(target, { recursive: true }, state, cwd);
}

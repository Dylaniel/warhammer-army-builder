// Loops over a list the command line writes out: which commands are the body, and what the variable
// is in turn. A list none of which is known is no loop here: the body is then read once, with the
// variable unknown.
import path from 'node:path';

import { absolute, expand, isDirectory } from './paths.mjs';
import { expandBraces } from './shell.mjs';
import { resolveWord, resolveWords } from './words.mjs';

/** @typedef {import('./shell.mjs').Node} Node */
/** @typedef {import('./shell.mjs').Word} Word */
/** @typedef {import('./rules.mjs').Arg} Arg */
/** @typedef {import('./rules.mjs').State} State */
/**
 * @typedef {{ names: string[], values: (string | null)[], body: Node[], next: number,
 *   piped?: boolean }} Loop
 *   `names` take each of `values` in turn while `body` runs; `next` is the node after the loop.
 *   `piped`: they are the pipeline's, gone after it.
 */

/** Of one list, the values its body is read with: the first ones, past this. */
export const MAX_VALUES = 50;
const KEYWORDS = new Set(['do', 'then', 'else', '{', '!', 'time']);
const EACH = /^(foreach-object|foreach|%)$/i;

/** A word that is plain text as written, such as a keyword. */
const plain = (word) =>
  word?.parts.length === 1 && !word.parts[0].quoted ? word.parts[0].text : undefined;

/**
 * The names bash puts for a wildcard in a list: the existing paths, without the hidden ones, or
 * the pattern itself where nothing matches.
 * @param {Arg} arg
 * @param {State} state
 */
function globbed(arg, state) {
  const pattern = arg.glob ? absolute(arg.value, state.cwd) : null;
  if (!pattern) return [arg.value];
  const folders = /[\\/]$/.test(arg.value);
  const hidden = path.basename(pattern).startsWith('.');
  const relative = !absolute(arg.value, null);
  const names = expand(pattern, state.deadline, true)
    .matches.filter((match) => hidden || !path.basename(match).startsWith('.'))
    .filter((match) => !folders || isDirectory(match))
    .map((match) => (relative ? path.relative(state.cwd ?? '', match) : match))
    .map((name) => `${name.replace(/\\/g, '/')}${folders ? '/' : ''}`);
  return names.length > 0 ? names : [arg.value];
}

/** bash's `for name in words; do ...; done`. */
function forDone(nodes, i, state) {
  const words = nodes[i].words ?? [];
  let start = 0;
  while (KEYWORDS.has(plain(words[start]))) start += 1;
  const [keyword, name, within, ...list] = words.slice(start);
  if (plain(keyword) !== 'for' || plain(within) !== 'in' || !plain(name)) return null;
  let depth = 0;
  let end = i + 1;
  for (; end < nodes.length; end += 1) {
    // A substitution stands before the command it is in.
    if (!nodes[end].words) continue;
    const first = plain(nodes[end].words[0]);
    if (first === 'do') depth += 1;
    else if (first === 'done') depth -= 1;
    if (depth === 0) break;
  }
  const values = list
    .flatMap((word) => expandBraces(word, state.braces))
    .flatMap((word) => resolveWords(word, state))
    .filter((arg) => arg.known)
    .flatMap((arg) => globbed(arg, state));
  const body = nodes.slice(i + 1, end + 1);
  return { names: [plain(name).toLowerCase()], values, body, next: end + 1 };
}

/**
 * The words of a PowerShell list written out: `'a','b'`, `@('a','b')` or `('a','b')`, of quoted
 * strings and known variables; else null.
 * @param {Word[]} words
 * @param {Node | undefined} before The node before them: what a bracket holds.
 * @param {State} state
 */
function literals(words, before, state) {
  const bracketed =
    words.length === 1 &&
    words[0].parts.some((part) => part.unknown) &&
    words[0].parts.every((part) => part.unknown || part.text === '@');
  const list = bracketed && before?.nested?.length === 1 ? (before.nested[0].words ?? []) : words;
  const written = (word) =>
    word.parts.every((part) => part.quoted || part.variable !== undefined) &&
    resolveWord(word, state).known;
  return list.length > 0 && list.every(written) ? list : null;
}

/** PowerShell's `foreach ($name in list) { ... }`. */
function forEachStatement(nodes, i, state) {
  const keyword = nodes[i].words?.[0]?.parts[0].text?.toLowerCase();
  const header = nodes[i - 1]?.nested;
  const body = nodes[i + 1]?.block;
  if (keyword !== 'foreach' || !header || !body) return null;
  const [name, within, ...list] = header[header.length - 1]?.words ?? [];
  const variable = name?.parts[0].variable;
  if (!variable || plain(within)?.toLowerCase() !== 'in') return null;
  const found = literals(list, header[header.length - 2], state);
  if (!found) return null;
  const values = found.map((word) => resolveWord(word, state).value);
  return { names: [variable.toLowerCase()], values, body, next: i + 2 };
}

/**
 * A list piped on: into `ForEach-Object`, whose block gets each as `$_`, or into a delete, which
 * takes them as its targets.
 * @param {Set<string>} deletes The names of the deleting commands.
 */
function pipedList(nodes, i, state, deletes) {
  const next = nodes[i + 1];
  if (!nodes[i].pipe || !next?.words) return null;
  const found = literals(nodes[i].words, nodes[i - 1], state);
  if (!found) return null;
  const [first, ...rest] = next.words;
  const command = plain(first) ?? '';
  if (deletes.has(command.toLowerCase())) {
    const words = [...next.words, ...found];
    return { names: [], values: [null], body: [{ ...next, words }], next: i + 2 };
  }
  const body = nodes[i + 2]?.block;
  if (!EACH.test(command) || !body || !rest.every((word) => plain(word)?.startsWith('-')))
    return null;
  const values = found.map((word) => resolveWord(word, state).value);
  return { names: ['_', 'psitem'], values, body, next: i + 3, piped: true };
}

/**
 * The loop that starts at `nodes[i]`, or null.
 * @param {Node[]} nodes
 * @param {number} i
 * @param {State} state
 * @param {Set<string>} deletes
 * @returns {Loop | null}
 */
export function loopAt(nodes, i, state, deletes) {
  if (!nodes[i].words) return null;
  if (state.dialect === 'bash') {
    const loop = forDone(nodes, i, state);
    return loop?.values.length ? loop : null;
  }
  if (state.dialect !== 'powershell') return null;
  return forEachStatement(nodes, i, state) ?? pipedList(nodes, i, state, deletes);
}

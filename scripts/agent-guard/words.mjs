// The value a command line gives each of its words: the variables it sets, and the folder it is in
// where it writes it as `$PWD`, `$(pwd)` or the checkout's root.
import { checkoutOf, hasGlob } from './paths.mjs';
import { PWD, TOPLEVEL } from './shell.mjs';

/** @typedef {import('./shell.mjs').Word} Word */
/** @typedef {import('./rules.mjs').Arg} Arg */
/** @typedef {import('./rules.mjs').State} State */

/** Past this a command isn't checked, and a value isn't taken to be an argument. */
export const MAX_LENGTH = 100_000;
/** A longer value isn't split: splitting it wherever it is named would take too long. */
const MAX_SPLIT_LENGTH = 4096;

/**
 * A variable's value as the line set it, else the folder it stands for; undefined if unknown.
 * @param {string} name
 * @param {State} state
 */
function lookup(name, state) {
  const found = state.vars.get(name.toLowerCase());
  if (found !== undefined) return found;
  if (name === TOPLEVEL) return (state.cwd && checkoutOf(state.cwd)) || undefined;
  const pwd = name === PWD || (state.dialect === 'bash' ? name === 'PWD' : /^pwd$/i.test(name));
  return pwd ? (state.cwd ?? undefined) : undefined;
}

/**
 * @param {Word} word
 * @param {State} state
 * @returns {Arg}
 */
export function resolveWord(word, state) {
  let value = '';
  let known = true;
  let glob = false;
  const { at } = word;
  for (const part of word.parts) {
    if (part.text !== undefined) {
      value += part.text;
      if (!part.quoted && hasGlob(part.text)) glob = true;
    } else {
      const found = part.variable === undefined ? undefined : lookup(part.variable, state);
      // Variables that repeat each other can grow past any real argument.
      if (found === undefined || value.length + found.length > MAX_LENGTH) known = false;
      else value += found;
    }
  }
  return word.listed ? { value, known, glob, at, listed: true } : { value, known, glob, at };
}

/**
 * The words bash makes of one by splitting an unquoted variable at its blanks: `$dirs` is each
 * folder in it, and a wildcard in it is live. Other shells keep it one word, as does a line that
 * sets `IFS`.
 * @param {Word} word
 * @param {State} state Each further word takes a step of its expansion budget.
 * @returns {Arg[]}
 */
export function resolveWords(word, state) {
  const splits = (part) => {
    if (part.quoted || part.variable === undefined || part.variable.startsWith('(')) return null;
    const value = state.braces.left > 0 ? lookup(part.variable, state) : undefined;
    const short = value !== undefined && value.length <= MAX_SPLIT_LENGTH;
    return short && /[\s*?[]/.test(value) ? value.split(/[ \t\r\n]+/) : null;
  };
  if (state.dialect !== 'bash' || state.vars.has('ifs')) return [resolveWord(word, state)];
  const fields = [[]];
  for (const part of word.parts) {
    const pieces = splits(part);
    if (!pieces || pieces.length > state.braces.left) {
      fields[fields.length - 1].push(part);
      continue;
    }
    state.braces.left -= pieces.length - 1;
    pieces.forEach((piece, i) => {
      if (i > 0) fields.push([]);
      if (piece) fields[fields.length - 1].push({ text: piece });
    });
  }
  return fields
    .filter((parts) => parts.length > 0)
    .map((parts) => resolveWord({ ...word, parts }, state));
}

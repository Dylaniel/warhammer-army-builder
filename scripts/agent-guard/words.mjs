// The value a command line gives each of its words: the variables it sets, and the folder it is in
// where it writes it as `$PWD`, `$(pwd)` or the checkout's root.
import { checkoutOf, hasGlob } from './paths.mjs';
import { PWD, TOPLEVEL } from './shell.mjs';

/** @typedef {import('./shell.mjs').Word} Word */
/** @typedef {import('./rules.mjs').Arg} Arg */
/** @typedef {import('./rules.mjs').State} State */

/** Past this a command isn't checked, and a value isn't taken to be an argument. */
export const MAX_LENGTH = 100_000;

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

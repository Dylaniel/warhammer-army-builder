// Splits a command line into the commands it would run, well enough to tell what stands at a
// command position. Quotes, heredocs, here-strings and comments keep their text out of it;
// substitutions and subshells are parsed as commands of their own. Not a full shell parser.

/**
 * @typedef {'bash' | 'powershell' | 'cmd'} Dialect
 * @typedef {{ text?: string, quoted?: boolean, variable?: string, unknown?: boolean }} Part
 * @typedef {{ parts: Part[], at: number, listed?: boolean }} Word `at` is where the word starts in
 *   the source. `listed`: a PowerShell comma joins it to the word before, as one value.
 * @typedef {{ words: Word[], writes: Word[], chain?: '&&' | '||', pipe?: boolean,
 *     nested?: undefined, block?: undefined }
 *   | { nested: Node[], words?: undefined, writes?: undefined, chain?: undefined,
 *       pipe?: undefined, block?: undefined }
 *   | { block: Node[], words?: undefined, writes?: undefined, chain?: undefined,
 *       pipe?: undefined, nested?: undefined }} Node
 *   `writes` holds the targets of output redirects. `chain`: the command after this one runs only
 *   if this one succeeded (`&&`) or failed (`||`). `pipe`: its output goes to the next command.
 *   `block`: what PowerShell's braces hold, run where they stand.
 */

const MAX_DEPTH = 30;
/** Braces nested past this stay flat, which leaves the brackets inside them room to nest. */
const MAX_BLOCK_DEPTH = 15;

/** The names of the variables that stand for what `$(pwd)` and git's checkout root print. */
export const PWD = '(pwd)';
export const TOPLEVEL = '(toplevel)';
const TOPLEVEL_COMMAND = /^\s*git rev-parse --show-toplevel(\s+2>\s*[^\s;|&]+)?\s*$/;

/**
 * @param {string} source
 * @param {Dialect} dialect
 * @returns {{ nodes: Node[], broken: boolean, isText: (offset: number) => boolean }}
 *   `broken`: a quote or substitution is left open, so this shell would refuse to run it.
 *   `isText`: the character there is quoted text, a heredoc body or a comment.
 */
export function parse(source, dialect) {
  const bash = dialect === 'bash';
  const ps = dialect === 'powershell';
  const cmd = dialect === 'cmd';
  const escape = bash ? '\\' : ps ? '`' : '^';
  let at = 0;
  let broken = false;
  // A mask, not a list of ranges: a long command asks about thousands of words.
  const text = new Uint8Array(source.length);

  const pwdCommand = ps ? /^\s*(pwd|gl|get-location)\s*$/i : /^\s*pwd(\s+-[LP])?\s*$/;

  /** What a substitution of this command gives its word: the folder it prints, if it prints one. */
  const substituted = (command) => {
    if (pwdCommand.test(command)) return { variable: PWD };
    return TOPLEVEL_COMMAND.test(command) ? { variable: TOPLEVEL } : { unknown: true };
  };

  const rest = (pattern) => {
    pattern.lastIndex = at;
    return pattern.exec(source);
  };

  /** Moves past the next `end`, or to the end of the text, and returns what was skipped. */
  const until = (end) => {
    const found = source.indexOf(end, at);
    const stop = found < 0 ? source.length : found;
    const skipped = source.slice(at, stop);
    at = found < 0 ? source.length : found + end.length;
    return skipped;
  };

  /** `until` for quoted text and comments, which have to be closed. */
  const textUntil = (end) => {
    const from = at;
    if (source.indexOf(end, at) < 0) broken = true;
    const skipped = until(end);
    text.fill(1, from, from + skipped.length);
    return skipped;
  };

  /** Skips the bodies of the heredocs opened on the line that just ended. */
  const skipHeredocs = (heredocs) => {
    for (const { delimiter, tabs } of heredocs.splice(0)) {
      const from = at;
      while (at < source.length) {
        let line = until('\n').replace(/\r$/, '');
        if (tabs) line = line.replace(/^\t+/, '');
        if (line === delimiter) break;
      }
      text.fill(1, from, at);
    }
  };

  /** Reads `$...` at `at`: a variable or a command substitution. */
  const dollar = (add, sub) => {
    if (source[at + 1] === '(') {
      at += 2;
      const from = at;
      sub(')');
      add(substituted(source.slice(from, at - 1)));
      return;
    }
    const named = rest(/\$(?:\{((?:env:)?[A-Za-z_]\w*)\}|((?:env:)?[A-Za-z_]\w*))/iy);
    if (named) {
      at += named[0].length;
      add({ variable: named[1] ?? named[2] });
      return;
    }
    const other = rest(/\$(?:\{[^{}]*\}|[0-9?@*#$!_-])/y);
    if (other) {
      at += other[0].length;
      add({ unknown: true });
      return;
    }
    at += 1;
    add({ text: '$' });
  };

  const doubleQuoted = (add, sub) => {
    at += 1;
    add({ text: '', quoted: true });
    // A substitution inside the quotes is code, so the quoted text stops before it.
    let from = at;
    const code = (read) => {
      text.fill(1, from, at);
      read();
      from = at;
    };
    while (at < source.length) {
      const c = source[at];
      const next = source[at + 1] ?? '';
      if (c === '"') {
        if (ps && next === '"') {
          add({ text: '"', quoted: true });
          at += 2;
          continue;
        }
        text.fill(1, from, at);
        at += 1;
        return;
      }
      if ((bash && c === '\\' && '"\\$`\n'.includes(next)) || (ps && c === '`')) {
        if (next !== '\n') add({ text: next, quoted: true });
        at += 2;
      } else if (c === '$' && !cmd) {
        code(() => dollar((part) => add({ ...part, quoted: true }), sub));
      } else if (c === '`' && bash) {
        const from = at + 1;
        code(() => {
          at += 1;
          sub('`');
        });
        add({ ...substituted(source.slice(from, at - 1)), quoted: true });
      } else {
        const variable = cmd ? rest(/%(\w+)%/y) : null;
        if (variable) add({ variable: variable[1] });
        else add({ text: c, quoted: true });
        at += variable ? variable[0].length : 1;
      }
    }
    broken = true;
    text.fill(1, from, at);
  };

  /**
   * @param {string} stop The character that closes this list, or '' for the whole text.
   * @returns {Node[]}
   */
  const list = (stop, depth) => {
    if (depth > MAX_DEPTH) throw new Error('command nests too deeply');
    /** @type {Node[]} */
    const nodes = [];
    /** @type {Word[]} */
    let words = [];
    /** @type {Word[]} */
    let writes = [];
    /** @type {Word | null} */
    let word = null;
    /** @type {'write' | 'read' | null} */
    let redirect = null;
    const heredocs = [];
    let start = at;
    let closed = false;
    let listed = false;

    const add = (part) => {
      if (!word) {
        word = listed ? { parts: [], at: start, listed } : { parts: [], at: start };
        listed = false;
      }
      const last = word.parts[word.parts.length - 1];
      if (
        last &&
        part.text !== undefined &&
        last.text !== undefined &&
        !last.quoted === !part.quoted
      )
        last.text += part.text;
      else word.parts.push({ ...part });
    };
    const endWord = () => {
      if (!word) return;
      if (redirect === 'write') writes.push(word);
      else if (!redirect) words.push(word);
      redirect = null;
      word = null;
    };
    const endCommand = (chain, pipe) => {
      endWord();
      redirect = null;
      if (words.length || writes.length) {
        const node = chain ? { words, writes, chain } : { words, writes };
        nodes.push(pipe ? { ...node, pipe } : node);
      }
      words = [];
      writes = [];
      listed = false;
    };
    const sub = (close) => {
      nodes.push({ nested: list(close, depth + 1) });
    };

    while (at < source.length) {
      const c = source[at];
      const next = source[at + 1] ?? '';
      start = at;
      if (c === stop) {
        at += 1;
        closed = true;
        break;
      }
      // PowerShell here-strings, also read in bash so their text never looks like commands.
      const hereString = !cmd && c === '@' ? rest(/@(['"])[ \t]*\r?\n/y) : null;
      if (hereString) {
        at += hereString[0].length - 1;
        add({ text: textUntil(`\n${hereString[1]}@`), quoted: true });
      } else if (c === '\n') {
        at += 1;
        endCommand();
        skipHeredocs(heredocs);
      } else if (c === ' ' || c === '\t' || c === '\r' || (ps && c === ',')) {
        at += 1;
        endWord();
        listed ||= c === ',';
      } else if (c === '#' && !word && !cmd) {
        const end = source.indexOf('\n', at);
        at = end < 0 ? source.length : end;
        text.fill(1, start, at);
      } else if (ps && c === '<' && next === '#') {
        textUntil('#>');
      } else if (c === escape) {
        const newline = rest(/.\r?\n/y);
        if (newline) at += newline[0].length;
        else {
          add({ text: next, quoted: true });
          at += 2;
        }
      } else if (bash && c === '$' && next === "'") {
        // $'...' runs to the next quote that no backslash escapes.
        at += 2;
        const body = rest(/(?:[^'\\]+|\\[\s\S])*/y)[0];
        add({ text: body.replace(/\\([\s\S])/g, '$1'), quoted: true });
        text.fill(1, at, at + body.length);
        at += body.length;
        if (source[at] === "'") at += 1;
        else broken = true;
      } else if (c === "'" && !cmd) {
        at += 1;
        add({ text: textUntil("'"), quoted: true });
        while (ps && source[at] === "'") {
          at += 1;
          add({ text: `'${textUntil("'")}`, quoted: true });
        }
      } else if (c === '"') {
        doubleQuoted(add, sub);
      } else if (c === '$' && !cmd) {
        dollar(add, sub);
      } else if (cmd && rest(/%(\w+)%/y)) {
        const named = rest(/%(\w+)%/y);
        add({ variable: named[1] });
        at += named[0].length;
      } else if (c === '`' && bash) {
        at += 1;
        const from = at;
        sub('`');
        add(substituted(source.slice(from, at - 1)));
      } else if (c === '<' && next === '<' && !cmd) {
        endWord();
        const here = rest(/<<(-?)(?!<)[ \t]*(?:(['"])([^'"\n]+)\2|\\?([^\s;|&<>()'"]+))/y);
        if (here) {
          heredocs.push({ delimiter: here[3] ?? here[4], tabs: here[1] === '-' });
          at += here[0].length;
        } else {
          redirect = 'read';
          at += source[at + 2] === '<' ? 3 : 2;
        }
      } else if (c === '>' || (c === '&' && next === '>')) {
        // A descriptor number (or PowerShell's `*`) right before `>` is not an argument.
        if (word && word.parts.length === 1 && /^(\d+|\*)$/.test(word.parts[0].text ?? ''))
          word = null;
        endWord();
        at += rest(/&?>[>|]?/y)[0].length;
        const duplicate = rest(/&[0-9-]/y);
        if (duplicate) at += 2;
        else {
          if (source[at] === '&') at += 1;
          redirect = 'write';
        }
      } else if (c === '<') {
        endWord();
        at += 1;
        if (next !== '(') redirect = 'read';
      } else if (c === '(') {
        at += 1;
        const argument = word !== null || words.length > 0;
        // `name=(...)` is a bash array: its words are data, and only substitutions in it run.
        if (bash && /^[A-Za-z_]\w*\+?=$/.test(word?.parts[0].text ?? ''))
          for (const node of list(')', depth + 1)) {
            if (node.nested) nodes.push(node);
            else for (const element of node.words) text[element.at] = 1;
          }
        else sub(')');
        if (argument) add({ unknown: true });
      } else if (c === ')' || c === '|' || c === '&' || (c === ';' && !cmd)) {
        at += 1;
        const doubled = (c === '&' || c === '|') && next === c;
        endCommand(doubled ? `${c}${c}` : undefined, c === '|' && !doubled);
      } else if (ps && c === '{' && depth < MAX_BLOCK_DEPTH) {
        at += 1;
        endCommand();
        nodes.push({ block: list('}', depth + 1) });
      } else if (ps && (c === '{' || c === '}')) {
        at += 1;
        endCommand();
      } else {
        add({ text: c });
        at += 1;
      }
    }
    endCommand();
    // An open brace doesn't make this reading one the shell would refuse.
    if (stop && stop !== '}' && !closed) broken = true;
    return nodes;
  };

  const nodes = list('', 0);
  const isText = (offset) => text[offset] === 1;
  return { nodes, broken, isText };
}

/** Longer than any path in use, so a longer word isn't expanded. */
const MAX_BRACE_LENGTH = 4096;

/** The first `{...}` that holds a comma of its own, as bash needs to expand it. One pass. */
function braceGroup(items) {
  const open = [];
  let first = null;
  for (let i = 0; i < items.length; i += 1) {
    const { char } = items[i];
    if (char === '{') open.push({ start: i, commas: [] });
    else if (char === ',') open[open.length - 1]?.commas.push(i);
    else if (char === '}') {
      const group = open.pop();
      if (group?.commas.length && (!first || group.start < first.start))
        first = { ...group, end: i };
    }
  }
  return first;
}

function toWord(items, at) {
  const parts = [];
  for (const { char, part } of items) {
    const last = parts[parts.length - 1];
    if (char === undefined) parts.push(part);
    else if (last && last.text !== undefined && !last.quoted) last.text += char;
    else parts.push({ text: char });
  }
  return { parts, at };
}

/**
 * The words bash makes of one by brace expansion (`a{b,c}` is `ab ac`): only unquoted braces and
 * commas count, and `{1..3}` is left as written. When the budget runs out the words made so far are
 * returned, or the word as written if there are none.
 * @param {Word} word
 * @param {{ left: number }} budget Expansion steps left, shared by the words of one check.
 * @returns {Word[]}
 */
export function expandBraces(word, budget) {
  const brace = (part) => part.text !== undefined && !part.quoted && part.text.includes('{');
  if (!word.parts.some(brace)) return [word];
  const length = word.parts.reduce((sum, part) => sum + (part.text?.length ?? 1), 0);
  if (length > MAX_BRACE_LENGTH) return [word];
  const items = word.parts.flatMap((part) =>
    part.text !== undefined && !part.quoted ? [...part.text].map((char) => ({ char })) : [{ part }]
  );
  const queue = [items];
  const words = [];
  let cut = false;
  while (queue.length > 0 && budget.left > 0) {
    budget.left -= 1;
    const next = queue.pop();
    const group = braceGroup(next);
    if (!group) {
      // An unquoted word that comes out empty is no argument at all.
      if (next.length > 0) words.push(toWord(next, word.at));
      continue;
    }
    const { start, commas, end } = group;
    const edges = [start, ...commas, end];
    // No more are queued than there are steps left to take them.
    const count = Math.max(0, Math.min(edges.length - 1, budget.left - queue.length));
    cut ||= count < edges.length - 1;
    // Last first, so that they come off the stack in the order bash writes them.
    for (let i = count - 1; i >= 0; i -= 1) {
      const middle = next.slice(edges[i] + 1, edges[i + 1]);
      queue.push([...next.slice(0, start), ...middle, ...next.slice(end + 1)]);
    }
  }
  return words.length === 0 && (cut || queue.length > 0) ? [word] : words;
}

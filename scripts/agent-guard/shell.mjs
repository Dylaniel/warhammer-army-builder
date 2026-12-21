// Splits a command line into the commands it would run, well enough to tell what stands at a
// command position. Quotes, heredocs, here-strings and comments keep their text out of it;
// substitutions and subshells are parsed as commands of their own. Not a full shell parser.

/**
 * @typedef {'bash' | 'powershell' | 'cmd'} Dialect
 * @typedef {{ text?: string, quoted?: boolean, variable?: string, unknown?: boolean }} Part
 * @typedef {{ parts: Part[] }} Word
 * @typedef {{ words: Word[], writes: Word[], nested?: undefined }
 *   | { nested: Node[], words?: undefined, writes?: undefined }} Node
 *   `writes` holds the targets of output redirects.
 */

const MAX_DEPTH = 30;

/**
 * @param {string} source
 * @param {Dialect} dialect
 * @returns {Node[]}
 */
export function parse(source, dialect) {
  const bash = dialect === 'bash';
  const ps = dialect === 'powershell';
  const cmd = dialect === 'cmd';
  const escape = bash ? '\\' : ps ? '`' : '^';
  let at = 0;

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

  /** Skips the bodies of the heredocs opened on the line that just ended. */
  const skipHeredocs = (heredocs) => {
    for (const { delimiter, tabs } of heredocs.splice(0)) {
      while (at < source.length) {
        let line = until('\n').replace(/\r$/, '');
        if (tabs) line = line.replace(/^\t+/, '');
        if (line === delimiter) break;
      }
    }
  };

  /** Reads `$...` at `at`: a variable or a command substitution. */
  const dollar = (add, sub) => {
    if (source[at + 1] === '(') {
      at += 2;
      sub(')');
      add({ unknown: true });
      return;
    }
    const named = rest(/\$(?:\{((?:env:)?[A-Za-z_]\w*)\}|((?:env:)?[A-Za-z_]\w*))/iy);
    if (named) {
      at += named[0].length;
      add({ variable: named[1] ?? named[2] });
      return;
    }
    const other = rest(/\$(?:\{[^}]*\}|[0-9?@*#$!_-])/y);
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
    while (at < source.length) {
      const c = source[at];
      const next = source[at + 1] ?? '';
      if (c === '"') {
        if (ps && next === '"') {
          add({ text: '"', quoted: true });
          at += 2;
          continue;
        }
        at += 1;
        return;
      }
      if ((bash && c === '\\' && '"\\$`\n'.includes(next)) || (ps && c === '`')) {
        if (next !== '\n') add({ text: next, quoted: true });
        at += 2;
      } else if (c === '$' && !cmd) {
        dollar(add, sub);
      } else if (c === '`' && bash) {
        at += 1;
        sub('`');
        add({ unknown: true });
      } else {
        const variable = cmd ? rest(/%(\w+)%/y) : null;
        if (variable) add({ variable: variable[1] });
        else add({ text: c, quoted: true });
        at += variable ? variable[0].length : 1;
      }
    }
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

    const add = (part) => {
      word ??= { parts: [] };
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
    const endCommand = () => {
      endWord();
      redirect = null;
      if (words.length || writes.length) nodes.push({ words, writes });
      words = [];
      writes = [];
    };
    const sub = (close) => {
      nodes.push({ nested: list(close, depth + 1) });
    };

    while (at < source.length) {
      const c = source[at];
      const next = source[at + 1] ?? '';
      if (c === stop) {
        at += 1;
        break;
      }
      // PowerShell here-strings, also read in bash so their text never looks like commands.
      const hereString = !cmd && c === '@' ? rest(/@(['"])[ \t]*\r?\n/y) : null;
      if (hereString) {
        at += hereString[0].length - 1;
        add({ text: until(`\n${hereString[1]}@`), quoted: true });
      } else if (c === '\n') {
        at += 1;
        endCommand();
        skipHeredocs(heredocs);
      } else if (c === ' ' || c === '\t' || c === '\r' || (ps && c === ',')) {
        at += 1;
        endWord();
      } else if (c === '#' && !word && !cmd) {
        const end = source.indexOf('\n', at);
        at = end < 0 ? source.length : end;
      } else if (ps && c === '<' && next === '#') {
        until('#>');
      } else if (c === escape) {
        const newline = rest(/.\r?\n/y);
        if (newline) at += newline[0].length;
        else {
          add({ text: next, quoted: true });
          at += 2;
        }
      } else if (c === "'" && !cmd) {
        at += 1;
        add({ text: until("'"), quoted: true });
        while (ps && source[at] === "'") {
          at += 1;
          add({ text: `'${until("'")}`, quoted: true });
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
        sub('`');
        add({ unknown: true });
      } else if (c === '<' && next === '<' && !cmd) {
        endWord();
        const here = rest(/<<(-?)(?!<)[ \t]*\\?(['"]?)([^\s;|&<>()'"]+)\2/y);
        if (here) {
          heredocs.push({ delimiter: here[3], tabs: here[1] === '-' });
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
        sub(')');
        if (argument) add({ unknown: true });
      } else if (c === ')' || c === '|' || c === '&' || (c === ';' && !cmd)) {
        at += 1;
        endCommand();
      } else if (ps && (c === '{' || c === '}')) {
        at += 1;
        endCommand();
      } else {
        add({ text: c });
        at += 1;
      }
    }
    endCommand();
    return nodes;
  };

  return list('', 0);
}

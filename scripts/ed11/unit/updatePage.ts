// Finds where a faction's official update page names a unit, to quote beside a disagreement
// (FORMAT.md "Report").

import { cleanName, nameKey } from './notation';

/** A text as name-key words; `bare` is the same words without a possessive "'s". */
interface Words {
  full: string[];
  bare: string[];
}

function words(text: string): Words {
  // Accents first, so that the letter before a possessive is a plain one.
  const plain = cleanName(text)
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '');
  const bare = plain.replace(/(?<=[a-z0-9])['\u2019]s(?![a-z0-9])/gi, '');
  const split = (value: string): string[] => nameKey(value).split(' ').filter(Boolean);
  return { full: split(plain), bare: split(bare) };
}

/** Where `name` stands in `text` as whole words; its last word may be in the possessive. */
function spans(name: string[], text: Words): [start: number, end: number][] {
  const out: [number, number][] = [];
  if (!name.length) return out;
  const last = name.length - 1;
  for (let at = 0; at + last < text.full.length; at += 1) {
    const fits = name.every(
      (word, i) => text.full[at + i] === word || (i === last && text.bare[at + i] === word)
    );
    if (fits) out.push([at, at + name.length]);
  }
  return out;
}

/** A line above that reads as a heading: short, and not ending a sentence or a quotation. */
const heads = (line: string): boolean =>
  line.length < 80 && !/[.:'"\u2018\u2019\u201c\u201d]$/.test(line);

/**
 * The lines naming `unit`, each with the two lines after it (an erratum's text follows its
 * heading) and the heading above it. Where one of `others` is a longer name that contains this
 * one, that part of a line names the other unit only.
 */
export function updateLines(page: string, unit: string, others: string[]): string[] {
  const lines = page
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const mine = words(unit).full;
  const longer = others
    .map(words)
    .filter((o) => o.full.join(' ') !== mine.join(' ') && spans(mine, o).length > 0)
    .map((o) => o.full);
  const out: string[] = [];
  lines.forEach((line, index) => {
    // The page's own title is not a ruling.
    if (/^(Codex|Warhammer)/.test(line)) return;
    const text = words(line);
    const theirs = longer.flatMap((name) => spans(name, text));
    const named = spans(mine, text).some(
      ([start, end]) => !theirs.some(([from, to]) => from <= start && end <= to)
    );
    if (!named) return;
    const above = lines[index - 1];
    const headed = above !== undefined && heads(above);
    out.push(lines.slice(headed ? index - 1 : index, index + 3).join(' / '));
  });
  return out;
}

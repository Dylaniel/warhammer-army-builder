// Turns a text source's HTML-ish fields into plain lines, and reads "is equipped with" lines
// (composition lines: `composition.ts`). Pure.

/** For reading a line only: what is output keeps the source's own characters. */
export const readable = (line: string): string =>
  line.replace(/[\u2010-\u2015\u2212]/g, '-').replace(/\s+/g, ' ');

/**
 * The lines of a field that mixes HTML lists, breaks and bullet characters. Markup and runs of
 * ordinary spaces go; every other character stays, as printed sentences are output verbatim.
 */
export function plainLines(value: unknown): string[] {
  const values = Array.isArray(value) ? value : [value];
  return values
    .filter((v): v is string => typeof v === 'string')
    .flatMap((v) =>
      v
        .replace(/<\/?(?:br|li|ul|p)\b[^<>]*>/gi, '\n')
        .replace(/<[^<>]*>/g, '')
        .replace(/\*\*/g, '')
        .split(/[\r\n\u2022]+/)
    )
    .map((line) => line.replace(/[ \t\f\v]+/g, ' ').trim())
    .filter(Boolean);
}

/** An option field that says there are none is not a sentence. */
export const isOption = (sentence: string): boolean =>
  sentence !== '' && !/^None\.?$/i.test(sentence);

export interface LoadoutLine {
  /** null for "every model" and "this model". */
  model: string | null;
  items: { name: string; count: number }[];
}

/** "Every Keeper is equipped with: 1 A; 2 B." null when the line is not of that form. */
export function readLoadout(line: string): LoadoutLine | null {
  const match = /^(?:Every|The|This) (.+?) (?:is|are) equipped with: (.+?)\.?$/i.exec(
    readable(line)
  );
  if (!match) return null;
  const items = match[2]
    .split(';')
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const counted = /^(\d+) (.+)$/.exec(part);
      return counted ? { name: counted[2], count: Number(counted[1]) } : { name: part, count: 1 };
    });
  return { model: match[1].toLowerCase() === 'model' ? null : match[1], items };
}

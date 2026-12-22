// Turns a text source's HTML-ish fields into plain lines, and reads "is equipped with" lines
// (composition lines: `composition.ts`). Pure.

/** For reading a line only: what is output keeps the source's own characters. */
export const readable = (line: string): string =>
  line.replace(/[\u2010-\u2015\u2212]/g, '-').replace(/\s+/g, ' ');

/** An "is equipped with" sentence goes on past a break that directly follows its ";". */
function goingOn(lines: string[]): string[] {
  const out: string[] = [];
  for (const line of lines) {
    const before = out[out.length - 1];
    if (before?.endsWith(';') && isEquipped(before) && !isEquipped(line))
      out[out.length - 1] = `${before} ${line}`;
    else out.push(line);
  }
  return out;
}

/**
 * The lines of a field that mixes HTML lists, breaks and bullet characters. Markup and runs of
 * ordinary spaces go; every other character stays, as printed sentences are output verbatim.
 */
export function plainLines(value: unknown): string[] {
  const values = Array.isArray(value) ? value : [value];
  return values
    .filter((v): v is string => typeof v === 'string')
    .flatMap((v) =>
      goingOn(
        v
          .replace(/<\/?(?:br|li|ul|ol|p)\b[^<>]*>/gi, '\n')
          .replace(/<[^<>]*>/g, '')
          .split(/[\r\n\u2022]+/)
          // Only a pair on one line is bold: a lone "**" marks a footnote.
          .map((line) => joined(line.replace(/\*\*(.*?)\*\*/g, '$1')))
          .filter(Boolean)
      )
    );
}

/** A printed line with runs of ordinary spaces joined and its ends trimmed. */
export const joined = (line: string): string => line.replace(/[ \t\f\v]+/g, ' ').trim();

/** Whether a line is an "is equipped with" sentence, which is starting equipment. */
export const isEquipped = (line: string): boolean =>
  /\b(?:is|are)\s+(?:[a-z]+\s+)?equipped\s+with:/i.test(line);

/** An option field that says there are none is not a sentence. */
export const isOption = (sentence: string): boolean =>
  sentence !== '' && !/^None\.?$/i.test(sentence);

export interface LoadoutLine {
  /** null for every model. */
  model: string | null;
  items: { name: string; count: number }[];
}

// What stands for every model where a line names who has the items.
const EVERY = /^(?:models?|unit)$/i;

/** A model name without the words a starting equipment line puts around it. */
function whoName(who: string): string | null {
  const led = who.trim().replace(/^(?:(?:every|each|the|this|a|an|one|\d+) )?(?:other )?/i, '');
  return EVERY.test(led) ? null : led.replace(/ models?$/i, '');
}

/** The items after "equipped with:"; null when a part is a remark and not an item. */
function loadoutItems(text: string): LoadoutLine['items'] | null {
  const parts = text
    .split(';')
    .map((part) => part.trim())
    .filter(Boolean);
  if (!parts.length || parts.some((part) => /:|\.\s*[^\s.*]/.test(part))) return null;
  if (parts.length === 1 && /^nothing$/i.test(parts[0])) return [];
  return parts.map((part) => {
    const counted = /^(\d+) (.+)$/.exec(part);
    return counted ? { name: counted[2], count: Number(counted[1]) } : { name: part, count: 1 };
  });
}

/**
 * "Every Keeper is equipped with: 1 A; 2 B.", one line for each model it names; null when the
 * line is not of that form. `isModel` keeps whole a model's name that holds "and".
 */
export function readLoadout(
  line: string,
  isModel: (name: string) => boolean = () => false
): LoadoutLine[] | null {
  const match = /^(.+?) (?:is|are) equipped with: (.+?)\.?$/i.exec(readable(line));
  const items = match && loadoutItems(match[2]);
  if (!match || !items) return null;
  const whole = whoName(match[1]);
  const names =
    whole === null || isModel(whole) ? [whole] : match[1].split(/ and /).map(whoName);
  return names.map((model) => ({ model, items }));
}

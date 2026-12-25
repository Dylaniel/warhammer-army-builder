// Turns a text source's HTML-ish fields into plain lines, and reads "is equipped with" lines
// (composition lines: `composition.ts`). Pure.

/** For reading a line only: what is output keeps the source's own characters. */
export const readable = (line: string): string =>
  line.replace(/[\u2010-\u2015\u2212]/g, '-').replace(/\s+/g, ' ');

/**
 * A name read from `readable(line)`, or from that with its apostrophes unified, in the line's own
 * characters.
 */
export function asPrinted(name: string, line: string): string {
  const unified = (text: string): string => text.replace(/[\u2018\u2019]/g, "'");
  // Runs of spaces cut to one character, so that both texts have the same places.
  const own = line.replace(/\s+/g, (run) => run[0]);
  const at = unified(readable(own)).indexOf(unified(name));
  return at < 0 ? name : own.slice(at, at + name.length);
}

// A full stop with more text after it, which a remark has and a model line or an item does not. A
// stop belongs to a name, and is no full stop, where a letter or digit follows it ("Mk.IV") or it
// closes the word "St", "Mk" or "Dr". Built from text: "\p" needs the "u" flag, which the
// TypeScript target refuses in a literal.
export const STOP_BEFORE_MORE = new RegExp(
  String.raw`(?<!(?<![\p{L}\p{N}])(?:St|Mk|Dr))\.(?![\p{L}\p{N}])(?=.*[^\s*:.])`,
  'iu'
);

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
  /** Set when the line says "also" or "additionally": it lists only a part of the items. */
  adds?: true;
}

// What stands for every model where a line names who has the items.
const EVERY = /^(?:models?|unit)$/i;

// The words that may lead a name, the longer of two that start alike first.
const LEAD = /^(?:(?:every|each|both|all of the|all the|all|the|this|a|an|one|\d+) )?(?:other )?/i;

/** A model name without the words a starting equipment line puts around it. */
function whoName(who: string): string | null {
  const led = who.trim().replace(LEAD, '');
  return EVERY.test(led) ? null : led.replace(/ models?$/i, '');
}

/**
 * The names a line speaks of: two joined by "and", or a list of three or more that are each a
 * model; else what it says is one model's name.
 */
function whoNames(who: string, isModel: (name: string) => boolean): (string | null)[] {
  const whole = whoName(who);
  if (whole === null || isModel(whole)) return [whole];
  const names = who.split(/, and | and |, /i).map(whoName);
  if (names.length === 2 && / and /i.test(who)) return names;
  const listed = names.length > 2 && names.every((name) => name !== null && isModel(name));
  return listed ? names : [whole];
}

const counted = (part: string): LoadoutLine['items'][number] => {
  const match = /^(\d+) (.+)$/.exec(part.trim());
  return match ? { name: match[2], count: Number(match[1]) } : { name: part.trim(), count: 1 };
};

/**
 * One item, or several where a card prints ", " or " and " for a ";": only when the part is no
 * item of the unit and every piece is one.
 */
function partItems(part: string, isItem: (name: string) => boolean): LoadoutLine['items'] {
  const whole = counted(part);
  if (isItem(whole.name)) return [whole];
  const pieces = part.split(/, and | and |, /i).map(counted);
  return pieces.every((piece) => isItem(piece.name)) ? pieces : [whole];
}

/** The items after "equipped with:"; null when a part is a remark and not an item. */
function loadoutItems(
  text: string,
  isItem: (name: string) => boolean
): LoadoutLine['items'] | null {
  const parts = text
    .split(';')
    .map((part) => part.trim())
    .filter(Boolean);
  const remark = (part: string): boolean => part.includes(':') || STOP_BEFORE_MORE.test(part);
  if (!parts.length || parts.some(remark)) return null;
  if (parts.length === 1 && /^nothing$/i.test(parts[0])) return [];
  return parts.flatMap((part) => partItems(part, isItem));
}

/**
 * "Every Keeper is equipped with: 1 A; 2 B.", one line for each model it names; null when the
 * line is not of that form. `isModel` keeps whole a model's name that holds "and"; `isItem`
 * says which names are the unit's items.
 */
export function readLoadout(
  line: string,
  isModel: (name: string) => boolean = () => false,
  isItem: (name: string) => boolean = () => false
): LoadoutLine[] | null {
  const text = readable(line);
  const [before] = text.split(/equipped with:/i);
  const plain = before.replace(/\b(?:also|additionally)\b,? ?/gi, '');
  const match = /^(.+?) (?:is|are)(?: (?:both|each|all))? equipped with: (.+?)\.?$/i.exec(
    plain + text.slice(before.length)
  );
  const items = match && loadoutItems(match[2], isItem);
  if (!match || !items) return null;
  const adds = plain !== before;
  return whoNames(match[1], isModel).map((model) => ({ model, items, ...(adds && { adds }) }));
}

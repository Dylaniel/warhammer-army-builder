// A text source's composition lines as model rows. A line may list several models, and some
// units give alternatives to choose between. Pure.

import { looseKey, modelName } from './notation';
import { isEquipped, readable, STOP_BEFORE_MORE } from './printedText';
import type { SheetModel } from './sheet';

const ANNOUNCES = /^one of the following:$/i;
const OR = /^or:?$/i;
const BULLET = /^\s*[\u25a0\u25aa\u25e6\u25cf\u2022]\s*/;

/** A line as it is read: straight hyphens and spaces, no leading bullet. */
const bare = (line: string): string => readable(line).replace(BULLET, '');

// Text that only starts like a model line: a sentence, or one with more after its full stop.
const VERB = /\b(?:is|are|can|must)\b/i;

/** A model line's row, which gives both counts. */
type Line = SheetModel & { min: number; max: number };

/** `N Name` or `N-M Name`, optionally ending "model" or "models". */
function modelOf(part: string): Line | null {
  const match = /^(\d+)(?:-(\d+))? (.+)$/.exec(modelName(part));
  if (!match) return null;
  const name = modelName(match[3].replace(/ models?$/i, ''));
  return { name, min: Number(match[1]), max: Number(match[2] ?? match[1]) };
}

/** The models of one line, or null when it is not a composition line. */
function modelsOfLine(line: string): Line[] | null {
  const text = bare(line);
  if (!/^\d/.test(text) || VERB.test(text) || STOP_BEFORE_MORE.test(text)) return null;
  // Split only where a number follows, so that a name holding "and" stays whole.
  const parts = text.split(/(?:,(?: and)? | and )(?=\d)/i).map(modelOf);
  return parts.every((part): part is Line => part !== null) ? parts : null;
}

/** Rows of one name added together: one alternative may name a model twice. */
function summed(rows: Line[]): Map<string, Line> {
  const out = new Map<string, Line>();
  for (const row of rows) {
    const key = looseKey(row.name);
    const known = out.get(key);
    out.set(
      key,
      known
        ? {
            ...known,
            min: known.min + row.min,
            max: known.max + row.max,
            // Both lines, as the report quotes them.
            ...(known.line !== undefined && { line: `${known.line}" + "${row.line}` }),
          }
        : { ...row }
    );
  }
  return out;
}

/** Each model's smallest minimum and largest maximum over the alternatives. */
function across(alternatives: Line[][]): Line[] {
  const each = alternatives.map(summed);
  const names = new Map<string, string>();
  for (const rows of each)
    for (const [key, row] of Array.from(rows)) if (!names.has(key)) names.set(key, row.name);
  return Array.from(names, ([key, name]) => ({
    name,
    min: Math.min(...each.map((rows) => rows.get(key)?.min ?? 0)),
    max: Math.max(...each.map((rows) => rows.get(key)?.max ?? 0)),
  }));
}

export interface Composition {
  models: SheetModel[];
  /** Lines of no known form, for the report. */
  unread: string[];
}

/**
 * "OR" separates alternatives. After "One of the following:" each line is one, unless "OR"
 * separates them. Lines before the announcement belong to every alternative. A line of the
 * loadout that repeats one of the composition is not read again.
 */
export function readComposition(composition: string[], loadout: string[] = []): Composition {
  const given = new Set(composition.map(bare));
  const lines = [...composition, ...loadout.filter((line) => !given.has(bare(line)))];
  const unread: string[] = [];
  const common: Line[] = [];
  const blocks: Line[][] = [[]];
  let announced = false;
  const perLine: Line[][] = [];
  let separated = false;
  for (const line of lines) {
    const text = bare(line);
    if (ANNOUNCES.test(text)) {
      common.push(...blocks.flat());
      blocks.splice(0, blocks.length, []);
      perLine.length = 0;
      announced = true;
    } else if (OR.test(text)) {
      blocks.push([]);
      separated = true;
    } else if (isEquipped(text) || /^\d+ models? maximum[*.:]*$/i.test(text)) {
      continue;
    } else {
      const models = modelsOfLine(line)?.map((model) => ({ ...model, line }));
      if (!models) unread.push(line);
      else {
        blocks[blocks.length - 1].push(...models);
        perLine.push(models);
      }
    }
  }
  const alternatives = separated ? blocks : announced ? perLine : blocks;
  const filled = alternatives.filter((rows) => rows.length);
  if (filled.length < 2 && !common.length)
    return { models: Array.from(summed(filled[0] ?? []).values()), unread };
  const whole = (filled.length ? filled : [[]]).map((rows) => [...common, ...rows]);
  return { models: across(whole), unread };
}

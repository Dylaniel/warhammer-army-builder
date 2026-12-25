// The official card's printed squads as counts per model type: what a squad text means, how
// "N models" splits, and what the squads say of minimums and of 40kdc's cap on the squad.

import type { GwUnit } from '../gwPage';
import { SOURCE_NAMES } from './compareWargear';
import type { Findings } from './findings';
import type { ModelType } from './models';
import { looseKey, modelName } from './notation';
import { SOURCES } from './vote';

export type Composition = Record<string, number>;

export interface SquadSize {
  printed: string;
  composition: Composition | null;
}

const TOTAL = /^(\d+) models?$/;

/** A price line that starts with "+" adds to a squad and is not one. */
export const isExtraCost = (squad: string): boolean => squad.startsWith('+');

/**
 * The only way to make `size` models from each type's `min` to its `max`; null when there is none
 * or more than one, or a bound is unknown.
 */
function split(size: number, models: ModelType[]): Composition | null {
  if (models.some((m) => m.min === null || m.max === null)) return null;
  // `ways[i][n]`: how many ways the types from i on make n, never counted past two.
  const ways = [...models.map(() => [] as number[]), [1]];
  const count = (i: number, n: number): number => ways[i][n] ?? 0;
  for (let i = models.length - 1; i >= 0; i -= 1) {
    const { min, max } = models[i];
    for (let n = 0; n <= size; n += 1) {
      let found = 0;
      for (let taken = min!; taken <= Math.min(max!, n) && found < 2; taken += 1)
        found += count(i + 1, n - taken);
      ways[i][n] = Math.min(found, 2);
    }
  }
  if (count(0, size) !== 1) return null;
  const out: Composition = {};
  let left = size;
  models.forEach((model, i) => {
    let taken = model.min!;
    while (!count(i + 1, left - taken)) taken += 1;
    out[model.id] = taken;
    left -= taken;
  });
  return out;
}

/** "1 Sword, 4 Shields" or "3 models" as counts per model id; null when it cannot be told. */
export function parseSquad(printed: string, models: ModelType[]): Composition | null {
  const total = TOTAL.exec(printed);
  if (total) {
    const size = Number(total[1]);
    return models.length === 1 ? { [models[0].id]: size } : split(size, models);
  }
  const out: Composition = {};
  for (const part of printed.split(/,(?: and )?| and /i)) {
    const counted = /^\s*(\d+) (.+?)\s*$/.exec(part);
    if (!counted) return null;
    const key = looseKey(modelName(counted[2]).replace(/ models?$/i, ''));
    const named = models.filter((m) => m.keys.includes(key) || m.common === key);
    // A name several rows have does not say which of them is meant.
    if (named.length !== 1 || out[named[0].id] !== undefined) return null;
    out[named[0].id] = Number(counted[1]);
  }
  return out;
}

/** The distinct squad texts of a card that are squads, in the order printed. */
const squadTexts = (card: GwUnit): string[] =>
  Array.from(new Set(card.costBlocks.flatMap((b) => b.lines.map((l) => l.squad.trim())))).filter(
    (text) => !isExtraCost(text)
  );

/** A model type that a squad text naming its models leaves out may be absent: its minimum is 0. */
export function officialMinimums(card: GwUnit, models: ModelType[], findings: Findings): void {
  for (const label of squadTexts(card)) {
    if (TOTAL.test(label)) continue;
    const composition = parseSquad(label, models);
    if (!composition) continue;
    for (const model of models) {
      const path = `models[${model.id}].min`;
      if (composition[model.id] || model.min === 0 || findings.ruled.has(path)) continue;
      model.min = 0;
      findings.override(path, '0');
      const said = SOURCES.filter((s) => model.mins?.[s] !== undefined)
        .map((s) => `${SOURCE_NAMES[s]} ${model.mins![s]}`)
        .join(', ');
      findings.note(
        'min-from-official',
        path,
        `the official squad "${label}" has none of ${model.name}; as a minimum ` +
          (said ? `the sources gave: ${said}` : 'no source gave a number')
      );
    }
  }
}

/** The models a squad text counts in all; null when it cannot be told. */
function totalOf(printed: string, composition: Composition | null): number | null {
  if (composition) return Object.values(composition).reduce((a, b) => a + b, 0);
  const counts = printed.split(/,(?: and )?| and /i).map((part) => /^\s*(\d+) /.exec(part)?.[1]);
  return counts.every(Boolean) ? counts.reduce((sum, n) => sum + Number(n), 0) : null;
}

/**
 * The distinct printed squads of a card. `cap` is 40kdc's most models in a squad, which is only
 * compared: the official sizes decide.
 */
export function squadSizes(
  card: GwUnit,
  models: ModelType[],
  findings: Findings,
  cap: number | null = null
): SquadSize[] {
  let overCap = false;
  return squadTexts(card).map((label, index) => {
    const path = `squadSizes[${index}].composition`;
    const composition = parseSquad(label, models);
    const total = totalOf(label, composition);
    if (!overCap && cap !== null && total !== null && total > cap) {
      overCap = true;
      findings.note(
        'squad-outside-composition',
        path,
        `official squad "${label}" has ${total} models, and 40kdc allows at most ${cap} in all`
      );
    }
    if (!composition) {
      findings.gap('squad-composition', path, `cannot tell which models "${label}" means`);
      return { printed: label, composition };
    }
    for (const model of models) {
      const count = composition[model.id] ?? 0;
      if (model.min === null || model.max === null) continue;
      if (count < model.min || count > model.max) {
        findings.note(
          'squad-outside-composition',
          path,
          `official squad "${label}" has ${count} of ${model.name}, whose composition says ${model.min}-${model.max}`
        );
      }
    }
    return { printed: label, composition };
  });
}

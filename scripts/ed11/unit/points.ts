// Everything the official card says of price: printed squad sizes as counts per model type,
// copy brackets and paid wargear. The official site is the authority.

import type { GwCopyRange, GwUnit, GwWargearLine } from '../gwPage';
import type { Findings } from './findings';
import { idMaker } from './ids';
import type { ModelType } from './models';
import { cleanName, looseKey, slugify } from './notation';

export type Composition = Record<string, number>;

export interface SquadSize {
  printed: string;
  composition: Composition | null;
}

export interface PointTier extends SquadSize {
  points: number | null;
}

export interface CopyPointBracket {
  minCopy: number | null;
  /** Absent when the bracket is open ("2nd +"). */
  maxCopy?: number | null;
  pointTiers: PointTier[];
}

export interface Listing {
  page: string;
  section: string;
  copyPointTiers: CopyPointBracket[];
  paidWargear: { officialId: string; name: string; points: number | null }[];
}

export interface PaidWargear {
  /** Slug of the item's name, unique within the unit. */
  id: string;
  officialId: string;
  name: string;
  label: string;
  points: number | null;
  /** 40kdc ids of the item. */
  itemIds: string[];
  /** Copies each model of a type starts with; null without structured wargear. */
  defaultPerModel: { modelId: string; count: number }[] | null;
  /** Copies the unit starts with, one entry per `squadSizes`, in its order. */
  defaultCopies: (number | null)[];
}

/** "1 Sword, 4 Shields" or "3 models" as counts per model id; null when it cannot be told. */
export function parseSquad(printed: string, models: ModelType[]): Composition | null {
  const total = /^(\d+) models?$/.exec(printed);
  if (total) {
    const size = Number(total[1]);
    if (models.length === 1) return { [models[0].id]: size };
    const open = models.filter((m) => m.min !== m.max);
    if (models.some((m) => m.min === null || m.max === null)) return null;
    const fixed = models.filter((m) => m.min === m.max);
    const taken = fixed.reduce((sum, m) => sum + m.min!, 0);
    if (!open.length)
      return taken === size ? Object.fromEntries(fixed.map((m) => [m.id, m.min!])) : null;
    const left = size - taken;
    if (open.length !== 1 || left < open[0].min! || left > open[0].max!) return null;
    return Object.fromEntries(models.map((m) => [m.id, m === open[0] ? left : m.min!]));
  }
  const out: Composition = {};
  for (const part of printed.split(/,| and /)) {
    const counted = /^\s*(\d+) (.+?)\s*$/.exec(part);
    if (!counted) return null;
    const key = looseKey(counted[2].replace(/ models?$/i, ''));
    const model = models.find((m) => m.keys.includes(key));
    if (!model || out[model.id] !== undefined) return null;
    out[model.id] = Number(counted[1]);
  }
  return out;
}

/** The distinct printed squads of a card, in the order printed. */
export function squadSizes(card: GwUnit, models: ModelType[], findings: Findings): SquadSize[] {
  const printed = Array.from(
    new Set(card.costBlocks.flatMap((b) => b.lines.map((l) => l.squad.trim())))
  );
  return printed.map((label, index) => {
    const path = `squadSizes[${index}].composition`;
    const composition = parseSquad(label, models);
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

const copies = (range: GwCopyRange | null): Pick<CopyPointBracket, 'minCopy' | 'maxCopy'> =>
  range
    ? { minCopy: range.from, ...(range.to !== null && { maxCopy: range.to }) }
    : { minCopy: null, maxCopy: null };

export function brackets(
  card: GwUnit,
  models: ModelType[],
  findings: Findings,
  path = 'copyPointTiers'
): CopyPointBracket[] {
  if (!card.costBlocks.length) findings.gap('no-points', path, 'the official card has no price');
  return card.costBlocks.map((block, b) => {
    if (!block.copies)
      findings.gap('copy-range', `${path}[${b}]`, `unreadable heading "${block.heading}"`);
    const seen = new Map<string, number | null>();
    const pointTiers = block.lines.map((line, l): PointTier => {
      const at = `${path}[${b}].pointTiers[${l}]`;
      const printed = line.squad.trim();
      const composition = parseSquad(printed, models);
      if (!composition)
        findings.gap(
          'squad-composition',
          `${at}.composition`,
          `cannot tell which models "${printed}" means`
        );
      if (line.points === null)
        findings.gap('points', `${at}.points`, `unreadable price "${line.price}"`);
      // Sorted, so that the order a squad is printed in does not make it another squad.
      const key = JSON.stringify(composition ? Object.entries(composition).sort() : printed);
      if (seen.has(key) && seen.get(key) !== line.points)
        findings.note('two-prices', at, `two prices for one squad: ${printed}`);
      seen.set(key, line.points);
      return { composition, points: line.points, printed };
    });
    return { ...copies(block.copies), pointTiers };
  });
}

/** A card elsewhere that prices the unit differently (an allied section, say). */
export function listing(
  card: GwUnit,
  models: ModelType[],
  findings: Findings,
  at: number
): Listing {
  return {
    page: card.page,
    section: card.section,
    copyPointTiers: brackets(card, models, findings, `otherListings[${at}].copyPointTiers`),
    paidWargear: card.wargear.map((w) => ({ officialId: w.id, name: w.item, points: w.points })),
  };
}

export interface ItemRef {
  id: string;
  name: string;
}

export function paidWargear(
  lines: GwWargearLine[],
  items: ItemRef[],
  /** Each model's starting items (ids, repeats counted); null without structured wargear. */
  defaults: ReadonlyMap<string, string[]> | null,
  sizes: SquadSize[],
  findings: Findings
): PaidWargear[] {
  const nextId = idMaker();
  return lines.map((line) => {
    const id = nextId(slugify(line.item));
    const path = `paidWargear[${id}]`;
    const itemIds = items.filter((i) => looseKey(i.name) === looseKey(line.item)).map((i) => i.id);
    if (line.points === null)
      findings.gap('points', `${path}.points`, `unreadable price "${line.price}"`);
    if (defaults && !itemIds.length)
      findings.gap(
        'paid-item-unknown',
        `${path}.itemIds`,
        `no wargear item is called "${line.item}"`
      );
    const known = defaults !== null && itemIds.length > 0;
    const perModel = known
      ? Array.from(defaults, ([modelId, ids]) => ({
          modelId,
          count: ids.filter((id) => itemIds.includes(id)).length,
        })).filter((m) => m.count > 0)
      : null;
    const defaultCopies = sizes.map(({ composition }) =>
      perModel && composition
        ? perModel.reduce((sum, m) => sum + m.count * (composition[m.modelId] ?? 0), 0)
        : null
    );
    if (!known)
      findings.gap(
        'paid-defaults',
        `${path}.defaultPerModel`,
        'which models start with it is unknown'
      );
    defaultCopies.forEach((copies, index) => {
      if (copies === null)
        findings.gap(
          'paid-defaults',
          `${path}.defaultCopies[${index}]`,
          'how many copies the unit starts with is unknown'
        );
    });
    return {
      id,
      officialId: line.id,
      name: cleanName(line.item),
      label: line.label,
      points: line.points,
      itemIds,
      defaultPerModel: perModel,
      defaultCopies,
    };
  });
}

// Everything the official card says of price: copy brackets and paid wargear (the printed squads
// themselves: `squads.ts`). The official site is the authority.

import type { GwCopyRange, GwUnit, GwWargearLine } from '../gwPage';
import type { Findings } from './findings';
import { idMaker } from './ids';
import type { ModelType } from './models';
import { cleanName, looseKey, slugify } from './notation';
import { isExtraCost, parseSquad } from './squads';
import type { Composition, SquadSize } from './squads';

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
  /** 40kdc ids of the item; null when unknown. */
  itemIds: string[] | null;
  /** Copies each model of a type starts with; null without structured wargear. */
  defaultPerModel: { modelId: string; count: number }[] | null;
  /** Copies the unit starts with, one entry per `squadSizes`, in its order. */
  defaultCopies: (number | null)[];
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
      const extra = isExtraCost(printed);
      const composition = extra ? null : parseSquad(printed, models);
      if (extra)
        findings.gap(
          'add-on-price',
          `${at}.composition`,
          `"${printed}" is a cost added to a squad, not a squad of its own`
        );
      else if (!composition)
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
    paidWargear: card.wargear.map((w) => ({
      officialId: w.id,
      name: cleanName(w.item),
      points: w.points,
    })),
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
    const named = items.filter((i) => looseKey(i.name) === looseKey(line.item));
    const itemIds = Array.from(new Set(named.map((i) => i.id)));
    if (line.points === null)
      findings.gap('points', `${path}.points`, `unreadable price "${line.price}"`);
    if (!itemIds.length)
      findings.gap(
        'paid-item-unknown',
        `${path}.itemIds`,
        defaults
          ? `no wargear item is called "${line.item}"`
          : `40kdc has no entry for this unit, so which item "${line.item}" is there is unknown`
      );
    const known = defaults !== null && itemIds.length > 0;
    const perModel = known
      ? Array.from(defaults, ([modelId, ids]) => ({
          modelId,
          count: ids.filter((id) => itemIds.includes(id)).length,
        })).filter((m) => m.count > 0)
      : null;
    // With no model type starting with it, the copies are 0 whatever the squad is made of.
    const defaultCopies = sizes.map(({ composition }) => {
      if (!perModel) return null;
      if (!perModel.length) return 0;
      if (!composition) return null;
      return perModel.reduce((sum, m) => sum + m.count * (composition[m.modelId] ?? 0), 0);
    });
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
      itemIds: itemIds.length ? itemIds : null,
      defaultPerModel: perModel,
      defaultCopies,
    };
  });
}

// Model types: which model is which in each source, and how many there may be.

import { SOURCE_NAMES } from './compareWargear';
import type { Findings } from './findings';
import { NO_ROW } from './findings';
import { idMaker } from './ids';
import { commonName, looseKey, slugify } from './notation';
import { pair, sharedNames } from './pairing';
import type { Sheet, SheetModel } from './sheet';
import type { Source, Statements } from './vote';

export interface ModelType {
  id: string;
  name: string;
  min: number | null;
  max: number | null;
  statlineId: string | null;
  /** Lookup keys of every name a source has for this model. */
  keys: string[];
  /** The name it shares with other 40kdc rows, which is a name of it too. */
  common?: string;
  /** The name each source uses. */
  names: Partial<Record<Source, string>>;
  /** The minimum each source that speaks gives. */
  mins?: Statements;
}

/** What one source says of one model: its own line, or a line for several rows together. */
interface Claim {
  model?: SheetModel;
  /** The name the source uses for this model alone. */
  name?: string;
  min?: string;
  max?: string;
  shown: string;
  /** The line for several rows whose numbers it does not add up to. */
  unfit?: string;
}

const range = ({ min, max }: SheetModel): string => `${min ?? '?'}-${max ?? '?'}`;

/** The rows' counts together; null when one is unknown. */
const sum = (list: SheetModel[], field: 'min' | 'max'): number | null =>
  list.reduce<number | null>((total, model) => {
    const count = model[field];
    return total === null || count === null ? null : total + count;
  }, 0);

function claims(lead: Sheet, sheet: Sheet, shared: boolean, used: Set<SheetModel>): Claim[] {
  const { each, together } = pair(lead.models, sheet.models, shared);
  const out: Claim[] = lead.models.map((_, index) => {
    const model = each[index];
    // A source with no list at all is as silent as one that lacks this model.
    if (!model) return { shown: NO_ROW };
    used.add(model);
    const { min, max, name } = model;
    return {
      model,
      name,
      ...(min !== null && { min: String(min) }),
      ...(max !== null && { max: String(max) }),
      shown: range(model),
    };
  });
  for (const { lines, rows } of together) {
    lines.forEach((line) => used.add(line));
    const mine = rows.map((index) => lead.models[index]);
    // Nothing adds up to an unknown number.
    const fits = (['min', 'max'] as const).every((field) => {
      const total = sum(mine, field);
      return total !== null && sum(lines, field) === total;
    });
    const said = lines.map((l) => l.line ?? `${range(l)} ${l.name}`).join('" + "');
    rows.forEach((index, at) => {
      const row = mine[at];
      out[index] = fits
        ? { min: String(row.min), max: String(row.max), shown: range(row) }
        : { shown: said, unfit: said };
    });
  }
  return out;
}

/** `sheets` are in preference order for names: game-datacards, Wahapedia, 40kdc. */
export function buildModels(sheets: Sheet[], findings: Findings): ModelType[] {
  // 40kdc's composition is what its wargear refers to, so its model list leads when present.
  const lead =
    sheets.find((s) => s.source === 'kdc' && s.models.length) ??
    sheets.find((s) => s.models.length);
  if (!lead) {
    findings.gap('no-composition', 'models', 'no source says which models the unit has');
    return [];
  }
  const used = new Set<SheetModel>();
  const claimed = new Map(
    // Only another source's lines can speak for 40kdc's rows together.
    sheets.map((s) => [s.source, claims(lead, s, lead.source === 'kdc' && s !== lead, used)])
  );
  const shared = lead.source === 'kdc' ? sharedNames(lead.models) : new Map<string, number[]>();
  const nextId = idMaker();
  const models = lead.models.map((leading, index): ModelType => {
    const common = commonName(leading.name);
    const names: ModelType['names'] = {};
    const mins: Statements = {};
    const maxes: Statements = {};
    const shown: Statements = {};
    const unfit: Source[] = [];
    for (const sheet of sheets) {
      const claim = claimed.get(sheet.source)![index];
      // A source with no composition lines is not one that lacks this model.
      if (sheet.models.length) shown[sheet.source] = claim.shown;
      if (claim.name !== undefined) names[sheet.source] = claim.name;
      if (claim.min !== undefined) mins[sheet.source] = claim.min;
      if (claim.max !== undefined) maxes[sheet.source] = claim.max;
      if (claim.unfit !== undefined) unfit.push(sheet.source);
    }
    const name = sheets.map((s) => names[s.source]).find((n) => n !== undefined) ?? leading.name;
    const id = nextId(slugify(name));
    const path = `models[${id}]`;
    if (Object.values(shown).includes(NO_ROW)) findings.differ('model-missing', path, shown);
    const count = (field: 'min' | 'max', statements: Statements): number | null => {
      const at = `${path}.${field}`;
      if (!unfit.length) {
        const value = findings.settle('model-count', at, statements);
        return value === null ? null : Number(value);
      }
      // A line for these rows that does not add up to them leaves each of them unknown.
      const ruling = findings.ruling(at);
      if (ruling !== undefined) return Number(ruling);
      const lines = unfit.map((s) => `${SOURCE_NAMES[s]}: "${claimed.get(s)![index].unfit}"`);
      findings.gap(
        'model-count',
        at,
        'a line for the rows of this name together is not the sum of their numbers: ' +
          lines.join('; '),
        shown
      );
      return null;
    };
    const min = count('min', mins);
    const max = count('max', maxes);
    return {
      id,
      name,
      min,
      max,
      statlineId: null,
      keys: Array.from(new Set(Object.values(names).map(looseKey))),
      ...(shared.has(common) && { common }),
      names,
      mins,
    };
  });
  for (const sheet of sheets) {
    for (const model of sheet.models) {
      if (!used.has(model))
        findings.differ('model-extra', `models[${slugify(model.name)}]`, {
          [sheet.source]: `${model.name} ${model.min}-${model.max}`,
        });
    }
  }
  for (const sheet of sheets) {
    for (const line of sheet.unread ?? []) {
      findings.note(
        'composition-line-not-read',
        'models',
        `${SOURCE_NAMES[sheet.source]}: "${line}"`
      );
    }
  }
  return models;
}

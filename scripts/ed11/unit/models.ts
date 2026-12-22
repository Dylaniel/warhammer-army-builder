// Model types and their statlines: which model is which in each source, how many there may be,
// and the voted characteristics.

import { sorted } from '../text';
import type { Findings } from './findings';
import { NO_ROW } from './findings';
import { idMaker } from './ids';
import { looseKey, outputValue, slugify, wordingKey } from './notation';
import { STAT_KEYS } from './sheet';
import type { Sheet, SheetModel, SheetStatline, StatKey } from './sheet';
import { SOURCES, vote } from './vote';
import type { Source, Statements } from './vote';

export interface ModelType {
  id: string;
  name: string;
  min: number | null;
  max: number | null;
  statlineId: string | null;
  /** Lookup keys of every name a source has for this model. */
  keys: string[];
  /** The name each source uses. */
  names: Partial<Record<Source, string>>;
}

export type Statline = {
  id: string;
  name: string;
  invulnerableSave?: number | string | null;
  invulnerableSaveCondition?: string;
} & Record<StatKey, number | string | null>;

/**
 * The counterpart of each of `base` in `other`: by name, then by a name that only adds
 * "with ...", else the only one left over.
 */
function pair(base: SheetModel[], other: SheetModel[]): (SheetModel | undefined)[] {
  const left = [...other];
  const take = (fits: (name: string) => boolean): SheetModel | undefined => {
    const at = left.findIndex((o) => fits(looseKey(o.name)));
    return at < 0 ? undefined : left.splice(at, 1)[0];
  };
  const exact = base.map((model) => take((name) => name === looseKey(model.name)));
  const found = exact.map(
    (match, i) => match ?? take((name) => name.startsWith(`${looseKey(base[i].name)} with `))
  );
  const open = found.filter((f) => f === undefined).length;
  return open === 1 && left.length === 1 ? found.map((f) => f ?? left[0]) : found;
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
  const paired = new Map(sheets.map((s) => [s.source, pair(lead.models, s.models)]));
  const nextId = idMaker();
  const used = new Set<string>();
  const models = lead.models.map((_, index): ModelType => {
    const names: ModelType['names'] = {};
    const mins: Statements = {};
    const maxes: Statements = {};
    const shown: Statements = {};
    for (const sheet of sheets) {
      const model = paired.get(sheet.source)![index];
      if (!model) {
        // A source with no list at all is as silent as one that lacks this model.
        shown[sheet.source] = NO_ROW;
        continue;
      }
      used.add(`${sheet.source}/${model.name}`);
      names[sheet.source] = model.name;
      mins[sheet.source] = String(model.min);
      maxes[sheet.source] = String(model.max);
      shown[sheet.source] = `${model.min}-${model.max}`;
    }
    const name = sheets.map((s) => names[s.source]).find((n) => n !== undefined)!;
    const id = nextId(slugify(name));
    const path = `models[${id}]`;
    if (Object.values(shown).includes(NO_ROW)) findings.differ('model-missing', path, shown);
    const count = (field: 'min' | 'max', statements: Statements): number | null => {
      const value = findings.settle('model-count', `${path}.${field}`, statements);
      return value === null ? null : Number(value);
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
      names,
    };
  });
  for (const sheet of sheets) {
    for (const model of sheet.models) {
      if (!used.has(`${sheet.source}/${model.name}`))
        findings.differ('model-extra', `models[${slugify(model.name)}]`, {
          [sheet.source]: `${model.name} ${model.min}-${model.max}`,
        });
    }
  }
  return models;
}

type Rows = Partial<Record<Source, SheetStatline>>;

/** The row a source has for a model: by name, else the one 40kdc names, else its only row. */
function rowFor(sheet: Sheet, model: ModelType, profileName: string | undefined) {
  const byName = sheet.statlines.find((row) => model.keys.includes(looseKey(row.name)));
  if (byName) return byName;
  if (sheet.source === 'kdc' && profileName !== undefined) {
    const named = sheet.statlines.find((row) => looseKey(row.name) === looseKey(profileName));
    if (named) return named;
  }
  return sheet.statlines.length === 1 ? sheet.statlines[0] : undefined;
}

const said = (row: SheetStatline): string =>
  row.invulnerable
    ? `${row.invulnerable.value}${row.invulnerable.condition ? ` (${row.invulnerable.condition})` : ''}`
    : 'none';

function invulnerable(rows: Rows, path: string, out: Statline, findings: Findings): void {
  const speakers = SOURCES.filter((source) => rows[source]);
  const conditions = speakers
    .map((source) => rows[source]!.invulnerable?.condition)
    .filter((c): c is string => Boolean(c));
  const statements: Statements = {};
  const shown: Statements = {};
  for (const source of speakers) {
    const row = rows[source]!;
    // A source with no value says nothing about a save that only holds under a condition.
    if (!row.invulnerable && conditions.length) shown[source] = 'silent';
    else {
      shown[source] = said(row);
      statements[source] = row.invulnerable?.value ?? 'none';
    }
  }
  if (Object.values(statements).every((v) => v === 'none') && Object.keys(statements).length > 1)
    return;
  if (conditions.length) out.invulnerableSaveCondition = conditions[0];
  const ruling = findings.ruling(path);
  const result = vote(statements);
  const value = ruling ?? result.value;
  if (new Set(Object.values(shown)).size > 1) {
    const differentCondition = new Set(conditions.map(wordingKey)).size > 1;
    findings.differ('invulnerable-save', path, shown, {
      odd: result.odd,
      result: value,
      ...(differentCondition && { detail: 'the condition wording differs' }),
    });
  }
  if (value === null) findings.gap('invulnerable-save', path, 'no two sources give it', shown);
  if (value !== 'none') out.invulnerableSave = outputValue(value);
}

function statline(
  id: string,
  name: string,
  rows: Rows,
  sheets: Sheet[],
  findings: Findings
): Statline {
  const path = `statlines[${id}]`;
  const have = SOURCES.filter((source) => rows[source]);
  const lacking = sheets.filter((s) => !rows[s.source]).map((s) => s.source);
  if (lacking.length) {
    findings.differ('statline-missing', path, {
      ...Object.fromEntries(have.map((s) => [s, rows[s]!.name])),
      ...Object.fromEntries(lacking.map((s) => [s, NO_ROW])),
    });
  }
  const out = { id, name } as Statline;
  if (have.length < 2) {
    findings.gap('statline-single-source', path, 'only one source has this statline', {
      [have[0]]: [
        ...STAT_KEYS.map((k) => `${k} ${rows[have[0]]!.stats[k] ?? '?'}`),
        `invulnerable ${said(rows[have[0]]!)}`,
      ].join(', '),
    });
    for (const key of STAT_KEYS) out[key] = null;
    out.invulnerableSave = null;
    return out;
  }
  for (const key of STAT_KEYS) {
    const statements: Statements = {};
    for (const source of have) {
      const value = rows[source]!.stats[key];
      if (value !== undefined) statements[source] = value;
    }
    out[key] = outputValue(findings.settle('stat', `${path}.${key}`, statements));
  }
  invulnerable(rows, `${path}.invulnerableSave`, out, findings);
  return out;
}

/** Sets each model's `statlineId`. `profileNames` is 40kdc's "uses that model's statline". */
export function buildStatlines(
  sheets: Sheet[],
  models: ModelType[],
  profileNames: ReadonlyMap<string, string>,
  findings: Findings
): Statline[] {
  const nextId = idMaker();
  const statlines: Statline[] = [];
  const byRows = new Map<string, string>();
  const used = new Set<SheetStatline>();
  const add = (name: string, rows: Rows): string => {
    const id = nextId(slugify(name));
    statlines.push(statline(id, name, rows, sheets, findings));
    return id;
  };
  for (const model of models) {
    const rows: Rows = {};
    const profile = profileNames.get(looseKey(model.names.kdc ?? model.name));
    for (const sheet of sheets) {
      const row = rowFor(sheet, model, profile);
      if (row) rows[sheet.source] = row;
    }
    Object.values(rows).forEach((row) => used.add(row));
    const signature = JSON.stringify(SOURCES.map((s) => rows[s]?.name ?? null));
    if (!Object.keys(rows).length) {
      findings.gap('no-statline', `models[${model.id}].statlineId`, 'no source has its statline');
      continue;
    }
    model.statlineId = byRows.get(signature) ?? add(model.name, rows);
    byRows.set(signature, model.statlineId);
  }
  // Rows no model uses are still recorded.
  const spare = sheets.flatMap((sheet) =>
    sheet.statlines.filter((row) => !used.has(row)).map((row) => ({ source: sheet.source, row }))
  );
  for (const key of sorted(new Set(spare.map((s) => looseKey(s.row.name))))) {
    const mine = spare.filter((s) => looseKey(s.row.name) === key);
    const rows: Rows = {};
    for (const { source, row } of mine) rows[source] = row;
    const id = add(mine[0].row.name, rows);
    findings.note('statline-without-model', `statlines[${id}]`, 'no model type uses this statline');
  }
  return statlines;
}

// Statlines: which row of each source a model uses, and the voted characteristics.

import { sorted } from '../text';
import { SOURCE_NAMES } from './compareWargear';
import type { Findings } from './findings';
import { NO_ROW } from './findings';
import { idMaker } from './ids';
import { namedOnly, saidSave, scoped, voteSave } from './invulnerable';
import type { Rows, SaveFields } from './invulnerable';
import type { ModelType } from './models';
import { looseKey, outputValue, slugify, withoutRemark } from './notation';
import { STAT_KEYS } from './sheet';
import type { Sheet, SheetStatline, StatKey } from './sheet';
import { SOURCES } from './vote';
import type { Statements } from './vote';

export type Statline = { id: string; name: string } & SaveFields &
  Record<StatKey, number | string | null>;

/** Every loose name a model type answers to. */
const namesOf = ({ keys, common }: ModelType): string[] =>
  common === undefined ? keys : [...keys, common];

/** The row a source has for a model: by name, else the one 40kdc names, else its only row. */
function rowFor(sheet: Sheet, model: ModelType, profileName: string | undefined) {
  const find = (keys: string[]) => sheet.statlines.find((row) => keys.includes(looseKey(row.name)));
  const byName =
    find(model.keys) ??
    find(Object.values(model.names).map((name) => looseKey(withoutRemark(name)))) ??
    (model.common === undefined ? undefined : find([model.common]));
  if (byName) return byName;
  if (sheet.source === 'kdc' && profileName !== undefined) {
    const named = find([looseKey(profileName)]);
    if (named) return named;
  }
  return sheet.statlines.length === 1 ? sheet.statlines[0] : undefined;
}

/** A row's characteristics and save, for the report. */
const inWords = (row: SheetStatline): string =>
  [
    ...STAT_KEYS.map((k) => `${k} ${row.stats[k] ?? '?'}`),
    `invulnerable ${saidSave(row)}`,
  ].join(', ');

/**
 * One row of each source from rows of one name. A source's first counts; `differing` says what
 * its others say, where they differ.
 */
function firstRows(mine: { source: Sheet['source']; row: SheetStatline }[]) {
  const rows: Rows = {};
  const differing: string[] = [];
  for (const source of SOURCES) {
    const [first, ...rest] = mine.filter((s) => s.source === source).map((s) => s.row);
    if (!first) continue;
    rows[source] = first;
    const others = new Set(rest.map(inWords));
    others.delete(inWords(first));
    if (others.size)
      differing.push(
        `${SOURCE_NAMES[source]} has lines of this name that differ; the first is used. ` +
          `The others: ${Array.from(others).join('; ')}`
      );
  }
  return { rows, differing };
}

/** Says once that the card's save names a model the unit does not have. */
function noteSaveModel(sheets: Sheet[], known: ReadonlySet<string>, findings: Findings): void {
  const card = sheets.find((s) => s.source === 'gdc')?.statlines[0]?.invulnerable;
  const names = card && namedOnly(card.condition);
  if (!names || names.every((name) => known.has(name))) return;
  findings.note(
    'save-model-unknown',
    'statlines',
    `game-datacards' save names a model the unit does not have, so it is not counted: ` +
      `"${card.condition}"`
  );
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
      [have[0]]: inWords(rows[have[0]]!),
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
  voteSave(rows, `${path}.invulnerableSave`, out, findings);
  return out;
}

/** Sets each model's `statlineId`. `profileNames` is 40kdc's "uses that model's statline". */
export function buildStatlines(
  sheets: Sheet[],
  models: ModelType[],
  profileNames: ReadonlyMap<string, string>,
  findings: Findings
): Statline[] {
  const known = new Set([
    ...models.flatMap(namesOf),
    ...sheets.flatMap((s) => s.statlines.map((row) => looseKey(row.name))),
  ]);
  noteSaveModel(sheets, known, findings);
  const picked = models.map((model) => {
    const rows: Rows = {};
    const profile = profileNames.get(model.id);
    for (const sheet of sheets) {
      const row = rowFor(sheet, model, profile);
      if (row) rows[sheet.source] = row;
    }
    // Models with the same rows in all three sources share a statline.
    const signature = JSON.stringify(SOURCES.map((s) => rows[s]?.name ?? null));
    return { model, rows, signature, none: !Object.keys(rows).length };
  });
  const nextId = idMaker();
  const statlines: Statline[] = [];
  const add = (name: string, rows: Rows, users: ModelType[]): string => {
    const id = nextId(slugify(name));
    const names = new Set([looseKey(name), ...users.flatMap(namesOf)]);
    const own = rows.gdc ? { ...rows, gdc: scoped(rows.gdc, names, known) } : rows;
    statlines.push(statline(id, name, own, sheets, findings));
    return id;
  };
  const bySignature = new Map<string, string>();
  const used = new Set<SheetStatline>();
  for (const { model, rows, signature, none } of picked) {
    Object.values(rows).forEach((row) => used.add(row));
    if (none) {
      findings.gap('no-statline', `models[${model.id}].statlineId`, 'no source has its statline');
      continue;
    }
    const users = picked.filter((p) => !p.none && p.signature === signature).map((p) => p.model);
    model.statlineId = bySignature.get(signature) ?? add(model.name, rows, users);
    bySignature.set(signature, model.statlineId);
  }
  // Rows no model uses are still recorded.
  const spare = sheets.flatMap((sheet) =>
    sheet.statlines.filter((row) => !used.has(row)).map((row) => ({ source: sheet.source, row }))
  );
  for (const key of sorted(new Set(spare.map((s) => looseKey(s.row.name))))) {
    const mine = spare.filter((s) => looseKey(s.row.name) === key);
    const { rows, differing } = firstRows(mine);
    const id = add(mine[0].row.name, rows, []);
    findings.note('statline-without-model', `statlines[${id}]`, 'no model type uses this statline');
    for (const detail of differing)
      findings.note('statline-rows-differ', `statlines[${id}]`, detail);
  }
  return statlines;
}

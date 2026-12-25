// The invulnerable save: what a card says, which statlines a save for named models is for, and
// the vote on it (FORMAT.md "Invulnerable save"). Pure.

import { isObject } from '../json';
import type { Findings } from './findings';
import { RULED } from './findings';
import { looseKey, outputValue, statValue, wordingKey } from './notation';
import type { SheetStatline } from './sheet';
import { SOURCES, vote } from './vote';
import type { Source, Statements } from './vote';

export type Rows = Partial<Record<Source, SheetStatline>>;

/** The one save of a game-datacards card. A condition with no value is kept: it still counts. */
export function cardSave(invul: unknown): Pick<SheetStatline, 'invulnerable'> {
  if (!isObject(invul)) return { invulnerable: null };
  const read = statValue(invul.value);
  const value = read === '-' ? null : read;
  const condition = (typeof invul.info === 'string' ? invul.info : '')
    .replace(/^\*+|\*+$/g, '')
    .trim();
  return { invulnerable: value === null && !condition ? null : { value, condition } };
}

/** The loose names a condition limits the save to ("A and B models only"); null when none. */
export function namedOnly(condition: string): string[] | null {
  const match = /^(.+?) models? only\.?$/i.exec(condition.trim());
  if (!match) return null;
  const names = match[1].split(/,(?: and )?| and /i).map((name) => name.trim());
  return names.filter(Boolean).map(looseKey);
}

/**
 * The game-datacards row of one statline: a save for named models only is kept for the statlines
 * those models use, and every other statline is said to have none. `users` are the loose names
 * of this statline and its models, `known` every model and statline name of the unit. A name the
 * unit does not have leaves the card silent for every statline.
 */
export function scoped(
  row: SheetStatline,
  users: ReadonlySet<string>,
  known: ReadonlySet<string>
): SheetStatline {
  const names = row.invulnerable && namedOnly(row.invulnerable.condition);
  if (!names) return row;
  if (!names.every((name) => known.has(name))) return { ...row, invulnerable: null, silent: true };
  if (names.some((name) => users.has(name))) return row;
  return { ...row, invulnerable: null, statesNone: true };
}

export const saidSave = ({ invulnerable, silent }: SheetStatline): string => {
  if (silent) return 'silent';
  if (!invulnerable) return 'none';
  const condition = invulnerable.condition ? ` (${invulnerable.condition})` : '';
  return `${invulnerable.value ?? 'not stated'}${condition}`;
};

export interface SaveFields {
  invulnerableSave?: number | string | null;
  invulnerableSaveCondition?: string;
}

export function voteSave(rows: Rows, path: string, out: SaveFields, findings: Findings): void {
  const speakers = SOURCES.filter((source) => rows[source]);
  const conditions = speakers
    .map((source) => rows[source]!.invulnerable?.condition)
    .filter((c): c is string => Boolean(c));
  const statements: Statements = {};
  const shown: Statements = {};
  for (const source of speakers) {
    const row = rows[source]!;
    const stated = row.invulnerable?.value ?? null;
    // A source with no value says nothing about a save that only holds under a condition.
    const unsaid = stated === null && conditions.length > 0 && !row.statesNone;
    if (row.silent || unsaid) shown[source] = 'silent';
    else {
      shown[source] = saidSave(row);
      statements[source] = stated ?? 'none';
    }
  }
  const said = Object.values(statements);
  // A ruling applies whatever the sources say: it can add a save none of them has.
  const ruling = findings.ruling(path);
  if (ruling === undefined && said.length > 1 && said.every((v) => v === 'none')) return;
  const result = vote(statements);
  const value = ruling ?? result.value;
  if (conditions.length && value !== 'none') out.invulnerableSaveCondition = conditions[0];
  // Only the counted values and two texts for one save are differences: a silent source and
  // 40kdc, which never has a condition, leave nothing to decide.
  const [gdc, waha] = [rows.gdc?.invulnerable, rows.wahapedia?.invulnerable];
  const reworded =
    gdc?.value != null &&
    waha?.value != null &&
    wordingKey(gdc.condition) !== wordingKey(waha.condition);
  const split = new Set(said).size > 1;
  if (split || reworded) {
    const differentCondition = reworded || new Set(conditions.map(wordingKey)).size > 1;
    const wording = 'the condition wording differs';
    // A ruling settles the value and not the wording: two wordings are still said.
    const settled =
      ruling === undefined
        ? { odd: result.odd, result: value, ...(differentCondition && { detail: wording }) }
        : { result: value, detail: differentCondition ? `${RULED}; ${wording}` : RULED };
    findings.differ('invulnerable-save', path, shown, settled);
  }
  if (value === null) {
    const why = split ? 'no two sources agree' : 'no two sources give it';
    findings.gap('invulnerable-save', path, why, shown);
  }
  if (value !== 'none') out.invulnerableSave = outputValue(value);
}

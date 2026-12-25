/**
 * Hand-made corrections of what BSData has wrong: weapon numbers and keywords, and a profile's
 * name (task 19.30, extended by 20.20). The rows live in the private data repo, not here: this
 * module names no value. It reads and checks the file's text,
 * applies the rows to a weapon profile's characteristics, and says which rows were never used.
 * Importing it does nothing, so tests can.
 */

import * as fs from 'fs';
import * as path from 'path';
import { attr, listOf, textOf } from './common';
import type { XmlNode } from './common';

/** The file's name, in the data repo's `10th/` and linked under `src/data/`. */
export const CORRECTIONS_FILE_NAME = 'stat-corrections.json';

const DICE = /^([1-9]\d*|([1-9]\d*)?[Dd][36](\+[1-9]\d*)?)$/;

/**
 * What a row may correct, by BSData's names (`name` is the profile's own), and the forms a
 * `value` may take for each: those BSData writes that the generated data can hold (`unit.schema.json`). Anything else
 * would be written as 0 or dropped (`toNumber`), so it is refused.
 */
const VALUE_FORMS = new Map<string, RegExp>([
  ['Range', /^([1-9]\d*"?|N\/A|Melee)$/], // N/A and Melee are written as "Melee"
  ['A', DICE],
  ['BS', /^([2-6]\+?|N\/A|n\/a)$/], // N/A: no roll to hit, the skill is left out
  ['WS', /^[2-6]\+?$/],
  ['S', /^(0|[1-9]\d*)$/], // the data holds only a whole number
  ['AP', /^(-|0|-[1-9]\d*)$/], // an ASCII minus; "-" is 0
  ['D', DICE],
  ['Keywords', /^(-|[^,\s][^\n]*)$/], // a comma-separated list; "-" is none
  ['name', /^\S.*$/],
  // A unit profile's statline.
  ['M', /^(-|\d+\+?"?)$/],
  ['T', /^\d+$/],
  ['SV', /^\d\+$/],
  ['W', /^\d+$/],
  ['LD', /^\d+\+$/],
  ['OC', /^(-|\d+)$/],
]);
const STATLINE = new Set(['M', 'T', 'SV', 'W', 'LD', 'OC']);

export const CORRECTABLE = Array.from(VALUE_FORMS.keys());

export interface Correction {
  /** BSData id of the weapon profile. */
  profileId: string;
  /** BSData id of the datasheet; without it the row holds for every datasheet using the profile. */
  datasheetId?: string;
  characteristic: string;
  /** What BSData has now: the run fails if it has anything else. */
  bsdata: string;
  /** The right value. */
  value: string;
  /** Where the right value comes from. */
  source: string;
}

const KEYS = ['profileId', 'datasheetId', 'characteristic', 'bsdata', 'value', 'source'];

const textValue = (value: unknown): string | undefined => {
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined;
};

/** The rows of the file's text. Throws, naming every fault, if anything about it is wrong. */
export const parseCorrections = (text: string): Correction[] => {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch (error) {
    throw new Error('not valid JSON: ' + (error instanceof Error ? error.message : String(error)));
  }
  if (!Array.isArray(parsed)) throw new Error('the top level must be an array of rows');

  const problems: string[] = [];
  const rows: Correction[] = [];
  parsed.forEach((raw: unknown, i: number) => {
    const where = 'row ' + String(i + 1) + ': ';
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
      problems.push(where + 'not an object');
      return;
    }
    const record = raw as Record<string, unknown>;
    const found = problems.length;
    // A misspelt "datasheetId" would otherwise widen the row to every datasheet.
    Object.keys(record)
      .filter((key) => KEYS.indexOf(key) === -1)
      .forEach((key) => problems.push(where + 'unknown key "' + key + '"'));
    const read = (key: string): string => {
      const value = textValue(record[key]);
      if (value === undefined) problems.push(where + '"' + key + '" is missing or empty');
      return value ?? '';
    };
    const row: Correction = {
      profileId: read('profileId'),
      characteristic: read('characteristic'),
      bsdata: read('bsdata'),
      value: read('value'),
      source: read('source'),
    };
    if (record.datasheetId !== undefined) row.datasheetId = read('datasheetId');
    const form = VALUE_FORMS.get(row.characteristic);
    if (row.characteristic !== '' && form === undefined) {
      problems.push(where + 'unknown characteristic "' + row.characteristic + '" (one of ' + CORRECTABLE.join(', ') + ')');
    }
    if (form !== undefined && row.value !== '' && !form.test(row.value)) {
      problems.push(where + '"value" "' + row.value + '" is not a form ' + row.characteristic + ' can take');
    }
    if (row.value !== '' && row.value === row.bsdata) problems.push(where + '"value" is the same as "bsdata"');
    const overlaps = rows.some(
      (other) =>
        other.profileId === row.profileId &&
        other.characteristic === row.characteristic &&
        (other.datasheetId === undefined || row.datasheetId === undefined || other.datasheetId === row.datasheetId)
    );
    if (overlaps) problems.push(where + 'corrects the same number as an earlier row');
    if (problems.length === found) rows.push(row);
  });
  if (problems.length > 0) throw new Error(problems.join('\n'));
  return rows;
};

/** The data repo's `10th/` this checkout's `factions-v3/` links to; undefined if it links nowhere else. */
const dataSourceOf = (outDir: string, root: string): string | undefined => {
  if (!fs.existsSync(outDir)) return undefined;
  const target = fs.realpathSync(outDir);
  const inside = path.relative(fs.realpathSync(root), target);
  return inside.startsWith('..') || path.isAbsolute(inside) ? path.dirname(target) : undefined;
};

/** Relinking without `--source` picks the main data folder, whatever this checkout was linked to. */
const relink = (source: string | undefined): string =>
  source === undefined
    ? '`npm run link:data` (with the same `--source` as before, if it was given one)'
    : '`npm run link:data -- --source "' + source + '"`';

/** Where a row is to be changed, for the messages about a row that is wrong. */
export const editHint = (outDir: string, root: string): string => {
  const source = dataSourceOf(outDir, root);
  const original = source === undefined ? "the data repo's 10th/" + CORRECTIONS_FILE_NAME : path.join(source, CORRECTIONS_FILE_NAME);
  return 'Edit ' + original + ', not the copy under src/data/: relinking discards the copy.';
};

/**
 * The rows of `file`, the data repo's file as linked into this checkout `root`. `outDir` is
 * `factions-v3/`, normally a junction into the data repo: the file beside its target is the
 * original, and a git checkout there replaces or removes that file without touching a hard link to
 * it, so the two are compared. Throws if `file` is missing, malformed or no longer the original.
 */
export const loadCorrections = (file: string, outDir: string, root: string): Correction[] => {
  const source = dataSourceOf(outDir, root);
  if (source !== undefined && !fs.existsSync(path.join(source, CORRECTIONS_FILE_NAME))) {
    throw new Error(
      source + ' has no ' + CORRECTIONS_FILE_NAME + '. Check out a data repo commit that has it, then run ' + relink(source) + '.'
    );
  }
  if (!fs.existsSync(file)) throw new Error(file + ' is missing. Run ' + relink(source) + '.');
  const text = fs.readFileSync(file, 'utf8');
  if (source !== undefined && fs.readFileSync(path.join(source, CORRECTIONS_FILE_NAME), 'utf8') !== text) {
    throw new Error(
      file + ' is not the same as the one in ' + source + '. Run ' + relink(source) + '. This discards the copy: make any edit in the data repo.'
    );
  }
  try {
    return parseCorrections(text);
  } catch (error) {
    throw new Error(
      file + ':\n' + (error instanceof Error ? error.message : String(error)) + '\n' + editHint(outDir, root)
    );
  }
};

/** The rows of one run, and what became of them. */
export interface CorrectionRun {
  rows: Correction[];
  /** Rows that changed a weapon that is kept. */
  used: Set<Correction>;
  /** One entry for each number changed: its datasheet, weapon and number, to the report's line. */
  applied: Map<string, string>;
  /** Rows that met a profile they cannot be applied to. */
  problems: Set<string>;
}

export const newCorrectionRun = (rows: Correction[]): CorrectionRun => ({
  rows,
  used: new Set(),
  applied: new Map(),
  problems: new Set(),
});

const describeRow = (row: Correction): string =>
  'profile ' +
  row.profileId +
  (row.datasheetId === undefined ? '' : ' on datasheet ' + row.datasheetId) +
  ', ' +
  row.characteristic;

/**
 * One profile's characteristics, corrected for one datasheet. The input is not changed. A row whose
 * characteristic the profile lacks, or has at another value than the row expects, is a problem and
 * changes nothing; so is a range on a `melee` profile, which is never read.
 */
export const correctCharacteristics = (
  rows: Correction[],
  profileId: string | undefined,
  datasheetId: string | undefined,
  characteristics: Map<string, string>,
  melee: boolean
): { characteristics: Map<string, string>; applied: Correction[]; problems: string[] } => {
  const result = new Map(characteristics);
  const applied: Correction[] = [];
  const problems: string[] = [];
  rows.forEach((row) => {
    if (row.profileId !== profileId) return;
    if (row.datasheetId !== undefined && row.datasheetId !== datasheetId) return;
    const now = characteristics.get(row.characteristic);
    if (melee && row.characteristic === 'Range') problems.push(describeRow(row) + ': a melee weapon has no range');
    else if (now === undefined) problems.push(describeRow(row) + ': the profile has no such characteristic');
    else if (now !== row.bsdata) problems.push(describeRow(row) + ': BSData does not have the value the row expects');
    else {
      result.set(row.characteristic, row.value);
      applied.push(row);
    }
  });
  return { characteristics: result, applied, problems };
};

/**
 * Applies the statline rows of one datasheet to the unit profiles themselves, since statlines are
 * read in many places. Returns the undo, to be called once the datasheet is built.
 */
export const correctStatlines = (
  run: CorrectionRun,
  datasheetId: string | undefined,
  byId: ReadonlyMap<string, { node: XmlNode }>
): (() => void) => {
  const undo: (() => void)[] = [];
  run.rows.forEach((row) => {
    if (!STATLINE.has(row.characteristic)) return;
    if (row.datasheetId !== undefined && row.datasheetId !== datasheetId) return;
    const profile = byId.get(row.profileId)?.node;
    if (profile === undefined) return;
    const found = listOf(profile, 'characteristics', 'characteristic').find(
      (node) => attr(node, 'name') === row.characteristic
    );
    if (found === undefined || textOf(found).trim() !== row.bsdata) {
      run.problems.add(describeRow(row) + ': BSData does not have the value the row expects');
      return;
    }
    const before = found['#text'];
    found['#text'] = row.value;
    undo.push(() => {
      found['#text'] = before;
    });
    run.used.add(row);
  });
  return () => undo.forEach((restore) => restore());
};

/** Why the run must write nothing: rows that could not be applied, and rows that matched nothing. */
export const correctionProblems = (run: CorrectionRun): string[] => {
  const unmatched = run.rows.filter(
    (row) => !run.used.has(row) && !Array.from(run.problems).some((p) => p.startsWith(describeRow(row) + ':'))
  );
  return Array.from(run.problems).concat(
    unmatched.map((row) => describeRow(row) + ': matches no weapon profile of a datasheet')
  );
};

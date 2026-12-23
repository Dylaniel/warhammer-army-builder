/**
 * Hand-made corrections of weapon numbers that BSData has wrong (task 19.30). The rows live in the
 * private data repo, not here: this module names no value. It reads and checks the file's text,
 * applies the rows to a weapon profile's characteristics, and says which rows were never used.
 * Importing it does nothing, so tests can.
 */

import * as fs from 'fs';
import * as path from 'path';

/** The file's name, in the data repo's `10th/` and linked under `src/data/`. */
export const CORRECTIONS_FILE_NAME = 'stat-corrections.json';

/** BSData's names of the weapon numbers a row may correct. */
export const CORRECTABLE = ['Range', 'A', 'BS', 'WS', 'S', 'AP', 'D'];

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
    if (row.characteristic !== '' && CORRECTABLE.indexOf(row.characteristic) === -1) {
      problems.push(where + 'unknown characteristic "' + row.characteristic + '" (one of ' + CORRECTABLE.join(', ') + ')');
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

/**
 * The rows of `file`, the data repo's file as linked into this checkout. `outDir` is `factions-v3/`,
 * normally a junction into the data repo: the file beside its target is the original, and a git
 * checkout there replaces that file without updating a hard link to it, so the two are compared.
 * Throws if `file` is missing, malformed or no longer the original.
 */
export const loadCorrections = (file: string, outDir: string): Correction[] => {
  if (!fs.existsSync(file)) {
    throw new Error(
      file + ' is missing. Run `npm run link:data` again (it comes from the data repo, 10th/' + CORRECTIONS_FILE_NAME + ').'
    );
  }
  const text = fs.readFileSync(file, 'utf8');
  if (fs.existsSync(outDir)) {
    const original = path.join(fs.realpathSync(outDir), '..', CORRECTIONS_FILE_NAME);
    if (fs.existsSync(original) && fs.readFileSync(original, 'utf8') !== text) {
      throw new Error(file + ' is not the same as ' + original + '. Run `npm run link:data` again.');
    }
  }
  try {
    return parseCorrections(text);
  } catch (error) {
    throw new Error(file + ':\n' + (error instanceof Error ? error.message : String(error)));
  }
};

/** The rows of one run, and what became of them. */
export interface CorrectionRun {
  rows: Correction[];
  /** Rows that changed a weapon that is kept. */
  used: Set<Correction>;
  /** "faction / unit: weapon - characteristic", one for each number changed. */
  applied: Set<string>;
  /** Rows that met a profile they cannot be applied to. */
  problems: Set<string>;
}

export const newCorrectionRun = (rows: Correction[]): CorrectionRun => ({
  rows,
  used: new Set(),
  applied: new Set(),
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
 * changes nothing.
 */
export const correctCharacteristics = (
  rows: Correction[],
  profileId: string | undefined,
  datasheetId: string | undefined,
  characteristics: Map<string, string>
): { characteristics: Map<string, string>; applied: Correction[]; problems: string[] } => {
  const result = new Map(characteristics);
  const applied: Correction[] = [];
  const problems: string[] = [];
  rows.forEach((row) => {
    if (row.profileId !== profileId) return;
    if (row.datasheetId !== undefined && row.datasheetId !== datasheetId) return;
    const now = characteristics.get(row.characteristic);
    if (now === undefined) problems.push(describeRow(row) + ': the profile has no such characteristic');
    else if (now !== row.bsdata) problems.push(describeRow(row) + ': BSData does not have the value the row expects');
    else {
      result.set(row.characteristic, row.value);
      applied.push(row);
    }
  });
  return { characteristics: result, applied, problems };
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

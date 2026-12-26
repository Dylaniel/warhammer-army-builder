/**
 * Hand-made corrections of what BSData has wrong: weapon numbers, keywords and names, statlines,
 * the names and texts of abilities (task 19.30, extended by 20.20), and a selection constraint's
 * number (task 21.00). The rows live in the
 * private data repo, not here: this module names no value. It reads and checks the file's text,
 * applies the rows, and says which rows were never used. Weapon rows are applied as a profile is
 * read (`correctCharacteristics`); statline, ability and constraint rows to the XML itself while a
 * datasheet is built (`correctProfiles`), since those are read in many places. Importing it does nothing,
 * so tests can.
 */

import * as fs from 'fs';
import * as path from 'path';
import type { Unit } from '../../src/types/army';
import { ABILITY_PROFILE, CHOICE_ABILITY_PROFILES } from './abilities';
import { attr, listOf, resolve, slug, textOf, toNumber } from './common';
import type { SourceIndex, XmlNode } from './common';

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
  // An ability profile's text; its line breaks are the list's.
  ['Description', /^\S[\s\S]*$/],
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
  /**
   * BSData id of the profile; in a row whose `bsdata` is `null`, of the entry that lacks the text; in
   * a constraint row (`constraintId` in the file), of the constraint.
   */
  profileId: string;
  /** A row that corrects a `selections` min or max constraint's number. */
  constraint?: true;
  /** BSData id of the datasheet; without it the row holds for every datasheet using the profile. */
  datasheetId?: string;
  characteristic: string;
  /** What BSData has now: the run fails if it has anything else. `null`: it has no such ability. */
  bsdata: string | null;
  /** The right value. */
  value: string;
  /** Where the right value comes from. */
  source: string;
  /** The name of the ability a `bsdata: null` row adds; in no other row. */
  ability?: string;
}

const KEYS = ['profileId', 'constraintId', 'datasheetId', 'characteristic', 'bsdata', 'value', 'source', 'ability'];
/** What a constraint row has in place of a characteristic: the constraint's `field`. */
const CONSTRAINT = 'selections';
/** A constraint row's keys that belong to a profile row. */
const PROFILE_KEYS = ['profileId', 'characteristic', 'ability'];
const WHOLE_NUMBER = /^\d+$/;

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
    const constraint = record.constraintId !== undefined;
    if (constraint) {
      PROFILE_KEYS.filter((key) => record[key] !== undefined).forEach((key) =>
        problems.push(where + '"' + key + '" does not belong in a row with "constraintId"')
      );
    }
    const row: Correction = {
      profileId: read(constraint ? 'constraintId' : 'profileId'),
      characteristic: constraint ? CONSTRAINT : read('characteristic'),
      bsdata: record.bsdata === null && !constraint ? null : read('bsdata'),
      value: read('value'),
      source: read('source'),
    };
    if (constraint) row.constraint = true;
    if (record.datasheetId !== undefined) row.datasheetId = read('datasheetId');
    if (row.bsdata === null) {
      row.ability = read('ability');
      if (row.characteristic !== '' && row.characteristic !== 'Description') {
        problems.push(where + 'a row with "bsdata": null adds a text: "characteristic" must be "Description"');
      }
    } else if (record.ability !== undefined) {
      problems.push(where + '"ability" belongs to a row with "bsdata": null only');
    }
    const form = constraint ? WHOLE_NUMBER : VALUE_FORMS.get(row.characteristic);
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
        other.ability === row.ability &&
        // One profile can give several texts: its own, and those its modifiers give.
        (row.characteristic !== 'Description' || other.bsdata === row.bsdata) &&
        (other.datasheetId === undefined || row.datasheetId === undefined || other.datasheetId === row.datasheetId)
    );
    if (overlaps) problems.push(where + 'corrects the same value as an earlier row');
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
  /** Rows that changed something that is kept. */
  used: Set<Correction>;
  /** One entry for each value changed: its datasheet and what it is of, to the report's line. */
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
  (row.constraint ? 'constraint ' : row.bsdata === null ? 'entry ' : 'profile ') +
  row.profileId +
  (row.datasheetId === undefined ? '' : ' on datasheet ' + row.datasheetId) +
  ', ' +
  row.characteristic +
  (row.ability === undefined ? '' : ' of ' + row.ability);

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

const isAbilityType = (type: string): boolean => type === ABILITY_PROFILE || CHOICE_ABILITY_PROFILES.includes(type);

/** An ability profile's text node: "Description", or the one characteristic of a choice type. */
const textNodeOf = (profile: XmlNode): XmlNode | undefined => {
  const all = listOf(profile, 'characteristics', 'characteristic');
  return all.find((node) => attr(node, 'name') === 'Description') ?? (all.length === 1 ? all[0] : undefined);
};

/**
 * The modifiers of a profile that set or add to its text, with `text` as they give it: BSData
 * writes some texts there, e.g. who a character may lead with a pick held.
 */
const textModifiers = (profile: XmlNode, text: string): XmlNode[] => {
  const field = attr(textNodeOf(profile) ?? {}, 'typeId');
  const within = (holder: XmlNode): XmlNode[] =>
    listOf(holder, 'modifiers', 'modifier').concat(listOf(holder, 'modifierGroups', 'modifierGroup').flatMap(within));
  return within(profile).filter(
    (modifier) =>
      (attr(modifier, 'field') === field || attr(modifier, 'field') === 'Description') &&
      (attr(modifier, 'value') ?? '').trim() === text
  );
};

/** Whether an entry already holds an ability of this name itself, linked and grouped ones included. */
const holdsAbility = (index: SourceIndex, holder: XmlNode, name: string, seen: Set<XmlNode> = new Set()): boolean => {
  if (seen.has(holder)) return false;
  seen.add(holder);
  const named = (profile: XmlNode): boolean =>
    isAbilityType(attr(profile, 'typeName') ?? '') && slug(attr(profile, 'name') ?? '') === slug(name);
  const linked = listOf(holder, 'infoLinks', 'infoLink')
    .map((link) => resolve(index, attr(link, 'targetId')))
    .filter((target): target is XmlNode => target !== undefined);
  return (
    listOf(holder, 'profiles', 'profile').concat(linked).some(named) ||
    listOf(holder, 'infoGroups', 'infoGroup')
      .concat(linked)
      .some((group) => holdsAbility(index, group, name, seen))
  );
};

/** Whether the unit shows what an ability row set; a constraint row's number only has to be read. */
const shows = (unit: Unit, row: Correction): boolean => {
  if (row.constraint) return true;
  const abilities = unit.abilities
    .concat(
      Object.values(unit.modelGroups ?? {}).flatMap((group) =>
        group.availableOptions.flatMap((option) => option.effect?.abilities ?? [])
      )
    )
    .filter((ability): ability is { name: string; description: string } => typeof ability !== 'string');
  return abilities.some((ability) =>
    row.characteristic === 'name'
      ? ability.name === row.value || ability.name.startsWith(row.value + ' ')
      : ability.description.includes(row.value) && (row.ability === undefined || ability.name === row.ability)
  );
};

/**
 * Puts `value` in the XML and says whether it was read while there: an ordinary unit can show the
 * same words from a profile of its own, which would otherwise count the row as used.
 */
const watched = (node: XmlNode, key: string, value: string): { read: () => boolean; restore: () => void } => {
  const had = key in node;
  const before = node[key];
  let read = false;
  Object.defineProperty(node, key, {
    configurable: true,
    enumerable: true,
    get: () => {
      read = true;
      return value;
    },
  });
  return {
    read: () => read,
    restore: () => {
      delete node[key];
      if (had) node[key] = before;
    },
  };
};

export interface ProfileCorrections {
  /** Marks the ability rows the built unit shows as used. */
  settle: (unit: Unit) => void;
  /** Takes every change out of the XML again. */
  restore: () => void;
}

/**
 * Applies the statline and ability rows of one datasheet to the XML itself. `restore` must be
 * called once the datasheet is built, and `settle` with the unit: an ability row counts as used
 * only if the unit shows its value. A `bsdata: null` row adds an ability profile to its entry,
 * and is a problem if the entry holds that ability after all.
 */
export const correctProfiles = (
  run: CorrectionRun,
  datasheetId: string | undefined,
  index: SourceIndex
): ProfileCorrections => {
  const undo: (() => void)[] = [];
  const changed: { row: Correction; read: () => boolean; of?: string }[] = [];
  /** Writes an ability or constraint row's value into these places; judged once the unit is built. */
  const write = (row: Correction, places: { node: XmlNode; key: string }[], of?: string): void => {
    const marks = places.map(({ node, key }) => watched(node, key, row.value));
    undo.push(() => marks.forEach((mark) => mark.restore()));
    changed.push({ row, read: () => marks.some((mark) => mark.read()), of });
  };
  const fail = (row: Correction, what: string): void => {
    run.problems.add(describeRow(row) + ': ' + what);
  };
  const another = 'BSData does not have the value the row expects';
  run.rows.forEach((row) => {
    if (row.datasheetId !== undefined && row.datasheetId !== datasheetId) return;
    const found = index.byId.get(row.profileId)?.node;
    if (found === undefined) return;

    if (row.constraint) {
      const bound = attr(found, 'type');
      if (attr(found, 'field') !== CONSTRAINT || (bound !== 'min' && bound !== 'max')) {
        fail(row, 'not a selections constraint');
      } else if (toNumber(attr(found, 'value')) !== Number(row.bsdata)) fail(row, another);
      else write(row, [{ node: found, key: '@_value' }], bound);
      return;
    }
    const type = attr(found, 'typeName') ?? '';

    if (row.bsdata === null) {
      const name = row.ability ?? '';
      if (holdsAbility(index, found, name)) {
        fail(row, 'BSData has this ability after all');
        return;
      }
      const before = found.profiles;
      const text: XmlNode = { '@_name': 'Description' };
      const added: XmlNode = {
        '@_id': row.profileId + '-added-' + slug(name),
        '@_name': name,
        '@_typeName': ABILITY_PROFILE,
        characteristics: { characteristic: [text] },
      };
      found.profiles = { profile: listOf(found, 'profiles', 'profile').concat([added]) };
      undo.push(() => {
        if (before === undefined) delete found.profiles;
        else found.profiles = before;
      });
      write(row, [{ node: text, key: '#text' }]);
      return;
    }

    if (STATLINE.has(row.characteristic)) {
      const stat = listOf(found, 'characteristics', 'characteristic').find(
        (node) => attr(node, 'name') === row.characteristic
      );
      if (stat === undefined || textOf(stat).trim() !== row.bsdata) {
        fail(row, another);
        return;
      }
      const before = stat['#text'];
      stat['#text'] = row.value;
      undo.push(() => {
        stat['#text'] = before;
      });
      run.used.add(row);
      return;
    }

    // A weapon's name is corrected as the profile is read (`correctCharacteristics`).
    if (!isAbilityType(type)) {
      if (row.characteristic === 'Description') fail(row, 'not an ability profile');
      return;
    }
    if (row.characteristic === 'name') {
      if ((attr(found, 'name') ?? '').trim() !== row.bsdata) fail(row, another);
      else write(row, [{ node: found, key: '@_name' }]);
      return;
    }
    if (row.characteristic !== 'Description') {
      fail(row, 'an ability has no such characteristic');
      return;
    }
    const text = textNodeOf(found);
    const bsdata = row.bsdata;
    const own = text !== undefined && textOf(text).trim() === bsdata ? [{ node: text, key: '#text' }] : [];
    const given = textModifiers(found, bsdata).map((node) => ({ node, key: '@_value' }));
    if (own.length + given.length === 0) {
      fail(row, another);
      return;
    }
    write(row, own.concat(given));
  });

  return {
    settle: (unit) => {
      changed
        .filter(({ row, read }) => read() && shows(unit, row))
        .forEach(({ row, of }) => {
          run.used.add(row);
          const what = row.constraint ? 'constraint ' + row.profileId : row.ability ?? row.value.split('\n')[0].slice(0, 40);
          run.applied.set(
            [unit.faction, unit.id, row.profileId, row.characteristic, row.ability].join('|'),
            unit.faction + ' / ' + unit.name + ': ' + what + ' - ' + (of ?? (row.ability === undefined ? row.characteristic : 'added'))
          );
        });
    },
    restore: () => undo.reverse().forEach((step) => step()),
  };
};

/** Why the run must write nothing: rows that could not be applied, and rows that matched nothing. */
export const correctionProblems = (run: CorrectionRun): string[] => {
  const unmatched = run.rows.filter(
    (row) => !run.used.has(row) && !Array.from(run.problems).some((p) => p.startsWith(describeRow(row) + ':'))
  );
  return Array.from(run.problems).concat(
    unmatched.map((row) => describeRow(row) + ': changes nothing kept of a datasheet')
  );
};

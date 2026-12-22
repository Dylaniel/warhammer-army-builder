// Pairs every official unit with its record in each other source.
//
// 40kdc carries the official ids, so it is matched by id alone. game-datacards and Wahapedia are
// matched by faction plus normalised name (their ids are their own, and 40kdc's game-datacards
// ids sometimes point at another faction's unit). A chapter unit looks among the chapter's own
// records first; only when the Space Marines page has no unit of that name may it take a shared
// record, so a chapter's version of a shared unit can never pair with the shared one. Anything
// with two candidates, either way round, is ambiguous: nothing is chosen.

import type { Alias } from './aliases';
import { FACTIONS, SPACE_MARINES, isChapter } from './factions';
import type { OfficialUnit } from './official';
import { compareText, normaliseName, sorted } from './text';
import { OTHER_SOURCES } from './types';
import type { OtherSource, SourceRecordRef } from './types';

export interface Match {
  status: 'matched' | 'ambiguous' | 'unmatched';
  /** The record when matched, the candidates when ambiguous. */
  refs: string[];
  /** Why, when not matched. */
  reason: string;
  /** Set when an alias supplied the name. */
  alias: boolean;
  /** Set when a record with the unit's id is left out: whose unit that record describes. */
  notUsed?: string;
}

export interface UnitMatch {
  unit: OfficialUnit;
  matches: Record<OtherSource, Match>;
}

export interface UnmatchedRecord {
  record: SourceRecordRef;
  reason: string;
}

export interface MatchResult {
  units: UnitMatch[];
  unmatchedRecords: Record<OtherSource, UnmatchedRecord[]>;
  aliasesUsed: Alias[];
  unusedAliases: Alias[];
  /** Oddities that do not stop a match. */
  notes: { source: OtherSource; message: string }[];
}

interface Candidates {
  records: SourceRecordRef[];
  alias: Alias | null;
}

/**
 * Of the units a record's official ids name, the one it describes: the unit of the chapter its
 * faction keywords name, or, when they name none, the one that is not a chapter's. null when that
 * does not single one out.
 */
export function describedUnit(record: SourceRecordRef, units: OfficialUnit[]): OfficialUnit | null {
  const chapters = record.chapters ?? [];
  const fit = units.filter((u) =>
    chapters.length ? chapters.includes(u.faction) : !isChapter(u.faction)
  );
  return fit.length === 1 ? fit[0] : null;
}

const UNDECIDED = 'it carries the ids of several units and its keywords do not say which it is';

/** Why `unit` does not use a record that carries its id; null when it does. */
function leftOut(
  record: SourceRecordRef,
  unit: OfficialUnit,
  official: OfficialUnit[]
): string | null {
  const units = official.filter((u) => record.officialIds.includes(u.id));
  if (units.length < 2) return null;
  const holder = describedUnit(record, units);
  if (holder === null) return `${record.ref}: ${UNDECIDED}`;
  if (holder.id === unit.id) return null;
  return `${record.ref} describes the ${holder.faction} unit "${holder.name}"`;
}

const push = <K, V>(map: Map<K, V[]>, key: K, value: V): void => {
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
};

const nameKeyOf = (faction: string, name: string): string => `${faction}/${normaliseName(name)}`;

const hasSource = (faction: string, source: OtherSource): boolean => {
  const entry = FACTIONS.find((f) => f.slug === faction);
  if (!entry || source === 'kdc') return true;
  return (source === 'gdc' ? entry.gdc : entry.wahapedia) !== null;
};

/** Record names elsewhere in the source, for the reason of an unmatched unit. */
function elsewhere(records: SourceRecordRef[] | undefined): string {
  if (!records) return '';
  return `; a record of this name is filed under ${sorted(records.map((r) => r.filedUnder)).join(', ')}`;
}

export function matchUnits(
  official: OfficialUnit[],
  records: Record<OtherSource, SourceRecordRef[]>,
  aliases: Alias[]
): MatchResult {
  const result: MatchResult = {
    units: [],
    unmatchedRecords: { kdc: [], gdc: [], wahapedia: [] },
    aliasesUsed: [],
    unusedAliases: [],
    notes: [],
  };
  const sharedNames = new Set(
    official.filter((u) => u.faction === SPACE_MARINES).map((u) => normaliseName(u.name))
  );
  const perSource = new Map<OtherSource, Match[]>();
  const usedAliases = new Set<Alias>();

  for (const source of OTHER_SOURCES) {
    const byName = new Map<string, SourceRecordRef[]>();
    const byPlainName = new Map<string, SourceRecordRef[]>();
    const byOfficialId = new Map<string, SourceRecordRef[]>();
    for (const record of records[source]) {
      push(byName, nameKeyOf(record.faction, record.name), record);
      push(byPlainName, normaliseName(record.name), record);
      for (const id of record.officialIds) push(byOfficialId, id, record);
    }

    const candidates = (unit: OfficialUnit): Candidates => {
      if (source === 'kdc') return { records: byOfficialId.get(unit.id) ?? [], alias: null };
      const alias =
        aliases.find(
          (a) =>
            a.source === source &&
            a.faction === unit.faction &&
            normaliseName(a.official) === normaliseName(unit.name)
        ) ?? null;
      const name = alias ? alias.sourceName : unit.name;
      let found = byName.get(nameKeyOf(unit.faction, name)) ?? [];
      if (!found.length && isChapter(unit.faction) && !sharedNames.has(normaliseName(unit.name))) {
        found = byName.get(nameKeyOf(SPACE_MARINES, name)) ?? [];
      }
      return { records: found, alias: found.length ? alias : null };
    };

    const all = official.map((unit) => {
      const found = candidates(unit);
      if (source !== 'kdc') return { unit, ...found, notUsed: [] as string[] };
      const notUsed = found.records.map((r) => leftOut(r, unit, official));
      return {
        unit,
        records: found.records.filter((_, i) => notUsed[i] === null),
        alias: found.alias,
        notUsed: notUsed.filter((why) => why !== null) as string[],
      };
    });
    const claims = new Map<string, OfficialUnit[]>();
    for (const entry of all)
      for (const record of entry.records) push(claims, record.ref, entry.unit);
    const taken = new Set<string>();

    const matches = all.map(({ unit, records: found, alias, notUsed }): Match => {
      for (const record of found) taken.add(record.ref);
      if (alias) usedAliases.add(alias);
      const refs = sorted(found.map((r) => r.ref));
      const state = (status: Match['status'], reason: string): Match => ({
        status,
        refs,
        reason,
        alias: alias !== null,
      });
      if (found.length > 1) return state('ambiguous', `${found.length} records could be this unit`);
      if (!found.length && notUsed.length)
        return { ...state('unmatched', notUsed.join('; ')), notUsed: notUsed.join('; ') };
      if (found.length === 1) {
        // By id, a record is left to one unit above; by name, rivals make it ambiguous.
        const rivals = (claims.get(refs[0]) ?? []).filter((other) => other.id !== unit.id);
        if (rivals.length && source !== 'kdc') {
          return state(
            'ambiguous',
            `the one record could also be ${rivals.length} other official unit(s) of this name`
          );
        }
        return state('matched', '');
      }
      const tag = unit.legends ? 'Legends unit; ' : '';
      if (!hasSource(unit.faction, source))
        return state('unmatched', 'the source does not have this faction');
      const namesakes = byPlainName.get(normaliseName(unit.name));
      if (source === 'kdc') {
        return state('unmatched', `${tag}no record carries its official id${elsewhere(namesakes)}`);
      }
      return state(
        'unmatched',
        `${tag}no record of this name in the faction${elsewhere(namesakes)}`
      );
    });
    perSource.set(source, matches);

    if (source === 'kdc') {
      for (const record of records.kdc) {
        const units = official.filter((u) => record.officialIds.includes(u.id));
        if (units.length > 1) {
          const named = units.map((u) => `${u.name} (${u.faction}, id ${u.id})`).join(' and ');
          const holder = describedUnit(record, units);
          const used = holder
            ? `is used for ${holder.name} (${holder.faction}) only`
            : 'is used for none of them';
          result.notes.push({
            source,
            message: `${record.ref} carries ${units.length} official ids (${named}) and ${used}`,
          });
        }
      }
    }

    const officialNames = new Set(official.map((u) => nameKeyOf(u.faction, u.name)));
    for (const record of records[source]) {
      if (taken.has(record.ref)) continue;
      let reason = 'no official unit has this name in the faction';
      if (record.faction === '') reason = 'its faction has no official page';
      else if (source === 'kdc') {
        reason = record.officialIds.length
          ? 'no official unit has an id it carries'
          : 'it carries no official id';
        if (officialNames.has(nameKeyOf(record.faction, record.name)))
          reason += '; an official unit has this name';
        const ids = official.filter((u) => record.officialIds.includes(u.id));
        if (ids.length > 1) reason = UNDECIDED;
      } else if (officialNames.has(nameKeyOf(record.faction, record.name))) {
        reason = 'the official unit of this name is paired with another record';
      }
      result.unmatchedRecords[source].push({ record, reason });
    }
    result.unmatchedRecords[source].sort((a, b) => compareText(a.record.ref, b.record.ref));
  }

  result.units = official.map((unit, index) => ({
    unit,
    matches: {
      kdc: perSource.get('kdc')![index],
      gdc: perSource.get('gdc')![index],
      wahapedia: perSource.get('wahapedia')![index],
    },
  }));
  result.aliasesUsed = aliases.filter((a) => usedAliases.has(a));
  result.unusedAliases = aliases.filter((a) => !usedAliases.has(a));
  return result;
}

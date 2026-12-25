// The units of each faction built, with their ids, and what the report lists for them.

import type { WargearName } from '../aliases';
import { FACTIONS, FACTION_SLUGS } from '../factions';
import type { GdcUnit } from '../gdc';
import type { KdcUnit } from '../kdc';
import type { MatchResult } from '../match';
import type { OfficialUnit } from '../official';
import { compareBy, compareText } from '../text';
import type { WahaUnit } from '../wahapedia';
import { buildUnit } from './build';
import type { UnitRecord } from './build';
import type { Finding } from './findings';
import { idMaker } from './ids';
import { unlistedItemIds } from './kdcWargear';
import { cleanName, slugify } from './notation';
import { uncovered } from './nulls';
import type { Ruling } from './rulings';
import { updateLines } from './updatePage';

export interface FactionInput {
  match: MatchResult;
  official: OfficialUnit[];
  kdc: KdcUnit[];
  gdc: GdcUnit[];
  waha: WahaUnit[];
  /** Plain text of each faction's official update page. */
  updates: Record<string, string>;
  rulings: Ruling[];
  wargearNames?: WargearName[];
}

export interface FactionFile {
  formatVersion: 1;
  faction: string;
  name: string;
  units: UnitRecord[];
}

export interface ReportItem extends Finding {
  faction: string;
  unit: string;
  unitName: string;
  updatePage?: { named: boolean; lines: string[] };
}

export interface Factions {
  files: FactionFile[];
  items: ReportItem[];
}

/** Stable slug ids, unique within each faction; a repeated name is numbered by official id. */
export function unitSlugs(official: OfficialUnit[]): Map<string, string> {
  const out = new Map<string, string>();
  const makers = new Map<string, (base: string) => string>();
  const ordered = [...official].sort(
    compareBy<OfficialUnit>(
      (u) => u.faction,
      (u) => slugify(u.name),
      (u) => u.id
    )
  );
  for (const unit of ordered) {
    const next = makers.get(unit.faction) ?? idMaker();
    makers.set(unit.faction, next);
    out.set(unit.id, next(slugify(unit.name)));
  }
  return out;
}

export function buildFactions(input: FactionInput, built: string[] = FACTION_SLUGS): Factions {
  const slugs = unitSlugs(input.official);
  const { wargearNames = [] } = input;
  const context = { official: input.official, slugs, rulings: input.rulings, wargearNames };
  const kdc = new Map(input.kdc.map((u) => [`${u.folder}/${u.id}`, u]));
  const gdc = new Map(input.gdc.map((u) => [`${u.file}:${u.id}`, u]));
  const waha = new Map(input.waha.map((u) => [u.id, u]));
  const out: Factions = { files: [], items: [] };
  const used = new Set<Ruling>();
  // Where each built unit is filed, by official id.
  const filed = new Map<string, Pick<ReportItem, 'faction' | 'unit' | 'unitName'>>();
  const usedNames = new Set<object>();

  for (const faction of built) {
    const matched = input.match.units.filter((u) => u.unit.faction === faction);
    const page = input.updates[faction];
    const names = matched.map((u) => cleanName(u.unit.name));
    const file: FactionFile = {
      formatVersion: 1,
      faction,
      name: FACTIONS.find((f) => f.slug === faction)!.name,
      units: [],
    };
    for (const { unit, matches } of matched) {
      const ref = (source: 'kdc' | 'gdc' | 'wahapedia'): string =>
        matches[source].status === 'matched' ? matches[source].refs[0] : '';
      const { record, findings } = buildUnit(
        {
          official: unit,
          id: slugs.get(unit.id)!,
          kdc: kdc.get(ref('kdc')) ?? null,
          gdc: gdc.get(ref('gdc')) ?? null,
          waha: waha.get(ref('wahapedia')) ?? null,
          kdcNotUsed: matches.kdc.notUsed,
        },
        context
      );
      const missing = uncovered(record, findings.list);
      if (missing.length)
        throw new Error(
          `${faction}/${record.id}: unknown values with no gap: ${missing.join(', ')}`
        );
      const { structured } = record.wargear;
      const unlisted = structured ? unlistedItemIds(structured) : [];
      if (unlisted.length)
        throw new Error(
          `${faction}/${record.id}: wargear.structured names item ids that are none of the ` +
            `unit's items: ${unlisted.join(', ')}`
        );
      file.units.push(record);
      filed.set(unit.id, { faction, unit: record.id, unitName: record.name });
      findings.namesUsed.forEach((name) => usedNames.add(name));
      for (const ruling of input.rulings) {
        if (ruling.unit === unit.id && findings.ruled.has(ruling.field)) used.add(ruling);
      }
      const lines = page === undefined ? [] : updateLines(page, cleanName(unit.name), names);
      for (const finding of findings.list) {
        out.items.push({
          faction,
          unit: record.id,
          unitName: record.name,
          ...finding,
          ...(finding.category === 'disagreement' && {
            updatePage: { named: lines.length > 0, lines },
          }),
        });
      }
    }
    // A page captured with no text says as little as none.
    if (!page?.trim()) {
      out.items.push(factionNote(faction, 'no-update-page', 'no official update page was read'));
    }
    file.units.sort((a, b) => compareText(a.id, b.id));
    out.files.push(file);
  }
  for (const ruling of input.rulings) {
    if (used.has(ruling)) continue;
    const { unit, field, value } = ruling;
    const detail = `no built unit used the ruling ${unit} ${field} = "${value}"`;
    out.items.push({
      ...factionNote('', 'ruling-unused', detail),
      ...filed.get(unit),
      path: field,
    });
  }
  for (const entry of wargearNames) {
    if (!usedNames.has(entry)) {
      const detail = `no built unit used the wargear name ${entry.unit} "${entry.printed}"`;
      out.items.push(factionNote('', 'wargear-name-unused', detail));
    }
  }
  // A stable sort: items of one unit keep the order they were found in.
  out.items.sort(
    compareBy<ReportItem>(
      (i) => i.faction,
      (i) => i.unit
    )
  );
  return out;
}

const factionNote = (faction: string, kind: string, detail: string): ReportItem => ({
  faction,
  unit: '',
  unitName: '',
  category: 'note',
  kind,
  path: '',
  detail,
});

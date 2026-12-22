// The whole run: find the data repo, read the sources, match, build the faction files and write
// them with both reports.

import fs from 'node:fs';
import path from 'node:path';
import { resolveDataSource } from '../link-data.mjs';
import { gdcFaction, kdcFaction, wahapediaFaction } from './factions';
import { readGdc } from './gdc';
import type { GdcUnit } from './gdc';
import { readKdc } from './kdc';
import type { KdcUnit } from './kdc';
import { loadSources } from './load';
import type { Sources } from './load';
import { matchUnits } from './match';
import { collectOfficial } from './official';
import { writeOutputs } from './output';
import { reportJson, reportMarkdown, summaries } from './report';
import type { ReportInput } from './report';
import { buildFactions } from './unit/faction';
import { gapJson, gapMarkdown } from './unit/gapReport';
import type { SourceRecordRef } from './types';
import { readWahapedia } from './wahapedia';
import type { WahaUnit } from './wahapedia';

export function kdcRef(unit: KdcUnit): SourceRecordRef {
  return {
    source: 'kdc',
    ref: `${unit.folder}/${unit.id}`,
    name: unit.name,
    faction: kdcFaction(unit.folder, unit.factionKeywords),
    filedUnder: unit.folder,
    officialIds: unit.officialIds,
  };
}

export function gdcRef(unit: GdcUnit): SourceRecordRef {
  return {
    source: 'gdc',
    ref: `${unit.file}:${unit.id}`,
    name: unit.name,
    faction: gdcFaction(unit.file),
    filedUnder: unit.file,
    officialIds: [],
  };
}

export function wahaRef(unit: WahaUnit): SourceRecordRef {
  const keywords = unit.keywords.filter((k) => k.faction).map((k) => k.keyword);
  const faction = wahapediaFaction(unit.factionId, keywords);
  return {
    source: 'wahapedia',
    ref: unit.id,
    name: unit.name,
    faction,
    filedUnder: unit.factionId === 'SM' ? `SM (${faction})` : unit.factionId,
    officialIds: [],
  };
}

export function readSources(sources: Sources) {
  const official = collectOfficial(sources.pages);
  const kdc = readKdc(sources.kdcFolders, sources.kdcAbilities);
  const gdc = readGdc(sources.gdcFiles);
  const waha = readWahapedia(sources.wahaTables);
  const match = matchUnits(
    official.units,
    { kdc: kdc.units.map(kdcRef), gdc: gdc.units.map(gdcRef), wahapedia: waha.units.map(wahaRef) },
    sources.aliases
  );
  return { official, kdc, gdc, waha, match };
}

export function buildReport(sources: Sources, read = readSources(sources)): ReportInput {
  const { official, kdc, gdc, waha, match } = read;
  return {
    match,
    official,
    problems: [
      ...sources.pages.flatMap((p) => p.problems),
      ...official.problems,
      ...kdc.problems,
      ...gdc.problems,
      ...waha.problems,
    ],
    excluded: { combatPatrol: kdc.combatPatrol, virtual: waha.virtual },
    unresolved: kdc.units
      .filter((u) => u.unresolved.length)
      .map((u) => ({ ref: `${u.folder}/${u.id}`, ids: u.unresolved })),
  };
}

/** `--data <dir>` names the data repo; otherwise it is found as `npm run link:data` finds it. */
export function findDataRoot(repoRoot: string, args: string[]): string {
  let explicit: string | undefined;
  for (let i = 0; i < args.length; i += 1) {
    if (args[i] !== '--data' || !args[i + 1])
      throw new Error('usage: npm run parse:11e -- [--data <data repo dir>]');
    explicit = args[i + 1];
    i += 1;
  }
  const root = explicit ? path.resolve(explicit) : path.dirname(resolveDataSource(repoRoot));
  if (!fs.existsSync(path.join(root, '11th', 'sources'))) {
    throw new Error(`${root} holds no 11th/sources/ folder`);
  }
  return root;
}

export function run(repoRoot: string, args: string[], log: (line: string) => void): void {
  const dataRoot = findDataRoot(repoRoot, args);
  const sources = loadSources(dataRoot);
  const read = readSources(sources);
  const report = buildReport(sources, read);
  const factions = buildFactions({
    match: read.match,
    official: read.official.units,
    kdc: read.kdc.units,
    gdc: read.gdc.units,
    waha: read.waha.units,
    updates: sources.updates,
    rulings: sources.rulings,
    wargearNames: sources.wargearNames,
  });
  writeOutputs(dataRoot, [
    { relative: 'reports/matching.json', content: reportJson(report) },
    { relative: 'reports/matching.md', content: reportMarkdown(report) },
    ...factions.files.map((file) => ({
      relative: `factions/${file.faction}.json`,
      content: `${JSON.stringify(file, null, 2)}\n`,
    })),
    { relative: 'reports/gaps-and-conflicts.json', content: gapJson(factions) },
    { relative: 'reports/gaps-and-conflicts.md', content: gapMarkdown(factions) },
  ]);
  log('faction: official | matched/ambiguous/unmatched in 40kdc, game-datacards, Wahapedia');
  for (const s of summaries(report.match)) {
    const cells = [s.sources.kdc, s.sources.gdc, s.sources.wahapedia];
    log(
      `${s.faction}: ${s.official} | ${cells.map((c) => `${c.matched}/${c.ambiguous}/${c.unmatched}`).join('  ')}`
    );
  }
  log(`${report.match.units.length} official units, ${report.problems.length} unexpected items`);
  log('wrote 11th/reports/matching.json and matching.md');
  for (const file of factions.files) log(`${file.faction}: ${file.units.length} units written`);
  log(`${factions.items.length} items in 11th/reports/gaps-and-conflicts.json`);
}

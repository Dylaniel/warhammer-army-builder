// Loading, report and write guard, over a small invented data repo in a temp folder.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { parseAliases } from './aliases';
import { FACTIONS, kdcFaction, wahapediaFaction } from './factions';
import { loadSources } from './load';
import { assertWritable, writeOutputs } from './output';
import { costBlock, pageHtml, unitCard } from './pageFixture';
import { findDataRoot, run } from './run';
import { WAHAPEDIA_TABLES } from './wahapedia';

const made: string[] = [];
afterEach(() => {
  for (const dir of made.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

const tempDir = (): string => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ed11-'));
  made.push(dir);
  return dir;
};

const put = (root: string, relative: string, content: string): void => {
  const file = path.join(root, ...relative.split('/'));
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
};

const HEADERS: Record<string, string> = {
  Datasheets: 'id|name|faction_id|source_id|virtual|',
};

/** Every file a run needs, with one unit in the Orks page and in each source. */
function dataRepo(): string {
  const root = tempDir();
  const card = unitCard(
    'o1',
    'Lamp Wardens',
    costBlock('YOUR UNIT COSTS', [['1 model', '10 pts']])
  );
  const sources = '11th/sources';
  for (const f of FACTIONS) {
    put(
      root,
      `${sources}/gw-40k-rules/html/legends-shown/${f.slug}.html`,
      pageHtml({ units: f.slug === 'orks' ? [card] : [] })
    );
    for (const name of [
      'units',
      'unit-compositions',
      'wargear-options',
      'wargear',
      'weapons',
      'leader-attachments',
    ]) {
      const units =
        f.kdc === 'orks' && name === 'units'
          ? [{ id: 'lamp', name: 'Lamp Wardens', external_refs: [{ namespace: 'mfm', id: 'o1' }] }]
          : [];
      put(root, `${sources}/40kdc-data/data/core/${f.kdc}/${name}.json`, JSON.stringify(units));
    }
    if (f.gdc) {
      const datasheets =
        f.slug === 'orks' ? [{ id: 'g1', name: { en: 'Lamp Wardens' }, faction_id: 'x' }] : [];
      put(root, `${sources}/game-datacards/11th/gdc/${f.gdc}.json`, JSON.stringify({ datasheets }));
    }
  }
  put(root, `${sources}/40kdc-data/data/enrichment/orks/abilities.json`, '[]');
  for (const table of WAHAPEDIA_TABLES) {
    let text = `\uFEFF${HEADERS[table] ?? 'id|name|type|datasheet_id|leader_id|faction_id|'}\r\n`;
    if (table === 'Datasheets') text += 'w1|Lamp Wardens|ORK|s|false|\r\n';
    if (table === 'Factions') text += 'ORK|Orks||||ORK|\r\n';
    if (table === 'Source') text += 's|Book|App||||\r\n';
    put(root, `${sources}/wahapedia/${table}.csv`, text);
  }
  return root;
}

const read = (root: string, name: string): string =>
  fs.readFileSync(path.join(root, '11th', 'reports', name), 'utf8');

describe('run', () => {
  it('writes the same report twice, with no paths or CR characters in it', () => {
    const root = dataRepo();
    const log: string[] = [];
    run('unused', ['--data', root], (line) => log.push(line));
    const first = [read(root, 'matching.json'), read(root, 'matching.md')];
    run('unused', ['--data', root], () => {});
    expect([read(root, 'matching.json'), read(root, 'matching.md')]).toEqual(first);
    for (const text of first) {
      expect(text).not.toContain('\r');
      expect(text).not.toContain(path.basename(root));
    }
    const report = JSON.parse(first[0]) as {
      units: { kdc: { refs: string[] }; gdc: { refs: string[] }; wahapedia: { refs: string[] } }[];
    };
    expect(report.units.map((u) => [u.kdc.refs, u.gdc.refs, u.wahapedia.refs])).toEqual([
      [['orks/lamp'], ['orks:g1'], ['w1']],
    ]);
    expect(log).toContain('1 official units, 0 unexpected items');
  });

  it('names the file that is missing or not valid JSON', () => {
    const root = dataRepo();
    const units = path.join(
      root,
      '11th',
      'sources',
      '40kdc-data',
      'data',
      'core',
      'orks',
      'units.json'
    );
    fs.writeFileSync(units, '[{');
    expect(() => loadSources(root)).toThrow(
      'sources/40kdc-data/data/core/orks/units.json: not valid JSON'
    );
    fs.rmSync(units);
    expect(() => loadSources(root)).toThrow(
      '11th/sources/40kdc-data/data/core/orks/units.json: cannot read it (file is missing)'
    );
  });

  it('puts game-datacards problems in the report', () => {
    const root = dataRepo();
    const orks = FACTIONS.find((f) => f.slug === 'orks')?.gdc;
    const sheet = { id: 'g1', name: 'Lamp Wardens', faction_id: 'x', points: [{ models: '1' }] };
    put(
      root,
      `11th/sources/game-datacards/11th/gdc/${orks}.json`,
      JSON.stringify({ datasheets: [sheet] })
    );
    run('unused', ['--data', root], () => {});
    expect(read(root, 'matching.md')).toContain(
      'g1 Lamp Wardens: points row 1 cost is missing or not a number'
    );
  });

  it('leaves both reports as they were when the second cannot be written', () => {
    const root = dataRepo();
    const reports = path.join(root, '11th', 'reports');
    put(root, '11th/reports/matching.json', 'old json');
    // A folder where the second report belongs: it cannot be read or replaced.
    fs.mkdirSync(path.join(reports, 'matching.md'));
    expect(() => run('unused', ['--data', root], () => {})).toThrow();
    expect(read(root, 'matching.json')).toBe('old json');
    expect(fs.readdirSync(reports).sort()).toEqual(['matching.json', 'matching.md']);
  });

  it('rejects an unknown argument and a folder that is not the data repo', () => {
    expect(() => findDataRoot('unused', ['--out', 'x'])).toThrow('usage:');
    expect(() => findDataRoot('unused', ['--data', tempDir()])).toThrow(
      'holds no 11th/sources/ folder'
    );
  });
});

describe('assertWritable', () => {
  it('allows only paths inside 11th/ and outside 11th/sources/', () => {
    const root = tempDir();
    fs.mkdirSync(path.join(root, '11th', 'sources'), { recursive: true });
    const at = (...parts: string[]): string => path.join(root, ...parts);
    expect(() => assertWritable(root, at('11th', 'reports', 'a.json'))).not.toThrow();
    for (const target of [
      at('10th', 'a.json'),
      at('a.json'),
      at('11th'),
      at('11th', 'sources'),
      at('11th', 'sources', 'a'),
      at('11th', 'reports', '..', 'sources', 'a'),
    ]) {
      expect(() => assertWritable(root, target), target).toThrow('refusing to write');
    }
  });

  it('follows a linked report folder to where it really is', () => {
    const root = tempDir();
    fs.mkdirSync(path.join(root, '11th', 'sources'), { recursive: true });
    const link = path.join(root, '11th', 'reports');
    put(root, '11th/sources/kept.txt', 'kept');
    fs.symlinkSync(path.join(root, '11th', 'sources'), link, 'junction');
    expect(() => assertWritable(root, path.join(link, 'a.json'))).toThrow('refusing to write');
    // unlink, not rmdir: rmdir refuses a symlink on Linux. Only the link goes.
    fs.unlinkSync(link);
    expect(fs.existsSync(link)).toBe(false);
    expect(fs.readdirSync(path.join(root, '11th', 'sources'))).toEqual(['kept.txt']);
  });
});

describe('writeOutputs', () => {
  it('puts back what it replaced when a later rename fails, leaving no temporary file', () => {
    const root = tempDir();
    fs.mkdirSync(path.join(root, '11th', 'sources'), { recursive: true });
    put(root, '11th/reports/matching.json', 'old json');
    put(root, '11th/reports/matching.md', 'old md');
    const failOnSecond = (from: string, to: string): void => {
      if (to.endsWith('.md')) throw new Error('EPERM');
      fs.renameSync(from, to);
    };
    const outputs = ['json', 'md', 'new'].map((ext) => ({
      relative: `reports/matching.${ext}`,
      content: `new ${ext}`,
    }));
    expect(() => writeOutputs(root, outputs, failOnSecond)).toThrow('EPERM');
    expect([read(root, 'matching.json'), read(root, 'matching.md')]).toEqual([
      'old json',
      'old md',
    ]);
    expect(fs.readdirSync(path.join(root, '11th', 'reports')).sort()).toEqual([
      'matching.json',
      'matching.md',
    ]);
  });
});

describe('factions and aliases', () => {
  it('lists the 30 official factions once each', () => {
    expect(new Set(FACTIONS.map((f) => f.slug)).size).toBe(30);
  });

  it('tells chapters apart by keyword where a source keeps them with Space Marines', () => {
    expect(kdcFaction('adeptus-astartes', ['Black Templars'])).toBe('black-templars');
    expect(kdcFaction('adeptus-astartes', ['Ultramarines'])).toBe('space-marines');
    expect(wahapediaFaction('SM', ['Space Wolves'])).toBe('space-wolves');
    expect(wahapediaFaction('UA', [])).toBe('');
  });

  it('requires a reason on every alias', () => {
    const alias = { faction: 'orks', source: 'gdc', official: 'A', sourceName: 'B' };
    expect(() => parseAliases(JSON.stringify({ aliases: [alias] }), 'aliases.json')).toThrow(
      'aliases.json: a record has no "reason"'
    );
    expect(() =>
      parseAliases(
        JSON.stringify({ aliases: [{ ...alias, source: 'kdc', reason: 'r' }] }),
        'aliases.json'
      )
    ).toThrow('unknown alias source');
  });
});

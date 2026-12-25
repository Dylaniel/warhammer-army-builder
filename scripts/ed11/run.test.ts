// Loading, report and write guard, over a small invented data repo in a temp folder.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { parseAliases, parseWargearNames } from './aliases';
import { FACTIONS, kdcFaction, wahapediaFaction } from './factions';
import { loadSources } from './load';
import { assertWritable, writeOutputs } from './output';
import { costBlock, pageHtml, unitCard } from './pageFixture';
import { findDataRoot, run } from './run';
import { WAHAPEDIA_COLUMNS, WAHAPEDIA_TABLES } from './wahapedia';
import type { WahaTable } from './wahapedia';

const made: string[] = [];
afterEach(() => {
  for (const dir of made.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
}, 30_000);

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

/** One invented row per Wahapedia table; columns not named here are empty. */
const ROWS: Record<WahaTable, Record<string, string>> = {
  Abilities: { id: 'a1', faction_id: 'ORK', name: 'Shine' },
  Datasheets: {
    id: 'w1',
    name: 'Lamp Wardens',
    faction_id: 'ORK',
    source_id: 's',
    virtual: 'false',
  },
  Datasheets_abilities: { datasheet_id: 'w1', ability_id: 'a1' },
  Datasheets_keywords: { datasheet_id: 'w1', keyword: 'Glow', is_faction_keyword: 'false' },
  Datasheets_leader: { leader_id: 'w1', attached_id: 'w1' },
  Datasheets_models: { datasheet_id: 'w1' },
  Datasheets_models_cost: { datasheet_id: 'w1', description: 'Heading' },
  Datasheets_options: { datasheet_id: 'w1' },
  Datasheets_unit_composition: { datasheet_id: 'w1' },
  Datasheets_wargear: { datasheet_id: 'w1' },
  Factions: { id: 'ORK', name: 'Orks' },
  Source: { id: 's', name: 'Book' },
};

const csv = (columns: readonly string[], row: Record<string, string>): string =>
  `\uFEFF${columns.join('|')}|\r\n${columns.map((c) => row[c] ?? '').join('|')}|\r\n`;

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
    const orks = f.slug === 'orks';
    // Every page, faction folder and datacard file must hold something.
    const filler = unitCard(
      `filler-${f.slug}`,
      `Filler ${f.slug}`,
      costBlock('YOUR UNIT COSTS', [['1 model', '10 pts']])
    );
    put(
      root,
      `${sources}/gw-40k-rules/html/legends-shown/${f.slug}.html`,
      pageHtml({ units: [orks ? card : filler] })
    );
    const unit =
      f.kdc === 'orks'
        ? { id: 'lamp', name: 'Lamp Wardens', external_refs: [{ namespace: 'mfm', id: 'o1' }] }
        : { id: 'filler', name: `Filler ${f.kdc}` };
    const files = {
      units: [unit],
      'unit-compositions': [{ unit_id: unit.id, models: [] }],
      'wargear-options': [],
      wargear: [],
      weapons: [{ id: 'filler-blade', name: 'Filler Blade', profiles: [] }],
      'leader-attachments': [],
    };
    for (const [name, rows] of Object.entries(files))
      put(root, `${sources}/40kdc-data/data/core/${f.kdc}/${name}.json`, JSON.stringify(rows));
    if (f.gdc) {
      const datasheet = orks
        ? { id: 'g1', name: { en: 'Lamp Wardens' }, faction_id: 'x' }
        : { id: `filler-${f.slug}`, name: { en: `Filler ${f.slug}` }, faction_id: 'x' };
      put(
        root,
        `${sources}/game-datacards/11th/gdc/${f.gdc}.json`,
        JSON.stringify({ datasheets: [datasheet] })
      );
    }
  }
  put(root, '11th/aliases.json', JSON.stringify({ aliases: [] }));
  put(root, '11th/rulings.json', JSON.stringify({ rulings: [] }));
  put(root, `${sources}/40kdc-data/data/enrichment/orks/abilities.json`, '[]');
  for (const table of WAHAPEDIA_TABLES) {
    put(root, `${sources}/wahapedia/${table}.csv`, csv(WAHAPEDIA_COLUMNS[table], ROWS[table]));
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
      units: {
        id: string;
        kdc: { refs: string[] };
        gdc: { refs: string[] };
        wahapedia: { refs: string[] };
      }[];
    };
    const lamp = report.units.filter((u) => u.id === 'o1');
    expect(lamp.map((u) => [u.kdc.refs, u.gdc.refs, u.wahapedia.refs])).toEqual([
      [['orks/lamp'], ['orks:g1'], ['w1']],
    ]);
    expect(log).toContain('30 official units, 0 unexpected items');
  }, 30_000);

  const core = 'sources/40kdc-data/data/core';
  const orksCards = `sources/game-datacards/11th/gdc/${FACTIONS.find((f) => f.slug === 'orks')!.gdc}.json`;

  it.each([
    [
      'sources/gw-40k-rules/html/legends-shown/orks.html',
      pageHtml({ units: [] }),
      'the page gives no unit',
    ],
    [`${core}/orks/units.json`, '[]', 'it has no unit'],
    [`${core}/orks/unit-compositions.json`, '[]', 'it has no composition'],
    [`${core}/orks/weapons.json`, '[]', 'it has no weapon'],
    [orksCards, '{"datasheets": []}', 'it has no datasheet'],
    [orksCards, '{}', 'it has no datasheet'],
  ])(
    'fails on an empty %s holding %j',
    (relative, content, problem) => {
      const root = dataRepo();
      put(root, `11th/${relative}`, content);
      expect(() => loadSources(root)).toThrow(`11th/${relative}: ${problem}`);
    },
    30_000
  );

  it.each(['aliases.json', 'rulings.json'])(
    'fails when %s is missing',
    (name) => {
      const root = dataRepo();
      fs.rmSync(path.join(root, '11th', name));
      expect(() => loadSources(root)).toThrow(`11th/${name}: cannot read it (file is missing)`);
    },
    30_000
  );

  it('lets the other 40kdc files be empty, and a folder no faction uses', () => {
    const root = dataRepo();
    for (const name of ['wargear-options', 'wargear', 'leader-attachments'])
      put(root, `11th/${core}/orks/${name}.json`, '[]');
    for (const name of ['units', 'unit-compositions', 'wargear-options', 'wargear', 'weapons'])
      put(root, `11th/${core}/moth-hunters/${name}.json`, '[]');
    put(root, `11th/${core}/moth-hunters/leader-attachments.json`, '[]');
    expect(() => loadSources(root)).not.toThrow();
  }, 30_000);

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
  }, 30_000);

  it('names the Wahapedia file and column that are wrong', () => {
    const root = dataRepo();
    const file = (table: string): string =>
      path.join(root, '11th', 'sources', 'wahapedia', `${table}.csv`);
    const columns = WAHAPEDIA_COLUMNS.Datasheets_models;
    const renamed = columns.map((c) => (c === 'inv_sv' ? 'invsv' : c));
    fs.writeFileSync(file('Datasheets_models'), csv(renamed, ROWS.Datasheets_models));
    expect(() => loadSources(root)).toThrow(
      'sources/wahapedia/Datasheets_models.csv: the column "inv_sv" is missing'
    );
    fs.writeFileSync(file('Datasheets_models'), csv(columns, ROWS.Datasheets_models));
    fs.writeFileSync(
      file('Datasheets_wargear'),
      `${WAHAPEDIA_COLUMNS.Datasheets_wargear.join('|')}|\r\n`
    );
    expect(() => loadSources(root)).toThrow(
      'sources/wahapedia/Datasheets_wargear.csv: the table has no rows'
    );
  }, 30_000);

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
  }, 30_000);

  it('leaves both reports as they were when the second cannot be written', () => {
    const root = dataRepo();
    const reports = path.join(root, '11th', 'reports');
    put(root, '11th/reports/matching.json', 'old json');
    // A folder where the second report belongs: it cannot be read or replaced.
    fs.mkdirSync(path.join(reports, 'matching.md'));
    expect(() => run('unused', ['--data', root], () => {})).toThrow();
    expect(read(root, 'matching.json')).toBe('old json');
    expect(fs.readdirSync(reports).sort()).toEqual(['matching.json', 'matching.md']);
  }, 30_000);

  it('writes the factions asked for into --out, leaving the data repo as it was', () => {
    const root = dataRepo();
    const out = tempDir();
    const before = fs.readdirSync(path.join(root, '11th')).sort();
    run(
      path.join(tempDir(), 'repo'),
      ['--data', root, '--factions', 'necrons', '--out', out],
      () => {}
    );
    expect(fs.readdirSync(path.join(out, 'factions'))).toEqual(['necrons.json']);
    expect(fs.readdirSync(path.join(out, 'reports')).sort()).toEqual([
      'gaps-and-conflicts.json',
      'gaps-and-conflicts.md',
      'matching.json',
      'matching.md',
    ]);
    expect(fs.readdirSync(path.join(root, '11th')).sort()).toEqual(before);
  }, 30_000);

  it('neither reads nor builds what belongs to a faction not asked for', () => {
    const root = dataRepo();
    const out = tempDir();
    // An update page that cannot be read: a run that asks for it fails.
    fs.mkdirSync(path.join(root, '11th/sources/gw-40k-rules/text/updates/orks.txt'), {
      recursive: true,
    });
    const args = ['--data', root, '--factions', 'necrons', '--out', out];
    run(path.join(tempDir(), 'repo'), args, () => {});
    const report = fs.readFileSync(path.join(out, 'reports', 'gaps-and-conflicts.json'), 'utf8');
    expect(Object.keys((JSON.parse(report) as { units: object }).units)).toEqual(['necrons']);
  }, 30_000);

  it('reads the update page of each faction being built, built by default or not', () => {
    const root = dataRepo();
    put(root, '11th/sources/gw-40k-rules/text/updates/necrons.txt', 'Invented line');
    expect(loadSources(root, ['necrons']).updates).toEqual({ necrons: 'Invented line' });
    expect(loadSources(root).updates).toEqual({ necrons: 'Invented line' });
    expect(loadSources(root, ['orks']).updates).toEqual({});
  }, 30_000);

  it('rejects a folder that is not the data repo', () => {
    expect(() => findDataRoot('unused', tempDir())).toThrow('holds no 11th/sources/ folder');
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

describe('the captured faction packs', () => {
  const repo = () => {
    const root = tempDir();
    fs.mkdirSync(path.join(root, '11th', 'sources'), { recursive: true });
    put(root, '11th/faction-packs/kept.txt', 'kept');
    return root;
  };
  const packs = (root: string): string => path.join(root, '11th', 'faction-packs');

  it('are never written into', () => {
    const root = repo();
    for (const target of [
      packs(root),
      path.join(packs(root), 'a'),
      path.join(root, '11th', 'reports', '..', 'faction-packs', 'a'),
    ])
      expect(() => assertWritable(root, target), target).toThrow('11th/faction-packs/');
    const outputs = [{ relative: 'faction-packs/kept.txt', content: 'new' }];
    expect(() => writeOutputs(root, outputs)).toThrow('refusing to write');
    expect(fs.readdirSync(packs(root))).toEqual(['kept.txt']);
    expect(fs.readFileSync(path.join(packs(root), 'kept.txt'), 'utf8')).toBe('kept');
  });

  it('are not reached through a link either', () => {
    const root = repo();
    const link = path.join(root, '11th', 'reports');
    fs.symlinkSync(packs(root), link, 'junction');
    expect(() => assertWritable(root, path.join(link, 'a.json'))).toThrow('refusing to write');
    fs.unlinkSync(link);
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

describe('parseWargearNames', () => {
  const entry = { unit: 'u', printed: 'Leaf Comb', name: 'Rake', reason: 'r' };
  const parse = (file: object) => parseWargearNames(JSON.stringify(file), 'aliases.json');

  it('reads the list, which may be left out', () => {
    expect(parse({ aliases: [], wargearNames: [entry] })).toEqual([entry]);
    expect(parse({ aliases: [] })).toEqual([]);
  });

  it('takes two names of one loose key as one', () => {
    const twice = [entry, { ...entry, printed: 'Leaf  Combs', name: 'Hoe' }];
    expect(() => parse({ wargearNames: twice })).toThrow('two wargear names');
  });

  it('refuses an entry with no reason and a repeated name', () => {
    expect(() => parse({ wargearNames: [{ ...entry, reason: undefined }] })).toThrow('reason');
    expect(() =>
      parse({ wargearNames: [entry, { ...entry, printed: 'leaf comb', name: 'Hoe' }] })
    ).toThrow('two wargear names');
  });
});

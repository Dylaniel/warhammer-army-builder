// Round-trip every unit in a repo's factions-v3 data through the army import/export code.
// Usage:  npx tsx import-roundtrip.ts --repo <repo> [--examples N] [--json]
// Run from anywhere: it imports <repo>/src/utils/armyIO.ts and unitUtils.ts, so it audits
// the target repo's own code and data. The target's `@/` alias is solved by re-running
// this file under the repo's tsx with `--tsconfig <repo>/tsconfig.json` (tsx reads
// `paths` from that file), so no alias config is needed in the skill folder.
// For each unit: createArmyUnit -> one-unit army -> serializeArmy -> parseAndValidateArmyJson,
// then the imported unit is compared with the exported one. Reports failures (import
// rejected or threw), warnings, and fields lost or changed, per normalised field path with
// unit counts. Exit 1 if any failure, else 0 (lost fields alone do not fail the run).
// Read-only: nothing is written anywhere.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL, fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const opt = (n: string): string | undefined => (args.indexOf(n) === -1 ? undefined : args[args.indexOf(n) + 1]);
const repoArg = opt('--repo');
if (!repoArg || !fs.existsSync(repoArg)) {
  console.error('Usage: npx tsx import-roundtrip.ts --repo <repo> [--examples N] [--json]');
  process.exit(2);
}
const repo = fs.realpathSync(repoArg);
const tsconfig = path.join(repo, 'tsconfig.json');

// Re-run under the repo's tsconfig so its `@/` alias resolves.
if (process.env.DATA_AUDIT_TSCONFIG !== tsconfig) {
  const findTsx = (): string | undefined => {
    const starts = [repo, path.dirname(fileURLToPath(import.meta.url))];
    for (const s of starts) {
      let dir = s;
      for (let i = 0; i < 8; i += 1) {
        const cli = path.join(dir, 'node_modules', 'tsx', 'dist', 'cli.mjs');
        if (fs.existsSync(cli)) return cli;
        dir = path.dirname(dir);
      }
    }
    return undefined;
  };
  const cli = findTsx();
  if (!cli) {
    console.error('tsx not found in the repo or above the skill folder');
    process.exit(2);
  }
  const r = spawnSync(
    process.execPath,
    [cli, '--tsconfig', tsconfig, fileURLToPath(import.meta.url), ...args],
    { stdio: 'inherit', env: { ...process.env, DATA_AUDIT_TSCONFIG: tsconfig } }
  );
  process.exit(r.status ?? 1);
}

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v);
const maxExamples = opt('--examples') === undefined ? 3 : Number(opt('--examples'));

const load = async (rel: string): Promise<Rec> =>
  (await import(pathToFileURL(path.join(repo, rel)).href)) as Rec;

const DICT_PARENTS = new Set(['modelGroups', 'composition', 'wargearNames']);

interface Tally { units: number; examples: string[] }
const bump = (m: Map<string, Tally>, key: string, example: string): void => {
  const t = m.get(key) ?? { units: 0, examples: [] };
  t.units += 1;
  if (t.examples.length < maxExamples) t.examples.push(example);
  m.set(key, t);
};

const compare = (a: unknown, b: unknown, p: string, parent: string, lost: Set<string>, changed: Set<string>): void => {
  if (Array.isArray(a)) {
    if (!Array.isArray(b)) { changed.add(p); return; }
    if (a.length !== b.length) changed.add(p + ' (length)');
    for (let i = 0; i < Math.min(a.length, b.length); i += 1) compare(a[i], b[i], p + '[]', parent, lost, changed);
    return;
  }
  if (isRec(a)) {
    if (!isRec(b)) { changed.add(p); return; }
    for (const k of Object.keys(a)) {
      if (a[k] === undefined) continue;
      const seg = DICT_PARENTS.has(parent) ? '*' : k;
      const next = p === '' ? seg : p + '.' + seg;
      if (!(k in b) || b[k] === undefined) lost.add(next);
      else compare(a[k], b[k], next, k, lost, changed);
    }
    return;
  }
  if (a !== b) changed.add(p);
};

const main = async (): Promise<void> => {
  const t0 = Date.now();
  const io = await load('src/utils/armyIO.ts');
  const uu = await load('src/utils/unitUtils.ts');
  let getParent: (n: string, edition: '10th') => string | undefined = () => undefined;
  try {
    const sf = await load('src/utils/subFactions.ts');
    if (typeof sf.getParentFaction === 'function') getParent = sf.getParentFaction as typeof getParent;
  } catch { /* older repos have no sub-factions */ }
  const serialize = io.serializeArmy as (a: unknown) => string;
  const parse = io.parseAndValidateArmyJson as (s: string) => { ok: boolean; army?: Rec; warning?: string; error?: string };
  const create = uu.createArmyUnit as (u: unknown) => Rec;

  const dir = path.join(repo, 'src/data/factions-v3');
  const failures: string[] = [];
  const warnings = new Map<string, Tally>();
  const lostMap = new Map<string, Tally>();
  const changedMap = new Map<string, Tally>();
  let total = 0;
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.json')).sort()) {
    const units = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8').replace(/^\uFEFF/, '')) as Rec[];
    for (const unit of units) {
      total += 1;
      const label = `${f} | ${String(unit.id)}`;
      try {
        const au = create(unit);
        const parent = getParent(String(unit.faction), '10th');
        const cat = unit.role === 'HQ' ? 'characters' : unit.role === 'TROOPS' ? 'battleline'
          : unit.role === 'DEDICATED_TRANSPORT' ? 'dedicatedTransports' : 'otherDatasheets';
        const army: Rec = {
          armyName: 'audit', edition: '10th', faction: parent ?? unit.faction, detachment: 'Audit', points: au.totalPoints ?? 0,
          characters: [], battleline: [], dedicatedTransports: [], otherDatasheets: [], alliedUnits: [],
        };
        if (parent) army.subFaction = unit.faction;
        (army[cat] as Rec[]).push(au);
        const res = parse(serialize(army));
        if (!res.ok || !res.army) { failures.push(`${label}: ${res.error ?? 'not ok'}`); continue; }
        if (res.warning) bump(warnings, res.warning, label);
        const back = ['characters', 'battleline', 'dedicatedTransports', 'otherDatasheets', 'alliedUnits']
          .flatMap((c) => (res.army?.[c] as Rec[] | undefined) ?? []);
        if (back.length !== 1) { failures.push(`${label}: imported army has ${back.length} units`); continue; }
        const lost = new Set<string>(), changed = new Set<string>();
        compare(au, back[0], '', '', lost, changed);
        lost.forEach((k) => bump(lostMap, k, label));
        changed.forEach((k) => bump(changedMap, k, label));
      } catch (e) {
        failures.push(`${label}: threw ${(e as Error).message}`);
      }
    }
  }
  const dump = (m: Map<string, Tally>): Rec[] =>
    [...m.entries()].sort((x, y) => y[1].units - x[1].units).map(([k, v]) => ({ field: k, units: v.units, examples: v.examples }));
  const report = {
    repo, units: total, failures: failures.length, failureExamples: failures.slice(0, maxExamples),
    warnings: dump(warnings), lostFields: dump(lostMap), changedFields: dump(changedMap),
    seconds: (Date.now() - t0) / 1000,
  };
  if (args.includes('--json')) console.log(JSON.stringify(report, null, 2));
  else {
    console.log(`import-roundtrip: ${repo}\nunits round-tripped: ${total}, failures: ${failures.length}`);
    failures.slice(0, maxExamples).forEach((x) => console.log('  FAIL ' + x));
    const show = (title: string, rows: Rec[]): void => {
      console.log(`${title}: ${rows.length} distinct`);
      rows.forEach((r) => console.log(`  ${String(r.field)}: ${String(r.units)} units  e.g. ${(r.examples as string[]).join('; ')}`));
    };
    show('warnings', report.warnings);
    show('fields lost (present before import, absent after)', report.lostFields);
    show('fields changed (value differs after import)', report.changedFields);
    console.log(`${report.seconds.toFixed(1)}s`);
  }
  process.exit(failures.length > 0 ? 1 : 0);
};
void main();

#!/usr/bin/env node
// Per-unit diff of a factions-v3 directory against a git ref.
// Usage: node diff-units.mjs --base <git ref> --repo <repo> --head <factions-v3 dir>
//          [--outside <field,...>] [--json] [--examples N]
// Units are keyed by faction file + unit id. Base files are read with
// `git -C <repo> show <ref>:src/data/factions-v3/<file>`; nothing is written.
// With --outside: exit 1 if anything changed outside the listed top-level fields
// (an added or removed unit counts as a change). Without it: exit 0.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const args = process.argv.slice(2);
const opt = (n) => (args.indexOf(n) === -1 ? undefined : args[args.indexOf(n) + 1]);
const base = opt('--base');
const repo = opt('--repo');
const headDir = opt('--head');
const outside = opt('--outside') === undefined ? null : opt('--outside').split(',').map((s) => s.trim()).filter(Boolean);
const asJson = args.includes('--json');
const maxExamples = opt('--examples') === undefined ? 5 : Number(opt('--examples'));
if (!base || !repo || !headDir) {
  console.error('Usage: node diff-units.mjs --base <git ref> --repo <repo> --head <factions-v3 dir> [--outside <field,...>] [--json] [--examples N]');
  process.exit(2);
}
const REL = 'src/data/factions-v3';
const git = (...a) => execFileSync('git', ['-C', repo, ...a], { encoding: 'utf8', maxBuffer: 1 << 29 });
const strip = (s) => s.replace(/^\uFEFF/, '');

const baseFiles = git('ls-tree', '--name-only', base, REL + '/').split('\n').filter((f) => f.endsWith('.json')).map((f) => path.posix.basename(f));
const headFiles = fs.readdirSync(headDir).filter((f) => f.endsWith('.json'));
const canon = (v) =>
  JSON.stringify(v, (_k, x) =>
    x && typeof x === 'object' && !Array.isArray(x)
      ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, x[k]]))
      : x
  );
const keyed = (units) => {
  const m = new Map();
  const seen = new Map();
  for (const u of units) {
    const n = (seen.get(u.id) ?? 0) + 1;
    seen.set(u.id, n);
    m.set(n === 1 ? u.id : `${u.id}#${n}`, u);
  }
  return m;
};

const added = [], removed = [], changedByField = {}, outsideChanges = [];
let baseUnits = 0, headUnits = 0, changedUnits = 0;
const allFiles = [...new Set([...baseFiles, ...headFiles])].sort();
for (const f of allFiles) {
  const b = baseFiles.includes(f) ? keyed(JSON.parse(strip(git('show', `${base}:${REL}/${f}`)))) : new Map();
  const h = headFiles.includes(f) ? keyed(JSON.parse(strip(fs.readFileSync(path.join(headDir, f), 'utf8')))) : new Map();
  baseUnits += b.size;
  headUnits += h.size;
  for (const [id] of h) if (!b.has(id)) added.push({ file: f, unit: id });
  for (const [id] of b) if (!h.has(id)) removed.push({ file: f, unit: id });
  for (const [id, hu] of h) {
    const bu = b.get(id);
    if (!bu) continue;
    const fields = [];
    for (const k of new Set([...Object.keys(bu), ...Object.keys(hu)])) {
      if (canon(bu[k]) !== canon(hu[k])) fields.push(k);
    }
    if (fields.length === 0) continue;
    changedUnits += 1;
    for (const k of fields) {
      (changedByField[k] ??= { units: 0, examples: [] }).units += 1;
      if (changedByField[k].examples.length < maxExamples) changedByField[k].examples.push({ file: f, unit: id });
      if (outside && !outside.includes(k)) outsideChanges.push({ file: f, unit: id, field: k });
    }
  }
}
if (outside) {
  for (const a of added) outsideChanges.push({ ...a, field: '(unit added)' });
  for (const r of removed) outsideChanges.push({ ...r, field: '(unit removed)' });
}
const report = {
  base, repo, head: path.resolve(headDir), unitsBase: baseUnits, unitsHead: headUnits,
  added: added.length, removed: removed.length, changedUnits, changedByField,
  addedExamples: added.slice(0, maxExamples), removedExamples: removed.slice(0, maxExamples),
  outsideAllowed: outside, outsideChanges,
};
if (asJson) console.log(JSON.stringify(report, null, 2));
else {
  console.log(`diff-units: base ${base} (${baseUnits} units) vs head ${path.resolve(headDir)} (${headUnits} units)`);
  console.log(`added ${added.length}, removed ${removed.length}, changed ${changedUnits}`);
  for (const a of report.addedExamples) console.log(`  + ${a.file} | ${a.unit}`);
  for (const r of report.removedExamples) console.log(`  - ${r.file} | ${r.unit}`);
  for (const [k, v] of Object.entries(changedByField).sort((a, b) => b[1].units - a[1].units)) {
    console.log(`changed field ${k}: ${v.units} units`);
    for (const e of v.examples) console.log(`    ${e.file} | ${e.unit}`);
  }
  if (outside) {
    console.log(`outside [${outside.join(',')}]: ${outsideChanges.length} change(s)`);
    for (const c of outsideChanges) console.log(`  ! ${c.file} | ${c.unit} | ${c.field}`);
  }
}
process.exit(outside && outsideChanges.length > 0 ? 1 : 0);

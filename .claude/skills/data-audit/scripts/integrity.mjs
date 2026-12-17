#!/usr/bin/env node
// Structural checks over every faction file in a factions-v3 directory.
// Usage: node integrity.mjs --data <factions-v3 dir> [--json] [--examples N]
// Exit 1 if any check count is non-zero, 0 otherwise, 2 on usage error.
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const opt = (name) => {
  const i = args.indexOf(name);
  return i === -1 ? undefined : args[i + 1];
};
const dataDir = opt('--data');
const asJson = args.includes('--json');
const maxExamples = opt('--examples') === undefined ? 3 : Number(opt('--examples'));
if (!dataDir || !fs.existsSync(dataDir) || !Number.isInteger(maxExamples) || maxExamples < 0) {
  console.error('Usage: node integrity.mjs --data <factions-v3 dir> [--json] [--examples N]');
  process.exit(2);
}

const BASE = ['dupUnitIds', 'tierCountNotNonNegInt', 'tierNoModels', 'tierPriceBad', 'tierUnknownGroup', 'groupMinAboveMax'];
const WARGEAR = [
  'unnamedOptions', 'groupIdUnresolved', 'defaultOutsideGroup', 'equippedNoName', 'replacesNotEquipped',
  'replacesNoDefault', 'groupMinAboveOptionCaps', 'dupOptionIds', 'dupGroupIds', 'exclusiveDangling',
  'exclusiveAsymmetric', 'exclusiveCrossGroup', 'optionMaxAboveGroupMax', 'defaultsAboveGroupMax',
  'wargearGroupMinAboveMax', 'groupNoOptions', 'dupEquipped', 'unitMaxNotPositiveInt',
];
const checks = {};
[...BASE, ...WARGEAR].forEach((n) => (checks[n] = { count: 0, skipped: false, examples: [] }));
const hit = (name, file, unit, group, id) => {
  const c = checks[name];
  c.count += 1;
  if (c.examples.length < maxExamples) c.examples.push({ file, unit: unit.id, modelGroup: group, id });
};

const files = fs.readdirSync(dataDir).filter((f) => f.endsWith('.json')).sort();
const factions = files.map((f) => ({
  file: f,
  units: JSON.parse(fs.readFileSync(path.join(dataDir, f), 'utf8').replace(/^\uFEFF/, '')),
}));

// Wargear fields exist only in newer data; detect them over everything.
let hasGroups = false, hasNames = false, hasUnitMax = false;
for (const { units } of factions)
  for (const u of units)
    for (const g of Object.values(u.modelGroups ?? {})) {
      if (g.wargearGroups || (g.availableOptions ?? []).some((o) => o.groupId !== undefined)) hasGroups = true;
      if (g.wargearNames) hasNames = true;
      if ((g.availableOptions ?? []).some((o) => o.unitMax !== undefined)) hasUnitMax = true;
    }
const active = (n) =>
  n === 'unitMaxNotPositiveInt' ? hasUnitMax : n === 'equippedNoName' || n === 'dupEquipped' ? hasNames || hasGroups : hasGroups;
WARGEAR.forEach((n) => (checks[n].skipped = !active(n)));

let totalUnits = 0;
for (const { file, units } of factions) {
  const seen = new Set();
  for (const u of units) {
    totalUnits += 1;
    if (seen.has(u.id)) hit('dupUnitIds', file, u, null, u.id);
    seen.add(u.id);
    const groups = u.modelGroups ?? {};
    for (const [gid, g] of Object.entries(groups)) {
      if (!(Number.isFinite(g.minQuantity) && Number.isFinite(g.maxQuantity) && g.minQuantity <= g.maxQuantity))
        hit('groupMinAboveMax', file, u, gid, `${g.minQuantity}>${g.maxQuantity}`);
    }
    (u.pointTiers ?? []).forEach((t, i) => {
      const comp = t.composition ?? {};
      let total = 0;
      for (const [k, n] of Object.entries(comp)) {
        if (!(k in groups)) hit('tierUnknownGroup', file, u, k, `tier ${i}`);
        if (!Number.isInteger(n) || n < 0) hit('tierCountNotNonNegInt', file, u, k, `tier ${i}: ${n}`);
        else total += n;
      }
      if (total <= 0) hit('tierNoModels', file, u, null, `tier ${i}`);
      if (!(typeof t.points === 'number' && Number.isFinite(t.points) && t.points >= 0))
        hit('tierPriceBad', file, u, null, `tier ${i}: ${t.points}`);
    });

    for (const [gid, g] of Object.entries(groups)) {
      const opts = g.availableOptions ?? [];
      const wgroups = g.wargearGroups ?? [];
      if (hasGroups) {
        const byId = new Map();
        const groupIds = new Set();
        wgroups.forEach((w) => {
          if (groupIds.has(w.id)) hit('dupGroupIds', file, u, gid, w.id);
          groupIds.add(w.id);
        });
        opts.forEach((o) => {
          if (byId.has(o.id)) hit('dupOptionIds', file, u, gid, o.id);
          byId.set(o.id, o);
          if (typeof o.name !== 'string' || o.name.trim() === '') hit('unnamedOptions', file, u, gid, o.id);
          if (o.groupId !== undefined && !groupIds.has(o.groupId)) hit('groupIdUnresolved', file, u, gid, o.id);
          if (hasUnitMax && o.unitMax !== undefined && !(Number.isInteger(o.unitMax) && o.unitMax > 0))
            hit('unitMaxNotPositiveInt', file, u, gid, `${o.id}: ${o.unitMax}`);
        });
        opts.forEach((o) => {
          for (const x of o.exclusiveWith ?? []) {
            const other = byId.get(x);
            if (!other) hit('exclusiveDangling', file, u, gid, `${o.id} -> ${x}`);
            else {
              if (!(other.exclusiveWith ?? []).includes(o.id)) hit('exclusiveAsymmetric', file, u, gid, `${o.id} -> ${x}`);
              if (other.groupId !== o.groupId) hit('exclusiveCrossGroup', file, u, gid, `${o.id} -> ${x}`);
            }
          }
        });
        const equipped = g.equippedWargear ?? [];
        wgroups.forEach((w) => {
          const members = opts.filter((o) => o.groupId === w.id);
          if (members.length === 0) hit('groupNoOptions', file, u, gid, w.id);
          const defaults = w.defaultOptionIds ?? [];
          for (const d of defaults) {
            const o = byId.get(d);
            if (!o || o.groupId !== w.id) hit('defaultOutsideGroup', file, u, gid, `${w.id}: ${d}`);
          }
          for (const r of w.replaces ?? []) if (!equipped.includes(r)) hit('replacesNotEquipped', file, u, gid, `${w.id}: ${r}`);
          if ((w.replaces ?? []).length > 0 && defaults.length === 0) hit('replacesNoDefault', file, u, gid, w.id);
          if (w.max !== null && w.max !== undefined) {
            if (w.min > w.max) hit('wargearGroupMinAboveMax', file, u, gid, `${w.id}: ${w.min}>${w.max}`);
            if (defaults.length > w.max) hit('defaultsAboveGroupMax', file, u, gid, `${w.id}: ${defaults.length}>${w.max}`);
            for (const o of members)
              if (typeof o.max === 'number' && o.max > w.max) hit('optionMaxAboveGroupMax', file, u, gid, `${o.id}: ${o.max}>${w.max}`);
            // An option whose max a modifier can raise counts at the group's cap (matches scripts/parse-bsdata.ts).
            const raisable = (o) => (o.limitModifiers ?? []).some((m) => m.field === 'max' && (m.op === 'add' || m.op === 'set') && m.value > 0);
            const caps = members.map((o) => (typeof o.max === 'number' && !raisable(o) ? Math.min(o.max, w.max) : w.max));
            const sum = caps.reduce((a, b) => a + b, 0);
            if (members.length > 0 && w.min > sum) hit('groupMinAboveOptionCaps', file, u, gid, `${w.id}: min ${w.min} > caps ${sum}`);
          }
        });
      }
      if (hasNames || hasGroups) {
        const equipped = g.equippedWargear ?? [];
        const seenEq = new Set();
        for (const e of equipped) {
          if (seenEq.has(e)) hit('dupEquipped', file, u, gid, e);
          seenEq.add(e);
          if (!g.wargearNames || typeof g.wargearNames[e] !== 'string' || g.wargearNames[e] === '')
            hit('equippedNoName', file, u, gid, e);
        }
      }
    }
  }
}

const report = { data: path.resolve(dataDir), files: files.length, units: totalUnits, checks };
const bad = Object.values(checks).filter((c) => c.count > 0).length;
if (asJson) console.log(JSON.stringify(report, null, 2));
else {
  console.log(`integrity: ${files.length} files, ${totalUnits} units (${path.resolve(dataDir)})`);
  console.log(`wargear fields present: groups=${hasGroups} names=${hasNames} unitMax=${hasUnitMax}`);
  for (const [n, c] of Object.entries(checks)) {
    console.log(`${n.padEnd(26)} ${c.skipped ? 'skipped (field absent)' : c.count}`);
    for (const e of c.examples) console.log(`    ${e.file} | ${e.unit} | ${e.modelGroup ?? '-'} | ${e.id}`);
  }
  console.log(bad === 0 ? 'RESULT: all active checks 0' : `RESULT: ${bad} check(s) non-zero`);
}
process.exit(bad === 0 ? 0 : 1);

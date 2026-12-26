#!/usr/bin/env node
// Re-run the BSData parser in a scratch copy and byte-compare its output with
// the repo's committed files; then run `--validate` and compare its errors with
// known-validate-errors.json (one folder up), where every entry has a task or
// an acceptance reason (checked by validate-errors.mjs before the parser runs).
// Usage: node repro-check.mjs --repo <repo> [--keep]
// Never writes inside <repo>. Scratch is a fresh folder under os.tmpdir(),
// removed at the end unless --keep. Exit 1 if any output differs or the
// validate errors differ from the known list; 2 if it cannot run (usage, a
// missing input, a bad known list); 0 otherwise.
//
// Inputs scripts/parse-bsdata.ts (and its scripts/bsdata/ modules) reads: raw-data/*.cat|.gst,
// src/data/stat-corrections.json (and optionally
// src/data/factions-v2 for a count column only); type-only imports from
// src/types/army.ts; src/utils/wargearLimits.ts, the app's limit evaluator, which the parser
// shares (that one file of src/utils; its own imports are types only); and
// src/data/unit.schema.json, which every unit is checked against. Outputs it writes: src/data/factions-v3/*.json and
// src/data/chapterOverlays.json. `--validate` reads factions-v3 back.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { compareErrors, loadKnownList, summaryLine } from './validate-errors.mjs';

export function removeScratch(tmp) {
  if (!tmp) return;
  const nm = path.join(tmp, 'node_modules');
  try {
    const stat = fs.lstatSync(nm);
    if (stat.isSymbolicLink()) {
      fs.unlinkSync(nm);
    } else {
      throw new Error(`Refusing to remove non-symlink node_modules at ${nm}`);
    }
  } catch (err) {
    if (!err || err.code !== 'ENOENT') throw err;
  }
  fs.rmSync(tmp, { recursive: true, force: true });
}

export function evaluateValidateOutput(stdout, known) {
  const lines = (stdout ?? '').split(/\r?\n/);
  const found = new Map();
  for (const l of lines) {
    const m = /^\s+- (.+?) \/ (.+?): (.+)$/.exec(l);
    if (m) found.set(`${m[1]} / ${m[2]}: ${m[3]}`, true);
  }
  const { newErrors: newErrs, goneErrors: goneErrs } = compareErrors(found.keys(), known);
  const header = lines.find((l) => /SCHEMA \/ DATA ERRORS/.test(l)) ?? '(no error header: 0 errors)';
  const total = lines.find((l) => /^TOTAL/.test(l)) ?? '';
  const capMatch = /\((\d+) total, first (\d+) shown/.exec(header);
  const capTotal = capMatch ? Number(capMatch[1]) : 0;
  const capShown = capMatch ? Number(capMatch[2]) : 0;
  const capped = capMatch !== null && capTotal > capShown;
  return { found, header, total, newErrs, goneErrs, capped, capTotal, capShown };
}

export function runReproCheck({
  repo,
  known,
  keep = false,
  log = console.log,
  errLog = console.error,
  runNpm,
}) {
  const t0 = Date.now();
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'data-audit-repro-'));
  const execNpm =
    runNpm ??
    ((cwd, extra) =>
      spawnSync('npm', ['run', 'parse:bsdata', ...extra], {
        cwd,
        shell: true,
        encoding: 'utf8',
        maxBuffer: 1 << 28,
      }));

  try {
    const copy = (rel) => {
      const src = path.join(repo, rel);
      if (!fs.existsSync(src)) return false;
      fs.mkdirSync(path.dirname(path.join(tmp, rel)), { recursive: true });
      fs.cpSync(src, path.join(tmp, rel), { recursive: true, dereference: true });
      return true;
    };
    const inputs = [
      'scripts',
      'src/types',
      'src/data/unit.schema.json',
      'src/data/stat-corrections.json',
      'src/utils/wargearLimits.ts',
      'package.json',
      'tsconfig.json',
      'raw-data',
    ];
    for (const r of inputs) {
      if (!copy(r)) {
        errLog(`missing in repo: ${r} (data files come from \`npm run link:data\`)`);
        return { code: 2, tmp };
      }
    }
    fs.symlinkSync(
      fs.realpathSync(path.join(repo, 'node_modules')),
      path.join(tmp, 'node_modules'),
      'junction'
    );

    log(`repro-check: repo ${repo}\nscratch   : ${tmp}`);
    const gen = execNpm(tmp, []);
    if (gen.status !== 0) {
      log('PARSER RUN FAILED\n' + (gen.stdout ?? '').slice(-1500) + (gen.stderr ?? '').slice(-1500));
      return { code: 1, tmp };
    }
    const tGen = Date.now();

    const outputs = new Map(); // relative path -> true
    const listJson = (root, rel) => {
      const dir = path.join(root, rel);
      return fs.existsSync(dir)
        ? fs.readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => `${rel}/${f}`)
        : [];
    };
    [...listJson(tmp, 'src/data/factions-v3'), 'src/data/chapterOverlays.json'].forEach((r) =>
      outputs.set(r, true)
    );
    listJson(repo, 'src/data/factions-v3').forEach((r) => outputs.set(r, true));
    let identical = 0;
    let different = 0;
    let missingGen = 0;
    let extraGen = 0;
    const diffs = [];
    for (const rel of [...outputs.keys()].sort()) {
      const a = path.join(tmp, rel);
      const b = path.join(repo, rel);
      const ea = fs.existsSync(a);
      const eb = fs.existsSync(b);
      if (ea && eb && fs.readFileSync(a).equals(fs.readFileSync(b))) identical += 1;
      else {
        const why = !ea ? 'not generated by parser' : !eb ? 'not in repo' : 'bytes differ';
        if (!ea) missingGen += 1;
        else if (!eb) extraGen += 1;
        else different += 1;
        diffs.push(`  DIFFERENT ${rel}: ${why}`);
      }
    }
    log(
      `outputs compared: ${outputs.size}; identical ${identical}, different ${different}, in repo but not generated ${missingGen}, generated but not in repo ${extraGen}`
    );
    diffs.forEach((d) => log(d));

    const val = execNpm(tmp, ['--', '--validate']);
    const { found, header, total, newErrs, goneErrs, capped, capTotal, capShown } =
      evaluateValidateOutput(val.stdout, known);
    log(`validate (run in scratch copy, exit ${val.status}): ${header.trim()}`);
    log(total.trim());
    if (capped) {
      log(
        `ERROR: the parser truncated its error list (${capTotal} total, first ${capShown} shown); new errors beyond the cap would be hidden`
      );
    }
    log(summaryLine([...found.keys()], known));
    newErrs.forEach((e) => log('  NEW  ' + e));
    goneErrs.forEach((e) => log('  GONE ' + e));

    const ok =
      different + missingGen + extraGen === 0 &&
      newErrs.length + goneErrs.length === 0 &&
      val.status === 0 &&
      !capped;
    log(`parse ${((tGen - t0) / 1000).toFixed(1)}s, total ${((Date.now() - t0) / 1000).toFixed(1)}s`);
    log(ok ? 'RESULT: reproducible, validate errors match the known list' : 'RESULT: MISMATCH');
    return { code: ok ? 0 : 1, tmp };
  } finally {
    if (!keep) removeScratch(tmp);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const repoArg = args.indexOf('--repo') === -1 ? undefined : args[args.indexOf('--repo') + 1];
  if (!repoArg) {
    console.error('Usage: node repro-check.mjs --repo <repo> [--keep]');
    process.exit(2);
  }
  const repo = fs.realpathSync(repoArg);
  const here = path.dirname(fileURLToPath(import.meta.url));
  const { entries: known, problems } = loadKnownList(
    path.join(here, '..', 'known-validate-errors.json')
  );
  if (problems.length) {
    console.error('known-validate-errors.json is not usable (SKILL.md says what an entry needs):');
    problems.forEach((p) => console.error('  ' + p));
    process.exit(2);
  }
  const { code } = runReproCheck({ repo, known, keep: args.includes('--keep') });
  process.exit(code);
}

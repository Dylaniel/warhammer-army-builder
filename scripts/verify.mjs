#!/usr/bin/env node
// `npm run verify`: every local check at once, one line each. Never builds (a build corrupts a
// running dev server's .next) and never runs `npm run lint` (it rewrites files).
//   node scripts/verify.mjs [--data]
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const TAIL_LINES = 30;

export const SKIPPED_NOTICE =
  'NOTE: private game data is not linked, so the real-data tests were SKIPPED. ' +
  'This is not a full check (link with `npm run link:data`).';

/** The same test as HAS_REAL_DATA in src/utils/testRealData.ts. */
export function hasRealData(root) {
  const data = path.join(root, 'src', 'data');
  return (
    fs.existsSync(path.join(data, 'factions-v3', 'space-marines.json')) &&
    fs.existsSync(path.join(data, 'chapterOverlays.json'))
  );
}

/** A check is { name, args } (arguments to node), or { name, error } for one that cannot run. */
export function buildChecks({ root, data = false, linked }) {
  const docCheck = '.claude/skills/orchestrator-doc-sync/scripts/doc-check.mjs';
  const tsx = 'node_modules/tsx/dist/cli.mjs';
  const audit = '.claude/skills/data-audit/scripts';
  const checks = [
    { name: 'type-check', args: ['node_modules/typescript/bin/tsc', '--noEmit'] },
    { name: 'lint', args: ['node_modules/next/dist/bin/next', 'lint', '--max-warnings', '0'] },
    { name: 'tests', args: ['node_modules/vitest/vitest.mjs', 'run'] },
    { name: 'docs refs', args: [docCheck, 'refs'] },
    { name: 'docs rules', args: [docCheck, 'rules'] },
    { name: 'docs sizes', args: [docCheck, 'sizes'] },
    { name: 'no game data', args: ['scripts/check-no-game-data.mjs', '--all'] },
  ];
  if (!data) return checks;
  const dataChecks = [
    { name: 'data repro', args: [`${audit}/repro-check.mjs`, '--repo', root] },
    { name: 'data round-trip', args: [tsx, `${audit}/import-roundtrip.ts`, '--repo', root] },
  ];
  const error = '--data needs the private game data, which is not linked (`npm run link:data`).';
  return [...checks, ...dataChecks.map((c) => (linked ? c : { name: c.name, error }))];
}

function runNode(root, args) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, args, {
      cwd: root,
      env: { ...process.env, NO_COLOR: '1', FORCE_COLOR: '0' },
    });
    let output = '';
    const collect = (chunk) => {
      output += chunk;
    };
    child.stdout.setEncoding('utf8').on('data', collect);
    child.stderr.setEncoding('utf8').on('data', collect);
    child.on('error', (err) => resolve({ ok: false, output: err.message }));
    child.on('close', (code) => resolve({ ok: code === 0, output }));
  });
}

export function tail(output, lines = TAIL_LINES) {
  return output.trimEnd().split(/\r?\n/).slice(-lines).join('\n');
}

export function parseSkippedTests(output) {
  const match = /^\s*Tests\s+.*\b(\d+)\s+skipped\b/m.exec(output);
  return match ? Number(match[1]) : 0;
}

/**
 * Runs all checks at once, lets every one finish, and returns the exit code.
 * @param {Array<{ name: string, args?: string[], error?: string }>} checks
 * @param {{ run: (args: string[]) => Promise<{ ok: boolean, output: string }>,
 *   log: (line: string) => void, linked: boolean }} io
 * @returns {Promise<number>}
 */
export async function runChecks(checks, { run, log, linked }) {
  const started = Date.now();
  const seconds = () => ((Date.now() - started) / 1000).toFixed(1);
  const failed = [];
  await Promise.all(
    checks.map(async (check) => {
      const result = check.error
        ? { ok: false, output: check.error }
        : await run(check.args ?? []).catch((err) => ({ ok: false, output: String(err) }));
      const skipped = check.name === 'tests' ? parseSkippedTests(result.output) : 0;
      const suffix = skipped > 0 ? ` (${skipped} skipped)` : '';
      log(`${result.ok ? 'PASS' : 'FAIL'}  ${check.name.padEnd(16)} ${seconds()}s${suffix}`);
      if (!result.ok) {
        failed.push(check.name);
        log(tail(result.output).replace(/^/gm, '      '));
      }
    })
  );
  if (!linked) log(SKIPPED_NOTICE);
  log(
    failed.length === 0
      ? `verify: all ${checks.length} checks passed in ${seconds()}s`
      : `verify: ${failed.length} of ${checks.length} checks FAILED (${failed.join(', ')}) in ${seconds()}s`
  );
  return failed.length === 0 ? 0 : 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  if (args.some((a) => a !== '--data')) {
    console.error('Usage: node scripts/verify.mjs [--data]');
    process.exit(2);
  }
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const linked = hasRealData(root);
  process.exitCode = await runChecks(buildChecks({ root, data: args.includes('--data'), linked }), {
    run: (nodeArgs) => runNode(root, nodeArgs),
    log: (line) => console.log(line),
    linked,
  });
}

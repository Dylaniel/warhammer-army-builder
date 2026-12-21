#!/usr/bin/env node
// OpenForge worktree helper (Windows): add/detach/remove with node_modules (and raw-data) junctions.
// Node standard library only; git and cmd are run with argument arrays.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const USAGE = `Usage: node worktree.mjs <subcommand> [options]

  add <path> <branch> [--from <ref>] [--raw-data] [--repo <main checkout>]
      Create a worktree (new branch from --from, default main; or check out an existing branch),
      junction node_modules (and raw-data with --raw-data) to the main checkout's, confirm git status is clean.
  detach <path>
      Check out a detached HEAD in the worktree (refused if it has uncommitted changes).
  remove <path>
      Remove the junctions first, then git worktree remove (refused if dirty).
`;

class Fail extends Error {}
const fail = (m) => {
  throw new Fail(m);
};
const out = (s = '') => process.stdout.write(s + '\n');

function run(cmd, args, cwd, allowFail = false) {
  const r = spawnSync(cmd, args, { cwd, encoding: 'utf8' });
  if (r.error) fail(`Could not run ${cmd}: ${r.error.message}`);
  if (r.status !== 0 && !allowFail) fail(`${cmd} ${args.join(' ')} failed (exit ${r.status})\n${(r.stderr || '') + (r.stdout || '')}`.trim());
  return { status: r.status, stdout: (r.stdout || '').trim(), stderr: (r.stderr || '').trim() };
}
const git = (cwd, args, allowFail) => run('git', args, cwd, allowFail);
const norm = (p) => path.resolve(p).replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();

function parseArgs(argv) {
  const opts = {};
  const pos = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--raw-data') opts['raw-data'] = true;
    else if (a.startsWith('--')) {
      if (i + 1 >= argv.length) fail(`Option ${a} needs a value`);
      opts[a.slice(2)] = argv[++i];
    } else pos.push(a);
  }
  return { opts, pos };
}

function worktrees(repo) {
  const list = [];
  for (const block of git(repo, ['worktree', 'list', '--porcelain']).stdout.split(/\r?\n\r?\n/)) {
    const wt = {};
    for (const line of block.split(/\r?\n/)) {
      if (line.startsWith('worktree ')) wt.path = line.slice(9);
      else if (line.startsWith('branch ')) wt.branch = line.slice(7).replace('refs/heads/', '');
    }
    if (wt.path) list.push(wt);
  }
  return list;
}
const dirty = (dir) => git(dir, ['status', '--porcelain']).stdout.split('\n').filter(Boolean);
const isLink = (p) => {
  try {
    return fs.lstatSync(p).isSymbolicLink();
  } catch {
    return false;
  }
};
const LINKS = ['node_modules', 'raw-data', 'src/data/factions-v3'];

function junction(link, target) {
  try {
    fs.symlinkSync(path.resolve(target), path.resolve(link), 'junction');
  } catch (e) {
    fail(`Creating the junction ${link} -> ${target} failed: ${e.message}`);
  }
}
function removeJunction(link) {
  // rmdir without /S removes only the link, never the target's contents.
  const r = spawnSync('cmd', ['/c', 'rmdir', link.replace(/\//g, '\\')], { encoding: 'utf8' });
  if (r.status !== 0 || fs.existsSync(link)) fail(`Could not remove the junction ${link}\n${(r.stdout || '') + (r.stderr || '')}`);
}

function cmdAdd(pos, opts) {
  const [wtPathArg, branch] = pos;
  if (!wtPathArg || !branch) fail('add needs <path> <branch>');
  for (const n of [branch, opts.from]) if (n && n.startsWith('-')) fail(`Refusing: ${JSON.stringify(n)} starts with "-" and would be parsed as a git option.`);
  const repoArg = path.resolve(opts.repo || process.cwd());
  const wts = worktrees(repoArg);
  const main = wts[0].path; // the first entry is always the main checkout
  const wtPath = path.resolve(wtPathArg);
  if (fs.existsSync(wtPath) && fs.readdirSync(wtPath).length) fail(`Refusing: ${wtPath} already exists and is not empty.`);
  const holder = wts.find((w) => w.branch === branch);
  if (holder) fail(`Refusing: branch ${branch} is already checked out in ${holder.path}.`);
  const exists = git(main, ['show-ref', '--verify', '--quiet', `refs/heads/${branch}`], true).status === 0;
  if (exists) {
    if (opts.from) fail(`Branch ${branch} already exists; --from only applies to a new branch.`);
    git(main, ['worktree', 'add', wtPath, branch]);
    out(`Checked out existing branch ${branch} in ${wtPath}`);
  } else {
    const from = opts.from || 'main';
    git(main, ['worktree', 'add', '-b', branch, wtPath, from]);
    out(`Created branch ${branch} from ${from} in ${wtPath}`);
  }
  const wanted = ['node_modules', ...(opts['raw-data'] ? ['raw-data'] : [])];
  for (const name of wanted) {
    const target = path.join(main, name);
    if (!fs.existsSync(target)) fail(`Cannot link ${name}: ${target} does not exist in the main checkout. (The worktree itself was created.)`);
    const link = path.join(wtPath, name);
    if (fs.existsSync(link) || isLink(link)) fail(`${link} already exists; not linking over it.`);
    junction(link, target);
    out(`Linked ${name} -> ${target}`);
  }
  const d = dirty(wtPath);
  if (d.length) fail(`git status is not clean in ${wtPath} after linking:\n${d.join('\n')}`);
  out(`git status clean in ${wtPath}`);
}

function cmdDetach(pos) {
  if (!pos[0]) fail('detach needs <path>');
  const wtPath = path.resolve(pos[0]);
  if (!fs.existsSync(wtPath)) fail(`${wtPath} does not exist`);
  const wts = worktrees(wtPath);
  if (norm(wts[0].path) === norm(wtPath)) fail('Refusing: that is the main checkout.');
  if (!wts.some((w) => norm(w.path) === norm(wtPath))) fail(`${wtPath} is not a registered worktree.`);
  const d = dirty(wtPath);
  if (d.length) fail(`Refusing: ${wtPath} has uncommitted changes:\n${d.slice(0, 10).join('\n')}`);
  git(wtPath, ['checkout', '--detach']);
  out(`Detached HEAD in ${wtPath} at ${git(wtPath, ['rev-parse', '--short', 'HEAD']).stdout}`);
}

function cmdRemove(pos) {
  if (!pos[0]) fail('remove needs <path>');
  const wtPath = path.resolve(pos[0]);
  if (!fs.existsSync(wtPath)) fail(`${wtPath} does not exist`);
  const wts = worktrees(wtPath);
  if (norm(wts[0].path) === norm(wtPath)) fail('Refusing: that is the main checkout.');
  if (!wts.some((w) => norm(w.path) === norm(wtPath))) fail(`${wtPath} is not a registered worktree.`);
  const d = dirty(wtPath);
  if (d.length) fail(`Refusing: ${wtPath} has uncommitted changes:\n${d.slice(0, 10).join('\n')}`);
  for (const name of LINKS) {
    const link = path.join(wtPath, name);
    if (isLink(link)) {
      removeJunction(link);
      out(`Removed junction ${name} (target untouched)`);
    }
  }
  git(wts[0].path, ['worktree', 'remove', wtPath]);
  out(`Removed worktree ${wtPath}`);
}

try {
  const [sub, ...rest] = process.argv.slice(2);
  const { opts, pos } = parseArgs(rest);
  if (!sub || sub === '--help' || sub === '-h' || sub === 'help') out(USAGE);
  else if (sub === 'add') cmdAdd(pos, opts);
  else if (sub === 'detach') cmdDetach(pos);
  else if (sub === 'remove') cmdRemove(pos);
  else fail(`Unknown subcommand "${sub}".\n\n${USAGE}`);
} catch (e) {
  process.stderr.write(`ERROR: ${e instanceof Fail ? e.message : e.stack || e}\n`);
  process.exit(1);
}

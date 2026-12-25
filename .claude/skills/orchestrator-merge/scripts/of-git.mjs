#!/usr/bin/env node
// OpenForge orchestrator git bookkeeping: CI check, branch status, merge, sync, archive.
// Node standard library only. Git is always run with argument arrays (no shell strings),
// except user-supplied --check-cmd strings, which are run through the shell on purpose.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { fileURLToPath } from 'node:url';

const USAGE = `Usage: node of-git.mjs <subcommand> [options]   (every subcommand takes --repo <path>, default: cwd)

  ci <branch> [--ci-json <file>]
      git fetch, then read the latest GitHub Actions run for the branch.
      Exit 0 only if the run is completed, succeeded and its head_sha equals origin/<branch>.
  status
      git fetch; list task-* branches (worktree, ahead/behind origin/main, last commit, whether
      main must be merged in) and every worktree with uncommitted changes.
  merge <branch> --message-file <file> [--skip-ci "<reason>"] [--no-build] [--check-cmd "<cmd>"]...
      CI check, git merge --no-ff -F <file>, checks (default: tsc, lint, npm test, build), push, delete branch.
      Refuses if the message's last line is not "[Model: ...]", the tree is dirty, or local <branch>
      differs from origin/<branch> (always checked, also with --skip-ci). The remote branch is only
      deleted if origin/<branch> is contained in the pushed merge; otherwise a PROBLEM line is printed.
      Never runs git reset: on failure it prints the undo command.
  sync <branch>... --message-file <file>
      Merge origin/main into each branch (in its worktree, or a temporary one) and push it.
      NOTE: only the final "[Model: ...]" line of --message-file is used; the subject is always
      "Merge origin/main into <branch>" and any other text in the file is ignored.
  archive --id <task id> --index-row-file <f> --entry-file <f> [--dry-run]
      Move a task block out of tasks/tasks.md into tasks/TASKS_ARCHIVE.md (index row + entry).
      Never commits. --dry-run prints a unified diff and writes nothing.
`;

class Fail extends Error {}
const fail = (msg) => {
  throw new Fail(msg);
};
const out = (s = '') => process.stdout.write(s + '\n');
function checkBranchName(name) {
  if (!name) fail('A branch name is required');
  if (name.startsWith('-')) fail(`Refusing: branch name ${JSON.stringify(name)} starts with "-" and would be parsed as a git option.`);
  return name;
}

// ---------- args ----------
function parseArgs(argv) {
  const multi = new Set(['check-cmd']);
  const bool = new Set(['no-build', 'dry-run']);
  const opts = {};
  const pos = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const k = a.slice(2);
      if (bool.has(k)) opts[k] = true;
      else {
        if (i + 1 >= argv.length) fail(`Option --${k} needs a value`);
        const v = argv[++i];
        if (multi.has(k)) (opts[k] ||= []).push(v);
        else opts[k] = v;
      }
    } else pos.push(a);
  }
  return { opts, pos };
}

// ---------- process helpers ----------
function git(cwd, args, { allowFail = false, inherit = false } = {}) {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, stdio: inherit ? 'inherit' : 'pipe' });
  if (r.error) fail(`Could not run git: ${r.error.message}`);
  if (r.status !== 0 && !allowFail) {
    fail(`git ${args.join(' ')} failed (exit ${r.status}) in ${cwd}\n${(r.stderr || '') + (r.stdout || '')}`.trim());
  }
  return { status: r.status, stdout: (r.stdout || '').trim(), stderr: (r.stderr || '').trim() };
}
const g = (cwd, args) => git(cwd, args).stdout;
const norm = (p) => path.resolve(p).replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();

function worktrees(repo) {
  const text = g(repo, ['worktree', 'list', '--porcelain']);
  const list = [];
  for (const block of text.split(/\r?\n\r?\n/)) {
    const wt = {};
    for (const line of block.split(/\r?\n/)) {
      if (line.startsWith('worktree ')) wt.path = line.slice(9);
      else if (line.startsWith('branch ')) wt.branch = line.slice(7).replace('refs/heads/', '');
      else if (line === 'detached') wt.detached = true;
      else if (line === 'bare') wt.bare = true;
    }
    if (wt.path) list.push(wt);
  }
  return list;
}
const dirtyLines = (dir) => git(dir, ['status', '--porcelain']).stdout.split('\n').filter(Boolean);
const refExists = (repo, ref) => git(repo, ['rev-parse', '--verify', '--quiet', ref], { allowFail: true }).status === 0;
const tail = (s, n = 15) => s.split(/\r?\n/).filter((l) => l.trim()).slice(-n).join('\n');

export function readModelLine(file) {
  if (!file) fail('--message-file is required');
  if (!fs.existsSync(file)) fail(`Message file not found: ${file}`);
  const text = fs.readFileSync(file, 'utf8');
  const lines = text.split(/\r?\n/).filter((l) => l.trim() !== '');
  const last = lines[lines.length - 1];
  const match = last ? /^\[Model: ([^\]]*)\]$/.exec(last.trim()) : null;
  if (!match || match[1].trim() === '') {
    fail(
      `Refusing: the last non-empty line of ${file} must be "[Model: <name>]" with a non-empty model name (found: ${last ? JSON.stringify(last) : 'an empty file'}).`
    );
  }
  return last.trim();
}

// ---------- ci ----------
function ownerRepo(repo) {
  const url = g(repo, ['remote', 'get-url', 'origin']);
  const m = url.match(/github\.com[:/]+([^/]+)\/([^/]+?)(?:\.git)?\/?$/);
  if (!m) fail(`Cannot read owner/repo from the origin URL: ${url}`);
  return `${m[1]}/${m[2]}`;
}

async function ciCheck(repo, branch, ciJson, { quiet = false } = {}) {
  checkBranchName(branch);
  const say = quiet ? () => {} : out;
  git(repo, ['fetch', '--prune', 'origin']);
  const tipRes = git(repo, ['rev-parse', '--verify', '--quiet', `origin/${branch}`], { allowFail: true });
  if (tipRes.status !== 0) fail(`origin/${branch} does not exist: push the branch before checking CI.`);
  const tip = tipRes.stdout;
  let data;
  if (ciJson) data = JSON.parse(fs.readFileSync(ciJson, 'utf8'));
  else {
    const url = `https://api.github.com/repos/${ownerRepo(repo)}/actions/runs?branch=${encodeURIComponent(branch)}&per_page=1`;
    const res = await fetch(url, { headers: { 'User-Agent': 'openforge-of-git', Accept: 'application/vnd.github+json' } });
    if (!res.ok) fail(`GitHub API ${res.status} for ${url}`);
    data = await res.json();
  }
  const run = data.workflow_runs && data.workflow_runs[0];
  if (!run) fail(`No GitHub Actions run found for branch ${branch}.`);
  const onTip = run.head_sha === tip;
  say(`CI run for ${branch}: status=${run.status} conclusion=${run.conclusion} head_sha=${run.head_sha}`);
  say(`origin/${branch} = ${tip} -> run is ${onTip ? 'on the current tip' : 'STALE (not the current tip)'}`);
  const ok = run.status === 'completed' && run.conclusion === 'success' && onTip;
  say(ok ? 'CI OK' : 'CI NOT OK');
  return ok;
}

// ---------- status ----------
function cmdStatus(repo) {
  git(repo, ['fetch', '--prune', 'origin']);
  const wts = worktrees(repo);
  const names = new Set();
  for (const l of g(repo, ['for-each-ref', '--format=%(refname)', 'refs/heads/task-*', 'refs/remotes/origin/task-*']).split('\n').filter(Boolean)) {
    names.add(l.replace('refs/heads/', '').replace('refs/remotes/origin/', ''));
  }
  if (!refExists(repo, 'origin/main')) fail('origin/main not found');
  out(`Task branches (${names.size}):`);
  for (const name of [...names].sort()) {
    const local = refExists(repo, `refs/heads/${name}`);
    const remote = refExists(repo, `refs/remotes/origin/${name}`);
    const ref = local ? name : `origin/${name}`;
    const [behind, ahead] = g(repo, ['rev-list', '--left-right', '--count', `origin/main...${ref}`]).split(/\s+/);
    const wt = wts.find((w) => w.branch === name);
    const last = g(repo, ['log', '-1', '--format=%h %s (%cr)', ref]);
    const mb = g(repo, ['merge-base', 'origin/main', ref]);
    const changed = g(repo, ['diff', '--name-only', mb, 'origin/main', '--', 'tasks', '.agents', '.claude', 'CLAUDE.md']).split('\n').filter(Boolean);
    let where = `${local ? 'local' : ''}${local && remote ? '+' : ''}${remote ? 'remote' : ''}`;
    if (local && remote) {
      const l = g(repo, ['rev-parse', name]);
      const r = g(repo, ['rev-parse', `origin/${name}`]);
      if (l !== r) {
        const [rb, la] = g(repo, ['rev-list', '--left-right', '--count', `origin/${name}...${name}`]).split(/\s+/);
        where += ` (local differs from remote: local ahead ${la}, behind ${rb})`;
      }
    }
    out(`- ${name} [${where}]`);
    out(`    worktree: ${wt ? wt.path : '(none)'}`);
    out(`    vs origin/main: ${ahead} ahead, ${behind} behind`);
    out(`    last commit: ${last}`);
    if (changed.length) out(`    NEEDS main merged in: origin/main changed ${changed.length} file(s) in tasks/.agents/.claude/CLAUDE.md since the merge base (${changed.slice(0, 4).join(', ')}${changed.length > 4 ? ', ...' : ''})`);
  }
  out('');
  out('Worktrees:');
  let anyDirty = false;
  for (const w of wts) {
    if (w.bare) continue;
    const d = fs.existsSync(w.path) ? dirtyLines(w.path) : ['(path missing)'];
    out(`- ${w.path} [${w.branch || (w.detached ? 'detached' : '?')}] ${d.length ? `UNCOMMITTED CHANGES (${d.length})` : 'clean'}`);
    if (d.length) {
      anyDirty = true;
      d.slice(0, 8).forEach((l) => out(`      ${l}`));
      if (d.length > 8) out(`      ... ${d.length - 8} more`);
    }
  }
  if (!anyDirty) out('No worktree has uncommitted changes.');
}

// ---------- merge ----------
function portInUse(port) {
  const tryHost = (host) =>
    new Promise((resolve) => {
      const s = net.connect({ port, host });
      const done = (v) => {
        s.destroy();
        resolve(v);
      };
      s.setTimeout(700, () => done(false));
      s.on('connect', () => done(true));
      s.on('error', () => done(false));
    });
  return Promise.all([tryHost('127.0.0.1'), tryHost('::1')]).then((r) => r.some(Boolean));
}

function runCheck(repo, cmd) {
  out(`\n$ ${cmd}`);
  const r = spawnSync(cmd, { cwd: repo, shell: true, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  const text = (r.stdout || '') + (r.stderr || '');
  out(tail(text) || '(no output)');
  out(`-> exit ${r.status}`);
  return r.status === 0;
}

async function cmdMerge(repo, branch, opts) {
  if (!branch) fail('merge needs a branch name');
  checkBranchName(branch);
  readModelLine(opts['message-file']);
  const messageFile = path.resolve(opts['message-file']);
  const dirty = dirtyLines(repo);
  if (dirty.length) fail(`Refusing: the working tree in ${repo} is dirty:\n${dirty.slice(0, 10).join('\n')}`);

  git(repo, ['fetch', '--prune', 'origin']);
  if (!refExists(repo, 'origin/main')) fail('origin/main not found');
  const hasLocal = refExists(repo, `refs/heads/${branch}`);
  const hasRemote = refExists(repo, `refs/remotes/origin/${branch}`);
  if (!hasLocal && !hasRemote) fail(`Branch ${branch} not found locally or on origin.`);
  const ref = hasLocal ? branch : `origin/${branch}`;
  if (hasLocal && hasRemote && g(repo, ['rev-parse', branch]) !== g(repo, ['rev-parse', `origin/${branch}`])) {
    fail(`Refusing: local ${branch} differs from origin/${branch} (behind, ahead or diverged). Push or reset it so local and remote agree before merging.`);
  }

  // Where does main live?
  const wts = worktrees(repo);
  const mainWt = wts.find((w) => w.branch === 'main');
  const here = norm(g(repo, ['rev-parse', '--show-toplevel']));
  let mode;
  let restoreTo = null;
  if (mainWt && norm(mainWt.path) === here) {
    mode = 'in-place';
    const ahead = Number(g(repo, ['rev-list', '--count', 'origin/main..main']));
    if (ahead > 0) fail(`Refusing: local main has ${ahead} commit(s) not on origin/main. Resolve that first.`);
    const ff = git(repo, ['merge', '--ff-only', 'origin/main'], { allowFail: true });
    if (ff.status !== 0) fail(`Refusing: main cannot fast-forward to origin/main.\n${ff.stderr}`);
  } else {
    mode = 'detached';
    out(mainWt ? `main is checked out in another worktree (${mainWt.path}): working on a detached origin/main here and pushing HEAD:main.` : 'main is not checked out here: working on a detached origin/main and pushing HEAD:main.');
    const sym = git(repo, ['symbolic-ref', '-q', '--short', 'HEAD'], { allowFail: true });
    restoreTo = sym.status === 0 && sym.stdout ? sym.stdout : g(repo, ['rev-parse', 'HEAD']);
    git(repo, ['checkout', '--detach', 'origin/main']);
  }
  // Before the merge commit exists, put the checkout back where it started on any refusal.
  const restore = () => {
    if (!restoreTo) return '';
    const r = git(repo, ['checkout', restoreTo], { allowFail: true });
    return r.status === 0 ? ` (checkout restored to ${restoreTo})` : ` (WARNING: the checkout is still detached at origin/main; return with: git checkout ${restoreTo})`;
  };

  // 1. CI
  if (opts['skip-ci']) out(`CI check SKIPPED. Reason: ${opts['skip-ci']}`);
  else {
    let ciOk = false;
    try {
      ciOk = await ciCheck(repo, branch, opts['ci-json']);
    } catch (e) {
      if (e instanceof Fail) e.message += restore();
      else restore();
      throw e;
    }
    if (!ciOk) fail(`Refusing: CI is not green on the current tip of ${branch}.${restore()}`);
  }

  // 2. merge
  const m = git(repo, ['merge', '--no-ff', '-F', messageFile, ref], { allowFail: true });
  if (m.status !== 0) {
    const ab = git(repo, ['merge', '--abort'], { allowFail: true });
    fail(`Merge of ${ref} conflicted or failed; ran git merge --abort (exit ${ab.status}). No merge commit was made.${restore()}\n${tail(m.stdout + '\n' + m.stderr)}`);
  }
  const mergeSha = g(repo, ['rev-parse', 'HEAD']);
  out(`Merge commit created locally: ${mergeSha}`);

  // 3. checks
  const checks = opts['check-cmd']?.length ? [...opts['check-cmd']] : ['npx tsc --noEmit', 'npx next lint --max-warnings 0', 'npm test'];
  const buildNote = [];
  {
    if (opts['no-build']) buildNote.push('build skipped (--no-build)');
    else if (await portInUse(3000)) buildNote.push('build skipped: something is listening on localhost:3000 (a dev server shares .next; building would corrupt it). CI builds main on push.');
    else checks.push('npm run build');
  }
  const results = [];
  for (const c of checks) {
    const ok = runCheck(repo, c);
    results.push(`${ok ? 'PASS' : 'FAIL'} ${c}`);
    if (!ok) {
      out('');
      out(`A check failed after the merge commit. The merge commit ${mergeSha} is LOCAL ONLY and was not pushed.`);
      out('To undo it (this script never runs it): git reset --hard ORIG_HEAD');
      fail(`Check failed: ${c}`);
    }
  }
  buildNote.forEach((n) => out(n));

  // 5. push
  const p = git(repo, ['push', 'origin', 'HEAD:main'], { allowFail: true });
  if (p.status !== 0) {
    out(`The merge commit ${mergeSha} is local only. To undo it: git reset --hard ORIG_HEAD`);
    fail(`Push failed:\n${p.stderr}`);
  }
  out(`Pushed ${mergeSha} to origin/main.`);

  // 6. delete branch
  const deleted = [];
  const problems = [];
  if (git(repo, ['ls-remote', '--exit-code', '--heads', 'origin', branch], { allowFail: true }).status === 0) {
    // Never lose commits: re-fetch, and only delete if the remote branch is contained in what we pushed.
    const fe = git(repo, ['fetch', 'origin'], { allowFail: true });
    const anc = fe.status === 0 && refExists(repo, `refs/remotes/origin/${branch}`)
      ? git(repo, ['merge-base', '--is-ancestor', `refs/remotes/origin/${branch}`, mergeSha], { allowFail: true }).status
      : -1;
    if (anc === 0) {
      const d = git(repo, ['push', 'origin', '--delete', branch], { allowFail: true });
      if (d.status === 0) deleted.push(`origin/${branch}`);
      else problems.push(`remote delete failed: ${d.stderr}`);
    } else {
      problems.push(`origin/${branch} was NOT deleted: it is not contained in the pushed merge ${mergeSha} (it has commits that were not merged, or its state could not be verified). Inspect it before deleting.`);
    }
  }
  if (hasLocal) {
    const holder = worktrees(repo).find((w) => w.branch === branch);
    let canDelete = true;
    if (holder) {
      const hd = dirtyLines(holder.path);
      if (hd.length) {
        canDelete = false;
        problems.push(`local branch ${branch} is checked out in ${holder.path}, which has uncommitted changes (${hd.length}); not detaching or deleting it.`);
      } else {
        git(holder.path, ['checkout', '--detach']);
        out(`Detached the clean worktree ${holder.path}.`);
      }
    }
    if (canDelete) {
      const d = git(repo, ['branch', '-d', branch], { allowFail: true });
      if (d.status === 0) deleted.push(branch);
      else problems.push(`git branch -d ${branch} failed: ${d.stderr}`);
    }
  }
  if (mode === 'detached' && mainWt) out(`Note: local main in ${mainWt.path} is now behind origin/main; fast-forward it there.`);

  out('\n=== Merge summary ===');
  out(`merge commit: ${mergeSha}`);
  out(`checks: ${results.join('; ') || '(none)'}${buildNote.length ? '; ' + buildNote.join('; ') : ''}`);
  out(`pushed: origin/main (HEAD:main)`);
  out(`deleted: ${deleted.length ? deleted.join(', ') : '(nothing)'}`);
  if (problems.length) {
    problems.forEach((x) => out(`PROBLEM: ${x}`));
    fail('Merged and pushed, but branch cleanup was incomplete (see above).');
  }
}

// ---------- sync ----------
function cmdSync(repo, branches, opts) {
  if (!branches.length) fail('sync needs at least one branch');
  branches.forEach(checkBranchName);
  const modelLine = readModelLine(opts['message-file']);
  git(repo, ['fetch', '--prune', 'origin']);
  const message = `Merge origin/main into branch\n\n${modelLine}\n`;
  const msgFile = path.join(os.tmpdir(), `of-sync-msg-${process.pid}.txt`);
  const summary = [];
  try {
    for (const branch of branches) {
      const hasLocal = refExists(repo, `refs/heads/${branch}`);
      const hasRemote = refExists(repo, `refs/remotes/origin/${branch}`);
      if (!hasLocal && !hasRemote) fail(`Branch ${branch} not found.`);
      fs.writeFileSync(msgFile, message.replace('into branch', `into ${branch}`));
      const holder = worktrees(repo).find((w) => w.branch === branch);
      let dir = holder?.path;
      let temp = null;
      try {
        if (holder) {
          const d = dirtyLines(dir);
          if (d.length) fail(`Refusing: worktree ${dir} for ${branch} has uncommitted changes.`);
        } else {
          if (hasLocal && hasRemote && g(repo, ['rev-parse', branch]) !== g(repo, ['rev-parse', `origin/${branch}`])) fail(`Refusing: local ${branch} differs from origin/${branch}.`);
          temp = path.join(os.tmpdir(), `of-sync-${process.pid}-${branch.replace(/[^\w.-]/g, '_')}`);
          git(repo, ['worktree', 'add', ...(hasLocal ? [temp, branch] : ['--detach', temp, `origin/${branch}`])]);
          dir = temp;
        }
        const before = g(dir, ['rev-parse', 'HEAD']);
        const m = git(dir, ['merge', '--no-ff', '-F', msgFile, 'origin/main'], { allowFail: true });
        if (m.status !== 0) {
          git(dir, ['merge', '--abort'], { allowFail: true });
          fail(`Merge of origin/main into ${branch} conflicted; aborted, nothing pushed.\n${tail(m.stdout + '\n' + m.stderr)}`);
        }
        const after = g(dir, ['rev-parse', 'HEAD']);
        if (after === before) {
          out(`${branch}: already contains origin/main; nothing to do.`);
          summary.push(`${branch}: up to date`);
          continue;
        }
        const p = git(dir, ['push', 'origin', `HEAD:refs/heads/${branch}`], { allowFail: true });
        if (p.status !== 0) fail(`Push of ${branch} failed:\n${p.stderr}`);
        out(`${branch}: merged origin/main (${after.slice(0, 7)}) and pushed.`);
        summary.push(`${branch}: merged ${after.slice(0, 7)} and pushed`);
      } finally {
        if (temp) git(repo, ['worktree', 'remove', '--force', temp], { allowFail: true });
      }
    }
  } finally {
    fs.rmSync(msgFile, { force: true });
  }
  out('\n=== Sync summary ===\n' + summary.join('\n'));
}

// ---------- archive ----------
const NL_RE = /^(\d+)\.(\d+)([a-z]*)$/i;
function idKey(id) {
  const m = NL_RE.exec(id);
  return m ? [Number(m[1]), Number(m[2]), m[3].toLowerCase()] : null;
}
function cmpKey(a, b) {
  for (let i = 0; i < 2; i++) if (a[i] !== b[i]) return a[i] - b[i];
  return a[2] < b[2] ? -1 : a[2] > b[2] ? 1 : 0;
}
const readFile = (p) => {
  const raw = fs.readFileSync(p, 'utf8');
  const crlf = (raw.match(/\r\n/g) || []).length;
  const lf = (raw.match(/\n/g) || []).length - crlf;
  const eol = crlf > lf ? '\r\n' : '\n'; // the dominant ending; a mixed file is normalised to it
  return { eol, lines: raw.split(/\r?\n/) };
};
const isBoundary = (l) => /^- \[/.test(l) || /^## /.test(l) || /^---\s*$/.test(l);
const readBlockFile = (p, what) => {
  if (!p || !fs.existsSync(p)) fail(`${what} file not found: ${p}`);
  return fs.readFileSync(p, 'utf8').replace(/^﻿/, '').split(/\r?\n/).reduce((acc, l) => (acc.push(l), acc), []);
};
const trimBlank = (arr) => {
  const a = [...arr];
  while (a.length && !a[a.length - 1].trim()) a.pop();
  while (a.length && !a[0].trim()) a.shift();
  return a;
};

function cmdArchive(repo, opts) {
  const id = opts.id;
  if (!id) fail('archive needs --id');
  const tasksPath = path.join(repo, 'tasks', 'tasks.md');
  const archPath = path.join(repo, 'tasks', 'TASKS_ARCHIVE.md');
  const row = trimBlank(readBlockFile(opts['index-row-file'], 'Index row')).filter((l) => l.startsWith('|'));
  if (row.length !== 1) fail('--index-row-file must contain exactly one table row (a line starting with "|").');
  const entry = trimBlank(readBlockFile(opts['entry-file'], 'Entry'));
  if (!entry.length || !entry[0].startsWith(`- [x] **${id} `)) fail(`--entry-file must start with "- [x] **${id} " (found: ${JSON.stringify(entry[0] || '')}).`);
  const key = idKey(id);
  if (!key) fail(`Task id ${id} is not of the form N.N[letters]; cannot sort it.`);

  // tasks.md: remove the block
  const tasksRaw = fs.readFileSync(tasksPath, 'utf8');
  const t = readFile(tasksPath);
  const starts = [];
  t.lines.forEach((l, i) => {
    if (l.startsWith(`- [ ] **${id} `) || l.startsWith(`- [/] **${id} `)) starts.push(i);
  });
  if (starts.length === 0) fail(`Task ${id} was not found in tasks/tasks.md ("- [ ] **${id} " or "- [/] **${id} ").`);
  if (starts.length > 1) fail(`Task ${id} appears ${starts.length} times in tasks/tasks.md (lines ${starts.map((i) => i + 1).join(', ')}).`);
  const s = starts[0];
  let e = s + 1;
  while (e < t.lines.length && !isBoundary(t.lines[e])) e++;
  const newTasks = [...t.lines.slice(0, s), ...t.lines.slice(e)];
  // avoid a double blank line at the join
  if (s > 0 && s < newTasks.length && !newTasks[s - 1].trim() && !newTasks[s].trim()) newTasks.splice(s, 1);

  // archive: index row and entry
  const a = readFile(archPath);
  const lines = [...a.lines];
  if (lines.some((l) => l.startsWith(`- [x] **${id} `))) fail(`TASKS_ARCHIVE.md already has an entry for ${id}.`);

  // entry first (it is below the table, so the table's indexes stay valid)
  const entries = [];
  lines.forEach((l, i) => {
    const m = /^- \[x\] \*\*(\d+\.\d+[a-z]*)/i.exec(l);
    if (m) entries.push({ i, key: idKey(m[1]) });
  });
  if (!entries.length) fail('No "- [x] **" entries found in TASKS_ARCHIVE.md.');
  const blockEnd = (i) => {
    let j = i + 1;
    while (j < lines.length && !isBoundary(lines[j])) j++;
    while (j > i + 1 && !lines[j - 1].trim()) j--;
    return j; // exclusive, trailing blanks excluded
  };
  let lastLe = null;
  for (const en of entries) if (en.key && cmpKey(en.key, key) <= 0) lastLe = en;
  if (lastLe) lines.splice(blockEnd(lastLe.i), 0, '', ...entry);
  else {
    const first = entries.find((x) => x.key) || entries[0];
    lines.splice(first.i, 0, ...entry, '');
  }

  const hi = lines.findIndex((l) => /^## Archive index/.test(l));
  if (hi < 0) fail('"## Archive index" heading not found in TASKS_ARCHIVE.md.');
  let ts = hi + 1;
  while (ts < lines.length && !lines[ts].startsWith('|')) ts++;
  let te = ts;
  while (te < lines.length && lines[te].startsWith('|')) te++;
  if (te === ts) fail('Archive index table not found.');
  let insertAt = null;
  let first = null;
  for (let i = ts; i < te; i++) {
    const m = /^\|\s*(\d+\.\d+[a-z]*)\b/i.exec(lines[i]);
    if (!m) continue;
    const k = idKey(m[1]);
    if (first === null) first = i;
    if (cmpKey(k, key) <= 0) insertAt = i + 1;
  }
  if (insertAt === null) insertAt = first ?? te;
  lines.splice(insertAt, 0, row[0]);

  const newTasksText = newTasks.join(t.eol);
  const newArchText = lines.join(a.eol);
  if (opts['dry-run']) {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'of-archive-'));
    try {
      for (const [rel, oldText, newText] of [['tasks/tasks.md', tasksRaw, newTasksText], ['tasks/TASKS_ARCHIVE.md', fs.readFileSync(archPath, 'utf8'), newArchText]]) {
        const oldF = path.join(tmp, 'old.md');
        const newF = path.join(tmp, 'new.md');
        fs.writeFileSync(oldF, oldText);
        fs.writeFileSync(newF, newText);
        const d = git(tmp, ['diff', '--no-index', '--no-color', '-U2', '--', 'old.md', 'new.md'], { allowFail: true }).stdout;
        out(d.replace(/^diff --git .*$/m, `diff --git a/${rel} b/${rel}`).replace(/^--- a\/old\.md$/m, `--- a/${rel}`).replace(/^\+\+\+ b\/new\.md$/m, `+++ b/${rel}`));
      }
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
    out('\n(dry run: nothing written)');
    return;
  }
  fs.writeFileSync(tasksPath, newTasksText);
  fs.writeFileSync(archPath, newArchText);
  out(`Archived ${id}: removed its block from tasks/tasks.md (lines ${s + 1}-${e}); added the index row and entry to tasks/TASKS_ARCHIVE.md. Nothing committed.`);
}

// ---------- main ----------
async function main() {
  const [sub, ...rest] = process.argv.slice(2);
  if (!sub || sub === '-h' || sub === '--help' || sub === 'help') {
    out(USAGE);
    return;
  }
  const { opts, pos } = parseArgs(rest);
  const repo = path.resolve(opts.repo || process.cwd());
  switch (sub) {
    case 'ci': {
      if (!pos[0]) fail('ci needs a branch name');
      checkBranchName(pos[0]);
      if (!(await ciCheck(repo, pos[0], opts['ci-json']))) process.exitCode = 1;
      break;
    }
    case 'status':
      cmdStatus(repo);
      break;
    case 'merge':
      await cmdMerge(repo, pos[0], opts);
      break;
    case 'sync':
      cmdSync(repo, pos, opts);
      break;
    case 'archive':
      cmdArchive(repo, opts);
      break;
    default:
      fail(`Unknown subcommand "${sub}".\n\n${USAGE}`);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => {
    process.stderr.write(`ERROR: ${e instanceof Fail ? e.message : e.stack || e}\n`);
    process.exit(1);
  });
}

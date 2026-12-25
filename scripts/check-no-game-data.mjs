#!/usr/bin/env node
// Fails when game data is about to enter this public repo: it belongs in the private data repo.
// Run by .githooks/pre-commit (--staged), .githooks/pre-push (--push <remote>, git's ref lines on
// stdin), and CI and `npm run verify` (--all). Node standard library only.
// Content is read from git's objects, never the working tree. Deletions are never blocked.
// GIT_* variables are kept on purpose: for `git commit -a` and `git commit <path>` git names the
// index being committed in GIT_INDEX_FILE, and that is the one to check.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const BLOCKED_DIRS = ['src/data/factions', 'src/data/factions-v2', 'src/data/factions-v3'];
// Any later or renamed copy of the unit data too: factions-v4/, factions-old/.
const FACTIONS_DIR = /^src\/data\/factions[^/]*\//;
// Folders of the data repo, and raw-data, wherever a copy of one lies. A link is committed as a
// file, so the exact names count without a `/` after them; `factions-v*` alone would take in files.
const BLOCKED_FOLDER =
  /(?:^|\/)(raw-data|10th|11th|faction-packs|factions-v\d+|factions-v[^/]*(?=\/))(?=\/|$)/;
// The app's own files in folders with those names, by exact path. Their contents are still checked.
const FOLDER_EXEMPT = new Set([
  'src/data/editions/10th/reference.ts',
  'src/data/editions/11th/reference.ts',
  'src/data/fallback/factions-v3/space-marines.json',
]);
const DATA_KEYS = /^(pointTiers|modelGroups)$/;
// The data files without either of those, by keys that one object of theirs has together.
const DATA_SHAPES = [
  // 10th/factions, the first format
  ['basePoints', 'stats', 'weapons'],
  // stat-corrections.json
  ['profileId', 'characteristic', 'bsdata', 'value'],
  // 11th/factions
  ['formatVersion', 'faction', 'units'],
];
// The 11th edition source and report files, by keys that one object of theirs has together.
const SOURCE_SHAPES = [
  // game-datacards
  ['compatibleDataVersion'],
  // 40kdc-data: records, BattleScribe catalogues as JSON, audit files, the game version list
  ['game_version'],
  ['battleScribeVersion'],
  ['entity_types', 'fan_out'],
  ['data_version', 'categories', 'modes'],
  ['kinds', 'tombstones'],
  ['dataslate', 'effective_date'],
  // reports/gaps-and-conflicts.json
  ['unitName', 'category', 'kind', 'path'],
];
// 40kdc-data's schemas name themselves by address.
const SOURCE_SCHEMA_ID = 'https://40kdc.dev/';
// For .json that doesn't parse: the keys that are enough on their own.
const DATA_KEYS_IN_TEXT = /"(pointTiers|modelGroups)"\s*:/;
const SOURCE_KEYS_IN_TEXT = /"(compatibleDataVersion|game_version|battleScribeVersion)"\s*:/;
// The fixture list, and the unit schema, which names data keys as properties.
const KEY_CHECK_EXEMPT = new Set(['src/data/units.json', 'src/data/unit.schema.json']);
const ZERO_SHA = /^0+$/;

const hasShape = (value, shapes) =>
  shapes.some((keys) => keys.every((key) => Object.hasOwn(value, key)));

const isSourceObject = (value) =>
  hasShape(value, SOURCE_SHAPES) ||
  (typeof value.$id === 'string' && value.$id.startsWith(SOURCE_SCHEMA_ID));

// chapterOverlays.json lists the units a chapter lacks; the app's fallback copy lists none.
const isDataObject = (value) =>
  hasShape(value, DATA_SHAPES) ||
  (Object.hasOwn(value, 'baseFaction') && value.excludedBaseUnitIds?.length > 0);

/** Which game data JSON text, or JSON Lines, holds, at any depth. Throws when it is neither. */
function inspect(text) {
  const found = { unit: false, source: false };
  const look = (key, value) => {
    if (DATA_KEYS.test(key)) found.unit = true;
    if (value !== null && typeof value === 'object') {
      found.unit ||= isDataObject(value);
      found.source ||= isSourceObject(value);
    }
    return value;
  };
  try {
    JSON.parse(text, look);
  } catch (error) {
    const lines = text.split('\n').filter((line) => line.trim());
    if (lines.length < 2 || !lines.every((line) => /^\s*[[{]/.test(line))) throw error;
    for (const line of lines) JSON.parse(line, look);
  }
  return found;
}

/**
 * The reason `content` is game data, or null. Whatever a file is called, it counts when all of it is
 * JSON: a copy of the data under another name. A .json file that doesn't parse is searched as text.
 */
function classifyContent(name, content) {
  const json = name.endsWith('.json');
  if (!json && !/^\s*[[{]/.test(content)) return null;
  let found;
  try {
    found = inspect(content);
  } catch {
    if (!json) return null;
    found = {
      unit: DATA_KEYS_IN_TEXT.test(content),
      source: SOURCE_KEYS_IN_TEXT.test(content),
    };
  }
  if (found.unit && !KEY_CHECK_EXEMPT.has(name))
    return 'has the keys of the 10th or 11th edition data';
  return found.source ? 'has the keys of an 11th edition source or report file' : null;
}

/**
 * Why a file is game data, or null if it isn't.
 * @param {string} filePath Repo-relative, with either kind of separator.
 * @param {() => string} readContent Only called for a file that its path doesn't decide.
 * @returns {string | null}
 */
export function classify(filePath, readContent) {
  const written = filePath.replace(/\\/g, '/').replace(/^\.\//, '');
  const name = written.toLowerCase();
  const dir = BLOCKED_DIRS.find((d) => name === d || name.startsWith(`${d}/`));
  if (dir) return `is under ${dir}/`;
  const factions = FACTIONS_DIR.exec(name);
  if (factions) return `is under ${factions[0]}`;
  const folder = FOLDER_EXEMPT.has(written) ? null : BLOCKED_FOLDER.exec(name);
  if (folder) return `is under ${folder[1]}/`;
  if (name === 'src/data/chapteroverlays.json') return 'is the generated chapter overlay data';
  if (name === 'src/data/stat-corrections.json') return 'is the hand-written stat corrections';
  if (name.endsWith('.cat') || name.endsWith('.gst')) return 'is a BattleScribe catalogue';
  return classifyContent(name, readContent());
}

function git(repo, args, input) {
  return execFileSync('git', args, {
    cwd: repo,
    input,
    maxBuffer: 1 << 30,
    stdio: ['pipe', 'pipe', 'pipe'],
  });
}

/** Decodes by byte order mark: PowerShell 5.1's `>` writes UTF-16. No mark means UTF-8. */
function decodeText(bytes) {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return bytes.toString('utf16le', 2);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) {
    // Node has no big-endian decoder: swap a copy of the whole byte pairs.
    const pairs = Buffer.from(bytes.subarray(2, bytes.length - (bytes.length % 2)));
    return pairs.swap16().toString('utf16le');
  }
  return bytes.toString('utf8').replace(/^\uFEFF/, '');
}

/** Reads many blobs with one git process. */
function readBlobs(repo, shas) {
  const blobs = new Map();
  if (shas.length === 0) return blobs;
  const out = git(repo, ['cat-file', '--batch'], `${shas.join('\n')}\n`);
  let at = 0;
  for (const sha of shas) {
    const headerEnd = out.indexOf(10, at);
    const [, type, size] = out.toString('utf8', at, headerEnd).split(' ');
    if (type !== 'blob') throw new Error(`cannot read git object ${sha}`);
    const end = headerEnd + 1 + Number(size);
    blobs.set(sha, decodeText(out.subarray(headerEnd + 1, end)));
    at = end + 1;
  }
  return blobs;
}

/** Blobs read by one git process, so that a long history isn't all held in memory at once. */
const BATCH = 200;

/** Classifies [{ path, sha }] entries and returns [{ path, reason }] for the blocked ones. */
function findBlocked(repo, entries) {
  const blocked = new Map();
  const unread = [];
  for (const entry of entries) {
    let wanted = false;
    const reason = classify(entry.path, () => {
      wanted = true;
      return '';
    });
    if (wanted) unread.push(entry);
    else if (reason) blocked.set(entry.path, reason);
  }
  for (let i = 0; i < unread.length; i += BATCH) {
    const batch = unread.slice(i, i + BATCH);
    const blobs = readBlobs(repo, [...new Set(batch.map((e) => e.sha))]);
    for (const { path: file, sha } of batch) {
      const reason = classify(file, () => blobs.get(sha) ?? '');
      if (reason) blocked.set(file, reason);
    }
  }
  return [...blocked].map(([file, reason]) => ({ path: file, reason }));
}

/** Parses `--raw -z --no-renames` output: ":<mode> <mode> <sha> <sha> <status>", then the path. */
function parseRaw(output) {
  const fields = output.toString('utf8').split('\0');
  const entries = [];
  for (let i = 0; i + 1 < fields.length; i += 1) {
    const meta = fields[i].trim();
    if (!meta.startsWith(':')) continue;
    const [, mode, , sha] = meta.split(' ');
    const file = fields[(i += 1)];
    // 160000 is a submodule: its sha is a commit, not a blob this repo publishes.
    if (mode !== '160000') entries.push({ path: file, sha });
  }
  return entries;
}

const RAW = ['--raw', '-z', '--no-renames', '--no-abbrev', '--diff-filter=d'];

export function checkStaged(repo) {
  return findBlocked(repo, parseRaw(git(repo, ['diff', '--cached', ...RAW])));
}

export function checkTracked(repo) {
  const records = git(repo, ['ls-files', '-s', '-z', '--full-name', '--', ':/'])
    .toString('utf8')
    .split('\0')
    .filter(Boolean);
  const entries = records.map((record) => {
    const tab = record.indexOf('\t');
    const [mode, sha] = record.slice(0, tab).split(' ');
    return { mode, sha, path: record.slice(tab + 1) };
  });
  return findBlocked(
    repo,
    entries.filter((e) => e.mode !== '160000')
  );
}

function hasCommit(repo, sha) {
  try {
    git(repo, ['cat-file', '-e', `${sha}^{commit}`]);
    return true;
  } catch {
    return false;
  }
}

/**
 * Checks every commit a push would publish, not just the tips, so data added in one commit and
 * deleted in the next is still caught.
 * @param {string} repo
 * @param {string} refLines pre-push stdin: "<local ref> <local sha> <remote ref> <remote sha>".
 * @param {string} [remote] Remote name; commits its tracking refs already hold are not rechecked.
 */
export function checkPush(repo, refLines, remote = 'origin') {
  const entries = [];
  for (const line of refLines.split('\n')) {
    const [, localSha, , remoteSha] = line.trim().split(/\s+/);
    if (!remoteSha || ZERO_SHA.test(localSha)) continue; // blank line, or a deleted branch
    const exclude = [`--remotes=${remote}`];
    // A new branch has no remote sha, and after someone else's push we may not have it locally.
    if (!ZERO_SHA.test(remoteSha) && hasCommit(repo, remoteSha)) exclude.push(remoteSha);
    // -m also diffs merge commits, so a file introduced while merging is seen.
    const log = ['log', '--format=', '--root', '-m', ...RAW, localSha, '--not', ...exclude, '--'];
    entries.push(...parseRaw(git(repo, log)));
  }
  return findBlocked(repo, entries);
}

export function formatBlocked(blocked) {
  return [
    'Blocked: game data must not be committed or pushed to this public repo.',
    ...blocked.map((b) => `  ${b.path}: ${b.reason}`),
    'It belongs in the private data repo (warhammerEditionData).',
  ].join('\n');
}

function main(argv) {
  const [mode, remote] = argv;
  const repo = process.cwd();
  let blocked;
  if (mode === '--staged') blocked = checkStaged(repo);
  else if (mode === '--push') blocked = checkPush(repo, fs.readFileSync(0, 'utf8'), remote);
  else if (mode === '--all') blocked = checkTracked(repo);
  else {
    console.error('Usage: node scripts/check-no-game-data.mjs --staged | --push <remote> | --all');
    return 2;
  }
  if (blocked.length > 0) {
    console.error(formatBlocked(blocked));
    return 1;
  }
  if (mode === '--all') console.log('No game data in tracked files.');
  return 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (err) {
    console.error(`Game-data check could not run: ${err instanceof Error ? err.message : err}`);
    process.exitCode = 1;
  }
}

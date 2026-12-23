#!/usr/bin/env node
// Link or unlink local 10th-edition game data from the private warhammerEditionData repo.
// Node standard library only; never deletes through a Windows directory junction.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const USAGE = `Usage: node scripts/link-data.mjs [options]

  (no flags)      Link src/data/factions-v3, src/data/chapterOverlays.json,
                  src/data/stat-corrections.json and raw-data from
                  warhammerEditionData/10th into this repository.
  --status        Report the current link state of each target.
  --unlink        Remove linked data (junctions/symlinks and the copied or hardlinked files).
  --source <dir>  Explicit path to warhammerEditionData or its 10th/ directory.
  -h, --help      Show this help text.
`;

function safeLstat(targetPath) {
  try {
    return fs.lstatSync(targetPath);
  } catch (err) {
    if (err && typeof err === 'object' && 'code' in err && err.code === 'ENOENT') {
      return null;
    }
    throw err;
  }
}

function isValidTenthDir(dir) {
  return (
    fs.existsSync(path.join(dir, 'factions-v3')) &&
    fs.existsSync(path.join(dir, 'chapterOverlays.json'))
  );
}

function normalizeCandidate(dir) {
  const resolved = path.resolve(dir);
  if (isValidTenthDir(resolved)) return resolved;
  const nested = path.join(resolved, '10th');
  if (isValidTenthDir(nested)) return nested;
  return null;
}

export function resolveDataSource(repoRoot, explicitSource) {
  const candidates = [];
  if (explicitSource) {
    candidates.push(explicitSource);
  } else {
    if (process.env.OPENFORGE_DATA_DIR) {
      candidates.push(process.env.OPENFORGE_DATA_DIR);
    }
    candidates.push(path.resolve(repoRoot, '..', 'warhammerEditionData', '10th'));
    candidates.push(
      path.resolve(repoRoot, '..', 'warhammerEditionData', 'warhammerEditionData', '10th')
    );
  }

  for (const candidate of candidates) {
    const matched = normalizeCandidate(candidate);
    if (matched) return matched;
  }

  const tried = candidates.map((c) => path.resolve(c)).join(', ');
  throw new Error(
    `Could not locate 10th-edition data (needs factions-v3/ and chapterOverlays.json). Tried: ${tried}`
  );
}

function removeDirLink(linkPath) {
  const stat = safeLstat(linkPath);
  if (!stat) return false;
  if (!stat.isSymbolicLink()) {
    throw new Error(
      `Refusing to remove non-link directory: ${linkPath}. Move or remove it manually.`
    );
  }
  if (process.platform === 'win32') {
    // rmdir without /S removes only the junction reparse point, never the target's contents.
    const r = spawnSync('cmd', ['/c', 'rmdir', linkPath.replace(/\//g, '\\')], {
      encoding: 'utf8',
    });
    if (r.status !== 0 || safeLstat(linkPath) !== null) {
      throw new Error(
        `Could not remove junction ${linkPath}: ${(r.stdout || '') + (r.stderr || '')}`.trim()
      );
    }
  } else {
    fs.unlinkSync(linkPath);
  }
  return true;
}

function createDirLink(linkPath, targetPath) {
  const existing = safeLstat(linkPath);
  if (existing) {
    if (!existing.isSymbolicLink()) {
      throw new Error(
        `Refusing to overwrite non-link path: ${linkPath}. Move or remove it manually.`
      );
    }
    removeDirLink(linkPath);
  }
  fs.mkdirSync(path.dirname(linkPath), { recursive: true });
  const type = process.platform === 'win32' ? 'junction' : 'dir';
  fs.symlinkSync(path.resolve(targetPath), path.resolve(linkPath), type);
}

function linkSingleFile(linkPath, targetPath) {
  const existing = safeLstat(linkPath);
  if (existing) {
    if (existing.isDirectory() && !existing.isSymbolicLink()) {
      throw new Error(`Refusing to overwrite directory: ${linkPath}.`);
    }
    fs.unlinkSync(linkPath);
  }
  fs.mkdirSync(path.dirname(linkPath), { recursive: true });
  try {
    fs.linkSync(targetPath, linkPath);
    return 'hardlink';
  } catch (err) {
    const code = err && typeof err === 'object' && 'code' in err ? err.code : '';
    if (code === 'EXDEV' || code === 'EPERM') {
      fs.copyFileSync(targetPath, linkPath);
      return 'copy';
    }
    throw err;
  }
}

function removeFileLink(filePath) {
  const stat = safeLstat(filePath);
  if (!stat) return false;
  if (stat.isDirectory() && !stat.isSymbolicLink()) {
    throw new Error(`Refusing to remove directory: ${filePath}.`);
  }
  fs.unlinkSync(filePath);
  return true;
}

export function linkData(repoRoot, explicitSource) {
  const root = path.resolve(repoRoot);
  const sourceDir = resolveDataSource(root, explicitSource);
  const actions = [];

  const factionsTarget = path.join(sourceDir, 'factions-v3');
  const factionsLink = path.join(root, 'src', 'data', 'factions-v3');
  createDirLink(factionsLink, factionsTarget);
  actions.push({ path: 'src/data/factions-v3', kind: 'junction', target: factionsTarget });

  const overlaysTarget = path.join(sourceDir, 'chapterOverlays.json');
  const overlaysLink = path.join(root, 'src', 'data', 'chapterOverlays.json');
  const overlayKind = linkSingleFile(overlaysLink, overlaysTarget);
  actions.push({
    path: 'src/data/chapterOverlays.json',
    kind: overlayKind,
    target: overlaysTarget,
  });

  // Hand-written parser input (task 19.30). A source without it leaves none behind here, so the
  // parser says it is missing instead of reading another source's copy.
  const correctionsTarget = path.join(sourceDir, 'stat-corrections.json');
  const correctionsLink = path.join(root, 'src', 'data', 'stat-corrections.json');
  if (fs.existsSync(correctionsTarget)) {
    const kind = linkSingleFile(correctionsLink, correctionsTarget);
    actions.push({ path: 'src/data/stat-corrections.json', kind, target: correctionsTarget });
  } else {
    removeFileLink(correctionsLink);
  }

  const rawTarget = path.join(sourceDir, 'raw-data');
  const rawLink = path.join(root, 'raw-data');
  if (fs.existsSync(rawTarget)) {
    createDirLink(rawLink, rawTarget);
    actions.push({ path: 'raw-data', kind: 'junction', target: rawTarget });
  }

  return { sourceDir, actions };
}

export function unlinkData(repoRoot) {
  const root = path.resolve(repoRoot);
  const removed = [];

  for (const rel of ['src/data/factions-v3', 'raw-data']) {
    const full = path.join(root, rel);
    if (removeDirLink(full)) removed.push(rel);
  }

  for (const rel of ['src/data/chapterOverlays.json', 'src/data/stat-corrections.json']) {
    if (removeFileLink(path.join(root, rel))) removed.push(rel);
  }

  return { removed };
}

export function getLinkStatus(repoRoot) {
  const root = path.resolve(repoRoot);
  const describe = (rel) => {
    const full = path.join(root, rel);
    const stat = safeLstat(full);
    if (!stat) return { path: rel, state: 'missing' };
    if (stat.isSymbolicLink()) {
      return { path: rel, state: 'linked', target: fs.readlinkSync(full) };
    }
    return { path: rel, state: stat.isDirectory() ? 'directory' : 'file' };
  };

  return [
    describe('src/data/factions-v3'),
    describe('src/data/chapterOverlays.json'),
    describe('src/data/stat-corrections.json'),
    describe('raw-data'),
  ];
}

function parseCliArgs(argv) {
  let mode = 'link';
  let source;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '-h' || arg === '--help') mode = 'help';
    else if (arg === '--status') mode = 'status';
    else if (arg === '--unlink') mode = 'unlink';
    else if (arg === '--source') {
      if (i + 1 >= argv.length) throw new Error('Option --source requires a directory path.');
      source = argv[i + 1];
      i += 1;
    } else {
      throw new Error(`Unknown option: ${arg}`);
    }
  }
  return { mode, source };
}

function main() {
  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const { mode, source } = parseCliArgs(process.argv.slice(2));
  if (mode === 'help') {
    process.stdout.write(USAGE);
    return;
  }
  if (mode === 'status') {
    for (const entry of getLinkStatus(repoRoot)) {
      const suffix = entry.target ? ` -> ${entry.target}` : '';
      process.stdout.write(`${entry.path}: ${entry.state}${suffix}\n`);
    }
    return;
  }
  if (mode === 'unlink') {
    const { removed } = unlinkData(repoRoot);
    if (removed.length === 0) {
      process.stdout.write('No linked data to remove.\n');
    } else {
      process.stdout.write(`Unlinked: ${removed.join(', ')}\n`);
    }
    return;
  }
  const { sourceDir, actions } = linkData(repoRoot, source);
  process.stdout.write(`Linked 10th-edition data from ${sourceDir}\n`);
  for (const action of actions) {
    process.stdout.write(`  ${action.path} (${action.kind}) -> ${action.target}\n`);
  }
}

const isDirectRun =
  process.argv[1] !== undefined &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isDirectRun) {
  try {
    main();
  } catch (err) {
    process.stderr.write(`ERROR: ${err instanceof Error ? err.message : String(err)}\n`);
    process.exit(1);
  }
}

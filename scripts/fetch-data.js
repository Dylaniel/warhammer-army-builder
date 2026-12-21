'use strict';

const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const DEFAULT_TARGET_DIR = 'raw-data';
const DEFAULT_REPO_URL = 'https://github.com/BSData/wh40k-10e.git';

/**
 * @typedef {Object} FetchDataOptions
 * @property {string} [targetDir='raw-data'] Destination directory for BSData files.
 * @property {string} [repoUrl='https://github.com/BSData/wh40k-10e.git'] Git repository URL to clone.
 * @property {(repoUrl: string, destDir: string) => void} [cloneFn] Optional clone implementation.
 */

/**
 * @typedef {Object} FetchDataResult
 * @property {string} targetDir Resolved path to the populated target directory.
 * @property {boolean} replaced Whether an existing target directory was replaced.
 */

/**
 * @param {string} targetPath
 * @returns {fs.Stats | null}
 */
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

/**
 * Returns true if `dir` exists and contains at least one `.cat` or `.gst` file.
 * @param {string} dir
 * @returns {boolean}
 */
function hasBsdataFiles(dir) {
  if (!dir || typeof dir !== 'string') {
    return false;
  }
  try {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    return entries.some(
      (entry) => entry.isFile() && (entry.name.endsWith('.cat') || entry.name.endsWith('.gst'))
    );
  } catch {
    return false;
  }
}

/**
 * @param {string} dir
 * @returns {void}
 */
function cleanupDirQuietly(dir) {
  try {
    fs.rmSync(dir, { recursive: true, force: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.warn(`Warning: Failed to remove temporary directory "${dir}": ${message}`);
  }
}

/**
 * @param {string} parentDir
 * @returns {string}
 */
function uniqueBackupPath(parentDir) {
  const base = path.join(parentDir, `.raw-data-old-${Date.now()}-${process.pid}`);
  if (safeLstat(base) === null) {
    return base;
  }
  let counter = 1;
  while (safeLstat(`${base}-${counter}`) !== null) {
    counter += 1;
  }
  return `${base}-${counter}`;
}

/**
 * @param {string} repoUrl
 * @param {string} destDir
 * @returns {void}
 */
function defaultClone(repoUrl, destDir) {
  execFileSync('git', ['clone', '--depth', '1', repoUrl, destDir], { stdio: 'inherit' });
}

/**
 * Safely clones BSData into a sibling temporary directory, validates `.cat`/`.gst`
 * files exist, and swaps into `targetDir` without deleting an existing directory
 * until replacement data is ready.
 *
 * @param {FetchDataOptions} [options]
 * @returns {FetchDataResult}
 */
function fetchData(options = {}) {
  const {
    targetDir = DEFAULT_TARGET_DIR,
    repoUrl = DEFAULT_REPO_URL,
    cloneFn = defaultClone,
  } = options;

  if (typeof targetDir !== 'string' || targetDir.trim() === '') {
    throw new Error('targetDir must be a non-empty path.');
  }

  const resolvedTarget = path.resolve(targetDir);
  const parentDir = path.dirname(resolvedTarget);
  if (parentDir === resolvedTarget) {
    throw new Error(`Refusing to use filesystem root "${resolvedTarget}" as targetDir.`);
  }

  const existingStat = safeLstat(resolvedTarget);
  if (existingStat !== null) {
    if (existingStat.isSymbolicLink()) {
      throw new Error(
        `Refusing to modify "${targetDir}" because it is a symbolic link or junction.`
      );
    }
    if (!existingStat.isDirectory()) {
      throw new Error(`Refusing to overwrite "${targetDir}" because it is not a directory.`);
    }
  }

  fs.mkdirSync(parentDir, { recursive: true });
  const tempDir = fs.mkdtempSync(path.join(parentDir, '.raw-data-fetch-'));
  const preservedNote = existingStat !== null ? ` Existing "${targetDir}" was preserved.` : '';

  try {
    cloneFn(repoUrl, tempDir);
  } catch (err) {
    cleanupDirQuietly(tempDir);
    const message = err instanceof Error ? err.message : String(err);
    throw new Error(
      `Failed to clone BSData repository from "${repoUrl}": ${message}.${preservedNote}`
    );
  }

  if (!hasBsdataFiles(tempDir)) {
    cleanupDirQuietly(tempDir);
    throw new Error(`Cloned repository does not contain any .cat or .gst files.${preservedNote}`);
  }

  if (existingStat === null) {
    try {
      fs.renameSync(tempDir, resolvedTarget);
    } catch (err) {
      cleanupDirQuietly(tempDir);
      throw err;
    }
    return { targetDir: resolvedTarget, replaced: false };
  }

  const backupDir = uniqueBackupPath(parentDir);
  try {
    fs.renameSync(resolvedTarget, backupDir);
  } catch (err) {
    cleanupDirQuietly(tempDir);
    const message = err instanceof Error ? err.message : String(err);
    throw new Error(
      `Failed to move existing "${targetDir}" to backup "${backupDir}": ${message}.${preservedNote}`
    );
  }

  try {
    fs.renameSync(tempDir, resolvedTarget);
  } catch (err) {
    try {
      fs.renameSync(backupDir, resolvedTarget);
    } catch (restoreErr) {
      const restoreMessage = restoreErr instanceof Error ? restoreErr.message : String(restoreErr);
      console.error(
        `CRITICAL: Failed to restore "${targetDir}" from backup "${backupDir}": ${restoreMessage}`
      );
    }
    cleanupDirQuietly(tempDir);
    const message = err instanceof Error ? err.message : String(err);
    throw new Error(`Failed to move new data into "${targetDir}": ${message}`);
  }

  try {
    fs.rmSync(backupDir, { recursive: true, force: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.warn(
      `Warning: Updated "${targetDir}", but could not remove backup directory "${backupDir}": ${message}`
    );
  }

  return { targetDir: resolvedTarget, replaced: true };
}

const FORCE_FLAG = '--force-live-fetch';

const REFUSAL = [
  'Refusing to fetch: the upstream BSData repositories were removed by a DMCA notice in',
  'November 2026. The pinned snapshot in the private data repo (linked here as raw-data/ by',
  '`npm run link:data`) may be the only usable copy, so it must not be overwritten.',
  `To fetch from upstream anyway, run: node scripts/fetch-data.js ${FORCE_FLAG}`,
].join('\n');

/**
 * The command-line entry point. Without the flag it stops before touching the network or disk.
 *
 * @param {string[]} argv
 * @param {FetchDataOptions} [options]
 * @returns {number} Exit code.
 */
function runCli(argv, options = {}) {
  if (!argv.includes(FORCE_FLAG)) {
    console.error(REFUSAL);
    return 1;
  }
  console.log('Fetching 10th-edition BSData...');
  try {
    fetchData(options);
    console.log('Data successfully cloned into raw-data/');
    return 0;
  } catch (error) {
    console.error('Failed to fetch data:', error instanceof Error ? error.message : error);
    return 1;
  }
}

if (require.main === module) {
  process.exitCode = runCli(process.argv.slice(2));
}

module.exports = {
  fetchData,
  hasBsdataFiles,
  runCli,
};

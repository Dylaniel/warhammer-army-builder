// The hand-off hook: from a session's fifth compaction, it tells the orchestrator to hand its work
// to a fresh session (.agents/ORCHESTRATOR.md, "Session start"; owner decision 2026-12-25). This
// file holds what both tools share (limit, message, counting, temp folder) and Claude Code's hook
// (`.claude/settings.json`); session-handoff-antigravity.mjs is Antigravity's.
//
// It can never disturb a session: it always exits 0 (exit code 2 would block the compaction), prints
// nothing on PreCompact (that text would steer the summary), and stays silent on anything it can't
// read.
//
// The transcript (one JSON object a line) gets a `compact_boundary` line per compaction. Claude
// Code's docs don't say whether that line is written before SessionStart runs, so PreCompact saves
// "this will be compaction number n+1" in the temp folder, and SessionStart takes the larger of that
// and the transcript's own count.
//
// Accepted limit: if a compaction is announced but then fails or is cancelled, the saved number is
// one too high, so after a resume the message can come one compaction early.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const AUTO_COMPACTION_LIMIT = 5;
const MARKER = 'compact_boundary';

/**
 * Whether a transcript line records an automatic compaction of the main session: not a mention of
 * one, and not a sub-agent's (its lines carry `isSidechain: true`; a line without the field counts).
 */
export function isAutoBoundary(line) {
  if (!line.includes(MARKER)) return false;
  try {
    const entry = JSON.parse(line);
    return (
      entry?.type === 'system' &&
      entry.subtype === MARKER &&
      entry.compactMetadata?.trigger === 'auto' &&
      entry.isSidechain !== true
    );
  } catch {
    return false;
  }
}

/** The number PreCompact saved, or 0 when the text is no such number. */
export function parseSavedCount(text) {
  return /^\d{1,6}$/.test(text.trim()) ? Number(text.trim()) : 0;
}

/** The session id comes from outside, so only its hash names the file. */
export function stateFileName(sessionId) {
  if (typeof sessionId !== 'string' || sessionId === '') return null;
  return `${createHash('sha256').update(sessionId).digest('hex')}.txt`;
}

/** What to tell Claude, or null below the limit. */
export function handoffMessage(transcriptCount, savedCount = 0) {
  const count = Math.max(transcriptCount, savedCount);
  if (count < AUTO_COMPACTION_LIMIT) return null;
  return (
    `This session has compacted by itself ${count} times. The owner wants its work handed off ` +
    'to a fresh session at the next clean point. The "Hand off after five auto compactions" ' +
    'part of .agents/ORCHESTRATOR.md says how.'
  );
}

/** The file's lines, one at a time: a transcript is tens of megabytes. */
async function* readLines(file) {
  if (!fs.statSync(file).isFile()) throw new Error('the transcript is not a file');
  // Pieces of an unfinished line are kept apart, so a very long line is joined only once.
  let pieces = [];
  for await (const chunk of fs.createReadStream(file, { encoding: 'utf8' })) {
    let start = 0;
    for (let end = chunk.indexOf('\n'); end >= 0; end = chunk.indexOf('\n', start)) {
      pieces.push(chunk.slice(start, end));
      yield pieces.join('');
      pieces = [];
      start = end + 1;
    }
    pieces.push(chunk.slice(start));
  }
  yield pieces.join('');
}

/** How many lines of the file `isCompaction` accepts: by default Claude Code's automatic ones. */
export async function countInTranscript(file, isCompaction = isAutoBoundary) {
  if (typeof file !== 'string' || file === '') throw new Error('no transcript path');
  let count = 0;
  for await (const line of readLines(file)) if (isCompaction(line)) count += 1;
  return count;
}

export const stateDir = () => path.join(os.tmpdir(), 'openforge-handoff');

function readSavedCount(file) {
  try {
    return parseSavedCount(fs.readFileSync(file, 'utf8'));
  } catch {
    return 0;
  }
}

/** One hook call: the parsed input in, the text for stdout out. Throws on what it can't do. */
export async function respond(input, stateDir) {
  // A sub-agent's compactions are its own affair.
  if (input?.agent_id != null) return '';
  const event = input?.hook_event_name;
  const beforeAuto = event === 'PreCompact' && input.trigger !== 'manual';
  const afterwards = event === 'SessionStart' && ['compact', 'resume'].includes(input.source);
  if (!beforeAuto && !afterwards) return '';

  const name = stateFileName(input.session_id);
  const stateFile = name && path.join(stateDir, name);
  const count = await countInTranscript(input.transcript_path);

  if (beforeAuto) {
    if (stateFile) {
      fs.mkdirSync(stateDir, { recursive: true });
      fs.writeFileSync(stateFile, String(count + 1));
    }
    return '';
  }

  const message = handoffMessage(count, stateFile ? readSavedCount(stateFile) : 0);
  if (!message) return '';
  return JSON.stringify({
    hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: message },
  });
}

async function main() {
  process.stdout.on('error', () => {});
  try {
    let text = '';
    process.stdin.setEncoding('utf8');
    for await (const chunk of process.stdin) text += chunk;
    const input = JSON.parse(text.replace(/^\uFEFF/, ''));
    process.stdout.write(await respond(input, stateDir()));
  } catch (error) {
    process.stderr.write(`session-handoff: skipped (${error?.code ?? error?.name ?? 'error'})\n`);
  }
}

/** True when node was started on this file. Real paths, so a drive letter's case can't differ. */
function isEntryPoint() {
  try {
    const real = fs.realpathSync.native;
    return real(process.argv[1]) === real(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (isEntryPoint()) await main();

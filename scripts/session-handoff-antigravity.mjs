// Antigravity's PreInvocation hook (.agents/hooks.json) for the hand-off in session-handoff.mjs,
// which holds the limit, the decision and the message. Here is only what differs in this tool.
//
// It runs before every model call, so the message goes out once per compaction: the count last
// announced is saved per conversation, and when that can't be read or saved it says nothing. It
// always exits 0 with JSON, {} when there is nothing to say. It runs on load, because hooks.json
// imports it. Confirmed live 2026-12-26 (Antigravity hub-2.43.1): PreInvocation delivers
// `rootConversationId` and `transcriptPath` (`transcript_full.jsonl`), `CHECKPOINT` lines match,
// sub-agents return `{}`, and `injectSteps` reaches the model.
//
// Accepted limit: the whole log is read before every model call. Measured: about 0.2 s for the
// largest of 130 real logs (4 MB), about 1 s at 20 MB. If logs grow, save the byte offset and read
// only what was added.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  countInTranscript,
  handoffMessage,
  parseSavedCount,
  stateDir,
  stateFileName,
} from './session-handoff.mjs';

/**
 * Whether a transcript line records a compaction. The log doesn't say which were automatic. A
 * "CHECKPOINT 0" in the first ten steps stands at the start of a session and compacts nothing.
 */
function isCompaction(line) {
  if (!line.includes('CHECKPOINT')) return false;
  try {
    const entry = JSON.parse(line);
    if (entry?.type !== 'CHECKPOINT') return false;
    return !(entry.step_index < 10 && /^\s*\{\{ CHECKPOINT 0\b/.test(entry.content));
  } catch {
    return false;
  }
}

/** The count last announced; 0 before the first time. Throws when it can't be read. */
function readAnnounced(file) {
  try {
    return parseSavedCount(fs.readFileSync(file, 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return 0;
    throw error;
  }
}

async function respond(input, folder) {
  const { conversationId, rootConversationId, transcriptPath } = input;
  // A sub-agent's compactions are its own affair.
  if (rootConversationId && rootConversationId !== conversationId) return {};
  const name = stateFileName(conversationId);
  if (!name) return {};
  const transcript = String(transcriptPath).startsWith('file://')
    ? fileURLToPath(transcriptPath)
    : transcriptPath;
  const count = await countInTranscript(transcript, isCompaction);
  const message = handoffMessage(count);
  if (!message) return {};

  const file = path.join(folder, `antigravity-${name}`);
  fs.mkdirSync(folder, { recursive: true });
  if (readAnnounced(file) >= count) return {};
  // Saved first: if this throws, nothing is said.
  fs.writeFileSync(file, String(count));
  return { injectSteps: [{ systemMessage: { systemMessage: message } }] };
}

async function main() {
  process.stdout.on('error', () => {});
  let answer = {};
  try {
    let text = '';
    for await (const chunk of process.stdin.setEncoding('utf8')) text += chunk;
    answer = await respond(JSON.parse(text.replace(/^\uFEFF/, '')), stateDir());
  } catch (error) {
    process.stderr.write(`session-handoff: skipped (${error?.code ?? error?.name ?? 'error'})\n`);
  }
  process.stdout.write(JSON.stringify(answer));
}

await main();

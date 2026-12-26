// Antigravity's hand-off hook as the tool runs it: a child process with JSON on stdin, also through
// the command in .agents/hooks.json. Every transcript here is made up and lives in a temp folder.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { handoffMessage, stateFileName } from './session-handoff.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, 'session-handoff-antigravity.mjs');
// Starting a process can take seconds on a busy machine.
const LIMIT_MS = 30_000;
vi.setConfig({ testTimeout: LIMIT_MS });

let root = '';
beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'handoff-ag-test-'));
});
afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

const line = (step_index: number, type: string, content: string) =>
  JSON.stringify({ step_index, source: 'SYSTEM', type, status: 'DONE', content });
const compactions = (count: number) =>
  Array.from({ length: count }, (_, i) =>
    line(100 * (i + 1), 'CHECKPOINT', i % 2 ? '{{ CHECKPOINT 4 }}' : '# Resuming from a compaction')
  );

function transcript(lines: string[]) {
  const file = path.join(root, 'transcript.jsonl');
  fs.writeFileSync(file, lines.map((text) => `${text}\n`).join(''));
  return file;
}

const call = (file: string, extra: object = {}) => ({
  hookEventName: 'PreInvocation',
  conversationId: 'made-up-conversation',
  rootConversationId: 'made-up-conversation',
  transcriptPath: file,
  ...extra,
});

function exec(command: string, args: string[], input: string, temp: string, more: object = {}) {
  const env = { ...process.env, TEMP: temp, TMP: temp, TMPDIR: temp };
  const result = spawnSync(command, args, {
    input,
    env,
    encoding: 'utf8',
    timeout: LIMIT_MS,
    ...more,
  });
  expect(result.status).toBe(0);
  return result;
}
const run = (input: object, temp = root) =>
  JSON.parse(exec(process.execPath, [script], JSON.stringify(input), temp).stdout);

const hit = (count: number) => ({
  injectSteps: [{ systemMessage: { systemMessage: handoffMessage(count) } }],
});
const announcedFile = () =>
  path.join(root, 'openforge-handoff', `antigravity-${stateFileName('made-up-conversation')}`);

describe('session-handoff-antigravity.mjs', () => {
  it('prints {} at 4 compactions and the message at 5, in the exact shape', () => {
    expect(run(call(transcript(compactions(4))))).toEqual({});
    expect(fs.existsSync(path.join(root, 'openforge-handoff'))).toBe(false);
    expect(run(call(transcript(compactions(5))))).toEqual(hit(5));
    expect(hit(5).injectSteps[0].systemMessage.systemMessage).toContain('5 times');
  });

  it('speaks once per compaction', () => {
    expect(run(call(transcript(compactions(5))))).toEqual(hit(5));
    expect(run(call(transcript(compactions(5))))).toEqual({});
    expect(run(call(transcript(compactions(6))))).toEqual(hit(6));
    expect(run(call(transcript(compactions(6))))).toEqual({});
    expect(fs.readFileSync(announcedFile(), 'utf8')).toBe('6');
  });

  it('counts only checkpoint lines, not a mention or CHECKPOINT 0 at the start', () => {
    const others = [
      line(7, 'CHECKPOINT', '{{ CHECKPOINT 0 }}\nnothing yet'),
      line(20, 'USER_INPUT', 'what is a "type":"CHECKPOINT" line? {{ CHECKPOINT 2 }}'),
      '{"type":"CHECKPOINT", broken',
      '',
      '"CHECKPOINT"',
    ];
    expect(run(call(transcript([...others, ...compactions(4)])))).toEqual({});
    expect(run(call(transcript([...others, ...compactions(5)])))).toEqual(hit(5));
  });

  it('counts a CHECKPOINT 0 after the first ten steps', () => {
    const late = line(10, 'CHECKPOINT', '{{ CHECKPOINT 0 }}');
    expect(run(call(transcript([late, ...compactions(4)])))).toEqual(hit(5));
  });

  it('reads a transcript named as a file URL', () => {
    const file = transcript(compactions(5));
    expect(run(call(new URL(`file:///${file.replace(/\\/g, '/')}`).href))).toEqual(hit(5));
  });

  it('ignores a sub-agent', () => {
    const file = transcript(compactions(8));
    expect(run(call(file, { conversationId: 'a-sub-agent' }))).toEqual({});
    expect(fs.existsSync(path.join(root, 'openforge-handoff'))).toBe(false);
  });

  it('handles the full 11-key live PreInvocation payload for main and sub-agent', () => {
    const file = path.join(root, 'logs', 'transcript_full.jsonl');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, compactions(5).map((text) => `${text}\n`).join(''));
    const livePayload = {
      artifactDirectoryPath: path.join(root, 'brain', 'main-conv'),
      conversationId: 'main-conv',
      cwd: root,
      hookEventName: 'PreInvocation',
      initialNumSteps: 0,
      invocationNum: 1,
      lastUserInput: 'continue',
      modelName: 'gemini-4-hydrogen',
      rootConversationId: 'main-conv',
      transcriptPath: file,
      workspacePaths: [root],
    };
    expect(run({ ...livePayload, conversationId: 'sub-conv' })).toEqual({});
    expect(fs.existsSync(path.join(root, 'openforge-handoff'))).toBe(false);
    expect(run(livePayload)).toEqual(hit(5));
  });

  it.each(['../../escaped', 'C:\\x', 'n'.repeat(999)])('keeps the file for id %j inside', (id) => {
    const file = transcript(compactions(5));
    expect(run(call(file, { conversationId: id, rootConversationId: id }))).toEqual(hit(5));
    expect(fs.readdirSync(path.join(root, 'openforge-handoff'))).toEqual([
      `antigravity-${stateFileName(id)}`,
    ]);
    expect(fs.readdirSync(root).sort()).toEqual(['openforge-handoff', 'transcript.jsonl']);
  });

  it('says nothing without a conversation id or a readable transcript', () => {
    const file = transcript(compactions(8));
    expect(run(call(file, { conversationId: undefined, rootConversationId: undefined }))).toEqual(
      {}
    );
    expect(run(call(path.join(root, 'none.jsonl')))).toEqual({});
    expect(run(call(root))).toEqual({});
  });

  it('says nothing when the temp folder cannot be written', () => {
    const notAFolder = path.join(root, 'file');
    fs.writeFileSync(notAFolder, '');
    expect(run(call(transcript(compactions(8))), notAFolder)).toEqual({});
  });

  it('says nothing when the announced count cannot be read', () => {
    fs.mkdirSync(announcedFile(), { recursive: true });
    expect(run(call(transcript(compactions(8))))).toEqual({});
  });

  it.each(['', 'not json', 'null', '{"conversationId":'])('prints {} on stdin %j', (input) => {
    const result = exec(process.execPath, [script], input, root);
    expect(result.stdout).toBe('{}');
    expect(result.stderr).toMatch(/^session-handoff: skipped/);
  });

  // Antigravity starts the command with cmd in .agents/; seen nowhere else, so both are tried.
  it.each(['.agents', '.'])('is found by the command in hooks.json, started in %s', (folder) => {
    const repo = path.resolve(here, '..');
    const hooks = JSON.parse(fs.readFileSync(path.join(repo, '.agents/hooks.json'), 'utf8'));
    const [{ command }] = hooks['openforge-handoff'].PreInvocation;
    const input = `\uFEFF${JSON.stringify(call(transcript(compactions(5))))}`;
    const cwd = path.join(repo, folder);
    const result = exec(command, [], input, root, { cwd, shell: true });
    expect(JSON.parse(result.stdout)).toEqual(hit(5));
  });
});

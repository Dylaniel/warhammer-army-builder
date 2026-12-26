// The hook's functions, and the script as Claude Code runs it: a child process with JSON on stdin.
// Every transcript here is made up and lives in a temp folder.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  AUTO_COMPACTION_LIMIT,
  countInTranscript,
  handoffMessage,
  isAutoBoundary,
  parseSavedCount,
  respond,
  stateFileName,
} from './session-handoff.mjs';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), 'session-handoff.mjs');
// Starting a process can take seconds on a busy machine.
const LIMIT_MS = 30_000;
vi.setConfig({ testTimeout: LIMIT_MS });

let root = '';
let stateDir = '';

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'handoff-test-'));
  stateDir = path.join(root, 'openforge-handoff');
});
afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

const boundary = (trigger: string) =>
  JSON.stringify({ type: 'system', subtype: 'compact_boundary', compactMetadata: { trigger } });
const autos = (count: number) => Array.from({ length: count }, () => boundary('auto'));
const mention = JSON.stringify({
  type: 'user',
  message: { content: `what is a compact_boundary? ${boundary('auto')}` },
});
// An automatic boundary with its isSidechain field set to `value` (undefined: no field at all).
const autoWithSidechain = (value: boolean | undefined) =>
  JSON.stringify({ ...JSON.parse(boundary('auto')), isSidechain: value });

function transcript(lines: string[]) {
  const file = path.join(root, 'transcript.jsonl');
  fs.writeFileSync(file, lines.map((line) => `${line}\n`).join(''));
  return file;
}

const start = (file: string, extra: object = {}) => ({
  hook_event_name: 'SessionStart',
  source: 'compact',
  session_id: 'made-up-session',
  transcript_path: file,
  ...extra,
});
const before = (file: string, extra: object = {}) => ({
  hook_event_name: 'PreCompact',
  trigger: 'auto',
  session_id: 'made-up-session',
  transcript_path: file,
  ...extra,
});

function save(text: string, sessionId = 'made-up-session') {
  fs.mkdirSync(stateDir, { recursive: true });
  fs.writeFileSync(path.join(stateDir, String(stateFileName(sessionId))), text);
}
const saved = () =>
  fs.readFileSync(path.join(stateDir, String(stateFileName('made-up-session'))), 'utf8');
const context = (stdout: string): string =>
  JSON.parse(stdout).hookSpecificOutput.additionalContext;

describe('counting', () => {
  it('counts only automatic boundaries', async () => {
    const lines = [
      boundary('auto'),
      boundary('manual'),
      mention,
      '{"type":"system","subtype":"compact_boundary", broken',
      '',
      'null',
      '"compact_boundary"',
      JSON.stringify({ type: 'user', subtype: 'compact_boundary' }),
      boundary('auto'),
    ];
    await expect(countInTranscript(transcript(lines))).resolves.toBe(2);
  });

  it.each([
    [true, false],
    [false, true],
    [undefined, true],
  ])('isSidechain %j: counts %j', (value, counts) => {
    expect(isAutoBoundary(autoWithSidechain(value))).toBe(counts);
  });

  it('reads a file with very long lines and no final newline', async () => {
    const long = JSON.stringify({ type: 'user', text: 'x'.repeat(300_000) });
    const longBoundary = JSON.stringify({
      ...JSON.parse(boundary('auto')),
      padding: 'y'.repeat(300_000),
    });
    const file = path.join(root, 'long.jsonl');
    fs.writeFileSync(file, `${long}\r\n${longBoundary}\r\n\r\n${boundary('auto')}`);
    await expect(countInTranscript(file)).resolves.toBe(2);
  });

  it('takes only digits from the saved file', () => {
    expect(parseSavedCount(' 5\n')).toBe(5);
    for (const text of ['', 'x', '-4', '4.5', '1e9', '9999999999'])
      expect(parseSavedCount(text)).toBe(0);
  });
});

describe('deciding', () => {
  it('speaks from the fifth compaction on', () => {
    expect(AUTO_COMPACTION_LIMIT).toBe(5);
    expect(handoffMessage(4, 0)).toBeNull();
    expect(handoffMessage(5, 0)).toMatch(/compacted by itself 5 times/);
    expect(handoffMessage(0, 5)).toMatch(/5 times/);
    expect(handoffMessage(7, 5)).toMatch(/7 times/);
    expect(handoffMessage(5, 0)).toContain('"Hand off after five auto compactions"');
    expect(handoffMessage(5, 0)).toContain('.agents/ORCHESTRATOR.md');
  });
});

describe('respond', () => {
  it('is silent at 4 and speaks at 5, on compact and on resume', async () => {
    expect(await respond(start(transcript(autos(4))), stateDir)).toBe('');
    const file = transcript([...autos(5), boundary('manual'), mention, '{broken', '']);
    expect(context(await respond(start(file), stateDir))).toMatch(/5 times/);
    expect(context(await respond(start(file, { source: 'resume' }), stateDir))).toMatch(/5 times/);
  });

  it('does not count manual compactions', async () => {
    const file = transcript([...autos(4), boundary('manual'), boundary('manual'), mention]);
    expect(await respond(start(file), stateDir)).toBe('');
  });

  it('does not count a sub-agent boundary: 4 main plus 1 sidechain stay silent', async () => {
    const file = transcript([...autos(4), autoWithSidechain(true)]);
    expect(await respond(start(file), stateDir)).toBe('');
    // A main boundary with isSidechain false is still counted.
    const fifth = transcript([...autos(4), autoWithSidechain(true), autoWithSidechain(false)]);
    expect(context(await respond(start(fifth), stateDir))).toMatch(/5 times/);
  });

  it('saves the number of the coming compaction, and prints nothing', async () => {
    const file = transcript([...autos(4), boundary('manual')]);
    expect(await respond(before(file), stateDir)).toBe('');
    expect(saved()).toBe('5');
    // The boundary line may not be written yet when the session starts again.
    expect(context(await respond(start(file), stateDir))).toMatch(/5 times/);
  });

  it('saves nothing before a manual compaction', async () => {
    const file = transcript(autos(4));
    expect(await respond(before(file, { trigger: 'manual' }), stateDir)).toBe('');
    expect(fs.existsSync(stateDir)).toBe(false);
  });

  it.each([
    ['ahead of the transcript', 4, '5', 5],
    ['behind the transcript', 6, '2', 6],
    ['damaged', 5, '\u0000garbage', 5],
    ['missing', 5, null, 5],
  ])('takes the larger number when the saved one is %s', async (_, inFile, text, expected) => {
    if (text !== null) save(text);
    const output = await respond(start(transcript(autos(inFile))), stateDir);
    expect(context(output)).toContain(` ${expected} times`);
  });

  it('is silent below the limit with a damaged saved number', async () => {
    save('99 bottles');
    expect(await respond(start(transcript(autos(4))), stateDir)).toBe('');
  });

  it('ignores a sub-agent', async () => {
    const file = transcript(autos(8));
    expect(await respond(start(file, { agent_id: 'a1' }), stateDir)).toBe('');
    expect(await respond(before(file, { agent_id: 'a1' }), stateDir)).toBe('');
    expect(fs.existsSync(stateDir)).toBe(false);
  });

  it.each([
    { source: 'startup' },
    { source: 'clear' },
    { source: 'fork' },
    { hook_event_name: 'Stop' },
    { hook_event_name: undefined },
  ])('is silent on %j', async (extra) => {
    expect(await respond(start(transcript(autos(8)), extra), stateDir)).toBe('');
    expect(fs.existsSync(stateDir)).toBe(false);
  });

  it.each(['../../escaped', '..\\..\\escaped', '/etc/passwd', 'C:\\x', 'a\u0000b', 'n'.repeat(999)])(
    'keeps the file for session id %j in its folder',
    async (sessionId) => {
      expect(stateFileName(sessionId)).toMatch(/^[0-9a-f]{64}\.txt$/);
      const file = transcript(autos(4));
      await respond(before(file, { session_id: sessionId }), stateDir);
      expect(fs.readdirSync(stateDir)).toEqual([stateFileName(sessionId)]);
      expect(fs.readdirSync(root).sort()).toEqual(['openforge-handoff', 'transcript.jsonl']);
    }
  );

  it.each([undefined, '', 7])('goes by the transcript with session id %j', async (sessionId) => {
    const file = transcript(autos(5));
    await respond(before(file, { session_id: sessionId }), stateDir);
    expect(fs.existsSync(stateDir)).toBe(false);
    const output = await respond(start(file, { session_id: sessionId }), stateDir);
    expect(context(output)).toMatch(/5 times/);
  });

  it('throws, for the script to swallow, on a transcript it cannot read', async () => {
    save('9');
    for (const file of [path.join(root, 'none.jsonl'), root, '', undefined])
      await expect(respond(start(file as string), stateDir)).rejects.toThrow();
  });
});

describe('as a child process', () => {
  function run(input: string, temp = root) {
    const env = { ...process.env, TEMP: temp, TMP: temp, TMPDIR: temp };
    return spawnSync(process.execPath, [script], {
      input,
      env,
      encoding: 'utf8',
      timeout: LIMIT_MS,
    });
  }

  it('prints the context for a hit, also after a BOM', () => {
    const result = run(`\uFEFF${JSON.stringify(start(transcript(autos(5))))}`);
    expect(result).toMatchObject({ status: 0, stderr: '' });
    expect(JSON.parse(result.stdout)).toEqual({
      hookSpecificOutput: {
        hookEventName: 'SessionStart',
        additionalContext: handoffMessage(5, 0),
      },
    });
  });

  it('carries the number from PreCompact to SessionStart through the temp folder', () => {
    const file = transcript(autos(4));
    expect(run(JSON.stringify(before(file)))).toMatchObject({ status: 0, stdout: '', stderr: '' });
    expect(saved()).toBe('5');
    expect(context(run(JSON.stringify(start(file))).stdout)).toMatch(/5 times/);
  });

  it('prints nothing without a hit', () => {
    const result = run(JSON.stringify(start(transcript(autos(4)))));
    expect(result).toMatchObject({ status: 0, stdout: '', stderr: '' });
  });

  it.each(['', 'not json', '{"hook_event_name":'])('exits 0 and silent on stdin %j', (input) => {
    const result = run(input);
    expect(result).toMatchObject({ status: 0, stdout: '' });
    expect(result.stderr).toMatch(/^session-handoff: skipped/);
  });

  it.each(['null', '7', '[]', '{}'])('exits 0 and silent on stdin %j', (input) => {
    expect(run(input)).toMatchObject({ status: 0, stdout: '' });
  });

  it('exits 0 and silent on a missing transcript', () => {
    const result = run(JSON.stringify(start(path.join(root, 'none.jsonl'))));
    expect(result).toMatchObject({ status: 0, stdout: '' });
  });

  it('exits 0 and silent when the temp folder cannot be written', () => {
    const notAFolder = path.join(root, 'file');
    fs.writeFileSync(notAFolder, '');
    const result = run(JSON.stringify(before(transcript(autos(8)))), notAFolder);
    expect(result).toMatchObject({ status: 0, stdout: '' });
    expect(result.stderr).toMatch(/^session-handoff: skipped/);
  });
});

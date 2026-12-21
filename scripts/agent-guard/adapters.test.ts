// Both adapters as the tools run them: a child process with JSON on stdin.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { makeTree, removeTree } from './fixture';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
let root = '';
let broken = '';

beforeAll(() => {
  root = makeTree();
  // Copies of the adapters next to a rules module that throws: a real internal error.
  broken = path.join(root, 'broken');
  fs.mkdirSync(broken);
  for (const name of ['claude-code.mjs', 'antigravity.mjs'])
    fs.copyFileSync(path.join(here, name), path.join(broken, name));
  fs.writeFileSync(
    path.join(broken, 'rules.mjs'),
    "export const checkCommand = () => { throw new Error('boom'); };\n" +
      'export const checkWrite = checkCommand;\n'
  );
});
afterAll(() => removeTree(root));

function runScript(script: string, input: string, cwd = root) {
  return spawnSync(process.execPath, [script], { input, cwd, encoding: 'utf8' });
}

describe('claude-code.mjs', () => {
  const script = path.join(here, 'claude-code.mjs');
  const call = (tool_name: string, tool_input: object, cwd = root) =>
    JSON.stringify({ hook_event_name: 'PreToolUse', tool_name, tool_input, cwd });
  const decision = (stdout: string) => JSON.parse(stdout).hookSpecificOutput;

  it.each([
    ['Bash', { command: 'rm -rf wt' }, /through the link/],
    ['PowerShell', { command: 'Remove-Item -Recurse -Force wt' }, /through the link/],
    ['Edit', { file_path: 'data/11th/sources/index.md' }, /private game data/],
    ['Write', { file_path: 'data/10th/chapterOverlays.json', content: '' }, /private game data/],
    ['NotebookEdit', { notebook_path: 'data/11th/sources/a.ipynb' }, /private game data/],
  ])('denies %s', (tool, input, reason) => {
    const result = runScript(script, call(tool, input), path.parse(root).root);
    expect(result.status).toBe(0);
    const output = decision(result.stdout);
    expect(output.hookEventName).toBe('PreToolUse');
    expect(output.permissionDecision).toBe('deny');
    expect(output.permissionDecisionReason).toMatch(reason);
  });

  it.each([
    ['Bash', { command: 'git status' }],
    ['Edit', { file_path: 'plain/sub/file.txt' }],
    ['Bash', {}],
    ['Bash', { command: 7 }],
    ['Read', { file_path: 'data/11th/sources/index.md' }],
  ])('has no opinion on %s %j', (tool, input) => {
    const result = runScript(script, call(tool, input));
    expect(result).toMatchObject({ status: 0, stdout: '', stderr: '' });
  });

  it.each(['', 'not json', 'null', '{"tool_name":'])('allows malformed input %j', (input) => {
    const result = runScript(script, input);
    expect(result.status).toBe(0);
    expect(result.stdout).toBe('');
    expect(result.stderr).toMatch(/internal error, allowing/);
  });

  it('allows, and says so, on an internal error', () => {
    const input = call('Bash', { command: 'rm -rf wt' });
    const result = runScript(path.join(broken, 'claude-code.mjs'), input);
    expect(result.status).toBe(0);
    expect(result.stdout).toBe('');
    expect(result.stderr).toMatch(/internal error, allowing the call: boom/);
  });
});

describe('antigravity.mjs', () => {
  const script = path.join(here, 'antigravity.mjs');
  const call = (name: string, args: object, extra: object = { cwd: root }) =>
    JSON.stringify({ toolCall: { name, args }, workspacePaths: [root], ...extra });

  it.each([
    ['run_command', { CommandLine: 'rm -rf wt' }],
    ['run_command', { CommandLine: 'Remove-Item -Recurse -Force wt' }],
    ['write_file', { Path: 'data/11th/sources/index.md', Content: '' }],
    ['edit_file', { Path: 'data/10th/chapterOverlays.json' }],
    ['edit_file', { TargetFile: 'data/11th/sources/index.md' }],
  ])('denies %s %j', (name, args) => {
    const result = runScript(script, call(name, args), path.parse(root).root);
    expect(result.status).toBe(0);
    const output = JSON.parse(result.stdout);
    expect(output.decision).toBe('deny');
    expect(output.reason).toMatch(/^Blocked: /);
  });

  it('resolves relative paths in workspacePaths when there is no cwd', () => {
    const result = runScript(script, call('run_command', { CommandLine: 'rm -rf wt' }, {}));
    expect(JSON.parse(result.stdout).decision).toBe('deny');
  });

  it.each([
    ['run_command', { CommandLine: 'git status' }],
    ['write_file', { Path: 'plain/new.txt' }],
    ['edit_file', {}],
    ['view_file', { Path: 'data/11th/sources/index.md' }],
  ])('has no opinion on %s %j', (name, args) => {
    const result = runScript(script, call(name, args));
    expect(result).toMatchObject({ status: 0, stdout: '{}', stderr: '' });
  });

  it.each(['', 'not json', '{}', 'null'])('answers {} to malformed input %j', (input) => {
    const result = runScript(script, input);
    expect(result.status).toBe(0);
    expect(result.stdout).toBe('{}');
    expect(result.stderr).toMatch(/internal error, allowing/);
  });

  it('allows, and says so, on an internal error', () => {
    const input = call('run_command', { CommandLine: 'rm -rf wt' });
    const result = runScript(path.join(broken, 'antigravity.mjs'), input);
    expect(result.status).toBe(0);
    expect(result.stdout).toBe('{}');
    expect(result.stderr).toMatch(/internal error, allowing the call: boom/);
  });
});

describe('the hook configurations', () => {
  const read = (file: string) => JSON.parse(fs.readFileSync(path.join(repo, file), 'utf8'));

  it('gives Claude Code a settings file that only adds the hook', () => {
    const settings = read('.claude/settings.json');
    expect(Object.keys(settings)).toEqual(['hooks']);
    const [entry] = settings.hooks.PreToolUse;
    expect(entry.matcher).toBe('Bash|PowerShell|Edit|Write|NotebookEdit');
    const script = /^node "\$CLAUDE_PROJECT_DIR\/(.+)"$/.exec(entry.hooks[0].command)?.[1];
    expect(fs.existsSync(path.join(repo, script ?? 'missing'))).toBe(true);
  });

  // Neither the shell nor the folder Antigravity runs a hook in is documented. `true` is cmd.exe
  // on Windows and sh elsewhere.
  const shells = process.platform === 'win32' ? [true, 'powershell.exe'] : [true];
  const hook = (shell: boolean | string, cwd: string) => {
    const [entry] = read('.agents/hooks.json')['openforge-guard'].PreToolUse;
    expect(entry.matcher).toBe('run_command|write_file|edit_file');
    const input = JSON.stringify({
      toolCall: { name: 'run_command', args: { CommandLine: 'git commit --no-verify' } },
      cwd: repo,
    });
    return spawnSync(entry.hooks[0].command, { input, cwd, shell, encoding: 'utf8' });
  };

  it.each(shells.flatMap((shell) => ['.', '.agents'].map((folder) => [shell, folder] as const)))(
    'runs the Antigravity command in shell %s from %s',
    (shell, folder) => {
      const result = hook(shell, path.join(repo, folder));
      expect(result.status).toBe(0);
      expect(JSON.parse(result.stdout).decision).toBe('deny');
    },
    30_000
  );

  it.each(shells)(
    'answers {} in shell %s where the adapter is missing',
    (shell) => {
      expect(hook(shell, path.join(root, 'plain'))).toMatchObject({ status: 0, stdout: '{}' });
    },
    30_000
  );
});

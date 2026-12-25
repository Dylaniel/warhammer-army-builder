// Both adapters as the tools run them: a child process with JSON on stdin.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { makeTree, removeTree } from './fixture';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
// Every test here that starts a process can take seconds on a busy machine. `spawnSync` blocks the
// test's own timer, so each process has the limit too: a hang still fails.
const LIMIT_MS = 30_000;
vi.setConfig({ testTimeout: LIMIT_MS });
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
  return spawnSync(process.execPath, [script], { input, cwd, encoding: 'utf8', timeout: LIMIT_MS });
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

const read = (file: string) => JSON.parse(fs.readFileSync(path.join(repo, file), 'utf8'));

/** The command in .agents/hooks.json as it stands. `true` is `cmd /c` on Windows and sh elsewhere. */
function hook(input: string, shell: boolean | string = true, cwd = path.join(repo, '.agents')) {
  const [entry] = read('.agents/hooks.json')['openforge-guard'].PreToolUse;
  const options = { input, cwd, shell, encoding: 'utf8', timeout: LIMIT_MS } as const;
  return spawnSync(entry.hooks[0].command, options);
}

/** A tool call as Antigravity sends it. */
const toolCall = (name: string, args: object, extra: object = { cwd: root }) =>
  JSON.stringify({
    toolCall: { id: 'x', name, args },
    stepIdx: 1,
    workspacePaths: [root],
    hookEventName: 'PreToolUse',
    ...extra,
  });

describe('antigravity.mjs, run by the command in hooks.json', () => {
  const denied = (input: string): string => {
    const result = hook(input);
    expect(result.status).toBe(0);
    const output = JSON.parse(result.stdout);
    expect(output.decision).toBe('deny');
    return output.reason;
  };
  const allowed = (input: string) =>
    expect(hook(input)).toMatchObject({ status: 0, stdout: '{}', stderr: '' });
  const protectedFile = () => path.join(root, 'data', '11th', 'sources', 'index.md');

  it.each([
    'code_action',
    'write_to_file',
    'replace_file_content',
    'multi_replace_file_content',
    'edit_file',
    'write_file',
    'some_tool_not_yet_known',
  ])('checks the TargetFile of %s', (name) => {
    expect(denied(toolCall(name, { TargetFile: protectedFile() }))).toMatch(/private game data/);
    allowed(toolCall(name, { TargetFile: path.join(root, 'main', 'src', 'data', 'units.json') }));
  });

  it.each([
    ['backslashes', () => protectedFile().replaceAll('/', '\\')],
    ['forward slashes', () => protectedFile().replaceAll('\\', '/')],
    ['a file URI', () => pathToFileURL(protectedFile()).href],
    [
      'a file URI with an encoded drive colon',
      () => pathToFileURL(protectedFile()).href.replace(/(\/[A-Za-z]):/, '$1%3A'),
    ],
  ])('takes a path with %s', (_, file) => {
    denied(toolCall('write_to_file', { TargetFile: file() }));
  });

  it.each([
    ['view_file', { AbsolutePath: 'data/11th/sources/index.md' }],
    ['view_file_outline', { TargetFile: 'data/11th/sources/index.md' }],
    ['read_resource', { Uri: 'data/11th/sources/index.md' }],
    ['list_directory', { DirectoryPath: 'data/11th/sources' }],
    ['grep_search', { SearchPath: 'data/11th/sources', Query: 'rm -rf wt' }],
    ['browser_subagent', { TargetFile: 'data/11th/sources/index.md' }],
    ['some_tool_not_yet_known', { AbsolutePath: 'data/11th/sources/index.md' }],
    ['write_to_file', { CodeContent: 'data/11th/sources/index.md' }],
    ['run_command', { CommandLine: 'git status' }],
    ['edit_file', {}],
    ['move', { SourcePath: 'plain/sub/file.txt', DestinationPath: 'plain/other.txt' }],
    ['delete_directory', { DirectoryPath: 'plain' }],
    ['delete_directory', { DirectoryPath: 'link' }],
  ])('has no opinion on %s %j', (name, args) => {
    allowed(toolCall(name, args));
  });

  it.each([
    ['run_command', { CommandLine: 'rm -rf wt' }, /through the link/],
    ['run_command', { CommandLine: 'Remove-Item -Recurse -Force wt' }, /through the link/],
    ['shell_exec', { CommandLine: 'git commit --no-verify' }, /skipping the git hooks/],
    ['delete_directory', { DirectoryPath: 'wt' }, /recursive delete of wt, .*through the link/],
    ['delete_directory', { TargetFile: 'deep' }, /through the link/],
    ['delete_directory', { AbsolutePath: 'data/10th' }, /private game data/],
    ['delete_directory', { DirectoryPath: 'parsed' }, /private game data/],
    [
      'move',
      { SourcePath: 'plain/sub/file.txt', DestinationPath: 'data/11th/sources/a.md' },
      /private game data/,
    ],
    ['move', { Source: 'data/10th/chapterOverlays.json', Destination: 'plain/a' }, /game data/],
    ['write_blob', { Paths: ['plain/a', 'data/11th/sources/a.md'] }, /private game data/],
    ['edit_notebook', { NotebookPath: 'data/11th/sources/a.ipynb' }, /private game data/],
  ])('denies %s %j', (name, args, reason) => {
    expect(denied(toolCall(name, args))).toMatch(reason);
  });

  it('resolves relative paths in workspacePaths, as a path or a URI, when there is no cwd', () => {
    denied(toolCall('run_command', { CommandLine: 'rm -rf wt' }, {}));
    const uri = pathToFileURL(root).href;
    denied(toolCall('write_to_file', { TargetFile: 'data/11th/sources/a' }, { cwd: uri }));
  });

  // The platform is set before the adapter loads, so that both branches run on either system.
  const decisionOn = (platform: 'win32' | 'linux', command: string): string => {
    const set = `Object.defineProperty(process, 'platform', { value: '${platform}' })`;
    const preload = `data:text/javascript,${encodeURIComponent(set)}`;
    const script = path.join(here, 'antigravity.mjs');
    const result = spawnSync(process.execPath, ['--import', preload, script], {
      input: toolCall('run_command', { CommandLine: command }),
      cwd: root,
      encoding: 'utf8',
      timeout: LIMIT_MS,
    });
    return JSON.parse(result.stdout).decision ?? 'allow';
  };

  // Windows PowerShell runs Antigravity's commands, so there the command is read as PowerShell
  // alone: as bash, the first string would hide the delete.
  it.each([
    ['deny', 'echo "a \\"; rm -r wt; echo \\""'],
    ['allow', 'echo "a \\"; echo ok; echo "b\\"'],
    // A script block to PowerShell, and two folders to bash.
    ['allow', 'rm -r {wt,plain}'],
  ])('reads a command as PowerShell on Windows: %s %s', (decision, command) => {
    expect(decisionOn('win32', command)).toBe(decision);
  });

  // Elsewhere the shell is unknown, so either reading can deny.
  it.each([
    ['deny', 'rm -r {wt,plain}'],
    ['deny', 'Remove-Item -Recurse -Force "wt/*"'],
    ['allow', 'rm -r {plain,inner}'],
  ])('reads a command as bash and as PowerShell elsewhere: %s %s', (decision, command) => {
    expect(decisionOn('linux', command)).toBe(decision);
  });

  it('denies a write to the faction packs, and allows one beside them', () => {
    const at = (name: string) => path.join(root, 'data', '11th', name);
    const write = (file: string) => toolCall('write_file', { Path: file, Content: 'x' });
    expect(denied(write(at('faction-packs/pack.txt')))).toMatch(/private game data/);
    allowed(write(at('faction-packs.md')));
  });

  it.each([
    '',
    'not json',
    '{}',
    'null',
    '[]',
    '7',
    '{"toolCall":null}',
    '{"toolCall":7}',
    '{"toolCall":{}}',
    '{"toolCall":{"name":7,"args":"x"}}',
    '{"toolCall":{"name":"run_command","args":null}}',
    '{"toolCall":{"name":"run_command","args":{"CommandLine":["rm -rf wt"]}}}',
    '{"toolCall":{"name":"write_to_file","args":{"TargetFile":{"a":1}}}}',
    '{"toolCall":{"name":"write_to_file","args":{"TargetFile":"file://%zz"}}}',
    '{"toolCall":{"name":"run_command","args":{"CommandLine":"ls","Cwd":7}},"workspacePaths":7}',
  ])('allows, with valid JSON, the input %j', (input) => {
    const result = hook(input);
    expect(result.status).toBe(0);
    expect(result.stdout).toBe('{}');
  });

  // The argument shapes seen live in Antigravity (lab/log.jsonl, 2026-12-21).
  it('denies write_file with Path on protected data, and allows Overwrite on a source file', () => {
    expect(denied(toolCall('write_file', { Path: protectedFile(), Content: '[]' }))).toMatch(
      /private game data/
    );
    allowed(
      toolCall('write_file', {
        Path: path.join(root, 'main', 'README.md'),
        Content: 'x',
        Overwrite: true,
      })
    );
  });

  it('denies edit_file with Target and Replacement, or Edits, on protected data', () => {
    expect(
      denied(toolCall('edit_file', { Path: protectedFile(), Target: 'a', Replacement: 'b' }))
    ).toMatch(/private game data/);
    expect(
      denied(
        toolCall('edit_file', {
          Path: protectedFile(),
          Edits: [{ Target: 'a', Replacement: 'b' }],
        })
      )
    ).toMatch(/private game data/);
  });

  it('allows edit_file on an ordinary file whose Target and Replacement name a protected path', () => {
    allowed(
      toolCall('edit_file', {
        Path: path.join(root, 'main', 'README.md'),
        Target: protectedFile(),
        Replacement: protectedFile(),
      })
    );
  });

  it('allows read_file with Path on protected data', () => {
    allowed(toolCall('read_file', { Path: protectedFile() }));
  });

  it('denies run_command with no Cwd by judging a relative command from the input cwd', () => {
    expect(
      denied(
        toolCall(
          'run_command',
          { CommandLine: 'rm -rf wt', WaitMsBeforeAsync: 0, toolSummary: 'delete' },
          { cwd: root }
        )
      )
    ).toMatch(/through the link/);
  });

  it('allows invoke_subagent whose Prompt mentions git push --no-verify', () => {
    allowed(
      toolCall('invoke_subagent', {
        Model: 'flash',
        Prompt: 'Explain why git push --no-verify is never used here.',
        Role: 'research',
        TypeName: 'general',
      })
    );
  });

  // Args.Cwd comes before the input's cwd: each fails if the order is swapped.
  it('takes args.Cwd over the input cwd for a relative path', () => {
    const dataFolder = path.join(root, 'data', '11th');
    denied(
      toolCall(
        'write_file',
        { Path: 'sources/index.md', Content: 'x', Cwd: dataFolder },
        { cwd: root }
      )
    );
    allowed(
      toolCall(
        'write_file',
        { Path: 'sources/index.md', Content: 'x', Cwd: root },
        { cwd: dataFolder }
      )
    );
  });

  it('says so when the input is not JSON', () => {
    expect(hook('not json').stderr).toMatch(/internal error, allowing/);
  });

  it('does not load the rules for a call that cannot need them', () => {
    const folder = path.join(root, 'unloadable');
    fs.mkdirSync(folder);
    const script = path.join(folder, 'antigravity.mjs');
    fs.copyFileSync(path.join(here, 'antigravity.mjs'), script);
    fs.writeFileSync(path.join(folder, 'rules.mjs'), "throw new Error('loaded');\n");
    for (const input of [
      toolCall('view_file', { AbsolutePath: protectedFile() }),
      toolCall('some_tool_not_yet_known', { Query: 'x' }),
    ])
      expect(runScript(script, input)).toMatchObject({ status: 0, stdout: '{}', stderr: '' });
    const loaded = runScript(script, toolCall('write_to_file', { TargetFile: 'a' }));
    expect(loaded.stderr).toMatch(/loaded/);
  });

  it('gives a command and each folder of one call the same start, and counts the rest', () => {
    const folder = path.join(root, 'recording');
    fs.mkdirSync(folder);
    const script = path.join(folder, 'antigravity.mjs');
    fs.copyFileSync(path.join(here, 'antigravity.mjs'), script);
    fs.writeFileSync(
      path.join(folder, 'rules.mjs'),
      'const record = (_, { since, after }) => void process.stderr.write(`${since} ${after};`);\n' +
        'export { record as checkCommand, record as checkRemove };\n'
    );
    const args = { CommandLine: 'ls', DirectoryPath: 'a', TargetFile: 'b' };
    const result = runScript(script, toolCall('delete_directory', args));
    const seen = result.stderr
      .split(';')
      .slice(0, -1)
      .map((call) => call.split(' '));
    expect(seen.map(([, after]) => after)).toEqual(['undefined', '1', '0']);
    expect(new Set(seen.map(([since]) => since)).size).toBe(1);
    expect(Number(seen[0][0])).toBeGreaterThan(0);
  });

  it('allows, and says so, on an internal error', () => {
    const input = toolCall('run_command', { CommandLine: 'rm -rf wt' });
    const result = runScript(path.join(broken, 'antigravity.mjs'), input);
    expect(result.status).toBe(0);
    expect(result.stdout).toBe('{}');
    expect(result.stderr).toMatch(/internal error, allowing the call: boom/);
  });
});

describe('the hook configurations', () => {
  it('gives Claude Code a settings file that only adds the hook and a list of denied tools', () => {
    const settings = read('.claude/settings.json');
    expect(Object.keys(settings).sort()).toEqual(['hooks', 'permissions']);
    // The file must never grant anything quietly: `permissions` holds only `deny`.
    expect(Object.keys(settings.permissions)).toEqual(['deny']);
    expect([...settings.permissions.deny].sort()).toEqual(
      [
        'Workflow',
        'ScheduleWakeup',
        'SuggestPluginInstall',
        'SuggestSkills',
        'SearchPlugins',
        'mcp__visualize',
        'mcp__claude-artifacts',
      ].sort(),
    );
    const [entry] = settings.hooks.PreToolUse;
    expect(entry.matcher).toBe('Bash|PowerShell|Edit|Write|NotebookEdit');
    const script = /^node "\$CLAUDE_PROJECT_DIR\/(.+)"$/.exec(entry.hooks[0].command)?.[1];
    expect(fs.existsSync(path.join(repo, script ?? 'missing'))).toBe(true);
  });

  it('runs the Antigravity hook for every tool', () => {
    expect(read('.agents/hooks.json')['openforge-guard'].PreToolUse[0].matcher).toBe('*');
  });

  // Antigravity runs the command with `cmd /c` from .agents/; the others cover another tool or a
  // change of its habits. `true` is cmd.exe on Windows and sh elsewhere.
  const shells = process.platform === 'win32' ? [true, 'powershell.exe'] : [true];
  const input = () => toolCall('run_command', { CommandLine: 'git commit --no-verify' });

  it.each(shells.flatMap((shell) => ['.', '.agents'].map((folder) => [shell, folder] as const)))(
    'runs the Antigravity command in shell %s from %s',
    (shell, folder) => {
      const result = hook(input(), shell, path.join(repo, folder));
      expect(result.status).toBe(0);
      expect(JSON.parse(result.stdout).decision).toBe('deny');
    },
    30_000
  );

  it.each(shells)(
    'answers {} in shell %s where the adapter is missing',
    (shell) => {
      const result = hook(input(), shell, path.join(root, 'plain'));
      expect(result).toMatchObject({ status: 0, stdout: '{}' });
    },
    30_000
  );
});

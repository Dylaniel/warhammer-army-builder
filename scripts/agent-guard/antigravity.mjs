#!/usr/bin/env node
// Antigravity's PreToolUse hook (.agents/hooks.json). Antigravity runs the tool anyway if a hook
// exits non-zero or prints bad JSON, so this always exits 0 with JSON: a deny, or {}.
import { fileURLToPath } from 'node:url';

// The project is where this script is: the folder a hook starts in isn't documented.
const PROJECT = fileURLToPath(new URL('../..', import.meta.url));

/** The file a file tool names: `Path`, or failing that a likely argument. */
function filePath(args) {
  if (typeof args?.Path === 'string') return args.Path;
  const likely = Object.entries(args ?? {}).find(
    ([name, value]) => /path|file/i.test(name) && typeof value === 'string'
  );
  return likely?.[1];
}

async function main() {
  let text = '';
  for await (const chunk of process.stdin.setEncoding('utf8')) text += chunk;
  const input = JSON.parse(text.replace(/^\uFEFF/, ''));
  // Loaded here so that a broken rules module is caught like any other internal error.
  const { checkCommand, checkWrite } = await import('./rules.mjs');
  const { name, args } = input.toolCall;
  const folder = [args?.Cwd, input.cwd, input.workspacePaths?.[0]].find(
    (value) => typeof value === 'string' && value
  );
  const cwd = folder ?? PROJECT;
  let reason = null;
  if (name === 'run_command') {
    if (typeof args?.CommandLine === 'string')
      reason = checkCommand(args.CommandLine, { cwd, shell: 'unknown' });
  } else if (name === 'write_file' || name === 'edit_file') {
    const file = filePath(args);
    if (file) reason = checkWrite(file, { cwd });
  }
  return reason ? { decision: 'deny', reason } : {};
}

main()
  .catch((err) => {
    process.stderr.write(
      `agent-guard: internal error, allowing the call: ${err?.message ?? err}\n`
    );
    return {};
  })
  .then((answer) => process.stdout.write(JSON.stringify(answer)));

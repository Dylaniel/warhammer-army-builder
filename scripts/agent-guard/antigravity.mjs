#!/usr/bin/env node
// Antigravity's PreToolUse hook (.agents/hooks.json), which runs for every tool call. Antigravity
// runs the tool anyway if a hook exits non-zero or prints bad JSON, so this always exits 0 with
// JSON: a deny, or {}.
//
// The arguments decide what is checked, not the tool's name: live it was write_file and edit_file
// with Path, the program's own docs name others.
import { fileURLToPath } from 'node:url';

// The project is where this script is, for an input that names no folder.
const PROJECT = fileURLToPath(new URL('../..', import.meta.url));

/** Tools that only read: never blocked. */
const READS = /^(view|read|browser|list)_|^(grep_search|code_search|find|find_by_name)$/;
/** Tools that write, move or delete: every path they name is checked, not only `TargetFile`. */
const WRITES =
  /^(code_action|file_change|propose_code|write_blob|edit_notebook|delete_directory|move|write_to_file|write_file|edit_file|replace_file_content|multi_replace_file_content)$/;
/** An argument that holds a path: `TargetFile`, `DirectoryPath`, `AbsoluteUri`, `Destination`... */
const PATH_ARGUMENT = /(path|file|dir|directory|folder|uri|source|destination)s?$/i;

async function main() {
  let text = '';
  for await (const chunk of process.stdin.setEncoding('utf8')) text += chunk;
  const input = JSON.parse(text.replace(/^\uFEFF/, ''));
  const { name, args } = input.toolCall;
  if (READS.test(name)) return {};
  const command = typeof args?.CommandLine === 'string' ? args.CommandLine : null;
  const writes = WRITES.test(name);
  const files = Object.entries(args ?? {})
    .filter(([key]) => key === 'TargetFile' || (writes && PATH_ARGUMENT.test(key)))
    .flatMap(([, value]) => value)
    .filter((value) => typeof value === 'string');
  // Most calls end here, without the cost of loading the rules.
  if (command === null && files.length === 0) return {};
  // One time limit for all that this call checks: the tool waits for one answer.
  const since = Date.now();
  // Loaded here so that a broken rules module is caught like any other internal error.
  const { checkCommand, checkRemove, checkWrite } = await import('./rules.mjs');
  const folder = [args.Cwd, input.cwd, input.workspacePaths?.[0]].find(
    (value) => typeof value === 'string' && value
  );
  const cwd = folder?.startsWith('file://') ? fileURLToPath(folder) : (folder ?? PROJECT);
  // On Windows Antigravity runs its commands in Windows PowerShell 5.1.
  const shell = process.platform === 'win32' ? 'powershell' : 'unknown';
  let reason = command === null ? null : checkCommand(command, { cwd, shell, since });
  const check = name === 'delete_directory' ? checkRemove : checkWrite;
  for (const [i, file] of files.entries())
    reason ??= check(file, { cwd, since, after: files.length - 1 - i });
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

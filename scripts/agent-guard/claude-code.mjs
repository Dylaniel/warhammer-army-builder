#!/usr/bin/env node
// Claude Code's PreToolUse hook (.claude/settings.json). Prints a deny decision or nothing: never
// an "allow", which would skip the user's own permission prompts. An internal error allows.

async function main() {
  let text = '';
  for await (const chunk of process.stdin.setEncoding('utf8')) text += chunk;
  const { tool_name: tool, tool_input: input, cwd } = JSON.parse(text.replace(/^\uFEFF/, ''));
  // Loaded here so that a broken rules module is caught like any other internal error.
  const { checkCommand, checkWrite } = await import('./rules.mjs');
  const context = { cwd: typeof cwd === 'string' ? cwd : null };
  let reason = null;
  if (tool === 'Bash' || tool === 'PowerShell') {
    const shell = tool === 'Bash' ? 'bash' : 'powershell';
    if (typeof input?.command === 'string')
      reason = checkCommand(input.command, { ...context, shell });
  } else if (tool === 'Edit' || tool === 'Write' || tool === 'NotebookEdit') {
    const file = input?.file_path ?? input?.notebook_path;
    if (typeof file === 'string') reason = checkWrite(file, context);
  }
  if (!reason) return;
  const hookSpecificOutput = {
    hookEventName: 'PreToolUse',
    permissionDecision: 'deny',
    permissionDecisionReason: reason,
  };
  process.stdout.write(JSON.stringify({ hookSpecificOutput }));
}

main().catch((err) => {
  process.stderr.write(`agent-guard: internal error, allowing the call: ${err?.message ?? err}\n`);
});

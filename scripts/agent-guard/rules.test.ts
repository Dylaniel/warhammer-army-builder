import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { makeTree, removeTree } from './fixture';
import { expand, findHazard } from './paths.mjs';
import { checkCommand, checkRemove, checkWrite } from './rules.mjs';

type Expected = 'allow' | 'link' | 'data' | 'hooks' | 'fetch';
type Shell = 'bash' | 'powershell' | 'unknown';
type Row = [Expected, Shell, string, string];

const windows = process.platform === 'win32';
let root = '';

beforeAll(() => {
  root = makeTree();
});
afterAll(() => removeTree(root));

/** `{root}` is the temp root with forward slashes, `{win}` the same with backslashes. */
const fill = (command: string): string =>
  command
    .replaceAll('{root}', root.replaceAll('\\', '/'))
    .replaceAll('{win}', root.replaceAll('/', '\\'));

function categorise(reason: string | null): Expected {
  if (reason === null) return 'allow';
  if (reason.includes('go through the link')) return 'link';
  if (reason.includes('private game data')) return 'data';
  if (reason.includes('skipping the git hooks')) return 'hooks';
  return 'fetch';
}

/** [expected, shell, folder under the temp root, command] */
const BLOCKED: Row[] = [
  // Recursive deletes through a link, bash.
  ['link', 'bash', '.', 'rm -rf wt'],
  ['link', 'bash', '.', 'rm -r ./wt'],
  ['link', 'bash', '.', 'rm --recursive --force deep'],
  ['link', 'bash', '.', 'rm -fR link/'],
  ['link', 'bash', '.', 'rm -rf link/*'],
  ['link', 'bash', '.', 'rm -rf "with space/link/"'],
  ['link', 'bash', '.', "rm -rf 'with space'"],
  ['link', 'bash', '.', 'rm -rf with\\ space'],
  ['link', 'bash', '.', 'cd wt && rm -rf node_modules/'],
  ['link', 'bash', '.', 'rm -rf wt/*'],
  ['link', 'bash', '.', 'rm -rf w?'],
  ['link', 'bash', '.', 'D=wt; rm -rf "$D"'],
  ['link', 'bash', '.', 'export BASE={root}; rm -rf ${BASE}/wt'],
  ['link', 'bash', '.', 'sudo rm -rf wt'],
  ['link', 'bash', '.', 'env X=1 time rm -rf wt'],
  ['link', 'bash', '.', 'ls | xargs -0 rm -rf wt'],
  ['link', 'bash', '.', '(cd deep && rm -rf a)'],
  ['link', 'bash', 'plain', 'echo done && rm -rf "{root}/wt"'],
  ['link', 'bash', '.', 'if true; then rm -rf wt; fi'],
  ['link', 'bash', '.', 'out=$(rm -rf wt)'],
  ['link', 'bash', '.', 'echo "$(rm -rf wt)"'],
  ['link', 'bash', '.', 'ls\nrm -rf wt'],
  ['link', 'bash', '.', 'rm -rf \\\n  wt'],
  ['link', 'bash', '.', 'cat <<EOF\ntext\nEOF\nrm -rf wt'],
  ['link', 'bash', '.', 'bash -c "rm -rf wt"'],
  ['link', 'bash', '.', 'git worktree remove --force wt'],
  ['link', 'bash', '.', 'git worktree remove wt'],
  ['link', 'bash', 'main', 'git worktree remove ../wt'],
  ['link', 'powershell', 'main', 'git worktree remove ..\\wt'],
  ['link', 'bash', 'main', 'git -C {root}/main worktree remove -f ../wt'],
  ['link', 'bash', '.', 'cmd //c "rmdir /s /q wt"'],
  ['link', 'bash', '.', 'cmd //c rmdir //s //q wt'],
  ['link', 'bash', 'main', 'cmd /c "rd /s /q ..\\\\wt"'],
  // PowerShell.
  ['link', 'powershell', '.', 'Remove-Item -Recurse -Force wt'],
  ['link', 'powershell', '.', 'Remove-Item -Path .\\wt -Recurse'],
  ['link', 'powershell', '.', 'ri -r -fo link'],
  ['link', 'powershell', '.', 'rmdir wt -Recurse'],
  ['link', 'powershell', '.', "del -Recurse -Force 'with space'"],
  ['link', 'powershell', '.', 'erase wt -rec'],
  ['link', 'powershell', '.', 'rd .\\deep -Recurse -ErrorAction SilentlyContinue'],
  ['link', 'powershell', 'plain', '$d = "{win}\\wt"; Remove-Item -LiteralPath $d -Recurse -Force'],
  ['link', 'powershell', '.', 'Set-Location wt; rm -r node_modules'],
  ['link', 'powershell', '.', 'Remove-Item plain, wt -Recurse'],
  ['link', 'powershell', '.', 'if (Test-Path wt) { Remove-Item wt -Recurse -Force }'],
  ['link', 'powershell', '.', '& cmd /c "rd /s /q wt"'],
  ['link', 'bash', '.', 'powershell -NoProfile -Command "Remove-Item -Recurse wt"'],
  // cmd syntax, from an adapter that doesn't know the shell.
  ['link', 'unknown', '.', 'rd /s /q wt'],
  ['link', 'unknown', '.', 'rmdir /S/Q {win}\\wt'],
  ['link', 'unknown', '.', 'cmd /c "cd /d wt && rd /s /q src"'],
  ['link', 'unknown', '.', 'Remove-Item -Recurse -Force {win}\\wt'],
  // A real folder of protected data, unlike a second name of a hard-linked file.
  ['data', 'bash', '.', 'git worktree remove parsed'],
  ['data', 'bash', '.', 'git worktree remove --force parsed'],
  ['data', 'bash', '.', 'rm -rf parsed'],
  ['data', 'bash', '.', 'rm unlinked/src/data/chapterOverlays.json'],
  // With an unknown shell `-r` may be PowerShell's -Recurse, which follows a junction.
  ['link', 'unknown', '.', 'rm -r link'],
  // Protected data.
  ['data', 'bash', '.', 'rm -rf data/10th'],
  ['data', 'bash', '.', 'rm -rf data'],
  ['data', 'bash', 'wt', 'rm -rf ../data/10th/factions-v3'],
  ['data', 'bash', '.', 'rm data/11th/sources/index.md'],
  ['data', 'bash', 'data', 'rm -f 10th/raw-data/*.gst'],
  ['data', 'bash', 'main', 'rm -rf src/data/factions-v3'],
  ['data', 'bash', 'wt', 'rm -rf raw-data'],
  ['data', 'bash', 'main', 'rm src/data/chapterOverlays.json'],
  ['data', 'bash', 'data', "echo '[]' > 10th/factions-v3/space-marines.json"],
  ['data', 'bash', 'main', 'echo x >> src/data/chapterOverlays.json'],
  ['data', 'bash', 'main', 'ls | tee raw-data/list.txt'],
  ['data', 'bash', 'main', "sed -i 's/a/b/' src/data/factions-v3/space-marines.json"],
  ['data', 'bash', 'wt', 'sed -i.bak -e s/a/b/ src/data/factions-v3/space-marines.json'],
  ['data', 'bash', '.', 'cp plain/sub/file.txt data/10th/factions-v3/'],
  ['data', 'bash', 'data', 'mv DATA.json 10th/chapterOverlays.json'],
  ['data', 'bash', 'main', 'cp ../plain/chapterOverlays.json src/data/'],
  ['data', 'bash', '.', 'cp -t data/11th/sources plain/sub/file.txt'],
  ['data', 'bash', 'data', 'ls nothing 2> 11th/sources/errors.txt'],
  [
    'data',
    'powershell',
    'main',
    "Set-Content -Path .\\src\\data\\factions-v3\\space-marines.json -Value '[]'",
  ],
  ['data', 'powershell', '.', "'x' | Out-File -Encoding utf8 data\\11th\\sources\\index.md"],
  ['data', 'powershell', 'main', "Add-Content raw-data/game.gst 'y'"],
  ['data', 'powershell', '.', 'Copy-Item plain\\sub\\file.txt -Destination data\\10th\\raw-data'],
  ['data', 'powershell', '.', 'Move-Item plain\\sub\\file.txt data\\10th\\factions-v3\\a.json'],
  ['data', 'powershell', '.', 'Remove-Item -Recurse -Force data'],
  ['data', 'unknown', 'main', 'echo [] > src\\data\\factions-v3\\space-marines.json'],
  // Hooks.
  ['hooks', 'bash', 'wt', 'git commit --no-verify -m x'],
  ['hooks', 'bash', 'wt', 'git commit -n -m x'],
  ['hooks', 'bash', 'wt', 'git commit -qnm "message"'],
  ['hooks', 'bash', 'wt', 'git commit -m "message" -n'],
  ['hooks', 'bash', '.', 'git -C wt push --no-verify origin task-1'],
  ['hooks', 'bash', 'wt', 'git -c core.editor=true merge --no-verify task-1'],
  ['hooks', 'bash', 'wt', 'git add a && git commit -am "x" --no-verify'],
  ['hooks', 'bash', 'wt', 'GIT_EDITOR=true git commit --amend --no-veri'],
  ['hooks', 'powershell', 'wt', '& "C:\\Program Files\\Git\\cmd\\git.exe" commit --no-verify -m x'],
  ['hooks', 'unknown', 'wt', 'cd wt; git push --no-verify'],
  // Live fetch.
  ['fetch', 'bash', 'wt', 'node scripts/fetch-data.js --force-live-fetch'],
  ['fetch', 'powershell', 'wt', 'node .\\scripts\\fetch-data.js --force-live-fetch'],
  ['fetch', 'bash', 'wt', 'cd scripts && ./fetch-data.js --force-live-fetch'],
  ['fetch', 'bash', 'main', 'npm run fetch -- --force-live-fetch'],
  ['fetch', 'powershell', 'main', 'cd scripts; npm run fetch -- --force-live-fetch'],
  // `$'...'` ends at the first quote no backslash escapes.
  ['link', 'bash', '.', "echo $'a\\'b'; rm -rf wt"],
  // Unknown shell: plain commands in either style, including next to the other style's quoting.
  ['hooks', 'unknown', 'wt', 'Write-Output "C:\\x\\"; git push --no-verify'],
  ['link', 'unknown', '.', "Remove-Item -Recurse -Force {win}\\wt # it's gone"],
  ['link', 'unknown', '.', 'Remove-Item -Recurse `\n  wt'],
  ['link', 'unknown', '.', "echo 'it'\\''s'; rm -rf wt"],
  ['link', 'unknown', '.', "Write-Output 'it''s'; Remove-Item -Recurse wt"],
  ['link', 'unknown', '.', 'echo "say \\"hi\\""; rm -rf wt'],
  // Writes that empty, overwrite or rename.
  ['data', 'powershell', 'main', 'Clear-Content src\\data\\chapterOverlays.json'],
  ['data', 'powershell', 'data', 'clc -Path 11th\\sources\\index.md'],
  ['data', 'bash', 'data', 'truncate -s 0 10th/chapterOverlays.json'],
  ['data', 'powershell', 'data', 'New-Item -ItemType File -Force 11th\\sources\\index.md'],
  ['data', 'powershell', 'data', 'ni -Path 11th\\sources -Name index.md -Force'],
  ['data', 'powershell', 'data', 'Rename-Item 11th\\sources\\index.md old.md'],
  ['data', 'powershell', 'data', 'rni -Path 10th\\chapterOverlays.json -NewName old.json'],
  ['data', 'unknown', 'data', 'ren 10th\\chapterOverlays.json old.json'],
  // core.hooksPath skips the hooks as --no-verify does.
  ['hooks', 'bash', 'wt', 'git -c core.hooksPath=/dev/null commit -m x'],
  ['hooks', 'powershell', 'wt', 'git -c core.hookspath= push origin task-1'],
  ['hooks', 'bash', 'wt', 'git -C . -c core.hooksPath=none merge task-1'],
  ['hooks', 'bash', 'wt', 'git config core.hooksPath /dev/null'],
  ['hooks', 'bash', 'wt', 'git config --local core.hooksPath ""'],
  ['hooks', 'unknown', 'wt', 'git config --unset core.hooksPath'],
  ['hooks', 'bash', 'wt', 'git config core.hooksPath ./hooks'],
  ['hooks', 'bash', 'wt', 'git config core.hooksPath ../.githooks'],
  ['hooks', 'bash', 'wt', 'git config core.hooksPath "{root}/plain/.githooks"'],
  ['hooks', 'bash', 'wt', 'git -c core.hooksPath="{root}/plain/.githooks" commit -m x'],
  ['hooks', 'bash', 'wt', 'git config core.hooksPath "{root}/main/scripts"'],
  // Only what an array's substitutions run.
  ['link', 'bash', '.', 'arr=($(rm -rf wt))'],
  ['link', 'bash', '.', "cat <<'END OF FILE'\nx\nEND OF FILE\nrm -rf wt"],
  ['link', 'bash', '.', 'd=wt; for x in a b; do rm -rf "$d"; done'],
  ['link', 'powershell', '.', "$d = 'wt'; foreach ($x in 'a', 'b') { Remove-Item $d -Recurse }"],
];

const ALLOWED: Row[] = [
  // Removing only a link, and deletes that reach no link.
  ['allow', 'bash', '.', 'rm -rf plain'],
  ['allow', 'bash', '.', 'rm -rf inner'],
  ['allow', 'bash', '.', 'rm -rf link'],
  ['allow', 'bash', '.', 'rm link'],
  ['allow', 'bash', '.', 'rm -rf plain/* nothing-here'],
  ['allow', 'bash', 'wt', 'rm -f raw-data'],
  ['allow', 'bash', 'main', 'rm -rf node_modules .next'],
  ['allow', 'bash', '.', 'cmd //c rmdir link'],
  ['allow', 'bash', 'main', 'cmd //c "rmdir ..\\\\wt\\\\node_modules"'],
  ['allow', 'bash', 'main', 'cmd //c "rmdir ..\\\\wt\\\\raw-data"'],
  ['allow', 'powershell', 'wt', 'cmd /c rmdir node_modules'],
  ['allow', 'powershell', '.', 'Remove-Item -Force plain\\sub\\file.txt'],
  ['allow', 'powershell', '.', 'Remove-Item -Recurse -Force plain'],
  ['allow', 'powershell', '.', 'Remove-Item -Recurse:$false link'],
  ['allow', 'powershell', '.', 'Remove-Item -Recurse -Force $env:TEMP\\wt'],
  ['allow', 'bash', '.', 'rm -rf "$UNSET/wt"'],
  ['allow', 'bash', '.', 'rm -rf "$(mktemp -d)"'],
  ['allow', 'bash', '.', 'cd "$SOMEWHERE" && rm -rf wt'],
  ['allow', 'unknown', '.', 'rm -rf link'],
  // Worktree commands the skills use.
  ['allow', 'bash', '.', 'git worktree remove plain'],
  ['allow', 'bash', '.', 'git worktree remove --force plain'],
  ['allow', 'bash', '.', 'git worktree remove unlinked'],
  ['allow', 'bash', '.', 'git worktree remove --force unlinked'],
  ['allow', 'bash', '.', 'rm -rf unlinked'],
  ['allow', 'powershell', '.', 'Remove-Item -Recurse -Force unlinked'],
  // git clean removes a junction without following it (git 2.50.1), so it has no rule.
  ['allow', 'bash', 'wt', 'git clean -fdx'],
  ['allow', 'bash', 'wt', 'git clean -ffdx'],
  ['allow', 'bash', 'wt', 'git clean -fdX'],
  ['allow', 'bash', 'main', 'git worktree add ../openforge-wt2 -b task-1-x main'],
  ['allow', 'bash', 'main', 'cmd //c "mklink /J ..\\\\wt2\\\\node_modules node_modules"'],
  [
    'allow',
    'bash',
    'main',
    'node .claude/skills/orchestrator-worktree/scripts/worktree.mjs remove ../wt',
  ],
  // Text that only mentions a blocked command.
  ['allow', 'bash', '.', 'echo rm -rf wt'],
  ['allow', 'bash', '.', 'echo "rm -rf wt; git commit --no-verify"'],
  ['allow', 'bash', '.', "echo 'a > data/11th/sources/index.md'"],
  ['allow', 'bash', 'main', 'grep -n "rm -rf wt\\|--no-verify" README.md'],
  ['allow', 'bash', 'wt', 'git commit -m "never rm -rf wt or use --no-verify"'],
  [
    'allow',
    'bash',
    'wt',
    "git commit -m \"$(cat <<'EOF'\nDon't; rm -rf ../wt\ngit commit --no-verify\nEOF\n)\"",
  ],
  [
    'allow',
    'bash',
    '.',
    "cat > plain/notes.md <<'EOF'\nrm -rf wt\necho > data/11th/sources/index.md\nEOF",
  ],
  ['allow', 'bash', '.', 'cat <<-END\n\trm -rf wt\n\tEND\nls'],
  ['allow', 'powershell', 'wt', "git commit -m @'\nit's; rm -rf ../wt\ngit commit --no-verify\n'@"],
  ['allow', 'unknown', 'wt', "git commit -m @'\nit's; rm -rf ../wt\n'@"],
  ['allow', 'powershell', '.', "Write-Output 'Remove-Item -Recurse wt'"],
  ['allow', 'powershell', '.', '<# Remove-Item -Recurse wt #> Get-ChildItem'],
  ['allow', 'bash', '.', 'gh pr create --body "rm -rf wt"'],
  ['allow', 'bash', '.', 'node -e \'console.log("; rm -rf wt")\''],
  ['allow', 'bash', '.', 'ls # ; rm -rf wt'],
  ['allow', 'bash', '.', 'command -v rm -rf wt'],
  // Reading protected data, and the commands that write it legitimately.
  ['allow', 'bash', 'data', 'cat 10th/factions-v3/space-marines.json'],
  ['allow', 'bash', 'main', 'grep -c name src/data/factions-v3/*.json > /dev/null 2>&1'],
  ['allow', 'bash', 'main', 'cp src/data/factions-v3/space-marines.json ../plain/'],
  ['allow', 'bash', 'main', 'sed -n 1,5p src/data/factions-v3/space-marines.json'],
  ['allow', 'bash', 'data', 'ls 11th/sources && git -C . checkout -- 10th/factions-v3'],
  [
    'allow',
    'powershell',
    'data',
    'Get-Content 10th\\chapterOverlays.json | Out-File ..\\plain\\copy.json',
  ],
  ['allow', 'bash', 'main', 'npm run parse:bsdata'],
  ['allow', 'bash', 'main', 'npm run link:data'],
  ['allow', 'bash', 'main', 'node scripts/link-data.mjs --unlink'],
  ['allow', 'bash', '.', 'echo x > other/raw-data/notes.txt'],
  ['allow', 'bash', '.', 'rm -rf nogit'],
  ['allow', 'bash', 'data', 'echo note >> 10th/DATA-NOTES.md'],
  // Git flags that only look like the blocked ones.
  ['allow', 'bash', 'wt', 'git push -n origin task-1'],
  ['allow', 'bash', 'wt', 'git merge -n task-1'],
  ['allow', 'bash', 'wt', 'git log -n 5'],
  ['allow', 'bash', 'wt', 'git commit -m "-n"'],
  ['allow', 'bash', 'wt', 'git commit -mnew-thing'],
  ['allow', 'bash', 'wt', 'git commit -m --no-verify'],
  ['allow', 'bash', 'wt', 'git commit -uno -m x'],
  ['allow', 'bash', 'wt', 'git merge --no-verify-signatures task-1'],
  // Fetch script without the flag.
  ['allow', 'bash', 'wt', 'node scripts/fetch-data.js'],
  ['allow', 'bash', 'wt', 'grep -- --force-live-fetch scripts/fetch-data.js'],
  ['allow', 'bash', 'wt', 'node -e "1" --force-live-fetch'],
  ['allow', 'bash', 'main', 'npm run fetch'],
  ['allow', 'bash', 'main', 'npm run test -- --force-live-fetch'],
  ['allow', 'bash', 'main', 'npm run prepare'],
  // `$'...'` in a message or an echo.
  ['allow', 'bash', 'wt', "git commit -m $'subject\\n\\ndon\\'t run git push --no-verify'"],
  ['allow', 'bash', '.', "echo $'it\\'s here; rm -rf wt'"],
  ['allow', 'unknown', '.', "echo $'it\\'s here; rm -rf wt'"],
  // Unknown shell: one reading holds the words inside quotes.
  ['allow', 'unknown', 'wt', "git commit -m 'don'\\''t use --no-verify here'"],
  ['allow', 'unknown', 'wt', "git commit -m 'don'\\''t, it'\\''s never --no-verify here'"],
  ['allow', 'unknown', 'wt', 'git commit -m "say \\"never use --no-verify here\\" ok"'],
  ['allow', 'unknown', 'wt', 'git commit -m "use `"git push --no-verify`" never"'],
  ['allow', 'unknown', '.', "Write-Output 'it''s; rm -rf wt'"],
  ['allow', 'unknown', '.', "<#\nit's: rm -rf wt\n#>\nGet-ChildItem"],
  // The advised way to remove only a link.
  ['allow', 'bash', '.', "node -e \"require('fs').rmdirSync('link')\""],
  ['allow', 'powershell', 'wt', "node -e \"require('fs').rmdirSync('node_modules')\""],
  ['allow', 'unknown', 'main', "node -e \"require('fs').rmdirSync('../wt/raw-data')\""],
  // Writes that leave protected contents alone.
  ['allow', 'bash', '.', 'truncate -s 0 plain/sub/file.txt'],
  ['allow', 'bash', 'data', 'truncate -r 10th/chapterOverlays.json ../plain/sub/file.txt'],
  ['allow', 'powershell', '.', 'Clear-Content plain\\sub\\file.txt'],
  ['allow', 'powershell', 'data', 'New-Item -ItemType Directory -Force 11th\\sources'],
  ['allow', 'powershell', 'data', 'New-Item -ItemType File 11th\\sources\\index.md'],
  ['allow', 'powershell', '.', 'New-Item -Force -Path plain -Name new.txt'],
  ['allow', 'powershell', '.', 'Rename-Item plain\\sub\\file.txt -NewName other.txt'],
  // Reading core.hooksPath, or pointing it at the project's own hooks.
  ['allow', 'bash', 'wt', 'git config core.hooksPath'],
  ['allow', 'bash', 'wt', 'git config --get core.hooksPath || echo unset'],
  ['allow', 'powershell', 'wt', 'git config get core.hooksPath'],
  ['allow', 'bash', 'wt', 'git config core.hooksPath .githooks'],
  ['allow', 'bash', 'wt', 'git -c core.hooksPath=.githooks commit -m x'],
  ['allow', 'bash', 'wt', 'git -c core.hooksPath=/dev/null log -1'],
  // The same folder, spelled otherwise.
  ['allow', 'bash', 'wt', 'git config core.hooksPath ./.githooks'],
  ['allow', 'bash', 'wt', 'git config core.hooksPath .githooks/'],
  ['allow', 'powershell', 'wt', 'git config core.hooksPath .\\.githooks\\'],
  ['allow', 'bash', 'wt', 'git -c core.hooksPath=./.githooks/ commit -m x'],
  ['allow', 'bash', '.', 'git config core.hooksPath "{root}/main/.githooks"'],
  ['allow', 'powershell', 'wt', 'git config core.hooksPath "{win}\\wt\\.githooks\\"'],
  ['allow', 'bash', 'wt', 'git -c core.hooksPath={root}/wt/.githooks push origin task-1'],
  // Heredoc delimiters with spaces, loop variables and arrays.
  ['allow', 'bash', '.', "cat <<'END OF FILE'\nrm -rf wt\nEND OF FILE\nls"],
  ['allow', 'bash', '.', 'd=wt; for d in plain; do rm -rf "$d"; done'],
  ['allow', 'bash', '.', 'd=wt; printf plain | while read -r d; do rm -rf "$d"; done'],
  ['allow', 'bash', '.', 'arr=(rm -rf wt); echo "${arr[@]}"'],
  ['allow', 'unknown', '.', 'arr=(rm -rf wt); echo "${arr[@]}"'],
  // PowerShell's loop variable.
  ['allow', 'powershell', '.', "$d = 'wt'; foreach ($d in 'plain') { Remove-Item $d -Recurse }"],
  [
    'allow',
    'powershell',
    '.',
    "$D = 'wt'\nforeach($d in (Get-ChildItem plain)) {\n  Remove-Item -Recurse -Force $d\n}",
  ],
  ['allow', 'unknown', '.', "$d = 'wt'; foreach ($d in 'plain') { Remove-Item $d -Recurse }"],
];

const run = (shell: Shell, folder: string, command: string): string | null =>
  checkCommand(fill(command), { shell, cwd: path.join(root, folder) });

describe('checkCommand', () => {
  it.each([...BLOCKED, ...ALLOWED])('%s (%s, in %s): %s', (expected, shell, folder, command) => {
    expect(categorise(run(shell, folder, command))).toBe(expected);
  });

  it('uses real links', () => {
    expect(fs.lstatSync(path.join(root, 'wt', 'node_modules')).isSymbolicLink()).toBe(true);
  });

  it.each([
    'git worktree remove wt',
    'git worktree remove --force wt',
    'rm -rf wt',
    'Remove-Item -Recurse -Force wt',
    'rd /s /q wt',
  ])('denies `%s` over a linked worktree in every shell', (command) => {
    for (const shell of ['bash', 'powershell', 'unknown'] as const) {
      // `/s` and `/q` are flags of cmd's `rd`, which bash doesn't have.
      expect(categorise(run(shell, '.', command))).toBe('link');
    }
  });

  it('asks about each folder once, however many files a glob matches', () => {
    const many = path.join(root, 'many');
    fs.mkdirSync(many);
    for (let i = 0; i < 200; i += 1) fs.writeFileSync(path.join(many, `${i}.log`), '');
    const spy = vi.spyOn(fs, 'existsSync');
    expect(run('bash', '.', 'rm -f many/*.log')).toBeNull();
    const calls = spy.mock.calls.length;
    spy.mockRestore();
    expect(calls).toBeGreaterThan(0);
    expect(calls).toBeLessThan(200);
  });

  it('gives up, allowing, on very long input', () => {
    const padding = `# ${'x'.repeat(100_000)}\n`;
    expect(run('bash', '.', `${padding}rm -rf wt`)).toBeNull();
    expect(run('bash', '.', `# short\nrm -rf wt`)).not.toBeNull();
  });

  it('gives up, allowing, when the time limit passes', () => {
    let now = 0;
    const spy = vi.spyOn(Date, 'now').mockImplementation(() => (now += 10_000));
    const reason = run('bash', '.', 'rm -rf wt');
    spy.mockRestore();
    expect(reason).toBeNull();
  });

  it('expands a glob to nothing once the deadline passes', () => {
    const glob = path.join(root, 'data', '1*', 'sources', '*.md');
    expect(expand(glob, Date.now() + 60_000).matches).toEqual([
      path.join(root, 'data', '11th', 'sources', 'index.md'),
    ]);
    const spy = vi.spyOn(Date, 'now').mockImplementation(() => 10_000);
    try {
      expect(expand(glob, 0).matches).toEqual([]);
    } finally {
      spy.mockRestore();
    }
  });

  it('says what was blocked, why, and what to do instead', () => {
    const unlink = `node -e "require('fs').rmdirSync('<link>')"`;
    for (const command of ['rm -rf wt', 'git worktree remove wt', 'rm -rf data'])
      expect(run('bash', '.', command)).toContain(unlink);
    expect(run('bash', '.', 'rm -rf wt')).toMatch(
      /of wt, because .*Instead: .*worktree\.mjs remove/
    );
    expect(run('bash', '.', 'rm -rf wt')).toMatch(
      /only the orchestrator removes it.*\(a sub-agent reports it instead\)/
    );
    // Only git is known to follow the link; other deletes do in some versions.
    expect(run('bash', '.', 'rm -rf wt')).toMatch(/because it can go through the link/);
    expect(run('powershell', '.', 'ri -r link')).toMatch(/because it can go through the link/);
    expect(run('bash', '.', 'git worktree remove wt')).toMatch(
      /^Blocked: git worktree remove of wt, because it would go through the link .*worktree\.mjs/
    );
    expect(run('bash', 'data', 'rm 11th/sources/index.md')).toMatch(/because .*parse:bsdata/);
    expect(run('bash', 'wt', 'git commit -n')).toMatch(/because .*Instead: .*ask the owner/);
  });

  it('allows a relative path when the folder is unknown', () => {
    expect(checkCommand('rm -rf wt', { shell: 'bash', cwd: null })).toBeNull();
  });

  it.runIf(windows)('reads Git Bash paths and ignores case on Windows', () => {
    const msys = root.replace(/^([A-Za-z]):/, (_, d: string) => `/${d.toLowerCase()}`);
    const posix = msys.replaceAll('\\', '/');
    expect(categorise(run('bash', 'plain', `rm -rf ${posix}/wt`))).toBe('link');
    expect(categorise(run('bash', 'data', 'rm 11TH/Sources/index.md'))).toBe('data');
    expect(
      categorise(run('powershell', 'MAIN', 'Set-Content SRC\\DATA\\ChapterOverlays.JSON x'))
    ).toBe('data');
  });
});

describe('limits on large input', () => {
  const check = (command: string): string | null =>
    checkCommand(command, { shell: 'bash', cwd: root });

  // The clock passes the deadline at the first look for protected data, so a later target, which
  // would be denied, is only reached by a loop that doesn't check the time.
  it.each([
    'rm -f plain/a data/11th/sources/index.md',
    'cp plain/a data/10th/chapterOverlays.json main/src/data',
    'tee plain/a data/11th/sources/index.md',
    'echo > plain/a > data/11th/sources/index.md',
    'rm -f plain/a; rm data/11th/sources/index.md',
  ])('stops between the targets of `%s` once the time limit passes', (command) => {
    const exists = fs.existsSync;
    let now = 0;
    const clock = vi.spyOn(Date, 'now').mockImplementation(() => now);
    const spy = vi.spyOn(fs, 'existsSync').mockImplementation((file) => {
      now = 10_000;
      return exists(file);
    });
    const reason = check(command);
    spy.mockRestore();
    clock.mockRestore();
    expect(reason).toBeNull();
  });

  it('allows a path too long to be real instead of resolving it', () => {
    const data = `${root}/data/11th/sources/`;
    expect(checkWrite(`${data}${'a/'.repeat(500)}b`, { cwd: root })).not.toBeNull();
    expect(checkWrite(`${data}${'a/'.repeat(3000)}b`, { cwd: root })).toBeNull();
    expect(checkWrite('b', { cwd: `${data}${'a/'.repeat(3000)}` })).toBeNull();
  });

  const fill = (unit: string, head = '', tail = ''): string =>
    head + unit.repeat(Math.floor((99_000 - head.length - tail.length) / unit.length)) + tail;

  beforeAll(() => {
    // A name long enough that matching many stars against it would take minutes.
    fs.mkdirSync(path.join(root, 'stars'));
    fs.writeFileSync(path.join(root, 'stars', 'a'.repeat(60)), '');
  });

  it.each([
    ['one very long path', fill('a/', 'rm -rf ')],
    ['many assignments', fill('a=1 ')],
    ['many targets', fill('a ', 'rm -f ')],
    ['a variable that doubles itself', `a=xxxxxxxx;${'a=$a$a;'.repeat(40)}rm $a`],
    ['a glob of many stars', `rm -f stars/${'*a'.repeat(8)}b`],
  ])(
    'finishes in seconds on %s',
    (_, command) => {
      const start = performance.now();
      expect(check(command)).toBeNull();
      // The limit is 2 s plus parsing; the margin is for a busy test runner.
      expect(performance.now() - start).toBeLessThan(6000);
    },
    60_000
  );
});

describe('a worktree named by the end of its path', () => {
  const git = (...args: string[]): void => {
    const identity = ['-c', 'user.name=test', '-c', 'user.email=test@example.invalid'];
    execFileSync('git', ['-C', path.join(root, 'repo'), ...identity, ...args], { stdio: 'ignore' });
  };

  beforeAll(() => {
    fs.mkdirSync(path.join(root, 'repo'));
    git('init', '-q');
    git('commit', '-q', '--allow-empty', '-m', 'test');
    git('worktree', 'add', '-q', '../trees/linked');
    git('worktree', 'add', '-q', '../trees/bare');
    const junction = path.join(root, 'trees', 'linked', 'node_modules');
    fs.symlinkSync(path.join(root, 'target'), junction, 'junction');
  });

  it.each([
    ['link', 'git worktree remove linked'],
    ['link', 'git worktree remove trees/linked'],
    ['link', 'git -C {root}/repo worktree remove --force linked'],
    ['allow', 'git worktree remove bare'],
    ['allow', 'git worktree remove missing'],
  ])('%s: %s', (expected, command) => {
    expect(categorise(run('bash', 'repo', command))).toBe(expected);
  });
});

describe('checkWrite', () => {
  const write = (folder: string, file: string): Expected =>
    categorise(checkWrite(fill(file), { cwd: path.join(root, folder) }));

  it.each([
    ['.', '{root}/data/10th/factions-v3/space-marines.json'],
    ['.', '{win}\\data\\10th\\factions-v3\\new-file.json'],
    ['data', '10th/chapterOverlays.json'],
    ['data', '11th/sources/new/page.md'],
    ['data', '10th/raw-data/game.gst'],
    ['wt', 'src/data/factions-v3/space-marines.json'],
    ['wt', 'src/data/chapterOverlays.json'],
    ['main', 'raw-data/game.gst'],
    ['.', '{root}/link/../data/11th/sources/index.md'],
  ])('denies a write in %s to %s', (folder, file) => {
    expect(write(folder, file)).toBe('data');
  });

  it.each([
    ['wt', 'src/data/units.json'],
    ['wt', 'scripts/parse-bsdata.ts'],
    ['data', '10th/DATA-NOTES.md'],
    ['data', '11th/README.md'],
    ['.', 'other/raw-data/notes.txt'],
    ['.', 'nogit/10th/factions-v3/a.json'],
    ['.', 'plain/chapterOverlays.json'],
  ])('allows a write in %s to %s', (folder, file) => {
    expect(write(folder, file)).toBe('allow');
  });
});

describe('checkRemove', () => {
  const remove = (folder: string): Expected => categorise(checkRemove(fill(folder), { cwd: root }));

  it.each([
    ['link', 'wt'],
    ['link', '{win}\\deep'],
    ['link', 'link/'],
    ['data', 'data'],
    ['data', '{root}/parsed'],
    ['allow', 'plain'],
    ['allow', 'link'],
    ['allow', 'unlinked'],
    ['allow', 'missing'],
  ])('%s: deleting the folder %s', (expected, folder) => {
    expect(remove(folder)).toBe(expected);
  });
});

describe('findHazard', () => {
  it('finds a link a few folders down', () => {
    const found = findHazard(path.join(root, 'deep'), { left: 100 });
    expect(found).toEqual({ link: path.join(root, 'deep', 'a', 'b', 'link') });
  });

  it('gives up, allowing, when the entry budget is spent', () => {
    expect(findHazard(path.join(root, 'deep'), { left: 1 })).toBeNull();
  });

  it('does not look below the depth limit or inside node_modules', () => {
    const far = path.join(root, 'far', ...'abcdefghij'.split(''));
    const hidden = path.join(root, 'far', 'node_modules');
    for (const folder of [far, hidden]) {
      fs.mkdirSync(folder, { recursive: true });
      fs.symlinkSync(path.join(root, 'target'), path.join(folder, 'link'), 'junction');
    }
    expect(findHazard(path.join(root, 'far'), { left: 1000 })).toBeNull();
  });
});

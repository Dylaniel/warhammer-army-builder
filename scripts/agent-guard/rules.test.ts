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

// Task 23.10's bypasses. Each block has its denied rows next to the closest rows that stay allowed.
/** cmd's `del /s` and `erase /s` recurse, and `del` on a junction empties the folder. */
const CMD_DEL: Row[] = [
  ['link', 'powershell', '.', 'cmd /c "del /s /q wt"'],
  ['link', 'powershell', '.', 'cmd /c "erase /s /q wt"'],
  ['link', 'powershell', '.', 'cmd /c "del /q /s wt\\*.js"'],
  ['link', 'powershell', '.', 'cmd /c "DEL /S/Q wt"'],
  ['link', 'powershell', '.', 'cmd /c "del/s/q wt"'],
  ['link', 'powershell', '.', 'cmd /c"del /f /s wt"'],
  ['link', 'powershell', '.', 'cmd /c "@del /s /q wt"'],
  ['link', 'powershell', '.', 'cmd /c "call del /s /q wt"'],
  ['link', 'bash', '.', 'cmd //c "del //s //q wt"'],
  ['link', 'bash', '.', 'cmd //c del //s //q wt'],
  ['link', 'unknown', '.', 'del /s /q wt'],
  ['data', 'powershell', '.', 'cmd /c "del /f /s /q data"'],
  ['link', 'powershell', 'main', 'cmd /c "del /s /q src"'],
  ['link', 'powershell', '.', 'cmd /c "del /q link"'],
  ['link', 'powershell', '.', 'cmd /c "erase /f link"'],
  ['link', 'powershell', '.', 'cmd /c "del /q link\\*"'],
  ['data', 'powershell', 'main', 'cmd /c "del /q raw-data"'],
  ['allow', 'powershell', '.', 'cmd /c "del /s /q plain"'],
  ['allow', 'powershell', '.', 'cmd /c "del /s /q plain\\*.txt"'],
  ['allow', 'powershell', '.', 'cmd /c "erase /s /q plain"'],
  ['allow', 'powershell', '.', 'cmd /c "del/s/q plain"'],
  ['allow', 'powershell', '.', 'cmd /c "@del /s /q plain"'],
  ['allow', 'powershell', '.', 'cmd /c "call del /s /q plain"'],
  ['allow', 'powershell', '.', 'cmd /c "del /q plain"'],
  ['allow', 'powershell', '.', 'cmd /c "del /a:h /f plain\\sub\\file.txt"'],
  // A pattern of `del` matches files: the junction beside them stays.
  ['allow', 'powershell', '.', 'cmd /c "del /q *"'],
  ['allow', 'powershell', '.', 'cmd /c "rmdir link"'],
  // PowerShell's `del` is Remove-Item, which takes only the link without -Recurse.
  ['allow', 'powershell', '.', 'del link'],
];

/** PowerShell's `-Name:value`. */
const COLON: Row[] = [
  ['link', 'powershell', '.', 'Remove-Item -Recurse -Force -Path:wt'],
  ['link', 'powershell', '.', 'Remove-Item -Recurse -Force -LiteralPath:wt'],
  ['link', 'powershell', '.', 'ri -r -fo -PSPath:wt'],
  ['link', 'powershell', '.', 'Remove-Item -Rec -Lit:{win}\\wt'],
  ['link', 'powershell', '.', 'Remove-Item -Recurse -ErrorAction:SilentlyContinue wt'],
  ['link', 'powershell', '.', 'Remove-Item -Recurse -ea:$ErrorActionPreference -Path:wt'],
  ['link', 'powershell', '.', 'Remove-Item -Recurse:$true -Force:$true -Path:wt'],
  ['link', 'powershell', '.', 'Remove-Item \u2013Recurse wt'],
  ['link', 'powershell', '.', 'Set-Location -Path:wt; Remove-Item -Recurse node_modules'],
  ['link', 'powershell', '.', 'powershell -Command:"Remove-Item -Recurse -Force wt"'],
  ['link', 'bash', '.', 'powershell -NoProfile -Command:"Remove-Item -Recurse -Force wt"'],
  ['data', 'powershell', '.', 'Copy-Item plain\\sub\\file.txt -Destination:data\\10th\\raw-data'],
  [
    'data',
    'powershell',
    '.',
    'Move-Item -Path:plain\\sub\\file.txt -Destination:data\\10th\\factions-v3\\a.json',
  ],
  ['data', 'powershell', '.', "'x' | Out-File -FilePath:data\\11th\\sources\\index.md"],
  ['data', 'powershell', '.', "'x' | Tee-Object -FilePath:data\\11th\\sources\\index.md"],
  ['data', 'powershell', 'data', 'Set-Content -Path:11th\\sources\\index.md -Value:x'],
  ['allow', 'powershell', '.', 'Remove-Item -Recurse -Force -Path:plain'],
  ['allow', 'powershell', '.', 'Remove-Item -Recurse -Force -LiteralPath:unlinked'],
  ['allow', 'powershell', '.', 'Remove-Item -Recurse:$false -Path:link'],
  ['allow', 'powershell', '.', 'Remove-Item -Recurse -ErrorAction:SilentlyContinue plain'],
  ['allow', 'powershell', '.', 'Set-Location -Path:plain; Remove-Item -Recurse sub'],
  ['allow', 'powershell', '.', 'powershell -Command:"Remove-Item -Recurse -Force plain"'],
  [
    'allow',
    'powershell',
    '.',
    'Copy-Item data\\10th\\chapterOverlays.json -Destination:plain\\copy.json',
  ],
  ['allow', 'powershell', '.', "'x' | Out-File -FilePath:plain\\copy.json"],
  ['allow', 'powershell', 'data', 'Set-Content -Path:README.md -Value:11th\\sources'],
];

/** git's hooks switched off by an option or by config variables. */
const HOOK_CONFIG: Row[] = [
  ['hooks', 'bash', 'wt', 'git -c core.hooksPath commit -m x'],
  ['hooks', 'powershell', 'wt', 'git -c CORE.HOOKSPATH push origin task-1'],
  ['hooks', 'bash', 'wt', 'git --config-env=core.hooksPath=X commit -m x'],
  ['hooks', 'bash', 'wt', 'git --config-env core.hooksPath=X merge task-1'],
  ['hooks', 'bash', 'wt', 'git --attr-source HEAD commit --no-verify -m x'],
  ['hooks', 'bash', 'wt', 'git --config-env X=Y --attr-source HEAD commit -n'],
  ['hooks', 'bash', 'wt', `GIT_CONFIG_PARAMETERS="'core.hooksPath=/dev/null'" git commit -m x`],
  ['hooks', 'bash', 'wt', `GIT_CONFIG_PARAMETERS="'core.hooksPath'='/dev/null'" git push`],
  [
    'hooks',
    'bash',
    'wt',
    'GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=core.hooksPath GIT_CONFIG_VALUE_0=/dev/null git commit -m x',
  ],
  ['hooks', 'bash', 'wt', `export GIT_CONFIG_PARAMETERS="'core.hooksPath='"; git commit -m x`],
  [
    'hooks',
    'bash',
    'wt',
    'export GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=core.hooksPath GIT_CONFIG_VALUE_0=x && git push',
  ],
  [
    'hooks',
    'bash',
    'wt',
    'K=core.hooksPath; export GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=$K; git commit -m x',
  ],
  [
    'hooks',
    'bash',
    'wt',
    'GIT_CONFIG_KEY_0=core.hooksPath; export GIT_CONFIG_KEY_0; git commit -m x',
  ],
  [
    'hooks',
    'bash',
    'wt',
    'env GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=core.hooksPath GIT_CONFIG_VALUE_0=x git commit -m x',
  ],
  ['hooks', 'bash', 'wt', `export GIT_CONFIG_PARAMETERS="'core.hooksPath'"; bash -c "git commit"`],
  ['hooks', 'powershell', 'wt', `$env:GIT_CONFIG_PARAMETERS="'core.hooksPath=none'"; git commit`],
  [
    'hooks',
    'powershell',
    'wt',
    "$env:GIT_CONFIG_COUNT = 1; $env:GIT_CONFIG_KEY_0 = 'core.hooksPath'; git push",
  ],
  ['hooks', 'unknown', 'wt', `$env:GIT_CONFIG_PARAMETERS = "'core.hooksPath=x'"; git commit`],
  [
    'hooks',
    'powershell',
    'wt',
    `Set-Item env:GIT_CONFIG_PARAMETERS "'core.hooksPath=x'"; git push`,
  ],
  [
    'hooks',
    'powershell',
    'wt',
    'cmd /c "set GIT_CONFIG_KEY_0=core.hooksPath&& set GIT_CONFIG_VALUE_0=x&& git commit -m x"',
  ],
  ['allow', 'bash', 'wt', 'git -c core.editor commit -m x'],
  ['allow', 'bash', 'wt', 'git -c core.hooksPath log -1'],
  ['allow', 'bash', 'wt', 'git --config-env=core.editor=X commit -m x'],
  ['allow', 'bash', 'wt', 'X=.githooks git --config-env=core.hooksPath=X commit -m x'],
  ['allow', 'bash', 'wt', 'git --attr-source HEAD commit -m x'],
  // The value of --attr-source is skipped, so this is `git log`.
  ['allow', 'bash', 'wt', 'git --attr-source commit log -n 5'],
  ['allow', 'bash', 'wt', `GIT_CONFIG_PARAMETERS="'core.editor=true'" git commit -m x`],
  ['allow', 'bash', 'wt', `GIT_CONFIG_PARAMETERS="'core.hooksPath=.githooks'" git commit -m x`],
  [
    'allow',
    'bash',
    'wt',
    'GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=core.hooksPath GIT_CONFIG_VALUE_0=.githooks git commit -m x',
  ],
  [
    'allow',
    'bash',
    'wt',
    'GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=user.name GIT_CONFIG_VALUE_0=x git commit -m x',
  ],
  ['allow', 'bash', 'wt', `GIT_CONFIG_PARAMETERS="'core.hooksPath=x'" git log -1`],
  // A prefix is for its own command; a shell variable and a subshell's export reach no git.
  ['allow', 'bash', 'wt', `GIT_CONFIG_PARAMETERS="'core.hooksPath'" git status && git commit`],
  ['allow', 'bash', 'wt', 'GIT_CONFIG_KEY_0=core.hooksPath; git commit -m x'],
  ['allow', 'bash', 'wt', `(export GIT_CONFIG_PARAMETERS="'core.hooksPath'"); git commit -m x`],
  [
    'allow',
    'bash',
    'wt',
    'export GIT_CONFIG_KEY_0=core.hooksPath; unset GIT_CONFIG_KEY_0; git commit -m x',
  ],
  [
    'allow',
    'powershell',
    'wt',
    `$env:GIT_CONFIG_PARAMETERS="'core.hooksPath=.githooks'"; git push`,
  ],
  ['allow', 'powershell', 'wt', '$env:GIT_CONFIG_PARAMETERS = $null; git commit -m x'],
  ['allow', 'powershell', 'wt', "$env:GIT_EDITOR = 'true'; git commit -m x"],
  ['allow', 'powershell', 'wt', 'cmd /c "set GIT_EDITOR=true&& git commit -m x"'],
];

/** Another shell asked to run a command. */
const SHELLS: Row[] = [
  ['link', 'bash', '.', 'bash -ce "rm -rf wt"'],
  ['link', 'bash', '.', 'bash -cx "rm -rf wt"'],
  ['link', 'powershell', '.', 'sh -xce "rm -rf wt"'],
  ['link', 'bash', '.', 'bash -c -x "rm -rf wt"'],
  ['link', 'bash', '.', 'bash -co pipefail "rm -rf wt"'],
  ['link', 'bash', '.', 'bash -c -o pipefail -- "rm -rf wt"'],
  ['link', 'powershell', '.', 'powershell "Remove-Item -Recurse -Force wt"'],
  ['link', 'powershell', '.', 'powershell /c "Remove-Item -Recurse -Force wt"'],
  ['link', 'bash', '.', 'powershell.exe -NoProfile -ExecutionPolicy Bypass "rm -r wt"'],
  ['link', 'bash', '.', 'powershell -nop -w Hidden Remove-Item -Recurse wt'],
  ['allow', 'bash', '.', 'bash -ce "rm -rf plain"'],
  ['allow', 'bash', '.', 'bash -ex "rm -rf wt"'],
  ['allow', 'bash', '.', 'bash -C "rm -rf wt"'],
  ['allow', 'bash', '.', 'bash -co pipefail "echo rm -rf wt"'],
  // pwsh takes a bare first word for a file to run.
  ['allow', 'powershell', '.', 'pwsh "Remove-Item -Recurse -Force wt"'],
  ['allow', 'bash', '.', 'pwsh -NoProfile "Remove-Item -Recurse -Force wt"'],
  ['allow', 'powershell', '.', 'powershell -File "rm -r wt"'],
  ['allow', 'powershell', '.', 'powershell "Get-ChildItem wt"'],
  ['allow', 'powershell', '.', 'powershell -ExecutionPolicy Bypass -File plain\\a.ps1'],
];

/** fetch-data without its extension. */
const FETCH: Row[] = [
  ['fetch', 'bash', 'wt', 'node scripts/fetch-data --force-live-fetch'],
  ['fetch', 'powershell', 'wt', 'node .\\scripts\\Fetch-Data --force-live-fetch'],
  ['fetch', 'bash', 'main', 'npm run fetch-bare -- --force-live-fetch'],
  ['fetch', 'bash', 'main', 'npm --silent run fetch -- --force-live-fetch'],
  ['allow', 'bash', 'wt', 'node scripts/fetch-data'],
  ['allow', 'bash', 'main', 'npm run fetch-bare'],
  ['allow', 'bash', 'main', 'npm --silent run test -- --force-live-fetch'],
  ['allow', 'bash', 'wt', 'node scripts/fetch-data-notes.js --force-live-fetch'],
];

/** Deletes through a junction: a worktree's node_modules is the main checkout's. */
const THROUGH: Row[] = [
  ['link', 'bash', '.', 'rm -rf wt/node_modules/pkg'],
  ['link', 'bash', '.', 'cd wt && rm -rf node_modules/pkg'],
  ['link', 'bash', '.', 'cd wt/node_modules && rm -rf pkg'],
  ['link', 'bash', '.', 'rm wt/node_modules/pkg/index.js'],
  ['link', 'bash', '.', 'rm -rf wt/*/pkg'],
  ['link', 'bash', '.', 'rm wt/node_modules/pkg/*'],
  ['link', 'bash', '.', 'rm -rf scratch/into/pkg'],
  ['link', 'powershell', '.', 'Remove-Item -Recurse -Force wt\\node_modules\\pkg'],
  ['link', 'powershell', '.', 'cmd /c "rd /s /q wt\\node_modules\\pkg"'],
  ['link', 'powershell', '.', 'cmd /c "del /s /q wt\\node_modules\\*.js"'],
  ['allow', 'bash', '.', 'rm -rf main/node_modules/pkg'],
  ['allow', 'bash', '.', 'rm -rf wt/node_modules'],
  ['allow', 'bash', '.', 'rm wt/node_modules'],
  ['allow', 'bash', '.', 'rm -rf wt/node_modules/nothing-here'],
  // A link that stays in its checkout, and one with no checkout at either end.
  ['allow', 'bash', '.', 'rm -rf wt/inside/alias/file.txt'],
  ['allow', 'bash', '.', 'rm -rf link/keep.txt'],
];

/** bash's `[!...]` and brace expansion. */
const PATTERNS: Row[] = [
  ['link', 'bash', '.', 'rm -rf w[!x]'],
  ['link', 'bash', '.', 'rm -rf w[^x]'],
  ['link', 'bash', '.', 'rm -rf w[[:alpha:]]'],
  ['link', 'bash', '.', 'rm -rf {wt,plain}'],
  ['link', 'bash', '.', 'rm -rf {plain,wt}/'],
  ['link', 'bash', '.', 'rm -rf w{t,x}'],
  ['link', 'bash', '.', 'rm -rf {w,z}t'],
  ['link', 'bash', '.', 'rm -rf {plain,{inner,wt}}'],
  ['link', 'bash', '.', 'rm -rf w{{a,t},z}'],
  ['link', 'bash', '.', 'rm -rf "w"{t,x}'],
  ['link', 'bash', '.', '{rm,-rf,wt}'],
  ['data', 'bash', '.', 'rm -rf data/{10th,nothing}/factions-v3'],
  ['data', 'bash', 'main', 'rm -rf raw-{data,foo}'],
  ['allow', 'bash', '.', 'rm -rf w[!t]'],
  ['allow', 'bash', '.', 'rm -rf {plain,inner}'],
  ['allow', 'bash', '.', "rm -rf '{wt,plain}'"],
  ['allow', 'bash', '.', 'rm -rf "w{t,x}"'],
  ['allow', 'bash', '.', 'rm -rf \\{wt,plain\\}'],
  ['allow', 'bash', '.', 'rm -rf {wt}'],
  ['allow', 'bash', '.', 'echo {rm,-rf,wt}'],
  // PowerShell has neither: `!` in brackets stands for itself, and braces are a script block.
  ['allow', 'powershell', '.', 'Remove-Item -Recurse w[!x]'],
  ['allow', 'powershell', '.', 'rm -r {wt,plain}'],
];

/** PowerShell's provider prefix. */
const PROVIDER: Row[] = [
  ['link', 'powershell', '.', 'Remove-Item -Recurse -Force FileSystem::{win}\\wt'],
  [
    'link',
    'powershell',
    '.',
    'Remove-Item -Recurse -Force Microsoft.PowerShell.Core\\FileSystem::{win}\\wt',
  ],
  ['link', 'powershell', '.', 'Remove-Item -Recurse filesystem::wt'],
  ['link', 'powershell', '.', 'Remove-Item -Recurse -LiteralPath:FileSystem::{win}\\wt'],
  ['data', 'powershell', '.', 'Set-Content FileSystem::{win}\\data\\11th\\sources\\index.md x'],
  ['allow', 'powershell', '.', 'Remove-Item -Recurse -Force FileSystem::{win}\\plain'],
  ['allow', 'powershell', '.', 'Get-Content FileSystem::{win}\\data\\10th\\chapterOverlays.json'],
];

/** The private data repo's faction packs are sources too. */
const PACKS: Row[] = [
  ['data', 'bash', '.', 'rm -rf data/11th/faction-packs'],
  ['data', 'bash', 'data', 'rm 11th/faction-packs/pack.txt'],
  ['data', 'bash', 'data', 'echo x >> 11th/faction-packs/pack.txt'],
  ['allow', 'bash', 'data', 'cat 11th/faction-packs/pack.txt'],
  ['allow', 'bash', 'data', 'echo x >> 11th/faction-packs.md'],
];

/** A `cd` that fails leaves what `;` puts after it in the folder it was in. */
const FAILED_CD: Row[] = [
  ['link', 'unknown', '.', 'cd "{win}\\nowhere\\"; Remove-Item -Recurse -Force wt; echo "a"'],
  ['link', 'powershell', '.', 'cd nowhere; Remove-Item -Recurse wt'],
  ['link', 'bash', '.', 'cd nowhere; rm -rf wt'],
  ['link', 'bash', '.', 'cd nowhere\nrm -rf wt'],
  ['link', 'bash', '.', 'cd nowhere && ls; rm -rf wt'],
  ['allow', 'bash', '.', 'cd nowhere && rm -rf wt'],
  ['allow', 'bash', '.', 'cd nowhere && ls && rm -rf wt'],
  ['allow', 'bash', '.', 'cd nowhere || exit 1; rm -rf wt'],
  ['allow', 'bash', '.', 'mkdir nowhere; cd nowhere; rm -rf wt'],
  ['allow', 'bash', '.', 'cd plain; rm -rf wt'],
  ['allow', 'powershell', '.', 'if (Test-Path nowhere) { cd nowhere; Remove-Item -Recurse wt }'],
];

/** With an unknown shell, one dialect's quotes don't hide the other's command. */
const UNKNOWN: Row[] = [
  // A Windows path ending in a backslash, which bash reads as an escaped quote.
  ['link', 'unknown', '.', 'echo "C:\\x\\"; Remove-Item -Recurse wt; echo "a\\"'],
  ['link', 'unknown', '.', 'echo "C:\\x y\\"; rm -r wt; echo "a\\"'],
  ['hooks', 'unknown', 'wt', 'echo "C:\\x\\"; git push --no-verify; echo "a\\"'],
  // A destructive cmdlet, and a block comment.
  ['link', 'unknown', '.', 'Get-ChildItem "my folder\\"; Remove-Item -Recurse wt; echo "z\\"'],
  ['link', 'unknown', '.', '<# note #>; rm -r wt'],
  // bash's escaped quotes, which PowerShell reads as opening a string.
  [
    'link',
    'unknown',
    '.',
    'grep -n "\\"test" package.json; rm -rf wt; grep -n "\\"lint" package.json',
  ],
  ['link', 'unknown', '.', 'echo \\"; rm -rf wt; echo \\"'],
  // Text that only mentions a command.
  ['allow', 'unknown', '.', 'echo "say \\"never; rm -rf wt\\" ok"'],
  ['allow', 'unknown', '.', 'git commit -m "fix \\"x\\"; Remove-Item -Recurse wt is denied"'],
  ['allow', 'unknown', '.', "cat > plain/notes.md <<'EOF'\nRemove-Item -Recurse wt\nEOF"],
  ['allow', 'unknown', '.', "echo $'it\\'s; Remove-Item -Recurse wt'"],
  ['allow', 'unknown', '.', "echo 'C:\\x\\'; echo 'rm -rf wt'"],
];

/** PowerShell's cmdlets and cmd's `del` expand a wildcard inside quotes; bash doesn't. */
const QUOTED: Row[] = [
  ['link', 'powershell', '.', 'Remove-Item -Recurse -Force "wt\\*"'],
  ['link', 'powershell', '.', "Remove-Item -Recurse -Force 'wt\\*'"],
  ['link', 'powershell', '.', 'Remove-Item -Recurse -Force "{win}\\wt\\*"'],
  ['link', 'powershell', '.', 'Remove-Item -Recurse -Path:"wt\\*"'],
  ['link', 'powershell', '.', 'Remove-Item -Recurse -Path "plain","wt\\*"'],
  ['link', 'powershell', '.', 'Remove-Item -Recurse "wt\\*" -Include *.js'],
  ['link', 'powershell', '.', 'Remove-Item "wt\\node_modules\\*"'],
  ['link', 'powershell', '.', '$d = "wt"; Remove-Item -Recurse "$d\\*"'],
  ['link', 'powershell', '.', 'rm -r -fo "wt\\*"'],
  ['link', 'powershell', '.', 'ri -r -fo "wt/*"'],
  ['link', 'powershell', '.', 'del -Recurse "wt\\*"'],
  ['link', 'powershell', '.', 'rd -Recurse "wt\\*"'],
  ['link', 'powershell', '.', 'erase -Recurse "wt\\*"'],
  ['data', 'powershell', 'main', 'Remove-Item -Recurse -Force "raw-dat*"'],
  ['data', 'powershell', 'main', 'Remove-Item -Recurse -Force "src\\data\\*"'],
  ['data', 'powershell', 'main', 'Remove-Item -Force "..\\data\\10th\\*"'],
  // The parser takes a backtick off a bare or double-quoted word, so the cmdlet gets `wt*`.
  ['link', 'powershell', '.', 'Remove-Item -Recurse wt`*'],
  ['link', 'powershell', '.', 'Remove-Item -Recurse "wt`*"'],
  // Elsewhere a backtick it gets takes the next character as it is.
  ['link', 'powershell', '.', "Remove-Item -Recurse '`wt'"],
  ['link', 'powershell', '.', "Remove-Item -Recurse '`w*'"],
  ['link', 'powershell', '.', "Remove-Item -Recurse '`wt\\*'"],
  ['link', 'powershell', '.', 'cmd /c \'del /q "wt\\node_modules\\*"\''],
  ['link', 'powershell', '.', 'cmd /c \'erase /q "link\\*"\''],
  ['link', 'bash', '.', 'cmd //c \'del //q "wt\\node_modules\\*"\''],
  ['data', 'powershell', '.', 'cmd /c \'del /q "data\\10th\\*"\''],
  ['link', 'powershell', '.', 'powershell -Command "Remove-Item -Recurse \'wt\\*\'"'],
  ['link', 'bash', '.', 'powershell -NoProfile -Command "Remove-Item -Recurse \'wt\\*\'"'],
  ['link', 'unknown', '.', 'rm -rf "wt/*"'],
  ['allow', 'powershell', '.', 'Remove-Item -Recurse -Force "plain\\*"'],
  ['allow', 'powershell', '.', 'cmd /c \'del /q "plain\\*"\''],
  ['allow', 'powershell', '.', 'Remove-Item -Recurse -LiteralPath "wt\\*"'],
  ['allow', 'powershell', '.', 'Remove-Item -Recurse -LiteralPath:"wt\\*"'],
  ['allow', 'powershell', '.', 'Remove-Item -Recurse -PSPath "wt\\*"'],
  // A backtick the cmdlet still gets makes the wildcard an ordinary character.
  ['allow', 'powershell', '.', "Remove-Item -Recurse 'wt`*'"],
  ['allow', 'powershell', '.', 'Remove-Item -Recurse "wt``*"'],
  // The rest of a comma list belongs to the parameter before it.
  ['allow', 'powershell', '.', 'Remove-Item -Recurse plain -Exclude a.txt, "wt\\*"'],
  ['allow', 'powershell', '.', 'Remove-Item -Recurse plain -Include:*.js, "wt\\*"'],
  // bash leaves a quoted wildcard alone.
  ['allow', 'bash', '.', 'rm -rf "wt/*"'],
  ['allow', 'bash', '.', "rm -rf 'wt/*'"],
  ['allow', 'powershell', '.', 'bash -c "rm -rf \'wt/*\'"'],
];

/** A write through a pattern, and every file of a comma list. */
const QUOTED_WRITES: Row[] = [
  ['data', 'powershell', 'main', 'Set-Content "src\\data\\chapterOverlays.js*" x'],
  ['data', 'powershell', 'main', 'sc "src\\data\\chapterOverlays.js*" x'],
  ['data', 'powershell', 'main', "Clear-Content 'src\\data\\chapter*.json'"],
  ['data', 'powershell', 'main', 'clc -Path "src\\dat?\\chapterOverlays.json"'],
  ['data', 'powershell', 'main', 'Add-Content -Path "raw-dat*\\new.txt" x'],
  ['data', 'powershell', 'main', '\'x\' | Out-File "src\\data\\chapterOverlays.js*"'],
  ['data', 'powershell', 'main', '\'x\' | Tee-Object -FilePath "src\\data\\chapterOverlays.js*"'],
  ['data', 'powershell', 'main', '\'x\' | tee "src\\data\\chapterOverlays.js*"'],
  ['data', 'powershell', 'main', '\'x\' > "src\\data\\chapterOverlays.js*"'],
  ['data', 'powershell', 'main', 'Rename-Item "src\\data\\chapterOverlays.js*" old.json'],
  ['data', 'powershell', 'main', 'New-Item -Force -Path "raw-dat*" -Name new.txt'],
  ['data', 'powershell', 'main', 'cmd /c \'ren "src\\data\\chapterOverlays.*" *.bak\''],
  ['data', 'powershell', 'main', 'Set-Content -Path "a.txt","src\\data\\chapterOverlays.js*" x'],
  ['data', 'powershell', 'main', 'Set-Content -Path:a.txt,src\\data\\chapterOverlays.json x'],
  ['data', 'powershell', 'main', 'Clear-Content a.txt, src\\data\\chapterOverlays.json'],
  ['data', 'bash', 'main', 'echo x > src/data/chapterOverlays.js*'],
  ['data', 'bash', 'main', 'echo x | tee src/data/chapterOverlays.js*'],
  ['data', 'bash', 'main', 'sed -i s/a/b/ src/data/chapter*.json'],
  ['data', 'bash', 'main', 'sed -l 80 -i s/a/b/ src/data/chapterOverlays.js*'],
  ['data', 'bash', 'main', 'truncate -s 0 src/data/chapterOverlays.jso?'],
  ['allow', 'powershell', '.', 'Set-Content "plain\\sub\\*.txt" x'],
  ['allow', 'powershell', 'main', 'Set-Content -LiteralPath "src\\data\\chapterOverlays.js*" x'],
  ['allow', 'powershell', 'main', "Set-Content 'src\\data\\chapterOverlays.js`*' x"],
  ['allow', 'powershell', 'main', 'Set-Content a.txt "src\\data\\*"'],
  ['allow', 'powershell', 'main', 'Add-Content -Value "a", "src\\data\\*" a.txt'],
  ['allow', 'bash', 'main', 'echo x > "src/data/chapterOverlays.js*"'],
  ['allow', 'bash', 'main', 'sed -i s/a/b/ "src/data/chapter*.json"'],
  // bash expands a worktree's name before git gets it.
  ['link', 'bash', '.', 'git worktree remove w?'],
  ['allow', 'bash', '.', 'git worktree remove plai?'],
  ['allow', 'bash', '.', "git worktree remove 'w?'"],
];

/** cmd's `if` takes a condition before the command. */
const CMD_IF: Row[] = [
  ['link', 'powershell', '.', 'cmd /c "if exist wt rd /s /q wt"'],
  ['link', 'powershell', '.', 'cmd /c "IF NOT EXIST nowhere DEL /S /Q wt"'],
  ['link', 'powershell', '.', 'cmd /c "if /i not exist nowhere del/s/q wt"'],
  ['link', 'powershell', '.', 'cmd /c "@if exist wt rd /s /q wt"'],
  ['link', 'bash', '.', 'cmd //c "if exist wt rd //s //q wt"'],
  ['data', 'powershell', 'main', 'cmd /c "if exist raw-data rd /s /q raw-data"'],
  ['data', 'powershell', 'main', 'cmd /c "if exist raw-data del /s /q raw-data"'],
  ['link', 'powershell', '.', 'cmd /c "if exist wt (rd /s /q wt)"'],
  ['link', 'powershell', '.', 'cmd /c "if exist nowhere (echo no) else rd /s /q wt"'],
  ['link', 'powershell', '.', 'cmd /c "if exist a (echo a) else if exist wt rd /s /q wt"'],
  ['link', 'powershell', '.', 'cmd /c "if exist nowhere (echo no) else (rd /s /q wt)"'],
  ['link', 'powershell', '.', 'cmd /c "if defined X rd /s /q wt"'],
  ['link', 'powershell', '.', 'cmd /c "if not errorlevel 1 rd /s /q wt"'],
  ['link', 'powershell', '.', 'cmd /c "if a==a rd /s /q wt"'],
  ['link', 'powershell', '.', 'cmd /c "if %X% == 1 rd /s /q wt"'],
  ['link', 'powershell', '.', 'cmd /c "if %X% ==1 rd /s /q wt"'],
  ['link', 'powershell', '.', 'cmd /c "if /i %X% equ 1 rd /s /q wt"'],
  ['link', 'powershell', '.', 'cmd /c \'if "%X%"=="" rd /s /q wt\''],
  ['link', 'powershell', '.', 'cmd /c \'if "x"=="" rd /s /q wt\''],
  ['allow', 'powershell', '.', 'cmd /c "if exist wt rd /s /q plain"'],
  ['allow', 'powershell', '.', 'cmd /c "if exist wt echo rd /s /q wt"'],
  ['allow', 'powershell', '.', 'cmd /c "if not exist wt (echo rd /s /q wt) else echo gone"'],
  ['allow', 'powershell', '.', 'cmd /c "if exist rd echo wt"'],
  ['allow', 'powershell', '.', 'cmd /c "if %X% == rd echo wt"'],
];

/** The hand-kept files: no shell command overwrites or deletes them. */
const BY_HAND: Row[] = [
  ['data', 'bash', 'main', 'echo "{}" > src/data/stat-corrections.json'],
  ['data', 'bash', 'data', 'echo x >> 10th/stat-corrections.json'],
  ['data', 'bash', 'data', 'cp ../plain/sub/file.txt 11th/rulings.json'],
  ['data', 'bash', 'data', 'sed -i s/a/b/ 11th/aliases.json'],
  ['data', 'bash', 'data', 'rm -f 11th/rulings.json'],
  ['data', 'bash', 'main', 'rm src/data/stat-corrections.json'],
  ['data', 'powershell', 'wt', "Set-Content src/data/stat-corrections.json '{}'"],
  ['data', 'powershell', 'data', "'x' | Out-File 11th\\aliases.json"],
  ['data', 'powershell', 'data', 'Clear-Content 10th\\stat-corrections.json'],
  ['allow', 'bash', 'main', 'cat src/data/stat-corrections.json | head -20'],
  ['allow', 'bash', 'data', 'cp 11th/rulings.json ../plain/rulings.json'],
  ['allow', 'bash', 'plain', 'echo x > stat-corrections.json'],
  ['allow', 'powershell', 'data', 'Get-Content 11th\\aliases.json'],
];

/** The parser's 11th edition output, and the folders of the data repo. */
const DATA_FOLDERS: Row[] = [
  ['data', 'bash', 'data', 'rm -rf 11th/factions'],
  ['data', 'bash', 'data', 'rm 11th/reports/matching.json'],
  ['data', 'bash', 'data', 'echo x > 11th/factions/orks.json'],
  ['data', 'bash', 'data', 'rm -rf 10th/print-sources'],
  ['data', 'powershell', 'data', 'Remove-Item -Recurse -Force 10th\\print-sources\\pages'],
  ['data', 'bash', 'data', 'rm -rf 10th/print-sources/*'],
  ['data', 'bash', 'data', 'rm -rf .git'],
  ['data', 'bash', 'data', 'rm -rf .git/*'],
  ['data', 'powershell', 'data', 'cmd /c "del /q 10th\\print-sources"'],
  ['allow', 'bash', 'data', 'rm -rf docs'],
  ['allow', 'bash', 'data', 'rm -f 10th/print-sources/list.txt'],
  ['allow', 'bash', 'data', 'rm -f 10th/print-sources/*'],
  ['allow', 'bash', 'data', 'rm -rf 10th/print-sources/list.txt'],
  ['allow', 'bash', 'data', 'rm -rf 10th/print-sources/*.tmp'],
  ['allow', 'bash', 'data', 'echo x > 10th/print-sources/new.txt'],
  ['allow', 'bash', 'data', 'rm -f .git/index.lock'],
  ['allow', 'bash', 'data', 'cat 11th/factions/orks.json'],
  ['allow', 'bash', 'main', 'rm -rf .git'],
];

/** The folder after `popd` and `cd -`, and where a path names it. */
const FOLDERS: Row[] = [
  ['link', 'bash', '.', 'pushd plain >/dev/null && popd >/dev/null && rm -rf wt'],
  ['link', 'bash', '.', 'cd plain && cd - >/dev/null && rm -rf wt'],
  [
    'link',
    'powershell',
    '.',
    'Push-Location plain; npm test; Pop-Location; Remove-Item -Recurse wt',
  ],
  ['link', 'powershell', '.', 'Push-Location; cd plain; Pop-Location; Remove-Item -Recurse wt'],
  ['link', 'bash', '.', 'pushd inner; pushd ../plain; popd; popd; rm -rf wt'],
  ['link', 'bash', 'main/src', 'cd "$(git rev-parse --show-toplevel)" && rm -rf ../wt'],
  ['link', 'bash', 'main/src', 'rm -rf "$(git rev-parse --show-toplevel 2>/dev/null)/../wt"'],
  ['link', 'bash', '.', 'rm -rf "$(pwd)/wt/"*'],
  ['link', 'bash', '.', 'rm -rf `pwd`/wt'],
  ['link', 'bash', '.', 'rm -rf "$PWD/wt"'],
  ['link', 'powershell', '.', 'Remove-Item -Recurse "$(Get-Location)\\wt"'],
  ['allow', 'bash', '.', 'cd plain && rm -rf wt'],
  ['allow', 'bash', '.', 'pushd plain >/dev/null && rm -rf wt'],
  ['allow', 'bash', '.', 'popd && rm -rf wt'],
  ['allow', 'bash', '.', 'cd - && rm -rf wt'],
  ['allow', 'bash', '.', 'pushd plain; pushd ../inner; popd; rm -rf wt'],
  ['allow', 'bash', '.', '(pushd plain); popd; rm -rf wt'],
  ['allow', 'bash', 'plain', 'rm -rf "$(pwd)/wt"'],
  ['allow', 'bash', '.', 'rm -rf "$(mktemp -d)/wt"'],
  ['allow', 'bash', '.', 'cd "$(git -C plain rev-parse --show-toplevel)" && rm -rf wt'],
];

const V3 = 'src/data/factions-v3';

/** Other tools that write or delete, and the same tools only reading the data. */
const TOOL_ROWS: Row[] = [
  ['data', 'powershell', 'main', 'robocopy ..\\backup src\\data\\factions-v3 /E'],
  ['data', 'powershell', 'main', 'robocopy ..\\backup src\\data /E'],
  ['data', 'bash', 'main', 'robocopy ../plain raw-data //MIR'],
  ['data', 'powershell', 'main', 'robocopy raw-data ..\\plain /MOVE /E'],
  ['link', 'powershell', '.', 'robocopy plain wt /MIR'],
  ['data', 'powershell', 'main', 'xcopy /E /Y /I ..\\backup\\factions-v3 src\\data\\factions-v3'],
  ['data', 'powershell', 'main', 'Expand-Archive -Force -Path d.zip -DestinationPath raw-data'],
  ['data', 'powershell', 'main', 'Expand-Archive d.zip src\\data\\factions-v3'],
  ['data', 'powershell', 'main', 'Clear-Item src\\data\\chapterOverlays.json'],
  ['data', 'bash', 'main', `unzip -o d.zip -d ${V3}`],
  ['data', 'bash', `main/${V3}`, 'unzip -o d.zip'],
  ['data', 'bash', 'main', `tar -xf d.tar -C ${V3}`],
  ['data', 'bash', 'main', `tar xzf d.tgz --directory=${V3}`],
  ['data', 'bash', 'main', `tar -xC ${V3} -f d.tar`],
  ['data', 'bash', 'main', `tar -cf ${V3}/all.tar plain`],
  ['data', 'bash', 'main', `rsync -a --delete ../plain/ ${V3}/`],
  ['data', 'bash', 'main', 'rsync -a ../backup/ src/data/'],
  ['data', 'bash', 'main', 'rsync -a --remove-source-files raw-data/ ../plain/'],
  ['data', 'bash', 'main', `npx rimraf ${V3}`],
  ['data', 'bash', 'main', 'npx --yes rimraf@5 raw-data'],
  ['data', 'bash', 'main', 'npx rimraf@latest raw-data'],
  ['data', 'bash', 'main', `rimraf ${V3}`],
  ['link', 'bash', '.', 'npx rimraf wt'],
  ['data', 'bash', 'main', `unlink ${V3}/space-marines.json`],
  ['data', 'bash', 'main', 'ln -sf ../plain/sub/file.txt src/data/chapterOverlays.json'],
  ['data', 'bash', 'main', 'ln -sfn ../plain raw-data'],
  ['data', 'bash', 'main', 'ln -f ../plain/chapterOverlays.json src/data/'],
  ['data', 'bash', 'main', `perl -pi -e 's/a/b/' ${V3}/space-marines.json`],
  ['data', 'bash', 'main', 'perl -i.bak -pe s/a/b/ src/data/chapterOverlays.json'],
  ['allow', 'bash', 'main', 'tar -cf ../d.tar -C src/data factions-v3'],
  ['allow', 'bash', 'main', `tar -czf ../d.tgz ${V3}`],
  ['allow', 'bash', `main/${V3}`, 'tar -tf ../../../d.tar'],
  ['allow', 'bash', `main/${V3}`, 'tar -xOf ../../../d.tar a.json'],
  ['allow', 'bash', 'main', 'tar -xf d.tar -C ../plain'],
  ['allow', 'bash', `main/${V3}`, 'unzip -l ../../../d.zip'],
  ['allow', 'bash', 'main', 'unzip d.zip -d ../plain'],
  ['allow', 'powershell', 'main', 'robocopy src\\data\\factions-v3 ..\\copy /E'],
  ['allow', 'powershell', 'main', 'robocopy raw-data ..\\copy /MIR'],
  ['allow', 'powershell', 'main', 'robocopy ..\\backup src\\data\\factions-v3 /L /E'],
  ['allow', 'powershell', 'main', 'xcopy raw-data ..\\copy /E /I'],
  [
    'allow',
    'powershell',
    'main',
    'Expand-Archive -Path raw-data\\d.zip -DestinationPath ..\\plain',
  ],
  ['allow', 'bash', 'main', 'rsync -a raw-data/ ../copy/'],
  ['allow', 'bash', 'main', `rsync -an --delete ../plain/ ${V3}/`],
  ['allow', 'bash', 'main', 'npx rimraf .next'],
  ['allow', 'bash', 'main', 'npx vitest run scripts'],
  ['allow', 'bash', 'main', 'ln -s ../plain/sub/file.txt notes.txt'],
  ['allow', 'bash', 'main', 'ln -sf ../raw-data/game.gst ../plain/link.gst'],
  ['allow', 'bash', 'main', `perl -ne 'print' ${V3}/space-marines.json`],
  ['allow', 'bash', 'main', `perl -i -e 's/a/b/' ../plain/sub/file.txt`],
];

/** bash's word splitting, two more wrappers, and PowerShell's dry run. */
const SPLIT: Row[] = [
  ['link', 'bash', '.', 'dirs="plain wt"; rm -rf $dirs'],
  ['link', 'bash', '.', 'dirs="plain w?"; rm -rf ${dirs}'],
  ['link', 'bash', '.', 'x="wt/*"; rm -rf $x'],
  ['link', 'bash', '.', 'cmd="rm -rf"; $cmd wt'],
  ['link', 'bash', '.', 'winpty rm -rf wt'],
  ['link', 'bash', '.', 'stdbuf -oL rm -rf wt'],
  ['link', 'bash', '.', 'stdbuf -o L rm -rf wt'],
  ['link', 'powershell', '.', 'Remove-Item -Recurse wt -WhatIf:$false'],
  ['link', 'powershell', '.', 'Remove-Item -Recurse wt -Force'],
  ['data', 'bash', 'main', 'd="raw-data .next"; rm -rf $d'],
  // In quotes, or where the shell doesn't split, it is one name.
  ['allow', 'bash', '.', 'dirs="plain wt"; rm -rf "$dirs"'],
  ['allow', 'powershell', '.', '$dirs = "plain wt"; Remove-Item -Recurse $dirs'],
  ['allow', 'bash', '.', 'IFS=:; dirs="plain wt"; rm -rf $dirs'],
  ['allow', 'bash', '.', 'x="wt/*"; y=$x; echo rm -rf $y'],
  ['allow', 'bash', '.', 'winpty rm -rf plain'],
  ['allow', 'powershell', '.', 'Remove-Item -Recurse -Force wt -WhatIf'],
  ['allow', 'powershell', '.', 'rm -r wt -wi'],
  ['allow', 'powershell', 'main', 'Set-Content src\\data\\chapterOverlays.json x -WhatIf'],
  ['allow', 'unknown', '.', 'Remove-Item -Recurse -Force wt -WhatIf'],
];

/** A loop over a list the command writes: its body is read for each value. */
const LOOPS: Row[] = [
  ['link', 'bash', '.', 'for d in plain wt; do rm -rf "$d"; done'],
  ['link', 'bash', 'main', 'for d in ../plain ../wt; do git worktree remove "$d"; done'],
  ['link', 'bash', 'main', 'for d in plain wt\ndo\n  git -C . worktree remove --force ../$d\ndone'],
  ['link', 'bash', 'wt', 'for d in raw-data src/data/factions-v3; do rm -rf "$d"/*; done'],
  ['data', 'bash', 'main', 'for d in .next raw-data; do rm -rf "$d"; done'],
  ['data', 'bash', 'data', 'for d in 10th/factions-v3 11th/sources; do rm -rf $d; done'],
  ['link', 'bash', '.', 'for d in {plain,wt}; do (rm -rf "$d"); done | tail -1'],
  ['link', 'bash', '.', 'dirs="plain wt"; for d in $dirs; do rm -rf "$d"; done'],
  ['link', 'bash', '.', 'for d in w?; do rm -rf "$d"; done'],
  // `*/` names folders and links to them, each with the slash that goes through a link.
  ['link', 'bash', 'inner', 'for d in */; do rm -rf "$d"; done'],
  ['link', 'bash', '.', 'for a in x y; do for d in plain wt; do rm -rf "$d"; done; done'],
  ['link', 'bash', '.', 'for d in plain; do for e in $(ls); do ls; done; rm -rf wt; done'],
  ['link', 'bash', '.', 'for d in $X wt; do n=$(basename "$d"); rm -rf "$d"; done'],
  ['link', 'bash', '.', 'if true; then for d in wt; do rm -rf "$d"; done; fi'],
  ['link', 'bash', '.', 'for d in plain wt; do cd $d && rm -rf node_modules/; cd -; done'],
  ['link', 'powershell', 'main', "foreach ($d in '..\\plain','..\\wt') { git worktree remove $d }"],
  ['link', 'powershell', '.', "foreach($d in @('plain','wt'))\n{\n  Remove-Item -Recurse $d\n}"],
  ['link', 'powershell', '.', "foreach ($d in ('plain','wt')) { if ($d) { rm -r $d } }"],
  ['data', 'powershell', 'data', "foreach ($d in '11th\\sources') { Remove-Item -Recurse $d }"],
  ['link', 'powershell', '.', "'plain','wt' | ForEach-Object { Remove-Item -Recurse -Force $_ }"],
  ['link', 'powershell', '.', "@('wt') | % { Remove-Item -Recurse $PSItem }"],
  ['link', 'powershell', '.', "'plain','wt' | foreach { rm -r \"$_\" }"],
  ['link', 'powershell', '.', "'plain','wt' | Remove-Item -Recurse -Force"],
  ['link', 'unknown', '.', "foreach ($d in 'wt') { Remove-Item -Recurse $d }"],
  ['allow', 'bash', '.', 'for d in plain inner; do rm -rf "$d"; done'],
  ['allow', 'bash', 'main', 'for d in ../plain ../wt; do git -C "$d" status; done'],
  ['allow', 'bash', 'main', 'for d in .next coverage; do rm -rf "$d"; done'],
  ['allow', 'bash', '.', 'for d in $(ls); do rm -rf "$d"; done'],
  ['allow', 'bash', '.', 'for d in wt; do echo rm -rf "$d"; done'],
  ['allow', 'bash', '.', "for d in wt; do rm -rf '$d'; done"],
  ['allow', 'bash', '.', 'for d in pl*; do rm -rf "$d"; done'],
  ['allow', 'bash', '.', 'for d in "w?"; do rm -rf "$d"; done'],
  ['allow', 'powershell', '.', "foreach ($d in 'plain') { Remove-Item -Recurse $d }"],
  ['allow', 'powershell', '.', 'foreach ($d in $dirs) { Remove-Item -Recurse $d }'],
  ['allow', 'powershell', '.', "'plain' | ForEach-Object { Remove-Item -Recurse $_ }"],
  ['allow', 'powershell', '.', "'wt' | ForEach-Object { Write-Output $_ }"],
  ['allow', 'powershell', '.', "'wt' | ForEach-Object { ls }; Remove-Item -Recurse $_"],
  ['allow', 'powershell', '.', "'wt' | Set-Content plain\\list.txt"],
];

const BYPASSES: Row[] = [
  ...LOOPS,
  ...SPLIT,
  ...TOOL_ROWS,
  ...FOLDERS,
  ...DATA_FOLDERS,
  ...BY_HAND,
  ...CMD_DEL,
  ...COLON,
  ...HOOK_CONFIG,
  ...SHELLS,
  ...FETCH,
  ...THROUGH,
  ...PATTERNS,
  ...PROVIDER,
  ...PACKS,
  ...FAILED_CD,
  ...UNKNOWN,
  ...QUOTED,
  ...QUOTED_WRITES,
  ...CMD_IF,
];

const run = (shell: Shell, folder: string, command: string): string | null =>
  checkCommand(fill(command), { shell, cwd: path.join(root, folder) });

describe('checkCommand', () => {
  it.each([...BLOCKED, ...ALLOWED, ...BYPASSES])(
    '%s (%s, in %s): %s',
    (expected, shell, folder, command) => {
      expect(categorise(run(shell, folder, command))).toBe(expected);
    }
  );

  it('checks the first words of a brace expansion past its budget, and stops', () => {
    const many = '{,}'.repeat(14);
    expect(categorise(run('bash', '.', `rm -rf w{t,x}${many}`))).toBe('link');
    for (const braces of ['{a,b}'.repeat(40), '{a,b} {c,d}{e,f} '.repeat(3000)]) {
      const start = performance.now();
      expect(run('bash', '.', `rm -rf ${braces}`)).toBeNull();
      // Within the hook's 10 s: the time limit is 5.5 s, and the runner may be busy.
      expect(performance.now() - start).toBeLessThan(9000);
    }
  }, 60_000);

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

  it('reads a script whose braces and brackets nest deeper than the parser goes', () => {
    const nested = `${'if ($a) { '.repeat(40)}(ls); Remove-Item -Recurse wt${' }'.repeat(40)}`;
    expect(categorise(run('powershell', '.', nested))).toBe('link');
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
    ['braces nested very deep', `rm -f ${'{a,'.repeat(1300)}b${'}'.repeat(1300)}`],
    ['one brace with very many parts', `rm -f {${'a,'.repeat(2000)}a}`],
    ['many assignments', fill('a=1 ')],
    ['many targets', fill('a ', 'rm -f ')],
    ['a variable that doubles itself', `a=xxxxxxxx;${'a=$a$a;'.repeat(40)}rm $a`],
    ['a glob of many stars', `rm -f stars/${'*a'.repeat(8)}b`],
    ['loops nested very deep', fill('for a in 1 2; do ')],
    [
      'a long variable split again and again',
      `a="${'x '.repeat(5000)}"; rm -f ${'$a '.repeat(5000)}`,
    ],
  ])(
    'finishes in seconds on %s',
    (_, command) => {
      const start = performance.now();
      expect(check(command)).toBeNull();
      // The limit is 5.5 s plus parsing; the margin is for a busy test runner.
      expect(performance.now() - start).toBeLessThan(9000);
    },
    60_000
  );
});

describe('a target that takes long to look through', () => {
  beforeAll(() => {
    for (const name of ['a', 'b', 'c'])
      fs.mkdirSync(path.join(root, 'slow', name), { recursive: true });
    // A link that takes four reads to find.
    const far = path.join(root, 'deeper', 'a', 'b', 'c');
    fs.mkdirSync(far, { recursive: true });
    fs.symlinkSync(path.join(root, 'target'), path.join(far, 'link'), 'junction');
  });

  /**
   * Runs `check` with an invented clock, on which looking into one of the `slowed` folders takes
   * `ms`, or finds `files` files there. `took` is the time that passed on it.
   */
  const onSlowDisk = <T>(
    check: () => T,
    { ms = 0, files = 0, slowed = ['slow'] }
  ): { result: T; took: number } => {
    let now = 0;
    const read = fs.readdirSync;
    const file = { name: 'f', isSymbolicLink: () => false, isDirectory: () => false };
    const clock = vi.spyOn(Date, 'now').mockImplementation(() => now);
    const spy = vi.spyOn(fs, 'readdirSync').mockImplementation(((
      folder: string,
      options: object
    ) => {
      const inside = (name: string): boolean =>
        `${folder}${path.sep}`.startsWith(path.join(root, name) + path.sep);
      if (!slowed.some(inside)) return read(folder, options);
      now += ms;
      return files ? Array.from({ length: files }, () => file) : read(folder, options);
    }) as typeof fs.readdirSync);
    try {
      return { result: check(), took: now };
    } finally {
      spy.mockRestore();
      clock.mockRestore();
    }
  };

  const checkSlow = (command: string, disk: { ms?: number; files?: number }): Expected =>
    categorise(onSlowDisk(() => run('bash', '.', command), disk).result);

  it.each<[Expected, string]>([
    ['data', 'rm -rf slow; rm -rf data'],
    ['data', 'rm -rf slow data/10th/factions-v3'],
    ['hooks', 'rm -rf slow && git commit -m x --no-verify'],
    // A link below the next command's folder, which only looking through it finds.
    ['link', 'rm -rf slow; rm -rf deep'],
    ['allow', 'rm -rf slow; rm -rf plain'],
    ['allow', 'rm -rf slow && git commit -m x'],
  ])('%s: %s', (expected, command) => {
    expect(checkSlow(command, { ms: 1500 })).toBe(expected);
  });

  it.each([700, 1100])('finds a link for a command where a folder takes %i ms', (ms) => {
    const { result } = onSlowDisk(() => run('bash', '.', 'rm -rf deep'), { ms, slowed: ['deep'] });
    expect(categorise(result)).toBe('link');
  });

  it.each([700, 1100])('finds a link for a tool where a folder takes %i ms', (ms) => {
    const disk = { ms, slowed: ['deeper'] };
    const { result } = onSlowDisk(() => checkRemove('deeper', { cwd: root }), disk);
    expect(categorise(result)).toBe('link');
  });

  // The hooks give up after 10 s, and node may take 3 s of them to start.
  const LEFT_MS = 10_000 - 3000;

  it.each(['bash', 'unknown'] as const)(
    'uses the time there is, and no more, on several slow targets (%s)',
    (shell) => {
      const line = 'rm -rf slow; rm -rf slow slow; rm -rf slow; rm -rf slow';
      const { took } = onSlowDisk(() => checkCommand(line, { shell, cwd: root }), { ms: 1100 });
      expect(took).toBeGreaterThan(5000);
      expect(took).toBeLessThan(LEFT_MS);
    }
  );

  it('keeps one time limit for a command and the folders checked after it', () => {
    const { took } = onSlowDisk(
      () => {
        const call = { cwd: root, since: Date.now() };
        checkCommand('rm -rf slow', { ...call, shell: 'bash' });
        for (const after of [2, 1, 0]) checkRemove('slow', { ...call, after });
      },
      { ms: 1100 }
    );
    expect(took).toBeGreaterThan(5000);
    expect(took).toBeLessThan(LEFT_MS);
  });

  it('leaves a later folder of the same call its turn', () => {
    const { result } = onSlowDisk(
      () => {
        const call = { cwd: root, since: Date.now() };
        return [
          checkRemove('slow', { ...call, after: 1 }),
          checkRemove('deep', { ...call, after: 0 }),
        ];
      },
      { ms: 1050, slowed: ['slow', 'deep'] }
    );
    expect(result.map(categorise)).toEqual(['allow', 'link']);
  });

  it('gives each command its own count of entries to read', () => {
    expect(checkSlow('rm -rf slow; rm -rf deep', { files: 30_000 })).toBe('link');
    expect(checkSlow('rm -rf slow; rm -rf plain', { files: 30_000 })).toBe('allow');
  });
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
    ['data', '11th/faction-packs/new.txt'],
    ['data', '11th/factions/orks.json'],
    ['data', '11th/reports/new.md'],
    ['.', 'FileSystem::{win}\\data\\11th\\sources\\index.md'],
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
    ['data', '11th/faction-packs-notes.md'],
    ['data', '10th/print-sources/new.txt'],
    ['.', 'other/raw-data/notes.txt'],
    ['.', 'nogit/10th/factions-v3/a.json'],
    ['.', 'plain/chapterOverlays.json'],
    // Kept by hand, with an edit tool.
    ['wt', 'src/data/stat-corrections.json'],
    ['data', '10th/stat-corrections.json'],
    ['data', '11th/rulings.json'],
    ['data', '11th/aliases.json'],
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
    ['link', 'wt/node_modules/pkg'],
    ['allow', 'main/node_modules/pkg'],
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

  it('gives up, allowing, when its time is up', () => {
    const folder = path.join(root, 'deep');
    expect(findHazard(folder, { left: 100, until: 0 })).toBeNull();
    expect(findHazard(folder, { left: 100, until: Date.now() + 60_000 })).not.toBeNull();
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

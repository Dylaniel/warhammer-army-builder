# scripts: the parsers

How `src/data/factions-v3/` and `src/data/chapterOverlays.json` are produced (10th edition, from BSData), the 11th-edition parser, and the repo's guard scripts. What the output means is in `src/data/README.md`; this file covers the scripts and how to run them. **Before changing the parser, read `scripts/bsdata/README.md`** (the pipeline, what the parser models and what it leaves out) and `.claude/skills/data-audit/SKILL.md`.

## Files

| File | What it does |
|---|---|
| `parse-bsdata.ts` | The parser (task 6.6, extended by 6.8, 6.9a, 6.12) and its entry point: it calls `main()` on load, so tests can't import it. Reads `raw-data/` and `src/data/stat-corrections.json`, writes the live data. |
| `bsdata/common.ts` | Helpers shared by the parser and its modules, with no side effects: XML plumbing (`attr`, `listOf`), `slug`, `uniqueId`, the index types and `resolve`, `walkSubtree`, `RunDiagnostics`, `selectionBounds`. |
| `bsdata/datasheets.ts` | Which entries are datasheets (`discoverDatasheets`), `DATASHEET_LIBRARIES` (libraries holding a faction's own), `UPGRADE_DATASHEETS` (typed `upgrade`), `IN_PLAY_ONLY_DATASHEETS`, and `roleFor` and `datasheetPointsOf`. Pure; importable by tests. |
| `bsdata/corrections.ts` | Corrections of what BSData has wrong: weapon numbers, keywords and names, statlines, ability names and texts, and constraints (19.30, 20.20, 21.00): reads and checks `src/data/stat-corrections.json` (the values stay in the private data repo) and applies its rows in `collectWeapons` and, for statlines and abilities, to the profile or entry while a datasheet is built. Importable by tests. |
| `bsdata/excludedModels.ts` | `EXCLUDED_MODEL_ENTRIES`: model entries BSData puts in a datasheet that are no model of the unit in print. Pure; importable by tests. |
| `bsdata/modelGroupLinks.ts` | `MODEL_GROUP_LINKS`: the shared wargear groups a model links itself followed although not every entry is a weapon, `attachSharedUnitCaps` (a cap over all their options) and `DIRECT_OPTION_ENTRIES` (optional weapons directly on a model). Pure; importable by tests. |
| `bsdata/crucible.ts` | `applyCrucible`: a [Crucible] character's god, specialism, ability and weapon choice groups with their limits, and the split of Tri-lobe Vectors into one model group per model (task 20.10). Importable by tests. |
| `bsdata/crucibleUnit.ts` | `finishCrucible`: effects, prices, weapon step, army limit, the unit's own abilities and weapons, the save in the statline (task 20.20). Pure; importable by tests. |
| `bsdata/crucibleEffects.ts` | What one pick changes: characteristics, abilities, keywords; an unread form throws. Pure. |
| `bsdata/crucibleState.ts` | BSData's conditions judged with given picks held. Pure. |
| `bsdata/cruciblePrices.ts` | A pick's price, `wargearPoints` under item keys, and the price of further weapons. Pure. |
| `bsdata/crucibleProfiles.ts` | A weapon profile as it reads with no pick held. Pure. |
| `bsdata/crucibleRead.ts` | For `crucible.ts`: reads a datasheet's picks and judges BSData's `hidden` and keyword conditions on them; an unread form throws. Pure; importable by tests. |
| `bsdata/crucibleLimits.ts` | For `crucible.ts`: one model's group bounds, copies and `limitModifiers`. Pure. |
| `bsdata/crucibleExpress.ts` | For `crucible.ts`: writes "holds in these states" as a `LimitWhen` over the held picks. Pure. |
| `bsdata/crucibleTable.ts` | What print says about those picks that BSData doesn't: limits, shared limits, only-with rules, added picks and names, and what print's card has of abilities and keywords, by BSData id and by name. An unused row fails the run. |
| `bsdata/crucibleChapters.ts` | `chapterCopies`: the chapter files' own copies of the Space Marines [Crucible] characters. Pure; importable by tests. |
| `bsdata/crucibleFixture.ts` | The made-up character the [Crucible] tests build; only tests import it. |
| `bsdata/wrapperNames.ts` | The wrapper group names each datasheet reaches, for `validate.ts`'s check that none became an option. Pure; importable by tests. |
| `bsdata/modelEntries.ts` | Model entries, bounds, and point tiers: `collectModelEntries` (scoped model constraints, wrapper-bounds path, unambiguous missing `Unit` profile fallback), `collectSquadLayout`, `bindSquadTree`, `isValidSquadTotal`, `modelGroupBounds`, hierarchical `computeSquadBounds` (with `[1..1]` upgrade composition wrappers and branch-conditioned bounds), `readCostModifiers`, `costAtTotal`, tree-aware `compositionFor`, and `buildPointTiers`. Pure; importable by tests. |
| `bsdata/abilities.ts` | `collectAbilities`: a unit's `abilities`, its own and nothing else. Pure; importable by tests. |
| `bsdata/hidden.ts` | Whether a BSData node can be visible for a datasheet with no detachment chosen (`hidden` modifiers, three-valued). Pure; importable by tests. |
| `bsdata/weapons.ts` | `collectWeapons`: a unit's `weapons`, from the ranged and melee profiles anywhere beneath the datasheet (and an entry a [Crucible] pick is taken from), both when one name has each. Pure; importable by tests. |
| `bsdata/wargear.ts` | `buildWargear` and what it needs (`wargearGroupsOf`, `classifyContainerEntry`, defaults, per-N limits). Also returns the BSData source nodes of every group and option it emits (`sources`). Importable by tests. |
| `bsdata/startingLoadouts.ts` | What a model starts with where BSData names no usable default (task 16.10): the `STARTING_LOADOUTS` table of BSData ids, and its matching. Pure; importable by tests. |
| `bsdata/limits.ts` | Limit modifiers (task 6.9c): `bakeStaticBounds` (as a group is built), `attachLimits` (once every model group exists) and `modelBoundsAt` (by `src/utils/wargearLimits.ts`). Testable. |
| `bsdata/modelTypes.ts` | Model types (task 8.02): `assignModelTypes` decides which of a unit's loadout ModelGroups are one model type (same Unit profile and same model name once the loadout tail is removed; loadout-named entries; R2), and the `MODEL_TYPE_OVERRIDES` table (named models with their own loadouts) forces groups together or apart by datasheet id. Pure; importable by tests. |
| `bsdata/validate.ts` | `validateUnit`: the per-unit checks behind the run report and `--validate`: the unit schema, then what a schema can't express (ids matching keys, min not above max, points, what a [Crucible] pick, price or step names). Pure; importable by tests. |
| `bsdata/schema.ts` | `loadSchemaCheck`: compiles `src/data/unit.schema.json` with `ajv` (scripts and tests only, never the app) and returns one unit's errors, capped at `MAX_SCHEMA_ERRORS`. If the file is absent the run fails before reading or writing data. `schemaFixture.ts` is the tests' small valid unit; `schemaDrift.test.ts` holds the schema to `src/types/army.ts`: a change to the unit shape updates all three. |
| `parse-11e.ts` | Entry point of the 11th-edition parser (tasks 11.54, 11.55): a thin CLI over `ed11/run.ts`. |
| `ed11/` | The 11th-edition parser: reads the four captured sources, matches their units and writes faction unit files. Modules and rules in `scripts/ed11/README.md`. |
| `link-data.mjs` | Links/unlinks local 10th-edition data (`src/data/factions-v3`, `src/data/chapterOverlays.json`, `src/data/stat-corrections.json`, `raw-data`) from the private sibling `warhammerEditionData/10th/` repo (`npm run link:data`, `--status`, `--unlink`, `--source <dir>`). Refuses to overwrite non-link directories and never deletes through junctions. |
| `fetch-data.js` | Shallow-clones BSData `wh40k-10e` into a sibling temp directory, validates `.cat`/`.gst` files before swapping into `raw-data/`, and refuses to touch `raw-data/` on failure or when `raw-data/` is a symlink/junction. Refuses to run without `--force-live-fetch`: upstream was removed by a DMCA notice (November 2026). `raw-data/` is gitignored. |
| `check-no-game-data.mjs` | Blocks game data from this public repo: staged files (`--staged`), commits being pushed (`--push <remote>`), tracked files (`--all`). The rules are `classify`: data folders (`raw-data/`, `10th/`, `11th/`, `factions-v*/`, the faction packs) at any depth, except three of the app's own files (`FOLDER_EXEMPT`); and, in a file of any name that is all JSON or JSON Lines, `pointTiers`, `modelGroups`, the keys of the other data files (`DATA_SHAPES`, a chapter's left-out units) and of the 11th edition sources and reports (`SOURCE_SHAPES`). Only `src/data/unit.schema.json` and the fixture list `src/data/units.json` may hold data keys. Caught by folder only: those sources' CSV, HTML and text files, game-datacards' list of versions, and the matching report and the rulings and alias lists. Archives are not opened. Run by `.githooks/` and CI. |
| `agent-guard/` | Stops an agent's dangerous tool call before it runs (task 13.10): a delete or `git worktree remove` that goes through a link or reaches protected data, a write to the data by hand, `git commit`/`push`/`merge` skipping hooks (`--no-verify`, `core.hooksPath` set by an option or `GIT_CONFIG_*`), and a live BSData fetch. `rules.mjs` (`checkCommand`, `checkWrite`, `checkRemove`; no tool-specific shapes) with `shell.mjs`, `words.mjs`, `loops.mjs`, `paths.mjs` and `commands.mjs` (`TOOLS`: what other tools write and delete); one adapter per tool, `claude-code.mjs` (`.claude/settings.json`) and `antigravity.mjs` (`.agents/hooks.json`). A new agent such as Codex needs only an adapter that reads its hook's input, calls a check, answers in its format and allows on any internal error. |
| `vitest.setup.ts` | Loaded before every test file (`vitest.config.mts`): removes inherited `GIT_*` variables, so a test run from a hook or `git rebase -x` can't write to the real repository. |
| `install-hooks.mjs` | The `prepare` script: sets `core.hooksPath` to `.githooks` on `npm install`, except in CI or outside this project's own git checkout. |
| `verify.mjs` | `npm run verify`: see below. |
| `code-outline.mjs` | Read-only map of source files for agents, in place of printing them whole: `node scripts/code-outline.mjs <file>...` lists declarations with line ranges; `--symbol <name>` prints one. See `--help`. |

A push to a remote with no tracking refs, or by URL, has its whole history checked, so old data files in that history block it. That is intended, because the push really would publish them: ask the owner, don't skip the hook.

## The agent guard

It guards against accidents and is not a security boundary: when it can't tell, it allows. Add a blocked and an allowed row to the table in `rules.test.ts` with any change to the rules: a false positive stops an agent's legitimate work.

**Antigravity's hook is on** (`.agents/hooks.json`; owner, 2026-12-21). Tried live that day in a practice copy, it denied every protected write, delete and `--no-verify`, a sub-agent's too, and nothing harmless. Not known: whether its `{}` ("no objection") counts as approval and so skips a permission prompt. In turbo mode there are none to skip; on manual review none appeared with or without the hook, probably because commands ran in Antigravity's sandbox. To turn it off, delete the file; that works at once.

**What Antigravity sends:** `{"toolCall":{"name","args"},"workspacePaths","cwd",…}`; the hook runs with `cmd /c` in `.agents/`, and commands run in Windows PowerShell 5.1. Seen live: `run_command` (`CommandLine`), `write_file` and `edit_file` (`Path`), `read_file`, `invoke_subagent`. The program's own docs name others (`code_action`, `write_to_file` with `TargetFile`), so the hook runs for every tool and `antigravity.mjs` goes by the arguments. The tools in `READS` are never blocked. A command is read as PowerShell on Windows, and as an unknown shell elsewhere.

**A command line** is followed through variables, written loops and piped lists, `popd`, `cd -`, `$(pwd)` and git's checkout root. An unknown shell is read as bash and as PowerShell, and a word one of them holds in quotes is not taken to run, unless the command shows the other shell's syntax (`checkCommand`'s comment has the rules).

**Protected** (`paths.mjs`): what the parsers write (`factions-v3/`, chapter overlays, `raw-data/`, and the data repo's 11th edition sources, packs, factions, reports); against a shell command only, the hand-kept `src/data/stat-corrections.json`, rulings and alias lists; against a recursive delete, every folder in the data repo's `10th/` and `11th/`, and its `.git`.

**Through a link:** a delete below a link that leads out of its git checkout, or from outside any checkout into one, is denied, recursive or not (`leadsAway`). In a worktree that covers everything inside `node_modules`, its caches too.

**Wildcards** are read as the command would read them. Most only get what the shell expanded, which is nothing inside quotes. PowerShell's cmdlets and cmd's `del`, `erase` and `ren` expand a quoted one too. A cmdlet takes it literally after `-LiteralPath` or `-PSPath`, or behind a backtick that reaches it: `'a`*'` and `"a``*"`, not `` a`* `` or `"a`*"`. `-Filter`, `-Include` and `-Exclude` narrow nothing here: a wildcard over protected data is denied with them too.

**What followed a junction on this machine** (2026-12-21, Git for Windows 2.50.1, PowerShell 5.1; a junction to a scratch folder inside, or as, the deleted folder):

| Command | Target of the junction |
|---|---|
| `git worktree remove`, with or without `--force`, the junction gitignored | **emptied** |
| Git Bash `rm -rf <folder>` | untouched |
| PowerShell 5.1 `Remove-Item -Recurse -Force`, on the folder or on the junction itself | untouched |
| `git clean` `-fdx`, `-fdX`, `-ffdx`, `-fd`, `-fdx -- <paths>`: ignored and untracked junctions, direct or nested | untouched (the junction is removed) |

`git clean` therefore has no rule. `rm`, `Remove-Item`, `rd /s` and `del` stay blocked because other versions do follow links, and an agent has lost files this way; `cmd`'s `rd /s` and `del` were not probed.

These get past the guard:
- A delete whose targets come from a pipe (but a written list), `find`, cmd's `for`, a variable not set in the same command, a brace range (`{1..3}`), PowerShell's `(Join-Path . x)`, `(git rev-parse --show-toplevel)`, `@('x')` or a list in a variable; a loop's values past `MAX_VALUES`, loops nested past `MAX_NESTED_LOOPS`.
- A command handed on as text: `eval`, `iex`, `Start-Process`, `bash <<<`, `powershell -EncodedCommand`, or a script file. A shell function defined and called (`f() { rm -rf x; }; f`). Deletes made inside a program (`node -e`, .NET calls). `worktree.mjs remove` takes off only the links in `LINKS`.
- `mv` of data *out* of a protected folder. Into a folder above the data, what isn't known to arrive: `cp -r x/. src/data`, `tar -xf x.tar -C src`, `unzip x.zip -d src/data`.
- cmd's `del` without `/s` on a real folder that holds data files directly, such as the data repo's `10th`.
- Links deeper than `MAX_DEPTH` or past `MAX_ENTRIES` (`paths.mjs`), or inside a real `node_modules`, `.git` or `.next`; a delete below a link with no git checkout at either end; glob matches past the first 500 (`MAX_MATCHES`), and brace words past `MAX_BRACE_STEPS` (`rules.mjs`) or `MAX_BRACE_LENGTH` (`shell.mjs`).
- Other writes to the data: `dd of=`, `curl -o`, `Invoke-WebRequest -OutFile`, `7z`, tools run by `pnpm` or `yarn`; in the data repo `git checkout`, `restore`, `reset --hard`, `stash`, `rm`, `clean`, which lose only uncommitted work.
- Hooks switched off by a git alias, `include.path`, `GIT_CONFIG_GLOBAL` or its system twin, a variable set by `set -a`, .NET or an earlier command, `git config --remove-section core` or `rm .githooks/pre-commit`; and hooks skipped by `git rebase`, `am` or `pull`.
- A `cd` into a missing folder followed by `||`, or whose folder name stands earlier in the line; `cd x | true`, which moves only the guard; `env -C x`, which moves only the shell.
- A `cd` to a wildcard; a wildcard source copied into a data folder; cmd's `if a== b`, spaced only after the `==`.
- A command over `MAX_LENGTH` characters, or a check past `TIME_LIMIT_MS`, one command's folder walks past `WALK_MS` (`rules.mjs`); a path over `MAX_PATH_LENGTH` or a glob part with more than `MAX_STARS` stars (`paths.mjs`).
- In Antigravity, text typed into a running shell (`manage_task`, `send_command_input`), and a command or file a tool (such as `mcp_tool`) names under other arguments. Its adapter doesn't time calls naming thousands of paths.
- With an unknown shell, a command one dialect holds in quotes where nothing shows which was meant, e.g. `echo "a \"; rm -rf wt; echo \""`.

To remove only a link, in Git Bash, PowerShell or cmd: `node -e "require('fs').rmdirSync('<link>')"`, with forward slashes. It fails on a real folder that holds anything. (`cmd //c rmdir` does nothing in PowerShell, silently.) A link removed earlier in the same command still counts, so run it as its own command before `git worktree remove`.

## Running it

- `npm run parse:bsdata` parses every mapped catalogue, writes the files and prints a run report. It needs `raw-data/` and `src/data/stat-corrections.json` and runs with an 8 GB heap.
- `npm run parse:11e` reads `warhammerEditionData/11th/sources/` in the private data repo and writes `warhammerEditionData/11th/reports/` and `warhammerEditionData/11th/factions/` there; `-- --data <data repo>` points at another copy. It needs no link (`scripts/ed11/README.md`).
- `npm run parse:bsdata -- --validate` only validates the files already in `factions-v3/` (`runValidateOnly`).
- `LIMIT_EXAMPLES=1 npm run parse:bsdata` also prints up to three example modifiers under each limit-modifier count in the run report.
- 10th edition data is final upstream, so rerun only for a parser change. A rerun with an unchanged parser and `raw-data` must reproduce the committed files byte for byte (`data-audit`'s `repro-check.mjs`).
- `raw-data/` is gitignored and linked locally from `warhammerEditionData/10th/raw-data/` via `npm run link:data`; a worktree needs it linked (`worktree.mjs add --raw-data`, `orchestrator-worktree`).
- **Pinned `raw-data/` snapshot:** commit `52914f259d4e509379fc653e3b13d2e38edb102e` (`52914f2`, 2026-06-24, `"Fixes #7405"`). Because 10th edition data is final and upstream availability is uncertain, do not run `fetch-data.js` against live upstream.

## `npm run verify`

Runs at once: type-check, lint, tests, the three `doc-check.mjs` checks and the game-data check. It never builds or rewrites files. It reports any skipped test count on the `tests` line, and without the linked data it says the real-data tests were skipped. `npm run verify -- --data` also runs `data-audit`'s `repro-check.mjs` and `import-roundtrip.ts`, and fails if the data isn't linked.

## Checking a run

Use the existing checks rather than writing new ones:
- **In this repo** (`.claude/skills/data-audit/`): `repro-check.mjs`, does the parser reproduce the data; `import-roundtrip.ts`, every unit through export and import.
- **In the private data repo** (`warhammerEditionData/.claude/skills/data-checks/`): the comparison of every faction file with print (the print check, after every parser run), the structure of every file, per-unit changes against a git ref, looking up a BSData entry by id or name, and printing one unit from any source.

A parser change alters files in the data repo, so it is committed there; the parser itself is committed here.

Validate over all the data, not a sample. Also run `--validate`, `npx tsc --noEmit` and `npm test`.

## Tests

Parser changes ship tests (`AGENTS.md` §6) next to the code. `parse-bsdata.ts` can't be imported by a test: it calls `main()` when loaded, which runs a full parse. Logic that needs tests lives in `scripts/bsdata/`, which has no side effects; a task that touches logic still in `parse-bsdata.ts` moves it there first, as its own commit. A move must not change the output, which `repro-check.mjs` proves. Checks over the whole generated data stay in the two skills above, not in `npm test`.

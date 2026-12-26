---
name: data-audit
description: Checks that run this app's parser and import code over the faction data - rerun the parser in a scratch copy and byte-compare its output, and round-trip every unit through army import/export. Data-only checks (integrity, unit diffs, BSData lookup) are the data repo's data-checks skill.
user-invocable: false
---

# data-audit

Checks that run this app's code. Use them to review or QA a change to `scripts/parse-bsdata.ts`, `src/data/factions-v3/` or the army import/export code, or to check your own parser work before handing it over.

**Data-only checks** (structure and wargear integrity, per-unit diff against a git ref, BSData lookup by id or name) live in the private data repo, skill `data-checks`: `warhammerEditionData/.claude/skills/data-checks/SKILL.md`. On disk that repo sits beside the app checkout, usually nested as ../warhammerEditionData/warhammerEditionData/. That file also holds the baseline facts about the data and the measurement pitfalls. A parser or data change needs both skills.

Scripts live in `${CLAUDE_SKILL_DIR}/scripts/`. If that variable isn't filled in (you opened this file directly), the folder is `.claude/skills/data-audit/` in the main checkout. Every script takes the repo as an argument, so the main checkout's copy audits any worktree; none uses the working directory. All are read-only against the repos (scratch goes to `os.tmpdir()`). Run them from Git Bash with Node (no Python).

## Baseline facts (2026-12-16, `main`, after 6.9c)

- 1,778 units across 34 faction files (2026-12-24, after 20.10).
- The parser's run report counts each modifier kind it carries and each it leaves out (`scripts/README.md`).
- `npm run parse:bsdata -- --validate` reports 4 errors, all "pointTier 0 has non-positive/NaN points". They are listed in `${CLAUDE_SKILL_DIR}/known-validate-errors.json`, each with its task or the reason it is accepted. Importing those 4 units also gives 4 "points (0)" warnings.
- The parser needs about 8 GB of heap (`npm run parse:bsdata` sets it).

## Scripts

### repro-check.mjs: does the parser reproduce the committed data?
`node ${CLAUDE_SKILL_DIR}/scripts/repro-check.mjs --repo <repo> [--keep]`

Copies `scripts/` (the parser and its `scripts/bsdata/` modules, tests included: harmless, never run there), `src/types`, `src/utils/wargearLimits.ts` (the limit evaluator the parser shares with the app), `src/data/unit.schema.json`, `src/data/stat-corrections.json`, `package.json`, `tsconfig.json` and `raw-data/` into a fresh folder in `os.tmpdir()`, junctions the repo's `node_modules`, runs `npm run parse:bsdata` there and byte-compares every output (`src/data/factions-v3/*.json`, `src/data/chapterOverlays.json`) with the repo's. Then runs `--validate` and compares its errors with `known-validate-errors.json`, reporting new and gone errors separately. Exit 1 on any difference, any new/gone error, or truncated validator error output (`total > shown`); exit 2 if it cannot run, including a known list that breaks the rules below (checked before the parser runs). About 15 s. `<repo>` needs `raw-data/`, `src/data/stat-corrections.json` and `src/data/factions-v3/` (all gitignored, linked from the data repo by `npm run link:data`; a worktree may have links to the main checkout's).

**What a known-list entry needs** (owner decision: no validation error is accepted without a reason checked against print). `faction`, `unit` and `message`, listed once, with no spaces at either end; exactly one of `task` (a fault, as a task id such as `21.00`, with `wrong` saying what is wrong) or `accepted` (the reason it is right); and `print`, what the printed datasheet shows and where that was checked. `wrong`, `accepted` and `print` must each be at least 20 characters; the names only need text. No other keys are allowed, and `wrong` goes only with `task`. No prices, stats or rules text: this repo is public.

**Comparing with print** is a separate check: the data repo's `data-checks` skill has `warhammerEditionData/.claude/skills/data-checks/scripts/print-check.mjs`, which compares all 34 files with print. Run it after every parser run, next to `repro-check.mjs`.

### import-roundtrip.ts: army export then import, for every unit
`node <repo>/node_modules/tsx/dist/cli.mjs ${CLAUDE_SKILL_DIR}/scripts/import-roundtrip.ts --repo <repo> [--examples N] [--json]` (or `npx tsx` from a folder with `node_modules`)

Imports the target repo's own `src/utils/armyIO.ts` and `unitUtils.ts`, builds a one-unit army per unit (`createArmyUnit`; chapter units go under Space Marines as a sub-faction), runs `serializeArmy` then `parseAndValidateArmyJson`, and compares the imported unit with the exported one. Output: units round-tripped and failures, warnings (message, unit count), fields lost (present before, absent after) and fields changed, each by normalised path (`modelGroups.*.wargearGroups`) with unit counts and examples. Exit 1 only on failures; lost fields are reported, not failed. About 1 s plus tsx start-up.

`@/` alias: the script re-runs itself under the target repo's tsx with `--tsconfig <repo>/tsconfig.json`, so the repo's `paths` apply whichever folder it is launched from. The repo needs tsx in its own or a parent `node_modules`, or the skill's checkout must have one.

## Reading the results

- `import-roundtrip.ts` exits 0 when units import, even if fields were lost. Read the lost-fields list yourself: exit 0 does not mean lossless.
- `repro-check.mjs` always cleans its `data-audit-repro-*` folder in `os.tmpdir()` in a `finally` block (unlinking its `node_modules` junction first), mismatch or error or not. After a crash (or `--keep`), delete it by hand, and **remove its `node_modules` junction first** (PowerShell: `[System.IO.Directory]::Delete("<folder>\node_modules")`, which removes only the link), then the folder. A recursive delete with the junction still there deletes the main checkout's `node_modules` (2026-12-16). Read-only agents (reviewers, QA testers) don't delete anything: if one keeps a folder (`--keep`, or a failed run), it reports the folder's path, and the orchestrator removes it junction-first (an 8.02 reviewer's kept copy, 2026-12-17).

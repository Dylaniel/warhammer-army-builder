---
name: data-audit
description: Reusable checks for generated faction data and BSData parser changes. Scripts check src/data/factions-v3 structure and wargear integrity, diff units against a git ref, rerun the parser in a scratch copy and byte-compare its output, round-trip every unit through army import/export, and find BSData entries by id or name.
user-invocable: false
---

# data-audit

Checks that review and QA agents kept rewriting for parser and data tasks (6.6, 6.8, 6.9a, 6.11a). Use it to review or QA a change to `scripts/parse-bsdata.ts`, `src/data/factions-v3/` or the army import/export code, or to check your own parser work before handing it over.

Scripts live in `${CLAUDE_SKILL_DIR}/scripts/`. If that variable isn't filled in (you opened this file directly), the folder is `.claude/skills/data-audit/` in the main checkout. Every script takes the repo or data folder as an argument, so the main checkout's copy audits any worktree; none uses the working directory. All are read-only against the repos (scratch goes to `os.tmpdir()`). Run them from Git Bash with Node (no Python).

## Baseline facts (2026-12-16, `main`, after 6.9c)

- 1653 units across 34 faction files (6.11b added six chapters and Emperor's Children: 56 units).
- 6.9c: 133 units carry `limitModifiers` (all in `modelGroups`); `factions-v3/` is about 21.7 MB. The parser's run report counts each modifier kind it carries and each it leaves out (`scripts/README.md`).
- `npm run parse:bsdata -- --validate` reports 7 errors, all "pointTier 0 has non-positive/NaN points": Celestian Sacresant Aveline [Legends], Kravek Morne, Ripper Swarms (Parasite of Mortrex) in Genestealer Cults and again in Tyranids, Mucolid Spores (Sporocyst), Spore Mines (Biovore), Land Speeder Storm [Legends]. They are listed in `${CLAUDE_SKILL_DIR}/known-validate-errors.json`. Importing those 7 units also gives 7 "points (0)" warnings.
- The parser needs about 8 GB of heap (`npm run parse:bsdata` sets it).

## Scripts

### integrity.mjs: structure of every faction file
`node ${CLAUDE_SKILL_DIR}/scripts/integrity.mjs --data <repo>/src/data/factions-v3 [--json] [--examples N]`

Base checks: duplicate unit ids per file, point tiers (counts are non-negative integers and the tier has at least one model, price finite and >= 0, composition keys exist in `modelGroups`), model group `minQuantity <= maxQuantity`. Wargear checks (unnamed options, unresolved `groupId`, defaults outside their group, equipped ids without names, bad `replaces`, `min` above option caps, duplicate ids, dangling/asymmetric/cross-group `exclusiveWith`, option `max` above group `max`, too many defaults, group `min > max`, empty groups, duplicate equipped ids, bad `unitMax`) run only when the data has those fields; otherwise they print `skipped (field absent)`. Nothing is flagged for a model group whose composition count is 0 (that is legal). An option whose `limitModifiers` can raise its `max` counts at the group's cap in `groupMinAboveOptionCaps` (task 6.9c).

Output: header with file and unit counts, then one line per check with its count and up to N examples (`file | unit | modelGroup | id`; default 3). `--json` gives the same as an object. Exit 1 if any active count is non-zero. About 1 s.

### diff-units.mjs: data against a git ref
`node ${CLAUDE_SKILL_DIR}/scripts/diff-units.mjs --base main --repo <repo> --head <factions-v3 dir> [--outside modelGroups] [--json] [--examples N]`

Compares units keyed by faction file and unit id (key-order independent), reading base files with `git -C <repo> show <ref>:src/data/factions-v3/<file>`. Output: unit counts on each side, added, removed, changed, then per top-level field the number of changed units and examples. `--outside a,b` asserts nothing changed outside those fields (added or removed units count): it lists each offender and exits 1. Without `--outside` it always exits 0. About 4 s.

### repro-check.mjs: does the parser reproduce the committed data?
`node ${CLAUDE_SKILL_DIR}/scripts/repro-check.mjs --repo <repo> [--keep]`

Copies `scripts/` (the parser and its `scripts/bsdata/` modules, tests included: harmless, never run there), `src/types`, `package.json`, `tsconfig.json` and `raw-data/` into a fresh folder in `os.tmpdir()`, junctions the repo's `node_modules`, runs `npm run parse:bsdata` there and byte-compares every output (`src/data/factions-v3/*.json`, `src/data/chapterOverlays.json`) with the repo's. Then runs `--validate` and compares its errors with `known-validate-errors.json`, reporting new and gone errors separately. Exit 1 on any difference or any new/gone error. About 15 s. `<repo>` needs `raw-data/` (gitignored; a worktree may have a link to the main checkout's).

### import-roundtrip.ts: army export then import, for every unit
`node <repo>/node_modules/tsx/dist/cli.mjs ${CLAUDE_SKILL_DIR}/scripts/import-roundtrip.ts --repo <repo> [--examples N] [--json]` (or `npx tsx` from a folder with `node_modules`)

Imports the target repo's own `src/utils/armyIO.ts` and `unitUtils.ts`, builds a one-unit army per unit (`createArmyUnit`; chapter units go under Space Marines as a sub-faction), runs `serializeArmy` then `parseAndValidateArmyJson`, and compares the imported unit with the exported one. Output: units round-tripped and failures, warnings (message, unit count), fields lost (present before, absent after) and fields changed, each by normalised path (`modelGroups.*.wargearGroups`) with unit counts and examples. Exit 1 only on failures; lost fields are reported, not failed. About 1 s plus tsx start-up.

`@/` alias: the script re-runs itself under the target repo's tsx with `--tsconfig <repo>/tsconfig.json`, so the repo's `paths` apply whichever folder it is launched from. The repo needs tsx in its own or a parent `node_modules`, or the skill's checkout must have one.

### bsdata-find.mjs: look up BSData entries
`node ${CLAUDE_SKILL_DIR}/scripts/bsdata-find.mjs --raw <repo>/raw-data (--id <id> | --name <text>) [--max N]`

Scans the `.cat` and `.gst` files for `selectionEntry`, `selectionEntryGroup` and `entryLink` elements whose `id` or `targetId` equals the id, or whose name contains the text (case-insensitive). Per hit: `file:line`, kind, name, id and `targetId`, then constraints (`min=1 selections@parent`), `defaultSelectionEntryId`, `defaultAmount`, modifiers, and direct children (with `[min..max]`). `--max` caps hits shown (default 20); the total is always printed. A dangling id gives `0 hit(s)` plus a note of how many elements name it as a default. About 2-3 s.

## Reading the results

- `integrity.mjs` switches the wargear checks off when no unit has wargear fields. If you expect them (data from 6.9a on), check its `wargear fields present: groups=… names=… unitMax=…` line: `false` there means the fields are missing, which a parser regression would also cause.
- `import-roundtrip.ts` exits 0 when units import, even if fields were lost. Read the lost-fields list yourself: exit 0 does not mean lossless.
- `repro-check.mjs` cleans its `data-audit-repro-*` folder in `os.tmpdir()` only on success. After a failed run (or `--keep`), delete it by hand, and **remove its `node_modules` junction first** (PowerShell: `[System.IO.Directory]::Delete("<folder>\node_modules")`, which removes only the link), then the folder. A recursive delete with the junction still there deletes the main checkout's `node_modules` (2026-12-16). Read-only agents (reviewers, QA testers) don't delete anything: if one keeps a folder (`--keep`, or a failed run), it reports the folder's path, and the orchestrator removes it junction-first (an 8.02 reviewer's kept copy, 2026-12-17).

## Measurement pitfalls

- Check all the data, never a sample. A spot check of a few units has missed whole classes of problems.
- Validate a measurement method before trusting its numbers. On this machine `grep -cU` counting `\r` gives false positives; read the committed blob with `git cat-file -p <blob> | od -c`. Heuristic counts have undercounted before (120 reported where the true figure was 177). Prove a new counter on a case where you know the answer, and say how you validated it in your report.
- Compare against `main` or the committed copy, not against your memory of an earlier run.

# scripts: the BSData parser

How `src/data/factions-v3/` and `src/data/chapterOverlays.json` are produced. What the output means is in `src/data/README.md`; this file covers how it is made and what the parser does not model. For parser or data work also read `.claude/skills/data-audit/SKILL.md`.

## Files

| File | What it does |
|---|---|
| `parse-bsdata.ts` | The parser (task 6.6, extended by 6.8, 6.9a, 6.12) and its entry point: it calls `main()` on load, so tests can't import it. Reads `raw-data/`, writes the live data. |
| `bsdata/common.ts` | Helpers shared by the parser and its modules, with no side effects: XML plumbing (`attr`, `listOf`), `slug`, `uniqueId`, the index types and `resolve`, `RunDiagnostics`, `selectionBounds`. |
| `bsdata/wargear.ts` | `buildWargear` and what it needs (`wargearGroupsOf`, `classifyContainerEntry`, defaults, per-N limits). Importable by tests. |
| `fetch-data.js` | Deletes `raw-data/` and shallow-clones BSData `wh40k-10e` into it (`node scripts/fetch-data.js`). `raw-data/` is gitignored. |
| `migrate-units-to-profiles.js` | History: produced `factions-v2/` (task 6.4). Not run any more. |

## Running it

- `npm run parse:bsdata` parses every mapped catalogue, writes the files and prints a run report. It needs `raw-data/` and runs with an 8 GB heap.
- `npm run parse:bsdata -- --validate` only validates the files already in `factions-v3/` (`runValidateOnly`).
- 10th edition data is final upstream, so rerun only for a parser change. A rerun with an unchanged parser and `raw-data` must reproduce the committed files byte for byte (`data-audit`'s `repro-check.mjs`).
- `raw-data/` exists only in the main checkout; a worktree needs it linked (`worktree.mjs add --raw-data`, `orchestrator-worktree`).

## Pipeline (`run`)

1. **Index** (`loadSources`): every `.cat` and the `.gst` are parsed and indexed by node id. BSData ids are unique across catalogues, so `entryLink` and `infoLink` targets resolve through this one index (`resolve`) without modelling `catalogueLink`.
2. **Catalogues** (`FACTION_CATALOGUES`): 34 catalogue files map to factions. Unmapped catalogues are listed in the report and skipped.
3. **Datasheets** (`discoverDatasheets`): the catalogue's `unit` and `model` entries.
4. **Units** (`buildUnit`), per datasheet:
   - stats, weapons and abilities from profiles (`statsFromProfile`, `collectWeapons`, `collectAbilities`). Ability text is verbatim. Walks stop at `META_SUBTREES` (Crusade, Weapon Modifications, Experience Points, Battle Honours);
   - model groups and their bounds (`collectModelEntries`, `selectionBounds`);
   - wargear per model group (`buildWargear`; below);
   - point tiers from the base cost plus cost modifiers (`readCostModifiers`, `costAtTotal`, `compositionFor`);
   - role from categories (`roleFor`); an id unique within the faction (`slug`, `uniqueId`).
5. **Write** each faction's units, sorted by name, to `factions-v3/<faction>.json` (`factionFileName`).
6. **Chapter overlays** (`buildChapterOverlays`): for each chapter catalogue that `catalogueLink`s the Space Marines catalogue with `importRootEntries="true"`, the base units hidden for that chapter (a `hidden` modifier conditioned on the chapter's catalogue id, on the unit entry or on every root `entryLink` to it). Ambiguous conditions are not excluded; the report lists them.
7. **Report** (`printReports`, then `PARSER DIAGNOSTICS`): per-faction counts, unresolved links, unsupported cost modifiers, weapon-type fallbacks, defaults matched by name, `defaultAmount` values, scoped constraints, nested choice options, unusable defaults, unmapped catalogues.

## What it models, and what it doesn't

- **Modifiers.** Only three kinds are read:
  - point-cost `set` / `increment` / `decrement` gated by a single `atLeast` / `greaterThan` `selections` condition. Anything else is counted as UNSUPPORTED, never guessed;
  - `hidden` modifiers conditioned on a chapter catalogue, for overlays;
  - an `increment` with a `repeat` on a max constraint, for `perModels`.
  
  Everything else is not evaluated: modifiers that raise a group's cap (hence `max: 0` groups), the Sternguard second special weapon at 10 models, a sergeant losing an option once another is chosen.
- **`catalogueLink`** is read only for chapter overlays (not Agents of the Imperium or the Imperial Knights library).
- **Wargear defaults** (`buildWargear`):
  - the group's `defaultSelectionEntryId`, matched by id. If that id sits outside the group but exactly one choice has the same name, that choice is used (`defaultEntryName`). The comparison ignores letter case (Immolator "Turret weapon": 'Immolation Flamers' against 'Immolation flamers'), and a name that matches two choices gives no default;
  - `defaultAmount` on an entry or `entryLink` also marks a default. When those amounts add up to more than the group's `max`, they are ignored;
  - `"none"` means no default; `defaultAmount` on a model entry (a squad's starting size) is not wargear and isn't read.
- **Wrapper and container groups** (a group that nests other groups):
  - never emitted as an option;
  - a group reached by a link from a container is followed as if written in place, and the link's limits win;
  - a group link on the model itself is followed only when every entry is a weapon ("Replace Pistol"), because the rest are mostly libraries (Enhancements, Specialisms);
  - a container with a cap above 1 and a single direct entry is dropped, and that entry becomes an optional addition;
  - a group link inside a capped group (Battle Sister w/ Special or Heavy Weapon: "Weapon" 1..1 holding links to "Special Weapons" and "Heavy Weapons") is a library, not an item: the linked group's own entries are the choices, in link order, and the capped group's limits stay the group's (the link's own limits are dropped). A link that doesn't resolve is still emitted as an option and counted; a group already being followed is not expanded again. Groups nested inside the linked group are not followed (none occur in the data);
  - an optional addition's id is its own slug (`hunter-killer-missile`), not prefixed with the container's name; the prefix returns only when another option of the model group already has the id;
  - `--validate` fails if an option is named like a wrapper group (`collectWrapperNames`, checked against `raw-data`).
- **Limits with other scopes** (`unitMaxOf`): scope "unit", or the unit's own datasheet, becomes `unitMax`. Scopes "model", "roster" or another entry are not expressed; the report counts them under "scoped constraints".
- **Option bundles** holding their own choice groups appear as one option; their inner groups aren't emitted (`nestedChoiceGroupNames`, reported).
- **Weapon type:** BSData has no 9th-edition `Weapon.type`. The fallback is counted in the report.

## Checking a run

Use `data-audit` rather than writing new checks:
- `integrity.mjs`: the structure of every faction file;
- `diff-units.mjs`: per-unit changes against `main`;
- `repro-check.mjs`: does the parser reproduce the committed data;
- `import-roundtrip.ts`: every unit through export and import;
- `bsdata-find.mjs`: find a BSData entry by id or name.

Validate over all the data, not a sample. Also run `--validate`, `npx tsc --noEmit` and `npm test`.

## Tests

Parser changes ship tests (`AGENTS.md` §6), as `scripts/<name>.test.ts` next to the code. The parser's entry point, `parse-bsdata.ts`, can't be imported by a test: it calls `main()` when loaded, which runs a full parse. Logic that needs tests lives in `scripts/bsdata/`, which has no side effects; a parser task that touches logic still in `parse-bsdata.ts` moves it there first, as its own commit. Tests so far: `bsdata/wargear.test.ts` (hand-written XML fragments through `buildWargear`: group links in a capped group, defaults matched by name, optional-addition ids). A move must not change the output, which `repro-check.mjs` proves (it copies only `scripts/parse-bsdata.ts`; until the skill copies `scripts/bsdata/` too, run it from a copy that does). Checks over the whole generated data stay in `data-audit`, not in `npm test`.

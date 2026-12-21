# scripts: the BSData parser

How `src/data/factions-v3/` and `src/data/chapterOverlays.json` are produced. What the output means is in `src/data/README.md`; this file covers how it is made and what the parser does not model. For parser or data work also read `.claude/skills/data-audit/SKILL.md`.

## Files

| File | What it does |
|---|---|
| `parse-bsdata.ts` | The parser (task 6.6, extended by 6.8, 6.9a, 6.12) and its entry point: it calls `main()` on load, so tests can't import it. Reads `raw-data/`, writes the live data. |
| `bsdata/common.ts` | Helpers shared by the parser and its modules, with no side effects: XML plumbing (`attr`, `listOf`), `slug`, `uniqueId`, the index types and `resolve`, `RunDiagnostics`, `selectionBounds`. |
| `bsdata/modelEntries.ts` | Model entries, bounds, and point tiers (tasks 9.41, 9.42): `collectModelEntries` (scoped model constraints, wrapper-bounds path, unambiguous missing `Unit` profile fallback), `collectSquadLayout`, `bindSquadTree`, `isValidSquadTotal`, `modelGroupBounds`, hierarchical `computeSquadBounds` (with `[1..1]` upgrade composition wrappers and branch-conditioned bounds), `readCostModifiers`, `costAtTotal`, and tree-aware `compositionFor`. Pure; importable by tests. |
| `bsdata/wargear.ts` | `buildWargear` and what it needs (`wargearGroupsOf`, `classifyContainerEntry`, defaults, per-N limits). Also returns the BSData source nodes of every group and option it emits (`sources`). Importable by tests. |
| `bsdata/limits.ts` | Limit modifiers (task 6.9c): `bakeStaticBounds` (called while a group is built) and `attachLimits` (called once per unit, after every model group exists). Importable by tests. |
| `bsdata/modelTypes.ts` | Model types (task 8.02): `assignModelTypes` decides which of a unit's loadout ModelGroups are one model type (same Unit profile and same model name once the loadout tail is removed; loadout-named entries; R2), and the `MODEL_TYPE_OVERRIDES` table (empty) forces groups together or apart by datasheet id. Pure; importable by tests. |
| `link-data.mjs` | Links/unlinks local 10th-edition data (`src/data/factions-v3`, `src/data/chapterOverlays.json`, `raw-data`) from the private sibling `warhammerEditionData/10th/` repo (`npm run link:data`, `--status`, `--unlink`, `--source <dir>`). Refuses to overwrite non-link directories and never deletes through junctions. |
| `fetch-data.js` | Shallow-clones BSData `wh40k-10e` into a sibling temp directory, validates `.cat`/`.gst` files before swapping into `raw-data/`, and refuses to touch `raw-data/` on failure or when `raw-data/` is a symlink/junction (`node scripts/fetch-data.js`). `raw-data/` is gitignored. |
| `migrate-units-to-profiles.js` | History: produced `factions-v2/` (task 6.4). Not run any more. |

## Running it

- `npm run parse:bsdata` parses every mapped catalogue, writes the files and prints a run report. It needs `raw-data/` and runs with an 8 GB heap.
- `npm run parse:bsdata -- --validate` only validates the files already in `factions-v3/` (`runValidateOnly`).
- `LIMIT_EXAMPLES=1 npm run parse:bsdata` also prints up to three example modifiers under each limit-modifier count in the run report.
- 10th edition data is final upstream, so rerun only for a parser change. A rerun with an unchanged parser and `raw-data` must reproduce the committed files byte for byte (`data-audit`'s `repro-check.mjs`).
- `raw-data/` is gitignored and linked locally from `warhammerEditionData/10th/raw-data/` via `npm run link:data`; a worktree needs it linked (`worktree.mjs add --raw-data`, `orchestrator-worktree`).
- **Pinned `raw-data/` snapshot:** commit `52914f259d4e509379fc653e3b13d2e38edb102e` (`52914f2`, 2026-06-24, `"Fixes #7405"`). Because 10th edition data is final and upstream availability is uncertain, do not run `fetch-data.js` casually against live upstream.

## Pipeline (`run`)

1. **Index** (`loadSources`): every `.cat` and the `.gst` are parsed and indexed by node id. BSData ids are unique across catalogues, so `entryLink` and `infoLink` targets resolve through this one index (`resolve`) without modelling `catalogueLink`.
2. **Catalogues** (`FACTION_CATALOGUES`): 34 catalogue files map to factions. Unmapped catalogues are listed in the report and skipped.
3. **Datasheets** (`discoverDatasheets`): the catalogue's `unit` and `model` entries.
4. **Units** (`buildUnit`), per datasheet:
   - stats, weapons and abilities from profiles (`statsFromProfile`, `collectWeapons`, `collectAbilities`). Ability text is verbatim. Walks stop at `META_SUBTREES` (Crusade, Weapon Modifications, Experience Points, Battle Honours);
   - model groups, layout tree, and bounds (`collectModelEntries`, `collectSquadLayout`, `bindSquadTree`, `modelEntryBounds`, `modelGroupBounds` in `bsdata/modelEntries.ts`, inheriting enclosing wrapper `max`, merging `[1..1]` upgrade composition wrappers, and resolving unambiguous missing follower `Unit` profiles);
   - wargear per model group (`buildWargear`; below), then the limit modifiers of the whole unit (`attachLimits`; below);
   - point tiers from the base cost plus cost modifiers (`computeSquadBounds`, `isValidSquadTotal`, `readCostModifiers`, `costAtTotal`, and tree-aware `compositionFor` in `bsdata/modelEntries.ts`);
   - model types (`assignModelTypes`), once the point tiers exist: `typeId` and `typeName` on every model group (what a type is: `src/data/README.md`). The rule needs each entry's BSData Unit profile (name and the six raw characteristics; `RawModelEntry.profile`, which may be inherited from a wrapper group) and the tiers (a type no tier uses merges into its same-profile sibling). Not to be confused with the profile attribute `typeName` (`profilesOf(node, typeName)`), which names a profile's kind (`Unit`, `Abilities`). It adds the two keys and changes nothing else;
   - role from categories (`roleFor`); an id unique within the faction (`slug`, `uniqueId`).
5. **Write** each faction's units, sorted by name, to `factions-v3/<faction>.json` (`factionFileName`).
6. **Chapter overlays** (`buildChapterOverlays`): for each chapter catalogue that `catalogueLink`s the Space Marines catalogue with `importRootEntries="true"`, the base units hidden for that chapter (a `hidden` modifier conditioned on the chapter's catalogue id, on the unit entry or on every root `entryLink` to it). Ambiguous conditions are not excluded; the report lists them.
7. **Report** (`printReports`, then `PARSER DIAGNOSTICS`): per-faction counts, unresolved links, unsupported cost modifiers, weapon-type fallbacks, defaults matched by name and by group name, `defaultAmount` values, group links not carried, carried items made defaults, scoped constraints, limit modifiers carried and not carried (by kind), nested choice options, unusable defaults, unmapped catalogues.

## What it models, and what it doesn't

- **Modifiers.** Four kinds are read:
  - point-cost `set` / `increment` / `decrement` gated by a single `atLeast` / `greaterThan` `selections` condition. Anything else is counted as UNSUPPORTED, never guessed;
  - `hidden` modifiers conditioned on a chapter catalogue, for overlays;
  - an `increment` with a `repeat` on a max constraint, for `perModels`;
  - **limit modifiers** (task 6.9c), below.
- **Limit modifiers** (`bsdata/limits.ts`). A modifier that sets, increments or decrements a `selections` min/max constraint of a model entry, a wargear group or a wargear option becomes a `LimitModifier` in `limitModifiers` on the matching `ModelGroup`, `WargearChoiceGroup` or `WargearOption` (shape and evaluation: `src/data/README.md`; `src/utils/wargearLimits.ts`). The Sternguard second special weapon at 10 models and the sergeant losing the melee group once a combi-weapon is taken are two of them.
  - **Gates read:** conditions and `modifierGroup`/`conditionGroup` nesting (`and`/`or`) made of `selections` counts over the unit's own entries: the models of the unit or of one model entry, the picks of an option or a group. A `repeat` once per selection (step 1) becomes `perCount`. A wrapper group a condition names counts every model below it, however deeply nested (`wrapperPath` on each model input), and is the whole unit when it covers every model group (Black Templars' Crusader Squad: the Initiates and Neophytes sit in sub-groups of the "Crusaders" wrapper). Entries a condition names are resolved to ids the unit emits (an option, a group, a model group, the unit itself, or an entry every model carries exactly once, which counts that model group's models); anything else drops the modifier and counts it.
  - **Static modifiers** (no condition, no repeat): applied to a group's bounds while the group is built (`bakeStaticBounds`; War Walkers' "Heavy Weapons" 1 -> 2); kept as an unconditional modifier for a model count (the point tiers use the base) or an option's unit cap; skipped and counted when they only restate what the data has (option `min` 0, BSData's -1 "no limit").
  - **Option `max`:** when a modifier changes an option's own max, the option carries the constraint's value as `max` (also 0) so the modifier has a base.
  - **`error` messages** read as caps: an `add error` whose conditions are exactly "more than K of X" (or "at least K+1", or "exactly K" of something whose own max is K, which cannot go higher) and "fewer than N models" becomes `set` K (option `unitMax`, or the model group's `max`) while the unit has fewer than N models ("Max 1 {this} per 5 models"), when K is tighter than the base. Every other error message is counted.
  - **`hidden`** on a wargear option or group that is shown by default, gated by unit state, becomes `set max 0` under the same condition. Entries hidden by default and un-hidden by a modifier are counted.
  - **Counted, never read** (the run report lists each by kind): conditions that need army state (force type, detachment, roster, catalogue, entries outside the unit), `instanceOf` identity tests, constraints scoped `roster` / `force` / `model` / another entry, modifiers on loadout entries (direct model entries the data does not emit as options), on unit-size pools (the wrapper group of model entries), `floor` / `ceil`, repeats with a step above 1, error messages that are army-level, free text (no per-N cap, e.g. "All models must have the same weapon"), or a per-N-models cap the shape cannot express (reported under three labels: tiered or nested condition, several model types, group picks), `hidden` on models and loadout entries, and conditions that name an entry the unit does not emit.
  - Not wired into composition or points: a ModelGroup's `minQuantity` / `maxQuantity` and the point tiers keep their base values. Dynamic bounds are for the evaluator's callers (task 6.9b).
- **`catalogueLink`** is read only for chapter overlays (not Agents of the Imperium or the Imperial Knights library).
- **Wargear defaults** (`buildWargear`):
  - the group's `defaultSelectionEntryId`, matched by id. If that id sits outside the group but exactly one choice has the same name, that choice is used (`defaultEntryName`). The comparison ignores letter case (Immolator "Turret weapon": 'Immolation Flamers' against 'Immolation flamers'), and a name that matches two choices gives no default;
  - `defaultAmount` on an entry or `entryLink` also marks a default. When those amounts add up to more than the group's `max`, they are ignored;
  - **default by group name** (task 8.12, change A): a group with `min >= 1` that still has no default after the three steps above takes the one choice whose name, compared as `slug`s (case, punctuation and an apostrophe ignored), equals the group's name (the Cadian veteran's "Laspistol" group has no default id; its Laspistol becomes the default). Two choices with that name, none, or a group default of `"none"` give no default. The choice joins `equippedWargear` and `replaces`, as any default does. 29 groups at 8.12; 211 of the 212 groups that already had both a default and such a choice agree. A BSData id that was unusable is still listed under "groups with unusable default", with the name default noted;
  - `"none"` means no default; `defaultAmount` on a model entry (a squad's starting size) is not wargear and isn't read.
- **Carried gear from links** (`addMandatoryLinks`): a link with `min >= 1` on the model, or inline weapon entry with a min, is carried. A **group's** own mandatory link (task 8.12, change C) is not carried when an unconditional modifier sets its min to 0 (Space Wolves "Pistols": Bolt pistol is `min 1` with a `set 0`), or when the group became a choice group that has a default (the default is what is carried; the link is only a pick). It stays carried when the group has no default and the min is real (Gladiator Valiant Multi-melta, Tankbustas Boss Nob Rokkit pistol: waits for an option's own min as a default, 8.12 change B), and when the group did not become a choice group. The report lists each left out.
- **A carried item an option repeats** (task 8.12, change D; extended in 9.43): a choice group with `min 0`, `max 1` and no default that offers an option named like an unreplaced carried item (by `slug`) makes that option its default and sets `replaces`, so the screen shows the item once, as a pick that can be given up or swapped (Chaos Rhino "Pintle weapon": Combi-bolter | Combi-weapon; Repressor [Legends] Storm bolter; Ethereal Hover Drone). Since 9.43, a `[0..1]` multi-option group with no default also absorbs a single redundant `defaultAmount` 1-option optional-addition group carrying that same item, dropping the duplicate addition group (Death Guard and World Eaters Chaos Rhino "Pintle weapon"). A group with a default is left alone (an item carried in another slot is a real second copy, Venom). A bigger group says nothing about how many copies are carried, so it is left for change B (Gladiator Valiant).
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

Parser changes ship tests (`AGENTS.md` §6), as `scripts/<name>.test.ts` next to the code. The parser's entry point, `parse-bsdata.ts`, can't be imported by a test: it calls `main()` when loaded, which runs a full parse. Logic that needs tests lives in `scripts/bsdata/`, which has no side effects; a parser task that touches logic still in `parse-bsdata.ts` moves it there first, as its own commit. Tests so far: `fetch-data.test.ts` (temp-dir-only tests for safe cloning, `.cat`/`.gst` validation, symlink/junction refusal, and real local `git init` cloning), `bsdata/modelEntries.test.ts` (scoped model constraints, wrapper `max` inheritance, missing `Unit` profile fallbacks, hierarchical group bounds, `[1..1]` upgrade composition wrappers, tree-aware `compositionFor`, and real-data checks on `factions-v3/`), `bsdata/wargear.test.ts` (hand-written XML fragments through `buildWargear`: group links in a capped group, defaults matched by name, optional-addition ids, the 8.12 rules A, C and D with near misses, and 9.43 redundant defaulted-addition absorption), `bsdata/leaderWargear.test.ts` (a read of `factions-v3/`: fresh warnings 89 -> 64 -> 61 units, the Cadian Command Squad, the equipped-and-offered pairs 8.12 and 9.43 removed and kept, including DG and WE Chaos Rhino) and `bsdata/limits.test.ts` (hand-written XML through `buildWargear` and `attachLimits`: the two Sternguard rules, `and`/`or` groups, repeats, static modifiers, the error pattern and a near miss, hidden entries, unresolvable and army-level conditions) and `bsdata/modelTypes.test.ts` (fixtures for each step of the type rule and the override table, plus a read of `factions-v3/` for the totals, the named squads and unique `typeId`s; it does not run the parser). A move must not change the output, which `repro-check.mjs` proves (it copies the whole `scripts/` folder, so the modules come along). Checks over the whole generated data stay in `data-audit`, not in `npm test`.

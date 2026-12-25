# scripts/ed11: the 11th-edition parser

Reads the captured 11th-edition sources in the private data repo (`warhammerEditionData/11th/sources/`, read-only) into typed records, matches every unit on the official site to its record in the three other sources, and writes the unit files of every official faction (the 30 in `factions.ts`) with a gaps-and-disagreements report. `-- --factions <all|slug,...> --out <dir>` builds all or some of them into another folder instead, outside both repos (`--factions` is refused without `--out`). The format is `warhammerEditionData/11th/FORMAT.md` in the data repo. The entry point is `scripts/parse-11e.ts`, run with `npm run parse:11e` (`-- --data <data repo>` to point elsewhere). It shares no code with the 10th-edition parser. The plan and the owner's decisions are in `tasks/batch-8-11th-edition.md`.

Modules have no side effects on import. Readers take strings and objects, so tests pass invented ones; only `load.ts` reads the sources (`options.ts` looks for `.git` entries to judge `--out`) and only `output.ts` writes files. This repo is public: no game text, stats or prices from the sources in code, tests or comments.

## Files

| File | What it does |
|---|---|
| `run.ts` | The whole run: finds the data repo as `link-data.mjs` does, then load, read, match, build, write. `readSources` and `buildReport` are pure. |
| `load.ts`, `output.ts` | File reading (errors name the file; a missing input fails the run, and so does an empty one the format names) and writing (into the data repo only inside `warhammerEditionData/11th/`, never `warhammerEditionData/11th/sources/` or `warhammerEditionData/11th/faction-packs/`, not through a link either; else into the `--out` folder, never through a link in it). All files of a run are written to temporary files and renamed, so a failed run leaves the old set. |
| `options.ts` | The command line, and the refusal of an `--out` folder inside any checkout of this repo or of the data repo, or where that cannot be told (a network path, a link that cannot be followed). A separate clone of either cannot be recognised this way, so never point `--out` into one. `--factions` needs `--out`. |
| `flight.ts` | The page data of an official page: rows, the nested stream, row references, and a tree of elements. |
| `gwPage.ts` | One official page: unit cards (prices by copy range, paid wargear, Leader and Support lists, notices) and detachment names. |
| `official.ts` | One entry per official id across pages, keeping every listing; checks a chapter page's shared section against the Space Marines page. |
| `kdc.ts`, `gdc.ts`, `wahapedia.ts`, `csv.ts` | The other three sources. Each record keeps everything its source holds. |
| `kdcShape.ts`, `gdcShape.ts` | The type of every value `unit/` takes from a record the two readers keep whole; a wrong one is reported. |
| `factions.ts` | The 30 official factions and what each source calls them. |
| `aliases.ts` | Reads `warhammerEditionData/11th/aliases.json` (data repo): hand-confirmed name differences, each with a reason (unit names between sources; wargear names between a printed sentence and the unit's data). |
| `match.ts` | The matching rules (its header comment), including which unit a 40kdc record with two official ids is used for (`describedUnit`). |
| `report.ts` | `warhammerEditionData/11th/reports/matching.json` and `warhammerEditionData/11th/reports/matching.md`. |
| `types.ts`, `text.ts`, `json.ts` | Shared types, name normalisation and ordering, JSON narrowing. |
| `pageFixture.ts` | Builds invented official pages for the tests. |

## `unit/`: from matched records to unit files

Pure; `unit/unitFixture.ts` is the tests' invented unit.

| File | What it does |
|---|---|
| `unit/faction.ts` | Each built faction's units, unit slugs, and the list of report items. |
| `unit/build.ts` | One unit record; the record's shape is `UnitRecord`. |
| `unit/fromKdc.ts`, `unit/fromGdc.ts`, `unit/fromWaha.ts`, `unit/sheet.ts`, `unit/printedText.ts`, `unit/composition.ts` | Each datasheet source in one common shape, so they can be compared. |
| `unit/notation.ts`, `unit/vote.ts`, `unit/findings.ts` | Normalisation, the two-of-three vote, and what the report lists. |
| `unit/models.ts`, `unit/pairing.ts` | Model types and their counts; which source line is which model, also for 40kdc rows that share a name. |
| `unit/statlines.ts`, `unit/invulnerable.ts` | Which row a model uses, the voted characteristics, the invulnerable save. |
| `unit/weapons.ts`, `unit/lists.ts`, `unit/abilities.ts` | Weapon profiles, keywords, abilities. |
| `unit/squads.ts`, `unit/points.ts`, `unit/links.ts` | What the official card decides: squad sizes and the minimums they show, copy brackets, paid wargear, Leader and Support. |
| `unit/modelRows.ts` | Which model type a 40kdc row, or a name in its wargear (`name#k`, a shared name), is, and which rows share a plain name (their item caps and slots count for all of them in the comparison). |
| `unit/kdcWargear.ts`, `unit/printedRules.ts`, `unit/compareWargear.ts`, `unit/combine.ts` | Structured wargear, what the app cannot express of it, and its comparison with both text sources' printed sentences (only the forms the format lists are read, in `printedRules.ts`) and starting equipment (`printedText.ts`), including swaps made of several printed ones. A text source counts only for what was read of it: a sentence or a limit that was not read is a note for a check by hand, and the source says nothing it may cover. |
| `unit/swapMatch.ts` | Which printed and 40kdc swaps are one, and which 40kdc options make its statement of it (one for each model type, when no sentence names a type; options a printed swap is the same as and the rest are joined apart). |
| `unit/kdcLimits.ts`, `unit/swapLimits.ts` | How often a swap may be made: the limits 40kdc states, worked out per printed squad and per model type (and added up over the types of one statement), and how limits combine and are worded. |
| `unit/rulings.ts`, `unit/rulingValues.ts`, `unit/updatePage.ts` | The hand-kept `warhammerEditionData/11th/rulings.json`, what each field of it can hold, and quotes from the official update pages. |
| `unit/gapReport.ts`, `unit/nulls.ts`, `unit/ids.ts` | The report; the check that fails the run when a `null` has no gap; unique ids. `unit/faction.ts` also fails it for an item id in the structured wargear that is none of the unit's items (the places are listed once, in `unit/kdcWargear.ts`). |

## Not read yet

Of each detachment card only the id and name are kept. Detachment points, enhancements and their prices are not read until task 11.57.

## What is surprising in the sources

- **The page sends its data twice.** The second copy is a byte stream inside the first, in chunks cut mid-row; join the chunks before splitting rows. Both copies must give the same units.
- **One official id can be listed twice on a page,** in the faction's own section and an allied one, at different prices. `OfficialUnit.listings` holds both, own section first.
- **A game-datacards id is not unique:** a chapter's version of a unit can carry the same id as the Space Marines one, so records are `<file>:<id>`.
- **A 40kdc unit id is unique only within its folder,** and one record can carry two official ids.
- **Unrecognised content is reported, never dropped:** an unknown card block, price or cost heading goes to the report's "Unexpected" list, and each page's card and price counts are checked against what was read. The other readers report there too: a value of the wrong type, a field a reader picks around, a row that joins to nothing, and a second record under one id. Narrow with `json.ts`'s helpers, which require a callback for what they leave out.
- **A Wahapedia table with a missing column, or no rows, fails the run.** `WAHAPEDIA_COLUMNS` lists the tables read; a new table goes there.
- **A 40kdc `ability_ids` entry is an id or an object** that adds a rating or the granting wargear (`KdcUnitAbility`).
- **Wahapedia's cost rows are flat.** An outer heading (`WahaCost.section`) runs until the next one, so a wargear price listed after the last section is recorded under it, although the source does not say it applies only there.

## Change X, check Y

- A reader, matching or unit change: `npm run parse:11e`, read the diffs of `warhammerEditionData/11th/reports/` and `warhammerEditionData/11th/factions/` in the data repo, and commit them there. A second run must give identical files. To compare without touching the data repo, run with `--out <dir>` before and after and compare the two folders.
- A field of a 40kdc record or a game-datacards card newly read in `unit/`: add its type to `kdcShape.ts` or `gdcShape.ts`. A value of another type is otherwise taken for none, without a word.
- A change to a unit field or a value rule: update `warhammerEditionData/11th/FORMAT.md`; an independent checker is written from it.
- A new official block or price format: the report names it. Add it to `gwPage.ts` with a test.

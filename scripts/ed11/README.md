# scripts/ed11: the 11th-edition parser

Reads the captured 11th-edition sources in the private data repo (`warhammerEditionData/11th/sources/`, read-only) into typed records and matches every unit on the official site to its record in the three other sources. It writes only the match report; no faction data files yet. The entry point is `scripts/parse-11e.ts`, run with `npm run parse:11e` (`-- --data <data repo>` to point elsewhere). It shares no code with the 10th-edition parser. The plan and the owner's decisions are in `tasks/batch-8-11th-edition.md`.

Modules have no side effects on import. Readers take strings and objects, so tests pass invented ones; only `load.ts` reads files and only `output.ts` writes them. This repo is public: no game text, stats or prices from the sources in code, tests or comments.

## Files

| File | What it does |
|---|---|
| `run.ts` | The whole run: finds the data repo as `link-data.mjs` does, then load, read, match, write. `buildReport` is the pure part. |
| `load.ts`, `output.ts` | File reading (errors name the file) and writing (only inside `warhammerEditionData/11th/`, never `warhammerEditionData/11th/sources/`). Both reports are written to temporary files and renamed, so a failed run leaves the old pair. |
| `flight.ts` | The page data of an official page: rows, the nested stream, row references, and a tree of elements. |
| `gwPage.ts` | One official page: unit cards (prices by copy range, paid wargear, Leader and Support lists, notices) and detachment names. |
| `official.ts` | One entry per official id across pages, keeping every listing; checks a chapter page's shared section against the Space Marines page. |
| `kdc.ts`, `gdc.ts`, `wahapedia.ts`, `csv.ts` | The other three sources. Each record keeps everything its source holds. |
| `factions.ts` | The 30 official factions and what each source calls them. |
| `aliases.ts` | Reads `warhammerEditionData/11th/aliases.json` (data repo): hand-confirmed spelling differences, each with a reason. |
| `match.ts` | The matching rules (its header comment). |
| `report.ts` | `warhammerEditionData/11th/reports/matching.json` and `warhammerEditionData/11th/reports/matching.md`. |
| `types.ts`, `text.ts`, `json.ts` | Shared types, name normalisation and ordering, JSON narrowing. |
| `pageFixture.ts` | Builds invented official pages for the tests. |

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

- A reader or matching change: `npm run parse:11e`, read the diff of `warhammerEditionData/11th/reports/matching.md` in the data repo, and commit both reports there. A second run must give identical files.
- A new official block or price format: the report names it. Add it to `gwPage.ts` with a test.

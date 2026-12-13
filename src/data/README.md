# src/data

Unit and detachment data for the army builder. Read this before opening any file in here.

## What the app actually uses

| Path | Used for |
|---|---|
| `factions-v3/` | **Live unit data.** 27 files, one per faction, loaded on demand by `src/hooks/useFactionUnits.ts`. |
| `units.json` | Merged into every faction's unit picker. Holds only `Max Point Tester`, a deliberate 200,000-point test fixture for the over-points warning (see the Decisions section of `tasks/tasks.md`). |
| `detachments.ts` | `FACTION_DETACHMENTS`: the detachment choices per faction, used by `NewArmyModal`. |

## History only (do not edit, do not use for current shapes)

| Path | What it is |
|---|---|
| `factions/` | Original flat-statline data (one `stats` block per unit). |
| `factions-v2/` | Task 6.4 migration: the same units with one synthetic model group each. |

Both are kept on purpose as a record of earlier schemas. A local `units/` folder may also exist; it is empty and untracked.

## Shape of a unit

Types live in `src/types/army.ts`. In `factions-v3`, each unit has:

- `modelGroups`: the distinct model types in the unit (e.g. Sergeant and Intercessor), keyed by group id, each with its own stats, `minQuantity` and `maxQuantity`.
- `pointTiers`: priced squad configurations, each a `composition` (group id → count) plus `points`.
- `composition`: only on units inside a saved army, recording the player's current counts.

`stats`, `profiles`, `pointsTiers` and name-keyed compositions are deprecated legacy fields. Points follow `.agents/TABLETOP_RULES.md`: tier-based by total model count, never per model. Ability and rules text must be verbatim from the source.

## Gotchas

- **Don't open a whole faction file to learn the shape.** `space-marines.json` is about 3.4 MB. Print one unit instead:
  `node -e "const u=require('./src/data/factions-v3/space-marines.json').find(x=>x.name==='Intercessor Squad');console.log(JSON.stringify(u,null,2))"`
- **Byte-order marks:** 11 files each in `factions/` and `factions-v2/` start with a UTF-8 BOM, which makes `JSON.parse` throw; strip it with `.replace(/^﻿/, '')`. `factions-v3/` has none.
- **Unit ids** in `factions-v3` are plain kebab-case (`intercessor-squad`); older data used faction prefixes (`sm-...`). Saved armies store units by value, so old ids in localStorage still load.

## Where the data comes from

| Output | Produced by |
|---|---|
| `raw-data/` (repo root, gitignored) | BattleScribe community catalogues, fetched by `scripts/fetch-data.js` |
| `factions-v3/` | `npm run parse:bsdata` (`scripts/parse-bsdata.ts`), reading `raw-data/` |
| `factions-v2/` | `scripts/migrate-units-to-profiles.js` (history) |
| `factions/` | `scripts/hydrate-units.js` (history; still writes here, so don't use it for current data) |

## Known data issues

- Chapter factions (Blood Angels, Dark Angels, Black Templars, Space Wolves, Deathwatch) contain only their chapter characters, not the core Space Marine roster: task 6.12.
- T'au Empire's file never loads because of the apostrophe in its name: task 6.13.

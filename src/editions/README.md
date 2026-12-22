# `src/editions/`

What differs between Warhammer 40,000 10th and 11th edition. `getEdition(edition)` gives an `EditionDefinition`: factions, sub-factions, detachments, chapter overlays, the faction file importer, generic units, the army total and the composition warnings. 10th is complete; 11th is empty and not selectable until its data exists. `Army` has no edition field yet, so every caller gets 10th.

## Files

| File | Owns |
|---|---|
| `types.ts` | `EditionDefinition` and `FileImporter` |
| `registry.ts` | `getEdition`, `EDITIONS` (in chooser order), `isArmyEdition`, `DEFAULT_LEGACY_EDITION` (what a missing edition means; never changes) and `DEFAULT_NEW_ARMY_EDITION` |
| `tenth.ts` | The 10th definition, including the faction file importer. Its tables are the `src/data/` objects themselves, not copies |
| `eleventh.ts` | The empty 11th definition. It never falls back to anything of 10th: no faction names, files, overlays or `units.json` |
| `chapterOverlays.ts` | `ChapterOverlay` and `parseChapterOverlays`, which narrows an overlay JSON file |
| `armyPoints.ts` | `sumArmyUnitPoints`, the army total both editions use |

Who reads the tables: `utils/subFactions.ts` and `utils/chapterRoster.ts` take an optional `edition` (10th when left out); `utils/rosterLoader.ts` uses the 10th importer and generic units.

## Import rule

No cycles, so imports go one way:

- A definition may import `src/data/*`, `utils/unitUtils.ts`, `utils/armyDefinitions.ts` and `utils/armyCompositionWarnings.ts`. None of those may import the registry.
- `utils/subFactions.ts`, `utils/chapterRoster.ts` and `utils/rosterLoader.ts` import the registry, so nothing in this folder may import them.

## Adding an edition

1. Add its id to `ArmyEdition` (`types/army.ts`).
2. Write its definition file, with empty tables for whatever it has no data for.
3. Add it to `registry.ts`: the lookup, `EDITIONS` and `isArmyEdition`.
4. Cover it in `registry.test.ts`, including that it shares nothing with another edition by accident.

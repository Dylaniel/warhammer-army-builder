# `src/utils/` and `src/hooks/`

Business logic lives here, not in components. Components render and call these functions. Detailed rules are in `.claude/rules/`: `persistence.md`, `points-and-unit-size.md` and `army-import.md`. They load by themselves when you open a file they cover.

## Files

| File | Owns | Main exports |
|---|---|---|
| `utils/unitUtils.ts` | Points, model counts, minimum size, unit ids, `SUPPORTED_FACTIONS` | `calculateUnitPoints`, `resolveModelGroupPoints`, `getUnitMinModels`, `getUnitModelCeiling`, `normalizeModelGroupComposition`, `applyModelGroupDelta`, `createArmyUnit`, `generateArmyUnitId`, `getSafeUnitPoints`, `calculateArmyPoints`, `getFactionDataSlug`, `getWarlordStatus` |
| `utils/rosterLoader.ts` | Loads a roster (a faction's or chapter's units, composed, plus the generic units) without a hook; cached per roster and per faction file | `loadRoster`, `createRosterLoader` |
| `utils/unitNormalize.ts` | Repairing one stored or imported unit; leaves a `missingDatasheet` stub (6.19c) as it is | `normalizeStoredUnit` |
| `types/storedArmy.ts` | The stored (reference) army types and constants: `StoredUnit`, `StoredArmy`, envelope, `ARMIES_V2_KEY`, `ARMIES_SCHEMA_VERSION`. **Not wired yet (6.19d/e)** | the types and two constants |
| `utils/storedArmyHydration.ts` | Stored <-> in-memory armies: `toStoredUnit/Army`, `hydrateUnit`, `hydrateArmy/Armies` (async, over a roster loader), stubs for missing datasheets, name re-link, legacy conversion and the "did every choice carry over" comparison. Pure. **Not wired yet (6.19d/e)** | `toStoredArmy`, `hydrateArmies`, `hydrateArmy`, `hydrateUnit`, `legacyArmyToStored`, `compareArmyChoices`, `buildRosterIndex` |
| `utils/storedArmyShape.ts` | The one sanitizer for the stored format, for storage and import: envelope (ok, newer, unreadable), army and unit checks, lossy counting. Pure. **Not wired yet (6.19d/e)** | `parseStoredEnvelope`, `readStoredEnvelope`, `sanitizeStoredArmies`, `sanitizeStoredArmy`, `sanitizeStoredUnit` |
| `utils/armyId.ts` | New army ids (`crypto.randomUUID`, with a fallback for non-secure contexts) and stamping one on new army data | `generateArmyId`, `withNewArmyId` |
| `utils/armyUnitIds.ts` | Unique unit ids inside one army | `ensureUniqueUnitIds` |
| `utils/storedArmies.ts` | All reads and writes of `localStorage['armies']`, backups | `loadArmiesFromStorage`, `saveArmiesToStorage`, `parseStoredArmies`, `ARMIES_KEY` |
| `utils/saveOutcome.ts` | Decides one run of the save effect: saved, skipped, or refused and reverted | `runSave`, `trackerAfterLoad`, `SaveTracker` |
| `utils/storageUsage.ts` | Estimated `localStorage` use (all keys), the 5M-character limit estimate, the 80% early warning | `getStorageUsage`, `getStorageUsageNotice`, `isStorageNearLimit`, `ESTIMATED_STORAGE_LIMIT_CHARS` |
| `utils/browserStorage.ts` | The browser's `localStorage` without a crash when it is blocked (reading it throws), and the notice for that | `getBrowserStorage`, `STORAGE_UNAVAILABLE_NOTICE` |
| `utils/fakeStorage.ts` | Test-only in-memory `Storage` (`failSet`, `quota`, write log); not used by the app | `FakeStorage` |
| `utils/armyIO.ts` | Export and untrusted import | `serializeArmy`, `parseAndValidateArmyJson`, `MAX_IMPORT_JSON_LENGTH` |
| `utils/armyFileName.ts` | Safe download file name | `toArmyFileName` |
| `utils/subFactions.ts` | Faction and chapter (sub-faction) rules, legacy migration | `resolveFactionSelection`, `migrateLegacyArmy`, `isSubFactionOf`, `getRosterName`, `unitMatchesArmy`, `getDetachmentOptions`, `formatFactionLabel` |
| `utils/chapterRoster.ts` | A chapter's unit list from its base faction plus overlay | `composeChapterRoster`, `getChapterOverlay` |
| `utils/armyCategories.ts` | Category name to unit roles and army arrays | `getCategoryRoles`, `getUnitsForCategory` |
| `utils/armyForm.ts` | Army form checks | `getArmyFormError` |
| `utils/armyLimits.ts` | The 4,000-point army ceiling (task 6.21): points-limit check, refusing growth past it | `ARMY_POINTS_CEILING`, `getPointsLimitError`, `wouldExceedCeiling`, `getCeilingGrowthError`, `keepWithinCeiling`, `getArmyTotalPoints` |
| `hooks/useFactionUnits.ts` | Thin wrapper over `loadRoster`; shows the generic units alone if the roster fails to load, and no units while a changed faction loads | `useFactionUnits` |
| `hooks/useArmyViewState.ts` | Which army is open or being edited, both by army id; closes one only when its own army changed or is gone | `useArmyViewState` |
| `hooks/armyViewDecision.ts` | Pure: keep, or close, a view after the list changed (compares the stored records) | `decideArmyView` |

## Data flow

- Catalogue: `factions-v3/<slug>.json` -> `loadRoster(roster)` (`rosterLoader.ts`) -> `useFactionUnits(army.faction, army.subFaction)`. A chapter gets `composeChapterRoster` (base roster minus exclusions, stamped with the chapter name, plus its own units). `loadRoster` caches the result per roster and the file per slug (so the chapters share one `space-marines.json` load), evicts a rejected load so a retry works, and returns a new array each call (the unit objects are shared: never mutate them). It rejects when a faction file fails to load, unlike an empty roster; the hook turns that into generic units only.
- Adding a unit: `ArmyDetailTab` calls `createArmyUnit`. It seeds the composition at the minimum, prices it and gives it a fresh `id`. It also records `datasheetId` (the catalogue id the fresh `id` replaces) and `roster` (the unit's `faction`, the chapter name for a chapter unit), so task 6.19 can store a reference. Armies saved before 6.19a lack both fields; storage keeps units whole, so new ones save as part of the unit. Import (`sanitizeUnit` in `armyIO.ts`) drops both fields until task 6.19e handles them.
- Army state lives in `OpenForgeApp` as `Army[]` with full `Unit` copies. `OpenForgeTab`, `ArmyDetailTab` and `ProfileTab` change it through `setArmies`.
- Storage: on mount `loadArmiesFromStorage` -> state; after load, a save effect runs `runSave` (which calls `saveArmiesToStorage`) on every change. If the browser refuses the write, the effect puts the last saved list back (`setArmies`) and warns; the re-run writes nothing. A `storage` event re-reads storage.
- Stored armies (task 6.19c, **not wired yet**; 6.19d switches storage to `armies-v2`, 6.19e import and export): `toStoredArmy(army)` keeps only the army's choices (per unit `instanceId`, `datasheetId`, `roster`, `name`, `composition`, `selectedOptions`, `quantity` when not 1, `isWarlord` when true; never a price). `hydrateArmies(stored)` collects the distinct rosters, loads them with `Promise.allSettled` (default `loadRoster`), then per unit takes the current datasheet by id (else by exact name when that matches one unit, a re-link), puts the stored state on it (options the datasheet lacks are dropped) and runs `normalizeStoredUnit`, so prices and counts follow current data. A unit with no datasheet becomes a stub (`missingDatasheet`, 0 points, stored choices kept, saving it gives the stored record back); a roster that fails to load makes its units stubs and is listed in `failedRosters`, not `missing`. Reading is `parseStoredEnvelope(text, assignArmyIds)` -> `sanitizeStoredArmies`. A legacy army converts with `legacyArmyToStored`, and `compareArmyChoices(legacy, hydrated, failedRosters)` lists what did not carry over.
- Army ids (task 6.19b): every `Army` has a string `id`. Create and import mint a new one (`handleCreateArmy` -> `withNewArmyId`; the file's `id` is ignored, `parseAndValidateArmyJson` also mints one so its result is a whole `Army`). Load keeps a valid unique id and gives anything else `legacy-<index>` (`assignArmyIds` in `storedArmies.ts`), silently. The army view and Edit modal are tracked by id.
- Import: text -> `parseAndValidateArmyJson` -> `NewArmyModal` -> the normal create path -> save effect. Export: `serializeArmy`.
- Task 6.19 will store unit references instead of full copies, still in `localStorage`. See `tasks/designs/6.19-stored-army-references.md`. Until then, the storage rules below describe the code.

## Invariants (each is enforced in the named function)

- `parseStoredArmies` never throws. Every army it returns has a unique non-blank string `id`, string `armyName` and `faction`, five unit arrays, and `points` finite and >= 0 (`sanitizeArmy`).
- A load that is unreadable or lossy backs up the raw text to a new key before any save, or sets `saveBlocked` (`loadArmiesFromStorage`).
- `saveArmiesToStorage` never throws and skips a write when the text is identical.
- A refused save is undone: `runSave` returns the last saved or loaded list (`reverted`), storage keeps its old value, and the re-run with that list is `skipped`, so it writes nothing, keeps the warning and cannot overwrite another tab's newer data. A load resets the tracker (`trackerAfterLoad`).
- `getBrowserStorage` never throws: it returns `null` when reading `window.localStorage` throws (blocked storage). `OpenForgeApp` then works in memory with `saveBlocked`; `ThemeContext` keeps the default theme.
- `getStorageUsage` counts key plus value characters over every key. The limit is an estimate (`ESTIMATED_STORAGE_LIMIT_CHARS`), so any notice built on it says so.
- Unit ids are unique within an army; the first keeps its id (`ensureUniqueUnitIds`, run by load and import).
- No stored or imported unit is below its minimum size, and its `totalPoints` matches its composition (`normalizeStoredUnit`).
- `getUnitMinModels` is at least 1. No counter click goes below it or above `getUnitModelCeiling` (`applyModelGroupDelta`).
- `getSafeUnitPoints` returns a finite number >= 0 for any data.
- `parseAndValidateArmyJson` never throws and rejects text over `MAX_IMPORT_JSON_LENGTH` before `JSON.parse`. It also refuses a `points` limit above `ARMY_POINTS_CEILING` and units that total more than that after repricing.
- No army limit above 4,000 (`getPointsLimitError`, used by `getArmyFormError` and `NewArmyModal`). An add, duplicate or model-count change that takes the total above 4,000 and above the current total is refused (`wouldExceedCeiling`, `keepWithinCeiling`); an army already over can shrink or stay, not grow. Load never changes a saved army.
- `toArmyFileName` always returns a safe name ending in `.json`.
- `useFactionUnits` returns no units while a changed faction's roster is still loading.

## Before you change X, also check Y

- **`Unit` shape (`types/army.ts`)**: `sanitizeUnit` in `armyIO.ts` rebuilds units field by field and drops unknown fields, so a new field vanishes on import until added there. `storedArmies.ts` keeps stored units whole (`isUnitLike`: string `id` and `name` only). Also check `normalizeStoredUnit` and the unit shape in `src/data/README.md`.
- **`Army` shape**: `sanitizeArmy` keeps unknown fields, but `parseAndValidateArmyJson` lists army fields by hand. `EditArmyModal` must not send an `id` (`OpenForgeTab` also keeps the old one). `EditArmyModal` and `armyForm.ts` edit army fields.
- **The five unit categories**: the list is repeated in `storedArmies.ts` (`UNIT_CATEGORIES`), `armyUnitIds.ts` (`CATEGORIES`), `armyIO.ts` (`UNIT_ARRAY_FIELDS`) and `armyCategories.ts`. Change all four. The stored-army modules reuse `armyUnitIds.ts`'s exported `CATEGORIES`, so they follow it.
- **Pricing or minimum size (`unitUtils.ts`)**: load re-prices every stored unit and import does the same, so a change reprices saved armies silently (`normalizeStoredUnit`). Callers: `createArmyUnit`, the handlers in `UnitDetailTab`, `ModelGroupCounter` (via `atUnitFloor`).
- **Points validity**: `isValidPoints` in `storedArmies.ts` (and its copy in `storedArmyShape.ts`) mirrors `toFinitePoints` in `unitUtils.ts`. Keep them the same.
- **Stored unit shape (`types/storedArmy.ts`)**: `sanitizeStoredUnit` (`storedArmyShape.ts`) lists the fields by hand and drops (and counts as lossy) any other, `toStoredUnit` and `hydrateUnit` (`storedArmyHydration.ts`) must read and write the same fields, and a new field bumps `ARMIES_SCHEMA_VERSION`. A stored unit's unknown fields are dropped, unlike an army's, which survive.
- **Unit ids**: `generateArmyUnitId` and `stripUniqueSuffix` define the id format that `ensureUniqueUnitIds` and duplicate-unit rely on. `handleDeleteUnit` filters by id, so a duplicate id deletes both units.
- **Faction or chapter data**: `subFactions.ts` is used by load (`migrateLegacyArmy`), import (`resolveFactionSelection`), `useFactionUnits` (`getRosterName`) and the picker (`unitMatchesArmy`).
- **Storage key or format**: also change the `storage` listener in `OpenForgeApp`, `useArmyViewState` and the backup key prefix. `theme` is a separate key owned by `ThemeContext`.
- **Export format**: old files must keep importing; see `.claude/rules/army-import.md`.

## Easy mistakes

- Reading or writing `localStorage['armies']` anywhere except `storedArmies.ts`. Components must not call `localStorage` for armies.
- Using `army.faction` as the roster name. A chapter army has `faction: 'Space Marines'` plus `subFaction`; use `getRosterName` or `unitMatchesArmy`.
- Pricing per model or from `basePoints`. `basePoints` is only the fallback when a unit has no `pointTiers`.
- Treating 0 as missing points. Some units are genuinely free; `getSafeUnitPoints` keeps 0.
- Counting a lossless repair as a loss. Legacy chapter migration, army ids (`assignArmyIds`), re-id'd duplicates, raised counts and recalculated prices stay silent; only dropped or defaulted data triggers a backup.
- Editing `factions/` or `factions-v2/` data. Only `factions-v3/` is live.
- Mutating inputs. Army and unit objects are replaced, never edited in place: `OpenForgeTab` swaps one army in a list by `id` and `prevArmies.map`, and `ensureUniqueUnitIds` returns the same army object when nothing changed.

## Tests

- Every change to logic here ships tests for it (`AGENTS.md` §6); review sends it back without them. Vitest, run with `npm test`. Existing: `storedArmies.test.ts`, `armyId.test.ts`, `hooks/armyViewDecision.test.ts`, `saveOutcome.test.ts`, `storageUsage.test.ts`, `browserStorage.test.ts`, `unitUtils.test.ts`, `armyIO.test.ts`, `armyLimits.test.ts`, `armyForm.test.ts`, `rosterLoader.test.ts` (fake importer, plus every real roster against its faction file), `storedArmyHydration.test.ts` (real `factions-v3` data through `createRosterLoader`, plus small fixture datasheets for changed data), `storedArmyShape.test.ts`, `unitNormalize.test.ts`. `fakeStorage.ts` is the shared test fake.
- Tests sit next to the file they cover: `storedArmies.ts` -> `storedArmies.test.ts`, `hooks/useFactionUnits.ts` -> `hooks/useFactionUnits.test.ts`.
- Test the invariants above at their boundaries: minimum size, tier round-up, non-finite and negative points, unreadable stored text, oversize or hostile import. Pass a `FakeStorage` (`fakeStorage.ts`; set `quota` or `failSet` to refuse writes) to `loadArmiesFromStorage`, `saveArmiesToStorage`, `runSave` and `getStorageUsage`, never the real `localStorage`.

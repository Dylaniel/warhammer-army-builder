# `src/utils/` and `src/hooks/`

Business logic lives here, not in components. Components render and call these functions. This file is a map: which file owns what, and what to check when you change it. The detail is elsewhere, once:

- **How a module works:** its header comment. Read it before changing the module.
- **Storage, import, points:** `.claude/rules/persistence.md`, `army-import.md` and `points-and-unit-size.md`. Each loads by itself when you open a file it covers.
- **Why:** `designs/6.19-stored-army-references.md` (stored armies) and `8.00-wargear-by-model-type.md` (the unit screen).

## Files

### Units, points and rosters

| File | Owns |
|---|---|
| `armyDefinitions.ts` | The unit categories (`CATEGORIES`, checked against `Army` and `StoredArmy`), `getArmyUnits` and `isValidPoints`. Imports types only, so any module may import it |
| `unitUtils.ts` | Points, model counts, minimum size, unit ids, `SUPPORTED_FACTIONS` (re-exported from `data/factions.ts`), `createArmyUnit`, `copyArmyUnit` (Duplicate), `describeUnitComposition` (the roster line: one entry per type name, so same-named types are added up). Imports the type layer (`typeItems.ts`, `modelTypes.ts`) to price paid wargear, so neither may import it, nor anything that does |
| `resolveUnit.ts` | A [Crucible] character as its picks make it: `resolveUnit` (statlines, abilities, weapons), `describePickChanges`, `getStatlines`. For drawing only |
| `crucibleView.ts` | [Crucible] unit screen helpers: pick change/keyword/weapon-profile lines, companion limit notes, `weaponStep` footers, empty-section text, ordered `getCrucibleSections` |
| `pointTiers.ts`, `itemPrice.ts` | Leaf modules both sides import: the usable point tiers; an item's key and the price of one copy (`Unit.wargearPoints`) |
| `unitNormalize.ts` | `normalizeStoredUnit`: repairs one unit built from storage or a file; leaves a `missingDatasheet` stub alone |
| `rosterLoader.ts` | `loadRoster(roster, edition)`: a faction's or chapter's units plus the generic ones, cached per edition; `isKnownRoster`; `rosterKey` and `formatRosterName` (a roster name means nothing without its edition); `loadPickerUnits` (generic units when a load fails) |
| `chapterRoster.ts` | `composeChapterRoster`: base faction units plus a chapter's overlay; `getChapterOverlay` |
| `subFactions.ts` | Faction and chapter rules: `getRosterName`, `unitMatchesArmy`, `resolveFactionSelection`, `getDetachmentOptions`. Tables come from `../editions/`, for the edition each call passes |
| `unitChanges.ts` | `isUnitChanged`: whether an army unit differs from a freshly added one, so delete asks first |
| `uniqueDatasheets.ts` | `dedupeIdenticalDatasheets`: the picker lists identical datasheets once; `withoutInPlayOnly`: it leaves out `inPlayOnly` ones |
| `armyCategories.ts` | Category name to unit roles and army arrays |
| `armyLimits.ts` | The 4,000-point ceiling, the 10-army limit (with the per-edition counts shown when full), `getArmyTotalPoints`, and the [Crucible] / `armyMax` army limits (`keepWithinArmyLimits`) |
| `armyForm.ts` | Army form checks, `buildNewArmy`, `applyArmyEdit` (keeps the id and the edition), reading typed points (digits only, never rounded) |
| `armyCompositionWarnings.ts` | Non-blocking 10th-edition warnings: Warlord, Battleline, Rule of 3 / 6, and loaded/imported armies over 3 [Crucible] units or `armyMax` |
| `characteristics.ts` | How statline and weapon values are shown (`—` none, `?` unknown, inch mark, roll `+`, `N/A` for a 10th weapon with no skill), which units get the INV column, grouping of weapon profiles |
| `battleModeRules.ts`, `rulePhases.ts` | What Battle Mode lists in a phase (unit rules and detachment bonuses, the no-phase group, 11th Core Stratagems); which phases a rule's text says it is used in |
| `editionView.ts` | The edition toggle: which armies show and can be opened, what an import does to it, the Reference tab's own choice, the header pill, the hidden-armies line |
| `referenceData.ts` | `getReferenceGuide(edition)` (guides in `../data/editions/`), the search inside its cards, and the note shown above either guide |

### Wargear and the unit screen

The screen works by model type; the per-group modules underneath judge every limit.

| File | Owns |
|---|---|
| `wargearLimits.ts` | Effective limits from a datasheet's `limitModifiers` and the unit's state. The parser imports it too: keep its imports type-only, and run `repro-check.mjs` (`data-audit`) after changing what it computes, because the point tiers rest on it |
| `wargearSelection.ts` | The per-group engine: stored picks, derived defaults, `changeWargear`, warnings, and `dropImpossiblePicks` ([Crucible]: a click takes off the picks it made impossible) |
| `modelTypes.ts` | Which model groups are one model type, its kind and its base member |
| `typeItems.ts`, `typeFindings.ts` | Internals of the type layer: a type's items and their counts (`countUnitItems`, which pricing reads); what is over a limit |
| `typeWargear.ts` | The type screen's view and clicks: `getTypeViews`, `changeTypeItem`, `changeTypeCount` |
| `unitTypeWargear.ts` | The same over an army unit. The screen calls this one |
| `typeWarnings.ts`, `typeLabels.ts`, `typeReasons.ts` | The screen's warnings, type names and disabled-button reasons |
| `unitWargear.ts`, `unitWarnings.ts` | The older per-group screen modules. No screen calls them; tests check the type layer against them |

### Storage

| File | Owns |
|---|---|
| `storedArmies.ts` | Every read and write of saved armies: load, save, back up |
| `types/storedArmy.ts` | The stored types, `ARMIES_V2_KEY`, `ARMIES_SCHEMA_VERSION` |
| `storedArmyShape.ts` | The one sanitizer for the stored format, shared by storage and import |
| `storedArmyHydration.ts` | Stored to in-memory and back (`toStoredArmy`, `hydrateArmies`), stubs, `compareArmyChoices` |
| `armyId.ts`, `armyUnitIds.ts` | New army ids; unique unit ids inside an army |
| `saveOutcome.ts` | Decides one run of the save effect: saved, skipped, or refused and undone |
| `readOnlyList.ts` | What is allowed while the list is read-only or saving is blocked |
| `latestRequest.ts` | Keeps an older, slower load from replacing a newer one |
| `browserStorage.ts`, `storageUsage.ts` | Safe access to `localStorage`; the estimate of space used |
| `backupDisplay.ts` | Wording for backups |

### Import, export, hooks and test helpers

| File | Owns |
|---|---|
| `armyIO.ts` | Export, and the sync half of import: untrusted text to stored armies plus warnings |
| `armyImport.ts` | The async half: hydrate, check the ceiling, collect warnings. Never rejects |
| `armyFileName.ts` | Safe download file names |
| `hooks/useFactionUnits.ts`, `hooks/factionUnitsDecision.ts` | The unit picker's list, over `loadRoster`; which roster it wants, the load, and whether the loaded units are current |
| `hooks/useArmyViewState.ts`, `hooks/armyViewDecision.ts` | Which army is open or being edited, by id; when a view must close |
| `fakeStorage.ts`, `testRealData.ts`, `testEditions.ts`, `testPaidUnit.ts` | Tests only: an in-memory `Storage`; real-data loading that skips cleanly on public CI; made-up 11th edition data put into the registry for one test; a made-up unit with paid items; `testCrucibleUnit.ts`: a made-up [Crucible] character |

## Data flow

- **Catalogue:** `factions-v3/<slug>.json` -> `loadRoster(roster, edition)` -> `useFactionUnits(edition, faction, subFaction)`. The faction file importer and generic units are the edition's own (`../editions/`). `loadRoster` returns a new array each call but shares the unit objects, so never mutate them. It rejects when a faction file fails to load, and a retry then works; the hook turns that into generic units only.
- **Adding a unit:** `createArmyUnit` starts at the minimum size, prices it, and gives it a fresh `id`. It records `datasheetId` (the catalogue id) and `roster` (the faction or chapter name), which storage saves as the unit's reference.
- **In memory:** `OpenForgeApp` holds `Army[]` with full `Unit` copies and passes `setArmies` down.
- **Saved, exported and imported** armies are references: the player's choices only, never prices or datasheet text. A unit's `roster` is stored only when it is not the army's own, and is a roster of the army's `edition`. Loading rebuilds each unit from the current datasheet, found by id, else by an exact name that matches one unit. A unit with no datasheet becomes a 0-point stub that saves back the same choices.
- **Order on load and import:** sanitize (`storedArmyShape.ts`) -> hydrate (`storedArmyHydration.ts`) -> repair and reprice (`normalizeStoredUnit`) -> compare and warn.

## Invariants

The rules files hold the storage, import and points invariants. Also:

- `parseStoredEnvelope`, `saveArmiesToStorage`, `getBrowserStorage`, `parseAndValidateArmyJson` and `importArmy` never throw or reject.
- `getSafeUnitPoints` returns a finite number of at least 0 for any data; `getUnitMinModels` is at least 1.
- A refused click in the type layer, and a refused change in `keepWithinCeiling`, returns the same object, so `===` means nothing changed.
- Lookups by id from data or files use own properties only, so a key such as `__proto__` is harmless.
- `useFactionUnits` returns no units while a changed faction or edition is loading.
- A result of `resolveUnit` never goes into army state: draw with it, and click, price and store the unit as it is. The click functions of `unitTypeWargear.ts` refuse one.
- Only the picker hides duplicate and `inPlayOnly` datasheets. Rosters and saved armies keep every id, so never use the hook's `units` to look up a datasheet by id.

## Before you change X, also check Y

- **`Unit` shape (`types/army.ts`):** a unit's own choice is stored and imported only through `sanitizeStoredUnit` and `toStoredUnit`. Also check `normalizeStoredUnit` and `src/data/README.md`.
- **`Army` shape:** `sanitizeStoredArmy` keeps unknown fields, but `parseAndValidateArmyJson` lists fields by hand. `EditArmyModal` must not send an `id`.
- **Stored unit shape:** `sanitizeStoredUnit`, `toStoredUnit` and `hydrateUnit` must read and write the same fields. A new field bumps `ARMIES_SCHEMA_VERSION`.
- **A new unit category:** add it to `CATEGORIES`, `Army` and `StoredArmy`. The type check then finds the objects that build an army field by field, but not the mappings from category names and unit roles: `armyCategories.ts`, and the add, delete and duplicate handlers and category list in `ArmyDetailTab`.
- **A [Crucible] pick's `effect`** changes what is drawn, never a limit (`limitModifiers` do) or a price (`wargearPoints`, `weaponStep`). A new screen that shows a unit's stats, abilities or weapons calls `resolveUnit` first.
- **Model types:** `typeId` / `typeName` are not saved (picks are keyed by group id), so changing them in the data leaves saved armies as they are. `moveModel` (`unitUtils.ts`) is the only way a model changes group inside a type. It refuses a move that load would clamp away (`getPotentialBounds`).
- **What counts as a default or a limit** (`wargearSelection.ts`, `wargearLimits.ts`, `getModelGroupBounds`): changes warnings and counters on saved armies at the next load, and the price of a unit with paid items.
- **Limit helpers** are repeated on purpose in `typeFindings.ts` and `wargearSelection.ts`; `typeFindings.parity.test.ts` checks they agree.
- **Pricing or minimum size (`unitUtils.ts`), or how items are counted (`typeItems.ts`, `modelTypes.ts`):** load and import reprice every unit, so saved armies change price silently.
- **Unit ids:** they are unique within an army and mean nothing (`generateArmyUnitId`, `ensureUniqueUnitIds`): never read a datasheet or anything else out of one. `handleDeleteUnit` filters by id, so a duplicate id would delete both units.
- **Faction or chapter data:** `subFactions.ts` is used by load, import, `useFactionUnits` and the picker.
- **Storage key or format:** also the `storage` listener in `OpenForgeApp`, `useArmyViewState` and the backup key prefix.
- **Export format:** files at every `schemaVersion` up to the current one must keep importing (`army-import.md`). A file with no `format` is refused.

## Easy mistakes

- Reading a stored unit's `roster` directly: it is missing for the army's own. Use `withRoster`.
- Using `army.faction` as the roster name. A chapter army is `faction: 'Space Marines'` plus `subFaction`: use `getRosterName` or `unitMatchesArmy`.
- Calling `localStorage` for armies anywhere except `storedArmies.ts`.
- Pricing per model or from `basePoints`, which is only the fallback for a unit with no `pointTiers`.
- Treating 0 points as missing. Some units are free.
- Counting a lossless repair as a loss. Only dropped or defaulted data triggers a backup.
- Mutating inputs. Army and unit objects are replaced, never edited in place.

## Tests

- Tests sit next to the file they cover (`AGENTS.md` §6): `storedArmies.ts` -> `storedArmies.test.ts`. Run `npm test`.
- Test at the boundaries: minimum size, tier round-up, non-finite and negative points, unreadable stored text, oversize or hostile import.
- Use `FakeStorage` (set `quota` or `failSet` to refuse writes), never the real `localStorage`.
- For real units use `testRealData.ts`, so the test skips when the private data isn't linked. Give a test over every unit its own timeout: 5 seconds is too short on a loaded machine.
- `typeWargear.property.test.ts` walks every real unit and takes about 30 seconds.

---
paths:
  - "src/utils/armyIO.ts"
  - "src/utils/armyDefinitions.ts"
  - "src/utils/armyImport.ts"
  - "src/utils/rosterLoader.ts"
  - "src/utils/armyId.ts"
  - "src/utils/armyFileName.ts"
  - "src/utils/armyLimits.ts"
  - "src/components/ImportFileControl.tsx"
  - "src/components/ExportArmyControl.tsx"
  - "src/components/ExportAllArmiesControl.tsx"
  - "src/components/DownloadArmyButton.tsx"
  - "src/components/NewArmyModal.tsx"
  - "src/components/ImportArmyPanel.tsx"
  - "src/components/ImportAllArmiesPanel.tsx"
  - "src/components/ProfileTab.tsx"
  - "src/utils/editionView.ts"
  - "src/utils/storedArmyShape.ts"
  - "src/utils/storedArmyHydration.ts"
  - "src/components/OpenForgeApp.tsx"
  - "src/components/OpenForgeTab.tsx"
  - "src/editions/**"
---
# Army import and export

Imported text, pasted or from a file, is untrusted. Parsing and validation live in `src/utils/armyIO.ts` (sync, pure) and `src/utils/armyImport.ts` (async: hydration, ceiling, warnings). Components never read parsed `unknown` data. Imported armies are stored references rebuilt from current faction data, exactly like storage load (task 6.19e).

- **Size cap.** `MAX_IMPORT_JSON_LENGTH` is 2,000,000 characters, checked before `JSON.parse` in `parseAndValidateArmyJson`. `ImportFileControl` also refuses files over that many bytes before reading them, without building the text. The character cap in `armyIO.ts` stays authoritative.
- **Formats.** A file with `format: 'openforge-army'` is a single-army reference file; `format: 'openforge-armies'` (`ARMIES_FILE_FORMAT`, task 9.02) is an all-armies reference envelope (`armies: StoredArmy[]`, 1 to `MAX_ARMIES`). Cross-format pastes are refused with a message naming the right import screen. For both, `schemaVersion` must be a positive whole number up to `ARMIES_SCHEMA_VERSION` (above it: "made by a newer version"), and each army is read with the shared `sanitizeStoredArmy` (optional plain-text `note` preserved via `sanitizeArmyNote`, blank trimmed to absent; malformed units dropped with a warning, not refused). Any other `format` value is refused, and so is a file with none (`NO_FORMAT_ERROR`): full-copy exports from before 6.19e stopped importing in task 15.01 (owner decision 2026-12-21).
- **Never throws.** `parseAndValidateArmyJson` and `parseAndValidateArmiesJson` (sync, pure) return `{ ok: false, error }` or `{ ok: true, ... }`. `importArmy(text, load)` and `importAllArmies(text, load)` never reject: they parse, hydrate (`hydrateArmy` / `hydrateArmies`), check the 4,000-point ceiling per army, and return `{ ok: false, error }` or hydrated army/armies with warnings. `ImportArmyPanel` (inside `NewArmyModal`) and `ImportAllArmiesPanel` (inside `ProfileTab`, using `getArmiesImportLimitError` and `appendImportedArmies`) await them (button, paste box and file picker disabled, "Importing…", live `refs.current` guard against double submit and unmount/stale reads, and capacity checked before and after import), show errors inline and warnings with `window.alert`. `ImportAllArmiesPanel` shows green success only when `saveError === null` and `armyCount` reflects the batch, showing `saveError` if the save reverts.
- **Untrusted rosters.** A file's `roster` reaches the loader only if `isKnownRoster` (a faction or chapter of the army's edition, exact match); `loadRoster` also refuses unknown names. Predicate symmetry (owner decision 2026-12-24): any predicate guarding untrusted input at import (`isKnownRoster`, `sanitizeStoredUnit`) must match storage reload (`loadRoster`, `toStoredUnit`) identically. Anything else becomes a 0-point stub with a warning. A unit with no `roster` is from the army's own, taken from the `edition`, `faction` and `subFaction` the import ends up with (`withRoster`, see `persistence.md`). A known roster that fails to load refuses the whole import ("could not be loaded … try again"), because its units' points can't be checked; storage load keeps stubs instead.
- **Validate before use.** No `as` casts on parsed data. Every field is narrowed by a guard or a `sanitize*` function. Every JSON or record parser in `src/` (including `src/editions/`) must reject arrays (`Array.isArray`) and `__proto__`, `constructor` and `prototype` keys (`isSafeKey`).
- **Edition** (task 11.02). Read first (`validateEdition`), because the faction, chapter and rosters are judged by it. Missing is 10th. A value that is not an edition is refused, and so is an edition that is not `selectable` yet (11th until 11.60). A single-army import of the edition not shown switches the Armies toggle to it with a notice (`showAddedArmy`); Import All never moves the toggle, and one refused army refuses the whole file.
- **Blocks the import (error).** Not JSON, not an object, a refused `edition` (above), `armyName`, `faction` or `detachment` not a string, `points` not a finite number or above 4,000, units that total above 4,000 points at current prices (`ARMY_POINTS_CEILING`, task 6.21; measured by `importArmy` on the hydrated army, so prices in a file never count), and a failed known roster (above).
- **Warned, kept.** A `faction` the edition doesn't have; an invalid `subFaction` (dropped, army still imports); `points` of 0 or not a whole number (anything above 4,000 is refused, above). A negative `points` imports as 0 with a warning saying so, matching storage load (task 7.10). Missing datasheets (stubs, 0 points) and choices that did not carry over (an option gone, a wargear pick gone back to the default (kind `wargear`, task 6.9b), counts changed; `compareArmyChoices` worded by `describeLoss` in `armyImport.ts`) are warned. A unit `quantity` that is not a whole number of at least 1 is dropped and warned (`isValidQuantity`). A legacy chapter `faction` becomes Space Marines plus `subFaction` (`resolveFactionSelection`).
- **Ids.** Keep exported unit ids (`instanceId`). Re-id only duplicates (the first keeps its id) and blank or whitespace ids (`ensureUniqueUnitIds`). Never regenerate all ids.
- **Repair.** Hydration runs `normalizeStoredUnit` on every unit against current data (minimum size, clamped counts, recalculated `totalPoints`); count changes are warned, price changes are silent. See `.claude/rules/points-and-unit-size.md`.
- **Army id.** Import always creates a new army: the file's `id` is ignored and a fresh one minted (`withNewArmyId` in `handleCreateArmy`). Export includes the id.
- **Unknown fields.** Import rebuilds the army and units from known fields, so unknown ones are dropped. Unknown top-level fields of a reference file are ignored with a warning. Storage keeps unknown army fields but drops a stored unit's (see `persistence.md`). A new unit choice needs adding to the stored shape (`persistence.md`, Shape changes), which import shares; datasheet content (including 6.9a's wargear fields) comes from data and is never imported.
- **Export format.** `serializeArmy` writes `{ format: 'openforge-army', schemaVersion, ...toStoredArmy(army) }` and `serializeAllArmies` writes `{ format: 'openforge-armies', schemaVersion, armies: [...] }` pretty-printed (header first): choices only (including `edition` and optional `note`), no prices or datasheet content, a few KB per army. Unknown army fields and any field named `format` or `schemaVersion` are left out, so export, import, export is identical apart from the id. Do not make a new field required on import: files from every earlier schema version must keep loading.
- **File names.** `toArmyFileName` strips `\ / : * ? " < > |` and control characters, collapses whitespace, trims leading and trailing dots and spaces, cuts to 100 code points (never half an emoji), drops one trailing `.json`, and falls back to `army.json` for empty or reserved Windows names (CON, PRN, AUX, NUL, COM1-9, LPT1-9, with or without an extension). `toAllArmiesFileName` returns deterministic UTC openforge-armies-YYYY-MM-DD.json.
- **Download and copy.** `DownloadArmyButton` and `ExportArmyControl` both use `serializeArmy`; `ExportAllArmiesControl` uses `serializeAllArmies` and `toAllArmiesFileName`, so file and clipboard text are identical. Failures show a visible message and never throw. Revoke the object URL after use.
- **Unit prices are never negative.** Neither stored armies nor exports carry prices: `basePoints` comes from the datasheet at load or import.

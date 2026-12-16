---
paths:
  - "src/utils/armyIO.ts"
  - "src/utils/armyId.ts"
  - "src/utils/armyFileName.ts"
  - "src/components/ImportFileControl.tsx"
  - "src/components/ExportArmyControl.tsx"
  - "src/components/DownloadArmyButton.tsx"
  - "src/components/NewArmyModal.tsx"
---
# Army import and export

Imported text, pasted or from a file, is untrusted. All parsing and validation lives in `src/utils/armyIO.ts`. Components never read parsed `unknown` data.

- **Size cap.** `MAX_IMPORT_JSON_LENGTH` is 2,000,000 characters, checked before `JSON.parse` in `parseAndValidateArmyJson`. `ImportFileControl` also refuses files over that many bytes before reading them, without building the text. The character cap in `armyIO.ts` stays authoritative.
- **Never throws.** `parseAndValidateArmyJson` returns `{ ok: false, error }` or `{ ok: true, army, warning? }`. `NewArmyModal` shows the error inline and the warning with `window.alert`.
- **Validate before use.** No `as` casts on parsed data. Every field is narrowed by a guard or a `sanitize*` function. Copy keys only if `isSafeKey` (blocks `__proto__`, `constructor`, `prototype`).
- **Blocks the import (error).** Not JSON, not an object, `armyName`, `faction` or `detachment` not a string, `points` not a finite number or above 4,000, units that total above 4,000 points after repricing (`ARMY_POINTS_CEILING`, task 6.21; measured after `normalizeStoredUnit` across all categories, so a file's stale `totalPoints` can't get round it), a unit array that is not an array, or any unit entry without a string `id` and `name` (`validateUnitArrayField`).
- **Dropped, with one counted warning.** Bad nested entries (`modelGroups`, `pointTiers`, `options`, `weapons`, `abilities`, bad composition counts, legacy `profiles` and `pointsTiers`) are dropped one by one (`sanitizeEntries`). The rest imports.
- **Warned, kept.** An unknown `faction`; an invalid `subFaction` (dropped, army still imports); `points` of 0 or not a whole number (anything above 4,000 is refused, above). A negative `points` imports as 0 with a warning saying so, matching storage load (task 7.10). A legacy chapter `faction` becomes Space Marines plus `subFaction` (`resolveFactionSelection`).
- **Point tiers are whole or gone.** A tier with any bad count, no composition, zero models or a non-finite price is dropped entirely (`sanitizeUnitPointTier`). Removing one count would describe a different squad.
- **Ids.** Keep exported unit ids. Re-id only duplicates, the first keeps its id (`ensureUniqueUnitIds`). Never regenerate all ids.
- **Repair.** Each imported unit goes through `normalizeStoredUnit` (minimum size, recalculated `totalPoints`). This is silent on import. See `.claude/rules/points-and-unit-size.md`.
- **Army id.** Import always creates a new army: the file's `id` is ignored and a fresh one minted (`withNewArmyId` in `handleCreateArmy`). Export includes the id.
- **Unknown fields.** Import rebuilds the army and units from known fields, so unknown ones are dropped. Storage keeps unknown army fields but drops a stored unit's (see `persistence.md`). A new field needs adding to `sanitizeUnit` or the army build in `parseAndValidateArmyJson`. The 6.9a wargear fields (`wargearGroups`, `wargearNames`, option `name`, `groupId`, `max`, `unitMax`) are not kept yet; 6.9b adds them.
- **Export format.** `serializeArmy` is `JSON.stringify(army, null, 2)` of the whole `Army`: no wrapper, no version field. Old exports must keep importing: legacy chapter factions, units with only `profiles`, `pointsTiers` or `stats`, and missing unit arrays, optional fields, `subFaction` and `modelGroups`. Do not make a new field required on import.
- **File names.** `toArmyFileName` strips `\ / : * ? " < > |` and control characters, collapses whitespace, trims leading and trailing dots and spaces, cuts to 100 code points (never half an emoji), drops one trailing `.json`, and falls back to `army.json` for empty or reserved Windows names (CON, PRN, AUX, NUL, COM1-9, LPT1-9, with or without an extension).
- **Download and copy.** `DownloadArmyButton` and `ExportArmyControl` both use `serializeArmy`, so file and clipboard text are identical. Failures show a visible message and never throw. Revoke the object URL after use.
- **Unit prices are never negative.** `sanitizeUnit` turns a negative or non-finite `basePoints` into 0 (the `>= 0` rule of `toFinitePoints`). Stored armies carry no prices since 6.19d: `basePoints` comes from the datasheet at load.

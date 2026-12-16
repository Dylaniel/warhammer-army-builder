---
paths:
  - "src/utils/storedArmies.ts"
  - "src/utils/unitNormalize.ts"
  - "src/utils/armyUnitIds.ts"
  - "src/utils/saveOutcome.ts"
  - "src/utils/browserStorage.ts"
  - "src/utils/storageUsage.ts"
  - "src/utils/subFactions.ts"
  - "src/components/OpenForgeApp.tsx"
  - "src/components/OpenForgeTab.tsx"
  - "src/components/ProfileTab.tsx"
  - "src/components/ThemeContext.tsx"
  - "src/components/DismissibleNotice.tsx"
  - "src/hooks/useArmyViewState.ts"
  - "src/hooks/armyViewDecision.ts"
  - "src/utils/armyId.ts"
  - "src/types/army.ts"
  - "src/types/storedArmy.ts"
  - "src/utils/storedArmyHydration.ts"
  - "src/utils/storedArmyShape.ts"
  - "src/utils/migrationNotice.ts"
  - "src/utils/latestRequest.ts"
---
# Saved armies: storage rules

Saved armies are the user's data. A load or save bug can destroy it. Since task 6.19d armies are stored as references (each unit's choices only) and rebuilt from faction data at load; see `tasks/designs/6.19-stored-army-references.md`. Import and export use the same reference shape since 6.19e (`army-import.md`). A stored unit's `quantity` must be a whole number of at least 1 (`isValidQuantity`), else it is dropped and counted lossy.

- **Keys.** Armies are `localStorage['armies-v2']` (`ARMIES_V2_KEY`): `{ schemaVersion: 2, armies: StoredArmy[] }`, compact JSON, references only (`instanceId`, `datasheetId`, `roster`, `name`, `composition`, `selectedOptions`, `quantity` when not 1, `isWarlord` when true). Never store a price or datasheet content. The legacy `localStorage['armies']` (`ARMIES_KEY`, full copies) is only read to migrate and is never written; it stays as a backup when a migration was lossy. The `theme` key belongs to `ThemeContext` alone. Backups use keys starting `armies-unreadable-backup` (`ARMIES_BACKUP_PREFIX`).
- **One gateway.** Read and write armies only through `storedArmies.ts` (`loadArmiesFromStorage`, async, takes a roster loader; `saveArmiesToStorage`; `deleteLegacyArmies`; `shouldReloadForStorageEvent`; `retainedLegacyCopySize`). Never call `localStorage` for armies in a component.
- **SSR guard and blocked storage.** Use storage only inside an effect, behind `typeof window !== 'undefined'`, and get it with `getBrowserStorage(window)` (`src/utils/browserStorage.ts`), never the bare `localStorage` global: a browser that blocks storage throws on reading the global. `null` means unavailable: `OpenForgeApp` shows `STORAGE_UNAVAILABLE_NOTICE`, sets `saveBlocked` and skips the `storage` listener; `ThemeContext` keeps the default theme (task 7.10).
- **Load before save.** The save effect in `OpenForgeApp` waits for `isLoaded`, which must stay state, not a ref (task 6.14: the initial `[]` overwrote stored data). The load is async: `isLoaded` is set only inside `applyLoaded`, after hydration, and a "Loading armies" placeholder shows until then. Under StrictMode the mount load is shared between the two effect runs (`firstLoad`), so migration and its notice happen once. An error during load returns `saveBlocked`, never an empty saveable list.
- **Migration** (task 6.19d). With no `armies-v2`, the legacy pipeline (`parseStoredArmies`, unchanged) runs, then `legacyArmyToStored`, hydration and `compareArmyChoices`. No loss: write v2, read it back, and only then `removeItem('armies')`, silently. Any `ChoiceLoss` (a datasheet gone, counts changed by current data, an option gone, a roster that failed to load): keep `armies` untouched, still write v2, and show a notice (`describeMigrationLosses`) with a "Delete old copy" button. A refused v2 write keeps `armies` and shows the save error; `finishRefusedMigration` removes `armies` after a later successful save only if the migration was lossless and `armies` is unchanged. A load that finds v2 appeared meanwhile starts over, so two tabs agree. The only `removeItem('armies')` calls are those two and `deleteLegacyArmies`.
- **The retained old copy** is a fact read from storage (`hasRetainedLegacyCopy`: both keys exist), not load state. `ProfileTab` offers "Delete old copy" whenever it is true, and "Clear All Armies" (enabled while it exists, even at zero armies) removes it too.
- **Newer data.** An `armies-v2` with `schemaVersion` above `ARMIES_SCHEMA_VERSION` is not parsed: `saveBlocked` with a "newer version" notice, nothing written. A new stored field bumps the version.
- **Missing datasheets** become stubs (`missingDatasheet`, 0 points, a badge; the detail screen shows a message). A stub saves back exactly the record it came from, so a transient roster failure damages nothing. Never drop a unit because its datasheet is missing.
- **Back up before any lossy change.** `loadArmiesFromStorage` copies the raw text (of either key) to a new backup key before the trimmed list can be saved, and shows `notice`. Lossy means dropped or defaulted data (`noteLoss` in `storedArmies.ts`). Never overwrite a backup; an identical one is reused (`findBackupKey`, `newBackupKey`).
- **Lossless repairs stay silent** (task 6.16): legacy chapter migration (`migrateLegacyArmy`), re-id'd duplicates (`ensureUniqueUnitIds`), raised counts and recalculated prices (`normalizeStoredUnit`), army ids (`assignArmyIds`, task 6.19b). Do not count these with `noteLoss`; no backup, no notice.
- **`saveBlocked`.** If the backup (or the read) fails, `loadArmiesFromStorage` returns `saveBlocked: true` and leaves storage untouched. The save effect must not write while it is set.
- **Keep unknown fields.** Extra army fields survive (`sanitizeArmy`, `sanitizeStoredArmy` and `toStoredArmy` start from the record). A stored unit is rebuilt from the in-memory `Unit` on every save, so its unknown fields are dropped and counted as lossy once per unit (`sanitizeStoredUnit`), which triggers the backup.
- **Skip identical writes.** `saveArmiesToStorage` compares the v2 text with storage first. This stops cross-tab event ping-pong.
- **Cross-tab.** The `storage` listener in `OpenForgeApp` ignores the event's value; when `shouldReloadForStorageEvent` says so (the v2 key, or `armies` only while no v2 exists) it reloads asynchronously, applies only the newest load (`createLatestRequest`), then bumps `replaceToken`. While a reload is pending (`createPendingTracker`) the save effect waits, so a local edit can't overwrite the other tab's save; an edit made in that window is replaced by the reloaded list. `useArmyViewState` tracks the open army view and Edit modal by army id (task 6.19b): `decideArmyView` keeps them open when their army's stored record (`toStoredArmy`) is unchanged, and closes them with a notice when it changed or is gone. A same-tab edit never closes them. The Edit modal seeds its form once on mount (keyed on `army.id`), so an unrelated reload keeps typed text.
- **Army ids** (task 6.19b). `Army.id` is required. New armies get `generateArmyId` (`crypto.randomUUID`, with a fallback) via `withNewArmyId`. On load, `assignArmyIds` keeps a valid id exactly and gives a missing, blank, non-string or duplicate one `legacy-<stored index>` (`-2`, `-3`… if taken); valid ids are reserved first, and dropped entries still use up their index, so every tab gets the same ids from the same text. View, edit and delete find armies by id, never by index.
- **Save errors reach the user.** `saveArmiesToStorage` returns a message instead of throwing (quota, blocked storage); `OpenForgeApp` shows it in a `DismissibleNotice`. Never swallow a failed save.
- **A refused save is undone** (task 6.20). The save effect calls `runSave` (`saveOutcome.ts`), which tracks the last list that was really saved. On failure it returns `reverted` with that list and a message saying the change was undone; the effect puts it back with `setArmies`. The re-run with the reverted list is `skipped`: no write at all, so it can't loop or overwrite another tab's newer save. A load (start or cross-tab) resets the tracker (`trackerAfterLoad`). The warning clears only on a later successful save or a dismiss.
- **Early warning.** After a successful save, `storageUsage.ts` estimates use as key plus value lengths over every key. At 80% of `ESTIMATED_STORAGE_LIMIT_CHARS` (5,000,000, a conservative estimate; browsers don't report the real limit) a dismissible notice asks the user to export or delete. Keep this logic pure and in utils.
- **Pure load.** `parseStoredArmies` and `parseStoredEnvelope` never throw and do no I/O. Keep it that way so it can be tested on hostile text.
- **Tests** use `src/utils/fakeStorage.ts` (records writes; `failSet`, and `quota` to throw like a full browser), never the real `localStorage`.
- **Shape changes.** A `Unit` field that is the unit's own choice is saved only if it is added to `StoredUnit`, `sanitizeStoredUnit`, `toStoredUnit` and `hydrateUnit`, with an `ARMIES_SCHEMA_VERSION` bump; otherwise it vanishes at save. Datasheet fields come from data and are never stored. A new `Army` field must survive `sanitizeArmy` and `sanitizeStoredArmy`. Check the import path too (`.claude/rules/army-import.md`).

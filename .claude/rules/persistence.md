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
---
# Saved armies: storage rules

Saved armies are the user's data. A load or save bug can destroy it. Task 6.19 will change how units are stored (references, still `localStorage`); see `tasks/designs/6.19-stored-army-references.md`. These rules describe the code today.

- **Keys.** Armies are `localStorage['armies']` (`ARMIES_KEY`). The `theme` key belongs to `ThemeContext` alone. Backups use keys starting `armies-unreadable-backup` (`ARMIES_BACKUP_PREFIX`).
- **One gateway.** Read and write armies only through `loadArmiesFromStorage` and `saveArmiesToStorage`. Never call `localStorage` for armies in a component.
- **SSR guard and blocked storage.** Use storage only inside an effect, behind `typeof window !== 'undefined'`, and get it with `getBrowserStorage(window)` (`src/utils/browserStorage.ts`), never the bare `localStorage` global: a browser that blocks storage throws on reading the global. `null` means unavailable: `OpenForgeApp` shows `STORAGE_UNAVAILABLE_NOTICE`, sets `saveBlocked` and skips the `storage` listener; `ThemeContext` keeps the default theme (task 7.10).
- **Load before save.** The save effect in `OpenForgeApp` waits for `isLoaded`, which must stay state, not a ref (task 6.14: the initial `[]` overwrote stored data). Set it in the load effect, right after `applyLoaded`.
- **Back up before any lossy change.** `loadArmiesFromStorage` copies the raw text to a new backup key before the trimmed list can be saved, and shows `notice`. Lossy means dropped or defaulted data (`noteLoss` in `storedArmies.ts`). Never overwrite a backup; an identical one is reused (`findBackupKey`, `newBackupKey`).
- **Lossless repairs stay silent** (task 6.16): legacy chapter migration (`migrateLegacyArmy`), re-id'd duplicates (`ensureUniqueUnitIds`), raised counts and recalculated prices (`normalizeStoredUnit`), army ids (`assignArmyIds`, task 6.19b). Do not count these with `noteLoss`; no backup, no notice.
- **`saveBlocked`.** If the backup (or the read) fails, `loadArmiesFromStorage` returns `saveBlocked: true` and leaves storage untouched. The save effect must not write while it is set.
- **Keep unknown fields.** `sanitizeArmy` starts from the stored record, so extra army fields survive. Units are kept whole. Do not rebuild armies from a fixed field list.
- **Skip identical writes.** `saveArmiesToStorage` compares the JSON with storage first. This stops cross-tab event ping-pong.
- **Cross-tab.** The `storage` listener in `OpenForgeApp` ignores the event's value and calls `loadArmiesFromStorage(localStorage)` again, then bumps `replaceToken`. `useArmyViewState` tracks the open army view and Edit modal by army id (task 6.19b): `decideArmyView` keeps them open when their army's stored record is unchanged, and closes them with a notice when it changed or is gone. A same-tab edit never closes them. The Edit modal seeds its form once on mount (keyed on `army.id`), so an unrelated reload keeps typed text.
- **Army ids** (task 6.19b). `Army.id` is required. New armies get `generateArmyId` (`crypto.randomUUID`, with a fallback) via `withNewArmyId`. On load, `assignArmyIds` keeps a valid id exactly and gives a missing, blank, non-string or duplicate one `legacy-<stored index>` (`-2`, `-3`… if taken); valid ids are reserved first, and dropped entries still use up their index, so every tab gets the same ids from the same text. View, edit and delete find armies by id, never by index.
- **Save errors reach the user.** `saveArmiesToStorage` returns a message instead of throwing (quota, blocked storage); `OpenForgeApp` shows it in a `DismissibleNotice`. Never swallow a failed save.
- **A refused save is undone** (task 6.20). The save effect calls `runSave` (`saveOutcome.ts`), which tracks the last list that was really saved. On failure it returns `reverted` with that list and a message saying the change was undone; the effect puts it back with `setArmies`. The re-run with the reverted list is `skipped`: no write at all, so it can't loop or overwrite another tab's newer save. A load (start or cross-tab) resets the tracker (`trackerAfterLoad`). The warning clears only on a later successful save or a dismiss.
- **Early warning.** After a successful save, `storageUsage.ts` estimates use as key plus value lengths over every key. At 80% of `ESTIMATED_STORAGE_LIMIT_CHARS` (5,000,000, a conservative estimate; browsers don't report the real limit) a dismissible notice asks the user to export or delete. Keep this logic pure and in utils.
- **Pure load.** `parseStoredArmies` never throws and does no I/O. Keep it that way so it can be tested on hostile text.
- **Tests** use `src/utils/fakeStorage.ts` (records writes; `failSet`, and `quota` to throw like a full browser), never the real `localStorage`.
- **Shape changes.** A new `Unit` or `Army` field must survive `sanitizeArmy`; check `normalizeStoredUnit` and the import path (`.claude/rules/army-import.md`) too.

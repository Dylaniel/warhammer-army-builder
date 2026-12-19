# src/components: UI rules and map

Components render only. Business logic (points, validation, unit lookups, import and storage) lives in `src/utils/` (see its README).

Tests: a UI-only change needs none. Logic doesn't belong in a component; move it to `src/utils/` and test it there, next to the code (`AGENTS.md` §6).

## Structure and state flow

`src/app/layout.tsx` wraps the page in `ThemeProvider` (`ThemeContext.tsx`). `src/app/page.tsx` renders `OpenForgeApp`.

```
OpenForgeApp          owns armies state, async load/save effects, active tab, the notices' state ("Loading armies" until loaded)
  Header, BottomNavigation (tabs: reference | openForge | profile)
  ReferenceTab        static rules text, no props
  ProfileTab          theme toggle, "Clear All Armies" (disabled with visible reason when `saveBlocked`; calls `onClearAll`, app removes old copy after empty list saves and passes `oldCopyError` back), a kept-old-copy line with "Delete old copy" (read from storage via `retainedLegacyCopySize`), all-armies export/import (`onImportArmies`, `saveError`)
    ExportAllArmiesControl  Download All JSON and Copy All JSON (`serializeAllArmies`, `toAllArmiesFileName`)
    ImportAllArmiesPanel    collapsible `openforge-armies` import; suppresses success and shows `saveError` if save reverts
    BackupsSection    the backups of unreadable saves, each with Download and Delete (via `listBackups`, `readBackup`, `deleteBackup`)
  ArmiesNotices       save, storage, load/migration and closed-view notices; rendered only above OpenForgeTab
  OpenForgeTab        army list; owns the New modal flag; closes its screens when read-only turns on (8.32)
    useArmyViewState  which army is viewed or edited (by army id)
    NewArmyModal      create form (rendered in the list screen)
      ImportArmyPanel import from JSON; refuses a full list; locks while importing
    EditArmyModal     opened from a list card
    ArmyDetailTab     one army (replaces the list while viewing)
      EditArmyModal   opened from ArmyHeaderCard
      UnitDetailTab   one unit (replaces the army screen)
      BattleModeTab   read-only rules by phase (replaces the army screen)
```

- Read-only list (task 8.31): `OpenForgeApp` passes `readOnly` to `OpenForgeTab`, `ProfileTab` and `ArmiesNotices` (plus `saveBlocked` to `ProfileTab`) and gives them a `setArmies` wrapped by `guardArmiesSetter`. Disable a new button that changes armies or stored data with `listPermissions(readOnly, saveBlocked)` and `READ_ONLY_REASON` / `clearAllDisabledReason` (`src/utils/readOnlyList.ts`).
- Army state lives only in `OpenForgeApp` (`armies`, `setArmies`). It is passed down as props. There is no army store or context.
- `OpenForgeTab` gets `armies`, `setArmies` and `replaceToken` (bumped when another browser tab replaced the stored list). It gives `ArmyDetailTab` an `onArmyUpdate(update)` that applies a functional updater to the viewed army.
- `ArmyDetailTab` gives `UnitDetailTab` an `onUpdate(update)`, resolved by unit id. The open unit is kept as an id and re-derived from the latest army each render, so it never goes stale.
- Always update with functional updaters (`(prev) => next`), so several quick clicks all apply.
- `useArmyViewState(armies, replaceToken, onNotice)` returns `viewingArmyId`, `editingArmyId` and their setters; the Edit modal opened from the army screen is `editingArmyId` too (`ArmyDetailTab` gets `isEditing`, `onEditStart`, `onEditEnd`), so view and modal close together and `onNotice` gets one message. The notice state is in `OpenForgeApp`. After another tab replaced the list it closes the detail view or edit modal, with a notice, only if that army's stored record changed or is gone (`decideArmyView`); a same-tab edit never closes them. `OpenForgeTab` looks the army up by id and keys the list by `army.id`.
- Screens are swapped by early returns, not routes: list, then army, then unit or Battle Mode. `Back` buttons clear the matching state.
- `useFactionUnits` (in `src/hooks/`) loads the faction roster for the unit picker in `ArmyDetailTab`, with identical datasheets collapsed to the first (task 8.20: the picker lists Space Wolves' Wolf Guard Headtakers once; the rows are keyed by `unit.id`, so each id is still unique).

## Component map

| Screen | Component | Renders | Rendered by |
|---|---|---|---|
| Shared | `SurfaceCard` | rounded-card surface container (`padding`: `none`/`sm`/`md`) | shared primitive |
| Shared | `AccordionCard` | collapsible `SurfaceCard` with inset header strip and `aria-expanded` toggle | shared primitive |
| Shared | `ActionButton` | semantic action button (`primary`/`create`/`secondary`/`warning`/`danger`, `of-disabled-*`) | shared primitive |
| Shared | `PointsBadge` | `tabular-nums` pill badge (gold non-zero, neutral zero, red `overLimit`) | shared primitive |
| Shared | `StepperButton` | 30×30 `rounded-control` counter button (`primary`/`create`/`secondary`, `of-disabled-*`) | shared primitive |
| Shell | `OpenForgeApp` | 390x844 phone frame, grid rows, active tab, save/load notices | `app/page.tsx` |
| Shell | `Header` | theme-aware surface title bar with brand mark, `OpenForge` heading, and `10th Ed` pill | `OpenForgeApp` |
| Shell | `BottomNavigation` | docked bottom pill tab bar (`Reference`, `Armies`, `Profile`) with outline icons and `of-nav-active-*` tokens | `OpenForgeApp` |
| Shell | `ThemeContext` | `ThemeProvider`, `useTheme` | `app/layout.tsx` |
| Shell | `DismissibleNotice` | `of-danger-*` dismissible `role="alert"` card, with an optional action button ("Delete old copy") | `ArmiesNotices` |
| Shell | `ArmiesNotices` | `of-warning-*` read-only `role="status"` notice and dismissible notices about saved armies; they stay until dismissed and show only with the Armies tab (state lives in `OpenForgeApp`) | `OpenForgeApp` |
| Reference | `ReferenceTab` | collapsible rules cheat sheet | `OpenForgeApp` |
| Profile | `BackupsSection` | lists the backups of unreadable saves (date, size), Download and Delete with a confirm (Delete off while the list is read-only); never pruned automatically | `ProfileTab` |
| Profile | `ExportAllArmiesControl` | Download All JSON and Copy All JSON with textarea fallback (stays enabled during `readOnly`/`saveBlocked`) | `ProfileTab` |
| Profile | `ImportAllArmiesPanel` | collapsible `openforge-armies` import panel: paste box, `ImportFileControl`, Import button; shows green status only when saved or `saveError` on revert | `ProfileTab` |
| Profile | `ProfileTab` | theme switch (while `readOnly`, Clear All, Delete old copy and Import All Armies are off; while `saveBlocked` without `readOnly`, Clear All is off; a visible line says why), all-armies export/import (`onImportArmies`, `saveError`), clear-all with confirm (also removes a retained old-format `armies` copy once saved; shows `oldCopyError` on failure) | `OpenForgeApp` |
| List | `OpenForgeTab` | Create button, `ArmyCard` (unexported helper), modals; with `readOnly` (8.31) every button that changes or opens an army is disabled with a reason | `OpenForgeApp` |
| Modals | `NewArmyModal` | create form, with the import panel (inline card, not an overlay) | `OpenForgeTab` |
| Modals | `ImportArmyPanel` | import-from-JSON panel: paste box, file picker, Import button | `NewArmyModal` |
| Modals | `EditArmyModal` | edit form in a fixed overlay | `OpenForgeTab`, `ArmyDetailTab` |
| Modals | `FactionSelects` | faction, sub-faction, detachment selects | `NewArmyModal`, `EditArmyModal` |
| Modals | `ArmySourceField` | optional plain-text army `source` input (`NewArmyModal`, `EditArmyModal`) | `NewArmyModal`, `EditArmyModal` |
| Modals | `ImportFileControl` | `.json` file picker for an import box (optional `id`, `label`) | `ImportArmyPanel`, `ImportAllArmiesPanel` |
| Army | `ArmyDetailTab` | the army screen, unit add/delete/duplicate/warlord handlers; refuses changes past the 4,000-point ceiling | `OpenForgeTab` |
| Army | `CeilingAlert` | sticky `role="alert"` shown when a change is refused by the ceiling | `ArmyDetailTab` |
| Army | `ArmyTopBar` | Back, Battle Mode, points badge | `ArmyDetailTab` |
| Army | `ArmyHeaderCard` | name, faction, detachment, optional `source`, Edit | `ArmyDetailTab` |
| Army | `ExportArmyControl` | Export JSON (clipboard, textarea fallback) | `ArmyHeaderCard` |
| Army | `DownloadArmyButton` | Download JSON button | `ExportArmyControl` |
| Army | `WarlordWarningBanner` | advisory for missing Warlord, missing Battleline, and datasheet copy limits | `ArmyDetailTab` |
| Army | `CategorySection` | one category: its units, the add button, the picker | `ArmyDetailTab` |
| Army | `ArmyUnitRow` | a unit in the army, with its ⋮ menu; a `missingDatasheet` stub shows a "datasheet unavailable; not counted in points" badge; a unit with warnings (`getUnitTypeWarnings`, the same list the unit screen shows) shows an amber "N things to check" badge, the sentences in its `title` | `CategorySection` |
| Army | `AvailableUnitRow` | a pickable unit with price and Add | `CategorySection` |
| Unit | `UnitDetailTab` | the unit screen; builds the type view, labels and warnings once per unit object (`useMemo`) and sends clicks through the `applyType*` wrappers; a stub shows a message instead | `ArmyDetailTab` |
| Unit | `UnitStatsCard` | name, one statline per model type (`getModelTypes`, labelled by `getTypeLabels`), weapons; a legacy unit shows its profiles | `UnitDetailTab` |
| Unit | `StatGrid` | six-stat grid (`of-create-border` outline) | `UnitStatsCard`, `AvailableUnitRow` |
| Unit | `UnitModelsSection` | the "Models and Wargear" accordion of a unit with `modelGroups` (task 8.04): the unit's type warnings, a `WargearTypeBlock` per model type, the total cost. Replaces the old Unit Composition counters and Wargear Options section | `UnitDetailTab` |
| Unit | `WargearTypeBlock` | one model type: header (name and model counter: `- n +` for a pool type, `n` for a fixed one, a checkbox for an optional single, nothing for a one-model type; a disabled header button has a `title` and hidden description from `getHeaderReasons`), "Default Wargear", then a `WargearItemRow` per item, or for a one-model type its fixed items and `WargearGroupBlock` choice groups. Header side effects shown by `WargearEffectNote`. A type no click can bring a model of (`isUnavailableType`) is drawn as its name, dimmed, with "Not available with the current choices." Draws a `TypeView` (`getUnitTypeView`) and nothing else | `UnitModelsSection` |
| Unit | `WargearItemRow` | one item: name, count, `-` / `+` (`canRemove` / `canAdd`), an effects note and a reason (`title` plus hidden text) on every disabled button except a "-" at 0; a hidden reason text is rendered only when some control's `aria-describedby` points at it (8.04 QA). `ITEM_PRESENTATION` there is the one place the owner's Q1 (fixed items) and Q2 (default items) decide how a class is drawn | `WargearTypeBlock` |
| Unit | `WargearEffectNote` | the muted "+ also adds 1 Flamer" / "- also removes 1 Power sword" line, from a view's effects lists | `WargearItemRow`, `WargearTypeBlock` |
| Unit | `WargearGroupBlock` | one choice group of a one-model type: radio/checkbox rows for a pick-one group, a counter per option otherwise, "Not available with the current choices". From `getWargearView`'s group view, with the type-judged `canAdd` / `canRemove` | `WargearTypeBlock` |
| Unit | `UnitCompositionSection` | the composition accordion of a **legacy** unit (no `modelGroups`): a counter per profile, or one quantity | `UnitDetailTab` |
| Unit | `UnitAbilitiesSection` | abilities accordion | `UnitDetailTab` |
| Battle | `BattleModeTab` | rules grouped by phase; also exports `useBattleModeRules` | `ArmyDetailTab` |

## UI rules

- **Default exports.** Use `export default function Name`. Small helpers used by one file stay unexported (`ArmyCard` in `OpenForgeTab`). Don't convert existing files. (`BattleModeTab` also has a named hook export.)
- **Size.** About 150 lines per file at most. Over it today (`wc -l`, 2026-12-19): `ArmyDetailTab.tsx` 335, `OpenForgeApp.tsx` 324 (6.19d async load, 8.32 old-copy settlement and `oldCopyError`, 9.02 `onImportArmies`/`saveError`), `OpenForgeTab.tsx` 253 (8.31/8.32 read-only flags and close-on-readonly, 9.01 `source`), `BattleModeTab.tsx` 206, `ProfileTab.tsx` 188 (8.32 `oldCopyError` and `saveBlocked` notice, 9.02 all-armies export/import and `saveError`), `WargearTypeBlock.tsx` 187 (8.04 type-view block), `UnitDetailTab.tsx` 157 (was 170; 6.9b put the wargear UI in new files; 8.04 moved the screen into `UnitModelsSection` and the type blocks), `ImportArmyPanel.tsx` 152. Don't grow them. Put new sub-components in new files. (Just under 150: `ImportAllArmiesPanel.tsx` 148, `BackupsSection.tsx` 143, `NewArmyModal.tsx` 142, `ExportAllArmiesControl.tsx` 115.)
- **Types.** Typed props, no `any`. Shared shapes come from `src/types/` (`army.ts`).
- **Styling.** Tailwind utilities only, using the semantic `of.*` color tokens, `rounded-card`/`rounded-control`, and `shadow-card`/`shadow-card-dark` in `tailwind.config.js`. No new CSS file; `src/styles/globals.css` is the only one (it holds `.no-scrollbar` and default body colour vars; dead `body.dark`/`body.light` rules were removed in 8.32).
- **Inline `style={{}}`.** Only for values Tailwind can't express. The only case is the grid rows and areas of the phone shell in `OpenForgeApp.tsx` (the legacy `boxShadow` on `ArmyHeaderCard` was removed in 9.14b). Don't add new inline styles.
- **Theme.** Use `dark:` variants (`darkMode: 'class'`). An inline script in `src/app/layout.tsx` reads the `theme` key and sets `dark` or `light` on `<html>` before the first paint (`<html>` has `suppressHydrationWarning` for that), so `dark:` variants are right from the first frame, in the shell and `Header` too. `ThemeProvider` is the only writer of the key and keeps the class in step when the user toggles. Call `useTheme()` only to read or toggle the theme, as `ProfileTab` does.
- **Phone shell.** The app is a fixed 390x844 frame (rows: 20px banner, 40px header, content, 64px nav). Content scrolls inside `<main>`. Design for 390px width.

```tsx
// DO: typed props, logic from utils
import { getSafeUnitPoints } from '../utils/unitUtils';
interface Props { unit: Unit; onSelect: () => void }
export default function ArmyUnitRow({ unit, onSelect }: Props) { /* ... {getSafeUnitPoints(unit)} pts */ }

// DON'T: any props, maths inline, a bare style object for a colour
export default function Row({ unit }: any) { return <div style={{ color: 'red' }}>{unit.base + 5}</div>; }
```

## Patterns to reuse

- **Inline errors:** `role="alert"` text under the form: `ImportArmyPanel` (`importError`), `NewArmyModal` (`formError`: points and the army limit), `EditArmyModal` (`error`), `DownloadArmyButton`. A change refused by the army points ceiling uses `CeilingAlert` (`ArmyDetailTab`, `ceilingError`); the check is `getCeilingGrowthError` in `armyLimits.ts`.
- **Dismissible notice:** `DismissibleNotice` with `message` and `onDismiss`. Used by `ArmiesNotices` for every notice about saved armies, including the view-state one (state in `OpenForgeApp`).
- **⋮ menu:** `ArmyUnitRow`. A button calls `e.stopPropagation()` so the row doesn't open. While open, a `fixed inset-0` overlay closes it, also with `stopPropagation()`. The open id lives in `ArmyDetailTab` (`openMenuId`), so only one menu is open.
- **Counters (the type screen, task 8.04):** every button draws a flag the view computed by running the click (`canIncrease`, `canDecrease`, an item's `canAdd`, `canRemove`), so a button and its click never disagree. `WargearTypeBlock` and `WargearItemRow` render a `TypeView` from `getUnitTypeView`; `UnitDetailTab` sends each click to `applyTypeCountChange`, `applyTypeItemChange` or `applyTypeWargearChange` from `prevUnit`. Warnings never block; they show in `UnitModelsSection` and as the amber badge on `ArmyUnitRow` (`getUnitTypeWarnings`, so the count matches).
- **Import file picker:** `ImportFileControl` checks size, reads the file and calls `onText`, which fills the paste box (`importText`) so the user can review it. It never imports by itself.
- **Import button:** `ImportArmyPanel` awaits `importArmy` (async: it loads the faction data). The button is disabled and reads "Importing…" while it runs; a result that arrives after the modal was closed is ignored, so Cancel creates nothing. `importArmy` never rejects (the try/catch is a last resort), and its `warning` is shown with `window.alert` before the army is created. `ImportAllArmiesPanel` uses the same async flow (`importAllArmies`, `getArmiesImportLimitError`) on Profile and derives its success status from `saveError === null` and `armyCount`, showing `saveError` if the save reverts.
- **Download button:** `DownloadArmyButton` (Blob and temporary link). Shows a self-clearing `role="alert"` error on failure. `ExportArmyControl` is the clipboard path.
- **Warlord banner:** `WarlordWarningBanner` takes `warnings: ArmyCompositionWarning[]` from `getArmyCompositionWarnings(army)` and renders nothing when empty (inline on 1 warning, bulleted list on 2+). Advisory (`role="status"`), never blocks.
- **Collapsible sections:** `UnitCompositionSection` (legacy units), `UnitModelsSection` and `UnitAbilitiesSection` all use `AccordionCard` (light/dark aware).

## Before you change the unit screen (task 8.04)

- **One view per render.** `UnitDetailTab` builds `getUnitTypeView(unit)`, `getTypeLabels(unit)`, `getHeaderReasons` and `getUnitTypeWarnings(unit)` once (`useMemo` on the unit) and passes slices down. One view can take ~7 ms (Command Squad [Legends], measured in Node) and about 11 ms on a heavily edited one, so a block or row must never build its own.
- **Clicks derive from `prevUnit`** inside `onUpdate((prevUnit) => ...)`, never from this render's `unit`, so fast clicks are not dropped. The wrappers return the same object when nothing changes, and set `totalPoints` themselves: an item click keeps the price, a header click reprices.
- **Item class to presentation** is `ITEM_PRESENTATION` in `WargearItemRow.tsx` (owner questions Q1 and Q2 in `tasks/tasks.md`). Change the answer there, not in the block.
- **Two types with one name** are told apart by `getTypeLabels` (" (2)"); use its label, never `view.name`, in anything the user reads.
- **One-model types** (`groups` in the view) draw their fixed items, then `WargearGroupBlock`s. Header effects of an optional single are shown by item name, including items that sit in a choice group.
- **The accessible names** of the buttons name the item and the type ("Add Pyrecannon to Sternguard Veteran"); QA and tests find buttons by them.
- The legacy path (a unit without `modelGroups`) still uses `UnitCompositionSection`'s profile and quantity counters, and a `missingDatasheet` stand-in shows only its message.

## Coupling notes

- Anything that writes armies goes through `OpenForgeApp`'s `setArmies` and the storage rules: `.claude/rules/persistence.md`. Components never touch `localStorage` for armies.
- Counters, composition and points follow `.claude/rules/points-and-unit-size.md`. Use the `unitUtils` helpers, never add your own sums.
- Import and export UI follows `.claude/rules/army-import.md`. Parsing and validation stay in `armyIO` and `armyImport`.

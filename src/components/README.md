# src/components: UI rules and map

Components render only. Business logic (points, validation, unit lookups, import, storage) lives in `src/utils/`, with its tests; a UI-only change needs none (`AGENTS.md` §6). What one component does is in its props and comments. This file covers how they fit together.

## Map

`src/app/layout.tsx` wraps the page in `ThemeProvider` (`ThemeContext.tsx`); `src/app/page.tsx` renders `OpenForgeApp`.

```
OpenForgeApp              armies state, async load/save effects, active tab, both edition choices, all notice state
  Header, BottomNavigation   tabs: reference | openForge | profile
  PhoneShell                 the 390x844 frame around the three parts
  ConfirmDialog              every delete question (ArmyCard, UnitMenu, ProfileTab, BackupsSection)
  ReferenceTab               the chosen edition's guide (`src/data/editions/`), under its own EditionToggle
    ReferenceSectionCard     one card: ReferenceEntries, or ReferenceSearchList (search box) with
                             ReferenceStratagems / ReferenceAbilities
  ProfileTab                 theme, Clear All
    ExportAllArmiesControl, ImportAllArmiesPanel, BackupsSection
  ArmiesNotices              every notice about saved armies (DismissibleNotice); only above OpenForgeTab
  OpenForgeTab               the chosen edition's army list, New modal flag
    EditionToggle, ArmyCard  the toggle; one army in the list, with its edition bookmark
    NewArmyModal             create form, inline in the list; contains ImportArmyPanel
    EditArmyModal            overlay; opened from a list card or from ArmyHeaderCard
    ArmyDetailTab            one army; unit add, delete, duplicate, warlord; the 4,000-point ceiling
      ArmyTopBar, ArmyHeaderCard (ExportArmyControl, DownloadArmyButton), WarlordWarningBanner, CeilingAlert
      CategorySection        ArmyUnitRow (in the army; UnitMenu is its ⋮ menu), AvailableUnitRow (the picker)
      UnitDetailTab          one unit; draws `resolveUnit(unit)`, its clicks change the stored unit
        UnitStatsCard        StatGrid per model type (`changed` highlights [Crucible] changes), WeaponRows (both also used by AvailableUnitRow); StatCell is one labelled value of a statline or a weapon
        UnitModelsSection    "Models and Wargear": a WargearTypeBlock per model type
          WargearTypeBlock   WargearItemRow per item; a one-model type adds a WargearGroupBlock per choice group; WargearEffectNote
        CrucibleChoiceSections   [Crucible] unit screen: warnings, one closed AccordionCard per choice group (WargearGroupBlock + pick details / step footer), Total unit cost card
        CrucibleNoticeBanner     persistent `role="status"` / `aria-live="polite"` sticky notice for removed [Crucible] picks
        UnitCompositionSection   units with no modelGroups
        UnitAbilitiesSection
      BattleModeTab          read-only rules by phase (`utils/battleModeRules.ts`): BattleModePhaseSelector,
                             BattleModeRuleCard, BattleModeStratagems (the Reference tab's
                             ReferenceStratagems), BattleModeNoPhaseRules
```

- **Shared primitives, use these first:** `SurfaceCard`, `AccordionCard` (collapsible), `ActionButton` (`primary` / `create` / `secondary` / `warning` / `danger`), `ConfirmDialog` (delete questions), `StepperButton` (counters), `PointsBadge`.
- **Shared form parts:** `FactionSelects` and `FormSelect` (its select, drawn like a text field), `ArmyNoteField` (both army modals; the user sees "Note"), `ImportFileControl` (both import panels). `src/components/formStyles.ts` holds the shared label and field classes.

## State flow

- Army state lives only in `OpenForgeApp` and is passed down as props. No store or context.
- **Always update with functional updaters** (`(prev) => next`), so several quick clicks all apply. `ArmyDetailTab` gets `onArmyUpdate(update)`; `UnitDetailTab` gets `onUpdate(update)`, resolved by unit id. The open army and unit are kept as ids and re-derived each render, so they never go stale.
- **Edition** (task 11.03): `OpenForgeApp` holds the toggle's choice (`EditionViewState`, never stored), so it survives a tab visit. The Reference tab has its own choice in the same state (`referenceEdition`, task 11.11). The `Header` pill follows the Armies choice on that tab, the Reference choice on Reference, and is absent on Profile (`headerPillLabel`). `OpenForgeTab` lists, opens, edits and creates only that edition's armies (`src/utils/editionView.ts`), and a switch closes the New Army card and Edit modal. An army's edition is never editable. Limits (`MAX_ARMIES`), Profile and Import All cover both editions.
- Screens are swapped by early returns, not routes: list, then army, then unit or Battle Mode.
- `useArmyViewState` holds which army is viewed or edited. The Edit modal opened from the army screen uses it too, so view and modal close together with one notice. They close only when another browser tab changed or removed that army's stored record, never on a same-tab edit.
- **Read-only list** (task 8.31): `setArmies` reaches the tabs wrapped by `guardArmiesSetter`. A new button that changes armies or stored data must check `listPermissions(readOnly, saveBlocked)` (`src/utils/readOnlyList.ts`) and say why it is disabled in visible text: a `title` is invisible on touch screens.

## UI rules

- **Default exports:** `export default function Name`. Helpers used by one file stay unexported.
- **Size:** about 150 lines per file. Lint fails above 160; the four files already over it are capped near their current length in `.eslintrc.json`. Put new sub-components in new files, and never raise a cap.
- **Types:** typed props, no `any`; shared shapes come from `src/types/`.
- **Styling:** Tailwind utilities only, with the semantic `of.*` color tokens, `rounded-card` / `rounded-control` and `shadow-card` / `shadow-card-dark` from `tailwind.config.js`. No new CSS file, and no new inline `style={{}}`: the phone shell's grid in `PhoneShell.tsx` is the only case.
- **Theme:** use `dark:` variants. An inline script in `src/app/layout.tsx` sets the class on `<html>` before first paint. `ThemeProvider` is the only writer of the `theme` key; call `useTheme()` only to read or toggle it.
- **Phone shell:** a fixed 390x844 frame; content scrolls inside `<main>`. Design for 390px width.
- **Pop-ups** (owner decision 2026-12-23) follow best practice without being asked, and `ConfirmDialog` is the model:
  - In the centre of the screen, always in the same spot, over a dimmed background.
  - Heading, text and buttons centred. Never push them to the left or the right: it looks odd, people notice, and it is harder to use for left-handed people. Only a long text to read may start at the left.
  - A form with labelled fields (Create Army, Edit Army) is different: its title is centred, labels and fields start at the left, and its buttons may stay at the right (owner, 2026-12-23).
  - The size and order of the buttons are a choice for each pop-up, not a rule (owner, 2026-12-23).
  - The heading names the thing it is about.
  - A native `<dialog>` (keyboard focus, Escape, nothing behind it can be tapped). It fits a 320 px screen and both themes, and a long name never hides the buttons.
- **Forms:** form components usable in more than one place (`FactionSelects`, `ArmyNoteField`, modals) must generate input IDs with React's useId hook (never hardcoded global `id="..."`), and opening a modal closes inline creation forms.

## Patterns to reuse

- **Inline errors:** `role="alert"` text under the form. A change refused by the points ceiling or the [Crucible] / `armyMax` limits uses `CeilingAlert`, with `getCeilingGrowthError` / `getArmyChangeError` (`armyLimits.ts`).
- **Advisories** never block: `WarlordWarningBanner` (`role="status"`), the unit screen's warnings, and the amber badge on `ArmyUnitRow`, which lists the same `getUnitTypeWarnings`.
- **⋮ menu** (`ArmyUnitRow`, content in `UnitMenu`): the button, the closing overlay and the menu box all call `e.stopPropagation()`, or the row opens. The open id lives in `ArmyDetailTab`, so only one menu is open. `UnitMenu` is mounted only while open, so its delete question resets on close; the question takes the menu's place, and Cancel closes the menu.
- **Delete asks first** (owner decision 2026-12-23): an army always (`ArmyCard`), a unit only when `isUnitChanged` (`utils/unitChanges.ts`), Clear All and a backup's Delete always. Every delete question uses `ConfirmDialog`, always in the centre of the screen (heading, line and buttons centred; "DELETE" stacked above a slightly larger "CANCEL"; the owner made "DELETE" smaller and kept it off the bottom on purpose, so it is harder to press by accident); mount it only while asking. It guards against a double tap itself (clicks in its first 500 ms are ignored), so no caller has to.
- **Import:** `ImportFileControl` only fills the paste box, so the user can review it; it never imports. The panels await `importArmy` / `importAllArmies`, lock while running, and ignore a result that arrives after closing. The all-armies panel shows success only once the save held (`saveError === null`).

## Before you change the unit screen (task 8.04)

- **Drawn and stored unit.** Stats, weapons and abilities are drawn from `resolveUnit` (`utils/resolveUnit.ts`: a [Crucible] character's follow its picks), here, in the picker row and in Battle Mode. Never hand its result to a handler.
- **One view per render.** `UnitDetailTab` builds `getUnitTypeView`, `getTypeLabels`, `getHeaderReasons` and `getUnitTypeWarnings` once (`useMemo` on the unit) and passes slices down. A view can take about 11 ms, so a block or row must never build its own.
- **Clicks derive from `prevUnit`** inside `onUpdate((prevUnit) => ...)`, through `applyTypeCountChange`, `applyTypeItemChange` or `applyTypeWargearChange`. They set `totalPoints` themselves: a header click changes the tier, and any click can add or take a paid item.
- **Paid items:** `WargearItemRow` and `WargearGroupBlock` show the view's `points` with `WargearPriceChip`, on items that can't be changed too. What a one-model type lists: `.claude/rules/points-and-unit-size.md`.
- **Characteristics:** show a statline or weapon value only through `formatCharacteristic` (`src/utils/characteristics.ts`): 11th data holds `null` for unknown, text, and rolls without their "+". A weapon's skill goes through `formatHitRoll`. A weapon with no `type` is 11th data.
- **A button draws a flag the view computed by running the click** (`canIncrease`, `canDecrease`, `canAdd`, `canRemove`), so the two never disagree.
- **How an item class is drawn** is `ITEM_PRESENTATION` in `WargearItemRow.tsx` (owner questions Q1 and Q2 in `tasks/parking-lot.md`). Change the answer there only.
- **Names:** use the `getTypeLabels` label, never `view.name`, in anything the user reads: two types can share a name. Accessible names carry the item and the type ("Add Pyrecannon to Sternguard Veteran"); QA finds buttons by them.
- **Reasons:** every disabled button has one (`title` plus hidden text), except a "-" at 0. Render hidden text only when a control's `aria-describedby` points at it.
- A unit with no `modelGroups` uses `UnitCompositionSection`, and a `missingDatasheet` stub shows only its message.

## Rules that load with some files

Storage: `.claude/rules/persistence.md` (components never touch `localStorage` for armies). Counters and points: `points-and-unit-size.md` (never add your own sums). Import and export: `army-import.md`.

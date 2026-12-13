# OpenForge — Agent Rules & Standards

These rules govern all AI-assisted work in this repository. They are **living standards**: update them when a better pattern emerges from the codebase, not on a schedule.

---

## 0. Who reads what

- **Sub-agents** (started by the orchestrator with a task brief, usually as an `openforge-*` agent type): this file, your brief, and `.agents/RUNBOOK.md` if you run the app. The sub-agent rules below apply to you.
- **The orchestrator** (the main session the owner talks to): this file plus `.agents/ORCHESTRATOR.md`.

### Sub-agent rules

- Work only on the branch named in your brief. Commit atomically there (§5); never merge, and never push to `main`.
- Stay inside the scope your brief declares. If the task needs files outside it, stop and report rather than expanding.
- Don't edit `tasks/`, `.agents/`, `CLAUDE.md` or `.claude/` unless your brief says to, and don't spawn other agents.
- If you believe the task needs a heavier model (Opus), stop and say why; the orchestrator decides (ORCHESTRATOR.md §1a).
- Report honestly: what you changed, the evidence, check results verbatim, and what you could not verify. Never claim a result you didn't observe.

---

## 1. Code Style & Structure

### TypeScript & React

- **Prefer explicit types over inference** for all function signatures, props, and data-shape boundaries. `any` is banned; use `unknown` and narrow it.
- **Export types from `src/types/`** — never inline complex type definitions inside component files. The canonical source of truth for domain shapes is `army.ts`.
- **Component files are for rendering only.** Business logic (point calculations, validation, unit lookups) belongs in `src/utils/`. Do not duplicate logic already present in `unitUtils.ts`.
- **Components use default exports** (`export default function ArmyDetailTab`), matching the existing codebase. Small helper components used only inside one file stay unexported. Don't convert existing files.
- Keep components **focused and flat**. If a component exceeds ~150 lines it almost certainly needs to be split. Still over it after the 7.4 split: `ArmyDetailTab.tsx` and `NewArmyModal.tsx` (about 280 lines each), `BattleModeTab.tsx` (207), `OpenForgeTab.tsx` (196), `EditArmyModal.tsx` (168) and `UnitDetailTab.tsx` (157). Don't make them bigger: put new sub-components in their own files.

```typescript
// ✅ DO: typed props, logic delegated to utils
import { calculateUnitPoints } from '../utils/unitUtils';

interface UnitCardProps {
  unit: Unit;
  selectedOptions: string[];
}

export default function UnitCard({ unit, selectedOptions }: UnitCardProps) {
  const points = calculateUnitPoints(unit, selectedOptions);
  // ...
}

// ❌ DON'T: inline business logic inside components, untyped props
export default function UnitCard({ unit, opts }: any) {
  const points = unit.basePoints + opts.reduce((t: number, id: any) => ...);
}
```

### Styling

- **Tailwind utility classes only** — no inline `style={{}}` objects except for truly dynamic values that Tailwind cannot express (e.g. pixel-precise `gridTemplateRows`). See `OpenForgeApp.tsx` for the current approved exception pattern.
- Do not introduce a new CSS file unless absolutely necessary. The project uses Tailwind; keep it that way.
- **Theme with Tailwind `dark:` variants.** `ThemeContext` puts a `dark` or `light` class on the page root and Tailwind is configured with `darkMode: 'class'`, so write `bg-gray-100 dark:bg-gray-800`. Use the `useTheme()` hook only to read or toggle the theme, or where a value can't be a Tailwind class (e.g. the inline grid styles in `OpenForgeApp.tsx`).

---

## 2. Data Layer — `src/data/` and `src/types/`

### Where unit data lives

Read `src/data/README.md` before any data work. In short: **`src/data/factions-v3/` is the live unit data.** `factions/` and `factions-v2/` are history: don't edit them or use them as a reference for current shapes. `src/data/units.json` holds only the deliberate `Max Point Tester` fixture.

### Unit shape

The source of truth is `src/types/army.ts`, with `.agents/TABLETOP_RULES.md` for the game rules behind it. A unit is a container of **model groups**:

| Field | Type | Notes |
|---|---|---|
| `id` | `string` | kebab-case, unique within its faction file, e.g. `"intercessor-squad"` |
| `name`, `faction` | `string` | `faction` must match the string on the `Army` |
| `role` | `UnitRole` | One of the enum values in `army.ts` (`"HQ"`, `"TROOPS"`, …) |
| `modelGroups` | `Record<string, ModelGroup>` | Each group has its own stats and `minQuantity` / `maxQuantity` |
| `pointTiers` | `UnitPointTier[]` | Priced configurations: a `composition` (group id → count) plus `points` |
| `weapons`, `abilities`, `options` | arrays | Empty `[]` is valid; never omit the key. Rules text verbatim from the source |
| `composition` | `Record<string, number>` | Only on units inside a saved army, keyed by model-group id |

`stats`, `profiles` and `pointsTiers` are deprecated legacy fields, and `basePoints` is only a fallback for units without `pointTiers`; don't build new features on them. Points are tier-based by total model count, never per model.

### Type Evolution

- When a new field is needed across **3 or more units**, promote it to the `Unit` interface in `army.ts` (use `?:` if backward-compatible, required if non-nullable for all units).
- Never widen an existing field type (e.g. `number` → `any`). Introduce a proper union instead, following the existing pattern: `number | string` for dice-notation fields like `attacks` and `damage`.

---

## 3. State Management

- Army state lives at the top of `OpenForgeApp.tsx` and is passed down as props. **Do not introduce a global store** (Redux, Zustand, Context for army state) without explicit discussion — the current prop-drilling depth is intentional and sufficient at this scale.
- **`localStorage` is the persistence layer.** The load/save `useEffect` pair in `OpenForgeApp.tsx` is the canonical pattern. Any new persistent state must follow it.
- Always wrap `localStorage` access in a `typeof window !== 'undefined'` guard. Next.js may render on the server.

```typescript
// ✅ DO: SSR-safe localStorage access inside a useEffect
useEffect(() => {
  if (typeof window !== 'undefined') {
    const raw = localStorage.getItem('armies');
    if (raw) setArmies(JSON.parse(raw));
  }
}, []);

// ❌ DON'T: bare localStorage at module or render scope
const data = localStorage.getItem('armies'); // ReferenceError on server
```

---

## 4. When to Add or Update Rules

A new rule section is warranted when a pattern appears in **3 or more files**, or when the same code-review feedback surfaces twice. When writing rules:

- Always pull a **real example from this codebase**, not a hypothetical.
- State the **why**, not just the what.
- Collapse duplicate guidance — if two bullets say the same thing, merge them.
- Update an existing section before creating a new one.

---

## 5. Git Discipline

Every commit made by an AI agent in this repository must follow this format:

```
<imperative summary line, ≤72 chars>

<optional body — what changed and why, wrapped at 72 chars>

[Model: <model name>]
```

### Rules

- **Commit atomically.** One logical change per commit. Do not bundle unrelated edits.
- **Always stage specific files** (`git add <file> <file>`). Never `git add .` or `git add -A` without first running `git status` to verify exactly what is staged.
- The `[Model: ...]` line is the **final line** of every commit message. It records which model authored the commit for traceability — it is not an assertion of correctness. Name the model that actually did the work at the time, e.g. `[Model: Claude Sonnet 5]` (see model currency in `ORCHESTRATOR.md`, routing policy §0).
- Code changes are reviewed before they merge: see `ORCHESTRATOR.md` §7 (Code Review Gate).

```bash
# ✅ DO: targeted staging, atomic commit, model tag
git status
git add src/utils/armyIO.ts src/components/NewArmyModal.tsx
git commit -m "feat: add Import Army from JSON flow to army creation

Parses and validates pasted army JSON in src/utils/armyIO.ts and
adds the import textarea to NewArmyModal.

[Model: Claude Sonnet 5]"

# ❌ DON'T: bulk-stage, vague message, no model tag
git add .
git commit -m "stuff"
```

### What needs a pull request

| Change | Route |
|---|---|
| Docs only (`.md` files: `AGENTS.md`, `tasks.md`, the archive, READMEs) | Commit directly to `main`; no PR |
| Anything touching code, data, scripts, dependencies or config (`src/`, `src/data/`, `scripts/`, `package.json` and lockfile, `tsconfig.json`, `.gitattributes`, lint or build config), including moving, renaming or deleting such files: a move can change what the build compiles | A sub-agent implements it on a task branch, and it merges through the review gate in `ORCHESTRATOR.md` §7 |

- **The orchestrator plans and coordinates; it does not implement.** It never authors code changes or opens pull requests as part of its own work.
- **Case-by-case exception:** the owner may tell the orchestrator in chat to make a specific small change itself instead of spawning a sub-agent. That permission covers only the change named, does not carry over to later changes, and the change still follows the routing in the table above.
- **Until PR enforcement is set up** (tasks 7.1 and 7.2: CI and branch protection), code changes still go through a task branch and the review gate (`ORCHESTRATOR.md` §7), and the orchestrator merges locally once the gate passes.

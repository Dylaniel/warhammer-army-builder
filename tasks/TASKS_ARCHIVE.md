# OpenForge — Task Archive

> Completed, verified tasks moved out of [`tasks.md`](tasks.md) to keep the live list short. Entries are kept verbatim as history: file names, line numbers and status notes inside them describe the codebase **at the time**, not today.
> Open work, owner decisions and the definition of "verified" live in `tasks.md`.

## Archive index

| Task | Merged | QA record |
|---|---|---|
| Phases 0–5 | before 2026-08 | Completed before the QA protocol existed; no QA record. |
| 6.1 Entity-centric detachment schema | `c9b69e3` (marked complete) | Pre-protocol; no QA record. |
| 6.2 Rebrand to OpenForge | `cbf083f` | Orchestrator build and runtime check; no adversarial QA. |
| 6.3 Vercel readiness | `903c1dc` | Orchestrator build check; no adversarial QA. |
| 6.4 Unit composition schema & UI | `e989fce` | Pass 2 adversarial QA confirmed the Pass 1 fixes; its two non-critical findings became 6.4a/6.4b. |
| 6.5 Warlord warning | `7e0277f` | Orchestrator diff and build review plus sub-agent runtime check; adversarial QA waived (small UI change). |
| 6.4a Lost updates on army-list actions | with 6.7, 2026-12-13 | Fixed on the 6.7 branch; verified by 6.7 QA (D5 and New-1). |
| 6.4b + 6.15 part 1 Composition and points sanitising | `90cd19a` | Review APPROVE; CI green on `3d2c375`; runtime QA passed: valid data identical to `main` in 16 of 16 snapshots; hostile import and corrupted storage cases handled. |
| 6.6 BSData pipeline & hydration | `e247d27` | Loop 1 adversarial QA passed (two fresh testers); follow-ups became 6.13–6.15. |
| 6.7 Army import/export via JSON | merged 2026-12-13 | Review REQUEST_CHANGES, fixed, re-review APPROVE; QA Pass 1 failed (6 defects), Loop 1 re-verify passed D1–D6 but found New-1, Loop 2 passed; CI green on the merged tip. |
| 6.8 Per-model wargear in the parser | `468be98` | Review REQUEST_CHANGES, fixed, re-review APPROVE; QA Pass 1 failed on data (fixed gear shown as mutually exclusive in ~370 groups); loop 1 fix re-verified PASS; CI green on `fe9edf5`. |
| 6.9a Per-model wargear data the UI needs | `682ce1b` | Review REQUEST_CHANGES (Space Wolves container groups unsatisfiable, `max: 0` undocumented), fixed, re-review APPROVE (integrity counts 0, 315 container groups checked); QA Pass 1 failed (D1–D6), loop 1 fixed, re-verify PASS with five minor findings (routed to 6.9b); CI green on `b2e09cf`. |
| 6.9b Per-Model Wargear — UI | `d276293` | Review APPROVE (Sonnet; random clicks over all 1653 units never broke a unit minimum or ceiling, fresh prices equal `main`'s, store-and-hydrate round trip 0 failures); QA Pass 1 (Sonnet) FAIL on two pre-existing minors (routed: 6.23, Parking Lot), and the orchestrator's screenshot pass found radio groups sharing a `name` across model groups (a stored Heavy Bolter shown unchecked); loop 1 fix (Haiku: `useId` radio names, unique warning keys, README line) re-verified PASS (Haiku; also the 4,000-point ceiling alert and the Add flow); CI green on `771b801`; tsc, lint, 703 tests and build pass on the merge. |
| 6.9c Wargear limits from BSData modifiers | `4a6b72f` | Read-only survey first (467 limit modifiers classified; `tasks/designs/6.9c-wargear-limit-modifiers.md`). Review REQUEST_CHANGES (run-report labels called real per-5-models caps "free text"), fixed, re-review APPROVE (Haiku); QA Pass 1 FAIL (Crusader Squad nested wrapper counted one model group; a missed Cthonian Beserks cap; evaluator hardening), loop 1 re-verified PASS (Haiku; scan of every BSData file found no other nested case); repro 35/35, 7 known validate errors, 134 units changed only in `modelGroups`, round trip 1653/0; CI green on `c93daff`. |
| 6.10 Abilities below composition | `c210349` | Orchestrator source-order and build check plus sub-agent runtime check; adversarial QA waived. |
| 6.11a Space Marine chapters as sub-factions | `837e638` | Review REQUEST_CHANGES (test fixture in chapter pickers), fixed, re-review APPROVE; CI green on `c8b2b1c`; runtime QA passed: picker counts for plain Space Marines, five chapters, Orks and T'au, legacy migration on load and import, Edit flow. |
| 6.11b Sub-factions: the remaining chapters and Emperor's Children | `aca04d3` | Review APPROVE (Sonnet; detachment names checked against `raw-data`, no missed `hidden` modifiers); data QA by the orchestrator (diff-units added 56, changed 0; repro-check 35/35 identical, 7 known validate errors; import round trip 1,653 units, 0 failures); browser QA Pass 1 PASS (Sonnet: pickers, detachments, Emperor's Children loads, legacy chapter armies, export/import); CI green on `9260601`. |
| 6.11c Duplicate datasheets (investigation) | no merge: read-only; findings `65a5df6` | Plan agent (Sonnet) census of all 34 rosters and the 11 composed chapter rosters, confirmed by the orchestrator's own census: one identical pair in the whole app (Space Wolves "Wolf Guard Headtakers"; `-2` is BSData's hidden "Crusade variant"), no other repeated names. Options a–d with a recommendation in `tasks/designs/6.11c-duplicate-datasheets.md`; the owner chooses (Waiting on the owner). |
| 6.12 Chapter rosters include base Space Marines | `55dfcc2` | Review APPROVE; CI green on `c96225b`; runtime QA passed (every picker category for 5 chapters plus 3 unchanged factions matched the composed data, Black Templars same-id replacements, army round trip, rapid switching). |
| 6.13 T'au Empire never loads | `da64395` | Review APPROVE (Haiku); QA waived (review-only gate); orchestrator runtime check: a T'au army's Battleline picker lists Breacher Team and Strike Team. |
| 6.14 Saved armies wiped on app start | `bc37a0f` | Review APPROVE; CI green on `afa30d3`; runtime QA passed: the premature `"[]"` write seen on `main` is gone, 10 reloads byte-identical, every later change persists. |
| 6.15 Minimum unit size and small fixes | `c7f03c3` | Review APPROVE (newly added units identical to `main` for all 1597 units; 95,820 random clicks never diverged above the minimum; export/import keeps every tier); runtime QA passed; CI green on `ce934ca`. |
| 6.16 Safe army storage and edit-modal follow-ups | `91794b2` | Review REQUEST_CHANGES (backup overwrite, `newValue` race, index-based detail view), fixed, re-review APPROVE; QA Pass 1 passed the brief but found readable lists trimmed without a backup; loop 1 fix re-verified PASS; CI green on `9d0cc2c`. |
| 6.17 Army import/export via files | `bba8c67` | Review REQUEST_CHANGES (a 64 MB string built for the oversize message), fixed, re-review APPROVE; QA Pass 1 passed the logic but the new button pushed Edit off the header on phones; loop 1 fix re-verified PASS at 320 to 1280 px; CI green on `f17a0c2`. |
| 6.18 Army list polish | `8e7c316` | Review APPROVE (Sonnet, no revision; lows were doc wording, fixed in the doc sync); QA Pass 1 PASS (Sonnet: notices across tab switches with quota stubs, backups list/download/delete incl. a real corrupted save, full-list import at 9 and 10 armies, cross-tab close of view plus Edit modal, points fields, blank ids, legacy non-array options); two minor QA findings routed to 6.22; CI green on `f6f0692`. |
| 6.19 Saved armies store references, not full copies | `dfcd6a4` (last part; a `800bbb6`, b `23130c8`, c `5935385`, d `f2cf99b`) | Six parts, each its own gate: review APPROVE on every part (6.19c round trip over 2,386 real units; 6.19d fuzzed 1,400 loads and 200 concurrent migrations with no unsafe removal of the old key; 6.19e about 100 hostile files and all 3,395 units round trip); 6.19d and 6.19e review lows fixed before QA; QA: 6.19b one minor defect fixed in loop 1, 6.19d and 6.19e Pass 1 PASS; CI green on every tip (last `65bba98`). |
| 6.20 Storage full: undo and warn | `7bc35b1` | Review APPROVE (Sonnet; 4 low findings); QA Pass 1 PASS (Sonnet, browser, real quota errors: add, rename, create and delete each reverted byte-equal with one write attempt, no loops, cross-tab safe, early warning exact at 4,000,000, `saveBlocked` writes nothing); CI green on `8940799`. |
| 6.21 4,000-point ceiling on any army | `21db6b6` | Review APPROVE (Sonnet; 200,000 random rule checks, pricing equal over all 1,597 units; orchestrator spot-checked the updater guards and the import order); QA Pass 1 PASS (Sonnet, browser: boundaries by every route, an army already over, rapid clicks, hostile imports, forms); CI green on `e86b3eb`. |
| 7.1 CI workflow | merged 2026-12-13 | Review APPROVE (Haiku); first GitHub Actions run passed every step on Linux (run 49104553943). |
| 7.3 Gemini example out of the build | merged 2026-12-13 | Low-tier rename: CI passed on the branch; orchestrator tsc and lint check. |
| 7.4 Split oversized components | merged 2026-12-13 | Review APPROVE; CI green on `7ef75ac`; runtime QA passed: `innerText` and normalised `innerHTML` identical to `main` in 102 of 102 views, plus warlord, counters, export fallback and Battle Mode re-checked. |
| 7.5 Verify role wiring | docs only, 2026-12-13 | Orchestrator check plus a no-tools Haiku probe; no code, so no review or QA. |
| 7.6 Lint warnings fail CI | `fbd244c` | Review APPROVE (Haiku); CI green on the branch tip (run 49107306793); orchestrator re-ran tsc and lint with `--max-warnings 0` on the merge. |
| 7.7 Agent skills | `936fe91` (with 7.7a `7d7c720`, 7.7b `1a27a4b`) | Docs-only skills committed directly; the three script skills each reviewed (7.7b and 7.7c REQUEST_CHANGES, fixed, re-review APPROVE; 7.7a APPROVE), CI green; wiring probed with fresh agents of each role. |
| 7.8 Parser docs next to the parser | docs only, 2026-12-15 | Orchestrator; every function named in `scripts/README.md` checked to exist in `parse-bsdata.ts`; READMEs 71 and 79 lines; no code, so no review or QA. |
| 7.10 Code comments and small gaps found by the doc audit | `f8ec99c` | Review APPROVE (Sonnet; prices and model ceilings identical on all 1,653 units, 10,562 comparisons); in-app checks by a Haiku tester and the orchestrator (card colours both themes, negative-points import, banner clears on delete and Make Warlord, theme toggle); CI green on `0d17053`. |
| 7.11 Unit tests with Vitest | `9104259` | Review APPROVE (Sonnet; 3 low findings accepted; mutation checks failed a test in each of the three modules); first CI run failed at `npm ci` (Vitest's `@types/node` peer), fixed by raising `@types/node` to `^22`; QA not required; CI green on `fd20177`. |
| 7.11b Strengthen the 7.11 tests | `4087303` | Full-read review REQUEST_CHANGES (Haiku: 4 medium, 7 low), fixed (Haiku), re-review APPROVE (Haiku; mutations on `isSafeKey`, each key guard and `newBackupKey` each failed a test; 1 low routed to 7.10); QA not required; CI green on `68d4083`. |
| 8.00 Wargear by model type, every item a counter | `8c99da4` (last subtask, 8.04) | Four subtasks: 8.01 design, 8.02 data (`2eaad43`), 8.03 logic (`91b29e8`), 8.04 screen (`8c99da4`); each code subtask reviewed and QA'd (see their rows). 8.40 absorbed. |
| 8.01 Design for wargear by model type | no merge: read-only; design committed 2026-12-17 | Plan agent (Sonnet, high) design `tasks/designs/8.00-wargear-by-model-type.md`; the orchestrator re-ran its scripts over all 1,653 units (counts reproduce, extraction byte-identical, join 0 mismatches) and checked tiers and modifiers with its own script; corrected one claim (`category` is read by `getDisplayStats`) and the data-audit skill's 134 → 133. |
| 8.02 Model types in the data | `2eaad43` | Review APPROVE (Sonnet, high; a strict variant of the loadout-name rule re-run through the parser changed 0 partitions and gave worse names, so the code stays and its comment was fixed with a test); QA Pass 1 PASS (Sonnet; only the two keys changed over all 1,653 units, repro byte-identical, stored and exported armies byte-identical, browser smoke); CI green on `c74cc47`. A `rosterLoader` real-data test timed out once under load after the merge (passes alone in 1.7 s); timeouts routed to 8.03. |
| 8.03 Model-type logic | `91b29e8` | Review REQUEST_CHANGES (Sonnet, high: item clicks silently changed other items; a parity test the comment claimed was missing; direct tests; weaker property checks), fixed with "clean first" and listed side effects, then APPROVE (mutation-checked). QA Pass 1 (Sonnet): pass with minor defects; fix loop 1 (a "−" moves a model to any sibling; a Kataphron Destroyers loadout became reachable) re-verified PASS. CI green on `1bc89a4`. |
| 8.04 The wargear screen by model type | `8c99da4` | Review APPROVE (Sonnet, high; every real unit's view, labels, warnings and roster line computed without error, slowest 23 ms). QA Pass 1 (Sonnet): PASS with minor findings (no reason on cap-disabled buttons; dead "− 0 +" blocks for unreachable types); fix loop 1 re-verified PASS with one new minor (unreferenced reason text on optional-single checkboxes); fix loop 2 re-verified PASS. CI green on `4ef6638`. |
| 8.10 Leader wargear follows the datasheet rules | `6dee4bf` (last subtask, 8.12) | Two subtasks: 8.11 design and 8.12 parser fixes (`6dee4bf`); Q4–Q7 and Sister Superior bolt pistol wait for the owner (Waiting on the owner); Death Guard Rhino duplicate routed to 9.32. |
| 8.11 Leader wargear audit | no merge: read-only; design committed 2026-12-17 | General-purpose agent (Sonnet, high) design `tasks/designs/8.10-leader-wargear-rules.md`. The parser ran only in a scratch copy, with output byte-identical. The orchestrator confirmed the Cadian and Space Wolves BSData lines and re-counted the fresh-unit warnings (89 units, 99 warnings, 68 names: same). |
| 8.12 Leader wargear fixes | `6dee4bf` | Review APPROVE (Hydrogen, high; zero findings; 37 units changed in `modelGroups` only; integrity 0, repro 35/35, import-roundtrip 0 failures; fresh units with warnings 89 -> 64 across all 1,653 units); QA waived (entry), orchestrator browser smoke on Cadian Command Squad, Chaos Rhino, Wolf Guard Pack Leader [Legends]; CI green on `3dacf32`. |
| 8.20 Unit picker lists identical datasheets once | `8a923f7` | Review APPROVE (Sonnet, high; consumers grepped, canonical form checked, about 60 ms for the largest roster, once per load; three lows: a data README clause, fixed in the archive commit; a nested `Date`/`Map` would compare equal, unreachable with JSON data; one more `undefined`-key test, accepted). QA not required. CI green on `dfb381c`. |
| 8.31 Read-only list while saving is blocked | `c6bd788` | Review APPROVE (Sonnet, high; every storage writer traced; five lows, two routed to 8.32). QA Pass 1 (Sonnet) PASS: real quota exhaustion; the readable v2 and legacy armies shown read-only; buttons forced enabled still changed nothing; storage byte-identical; the unchanged blocked cases held; leaving read-only resumed saving; 8.20 picker smoke passed. Three minor findings went to 8.32. CI green on `784b938`. |
| 8.40 Swap models in a fixed-size unit | no merge: absorbed by 8.00, 2026-12-17 | Not built on its own: 8.00's design makes every item change a move between loadout groups, which is this swap. Its cases are 8.03 tests and 8.04 QA checks. |

---

## Phase 0 — Infrastructure Cleanup

> Fix the build before adding features. The Tailwind dark mode is silently broken until 0.3 is done.

- [x] **0.1** Delete `postcss.config.mjs`. Keep only `postcss.config.js` (CJS, Tailwind v3).
- [x] **0.2** Uninstall `@tailwindcss/postcss` — it is a Tailwind v4 adapter installed alongside v3, creating a silent conflict. (`npm uninstall @tailwindcss/postcss`)
- [x] **0.3** Add `darkMode: 'class'` to `tailwind.config.js`. Without this, every `dark:` utility across all components is dead and the theme system does not work.
- [x] **0.4** Delete `src/types/interfaces.ts` — entirely commented-out dead code, superseded by `army.ts`.
- [x] **0.5** Delete or gitignore `src/styles/output.css` — compiled artefact not referenced by the app; causes noisy diffs.
- [x] **0.6** Fix `ArmyDetailTab.tsx` — remove its inline duplicate `createArmyUnit` function and import from `unitUtils.ts` instead.
- [x] **0.7** Fix `any[]` prop types in `BattleForgeTab.tsx` and `NewArmyModal.tsx` — replace with `Unit[]`.
- [x] **0.8** Fix `setArmies` prop signature in `BattleForgeTab` — change from `(armies: Army[]) => void` to `Dispatch<SetStateAction<Army[]>>` to allow functional update patterns.
- [x] **0.9** Normalize line endings — run `git add --renormalize .` to resolve the mixed CRLF/LF state across the repo.

---

## Phase 1 — Core Functional Gaps

> The app shell exists but the features that make it actually useful are missing.

- [x] **1.1 Live points counter in Army Detail**
  - Wire `calculateArmyPoints` (already in `unitUtils.ts`) into `ArmyDetailTab`.
  - Display a `X / Y pts` counter in the army detail header at all times.
  - Counter text turns **red** when X > Y. This is a soft warning only — no blocking, no cap enforcement.

- [x] **1.2 Unit removal & duplication**
  - Added a 3-dot menu to each unit row in `ArmyDetailTab` with Delete and Duplicate actions.
  - Modifying units updates army state and persists to localStorage.

- [x] **1.3 Army editing**
  - Allow editing army name, faction, detachment type, and points limit from the army detail view or army card.
  - Changes persist to localStorage via the existing `setArmies` pattern.

- [x] **1.4 Reference tab — real content**
  - Replace the four placeholder `<details>` accordions with useful content.
  - MVP scope: 10th edition core rules summary, detachment rules overview, points/limits quick-reference.
  - Does not need to be a full rulebook — enough to be genuinely useful at the table.

- [x] **1.5 Profile tab — usable content**
  - Expand beyond the lone theme toggle.
  - Minimum additions: army count summary, a "clear all armies" action with confirmation.

---

## Phase 2 — Unit Data & Picker Wiring

> The unit picker UI exists but is near-useless with only one unit in the roster.

- [x] **2.1: Data Architecture & Lazy Loading**
  - Implement a `useFactionUnits` hook to lazy-load specific JSON faction files on demand.
  - Convert `units.json` into a split structure: `src/data/factions/{faction-name}.json`.
  - Update `ArmyDetailTab` and `unitUtils` to use the new hook.

- [x] **2.2 Space Marines core roster**
  - Populate `src/data/factions/space-marines.json` with ~20–30 Space Marines units.
  - Use the newly architected `scripts/hydrate-units.js` as the authoring tool.
  - Minimum role coverage: HQ ×3, TROOPS ×4, ELITES ×5, FAST_ATTACK ×3, HEAVY_SUPPORT ×4, DEDICATED_TRANSPORT ×2.
  - All entries must pass the schema rules defined in `.agents/AGENTS.md §2`.

- [x] **2.3 Faction filter in unit picker**
  - `ArmyDetailTab` already filters units by role.
  - Add a second filter: only show units whose `faction` matches the army's `faction` field.
  - No new UI required — this is a data filter on the existing list, automatic from army context.

- [x] **2.4 Stat block display in unit picker**
  - When browsing units to add, show the stat block (M / T / SV / W / LD / OC) and weapon list in the picker row expansion.
  - Users should be able to evaluate a unit before adding it.

---

## Phase 3 — Unit Interaction & Detail View

> Shift from simple army lists to interactive unit inspection and composition editing.

- [x] **3.1 Army Roster Cards Enhancement**
  - Make the unit cards in the army roster vertically taller.
  - Replicate the brief composition display (e.g., `1x Terminator Sergeant \n 4x Terminator`) under the unit name.
  - The entire unit card should be clickable to navigate to the Unit Detail View.
  - Ensure the 3-dot menu (Delete, Duplicate) remains accessible and functioning properly on the expanded cards.
  - For applicaple units of `Character` category, 3-dot menu should have a "make warlord" option. Only one warlord per army, making another character warlord takes it from current warlord. Option should be greyed out in 3-dot menu if a unit is already warlord. 
  - Warlord unit should have a small yellow bookmark tag at top that says "HQ" between name and point cost.

- [x] **3.2 Dedicated Unit Detail View**
  - Clicking an active unit in the army roster should navigate the user to a dedicated `UnitDetailTab`.
  - Display the locked content area: the unit's stat block (M, T, SV, W, LD, OC), Weapons, and Abilities.
  - Include a "Unit Composition" accordion/section that allows the user to view the models, scale the unit quantity, and see the corresponding points changes (e.g., 5-man vs 10-man squads).
  - Include "Wargear Options" section indicating available selections (Barebones for now, no real options yet just default).

---

## Phase 4 — Ecosystem Expansion & Base Detachments

> Expansion of faction support, detachment architecture, and unit hydration.

- [x] **4.1 Addition of Remaining Factions**
  - Introduce barebones, unhydrated JSON structures for all remaining factions matching current repository schema standards, establishing framework files before asset data population.

- [x] **4.2 Base Detachment Options UI & Faction Gating**
  - Hydrate basic detachment naming options per faction. In the army creation UI, the detachment selector dropdown must be disabled (greyed out) until a faction is actively selected. Once selected, dynamically unlock the dropdown populated exclusively with eligible detachment options for that specific faction.

- [x] **4.3 Full Unit Library Hydration**
  - Populate the newly added faction files with complete unit rosters, weapon configurations, and scaling point tiers. Execute this task strictly after base detachment selection architecture is stable to ensure proper data layout alignment.
  - **UX Enhancements to incorporate:** 
    - Ensure weapon sections in the unit viewer have their stats labeled above them inline with the weapons title (e.g., Range, A, S, AP, D).
    - Ensure unit abilities explicitly state the language of the rules in the viewer.
    - *Note:* These UX enhancements must also be retroactively applied to the Space Marines units since they were already implemented.

---

## Phase 5 — Rules Integration & In-Game Battle Mode

> Interactive rule tracking and live tabletop dashboards.

- [x] **5.1 Detachment Rules, Benefits & Keywords**
  - Attach target rules engines and static data modifiers to individual detachments. Implement conditional benefits that dynamically track specific unit types or weapon profiles (e.g., granting automated hit/wound bonuses or behavior rules to units carrying flame-based weapons).

- [x] **5.2 Interactive Battle Mode Dashboard**
  - Build an optimized, play-focused "Battle Mode" interface for live tabletop usage. This view must aggregate all rule sets, detachments, traits, and abilities associated with the active army list and cleanly filter/display them organized by active game phases (e.g., Command Phase, Movement Phase, Shooting Phase options).

---

## Phase 6 — Data Serialization & Portability (completed tasks)

- [x] **6.1 Entity-Centric Detachment Schema Refactoring**
  - Refactor the data architecture to decouple detachment rules from parent-state conditional sweeps. Units, weapons, or profiles must explicitly declare their own applicable detachment bonuses within their schema object. Each bonus item must store a validation key indicating which detachment(s) it belongs to. 
  - **Crucial Rendering Rule:** The bonus text stored and rendered must reflect the exact, verbatim wording of the official tabletop rules. The application must not attempt to summarize or independently interpret ambiguous mechanics; it must provide the exact wording so players and their opponents can exercise human discretion during live gameplay. The rendering engine will simply read the entity's intrinsic array and display this verbatim text if the army's active detachment string matches.

- [x] **6.2 Rebrand App to "OpenForge"**
  - Public-facing titles, meta tags, and UI headers already read OpenForge from earlier work. Completed the rebrand by also renaming the internal component files/exports (`BattleForgeApp.tsx` → `OpenForgeApp.tsx`, `BattleForgeTab.tsx` → `OpenForgeTab.tsx`, `TabType`'s `'battleForge'` key → `'openForge'`), `package.json`'s `name` field, and doc references in `README.md`/`AGENTS.md` for full consistency. Verified in dev server: header, nav tab, and page `<title>` all read OpenForge.

- [x] **6.3 Vercel Deployment Readiness**
  - `vercel.json` previously contained a Vite/CRA-style SPA rewrite (`/(.*) → /index.html`) that doesn't apply to this Next.js App Router project — Next.js doesn't emit a root `index.html`, and Vercel auto-detects and zero-configs Next.js deployments on its own. That file would likely have broken routing on an actual deploy despite `npm run build` passing locally (Next's local build pipeline ignores `vercel.json`). Removed it; deployment now relies on Vercel's built-in Next.js zero-config handling. `npm run build` verified clean (no TS/build errors).

- [x] **6.4 Unit Composition Schema & UI Refactor**
  - Landed on a `ModelGroup`-based schema (per the user-supplied `geminiUnitInterfacesExample.ts` framework) rather than the originally-worded `profiles: Profile[]`. `army.ts` gained `WargearOption`, `ModelGroup` (id, name, `category: 'leader' | 'follower'`, stats, min/maxQuantity, availableOptions, equippedWargear) and `UnitPointTier` (composition map → points); `Unit` gained `modelGroups?: Record<string, ModelGroup>` and `pointTiers?: UnitPointTier[]`. Legacy `Profile`, `stats`, `pointsTiers`, and name-keyed `composition` are marked `@deprecated` and retained in the codebase for history, but are no longer used at runtime.
  - **Data migration:** `scripts/migrate-units-to-profiles.js` converted all 432 units across 27 faction files into `src/data/factions-v2/`, leaving the original `src/data/factions/` untouched as history. `useFactionUnits` now loads `factions-v2`. Per `TABLETOP_RULES.md` ("do not invent rules"), migration did **not** fabricate leader/follower splits or multi-model point tiers — each migrated unit has one model group at min=max=1 derived strictly from existing data. Authentic multi-model-group compositions are Task 6.6's job.
  - **UI:** `UnitDetailTab`'s Unit Composition accordion renders an independent bounds-clamped counter per model group; `ArmyDetailTab` roster cards render mixed composition via `describeUnitComposition`, and the unit-picker stat block uses the crash-safe `getDisplayStats`. Composition/points logic lives in `unitUtils.ts` per AGENTS.md §1.
  - **QA:** Pass 1 failed with 3 defects (lost counter updates, lost roster updates, truncated duplicate ids); all three fixed via the One-Strike loop by making the whole update chain functional, and independently re-verified in Pass 2. `npm run build` clean throughout.

- [x] **6.5 HQ / Warlord Validation Warning**
  - Added `getWarlordStatus(army)` to `unitUtils.ts` returning a discriminated union (`no-characters` | `no-warlord-designated` | `ok`), keeping the logic out of the component per AGENTS.md §1. `ArmyDetailTab` renders a `WarlordWarningBanner` beneath the army header that distinguishes the two cases with different guidance — add a Character first, vs. designate one of the existing Characters via the ⋮ menu — and renders nothing once a Warlord is set.
  - Strictly advisory per the project's "warns but never blocks" value: nothing is disabled or gated. Verified at runtime across all three states (empty army → character added → warlord designated → warlord deleted brings it back), and confirmed units can still be added/deleted and Battle Mode opened while the banner shows.

- [x] **6.6 Automated Data Pipeline & Full Hydration** — *merged after Loop 1 of the Two-Strike protocol passed both fresh-tester checks. Newly-found defects below are tracked separately, not blockers.*
  - *Archive note:* `0c71027` below was later reverted in `b1f60c8` — the owner kept `Max Point Tester` as a deliberate test fixture. The open items under "NEW — found by Loop 1 QA" and "Superseded — earlier Pass 2 minor findings" moved to tasks 6.13–6.15; the `units.json` `never[]` item was dropped as moot once the fixture returned.
  - **Done:** `scripts/parse-bsdata.ts` parses the BattleScribe catalogues in `raw-data/` (gitignored) into `src/data/factions-v3/`. Output: 27 files, **1597 units** (up from 432 in v2), all with complete six-stat statlines, and **381 with genuine multi-model-group compositions** — the leader/follower splits Task 6.4's schema was built for but which no dataset previously exercised. All faction strings map to `SUPPORTED_FACTIONS` with full coverage. Spot-checked against source: Intercessor Squad 5→80/10→160, Infernus Squad 5→90/10→180, Terminator Squad 5→170/10→340. Added `fast-xml-parser` + `tsx` devDeps and a `parse:bsdata` npm script.
  - **Done:** runtime switched to `factions-v3` (`useFactionUnits`); v2 and the original `factions/` retained on disk as history. Fixed tier resolution to round **up** by total model count (a 7-model squad was being charged the 5-model price), `||`→`??` so legitimately-free units (Spore Mines, Ripper Swarms) aren't repriced, and seeded compositions from the cheapest tier for the 60 units whose model groups all allow `minQuantity: 0`.
  - **Done — One-Strike fix pass (all 4 Pass 1 defects fixed, re-verified by Pass 2):** `65805e7` composition summary never falls through to the legacy branch, so raw ModelGroup ids can no longer leak; `7df73bc` new `getUnitModelCeiling()` caps a unit's total models at its largest tier (Intercessor Squad can no longer reach 12 models for the 10-model price) with clamping in the handler as well as the UI — Pass 2 could not bypass it even by invoking React's `onClick` prop directly 30 times; `5fdbb8e` new `getUnitPickerPrice()` shows the cheapest tier instead of stale `basePoints` (Crusader Squad 150→300); `b98dd78` `toFinitePoints`/`getSafeUnitPoints` guard all four point-display sites against non-numeric localStorage. Fixes were deliberately runtime-only — no dataset regeneration.

  - **Done — Loop 1 fix pass (Two-Strike protocol), both defects fixed and independently verified by two fresh concurrent testers:**
    - `35ab9ba` **(was CRITICAL)** `normalizeModelGroupComposition` now seeds from the cheapest tier whenever the min-derived default totals fewer models than that tier requires, generalizing the old all-minimums-zero special case. Verified across all 1597 units: units seeding below their cheapest tier went **177 → 0**, exactly 177 compositions changed, 1420 byte-identical, 0 bounds violations, 0 seeded above their model ceiling, 0 trapped un-decrementable. Live: Orks Boyz now seeds `9x Boy + 1x Boss Nob` @80pts, Crusader Squad 20 models @300pts, Intercessor Squad unchanged at `1x Sergeant + 4x Intercessor` @80pts.
      - *Blast radius correction:* the Pass 2 report's "120 affected" was an undercount. QA adjudicated the true figure as **177** — the 120 heuristic only matched the literal one-mandatory-leader shape and missed 70 units where two or more groups had nonzero minimums that still summed short of the cheapest tier (Battle Sisters Squad 7→10, Kasrkin 3→14, Death Korps 18→36, and 65 others).
      - *Notable:* QA confirmed `oldPts === newPts` for all 177 — the old code already billed the cheapest-tier price via round-up, so this is purely a **display** correction bringing the shown composition into line with the price already charged. Zero points blast radius.
    - `0c71027` **(was MAJOR)** `Max Point Tester` dev fixture removed from `src/data/units.json` (emptied to `[]`; the file is an established import in two modules). Verified absent across 8 factions. QA narrowed the original report: the fixture was only ever reachable in **Space Marines** armies, not "any faction", because `ArmyDetailTab` filters on `unit.faction`.

  - **NEW — found by Loop 1 QA, not yet fixed:**
    1. *(MAJOR, pre-existing — 1 of 27 factions is completely unusable)* `useFactionUnits.ts:33` normalizes a faction name with `.toLowerCase().replace(/\s+/g,'-')`, which leaves the apostrophe in `T'au Empire` → `t'au-empire`, but the data file is `t-au-empire.json`. Every category in a T'au Empire army shows "No units available for this category." All 26 other factions resolve correctly. Not a regression from this branch — T'au was equally broken before.
    2. *(MAJOR, pre-existing)* `OpenForgeApp.tsx:33-37` — the localStorage save effect fires unconditionally on mount while `armies` is still the initial `[]`, with no guard against the load effect not yet having landed, so it can clobber a saved roster with an empty array. Adjacent to 6.4a but a different file than that item names.
    3. *(MINOR)* `units.json` is now `[]`, which TypeScript infers as `never[]`. Harmless today because both consumers cast via `as Unit[]`, but those casts now validate nothing — a future malformed entry would typecheck silently.
    4. *(MINOR)* `getAllUnits`/`getUnitsByRole`/`getUnitById` in `unitUtils.ts` are exported with **zero callers** and now permanently return empty. Delete or document.
    5. *(MINOR)* Composition values aren't checked for integrality — `Number.isFinite(3.7)` passes, so hand-edited localStorage renders `3.7x Neophyte w/ Firearm`. Pre-existing, line unchanged by this branch.
    6. *(MINOR, cosmetic)* `scripts/hydrate-units.js:454,479,487` help text still says "units.json"; the script actually writes to `src/data/factions/<faction>.json`.

  - **RESOLVED — tier round-up is intended behaviour, not a defect.** Owner decision (2026-08-05): the user may build any total within each group's min/max range, and pays the next tier up if that total isn't a priced size. "If they want to have 6 minis even though it is double the points that is fine, they just won't be as economical as they could be. Ultimately that is up to the user to judge." This is consistent with the project's warns-but-never-blocks value — do not add a hard constraint to legal tier sizes, and do not treat the 356 units with reachable unpriced sizes as a bug.

  - *Superseded — earlier Pass 2 minor findings, still open:* a unit zeroed to 0 models still costs the cheapest tier (Necron Warriors 0 models = 90pts); `toFinitePoints` accepts negative and scientific-notation values (`-50 pts`, `1e+21 pts`).

  - *Superseded — Pass 1 defects, all now fixed (kept for history):*
    1. *(MAJOR)* `describeUnitComposition` (`unitUtils.ts` ~183-199) filters zero-count entries out of the modelGroups branch; when that empties the list it falls through to the legacy branch and prints raw ModelGroup **ids** — e.g. `0x allarus-custodian-guardian-spear, 0x warrior-w-gauss-reaper`. Reachable by clicking every counter to 0 on any of the 60 all-zero-minimum units.
    2. *(MAJOR)* `calculateArmyPoints` (`unitUtils.ts` ~324-331) does `total + (totalPoints ?? basePoints)` with no numeric validation. `??` only guards null/undefined, so a truthy non-numeric `totalPoints` from legacy/corrupt localStorage string-concatenates into garbage like `-50not-a-number-999... / 999 pts`. Pre-existing failure mode, not caused by the `||`→`??` change.
    3. *(MAJOR)* Follower model groups carry independently-generated maxima with no shared cap, so a unit can exceed its largest tier and still be charged that tier's price — Intercessor Squad can be built to 12 models (1 + 9 + 2) for the 10-model price of 160, i.e. 2 free models. The grenade-launcher variant should *replace* Intercessors, not add to them. Root cause is a schema/data-generation gap in `parse-bsdata.ts`, not just pricing logic.
    4. *(MINOR)* 7 of 1597 units have `basePoints` disagreeing with `pointTiers[0].points` (`aquila-kill-team` 100 vs 200, `crusader-squad` 150 vs 300, `death-korps-of-krieg` 65 vs 145, `catachan-jungle-fighters`, `decimus-kill-team`). In-roster price is correct; only the pre-add picker row (`ArmyDetailTab` ~530, which renders `unit.basePoints` directly) is misleading.
  - **Verified clean by QA:** tier round-up at every intermediate count, free-unit pricing, army-total consistency, multi-group counter integrity under 20 rapid synchronous clicks (no lost updates — the Task 6.4 fixes held), 110-unit category render with no hang, zero console errors across the whole session, and 0 duplicate ids / 0 inverted min-max / 0 dangling tier references across all 1597 units.

- [x] **6.4b + 6.15 (part 1) Sanitize composition counts and points** *(merged 2026-12-13)*
  - 6.4b: `describeUnitComposition`'s legacy fallback printed raw counts (`-3x Sergeant, nullx Marine`); it now keeps only finite counts, floored, above 0, and falls back to `<quantity>x <name> Models` when none remain.
  - 6.15 items done: `normalizeModelGroupComposition` floors fractional counts before clamping; import (`armyIO.ts`) drops non-integer or negative counts in unit and point-tier compositions and counts them in its warning; `toFinitePoints` rejects negative totals, so they fall back instead of lowering the army total (0 and the 200,000-pt fixture stay valid); the unused `getAllUnits` / `getUnitsByRole` / `getUnitById` and the retired `scripts/hydrate-units.js` were deleted.
  - QA compared a 15-unit seeded army on `main` and the branch (identical), then fed hostile imports and corrupted storage: every case `main` showed as `-1x`, `3.7x`, `nullx` or a negative price is now clean. 6.7 QA's "-1 models priced at 160" didn't reproduce on either build; the likely source was the legacy display path, now fixed. Leftover edge cases stay in 6.15.

- [x] **6.6 (original scope note)** *(original task wording, kept for reference)*
  - Build a Node.js parsing script (`scripts/parse-bsdata.ts`) to read machine-readable community XML/CAT files (fetched automatically from the community repository at `https://github.com/BSData/wh40k-10e.git` into `/raw-data`) and transform them into 10th-edition compliant JSON files mapped perfectly to the Task 6.1 entity-centric schema. Spawn parallel sub-agents to execute this script across all 26 factions, replacing the currently incomplete partial-hydration files with perfectly accurate datasets.

- [x] **6.4a Fix lost updates on army-list actions** *(found by 6.4 QA; closed by the 6.7 merge, 2026-12-13)*
  - `OpenForgeTab.tsx` built new state from the render-time `armies` prop, so two actions landing together could drop one. Create, delete and edit now use functional updaters (`d3cbc72`), and delete and edit resolve their army by object identity rather than list index (`ea3615b`, `c0ae5e0`).

- [x] **6.7 Army Import / Export via JSON** *(merged 2026-12-13)*
  - Export: an Export JSON button in the army header copies the army via the Clipboard API, with a selectable textarea fallback when the clipboard is missing or refuses. Import: a paste box in the New Army modal. All parsing and validation lives in `src/utils/armyIO.ts`: every nested field is narrowed with type guards, malformed members are dropped with a warning, input over 2,000,000 characters is rejected before parsing, `__proto__`/`constructor`/`prototype` keys are skipped, and an unknown faction or odd points value warns rather than blocks. A failed `localStorage` save is caught and logged.
  - Review: round 1 REQUEST_CHANGES (import dropped unit `detachmentBonuses`/`pointsTiers`/`profiles`; delete and edit still used render-time indexes; prototype keys), fixed in `4a69e95`, `36b030b`, `ea3615b`; round 2 APPROVE.
  - QA: Pass 1 failed with six defects (two crashes from unchecked nested import data, an oversized-import white screen, silent points bypass, lost updates, a stuck Copy Failed label), fixed in `e47cab8`, `3598524`, `d3cbc72`, `932d286`. The Loop 1 re-verify passed all six over 73+ hostile-input cases and a full round trip, but found New-1 (the Edit modal retargeted to another army when the list changed under it). Fixed in `c0ae5e0`; Loop 2 passed. Minor leftovers became 6.16; negative composition counts and unexplained duplicate-key warnings went to 6.15.
  - File download/upload was not built; it is an open owner decision (tasks.md, Waiting on the owner).

- [x] **6.8 Per-model wargear in the parser** *(merged 2026-12-13)*
  - The task's premise was stale: 6.6's parser already filled `equippedWargear` on 391 units and `availableOptions` on 935, but missed wargear nested in BSData's wrapper "Wargear" groups and listed fixed gear as mutually exclusive swaps. `scripts/parse-bsdata.ts` now recurses into wrapper groups, judges each entry of a group without its own max on its own limits (min ≥ 1 or an unbounded weapon is equipped, a max-only entry is an optional addition with `exclusiveWith: []`), keeps pick-one exclusivity only for groups with their own max, reads bounds from link targets, and follows group links on a model when every entry is a weapon. Result: 1510 units with equipped wargear, 846 with options, 81 with neither (mostly `[Crucible]` build-your-own units and units with no weapons). No other field of any unit changed, and `chapterOverlays.json` is identical.
  - Review round 1 asked for weapon links inside wrapper groups (193 items that dropped out of both fields); fixed. QA Pass 1 then failed on data: in about 370 groups (Dialogus, Dogmata, Death Jester, Mek Gunz and others) two pieces of fixed gear were both equipped and each other's exclusive option, a pre-existing parser fault 6.8 had exposed. The loop 1 fix judged uncapped groups per entry, read target bounds for mandatory links, and followed weapon group links (Death Company Marine's Replace Pistol). The re-verify tester adjudicated all 33 groups its detector still flagged (name collisions across slots, or the pick-N gap), regenerated the data and got identical files, and checked removed options against the XML. Leftover data gaps are listed under 6.9a.

- [x] **6.9a Per-model wargear data the UI needs** *(merged 2026-12-15)*
  - `scripts/parse-bsdata.ts` now emits, as additive optional fields typed in `src/types/army.ts`: display names (`ModelGroup.wargearNames`, `WargearOption.name`), selection groups (`ModelGroup.wargearGroups`: `WargearChoiceGroup` with min, max, `defaultOptionIds`, `replaces`, `perModels`), each option's `groupId`, its own `max`, and a unit-wide `unitMax`. Wrapper and container groups are unwrapped so options are real items. The behaviour and its limits are documented in `src/data/README.md`.
  - Why: 6.8's slugs and flat options could not drive a "replace X with Y" UI; 6.9b builds on this.
  - Checks: review caught unsatisfiable Space Wolves container groups; QA Pass 1 found six data defects (D1–D6) against the XML, fixed in loop 1 and re-verified; all 1,597 units round-trip through import with 0 failures (import does not keep the new fields yet; 6.9b).
  - Docs: `src/data/README.md` (dangling-default list, 20 groups without `replaces`, min > 1 groups with one default), `.claude/rules/army-import.md`.

- [x] **6.9b Per-Model Wargear — UI** *(6.9a merged 2026-12-15; built on 6.9c's data; merged 2026-12-16)*
  - **Limits from 6.9c:** the composition and wargear counters use `src/utils/wargearLimits.ts` (`effectiveModelBounds`, `effectiveGroupBounds`, `effectiveOptionLimits`) with the unit's composition and wargear counts, never the raw `minQuantity`/`maxQuantity`/`max`/`unitMax`. Points still price by `pointTiers`. Three units carry an unconditional modifier on a model-group min (Scout Squad `scouts-w-boltgun` set 0; Kroot Farstalkers add -1; Pathfinder Team add -3), so the raw min is wrong for them. Conditions count default selections too (Desolation Squad's sergeant Superfrag is hidden unless the Marines carry Superfrag, which is their default). An option `max: 0` raised by a modifier is unavailable until its condition holds (Cthonian Beserks). Also clamp a negative base in `effectiveLimit` (6.9c QA, latent).
  - **Owner inspection (2026-12-16):** no mock-up before building. When it's done, send the owner screenshots of the wargear section for Sternguard Veteran Squad and Battle Sisters Squad (weapon unpicked and picked), in light and dark, with SendUserFile, so they can inspect it without running the app.
  - **No default:** a required choice with no default (Battle Sisters Squad's weapon) stays unpicked, with a non-blocking warning on the unit (Decisions).
  - **Parser fixes done** (merged `1046037`, 2026-12-16): helpers in `scripts/bsdata/` with tests; capped groups follow group links (Battle Sisters Squad "Weapon" now lists its 6 real weapons; min 1, no default, so the UI must make the user pick); case-insensitive default match (4 groups); optional additions have bare ids (373 ids, 272 units). Review APPROVE, data QA PASS. Left to the UI: the 21 groups with `min` > 1 and one default, which the UI fills with copies of the default (no new data field). Choice-group option ids keep the `<group>-<choice>` form by design.
  - Also: store each unit's wargear selections. Since 6.19 armies are stored and exported as references, so this means adding `wargear` (counts per model group and option) to `StoredUnit` in `src/types/storedArmy.ts`, `sanitizeStoredUnit`, `toStoredUnit` and `hydrateUnit`, and bumping `ARMIES_SCHEMA_VERSION` to 3 with a no-op step for 2, so an older build blocks instead of dropping selections. Import shares that shape; 6.9a's datasheet fields come from data. Selections the data no longer has reset to the default (owner decision). See `tasks/designs/6.19-stored-army-references.md`, the paragraph on 6.9b.
  - Reference behaviour, from the official GW app (owner-supplied screenshots): wargear is shown **per model group**, and the widget shape follows the group's size — **checkboxes when the group is a single model** (e.g. Infernus Sergeant), **counters when it has several** (e.g. "Bolt pistol ×4" across 4 Infernus Marines). A "Default Wargear" heading separates the carried loadout from any swaps.
  - Owner's stated concern is clutter — repeating identical rows across five model groups. Mitigations to apply: render nothing for groups with no options; keep the loadout inside the existing collapsed "Wargear Options" accordion rather than expanding every group; surface swap options only where they exist.
  - **DECIDED (2026-08-05): use counters, not per-model checklists.** Owner confirmed after reviewing Sternguard Veteran Squad, which has genuinely complex options ("Any number of models can each have their Sternguard bolt rifle replaced with 1 combi-weapon"; "For every 5 models in this unit, 1 Sternguard bolt rifle can be replaced with one of the following"). A counter per option scales to those "any number" / "1 per 5 models" rules and stays compact; a checklist repeated per model would not. Keep checkboxes only where the group is a single model (the Sergeant), matching the official app.
  - Note the earlier Infernus Squad screenshots were a unit with **no** real options — its three entries are simply its full fixed loadout. Sternguard is the correct reference for what the UI must handle.
  - **From 6.9a QA (read before designing):** choose the widget per wargear group, not per model count: 80 single-model groups are "pick N" choices (Wraithknight secondary weapons 0–2, Telemon arms 2–2) that need a counter even though the model group is one model; only 9 have every option capped at 1. Sternguard's real choices are mostly *model-group quantities* (Bolt Rifle vs Combi-weapon veterans, 0–9 each, plus a 0–1 Special Weapon veteran), so the "counter per option" the owner chose maps onto those model-group counts; nothing in the data ties them to the 5–10 unit size except `pointTiers`, so the UI must keep the total. BSData modifiers (the second Special Weapon veteran at 10 models, the sergeant losing the melee option once a combi-weapon is chosen) came into the data with 6.9c (merged `4a6b72f`), and the counters respect them. Wargear selections must be stored per unit (see the bullet above).
  - **Result (merged `d276293`):** wargear section per model group (Default Wargear line; radio/checkbox rows for a pick-one group on one model, a counter per option otherwise); only picks beyond the defaults stored (`wargear`), `ARMIES_SCHEMA_VERSION` 3; composition and wargear counters on effective limits; required choices with no default stay unpicked with a warning and an amber "N things to check" badge on the army row, never blocking. About 89 of 1653 units carry a "choose" warning when fresh (e.g. Baneblade sponsons). Screenshots sent to the owner. Pre-existing findings routed: 6.23 (fixed-size swap), Parking Lot (light theme on the unit screen; Sister Superior default line in the data check-up).

- [x] **6.9c Wargear limits from BSData modifiers** *(owner decision 2026-12-16; merged 2026-12-16)*
  - What changed: the parser (`scripts/bsdata/limits.ts`, called from `parse-bsdata.ts`) reads BSData modifiers that change a wargear or model-group limit from the unit's own state and emits them as optional `limitModifiers` on `ModelGroup`, `WargearChoiceGroup` and `WargearOption` (types in `src/types/army.ts`; meaning in `src/data/README.md`). Carried: model-count, model-type-count, option/group-pick, repeat (`perCount`) and mixed conditions; the "Max N per 5 models" error pattern as a cap; a unit-state `hidden` on an option or group as `max set 0`; static modifiers baked into group bounds or kept unconditional on model groups (Scouts, Kroot Farstalkers, Pathfinder Team), so point tiers keep their base. 134 units gain them. `src/utils/wargearLimits.ts` evaluates effective limits from `{ composition, wargear }`; nothing in the UI reads them yet (6.9b).
  - Why: the owner wanted the 6.9b counters to respect limits like Sternguard's second special weapon at 10 models and the sergeant losing his melee option once a combi-weapon is taken. Left out, each counted by kind in the run report and reported to the owner: army-level conditions, identity tests (Legends), loadout entries the parser doesn't emit as options, unit-size pools, hidden-by-default entries, floor/ceil, per-N caps the shape can't express (tiered or across several model types: Plague Marines, Raptors, Voidreavers and others) and free-text errors; also 10 `hidden` modifiers on models that are unit-state (Skitarii, an Intercessor variant), since hidden was carried only for options and groups.
  - Checks: review round 1 asked for truthful labels; QA Pass 1 found a nested wrapper bug (Crusader Squad's "20 models" counted Sword Brothers only), a missed `equalTo`-form cap and evaluator gaps (negative counts, `constructor` ids, NaN base); loop 1 fixed all three. Tests 560 → 607. A reviewer deleted part of the main checkout's `node_modules` through a worktree junction; restored with `npm ci` and a rule added to `AGENTS.md`. Accepted leftovers: `reachesBase` in `limits.ts` assumes a target's count can't exceed its base max (latent; no case in the data); `effectiveLimit` doesn't clamp a negative base (none in the data).
  - Docs: `src/utils/README.md`, data-audit `SKILL.md` (`081384a`); `scripts/README.md` and `src/data/README.md` on the branch.

- [x] **6.10 Move Abilities below Composition & Wargear**
  - Owner request: in the unit detail view, Abilities pushed Composition and Wargear Options below the fold. Abilities is now the last section, rendered as a third accordion matching the two above it and defaulted open so nothing previously visible became hidden. Verified order: stat block → weapons → Unit Composition → Wargear Options → Abilities.

- [x] **6.11a Space Marine chapters as sub-factions** *(owner decision 2026-12-13; merged 2026-12-13)*
  - Black Templars, Blood Angels, Dark Angels, Deathwatch and Space Wolves left the faction list and became sub-factions of Space Marines (`Army.subFaction`, map in `src/data/subFactions.ts`, helpers in `src/utils/subFactions.ts`). A shared `FactionSelects` component gives New and Edit Army the order faction, sub-faction ("None" for a plain Space Marines army), detachment; a chapter army may pick the seven Space Marines detachments plus its own. Changing faction clears sub-faction and detachment; changing sub-faction clears a detachment that is no longer offered. Edit's detachment became a select that keeps an unlisted saved value. Armies saved or exported with a chapter as their faction are migrated on load and on import.
  - Review round 1 found the "Space Marines" test fixture leaking into every chapter picker (each total one high); the picker now matches the sub-faction exactly. QA confirmed every picker count (plain Space Marines 38/4/7/110, Black Templars 38/6/7/112, Blood Angels 52/4/7/122, Dark Angels 47/4/7/119, Deathwatch 39/5/6/108, Space Wolves 58/5/7/126; Orks and T'au unchanged), no stale roster when switching chapter in Edit, and migration of legacy armies on load and import. Two hand-edited-storage findings went to 6.16; the remaining chapters and Emperor's Children are 6.11b.

- [x] **6.11b Sub-factions: the remaining chapters and Emperor's Children** *(merged 2026-12-15)*
  - Ultramarines (16 own units), Imperial Fists (3), Iron Hands, Raven Guard, Salamanders and White Scars (2 each) are Space Marines sub-factions, with detachments from the "Detachment" group in the Space Marines catalogue. Emperor's Children is a standalone faction (29 units, 6 of them `*-crucible`; seven detachments). Ynnari not added: its catalogue declares itself obsolete. `composeChapterRoster` now stamps chapter units with the chapter name too. All other data byte-identical.
  - Tests: `chapterRoster.test.ts`, `subFactions.test.ts` (every faction and sub-faction has a data file). The parser's new `FACTION_CATALOGUES` entries are covered only by data-audit (the parser can't be imported yet).
  - Findings: the two Space Wolves "Wolf Guard Headtakers" are two BSData datasheets (the second's root link is commented "Crusade variant"); both kept, question to the owner. Several older hand-written detachment names aren't BSData names (noted in `src/data/README.md`). Changing an army's chapter in Edit Army keeps its units, including chapter units the new chapter can't take (existing behaviour; 6.19 stores each unit's roster).
  - Docs: `src/data/README.md`, `scripts/README.md` on the branch; data-audit baseline updated after merge.

- [x] **6.11c Duplicate datasheets shown once (investigation)** *(owner, 2026-12-16; read-only; findings committed 2026-12-16)*
  - Space Wolves has two "Wolf Guard Headtakers" datasheets, identical in our data apart from the id (BSData's root link to the second is commented "Crusade variant"). Both stay for now. Find friendlier ways to offer one, e.g. the parser drops a datasheet identical to another, or the picker lists identical datasheets once, and check all factions for other identical pairs.
  - Saved armies reference a datasheet by id, so every option must keep armies that hold a removed id loading (hydration re-links by name only when exactly one datasheet has that name). Report the options and a recommendation to the owner.
  - **Result:** that pair is the only one (all 34 rosters plus the composed chapter rosters; no other repeated or near-repeated names). Options: (a) the parser drops the identical datasheet (saves holding `-2` re-link by name, reported as relinked); (b) the picker lists identical datasheets once (no data or save change); (c) label both; (d) an alias map. Recommended: (b) now; (a) only if the owner wants one datasheet in the data. Findings: `tasks/designs/6.11c-duplicate-datasheets.md`. The owner's choice is under "Waiting on the owner".

- [x] **6.12 BUG (MAJOR): chapter factions shipped without the core Space Marine roster** *(merged 2026-12-13)*
  - Black Templars, Blood Angels, Dark Angels, Deathwatch and Space Wolves each shipped only their own datasheets, so their armies couldn't add Intercessors, Terminators or a basic Captain. Rather than copy the 3.4 MB base file into each chapter, `useFactionUnits` now composes a chapter's roster at load time: base `space-marines.json`, minus the units BSData hides for that chapter, plus the chapter's own units, which replace a base unit with the same id. `parse-bsdata.ts` generates the exclusions into `src/data/chapterOverlays.json` from the base catalogue's `instanceOf primary-catalogue` hide modifiers; `composeChapterRoster` (`src/utils/chapterRoster.ts`) stamps each unit with the chapter's faction name so the picker's faction filter keeps them.
  - Totals: Black Templars 163 (15 excluded, 20 own, 9 replacing base units), Blood Angels 185, Dark Angels 177, Deathwatch 158 (11 excluded, e.g. no Tactical or Scout Squad), Space Wolves 196. The 27 faction data files were unchanged.
  - QA: every picker category matched the composed data for all five chapters, Space Marines, Orks and T'au were unchanged, Black Templars same-id units showed the chapter's version, a Black Templars army priced, saved, exported and re-imported correctly, and rapid army and faction switching never showed a stale roster.

- [x] **6.13 BUG (MAJOR): T'au Empire never loads** *(found by 6.6 QA; merged 2026-12-13)*
  - `useFactionUnits.ts` turned `T'au Empire` into `t'au-empire`, but the data file is `t-au-empire.json`. New `getFactionDataSlug` in `unitUtils.ts` collapses every run of non-alphanumeric characters to one dash; a script confirmed all 27 `SUPPORTED_FACTIONS` resolve to a `factions-v3` file, and a runtime check showed T'au units in the picker.

- [x] **6.14 BUG (MAJOR): saved armies could be wiped on app start** *(found by 6.6 QA; merged 2026-12-13)*
  - `OpenForgeApp.tsx` saved `armies` on mount while the list was still the initial `[]`, before the load effect's `setArmies` applied, so every start briefly wrote `"[]"` over the stored roster. A crash or tab close in that window lost the data, and a second mount pass could read the `[]` back. A new `isLoaded` state, set at the end of the load effect, gates the save effect (state, not a ref, so the save can't run in the same commit as the load).
  - QA logged every `armies` write during load: on `main` the sequence was `"[]"` then the real data; on the fix only the real data. Ten reloads of a 55 KB roster were byte-identical, and create, edit, add-unit, delete and delete-all all persisted, including actions fired the instant the page loaded. The persistent wipe itself didn't reproduce on `main` in this build. Pre-existing findings (non-array stored values crash the app; two tabs overwrite each other) went to 6.16.

- [x] **6.15 Minimum unit size and small fixes** *(owner decision on minimum size 2026-12-13; merged 2026-12-13)*
  - A unit can never have 0 models: its minimum is the smallest model total among its point tiers (`getUnitMinModels`, `src/utils/unitUtils.ts`; ties go to the cheaper tier). The counters disable "−" at the floor (`applyModelGroupDelta`, moved out of `UnitDetailTab`), and load (`src/utils/unitNormalize.ts`, from `storedArmies.ts`) and import raise a smaller unit to its minimum by filling the smallest tier's groups, then recalculate `totalPoints`. That raise only logs a warning, no backup: an under-minimum count isn't a legal army, and its price doesn't change because units already priced at the next tier up. Before this, 60 units whose model groups all have a minimum of 0 could be clicked down to 0 and still cost their cheapest tier.
  - Import keeps exported unit ids and re-ids only duplicates (`ensureUniqueUnitIds`, from 6.16); a point tier with a bad count, no composition, 0 models or a non-finite price is dropped whole instead of leaving an unmatchable tier. The legacy `pointsTiers` path clamps counts (`{A:5.5, B:2}` no longer prices at the 10-model tier) and the legacy display is capped at 1000. Clicking the overlay that closes a unit's ⋮ menu no longer opens the unit; a duplicated Warlord is no longer a Warlord. Edit Army shows why it can't save (no detachment, no name, no faction) instead of silently doing nothing (`src/utils/armyForm.ts`).
  - Review checked every unit in all 27 factions: newly added units get exactly the composition and price they got on `main`; random click walks matched `main` except where `main` went below the minimum; simulated saved armies at or above their minimum didn't change on load; export and import kept every tier, including the seven units with a 0-point tier. QA drove the counters on 13 units through the real UI (every price matched its tier, the floor held under rapid clicking), the load and import repairs, the overlay, the Warlord copy and the Edit Army messages. Minor leftovers went to 6.18.

- [x] **6.16 Safe army storage and edit-modal follow-ups** *(from 6.7, 6.11a and 6.14 QA; merged 2026-12-13)*
  - Stored armies now load through `src/utils/storedArmies.ts`. A value that isn't a readable list (`{}`, `5`, `null`, `"x"`, bad JSON) used to crash the app or blank it; now the raw text is first copied to a new `armies-unreadable-backup-<ISO time>` key (an identical backup is reused, none is ever overwritten) and a notice names it. A readable list is kept army by army, and anything the loader has to drop or change in a way that loses information (a malformed army or unit, points that aren't a finite number ≥ 0, a category that isn't a list, an invalid `subFaction`) also triggers the backup and the notice. If the backup can't be written, the stored value is left untouched and saving is blocked until a reload or until another tab writes a readable list. Unknown army fields are kept. Legacy chapter factions migrate and duplicate unit ids are re-id'd (`ensureUniqueUnitIds`, `src/utils/armyUnitIds.ts`) silently, since nothing is lost. `formatFactionLabel` ignores an invalid sub-faction.
  - A failed save shows a dismissable notice (`DismissibleNotice.tsx`). A `storage` listener reloads the list from current storage when another tab writes, so a stale tab can no longer bring back an army the other tab deleted. `useArmyViewState` (`src/hooks/`) clears the Edit modal when the detail view opens, and closes the Edit modal or the detail view with a notice when another tab changes the list, so an edit can't land on the wrong army.
  - Review round 1 found a second unreadable load overwriting the first backup, the storage handler applying the event's value instead of current storage (two quick writes could clobber the newer), and detail-view edits able to land on a different army after a cross-tab reload. QA Pass 1 passed the brief (corrupt values, failed backups, quota errors, two tabs, ten byte-identical reloads; two same-named armies edit independently, ruling out the earlier "renamed the first" report) but found readable lists with bad entries trimmed and re-saved with no backup; loop 1 made those lossy loads back up and announce first. Follow-ups are in 6.18; the silent Edit save without a detachment went to 6.15.

- [x] **6.17 Army import/export via files** *(owner decision 2026-12-13; merged 2026-12-13)*
  - A "Download JSON" button next to Export JSON (`DownloadArmyButton.tsx`) saves exactly `serializeArmy(army)` as `application/json` through a Blob and an `<a download>`, revoking the URL after a second. `toArmyFileName` (`src/utils/armyFileName.ts`) names the file after the army: characters invalid on Windows or macOS become spaces, whitespace collapses, the name is cut to 100 characters without splitting emoji, one trailing `.json` is dropped, and empty, dot-only and reserved Windows device names (with or without an extension) fall back to `army.json`. The New Army import section gains a file picker (`ImportFileControl.tsx`) that fills the paste box, so a file is reviewed and imported through the same `parseAndValidateArmyJson` as pasted text. Files over `MAX_IMPORT_JSON_LENGTH` bytes (now exported from `armyIO.ts`) are refused before reading; empty files and read errors have their own messages; a request counter drops stale reads.
  - Review round 1 objected to building a string of up to 64 MB just to reuse paste's oversize message. QA Pass 1 confirmed downloads byte-identical to Export JSON and file import identical to paste, but the extra button pushed Edit out of the army header on phones (off-screen at 320 px); loop 1 let the header buttons wrap, put the download error on its own line, reported sizes in bytes, made the invalid-JSON message fit files too, and removed the temporary link even when the click throws. Left as is: the header buttons now always sit on a line below the title (the app is a narrow column even on desktop), and at 320 px a download error appears between the two button rows.

- [x] **6.18 Army list polish** *(owner decisions 2026-12-16; merged 2026-12-16)*
  - What changed: notices about saved armies keep their state in `OpenForgeApp` and render only above the Armies tab (`ArmiesNotices.tsx`), staying until dismissed. The Profile tab has a Backups section (`BackupsSection.tsx`; `listBackups`, `readBackup`, `deleteBackup` in `storedArmies.ts`, refusing non-backup keys) to download or delete each backup; never pruned. `ArmyHeaderCard` is readable in light mode, and an init script in `layout.tsx` sets the theme class before first paint (`ThemeContext` no longer writes its default before reading the stored theme), so `Header` and the shell use `dark:` variants. Import moved into `ImportArmyPanel.tsx`: it refuses a full list (`isArmyListFull`, `ARMY_LIMIT_MESSAGE` in `armyLimits.ts`) before and after the import and locks while importing. Points fields keep the typed text and validate on save (`parsePointsText`, `getPointsTextError`). `ensureUniqueUnitIds` re-ids blank ids. `compareUnitChoices` no longer crashes on a legacy unit whose `options` isn't an array. The view and the in-view Edit modal closing together give one notice (`describeArmyViewClose`).
  - Checked against current code first: hand-edited tiers and model groups no longer crash after 6.19 (units rebuild from data), and legacy `profiles` units don't reproduce (no data has them). Not built: showing readable armies read-only while saving is blocked needs a `readOnly` load outcome and a flag through about ten components; moved to 6.22.
  - Tests 505 → 560 (24 files), including `hostileLegacyUnits.test.ts` (23 cases), `armyUnitIds.test.ts` and the backup functions. QA Pass 1 PASS; its minor findings (duplicate alert at 10 armies, Clear All removing the old copy when the save is refused, which predates 6.18) went to 6.22.
  - Docs: `persistence.md`, `army-import.md`, `src/components/README.md`, `.agents/RUNBOOK.md` (`1f80020`); the two READMEs were also updated on the branch.

- [x] **6.19 Saved armies store references, not full copies** *(owner answers 2026-12-14; merged 2026-12-15 to 2026-12-16)*
  - What changed: armies are saved in `localStorage['armies-v2']` as `{ schemaVersion: 2, armies }`, each unit only its choices (`datasheetId`, `roster`, `name`, composition, options, quantity, warlord; no prices). Load is async and rebuilds units from faction data (`rosterLoader.ts`, `storedArmyHydration.ts`, `storedArmyShape.ts`); missing datasheets become 0-point stubs. The old `armies` key migrates once and is removed only when every choice carried over, else kept with a "Delete old copy" button. Armies have stable ids (`armyId.ts`), and the view and Edit modal follow them by id. Export is a reference file (`format: 'openforge-army'`); import (`armyImport.ts`) reads it and old full-copy files.
  - Why: full copies cost up to about 500 KB per Space Marines army, so ten armies could exceed the browser's roughly 5 MB limit (found by 6.9a QA). A stored army is now about 4 KB whatever the faction.
  - Checks: the parts are a (roster loader), b (ids), c (pure modules), d (storage), e (import and export) and f (docs). Startup with 10 big-faction armies took about 2 s on the dev server, so all armies still load up front. Accepted: an edit made while another tab's save is reloading is replaced by it; a count above a unit's maximum is clamped silently in migration, as the old loader did.
  - Docs: `.claude/rules/persistence.md` and `army-import.md` rewritten, `.agents/AGENTS.md` §3, the `src/utils`, `src/components` and `src/data` READMEs. Minor findings went to 6.18.

- [x] **6.20 Storage full: undo and warn** *(owner decision 2026-12-14; merged 2026-12-15)*
  - A refused save goes back to the last saved list and says the change was undone and that exporting or deleting frees space (`runSave` in `src/utils/saveOutcome.ts`). The re-run after a revert writes nothing, so no loops and no overwrite of another tab's newer save. A dismissible early warning at 80% of an estimated 5M characters (`storageUsage.ts`). `fakeStorage.ts` is the shared test fake, with a `quota` option.
  - Tests: `saveOutcome.test.ts`, `storageUsage.test.ts`, a quota test in `storedArmies.test.ts`.
  - Findings: the limit comment in `storageUsage.ts` mixes "5 MiB of UTF-16" with "5.2M characters" (to 7.10). Accepted: a browser that can read but never write storage now undoes every change (it is effectively full); a cross-tab load clears the revert warning, since the screen then matches storage. QA saw a 52M-character quota in the app's own browser pane, so the notice there can read "52.4M of an estimated 5M".
  - Docs: `.claude/rules/persistence.md` (undo, early warning, test fake); `src/utils/README.md` on the branch.

- [x] **6.21 4,000-point ceiling on any army** *(owner decision 2026-12-14; merged 2026-12-15)*
  - `ARMY_POINTS_CEILING = 4000` in `src/utils/armyLimits.ts`. A change is refused when the new total is above 4,000 and above the current one, so an army already over can shrink, not grow. The forms and import refuse a limit above 4,000; import also refuses units totalling above 4,000 after repricing. `ArmyDetailTab` checks in each handler and in each updater, and shows a `CeilingAlert` banner. Saved armies load unchanged. `Max Point Tester` is 2,500 points.
  - Tests: `armyLimits.test.ts`, `armyForm.test.ts`, `armyIO.test.ts` additions (114 tests).
  - Low findings routed to 7.10: the banner survives a delete or warlord change; a burst of clicks in one tick is refused without a banner (no breach); the stale "no upper bound, 200,000" comment in `unitUtils.ts`.
  - Docs: `.claude/rules/points-and-unit-size.md` (new "Army ceiling" rule) and `army-import.md` (`323f7b9`); READMEs updated on the branch.

---

## Phase 7 — Process & Infrastructure (completed tasks)

- [x] **7.1 CI workflow** *(2026-12-13)*
  - `.github/workflows/ci.yml`: on pull requests to `main` and on pushes to `main` and `task-**` branches, runs `npm ci`, `npx tsc --noEmit`, `npx next lint` and `npm run build` on `ubuntu-latest` with Node 22 (`permissions: contents: read`, superseded runs cancelled).
  - Push triggers on `task-**` were added beyond the original spec (pull requests only) so task branches get a CI result while PR enforcement (7.2) is still blocked.
  - Review noted that lint warnings don't fail the job; that became 7.6.

- [x] **7.3 Take `geminiUnitInterfacesExample.ts` out of the build** *(2026-12-13)*
  - Moved unchanged (100% rename) to `docs/archive/geminiUnitInterfacesExample.ts.txt`, so `tsc` and the build no longer compile it. Nothing imported it. Older docs that name the root path are left as history.

- [x] **7.4 Split oversized components** *(merged 2026-12-13)*
  - `ArmyDetailTab.tsx` went from 730 to about 280 lines and `UnitDetailTab.tsx` from 446 to 157, split into `ArmyTopBar`, `ArmyHeaderCard`, `WarlordWarningBanner`, `ExportArmyControl`, `CategorySection`, `AvailableUnitRow`, `ArmyUnitRow`, `UnitStatsCard`, `StatGrid`, `UnitCompositionSection`, `ModelGroupCounter`, `UnitWargearSection` and `UnitAbilitiesSection`, with the category-to-role mapping moved to `src/utils/armyCategories.ts`. No behaviour change: QA compared the same seeded armies on `main` and the branch and found identical text and markup. Five components are still over the ~150-line guideline (listed in `AGENTS.md`).

- [x] **7.5 Verify role wiring in a fresh session** *(2026-12-13, orchestrator only, no code)*
  - A fresh orchestrator session identified its role from `CLAUDE.md` and `.agents/ORCHESTRATOR.md`, and `openforge-implementer`, `openforge-reviewer` and `openforge-qa` were listed as agent types.
  - A Haiku `general-purpose` sub-agent told nothing about its role, with no tools, reported that its context contained `CLAUDE.md` (it quoted the first heading) and the memory index (it quoted the first entry, which tells sub-agents to ignore the orchestrator notes). It said it was "not certain" but believed it was a sub-agent, and that the orchestrator-only memory notes did not apply to it.
  - Outcome: sub-agents do receive `CLAUDE.md` and do not adopt the orchestrator's notes. The role line in every brief stays mandatory anyway, since the unbriefed probe was unsure of its role (`ORCHESTRATOR.md`, Briefing).

- [x] **7.6 Make lint warnings fail CI** *(merged 2026-12-13)*
  - `next lint` exits 0 on warnings, so a new `any` passed CI. The one baseline warning was an unneeded `activePhase as any` in `useBattleModeRules` (`BattleModeTab.tsx`): the `'All'` early return already narrows `activePhase` to `GamePhase`, the element type of `rule.phase`, so the cast was dropped with no runtime change. CI now runs `npx next lint --max-warnings 0`; the runbook and reviewer agent no longer mention a baseline warning.

- [x] **7.7 Agent skills** *(owner request 2026-12-14; merged 2026-12-14)*
  - Procedures moved out of `.agents/ORCHESTRATOR.md` (278 → 212 lines; every rule and section number kept) into project skills in `.claude/skills/`, named by audience because Claude Code only finds skills one folder deep: `orchestrator-brief` (agent type, model tier, brief templates, checking reports), `orchestrator-worktree`, `orchestrator-review-gate`, `orchestrator-qa-loop` (four-artifact loop, scope-note template), `orchestrator-merge`, and `reviewer-checklist`. Script skills: `data-audit` (integrity, per-unit diff, parser reproducibility, import round trip, BSData lookup; shared by review, QA and parser implementers), `qa-browser-harness` (storage snapshot and exact restore that leaves `theme` alone, seeding, file picks, download capture, storage-full stub), and `of-git.mjs` / `worktree.mjs` behind the merge and worktree skills. Agent definitions: `openforge-reviewer` preloads `reviewer-checklist`; `openforge-qa` preloads `qa-browser-harness` and has no Skill tool; `openforge-implementer` has no Skill tool and reads skill files by path when a brief names one.
  - Why: QA and review agents spent 140–220K tokens a run rebuilding the same harness and data scripts, and the orchestrator retyped the merge, archive and worktree sequences by hand for every task.
  - Checks: 7.7b review caught `restore()` rewriting `theme` while reporting it unchanged; 7.7c review caught that `--skip-ci` could merge a stale local branch and then delete the remote branch with unmerged commits (now the remote is deleted only once it is contained in the pushed merge). 7.7a's review planted 12 defects (all caught) and a one-byte output change (caught). 7.7a and 7.7c were merged with `of-git.mjs merge`, and this entry was written with `of-git.mjs archive`. Probes: a fresh `openforge-qa` had the harness and no Skill tool; a fresh implementer had no Skill tool; three of four reviewers started after the definition change had the checklist (the first, started seconds after the change, didn't).
  - Accepted leftovers (low): `repro-check.mjs` leaves its temp folder after a failed run (documented in the skill); `setInput` accepts non-input elements that expose `value`; `merge` deletes the local branch with `-d` even when it keeps the remote one.

- [x] **7.8 Parser docs next to the parser** *(docs, 2026-12-15)*
  - `src/data/README.md` was both the data's description and the parser's manual. Split: a new `scripts/README.md` (pipeline steps and the functions doing them, what the parser models and doesn't, `--validate`, `data-audit` checks, tests) and the data README (files, unit and wargear shape, chapter rosters, gotchas, the wargear gaps for 6.9b under Known data issues). `scripts/CLAUDE.md` imports both.
  - Recorded a fact the next parser task needs: `parse-bsdata.ts` exports nothing and runs a full parse when loaded, so tests require moving the touched helpers into a side-effect-free module first, with `repro-check.mjs` proving identical output.
  - Docs: `scripts/README.md` (new), `scripts/CLAUDE.md`, `src/data/README.md`, root `README.md`.

- [x] **7.10 Code comments and small gaps found by the doc audit** *(verified 2026-12-15; merged 2026-12-16)*
  - Stale comments fixed. Malformed point tiers are skipped (`getUsableTiers`), so `composition: null` no longer crashes pricing. Import turns a negative army `points` into 0 with a warning and a negative or non-finite unit `basePoints` into 0. The 6.21 ceiling banner clears on delete and Make Warlord. Blocked storage no longer crashes startup (`src/utils/browserStorage.ts`, `getBrowserStorage`). `ArmyCard` is light in light mode.
  - Tests: three todos made real plus extras in `unitUtils.test.ts`, `armyIO.test.ts` additions, `browserStorage.test.ts` (213 tests).
  - Not done, to 6.18: `Header.tsx` keeps its `useTheme()` ternary (the `dark` class is set by an effect after first paint, so `dark:` variants would flash a light header); `ArmyHeaderCard.tsx` still has conflicting colour classes and stays dark in light mode.
  - Docs: `.claude/rules/army-import.md` and `persistence.md` updated after merge; READMEs on the branch.

- [x] **7.11 Unit tests with Vitest** *(owner decisions 2026-12-14 and 2026-12-15; merged 2026-12-15)*
  - Vitest 5 (`vitest.config.mts`, `npm test` = `vitest run`), a CI Test step between lint and build, and `npm test` in `of-git.mjs merge`'s default checks. First tests, next to the code: `storedArmies.test.ts` (parse, load and save with a fake `Storage`, backups, quota, `theme` untouched), `unitUtils.test.ts` (tier pricing incl. a real Intercessor Squad, minimum size, ceiling, counter bounds) and `armyIO.test.ts` (rejection, size cap before parsing, round trip, hostile input): 84 tests plus 3 `it.todo`.
  - Why: 6.19 changes the stored format and needs tests first; the owner then made tests mandatory for every logic change (AGENTS.md §6, reviewer checklist, ORCHESTRATOR.md §7, brief templates).
  - Checks: the implementer and the reviewer each broke a guarantee on purpose (pricing, points clamping, import size cap) and a test failed every time. The todos record a confirmed crash on a point tier with `composition: null`, routed to 7.10. `@types/node` went from `^20` to `^22.20.8`, since `npm ci` refused Vitest's peer range although a local `npm install` had accepted it.
  - Docs: `.agents/AGENTS.md` §6, `.agents/ORCHESTRATOR.md`, `.agents/RUNBOOK.md`, both agent definitions, the brief, review-gate, reviewer-checklist and merge skills, and the `src/utils`, `src/components` and `src/data` READMEs.

- [x] **7.11b Strengthen the 7.11 tests** *(review follow-up; merged 2026-12-15)*
  - The 7.11 merge review hadn't read `storedArmies.test.ts` and `armyIO.test.ts` in full; the owner asked for that gap to be closed. A full read found tests weaker than their names: the `__proto__` test couldn't fail, "accepts text exactly at the limit" never showed acceptance, nothing tested that an existing backup is never overwritten, and the backup-first order was unobserved.
  - Now: exact own keys and prototypes for sanitised `composition` and `modelGroups`; a valid file of exactly `MAX_IMPORT_JSON_LENGTH`; a fake-timer test that a colliding backup goes to `-2`; an ordered write log in the fake `Storage` (also recording `removeItem` and `clear`, so `theme` is checked against all writes); raw `1e999`, error messages, points 0, 1.5 and `MAX_SAFE_INTEGER + 1`, malformed `modelGroups`, `pointTiers`, `composition` and `abilities`. Test files only: 89 tests, 3 todo.
  - Found along the way: import keeps a negative unit `basePoints` (routed to 7.10).
  - Docs: no change needed.

- [x] **8.00 Wargear by model type, every item a counter** *(was 6.9d; owner 2026-12-17; merged 2026-12-17)*
  - The unit screen now follows model types, not BSData's loadout groups: one block per type with its model counter, every item once with a count, checkboxes for a one-model leader, as in the official app's Infernus Squad screen. The data carries `typeId` / `typeName` (8.02); the type layer in `src/utils/` is a view over schema-v3 per-loadout state whose clicks move models between a type's loadout groups, with the 6.9c engine as the only judge (8.03); the screen is 8.04. Design: `tasks/designs/8.00-wargear-by-model-type.md`.
  - The owner's display questions Q1–Q3 were asked on 2026-12-17 and are still open; the work follows the recommended answers, each changeable in one place (Q1/Q2: `ITEM_PRESENTATION` in `WargearItemRow.tsx`; Q3: `MODEL_TYPE_OVERRIDES` in `scripts/bsdata/modelTypes.ts`).
  - Docs: `.claude/rules/points-and-unit-size.md` (the type header is the screen's enforcer; type-layer files in `paths:`), `src/data/README.md`, `src/components/README.md` (`ce2a204`); `src/utils/README.md`, `src/components/README.md`, `src/data/README.md` and `scripts/README.md` were also updated on the branches.

## Batch 5 — tasks 8.xx (completed tasks)

- [x] **8.01 Design for wargear by model type** *(owner 2026-12-17; read-only, design committed 2026-12-17)*
  - `tasks/designs/8.00-wargear-by-model-type.md`. A model type is the ModelGroups that share a BSData Unit profile and a model name once the loadout tail is removed, plus two refinements. That turns 2,887 groups into 2,067 types: 244 units merge something, and 328 have several types. The rule goes in the parser as optional `typeId` and `typeName` fields. Saved armies stay schema v3, and the screen is a view over the per-loadout state that edits by moving models. 8.40 is absorbed. The subtasks became 8.02 data, 8.03 logic and 8.04 screen.
  - Why: the owner wants the official app's screen, one block per model type with every item once (Decisions, "Wargear uses counters", refined 2026-12-17). A schema v4 would not be unique for 42 types, and 6.9c limit refs cross types in 14 units, so keeping the group state as the truth is both safer and smaller.
  - Checks: the orchestrator re-ran every count, and found two errors. The design said `category` is read by no app logic, but `getDisplayStats` reads it, so it isn't re-derived. The skill's 134 units with modifiers was really 133 at every commit since 6.9c. Three display questions went to the owner (Waiting on the owner, Q1 to Q3).
  - Docs: `.claude/skills/data-audit/SKILL.md` (133).

- [x] **8.02 Model types in the data** *(merged 2026-12-17)*
  - `scripts/bsdata/modelTypes.ts` (`assignModelTypes`, `stemOf`, `isLoadoutNamed`, the empty `MODEL_TYPE_OVERRIDES` table), called from `buildUnit` in `scripts/parse-bsdata.ts` after the point tiers. `RawModelEntry.profile` carries the BSData Unit profile each statline came from. Every ModelGroup in `factions-v3` now has `typeId` and `typeName` (`src/types/army.ts`): 2,887 groups form 2,067 types; 244 units merge something.
  - Why: the 8.00 screen shows one block per model type (design `tasks/designs/8.00-wargear-by-model-type.md` §1); the parser has the profile names a runtime rule would lack.
  - Checks: the orchestrator stripped the two keys and compared all 34 files with `main` (0 differences), re-ran `repro-check` (byte-identical) and the tests three times. The reviewer re-ran the parser with a strict loadout-name test (0 partition changes, 11 names, worse in 9). QA hunted wrong types over every unit (0 members with different stats, slugs clean), round-tripped every unit, and hydrated and saved a stored army byte-identically.
  - Follow-ups: loadout tails left in 13 type names and Indomitor Kill Team's duplicate name (8.04); "Chaos Terminators" in some factions but "Chaos Terminator" in others (9.32); real-data test timeouts (8.03).

- [x] **8.03 Model-type logic** *(merged 2026-12-17)*
  - New in `src/utils/`: `modelTypes.ts` (types, kinds, base member), `typeItems.ts` (items by normalised name, classes, providers, label items), `typeFindings.ts` (structured warnings and the "no new violation" judge), `typeWargear.ts` (the type view with each click's side effects; `changeTypeItem`, `changeTypeCount`, `changeTypeWargear`), `typeWarnings.ts`, `unitTypeWargear.ts` (wrappers on army units), and `moveModel` in `unitUtils.ts`. No component, data or storage change (schema v3).
  - Rules: the engine judges every limit; an item click never changes a type's total or the price; a multi-model click never makes a violation new or worse; clean first (a click changes no other option or label item when the data allows, otherwise the view lists what it brings along); one-model types return exactly what `changeWargear` returns (cascades warned, as today; design §4); picks on a type's empty members are pruned at its next click (orchestrator's decision, filling a gap in the design).
  - Checks: a property test walks every real unit (half from old-save states) with a brute-force search for clicks the greedy search misses (0 strict misses in four kinds); a parity test compares the new warnings with today's over about 50,000 over-limit states; type-edited units round-trip through storage, export and import unchanged. The orchestrator checked that every warning-free composition today's counters reach is reached by type clicks for Inquisitorial Agents, Hearthkyn Warriors, Sternguard, Chosen, Storm Guardians and Battle Sisters.
  - Findings found on the way: `moveModel` now refuses a count outside `getPotentialBounds` (Sword Brethren: two stacked "+1" limits give a potential maximum of 1; `applyModelGroupDelta` has the same clamp, Parking Lot); Raptors' 10-model tier lists 14 models (9.32); junk stored `wargear` passes through some clicks, as it does today (Parking Lot); screen notes went to 8.04.

- [x] **8.04 The wargear screen by model type** *(merged 2026-12-17)*
  - The unit screen of a unit with model groups has one "Models and Wargear" section with a block per model type (`UnitModelsSection`, `WargearTypeBlock`, `WargearItemRow`, `WargearEffectNote`): the header counter (pool `− n +`, fixed number, optional-single checkbox, none for one model), "Default Wargear", every item once with its count, and the one-model choice groups (`WargearGroupBlock`). Bundled clicks say what they bring along; every disabled button says why (`typeReasons.ts`); a type no click can reach is shown dimmed by name. The stats card has one statline per type (`typeLabels.ts`, " (2)" for Indomitor Kill Team [Legends]); the roster line counts by type and its badge counts `getUnitTypeWarnings`. `ModelGroupCounter`, `WargearModelGroupBlock` and `UnitWargearSection` are deleted; legacy units keep `UnitCompositionSection`. Schema v3 unchanged.
  - Q1 and Q2 were still open: built on the recommended answers (fixed and default items as counters with both buttons disabled and a reason), mapped in one place (`ITEM_PRESENTATION` in `WargearItemRow.tsx`).
  - QA covered Infernus, Sternguard at 5, 9 and 10, Battle Sisters, Storm Guardians' bundled Flamer, Corsair Voidscarred's Shade Runner, vehicles, characters, old per-loadout saves (shown unclamped, warnings matching the badge), keyboard and accessible names, 390 px, export and import, duplicate, warlord and the datasheet-unavailable stand-in. Screenshots for the owner (Infernus, Sternguard, Battle Sisters with picks): light and dark are identical because the unit screen stays dark in the light theme (9.10).
  - Follow-ups: Cadian Command Squad's fresh "Choose a laspistol" warning, pre-existing in the old engine too (8.11); five types no click can reach, which look like tier or composition data (9.32); `unitWargear.ts`, `unitWarnings.ts` and `getModelGroupCounterState` have no screen caller left (Parking Lot).

- [x] **8.10 Leader wargear follows the datasheet rules** *(was 6.9e; owner 2026-12-17; last subtask 8.12 merged 2026-12-17)*
  - Two subtasks: 8.11 audited all 1,524 one-model types against BSData (`tasks/designs/8.10-leader-wargear-rules.md`) and 8.12 applied the faithful parser fixes A, C and D (`6dee4bf`).
  - Changes that need an owner ruling (option bundles Q4, per-model caps Q5, Sister Superior bolt pistol Q6, option-min defaults Q7) stay under Waiting on the owner in `tasks/tasks.md` and become their own tasks once answered.
  - Docs: `scripts/README.md` and `src/data/README.md` on the 8.12 branch; `.claude/skills/data-audit/SKILL.md` (`52cc308`, `factions-v3/` baseline size 21.7 MB).

- [x] **8.11 Leader wargear audit** *(read-only; design committed 2026-12-17)*
  - `tasks/designs/8.10-leader-wargear-rules.md`, with CSVs next to it. **The parser reads every one-model type's group `min` / `max`, option caps and BSData defaults faithfully:** 0 of 1,227 groups and 0 of 3,767 options disagree.
  - **Where the data differs from what a player expects:**
    - 99 required choices with no usable default in 89 fresh units, Cadian Command Squad among them: BSData gives the group no default;
    - option bundles whose inner choices aren't offered (Captain, Lieutenant, Watch Sergeant; 19 one-model rows);
    - cross-group lockouts inside bundles and per-model item caps the data can't express (Hive Tyrant cannons, Necrons Overlord orb and arrow, Chaos champions);
    - 59 equipped-and-offered pairs: 33 slot-crossing by design, 13 wrong (an in-group `min 1` read as carried gear), 5 optional-addition duplicates, 4 Sister Superior bolt pistols (owner).
  - 8.12 takes changes A, C and D. B, E and F, the Sister Superior pairs and the 14-leader sample wait for the owner.

- [x] **8.12 Leader wargear fixes** *(merged 2026-12-17)*
  - `scripts/bsdata/wargear.ts` (`buildWargear`, `addMandatoryLinks`), `scripts/bsdata/common.ts` and `scripts/parse-bsdata.ts` apply changes A (required groups without a usable default take the sole choice matching the group's name as slug: 29 groups including Cadian Command Squad and Rogal Dorn's cannons), C (group mandatory links with a cancelled min or a group default are no longer duplicated as carried gear: 11 of 13 pairs; Gladiator Valiant and Tankbustas Boss Nob wait for change B) and D (optional 0/1 groups offering an unreplaced carried item make it their default and `replaces`: Chaos Rhino x3, Repressor [Legends], Ethereal). `src/data/factions-v3/` regenerated (37 units changed, `modelGroups` only).
  - Why: eliminated false "Choose ..." warnings and duplicate carried/offered wargear on one-model leaders and vehicles without inventing unverified datasheet rules.
  - Checks: review APPROVE (zero findings; `integrity.mjs` 0 across 23 checks, `repro-check.mjs` 35/35 byte-identical, `import-roundtrip.ts` 1,653/0, `diff-units.mjs --outside modelGroups` 0; exhaustive script over all 1,653 units confirmed fresh units with warnings dropped 89 -> 64 and total warnings 99 -> 70 with 0 new warnings; `typeFindings.parity.test.ts` "Choose" floor moved `states/25` -> `states/30` reflecting 1,885/49,590 = 3.8%); orchestrator re-ran `tsc`, `next lint --max-warnings 0`, `npm test` (960 passed), `integrity.mjs`, `diff-units.mjs`, and a browser smoke on Cadian Command Squad, Chaos Rhino and Wolf Guard Pack Leader [Legends].
  - Follow-ups: Death Guard Chaos Rhino duplicate Combi-bolter routed to 9.32; B/E/F/Sister Superior wait for the owner.
  - Docs: `scripts/README.md` and `src/data/README.md` on the branch; `.claude/skills/data-audit/SKILL.md` in `52cc308`.

- [x] **8.20 Unit picker lists identical datasheets once** *(was 6.11d; owner decision 2026-12-17, option b of 6.11c; merged 2026-12-17)*
  - `dedupeIdenticalDatasheets` (`src/utils/uniqueDatasheets.ts`), memoised per roster in `useFactionUnits`, leaves out a datasheet identical to an earlier one apart from its top-level `id`. Space Wolves' Wolf Guard Headtakers shows once. The roster, saves, hydration and export are unchanged, so either id still loads.
  - A census test over all 34 rosters pins the one pair and fails if new data adds another (deliberately: a new pair should be noticed).
  - Docs: `src/utils/README.md` and `src/components/README.md` on the branch; `src/data/README.md` "Known data issues" in the archive commit.

- [x] **8.31 Read-only list while saving is blocked** *(from 6.18; merged 2026-12-17)*
  - A load whose lossy data can't be backed up now returns the readable armies with `LoadOutcome.readOnly` and `saveBlocked` (`readOnlyOutcome` in `storedArmies.ts`), for `armies-v2` and legacy data. The list shows them with a status line. The four list actions and Profile's destructive actions are off, and `guardArmiesSetter` (`readOnlyList.ts`) drops every screen `setArmies`. Other blocked loads are unchanged.
  - QA forced the state with real quota exhaustion and found no defect above minor. Storage unavailable couldn't be simulated in the browser; unit tests cover it.
  - Follow-ups (8.32):
    - an all-junk store shows the read-only line over an empty list;
    - Profile's disabled buttons explain themselves only by tooltip;
    - an army screen or modal open before read-only returns when read-only clears.
  - Docs: `.claude/rules/persistence.md`, `src/utils/README.md` and `src/components/README.md` on the branch; no further change needed.

- [x] **8.40 Swap models in a fixed-size unit** *(was 6.23; owner decision 2026-12-17 on the automatic swap; absorbed by 8.00, 2026-12-17)*
  - The problem: in Battle Sisters Squad (10 models, one tier) and Sternguard at 10 models, the special and heavy weapon models can't be reached, because "−" stops at the unit minimum and "+" stops at the ceiling (`applyModelGroupDelta`).
  - Absorbed: under 8.00 an item's "+" moves one model from the type's plain loadout group into the item's group (design §3.5, §8). That is the owner's automatic swap, and the group counters go away with 8.04. Battle Sisters at 10 and Sternguard at 10 are 8.03's tests and 8.04's QA cases.

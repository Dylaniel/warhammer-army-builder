# OpenForge — Task Archive

> Completed, verified tasks moved out of [`tasks.md`](tasks.md) to keep the live list short. Entries are kept verbatim as history: file names, line numbers and status notes inside them describe the codebase **at the time**, not today.
> **Design files moved on 2026-12-23.** Entries below still say `tasks/designs/`. 6.19 and 8.00 are now in `designs/`, shortened; 6.9c, 8.10, 10.10, 10.20 and 10.40 are in `tasks/taskImplDesign/`; 6.11c, 9.10 and 10.30 were deleted. All of them are in git as they were at commit `284fe24`.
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
| 8.30 Storage and form follow-ups | `00d8ed8` (last subtask, 8.32) | Two subtasks: 8.31 read-only list (`c6bd788`) and 8.32 storage/form fixes (`00d8ed8`), each reviewed and QA'd (see their rows). |
| 8.31 Read-only list while saving is blocked | `c6bd788` | Review APPROVE (Sonnet, high; every storage writer traced; five lows, two routed to 8.32). QA Pass 1 (Sonnet) PASS: real quota exhaustion; the readable v2 and legacy armies shown read-only; buttons forced enabled still changed nothing; storage byte-identical; the unchanged blocked cases held; leaving read-only resumed saving; 8.20 picker smoke passed. Three minor findings went to 8.32. CI green on `784b938`. |
| 8.32 Small storage and form fixes | `00d8ed8` | Review REQUEST_CHANGES (3 findings fixed in `d4043fc`), re-review APPROVE (Hydrogen, high; 1 low line-count note fixed in `7f8d67f`); QA Pass 1 (Hydrogen, headless Chrome CDP) PASS across all 7 scenarios (refused save, failing `removeItem`, `schemaVersion: 999` `saveBlocked`, all-junk stores, real quota `readOnly`, cross-tab screen close/reopen, 10-army single alert, blank name); 2 minor observations routed to Parking Lot; CI green on `d4043fc`. |
| 8.40 Swap models in a fixed-size unit | no merge: absorbed by 8.00, 2026-12-17 | Not built on its own: 8.00's design makes every item change a move between loadout groups, which is this swap. Its cases are 8.03 tests and 8.04 QA checks. |
| 8.50 Doc-check script for `orchestrator-doc-sync` | `b93d964` | Review APPROVE (Hydrogen, high; 2 low edge-case findings on `globToRegex` and `./` basename fallback, accepted); QA not required; CI green on `95678c8`. |
| 9.00 Army source field and all-armies file | `ad3bdb9` (last subtask, 9.02; 9.01 `b022345`) | Two subtasks, each reviewed and QA'd (see 9.01 and 9.02 rows); doc-sync `217dfee`; real accounts remain out of scope. |
| 9.01 Army source field | `b022345` | Review APPROVE (Hydrogen, high; 3 doc-sync lows deferred to post-9.02 doc-sync); QA Pass 1 PASS (Hydrogen, headless Chrome CDP: 66/66 + 6/6 checks across create/edit/clear, reload, export/import v3–v5 & legacy, migration, read-only, cross-tab, XSS, 390×844 overflow); CI green on `d5ca4a4`. |
| 9.02 All armies in one file | `ad3bdb9` | Review REQUEST_CHANGES (4 findings), fixed, 2nd REQUEST_CHANGES (`BLOCK` on `ImportAllArmiesPanel` `refs.current` identity), owner approved Option 1 narrow fix (`38324cf`), fresh re-review APPROVE (2 low findings: README `saveBlocked` wording fixed in doc-sync, blank `armyName` prefix test accepted); QA Pass 1 PASS (Hydrogen, headless Chrome CDP: Download/Copy/fallback, consecutive imports, rapid click, capacity 7+4/7+3/10/11, hostile/cross-format inputs, `readOnly`/`saveBlocked`, real quota revert suppressing success and showing `saveError` on Profile, 390×844 light/dark overflow); CI green on `38324cf`. |
| 9.10 UI refresh: a more appealing, less blocky look | `d0d0869` (last subtask, 9.14b; 9.12 `1c17b79`, 9.13 `388315b`, 9.14a `662a190`) | Five subtasks (9.11 design only + 9.12–9.14b UI-only): every code subtask reviewed APPROVE with zero findings and CI green; live `390×844` light/dark screenshots verified across every screen and delivered in `9.10-ui-refresh-screenshots.md`. |
| 9.11 Choose a look | no merge: design only; `tasks/designs/9.10-ui-refresh.md` | Captured all 8 current screens (16 light/dark PNGs), rendered 3 round-1 directions (A–C), 4 round-2 variations off A (`A1`–`A4`), and 8 combined-preview PNGs; owner chose Original A base + A2 canvas + A1 bordered Delete + A4 emerald New Army/Add + A1/A4 outlined gold points pills (gray at `0`), bottom pill tabs, and approved splitting `9.14` into `9.14a`/`9.14b`. |
| 9.12 Shared styles | `1c17b79` | Review APPROVE (zero findings; all 66 `of.*` light/dark hex tokens verified verbatim against `tasks/designs/9.10-ui-refresh.md`); UI-only, no tests required; CI green on `9562d80`. |
| 9.13 Tabs and app frame | `388315b` | Review APPROVE (zero findings); light/dark screenshots PASS (`9.13-{light,dark,notices-light,notices-dark}.png`, `390×844`, 0 overflow, 0 page errors); UI-only, no tests required; CI green on `2d96028`. |
| 9.14a List, Modals, Profile & Reference | `662a190` | Review APPROVE (zero findings; zero logic changes); light/dark screenshots PASS (10 PNGs at `390×844`, 0 overflow, `formOv: false`, 0 page errors; `FactionSelects` 8 px modal overflow fixed); UI-only, no tests required; CI green on `30f9a7f`. |
| 9.14b Army, Unit & Battle Mode | `d0d0869` | Review APPROVE (zero findings; zero logic changes, `style={{` only in `OpenForgeApp.tsx`); live `390×844` light/dark screenshots PASS (8 PNGs: light-mode accordions genuinely light, AA disabled contrast, non-overlapping opaque sticky bars, single-line `PointsBadge`, 0 overflow); UI-only, no tests required; CI green on `f7387ec`. |
| 9.20 Soft army composition warnings | `39c5b49` | Review APPROVE (zero findings); Browser QA Pass 1 PASS (0 defects across all 12 scenarios: empty/no-warlord/valid transitions, Rule of 3 & Rule of 6 boundaries, multi-warning bulleted banner in light/dark at `390×844`, non-blocking actions, reload persistence, `missingDatasheet` stand-ins & blank-name fallback, 0 console/page errors); 16 new Vitest tests; CI green on `606098f`. |
| 9.30 10th edition data check-up | `751b378` (9.31) + `9.32` read-only report | Two subtasks: `9.31` pinned and safeguarded `raw-data/` (`52914f2`, `2026-06-24`; review APPROVE, QA Pass 1 PASS 19/19); `9.32` audited all 1,653 units against `raw-data/` and wrote `warhammerEditionData/docs/9.32-10th-edition-data-audit.md` with 4 follow-up parser tasks in the Parking Lot. |
| 9.31 Keep the BSData snapshot safe | `751b378` | Review APPROVE (Hydrogen, high; 1 low 76-char commit-summary note accepted); QA Pass 1 PASS (Hydrogen, script/CLI: 19/19 temp-dir checks incl. junctions, read-only `.git` pack swaps, local bare repo clones, `EACCES`/`EPERM` recovery, and `repro-check` 35/35 identical); CI green on `e9aa3e3`. |
| 9.32 The data audit | no merge: read-only; `warhammerEditionData/docs/9.32-10th-edition-data-audit.md` | `data-audit` baseline clean (`integrity` 0 across 1,653 units, `repro-check` 35/35 identical with 7/7 known validate errors, `import-roundtrip` 1,653/0 failures); confirmed all 6 known oddities + caught World Eaters `Khorne Berzerkers` missing all 9–19 followers and World Eaters `Chaos Rhino` sharing the DG duplicate `Combi-bolter`; 4 parser follow-ups routed to Parking Lot. |
| 9.40 10th edition BSData parser fixes | `bc0d108` (last subtask, `9.43`; `9.41` `ad7ba4e`, `9.42` `6f903c9`) | Three subtasks resolving all three functional parser bugs from `9.32` (58 / 86 / 2 units changed; 48 test files / 1,087 tests; `integrity` 0, `repro-check` 35/35, `import-roundtrip` 1,653/0); each reviewed `APPROVE`, QA Pass 1 verified with 0 defects, and CI green; doc-sync `ca9915b`. Cosmetic item #4 (`7` cross-faction `typeName` variants) stays in Parking Lot. |
| 9.41 Unconstrained model bounds and missing follower `Unit` profiles | `ad7ba4e` | Review APPROVE (Hydrogen, high; 0 findings; exhaustive scan confirmed 0 dropped `type="model"` entries and 0 diffs outside `modelGroups,pointTiers`); QA Pass 1 PASS (Hydrogen, high; 10/10 browser + roundtrip + reload criteria, 0 defects, 0 console/page errors; pre-existing Grot Tanks dual-weapon UI note routed to Parking Lot); CI green on `d19416d`. |
| 9.42 Hierarchical group bounds and `[1..1]` upgrade composition wrappers | `6f903c9` | Review APPROVE (Hydrogen, high; 1 low doc-sync note for `scripts/README.md` deferred to post-`9.43` doc sync; 2,011/2,011 tiers valid, 0 diffs outside `modelGroups,pointTiers`, 0 `limitModifiers` regressions across 14 choice units); QA Pass 1 PASS (Hydrogen, high; 11/11 browser + roundtrip + reload + corrupt-storage criteria, 0 defects, 0 errors; 2 pre-existing `limits.ts` wrapper-pool notes routed to Parking Lot); CI green on `837e42e`. |
| 9.43 Death Guard & World Eaters `Chaos Rhino` duplicate `Combi-bolter` | `bc0d108` | Review APPROVE (Hydrogen, high; 2 low notes: doc-sync addressed in `ca9915b` + unused `perModels` defensive-guard symmetry note); QA Pass 1 verified with 0 `9.43` defects (2 mis-specified brief criteria matched pre-existing `wargearSelection.ts` and `ImportArmyPanel.tsx` behavior; `[0..1]` default-unselect routed to Parking Lot); strictly 2 units changed (`modelGroups` only); CI green on `cd39040`. |
| 10.00 Where 11th edition data and rules come from | no merge: read-only; `05a266c` | Verified against `github/dmca` `2026-11-12-warhammer.md` (37 BSData repos), `api.github.com/orgs/BSData` (404), `40k-rules.warhammer-community.com` v1.7 (30 factions), and repo files; design `warhammerEditionData/docs/10.00-11th-data-sources.md`. |
| 10.10 Army construction in 11th vs what the app models | no merge: read-only; `05a266c` | Verified against Core Rules v1.7 (`19`, `24.22`, `24.34`, `25.01–25.04`), Update Log v1.7, and 13 cached MFM v1.7 files (156 detachments, 743 units, 296 scaling, 457 enhancements / 69 Upgrade); design `tasks/designs/10.10-11th-army-construction.md`. |
| 10.20 Datasheets, unit sizes, points and wargear in 11th | no merge: read-only; `05a266c` | Verified against Core Rules v1.7 (`02`, `04`, `24`) and all 13 cached MFM v1.7 files (743 units: 296 scaling, 63 paid wargear / 93 lines, 172 Leader, 48 Support, `InSv` 7th stat); design `tasks/designs/10.20-11th-datasheets-wargear.md`. |
| 10.30 Rules text in the app | no merge: read-only; `05a266c` | Verified against Core Rules v1.7 (`01–25`: 37 Core Abilities, 10 Core Stratagems), Update Log v1.7, and live `factions-v3/` census (1,653 units / 31,044 abilities / 0 phase-tagged); design `tasks/designs/10.30-11th-rules-text.md`. |
| 10.40 Edition architecture | no merge: read-only; `05a266c` | Verified all hardcoded 10th paths/caches/components across `src/` and `.claude/skills/data-audit/`; design `tasks/designs/10.40-edition-architecture.md`. |
| 10.50 Write batch 8 | docs only, 2026-12-19 | Synthesized `tasks/designs/10.00`–`10.40` into Batch 8 (`11.00–11.60`, ending with 11th datasheet & wargear hydration) in `tasks/tasks.md` and surfaced 9 consolidated owner questions; stopped for owner approval before starting Batch 8. |
| 11.00 Edition architecture, storage v6 & edition toggle | `7baef02`, `ee881b1`, `efd6be8` | All three subtasks approved by fresh reviewers; browser QA PASS on 11.02 and 11.03, no loops; CI green on `efd6be8`. |
| 11.01 Edition type, registry & 10th-edition extraction | `7baef02` | APPROVE (2 low: one fixed by 11.02, one in its brief); QA not required; 1,654 units, 34 rosters and 1,500 generated armies identical to main; CI green on `b747289`. |
| 11.02 Editions in saves, imports and roster loading (schema 6) | `ee881b1` | REQUEST_CHANGES (picker hook untested), fixed, then APPROVE by a fresh reviewer (1 low, to 11.03); QA PASS in the browser, no loops; 1,654 units and 1,500 generated armies identical to main; CI green on `c2b2d08`. |
| 11.03 Edition toggle on the Armies tab | `efd6be8` | APPROVE (4 low), a polish pass, then APPROVE of it (2 low, accepted); QA PASS at 390x844 in light and dark, no loops (3 minor, to 11.60); CI green on `3123e98`. |
| 11.10 Per-edition Reference tab and Battle Mode rules | `64781db` | Done through 11.11 and 11.12; see their rows. |
| 11.11 Per-edition Reference data and edition switcher | `38046c3` | Three REQUEST_CHANGES for 11th wording only, then the owner chose the fixes; every entry re-checked against the core rules, APPROVE by a fresh reviewer (4 low, applied word for word); no QA, screen checked at 390 px in light and dark; CI green on `d9fd7ed`. |
| 11.12 Battle Mode rules by phase | `64781db` | REQUEST_CHANGES (held objectives hidden outside the Command phase), fixed, APPROVE by a fresh reviewer (3 low); all 369 distinct texts that get a phase read twice; no QA, screens checked at 390 px in both editions; CI green on `1e2d4ca`. |
| 11.20 Datasheet cards and paid wargear for the 11th edition | `30ff7bf`, `12e7f21` | Both subtasks approved by fresh reviewers; browser QA of 11.22 PASS; doc sync. |
| 11.21 11th fields on datasheet cards | `30ff7bf` | APPROVE (4 low); the layout fix after the screenshot check, APPROVE by a fresh reviewer (3 low); QA not required; screen check at 390 px, light and dark; 1,653 units rendered as before; CI green on `32eb2fb`. |
| 11.22 Paid wargear prices | `12e7f21` | REQUEST_CHANGES (a charged copy not shown, a wrong comment, a test gap), fixed, APPROVE by a fresh reviewer (1 low); QA passed on Pass 1 (1 minor); 1,653 units unchanged; CI green on `97c19a1`. |
| 11.53 Capture the 11th-edition sources into the private data repo | `e58290c` (in `Dylaniel/warhammerEditionData`) | No review agent or browser QA: capture only, no code or parsing. Checked by the orchestrator over all 865 files: 864/864 SHA-256 matches on the committed blobs, 648/648 git blob ids match the two GitHub sources, 551 JSON files parse, 30/30 official factions present; GitHub's copy confirmed after the push. |
| 11.54 11th source readers and id matching | `24b0569` (data repo `6750c3c`) | REQUEST_CHANGES (weapons of added models lost), fixed, then APPROVE by a fresh reviewer; data QA FAIL (abilities written as objects lost on 618 units), PASS after loop 1; CI green on `196c23c`. |
| 11.55 11th unit files: first two factions | `7ffc7c3` (data repo `01dfd86`) | BLOCK (missing tests), re-scoped, APPROVE; after QA: REQUEST_CHANGES (limits 40kdc states in places the format did not read), then APPROVE by a fresh reviewer; data QA FAIL (report misled on wargear), FAIL (five units said to have swaps that do not exist), PASS after loop 2 of 2; CI green on `64c237f`. |
| 12.00 Context cleanup (12.01, 12.02) | `2089e16` (data repo `d89414e`) | 12.01: review APPROVE, no revision round, five low findings (three fixed, two in `parking-lot.md`); QA not required; CI green on `345a4fe`. 12.02: docs only. |
| 13.00 Project-level guards, `npm run verify` | `c6941cb` | Review APPROVE after one revision round (7 findings: 1 high, 1 medium, 5 low, all fixed); QA not required; CI green on `9111016`. |
| 13.10 Claude Code and Antigravity hooks | `cd427e6` | Review APPROVE after three rounds (the third allowed by the owner); tests and notes from the live trial added afterwards, no logic change; QA not required; live trials in Antigravity (practice copy) and Claude Code; CI green on `a95ffa3`. |
| 13.20 One definition for the repeated lists | `b8f4723` | Review APPROVE, no revision round (6,336 cases against `main`, 0 differences; one low comment finding accepted); QA PASS, no loops (1,297 cases against `main`, plus the running app); CI green on `6e7bbd7`. |
| 13.30 A machine-checked schema for unit data | `436131e` | Review APPROVE after one revision round (3 findings: 1 high, 2 low, all fixed); one new low finding fixed before merge; QA not required; CI green on `8c22126`. |
| 13.40 A command that prints one unit from any source | data repo `7c73b0f` | Review APPROVE after one revision round (11 findings: 4 high, 2 medium, 5 low, all fixed); two new low findings fixed before merge; QA not required; 38 `node --test` tests pass (the data repo has no CI). |
| 14.00 Remove unused tools from context | `a00070c` | Review APPROVE (Haiku), no findings, no revision round; QA not required; CI green on `cad7b7a`. |
| 14.10 A code outline command | `6166a15` | Review REQUEST_CHANGES (Sonnet; 2 medium, 5 low), all fixed, fresh re-review APPROVE (4 low, in `parking-lot.md`); QA not required; CI green on `e65d2da`. |
| 15.00 Remove the code that only read old saves | `5e9f1ce` | REQUEST_CHANGES (one stale rules line, 2 low), fixed, then APPROVE; QA PASS in pass 1; CI green on `6fd24ce`. |
| 15.01 Old full-copy saves and files | `5e9f1ce` | Merged with 15.00. |
| 15.02 Old unit fields | `5e9f1ce` | Merged with 15.00. |
| 15.10 Trim the save and export format (schema version 5) | `5ceb016` | APPROVE (1 low, recorded in `persistence.md`); QA PASS in pass 1; CI green on `bbfa60c`. |
| 16.00 Lost price steps (Harlequin Troupe and 18 more units) | `1fce085` | REQUEST_CHANGES (1 unlisted gap, 1 weak test, 2 low), fixed, then APPROVE; QA PASS in pass 1; CI green on `4ade9b9`. |
| 16.10 Printed starting weapons (61 units) | `bc2ce32` | APPROVE (5 low, two counts fixed); QA PASS in pass 1; CI green on `1725ad0`. |
| 16.20 A block for each named model (12 units) | `9d844eb` | APPROVE (2 low); QA PASS in pass 1; CI green on `1d91bd9`. |
| 18.00 Own units for Chaos Daemons and both Knights factions | `d940b56` | APPROVE (2 low, parked); QA PASS in pass 1; CI green on `2910b6e`. |
| 19.00 Both halves of a weapon that shoots and fights (77 units) | `b8d41be` | APPROVE (1 low, a comment); QA PASS in pass 1; CI green on `c1b84fb`. |
| 19.10 Only a unit's own abilities, and all of them (882 units) | `30a733d` | REQUEST_CHANGES (missing tests), then APPROVE; QA FAIL in pass 1, PASS in loop 1; CI green on `3848a08`. |
| 19.20 Two missing units (Hand of the Archon, X-101) | `1e2e019` | APPROVE (2 low, one fixed in the QA loop, one in the doc sync); QA FAIL in pass 1, PASS in loop 1; CI green on `be4b761`. |
| 19.30 Two weapon numbers BSData has wrong | `b301e8d` | REQUEST_CHANGES (1 medium, 7 low), then APPROVE (2 low); QA PASS in pass 1; CI green on `cacca7f`. |
| 20.00 Design for the [Crucible] characters | `2fa663d` | Design only: written by a design sub-agent, checked by the orchestrator against the page, the BSData files and the code; the owner agreed to the screen on 2026-12-24. |
| 20.10 [Crucible] characters: choosing the picks | `1defe28` | REQUEST_CHANGES (1 high, settled by the owner's rule on old saves; 4 low, fixed), then APPROVE (3 low, to 20.20); QA PASS in pass 1 with a doubt that proved a rule fault, fixed, PASS in loop 1; CI green on `4ef66e6`. |
| 20.40 Two small screen changes | `692cfbb` | APPROVE, two low notes that need no change; no QA (UI only), looked at by the orchestrator at 390 px; CI green on `e498d3a`. |
| 21.60 Full audit of 10th edition against print | `c8adcfc` | Report only; end check of ten findings (nine held, one corrected) and five clean units. |
| 21.70 A permanent print check | `c16c940` | REQUEST_CHANGES (17 findings; app half 3 low), then BLOCK (1 medium, 2 low); re-scoped, then APPROVE twice (code, then lists); QA failed pass 1 and both loops, each time on less, then PASS in one more round the owner allowed; app half PASS; CI green on `193ac27`. |
| 22.00 Weapon skill on the 10th edition cards | `a3458a0` | APPROVE, no findings; QA PASS in pass 1; CI green on `4cd1efa`. |
| 22.10 Weapon keywords on the 10th edition cards | `85c6f58` | APPROVE, two low notes that need no change; QA PASS in pass 1; CI green on `2973161`. |
| 22.20 Ask before a delete that loses work | `79c54d5` | APPROVE three times (first version, pop-up, final look), low notes only; QA: the first version failed pass 1 and was replaced on the owner's design, whose behaviour passed, and the final look was measured in all four places; CI green on `97cd0e4`. |
| 22.30 More room in the army form; "source" becomes a note | `0148454` | APPROVE, two low notes that need no change; QA PASS in pass 1; CI green on `fe74616`. |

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

- [x] **8.30 Storage and form follow-ups** *(was 6.22; from 6.18, 2026-12-16; last subtask 8.32 merged 2026-12-17)*
  - Two subtasks completed: 8.31 (`c6bd788`) added the read-only list when a lossy save cannot be backed up, and 8.32 (`00d8ed8`) finished the seven storage, read-only, and form fixes.
  - Docs: `.claude/rules/persistence.md`, `src/utils/README.md` and `src/components/README.md` on the branches; `src/components/README.md` line count and CSS note synced in `7f8d67f`.

- [x] **8.31 Read-only list while saving is blocked** *(from 6.18; merged 2026-12-17)*
  - A load whose lossy data can't be backed up now returns the readable armies with `LoadOutcome.readOnly` and `saveBlocked` (`readOnlyOutcome` in `storedArmies.ts`), for `armies-v2` and legacy data. The list shows them with a status line. The four list actions and Profile's destructive actions are off, and `guardArmiesSetter` (`readOnlyList.ts`) drops every screen `setArmies`. Other blocked loads are unchanged.
  - QA forced the state with real quota exhaustion and found no defect above minor. Storage unavailable couldn't be simulated in the browser; unit tests cover it.
  - Follow-ups (8.32):
    - an all-junk store shows the read-only line over an empty list;
    - Profile's disabled buttons explain themselves only by tooltip;
    - an army screen or modal open before read-only returns when read-only clears.
  - Docs: `.claude/rules/persistence.md`, `src/utils/README.md` and `src/components/README.md` on the branch; no further change needed.

- [x] **8.32 Small storage and form fixes** *(merged 2026-12-17)*
  - Storage & read-only fixes: `unbackedUpOutcome` (`storedArmies.ts`) keeps an all-junk store with failed backup as a plain empty blocked load (`readOnly: false`); `settleOldCopyRequest` and `settleAfterSave` (`saveOutcome.ts`, `OpenForgeApp.tsx`) remove the retained legacy `armies` copy only after an empty list is saved and surface delete failures as `oldCopyError` on `ProfileTab.tsx`; `listPermissions(readOnly, saveBlocked)`, `profileLockNotice`, `clearAllDisabledReason` and `shouldCloseScreens` (`readOnlyList.ts`) disable Clear All with a visible status line when `saveBlocked`, add the visible read-only status line on Profile, and close open army/modal screens in `OpenForgeTab.tsx` when read-only turns on.
  - Form & CSS fixes: `NewArmyModal.tsx` uses `getArmyFormError` (refusing whitespace-only names) and passes `duplicateOf` to `ImportArmyPanel.tsx` so the 10-army limit alert shows once; dead `body.dark`/`body.light` rules removed from `src/styles/globals.css`.
  - Checks: review REQUEST_CHANGES (3 findings: swallowed `oldCopyError`, empty-list check, `saveBlocked` Clear All) fixed in `d4043fc` with unit tests (`saveOutcome.test.ts`, `readOnlyList.test.ts`, `storedArmies.test.ts`), then re-review APPROVE (`7f8d67f` fixed `NewArmyModal.tsx` 154-line doc note); browser QA (Hydrogen, headless Chrome CDP) PASS across all 7 scenarios (real Chrome quota, failing `removeItem`, `schemaVersion: 999`, all-junk stores, cross-tab screen close/reopen, 10-army alert, blank name; 0 unhandled JS exceptions). Note: `storage` unavailable (`getBrowserStorage` returning `null`) remains covered by unit tests rather than browser simulation.
  - Follow-ups: minor modal/notice cleanups (untrimmed names, `NewArmyModal` native `<select required>`, stale `loadNotice` after Clear All) routed to Parking Lot.
  - Docs: `.claude/rules/persistence.md`, `src/utils/README.md` and `src/components/README.md` on the branch, plus `7f8d67f`.

- [x] **8.40 Swap models in a fixed-size unit** *(was 6.23; owner decision 2026-12-17 on the automatic swap; absorbed by 8.00, 2026-12-17)*
  - The problem: in Battle Sisters Squad (10 models, one tier) and Sternguard at 10 models, the special and heavy weapon models can't be reached, because "−" stops at the unit minimum and "+" stops at the ceiling (`applyModelGroupDelta`).
  - Absorbed: under 8.00 an item's "+" moves one model from the type's plain loadout group into the item's group (design §3.5, §8). That is the owner's automatic swap, and the group counters go away with 8.04. Battle Sisters at 10 and Sternguard at 10 are 8.03's tests and 8.04's QA cases.

- [x] **8.50 Doc-check script for `orchestrator-doc-sync`** *(was 7.9; merged 2026-12-17)*
  - Added `.claude/skills/orchestrator-doc-sync/scripts/doc-check.mjs` (read-only Node 22 ESM, stdlib only) with `refs` (active-doc backticked paths, symbols, `CLAUDE.md` `@` imports, `ALLOW_REFS`), `rules` (`.claude/rules/*.md` `paths:` glob coverage and rule-body files missing from `paths:`), `map <files...>` (folder `README.md` / `CLAUDE.md`, matching rules, skills, other mentions/exports), and `sizes` (informational 200/120/40 targets plus `.claude/skills` vs `.agents/skills` stub parity).
  - Added 13 Vitest tests in `.claude/skills/orchestrator-doc-sync/scripts/doc-check.test.mjs`, wired `'.claude/skills/**/*.test.mjs'` into `vitest.config.mts`, and updated `.claude/skills/orchestrator-doc-sync/SKILL.md`.
  - Checks: review APPROVE (Hydrogen, high; `tsc`, `next lint --max-warnings 0`, forced ESLint on `.claude/` dotfiles + Prettier, and `npm test` 44 files / 992 passed; two low findings accepted: `globToRegex` `[!...]` / nested `{...}` globs, and `resolvePathCandidates` stripping `./` before bare-basename fallback); CI green on `95678c8`.
  - Docs: running `doc-check.mjs` after merge caught 1 broken test-example ref (`src/utils/README.md`) and 4 rule-body files missing from `paths:` (`army-import.md`, `persistence.md`, `points-and-unit-size.md`); all fixed in `4c9de98` (`refs`, `rules`, and `sizes` parity all exit 0).

- [x] **9.00 Army source field and all-armies file** *(was 6.24; merged 2026-12-19)*
  - Completed both subtasks: **9.01** optional plain-text `source` on armies (`b022345`, `ARMIES_SCHEMA_VERSION` bumped 3 → 4, `sanitizeArmySource`, `applyArmyEdit`, `ArmySourceField`) and **9.02** all-armies single-file export/import (`ad3bdb9`, `openforge-armies` envelope, `ExportAllArmiesControl`, `ImportAllArmiesPanel`, batch hydration/validation/capacity checks).
  - Real accounts stay out of scope (Project facts: no accounts or server).
  - Docs: `src/utils/README.md`, `src/components/README.md`, `.claude/rules/persistence.md`, `.claude/rules/army-import.md` (`217dfee`).

- [x] **9.01 Army source field** *(merged 2026-12-17)*
  - Added optional plain-text `source?: string` on `Army` (`src/types/army.ts`) and `StoredArmy` (`src/types/storedArmy.ts`), bumped `ARMIES_SCHEMA_VERSION` from `3` to `4` (v1–v3 read cleanly as a no-op; v5 refused as newer), and added `sanitizeArmySource` + `'source'` in `KNOWN_ARMY_FIELDS` (`src/utils/storedArmyShape.ts`) with support across `storedArmyHydration.ts`, `storedArmies.ts`, `armyIO.ts`, and `armyImport.ts`.
  - Added `applyArmyEdit` (`src/utils/armyForm.ts`, removing `source` cleanly when cleared), `src/components/ArmySourceField.tsx`, form wiring in `NewArmyModal.tsx` and `EditArmyModal.tsx`, and `Source:` display on `ArmyCard` (`OpenForgeTab.tsx`) and `ArmyHeaderCard.tsx`.
  - Checks: review APPROVE (Hydrogen, high; 3 doc-sync lows deferred to post-9.02 doc-sync); `npm test` (44 files / 1,006 passed), `import-roundtrip.ts` (1,653 units / 0 failures); browser QA Pass 1 PASS (Hydrogen, headless Chrome CDP, 0 defects in scope).
  - Follow-ups: `FactionSelects.tsx` disabled `#detachment` `<select>` lacks `min-w-0` (8px inner row overflow at 390×844 in `NewArmyModal`), routed to `9.14`.
  - Docs: deferred to `9.00` doc-sync after `9.02` merges.

- [x] **9.02 All armies in one file** *(merged 2026-12-19, `ad3bdb9`)*
  - Added single-file export and import for all saved armies (`openforge-armies` reference envelope, `schemaVersion: 4`, deterministic UTC filename `toAllArmiesFileName`) in `src/utils/armyIO.ts` (`ARMIES_FILE_FORMAT`, `toExportableStoredArmy`, `serializeAllArmies`, `parseAndValidateArmiesJson`), `src/utils/armyFileName.ts`, `src/utils/armyLimits.ts` (`getArmiesImportLimitError`, `appendImportedArmies`), and `src/utils/armyImport.ts` (`importAllArmies`, `formatImportedArmyLabel`).
  - Added `src/components/ExportAllArmiesControl.tsx` (Download All JSON and Copy All JSON with textarea fallback; stays enabled in `readOnly`/`saveBlocked`) and `src/components/ImportAllArmiesPanel.tsx` (collapsible panel using `ImportFileControl`, `listPermissions`, live `refs.current` identity across `await`, and save-revert `saveError` alert suppressing green status) wired through `ProfileTab.tsx` and `OpenForgeApp.tsx`.
  - Tests added/extended in `src/utils/armyIO.test.ts`, `src/utils/armyImport.test.ts`, `src/utils/armyLimits.test.ts`, and `src/utils/armyFileName.test.ts`.
  - Review round 1 caught save-revert UX, an `as Army[]` cast, blank `armyName` `("")` prefixes, and README gaps; re-review caught a `refs.current` object-replacement bug introduced during the fix pass (`BLOCK`); owner approved Option 1 narrow fix (`38324cf`), fresh re-review returned `APPROVE` (2 low findings: `src/components/README.md` `saveBlocked` wording fixed in `217dfee`, direct `formatArmyPrefix` blank-name test accepted). Browser QA Pass 1 returned `PASS` with 0 defects (46 files / 1,035 tests on merge).
  - Docs: synced in `217dfee` (see 9.00 entry).

- [x] **9.10 UI refresh: a more appealing, less blocky look** *(merged `d0d0869`, 2026-12-19)*
  - Subtasks: `9.11` (design spec `tasks/designs/9.10-ui-refresh.md`), `9.12` (`1c17b79`, shared tokens & 5 primitives), `9.13` (`388315b`, tabs & app frame), `9.14a` (`662a190`, list, modals, profile & reference), `9.14b` (`d0d0869`, army, unit & battle mode).
  - Absorbed the light-theme accordion fix, AA light-mode disabled-control contrast fix, `FactionSelects` 8 px modal overflow fix, wrapped points badges, scrolled unit header overlap, and legacy inline `boxShadow` / `BottomNavigation` style removals.
  - UI-only (no new tests required). Review APPROVE (0 findings on every code subtask); live `390×844` light/dark screenshots verified across all screens; `doc-check.mjs` clean (`refs=0`, `rules=0`, `sizes=0`).
  - Docs: `src/components/README.md` (updated component map, `AccordionCard` note, inline-style rule, and exact `wc -l` counts) and `tasks/designs/9.10-ui-refresh.md`.

- [x] **9.11 Choose a look** *(design only; completed 2026-12-19)*
  - Captured all 8 current OpenForge screens in light and dark at `390×844`, confirming dark-stuck unit accordions in light mode, `pts` badge wrapping, scrolled unit header overlap, and theme-blind inline `BottomNavigation` blocks.
  - Explored 3 round-1 directions (A–C), 4 high-separation round-2 variations off A (`A1`–`A4`), and an 8-PNG combined preview across Army List, Army Detail, Unit Detail, and Profile.
  - Owner locked in `tasks/designs/9.10-ui-refresh.md`: Original A base + A2 canvas (`zinc-200`/`zinc-950`) + A1 bordered Delete + A4 emerald `+ New Army`/category `+` + A1/A4 outlined gold point counters (muted gray at `0`, red over limit), docked bottom pill tabs, and splitting `9.14` into `9.14a` and `9.14b`.
  - Docs: `tasks/designs/9.10-ui-refresh.md` added; `tasks/tasks.md` updated with `9.14a`/`9.14b`.

- [x] **9.12 Shared styles** *(UI-only; merged 2026-12-19, `1c17b79`)*
  - Added semantic `of.*` light/dark color tokens (66 keys), `borderRadius` (`card: '14px'`, `control: '10px'`), and `boxShadow` (`card`, `card-dark`) to `tailwind.config.js` matching `tasks/designs/9.10-ui-refresh.md`.
  - Added 5 shared UI primitives in `src/components/`: `SurfaceCard.tsx` (30 lines), `AccordionCard.tsx` (63 lines), `ActionButton.tsx` (50 lines), `PointsBadge.tsx` (41 lines — outlined gold non-zero, neutral gray `0`, red `overLimit`), and `StepperButton.tsx` (38 lines), with WCAG AA `of-disabled-*` light contrast.
  - Review returned `APPROVE` with zero findings (46 test files / 1,035 tests, `tsc`, `next lint --max-warnings 0`, `doc-check.mjs refs`, and CI green on `9562d80`).
  - Docs: `src/components/README.md` updated in the branch.

- [x] **9.13 Tabs and app frame** *(UI-only; merged 2026-12-19, `388315b`)*
  - Restyled `OpenForgeApp.tsx` (324 lines <= 326) with A2 canvas (`of-canvas`/`of-canvas-dark`), `of-banner`, and neutral desktop backdrop while preserving the 390×844 4-row grid and `<main>` scrolling.
  - Restyled `Header.tsx` (18 lines) with surface bar, primary mark, and `10th Ed` pill; rebuilt `BottomNavigation.tsx` (73 lines) as docked pill tabs (`Reference`, `Armies`, `Profile`) dropping all inline color/radius styles and mouse handlers; restyled `ArmiesNotices.tsx` (`of-warning-*`) and `DismissibleNotice.tsx` (A1 `of-danger-*`, `type="button"`).
  - Review returned `APPROVE` with zero findings; live light/dark screenshots at `390×844` verified crisp theming, zero horizontal overflow, and zero page errors; CI green on `2d96028`.
  - Docs: `src/components/README.md` updated in the branch.

- [x] **9.14a List, Modals, Profile & Reference** *(UI-only; merged 2026-12-19, `662a190`)*
  - Restyled 12 components with `of.*` tokens and shared primitives (`SurfaceCard`, `ActionButton`, `PointsBadge`): `OpenForgeTab.tsx` (253 lines), `NewArmyModal.tsx` (142), `EditArmyModal.tsx` (129), `FactionSelects.tsx` (added `min-w-0` fixing the 8 px modal overflow from `9.01` QA), `ArmySourceField.tsx`, `ImportArmyPanel.tsx` (152), `ImportFileControl.tsx`, `ProfileTab.tsx` (188, pure Tailwind theme toggle), `ExportAllArmiesControl.tsx` (115), `ImportAllArmiesPanel.tsx` (148, logic untouched), `BackupsSection.tsx` (143), and `ReferenceTab.tsx` (rules text verbatim).
  - Removed legacy inline styles from `ArmyCard`, `EditArmyModal`, and `ProfileTab`'s theme toggle; fixed `pts` badge wrapping on `ArmyCard` with outlined gold non-zero / muted gray `0` / red over-limit `PointsBadge`.
  - Review returned `APPROVE` with zero findings; live light/dark screenshots (10 PNGs at `390×844`) verified zero overflow (`formOv: false`), zero page errors, and crisp theming; CI green on `30f9a7f`.
  - Docs: `src/components/README.md` updated in the branch.

- [x] **9.14b Army, Unit & Battle Mode** *(merged `d0d0869`, 2026-12-19)*
  - Restyled all 21 Army Detail, Unit Detail, and Battle Mode components with `of.*` semantic tokens and shared primitives (`SurfaceCard`, `AccordionCard`, `ActionButton`, `PointsBadge`, `StepperButton`), fixing dark-stuck light-theme accordions, WCAG AA light-mode disabled-control contrast, scrolled `UnitDetailTab` header overlap, wrapped `ArmyUnitRow` points pills, and removing the last legacy inline `boxShadow` on `ArmyHeaderCard`.
  - All capped files shrunk (`ArmyDetailTab` 335, `BattleModeTab` 206, `WargearTypeBlock` 187, `UnitDetailTab` 157). UI-only (no new tests required). Review APPROVE (0 findings); live `390×844` light/dark screenshots verified; CI green on `f7387ec`.
  - Minor non-blocking polish notes routed to the Parking Lot (`NewArmyModal` placeholder truncation, sticky bar 16 px side padding inside `<main>`, `UnitStatsCard` `D6+1` spacing, missing `favicon.ico`).

- [x] **9.20 Soft army composition warnings** *(merged `39c5b49`, 2026-12-19)*
  - Added `src/utils/armyCompositionWarnings.ts` (`getArmyCompositionWarnings`, delegating Warlord check to unchanged `getWarlordStatus` and reusing `CATEGORIES` from `armyUnitIds.ts`) with 16 Vitest tests (`armyCompositionWarnings.test.ts`): missing Character/Warlord, missing Battleline, and 10th ed Rule of 3 / Rule of 6 datasheet copy limits (non-blocking, prototype-safe, non-mutating).
  - Updated `WarlordWarningBanner` to show one compact inline warning or a heading + bulleted list for 2+ warnings inside a single `role="status"` banner using `of-warning-*` tokens. `ArmyDetailTab.tsx` held at 335 lines.
  - Review APPROVE (0 findings); Browser QA Pass 1 PASS (0 defects, all 12 scenarios incl. light/dark `390×844` screenshots, reload persistence, and `missingDatasheet` stand-ins); CI green on `606098f`.
  - Docs: `src/utils/README.md`, `src/components/README.md`.

- [x] **9.30 10th edition data check-up** *(completed 2026-12-19)*
  - Subtasks: `9.31` (`751b378`, safeguarded `scripts/fetch-data.js` and documented pinned `raw-data/` commit `52914f2`) and `9.32` (read-only audit report `warhammerEditionData/docs/9.32-10th-edition-data-audit.md`).
  - Confirmed what can and cannot be verified against final 10th edition upstream data (post-2026-06-24 BSData commits / final GW MFM PDFs unavailable) and spun out 4 concrete parser follow-ups into the Parking Lot.
  - Docs: `warhammerEditionData/docs/9.32-10th-edition-data-audit.md`, `scripts/README.md` (updated in `9.31`).

- [x] **9.31 Keep the BSData snapshot safe** *(merged 2026-12-17)*
  - Refactored `scripts/fetch-data.js` to export `fetchData` and `hasBsdataFiles` (CLI behind `if (require.main === module)`), refuse symlink/junction `targetDir`, clone via `execFileSync` into a sibling `.raw-data-fetch-*` directory, verify `.cat`/`.gst` files exist before swapping via `.raw-data-old-*` (restoring backup on rename failure and warning rather than failing if backup cleanup hits locked files), and preserve existing `targetDir` untouched on any clone failure.
  - Added 7 temp-dir tests in `scripts/fetch-data.test.ts` (including a real local `git init` clone and Windows junction refusal) and recorded the pinned `raw-data/` commit (`52914f259d4e509379fc653e3b13d2e38edb102e` / `52914f2`, 2026-06-24, `"Fixes #7405"`) in `scripts/README.md`.
  - Checks: review APPROVE (Hydrogen, high; 1 low commit-length note accepted); QA Pass 1 PASS (Hydrogen, 19/19 adversarial temp-dir checks + `repro-check.mjs` 35/35 identical and 7 known validate errors); CI green on `e9aa3e3`.
  - Docs: `scripts/README.md` updated on the branch; verified via `doc-check.mjs` after merge.

- [x] **9.32 The data audit** *(read-only, 2026-12-19; report: `warhammerEditionData/docs/9.32-10th-edition-data-audit.md`)*
  - `data-audit` scripts clean on `main` (`1ebf205`): `integrity.mjs` (`34` files, `1653` units, all active checks `0`), `repro-check.mjs` (`35/35` byte-identical, `7/7` known validate errors), `import-roundtrip.ts` (`1653/0` failures, `0` changed fields).
  - Documented snapshot currency (`raw-data/` at `52914f2`, `2026-06-24`; 11th ed launched `2026-06-20`; BSData GitHub repos reportedly hit by GW DMCA takedown in Nov 2026, so post-June-24 upstream commits cannot be confirmed without live sources).
  - Audited all 6 known oddities + full-dataset XML/JSON scans: Bug A (`37` unconstrained model entries under `max > 1`, incl. `Strike Squad` `3m`, `Purifier Squad`, `Grot Tanks [Legends]`), Bug B (`33` units / `26` unambiguous exceeding direct BSData top-level max, incl. `Raptors` `14m`, `Death Korps of Krieg` `36m`, and the 5 unreachable `isUnavailableType` types), new critical catch (World Eaters `Khorne Berzerkers` missing 9–19 followers due to omitted `Unit` profile), duplicate `Combi-bolter` in both Death Guard & World Eaters `Chaos Rhino`, and `7` normalized cross-faction singular/plural/case `typeName` collisions.
  - Spun 4 follow-up parser fix tasks into the Parking Lot (no data or parser edits in `9.32`).

- [x] **9.40 10th edition BSData parser fixes** *(completed 2026-12-19; last subtask `9.43` merged `bc0d108`)*
  - Subtasks: `9.41` (`ad7ba4e`, 58 units), `9.42` (`6f903c9`, 86 units), and `9.43` (`bc0d108`, 2 units) fixed all three functional parser bugs documented in `warhammerEditionData/docs/9.32-10th-edition-data-audit.md`.
  - Final baselines after `9.43`: 34 faction files, 1,653 units, 2,879 model groups, 2,074 model types, 2,011/2,011 valid `pointTiers`, 48 test files / 1,087 tests passing, `integrity.mjs` all 24 active checks `0`, `repro-check.mjs` 35/35 identical (`7/7` known validate errors), `import-roundtrip.ts` 1,653/0 failures, `doc-check.mjs` clean (`refs`, `rules`, `sizes` exit `0`).
  - Cosmetic item #4 (`7` cross-faction `typeName` plural/case variants) remains in the Parking Lot to protect saved-army `typeId` stability.
  - Docs: `scripts/README.md` and `src/data/README.md` synced in `ca9915b`.

- [x] **9.41 Unconstrained model bounds and missing follower `Unit` profiles** *(merged 2026-12-19)*
  - Pure refactor commit `1db3c36` extracted `collectModelEntries`, `StatSource`, `RawModelEntry`, `ptsCostOf`, `statsFromProfile`, `characteristics`, `UNIT_PROFILE`, `CostModifier`, `gatherModifiers`, `readCostModifiers`, `costAtTotal`, `compositionFor`, and `computeSquadBounds` into side-effect-free `scripts/bsdata/modelEntries.ts` (`repro-check.mjs` 35/35 byte-identical).
  - Fix commit `d19416d` added `modelEntryBounds` (scoped non-negative `selections` bounds on `parent`/`self`/`unit`/`datasheetId`/`wrapperPath`, ignoring `< 0`, link overrides), `wrapperBoundsPath` + `inheritedMaxFromWrappers` + `modelGroupBounds`, and unambiguous missing follower `Unit` profile fallback (`distinctSources` dedup; 1-profile direct or unique `fullSlug`/`stemOf` match). Regenerated `src/data/factions-v3/` (58 units changed: 58 `modelGroups`, 47 `pointTiers`, 0 outside; `modelGroups` `2,887 -> 2,906`, `modelTypes` `2,067 -> 2,069`, fresh warnings `64 (70) -> 61 (67)`).
  - Checks: `scripts/bsdata/modelEntries.test.ts` (17 tests) + census updates; `tsc`/`lint`/`npm test` (48 files / 1,068 tests); `integrity.mjs` all 24 checks `0`; `repro-check.mjs` 35/35 identical (`7/7` known errors); `import-roundtrip.ts` 1,653/0 failures; review APPROVE (0 findings); QA Pass 1 PASS (10/10 criteria, 0 defects); CI green on `d19416d`.
  - Follow-up routed to Parking Lot: pre-existing `8.04` type-layer quirk on `Grot Tanks [Legends]` (UI weapon clicks move models to single-weapon variants rather than `grot-tank-w-additional-weapon`).
  - Docs: `scripts/README.md` and `src/data/README.md` updated in `d19416d`.

- [x] **9.42 Hierarchical group bounds and `[1..1]` upgrade composition wrappers** *(merged 2026-12-19)*
  - Added `collectSquadLayout`, `bindSquadTree`, `isValidSquadTotal`, bottom-up `computeSquadBounds` (with `siblingCap` for `Grot Tanks [Legends]` and branch-conditioned `BranchBoundModifier`s for `Jakhals`'s `Dishonoured`), `[1..1]` `upgrade`-typed composition wrapper merging (14 datasheets, eliminating `-2`/`-3` duplicates, translating `atLeast 1`/`greaterThan 0` branch-id cost modifiers on `Decimus`/`Aquila Kill Team`, and handling `Wolf Scouts` repeat-decrement trade-offs), optional `type="upgrade"` model-min clamping (`Cadian Recon Squad`), and tree-aware `compositionFor` with default-entry priority in `scripts/bsdata/modelEntries.ts` / `scripts/parse-bsdata.ts`.
  - Regenerated `src/data/factions-v3/`: 86 units changed (`86 pointTiers`, `23 modelGroups`, `0` outside; `modelGroups` `2,906 -> 2,879`, `modelTypes` `2,069 -> 2,074`; `Crusader Squad` `Neophyte` and `Jakhals` `Dishonoured` now reachable at default; `Sicarian` Princeps render cleanly as multi-member `oneModel` types; `Devastator Squad` +1 fresh warning from BSData default-entry priority).
  - Checks: `scripts/bsdata/modelEntries.test.ts` (29 tests) + real-data test updates; `tsc`/`lint`/`npm test` (48 files / 1,080 tests incl. `typeWargear.property.test.ts` 34,402 steps); `integrity.mjs` all 24 checks `0`; `repro-check.mjs` 35/35 identical (`7/7` known errors); `import-roundtrip.ts` 1,653/0 failures; 2,011/2,011 tiers valid; review APPROVE (1 low doc-sync note); QA Pass 1 PASS (11/11 criteria, 0 defects); CI green on `837e42e`.
  - Follow-ups routed to Parking Lot: pre-existing `limits.ts` wrapper-pool bounds/modifiers not emitted at runtime (`Jakhals` `Dishonoured` reaching 4 via clicks; `Crusader Squad` `Neophyte`/`Initiate` reaching `10`/`0`).
  - Docs: `src/data/README.md` census updated in `837e42e`; `scripts/README.md` update scheduled in post-`9.43` doc sync.

- [x] **9.43 Death Guard & World Eaters `Chaos Rhino` duplicate `Combi-bolter`** *(merged 2026-12-19, `bc0d108`)*
  - Extended 8.12 Change D in `scripts/bsdata/wargear.ts` (`cd39040`) so a `[0..1]` multi-option group with no default absorbs a single redundant `defaultAmount` 1-option optional-addition group offering the same carried item, removing the duplicate addition group cleanly.
  - Regenerated strictly 2 units (`death-guard.json | chaos-rhino`, `world-eaters.json | chaos-rhino`, 0 diffs outside `modelGroups`). Added 6 fixture tests in `scripts/bsdata/wargear.test.ts` (42 tests) and 1 real-data test in `scripts/bsdata/leaderWargear.test.ts` (11 tests).
  - Checks: `tsc`/`lint`/`npm test` (48 files / 1,087 tests incl. `typeWargear.property.test.ts` 34,402 steps); `integrity.mjs` all 24 checks `0`; `repro-check.mjs` 35/35 identical (`7/7` known errors); `import-roundtrip.ts` 1,653/0 failures; review APPROVE (2 low notes: doc-sync addressed in `ca9915b` + unused `perModels` defensive-guard symmetry note); CI green on `cd39040` (run `50558575123`).
  - QA Pass 1 verified 0 `9.43` defects (0 console/page/network errors); the tester's formal `FAIL` stemmed from two mis-specified brief criteria that matched pre-existing intentional behavior: unchecking `Combi-weapon` in `[0..1]` `Pintle weapon` snaps back to `Combi-bolter` via `derivedDefaults` in `src/utils/wargearSelection.ts:78-106`, and importing old JSON with the removed `combi-bolter` option ID shows the Task 6.7 `window.alert` from `src/components/ImportArmyPanel.tsx:76-79` before importing cleanly at `85 pts`. Direct `localStorage['armies-v2']` reload resets silently.
  - Follow-up routed to Parking Lot: pre-existing `[0..1]` defaulted choice-group unselect behavior.
  - Docs: `scripts/README.md` and `src/data/README.md` synced in `ca9915b`.

---

## Batch 7 — 11th Edition Research (completed 2026-12-19)

- [x] **10.00 Where 11th edition data and rules come from** *(read-only, 2026-12-19, `05a266c`; design: `warhammerEditionData/docs/10.00-11th-data-sources.md`)*
  - Confirmed `github/dmca` `2026-11-12-warhammer.md` took down 37 BSData repos (including `wh40k-10e`, `wh40k-11e` `.json`, and `wh40k-11e-mfm`) over verbatim `$text` prose; `api.github.com/orgs/BSData` returns 404.
  - Verified `40k-rules.warhammer-community.com` v1.7 publishes Core Rules, 30 faction MFM pages, and errata, but not full codex datasheets. Recommended Hybrid Option A (committed factual core, zero GW prose) + Option B (IndexedDB local Data Pack importer), flagging committed 10e verbatim prose in `src/data/factions-v3/` for pre-deploy review.

- [x] **10.10 Army construction in 11th vs what the app models** *(read-only, 2026-12-19, `05a266c`; design: `tasks/designs/10.10-11th-army-construction.md`)*
  - Verified Core Rules v1.7 (`25.03–25.04`, `19`, `24.22`, `24.34`) and 13 cached MFM v1.7 files: Incursion (`1,000 pts / 2 DP or single 3DP / 2 Enh / 2–4 copies`) vs Strike Force (`2,000 pts / 3 DP / 4 Enh / 3–6 copies`, Epic Hero `1`); `156` detachments (`90` 1DP, `51` 2DP, `15` 3DP, `47` `UNIQUE:`), BA/BT excluding 6 codex-chapter detachments; `296/743` scaling duplicate-unit blocks; `457` enhancements (`69` `(Upgrade)` non-Character, up to 3 copies with 2nd/3rd exempt from limit); muster-time `Leader` + mandatory `Support` attachments; no mandatory Battleline rule.

- [x] **10.20 Datasheets, unit sizes, points and wargear in 11th** *(read-only, 2026-12-19, `05a266c`; design: `tasks/designs/10.20-11th-datasheets-wargear.md`)*
  - Scanned all 13 cached MFM v1.7 files (`743` units): confirmed **paid wargear returned** (`63/743` units, `93` `- per <Item> <N> pts` lines across 12/13 factions), scaling duplicate-unit pricing (`296/743`: `58` `1st/2nd+`, `207` `1st–2nd/3rd+`, `31` `1st–3rd/4th+`), discrete unit-size tiers (`0` range tiers, `0` per-model unit pricing), `InSv` as a 7th profile stat (`02.02`), and bracketed weapon abilities (`[CLOSE-QUARTERS]`, `[CLEAVE X]`, Hunter profiles) superseding `Weapon.type`.

- [x] **10.30 Rules text in the app** *(read-only, 2026-12-19, `05a266c`; design: `tasks/designs/10.30-11th-rules-text.md`)*
  - Mapped every hardcoded 10th card in `ReferenceTab.tsx` against Core Rules v1.7 (`2"` engagement, `50%` reserves / `>8"` ingress, `-1 BS` Cover, post-roll charge targets, global Pile-In/Consolidate, `37` Core Abilities, `10` Core Stratagems) and found `BattleModeTab.tsx` phase filtering is dormant on live 10e data (`0/31,044` abilities tagged with `phase`). Recommended typed per-edition reference guides with concise original summaries + section citations and extracting `src/utils/battleModeRules.ts`.

- [x] **10.40 Edition architecture** *(read-only, 2026-12-19, `05a266c`; design: `tasks/designs/10.40-edition-architecture.md`)*
  - Inventoried every hardcoded 10th assumption across `src/` and `.claude/skills/data-audit/`. Designed `src/editions/` plugin registry (`ArmyEdition = '10th' | '11th'`), `(edition, roster)` cache and hydration isolation, `ARMIES_SCHEMA_VERSION` `4 -> 5` silent lossless `'10th'` migration, `NewArmyModal` picker, `ArmyCard` right-edge grey sideways bookmark, contextual `Header` pill, `ReferenceTab` switcher, and read-only `EditArmyModal` edition lock.

- [x] **10.50 Write batch 8** *(docs only, 2026-12-19)*
  - Harmonized all five design docs into ordered Batch 8 tasks (`11.00–11.60`, ending with 11th datasheet and wargear hydration) in `tasks/tasks.md`, aligned `ArmyEdition = '10th' | '11th'` and `src/data/editions/<edition>/`, updated the `BSData backup` note in *Waiting on the owner*, and surfaced 9 consolidated owner questions before stopping for owner approval.

- [x] **11.00 Edition architecture, storage v6 migration & Edition Picker UI** *(owner-approved 2026-12-21; completed 2026-12-21)*
  - **What:** 10th and 11th edition armies can be held side by side: the edition registry (11.01), the edition in saves, imports and roster loading (11.02), and the Armies tab's toggle (11.03). 10th works as before. 11th is empty and can't be chosen until 11.60 loads its data and makes it `selectable`.
  - **Why:** the first step of Batch 8; design in `tasks/designs/10.40-edition-architecture.md`.
  - **Left over:** default taken, not confirmed by the owner: an 11th-edition file is refused on import until 11.60 (`tasks.md`, Waiting on the owner). Findings for later went to 11.11, 11.60 and the parking lot.
  - Docs: `persistence.md`, `army-import.md`, `points-and-unit-size.md`, the READMEs of `src/editions/` and `src/components/`, the root `README.md`, `.agents/AGENTS.md` and `qa-browser-harness`.

- [x] **11.01 Edition type, registry & 10th-edition extraction** *(owner-approved 2026-12-21; merged 2026-12-21)*
  - **What:** `ArmyEdition` and `src/editions/` (`registry.ts`, `tenth.ts`, `eleventh.ts`, `types.ts`). 10th points at the existing tables in `src/data/`; 11th is empty, not selectable and never falls back to 10th. The faction and chapter helpers take an optional `edition`.
  - **Why:** 10th edition was implicit in module globals, so a second edition had nowhere to go. Overlay parsing moved out of `chapterRoster.ts` because the design's layout would have been an import cycle; Reference-tab sections were left to 11.11.
  - **Checked:** a snapshot of all 1,654 units (points at every size, summary, stats) and 34 composed rosters, taken on main before the task started, was byte-identical after; 1,500 seeded armies with faction and chapter edits, saves, reloads and imports gave the same results. The reviewer repeated the roster comparison and traced 99 modules for import cycles (none).

- [x] **11.02 Per-edition roster loading, schema v6 migration & import/export** *(owner-approved 2026-12-21; merged 2026-12-21)*
  - **What:** `edition` is required on `Army` and `StoredArmy`, and `ARMIES_SCHEMA_VERSION` is 6. Versions 1 to 5 load silently as 10th. `rosterLoader.ts`, `storedArmyHydration.ts` and the picker (`useFactionUnits`, with its decisions in the new `factionUnitsDecision.ts`) load, cache and look up rosters by edition and name (`rosterKey`). A bad stored `edition` is backed up and read as 10th (`readArmyEdition`); a bad or not yet selectable one is refused in an import (`validateEdition`).
  - **Why:** the two editions share faction, chapter and datasheet names, so anything keyed by name alone could give a unit the other edition's datasheet or points. An edition with no factions can't judge a chapter, so a stored one is kept (`isStoredChapter`); dropping it would have re-pointed units that leave the chapter's roster out.
  - **Checked:** all 1,654 units and 1,500 seeded armies (faction and chapter edits, saves, reloads, imports, and main's own version 1 to 5 text) matched main. Two reviewers ran their own comparisons, including 6,000 damaged stores and 12,000 imports. Browser QA covered old stores, ten bad editions, mixed 10th and 11th lists, other-tab writes, a refused save, and blocked storage for the first time.

- [x] **11.03 Per-tab Edition Toggle UI** *(owner-approved 2026-12-21; merged 2026-12-21)*
  - **What:** a `10th Ed` / `11th Ed` toggle on the Armies tab (`EditionToggle.tsx`), a grey sideways bookmark on each card (`ArmyCard.tsx`, moved out of `OpenForgeTab.tsx`), the edition on the army screen and read-only in the Edit form, and a header pill that follows the active tab. The decisions are pure functions in `src/utils/editionView.ts`; the choice lives in `OpenForgeApp` and is never stored.
  - **Why:** owner decisions of 2026-12-20 and 2026-12-21. An army opens only if it is of the shown edition (`findArmyInEdition`), so the pill, the list and the open army can't disagree. Armies of an edition that can't be chosen are counted in a line instead of vanishing.
  - **Checked:** nine planted breakages each failed a test, and `buildNewArmy` matched main's object over 216 form states. QA switched 11th on in the page's memory (recipe now in `qa-browser-harness`) to test creating, cross-edition imports, other-tab edits, a refused save, blocked storage and the read-only list.

- [x] **11.10 Per-edition Reference tab and Battle Mode rules** *(from `10.30`; approved 2026-12-22; completed 2026-12-22)*
  - Subtasks 11.11 and 11.12, both merged 2026-12-22. Design: `tasks/designs/10.30-11th-rules-text.md`. Its later ideas (detachment rules and stratagems, Leader and Enhancement badges in Battle Mode) need the 11th data and aren't scheduled.

- [x] **11.11 Per-edition Reference data and edition switcher** *(approved 2026-12-22; merged 2026-12-22)*
  - The Reference tab has a guide per edition under its own toggle: the 10th edition cards moved unchanged into `src/data/editions/10th/reference.ts`, and 77 original short summaries of the 11th edition core rules v1.7 with section citations in `src/data/editions/11th/reference.ts`, with search in the stratagem and ability cards. A line above both guides says the official rules decide. The 11th edition button stays disabled until 11.60.
  - Lesson: the first criteria asked for entries that are present and cited, not correct ones, so three reviews in a row each found other wrong entries. What worked was one criterion (following only the entry never leads to a wrong play) with evidence for every entry: a search of the whole rules text for its terms, not only the cited section. The last pass and its review ran on Opus at the owner's request (2026-12-22) and corrected 24 entries that earlier passes had left.
  - Unsettled in the official text, and said so in the guide: whether a FLY or MONSTER model that climbed dense terrain may stop on an upper floor (13.06), and whether [TORRENT] hits automatically in Fire Overwatch (15.09 against 24.37).
  - Not covered by the guide: how objective control is counted (14.02), how actions work (16), surge moves (21.02). Not checked: datasheet rules that override the core rules.

- [x] **11.12 Battle Mode rules by phase** *(approved 2026-12-22; merged 2026-12-22)*
  - `src/utils/battleModeRules.ts` holds the logic and `BattleModeTab.tsx` only renders. `src/utils/rulePhases.ts` reads a rule's phase from its own text, because none of the 31,044 abilities in the 10th data has a `phase`. A rule gets a phase only where its text says when it is used and nothing it does lasts beyond that phase; every other rule sits in a "Passive or no set phase" group that opens in every phase. 11th edition armies also list the Core Stratagems for the phase with whose turn they are for (`StratagemEntry.turn`). Guide bullets have a hanging indent.
  - Result: 369 of 3,352 distinct texts (2,364 copies, 8%) get a phase; the rest are in the open group. Being too cautious was the chosen side: a hidden rule costs a player more than an extra one to scroll past.
  - The review caught what the author's own reading had judged harmless: rules that keep an objective yours were listed only under Command. The orchestrator also overruled the reviewer once: "cannot declare a charge" rules are shown in the Charge phase.
  - Docs checked: `src/components/README.md`, `src/utils/README.md`.

- [x] **11.20 11th datasheet schema extensions, `InSv`/weapons UI & paid wargear pricing** *(owner-approved 2026-12-22; merged 2026-12-22)*
  - Two subtasks, below: 11.21 (types and cards for the 11th fields) and 11.22 (prices of single items). Design: `tasks/designs/10.20-11th-datasheets-wargear.md`.
  - The app can hold, show and price what the 11th unit files contain, but loads none of them yet. The price of a unit's second or third copy has its field (`CopyPointBracket`) and is applied in 11.60.
  - Docs: `src/components/README.md`, `src/utils/README.md`, `src/data/README.md`, `.agents/AGENTS.md`, `.claude/rules/points-and-unit-size.md` (also governs `modelTypes.ts` now).

- [x] **11.21 11th datasheet fields, `INV` column & weapon ability tags** *(owner-approved 2026-12-22; merged 2026-12-22)*
  - `src/types/army.ts` accepts 11th values: a characteristic can be text (`20+`, `D6+3`, `-`) or `null` for unknown, and a unit can carry an invulnerable save with its condition, profile groups, copy price brackets, paid wargear and Leader/Support targets. `src/utils/characteristics.ts` formats them (`-` shows as a dash, unknown as `?`). `StatGrid.tsx` gains an INV column where a unit has a save; `WeaponRows.tsx` groups a weapon's profiles and draws an 11th weapon as six labelled cells (`StatCell.tsx`) with its tags below.
  - Why: the cards have to show what the 11th unit files hold before 11.60 loads them. An 11th weapon is recognised by having no `type`.
  - Checked: `UnitStatsCard` and `AvailableUnitRow` render all 1,653 10th units exactly as before. The screenshot check with a made-up unit found dice values running into the next column in the picker, which neither the author nor the first review could see; that is why 11th rows have their own layout.

- [x] **11.22 Paid wargear pricing engine & wargear screen badges** *(owner decision 2026-12-21; merged 2026-12-22)*
  - `Unit.wargearPoints` prices one copy of an item, and every copy a unit carries is charged, default copies included. `calculateUnitPoints` (`src/utils/unitUtils.ts`) adds `calculateUnitWargearPoints` to the squad-size price; `countUnitItems` (`typeItems.ts`) counts copies as the unit screen does, and `getItemPrice` (`itemPrice.ts`) treats a broken price as 0. `WargearPriceChip.tsx` shows `+N pts` on items and choices, and `getUnitPickerPrice` gives the price a unit is added at. The unused `WargearOption.points` is gone.
  - Why: the 11th edition charges points for single items. No 10th unit has any, so nothing visible changes until 11.60. Prices are never stored or exported, so an updated price list reaches saved armies by itself.
  - Checked: the first review put a price on every item of every 10th unit and found ten shapes where a starting copy was charged but read as not taken; a one-model type now lists it in its own row. The second review repeated that over 126,294 states with 0 hidden or doubled copies, and found 1,653 units unchanged. QA in the running app with two made-up units: 31 hand-worked totals, the 4,000-point limit, reload, export and import, 390 px in both themes.
  - Left for 11.60: a hand-edited save with more picks than a choice allows is charged for copies the screen doesn't count (it does warn), and two shapes could give two buttons one accessible name.

- [x] **11.53 Capture the 11th-edition sources into the private data repo** *(owner-approved 2026-12-21; merged 2026-12-21, `e58290c` in `Dylaniel/warhammerEditionData`)*
  - Saved unmodified copies under `11th/sources/` (865 files, 180 MB): the official 40k rules site v1.7 (95 pages, English, faction pages with and without Legends), `wn-mitch/40kdc-data` at `3020ada`, `game-datacards/datasources` `11th/` at `adf96f5`, and Wahapedia's 22-table data export of 2026-12-19. Its README records origin, version, licence and gaps per source; `MANIFEST.sha256` covers every file.
  - Why: the November 2026 DMCA notice removed BSData, and these sources could go the same way. Sources follow the audit in `warhammerEditionData/docs/10.00-11th-data-sources.md` §8–§9.
  - Not captured: Games Workshop's PDFs (Faction Packs, Legends, Event Companion), because that site blocks AI crawlers; known links are in the capture README. Findings for the parser went into `11.51`.

- [x] **11.54 11th source readers and id matching** *(owner-approved 2026-12-21; merged 2026-12-21)*
  - `scripts/ed11/` reads the official pages, 40kdc-data, game-datacards and Wahapedia into typed records and matches all 1,299 official units (284 of them Legends) to the other three; `npm run parse:11e` writes `11th/reports/matching.{json,md}` in the data repo. Hand-confirmed spelling differences are in its `11th/aliases.json` (3).
  - Matched / unmatched: 40kdc 1,016 / 283 (all Legends), game-datacards 1,036 / 263 (237 Legends, 22 allied Daemons, 4 Chaos Titans), Wahapedia 1,264 / 35 (31 Legends, 4 Chaos Titans); none ambiguous.
  - Checked: 3,098 price lines, 158 paid wargear lines and 2,004 Leader and Support names against an independent parser, no differences; every record field against the raw files. Both losses found (added-model weapons, object abilities) came from helpers that filtered by type in silence, so `stringList` and `recordList` now have to report what they discard.
  - Accepted: `writeOutputs` could leave a partial temp file if the disk fills mid-write.

- [x] **11.55 11th unit files for the first two factions, with an independent checker** *(owner-approved 2026-12-21; merged 2026-12-22)*
  - `npm run parse:11e` (`scripts/ed11/unit/`) writes one unit file per faction, Adeptus Custodes (36 units) and Black Templars (15), and `gaps-and-conflicts.{json,md}` into the private repo's `11th/`; `11th/FORMAT.md` there defines both. Weapon swaps follow 40kdc for now, next to the printed sentences, with the limits it states in seven places (`kdcWargear.ts`, `kdcLimits.ts`, `swapLimits.ts`). Hand-made rulings go in `rulings.json` (`rulingValues.ts`).
  - Why: the slice proved the source rules on two factions before building all 30, and gave the owner a report to decide from. The checker (`check-11e*.mjs` in the data repo's `data-checks` skill) rebuilds the result from the raw sources and shares no code with the parser.
  - Checked: parser and checker limits agree on all 1,016 40kdc units (2,658 choices); 0 differences on the 51 built units; regeneration byte-identical; every one of the report's lines compared with the raw sources; 34 of 36 planted mistakes caught. Result: 16 gaps, 77 disagreements (43 are 40kdc listing a unit's own name as a keyword), 32 notes.
  - Lesson: every failed gate but the first was a statement in the report or format that held for one case and was used for a wider one. Writing the rule in `FORMAT.md` first, then updating parser and checker from it separately, is what ended it.

---

## Batch 9 — Context cleanup (completed 2026-12-21)

- [x] **12.00 Cut what loads into context, and move data tooling to the data repo** *(owner-approved and merged 2026-12-21, `2089e16`)*
  - **12.01:** `integrity.mjs`, `bsdata-find.mjs` and `diff-units.mjs` moved to the data repo's `data-checks` skill. `diff-units.mjs` had silently compared against 0 units since the data left this repo; it now compares inside the data repo and exits 2 when either side is empty. `doc-check.mjs sizes` fails over a byte limit, because line targets were met with very long lines.
  - **12.02:** `ORCHESTRATOR.md` keeps rules and decisions, the skills keep procedures; `src/utils` and `src/components` READMEs became maps; the parser manual moved to `scripts/bsdata/README.md`; the Batch 8 plan, parking lot and Antigravity notes got their own files; data notes and data research went to the data repo.
  - Bytes loaded, before and after: orchestrator start 88,595 to 39,232; storage work in `src/utils` 68,368 to 34,461; `src/components` 32,999 to 18,959; parser 48,662 to 40,720.
  - Checked on the merge: 0 parser differences, 1,653 units round-tripped, `npm test`, `tsc`, lint, and `doc-check` `refs`, `rules` and `sizes` clean.

- [x] **13.00 Project-level guards and `npm run verify`** *(owner-approved and merged 2026-12-21, `c6941cb`)*
  - **What:** `fetch-data.js` refuses without `--force-live-fetch`. `scripts/verify.mjs` runs every check at once. Lint blocks direct `localStorage` use and components over 160 lines (six larger files capped in `.eslintrc.json`). `scripts/check-no-game-data.mjs` blocks game data in `.githooks/pre-commit`, `.githooks/pre-push` (every commit being published, not only the tip) and CI. `scripts/install-hooks.mjs` sets `core.hooksPath` on `npm install`.
  - **Why:** Claude Code and Antigravity both work here, possibly Codex later, and their own hooks differ, so protection sits where every tool passes through.
  - **Review found:** the new tests wrote to the real repository when git variables were inherited (a hook, or `git rebase -x` in a worktree). `scripts/vitest.setup.ts` now removes `GIT_*` for every test. Checked with a real rebase in a scratch worktree: repository unchanged.
  - **Accepted limits:** `--no-verify` skips the hooks; content is inspected only in JSON; hooks don't run on branches without `.githooks/`. A push to a new remote checks the whole history and is blocked by old data files, on purpose.
  - **Docs:** `.agents/RUNBOOK.md`, `AGENTS.md` and `ORCHESTRATOR.md`; the brief, review-gate and reviewer skills; `scripts/README.md`; `src/components/README.md`.

- [x] **13.10 Claude Code and Antigravity hooks** *(owner-approved and merged 2026-12-21)*
  - **What:** `scripts/agent-guard/` checks an agent's commands and file writes before they run: `rules.mjs` with `shell.mjs` and `paths.mjs`, plus one adapter per tool. It blocks recursive deletes and `git worktree remove` that would reach the linked private data, edits to captured or generated data, `--no-verify` and `--force-live-fetch`. On for Claude Code (`.claude/settings.json`); merged off for Antigravity, then turned on by the owner the same day (`.agents/hooks.json`).
  - **Why:** `git worktree remove` empties the target of a leftover link, and an agent had already lost files through a link. It guards against accidents and allows what it can't judge; the known gaps are listed in `scripts/README.md`.
  - **Review found:** the first Antigravity adapter listened for tool names taken from online docs and would have missed edits. It now goes by the arguments, whatever the tool is called.
  - **Antigravity trial (2026-12-21, run by the owner; its report was checked against the recorded log):** all seven protected actions were denied, one of them from a sub-agent, and nothing harmless was. Not settled: whether `{}` ("no objection") skips a permission prompt. No prompt appeared even without the hook, so there was nothing to compare. The owner's weekly quota doesn't allow a repeat.
  - **Claude Code trial:** with the hook on in the main checkout, a commit with `--no-verify`, a delete of a folder holding a link (Git Bash and PowerShell) and a write to protected data were each blocked with their reason; a commit message that only mentions `--no-verify` went through.
  - **Docs:** `scripts/README.md`, `.agents/RUNBOOK.md` (Git hooks), `.agents/ANTIGRAVITY.md` (models, shell, commits, what loads by itself), `.agents/AGENTS.md`, `orchestrator-brief`.

- [x] **13.20 One definition for the repeated lists** *(owner-approved and merged 2026-12-21, `b8f4723`)*
  - **What changed:** new `src/utils/armyDefinitions.ts` holds the five unit categories (`CATEGORIES`, `UnitCategory`), `getArmyUnits` and `isValidPoints`. They replace copies in `storedArmies.ts`, `armyIO.ts`, `armyUnitIds.ts`, `unitNormalize.ts`, `unitUtils.ts`, `armyLimits.ts` and three components. It imports types only, so any module may import it.
  - **Why:** a new category or a changed points rule had to be edited in several files by hand, and only a doc said so. Type-check now fails when `CATEGORIES`, `Army` and `StoredArmy` disagree. The mappings from category names and unit roles (`armyCategories.ts`, `ArmyDetailTab`'s handlers) are not covered; `src/utils/README.md` says so.
  - **Checked:** behaviour is the same as before in 2,674 author, 6,336 reviewer and 1,297 QA comparisons, over damaged v1 and v2 storage, imports and hostile points. Only the text of one internal `TypeError` differs. QA took units of all five categories through add, resize, wargear, duplicate, delete, reload, export and import.
  - **Accepted:** the comment on the re-export in `armyUnitIds.ts` says it serves callers; only tests use it.
  - **Docs:** `src/utils/README.md` (in the branch); the new file added to the `paths:` of the persistence, points and import rules.

- [x] **13.30 A machine-checked schema for unit data** *(owner-approved and merged 2026-12-21, `436131e`)*
  - **What changed:** `src/data/unit.schema.json` (JSON Schema draft-07) describes one faction file. `scripts/bsdata/schema.ts` compiles it with `ajv` (dev dependency, never shipped) and `scripts/bsdata/validate.ts` runs it in every parser run and `--validate`, then checks what a schema can't express. The game-data guard exempts the schema by exact path.
  - **Why:** the unit shape was described only in TypeScript and prose, so a misspelled or unknown field in the data went unnoticed, and other tools and agents had nothing to check against.
  - **Kept in step:** `scripts/bsdata/schemaDrift.test.ts` compares all 21 object shapes and the unions with `src/types/army.ts`. The first version missed inline and union shapes, which the review found.
  - **Checked:** all 1,653 units pass; 14,289 injected unknown fields and 18,299 misspelled ones were all rejected; parser output byte-identical; the run report's counts unchanged for all 34 files.
  - **Accepted limits:** the drift test doesn't compare value types or enum values; a unit that is itself `null` crashes `--validate`; `reportFor` has no unit test because `parse-bsdata.ts` runs on import.
  - **Docs:** `src/data/README.md`, `scripts/README.md` and the `data-audit` skill, in the branch.

- [x] **13.40 A command that prints one unit from any source** *(owner-approved and merged 2026-12-21, data repo `7c73b0f`)*
  - **What:** `unit-find.mjs <name>` in the data repo's `data-checks` skill prints one unit from the 10th-edition data or any of the four 11th-edition captures, with its file and line. `--source`, `--faction` and `--id` narrow the match; `--full` and `--json` give the whole record. All five sources take under a second. It only reads and displays: it is not an 11th-edition parser, and Batch 8 is untouched.
  - **Why:** agents opened faction files of several MB, and captures totalling about 180 MB, to look at one unit.
  - **Review found:** wrong or missing values that samples didn't show: a stray `0` on nearly every 40kdc weapon keyword, shared abilities never joined, leader links without their conditions, and units sharing a name that could not be printed at all.
  - **Checked:** all 7,104 units can be reached and printed; about 37,000 printed lines and 70,000 joined Wahapedia rows match the raw records; the main points of every unit sharing a name with the official site agree in all sources.
  - **Accepted limits:** wargear wording was not compared with the rules; `--full` and `--json` for the JSON sources were not compared field by field; 40kdc links are joined within one faction folder.
  - **Docs:** the data repo's `SKILL.md`, stub, `AGENTS.md` and `README.md`; here, `src/data/README.md` and `scripts/README.md`.

## Batch 11 — Context efficiency (completed 2026-12-21)

From the 2026-12-21 context audit. Its docs changes went straight to `main` (`58ab3e4`): briefs list the docs that cover the files in scope, because folder READMEs and path rules had loaded by themselves in only 1 of 45 sub-agent runs in worktrees; implementers and QA have tool lists; when to start a new session; doc-sync reading delegated; stale text fixed.

- [x] **14.00 Remove tools this project never uses from context** *(owner decision and merged 2026-12-21, `a00070c`)*
  - **What:** `permissions.deny` in `.claude/settings.json` names `Workflow`, `ScheduleWakeup`, `SuggestPluginInstall`, `SuggestSkills`, `SearchPlugins`, `mcp__visualize` and `mcp__claude-artifacts`. The settings test in `scripts/agent-guard/adapters.test.ts` accepts exactly that list and still fails on any key that grants something.
  - **Why:** the 2026-12-21 context audit measured about 13,000 tokens of definitions for them on every orchestrator call, and no use in six sessions. The project gives up artifacts, workflows and `/loop` self-pacing.
  - **Checked:** `hooks` unchanged; adding an `allow` key fails the test; nothing in the repo relies on the seven tools. Seen live on merging: the running session lost the artifacts and visualize tools, so a deny rule also covers servers the desktop app adds, which the documentation doesn't say. Not yet seen: the five built-in tools gone, and the size of a new session's first call.
  - **Docs:** no change needed.

- [x] **14.10 A code outline command** *(owner-approved and merged 2026-12-21, `6166a15`)*
  - **What:** `scripts/code-outline.mjs <file>` lists a source file's declarations (and, in test files, its tests) with line ranges and signatures; `--symbol <name>` prints one in full with its comment. It parses with the installed `typescript`, syntax only, and never writes.
  - **Why:** the 2026-12-21 context audit found that reading code was the largest sub-agent cost (57% of implementer and 44% of reviewer output in the latest session). A plain script works in every tool that has a shell and costs no context when unused.
  - **Review found:** a local helper named `test` was listed as 28 false tests, and tests inside a helper function were missing without notice. Both fixed, each with a test.
  - **Checked:** over all 186 tracked source files every range and printed body matched the source; output is 12% of the source size; about 0.6 s per command. Not yet measured: how much it saves in real runs, or that agents choose to use it.
  - **Docs:** `scripts/README.md` (in the branch); `.agents/AGENTS.md` §0 and `reviewer-checklist`.

## Batch 12 — Slimmer, simpler saves (completed 2026-12-21)

- [x] **15.00 Remove the code that only reads old saves** *(owner decision 2026-12-21; merged 2026-12-21)*
  - Why: the app isn't live and all saved armies are test data, so nobody needs the pre-6.19 formats. 48 files, +907/-3,732, about half of the removal tests. Done before Batch 8 so 11th edition builds on simpler storage code.
  - Review compared load, save, undo, Clear All and cross-tab with `main` and found no change and no lost coverage. QA pass 1 found no defects over nine areas; its Schema 1 to 3 check relabelled version 4 data. Not covered: the file picker, clipboard copy, the Edit modal during a cross-tab change, blocked storage, layout screenshots.
  - Docs: `persistence.md`, `army-import.md`, `points-and-unit-size.md`, `RUNBOOK.md`, `TABLETOP_RULES.md`, the reviewer checklist and the folder READMEs, updated on the branch.

- [x] **15.01 Old full-copy saves and files** *(merged 2026-12-21 with 15.00)*
  - Removed: the migration from `localStorage['armies']`, its notices and "Delete old copy" buttons, and import of files with no `format` (refused with `NO_FORMAT_ERROR`). An existing `armies` key is ignored, not erased; it still counts in the storage estimate.
  - Kept: `armies-v2` at schema versions 1 to 4, backups, `saveBlocked`, the read-only list, refused-save undo, cross-tab reload. `describeLoss` moved to `armyImport.ts`. The QA helper now seeds `armies-v2`.

- [x] **15.02 Old unit fields** *(merged 2026-12-21 with 15.00)*
  - Removed `Unit.profiles`, `Unit.pointsTiers`, `Profile`, `applyLegacyProfileDelta` and `sanitizeLegacyComposition`; no unit had either field. `compareArmyChoices` lost its `army-details` and `unit-lost` kinds, which could no longer occur.
  - Points, text and stats were identical to `main` for all 1,654 units. A unit with no `modelGroups` (only Max Point Tester) keeps its flat stats and quantity counter.

- [x] **15.10 Trim the save and export format (schema version 5)** *(owner-approved 2026-12-21; merged 2026-12-21)*
  - A unit's `roster` is stored only when it differs from the army's own (`withRoster` is its one reader), an empty `selectedOptions` is left out, and new unit ids are 8 random characters (`generateArmyUnitId`); `stripUniqueSuffix` is gone. Versions 1 to 4 load as they are, silently, with no conversion code.
  - Why: a 2,000-point army repeated its faction and datasheet names on every unit. Average size fell from about 4,000 to 2,900 characters stored, and from about 5,500 to 4,100 exported (100 generated armies for each of three factions).
  - Review compared `main` and the branch over 1,500 random edit, save and reload sequences (12,085 unit checks): no difference. QA covered Black Templars overrides, chapter and faction edits, old saves, id bursts, import and export, the file picker, the Edit modal during a cross-tab change and the 80% warning. Not covered: unavailable storage, versions 1 to 3 as import files, the real clipboard.
  - Docs: `persistence.md` (removing or renaming a chapter needs a migration), `army-import.md`, the QA harness, `src/utils/README.md`; the Batch 8 plan and its designs moved to schema version 6.

## Batch 13 — 10th edition fixes (completed 2026-12-22)

- [x] **16.00 Lost price steps (Harlequin Troupe)** *(owner-approved 2026-12-22; merged 2026-12-22)*
  - `readCostModifiers` (`scripts/bsdata/modelEntries.ts`) reads any and/or tree of counts of the unit's own models (at least, at most, more, less, equal), its modifierGroups' conditions included, in BSData's order. Army state and wargear picks stay unsupported and counted. Tier building moved out of `parse-bsdata.ts` into `buildPointTiers`: one tier per run of sizes with one price, or one per legal composition when the price depends on which models are in the unit (Wolf Guard Headtakers, 28 tiers).
  - Why: a step written as "equal to", a range or an OR was dropped. The first diagnosis (steps inside a `modifierGroup`) was wrong. The Troupe was always 12 models at the 5-model price; 19 units changed, only in `pointTiers`. Data repo merge `56194ec`; every price BSData has that the tiers don't carry is listed with its reason in `10th/DATA-NOTES.md`.
  - Checked: two reviewers and the author each compared all 1,653 units with BSData by their own scripts; 14 datasheets matched Wahapedia's printed sizes and prices (data repo `docs/16.00-price-print-check.md`), except that print prices only four Headtakers mixes. QA clicked through 11 changed units, all 28 Headtakers mixes and six armies saved before the change, and stepped every unit through every size by script. Saved armies reprice on load, some upward.
  - Docs: `scripts/README.md`, `scripts/bsdata/README.md`, `src/data/README.md`, `points-and-unit-size.md`, `DATA-NOTES.md`. Leftovers are in the parking lot, the missing Chaos Daemons first among them.

- [x] **16.10 Fill required weapons from the printed starting loadout** *(owner-approved 2026-12-22 where print agrees; merged 2026-12-22)*
  - A table of BSData ids (`scripts/bsdata/startingLoadouts.ts`) gives 53 required choices, in 61 units, the weapon the printed datasheet starts with; they used to start empty with a warning. An entry that matches nothing stops the parser. Black Templars Gladiator Valiant's multi-melta became fixed gear, so a third is impossible. Data repo merge `d07abe9`.
  - An id can stand twice in `defaultOptionIds` (Deff Dread: two big shootas, two dread klaws). In a group its defaults exactly fill (`isFilledByDefaults`, `src/utils/wargearSelection.ts`) one default can be traded for a second copy of another, which also gave eight units outside the table swaps they lacked.
  - Left empty, listed with reasons in `10th/DATA-NOTES.md`: 41 choices whose printed start isn't one of the options, 8 without a datasheet page, Death Company Dreadnought (wrong weapons in the data), and 11 where a default would change saved armies or can't be given up.
  - Checked: every affected unit against Wahapedia (data repo `docs/16.10-loadout-print-check.md`), and all 13 groups with new swaps (`docs/16.10-new-swaps-print-check.md`: all allowed). QA compared all 1,653 units before and after: no price or size changed, 61 units lost their warning, none gained one; 20 units added and weapons swapped in the browser at 390 px, old saves loaded, exported and imported. A Valiant saved with extra multi-meltas loses them on load.
  - Docs: `scripts/README.md`, `scripts/bsdata/README.md`, `src/data/README.md`, `DATA-NOTES.md`. Leftovers are in the parking lot.

- [x] **16.20 A separate block for each named model** *(owner-approved 2026-12-22 where print agrees; merged 2026-12-22)*
  - Ten entries in `MODEL_TYPE_OVERRIDES` (`scripts/bsdata/modelTypes.ts`) split the named models of 12 units, which shared one block because they share a statline: both Sanctifiers, Servitor Battleclade, Aquila and Decimus Kill Teams, the Cadian and Krieg Command Squads (each in two factions), Gaunt's Ghosts, Hell's Last and Company Heroes. Print gives each of those models its own loadout. Canoptek Tomb Crawlers, the 13th checked, stay one block: either model may take the swap. Reasons per unit: data repo `docs/16.20-named-models-print-check.md`; data merge `9e056ba`.
  - An override that matches no datasheet now stops the parser before it writes. `describeUnitComposition` adds up types with the same name ("4x Lesk's Hero"), which also shortens Indomitor Kill Team [Legends].
  - Checked: only `typeId` / `typeName` changed, in those 12 units. The author, review and QA each compared old and new by script: the same legal loadouts, prices and warnings, and saved armies load unchanged. QA opened all 13 units at 390 px and clicked through both command squads and the Decimus team in the browser.
  - Docs: `scripts/README.md`, `scripts/bsdata/README.md`, `src/data/README.md`, `src/utils/README.md`. Leftovers (repeated statlines, long roster lines, titles after a swap) are in the parking lot.

## Batch 15 — units missing from three 10th edition factions (completed 2026-12-22)

- [x] **18.00 Give Chaos Daemons, Chaos Knights and Imperial Knights their own units** *(owner-approved 2026-12-22; merged 2026-12-22)*
  - `discoverDatasheets` (`scripts/bsdata/datasheets.ts`) also reads the root entries of a faction's own library catalogue, from the explicit list `DATASHEET_LIBRARIES`: many factions import the same libraries for allies, so following every import would have changed their files. A listed library that is missing, or no longer linked with `importRootEntries`, stops the parser before it writes. Data repo merge `67e6eaa`.
  - Why: the three files held only 31, 17 and 5 units, the ones linked directly. 113 were added: 71 Daemons, 20 Chaos Knights, 22 Imperial Knights (the task had guessed about 45, 20 and 22). Canis Rex is one model as printed: `EXCLUDED_MODEL_ENTRIES` leaves out his pilot, which BSData counts as a second. The validator's wrapper-name check became one list per datasheet (`wrapperNames.ts`), since a weapon in one unit can share its name with a wrapper in another.
  - Checked: no existing unit changed and the other 31 files are byte-identical. Every added unit was compared by script with Wahapedia's 10th edition export: sizes and prices agree for all 110 with a printed datasheet; every other difference is in the data repo's `docs/18.00-print-check.md`. All 1,653 earlier units, saved by the old version at their smallest and largest size, load and save again byte-identical. Review's mutation probe of the validator missed nothing. QA built, saved, reloaded, exported, imported and used in Battle Mode an army of each faction at 390 px, loaded eight old armies and compared 17 units with print.
  - Not checked: weapon keywords, ability texts and invulnerable saves against print; the three [Crucible] characters, which have no printed datasheet; how smoothly the longer picker scrolls on a phone.
  - Every other faction was checked for missing units of its own: two found (Hand of the Archon, X-101 [Legends]), parked with the other leftovers, first the 57 units that show half a weapon and the enhancements listed as abilities.
  - Docs: `scripts/README.md`, `scripts/bsdata/README.md`, `src/data/README.md`, the `data-audit` skill, the reviewer brief template; in the data repo `DATA-NOTES.md`, `data-checks` and the print check.

## Batch 16 — 10th edition units shown wrongly or missing (completed 2026-12-23)

- [x] **19.00 Show both halves of a weapon that shoots and fights** *(owner-approved 2026-12-22; merged 2026-12-22)*
  - `collectWeapons` (now in `scripts/bsdata/weapons.ts`) kept one weapon per name, so where BSData gives the ranged and the melee profile the same name one was dropped. Both are kept now, the second directly after the first with `-melee` or `-ranged` on its id. Data repo merge `5e6b119`.
  - 77 units in 17 files gain 119 weapon entries (the task had guessed 57 units; 15 of the 77 are [Crucible] characters). Nothing else in any file changed. Two profiles of the same kind under one name still give the first one only (parked).
  - Checked: every added half with a printed datasheet (74) agrees with Wahapedia's 10th edition export but one, Ogryn Bodyguard's ripper gun (parked), and no other unit in the 34 files lacks a half that print has. Review ran its own comparison and 8 mutations, all caught. QA swapped these weapons in the app at 390 px (one item, one count, one price) and loaded armies written from the old data: nothing lost.
  - Not checked: the 45 halves on [Crucible] characters, which have no printed datasheet to compare with.
  - Docs: `scripts/README.md`, `scripts/bsdata/README.md`, `src/data/README.md`; data repo `docs/19.00-print-check.md`.

- [x] **19.10 List only a unit's own abilities, and all of them** *(owner-approved 2026-12-22; merged 2026-12-22)*
  - `collectAbilities` followed links into shared libraries and ignored BSData's `hidden` conditions, so units listed every enhancement in reach, detachment rules and other factions' rules. It also never read `infoGroup`s, inline rules, rules on model entries, entries deeper than 3 or the catalogue's own link to a datasheet.
  - Now `scripts/bsdata/abilities.ts` lists what can be visible in the faction's catalogue with no detachment chosen; `scripts/bsdata/hidden.ts` evaluates the conditions with three values, and unknown keeps the ability. Small id tables hold the cases where print differs from BSData, and the nine choice types (Crimson King, Warmaster and others). The run report lists every profile type nobody reads. Data repo merge `2125c35`.
  - 882 units changed, only in `abilities`: 24,548 entries removed (23,356 enhancements), 333 added; units with 15 or more went from 435 to 26, all [Crucible]. Enhancement names and prices stay in `options`, but their text was only in these lists, so an enhancement picker has to bring it back (parked).
  - Checked: every removal against BSData's conditions; every changed unit with a printed datasheet against Wahapedia's export. Review 1 asked for tests (43 mutations, 12 survived), review 2 approved. QA pass 1 found the choosable abilities of nine characters (Magnus, Angron, Abaddon) missing; fixed and passed in loop 1. All 874 units changed by then were saved with the old data, loaded, exported and imported by script with nothing lost.
  - Not checked: [Crucible] characters, which have no printed datasheet. Abilities BSData doesn't attach at all are still missing (parked).
  - Docs: `scripts/README.md`, `scripts/bsdata/README.md`, `src/data/README.md`; data repo `docs/19.10-print-check.md`.

- [x] **19.20 Add the two missing units** *(owner-approved 2026-12-22; merged 2026-12-22)*
  - Hand of the Archon (Drukhari) and X-101 [Legends] (Adeptus Mechanicus) were in no file, because BSData types both `upgrade` and the parser takes `unit` and `model` entries. `UPGRADE_DATASHEETS` (`scripts/bsdata/datasheets.ts`) names them by id; no other `upgrade` entry becomes a unit. Data repo merge `921ee25`; 1,768 units now.
  - A starting loadout entry with an empty list now clears a BSData default. Only Hand of the Archon's special weapon uses it, until the app can pick an optional model's default (21.20).
  - Checked: every stat, price, weapon and option of both against Wahapedia's export. Review: APPROVE (2 low). QA pass 1 found that a blaster could be neither picked nor given back; fixed, and passed in loop 1. No other unit changed.
  - Still out, because BSData doesn't have them: Judiciar Xacharus, Chaplain Kastiel, Tomb Citadel Walls [Legends].
  - Docs: `scripts/README.md`, `scripts/bsdata/README.md`, `src/data/README.md`, the `data-audit` skill; data repo `DATA-NOTES.md` and `data-checks`.

- [x] **19.30 Two weapon numbers BSData has wrong** *(owner-approved 2026-12-22, option A: these two only; merged 2026-12-23)*
  - `10th/stat-corrections.json` in the private data repo lists weapon numbers BSData has wrong; the parser applies it in `collectWeapons` (`scripts/bsdata/corrections.ts`) and writes nothing if a row is wrong, stale or has no effect. This repo names no value. Two rows: Great Unclean One's bilesword sweep (Chaos Daemons) and Ogryn Bodyguard's ripper gun in melee, whose profile the Ogryn Squad shares and has right. Data repo merge `cf896f8`.
  - `link-data.mjs` links the file, `check-no-game-data.mjs` blocks it, and every checkout linked before this needs linking again.
  - Checked: both numbers against Wahapedia's export; exactly two values changed in the 34 files. Review: REQUEST_CHANGES (1 medium: a mistyped value became 0 unnoticed; 7 low), then APPROVE (2 low). QA: PASS in pass 1. CI failed once, on a test cleanup that worked only on Windows; fixed before the merge.
  - Follow-ups: two older faults found on the way are in `known-issues.md` (Zzap gun, weapon skill); the low findings are in the parking lot.
  - Docs: `scripts/README.md`, `scripts/bsdata/README.md`, `src/data/README.md`, the `data-audit` and `orchestrator-worktree` skills; data repo `DATA-NOTES.md` and two print checks.

- [x] **20.00 Design for the [Crucible] characters** *(design only; owner agreed to the screen 2026-12-24)*
  - The design is `tasks/taskImplDesign/20.00-crucible-characters.md` and stays there until 20.30 is merged: picks are ordinary wargear options in ordinary choice groups, an option may carry what it does (`PickEffect`), a price step per weapon (`WeaponStep`), `resolveUnit` for the statline and abilities that a unit's picks give it, no new save format, and one screen at 390 px.
  - All 80 entries in 21 faction files fit that shape; the five characters worked through with values and the screen are in the private data repo, `docs/20.00-*`. The weapons, first planned as a task of their own, can't go first alone: the work was regrouped into 20.10, 20.20 and 20.30.
  - Owner's answers: picks that a click makes impossible are taken off at once, with a line that names them; the two army limits refuse; the screen as drawn.
  - Left open, for 20.10: whether a Ghost Warrior may take pistols (recommended: yes). One fault found on the way waits in `known-issues.md`.
  - Docs: no change needed.

- [x] **20.10 [Crucible] characters: choosing the picks** *(owner's screen decision 2026-12-24; merged 2026-12-24)*
  - All 62 [Crucible] characters (90 entries in 25 faction files, ten of them new) offer their god, specialism, ability and weapons as ordinary wargear options with limits and dependencies. `applyCrucible` (`scripts/bsdata/crucible.ts`, with `crucibleRead.ts`, `crucibleLimits.ts`, `crucibleExpress.ts`) judges BSData's `hidden` and keyword conditions in every state and writes them as `limitModifiers`; `crucibleTable.ts` holds what the saved rules page says otherwise. An unread condition, an unused row or a shared limit with one name fails the run.
  - `crucibleChapters.ts` gives Black Templars, Blood Angels, Dark Angels and Space Wolves their own copy of the Space Marines characters where the picks differ: 1,778 units instead of 1,768. Tri-lobe Vectors are three model types. Three weapons the page offers and BSData doesn't list are taken from other entries, two of them with the page's numbers (`stat-corrections.json`).
  - Six ordinary units got options BSData keeps in linked groups (`modelGroupLinks.ts`): Reavers, Ynnari Reavers, Broadside Battlesuits, XV9 Hazard Battlesuits [Legends], and the heavy weapon of both Deathwatch Terminator squads.
  - Checked with a new tool built by another agent from the page alone (`crucible-check`, data repo's `data-checks` skill): 91 entries, 363 states, no difference. 18 characters were also compared by hand. QA ran 710 full sets and 1,523 changes of god or specialism through the app's functions, and found what the tool had missed: the page marks only one of two weapons that exclude each other (Reliquant Knight). The tool now reads such a footnote with the page's builder data.
  - Saved picks the rules never allow a character are dropped at load: no users yet, so old saves need no conversion (owner).
  - Left for 20.20 and 20.30: listed in the design under "Settled for 20.10". Two entries went to `known-issues.md` (Emperor's Children meltagun; units kept when an army changes faction or chapter).
  - Docs: `scripts/README.md`, `scripts/bsdata/README.md`, `src/data/README.md`, data repo `10th/DATA-NOTES.md` and `data-checks/SKILL.md`; `data-audit/SKILL.md` and the note in `known-validate-errors.json` (unit count). Caught by: implementer the READMEs, `DATA-NOTES.md`, `data-audit`; reviewer `src/data/README.md` (chapter files); sync `data-checks/SKILL.md` (data size).

- [x] **20.40 Two small screen changes** *(owner-approved 2026-12-23; merged 2026-12-24)*
  - The title "Edit Army" is centred, like "Create New Army" (`EditArmyModal.tsx`), and an army's card in the list shows at most three lines of its note, then "…" (`line-clamp-3` in `ArmyCard.tsx`). The army's own screen (`ArmyHeaderCard.tsx`) still shows the whole note; nothing stored changed. Nothing to do with [Crucible]: it was put first in Batch 17 so it wasn't forgotten.
  - Checked at 390 px in both themes with no note, a short one, a long one (eight lines cut to three) and a single word of 260 letters. A short note keeps its size, colour and spacing.
  - Docs: `src/components/README.md` now says a form's title is centred. Caught by: sync `src/components/README.md`.

## Audit of 10th edition against print (completed 2026-12-23)

- [x] **21.60 Full audit of 10th edition against print** *(owner-approved 2026-12-22, one Opus sub-agent at high effort; merged 2026-12-23)*
  - 1,681 of 1,768 units compared with Wahapedia's export by script; all 1,768 run through the app's own functions. Log: `tasks/21.60-audit-log.md`; values and scripts in the data repo (merge `d362f95`). No code or data changed.
  - Main cause: the parser leaves things out without saying so. Every finding is in a task of Batch 18.
  - Not compared: [Crucible] characters with their book, which units a leader may join, unit keywords, screens.
  - Docs: no change needed.

## Batch 18, first task (completed 2026-12-24)

- [x] **21.70 A permanent print check** *(owner-approved 2026-12-23, before Batch 17; merged 2026-12-24)*
  - `print-check.mjs` in the data repo's `data-checks` skill compares all 34 faction files, and what the app's own wargear functions do with them, with the saved print export, in about 30 seconds. It lists only differences nobody has judged. All 4,683 known ones are in `print-differences/`: 2,795 belong to a task of Batches 17 and 18, 1,641 are accepted with a reason checked against print, and 247, under 21 titles, were new; the owner placed them in Batch 18 the same day. Data repo merge `c7a8c69`.
  - `print-clicks.mjs` (every button of every unit, about 11 minutes) and `print-show.mjs` (one unit beside print) are commands of their own. The rest of the 21.60 scripts stays in `docs/21.60-scripts/` until Batch 18 ends; `docs/21.60-starters/` is gone.
  - In this repo: each of the seven known validation errors has a task (three, 21.00) or a reason (four helper datasheets), and `validate-errors.mjs` refuses an entry without one.
  - Why: every parser change can now be compared with print, so a fix shows as gone and a new fault as new. No faction file, parser or app code changed.
  - Checked: a reviewer checked the judged lists, and pressed through all 296 accepted lines where the app seems to fall short of print: none was a fault. QA damaged fields in over 2,000 ways and seeded 104 faults. Its main finds, all fixed: the sign of AP was not compared, and a missing faction file went unnoticed.
  - Can't check: [Crucible] characters and seven other units (not in the export), enhancements, who a leader may join, which weapon a choice takes off. Full list: "What it can't check" in the data repo's `data-checks/SKILL.md`.
  - Withdrawn on the way: D-07 (the squads without a leader at the start are as print has them).
  - Docs: `data-audit` and `reviewer-checklist` skills, `scripts/README.md`, `21.60-audit-log.md`, `batch-18-10th-print-faults.md`, `parking-lot.md`; data repo `AGENTS.md`, `README.md`, `data-checks` skill, `docs/21.60-print-audit.md`. Caught by: implementer the data repo's and `data-audit`; reviewer and QA the limits in `data-checks`; sync the rest.

## Batch 19 — weapon cards and delete questions (completed 2026-12-23)

- [x] **22.00 Show each weapon's Ballistic or Weapon Skill** *(owner-approved 2026-12-23; merged 2026-12-23)*
  - 10th weapons now use the row 11th weapons already had (`WeaponRows.tsx`): the full name on its own line, then six labelled cells with BS or WS, on the unit card and in the unit picker. A weapon with no roll to hit reads `N/A` (`formatHitRoll`, `characteristics.ts`); an 11th one keeps its dash. The old column row and its headings are gone. No data or parser change.
  - Why: print gives every weapon a roll to hit and the card left it out. The old row also cut names off, so two profiles of one weapon looked the same, and dice values ran out of their cell. The price is a longer card.
  - Checked: all 11,454 10th weapons against the data (6,761 BS, 3,917 WS, 776 `N/A`), and 1,299 11th units with identical HTML before and after, both by the implementer and again by the reviewer. QA measured 4,833 rows at 375 px, among them every unit of nine factions: no overflow, smallest gap between two values 9.7 px. Not measured: the other factions, and narrower screens.
  - Found on the way: 10th cards show no weapon keywords (`known-issues.md`; B-03 in the audit log said they did).
  - Docs: `src/components/README.md`, `src/utils/README.md`, both files in `designs/`, `21.60-audit-log.md` (B-03), `parking-lot.md`. Caught by: implementer both READMEs; reviewer none; sync both designs (11 statements, by a separate read-only agent), the audit log and the parking lot.

- [x] **22.10 Show weapon keywords on the 10th edition cards** *(owner-approved 2026-12-23; merged 2026-12-23)*
  - `WeaponRow` (`WeaponRows.tsx`) now draws `Weapon.abilities` as tags for every weapon; the condition that kept them to 11th weapons is gone. They show as the data writes them, on the unit card and in the unit picker. The 10th `type` stays hidden: it is a parser guess, not a printed keyword. No data or parser change, and no test (display only).
  - Why: print lists keywords with every weapon and the data had them, but 10th cards left them out (found in 22.00).
  - Checked: all 11,454 10th weapons against the data (8,182 with keywords, at most five each) and 6,210 11th weapons with identical HTML before and after, by the implementer and again by the reviewer. QA compared every unit of seven factions in the picker at 390 px (835 units, 6,216 tags) and two factions and two cards at 375 px: no overflow or overlap. Not measured: the other factions, and narrower screens.
  - Left open: the same keyword with different capitals and raw markup in ability text (`parking-lot.md`), misspelled keywords (21.80), what a keyword does (21.30).
  - Docs: no doc said 10th cards hide keywords; both READMEs read, still true. Caught by: implementer one code comment outside the component; reviewer none; sync none.

- [x] **22.20 Ask before a delete that loses work** *(owner-approved and designed 2026-12-23; merged 2026-12-23)*
  - "Delete Army" and a unit's "Delete" acted at the first tap and can't be undone. An army now always asks. A unit asks only when `isUnitChanged` (`src/utils/unitChanges.ts`) finds a choice that differs from what `createArmyUnit` gives, or when its datasheet is missing; an unchanged one still goes at once.
  - Every delete question, Clear All and backups included, is `ConfirmDialog`: a native modal `<dialog>` in the centre of the screen that names what is deleted, "DELETE" above a slightly larger "CANCEL". It ignores clicks in its first 500 ms, so a double tap never confirms. The unit's ⋮ menu moved to `UnitMenu`.
  - The first version asked inside the card and the menu. QA found its buttons out of sight for a unit low on the screen; the owner then chose the pop-up and its look.
  - Checked: all 1,768 units count as unchanged when added and after a save and load, and about 27,000 simulated clicks held no missed change (reviewer). QA: only the tapped thing goes, twins included; other tabs, read-only, a refused save, Escape, Tab. The final look measured for all four questions at three sizes, across light and dark, and 12 real double taps (mouse and touch) exactly on "DELETE" or "CANCEL": nothing deleted. Not checked: a real phone.
  - Accepted: in nine squads adding an item and taking it off leaves a model on another loadout entry, so an unchanged-looking unit asks. Three low leftovers are in `parking-lot.md`.
  - Docs: `src/components/README.md`, `src/utils/README.md`. Caught by: implementers both; reviewers none; sync none.

## Batch 20 — army form fields (completed 2026-12-23)

- [x] **22.30 More room in the army form, and "source" becomes a note** *(owner's list and decisions of 2026-12-23; merged 2026-12-23)*
  - Create Army and Edit Army: "(optional)" sits under its label, so the label column went from 128 to 80 px and every field is 48 px wider (204 in Create, 236 in Edit at 390 px). The label and field look are in `formStyles.ts`. `FormSelect` draws the dropdowns like the text fields, with the app's own arrow, because a native one is 1 px lower and starts its text 4 px further in.
  - "Create New Army" and the message in both export pop-ups are centred. The owner looked at the older pop-ups and finds them fine otherwise: a form with labelled fields is different from a question.
  - `Army.source` is `note` in the code, saved armies and exported files. No conversion, and the format version stays 6, because the app has no users yet (owner). An army saved before keeps its old key unseen; a file with one is imported with a warning about an unknown field.
  - Checked: tests changed only by the name (the reviewer also ran 14 kinds of note through save, load, export and import). QA: notes up to 5,000 characters, HTML, damaged files, keyboard use, two tabs, every faction and detachment name in the dropdowns. Not checked: a real phone, a screen reader.
  - Docs: `src/components/README.md`, `.claude/rules/persistence.md`, `.claude/rules/army-import.md`. Caught by: implementer all three (named in the brief); reviewer none; sync none.

---

## Records moved from `tasks.md` (2026-12-21, task 12.02)

### Order of work, batches 1-7 (owner-approved 2026-12-15)

~~7.11~~, ~~7.8~~, ~~6.20~~, ~~6.21~~ and ~~6.11b~~ (done 2026-12-15) → 6.19a–f → 6.9b. 6.18 fits in alongside. Batch 2 (~~6.19a~~, ~~7.10~~) done 2026-12-16. Batch 3: ~~6.19b→f~~ (done 2026-12-16), with ~~6.9b's parser fixes~~ (done 2026-12-16) alongside. **Batch 4** (owner-approved 2026-12-16 to run to the end without check-ins, stopping only if a problem comes up): ~~6.18~~ and ~~6.9c~~ (both merged 2026-12-16) in parallel (different files), then ~~6.9b~~ (merged 2026-12-16) on 6.9c's data, and last ~~6.11c~~ (read-only investigation, done 2026-12-16; owner: it is the batch's final task). Finish with a proposal for batch 5 (Process decisions): after batch 4 only 7.9 and the Parking Lot remain. From 7.11 on, each task's brief includes its tests.

**Batch 5** (owner-approved 2026-12-17; completed 2026-12-17): ~~8.00~~ (~~8.01~~–~~8.04~~; ~~8.40~~ absorbed), ~~8.10~~ (~~8.11~~–~~8.12~~), ~~8.20~~, ~~8.30~~ (~~8.31~~–~~8.32~~), and ~~8.50~~. **Batch 6** (owner's order, 2026-12-17): 9.00 → 9.10 → 9.20 → 9.30. **Batch 7** (completed 2026-12-19): ~~10.00~~–~~10.40~~ (read-only 11th edition research), ~~10.50~~ (wrote Batch 8). **Batch 8** (drafted 2026-12-19, updated 2026-12-20, awaiting owner approval): 11.00 → 11.10 → 11.20 → 11.30 → 11.40 → 11.50 → 11.60 → 11.70; `11.60` is datasheet and wargear hydration for the 11th edition rules (owner 2026-12-17) and `11.70` is the guided Port to 11th / direct 10th-JSON translator (owner 2026-12-20). Open tasks were renumbered on 2026-12-17 (Process decisions); each entry gives its old number.


### Ended process decision

- **Batches 5 and 6: more care, higher cost accepted.** For these two batches only, the orchestrator takes more time over each brief, verdict and merge. Sub-agents use Standard over Light, except for purely mechanical work, at high effort by default (the cap stays at high). QA Pass 1 runs on every code task, with about 60 steps, and about 30 for a re-verify. Heavy still needs the owner's yes for each task (ORCHESTRATOR.md §1a), but may be asked for in advance where a subtle error is costly (8.01, 8.03). This ends after batch 6 unless the owner extends it. *(2026-12-17; ended after batch 6 — standard `ORCHESTRATOR.md` routing resumed for batch 7+, 2026-12-19.)*

### BSData takedown and backup (settled: the snapshot is in the private data repo)

- **BSData backup (2026-12-17):** a secondary report says a Games Workshop DMCA notice (2026-11-12) took down BSData's repositories, `wh40k-10e` included. Verified 2026-12-19 (`10.00`): `github/dmca` `2026-11-12-warhammer.md` confirms Games Workshop took down 37 BSData repositories (including `wh40k-10e`, `wh40k-11e`, and `wh40k-11e-mfm`) and `api.github.com/orgs/BSData` returns 404. Wayback Machine check (2026-12-20): `BSData/wh40k-11e`, `wh40k-11e-mfm`, raw files, and zip archives have 0 snapshots; `wh40k-10e` has only HTML repo landing pages up to `2026-05-06`, older than local `52914f2`. If true, our local `raw-data/` (a shallow clone of `wh40k-10e` at `52914f2`, 2026-06-24) may be the only copy the parser can use, and `scripts/fetch-data.js` deletes it before re-cloning. Owner: keep a copy of `raw-data/` somewhere safe, and don't run `fetch-data.js`. See 9.31.

# Batch 21 — guards, checker soundness and audit fixes

> The owner's specification of 2026-12-24, from an independent read-only audit since `cc97580b` (app) and `49f7dfb4` (data). Pre-approved. The tasks and their state are in [`tasks.md`](tasks.md); this file holds the detail their briefs are written from. `23.00` is merged.
> "Checked" lines are the orchestrator's own runs against `69109ce` (app) and `da6827e` (data) on 2026-12-24. An item without one still has to be checked before it is built.

**For every task:** each fix ships a regression test that fails without it and passes with it. All are High tier: review by a fresh agent, then QA, with CI green on the pushed tip. No new folders: reuse the worktrees listed in `tasks.md`. This repo is public, so no game text, stats or prices in code, tests or commit messages.

**Order:** 23.10 and 23.20 run side by side (different files, different worktrees). 23.31 takes the first worktree that comes free, then 23.32. 23.40 runs on the 11.56 worktrees and touches nothing the others touch.

## 23.10 Harden `agent-guard` and `check-no-game-data`

Worktree `openforge-wt3`. QA is adversarial: the main attack is a dangerous command or a data file that still gets through.

**`scripts/agent-guard/rules.mjs`**
- `del /s` and `erase /s` count as recursive; block `del` of a junction.
- PowerShell's colon form: `-Path:X`, `-LiteralPath:X`, `-Destination:X`, `-FilePath:X`, `-Command:X`; and flags such as `-ErrorAction:SilentlyContinue` must not swallow the next word.
- `git -c core.hooksPath` without `=`, `--config-env`, `--attr-source`, and `GIT_CONFIG_PARAMETERS` / `GIT_CONFIG_COUNT`.
- `bash -ce` and `-cx`; a positional `powershell "..."`; `node scripts/fetch-data --force-live-fetch` without `.js`; deletes that pass through a worktree's junction (`openforge-wt/node_modules/vitest`); bash `[!...]` and `{a,b}`; `FileSystem::` prefixes.
- With an unknown shell, one dialect must never hide an unquoted destructive command from the other.

**`antigravity.mjs`:** pass `shell: process.platform === 'win32' ? 'powershell' : 'unknown'`.

**`paths.mjs`:** protect `11th/faction-packs/`.

**`scripts/check-no-game-data.mjs`:** match the blocked folders (`raw-data/`, `10th/`, `11th/`, `factions-v*/`, `faction-packs/`) at any depth, and recognise the 11th edition source and report files by their JSON shape (`game-datacards`, `40kdc-data`, `gaps-and-conflicts.json`) as well as `pointTiers` and `modelGroups`.

**Tests:** a blocked and an allowed row for every bypass, in `rules.test.ts`, `adapters.test.ts` and `check-no-game-data.test.ts`.

*Checked:* every bypass above gets through today. Two things the audit doesn't say:
- "At any depth" would block three tracked files of our own: `src/data/editions/10th/reference.ts`, `src/data/editions/11th/reference.ts` and `src/data/fallback/factions-v3/space-marines.json`. They need exact exemptions, and nothing else beside them may slip through.
- A plain `node scripts/fetch-data` stays allowed: the script refuses to run without the flag.

## 23.20 `print-check` false passes, lost `<infoGroup>` profiles, `unit-find` links

App worktree `openforge-wt2`, data worktree `warhammerEditionData-wt10`, linked to each other.

**App, `scripts/bsdata/common.ts`:** `profilesOf()` goes into `<infoGroups>` and `<infoLink type="infoGroup">`. It brings back the plasma gun profiles of the Damned Legionnaires [Legends]; regenerate the data and take their two entries off `print-differences/weapons.json`.

**Data repo, `data-checks`:**
- `print-walks.mjs`, `judge()`: a legal count that always carries a warning must fail, not return `ok` (`s.clean && s.got >= asked`); baseline `clean()` on `walk.u`.
- `print-text.mjs`, `sameText()`: `signs()` strips `**` and `^^` and the designer's note, and sees a sign after a letter (`AP+1` against `AP-1`).
- `print-check-abilities.mjs`: don't skip a missing second Core value, or a second datasheet ability of the same name, because "ours has one of that name".
- `print-check-points.mjs`: run `compareTiers` on mixed cost tables too; remove the dead `WargearOption.points` check.
- `unit-find-json.mjs`: show leader links that stand in another folder.

*Checked:* `sameText` calls `**+1**` and `**-1**` the same, and `AP+1` and `AP-1`; it calls a text with a designer's note different from the same text without it. `judge` returns `ok` for a legal count that only a warned state reaches. Corrections:
- None of the 7,641 options in the 10th data has `points`, and the app's type has no such field. Item prices are in the unit's `wargearPoints`, so the surcharge comparison should read that, not just lose its dead part.
- Every leader link resolves in its own folder. What `unit-find` misses is the other direction: a bodyguard unit that also has a record in another folder doesn't show the link there. The audit counts 21, the orchestrator 24; settle the number.

Differences the stricter checks bring up are judged one by one: a real fault goes to its Batch 18 task or to `known-issues.md`, never onto an accepted list to make the run pass.

## 23.30 App bugs

Split in two, because only the second half needs the browser.

### 23.31 Logic

- **Import and reload agree on rosters** (`rosterLoader.ts`, `armyImport.ts`): `roster: ""` passes import as a 0-point stand-in and then loads the generic units on reload. One shared predicate for both.
- **`src/editions/chapterOverlays.ts`:** reject arrays; `Object.create(null)` or a safe-key test; own properties only; copy `excludedBaseUnitIds`; tests with hostile input.
- **Battle Mode (`rulePhases.ts`)**, rules hidden in a phase where they still matter: `STATE` matches short stems anywhere (`led`, `seen`); `FOLLOWS_ON` accepts any sentence that starts with "it" or "until"; `OUTLASTS` misses "destroyed", a bare "round", "either player's" and "each player's"; charge bans without "this turn"; two triggers without a comma. Regression tests, and a sanity test over the real data.
- **Reference search (`referenceData.ts`):** also search `timing` and `<n> CP`; correct "Munitorium" to "Munitorum" in `src/data/editions/11th/reference.ts`.
- **Leftover picks (`typeWargear.ts`, `unitChanges.ts`):** run `pruneStale` again after `applyCount` brings a member to 0, so that adding a model, picking gear and removing it leaves no picks and `isUnitChanged` is false; also normalise redundant default picks on filled groups.
- **Price tiers (`pointTiers.ts`, `unitUtils.ts`):** `getUsableTiers` rejects compositions without models and prices that aren't finite numbers; `getUnitPickerPrice` survives null and malformed tiers.

*Checked:* the empty roster, all the overlay faults (a `__proto__` key does change the result's prototype), the phase faults except the bare "battle round", the search, the tier faults (`getUnitPickerPrice` throws on `[null]` and on a string), and the leftover picks on Broadside Battlesuits, for every item. Not reproduced: leftover picks on the Outrider Squad's ATV. In the 10th data the phase faults touch few rules (three of 315 with a phase match the "until" wordings).

### 23.32 Screens

- **Form ids:** `OpenForgeTab`, `NewArmyModal`, `EditArmyModal`, `FactionSelects` and `ArmyNoteField` make their ids with `useId()`. Opening `EditArmyModal`, or an army, closes the inline `NewArmyModal`.
- **An army can't move to a faction or chapter its units don't belong to** (from `known-issues.md`; owner, 2026-12-24: rules are followed without asking). Today a Blood Angels army changed to Space Wolves keeps its Blood Angels units, without a warning.
  - `EditArmyModal` refuses the change while the army holds units the new roster doesn't have, and names them. Nothing is removed by the click. The other fields can still be saved.
  - A unit belongs when the unit picker of the new faction or chapter would offer its datasheet. Stand-ins for a missing datasheet don't block: nothing is known about them.
  - An army that already holds such units (saved or imported) loads whole, with a warning that names them (`armyCompositionWarnings.ts`).
  - If the new roster can't be loaded, the change is refused with a message that says so, and can be tried again.

## 23.40 11th edition parser and checker

On `openforge-wt` and `warhammerEditionData-wt`, before 11.56 merges. First merge `main` into the app branch: it conflicts in `scripts/ed11/run.test.ts` and `scripts/ed11/unit/fromKdc.ts`. The parser and the checker are changed by different agents, each from `11th/FORMAT.md` and never from the other's code: in 11.56 the two once agreed on a wrong rule.

- **`scripts/ed11/output.ts`:** protect `11th/faction-packs/`.
- **`scripts/ed11/unit/notation.ts`:** `titleCase` never reaches its `^anti-` part, so all 453 tags read "Anti-infantry"; rebuild them, and stop `check-11e-text.mjs` from lowercasing the fault away. `parseTag` reads `2D3`. Direct tests for `formatTag` and `parseTag`.
- **`check-11e-report.mjs`, `check-11e-compare.mjs`, `check-11e.mjs`:** accept what the parser really writes for `no-update-page` and `wargear-name-unused`, and replace the made-up shapes in `check-11e.test.mjs` (from line 1557) by a run of the real parser.
- **Three faults the parser and the checker share.** `11th/FORMAT.md` first, then each side:
  1. `kdcLimits.ts` and `check-11e-limits.mjs`: filter to `modelId` before testing `startsWithAll`.
  2. The same two: cap a variant sum over several models at `squad.size` when `composition` is null.
  3. `composition.ts` and `check-11e-sources.mjs`: the full stop of an abbreviation ("St. Celestine", "Mk.IV") doesn't make a remark.
- **Text and values:** `printedRules.ts` against `check-11e-sentences.mjs` (`**` as footnote or bold, bracketed remarks, capitals); `printedText.ts` ("Both models...", both and each, Oxford commas); `invulnerable.ts` (Oxford commas, the detail of a reworded rule); `nulls.ts` (`wargear.inexpressible[...].constraint`); `build.ts` (`Number(null)` on `added_models`); `check-11e-sources.mjs` (key `Abilities.csv` by faction and id, leave out Combat Patrol and virtual units, filter aliases by faction, enforce `sharedNames`).

*Checked:* the lower-case tags in the files, the `parseTag` pattern, the missing protection in `output.ts` and the abbreviation pattern. The rest is still to be checked.

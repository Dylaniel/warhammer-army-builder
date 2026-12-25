# Batch 21 — guards, checker soundness and audit fixes

> The owner's specification of 2026-12-24, from an independent read-only audit since `cc97580b` (app) and `49f7dfb4` (data). Pre-approved. The tasks and their state are in [`tasks.md`](tasks.md); this file holds the detail their briefs are written from. `23.00` is merged.
> "Checked" lines are the orchestrator's own runs against `69109ce` (app) and `da6827e` (data) on 2026-12-24. An item without one still has to be checked before it is built.

**For every task:** each fix ships a regression test that fails without it and passes with it. All are High tier: review by a fresh agent, then QA, with CI green on the pushed tip. No new folders: reuse the worktrees listed in `tasks.md`. This repo is public, so no game text, stats or prices in code, tests or commit messages.

**Order:** 23.10 and 23.20 run side by side (different files, different worktrees). 23.31 takes the first worktree that comes free, then 23.32. 23.40 runs on the 11.56 worktrees and touches nothing the others touch.

## Where it stands (2026-12-25, stopped at the usage limit)

Nothing of 23.10–23.40 is merged. Every branch is pushed and no agent is running.

- **23.10** (`openforge-wt3`, `a2fb69a`, CI green): approved in its second review. **Next:** QA from the start (the first run was stopped before it reported), then merge. Known and left: the match loop for `git worktree remove` has no `isLate` check.
- **23.20** (`openforge-wt2` `fb3fcbb`, CI green; `warhammerEditionData-wt10`): the review asked for changes. The fixer was stopped early; its last data commit is `wip:`, unfinished and untested. **Next:** a fresh fixer for these points, then the second and last review, then data QA and the merge in both repos.
  1. `print-text.mjs`, `textDifference`: the fingerprint leaves out signs, so a flipped sign in a text with a listed difference goes unseen. Lines with equal signs keep theirs; judge and refile the others.
  2. No test fails without: the number masking (`print-walks.mjs`), the `!reported.has(tier)` guard (`print-check-points.mjs`), the same-size condition in `cleanFrom`, the leader's role from the link's folder (`unit-find-json.mjs`).
  3. Low: the Decimator [Legends] hellflamer line is partly the `max` fault filed under 21.21; a "together" total held only with a warning should be a difference; mask only the count the app writes, not digits in names, and correct that comment; an allied price line counts as print pricing that size.
- **23.40, parser** (`openforge-wt`, `0ce7b02`, CI green): the review's five points are fixed and checked; the output is unchanged. **Next:** the second and last review.
- **23.40, checker** (`warhammerEditionData-wt`, `5ccf9e5`): the review asked for changes, with no fault found on real data. **Next:** a fresh fixer who doesn't read the parser, then the second and last review.
  1. No test fails without: the `Math.min(sizeOf(s), …)` in `check-11e-limits.mjs`; `runs()` ignoring bold in `check-11e-compare.mjs`; the Combat Patrol filter on records two ids share (`check-11e-sources.mjs`); `AND` in capitals between two names (`check-11e-sentences.mjs`); a surplus `no-update-page` in a `--faction` or `--unit` run (`check-11e.mjs`).
  2. `SKILL.md` still says added models have no real case; two factions have some.
- **`11th/FORMAT.md`, for the orchestrator, before that fixer starts:** the `D` of `2D3` is a capital; an unknown count is written `?`; whether marks after a full stop or bracket can be a bold pair; whether "when the whole is no model's name" holds for two names too; a chapter's own record goes before a shared one; any choice led by `and` or `or` leaves the sentence unread, not just the last; the `Not about one unit` heading may stand once per faction.
- **Last step of 23.40:** rebuild the unit files on the data branch `task-11.56-all-factions`, merge the checker's branch, run the new checker: 0 differences. On the parser's current output it already finds 0.
- **23.31** takes the first worktree that comes free, then 23.32.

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
- **On hold (owner, 2026-12-24), so not part of this task:** changing an army's faction or chapter while it holds units the new one can't take. It is in [`known-issues.md`](known-issues.md) as provisional, with the design thought out so far.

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

*Checked (2026-12-24), before the briefs:*
- **State:** `main` is merged into the app branch (`6ca8cbd`, CI green, parser output byte-identical before and after). The rules are settled in `FORMAT.md` (data repo, `task-11.56-checker`, `8beaa6a` and `e8e6324`), and that branch has the current unit files. On them the checker finds 0 differences; that is the baseline.
- **Real, and visible in today's files:** the lower-case `Anti-` tags. The checker hides them by lower-casing.
- **Real, but no source line triggers it today** (so only tests prove the fix): `2D3`, abbreviations in composition lines, capitals, `, and ` lists, a remark after a choice, "Both models" and "All models", a `null` inside a constraint (0 of 1,262) or in an added model (none of the 6 has bounds), `Abilities.csv` by id (16 ids repeat, always with the same text), the one `virtual` datasheet, aliases by faction (3 entries), and the save's detail. "Are both equipped with" stands in one real line.
- **Bold in option sentences:** the parser is right (a pair of `**` is bold); the checker is the one that is wrong.
- **The two notes:** `no-update-page` is accepted, but its made-up test shape is wrong. `wargear-name-unused` belongs to no faction, and the checker would report it as a fault.
- **Last step:** rebuild the unit files with the new parser on `task-11.56-all-factions` in the data repo, merge the checker's branch, and run the new checker on them: 0 differences.

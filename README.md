# OpenForge — Warhammer 40,000 Army Builder

A mobile-first army builder for Warhammer 40,000 10th edition. Build lists by faction and detachment, scale squads model group by model group with tier-based points, designate a Warlord, and run a phase-by-phase Battle Mode at the table.

Everything runs in the browser: armies are saved to `localStorage`, and there is no backend or account system.

## Getting started

```bash
npm install
npm run link:data   # optional: link local warhammerEditionData/10th/ for full faction data
npm run dev
```

Then open [http://localhost:3000](http://localhost:3000). The UI is designed around a 390×844 phone shell.

| Script | Does |
|---|---|
| `npm run dev` | Development server |
| `npm run build` / `npm start` | Production build and server |
| `npm run lint` | ESLint with Prettier (auto-fix) |
| `npm run link:data` | Link local `warhammerEditionData/10th/` into gitignored `src/data/` and `raw-data/` |
| `npm run parse:bsdata` | Regenerate unit data from BattleScribe catalogues (see `scripts/README.md`) |
| `npm test` | Unit tests (Vitest) |
| `npm run verify` | Every local check at once: type-check, lint, tests, doc checks, no-game-data (`-- --data` adds the data audit) |

## Stack

Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS 3.

## Layout

| Path | Contents |
|---|---|
| `src/app/` | Next.js entry (`layout.tsx`, `page.tsx`) |
| `src/components/` | UI: `OpenForgeApp` (shell and tabs), `OpenForgeTab` (army list), `ArmyDetailTab`, `UnitDetailTab`, `BattleModeTab`, modals, reference and profile tabs. See its README |
| `src/hooks/`, `src/utils/`, `src/types/` | Data loading, business logic (points, composition, storage, import and export), and the shared types in `army.ts`. See `src/utils/README.md` |
| `src/editions/` | What differs between 10th and 11th edition: factions, faction files, totals, warnings. See its README |
| `src/data/` | Faction unit data and detachments; read its README first |
| `scripts/` | Data pipeline scripts |
| `designs/` | Why the app is built the way it is, for parts that exist today (saved armies, wargear by model type) |
| `tasks/` | `tasks.md` (open work and decisions), a plan per large batch, `taskImplDesign/` (designs for work not built yet) and `TASKS_ARCHIVE.md` (completed work) |
| `.agents/` | `AGENTS.md` (engineering rules for every agent), `ORCHESTRATOR.md` (the orchestrator's role and policy), `RUNBOOK.md` (running and testing the app), `TABLETOP_RULES.md` (10th edition domain rules) |
| `.claude/` | Agent roles (`agents/`), procedures as skills (`skills/`), and rules for the files listed in each one's `paths:` (`rules/`). Claude Code reads these natively; `.agents/skills/` holds discovery stubs for Codex and Antigravity |
| `docs/archive/` | Superseded planning documents, kept for history |

## Working on this repo

AI agents start with `AGENTS.md` (Claude Code reaches it through `CLAUDE.md`), which says which guide applies to them. Contributors should read `.agents/AGENTS.md` before changing anything, the `README.md` of each folder they change, and `tasks/tasks.md` for what is in flight. A folder's `CLAUDE.md` only imports its README, so agents get it automatically.

## Licence

Copyright (C) 2025–2026 Dylaniel.

OpenForge's source code is free software: you can redistribute it and/or modify it under the terms of the GNU General Public License as published by the Free Software Foundation, either version 3 of the License, or (at your option) any later version. It is distributed in the hope that it will be useful, but WITHOUT ANY WARRANTY; without even the implied warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See [`LICENSE`](LICENSE) for the full text.

The licence covers this project's own code only. Warhammer 40,000 names, rules text and datasheet content are the property of Games Workshop, and the unit data derived from the BSData community catalogues is subject to that project's own terms; neither is licensed here.

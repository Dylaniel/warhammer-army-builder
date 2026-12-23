# Designs for unfinished tasks

This folder holds the design documents of tasks that are **planned or still being built**, and nothing else. How the finished app works, and why, is in [`designs/`](../../designs/). Owner's rules, 2026-12-23.

## Which tasks need a design

A task with a new data shape, a change to how armies are saved, a new screen, or work split between several agents. Any other task needs only its brief.

## Who does what

The agent that designs a task never builds it, so the plan is checked before there is code.

| Who | Does | Never |
|---|---|---|
| **Design agent** (a sub-agent whose brief asks for a design) | Writes the design here | Builds that task; changes or deletes another design |
| **Orchestrator** | Briefs the design agent, checks the design against the code, asks the owner about product choices, records the answers in the design, and commits it. Clears it away when the work is finished (below) | Writes the design itself. One that is wrong goes back to a design agent |
| **Implementer** | Builds from the design its brief names. If part of it is wrong or can't work, stops there and says so in the report | Edits the design |
| **Any sub-agent** | Says in its report if a design looks wrong or finished | Deletes, moves or renames a design; writes in `designs/` |

## Writing a design

- Name it `<task id>-<short-title>.md`, for example `20.00-crucible-characters.md`. Data that belongs to it gets the same task id in front.
- **Read the code in the codebase; don't write from memory.** Give the file and line behind each statement about how the app works today.
- Start with the task, the date, and the commit it was written against.
- This repo is public: no game text, stats or prices.
- The open tasks that need the design name its file, so that it's clear when nothing needs it any more.

## When the work is finished

A design is finished when **every** task that needs it is merged and verified, not just the first one. The orchestrator then does this, as part of the doc sync and before archiving the last of those tasks:

1. **Look for loose ends.** An idea or question in it that no task covers goes in the batch plan or the parking lot, and to the owner if it's theirs to decide.
2. **Decide if it belongs in `designs/`.** It does if it explains why a part of the app is built the way it is, and the code comments, folder READMEs and `.claude/rules/` don't already say so.
3. **If it does, write it there.** Add to the design that covers the same part, or make a new one. **Read the code in the codebase as you write, and never write from memory**, nor from the design, a report or a chat summary: open the files each statement is about. Describe what was really built, not the plan. Leave out build steps, line numbers, measurements that no longer matter, and anything replaced since.
4. **Have it checked.** The doc sync's read-only agent opens the code behind every statement and compares. Whoever wrote it is not the one who checks it. Fix what it finds and commit.
5. **Then clear it away.** Delete the original here together with its data files, fix what pointed to it, and say in the task's archive entry where it went and at which commit the original can be found.

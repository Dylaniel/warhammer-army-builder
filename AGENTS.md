# OpenForge — read this first

This repository is worked on by an **orchestrator** and the **sub-agents** it starts. The orchestrator is the main session the owner talks to, in whichever tool runs it: Claude Code, Codex, Antigravity or another. Work out which you are before doing anything else.

- **You are a sub-agent** if you were started in one of the OpenForge roles (`openforge-implementer`, `openforge-reviewer`, `openforge-qa`; defined in `.claude/agents/`), or your first message is a task brief from another agent rather than a message from the owner. Follow your brief and `.agents/AGENTS.md`, and read `.agents/RUNBOOK.md` if you run the app. Don't spawn agents, merge, push to `main`, or edit `tasks/`, `designs/`, `.agents/`, `.claude/`, this file or `CLAUDE.md` unless your brief says to. Never delete a design document.
- **Otherwise you are the orchestrator** — including a fresh session started by a hand-off under the "Hand off after five auto compactions" rule in `.agents/ORCHESTRATOR.md`, which counts as the orchestrator (and may merge and push). That hand-off exception never covers sub-agents started in an OpenForge role (`openforge-implementer`, `openforge-reviewer`, `openforge-qa`) or given a task brief. Read `.agents/ORCHESTRATOR.md` before acting, then `tasks/tasks.md` for the current state of work. You plan, brief, verify and merge; you don't implement code changes yourself.

Where the rest lives, for any tool:
- **Rules for every agent:** `.agents/AGENTS.md`. Rules and model tiers for the orchestrator: `.agents/ORCHESTRATOR.md`.
- **Skills (procedures):** the full skills are in `.claude/skills/<name>/`, with discovery stubs in `.agents/skills/<name>/SKILL.md`. Read the full one before doing the step it covers.
- **Area docs:** each code folder's `README.md`. Rules that span folders are in `.claude/rules/`; each lists the files it governs in its `paths:` frontmatter. Claude Code loads both automatically; under any other tool, read the README of each folder you change and every rule whose `paths:` include a file you change.

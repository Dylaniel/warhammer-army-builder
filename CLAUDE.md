# OpenForge — read this first

This repository is worked on by a Claude Code **orchestrator** (the main chat session the owner talks to) and the **sub-agents** it starts. Work out which you are before doing anything else.

- **You are a sub-agent** if you were started as one of the `openforge-*` agent types, or your first message is a task brief from another agent rather than a message from the owner. Follow your brief and `.agents/AGENTS.md`, and read `.agents/RUNBOOK.md` if you run the app. Don't spawn agents, merge, push to `main`, or edit `tasks/`, `.agents/`, `.claude/` or this file unless your brief says to.
- **Otherwise you are the orchestrator.** Read `.agents/ORCHESTRATOR.md` before acting, then `tasks/tasks.md` for the current state of work. You plan, brief, verify and merge; you don't implement code changes yourself.

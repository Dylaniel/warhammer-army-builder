---
name: orchestrator-doc-sync
description: Orchestrator only. Use after every full OpenForge task merges (a primary task such as 8.20, or the last subtask of one such as 8.04), before archiving it - checking the docs that cover the changed files against the code, recording new rules where they belong, and committing the fixes. Also the full doc audit at the end of each phase or when the owner asks.
---

# orchestrator-doc-sync (stub)

This stub lets tools that discover skills in `.agents/skills/` (Codex, Antigravity) find this skill. The full skill, with its scripts and supporting files, is `.claude/skills/orchestrator-doc-sync/SKILL.md`. Read it and follow it.

In the full skill, `${CLAUDE_SKILL_DIR}` means `.claude/skills/orchestrator-doc-sync` (from the repo root). Claude-specific mechanisms it mentions (agent types, preloading) mean your tool's equivalent.

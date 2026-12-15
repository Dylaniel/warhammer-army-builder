---
name: data-audit
description: Reusable checks for generated faction data and BSData parser changes. Scripts check src/data/factions-v3 structure and wargear integrity, diff units against a git ref, rerun the parser in a scratch copy and byte-compare its output, round-trip every unit through army import/export, and find BSData entries by id or name.
---

# data-audit (stub)

This stub lets tools that discover skills in `.agents/skills/` (Codex, Antigravity) find this skill. The full skill, with its scripts and supporting files, is `.claude/skills/data-audit/SKILL.md`. Read it and follow it.

In the full skill, `${CLAUDE_SKILL_DIR}` means `.claude/skills/data-audit` (from the repo root). Claude-specific mechanisms it mentions (agent types, preloading) mean your tool's equivalent.

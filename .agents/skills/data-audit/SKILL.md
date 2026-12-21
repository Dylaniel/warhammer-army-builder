---
name: data-audit
description: Checks that run this app's parser and import code over the faction data - rerun the parser in a scratch copy and byte-compare its output, and round-trip every unit through army import/export. Data-only checks (integrity, unit diffs, BSData lookup) are the data repo's data-checks skill.
---

# data-audit (stub)

This stub lets tools that discover skills in `.agents/skills/` (Codex, Antigravity) find this skill. The full skill, with its scripts and supporting files, is `.claude/skills/data-audit/SKILL.md`. Read it and follow it.

In the full skill, `${CLAUDE_SKILL_DIR}` means `.claude/skills/data-audit` (from the repo root). Claude-specific mechanisms it mentions (agent types, preloading) mean your tool's equivalent.

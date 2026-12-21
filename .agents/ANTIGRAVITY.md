# Antigravity sessions

> Only for an orchestrator running in Antigravity (owner decision 2026-12-17). It adds to `.agents/ORCHESTRATOR.md` §0; tiers and § numbers below refer to that file.

- **Sub-agent model defaults:** Originally configured for **Claude Sonnet 5.5** with **Gemini Hydrogen** as fallback, then switched by the owner on 2026-12-17 to inherit **Gemini Hydrogen** directly after Claude's 5-hour third-party quota ran out on the first spawn. Purely mechanical Light-tier work uses Flash Lite (`flash_lite`). Heavy still needs the owner's explicit yes per task (§1a).
- **Mapping to `invoke_subagent`:** its `Model` parameter accepts only `inherit` (default), `flash_lite`, `flash` and `pro`, not model names. Verified 2026-12-17 from the sub-agents' transcript logs (a sub-agent can't name its own model; read `"model"` in `<brain>/<conversation-id>/.system_generated/logs/transcript.jsonl`):

  | `Model` | Runs on |
  |---|---|
  | omitted or `inherit` | whichever sub-agent model Antigravity's settings specify (Sonnet 5.5 when Claude quota is used; currently switched to Hydrogen) |
  | `flash` | Gemini 4 Hydrogen (`gemini-4-hydrogen-tiered-high`): always available directly as the Hydrogen Standard option / Claude quota fallback |
  | `flash_lite` | Flash Lite: purely mechanical work |
  | `pro` | the Heavy tier: only with the owner's yes (§1a) |

  - On Claude quota exhaustion (when using Sonnet): wait and resume a cut-off sub-agent if possible; otherwise spawn the next Standard agent with `Model: "flash"` (Hydrogen). No owner action is needed, and reviews and QA stay private to each sub-agent (unlike `swarm`).
  - Use `invoke_subagent`, never `swarm`, unless the owner invokes `/swarm`.
- **Manual context and role loading:** Antigravity doesn't auto-load Claude Code's folder `CLAUDE.md` imports, `.claude/rules/*.md` `paths:` rules or the `skills:` frontmatter of `.claude/agents/*.md`.
  - Before briefing a change, read the `README.md` of each folder it touches, every `.claude/rules/*.md` whose `paths:` lists a changed file, and the full `.claude/skills/<name>/SKILL.md` (not just the `.agents/skills/` stub).
  - Define each sub-agent role with `define_subagent` from the body of `.claude/agents/openforge-*.md` (or paste it into the brief). Name `.agents/AGENTS.md`, the relevant READMEs and rules, and the role's skill paths (`reviewer-checklist`, `qa-browser-harness`, `data-audit`) under Required reading.

# Antigravity sessions

> Only for an orchestrator running in Antigravity (owner decision 2026-12-17). It adds to `.agents/ORCHESTRATOR.md` §0; tiers and § numbers below refer to that file.

- **Sub-agent models:** pass `Model` every time. `inherit` runs the sub-agent on this session's own model (seen 2026-12-21: `gemini-4-neon-high`, a Heavy model, which needs the owner's yes, §1a); treat leaving it out the same way.

  | `Model` | Runs on |
  |---|---|
  | `flash` | Gemini 4 Hydrogen: the default for Standard work (owner, 2026-12-17) |
  | `flash_lite` | Flash Lite: purely mechanical work |
  | `inherit`, `pro` | Heavy when this session is; only with the owner's yes |

  - Explicit model and effort names are also offered, but untested here. To see what a sub-agent ran on, read `"model"` in `<brain>/<conversation-id>/.system_generated/logs/transcript.jsonl`; it can't tell you itself.
  - Use `invoke_subagent`, never `swarm`, unless the owner invokes `/swarm`.
- **Commands** run in Windows PowerShell 5.1, not Git Bash: translate the bash examples in the skills and RUNBOOK (no `&&`). There are no tools for deleting, moving or searching files, so those are commands too.
- **Commits can fail.** With the permission setting on manual review, `git commit` stopped with "Permission denied" on `.git/index.lock`, probably because commands ran in a sandbox. Don't work around it: tell the owner.
- **The agent guard runs here** (`.agents/hooks.json`) on every tool call, for sub-agents too. If it blocks you, do what its message says or report it; don't reach the same end another way. It misses some deletes (`scripts/README.md`, "The agent guard"), so stay careful near linked folders.
- **The hand-off hook runs here too** (`.agents/hooks.json`, `PreInvocation`; `ORCHESTRATOR.md`, "Session start"). Confirmed live 2026-12-26 (Antigravity hub-2.43.1, Windows PowerShell 5.1): `.agents/hooks.json` loads when a conversation or sub-agent starts (not mid-turn in an already-running session); stdin delivers `rootConversationId` (not in hook env; equal to `conversationId` for main/created conversations and parent ID for sub-agents) and a plain Windows `transcriptPath` to `transcript_full.jsonl`; `CHECKPOINT` lines match; sub-agents return `{}` (ignored); `injectSteps` delivers the message to step 1; and native hand-off works via `POST http://$ANTIGRAVITY_LS_ADDRESS/product.v1.ConversationService/CreateConversation` (`x-antigravity-csrf-token: $ANTIGRAVITY_CSRF_TOKEN`, `{ projectId: $ANTIGRAVITY_PROJECT_ID, title, model, prompt: [{ text }] }`).
- **Browser:** RUNBOOK's `mcp__Claude_Browser__*` tools don't exist here. A browser sub-agent is offered; it is untested on `localhost:3000`.
- **What loads by itself:** `AGENTS.md`, `.agents/AGENTS.md` and the skill stubs in `.agents/skills/`. Nothing carries over from earlier conversations.
- **Manual context and role loading:** Antigravity doesn't auto-load Claude Code's folder `CLAUDE.md` imports, `.claude/rules/*.md` `paths:` rules or the `skills:` frontmatter of `.claude/agents/*.md`.
  - Before briefing a change, read the `README.md` of each folder it touches, every `.claude/rules/*.md` whose `paths:` lists a changed file, and the full `.claude/skills/<name>/SKILL.md` (not just the `.agents/skills/` stub).
  - Define each sub-agent role with `define_subagent` from the body of `.claude/agents/openforge-*.md` (or paste it into the brief). Name `.agents/AGENTS.md`, the relevant READMEs and rules, and the role's skill paths (`reviewer-checklist`, `qa-browser-harness`, `data-audit`) under Required reading.

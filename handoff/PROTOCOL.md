# Wishsmith AI Human-in-the-Loop (HITL) Sandbox Handoff Protocol

To keep AI-generated games safe, verified, and auditable without external cloud queues or logins, every autonomous agent job passes through three local directories:

1. **`handoff/inbox/`** — External agents (Claude Code, Codex, Grok Bot, Antigravity) submit a `<job_id>.json` manifest referencing a data-only `wishsmith.recipe/1` file (never raw code).
2. **Doubt Kit Verification (`handoff run-inbox`)** — The local runner validates the recipe, compiles a Godot 4.4.1 build into a temporary/outbox staging folder, runs `float-check` + `gatekeeper`, and writes:
   - `handoff/outbox/<job_id>/REVIEW_CARD.md` (plain-English summary, scores, recipe hash, and pass/block status)
   - `handoff/outbox/<job_id>/gatekeeper-report.json`
3. **`handoff/archive/`** — A human reviewer inspects `REVIEW_CARD.md` and runs:
   - `node ./bin/wishsmith.mjs handoff approve --id <job_id>` -> marks approved and archives under `handoff/archive/<job_id>/`
   - `node ./bin/wishsmith.mjs handoff reject --id <job_id> --reason "..."` -> records rejection reason and archives for agent retry.

## Job Manifest Schema (`wishsmith.handoff_job/1`)

```json
{
  "schema": "wishsmith.handoff_job/1",
  "job_id": "portal_fractions_001",
  "submitted_by": "external-agent",
  "recipe": "recipes/templates/homeschool-portals/voxel_fractions_quarry.recipe.json",
  "tier": "fast",
  "notes": "Homeschool math portal candidate"
}
```

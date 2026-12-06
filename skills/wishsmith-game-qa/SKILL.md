---
name: wishsmith-game-qa
description: Zero-dependency, offline-first multi-engine game QA, deterministic auto-repair (`wishsmith heal`), Smart GLB dual-physics stamping (`KHR_physics_*` + `OMI_physics_*`), Stage-2 visual playtest & motion gating, and clean-room SPDX provenance verification for Godot 4, HTML5/WebGL/Three.js, Unity (offline static), and glTF 2.0 `.glb` assets.
license: Apache-2.0
---

# Wishsmith Game QA & Self-Healing Skill

Use this skill whenever an AI coding agent (**Claude Code**, **Cursor**, **Codex**, **Antigravity**) creates, edits, or audits a **Godot 4**, **HTML5 / Canvas2D / WebGL / Three.js**, or **Unity** game, or imports `.glb` 3D assets.

> **Clean-Room Isolation Guarantee:** Running Wishsmith CLI / MCP tools is 100% local and offline. Zero prompts, source code, or external agent outputs are ever logged, uploaded, or added to any model training dataset.

## 1. One-Command Drop-In Setup

```bash
# Install .mcp.json, Cursor rules, agent instructions, and GitHub Actions QA into any game repo
npx --yes @wishsmithai/wishsmith-doubt-kit init-agent .
# Or directly from a local clone of WishsmithAI/wishsmith-doubt-kit:
node /path/to/wishsmith-doubt-kit/bin/wishsmith.mjs init-agent .
```

## 2. Core Closed-Loop Self-Healing Workflow (Always Run Before Declaring "Done")

1. **Detect + Deterministically Auto-Heal:**
   ```bash
   wishsmith heal ./my-game --tier full
   ```
   - Repairs `38` verified bug classes deterministically (Godot 4 `.tscn` headers/subresources `FIX-TSCN-01/02/03`, missing camera `FIX-CAM-01`, visual-only floor collider `FIX-FLOOR-01`, unguarded `$AnimationPlayer.play()` `FIX-ANIM-01`, Unity missing/hallucinated camera `FIX-UNI-CAM-01`, HTML5 offscreen HUD `FIX-WEB-HUD-01`, static-web `/api/*` 404 trap `FIX-WEB-API-01`, Blender `EXT_texture_webp` `FIX-GLB-01`).
2. **Verify Zero Visual or Motion Failures (Stage-2 Motion + Visual Judge):**
   ```bash
   wishsmith judge ./frame_0.png ./frame_1.png --json
   ```
   - Pure-Node pixel telemetry + Stage-2 pixel-motion delta check (`motion_detected`) prevents declaring frozen/blank canvases "working".
3. **Stamp Smart GLBs for Cross-Engine Physics (`Godot 4.4–4.7+` & `Three.js`):**
   ```bash
   wishsmith smart-glb ./assets/ --category prop --spdx MIT --apply
   wishsmith pantry-check ./assets/
   ```
   - Dual-stamps `KHR_physics_rigid_bodies` + `OMI_physics_body` + `asset.extras.wishsmith` (`aabb_m`, `sockets`, `juice`, `provenance`) in pure MIT JSON without GPL Blender exporters.
4. **Enforce Clean-Room SPDX Provenance Before Release:**
   ```bash
   wishsmith provenance . --write-provenance
   ```
   - Verifies `MIT / Apache-2.0 / CC0-1.0 / BSD-3-Clause` compliance and blocks non-commercial weights (`Qwen2.5-Coder-3B-Instruct`, `briaai/RMBG-2.0`) and copyleft packages (`espeak-ng`, `mergekit`).

## 3. MCP Server (12 Lean Tools, <= 24 KB Cap)

Configure in `.mcp.json` or Claude Code / Cursor / Antigravity:
```json
{
  "mcpServers": {
    "wishsmith": {
      "command": "node",
      "args": ["/path/to/wishsmith-doubt-kit/bin/wishsmith-mcp.mjs"]
    }
  }
}
```

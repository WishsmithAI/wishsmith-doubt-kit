# Wishsmith AI — External Agent Onboarding & Offline Execution Guide

Welcome to **Wishsmith AI (`wishsmithai.ai` · `WishsmithAI/wishsmith-doubt-kit`)**.

This repository lets any AI coding agent (**Claude Code**, **Codex**, **Cursor**, **Grok Bot**, **Antigravity**) or indie developer validate, auto-repair, compile, and visually verify **Godot 4.4.1** games **100% locally and offline** — with **zero cloud hosting, zero logins, zero API keys, and zero external npm dependencies**.

---

## 1. Local Install (Zero Fees, Zero Dependencies)

### Prerequisites
- **Node.js 18+** (`dependencies: {}`, pure Node built-ins)
- **Godot 4.4.1** (optional for static `fast` tier; required for `full` physics/bot and `visual` 4-panel contact sheets)
- **Bash** (Linux/macOS, or Git Bash on Windows)
- **Python 3.10+** (optional; stdlib-only, used strictly for optional `contrib/orchestrators/` runners)

### 10-Second Local Sanity Check

```bash
cd wishsmith-doubt-kit

# Validate CLI + all 3 homeschool portal recipes + zero-dep MCP server + Mistake Museum
node ./bin/wishsmith.mjs --help
npm run validate:templates
node ./bin/wishsmith-mcp.mjs --self-test
node ./bin/wishsmith.mjs museum-test --godot /path/to/Godot_v4.4.1_console --visual
```

---

## 2. Zero-Friction Agent Setup (`wishsmith init-agent` & 10-Tool MCP)

Drop Wishsmith Doubt Kit into **ANY** existing Godot 4, Unity, or HTML5 game repository in one command:

```bash
node ./bin/wishsmith.mjs init-agent /path/to/your-game-repo
```

This creates four ready-to-use agent & CI files with zero dependencies:
- `.mcp.json` — registers `wishsmith-doubt-kit` stdio MCP for Claude Code, Antigravity, and MCP-compatible agents
- `.cursor/rules/wishsmith-qa.mdc` — Cursor rule instructing the agent to run `wishsmith heal` before declaring work done
- `WISHSMITH_AGENT.md` — concise QA playbook for Codex, Grok Bot, or custom agent loops
- `.github/workflows/wishsmith-qa.yml` — `$0` GitHub Actions CI gate running `wishsmith check` on every PR

Or pair **Wishsmith Doubt Kit** manually in `.mcp.json` / `.cursor/mcp.json`:

```json
{
  "mcpServers": {
    "wishsmith-doubt-kit": {
      "command": "node",
      "args": ["./bin/wishsmith-mcp.mjs"],
      "env": {
        "GODOT": "/path/to/Godot_v4.4.1-stable_console"
      }
    }
  }
}
```

### Exposed MCP Tools (10 Tools — All Replies Deterministically Bounded `<= 24 KB`)
1. `check_game_project` — Auto-detects and verifies **ANY** supported game project (`godot4`, `web` HTML5/Canvas/WebGL via live CDP, `unity` offline YAML/C#, or `glb` asset pantry) with 6-axis Gatekeeper scoring and `$0` pixel sanity.
2. `check_godot_project` — Explicit Godot 4.4+ QA check alias (static XZ grounding, collision masks/Jolt/shaders/Web/COPPA/PNG/WAV, 5-ray physics raycast, real `InputEventAction` bot, HUD `Rect2`, `$0` pixel sanity).
3. `auto_fix_project` — Deterministic auto-repair for Godot 4 (`.tscn` multi-surface `snap_delta_y`, `FIX-FLOOR-01` visual-only floor collider injection, rotation-preserving scale, `FIX-MASK-01`, `FIX-PHYS-01`, `FIX-CAM-01`, `FIX-GD-01`), Unity (`.unity`/`.prefab` `FIX-UNI-SCALE-01`, `FIX-UNI-CAM-01` missing/hallucinated camera repair, `FIX-UNI-PHYS-01`, `FIX-UNI-CS-01`), and HTML5/Web (`FIX-WEB-PRIV-01`, `FIX-WEB-CANVAS-01`, `FIX-WEB-HUD-01`, `FIX-WEB-SCROLL-01`, `FIX-WEB-RAF-01`).
4. `heal_game_project` — Closed-loop self-healer (`check -> multi-engine auto-fix -> re-check -> offline HTML Diagnostic Studio report -> compact <= 8 KB Residual Repair Brief`).
5. `explain_error_code` — Instant offline repair playbook + live Mistake Museum lookup for any `FC-*`, `RC-*`, or `FIX-*` code (`< 4 KB` deterministic JSON).
6. `validate_recipe` — Millisecond `wishsmith.recipe/1` & `/2` JSON schema + 5 Technique Kits + `RC-NC-01` security + `RC-KS-01` kid-safety check.
7. `compile_and_verify` — Compiles a recipe into either a Godot 4.4.1 3D project (`target: "godot"`) OR an instant offline HTML5 Canvas game (`target: "web"`) and runs full Gatekeeper verification.
8. `export_web_preview` — Writes single-threaded `export_presets.cfg` (`variant/thread_support=false`) and exports HTML5 `index.html` when Godot 4.4 export templates are present.
9. `record_mistake` — Saves a minimal reproducing Godot, Web, Unity, recipe, or pantry failure into `mistake-museum/known-failures/`.
10. `audit_pantry` — Runs the zero-dep binary glTF 2.0 pantry ingest gate (`CC0-1.0`, `<= 2500` tris, grounded pivot, zero unembedded external texture URIs).

---

## 3. End-to-End CLI Pipeline

```bash
# Validate recipe
node ./bin/wishsmith.mjs validate-recipe ./my_game.recipe.json

# Compile & verify with real Godot 4.4.1 visual contact sheet (4-panel 1280x720)
bash ./pipeline/build-and-verify.sh \
  --recipe ./recipes/templates/homeschool-portals/voxel_fractions_quarry.recipe.json \
  --out ./build/voxel_fractions_quarry \
  --tier visual \
  --godot /path/to/Godot_v4.4.1_console \
  --screenshot ./build/voxel_fractions_quarry_contact.png

# Audit or repair ANY external Godot 4.4+ project (not just recipes!)
node ./bin/wishsmith.mjs check ./any-godot4-project --tier full --godot /path/to/Godot_v4.4.1_console --json
node ./bin/wishsmith.mjs fix ./any-godot4-project --apply --godot /path/to/Godot_v4.4.1_console
```

---

## 4. Short Isolated `APPDATA` Guarantee

`godot_runtime_check.mjs` and `build-and-verify.sh` automatically keep isolated `APPDATA` short (`< 100` chars, e.g., `<tmpdir>/ws-godot-appdata`) so Windows `MAX_PATH` never truncates `Godot\shader_cache\GLES3` and real user saves are never touched.

---

## 5. Doubt Kit v2 Error Code Glossary

| Code | Meaning | Auto-Fixable? |
|---|---|---|
| `RC-NC-01` | Executable key/path injection in recipe (`script`, `res://`, `.gd`, `..`) | No |
| `RC-KS-01` / `RC-KS-02` | Kid-safety word or unsupported age rating | No |
| `RC-KIT-01..10` / `RC-AST-01..03` | Invalid Technique Kit payload or missing/corrupt bespoke `custom_assets` `.glb` | No |
| `FC-PROJ-01` / `FC-RES-01` | Missing `project.godot`, wrong `config_version`, or broken `res://` path | No |
| `FC-ASSET-01` | Invalid JSON, corrupt `.glb`, `> 2500` tris, non-CC0 license, or unembedded external image URI | No |
| `FC-TEX-01` / `FC-AUDIO-01` | Corrupt/zero-dim/oversized PNG texture (`> 4.19 MP` WebGL or `> 4096px`) or corrupt/`> 5 MB` uncompressed WAV audio | No |
| `FC-GD-01` / `FC-GD-02` | Godot 3 syntax (`extends Spatial`/`RigidBody`/`KinematicBody2D`, `export/onready var`) / `OS.execute` / `eval` / `Process.Start` | Yes (`FIX-GD-01`) |
| `FC-SHADER-01` | Forward+-only shader (`hint_normal_roughness_texture`, `shader_type fog`) under `gl_compatibility` | No |
| `FC-WEB-01` | `Thread.new()` in project configured for single-threaded HTML5 Web export (`variant/thread_support=false`) | No |
| `FC-PRIV-01` | `HTTPRequest` or analytics telemetry URL in zero-tracking kids' portal (COPPA-minimal gate) | No |
| `FC-FLOAT-01` | Static `.tscn` mesh floats/sinks relative to XZ support surface or `ground_y` | Yes (`FIX-FLOAT-01`) |
| `FC-SCALE-01` | Zero/near-zero scale or negative determinant (`det < 0`) inverted normals in `Transform3D` / `scale` | Yes (`FIX-SCALE-01`) |
| `FC-PHYS-01` | `StaticBody3D`/`CharacterBody3D`/`RigidBody3D`/`Area3D` missing `CollisionShape3D` | Yes (`FIX-PHYS-01`) |
| `FC-MASK-01` | `collision_mask` shares zero bits with floor/player `collision_layer` | Yes (`FIX-MASK-01`) |
| `FC-SHAPE-01` | `RigidBody3D`/`CharacterBody3D` uses unsupported `ConcavePolygonShape3D` | No |
| `FC-JOLT-01` | Jolt Physics active with `Area3D` static overlap while `areas_detect_static_bodies` is off | No |
| `FC-CAM-01` | `Camera3D` underground or missing from scene | Yes (`FIX-CAM-01`) |
| `FC-RT-ERR` / `FC-RT-FALL` | Godot 4.4.1 runtime script error / player fell into void | No |
| `FC-RT-FLOAT` / `FC-RT-SUNK` | 5-ray support raycast gap (`> 0.08 m` float or `< -0.10 m` sunk) with `snap_delta_y` | Yes (`float-fix --godot`) |
| `FC-RT-STUCK` / `FC-RT-INTERACT` | Real `InputEventAction` bot moved `< 0.20 m` in 60 ticks or `interact` failed | No |
| `FC-RT-HUD-OVERLAP` / `FC-RT-HUD-CLIP` | Visible leaf HUD controls overlap (`> 16 px²`) or clip outside viewport | No |
| `FC-VIS-BLOWOUT` / `FC-VIS-FLAT` | Overexposed/blackout viewport or flat-grey GLES3 shader failure (`--tier visual`) | No |

---

## 6. Mistake Museum (`known-failures/` + `known-good/`) & HITL Handoff

- **Record a new regression case:** `node ./bin/wishsmith.mjs museum-record --id MM-017_slug --title "..." --code FC-RT-SUNK --fixture ./repro_dir --auto-fixable true`
- **Add a positive false-positive guard:** Drop a valid scene + `case.json` (`"expectPass": true`) into `mistake-museum/known-good/`.
- **HITL Sandbox:** `handoff submit` -> `handoff run-inbox --godot ...` -> `handoff approve`.
- **Optional Distributed / Colab Continuous QA:** See [contrib/orchestrators/README.md](../contrib/orchestrators/README.md).

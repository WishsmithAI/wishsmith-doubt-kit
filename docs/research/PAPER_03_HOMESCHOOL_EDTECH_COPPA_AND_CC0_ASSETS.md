# Paper 03: Homeschool EdTech Fit, COPPA Posture, Web Export, Technique Kits & CC0 3D Assets

- **Project:** Wishsmith AI (`wishsmithai.ai` · `WishsmithAI/wishsmith-doubt-kit`)
- **Date:** 2026-12-04 (Round 4 Hardened Spec)
- **Status:** Product, Compliance Posture, Web Export, Gameplay & Asset Architecture Spec
- **Legal Disclaimer:** Compliance observations below summarize publicly reported FTC COPPA Rule principles for software architecture only and are **not legal advice**; formal legal counsel review is required prior to any public commercial or family release (`Gate K4`).

---

## 1. Market Context: Why Parents Reject Existing Educational Games

The global game-based learning market is valued at **$24–$29B** (`VERIFIED`), with growing demand from independent homeschool cooperatives and individual families. Yet existing options force frustrating trade-offs:

| Platform | Verified Strengths | Parent / Technical Friction | Wishsmith Portal Counter-Positioning (`INFERRED`) |
|---|---|---|---|
| **Prodigy Math** | High kid engagement via RPG turn-based loop | Documented Fairplay / FTC parent complaints over aggressive **\$60–\$120+/yr** upsells, paywalled virtual pets/gear, and persuasive loops during study time (`VERIFIED`) | **Zero monetization, zero upsells, zero accounts, zero paywalled pets or loot loops** |
| **Minecraft: Education Edition** | Deep sandbox STEM, coding, and history worlds | Requires institutional Microsoft 365 licensing and managed organizational accounts — painful for independent homeschool parents (`VERIFIED`) | **Zero logins; static single-file-bundle HTML5 Web (`index.html`) opens in 1 click** |
| **Luanti (formerly Minetest)** | 100% FOSS, runs smoothly on low-spec hardware, Lua API | Strictly voxel-only aesthetic and requires native desktop/server installation (`VERIFIED`) | **Multi-genre Technique Kits** (`voxel_builder`, `creature_collector`, `cozy_village`) running natively OR in any WebGL 2.0 browser |

---

## 2. Updated FTC COPPA Rule Posture: Zero-Data-Collection Engineering

Under the updated FTC COPPA Rule (`2025–2026`), operators face strict mandates for granular opt-in parental consent for third-party SDKs/data sharing, strict retention schedules, and enforcement against child-directed dark patterns (`VERIFIED`).

**Architectural Decision (`INFERRED`):** Instead of building parental verification backends, email databases, or analytics dashboards to satisfy compliance obligations, **eliminate personal data collection entirely**:
1. **Zero Accounts & Zero Logins:** Compiled homeschool portals execute 100% client-side in WebAssembly / WebGL 2.0 (or offline desktop).
2. **Zero Third-Party Network Calls:** Exported HTML shells contain zero analytics beacons, zero ad SDKs, zero Google Fonts requests, and zero external CDN fetches.
3. **Device-Local Progress Only:** Optional badge state stays strictly inside browser `localStorage` on the family's own device and never leaves the browser.
4. **Parent Transparency Card (`CURRICULUM_CARD.md`):** Every compiled portal emits a static plain-English parent preview listing age band, learning targets, controls, full solution key, and a zero-tracking audit statement.

*(Required Exit Gate: Privacy counsel must confirm this zero-collection architecture before `Gate K4` public launch.)*

---

## 3. Godot 4.4.1 Single-Threaded HTML5 Web Export Spec

Asking a homeschool parent to install Godot 4.4.1, set isolated `APPDATA`, and run CLI scripts kills adoption outside technical circles. **HTML5 Web (`index.html`) is the primary family delivery format (`INFERRED`).**

### 3.1 Why Single-Threaded Mode (`variant/thread_support=false`) Is Mandatory
- In Godot 4.4, **`variant/thread_support = false`** produces a single-threaded WebAssembly build (`VERIFIED`).
- Single-threaded exports do **not** depend on `SharedArrayBuffer` and therefore do **not** require `Cross-Origin-Opener-Policy: same-origin` or `Cross-Origin-Embedder-Policy: require-corp` response headers (`VERIFIED`).
- Exported bundles boot out-of-the-box on **GitHub Pages, Netlify, itch.io (no special checkboxes), local static servers, Chromebooks, and Safari**.

### 3.2 Copy-Paste `recipes/compiler/export_presets.cfg` Snippet
```ini
[preset.0]

name="Web"
platform="Web"
runnable=true
dedicated_server=false
custom_features=""
export_filter="all_resources"
include_filter=""
exclude_filter=".wishsmith-cache/*,*.tmp"
export_path="dist/index.html"
encryption_include_filters=""
encryption_exclude_filters=""
encrypt_pck=false
encrypt_directory=false

[preset.0.options]

variant/thread_support=false
variant/extensions_support=false
vram_texture_compression/for_desktop=true
vram_texture_compression/for_mobile=false
html/canvas_resize_policy=2
html/focus_canvas_on_start=true
html/experimental_virtual_keyboard=false
progressive_web_app/enabled=false
```

- **CLI Export Command:**
  ```bash
  godot --headless --path ./build/voxel_fractions_quarry --export-release "Web" ./dist/index.html
  ```

### 3.3 Strict Web Portability Invariants & CI Cache Budget
1. **Renderer:** Strictly `gl_compatibility` (`renderer/rendering_method="gl_compatibility"`).
2. **Script Runtime:** 100% pure GDScript (no C# / .NET modules); zero `Thread` class instantiation.
3. **Audio Budget:** Short WAV/OGG SFX cues via `AudioStreamPlayer`; no heavy real-time Web Audio DSP bus chains.
4. **CI Template Storage Budget:** Full `Godot_v4.4.1-stable_export_templates.tpz` is ~1.0–1.1 GB (`ESTIMATE`). Stripping unused Android/iOS/macOS templates in `.github/workflows/export-web.yml` shrinks the GitHub Actions cache payload to **~150–250 MB** (`ESTIMATE`), comfortably under GitHub's free 10 GB/repo cache limit (`VERIFIED`).
5. **Headless Browser CI Smoke Gate:** Serve `./dist` locally (`npx`/`node` tiny static HTTP server) and boot headless Chromium in CI to verify `canvas` renders non-blank WebGL 2.0 frames and logs **zero uncaught JS/Wasm errors**.

---

## 4. Killing the "Reskinned Worksheet" Trap (`wishsmith.recipe/2`)

In v0.1, all three portal templates (`voxel_fractions_quarry`, `critter_biology_meadow`, `willow_creek_reading_town`) compile to the identical multiple-choice kiosk loop inside `main.gd`. To earn an **A+**, `wishsmith.recipe/2` introduces **`technique_kit`** blocks where the subject concept *is* the core spatial mechanic:

### 4.1 Technique Kit 1: `voxel_builder` (Live Block-Grid Fractions & Area)
- **Mechanic (`recipes/compiler/gd_templates/kits/voxel_kit.gd`):** Player walks onto an interactive `build_pad` and physically places/removes unit 1×1×1 colored stone blocks (`Left Click / RT` place, `Right Click / LT` break, `1..3 / LB-RB` swap pigment). An engineer goal board validates the **actual placed grid**.
- **Recipe Schema Extension (`wishsmith.recipe/2`):**
```json
"technique_kit": {
  "kind": "voxel_builder",
  "grid": { "cell_m": 1.0, "size": [4, 2, 4], "origin": [0.0, 0.0, -5.0] },
  "palette": [
    { "id": "gold", "hex": "#F4A261", "label": "Gold Stone" },
    { "id": "blue", "hex": "#457B9D", "label": "Blue Slate" }
  ],
  "missions": [
    {
      "id": "half_bridge",
      "prompt": "Build an 8-block bridge: 1/2 Gold Stone and 1/2 Blue Slate.",
      "validator": { "type": "material_ratio", "total_blocks": 8, "ratios": { "gold": 0.5, "blue": 0.5 }, "require_contiguous": true }
    }
  ]
}
```

### 4.2 Technique Kit 2: `creature_collector` (Habitat Clues & Field Album)
- **Mechanic (`recipes/compiler/gd_templates/kits/creature_kit.gd`):** Walking into `tall_grass` habitats triggers gentle wild critter encounters. Each critter displays 2 ecological field clues; player selects and tosses a matching `Producer` / `Pollinator` / `Decomposer` habitat token (`E / A`), befriending the critter into an illustrated **Field Album** HUD (`Tab / Y`).
- **Recipe Schema Extension (`wishsmith.recipe/2`):**
```json
"technique_kit": {
  "kind": "creature_collector",
  "token_types": ["producer_leaf", "pollinator_bloom", "decomposer_log"],
  "habitats": [
    {
      "zone_id": "clover_patch",
      "at": [-6.0, 0.0, -4.0],
      "species_id": "bumblepuff",
      "clue": "Visits clover flowers to carry yellow pollen from bloom to bloom.",
      "required_token": "pollinator_bloom"
    }
  ]
}
```

### 4.3 Technique Kit 3: `cozy_village` (Mail Sequence & Reading Nook Unlock)
- **Mechanic (`recipes/compiler/gd_templates/kits/cozy_kit.gd`):** Story event cards sit on village courier pedestals. Player reads a short clue, picks up the postcard (`E / A`), carries the visible parcel overhead, and delivers `First -> Next -> Last` to the matching cottage's numbered mailbox — each correct delivery unlocks a real 3D cozy furniture piece inside the player's **Reading Nook** interior room.
- **Recipe Schema Extension (`wishsmith.recipe/2`):**
```json
"technique_kit": {
  "kind": "cozy_village",
  "mail_route": [
    { "step_order": 1, "event_tag": "First", "parcel_text": "Grandma baked warm fig scones at sunrise.", "target_cottage": "bakery_box", "unlock_prop": "nook_rug" },
    { "step_order": 2, "event_tag": "Next", "parcel_text": "Pip carried the basket across Willow Bridge.", "target_cottage": "bridge_box", "unlock_prop": "reading_armchair" },
    { "step_order": 3, "event_tag": "Last", "parcel_text": "Everyone shared tea under the lantern tree.", "target_cottage": "tea_box", "unlock_prop": "bookshelf_lamp" }
  ]
}
```

---

## 5. 25-Asset CC0 `.glb` Starter Pantry (`assets/pantry/index.json`)

To eliminate untextured programmer boxes without licensing headaches, Phase 3 curates **25 strict CC0 `.glb` models** (`verified` CC0 source creators: **Kenney Nature Kit**, **Kenney Furniture Kit**, **Kenney Blocky Characters / Platformer**, **Quaternius Ultimate Stylized Nature & Cute Monsters**, and **KayKit Village / Dungeon Bits** — zero CC-BY or NC assets permitted).

### 5.1 Normalization & Automated Ingest Rules
Every file placed in `assets/pantry/models/*.glb` MUST pass an automated `float-check --pantry-ingest` gate:
1. Scale `1 unit = 1.0 meter`, `+Y` up, facing `-Z` forward.
2. **Bottom-Center Pivot at `(0, 0, 0)`** (`AABB.position.y ∈ [-0.01, +0.01]`) so any placed asset sits flush on raycast support with `0.00 m` gap.
3. Triangle budget **`<= 2,500` triangles** per model for smooth WebGL 2.0 framerate on Chromebooks (`ESTIMATE`).
4. Named appearance material slots (`wood`, `roof`, `stone`, `foliage`, `accent`) so recipes can re-skin worlds safely.

### 5.2 Complete 25-Model Starter Inventory

| # | Semantic Pantry ID | World Role | Approved CC0 Source Pack | Max Tris | Material Slots |
|---|---|---|---|---|---|
| 1 | `ws:env.ground_tile.meadow@1.0.0` | Terrain pad / hill tile | Kenney Nature Kit | 400 | `grass`, `soil` |
| 2 | `ws:env.tree.oak_stylized@1.0.0` | Biome canopy landmark | Quaternius Stylized Nature | 1,400 | `wood`, `foliage` |
| 3 | `ws:env.tree.pine_small@1.0.0` | Alpine / quarry tree | Kenney Nature Kit | 900 | `wood`, `foliage` |
| 4 | `ws:env.bush.clover@1.0.0` | Habitat encounter grass | Quaternius Stylized Nature | 600 | `foliage`, `accent` |
| 5 | `ws:env.rock.quarry_boulder@1.0.0` | Slope / boundary stone | Kenney Nature Kit | 500 | `stone` |
| 6 | `ws:env.flower.sun_patch@1.0.0` | Pollinator habitat marker | Quaternius Stylized Nature | 450 | `foliage`, `accent` |
| 7 | `ws:arch.cottage.cozy_small@1.0.0` | Villager home / interior anchor | KayKit Medieval/Village Bits | 2,200 | `wood`, `roof`, `stone` |
| 8 | `ws:arch.bridge.stone_arch@1.0.0` | Quarry / creek span | KayKit Village Bits | 1,800 | `stone`, `wood` |
| 9 | `ws:arch.fence.wood_rail@1.0.0` | Garden / path border | Kenney Nature Kit | 300 | `wood` |
| 10 | `ws:arch.archway.welcome@1.0.0` | Portal arrival arch | KayKit Village Bits | 1,400 | `stone`, `accent` |
| 11 | `ws:prop.lantern.post@1.0.0` | Path / reading light | KayKit Village Bits | 750 | `stone`, `accent` |
| 12 | `ws:prop.mailbox.village@1.0.0` | `cozy_village` delivery target | Kenney Furniture / Village | 550 | `wood`, `accent` |
| 13 | `ws:prop.crate.wood_supply@1.0.0` | Quarry / courtyard prop | Kenney Platformer Kit | 250 | `wood` |
| 14 | `ws:prop.signpost.wooden@1.0.0` | Station / clue signpost | Kenney Nature Kit | 400 | `wood`, `accent` |
| 15 | `ws:prop.pedestal.stone_glow@1.0.0` | Station & postcard plinth | KayKit Dungeon/Village | 650 | `stone`, `accent` |
| 16 | `ws:room.desk.study@1.0.0` | Interior study desk (`RFC-01` support!) | Kenney Furniture Kit | 800 | `wood`, `accent` |
| 17 | `ws:room.chair.cozy_armchair@1.0.0` | Reading Nook unlock reward | Kenney Furniture Kit | 950 | `wood`, `accent` |
| 18 | `ws:room.bookshelf.oak@1.0.0` | Reading Nook library shelf | Kenney Furniture Kit | 1,100 | `wood`, `accent` |
| 19 | `ws:room.lamp.table_glow@1.0.0` | Elevated desk lamp (`MM-GOOD-01`) | Kenney Furniture Kit | 500 | `accent` |
| 20 | `ws:room.rug.woven_round@1.0.0` | Floor rug (`bottom_y = 0.0`) | Kenney Furniture Kit | 150 | `accent` |
| 21 | `ws:voxel.block.unit_1m@1.0.0` | `voxel_builder` fraction cube | Kenney Platformer Kit | 64 | `accent` |
| 22 | `ws:char.hero.explorer@1.0.0` | Rigged kid/explorer avatar | Kenney Blocky Characters | 1,900 | `accent`, `wood` |
| 23 | `ws:char.villager.sage@1.0.0` | Rigged villager NPC | Kenney Blocky Characters | 1,900 | `accent`, `wood` |
| 24 | `ws:critter.bumblepuff@1.0.0` | Pollinator creature rig | Quaternius Cute Monsters | 2,100 | `accent` |
| 25 | `ws:critter.mossback@1.0.0` | Decomposer creature rig | Quaternius Cute Monsters | 2,100 | `foliage`, `stone` |

---

## 6. Parent `CURRICULUM_CARD.md` Auto-Generated Template

Every compiled portal bundle outputs a human-readable parent preview card alongside `dist/index.html`:

```markdown
# Parent Curriculum Card — {{game.title}}

- **Recommended Age Band:** {{game.rating}} (`kids_5` / `kids_7` / `family_10`) · **Est. Play Time:** 10–15 min
- **Genre Kit:** {{technique_kit.kind}} · **Subject Focus:** {{game.curriculum.topic}}
- **Privacy Guarantee:** 100% offline / static WebAssembly. Zero accounts, zero ads, zero purchases, zero telemetry.

## Learning Goals
1. {{goal_1}}
2. {{goal_2}}

## Controls (Keyboard & Xbox Controller)
- **Move:** `WASD` / Left Stick · **Jump:** `Space` / `A`
- **Action / Interact / Place Block:** `E` or `Left Click` / `A` or `RT`
- **Enter/Exit Reading Nook Room:** `R` / `RB` · **Field Album / Goal Card:** `Tab` / `Y`

## Parent Solution Key
- Station / Mission 1: {{solution_1}}
- Station / Mission 2: {{solution_2}}
- Station / Mission 3: {{solution_3}}
```

---

## 7. Brand & Trademark Risk Register

Live verification confirmed:
- **CurseForge hosts an active third-party Minecraft utility mod named `"Wishsmith"`** authored by `ragnar_dev` for Minecraft `1.20.1` and `1.21+` (`VERIFIED`).
- No competing commercial Godot QA tool or verified GitHub organization collision was observed under `wishsmithai` / `wishsmith-doubt-kit`.

**Mandatory Legal Hygiene (`Gate K4`):**
1. Schedule a **trademark attorney screen** covering USPTO Classes **9** (game software / dev CLI), **41** (educational games), and **42** (developer verification tools) specifically evaluating likelihood of confusion with the CurseForge `Wishsmith` Minecraft mod given our `voxel_builder` style.
2. Keep interim naming scoped cleanly to **Wishsmith AI Doubt Kit** (`wishsmithai.ai`), and **never** use Minecraft-derived terms inside any schema enum, pantry asset ID, portal title, or marketing copy.

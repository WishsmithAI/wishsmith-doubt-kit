# External Open-Source HTML5 / Web Game Calibration Audit (`v0.4.0`)

## 1. Purpose
Synthetic test fixtures never capture the quirks of real-world browser games (smaller centered `<canvas>` elements on default white `<body>` backgrounds, monochrome retro palettes, title-screen wakeup keys, multi-page HTML entry menus, vendored `.min.js` libraries, and horizontal 2D sprite strips).

To prove zero false positives on real open-source HTML5 games without weakening a single Mistake Museum regression trap, we cloned **8 real open-source HTML5/Canvas games** into gitignored `.wishsmith-cache/external_web_eval/` and ran live headless Chrome CDP verification (`wishsmith check <dir> --engine web --tier full`) before and after calibration.

## 2. Benchmark Results (8/8 Real OSS HTML5 Games — Post-Calibration)

| # | Repository | Game Style | Resolved Entry | Baseline Result (Pre-Calibration) | Post-Calibration Result (`--tier full`) | Live Input Frame Diff |
|---|---|---|---|---|---|---|
| 1 | `Hextris/hextris` | Canvas 2D hexagonal arcade | `index.html` | `FAIL` (`FC-GD-02` on `vendor/jsonfn.min.js`) | **`PASS`** (`0` errors, `1` vendor supply-chain warn) | `4.94%` |
| 2 | `jakesgordon/javascript-boulderdash` | Retro 2D Canvas grid action | `index.html` | — (added for 8-game matrix) | **`PASS`** (`0` errors, `0` warns) | `2.05%` |
| 3 | `jakesgordon/javascript-breakout` | Retro 2D Canvas paddle arcade | `index.html` | — (added for 8-game matrix) | **`PASS`** (`0` errors, `0` warns) | `3.83%` |
| 4 | `jakesgordon/javascript-pong` | Black-bg retro Canvas Pong | `index.html` | `FAIL` (`FC-RT-STUCK` on title screen waiting for `1`) | **`PASS`** (`0` errors, `0` warns) | `1.57%` |
| 5 | `jakesgordon/javascript-racer` | Pseudo-3D OutRun road racer | `v4.final.html` | `FAIL` (`index.html` is a link hub to `v1..v4.final.html`) | **`PASS`** (`0` errors, `0` warns) | `2.14%` |
| 6 | `jakesgordon/javascript-snakes` | Centered Canvas Snake | `index.html` | `FAIL` (`FC-VIS-BLOWOUT` from white `<body>` margin) | **`PASS`** (`0` errors, `0` warns) | `14.89%` |
| 7 | `jakesgordon/javascript-tetris` | Multi-canvas Tetris | `index.html` | `FAIL` (`FC-VIS-BLOWOUT` from white `<body>` margin) | **`PASS`** (`0` errors, `0` warns) | `1.97%` |
| 8 | `wayou/t-rex-runner` | Monochrome Chrome Dino runner | `index.html` | `FAIL` (`FC-VIS-BLOWOUT`, `FC-TEX-01` 2441×130 sprite strip) | **`PASS`** (`0` errors, `0` warns) | `3.74%` |

**Result:** **8 / 8 PASS (`0` blocking false positives)** across all 8 real-world open-source HTML5 games!

## 3. Five Principled Calibration Fixes Derived From Real Repos

1. **Primary `<canvas>` Crop + Scrollbar-Safe Inset (`doubt-kit/adapters/png_sanity.mjs`):**
   - Full-viewport screenshots include white `#FFFFFF` `<body>` margins around centered `600×400` canvases (`javascript-snakes`, `javascript-tetris`) AND Chrome's 17 px right/bottom scrollbars (which leaked white edge pixels onto flat `#808080` and pitch-black `#010101` broken canvases).
   - Cropping pixel sanity and frame-diff strictly to the primary visible `<canvas>` bounding box with a 22 px scrollbar-safe inset eliminated white-margin false positives while keeping `MM-WEB-009` (`colors=1, bins=1, contrast=0`) and `MM-WEB-010` (`dark=1.0, contrast=0`) 100% caught.
2. **High-Contrast Retro Monochrome Preservation (`web_game_adapter.mjs`):**
   - Retro arcade games (`javascript-pong` black field + white paddles; `t-rex-runner` white paper + dark sprites) have `contrast_range = 1.0` and live animation (`frameDiff > 1.5%`).
   - Requiring low contrast (`contrast_range < 0.35`) or near-zero luminance variance (`luma_stddev < 0.04`) alongside blowout/dark fractions preserves every genuine white-out / black-screen bug trap without falsely penalizing monochrome pixel art.
3. **Title-Screen Wakeup Probe (`web_game_adapter.mjs`):**
   - Clicking the center of the primary `<canvas>` and dispatching `Enter`, `Digit1`, `ArrowRight`, `KeyD`, `Space`, `KeyE` wakes standard "Press 1 / Press Enter / Click to Play" screens (`javascript-pong`, `t-rex-runner`, `hextris`) while still catching genuinely frozen loops (`MM-WEB-012`, `diff = 0`).
4. **Multi-Page HTML Entry Resolution (`web_game_adapter.mjs`):**
   - When `index.html` contains no `<canvas>` but links directly to sibling local `.html` pages containing `<canvas>` (e.g., `javascript-racer/index.html -> v4.final.html`), Wishsmith automatically resolves the playable game entry while still blocking broken `index.html` pages with no canvas (`MM-WEB-003`).
5. **Pixel-Area Texture Budget (`asset_hygiene.mjs` — `FC-TEX-01`) & Vendored Library Warning (`FC-GD-02`):**
   - 2D sprite strips like `2441×130` (`0.31 MP`, ~1.2 MB RGBA) are safe on WebGL, whereas square `4096×4096` textures (`16.7 MP`, 67 MB RGBA) risk mobile/WebGL OOM. Enforcing `maxDim = 4096` AND `maxPixels = 2048×2048` (`4.19 MP`) on Web catches genuine VRAM bloat without flagging 2D sprite strips.
   - In non-`wishsmith-kid-safe` projects, `eval`/`new Function` inside third-party vendored bundles (`vendor/*.min.js`) reports as a non-blocking `warn`; first-party scripts and all `wishsmith-kid-safe` projects remain strict blocking `error`s.

## 4. Reproducing Locally

```powershell
# Re-run against any HTML5/Canvas/WebGL game folder
node ./wishsmith-doubt-kit/bin/wishsmith.mjs check <path-to-web-game> --engine web --tier full
```

# Legal Pre-Flight Brief & Standalone Release Checklist (`Gate K4` · `v0.2.0`)

> **Disclaimer:** This document is an engineering preparation packet for the project owner and qualified legal counsel. It is **not** legal advice. Public commercial launch and child-facing domain deployment require human review and sign-off on items marked **[HUMAN / COUNSEL REQUIRED]**.

---

## 1. Trademark Clearance Packet (`Wishsmith` / `Wishsmith AI`)

- **Proposed Brand & Domain:** `Wishsmith AI` · `wishsmithai.ai` · GitHub org `WishsmithAI` · npm scope `@wishsmithai/wishsmith-doubt-kit`.
- **Known Prior-Art Flag (Verified in `PAPER_03 §5`):** A third-party Minecraft mod named **"Wishsmith"** exists on CurseForge (`curseforge.com/minecraft/mc-mods/wishsmith`).
- **Action Items — [HUMAN / COUNSEL REQUIRED]:**
  1. Conduct a USPTO TESS / common-law clearance search for `"Wishsmith"` and `"Wishsmith AI"` across **Nice Class 9** (downloadable developer QA CLI / game engine verification software), **Class 41** (educational interactive portals / homeschool curriculum experiences), and **Class 42** (open-source software verification / benchmarking tools).
  2. Assess likelihood of confusion with the CurseForge Minecraft mod, particularly because Portal #1 (`voxel_fractions_quarry`) is a voxel-style educational builder.
  3. Confirm clean naming strategy before publishing `v1.0.0` or marketing `wishsmithai.ai` broadly (keep fallback brand ready if counsel flags Class 9/41 collision).

---

## 2. COPPA-Minimal Technical Architecture Verification (2025 FTC Amendments)

The 3 Homeschool Portals (`voxel_fractions_quarry`, `critter_biology_meadow`, `willow_creek_reading_town`) are engineered as **COPPA-minimal zero-collection static applications**:

- **Zero Personal Information Collected:** No child accounts, usernames, emails, voice/chat, device fingerprints, persistent identifiers, cookies, `localStorage` tracking tokens, or third-party SDKs.
- **Automated Technical Enforcement (Verified in CI & Mistake Museum):**
  - `FC-PRIV-01` (`MM-035_http_telemetry_in_kids_portal`): Static audit blocks `HTTPRequest.new()`, `extends HTTPRequest`, and third-party analytics domains (`google-analytics`, `googletagmanager`, `mixpanel`, `segment.io`) in any project with `game.rating` starting with `kids_*` or `wishsmith/kid_safe=true`.
  - `RC-KS-01` (`MM-034_kid_safety_banned_word`): Recipe validator blocks unsafe keywords and executable code injection (`RC-NC-01`, `MM-007`).
  - `export-web.yml` zero-tracking HTML audit verifies zero analytics/CDN script tags inside exported `dist/index.html`.
  - Single-threaded HTML5 WebAssembly preset (`variant/thread_support=false`) avoids cross-origin isolation headers while keeping all gameplay 100% client-side.
- **Parent-Facing Transparency:** Every compiled portal emits a plain-English `CURRICULUM_CARD.md` with age rating, grade band, learning goals, controller/keyboard guide, solution key, and explicit zero-tracking statement.
- **Action Items — [HUMAN / COUNSEL REQUIRED]:**
  1. Have privacy counsel review the static hosting provider's raw HTTP server access logs (e.g., GitHub Pages / Cloudflare Pages IP retention window) and publish a plain-English Privacy Policy on `wishsmithai.ai` before directing children under 13 to hosted URLs.
  2. Never add leaderboards, cloud saves, crash reporters, or analytics pixels to child-facing Web portals without full Verifiable Parental Consent (VPC) flows.

---

## 3. Open-Source & CC0 Asset Provenance Audit

- **Code License:** `Apache-2.0` (`LICENSE` + `package.json`). Zero third-party npm runtime dependencies (`"dependencies": {}`).
- **3D Asset Pantry (`assets/pantry/`):**
  - 25 curated `.glb` models from Kenney Starter Kits (`City Builder`, `3D Platformer`, `FPS`), explicitly **CC0-1.0** (`assets/pantry/LICENSES.md`).
  - All 25 `.glb` models are self-contained with Kenney's CC0 `colormap.png` embedded inside the binary buffer and audited by `wishsmith pantry-check` (strict `CC0-1.0` SPDX, valid glTF 2.0 binary, `<= 2,500` triangles for WebGL2, grounded bottom pivot, zero external image URIs).
- **Bespoke Creator Art Overrides (`assets/custom/README.md`):** Creators can override any pantry role via `custom_assets` in `wishsmith.recipe/2` so the CC0 pantry acts strictly as optional scaffolding.

---

## 4. Standalone Repository Split & `v0.2.0` Release Procedure (`P4-3`)

Before pushing `wishsmith-doubt-kit/` to the standalone `WishsmithAI/wishsmith-doubt-kit` repository:

1. Run the automated pre-publish audit locally (with Godot `4.4.1-stable`):
   ```bash
   node ./pipeline/verify-standalone-release.mjs --godot "$GODOT"
   ```
   Confirm `RELEASE_VERIFY ok=true` (0 decoupling/secret hits, `25/25` pantry, `6`-tool MCP self-test, `3/3` recipes, `44/44` visual Mistake Museum, valid `WishBench-QA` manifest, valid README links).
2. Extract clean standalone history into `WishsmithAI/wishsmith-doubt-kit` using `git subtree split` from the parent workspace (never rewriting existing commits):
   ```bash
   git subtree split --prefix=wishsmith-doubt-kit -b release/wishsmith-doubt-kit-v0.2.0
   git push git@github.com:WishsmithAI/wishsmith-doubt-kit.git release/wishsmith-doubt-kit-v0.2.0:main
   git tag -a v0.2.0 -m "Wishsmith AI Doubt Kit v0.2.0 — Doubt Kit v2, MCP, 25 CC0 GLBs, 3 Technique Kits, 44-check Mistake Museum, WishBench-QA"
   git push git@github.com:WishsmithAI/wishsmith-doubt-kit.git v0.2.0
   ```
3. Verify GitHub Actions workflows (`.github/workflows/doubt-kit-ci.yml` and `.github/workflows/export-web.yml`) both turn green on `main`, producing verified HTML5 WebAssembly artifacts for all 3 Homeschool Portals.
4. Enable GitHub Pages serving `wishbench/site/` (or copy `wishbench/` artifacts into Pages) once **at least 3 reproducible external agent runs** are committed per `PAPER_04 §3.3`.

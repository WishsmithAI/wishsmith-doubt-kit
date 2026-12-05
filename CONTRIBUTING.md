# Contributing to Wishsmith AI Doubt Kit

Thank you for helping build an open, zero-fee, offline-first QA engine and **Mistake Museum** for game creators and AI coding agents!

## Ways to Contribute

### 1. Add a New Bug to the Mistake Museum (Highest Value!)
Every real bug you hit in **Godot 4**, **HTML5/Canvas/WebGL/Three.js**, **Unity**, or **glTF/GLB** can become a permanent automated regression trap:
1. Create a minimal reproducing fixture directory (keep it tiny — no multi-MB binaries!).
2. Record it automatically:
   ```bash
   node ./bin/wishsmith.mjs museum-record \
     --id MM-WEB-022_my_bug \
     --title "Short plain-English bug description" \
     --code FC-RT-HUD-OVERLAP \
     --fixture ./path/to/minimal-fixture \
     --kind web \
     --auto-fixable false
   ```
3. Add a matching **Known-Good false-positive guard** in `mistake-museum/known-good/` whenever you add or tighten a detector.
4. Regenerate the searchable catalog and run the full suite:
   ```bash
   node ./bin/wishsmith.mjs museum-catalog
   node ./bin/wishsmith.mjs museum-test --godot "$GODOT" --visual
   ```

### 2. Calibrate Against Real Open-Source Games
Run `wishsmith check <oss-repo> --tier full` against real MIT/Apache/CC0 games on GitHub. If Wishsmith reports a false positive, open an issue with the repo link and output — zero false positives on real projects is a core rule.

### 3. Submit an External Model Run to WishBench-QA
See [wishbench/README.md](./wishbench/README.md) for the `wishsmith.bench_manifest/1` schema. External model leaderboard publication unlocks automatically once `>= 3` reproducible third-party manifests are committed.

## Engineering Rules
- **Zero npm dependencies:** `"dependencies": {}` in `package.json` must remain empty. Use pure Node 22+ built-ins (`node:fs`, `node:http`, `node:zlib`, `WebSocket`, `fetch`).
- **Offline-first & zero-login:** Never require API keys, paid services, or cloud accounts for core QA, repair, or compilation.
- **Never loosen or skip a test:** Fix real causes and verify with `node ./bin/wishsmith.mjs release-verify --godot "$GODOT"` (`15/15 PASS`).
- **Strict asset licensing:** Only `CC0-1.0` assets are accepted in `assets/pantry/`.

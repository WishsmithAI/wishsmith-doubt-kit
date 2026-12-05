# WishBench-QA & WishBench-Portals

Reproducible, offline-first Godot `4.4.1-stable` benchmark suite measuring 3D spatial grounding, physics reachability, real-input gameplay completion, and zero-cost pixel visual sanity.

## Scoring Formulas (`PAPER_04 §3.1`)

- **Track A (`WishBench-QA`):**
  `Score_A = 100 * (0.40 * Pass@1 + 0.25 * Pass@3 + 0.20 * ZSR + 0.15 * VSR)`
- **Track B (`WishBench-Portals`):**
  `Score_B = 100 * (0.35 * Pass@3 + 0.25 * BotCompletionRate + 0.20 * VSR + 0.20 * WBR)`

## Honest-Benchmark Policy (`PAPER_04 §3.3`)

- Zero estimated, synthetic, or placeholder LLM rows are ever published.
- The static GitHub Pages leaderboard (`wishbench/site/index.html`) only renders the external model comparison table once **at least 3 reproducible external model manifests** (`wishbench/results/*.manifest.json`) with committed Gatekeeper reports and contact sheets are submitted.
- On local runs without Godot `4.4.1` Web export templates installed, `WBR` (WebAssembly Bundle Rate) is honestly reported as `0.0` (yielding `Score_B = 80.0/100` instead of `100.0/100` until live `dist/index.wasm` files are built and verified in CI).

## Run Locally

```bash
node ./bin/wishsmith.mjs wishbench --godot "$GODOT" --visual
```

<!-- SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith AI) -->
<!-- SPDX-License-Identifier: MIT OR Apache-2.0 -->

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

---

## Developer Certificate of Origin (DCO v1.1) — Required

Every pull request commit MUST include a `Signed-off-by:` trailer certifying the **Developer Certificate of Origin v1.1** (`developercertificate.org`). Sign off automatically with:

```bash
git commit -s -m "fix: describe your contribution"
```

This appends:

```text
Signed-off-by: Your Full Name <your.email@example.com>
```

> **Developer Certificate of Origin — Version 1.1**
>
> By making a contribution to this project, I certify that:
>
> (a) The contribution was created in whole or in part by me and I have the right to submit it under the open source license indicated in the file; or
>
> (b) The contribution is based upon previous work that, to the best of my knowledge, is covered under an appropriate open source license and I have the right under that license to submit that work with modifications, whether created in whole or in part by me, under the same open source license (unless I am permitted to submit under a different license), as indicated in the file; or
>
> (c) The contribution was provided directly to me by some other person who certified (a), (b) or (c) and I have not modified it.
>
> (d) I understand and agree that this project and the contribution are public and that a record of the contribution (including all personal information I submit with it, including my sign-off) is maintained indefinitely and may be redistributed consistent with this project or the open source license(s) involved.

---

## Inbound = Outbound Permissive Licensing

All accepted contributions follow our inbound = outbound permissive license charter:
- **Source Code, Validators & CLI Tooling:** `MIT OR Apache-2.0`
- **Templates, Recipes & Assets:** `MIT OR CC0-1.0` (and strictly `CC0-1.0` inside `assets/pantry/`)

---

## Clean-Room Zero-Copyleft & Zero-Proprietary-Scrape Attestation

By opening a pull request, you attest that your contribution:
1. Contains **zero copyleft or non-commercial licenses/headers** and zero third-party dependencies with viral or acceptable-use-rider terms.
2. Contains **zero proprietary scraped datasets, zero copyrighted third-party brand fixtures, and zero proprietary frontier-model training traces**.
3. Contains **zero local machine user paths, secrets, or committed model weights / training shards** (`.gguf`, `.safetensors`, `.jsonl`).

Run the local contributor gate before pushing:

```bash
node ./scripts/verify_dco_and_cleanroom.mjs --self-test
```

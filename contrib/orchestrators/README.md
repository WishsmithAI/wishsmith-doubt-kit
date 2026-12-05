# Optional Distributed & Continuous QA Orchestrators (`contrib/orchestrators/`)

The core **Wishsmith AI Doubt Kit** runs 100% locally on a single machine (Node 18+ and Godot 4.4.1) and inside free GitHub Actions CI (`xvfb-run` + `Mesa llvmpipe`).

This `contrib/` folder holds optional multi-machine and cloud-notebook runners for maintainers who want 24/7 continuous QA batches or automated Mistake Museum expansion — without bloating the zero-dependency core pipeline.

---

## 1. Google Colab Continuous QA & Mistake Museum Runner (Zero GPU Fees)

You can run Godot `4.4.1-stable` headless + Mesa `llvmpipe` visual contact-sheet verification directly on any free or Pro Linux Google Colab machine:

```bash
# Cell 1: Install Xvfb, Mesa llvmpipe software OpenGL 3, Node 20, and official Godot 4.4.1 Linux
!sudo apt-get update -qq && sudo apt-get install -y -qq xvfb libgl1-mesa-dri libglx-mesa0 unzip
!curl -fsSL -o /tmp/godot.zip "https://github.com/godotengine/godot/releases/download/4.4.1-stable/Godot_v4.4.1-stable_linux.x86_64.zip"
!unzip -q -o /tmp/godot.zip -d /opt/godot && chmod +x /opt/godot/Godot_v4.4.1-stable_linux.x86_64
!node -v
```

```bash
# Cell 2: Clone wishsmith-doubt-kit and run the full visual Mistake Museum + MCP self-test
!git clone https://github.com/WishsmithAI/wishsmith-doubt-kit.git /content/wishsmith-doubt-kit
%cd /content/wishsmith-doubt-kit
!export GODOT=/opt/godot/Godot_v4.4.1-stable_linux.x86_64 && \
  node ./bin/wishsmith-mcp.mjs --self-test && \
  xvfb-run --auto-servernum --server-args="-screen 0 1280x720x24" \
    env GALLIUM_DRIVER=llvmpipe LIBGL_ALWAYS_SOFTWARE=1 \
    node ./bin/wishsmith.mjs museum-test --godot "$GODOT" --visual
```

```bash
# Cell 3: Scan any external open-source Godot 4 repo to discover new Mistake Museum edge cases
!git clone --depth 1 https://github.com/godotengine/godot-demo-projects.git /tmp/godot-demos
!export GODOT=/opt/godot/Godot_v4.4.1-stable_linux.x86_64 && \
  node ./bin/wishsmith.mjs check /tmp/godot-demos/3d/platformer --tier full --godot "$GODOT" --json > /tmp/audit_platformer.json && \
  head -n 40 /tmp/audit_platformer.json
```

When a scan uncovers a real unhandled Godot 4 failure pattern, isolate a minimal `<= 100 KB` reproducer and record it permanently with:

```bash
node ./bin/wishsmith.mjs museum-record \
  --id MM-017_short_slug \
  --title "Plain description of the failure" \
  --code FC-RT-SUNK \
  --fixture /tmp/minimal_repro \
  --auto-fixable true
```

---

## 2. Tailscale SSH Multi-Laptop Runner (`tailscale-runner.py`)
Copy `workers.example.json` to `workers.json`, add your Tailscale hostnames, and run:
```bash
python3 contrib/orchestrators/tailscale-runner.py --self-test
python3 contrib/orchestrators/tailscale-runner.py --workers contrib/orchestrators/workers.json
```

## 3. Synced Drive QA Batch Watcher (`drive-qa-watcher.py`)
Monitors a locally synced folder for incoming recipe QA drops:
```bash
python3 contrib/orchestrators/drive-qa-watcher.py --self-test
python3 contrib/orchestrators/drive-qa-watcher.py --watch-dir ~/SyncedDrive/QA_Drops
```

# Optional Cloud, Colab CLI & Distributed QA Orchestrators (`contrib/orchestrators/`)

The core **Wishsmith AI Doubt Kit** runs 100% locally (Node 22+ and Godot 4.4.1) and inside free GitHub Actions CI (`xvfb-run` + `Mesa llvmpipe` + Chrome CDP).

This `contrib/` folder adds turnkey **Google Colab CLI**, **Google Colab MCP**, **Colab Notebook**, **Tailscale SSH**, and **Drive QA** runners for continuous Mistake Museum expansion (`wishsmith hunt`) without adding a single runtime dependency to the core CLI.

---

## 1. Official Google Colab CLI Headless Runner (`colab_hunt_job.py`) — Zero Browser Loop!

Google's official Apache-2.0 CLI ([`googlecolab/google-colab-cli`](https://github.com/googlecolab/google-colab-cli)) provisions remote Colab VMs using your Colab Compute Units, runs ephemeral scripts (`colab run`), and tears the VM down automatically when done (adhering strictly to Google Colab ToS).

> **Cross-Platform Verified:** `google-colab-cli >= 0.8.1` runs natively on **Windows PowerShell**, **macOS**, and **Linux** (including WSL2) via `uv tool install google-colab-cli`.

### One-Time Setup (Windows PowerShell, macOS, or Linux)
```bash
# 1. Install official Google Colab CLI via uv
uv tool install google-colab-cli
uv tool update-shell

# 2. Sign in once via official Google OAuth2 (refresh token stored in OS keyring)
colab --auth=oauth2 usage
```

### Run an Ephemeral Multi-Engine Museum Hunt on Colab (1 Command!)
```bash
# Spins up a remote Colab VM, runs 132-check visual Museum + real-world OSS game hunt, streams report, and tears down cleanly:
colab run contrib/orchestrators/colab_hunt_job.py
```

---

## 2. Official Google Colab MCP Server (`googlecolab/colab-mcp`)

Want your AI coding agent (Antigravity, Claude Code, Cursor, Gemini CLI) to drive Colab notebooks directly? Configure Google's official [`googlecolab/colab-mcp`](https://github.com/googlecolab/colab-mcp) (requires `uv`, works natively on Windows/macOS/Linux with a Chrome Colab tab):

```json
{
  "mcpServers": {
    "colab-mcp": {
      "command": "uvx",
      "args": ["git+https://github.com/googlecolab/colab-mcp"],
      "timeout": 30000
    }
  }
}
```

---

## 3. Turnkey Interactive Colab Notebook (`wishsmith_colab_lab.ipynb`)

Open directly in Google Colab:
```text
https://colab.research.google.com/github/WishsmithAI/wishsmith-doubt-kit/blob/main/contrib/orchestrators/wishsmith_colab_lab.ipynb
```
Installs Node 22, Godot 4.4.1 Linux, `xvfb` + `llvmpipe`, and Chromium, then runs:
1. Full **132-check Visual Mistake Museum** + **8-mutation Chaos Suite** + **15-gate Release Audit**
2. **`wishsmith hunt`** against curated open-source Godot 4, HTML5/WebGL, and Unity repos ([`hunt-seeds.json`](./hunt-seeds.json))
3. Compiles all 6 recipes to instant HTML5 Web builds + offline Diagnostic Studio reports + bundles `hunt-studio.html` & `CATALOG.html` for download

---

## 4. Tailscale SSH & Synced Drive QA Watchers
- **Tailscale SSH Multi-Laptop Runner:** `python3 contrib/orchestrators/tailscale-runner.py --self-test`
- **Synced Drive QA Batch Watcher:** `python3 contrib/orchestrators/drive-qa-watcher.py --self-test`

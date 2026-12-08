#!/usr/bin/env python3
# SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
# SPDX-License-Identifier: MIT OR Apache-2.0
"""
Wishsmith AI — Official Google Colab CLI Remote Hunt Job (`colab run contrib/orchestrators/colab_hunt_job.py`)
Runs cleanly on an ephemeral Google Colab Linux VM provisioned via `googlecolab/google-colab-cli`:
  1. Ensures Node.js 22+, real google-chrome-stable (not Ubuntu snap stub), Godot 4.4.1 Linux + X11/Mesa libs.
  2. Clones WishsmithAI/wishsmith-doubt-kit (or uses WISHSMITH_REPO_URL).
  3. Runs fast MCP + CC0 pantry sanity check, then runs `wishsmith hunt` against real open-source games.
  4. Optionally runs the full 132-check visual Mistake Museum when `WISHSMITH_RUN_MUSEUM=1`.
  5. Streams every line live through Python sys.stdout (preventing Jupyter iopub timeouts) and exits cleanly.
"""
from __future__ import annotations

import os
import shutil
import subprocess
import sys
import threading
import time
from pathlib import Path

REPO_URL = os.environ.get("WISHSMITH_REPO_URL", "https://github.com/WishsmithAI/wishsmith-doubt-kit.git")
ENGINE = os.environ.get("WISHSMITH_HUNT_ENGINE", "all")
LIMIT = os.environ.get("WISHSMITH_HUNT_LIMIT", "9")
TIER = os.environ.get("WISHSMITH_HUNT_TIER", "full")
RUN_MUSEUM = os.environ.get("WISHSMITH_RUN_MUSEUM", "0") == "1"
WORK_DIR = Path("/content/wishsmith-doubt-kit")
GODOT_BIN = Path("/content/tools/Godot_v4.4.1-stable_linux.x86_64")
OUT_DIR = Path("/content/wishsmith-hunt-out")


def sh(cmd: str, cwd: Path | None = None, check: bool = True, quiet: bool = False) -> int:
    print(f"+ {cmd}", flush=True)
    proc = subprocess.Popen(
        cmd,
        shell=True,
        cwd=str(cwd) if cwd else None,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
        bufsize=1,
    )
    last_emit = [time.monotonic()]
    done_ev = threading.Event()

    def heartbeat() -> None:
        while not done_ev.wait(12.0):
            if time.monotonic() - last_emit[0] >= 12.0:
                print("  ... still running on Colab VM ...", flush=True)
                last_emit[0] = time.monotonic()

    hb = threading.Thread(target=heartbeat, daemon=True)
    hb.start()
    try:
        assert proc.stdout is not None
        for line in proc.stdout:
            last_emit[0] = time.monotonic()
            if not quiet:
                print(line, end="", flush=True)
        rc = proc.wait()
    finally:
        done_ev.set()
        hb.join(timeout=1.0)
    if check and rc != 0:
        raise RuntimeError(f"Command failed (exit={rc}): {cmd}")
    return rc


def ensure_node22() -> None:
    res = subprocess.run(["node", "-v"], capture_output=True, text=True)
    major = 0
    if res.returncode == 0 and res.stdout.strip().startswith("v"):
        try:
            major = int(res.stdout.strip()[1:].split(".")[0])
        except ValueError:
            major = 0
    if major >= 22:
        print(f"Node OK: {res.stdout.strip()}", flush=True)
        return
    sh("curl -fsSL https://deb.nodesource.com/setup_22.x | bash - && apt-get install -y -qq nodejs", quiet=True)


def ensure_runtime_deps() -> None:
    sh(
        "apt-get update -qq && DEBIAN_FRONTEND=noninteractive apt-get install -y -qq "
        "xvfb libgl1-mesa-dri libglx-mesa0 libfontconfig1 libxcursor1 libxinerama1 libxrandr2 libxi6 unzip curl",
        quiet=True,
    )
    if not shutil.which("google-chrome"):
        sh(
            'curl -fsSL "https://dl.google.com/linux/direct/google-chrome-stable_current_amd64.deb" -o /tmp/chrome.deb '
            '&& DEBIAN_FRONTEND=noninteractive apt-get install -y -qq /tmp/chrome.deb '
            '&& rm -f /tmp/chrome.deb',
            quiet=True,
        )
    GODOT_BIN.parent.mkdir(parents=True, exist_ok=True)
    Path("/content/godot-appdata").mkdir(parents=True, exist_ok=True)
    if not GODOT_BIN.exists():
        sh(
            'curl -fsSL "https://github.com/godotengine/godot/releases/download/4.4.1-stable/Godot_v4.4.1-stable_linux.x86_64.zip" -o /tmp/godot.zip '
            f'&& unzip -q -o /tmp/godot.zip -d "{GODOT_BIN.parent}" '
            f'&& chmod +x "{GODOT_BIN}" && rm -f /tmp/godot.zip',
            quiet=True,
        )
    sh(f'"{GODOT_BIN}" --version && google-chrome --version')


def main() -> int:
    if "--self-test" in sys.argv:
        print("COLAB_HUNT_JOB_SELFTEST ok syntax=valid entrypoint=colab_hunt_job.py")
        return 0

    ensure_node22()
    ensure_runtime_deps()

    if WORK_DIR.exists():
        sh("git pull --ff-only", cwd=WORK_DIR, check=False)
    else:
        sh(f'git clone --depth 1 "{REPO_URL}" "{WORK_DIR}"')

    browser = shutil.which("google-chrome") or shutil.which("chromium") or ""
    env_prefix = (
        f'GODOT="{GODOT_BIN}" '
        'XDG_DATA_HOME=/content/godot-appdata XDG_CONFIG_HOME=/content/godot-appdata '
        'GALLIUM_DRIVER=llvmpipe LIBGL_ALWAYS_SOFTWARE=1 '
        + (f'WISHSMITH_BROWSER="{browser}" ' if browser else "")
    )

    print("=== [1/2] Fast Sanity: 9-Tool MCP + CC0 Pantry ===", flush=True)
    sh("node ./bin/wishsmith.mjs mcp --self-test && node ./bin/wishsmith.mjs pantry-check", cwd=WORK_DIR)

    print(f"=== [2/2] Running Wishsmith Museum Hunter (engine={ENGINE} limit={LIMIT} tier={TIER}) ===", flush=True)
    sh(
        f'xvfb-run -a -s "-screen 0 1280x720x24" env {env_prefix} '
        f'node ./bin/wishsmith.mjs hunt --engine {ENGINE} --limit {LIMIT} --tier {TIER} --godot "$GODOT" --out "{OUT_DIR}"',
        cwd=WORK_DIR,
    )

    if RUN_MUSEUM:
        print("=== [Optional] Running Full 132-Check Visual Mistake Museum ===", flush=True)
        sh(
            f'xvfb-run -a -s "-screen 0 1280x720x24" env {env_prefix} '
            'node ./bin/wishsmith.mjs museum-test --godot "$GODOT" --visual',
            cwd=WORK_DIR,
        )

    summary_md = OUT_DIR / "hunt-summary.md"
    if summary_md.exists():
        print("\n" + summary_md.read_text(encoding="utf-8"), flush=True)
    print(f"COLAB_HUNT_DONE out={OUT_DIR}", flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())

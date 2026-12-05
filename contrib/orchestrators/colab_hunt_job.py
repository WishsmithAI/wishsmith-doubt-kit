#!/usr/bin/env python3
"""
Wishsmith AI — Official Google Colab CLI Remote Hunt Job (`colab run contrib/orchestrators/colab_hunt_job.py`)
Runs cleanly on an ephemeral Google Colab Linux VM provisioned via `googlecolab/google-colab-cli`:
  1. Ensures Node.js 22+, Godot 4.4.1 Linux, Xvfb + Mesa llvmpipe, and Chromium are installed.
  2. Clones WishsmithAI/wishsmith-doubt-kit (or uses WISHSMITH_REPO_URL).
  3. Runs the 132-check Visual Mistake Museum + `wishsmith hunt` against real open-source games.
  4. Prints the Markdown Hunt Report + JSON summary cleanly to stdout (captured by `colab run`).
"""
from __future__ import annotations

import os
import shutil
import subprocess
import sys
from pathlib import Path

REPO_URL = os.environ.get("WISHSMITH_REPO_URL", "https://github.com/WishsmithAI/wishsmith-doubt-kit.git")
ENGINE = os.environ.get("WISHSMITH_HUNT_ENGINE", "all")
LIMIT = os.environ.get("WISHSMITH_HUNT_LIMIT", "9")
TIER = os.environ.get("WISHSMITH_HUNT_TIER", "full")
WORK_DIR = Path("/content/wishsmith-doubt-kit")
GODOT_BIN = Path("/content/tools/Godot_v4.4.1-stable_linux.x86_64")
OUT_DIR = Path("/content/wishsmith-hunt-out")


def sh(cmd: str, cwd: Path | None = None, check: bool = True) -> subprocess.CompletedProcess[str]:
    print(f"+ {cmd}", flush=True)
    return subprocess.run(cmd, shell=True, cwd=str(cwd) if cwd else None, text=True, check=check)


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
    sh("curl -fsSL https://deb.nodesource.com/setup_22.x | bash - && apt-get install -y -qq nodejs")


def ensure_runtime_deps() -> None:
    sh("apt-get update -qq && apt-get install -y -qq xvfb libgl1-mesa-dri libglx-mesa0 chromium-browser unzip curl > /dev/null")
    GODOT_BIN.parent.mkdir(parents=True, exist_ok=True)
    Path("/content/godot-appdata").mkdir(parents=True, exist_ok=True)
    if not GODOT_BIN.exists():
        sh(
            'curl -fsSL "https://github.com/godotengine/godot/releases/download/4.4.1-stable/Godot_v4.4.1-stable_linux.x86_64.zip" -o /tmp/godot.zip '
            f'&& unzip -q -o /tmp/godot.zip -d "{GODOT_BIN.parent}" '
            f'&& chmod +x "{GODOT_BIN}" && rm -f /tmp/godot.zip'
        )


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

    browser = shutil.which("chromium-browser") or shutil.which("chromium") or shutil.which("google-chrome") or ""
    env_prefix = (
        f'GODOT="{GODOT_BIN}" '
        'XDG_DATA_HOME=/content/godot-appdata XDG_CONFIG_HOME=/content/godot-appdata '
        'GALLIUM_DRIVER=llvmpipe LIBGL_ALWAYS_SOFTWARE=1 '
        + (f'WISHSMITH_BROWSER="{browser}" ' if browser else "")
    )

    print("=== [1/2] Verifying 132-Check Visual Mistake Museum ===", flush=True)
    sh(
        f'xvfb-run -a -s "-screen 0 1280x720x24" env {env_prefix} '
        'node ./bin/wishsmith.mjs museum-test --godot "$GODOT" --visual',
        cwd=WORK_DIR,
    )

    print(f"=== [2/2] Running Wishsmith Museum Hunter (engine={ENGINE} limit={LIMIT} tier={TIER}) ===", flush=True)
    sh(
        f'xvfb-run -a -s "-screen 0 1280x720x24" env {env_prefix} '
        f'node ./bin/wishsmith.mjs hunt --engine {ENGINE} --limit {LIMIT} --tier {TIER} --godot "$GODOT" --out "{OUT_DIR}"',
        cwd=WORK_DIR,
    )

    summary_md = OUT_DIR / "hunt-summary.md"
    if summary_md.exists():
        print("\n" + summary_md.read_text(encoding="utf-8"), flush=True)
    print(f"COLAB_HUNT_DONE out={OUT_DIR}", flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())

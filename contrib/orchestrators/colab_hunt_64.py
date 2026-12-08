#!/usr/bin/env python3
# SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
# SPDX-License-Identifier: MIT OR Apache-2.0
"""
Wishsmith AI — Colab Parallel 64-Repo Open-Source Mistake Museum Hunter
Runs on a Colab CPU (--high-mem) or GPU VM with gigabit bandwidth:
  1. Installs Node 22+, Google Chrome Stable, Godot 4.4.1 Linux + Xvfb/Mesa.
  2. Clones WishsmithAI/wishsmith-doubt-kit.
  3. Runs `wishsmith hunt --limit 64 --concurrency 8` across 16 Godot 4 + 28 HTML5 + 20 Unity repos.
  4. Saves `/content/hunt64_out/hunt-report.json`, `hunt-summary.md`, and `hunt-studio.html`.
"""
import os
import shutil
import subprocess

REPO_URL = os.environ.get("WISHSMITH_REPO", "https://github.com/WishsmithAI/wishsmith-doubt-kit.git")
REPO_DIR = "/content/wishsmith-doubt-kit"
TOOLS_DIR = "/content/tools"
GODOT_BIN = f"{TOOLS_DIR}/Godot_v4.4.1-stable_linux.x86_64"
GODOT_ZIP_URL = "https://github.com/godotengine/godot/releases/download/4.4.1-stable/Godot_v4.4.1-stable_linux.x86_64.zip"
OUT_DIR = os.environ.get("HUNT_OUT_DIR", "/content/hunt64_out")
CACHE_DIR = "/content/hunt64_cache"
LIMIT = os.environ.get("HUNT_LIMIT", "64")
CONCURRENCY = os.environ.get("HUNT_CONCURRENCY", "8")


def sh(cmd, cwd=None, check=True):
    print(f"+ {cmd}", flush=True)
    proc = subprocess.Popen(cmd, shell=True, cwd=cwd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, bufsize=1)
    assert proc.stdout is not None
    for line in proc.stdout:
        print(line, end="", flush=True)
    rc = proc.wait()
    if check and rc != 0:
        raise RuntimeError(f"Command failed ({rc}): {cmd}")
    return rc


def main():
    os.makedirs(TOOLS_DIR, exist_ok=True)
    os.makedirs(OUT_DIR, exist_ok=True)
    os.makedirs(CACHE_DIR, exist_ok=True)
    os.makedirs("/content/godot-appdata", exist_ok=True)

    need_node = True
    try:
        v = subprocess.check_output(["node", "-v"], text=True).strip()
        if int(v.lstrip("v").split(".")[0]) >= 22:
            print(f"Node OK: {v}", flush=True)
            need_node = False
    except Exception:
        pass
    if need_node:
        sh("curl -fsSL https://deb.nodesource.com/setup_22.x | bash - >/dev/null 2>&1 && apt-get install -y -qq nodejs >/dev/null")

    sh(
        "apt-get update -qq && apt-get install -y -qq xvfb libgl1-mesa-dri libglx-mesa0 "
        "libxcursor1 libxinerama1 libxrandr2 libxi6 libasound2t64 libfontconfig1 unzip curl >/dev/null 2>&1 "
        "|| apt-get install -y -qq xvfb libgl1-mesa-dri libglx-mesa0 libxcursor1 libxinerama1 libxrandr2 libxi6 libasound2 libfontconfig1 unzip curl >/dev/null"
    )

    if not shutil.which("google-chrome"):
        sh(
            "curl -fsSL https://dl.google.com/linux/direct/google-chrome-stable_current_amd64.deb -o /tmp/chrome.deb "
            "&& apt-get install -y -qq /tmp/chrome.deb >/dev/null && rm -f /tmp/chrome.deb"
        )

    if not os.path.exists(GODOT_BIN):
        sh(
            f'curl -fsSL "{GODOT_ZIP_URL}" -o /tmp/godot.zip '
            f'&& unzip -q -o /tmp/godot.zip -d "{TOOLS_DIR}" '
            f'&& chmod +x "{GODOT_BIN}" && rm -f /tmp/godot.zip'
        )

    if not os.path.exists(REPO_DIR):
        sh(f'git clone --depth 1 "{REPO_URL}" "{REPO_DIR}"')
    else:
        sh("git fetch --depth 1 origin main && git reset --hard origin/main", cwd=REPO_DIR)

    cmd = (
        f'xvfb-run -a -s "-screen 0 1280x720x24" '
        f'env GODOT="{GODOT_BIN}" '
        f'XDG_DATA_HOME=/content/godot-appdata XDG_CONFIG_HOME=/content/godot-appdata '
        f'GALLIUM_DRIVER=llvmpipe LIBGL_ALWAYS_SOFTWARE=1 '
        f'WISHSMITH_BROWSER="/usr/bin/google-chrome" '
        f'node ./bin/wishsmith.mjs hunt --limit {LIMIT} --concurrency {CONCURRENCY} '
        f'--godot "{GODOT_BIN}" --cache-dir "{CACHE_DIR}" --out "{OUT_DIR}"'
    )
    sh(cmd, cwd=REPO_DIR)
    print(f"HUNT64_DONE out={OUT_DIR}", flush=True)


if __name__ == "__main__":
    main()

#!/usr/bin/env python3
# SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
# SPDX-License-Identifier: MIT OR Apache-2.0
"""
Wishsmith AI — Colab GPU Multi-LLM WishBench-QA & Mistake Harvester Runner

Runs on a Google Colab GPU VM (recommended: `--gpu L4`, 24 GB VRAM, 12 vCPU, 53 GB RAM):
  1. Installs Node 22+, Ollama, Google Chrome Stable, Godot 4.4.1 Linux + Xvfb/Mesa.
  2. Starts local Ollama daemon on the Colab GPU (0 external API fees, 100% open-source weights!).
  3. Clones/updates WishsmithAI/wishsmith-doubt-kit.
  4. Benchmarks multiple real open-source coding LLMs sequentially on the 18-task multi-engine
     WishBench-QA & Creation suite (Godot 4.4.1 + Chrome CDP + Unity YAML/C#):
       - Turn 1 (Pass@1): Blind LLM alone (NO Doubt Kit)
       - Turn 2-3 (Pass@3): Same LLM guided by Wishsmith Doubt Kit diagnostics
  5. Writes reproducible `wishsmith.bench_manifest/1` + `wishsmith.llm_mistakes/1` JSON files
     into `/content/wishbench_out/` after every model so results can be downloaded anytime.
"""
import json
import os
import shutil
import subprocess
import sys
import time
import urllib.request

REPO_URL = os.environ.get("WISHSMITH_REPO", "https://github.com/WishsmithAI/wishsmith-doubt-kit.git")
REPO_DIR = "/content/wishsmith-doubt-kit"
TOOLS_DIR = "/content/tools"
GODOT_BIN = f"{TOOLS_DIR}/Godot_v4.4.1-stable_linux.x86_64"
GODOT_ZIP_URL = "https://github.com/godotengine/godot/releases/download/4.4.1-stable/Godot_v4.4.1-stable_linux.x86_64.zip"
OUT_DIR = os.environ.get("WISHBENCH_OUT_DIR", "/content/wishbench_out")
MODELS = [
    m.strip()
    for m in os.environ.get(
        "WISHBENCH_MODELS",
        "qwen2.5-coder:32b,codestral:22b,qwen2.5-coder:14b,deepseek-coder-v2:16b,gemma2:9b,llama3.1:8b,qwen2.5-coder:7b",
    ).split(",")
    if m.strip()
]


def sh(cmd, cwd=None, check=True, env=None):
    print(f"+ {cmd}", flush=True)
    proc = subprocess.Popen(
        cmd,
        shell=True,
        cwd=cwd,
        env=env,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
        bufsize=1,
    )
    assert proc.stdout is not None
    for line in proc.stdout:
        print(line, end="", flush=True)
    rc = proc.wait()
    if check and rc != 0:
        raise RuntimeError(f"Command failed ({rc}): {cmd}")
    return rc


def detect_gpu_name():
    try:
        out = subprocess.check_output(
            ["nvidia-smi", "--query-gpu=name,memory.total", "--format=csv,noheader"],
            text=True,
        ).strip()
        return f"Colab {out}"
    except Exception:
        return "Colab CPU"


def ensure_environment():
    os.makedirs(TOOLS_DIR, exist_ok=True)
    os.makedirs(OUT_DIR, exist_ok=True)
    os.makedirs("/content/godot-appdata", exist_ok=True)

    # 1. Node 22+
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

    # 2. Xvfb, Mesa, X11 libs, zstd (for Ollama installer)
    sh(
        "apt-get update -qq && apt-get install -y -qq xvfb libgl1-mesa-dri libglx-mesa0 "
        "libxcursor1 libxinerama1 libxrandr2 libxi6 libasound2t64 libfontconfig1 unzip curl zstd >/dev/null 2>&1 "
        "|| apt-get install -y -qq xvfb libgl1-mesa-dri libglx-mesa0 libxcursor1 libxinerama1 libxrandr2 libxi6 libasound2 libfontconfig1 unzip curl zstd >/dev/null"
    )

    # 3. Real Google Chrome Stable (.deb)
    if not shutil.which("google-chrome"):
        sh(
            "curl -fsSL https://dl.google.com/linux/direct/google-chrome-stable_current_amd64.deb -o /tmp/chrome.deb "
            "&& apt-get install -y -qq /tmp/chrome.deb >/dev/null && rm -f /tmp/chrome.deb"
        )

    # 4. Godot 4.4.1 Linux
    if not os.path.exists(GODOT_BIN):
        sh(
            f'curl -fsSL "{GODOT_ZIP_URL}" -o /tmp/godot.zip '
            f'&& unzip -q -o /tmp/godot.zip -d "{TOOLS_DIR}" '
            f'&& chmod +x "{GODOT_BIN}" && rm -f /tmp/godot.zip'
        )

    # 5. Ollama
    if not shutil.which("ollama"):
        sh("curl -fsSL https://ollama.com/install.sh | sh")

    # 6. Start Ollama server if not already listening
    def ollama_up():
        try:
            with urllib.request.urlopen("http://127.0.0.1:11434/api/tags", timeout=2) as r:
                return r.status == 200
        except Exception:
            return False

    if not ollama_up():
        print("Starting ollama serve in background...", flush=True)
        with open("/content/ollama.log", "ab") as logf:
            subprocess.Popen(["ollama", "serve"], stdout=logf, stderr=logf)
        for _ in range(30):
            if ollama_up():
                break
            time.sleep(1)
        if not ollama_up():
            raise RuntimeError("Ollama failed to start on 127.0.0.1:11434")
    print("Ollama READY on http://127.0.0.1:11434", flush=True)

    # 7. Clone/update repo
    if not os.path.exists(REPO_DIR):
        sh(f'git clone --depth 1 "{REPO_URL}" "{REPO_DIR}"')
    else:
        sh("git fetch --depth 1 origin main && git reset --hard origin/main", cwd=REPO_DIR)


def main():
    ensure_environment()
    gpu_label = detect_gpu_name()
    commit_sha = subprocess.check_output(["git", "rev-parse", "--short", "HEAD"], cwd=REPO_DIR, text=True).strip()
    print(f"\n=== Hardware: {gpu_label} | Commit: {commit_sha} | Models: {MODELS} ===", flush=True)

    # Ensure Wishsmith eval harness exists (either from repo or uploaded override at /content/run_llm_eval.mjs)
    eval_script = "/content/run_llm_eval.mjs" if os.path.exists("/content/run_llm_eval.mjs") else f"{REPO_DIR}/wishbench/run_llm_eval.mjs"
    if eval_script == "/content/run_llm_eval.mjs":
        shutil.copy2(eval_script, f"{REPO_DIR}/wishbench/run_llm_eval.mjs")
        eval_script = f"{REPO_DIR}/wishbench/run_llm_eval.mjs"

    summary = []
    for model in MODELS:
        t0 = time.time()
        print(f"\n============================================================", flush=True)
        print(f"PULLING MODEL: {model}", flush=True)
        print(f"============================================================", flush=True)
        rc_pull = sh(f"ollama pull {model}", check=False)
        if rc_pull != 0:
            print(f"SKIP {model}: pull failed ({rc_pull})", flush=True)
            summary.append({"model": model, "status": "pull_failed"})
            continue

        # Run real multi-engine LLM benchmark under Xvfb with real Godot 4.4.1 + Google Chrome
        cmd = (
            f'xvfb-run -a -s "-screen 0 1280x720x24" '
            f'env GODOT="{GODOT_BIN}" '
            f'XDG_DATA_HOME=/content/godot-appdata XDG_CONFIG_HOME=/content/godot-appdata '
            f'GALLIUM_DRIVER=llvmpipe LIBGL_ALWAYS_SOFTWARE=1 '
            f'WISHSMITH_BROWSER="/usr/bin/google-chrome" '
            f'node "{eval_script}" --model "{model}" --provider ollama '
            f'--hardware "{gpu_label}" --commit "{commit_sha}" --out-dir "{OUT_DIR}"'
        )
        rc_eval = sh(cmd, cwd=REPO_DIR, check=False)
        elapsed = round(time.time() - t0, 1)
        summary.append({"model": model, "status": "ok" if rc_eval == 0 else f"exit_{rc_eval}", "elapsed_s": elapsed})

        # Remove pulled weights after scoring to keep disk spacious for larger models
        sh(f"ollama rm {model}", check=False)

    with open(f"{OUT_DIR}/run_summary.json", "w", encoding="utf-8") as f:
        json.dump({"hardware": gpu_label, "commit": commit_sha, "runs": summary}, f, indent=2)
    print(f"\nALL_MODELS_DONE: {json.dumps(summary)}", flush=True)


if __name__ == "__main__":
    main()

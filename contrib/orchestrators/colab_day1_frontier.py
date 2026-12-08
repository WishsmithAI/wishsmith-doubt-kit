#!/usr/bin/env python3
# SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
# SPDX-License-Identifier: MIT OR Apache-2.0
"""
Wishsmith AI — Day 1 Colab L4 Frontier LLM 3-Way Ablation Runner (v0.7.0 / FIX-TSCN-02)

Runs on a Colab GPU VM (`--gpu L4`, 24 GB VRAM, 12 vCPU, 53 GB RAM):
  1. Installs Node 22+, Ollama (with OLLAMA_FLASH_ATTENTION=1, OLLAMA_KV_CACHE_TYPE=q8_0,
     OLLAMA_NUM_PARALLEL=3), Google Chrome Stable, Godot 4.4.1 Linux + Xvfb/Mesa.
  2. Unpacks `/content/wishsmith_local.tar.gz` (latest local FIX-TSCN-02 + run_llm_eval.mjs)
     or clones `WishsmithAI/wishsmith-doubt-kit`.
  3. Verifies the full Mistake Museum under real Linux Godot 4.4.1 + Chrome CDP.
  4. Benchmarks frontier 2025-2026 open-weights coding/reasoning models + FIX-TSCN-02 re-evals
     across all 21 WishBench-QA v2 tasks (Blind -> +Diag -> +Heal with FIX-TSCN-02).
  5. Writes `*.manifest.json` + `*.mistakes.json` to `/content/wishbench_day1_out/`.
"""
import json
import os
import shutil
import subprocess
import time
import urllib.request

REPO_URL = os.environ.get("WISHSMITH_REPO", "https://github.com/WishsmithAI/wishsmith-doubt-kit.git")
LOCAL_TARBALL = "/content/wishsmith_local.tar.gz"
REPO_DIR = "/content/wishsmith-doubt-kit"
TOOLS_DIR = "/content/tools"
GODOT_BIN = f"{TOOLS_DIR}/Godot_v4.4.1-stable_linux.x86_64"
GODOT_ZIP_URL = "https://github.com/godotengine/godot/releases/download/4.4.1-stable/Godot_v4.4.1-stable_linux.x86_64.zip"
OUT_DIR = os.environ.get("WISHBENCH_OUT_DIR", "/content/wishbench_day1_out")

# Default Day 1 Frontier Roster (spec format: "model_tag|concurrency|extra_flags|out_slug")
DEFAULT_SPECS = [
    "qwen2.5-coder:14b|3||qwen2.5-coder_14b",
    "qwen2.5-coder:32b|2||qwen2.5-coder_32b",
    "qwen3-coder:30b|3|--no-think|qwen3-coder_30b",
    "devstral:24b|2||devstral_24b",
    "qwen3:14b|3|--no-think|qwen3_14b",
    "gemma3:27b-it-qat|2||gemma3_27b-it-qat",
    "phi4:14b|3||phi4_14b",
    "deepseek-r1:14b|2|--max-tokens 3584|deepseek-r1_14b",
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

    # 2. Xvfb, Mesa, X11 libs, zstd
    sh(
        "apt-get update -qq && apt-get install -y -qq xvfb libgl1-mesa-dri libglx-mesa0 "
        "libxcursor1 libxinerama1 libxrandr2 libxi6 libasound2t64 libfontconfig1 unzip curl zstd >/dev/null 2>&1 "
        "|| apt-get install -y -qq xvfb libgl1-mesa-dri libglx-mesa0 libxcursor1 libxinerama1 libxrandr2 libxi6 libasound2 libfontconfig1 unzip curl zstd >/dev/null"
    )

    # 3. Google Chrome Stable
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

    # 5. Ollama (latest release for Qwen3 / Devstral / Gemma3 support!)
    if not shutil.which("ollama"):
        sh("curl -fsSL https://ollama.com/install.sh | sh")

    # 6. Restart Ollama with GPU-VRAM-aware parallelism (CRITICAL: NUM_PARALLEL>1 on 24GB L4 with 8K ctx spills 14B-32B models to CPU RAM!)
    sh("pkill -f 'ollama serve' || true", check=False)
    time.sleep(1)

    vram_mib = 0
    try:
        vram_mib = int(subprocess.check_output(["nvidia-smi", "--query-gpu=memory.total", "--format=csv,noheader,nounits"], text=True).strip().splitlines()[0])
    except Exception:
        pass
    auto_parallel = "3" if vram_mib >= 38000 else "1"
    print(f"Detected VRAM={vram_mib} MiB -> OLLAMA_NUM_PARALLEL={auto_parallel} (prevents CPU spillover on 24GB L4)", flush=True)

    ollama_env = os.environ.copy()
    ollama_env["OLLAMA_FLASH_ATTENTION"] = "1"
    ollama_env["OLLAMA_KV_CACHE_TYPE"] = "q8_0"
    ollama_env["OLLAMA_NUM_PARALLEL"] = auto_parallel
    ollama_env["OLLAMA_MAX_LOADED_MODELS"] = "1"
    ollama_env["OLLAMA_KEEP_ALIVE"] = "10m"

    def ollama_up():
        try:
            with urllib.request.urlopen("http://127.0.0.1:11434/api/tags", timeout=2) as r:
                return r.status == 200
        except Exception:
            return False

    print("Starting Ollama (FlashAttn + q8_0 KV + NUM_PARALLEL=3)...", flush=True)
    with open("/content/ollama.log", "ab") as logf:
        subprocess.Popen(["ollama", "serve"], stdout=logf, stderr=logf, env=ollama_env)
    for _ in range(30):
        if ollama_up():
            break
        time.sleep(1)
    if not ollama_up():
        raise RuntimeError("Ollama failed to start on 127.0.0.1:11434")
    sh("ollama --version", check=False)
    print("Ollama READY on http://127.0.0.1:11434", flush=True)

    # 7. Unpack local tarball if uploaded, else clone GitHub
    if os.path.exists(LOCAL_TARBALL):
        if os.path.exists(REPO_DIR):
            shutil.rmtree(REPO_DIR)
        os.makedirs(REPO_DIR, exist_ok=True)
        sh(f'tar -xzf "{LOCAL_TARBALL}" -C "{REPO_DIR}"')
    elif not os.path.exists(REPO_DIR):
        sh(f'git clone --depth 1 "{REPO_URL}" "{REPO_DIR}"')
    else:
        sh("git fetch --depth 1 origin main && git reset --hard origin/main", cwd=REPO_DIR)


def parse_specs():
    raw = os.environ.get("WISHBENCH_SPECS", "").strip()
    if not raw:
        return DEFAULT_SPECS
    return [s.strip() for s in raw.split(";") if s.strip()]


def main():
    ensure_environment()
    gpu_label = detect_gpu_name()
    commit_sha = os.environ.get("WISHSMITH_COMMIT_SHA", "v0.7-day1")
    specs = parse_specs()
    print(f"\n=== DAY 1 FRONTIER EVAL | Hardware: {gpu_label} | Commit: {commit_sha} | Models: {len(specs)} ===", flush=True)

    # Verify full Mistake Museum with real Linux Godot 4.4.1 + Chrome first!
    if os.environ.get("SKIP_MUSEUM", "0") != "1":
        print("\n=== [0/2] Verifying Full Mistake Museum (Linux Godot 4.4.1 + Chrome CDP + FIX-TSCN-02) ===", flush=True)
        sh(
            f'xvfb-run -a -s "-screen 0 1280x720x24" '
            f'env GODOT="{GODOT_BIN}" '
            f'XDG_DATA_HOME=/content/godot-appdata XDG_CONFIG_HOME=/content/godot-appdata '
            f'GALLIUM_DRIVER=llvmpipe LIBGL_ALWAYS_SOFTWARE=1 '
            f'WISHSMITH_BROWSER="/usr/bin/google-chrome" '
            f'node ./bin/wishsmith.mjs museum-test --godot "{GODOT_BIN}" --visual',
            cwd=REPO_DIR,
            check=True,
        )

    summary = []
    for spec in specs:
        parts = spec.split("|")
        model = parts[0].strip()
        vram_mib = 0
        try:
            vram_mib = int(subprocess.check_output(["nvidia-smi", "--query-gpu=memory.total", "--format=csv,noheader,nounits"], text=True).strip().splitlines()[0])
        except Exception:
            pass
        req_conc = int(parts[1].strip()) if len(parts) > 1 and parts[1].strip() else 1
        conc = str(req_conc if vram_mib >= 38000 else 1)
        extra = parts[2].strip() if len(parts) > 2 else ""
        slug = parts[3].strip() if len(parts) > 3 and parts[3].strip() else model.replace(":", "_").replace("/", "_")

        manifest_path = os.path.join(OUT_DIR, f"{slug}.manifest.json")
        if os.path.exists(manifest_path) and os.environ.get("FORCE_REEVAL", "0") != "1":
            print(f"RESUME_SKIP {model} (manifest already exists: {manifest_path})", flush=True)
            continue

        t0 = time.time()
        print(f"\n============================================================", flush=True)
        print(f"PULLING MODEL: {model} (concurrency={conc}, extra='{extra}', slug={slug})", flush=True)
        print(f"============================================================", flush=True)
        rc_pull = sh(f"ollama pull {model}", check=False)
        if rc_pull != 0:
            # Automatic fallback for gemma3:27b-it-qat -> gemma3:27b if tag differs
            alt = None
            if model == "gemma3:27b-it-qat":
                alt = "gemma3:27b"
            elif model == "qwen3-coder:30b":
                alt = "qwen3-coder"
            if alt:
                print(f"Retrying fallback tag: {alt}", flush=True)
                rc_pull = sh(f"ollama pull {alt}", check=False)
                if rc_pull == 0:
                    model = alt
        if rc_pull != 0:
            print(f"SKIP {model}: pull failed ({rc_pull})", flush=True)
            summary.append({"model": model, "status": "pull_failed"})
            continue

        cmd = (
            f'xvfb-run -a -s "-screen 0 1280x720x24" '
            f'env GODOT="{GODOT_BIN}" '
            f'XDG_DATA_HOME=/content/godot-appdata XDG_CONFIG_HOME=/content/godot-appdata '
            f'GALLIUM_DRIVER=llvmpipe LIBGL_ALWAYS_SOFTWARE=1 '
            f'WISHSMITH_BROWSER="/usr/bin/google-chrome" '
            f'node ./wishbench/run_llm_eval.mjs --model "{model}" --provider ollama '
            f'--concurrency {conc} --out-slug "{slug}" {extra} '
            f'--hardware "{gpu_label}" --commit "{commit_sha}" --out-dir "{OUT_DIR}"'
        )
        rc_eval = sh(cmd, cwd=REPO_DIR, check=False)
        elapsed = round(time.time() - t0, 1)
        row = {"model": model, "slug": slug, "status": "ok" if rc_eval == 0 else f"exit_{rc_eval}", "elapsed_s": elapsed}
        manifest_path = os.path.join(OUT_DIR, f"{slug}.manifest.json")
        if os.path.exists(manifest_path):
            try:
                m = json.load(open(manifest_path, "r", encoding="utf-8"))
                ab = m.get("ab_doubt_kit_lift", {})
                row["blind"] = ab.get("without_wishsmith_pass_at_1")
                row["diag"] = ab.get("with_diagnostics_pass_at_2")
                row["heal"] = ab.get("with_wishsmith_pass_at_3")
                row["track_a"] = m.get("track_a", {}).get("metrics", {}).get("composite")
                row["track_b"] = m.get("track_b", {}).get("metrics", {}).get("composite")
                row["tok_s"] = m.get("avg_tokens_per_sec")
                row["godot_heal"] = ab.get("by_engine", {}).get("godot4", {}).get("pass_at_3")
            except Exception as e:
                row["parse_err"] = str(e)
        summary.append(row)
        print(f"DAY1_MODEL_DONE {json.dumps(row)}", flush=True)

        # Free disk space immediately for the next 20GB model
        sh(f"ollama rm {model}", check=False)

    with open(f"{OUT_DIR}/run_summary.json", "w", encoding="utf-8") as f:
        json.dump({"hardware": gpu_label, "commit": commit_sha, "runs": summary}, f, indent=2)
    print(f"\nALL_DAY1_MODELS_DONE: {json.dumps(summary, indent=2)}", flush=True)


if __name__ == "__main__":
    main()

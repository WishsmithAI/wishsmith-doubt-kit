#!/usr/bin/env bash
# SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
# SPDX-License-Identifier: MIT OR Apache-2.0
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
CACHE_DIR="$ROOT_DIR/.wishsmith-cache"
CACHE_FILE="$CACHE_DIR/cache.json"
APPDATA_DIR="$CACHE_DIR/appdata"

RECIPE=""
OUT_DIR=""
TIER="fast"
GODOT_BIN="${GODOT:-}"
AUTO_FIX=0
RUN_MUSEUM=0
NO_CACHE=0
DELTA_BASE=""
SCREENSHOT_PATH=""
EXPORT_TARGET=""

usage() {
  cat <<'EOF'
Usage: build-and-verify.sh --recipe <file.json> [options]

Options:
  --recipe <path>       Path to wishsmith.recipe/1 or /2 JSON file (required)
  --out <dir>           Output Godot project directory (default: build/<recipe_id>)
  --tier <fast|full|visual>
                        fast = static checks only; full = headless Godot 4.4.1;
                        visual = windowed Godot 4.4.1 + PNG screenshot
  --godot <path>        Path to Godot 4.4.1 executable (required for full/visual)
  --screenshot <png>    Screenshot output path (used with --tier visual)
  --export <web>        Export single-threaded HTML5 Web build to <out>/dist/index.html
  --auto-fix            Run float-fix --apply if static float-check finds fixable bugs
  --museum              Run Mistake Museum regression gate as part of build verification
  --delta-base <ref>    Git ref for diff-aware delta mode (skips if untouched)
  --no-cache            Bypass SHA-256 content-addressed cache
  -h, --help            Show this help
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --recipe) RECIPE="$2"; shift 2 ;;
    --out) OUT_DIR="$2"; shift 2 ;;
    --tier) TIER="$2"; shift 2 ;;
    --godot) GODOT_BIN="$2"; shift 2 ;;
    --screenshot) SCREENSHOT_PATH="$2"; shift 2 ;;
    --export) EXPORT_TARGET="$2"; shift 2 ;;
    --auto-fix) AUTO_FIX=1; shift ;;
    --museum) RUN_MUSEUM=1; shift ;;
    --delta-base) DELTA_BASE="$2"; shift 2 ;;
    --no-cache) NO_CACHE=1; shift ;;
    -h|--help) usage; exit 0 ;;
    *) echo "Unknown argument: $1" >&2; usage; exit 2 ;;
  esac
done

if [[ -z "$RECIPE" ]]; then
  echo "Error: --recipe is required" >&2
  usage
  exit 2
fi

to_native_path() {
  local p="$1"
  if command -v cygpath >/dev/null 2>&1; then
    cygpath -w "$p"
  else
    echo "$p"
  fi
}

mkdir -p "$CACHE_DIR"
if [[ -z "${APPDATA:-}" || "${APPDATA:-}" == *"AppData/Roaming"* || "${APPDATA:-}" == *"AppData\\Roaming"* ]]; then
  APPDATA_DIR="${TMPDIR:-/tmp}/ws-godot-appdata"
  mkdir -p "$APPDATA_DIR"
  export APPDATA="$(to_native_path "$APPDATA_DIR")"
fi

RECIPE_ABS="$(cd "$(dirname "$RECIPE")" && pwd)/$(basename "$RECIPE")"
RECIPE_NATIVE="$(to_native_path "$RECIPE_ABS")"
ROOT_NATIVE="$(to_native_path "$ROOT_DIR")"

if [[ -z "$OUT_DIR" ]]; then
  RECIPE_ID="$(node -e "const fs=require('fs');const d=JSON.parse(fs.readFileSync(process.argv[1],'utf8'));console.log(d.id||'game');" "$RECIPE_NATIVE")"
  OUT_DIR="$ROOT_DIR/build/$RECIPE_ID"
fi
mkdir -p "$OUT_DIR"
OUT_ABS="$(cd "$OUT_DIR" && pwd)"
OUT_NATIVE="$(to_native_path "$OUT_ABS")"

# Optional delta check
if [[ -n "$DELTA_BASE" ]] && git -C "$ROOT_DIR" rev-parse --verify "$DELTA_BASE" >/dev/null 2>&1; then
  echo "[delta] Comparing workspace against $DELTA_BASE"
  git -C "$ROOT_DIR" diff --name-only "$DELTA_BASE" -- . || true
fi

# Content-addressed SHA-256 build cache key (recipe + compiler + gd_templates + referenced custom_assets + tier)
CACHE_KEY="$(node -e "
const crypto=require('crypto'), fs=require('fs'), path=require('path');
const h=crypto.createHash('sha256');
const recipeRaw=fs.readFileSync(process.argv[1]);
h.update(recipeRaw);
h.update(fs.readFileSync(path.join(process.argv[2],'recipes/compiler/compile_recipe.mjs')));
const walk=(d)=>{
  for (const e of fs.readdirSync(d,{withFileTypes:true}).sort((a,b)=>a.name.localeCompare(b.name))) {
    const p=path.join(d,e.name);
    if (e.isDirectory()) walk(p);
    else if (e.name.endsWith('.gd')) { h.update(e.name); h.update(fs.readFileSync(p)); }
  }
};
walk(path.join(process.argv[2],'recipes/compiler/gd_templates'));
try {
  const rec=JSON.parse(recipeRaw.toString('utf8'));
  for (const rel of Object.values(rec.custom_assets||{}).sort()) {
    const abs=path.resolve(process.argv[2], rel);
    if (fs.existsSync(abs)) { h.update(rel); h.update(fs.readFileSync(abs)); }
  }
} catch {}
h.update(process.argv[3]);
console.log(h.digest('hex'));
" "$RECIPE_NATIVE" "$ROOT_NATIVE" "$TIER")"

if [[ "$NO_CACHE" -eq 0 && -f "$CACHE_FILE" && -f "$OUT_ABS/build-manifest.json" ]]; then
  HIT="$(node -e "
const fs=require('fs');
try {
  const c=JSON.parse(fs.readFileSync(process.argv[1],'utf8'));
  const entry=c[process.argv[2]];
  if (entry && entry.verdict === 'PASS' && fs.existsSync(process.argv[3])) console.log('HIT');
} catch {}
" "$CACHE_FILE" "$CACHE_KEY" "$(to_native_path "$OUT_ABS/gatekeeper-report.json")")"
  if [[ "$HIT" == "HIT" ]]; then
    echo "CACHE_HIT key=${CACHE_KEY:0:12} out=$OUT_ABS (use --no-cache to force rebuild)"
    exit 0
  fi
fi

echo "[1/5] Validating recipe: $RECIPE_ABS"
node "$ROOT_NATIVE/bin/wishsmith.mjs" validate-recipe "$RECIPE_NATIVE"

echo "[2/5] Compiling Godot 4.4.1 project -> $OUT_ABS"
node "$ROOT_NATIVE/bin/wishsmith.mjs" compile "$RECIPE_NATIVE" --out "$OUT_NATIVE"

echo "[3/5] Running Doubt Kit float-check (fast static)"
if ! node "$ROOT_NATIVE/bin/wishsmith.mjs" check "$OUT_NATIVE" --tier fast; then
  if [[ "$AUTO_FIX" -eq 1 ]]; then
    echo "[3b] Running float-fix --apply"
    node "$ROOT_NATIVE/bin/wishsmith.mjs" fix "$OUT_NATIVE" --apply
    node "$ROOT_NATIVE/bin/wishsmith.mjs" check "$OUT_NATIVE" --tier fast
  else
    exit 1
  fi
fi

GODOT_NATIVE=""
if [[ -n "$GODOT_BIN" ]]; then
  GODOT_NATIVE="$(to_native_path "$GODOT_BIN")"
fi

if [[ "$TIER" == "full" || "$TIER" == "visual" ]]; then
  if [[ -z "$GODOT_NATIVE" ]]; then
    echo "Error: --tier $TIER requires --godot <path> or GODOT env var" >&2
    exit 2
  fi
  echo "[4/5] Running Godot 4.4.1 verification (tier=$TIER)"
  CHECK_ARGS=("$OUT_NATIVE" --tier "$TIER" --godot "$GODOT_NATIVE")
  if [[ -n "$SCREENSHOT_PATH" ]]; then
    CHECK_ARGS+=(--screenshot "$(to_native_path "$SCREENSHOT_PATH")")
  fi
  node "$ROOT_NATIVE/bin/wishsmith.mjs" check "${CHECK_ARGS[@]}"
else
  echo "[4/5] Skipping live Godot runtime (tier=fast)"
fi

echo "[5/5] Running Gatekeeper evaluation"
GATE_ARGS=("$OUT_NATIVE" --recipe "$RECIPE_NATIVE" --tier "$TIER")
if [[ -n "$GODOT_NATIVE" ]]; then
  GATE_ARGS+=(--godot "$GODOT_NATIVE")
fi
if [[ "$TIER" == "visual" && -n "$SCREENSHOT_PATH" ]]; then
  GATE_ARGS+=(--screenshot "$(to_native_path "$SCREENSHOT_PATH")")
fi
node "$ROOT_NATIVE/bin/wishsmith.mjs" gate "${GATE_ARGS[@]}"

if [[ "$EXPORT_TARGET" == "web" ]]; then
  if [[ -z "$GODOT_NATIVE" ]]; then
    echo "Error: --export web requires --godot <path> or GODOT env var" >&2
    exit 2
  fi
  if [[ ! -f "$OUT_ABS/export_presets.cfg" ]]; then
    echo "Error: export_presets.cfg missing in $OUT_ABS" >&2
    exit 1
  fi
  mkdir -p "$OUT_ABS/dist"
  echo "[export] Exporting single-threaded HTML5 WebGL2 build -> $OUT_ABS/dist/index.html"
  "$GODOT_BIN" --headless --path "$OUT_NATIVE" --export-release "Web" "$(to_native_path "$OUT_ABS/dist/index.html")"
  if [[ ! -f "$OUT_ABS/dist/index.html" || ! -f "$OUT_ABS/dist/index.wasm" ]]; then
    echo "Error: Web export failed (verify Godot 4.4.1-stable web export templates are installed)" >&2
    exit 1
  fi
  echo "WEB_EXPORT ok out=$OUT_ABS/dist/index.html"
fi

if [[ "$RUN_MUSEUM" -eq 1 ]]; then
  echo "[extra] Running Mistake Museum regression gate"
  if [[ -n "$GODOT_NATIVE" ]]; then
    node "$ROOT_NATIVE/bin/wishsmith.mjs" museum-test --godot "$GODOT_NATIVE"
  else
    node "$ROOT_NATIVE/bin/wishsmith.mjs" museum-test
  fi
fi

node -e "
const fs=require('fs'), path=require('path');
const gate=JSON.parse(fs.readFileSync(path.join(process.argv[1],'gatekeeper-report.json'),'utf8'));
const manifest={
  schema:'wishsmith.build_manifest/1',
  cache_key:process.argv[2],
  tier:process.argv[3],
  verdict:gate.verdict,
  overall_score:gate.scores.overall,
  timestamp:new Date().toISOString()
};
fs.writeFileSync(path.join(process.argv[1],'build-manifest.json'), JSON.stringify(manifest,null,2)+'\n');
let cache={};
try { cache=JSON.parse(fs.readFileSync(process.argv[4],'utf8')); } catch {}
cache[process.argv[2]]={ verdict: gate.verdict, out: process.argv[1], updated_at: manifest.timestamp };
fs.writeFileSync(process.argv[4], JSON.stringify(cache,null,2)+'\n');
console.log('BUILD_VERIFY ok verdict='+gate.verdict+' score='+gate.scores.overall+' cache='+process.argv[2].slice(0,12));
" "$OUT_NATIVE" "$CACHE_KEY" "$TIER" "$(to_native_path "$CACHE_FILE")"

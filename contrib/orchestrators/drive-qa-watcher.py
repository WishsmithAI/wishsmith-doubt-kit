#!/usr/bin/env python3
# SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
# SPDX-License-Identifier: MIT OR Apache-2.0
"""
Wishsmith AI — Local Google Drive QA Batch Watcher (Python 3.10+ stdlib only).
Monitors a locally synced Google Drive drop directory (zero OAuth/API tokens required)
for isolated Gemini Tasks QA batches, validates & gates them with Doubt Kit, and writes
verdict.json + SUMMARY.md to the outbox.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import subprocess
import sys
import tempfile
import time
from pathlib import Path
from typing import Any


def file_sha256(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as fh:
        for chunk in iter(lambda: fh.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def is_batch_stable(batch_dir: Path, settle_seconds: float = 1.0) -> bool:
    snap1 = {p.name: (p.stat().st_size, p.stat().st_mtime_ns) for p in batch_dir.rglob("*") if p.is_file()}
    time.sleep(settle_seconds)
    snap2 = {p.name: (p.stat().st_size, p.stat().st_mtime_ns) for p in batch_dir.rglob("*") if p.is_file()}
    return snap1 == snap2 and len(snap1) > 0


def process_batch(batch_dir: Path, outbox_dir: Path, root_dir: Path, godot_bin: str | None = None) -> dict[str, Any]:
    wishsmith_cli = root_dir / "bin" / "wishsmith.mjs"
    items: list[dict[str, Any]] = []

    for recipe_file in sorted(batch_dir.glob("*.json")):
        if recipe_file.name in ("batch.json", "manifest.json"):
            continue
        proc = subprocess.run(
            ["node", str(wishsmith_cli), "validate-recipe", str(recipe_file), "--json"],
            capture_output=True,
            text=True,
            timeout=30,
        )
        parsed = json.loads(proc.stdout) if proc.stdout.strip().startswith("{") else {"ok": False, "errors": []}
        items.append({
            "kind": "recipe",
            "name": recipe_file.name,
            "sha256": file_sha256(recipe_file),
            "ok": proc.returncode == 0 and bool(parsed.get("ok")),
            "errors": parsed.get("errors", []),
        })

    for sub in sorted(batch_dir.iterdir()):
        if sub.is_dir() and (sub / "project.godot").exists():
            cmd = ["node", str(wishsmith_cli), "gate", str(sub), "--tier", "full" if godot_bin else "fast", "--json"]
            if godot_bin:
                cmd.extend(["--godot", godot_bin])
            proc = subprocess.run(cmd, capture_output=True, text=True, timeout=60)
            parsed = json.loads(proc.stdout) if proc.stdout.strip().startswith("{") else {"verdict": "BLOCK"}
            items.append({
                "kind": "godot_project",
                "name": sub.name,
                "ok": proc.returncode == 0 and parsed.get("verdict") == "PASS",
                "verdict": parsed.get("verdict", "BLOCK"),
                "overall_score": parsed.get("scores", {}).get("overall", 0),
            })

    all_ok = len(items) > 0 and all(it["ok"] for it in items)
    verdict = {
        "schema": "wishsmith.qa_verdict/1",
        "batch": batch_dir.name,
        "verdict": "PASS" if all_ok else "BLOCK",
        "items": items,
        "checked_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
    }
    dest = outbox_dir / batch_dir.name
    dest.mkdir(parents=True, exist_ok=True)
    (dest / "verdict.json").write_text(json.dumps(verdict, indent=2) + "\n", encoding="utf-8")

    lines = [
        f"# QA Batch Verdict: {batch_dir.name}",
        "",
        f"- **Verdict:** `{verdict['verdict']}`",
        f"- **Checked Items:** {len(items)}",
        "",
    ]
    for it in items:
        lines.append(f"- `{it['name']}` ({it['kind']}): {'PASS' if it['ok'] else 'FAIL'}")
    (dest / "SUMMARY.md").write_text("\n".join(lines) + "\n", encoding="utf-8")
    return verdict


def scan_once(
    watch_dir: Path,
    outbox_dir: Path,
    state_file: Path,
    root_dir: Path,
    settle_seconds: float = 1.0,
    godot_bin: str | None = None,
) -> list[dict[str, Any]]:
    state: dict[str, Any] = {}
    if state_file.exists():
        state = json.loads(state_file.read_text(encoding="utf-8"))

    results: list[dict[str, Any]] = []
    for batch_dir in sorted(watch_dir.iterdir()):
        if not batch_dir.is_dir() or batch_dir.name.startswith("."):
            continue
        if batch_dir.name in state:
            continue
        if not is_batch_stable(batch_dir, settle_seconds=settle_seconds):
            continue
        verdict = process_batch(batch_dir, outbox_dir, root_dir, godot_bin=godot_bin)
        state[batch_dir.name] = {"verdict": verdict["verdict"], "checked_at": verdict["checked_at"]}
        results.append(verdict)

    state_file.parent.mkdir(parents=True, exist_ok=True)
    state_file.write_text(json.dumps(state, indent=2) + "\n", encoding="utf-8")
    return results


def self_test(root_dir: Path) -> int:
    with tempfile.TemporaryDirectory(prefix="wishsmith_drive_test_") as tmp:
        base = Path(tmp)
        watch = base / "drive_drop"
        outbox = base / "outbox"
        state_file = base / "state.json"
        batch = watch / "batch_001"
        batch.mkdir(parents=True)
        outbox.mkdir()
        src_recipe = root_dir / "recipes" / "templates" / "homeschool-portals" / "voxel_fractions_quarry.recipe.json"
        (batch / "voxel.recipe.json").write_text(src_recipe.read_text(encoding="utf-8"), encoding="utf-8")
        res = scan_once(watch, outbox, state_file, root_dir, settle_seconds=0.05)
        assert len(res) == 1 and res[0]["verdict"] == "PASS", f"unexpected verdict: {res}"
        assert (outbox / "batch_001" / "verdict.json").exists()
        assert (outbox / "batch_001" / "SUMMARY.md").exists()
        # Second pass should be idempotent (0 new results)
        res2 = scan_once(watch, outbox, state_file, root_dir, settle_seconds=0.05)
        assert len(res2) == 0, f"expected idempotent skip, got {res2}"
        print("DRIVE_WATCHER_SELFTEST ok batch=batch_001 verdict=PASS idempotent=true")
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description="Wishsmith AI Google Drive QA Batch Watcher")
    parser.add_argument("--watch-dir", type=Path, default=Path("handoff/inbox"))
    parser.add_argument("--outbox", type=Path, default=Path("handoff/outbox"))
    parser.add_argument("--state-file", type=Path, default=Path(".wishsmith-cache/drive_watcher_state.json"))
    parser.add_argument("--godot", type=str, default=None)
    parser.add_argument("--poll-seconds", type=int, default=10)
    parser.add_argument("--once", action="store_true")
    parser.add_argument("--self-test", action="store_true")
    args = parser.parse_args()

    root_dir = Path(__file__).resolve().parent.parent.parent
    if args.self_test:
        return self_test(root_dir)

    args.watch_dir.mkdir(parents=True, exist_ok=True)
    args.outbox.mkdir(parents=True, exist_ok=True)
    while True:
        res = scan_once(args.watch_dir, args.outbox, args.state_file, root_dir, godot_bin=args.godot)
        if res:
            print(json.dumps(res, indent=2))
        if args.once:
            break
        time.sleep(args.poll_seconds)
    return 0


if __name__ == "__main__":
    sys.exit(main())

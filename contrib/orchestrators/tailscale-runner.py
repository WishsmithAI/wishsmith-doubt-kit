#!/usr/bin/env python3
# SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
# SPDX-License-Identifier: MIT OR Apache-2.0
"""
Wishsmith AI — 24/7 Tailscale SSH Distributed Runner (Python 3.10+ stdlib only).
Zero cloud hosting, zero API fees, zero external pip packages.
Distributes build-and-verify.sh jobs across 2+ headless Tailscale worker laptops
with atomic claim locks, health probing, failover, and outbox artifact collection.
"""
from __future__ import annotations

import argparse
import json
import os
import shutil
import subprocess
import sys
import tempfile
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Any


@dataclass
class Worker:
    id: str
    ssh_host: str
    ssh_user: str
    repo_dir: str
    godot_bin: str
    enabled: bool = True


def load_workers(config_path: Path) -> list[Worker]:
    data = json.loads(config_path.read_text(encoding="utf-8"))
    workers: list[Worker] = []
    for row in data.get("workers", []):
        if row.get("enabled", True):
            workers.append(
                Worker(
                    id=row["id"],
                    ssh_host=row["ssh_host"],
                    ssh_user=row["ssh_user"],
                    repo_dir=row["repo_dir"],
                    godot_bin=row["godot_bin"],
                    enabled=True,
                )
            )
    return workers


def probe_worker_ssh(worker: Worker, timeout_s: int = 8) -> bool:
    cmd = [
        "ssh",
        "-o",
        "BatchMode=yes",
        "-o",
        f"ConnectTimeout={timeout_s}",
        f"{worker.ssh_user}@{worker.ssh_host}",
        f"test -x {worker.godot_bin} && echo WISHSMITH_OK",
    ]
    res = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout_s + 2)
    return res.returncode == 0 and "WISHSMITH_OK" in res.stdout


def claim_job(inbox_dir: Path, worker_id: str) -> Path | None:
    for job_file in sorted(inbox_dir.glob("*.json")):
        lock_path = job_file.with_suffix(".lock")
        try:
            fd = os.open(str(lock_path), os.O_CREAT | os.O_EXCL | os.O_WRONLY)
            os.write(fd, f"{worker_id}\n{time.time()}\n".encode("utf-8"))
            os.close(fd)
            return job_file
        except FileExistsError:
            continue
    return None


def release_lock(job_file: Path) -> None:
    lock_path = job_file.with_suffix(".lock")
    if lock_path.exists():
        lock_path.unlink()


def dispatch_job_ssh(worker: Worker, job_file: Path, outbox_dir: Path, tier: str = "full") -> dict[str, Any]:
    job = json.loads(job_file.read_text(encoding="utf-8"))
    job_id = job.get("job_id", job_file.stem)
    recipe_rel = job.get("recipe", "")
    remote_out = f"/tmp/wishsmith_builds/{job_id}"
    remote_cmd = (
        f"cd {worker.repo_dir} && bash ./pipeline/build-and-verify.sh "
        f"--recipe {recipe_rel} --out {remote_out} --tier {tier} --godot {worker.godot_bin}"
    )
    res = subprocess.run(
        ["ssh", "-o", "BatchMode=yes", f"{worker.ssh_user}@{worker.ssh_host}", remote_cmd],
        capture_output=True,
        text=True,
        timeout=600,
    )
    job_out = outbox_dir / job_id
    job_out.mkdir(parents=True, exist_ok=True)
    if res.returncode == 0:
        subprocess.run(
            [
                "scp",
                "-o",
                "BatchMode=yes",
                f"{worker.ssh_user}@{worker.ssh_host}:{remote_out}/gatekeeper-report.json",
                str(job_out / "gatekeeper-report.json"),
            ],
            capture_output=True,
            text=True,
            timeout=60,
        )
    result = {
        "job_id": job_id,
        "worker_id": worker.id,
        "ok": res.returncode == 0,
        "returncode": res.returncode,
        "stdout_tail": res.stdout.splitlines()[-10:],
        "stderr_tail": res.stderr.splitlines()[-10:],
    }
    (job_out / "runner-result.json").write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")
    return result


def run_once(
    workers: list[Worker],
    inbox_dir: Path,
    outbox_dir: Path,
    probe_fn=probe_worker_ssh,
    dispatch_fn=dispatch_job_ssh,
) -> list[dict[str, Any]]:
    healthy = [w for w in workers if probe_fn(w)]
    if not healthy:
        return []
    outcomes: list[dict[str, Any]] = []
    idx = 0
    while True:
        worker = healthy[idx % len(healthy)]
        job_file = claim_job(inbox_dir, worker.id)
        if job_file is None:
            break
        try:
            res = dispatch_fn(worker, job_file, outbox_dir)
            if not res.get("ok") and len(healthy) > 1:
                # Failover to next healthy worker once
                fallback = healthy[(idx + 1) % len(healthy)]
                res = dispatch_fn(fallback, job_file, outbox_dir)
            outcomes.append(res)
            if res.get("ok"):
                done_dir = outbox_dir / "_processed_jobs"
                done_dir.mkdir(parents=True, exist_ok=True)
                shutil.move(str(job_file), str(done_dir / job_file.name))
        finally:
            release_lock(job_file)
        idx += 1
    return outcomes


def self_test() -> int:
    with tempfile.TemporaryDirectory(prefix="wishsmith_ts_test_") as tmp:
        root = Path(tmp)
        inbox = root / "inbox"
        outbox = root / "outbox"
        inbox.mkdir()
        outbox.mkdir()
        (inbox / "job_001.json").write_text(
            json.dumps({"job_id": "job_001", "recipe": "recipes/templates/homeschool-portals/voxel_fractions_quarry.recipe.json"}),
            encoding="utf-8",
        )
        w1 = Worker("w1", "w1.ts.net", "runner", "~/repo", "/usr/bin/godot")
        w2 = Worker("w2", "w2.ts.net", "runner", "~/repo", "/usr/bin/godot")
        attempts: list[str] = []

        def fake_probe(w: Worker) -> bool:
            return w.id in ("w1", "w2")

        def fake_dispatch(w: Worker, job_file: Path, out: Path) -> dict[str, Any]:
            attempts.append(w.id)
            if w.id == "w1":
                return {"job_id": "job_001", "worker_id": "w1", "ok": False, "returncode": 255}
            (out / "job_001").mkdir(parents=True, exist_ok=True)
            (out / "job_001" / "runner-result.json").write_text('{"ok": true}\n', encoding="utf-8")
            return {"job_id": "job_001", "worker_id": "w2", "ok": True, "returncode": 0}

        outcomes = run_once([w1, w2], inbox, outbox, probe_fn=fake_probe, dispatch_fn=fake_dispatch)
        assert len(outcomes) == 1, f"expected 1 outcome, got {outcomes}"
        assert outcomes[0]["ok"] is True and outcomes[0]["worker_id"] == "w2", f"failover failed: {outcomes}"
        assert attempts == ["w1", "w2"], f"unexpected attempts: {attempts}"
        assert not (inbox / "job_001.json").exists(), "job should have been moved after pass"
        print("TAILSCALE_RUNNER_SELFTEST ok workers=2 failover=w1->w2")
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description="Wishsmith AI Tailscale SSH Distributed Runner")
    parser.add_argument("--config", type=Path, default=Path("pipeline/workers.example.json"))
    parser.add_argument("--inbox", type=Path, default=Path("handoff/inbox"))
    parser.add_argument("--outbox", type=Path, default=Path("handoff/outbox"))
    parser.add_argument("--poll-seconds", type=int, default=15)
    parser.add_argument("--once", action="store_true")
    parser.add_argument("--self-test", action="store_true")
    args = parser.parse_args()

    if args.self_test:
        return self_test()

    workers = load_workers(args.config)
    args.inbox.mkdir(parents=True, exist_ok=True)
    args.outbox.mkdir(parents=True, exist_ok=True)
    while True:
        results = run_once(workers, args.inbox, args.outbox)
        if results:
            print(json.dumps(results, indent=2))
        if args.once:
            break
        time.sleep(args.poll_seconds)
    return 0


if __name__ == "__main__":
    sys.exit(main())

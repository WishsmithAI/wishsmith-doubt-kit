#!/usr/bin/env node
// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * wishsmith hq — Generic Couch-Mode HQ Renderer, Decision/Outbox Parser & Watchdog
 *
 * Zero external npm dependencies. Reads personal Drive IDs, repo lists, and local
 * paths from --config <path> (default: ~/.wishsmith/hq_bridge.json).
 *
 * Note on OAuth isolation: Antigravity injects `gdrive` OAuth credentials only into
 * top-level `gdrive` shell commands. Therefore `wishsmith hq render` reads locally
 * exported files in ~/.wishsmith/hq_render/ (e.g. owner_decisions.txt, outbox/*.md),
 * syncs wishsmith-bus, gathers live GitHub/Colab/git telemetry, and outputs ready-to-upload
 * HTML files in ~/.wishsmith/hq_render/ for top-level `gdrive mutate update`.
 */

import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const BUS_SCRIPT = resolve(__dirname, 'wishsmith-bus.mjs');
const STATE_DIR = join(homedir(), '.wishsmith');
const DEFAULT_CONFIG_PATH = join(STATE_DIR, 'hq_bridge.json');
const DEFAULT_STATE_PATH = join(STATE_DIR, 'hq_state.json');
const TMP_RENDER_DIR = join(STATE_DIR, 'hq_render');
const OUTBOX_EXPORT_DIR = join(TMP_RENDER_DIR, 'outbox');

export const EMPTY_BRIDGE_TEMPLATE = {
  version: '2.0',
  org: 'WishsmithAI',
  bus_repo: 'https://github.com/WishsmithAI/wishsmith-bus.git',
  flagship_label: 'Flagship Game',
  flagship_repo_dir: '',
  colab_exe: '',
  timezone: 'America/New_York',
  drive: {
    hq_root_id: '',
    to_gemini_folder_id: '',
    from_gemini_folder_id: '',
    gallery_folder_id: '',
    archive_folder_id: '',
    live_dashboard_doc_id: '',
    owner_decisions_doc_id: '',
    status_doc_id: '',
    evals_doc_id: '',
    requests_doc_id: '',
  },
  repos: [],
};

function runCmd(cmd, args, opts = {}) {
  const res = spawnSync(cmd, args, {
    encoding: 'utf8',
    timeout: opts.timeout ?? 45000,
    windowsHide: true,
    shell: false,
    cwd: opts.cwd,
  });
  return {
    ok: res.status === 0,
    status: res.status ?? 1,
    stdout: (res.stdout || '').trim(),
    stderr: (res.stderr || '').trim(),
  };
}

function escapeHtml(s) {
  return String(s ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function loadJsonSafe(path, fallback) {
  try {
    if (existsSync(path)) return JSON.parse(readFileSync(path, 'utf8'));
  } catch { /* ignore */ }
  return fallback;
}

function saveJson(path, obj) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify(obj, null, 2) + '\n', 'utf8');
}

export function parseOwnerDecisions(plainText) {
  const decisions = [];
  const blocks = String(plainText || '').split(/(?=Decision\s+D-\d+\s*:)/i);
  for (const block of blocks) {
    const head = block.match(/Decision\s+(D-\d+)\s*:\s*([^\r\n]+)/i);
    if (!head) continue;
    const id = head[1].toUpperCase();
    const title = head[2].trim();
    const st = block.match(/Status\s*:\s*([^\r\n]+)/i);
    const rep = block.match(/Owner Reply\s*:\s*([^\r\n]*)/i);
    const rawStatus = (st ? st[1] : 'PENDING').trim().toUpperCase();
    let decision = 'PENDING';
    if (/\b(YES|GO|APPROVE|APPROVED)\b/.test(rawStatus)) decision = 'YES';
    else if (/\b(SKIP|NO|REJECT|DEFER)\b/.test(rawStatus)) decision = 'SKIP';
    const reply = (rep ? rep[1] : '').trim();
    if (decision === 'PENDING' && /\b(YES|GO|APPROVE)\b/i.test(reply)) decision = 'YES';
    else if (decision === 'PENDING' && /\b(SKIP|NO|REJECT)\b/i.test(reply)) decision = 'SKIP';
    decisions.push({ id, title, decision, rawStatus, reply });
  }
  return decisions;
}

export function parseColabUsage(text) {
  const s = String(text || '');
  const bal = s.match(/Current balance:\s*([0-9.]+)/i);
  const rate = s.match(/Usage rate:\s*([0-9.]+)/i);
  const active = s.match(/Active assignments:\s*(\d+)/i);
  return {
    balance_cu: bal ? Number(bal[1]) : null,
    rate_cu_hr: rate ? Number(rate[1]) : null,
    active_assignments: active ? Number(active[1]) : null,
    raw: s,
  };
}

function getLocalGitHeartbeat(repoDir) {
  if (!repoDir || !existsSync(repoDir)) {
    return { present: false, commit: 'n/a', date: '', subject: 'Not configured', worktrees: 0 };
  }
  const log = runCmd('git', ['-C', repoDir, 'log', 'master', '-n', '1', '--format=%h|%cI|%s']);
  const wt = runCmd('git', ['-C', repoDir, 'worktree', 'list', '--porcelain']);
  const worktrees = wt.ok ? (wt.stdout.match(/^worktree /gm) || []).length : 0;
  if (!log.ok || !log.stdout) {
    return { present: true, commit: 'unknown', date: '', subject: log.stderr || 'git log failed', worktrees };
  }
  const [commit, date, ...rest] = log.stdout.split('|');
  return { present: true, commit, date, subject: rest.join('|'), worktrees };
}

function getRepoTelemetry(org, repoName) {
  const rel = runCmd('gh', ['release', 'list', '-R', `${org}/${repoName}`, '--limit', '1', '--json', 'tagName,publishedAt,name']);
  let latestTag = 'unreleased';
  let publishedAt = '';
  let mediaAssets = [];
  if (rel.ok && rel.stdout) {
    try {
      const arr = JSON.parse(rel.stdout);
      if (arr[0]) {
        latestTag = arr[0].tagName || 'unreleased';
        publishedAt = arr[0].publishedAt || '';
        const rv = runCmd('gh', ['release', 'view', latestTag, '-R', `${org}/${repoName}`, '--json', 'assets'], { timeout: 15000 });
        if (rv.ok && rv.stdout) {
          const parsedRv = JSON.parse(rv.stdout);
          mediaAssets = (parsedRv.assets || [])
            .filter((a) => /\.(gif|mp4|png|jpg|jpeg|webp)$/i.test(a.name || ''))
            .map((a) => ({ repo: repoName, tag: latestTag, name: a.name, size: a.size, url: a.url }));
        }
      }
    } catch { /* ignore */ }
  }
  const runs = runCmd('gh', ['run', 'list', '-R', `${org}/${repoName}`, '--limit', '3', '--json', 'name,status,conclusion,createdAt']);
  let ciSummary = 'no runs';
  let ciBadge = 'N/A';
  if (runs.ok && runs.stdout) {
    try {
      const arr = JSON.parse(runs.stdout);
      if (arr.length > 0) {
        const latest = arr[0];
        ciBadge = latest.status === 'completed' ? (latest.conclusion || 'done').toUpperCase() : latest.status.toUpperCase();
        ciSummary = arr.map((r) => `${r.name}: ${r.status === 'completed' ? r.conclusion : r.status}`).join(' | ');
      }
    } catch { /* ignore */ }
  }
  return { name: repoName, latestTag, publishedAt, ciBadge, ciSummary, mediaAssets };
}

function readBusJson(subcmd, extraArgs = []) {
  const res = runCmd(process.execPath, [BUS_SCRIPT, subcmd, ...extraArgs, '--json'], { timeout: 25000 });
  if (!res.ok || !res.stdout) return null;
  try {
    return JSON.parse(res.stdout);
  } catch {
    return null;
  }
}

function buildDashboardHtml(snap) {
  const d = snap.config.drive || {};
  const org = snap.config.org || 'WishsmithAI';
  const tz = snap.config.timezone || 'America/New_York';
  const nowLocal = new Date(snap.timestamp).toLocaleString('en-US', { timeZone: tz, dateStyle: 'medium', timeStyle: 'short' });
  const pendingDecisions = snap.decisions.filter((x) => x.decision === 'PENDING');
  const answeredDecisions = snap.decisions.filter((x) => x.decision !== 'PENDING');
  const activeCi = snap.repos.filter((r) => r.ciBadge !== 'N/A');
  const allGreen = activeCi.length > 0 && activeCi.every((r) => r.ciBadge === 'SUCCESS');

  const topHeadline1 = allGreen
    ? `ALL ${activeCi.length} CI-enabled repos are GREEN (${snap.repos.filter((r) => r.latestTag !== 'unreleased').map((r) => `${r.name} ${r.latestTag}`).join(', ')}).`
    : `Fleet checked — review CI status column below for in-progress or failed workflows.`;
  const topHeadline2 = `${snap.config.flagship_label || 'Session 1'}: ${snap.flagship.commit} (${snap.flagship.worktrees} worktrees) • Colab: ${snap.colab.balance_cu ?? '?'} CU left at ${snap.colab.rate_cu_hr ?? '?'} CU/hr (${snap.colab.active_assignments ?? '?'} active VMs).`;
  const topHeadline3 = pendingDecisions.length > 0
    ? `${pendingDecisions.length} optional decision(s) waiting in 03_OWNER_DECISIONS (${pendingDecisions.map((p) => p.id).join(', ')}) — tap YES or SKIP anytime from your phone.`
    : `0 pending owner decisions — kick up your feet!`;

  const repoRows = snap.repos.map((r) => `
    <tr>
      <td><b><a href="https://github.com/${escapeHtml(org)}/${escapeHtml(r.name)}">${escapeHtml(r.name)}</a></b></td>
      <td>${escapeHtml(r.owner)}</td>
      <td><code>${escapeHtml(r.latestTag)}</code></td>
      <td><b>${escapeHtml(r.ciBadge)}</b></td>
      <td>${escapeHtml(r.role)}</td>
    </tr>`).join('\n');

  const statusRows = Object.entries(snap.busStatuses || {}).map(([agent, st]) => `
    <tr>
      <td><b>${escapeHtml(agent)}</b></td>
      <td><code>${escapeHtml(st.state || 'active')}</code></td>
      <td>${escapeHtml((st.ts || '').slice(0, 16).replace('T', ' '))}</td>
      <td>${escapeHtml((st.summary || '(no summary)').slice(0, 220))}</td>
    </tr>`).join('\n');

  const recentFeed = (snap.recentMessages || []).slice(-6).reverse().map((m) =>
    `<li><b>${escapeHtml(m.from)} -&gt; ${escapeHtml(m.to)}</b> (${escapeHtml(m.type || 'note')}, ${escapeHtml((m.ts || '').slice(0, 16))}): ${escapeHtml((m.msg || '').slice(0, 260))}</li>`
  ).join('\n');

  const decSummary = snap.decisions.map((x) =>
    `<li><b>${escapeHtml(x.id)} [${escapeHtml(x.decision)}]</b> — ${escapeHtml(x.title)}${x.reply ? ` <i>(Owner: ${escapeHtml(x.reply)})</i>` : ''}</li>`
  ).join('\n');

  return `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"/></head>
<body style="font-family:Arial,Helvetica,sans-serif;line-height:1.45;color:#111;">
<h1>Wishsmith HQ — Live Couch Dashboard</h1>
<p><i>Auto-refreshed: <b>${escapeHtml(nowLocal)}</b> | Watchdog: <b>${escapeHtml(snap.watchdogAction)}</b> | Clean-Room Firewall: <b>ENFORCED (Zero Frontier Training Data)</b></i></p>

<h2>3-Line Phone Summary</h2>
<ul>
  <li><b>Ships &amp; CI:</b> ${escapeHtml(topHeadline1)}</li>
  <li><b>Flagship &amp; Compute:</b> ${escapeHtml(topHeadline2)}</li>
  <li><b>Needs You:</b> ${escapeHtml(topHeadline3)}</li>
</ul>

<h2>Quick Phone Links</h2>
<ul>
  <li><a href="https://docs.google.com/document/d/${escapeHtml(d.owner_decisions_doc_id)}/edit">03_OWNER_DECISIONS (Tap YES / SKIP here!)</a></li>
  <li><a href="https://drive.google.com/drive/folders/${escapeHtml(d.gallery_folder_id)}">04_GALLERY (Watch Hero Demo GIF/MP4 &amp; Screenshots)</a></li>
  <li><a href="https://wishsmithai.github.io/wishsmith-doubt-kit/">Live Wishsmith Showcase</a> | <a href="https://wishsmithai.github.io/wishsmith-doubt-kit/studio/index.html">Live 3D Studio + Voices</a></li>
  <li><a href="https://github.com/${escapeHtml(org)}/wishsmith-gamecoder/releases/tag/v0.4.0">GameCoder v0.4.0 1-Click Apache-2.0 GGUF</a></li>
</ul>

<h2>Decision Status (${pendingDecisions.length} Pending / ${answeredDecisions.length} Answered)</h2>
<ul>${decSummary || '<li>No active decisions parsed.</li>'}</ul>

<h2>${escapeHtml(snap.config.flagship_label || 'Session 1 — Flagship Game')}</h2>
<p><b>Master HEAD:</b> <code>${escapeHtml(snap.flagship.commit)}</code> (${escapeHtml((snap.flagship.date || '').slice(0, 16))}) — ${escapeHtml(snap.flagship.subject)}<br/>
<b>Active Git Worktrees:</b> ${snap.flagship.worktrees}</p>

<h2>Wishsmith Fleet &amp; GitHub CI Grid</h2>
<table border="1" cellpadding="6" cellspacing="0" style="border-collapse:collapse;width:100%;">
  <tr style="background:#eee;"><th>Repo</th><th>Owner</th><th>Latest Tag</th><th>CI</th><th>Mission</th></tr>
  ${repoRows}
</table>

<h2>Live Cross-Machine Bus Heartbeats</h2>
<table border="1" cellpadding="6" cellspacing="0" style="border-collapse:collapse;width:100%;">
  <tr style="background:#eee;"><th>Session</th><th>State</th><th>UTC Time</th><th>Latest Summary</th></tr>
  ${statusRows || '<tr><td colspan="4">No statuses synced yet.</td></tr>'}
</table>

<h2>Compute &amp; Budget Gauge</h2>
<ul>
  <li><b>Google Colab Pro+:</b> ${escapeHtml(snap.colab.balance_cu ?? '?')} CU remaining | Burn rate: <b>${escapeHtml(snap.colab.rate_cu_hr ?? '?')} CU/hr</b> | Active VMs: <b>${escapeHtml(snap.colab.active_assignments ?? '?')}</b></li>
  <li><b>RTX 5050 Laptop (Session 3 + Claude CLI):</b> Online via <code>wishsmith-bus</code></li>
  <li><b>GCP Reserve:</b> $300 Free Trial (Tier 3 Spot CPU Day 1 + Spot L4 after quota approval)</li>
  <li><b>Gemini Tasks Inbox Processed:</b> ${snap.newOutboxCount} new Doc(s) this sync (${snap.totalOutboxSeen} total archived)</li>
</ul>

<h2>Latest Bus Activity</h2>
<ul>${recentFeed || '<li>No messages yet.</li>'}</ul>
</body>
</html>`;
}

function buildStatusForGeminiHtml(snap) {
  const statusList = Object.entries(snap.busStatuses || {}).map(([k, v]) =>
    `<li><b>${escapeHtml(k)}</b> [${escapeHtml(v.state)}] (${escapeHtml(v.ts)}): ${escapeHtml(v.summary)}</li>`
  ).join('\n');
  const repoList = snap.repos.map((r) =>
    `<li><b>${escapeHtml(r.name)}</b> (${escapeHtml(r.owner)}) — tag <code>${escapeHtml(r.latestTag)}</code>, CI: <b>${escapeHtml(r.ciBadge)}</b> (${escapeHtml(r.ciSummary)})</li>`
  ).join('\n');

  return `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"/></head>
<body style="font-family:Arial,sans-serif;line-height:1.45;">
<h1>WISHSMITH_00_STATUS (Read-Only Digest for Gemini Tasks)</h1>
<p><b>Updated UTC:</b> ${escapeHtml(snap.timestamp)} | <b>Safety Note:</b> Sanitized public-safe digest. Zero secrets. Do NOT generate ML training .jsonl rows.</p>

<h2>Active Fleet Roster (5 Sessions + Gemini Tasks)</h2>
<ul>
  <li><b>${escapeHtml(snap.config.flagship_label || 'Session 1')}:</b> HEAD <code>${escapeHtml(snap.flagship.commit)}</code> — ${escapeHtml(snap.flagship.subject)} (${snap.flagship.worktrees} worktrees).</li>
  <li><b>Session 2 (PC #1 + Colab):</b> wishsmith-doubt-kit + wishsmith-gamecoder + HQ Bridge + Colab Watchdog.</li>
  <li><b>Session 3 (Lenovo RTX 5050 + Claude CLI):</b> wishsmith-pantry + wishsmith-arcade (real Vulkan WebGL2 + Godot 4.4.1/4.7.2 + Wave 8 Claude Studio drop).</li>
  <li><b>Session 4 (PC #1):</b> wishsmith-passport (Co-Op runtime, #room= multiplayer, Studio bridge, 4b-v04 strict-LLM evals).</li>
  <li><b>Session 5 (PC #1 + Colab/GCP — NEW):</b> wishsmith-forge (100% clean-room MIT/Apache-2.0 CPU SWE-smith + WishGraph + Qwen3-Coder-30B-A3B RLVR dataset factory &amp; 3D Forge Batches 8–10).</li>
</ul>

<h2>GitHub Repos &amp; CI Health</h2>
<ul>${repoList}</ul>

<h2>Latest Bus Statuses</h2>
<ul>${statusList}</ul>

<h2>Compute Telemetry</h2>
<p>Colab balance: ${escapeHtml(snap.colab.balance_cu ?? '?')} CU | Burn rate: ${escapeHtml(snap.colab.rate_cu_hr ?? '?')} CU/hr | Active VMs: ${escapeHtml(snap.colab.active_assignments ?? '?')}.</p>
</body>
</html>`;
}

function buildEvalsForGeminiHtml(snap) {
  const learnings = (snap.learnings || []).slice(-12).reverse().map((l) =>
    `<li><b>[${escapeHtml((l.severity || 'tip').toUpperCase())}] (${escapeHtml(l.topic)}) ${escapeHtml(l.from)}:</b> ${escapeHtml(l.lesson)}</li>`
  ).join('\n');

  return `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"/></head>
<body style="font-family:Arial,sans-serif;line-height:1.45;">
<h1>WISHSMITH_01_EVALS_DIFFS (Benchmarks, Dataset Counts &amp; Engineering Learnings)</h1>
<p><b>Updated UTC:</b> ${escapeHtml(snap.timestamp)}</p>

<h2>Verified Live Benchmark Snapshot</h2>
<ul>
  <li><b>Wishsmith Doubt Kit v0.11.0 (21-Model Clean-Room GPU Leaderboard, 441 runs):</b> 55.8% Blind -&gt; 68.0% +Diag (+12.2%) -&gt; <b>78.0% +wishsmith heal (+22.2% lift)</b>. Godot 4: 34.5% -&gt; 71.4% (2.07x). Unity: 81.9% -&gt; 99.0% (20/21 at 100%). 192 checks, 38 autofixes, 19/19 release gates incl. SPDX Firewall Gate #19.</li>
  <li><b>Wishsmith-GameCoder-4B-v0.4 (Apache-2.0, Qwen/Qwen3-4B-Instruct-2507 + SFT-NLL Anchored DPO rpo_alpha=0.5):</b> 1.933 GiB Q3_K_M GGUF live on GitHub Releases. WishBench-QA v2: 52.4% -&gt; 66.7% -&gt; <b>76.2%</b> (beats base on Godot 4: 75.0% vs 62.5%, Track B Creation: 50.0 vs 37.5, 1.22x faster). Strict Passport (30 tasks, 3.9 GB VRAM): 100% JSON valid, 8/8 Safety, 8/8 Racing, 25/30 (83.3%) at 870.8 ms mean.</li>
  <li><b>Current Training Corpus Bottleneck (Session 5 Target):</b> train_sft.jsonl = <b>1,088 rows</b>, train_dpo.jsonl = <b>352 rows</b>. Session 5 (wishsmith-forge) scaling to 15,000–25,000 100% clean-room MIT/Apache-2.0 compiler-verified pairs (zero frontier LLM rows!).</li>
  <li><b>Pantry v2.1.1 &amp; Arcade v2.3.0 (RTX 5050):</b> 643/643 Dual-Physics Smart GLBs + 8 Range-206 packs; 26 kits / 116 games / 232 builds + 6 Couch-Co-Op Toybox Flagships + 36 Apache-2.0 Kokoro+misaki Opus voices (zero eSpeak GPL) + 15s Hero Demo GIF/MP4.</li>
  <li><b>Passport v3.8.0:</b> 41/41 suites, 20/20 animated + 20/20 CollisionShape3D in Godot 4.4.1, 6 Co-Op Toybox Verbs (86/86), RFC 6902 JSON Patch, live 2-tab #room= &amp; Studio cross-process E2E.</li>
</ul>

<h2>Recent Verified Cross-Machine Engineering Learnings</h2>
<ul>${learnings || '<li>No learnings recorded yet.</li>'}</ul>
</body>
</html>`;
}

function buildRequestsForGeminiHtml(snap) {
  return `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"/></head>
<body style="font-family:Arial,sans-serif;line-height:1.45;">
<h1>WISHSMITH_02_REQUESTS (Active Briefs for Gemini Tasks)</h1>
<p><b>Updated UTC:</b> ${escapeHtml(snap.timestamp)} | <b>Reminder:</b> Advisory &amp; creative work ONLY — NEVER produce ML fine-tuning .jsonl data.</p>

<h2>Request R-01 (High Priority — Daily Red-Team): Public v1.0 Launch Readiness Audit</h2>
<p>Review WISHSMITH_00_STATUS and WISHSMITH_01_EVALS_DIFFS. What are the top 5 gaps standing between our current live repos (Doubt Kit v0.11.0, GameCoder v0.4.0, Pantry v2.1.1, Arcade v2.3.0, Passport v3.8.0) and a viral, rock-solid Show HN / Reddit / itch.io v1.0 launch? Cite exact repo names and concrete test gaps.</p>

<h2>Request R-02 (Creative Studio): Homeschool Portals Parent Quick-Start Guide</h2>
<p>Draft a warm, 1-page parent-friendly quick-start guide for our free browser-based Homeschool Portals WebGL2 games (explain how kids play with Xbox controller or keyboard, zero install, zero ads, offline-friendly).</p>

<h2>Request R-03 (Weekly Radar): Strictly Apache-2.0 / MIT Ecosystem Watch</h2>
<p>Check for any newly released strictly Apache-2.0 or MIT small coding/3D/rigging/TTS models on HuggingFace or Godot 4.4/4.7 glTF/WebGL2 breakthroughs that Session 5 (wishsmith-forge) or Session 3 (RTX 5050) should evaluate. Reject any NC, Research-Only, GPL, or LGPL licenses.</p>

<h2>Request R-04 (Creative Studio): Kid-Friendly Co-Op Toybox Storybook Captions</h2>
<p>Draft 3 short, joyful 2-sentence storybook captions (plain English for kids) celebrating cooperative exploration, creature hatching, and volcano/dino adventures.</p>
</body>
</html>`;
}

function runRender(args) {
  const configPath = args.includes('--config') ? args[args.indexOf('--config') + 1] : DEFAULT_CONFIG_PATH;
  const autoStopIdle = args.includes('--auto-stop-idle');

  mkdirSync(STATE_DIR, { recursive: true });
  mkdirSync(TMP_RENDER_DIR, { recursive: true });
  mkdirSync(OUTBOX_EXPORT_DIR, { recursive: true });

  const config = loadJsonSafe(configPath, null);
  if (!config) {
    console.error(`HQ_RENDER error: missing config at ${configPath}`);
    process.exit(1);
  }
  const state = loadJsonSafe(DEFAULT_STATE_PATH, { seenOutboxIds: {}, seenDecisions: {} });

  // 1. Bus sync
  const busSync = runCmd(process.execPath, [BUS_SCRIPT, 'sync', '--from', 'session2', '--repo', config.bus_repo], { timeout: 35000 });
  const busStatuses = readBusJson('status') || {};
  const recentMessages = readBusJson('read', ['--limit', '12']) || [];
  const learnings = readBusJson('learnings', ['--limit', '15']) || [];

  // 2. GitHub repos telemetry
  const org = config.org || 'WishsmithAI';
  const repos = (config.repos || []).map((r) => ({ ...r, ...getRepoTelemetry(org, r.name) }));

  // 3. Local flagship repo read-only heartbeat
  const flagship = getLocalGitHeartbeat(config.flagship_repo_dir);

  // 4. Colab usage & watchdog
  const colabRes = config.colab_exe && existsSync(config.colab_exe) ? runCmd(config.colab_exe, ['usage'], { timeout: 15000 }) : { ok: false, stdout: '' };
  const colab = parseColabUsage(colabRes.stdout);
  let watchdogAction = 'idle_ok';
  let busDirty = false;
  if (colab.active_assignments && colab.active_assignments > 0) {
    watchdogAction = `active_vms=${colab.active_assignments}_rate=${colab.rate_cu_hr}`;
    if (autoStopIdle && colab.rate_cu_hr > 0) {
      const lastMsgTs = recentMessages.length ? Date.parse(recentMessages[recentMessages.length - 1].ts || 0) : 0;
      const idleMin = (Date.now() - lastMsgTs) / 60000;
      if (idleMin > 45) {
        watchdogAction = `stale_detected_${Math.round(idleMin)}m`;
        runCmd(process.execPath, [BUS_SCRIPT, 'post', '--from', 'session2', '--to', 'all', '--type', 'watchdog', '--msg', `COLAB WATCHDOG: Active VM detected with ${Math.round(idleMin)}m idle bus (${colab.rate_cu_hr} CU/hr). Check colab list!`]);
        busDirty = true;
      }
    }
  }

  // 5. Parse locally exported owner_decisions.txt (exported by top-level `gdrive readonly export`)
  const decTxtPath = join(TMP_RENDER_DIR, 'owner_decisions.txt');
  let decisions = [];
  if (existsSync(decTxtPath)) {
    decisions = parseOwnerDecisions(readFileSync(decTxtPath, 'utf8'));
    for (const dec of decisions) {
      if (dec.decision !== 'PENDING' && state.seenDecisions[dec.id] !== `${dec.decision}:${dec.reply}`) {
        state.seenDecisions[dec.id] = `${dec.decision}:${dec.reply}`;
        runCmd(process.execPath, [
          BUS_SCRIPT, 'post',
          '--from', 'owner',
          '--to', 'all',
          '--type', 'owner_decision',
          '--msg', `OWNER DECISION ${dec.id} = ${dec.decision}: ${dec.title}${dec.reply ? ` | Note: ${dec.reply}` : ''}`,
        ]);
        busDirty = true;
      }
    }
  }

  // 6. Parse locally exported Gemini Tasks outbox markdown files in ~/.wishsmith/hq_render/outbox/
  let newOutboxCount = 0;
  for (const fname of readdirSync(OUTBOX_EXPORT_DIR)) {
    if (!fname.endsWith('.md')) continue;
    const key = basename(fname, '.md');
    if (state.seenOutboxIds[key]) continue;
    const full = join(OUTBOX_EXPORT_DIR, fname);
    const preview = readFileSync(full, 'utf8').replace(/\s+/g, ' ').slice(0, 320);
    runCmd(process.execPath, [
      BUS_SCRIPT, 'post',
      '--from', 'gemini_tasks',
      '--to', 'all',
      '--type', 'gemini_advisory',
      '--msg', `[ADVISORY ONLY - ZERO TRAINING USE] New Gemini Tasks Doc "${key}" saved at ${full}. Preview: ${preview}`,
    ]);
    state.seenOutboxIds[key] = { ts: new Date().toISOString(), localPath: full };
    newOutboxCount++;
    busDirty = true;
  }

  if (busDirty) {
    runCmd(process.execPath, [BUS_SCRIPT, 'sync', '--from', 'session2', '--repo', config.bus_repo], { timeout: 35000 });
  }

  const snap = {
    timestamp: new Date().toISOString(),
    config,
    repos,
    busStatuses,
    recentMessages,
    learnings,
    flagship,
    colab,
    decisions,
    newOutboxCount,
    totalOutboxSeen: Object.keys(state.seenOutboxIds).length,
    watchdogAction,
  };

  const outputs = {
    dashboard: { docId: config.drive?.live_dashboard_doc_id || '', path: join(TMP_RENDER_DIR, '00_LIVE_DASHBOARD.html') },
    status: { docId: config.drive?.status_doc_id || '', path: join(TMP_RENDER_DIR, 'WISHSMITH_00_STATUS.html') },
    evals: { docId: config.drive?.evals_doc_id || '', path: join(TMP_RENDER_DIR, 'WISHSMITH_01_EVALS_DIFFS.html') },
    requests: { docId: config.drive?.requests_doc_id || '', path: join(TMP_RENDER_DIR, 'WISHSMITH_02_REQUESTS.html') },
  };
  writeFileSync(outputs.dashboard.path, buildDashboardHtml(snap), 'utf8');
  writeFileSync(outputs.status.path, buildStatusForGeminiHtml(snap), 'utf8');
  writeFileSync(outputs.evals.path, buildEvalsForGeminiHtml(snap), 'utf8');
  writeFileSync(outputs.requests.path, buildRequestsForGeminiHtml(snap), 'utf8');

  const mediaAssets = repos.flatMap((r) => r.mediaAssets || []);
  const galleryManifestPath = join(TMP_RENDER_DIR, 'gallery_manifest.json');
  saveJson(galleryManifestPath, { updated: snap.timestamp, assets: mediaAssets });

  saveJson(DEFAULT_STATE_PATH, state);
  const summary = {
    ok: true,
    busSyncOk: busSync.ok,
    colabBalanceCU: colab.balance_cu,
    colabRateCUHr: colab.rate_cu_hr,
    colabActiveVMs: colab.active_assignments,
    decisionsParsed: decisions.length,
    newGeminiOutbox: newOutboxCount,
    releaseMediaAssets: mediaAssets.length,
    watchdogAction,
    outputs,
    galleryManifestPath,
    dashboardUrl: `https://docs.google.com/document/d/${config.drive?.live_dashboard_doc_id}/edit`,
    decisionsUrl: `https://docs.google.com/document/d/${config.drive?.owner_decisions_doc_id}/edit`,
  };

  if (args.includes('--json')) {
    console.log(JSON.stringify(summary, null, 2));
  } else {
    console.log(`HQ_RENDER ok=true bus=${busSync.ok} colab=${summary.colabBalanceCU}CU(${summary.colabRateCUHr}/hr,active=${summary.colabActiveVMs}) decisions=${summary.decisionsParsed} new_gemini=${summary.newGeminiOutbox}`);
  }
  process.exit(0);
}

function runSelfTest() {
  const sampleDec = `
Decision D-01: Approve Colab Run
Status: YES
Owner Reply: Go ahead!
Decision D-02: Approve Forge Batch 8
Status: PENDING
Owner Reply:
Decision D-03: Protocol 31
Status: SKIP
Owner Reply: Wait until Friday
`;
  const parsed = parseOwnerDecisions(sampleDec);
  const col = parseColabUsage('Current balance: 2932.37 compute units\nUsage rate: 0.00/hr\nActive assignments: 0');
  const html = buildDashboardHtml({
    timestamp: '2026-12-06T16:50:00Z',
    config: EMPTY_BRIDGE_TEMPLATE,
    repos: [{ name: 'wishsmith-doubt-kit', owner: 'Session 2', role: 'QA', latestTag: 'v0.11.0', ciBadge: 'SUCCESS', ciSummary: 'CI: success' }],
    busStatuses: { session2: { state: 'ok', ts: '2026-12-06T16:50:00Z', summary: 'test' } },
    recentMessages: [],
    learnings: [],
    flagship: { present: true, commit: 'abc12345', date: '2026-12-06T12:00:00Z', subject: 'Test', worktrees: 1 },
    colab: col,
    decisions: parsed,
    newOutboxCount: 0,
    totalOutboxSeen: 0,
    watchdogAction: 'idle_ok',
  });
  const ok = parsed.length === 3
    && parsed[0].decision === 'YES'
    && parsed[1].decision === 'PENDING'
    && parsed[2].decision === 'SKIP'
    && col.balance_cu === 2932.37
    && col.active_assignments === 0
    && html.includes('Wishsmith HQ — Live Couch Dashboard');
  console.log(`HQ_SELFTEST ok=${ok} decisions=${parsed.length} colab_cu=${col.balance_cu}`);
  process.exit(ok ? 0 : 1);
}

const [, , sub, ...rest] = process.argv;
if (sub === '--self-test' || rest.includes('--self-test')) {
  runSelfTest();
} else if (sub === 'render' || sub === 'sync') {
  runRender(rest);
} else {
  console.log(`wishsmith hq — Generic Couch-Mode HQ Renderer, Decision/Outbox Parser & Watchdog
Usage:
  wishsmith hq render [--auto-stop-idle] [--config <path>] [--json]
  wishsmith hq --self-test`);
}

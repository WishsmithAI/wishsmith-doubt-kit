#!/usr/bin/env node
// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * Wishsmith AI — Parallel Multi-Engine Mistake Museum Hunter (`wishsmith hunt`)
 * Zero-dependency async worker-pool scanner that shallow-clones real open-source Godot 4,
 * HTML5/WebGL, and Unity repositories in parallel (`--concurrency N`), runs Doubt Kit
 * verification + dry-run auto-fix, and emits:
 *   - hunt-report.json (machine-readable triage manifest for Colab, CI, and AI agents)
 *   - hunt-summary.md  (GitHub Issue / Step Summary Markdown report)
 *   - hunt-studio.html (self-contained offline HTML Hunt Dashboard with Copy Triage Prompts)
 */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { cpus, tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { detectProjectEngine } from '../doubt-kit/adapters/registry.mjs';
import { runFloatCheck } from '../doubt-kit/float-check/cli.mjs';
import { runFloatFix } from '../doubt-kit/float-fix/cli.mjs';
import { computeScores } from '../doubt-kit/gatekeeper/scoring.mjs';

const SELF_PATH = fileURLToPath(import.meta.url);
const ROOT_DIR = resolve(SELF_PATH, '..', '..');
const DEFAULT_SEEDS_PATH = resolve(ROOT_DIR, 'contrib', 'orchestrators', 'hunt-seeds.json');

function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function findGameRoot(repoDir, expectedEngine = null) {
  if (
    (expectedEngine === 'godot4' && existsSync(join(repoDir, 'project.godot'))) ||
    (expectedEngine === 'unity_static' && existsSync(join(repoDir, 'ProjectSettings', 'ProjectVersion.txt'))) ||
    (expectedEngine === 'web_game' && existsSync(join(repoDir, 'index.html'))) ||
    (!expectedEngine &&
      (existsSync(join(repoDir, 'project.godot')) ||
        existsSync(join(repoDir, 'ProjectSettings', 'ProjectVersion.txt')) ||
        existsSync(join(repoDir, 'index.html'))))
  ) {
    return repoDir;
  }
  const queue = [{ dir: repoDir, depth: 0 }];
  while (queue.length > 0) {
    const { dir, depth } = queue.shift();
    if (depth > 3) continue;
    let entries = [];
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const e of entries) {
      if (!e.isDirectory() || e.name.startsWith('.') || e.name === 'node_modules') continue;
      const sub = join(dir, e.name);
      if (expectedEngine === 'godot4' && existsSync(join(sub, 'project.godot'))) return sub;
      if (expectedEngine === 'unity_static' && existsSync(join(sub, 'ProjectSettings', 'ProjectVersion.txt'))) return sub;
      if (expectedEngine === 'web_game' && existsSync(join(sub, 'index.html'))) return sub;
      if (
        !expectedEngine &&
        (existsSync(join(sub, 'project.godot')) ||
          existsSync(join(sub, 'ProjectSettings', 'ProjectVersion.txt')) ||
          existsSync(join(sub, 'index.html')))
      ) {
        return sub;
      }
      queue.push({ dir: sub, depth: depth + 1 });
    }
  }
  return repoDir;
}

function evaluateSingleTargetSync(t, cfg) {
  const t0 = Date.now();
  const cloneBase = cfg.cloneBase;
  const tier = cfg.tier || 'full';
  const godotPath = cfg.godotPath || null;
  const browserPath = cfg.browserPath || null;
  let repoPath = t.localPath || null;

  if (!repoPath && t.url) {
    repoPath = join(cloneBase, t.id);
    if (!existsSync(repoPath)) {
      const cl = spawnSync('git', ['clone', '-c', 'core.longpaths=true', '--depth', '1', '--quiet', t.url, repoPath], {
        encoding: 'utf8',
        timeout: 120000,
      });
      if (cl.status !== 0 || !existsSync(repoPath)) {
        return {
          id: t.id,
          url: t.url,
          note: t.note || '',
          engine: t.engine || 'unknown',
          status: 'CLONE_ERROR',
          overall: null,
          error_count: 0,
          warn_count: 0,
          planned_fixes: 0,
          elapsed_ms: Date.now() - t0,
          detail: (cl.stderr || cl.stdout || `git clone failed (${cl.status})`).trim().slice(0, 300),
          findings: [],
        };
      }
    }
  }

  const gameRoot = t.subdir ? join(repoPath, t.subdir) : findGameRoot(repoPath, t.engine || null);
  const detected = detectProjectEngine(gameRoot, t.engine || null);
  const effTier = detected === 'godot4' && !godotPath ? 'fast' : detected === 'unity_static' ? 'fast' : tier;

  const chk = runFloatCheck(gameRoot, { engine: detected, tier: effTier, godotPath, browserPath });
  const scores = computeScores(null, chk, null);
  let plannedFixes = 0;
  if (!chk.ok && cfg.healDryRun !== false && ['godot4', 'web_game', 'unity_static'].includes(detected)) {
    try {
      const fx = runFloatFix(gameRoot, { apply: false, engine: detected });
      plannedFixes = fx.fixesPlannedOrApplied || 0;
    } catch {
      plannedFixes = 0;
    }
  }

  const errors = chk.findings.filter((f) => f.severity !== 'warn');
  const warns = chk.findings.filter((f) => f.severity === 'warn');

  return {
    id: t.id,
    url: t.url || null,
    local_path: t.localPath || null,
    note: t.note || '',
    engine: detected,
    tier: effTier,
    status: errors.length === 0 ? 'CLEAN_PASS' : 'CANDIDATE_REVIEW',
    verdict: scores.verdict,
    overall: scores.overall,
    error_count: errors.length,
    warn_count: warns.length,
    planned_fixes: plannedFixes,
    elapsed_ms: Date.now() - t0,
    findings: chk.findings.slice(0, 30),
  };
}

function runWorkerAsync(target, cfg) {
  return new Promise((resolveWorker) => {
    const payload = Buffer.from(JSON.stringify({ target, cfg }), 'utf8').toString('base64');
    const child = spawn(process.execPath, [SELF_PATH, '--worker-b64', payload], {
      stdio: ['ignore', 'pipe', 'pipe'],
      env: process.env,
    });
    let out = '';
    let err = '';
    child.stdout.on('data', (d) => (out += d.toString('utf8')));
    child.stderr.on('data', (d) => (err += d.toString('utf8')));
    const timer = setTimeout(() => {
      try { child.kill(); } catch {}
    }, 180000);
    child.on('close', () => {
      clearTimeout(timer);
      const lines = out.trim().split(/\r?\n/).filter(Boolean);
      const last = lines[lines.length - 1] || '';
      try {
        resolveWorker(JSON.parse(last));
      } catch {
        resolveWorker({
          id: target.id,
          url: target.url || null,
          note: target.note || '',
          engine: target.engine || 'unknown',
          status: 'CLONE_ERROR',
          overall: null,
          error_count: 0,
          warn_count: 0,
          planned_fixes: 0,
          elapsed_ms: 0,
          detail: (err || out || 'worker crashed or timed out').trim().slice(0, 300),
          findings: [],
        });
      }
    });
  });
}

function renderHuntMarkdown(report) {
  const lines = [
    `# Wishsmith Mistake Museum Hunt Report`,
    '',
    `- **Timestamp:** \`${report.timestamp}\``,
    `- **Tier:** \`${report.tier}\` · **Concurrency:** \`${report.concurrency}\` · **Wall Time:** \`${report.wall_seconds}s\` · **Targets Scanned:** **${report.totals.scanned}**`,
    `- **Clean PASS:** **${report.totals.clean_pass}** · **Candidate Review (Findings):** **${report.totals.candidate_review}** · **Clone/Setup Errors:** **${report.totals.errors}**`,
    '',
    '| Target | Engine | Verdict | Score | Errors | Warns | Auto-Fixable Plan | Time |',
    '|---|---|---|---|---|---|---|---|',
    ...report.results.map(
      (r) =>
        `| \`${r.id}\` | \`${r.engine || 'unknown'}\` | **${r.status}** | ${r.overall ?? '—'}/100 | ${r.error_count ?? 0} | ${r.warn_count ?? 0} | ${r.planned_fixes ?? 0} | ${r.elapsed_ms} ms |`,
    ),
    '',
  ];

  const candidates = report.results.filter((r) => r.status === 'CANDIDATE_REVIEW');
  if (candidates.length > 0) {
    lines.push('## Triage Candidates (Judge: Real Bug -> New `MM-xxx` OR False Positive -> Fix Detector + `MM-GOOD-xxx`)', '');
    for (const c of candidates) {
      lines.push(`### \`${c.id}\` (${c.url || c.local_path})`);
      for (const f of (c.findings || []).slice(0, 12)) {
        lines.push(`- **[${f.severity}] \`${f.code}\`** \`${f.file || 'project'}\`: ${f.detail}`);
      }
      lines.push('');
    }
  } else {
    lines.push('## Zero Unexpected Blocking Findings', '', 'All scanned open-source targets passed cleanly with `0` blocking false positives!', '');
  }
  return lines.join('\n');
}

function renderHuntHtml(report) {
  const rows = report.results
    .map((r) => {
      const badgeCls = r.status === 'CLEAN_PASS' ? 'ok' : r.status === 'CANDIDATE_REVIEW' ? 'warn' : 'err';
      const fList = (r.findings || [])
        .slice(0, 8)
        .map((f) => `<div><code class="code-tag">${esc(f.code)}</code> <span class="muted">${esc(f.file || '')}</span> — ${esc(f.detail)}</div>`)
        .join('');
      const triagePrompt =
        r.status === 'CANDIDATE_REVIEW'
          ? `Investigate Wishsmith hunt candidate '${r.id}' (${r.url || r.local_path}) [${r.engine}]: ${(r.findings || [])
              .slice(0, 3)
              .map((f) => `${f.code} at ${f.file}: ${f.detail}`)
              .join(' | ')}. Decide whether this is (A) a real game bug to record with 'wishsmith museum-record' or (B) a false positive to calibrate with a new MM-GOOD guard.`
          : '';
      return `
      <tr class="hunt-row" data-status="${esc(r.status)}" data-engine="${esc(r.engine || 'unknown')}">
        <td><strong>${esc(r.id)}</strong><div class="muted">${esc(r.note || r.url || r.local_path || '')}</div></td>
        <td><span class="pill">${esc(r.engine || 'unknown')}</span></td>
        <td><span class="badge ${badgeCls}">${esc(r.status)}</span></td>
        <td><strong>${r.overall ?? '—'}</strong>/100</td>
        <td>${r.error_count ?? 0} err / ${r.warn_count ?? 0} warn</td>
        <td>${fList || '<span class="ok-txt">0 findings</span>'}</td>
        <td>${triagePrompt ? `<button class="copy-btn" data-prompt="${esc(triagePrompt)}" onclick="copyPrompt(this)">Copy Triage Prompt</button>` : '—'}</td>
      </tr>`;
    })
    .join('\n');

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Wishsmith Museum Hunter Dashboard (${report.totals.clean_pass}/${report.totals.scanned} Clean)</title>
  <style>
    :root { --bg:#0b1120; --surface:#111827; --surface2:#1e293b; --border:#283548; --text:#f1f5f9; --muted:#94a3b8; --accent:#38bdf8; }
    * { box-sizing:border-box; }
    body { margin:0; padding:28px 20px 64px; background:var(--bg); color:var(--text); font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif; }
    .wrap { max-width:1280px; margin:0 auto; display:flex; flex-direction:column; gap:20px; }
    .hero { background:linear-gradient(135deg,#111827 0%,#172554 100%); border:1px solid var(--border); border-radius:16px; padding:24px 28px; }
    .brand { font-size:12px; font-weight:700; text-transform:uppercase; letter-spacing:0.12em; color:var(--accent); }
    h1 { margin:4px 0 8px; font-size:26px; }
    .stats { display:grid; grid-template-columns:repeat(auto-fit,minmax(160px,1fr)); gap:12px; margin-top:16px; }
    .stat { background:rgba(15,23,42,0.72); border:1px solid var(--border); border-radius:12px; padding:12px 16px; }
    .stat span { display:block; font-size:11px; color:var(--muted); text-transform:uppercase; }
    .stat strong { font-size:26px; }
    .card { background:var(--surface); border:1px solid var(--border); border-radius:14px; padding:18px 20px; }
    table { width:100%; border-collapse:collapse; font-size:13px; }
    th,td { text-align:left; padding:10px; border-bottom:1px solid var(--border); vertical-align:top; }
    th { color:var(--muted); font-size:11px; text-transform:uppercase; }
    .badge { font-size:11px; font-weight:800; padding:3px 8px; border-radius:6px; white-space:nowrap; }
    .badge.ok { background:rgba(34,197,94,0.2); color:#86efac; }
    .badge.warn { background:rgba(245,158,11,0.2); color:#fde68a; }
    .badge.err { background:rgba(239,68,68,0.2); color:#fca5a5; }
    .pill { font-size:11px; font-weight:700; padding:2px 8px; border-radius:99px; background:var(--surface2); color:#93c5fd; }
    .code-tag { background:#0f172a; border:1px solid var(--border); padding:1px 5px; border-radius:4px; font-family:ui-monospace,monospace; font-size:11px; color:#7dd3fc; }
    .muted { color:var(--muted); font-size:12px; }
    .ok-txt { color:#86efac; font-weight:600; }
    .copy-btn { background:var(--surface2); color:var(--text); border:1px solid var(--border); border-radius:7px; padding:5px 10px; font-size:12px; cursor:pointer; }
  </style>
</head>
<body>
  <div class="wrap">
    <header class="hero">
      <div class="brand">Wishsmith AI · Parallel Multi-Engine Museum Hunter (${report.concurrency} Workers · ${report.wall_seconds}s)</div>
      <h1>Real-World Open-Source Game Hunt Dashboard</h1>
      <div class="stats">
        <div class="stat"><span>Targets Scanned</span><strong>${report.totals.scanned}</strong></div>
        <div class="stat"><span>Clean Pass</span><strong>${report.totals.clean_pass}</strong></div>
        <div class="stat"><span>Triage Candidates</span><strong>${report.totals.candidate_review}</strong></div>
        <div class="stat"><span>Clone/Env Errors</span><strong>${report.totals.errors}</strong></div>
      </div>
    </header>
    <section class="card">
      <div style="overflow-x:auto">
        <table>
          <thead><tr><th>Target</th><th>Engine</th><th>Status</th><th>Score</th><th>Counts</th><th>Findings</th><th>Agent Action</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
    </section>
  </div>
  <script>
    function copyPrompt(btn) {
      const t = btn.getAttribute('data-prompt') || '';
      if (navigator.clipboard) navigator.clipboard.writeText(t).then(() => { btn.textContent = 'Copied!'; setTimeout(() => (btn.textContent = 'Copy Triage Prompt'), 1500); });
    }
  </script>
</body>
</html>
`;
}

export async function runMuseumHuntAsync(opts = {}) {
  const tStart = Date.now();
  const tier = opts.tier || 'full';
  const engineFilter = opts.engine && opts.engine !== 'all' ? opts.engine : null;
  const limit = Number(opts.limit || 32);
  const concurrency = Math.max(1, Math.min(12, Number(opts.concurrency || Math.min(4, cpus().length))));
  const outDir = resolve(opts.outDir || join(ROOT_DIR, '.wishsmith-cache', 'hunt-out'));
  const cacheDir = opts.cacheDir ? resolve(opts.cacheDir) : null;
  const godotPath = opts.godotPath || process.env.GODOT || null;
  const browserPath = opts.browserPath || process.env.WISHSMITH_BROWSER || null;

  let targets = [];
  if (opts.localDirs && opts.localDirs.length > 0) {
    targets = opts.localDirs.map((d) => ({ id: basename(resolve(d)), localPath: resolve(d), engine: engineFilter }));
  } else if (opts.repoUrls && opts.repoUrls.length > 0) {
    targets = opts.repoUrls.map((u) => ({ id: basename(u).replace(/\.git$/i, ''), url: u, engine: engineFilter }));
  } else {
    const manifestPath = resolve(opts.manifestPath || DEFAULT_SEEDS_PATH);
    const data = JSON.parse(readFileSync(manifestPath, 'utf8'));
    targets = (data.repos || []).filter((r) => !r.optional || opts.includeOptional);
  }

  if (engineFilter) {
    const norm = engineFilter === 'web' ? 'web_game' : engineFilter === 'unity' ? 'unity_static' : engineFilter;
    targets = targets.filter((t) => !t.engine || t.engine === norm);
  }
  targets = targets.slice(0, limit);

  const tmpWork = cacheDir ? null : mkdtempSync(join(tmpdir(), 'ws-hunt-'));
  const cloneBase = cacheDir || tmpWork;
  mkdirSync(cloneBase, { recursive: true });
  const cfg = { cloneBase, tier, godotPath, browserPath, healDryRun: opts.healDryRun !== false };

  const results = new Array(targets.length);
  let cursor = 0;

  try {
    if (concurrency === 1 || targets.length <= 1) {
      for (let i = 0; i < targets.length; i++) {
        const rec = evaluateSingleTargetSync(targets[i], cfg);
        results[i] = rec;
        if (opts.stream) {
          console.log(
            `${rec.status.padEnd(16)} ${rec.id.padEnd(28)} engine=${rec.engine} score=${rec.overall ?? '-'}/100 err=${rec.error_count} warn=${rec.warn_count} (${rec.elapsed_ms}ms)`,
          );
        }
      }
    } else {
      // Cap concurrent headless Chrome browser workers to 2 so software-WebGL SwiftShader never starves CDP startup
      const maxWebConcurrent = Math.min(2, concurrency);
      let activeWeb = 0;
      const webWaiters = [];
      const acquireWeb = async () => {
        if (activeWeb < maxWebConcurrent) {
          activeWeb++;
          return;
        }
        await new Promise((r) => webWaiters.push(r));
        activeWeb++;
      };
      const releaseWeb = () => {
        activeWeb--;
        const next = webWaiters.shift();
        if (next) next();
      };

      const workers = Array.from({ length: Math.min(concurrency, targets.length) }, async () => {
        while (true) {
          const idx = cursor++;
          if (idx >= targets.length) break;
          const target = targets[idx];
          const isWeb = target.engine === 'web_game';
          if (isWeb) await acquireWeb();
          let rec;
          try {
            rec = await runWorkerAsync(target, cfg);
          } finally {
            if (isWeb) releaseWeb();
          }
          results[idx] = rec;
          if (opts.stream) {
            console.log(
              `${rec.status.padEnd(16)} ${rec.id.padEnd(28)} engine=${rec.engine} score=${rec.overall ?? '-'}/100 err=${rec.error_count} warn=${rec.warn_count} (${rec.elapsed_ms}ms)`,
            );
          }
        }
      });
      await Promise.all(workers);
    }
  } finally {
    if (tmpWork) rmSync(tmpWork, { recursive: true, force: true });
  }

  const wallSec = Number(((Date.now() - tStart) / 1000).toFixed(2));
  const report = {
    schema: 'wishsmith.hunt_report/1',
    timestamp: new Date().toISOString(),
    tier,
    concurrency,
    wall_seconds: wallSec,
    totals: {
      scanned: results.length,
      clean_pass: results.filter((r) => r.status === 'CLEAN_PASS').length,
      candidate_review: results.filter((r) => r.status === 'CANDIDATE_REVIEW').length,
      errors: results.filter((r) => r.status === 'CLONE_ERROR').length,
    },
    results,
  };

  mkdirSync(outDir, { recursive: true });
  const jsonPath = join(outDir, 'hunt-report.json');
  const mdPath = join(outDir, 'hunt-summary.md');
  const htmlPath = join(outDir, 'hunt-studio.html');
  writeFileSync(jsonPath, JSON.stringify(report, null, 2) + '\n', 'utf8');
  writeFileSync(mdPath, renderHuntMarkdown(report), 'utf8');
  writeFileSync(htmlPath, renderHuntHtml(report), 'utf8');

  return { ok: true, report, jsonPath, mdPath, htmlPath };
}

function parseArgs(argv) {
  const opts = {
    manifestPath: null,
    engine: 'all',
    tier: 'full',
    limit: 32,
    concurrency: null,
    outDir: null,
    cacheDir: null,
    godotPath: null,
    browserPath: null,
    repoUrls: [],
    localDirs: [],
    includeOptional: false,
    json: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--manifest' && argv[i + 1]) opts.manifestPath = argv[++i];
    else if (a === '--engine' && argv[i + 1]) opts.engine = argv[++i];
    else if (a === '--tier' && argv[i + 1]) opts.tier = argv[++i];
    else if (a === '--limit' && argv[i + 1]) opts.limit = Number(argv[++i]);
    else if (a === '--concurrency' && argv[i + 1]) opts.concurrency = Number(argv[++i]);
    else if (a === '--out' && argv[i + 1]) opts.outDir = argv[++i];
    else if (a === '--cache-dir' && argv[i + 1]) opts.cacheDir = argv[++i];
    else if (a === '--godot' && argv[i + 1]) opts.godotPath = argv[++i];
    else if (a === '--browser' && argv[i + 1]) opts.browserPath = argv[++i];
    else if (a === '--repo' && argv[i + 1]) opts.repoUrls.push(argv[++i]);
    else if (a === '--local-dir' && argv[i + 1]) opts.localDirs.push(argv[++i]);
    else if (a === '--include-optional') opts.includeOptional = true;
    else if (a === '--json') opts.json = true;
  }
  return opts;
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(SELF_PATH)) {
  const args = process.argv.slice(2);
  if (args[0] === '--worker-b64' && args[1]) {
    const { target, cfg } = JSON.parse(Buffer.from(args[1], 'base64').toString('utf8'));
    const rec = evaluateSingleTargetSync(target, cfg);
    process.stdout.write(`${JSON.stringify(rec)}\n`);
    process.exit(0);
  }
  const opts = parseArgs(args);
  runMuseumHuntAsync({ ...opts, stream: !opts.json })
    .then((res) => {
      if (opts.json) {
        console.log(JSON.stringify(res.report, null, 2));
      } else {
        console.log(
          `HUNT ok scanned=${res.report.totals.scanned} clean=${res.report.totals.clean_pass} candidates=${res.report.totals.candidate_review} errors=${res.report.totals.errors} wall=${res.report.wall_seconds}s concurrency=${res.report.concurrency} studio=${res.htmlPath}`,
        );
      }
      process.exit(0);
    })
    .catch((err) => {
      console.error(`HUNT fail: ${err.message}`);
      process.exit(1);
    });
}

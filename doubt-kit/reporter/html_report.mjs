#!/usr/bin/env node
// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * Wishsmith AI — Self-Contained Offline HTML Diagnostic Studio (`wishsmith report`)
 * Zero external CDNs, zero dependencies, single-file HTML with embedded base64 PNG proof,
 * 6-axis Gatekeeper score bars, Before/After autofix diff, Mistake Museum cross-links,
 * and one-click Copy Agent Fix Prompt buttons.
 */
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { runFloatCheck } from '../float-check/cli.mjs';
import { computeScores } from '../gatekeeper/scoring.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = resolve(__dirname, '..', '..');
const MUSEUM_FAILURES_DIR = resolve(ROOT_DIR, 'mistake-museum', 'known-failures');

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function loadMuseumIndex() {
  const byCode = new Map();
  if (!existsSync(MUSEUM_FAILURES_DIR)) return byCode;
  try {
    const dirs = readdirSync(MUSEUM_FAILURES_DIR, { withFileTypes: true }).filter((d) => d.isDirectory());
    for (const d of dirs) {
      const p = join(MUSEUM_FAILURES_DIR, d.name, 'case.json');
      if (!existsSync(p)) continue;
      const meta = JSON.parse(readFileSync(p, 'utf8'));
      const code = String(meta.expectedCode || '');
      if (!code) continue;
      if (!byCode.has(code)) byCode.set(code, []);
      byCode.get(code).push({ id: meta.id, title: meta.title, autoFixable: Boolean(meta.autoFixable), kind: meta.kind || 'project' });
    }
  } catch {
    // Non-fatal if museum directory is absent in a partial install
  }
  return byCode;
}

const ENGINE_LABELS = {
  godot4: 'Godot 4.x',
  web_game: 'HTML5 / WebGL',
  unity_static: 'Unity (Offline Static)',
  glb_pantry: 'GLB Asset Pantry',
};

const AXIS_LABELS = {
  structural: 'Structural Integrity',
  geometry_grounding: 'Geometry & Grounding',
  physics_collision: 'Physics & Collision',
  script_safety: 'Script & Kid-Safety',
  runtime_playability: 'Runtime Playability',
  visual_sanity: 'Visual Sanity ($0 Pixel)',
};

function buildFixPrompt(finding, engine, museumMatches) {
  const loc = finding.file ? `${finding.file}${finding.line ? `:${finding.line}` : ''}` : 'project root';
  const snap = Number.isFinite(finding.snap_delta_y) ? ` Apply vertical offset delta_y=${finding.snap_delta_y.toFixed(3)}.` : '';
  const ref = museumMatches && museumMatches.length > 0 ? ` Reference Mistake Museum case: ${museumMatches[0].id} (${museumMatches[0].title}).` : '';
  return `Fix ${finding.code} (${finding.severity || 'error'}) in ${loc} [${ENGINE_LABELS[engine] || engine}]: ${finding.detail || 'Resolve finding'}.${snap}${ref} Re-verify with: wishsmith check <project-dir> --tier full`;
}

export function renderDiagnosticHtml(opts) {
  const {
    projectDir = '.',
    engine = 'godot4',
    tier = 'fast',
    checkResult = { ok: true, findings: [], staticStats: {}, runtimeStats: null },
    scores = computeScores(null, checkResult, null),
    beforeScores = null,
    beforeFindingsCount = null,
    fixResult = null,
    screenshotPath = null,
    residualBrief = null,
    generatedAt = new Date().toISOString(),
  } = opts || {};

  const projectName = basename(resolve(String(projectDir)));
  const verdict = scores.verdict || (checkResult.ok ? 'PASS' : 'BLOCK');
  const verdictColor = verdict === 'PASS' ? '#22c55e' : verdict === 'WARN' ? '#f59e0b' : '#ef4444';
  const museumIndex = loadMuseumIndex();

  let screenshotDataUri = null;
  const effectivePng = screenshotPath || checkResult.runtimeStats?.screenshot || null;
  if (effectivePng && existsSync(effectivePng)) {
    try {
      const b64 = readFileSync(effectivePng).toString('base64');
      screenshotDataUri = `data:image/png;base64,${b64}`;
    } catch {
      screenshotDataUri = null;
    }
  }

  const findings = checkResult.findings || [];
  const errCount = findings.filter((f) => f.severity !== 'warn').length;
  const warnCount = findings.filter((f) => f.severity === 'warn').length;

  const axesHtml = Object.entries(scores.axes || {})
    .map(([k, val]) => {
      const barCol = val >= 95 ? '#22c55e' : val >= 75 ? '#f59e0b' : '#ef4444';
      const prev = beforeScores?.axes?.[k];
      const deltaBadge =
        typeof prev === 'number' && prev !== val
          ? `<span class="delta ${val > prev ? 'up' : 'down'}">${prev} &rarr; ${val} (${val > prev ? '+' : ''}${val - prev})</span>`
          : '';
      return `
      <div class="axis-row">
        <div class="axis-head">
          <span class="axis-name">${esc(AXIS_LABELS[k] || k)}</span>
          <span class="axis-val">${deltaBadge}<strong>${val}</strong>/100</span>
        </div>
        <div class="bar-track"><div class="bar-fill" style="width:${val}%;background:${barCol}"></div></div>
      </div>`;
    })
    .join('\n');

  const findingsRows = findings
    .map((f, idx) => {
      const sev = f.severity === 'warn' ? 'warn' : 'error';
      const loc = f.file ? `${f.file}${f.line ? `:${f.line}` : ''}` : '—';
      const matches = museumIndex.get(String(f.code || '')) || [];
      const museumBadge =
        matches.length > 0
          ? `<span class="pill museum" title="${esc(matches[0].title)}">${esc(matches[0].id)}${matches[0].autoFixable ? ' · auto-fix' : ''}</span>`
          : '';
      const snapBadge = Number.isFinite(f.snap_delta_y)
        ? `<span class="pill snap">snap_delta_y: ${f.snap_delta_y >= 0 ? '+' : ''}${f.snap_delta_y.toFixed(3)}</span>`
        : '';
      const prompt = buildFixPrompt(f, engine, matches);
      return `
      <tr class="finding-row" data-sev="${sev}" data-text="${esc(`${f.code} ${loc} ${f.detail} ${matches.map((m) => m.id).join(' ')}`.toLowerCase())}">
        <td><span class="sev-badge ${sev}">${sev.toUpperCase()}</span></td>
        <td><code class="code-tag">${esc(f.code)}</code><div class="pill-wrap">${museumBadge}${snapBadge}</div></td>
        <td><code class="loc-tag">${esc(loc)}</code></td>
        <td>${esc(f.detail)}</td>
        <td><button class="copy-btn" data-prompt="${esc(prompt)}" onclick="copyPrompt(this)">Copy Fix Prompt</button></td>
      </tr>`;
    })
    .join('\n');

  const fixSectionHtml = fixResult
    ? `
    <section class="card">
      <div class="card-head">
        <h2>Deterministic Auto-Fix Summary (${esc(fixResult.mode || 'apply')})</h2>
        <span class="pill ok">${fixResult.fixesPlannedOrApplied || (fixResult.fixes || []).length} repair(s)</span>
      </div>
      ${
        typeof beforeFindingsCount === 'number'
          ? `<p class="muted">Findings reduced from <strong>${beforeFindingsCount}</strong> &rarr; <strong>${findings.length}</strong>${
              beforeScores ? ` · Overall score: <strong>${beforeScores.overall}</strong> &rarr; <strong>${scores.overall}</strong>` : ''
            }</p>`
          : ''
      }
      ${
        (fixResult.fixes || []).length === 0
          ? '<p class="muted">No automated mutations were needed or applicable.</p>'
          : `<ul class="fix-list">${(fixResult.fixes || [])
              .map(
                (fx) =>
                  `<li><code class="code-tag">${esc(fx.code || 'FIX')}</code> <code class="loc-tag">${esc(fx.file || '')}</code> — ${esc(fx.detail || '')}</li>`,
              )
              .join('')}</ul>`
      }
    </section>`
    : '';

  const rt = checkResult.runtimeStats || null;
  const px = rt?.pixel_sanity || rt?.visual || null;
  const frameDiff = rt?.input_frame_diff ?? rt?.inputFrameDiff;
  const hudCount = rt?.hud_controls ?? rt?.hudElements;
  const visualMetricsHtml = rt
    ? `
    <div class="kv-grid">
      ${rt.browser ? `<div class="kv"><span>Browser</span><strong>${esc(basename(rt.browser))}</strong></div>` : ''}
      ${rt.canvases !== undefined ? `<div class="kv"><span>Canvases</span><strong>${rt.canvases}</strong></div>` : ''}
      ${hudCount !== undefined ? `<div class="kv"><span>HUD Rects Checked</span><strong>${hudCount}</strong></div>` : ''}
      ${frameDiff !== undefined && frameDiff !== null ? `<div class="kv"><span>Input Frame Diff</span><strong>${(Number(frameDiff) * 100).toFixed(2)}%</strong></div>` : ''}
      ${px?.mean_luma !== undefined ? `<div class="kv"><span>Mean Luma</span><strong>${px.mean_luma}</strong></div>` : ''}
      ${px?.luma_stddev !== undefined ? `<div class="kv"><span>Luma StdDev</span><strong>${px.luma_stddev}</strong></div>` : ''}
      ${px?.blowout_fraction !== undefined ? `<div class="kv"><span>White Blowout</span><strong>${(px.blowout_fraction * 100).toFixed(2)}%</strong></div>` : ''}
      ${px?.dark_fraction !== undefined ? `<div class="kv"><span>Dark Pixels</span><strong>${(px.dark_fraction * 100).toFixed(2)}%</strong></div>` : ''}
      ${rt.probes !== undefined ? `<div class="kv"><span>Physics Probes</span><strong>${rt.probes}</strong></div>` : ''}
      ${rt.elapsedMs !== undefined ? `<div class="kv"><span>Runtime Elapsed</span><strong>${rt.elapsedMs} ms</strong></div>` : ''}
    </div>`
    : '';

  const visualSectionHtml =
    screenshotDataUri || rt
      ? `
    <section class="card">
      <div class="card-head">
        <h2>Visual Proof &amp; Runtime Telemetry</h2>
        <span class="pill ${screenshotDataUri ? 'ok' : 'muted-pill'}">${screenshotDataUri ? 'Embedded Offline PNG' : 'Runtime Telemetry'}</span>
      </div>
      ${visualMetricsHtml}
      ${
        screenshotDataUri
          ? `<div class="proof-wrap">
               <img src="${screenshotDataUri}" alt="Wishsmith Visual Proof Screenshot" class="proof-img" onclick="openLightbox(this.src)" />
               <div class="proof-cap">Click screenshot to inspect full resolution · Embedded inline (works 100% offline)</div>
             </div>`
          : ''
      }
    </section>`
      : '';

  const residualSectionHtml = residualBrief
    ? `
    <section class="card">
      <div class="card-head">
        <h2>Residual Agent Repair Brief (&le; 8 KB)</h2>
        <button class="copy-btn" onclick="copyElement('residual-brief-text', this)">Copy Full Brief</button>
      </div>
      <pre id="residual-brief-text" class="brief-pre">${esc(residualBrief)}</pre>
    </section>`
    : '';

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Wishsmith Diagnostic Studio — ${esc(projectName)} (${verdict} ${scores.overall}/100)</title>
  <style>
    :root {
      --bg: #0b1120;
      --surface: #111827;
      --surface2: #1e293b;
      --border: #283548;
      --text: #f1f5f9;
      --muted: #94a3b8;
      --accent: #38bdf8;
      --ok: #22c55e;
      --warn: #f59e0b;
      --err: #ef4444;
    }
    * { box-sizing: border-box; }
    body { margin: 0; padding: 28px 20px 64px; background: var(--bg); color: var(--text); font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif; line-height: 1.5; }
    .container { max-width: 1180px; margin: 0 auto; display: flex; flex-direction: column; gap: 20px; }
    .hero { background: linear-gradient(135deg, #111827 0%, #172554 100%); border: 1px solid var(--border); border-radius: 16px; padding: 24px 28px; display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 20px; }
    .hero h1 { margin: 0 0 6px; font-size: 24px; letter-spacing: -0.02em; }
    .brand { font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.12em; color: var(--accent); margin-bottom: 4px; }
    .meta-row { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 8px; }
    .score-box { display: flex; align-items: center; gap: 18px; background: rgba(15, 23, 42, 0.72); border: 1px solid var(--border); border-radius: 14px; padding: 14px 22px; }
    .verdict { font-size: 22px; font-weight: 800; padding: 6px 14px; border-radius: 10px; color: #0b1120; background: ${verdictColor}; }
    .score-num { font-size: 36px; font-weight: 800; line-height: 1; }
    .score-num small { font-size: 15px; color: var(--muted); font-weight: 600; }
    .card { background: var(--surface); border: 1px solid var(--border); border-radius: 14px; padding: 20px 24px; }
    .card-head { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 12px; margin-bottom: 14px; }
    .card h2 { margin: 0; font-size: 17px; }
    .axes-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 14px 24px; }
    .axis-head { display: flex; justify-content: space-between; font-size: 13px; margin-bottom: 5px; }
    .axis-name { color: #e2e8f0; font-weight: 600; }
    .bar-track { height: 9px; background: var(--surface2); border-radius: 99px; overflow: hidden; }
    .bar-fill { height: 100%; border-radius: 99px; }
    .delta { font-size: 11px; padding: 1px 6px; border-radius: 6px; margin-right: 6px; font-weight: 700; }
    .delta.up { background: rgba(34, 197, 94, 0.2); color: #86efac; }
    .delta.down { background: rgba(239, 68, 68, 0.2); color: #fca5a5; }
    .pill { display: inline-block; font-size: 12px; font-weight: 600; padding: 3px 10px; border-radius: 99px; background: var(--surface2); border: 1px solid var(--border); color: #e2e8f0; }
    .pill.ok { background: rgba(34, 197, 94, 0.14); border-color: rgba(34, 197, 94, 0.45); color: #86efac; }
    .pill.err { background: rgba(239, 68, 68, 0.14); border-color: rgba(239, 68, 68, 0.45); color: #fca5a5; }
    .pill.warn { background: rgba(245, 158, 11, 0.14); border-color: rgba(245, 158, 11, 0.45); color: #fde68a; }
    .pill.museum { background: rgba(56, 189, 248, 0.14); border-color: rgba(56, 189, 248, 0.4); color: #7dd3fc; font-size: 11px; margin-top: 4px; }
    .pill.snap { background: rgba(168, 85, 247, 0.16); border-color: rgba(168, 85, 247, 0.4); color: #d8b4fe; font-size: 11px; margin-top: 4px; }
    .pill-wrap { display: flex; flex-wrap: wrap; gap: 4px; }
    .toolbar { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin-bottom: 12px; }
    .filter-btn { background: var(--surface2); color: var(--text); border: 1px solid var(--border); border-radius: 8px; padding: 6px 12px; font-size: 12px; font-weight: 600; cursor: pointer; }
    .filter-btn.active { background: #0284c7; border-color: #38bdf8; }
    .search-box { flex: 1; min-width: 200px; background: #0f172a; color: var(--text); border: 1px solid var(--border); border-radius: 8px; padding: 7px 12px; font-size: 13px; }
    table { width: 100%; border-collapse: collapse; font-size: 13px; }
    th, td { text-align: left; padding: 10px 10px; border-bottom: 1px solid var(--border); vertical-align: top; }
    th { color: var(--muted); font-size: 11px; text-transform: uppercase; letter-spacing: 0.06em; }
    .sev-badge { font-size: 11px; font-weight: 800; padding: 2px 7px; border-radius: 6px; }
    .sev-badge.error { background: rgba(239, 68, 68, 0.2); color: #fca5a5; }
    .sev-badge.warn { background: rgba(245, 158, 11, 0.2); color: #fde68a; }
    .code-tag { background: #0f172a; border: 1px solid var(--border); padding: 2px 6px; border-radius: 5px; font-family: ui-monospace, SFMono-Regular, Consolas, monospace; font-size: 12px; color: #7dd3fc; }
    .loc-tag { font-family: ui-monospace, SFMono-Regular, Consolas, monospace; font-size: 12px; color: #cbd5e1; word-break: break-all; }
    .copy-btn { background: var(--surface2); color: #e2e8f0; border: 1px solid var(--border); border-radius: 7px; padding: 5px 10px; font-size: 12px; cursor: pointer; white-space: nowrap; }
    .copy-btn:hover { border-color: var(--accent); color: #7dd3fc; }
    .kv-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 10px; margin-bottom: 14px; }
    .kv { background: #0f172a; border: 1px solid var(--border); border-radius: 10px; padding: 10px 12px; display: flex; flex-direction: column; gap: 2px; }
    .kv span { font-size: 11px; color: var(--muted); text-transform: uppercase; letter-spacing: 0.05em; }
    .kv strong { font-size: 16px; }
    .proof-wrap { margin-top: 8px; }
    .proof-img { width: 100%; max-height: 540px; object-fit: contain; background: #020617; border: 1px solid var(--border); border-radius: 10px; cursor: zoom-in; display: block; }
    .proof-cap { font-size: 12px; color: var(--muted); margin-top: 6px; text-align: center; }
    .fix-list { margin: 8px 0 0; padding-left: 18px; display: flex; flex-direction: column; gap: 6px; font-size: 13px; }
    .muted { color: var(--muted); font-size: 13px; margin: 0 0 8px; }
    .empty-ok { text-align: center; padding: 28px 16px; color: #86efac; background: rgba(34, 197, 94, 0.08); border: 1px dashed rgba(34, 197, 94, 0.4); border-radius: 10px; font-weight: 600; }
    .brief-pre { background: #020617; border: 1px solid var(--border); border-radius: 10px; padding: 14px; font-family: ui-monospace, SFMono-Regular, Consolas, monospace; font-size: 12px; white-space: pre-wrap; word-break: break-word; color: #e2e8f0; margin: 0; }
    .footer { text-align: center; color: var(--muted); font-size: 12px; margin-top: 8px; }
    #lightbox { position: fixed; inset: 0; background: rgba(2, 6, 23, 0.92); display: none; align-items: center; justify-content: center; padding: 24px; z-index: 999; cursor: zoom-out; }
    #lightbox img { max-width: 96vw; max-height: 94vh; border-radius: 10px; border: 1px solid var(--border); }
  </style>
</head>
<body>
  <div class="container">
    <header class="hero">
      <div>
        <div class="brand">Wishsmith AI Doubt Kit · Offline Diagnostic Studio</div>
        <h1>${esc(projectName)}</h1>
        <div class="meta-row">
          <span class="pill">Engine: ${esc(ENGINE_LABELS[engine] || engine)}</span>
          <span class="pill">Tier: ${esc(tier)}</span>
          <span class="pill ${errCount > 0 ? 'err' : 'ok'}">${errCount} error(s)</span>
          ${warnCount > 0 ? `<span class="pill warn">${warnCount} warning(s)</span>` : ''}
          <span class="pill">Generated: ${esc(generatedAt.replace('T', ' ').slice(0, 19))} UTC</span>
        </div>
      </div>
      <div class="score-box">
        <span class="verdict">${verdict}</span>
        <div class="score-num">${scores.overall}<small>/100</small></div>
      </div>
    </header>

    <section class="card">
      <div class="card-head">
        <h2>6-Axis Gatekeeper Scorecard</h2>
        <span class="pill">Zero-Fee Offline Verification</span>
      </div>
      <div class="axes-grid">
        ${axesHtml}
      </div>
    </section>

    ${fixSectionHtml}
    ${visualSectionHtml}

    <section class="card">
      <div class="card-head">
        <h2>Findings &amp; Actionable Repair Prompts (${findings.length})</h2>
      </div>
      ${
        findings.length === 0
          ? '<div class="empty-ok">All active checks passed with 0 findings. Ready for player testing!</div>'
          : `<div class="toolbar">
               <button class="filter-btn active" onclick="setSev('all', this)">All (${findings.length})</button>
               <button class="filter-btn" onclick="setSev('error', this)">Errors (${errCount})</button>
               <button class="filter-btn" onclick="setSev('warn', this)">Warnings (${warnCount})</button>
               <input type="search" id="find-search" class="search-box" placeholder="Search by code, file, or Mistake Museum ID..." oninput="applyFilters()" />
             </div>
             <div style="overflow-x:auto">
               <table>
                 <thead><tr><th>Severity</th><th>Code &amp; Museum Link</th><th>Location</th><th>Diagnostic Detail</th><th>Agent Prompt</th></tr></thead>
                 <tbody id="findings-body">${findingsRows}</tbody>
               </table>
             </div>`
      }
    </section>

    ${residualSectionHtml}

    <footer class="footer">
      Generated offline by Wishsmith AI Doubt Kit (wishsmithai.ai) · MIT License · Zero telemetry, zero external assets.
    </footer>
  </div>

  <div id="lightbox" onclick="this.style.display='none'"><img id="lightbox-img" alt="Zoomed visual proof" /></div>

  <script>
    let activeSev = 'all';
    function setSev(sev, btn) {
      activeSev = sev;
      document.querySelectorAll('.filter-btn').forEach((b) => b.classList.remove('active'));
      if (btn) btn.classList.add('active');
      applyFilters();
    }
    function applyFilters() {
      const q = (document.getElementById('find-search')?.value || '').trim().toLowerCase();
      document.querySelectorAll('.finding-row').forEach((row) => {
        const sevOk = activeSev === 'all' || row.dataset.sev === activeSev;
        const txtOk = !q || (row.dataset.text || '').includes(q);
        row.style.display = sevOk && txtOk ? '' : 'none';
      });
    }
    function copyPrompt(btn) {
      const txt = btn.getAttribute('data-prompt') || '';
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(txt).then(() => { btn.textContent = 'Copied!'; setTimeout(() => (btn.textContent = 'Copy Fix Prompt'), 1500); }).catch(() => fallbackCopy(txt, btn));
      } else {
        fallbackCopy(txt, btn);
      }
    }
    function copyElement(id, btn) {
      const txt = document.getElementById(id)?.textContent || '';
      fallbackCopy(txt, btn);
    }
    function fallbackCopy(txt, btn) {
      const ta = document.createElement('textarea');
      ta.value = txt;
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); btn.textContent = 'Copied!'; setTimeout(() => (btn.textContent = 'Copy Fix Prompt'), 1500); } catch {}
      document.body.removeChild(ta);
    }
    function openLightbox(src) {
      const lb = document.getElementById('lightbox');
      document.getElementById('lightbox-img').src = src;
      lb.style.display = 'flex';
    }
  </script>
</body>
</html>
`;
}

export function generateDiagnosticReport(projectDir, opts = {}) {
  const absProject = resolve(projectDir);
  const tier = opts.tier || 'fast';
  const outPath = resolve(opts.outPath || join(absProject, 'wishsmith-report.html'));
  let tmpShotDir = null;
  let screenshotPath = opts.screenshotPath ? resolve(opts.screenshotPath) : null;

  try {
    if (tier === 'visual' && !screenshotPath) {
      tmpShotDir = mkdtempSync(join(tmpdir(), 'ws-report-shot-'));
      screenshotPath = join(tmpShotDir, 'proof.png');
    }

    const checkResult = runFloatCheck(absProject, {
      engine: opts.engine || null,
      tier,
      godotPath: opts.godotPath || null,
      browserPath: opts.browserPath || null,
      screenshotPath,
    });
    const scores = computeScores(null, checkResult, null);
    const html = renderDiagnosticHtml({
      projectDir: absProject,
      engine: checkResult.engine,
      tier: checkResult.tier,
      checkResult,
      scores,
      screenshotPath,
    });

    mkdirSync(dirname(outPath), { recursive: true });
    writeFileSync(outPath, html, 'utf8');
    return {
      ok: true,
      projectOk: checkResult.ok,
      engine: checkResult.engine,
      tier: checkResult.tier,
      verdict: scores.verdict,
      overall: scores.overall,
      findingsCount: checkResult.findings.length,
      embeddedScreenshot: Boolean(screenshotPath && existsSync(screenshotPath)),
      outPath,
      bytes: Buffer.byteLength(html, 'utf8'),
    };
  } finally {
    if (tmpShotDir) rmSync(tmpShotDir, { recursive: true, force: true });
  }
}

function parseArgs(argv) {
  const opts = { projectDir: null, outPath: null, engine: null, tier: 'fast', godotPath: null, browserPath: null, json: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--out' && argv[i + 1]) opts.outPath = argv[++i];
    else if (a === '--engine' && argv[i + 1]) opts.engine = argv[++i];
    else if (a === '--tier' && argv[i + 1]) opts.tier = argv[++i];
    else if (a === '--godot' && argv[i + 1]) opts.godotPath = argv[++i];
    else if (a === '--browser' && argv[i + 1]) opts.browserPath = argv[++i];
    else if (a === '--json') opts.json = true;
    else if (!a.startsWith('--') && !opts.projectDir) opts.projectDir = a;
  }
  return opts;
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  const opts = parseArgs(process.argv.slice(2));
  if (!opts.projectDir) {
    console.error('Usage: wishsmith report <project-dir> [--out <report.html>] [--engine auto|godot4|web|unity|glb] [--tier fast|full|visual] [--godot <path>] [--browser <path>] [--json]');
    process.exit(2);
  }
  const res = generateDiagnosticReport(opts.projectDir, opts);
  if (opts.json) {
    console.log(JSON.stringify(res, null, 2));
  } else {
    console.log(
      `REPORT ok engine=${res.engine} tier=${res.tier} verdict=${res.verdict} score=${res.overall}/100 findings=${res.findingsCount} png=${res.embeddedScreenshot} bytes=${res.bytes} out=${res.outPath}`,
    );
  }
  process.exit(0);
}

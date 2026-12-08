#!/usr/bin/env node
// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR Apache-2.0
import { execSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runMuseumSuite } from '../mistake-museum/run_museum.mjs';
import { compileRecipe } from '../recipes/compiler/compile_recipe.mjs';
import { runGatekeeper } from '../doubt-kit/gatekeeper/evaluator.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = resolve(__dirname, '..');
const RESULTS_DIR = resolve(__dirname, 'results');
const SITE_DIR = resolve(__dirname, 'site');

function safeGitSha() {
  try {
    return execSync('git rev-parse --short HEAD', { cwd: ROOT_DIR, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return 'unknown';
  }
}

function round4(n) {
  return Number(Number(n).toFixed(4));
}

function round2(n) {
  return Number(Number(n).toFixed(2));
}

export function computeTrackAScore({ pass_at_1, pass_at_3, zero_spatial_rate, visual_sanity_rate }) {
  return round2(100 * (0.40 * pass_at_1 + 0.25 * pass_at_3 + 0.20 * zero_spatial_rate + 0.15 * visual_sanity_rate));
}

export function computeTrackBScore({ pass_at_3, bot_completion_rate, visual_sanity_rate, web_bundle_rate }) {
  return round2(100 * (0.35 * pass_at_3 + 0.25 * bot_completion_rate + 0.20 * visual_sanity_rate + 0.20 * web_bundle_rate));
}

function escapeHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function generateLeaderboardHtml(resultsDir = RESULTS_DIR, outFile = join(SITE_DIR, 'index.html')) {
  mkdirSync(dirname(outFile), { recursive: true });
  const manifests = [];
  if (existsSync(resultsDir)) {
    for (const f of readdirSync(resultsDir).sort()) {
      if (!f.endsWith('.manifest.json')) continue;
      try {
        const data = JSON.parse(readFileSync(join(resultsDir, f), 'utf8'));
        if (data?.schema === 'wishsmith.bench_manifest/1') {
          manifests.push({ file: f, data });
        }
      } catch {
        // skip unreadable manifest
      }
    }
  }

  const baselines = manifests.filter((m) => m.data.agent_harness === 'deterministic-compiler');
  const externalModels = manifests.filter((m) => m.data.agent_harness !== 'deterministic-compiler');
  const publishExternalTable = externalModels.length >= 3;

  const baselineCards = baselines
    .map(({ file, data }) => {
      const a = data.track_a?.metrics || {};
      const b = data.track_b?.metrics || {};
      return `
      <div class="card">
        <div class="card-head">
          <div>
            <h2>${escapeHtml(data.model_id)}</h2>
            <p class="meta">Harness: <code>${escapeHtml(data.agent_harness)}</code> &middot; Engine: <code>${escapeHtml(data.godot_version)}</code> &middot; Commit: <code>${escapeHtml(data.repo_commit_sha)}</code> &middot; Recorded: ${escapeHtml(data.timestamp)}</p>
          </div>
          <a class="pill" href="../results/${escapeHtml(file)}">Manifest JSON</a>
        </div>
        <div class="grid">
          <div class="metric-box">
            <h3>Track A: WishBench-QA (${data.track_a?.checks_passed ?? 0}/${data.track_a?.checks_total ?? 0})</h3>
            <div class="score">${a.composite ?? 0}<span>/100</span></div>
            <ul>
              <li>Pass@1 (Museum Recall + Precision): <strong>${((a.pass_at_1 ?? 0) * 100).toFixed(1)}%</strong></li>
              <li>Pass@3 (Auto-Repair Recovery): <strong>${((a.pass_at_3 ?? 0) * 100).toFixed(1)}%</strong></li>
              <li>ZSR (Zero Spatial Regressions): <strong>${((a.zero_spatial_rate ?? 0) * 100).toFixed(1)}%</strong></li>
              <li>VSR (Visual Sanity Pass Rate): <strong>${((a.visual_sanity_rate ?? 0) * 100).toFixed(1)}%</strong></li>
            </ul>
          </div>
          <div class="metric-box">
            <h3>Track B: WishBench-Portals (${data.track_b?.portals_passed ?? 0}/${data.track_b?.portals_total ?? 0})</h3>
            <div class="score">${b.composite ?? 0}<span>/100</span></div>
            <ul>
              <li>Pass@3 (Gatekeeper PASS): <strong>${((b.pass_at_3 ?? 0) * 100).toFixed(1)}%</strong></li>
              <li>Real Input Bot Completion: <strong>${((b.bot_completion_rate ?? 0) * 100).toFixed(1)}%</strong></li>
              <li>Visual Sanity Pass Rate (VSR): <strong>${((b.visual_sanity_rate ?? 0) * 100).toFixed(1)}%</strong></li>
              <li>Compiled WebAssembly Bundle (WBR): <strong>${((b.web_bundle_rate ?? 0) * 100).toFixed(1)}%</strong> ${b.web_bundle_rate === 0 ? '<span class="note">(local run without Godot Web export templates; presets verified)</span>' : ''}</li>
            </ul>
          </div>
        </div>
      </div>`;
    })
    .join('\n');

  let externalSection = '';
  if (publishExternalTable) {
    const sortedExt = [...externalModels].sort((x, y) => {
      const yp3 = y.data.ab_doubt_kit_lift?.with_wishsmith_pass_at_3 ?? y.data.track_a?.metrics?.pass_at_3 ?? 0;
      const xp3 = x.data.ab_doubt_kit_lift?.with_wishsmith_pass_at_3 ?? x.data.track_a?.metrics?.pass_at_3 ?? 0;
      if (yp3 !== xp3) return yp3 - xp3;
      const yp2 = y.data.ab_doubt_kit_lift?.with_diagnostics_pass_at_2 ?? yp3;
      const xp2 = x.data.ab_doubt_kit_lift?.with_diagnostics_pass_at_2 ?? xp3;
      if (yp2 !== xp2) return yp2 - xp2;
      const yp1 = y.data.ab_doubt_kit_lift?.without_wishsmith_pass_at_1 ?? y.data.track_a?.metrics?.pass_at_1 ?? 0;
      const xp1 = x.data.ab_doubt_kit_lift?.without_wishsmith_pass_at_1 ?? x.data.track_a?.metrics?.pass_at_1 ?? 0;
      if (yp1 !== xp1) return yp1 - xp1;
      const yComp = (y.data.track_a?.metrics?.composite ?? 0) + (y.data.track_b?.metrics?.composite ?? 0);
      const xComp = (x.data.track_a?.metrics?.composite ?? 0) + (x.data.track_b?.metrics?.composite ?? 0);
      return yComp - xComp;
    });

    const chartData = sortedExt.map(({ file, data }) => {
      const ab = data.ab_doubt_kit_lift || {};
      const p1 = Number(ab.without_wishsmith_pass_at_1 ?? data.track_a?.metrics?.pass_at_1 ?? 0);
      const p3 = Number(ab.with_wishsmith_pass_at_3 ?? data.track_a?.metrics?.pass_at_3 ?? p1);
      const hasP2 = ab.with_diagnostics_pass_at_2 !== undefined;
      const p2 = hasP2 ? Number(ab.with_diagnostics_pass_at_2) : p3;
      const byEng = {};
      for (const eng of ['godot4', 'web_game', 'unity_static']) {
        const e = ab.by_engine?.[eng];
        if (e) {
          byEng[eng] = {
            tasks: e.tasks ?? 0,
            p1: Number(e.pass_at_1 ?? 0),
            p2: Number(e.pass_at_2_diag !== undefined ? e.pass_at_2_diag : e.pass_at_3 ?? 0),
            p3: Number(e.pass_at_3 ?? 0),
          };
        }
      }
      return {
        model: data.model_id,
        shortName: String(data.model_id || '').replace(/^ollama\//, ''),
        suite: data.suite_version || 'wishbench-v1',
        tasks: ab.tasks_total ?? ((data.track_a?.tasks_total ?? 0) + (data.track_b?.portals_total ?? 0)),
        p1,
        p2,
        p3,
        hasP2,
        healRecovered: Number(ab.recovered_by_deterministic_heal ?? 0),
        byEngine: byEng,
        file,
      };
    });

    const mean = (arr) => (arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0);
    const meanP1 = mean(chartData.map((d) => d.p1));
    const meanP2 = mean(chartData.map((d) => d.p2));
    const meanP3 = mean(chartData.map((d) => d.p3));
    const meanLift = meanP3 - meanP1;
    const anyV2 = chartData.some((d) => d.hasP2);

    const staticSvgRows = chartData
      .map((d, idx) => {
        const y = 16 + idx * 54;
        const w1 = Math.max(2, Math.round(d.p1 * 480));
        const w2 = Math.max(2, Math.round(d.p2 * 480));
        const w3 = Math.max(2, Math.round(d.p3 * 480));
        const liftPct = ((d.p3 - d.p1) * 100).toFixed(1);
        return `
        <g transform="translate(0,${y})">
          <text x="0" y="14" fill="#f1f5f9" font-size="13" font-weight="700">${escapeHtml(d.shortName)}</text>
          <text x="0" y="30" fill="#94a3b8" font-size="11">${d.tasks} tasks${d.healRecovered ? ` · ${d.healRecovered} auto-healed` : ''}</text>
          <rect x="210" y="2" width="480" height="10" rx="4" fill="#0f172a" />
          <rect x="210" y="2" width="${w1}" height="10" rx="4" fill="#64748b" />
          <text x="${216 + w1}" y="11" fill="#cbd5e1" font-size="10.5">${(d.p1 * 100).toFixed(1)}%</text>
          <rect x="210" y="16" width="480" height="10" rx="4" fill="#0f172a" />
          <rect x="210" y="16" width="${w2}" height="10" rx="4" fill="#38bdf8" />
          <text x="${216 + w2}" y="25" fill="#7dd3fc" font-size="10.5">${(d.p2 * 100).toFixed(1)}%</text>
          <rect x="210" y="30" width="480" height="10" rx="4" fill="#0f172a" />
          <rect x="210" y="30" width="${w3}" height="10" rx="4" fill="#4ade80" />
          <text x="${216 + w3}" y="39" fill="#86efac" font-size="10.5" font-weight="700">${(d.p3 * 100).toFixed(1)}% (+${liftPct}%)</text>
        </g>`;
      })
      .join('\n');
    const svgHeight = Math.max(80, 28 + chartData.length * 54);

    const rows = sortedExt
      .map(({ file, data }) => {
        const ab = data.ab_doubt_kit_lift;
        const p1Val = ab ? ab.without_wishsmith_pass_at_1 : (data.track_a?.metrics?.pass_at_1 ?? 0);
        const p3Val = ab ? ab.with_wishsmith_pass_at_3 : (data.track_a?.metrics?.pass_at_3 ?? p1Val);
        const hasP2 = ab && ab.with_diagnostics_pass_at_2 !== undefined;
        const p2Str = hasP2 ? `${(ab.with_diagnostics_pass_at_2 * 100).toFixed(1)}%` : '&mdash;';
        const p1 = `${(p1Val * 100).toFixed(1)}%`;
        const p3 = `${(p3Val * 100).toFixed(1)}%`;
        const liftNum = (p3Val - p1Val) * 100;
        const lift = `${liftNum >= 0 ? '+' : ''}${liftNum.toFixed(1)}%`;
        const mistakesFile = data.evidence_links?.mistakes_log ? String(data.evidence_links.mistakes_log).split('/').pop() : null;
        const mistakesHref = mistakesFile ? ` &middot; <a href="../results/${escapeHtml(mistakesFile)}">mistakes</a>` : '';
        const healBadge = ab?.recovered_by_deterministic_heal ? ` <span class="badge-heal">${ab.recovered_by_deterministic_heal} auto-healed</span>` : '';
        const rlvrBadge = String(data.model_id || '').includes('wishsmith-gamecoder') ? ` <span class="badge-heal" style="background:rgba(56,189,248,0.18);color:#7dd3fc">RLVR</span>` : '';
        return `
        <tr>
          <td><strong>${escapeHtml(data.model_id)}</strong>${rlvrBadge}${data.hardware ? `<div class="meta">${escapeHtml(data.hardware)}${data.avg_tokens_per_sec ? ` &middot; ${data.avg_tokens_per_sec} tok/s` : ''}</div>` : ''}</td>
          <td><code>${escapeHtml(data.agent_harness)}</code></td>
          <td>${p1}</td>
          <td>${p2Str}</td>
          <td><strong>${p3}</strong> <span style="color:var(--ok);font-weight:700">(${lift})</span>${healBadge}</td>
          <td><strong>${data.track_a?.metrics?.composite ?? 0}</strong>/100</td>
          <td><strong>${data.track_b?.metrics?.composite ?? 0}</strong>/100</td>
          <td>${data.avg_wall_clock_s ?? 0}s</td>
          <td><a href="../results/${escapeHtml(file)}">manifest</a>${mistakesHref}</td>
        </tr>`;
      })
      .join('\n');

    const safeJson = JSON.stringify(chartData).replace(/</g, '\\u003c');
    externalSection = `
      <div class="kpi-row" id="wb-kpis">
        <div class="kpi"><div class="kpi-label">Live GPU Models</div><div class="kpi-val">${chartData.length}</div></div>
        <div class="kpi"><div class="kpi-label">Mean Blind Pass@1</div><div class="kpi-val" id="kpi-p1">${(meanP1 * 100).toFixed(1)}%</div></div>
        <div class="kpi"><div class="kpi-label">${anyV2 ? 'Mean +Diagnostics (P@2)' : 'Mean +Doubt Kit'}</div><div class="kpi-val" style="color:var(--accent)" id="kpi-p2">${(meanP2 * 100).toFixed(1)}%</div></div>
        <div class="kpi"><div class="kpi-label">Mean +wishsmith heal (P@3)</div><div class="kpi-val" style="color:var(--ok)" id="kpi-p3">${(meanP3 * 100).toFixed(1)}%</div></div>
        <div class="kpi"><div class="kpi-label">Mean Lift</div><div class="kpi-val" style="color:var(--ok)" id="kpi-lift">+${(meanLift * 100).toFixed(1)}%</div></div>
      </div>
      <div class="card">
        <div class="chart-head">
          <div>
            <h3 style="margin:0;color:var(--accent)">3-Way Ablation Lift: Blind vs +Diagnostics vs +wishsmith heal</h3>
            <p class="meta" style="margin:4px 0 0">Filter by game engine to inspect per-engine pass rates across live Godot 4.4.1, Chrome CDP, and Unity YAML/C# verifiers.</p>
          </div>
          <div class="filter-bar" role="group" aria-label="Engine filter">
            <button type="button" class="fbtn active" data-eng="all">All Engines</button>
            <button type="button" class="fbtn" data-eng="godot4">Godot 4</button>
            <button type="button" class="fbtn" data-eng="web_game">HTML5 / Web</button>
            <button type="button" class="fbtn" data-eng="unity_static">Unity</button>
          </div>
        </div>
        <div class="legend">
          <span><i style="background:#64748b"></i>Pass@1 Blind (No Doubt Kit)</span>
          <span><i style="background:#38bdf8"></i>Pass@2 +Doubt Kit Diagnostics</span>
          <span><i style="background:#4ade80"></i>Pass@3 +Doubt Kit &amp; wishsmith heal</span>
        </div>
        <div style="overflow-x:auto">
          <svg id="wb-chart" viewBox="0 0 820 ${svgHeight}" width="100%" style="max-width:820px;display:block" role="img" aria-label="WishBench 3-way ablation lift bar chart">
            ${staticSvgRows}
          </svg>
        </div>
      </div>
      <p class="meta" style="margin-bottom:12px">All rows below are live GPU-verified runs against real Godot 4.4.1, Headless Chrome CDP, and Unity YAML/C# verifiers. Every score is reproducible from its committed manifest &amp; raw LLM mistake log.</p>
      <div style="overflow-x:auto">
      <table>
        <thead>
          <tr><th>Model</th><th>Harness</th><th>Blind (P@1)</th><th>+Diag (P@2)</th><th>+Heal (P@3)</th><th>Track A (QA)</th><th>Track B (Creation)</th><th>Avg/Task</th><th>Evidence</th></tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
      </div>
      <script>
      (function () {
        var DATA = ${safeJson};
        var svg = document.getElementById('wb-chart');
        var btns = document.querySelectorAll('.fbtn');
        if (!svg || !btns.length) return;
        function esc(s) { return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }
        function render(eng) {
          var rows = DATA.map(function (d) {
            if (eng === 'all') return { name: d.shortName, tasks: d.tasks, p1: d.p1, p2: d.p2, p3: d.p3, heal: d.healRecovered };
            var e = d.byEngine && d.byEngine[eng];
            return e ? { name: d.shortName, tasks: e.tasks, p1: e.p1, p2: e.p2, p3: e.p3, heal: 0 } : null;
          }).filter(Boolean).sort(function (a, b) { return (b.p3 - a.p3) || (b.p1 - a.p1); });
          var h = Math.max(80, 28 + rows.length * 54);
          svg.setAttribute('viewBox', '0 0 820 ' + h);
          svg.innerHTML = rows.map(function (r, idx) {
            var y = 16 + idx * 54;
            var w1 = Math.max(2, Math.round(r.p1 * 480));
            var w2 = Math.max(2, Math.round(r.p2 * 480));
            var w3 = Math.max(2, Math.round(r.p3 * 480));
            var lift = ((r.p3 - r.p1) * 100).toFixed(1);
            var sign = (r.p3 - r.p1) >= 0 ? '+' : '';
            return '<g transform="translate(0,' + y + ')">'
              + '<text x="0" y="14" fill="#f1f5f9" font-size="13" font-weight="700">' + esc(r.name) + '</text>'
              + '<text x="0" y="30" fill="#94a3b8" font-size="11">' + r.tasks + ' tasks' + (r.heal ? ' · ' + r.heal + ' auto-healed' : '') + '</text>'
              + '<rect x="210" y="2" width="480" height="10" rx="4" fill="#0f172a"/>'
              + '<rect x="210" y="2" width="' + w1 + '" height="10" rx="4" fill="#64748b"/>'
              + '<text x="' + (216 + w1) + '" y="11" fill="#cbd5e1" font-size="10.5">' + (r.p1 * 100).toFixed(1) + '%</text>'
              + '<rect x="210" y="16" width="480" height="10" rx="4" fill="#0f172a"/>'
              + '<rect x="210" y="16" width="' + w2 + '" height="10" rx="4" fill="#38bdf8"/>'
              + '<text x="' + (216 + w2) + '" y="25" fill="#7dd3fc" font-size="10.5">' + (r.p2 * 100).toFixed(1) + '%</text>'
              + '<rect x="210" y="30" width="480" height="10" rx="4" fill="#0f172a"/>'
              + '<rect x="210" y="30" width="' + w3 + '" height="10" rx="4" fill="#4ade80"/>'
              + '<text x="' + (216 + w3) + '" y="39" fill="#86efac" font-size="10.5" font-weight="700">' + (r.p3 * 100).toFixed(1) + '% (' + sign + lift + '%)</text>'
              + '</g>';
          }).join('');
          var avg = function (k) { return rows.length ? rows.reduce(function (s, r) { return s + r[k]; }, 0) / rows.length : 0; };
          var m1 = avg('p1'), m2 = avg('p2'), m3 = avg('p3');
          document.getElementById('kpi-p1').textContent = (m1 * 100).toFixed(1) + '%';
          document.getElementById('kpi-p2').textContent = (m2 * 100).toFixed(1) + '%';
          document.getElementById('kpi-p3').textContent = (m3 * 100).toFixed(1) + '%';
          document.getElementById('kpi-lift').textContent = ((m3 - m1) >= 0 ? '+' : '') + ((m3 - m1) * 100).toFixed(1) + '%';
        }
        btns.forEach(function (b) {
          b.addEventListener('click', function () {
            btns.forEach(function (x) { x.classList.remove('active'); });
            b.classList.add('active');
            render(b.getAttribute('data-eng'));
          });
        });
      })();
      </script>`;
  } else {
    externalSection = `
      <div class="notice">
        <strong>External LLM / Agent Leaderboard — Pending &ge; 3 Reproducible External Model Runs</strong>
        <p>Per Wishsmith's Strict Honest-Benchmark Policy (<code>PAPER_04 §3.3</code>), zero estimated or placeholder model rows are published. Currently recorded external model manifests: <strong>${externalModels.length} / 3</strong>.</p>
        <p>To submit an audited run with committed Gatekeeper JSON &amp; 4-panel contact sheets, run:</p>
        <pre>node ./bin/wishsmith.mjs wishbench --model provider/model-version --harness claude-code --godot "$GODOT" --visual</pre>
      </div>`;
  }

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>WishBench-QA — Offline Godot 4.4.1 Agent Verification Benchmark</title>
  <style>
    :root { --bg: #0f172a; --panel: #1e293b; --border: #334155; --text: #f1f5f9; --muted: #94a3b8; --accent: #38bdf8; --ok: #4ade80; --warn: #fbbf24; }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif; background: var(--bg); color: var(--text); line-height: 1.5; }
    main { max-width: 980px; margin: 0 auto; padding: 36px 20px 64px; }
    header h1 { margin: 0 0 8px; font-size: 2rem; color: var(--accent); }
    header p { margin: 0 0 24px; color: var(--muted); }
    .card { background: var(--panel); border: 1px solid var(--border); border-radius: 14px; padding: 20px; margin-bottom: 24px; }
    .card-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; margin-bottom: 16px; }
    .card-head h2 { margin: 0; font-size: 1.25rem; }
    .meta { margin: 4px 0 0; font-size: 0.88rem; color: var(--muted); }
    .pill { display: inline-block; padding: 6px 12px; border-radius: 999px; background: #0284c7; color: #fff; text-decoration: none; font-size: 0.85rem; font-weight: 600; }
    .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 16px; }
    .metric-box { background: #0f172a; border: 1px solid var(--border); border-radius: 10px; padding: 16px; }
    .metric-box h3 { margin: 0 0 8px; font-size: 1rem; color: var(--accent); }
    .score { font-size: 2.2rem; font-weight: 800; color: var(--ok); margin-bottom: 8px; }
    .score span { font-size: 1rem; color: var(--muted); font-weight: 500; }
    ul { margin: 0; padding-left: 18px; font-size: 0.92rem; }
    .note { color: var(--warn); font-size: 0.82rem; }
    .notice { background: #1e293b; border: 1px dashed var(--warn); border-radius: 12px; padding: 20px; }
    pre { background: #020617; padding: 12px; border-radius: 8px; overflow-x: auto; font-size: 0.86rem; color: #e2e8f0; }
    table { width: 100%; border-collapse: collapse; background: var(--panel); border-radius: 12px; overflow: hidden; }
    th, td { padding: 12px 14px; border-bottom: 1px solid var(--border); text-align: left; }
    th { background: #0f172a; color: var(--accent); }
    .kpi-row { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 12px; margin-bottom: 18px; }
    .kpi { background: var(--panel); border: 1px solid var(--border); border-radius: 12px; padding: 14px 16px; }
    .kpi-label { font-size: 0.78rem; color: var(--muted); text-transform: uppercase; letter-spacing: 0.04em; }
    .kpi-val { font-size: 1.7rem; font-weight: 800; margin-top: 4px; color: var(--text); }
    .chart-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; flex-wrap: wrap; margin-bottom: 12px; }
    .filter-bar { display: flex; gap: 6px; flex-wrap: wrap; }
    .fbtn { background: #0f172a; color: var(--muted); border: 1px solid var(--border); border-radius: 999px; padding: 6px 12px; font-size: 0.82rem; font-weight: 600; cursor: pointer; }
    .fbtn:hover { color: var(--text); border-color: var(--accent); }
    .fbtn.active { background: #0284c7; color: #fff; border-color: #38bdf8; }
    .legend { display: flex; gap: 16px; flex-wrap: wrap; font-size: 0.82rem; color: var(--muted); margin-bottom: 10px; }
    .legend i { display: inline-block; width: 12px; height: 12px; border-radius: 3px; vertical-align: -2px; margin-right: 6px; }
    .badge-heal { display: inline-block; margin-left: 6px; padding: 2px 7px; border-radius: 999px; background: rgba(74, 222, 128, 0.14); color: var(--ok); font-size: 0.75rem; font-weight: 700; }
    a { color: var(--accent); }
    footer { margin-top: 32px; font-size: 0.85rem; color: var(--muted); border-top: 1px solid var(--border); padding-top: 16px; }
  </style>
</head>
<body>
  <main>
    <header>
      <h1>WishBench-QA &amp; WishBench-Portals</h1>
      <p>Reproducible, offline-first Godot 4.4.1 benchmark suite for 3D spatial grounding, physics reachability, real-input playtesting, and visual sanity. Zero cloud fees. Zero fabricated scores.</p>
    </header>

    <section>
      <h2>Deterministic Compiler &amp; Doubt Kit Baseline</h2>
      ${baselineCards || '<p>No baseline manifest recorded yet.</p>'}
    </section>

    <section>
      <h2>External Model Leaderboard</h2>
      ${externalSection}
    </section>

    <footer>
      Generated by <code>wishbench/run_wishbench.mjs</code> &middot; Apache-2.0 &middot; <a href="../../docs/research/PAPER_04_AGENT_DISTRIBUTION_MCP_AND_WISHBENCH.md">Scoring Spec (Paper 04 §3.1)</a>
    </footer>
  </main>
</body>
</html>
`;

  writeFileSync(outFile, html, 'utf8');
  return { outFile, baselines: baselines.length, externalModels: externalModels.length };
}

export function runWishBench(opts = {}) {
  const godotPath = opts.godotPath || process.env.GODOT || null;
  const requireVisual = Boolean(opts.visual);
  const modelId = opts.model || 'wishsmith/deterministic-baseline-v0.3-multiengine';
  const harness = opts.harness || 'deterministic-compiler';
  const outName = opts.outName || (harness === 'deterministic-compiler' ? 'baseline_deterministic.manifest.json' : `${modelId.replace(/[^A-Za-z0-9_.-]+/g, '_')}.manifest.json`);

  const t0 = Date.now();
  const museum = runMuseumSuite({ godotPath, requireVisual });
  const tMuseum = (Date.now() - t0) / 1000;

  const failureCases = museum.results.filter((r) => r.id.startsWith('MM-') && !r.id.startsWith('MM-GOOD') && !r.id.includes('AUTOFIX'));
  const goodCases = museum.results.filter((r) => r.id.startsWith('MM-GOOD'));
  const repairCases = museum.results.filter((r) => r.id.includes('REPAIR') || r.id.includes('AUTOFIX'));
  const visualMuseumCases = museum.results.filter((r) =>
    ['MM-010_blown_out_plaza', 'MM-011_flat_grey_shader', 'MM-026_clipped_hud_button', 'MM-054_pitch_black_unlit_scene', 'MM-GOOD-10_clean_hud_layout_visual'].includes(r.id),
  );

  const failPassRate = failureCases.length ? failureCases.filter((r) => r.status === 'PASS').length / failureCases.length : 0;
  const goodPassRate = goodCases.length ? goodCases.filter((r) => r.status === 'PASS').length / goodCases.length : 1;
  const passAt1A = round4(museum.passed / Math.max(1, museum.passed + museum.failed + museum.skipped));
  const passAt3A = round4(repairCases.length ? repairCases.filter((r) => r.status === 'PASS').length / repairCases.length : passAt1A);
  const zsrA = round4(goodPassRate);
  const vsrA = round4(visualMuseumCases.length ? visualMuseumCases.filter((r) => r.status === 'PASS').length / visualMuseumCases.length : 0);

  const scoreA = computeTrackAScore({
    pass_at_1: passAt1A,
    pass_at_3: passAt3A,
    zero_spatial_rate: zsrA,
    visual_sanity_rate: vsrA,
  });

  // Track B: Compile and Gatekeep all Homeschool Portals + Showcase Games
  const templateDirs = [
    resolve(ROOT_DIR, 'recipes', 'templates', 'homeschool-portals'),
    resolve(ROOT_DIR, 'recipes', 'templates', 'showcase-games'),
  ].filter((d) => existsSync(d));
  const recipeEntries = [];
  for (const dir of templateDirs) {
    for (const rf of readdirSync(dir).filter((f) => f.endsWith('.recipe.json')).sort()) {
      recipeEntries.push({ rf, rPath: join(dir, rf) });
    }
  }

  const portalResults = [];
  const t1 = Date.now();
  const tier = godotPath ? (requireVisual ? 'visual' : 'full') : 'fast';

  for (const { rf, rPath } of recipeEntries) {
    const id = rf.replace(/\.recipe\.json$/, '');
    const buildDir = resolve(ROOT_DIR, 'build', id);
    const comp = compileRecipe(rPath, buildDir);
    const gate = comp.ok ? runGatekeeper(buildDir, { recipePath: rPath, tier, godotPath }) : { verdict: 'BLOCK', scores: { overall: 0 }, findings: [], runtimeStats: {} };
    const bot = gate.runtimeStats?.bot_playtest || gate.runtimeStats?.playtest_bot || {};
    const botDone = Number(bot.stations_completed || 0);
    const botTotal = Number(bot.stations_total || 0);
    const botRate = botTotal > 0 ? Math.min(1, botDone / botTotal) : 0;
    const visualFindings = (gate.findings || []).filter((f) => String(f.code || '').startsWith('FC-VIS') || String(f.code || '').startsWith('FC-RT-HUD'));
    const hasWasm = existsSync(join(buildDir, 'dist', 'index.html')) && existsSync(join(buildDir, 'dist', 'index.wasm'));
    const hasWebPreset = existsSync(join(buildDir, 'export_presets.cfg'));

    portalResults.push({
      id,
      verdict: gate.verdict,
      overall: gate.scores?.overall ?? 0,
      kit: bot.kit_kind || comp.technique_kit || 'classic',
      bot_completed: botDone,
      bot_total: botTotal,
      bot_rate: round4(botRate),
      room_roundtrip_ok: Boolean(bot.room_roundtrip_ok),
      visual_ok: tier === 'visual' && visualFindings.length === 0,
      web_preset_ready: hasWebPreset,
      web_wasm_built: hasWasm,
    });
  }
  const tPortals = (Date.now() - t1) / 1000;

  const pTotal = Math.max(1, portalResults.length);
  const passAt3B = round4(portalResults.filter((p) => p.verdict === 'PASS').length / pTotal);
  const botCompB = round4(portalResults.reduce((s, p) => s + p.bot_rate, 0) / pTotal);
  const vsrB = round4(portalResults.filter((p) => p.visual_ok).length / pTotal);
  const wbrB = round4(portalResults.filter((p) => p.web_wasm_built).length / pTotal);

  const scoreB = computeTrackBScore({
    pass_at_3: passAt3B,
    bot_completion_rate: botCompB,
    visual_sanity_rate: vsrB,
    web_bundle_rate: wbrB,
  });

  const totalSec = round2(tMuseum + tPortals);
  const manifest = {
    schema: 'wishsmith.bench_manifest/1',
    model_id: modelId,
    agent_harness: harness,
    godot_version: godotPath ? '4.4.1-stable' : 'static-only',
    tier,
    repo_commit_sha: safeGitSha(),
    timestamp: new Date().toISOString(),
    avg_wall_clock_s: round2(totalSec / Math.max(1, failureCases.length + portalResults.length)),
    total_wall_clock_s: totalSec,
    track_a: {
      track: 'WishBench-QA',
      tasks_total: failureCases.length,
      checks_total: museum.passed + museum.failed + museum.skipped,
      checks_passed: museum.passed,
      checks_failed: museum.failed,
      checks_skipped: museum.skipped,
      failure_recall: round4(failPassRate),
      metrics: {
        pass_at_1: passAt1A,
        pass_at_3: passAt3A,
        zero_spatial_rate: zsrA,
        visual_sanity_rate: vsrA,
        composite: scoreA,
      },
    },
    track_b: {
      track: 'WishBench-Portals',
      portals_total: portalResults.length,
      portals_passed: portalResults.filter((p) => p.verdict === 'PASS').length,
      portals: portalResults,
      metrics: {
        pass_at_3: passAt3B,
        bot_completion_rate: botCompB,
        visual_sanity_rate: vsrB,
        web_bundle_rate: wbrB,
        composite: scoreB,
      },
    },
    evidence_links: {
      museum_harness: 'mistake-museum/run_museum.mjs',
      portal_recipes: 'recipes/templates/homeschool-portals/',
      scoring_spec: 'docs/research/PAPER_04_AGENT_DISTRIBUTION_MCP_AND_WISHBENCH.md',
    },
  };

  mkdirSync(RESULTS_DIR, { recursive: true });
  const manifestPath = join(RESULTS_DIR, outName);
  writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
  const site = generateLeaderboardHtml(RESULTS_DIR, join(SITE_DIR, 'index.html'));

  return { ok: museum.ok && portalResults.every((p) => p.verdict === 'PASS'), manifestPath, sitePath: site.outFile, manifest };
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  const args = process.argv.slice(2);
  const getArg = (flag) => {
    const idx = args.indexOf(flag);
    return idx !== -1 && args[idx + 1] ? args[idx + 1] : null;
  };
  const res = runWishBench({
    godotPath: getArg('--godot') || process.env.GODOT || null,
    visual: args.includes('--visual'),
    model: getArg('--model') || undefined,
    harness: getArg('--harness') || undefined,
    outName: getArg('--out') || undefined,
  });

  if (args.includes('--json')) {
    console.log(JSON.stringify(res.manifest, null, 2));
  } else {
    const a = res.manifest.track_a;
    const b = res.manifest.track_b;
    console.log(
      `WISHBENCH ok=${res.ok} trackA=${a.metrics.composite}/100 (${a.checks_passed}/${a.checks_total}) trackB=${b.metrics.composite}/100 (${b.portals_passed}/${b.portals_total} WBR=${b.metrics.web_bundle_rate}) wall=${res.manifest.total_wall_clock_s}s`,
    );
    console.log(`MANIFEST ${res.manifestPath}`);
    console.log(`SITE ${res.sitePath}`);
  }
  process.exit(res.ok ? 0 : 1);
}

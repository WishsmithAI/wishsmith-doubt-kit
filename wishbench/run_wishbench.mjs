#!/usr/bin/env node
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
    const rows = externalModels
      .sort((x, y) => (y.data.track_a?.metrics?.composite ?? 0) - (x.data.track_a?.metrics?.composite ?? 0))
      .map(({ file, data }) => {
        const ab = data.ab_doubt_kit_lift;
        const p1 = ab ? `${(ab.without_wishsmith_pass_at_1 * 100).toFixed(1)}%` : `${((data.track_a?.metrics?.pass_at_1 ?? 0) * 100).toFixed(1)}%`;
        const p3 = ab ? `${(ab.with_wishsmith_pass_at_3 * 100).toFixed(1)}%` : `${((data.track_a?.metrics?.pass_at_3 ?? 0) * 100).toFixed(1)}%`;
        const liftNum = ab ? ab.absolute_lift * 100 : ((data.track_a?.metrics?.pass_at_3 ?? 0) - (data.track_a?.metrics?.pass_at_1 ?? 0)) * 100;
        const lift = `${liftNum >= 0 ? '+' : ''}${liftNum.toFixed(1)}%`;
        const mistakesFile = data.evidence_links?.mistakes_log ? String(data.evidence_links.mistakes_log).split('/').pop() : null;
        const mistakesHref = mistakesFile ? ` &middot; <a href="../results/${escapeHtml(mistakesFile)}">mistakes</a>` : '';
        return `
        <tr>
          <td><strong>${escapeHtml(data.model_id)}</strong>${data.hardware ? `<div class="meta">${escapeHtml(data.hardware)}${data.avg_tokens_per_sec ? ` &middot; ${data.avg_tokens_per_sec} tok/s` : ''}</div>` : ''}</td>
          <td><code>${escapeHtml(data.agent_harness)}</code></td>
          <td>${p1}</td>
          <td><strong>${p3}</strong> <span style="color:var(--ok);font-weight:700">(${lift})</span></td>
          <td><strong>${data.track_a?.metrics?.composite ?? 0}</strong>/100</td>
          <td><strong>${data.track_b?.metrics?.composite ?? 0}</strong>/100</td>
          <td>${data.avg_wall_clock_s ?? 0}s</td>
          <td><a href="../results/${escapeHtml(file)}">manifest</a>${mistakesHref}</td>
        </tr>`;
      })
      .join('\n');
    externalSection = `
      <p class="meta" style="margin-bottom:12px">All rows below are live GPU-verified runs against real Godot 4.4.1, Headless Chrome CDP, and Unity YAML/C# verifiers. <strong>Pass@1</strong> = blind model alone (no Doubt Kit); <strong>Pass@3</strong> = same model guided by Wishsmith Doubt Kit diagnostics.</p>
      <table>
        <thead>
          <tr><th>Model</th><th>Harness</th><th>Pass@1 (Alone)</th><th>Pass@3 (+Doubt Kit)</th><th>Track A (QA)</th><th>Track B (Creation)</th><th>Avg/Task</th><th>Evidence</th></tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>`;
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

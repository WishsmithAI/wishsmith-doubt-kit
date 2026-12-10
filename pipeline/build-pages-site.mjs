#!/usr/bin/env node
// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * Wishsmith AI — Zero-Dep Static GitHub Pages Showcase Builder
 * Emits a 100% static, offline-ready site containing:
 *   - index.html (Landing Hub)
 *   - museum/CATALOG.html (132-check searchable Mistake Museum)
 *   - wishbench/site/index.html + wishbench/results/*.json (Honest WishBench Leaderboard)
 *   - demos/heal-report.html (Live Before/After wishsmith heal Diagnostic Studio report)
 *   - games/<id>/ (All 6 compiled --target web recipe games + 2 standalone HTML5/WebGL games)
 */
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { runHealLoop } from '../doubt-kit/heal/cli.mjs';
import { generateMuseumCatalog } from '../mistake-museum/generate_catalog.mjs';
import { compileWebRecipe } from '../recipes/compiler/compile_web.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = resolve(__dirname, '..');

function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function buildPagesSite(outDir) {
  const absOut = resolve(outDir || join(ROOT_DIR, 'dist-pages'));
  rmSync(absOut, { recursive: true, force: true });
  mkdirSync(join(absOut, 'museum'), { recursive: true });
  mkdirSync(join(absOut, 'demos'), { recursive: true });
  mkdirSync(join(absOut, 'games'), { recursive: true });
  mkdirSync(join(absOut, 'wishbench'), { recursive: true });
  mkdirSync(join(absOut, 'studio'), { recursive: true });

  // 0. Unified 3D Wishsmith Studio (6 Instant 3D Worlds + Live AI Co-Player + Apache-2.0 Kokoro Voice Bank + Auto-Backup Snapshots!)
  const studioHtmlSrc = join(ROOT_DIR, 'studio', 'index.html');
  if (existsSync(studioHtmlSrc)) {
    cpSync(studioHtmlSrc, join(absOut, 'studio', 'index.html'));
  }
  const studioVoicesSrc = join(ROOT_DIR, 'studio', 'voices');
  if (existsSync(studioVoicesSrc)) {
    cpSync(studioVoicesSrc, join(absOut, 'studio', 'voices'), { recursive: true });
  }

  // 1. Fresh Mistake Museum Catalog
  const cat = generateMuseumCatalog(join(ROOT_DIR, 'mistake-museum'));
  cpSync(cat.htmlPath, join(absOut, 'museum', 'CATALOG.html'));

  // 2. WishBench Honest Leaderboard Site + Manifests
  const resultsSrc = join(ROOT_DIR, 'wishbench', 'results');
  const extManifests = existsSync(resultsSrc)
    ? readdirSync(resultsSrc)
        .filter((f) => f.endsWith('.manifest.json'))
        .map((f) => JSON.parse(readFileSync(join(resultsSrc, f), 'utf8')))
        .filter((d) => d?.schema === 'wishsmith.bench_manifest/1' && d.agent_harness !== 'deterministic-compiler')
    : [];
  const avgExt = (fn) => (extManifests.length ? extManifests.reduce((s, d) => s + Number(fn(d) || 0), 0) / extManifests.length : 0);
  const meanBlindPct = (avgExt((d) => d.ab_doubt_kit_lift?.without_wishsmith_pass_at_1) * 100).toFixed(1);
  const meanHealPct = (avgExt((d) => d.ab_doubt_kit_lift?.with_wishsmith_pass_at_3) * 100).toFixed(1);
  const meanLiftPct = (avgExt((d) => d.ab_doubt_kit_lift?.absolute_lift) * 100).toFixed(1);
  const gdManifests = extManifests.filter((d) => d.ab_doubt_kit_lift?.by_engine?.godot4);
  const meanGdLiftPct = gdManifests.length
    ? (
        (gdManifests.reduce(
          (s, d) =>
            s +
            (Number(d.ab_doubt_kit_lift.by_engine.godot4.pass_at_3 || 0) -
              Number(d.ab_doubt_kit_lift.by_engine.godot4.pass_at_1 || 0)),
          0,
        ) /
          gdManifests.length) *
        100
      ).toFixed(1)
    : meanLiftPct;
  cpSync(join(ROOT_DIR, 'wishbench', 'site'), join(absOut, 'wishbench', 'site'), { recursive: true });
  cpSync(resultsSrc, join(absOut, 'wishbench', 'results'), { recursive: true });

  // 3. Live Before/After wishsmith heal Diagnostic Studio Demo Report
  const tmpHeal = mkdtempSync(join(tmpdir(), 'ws-pages-heal-'));
  let healSummary = 'BLOCK 65/100 -> PASS 100/100';
  try {
    cpSync(join(ROOT_DIR, 'mistake-museum', 'broken-game-fixture'), tmpHeal, { recursive: true });
    const h = runHealLoop(tmpHeal, { tier: 'fast', apply: true, reportPath: join(absOut, 'demos', 'heal-report.html') });
    healSummary = `${h.before.verdict} ${h.before.overall}/100 -> ${h.after.verdict} ${h.after.overall}/100 (${h.fixesApplied} deterministic fixes)`;
  } finally {
    rmSync(tmpHeal, { recursive: true, force: true });
  }

  // 4. Compile all 6 wishsmith.recipe/2 games into instant playable offline HTML5 builds
  const games = [];
  const recipeDirs = [
    { dir: join(ROOT_DIR, 'recipes', 'templates', 'homeschool-portals'), badge: 'Homeschool Portal' },
    { dir: join(ROOT_DIR, 'recipes', 'templates', 'showcase-games'), badge: 'Showcase Game' },
  ];
  for (const { dir, badge } of recipeDirs) {
    if (!existsSync(dir)) continue;
    for (const f of readdirSync(dir).filter((x) => x.endsWith('.recipe.json')).sort()) {
      const rPath = join(dir, f);
      const id = f.replace(/\.recipe\.json$/, '');
      const raw = JSON.parse(readFileSync(rPath, 'utf8'));
      const dst = join(absOut, 'games', id);
      const comp = compileWebRecipe(rPath, dst);
      if (comp.ok) {
        games.push({
          id,
          title: raw.game?.title || id,
          badge,
          kit: raw.technique_kit?.kind || 'classic',
          href: `./games/${id}/index.html`,
        });
      }
    }
  }

  // 5. Copy standalone HTML5 / WebGL games
  const webGamesDir = join(ROOT_DIR, 'recipes', 'templates', 'web-games');
  if (existsSync(webGamesDir)) {
    for (const d of readdirSync(webGamesDir, { withFileTypes: true }).filter((x) => x.isDirectory()).sort((a, b) => a.name.localeCompare(b.name))) {
      cpSync(join(webGamesDir, d.name), join(absOut, 'games', d.name), { recursive: true });
      games.push({
        id: d.name,
        title: d.name.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()).replace(/\bWebgl\b/g, 'WebGL'),
        badge: d.name.includes('webgl') ? 'WebGL 3D' : 'Canvas 2D',
        kit: 'standalone_web',
        href: `./games/${d.name}/index.html`,
      });
    }
  }

  // 6. Generate zero-CDN GitHub Pages Hub index.html
  const pkg = JSON.parse(readFileSync(join(ROOT_DIR, 'package.json'), 'utf8'));
  const gameCards = games
    .map(
      (g) => `
      <a class="game-card" href="${esc(g.href)}">
        <span class="pill">${esc(g.badge)} &middot; ${esc(g.kit)}</span>
        <h3>${esc(g.title)}</h3>
        <span class="play">Play Instant HTML5 &rarr;</span>
      </a>`,
    )
    .join('\n');

  const indexHtml = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Wishsmith AI Doubt Kit (v${esc(pkg.version)}) — Multi-Engine Game QA & Mistake Museum</title>
  <style>
    :root { --bg:#0b1120; --surface:#111827; --surface2:#1e293b; --border:#283548; --text:#f1f5f9; --muted:#94a3b8; --accent:#38bdf8; --ok:#22c55e; }
    * { box-sizing:border-box; }
    body { margin:0; padding:32px 20px 64px; background:var(--bg); color:var(--text); font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif; line-height:1.55; }
    .wrap { max-width:1160px; margin:0 auto; display:flex; flex-direction:column; gap:26px; }
    .hero { background:linear-gradient(135deg,#111827 0%,#172554 60%,#1e1b4b 100%); border:1px solid var(--border); border-radius:18px; padding:32px; }
    .tag { font-size:12px; font-weight:700; text-transform:uppercase; letter-spacing:0.12em; color:var(--accent); }
    h1 { margin:6px 0 10px; font-size:32px; letter-spacing:-0.02em; }
    .sub { color:#cbd5e1; max-width:780px; margin:0 0 20px; font-size:15px; }
    .cta-row { display:flex; flex-wrap:wrap; gap:10px; }
    .btn { display:inline-block; text-decoration:none; font-weight:700; font-size:14px; padding:10px 18px; border-radius:10px; border:1px solid var(--border); background:var(--surface2); color:var(--text); }
    .btn.primary { background:#0284c7; border-color:#38bdf8; color:#fff; }
    .btn:hover { filter:brightness(1.12); }
    .grid-3 { display:grid; grid-template-columns:repeat(auto-fit,minmax(280px,1fr)); gap:16px; }
    .card { background:var(--surface); border:1px solid var(--border); border-radius:14px; padding:20px 22px; text-decoration:none; color:var(--text); display:flex; flex-direction:column; gap:8px; }
    .card:hover { border-color:var(--accent); }
    .card h2 { margin:0; font-size:18px; }
    .card p { margin:0; color:var(--muted); font-size:13px; }
    .card .link { margin-top:auto; padding-top:8px; color:var(--accent); font-weight:700; font-size:13px; }
    .section-title { margin:6px 0 0; font-size:20px; }
    .games-grid { display:grid; grid-template-columns:repeat(auto-fit,minmax(250px,1fr)); gap:14px; }
    .game-card { background:var(--surface); border:1px solid var(--border); border-radius:12px; padding:16px 18px; text-decoration:none; color:var(--text); display:flex; flex-direction:column; gap:8px; }
    .game-card:hover { border-color:var(--ok); }
    .game-card h3 { margin:0; font-size:16px; }
    .pill { display:inline-block; width:fit-content; font-size:11px; font-weight:700; padding:2px 9px; border-radius:99px; background:var(--surface2); color:#7dd3fc; }
    .play { margin-top:auto; color:#86efac; font-weight:700; font-size:13px; }
    .footer { text-align:center; color:var(--muted); font-size:12px; margin-top:12px; }
  </style>
</head>
<body>
  <div class="wrap">
    <header class="hero">
      <div class="tag">Wishsmith AI &middot; v${esc(pkg.version)} &middot; Zero-Fee &middot; Zero-Dep &middot; Offline-First</div>
      <h1>Multi-Engine Game QA, Self-Healing &amp; Mistake Museum</h1>
      <p class="sub">
        Deterministic static + live runtime verification, auto-repair, <strong>VLM Visual Playtest Judge</strong>, <strong>12-tool stdio MCP</strong>,
        and our <strong>3D Wishsmith Studio</strong> with live AI Co-Player &amp; auto-backup snapshots for <strong>Godot 4</strong>,
        <strong>HTML5 / WebGL / Three.js</strong> (live Chrome CDP), <strong>Unity</strong> (100% offline YAML/C#), and <strong>glTF 2.0 / GLB</strong> assets.
      </p>
      <div class="cta-row">
        <a class="btn primary" href="./studio/index.html">Launch 3D Wishsmith Studio &rarr;</a>
        <a class="btn" href="./wishbench/site/index.html">View ${extManifests.length}-Model WishBench Leaderboard</a>
        <a class="btn" href="./museum/CATALOG.html">Explore ${cat.total}-Check Mistake Museum</a>
        <a class="btn" href="./demos/heal-report.html">Inspect Live Self-Heal Report</a>
      </div>
    </header>

    <section class="grid-3">
      <a class="card" href="./studio/index.html">
        <span class="pill">NEW: Interactive 3D Studio + AI Co-Player</span>
        <h2>Wishsmith Studio (60s Magic)</h2>
        <p>Type a wish or play 6 instant 3D worlds with keyboard, mouse, or <strong>USB / Bluetooth Gamepad</strong> (Mini-Golf, Sky Platformer, Kart Race vs AI Rival, Mansion/Castle/Lighthouse Builder, Animal Sanctuary, Party Arena), <strong>36 OS-native Neural Voice / clean-room WebAudio formant synthesis Opus voices</strong>, live AI building, auto-backup snapshots, and a zero-dep <strong>browser .GLB Inspector</strong>.</p>
        <span class="link">Launch Live 3D Studio Now &rarr;</span>
      </a>
      <a class="card" href="./museum/CATALOG.html">
        <span class="pill">${cat.total} Live Automated Checks</span>
        <h2>The Mistake Museum</h2>
        <p>${cat.failures} failure traps, ${cat.knownGood} false-positive guards, and ${cat.autofixes} closed-loop auto-fix proofs across Godot 4, HTML5/WebGL, Unity, GLB, PNG/WAV, and Recipes.</p>
        <span class="link">Open Interactive Searchable Catalog &rarr;</span>
      </a>
      <a class="card" href="./demos/heal-report.html">
        <span class="pill">Offline HTML Diagnostic Studio</span>
        <h2>One-Command Self-Healing</h2>
        <p>Live <code>wishsmith heal</code> output on our multi-bug chaos fixture: <strong>${esc(healSummary)}</strong> with 6-axis score deltas &amp; copyable AI repair prompts.</p>
        <span class="link">Inspect Before/After Studio Report &rarr;</span>
      </a>
      <a class="card" href="./wishbench/site/index.html">
        <span class="pill">${extManifests.length >= 3 ? `LIVE: ${extManifests.length} GPU-Verified LLMs` : 'Honest Reproducible Benchmark'}</span>
        <h2>WishBench-QA &amp; Portals</h2>
        <p>${extManifests.length >= 3 ? `Live Colab GPU 3-way ablation leaderboard across ${extManifests.length} open-source coding LLMs proving <strong>${meanBlindPct}% &rarr; ${meanHealPct}% (+${meanLiftPct}% mean lift; +${meanGdLiftPct}% on Godot 4)</strong>, plus deterministic 100/100 baseline.` : `Reproducible deterministic baseline (Track A: 100/100 across ${cat.total} checks) with strict anti-gaming gating requiring &ge; 3 external model manifests.`}</p>
        <span class="link">Open Live WishBench Leaderboard &rarr;</span>
      </a>
    </section>

    <h2 class="section-title">Play ${games.length} Zero-Install Offline HTML5 Games (Zero Tracking &middot; Zero Ads)</h2>
    <section class="games-grid">
      ${gameCards}
    </section>

    <h2 class="section-title">Wishsmith AI Open-Source Ecosystem</h2>
    <section class="games-grid">
      <a class="game-card" href="https://github.com/WishsmithAI/wishsmith-pantry">
        <span class="pill">CC0 + MIT Dual-Physics Smart GLBs</span>
        <h3>wishsmith-pantry</h3>
        <span class="play">643/643 GLBs + 8 Range-206 Packs &rarr;</span>
      </a>
      <a class="game-card" href="https://wishsmithai.github.io/wishsmith-arcade/">
        <span class="pill">v3.0.0 &middot; 40 Genre Kits &middot; 130 Games</span>
        <h3>wishsmith-arcade</h3>
        <span class="play">Play 260 Verified Web + Godot 4 Builds (138 FPS) &rarr;</span>
      </a>
      <a class="game-card" href="https://github.com/WishsmithAI/wishsmith-passport">
        <span class="pill">v3.9.0 &middot; Range-206 Co-Op &amp; #room= Multiplayer</span>
        <h3>wishsmith-passport</h3>
        <span class="play">42/42 Suites, RFC 6902 Patch, 6 Verbs &amp; 36 Voices &rarr;</span>
      </a>
      <a class="game-card" href="https://github.com/WishsmithAI/wishsmith-gamecoder/releases/tag/v0.5.0">
        <span class="pill">v0.5.0 &middot; 100% Apache-2.0 Edge GGUFs (1.03–1.93 GiB)</span>
        <h3>wishsmith-gamecoder</h3>
        <span class="play">Download 4B-v0.5 (90.0% Record) &amp; Qwen3.5-2B v1.1 &rarr;</span>
      </a>
    </section>

    <footer class="footer">
      Built by Wishsmith AI (Apache-2.0 Code &middot; CC0-1.0 Asset Pantry) &middot; 100% static HTML with zero tracking, zero cookies, and zero external CDNs.
    </footer>
  </div>
</body>
</html>
`;

  writeFileSync(join(absOut, 'index.html'), indexHtml, 'utf8');
  writeFileSync(join(absOut, '.nojekyll'), '\n', 'utf8');

  return { ok: true, outDir: absOut, catalogChecks: cat.total, gamesBuilt: games.length };
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  const args = process.argv.slice(2);
  let outDir = null;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--out' && args[i + 1]) outDir = args[++i];
  }
  const res = buildPagesSite(outDir);
  console.log(`PAGES_BUILD ok checks=${res.catalogChecks} games=${res.gamesBuilt} out=${res.outDir}`);
}

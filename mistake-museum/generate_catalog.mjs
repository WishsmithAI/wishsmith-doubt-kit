#!/usr/bin/env node
/**
 * Wishsmith AI — Searchable Offline Mistake Museum Encyclopedia Generator
 * Scans known-failures/, known-good/, and live auto-fix tests to emit:
 *   - mistake-museum/CATALOG.html (zero-dependency offline interactive catalog)
 *   - mistake-museum/CATALOG.md   (clean GitHub Markdown reference table)
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const KNOWN_DIR = resolve(__dirname, 'known-failures');
const KNOWN_GOOD_DIR = resolve(__dirname, 'known-good');
const RUN_MUSEUM_PATH = resolve(__dirname, 'run_museum.mjs');

function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function classifyEngine(kind, expectedCode = '') {
  if (kind === 'web' || String(expectedCode).startsWith('FC-WEB') || String(expectedCode).startsWith('FC-PRIV')) return 'web';
  if (kind === 'unity' || String(expectedCode).startsWith('FC-UNI')) return 'unity';
  if (kind === 'pantry' || String(expectedCode).startsWith('FC-GLB')) return 'pantry';
  if (kind === 'recipe' || String(expectedCode).startsWith('RC-')) return 'recipe';
  return 'godot4';
}

const ENGINE_DISPLAY = {
  godot4: 'Godot 4',
  web: 'HTML5 / WebGL',
  unity: 'Unity (Offline)',
  pantry: 'GLB Pantry',
  recipe: 'Recipe Schema',
  autofix: 'Auto-Fix / E2E',
};

function extractAutofixIds() {
  if (!existsSync(RUN_MUSEUM_PATH)) return [];
  const src = readFileSync(RUN_MUSEUM_PATH, 'utf8');
  const ids = new Set();
  const re = /'((?:MM-[A-Z0-9-]+_(?:AUTOFIX|OVERSIZED)_[A-Z0-9_]+)|(?:CHAOS_BROKEN_FIXTURE_[A-Z0-9_]+)|(?:HEAL_[A-Z0-9_]+)|(?:COMPILE_WEB_[A-Z0-9_]+))'/g;
  let m;
  while ((m = re.exec(src)) !== null) {
    ids.add(m[1]);
  }
  return [...ids].map((id) => ({
    id,
    title: id.startsWith('CHAOS_')
      ? `Multi-bug chaos fixture end-to-end check (${id})`
      : id.startsWith('HEAL_')
        ? `One-command wishsmith heal closed-loop verification (${id})`
        : id.startsWith('COMPILE_WEB_')
          ? `Dual-target --target web recipe compilation + live CDP input verification (${id})`
          : id.includes('OVERSIZED_WAV')
            ? `Ephemeral >5 MB uncompressed WAV detection proof (${id})`
            : `Live deterministic auto-fix & post-check proof (${id})`,
    category: 'autofix',
    engine: id.includes('UNI') ? 'unity' : id.includes('WEB') || id.includes('WAV') ? 'web' : 'godot4',
    expectedCode: id.includes('DETECT') ? 'MULTI_CODE_DETECT' : id.includes('WAV') ? 'FC-AUDIO-01' : 'AUTOFIX_PASS',
    autoFixable: !id.includes('DETECT') && !id.includes('WAV') && !id.startsWith('COMPILE_'),
    runtimeTier: id.includes('STATICBODY') || id.includes('REPAIR') || id.includes('TABLE') || id.includes('E2E') || id.includes('HUD') || id.includes('CANVAS') ? 'runtime' : 'static',
  }));
}

export function collectMuseumCatalog() {
  const entries = [];

  if (existsSync(KNOWN_DIR)) {
    const dirs = readdirSync(KNOWN_DIR, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name)
      .sort();
    for (const d of dirs) {
      const p = join(KNOWN_DIR, d, 'case.json');
      if (!existsSync(p)) continue;
      const meta = JSON.parse(readFileSync(p, 'utf8'));
      entries.push({
        id: meta.id || d,
        title: meta.title || d,
        category: 'failure',
        kind: meta.kind || 'project',
        engine: classifyEngine(meta.kind, meta.expectedCode),
        expectedCode: meta.expectedCode || 'UNKNOWN',
        autoFixable: Boolean(meta.autoFixable),
        runtimeTier: meta.requiresVisual ? 'visual' : meta.requiresBrowser ? 'browser' : meta.requiresGodot ? 'godot-rt' : 'static',
        folder: `known-failures/${d}`,
      });
    }
  }

  if (existsSync(KNOWN_GOOD_DIR)) {
    const dirs = readdirSync(KNOWN_GOOD_DIR, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name)
      .sort();
    for (const d of dirs) {
      const p = join(KNOWN_GOOD_DIR, d, 'case.json');
      if (!existsSync(p)) continue;
      const meta = JSON.parse(readFileSync(p, 'utf8'));
      entries.push({
        id: meta.id || d,
        title: meta.title || d,
        category: 'known-good',
        kind: meta.kind || 'project',
        engine: classifyEngine(meta.kind, ''),
        expectedCode: 'EXPECT_PASS (0 findings)',
        autoFixable: false,
        runtimeTier: meta.requiresBrowser ? 'browser' : meta.requiresGodot ? 'godot-rt' : 'static',
        folder: `known-good/${d}`,
      });
    }
  }

  for (const af of extractAutofixIds()) {
    entries.push({ ...af, kind: 'autofix', folder: 'run_museum.mjs' });
  }

  return entries;
}

function renderCatalogMarkdown(entries) {
  const failures = entries.filter((e) => e.category === 'failure');
  const goods = entries.filter((e) => e.category === 'known-good');
  const autofixes = entries.filter((e) => e.category === 'autofix');
  const autoFixableCount = failures.filter((e) => e.autoFixable).length;

  const byEngine = {};
  for (const e of entries) {
    byEngine[e.engine] = (byEngine[e.engine] || 0) + 1;
  }

  const lines = [
    '# Wishsmith AI — Mistake Museum Encyclopedia',
    '',
    '> Auto-generated from live regression cases in `mistake-museum/`. Open `CATALOG.html` in any browser for interactive offline search and filtering.',
    '',
    `- **Total Live Checks Cataloged:** **${entries.length}**`,
    `- **Known Failure Traps:** ${failures.length} (${autoFixableCount} deterministic auto-fixable)`,
    `- **Known-Good False-Positive Guards:** ${goods.length}`,
    `- **Live Auto-Fix & End-to-End Proofs:** ${autofixes.length}`,
    `- **Engines Covered:** Godot 4 (${byEngine.godot4 || 0}) · HTML5 / WebGL (${byEngine.web || 0}) · Unity Offline (${byEngine.unity || 0}) · GLB Pantry (${byEngine.pantry || 0}) · Recipe Schema (${byEngine.recipe || 0})`,
    '',
    '## Known Failure Traps',
    '',
    '| ID | Engine | Expected Code | Tier | Auto-Fix | Title |',
    '|---|---|---|---|---|---|',
    ...failures.map(
      (e) =>
        `| \`${e.id}\` | ${ENGINE_DISPLAY[e.engine] || e.engine} | \`${e.expectedCode}\` | ${e.runtimeTier} | ${e.autoFixable ? 'Yes' : 'No'} | ${e.title.replace(/\|/g, '/')} |`,
    ),
    '',
    '## Known-Good False-Positive Guards (Must Pass With 0 Findings)',
    '',
    '| ID | Engine | Tier | Title |',
    '|---|---|---|---|',
    ...goods.map((e) => `| \`${e.id}\` | ${ENGINE_DISPLAY[e.engine] || e.engine} | ${e.runtimeTier} | ${e.title.replace(/\|/g, '/')} |`),
    '',
    '## Live Auto-Fix & End-to-End Proofs (`run_museum.mjs`)',
    '',
    '| ID | Engine | Tier | Description |',
    '|---|---|---|---|',
    ...autofixes.map((e) => `| \`${e.id}\` | ${ENGINE_DISPLAY[e.engine] || e.engine} | ${e.runtimeTier} | ${e.title} |`),
    '',
  ];
  return lines.join('\n');
}

function renderCatalogHtml(entries) {
  const failures = entries.filter((e) => e.category === 'failure');
  const goods = entries.filter((e) => e.category === 'known-good');
  const autofixes = entries.filter((e) => e.category === 'autofix');
  const autoFixableCount = entries.filter((e) => e.autoFixable).length;

  const rowsHtml = entries
    .map((e) => {
      const catBadge =
        e.category === 'known-good'
          ? '<span class="badge good">KNOWN-GOOD</span>'
          : e.category === 'autofix'
            ? '<span class="badge fix">AUTOFIX-E2E</span>'
            : '<span class="badge fail">FAILURE</span>';
      const searchBlob = `${e.id} ${e.title} ${e.expectedCode} ${e.engine} ${e.category} ${e.runtimeTier}`.toLowerCase();
      return `
      <tr class="cat-row"
          data-engine="${esc(e.engine)}"
          data-cat="${esc(e.category)}"
          data-autofix="${e.autoFixable ? '1' : '0'}"
          data-tier="${esc(e.runtimeTier)}"
          data-search="${esc(searchBlob)}">
        <td><code class="id-tag">${esc(e.id)}</code></td>
        <td>${catBadge}</td>
        <td><span class="eng-tag eng-${esc(e.engine)}">${esc(ENGINE_DISPLAY[e.engine] || e.engine)}</span></td>
        <td><code class="code-tag">${esc(e.expectedCode)}</code></td>
        <td><span class="tier-tag">${esc(e.runtimeTier)}</span></td>
        <td>${e.autoFixable ? '<span class="yes">Yes</span>' : '<span class="no">No</span>'}</td>
        <td>${esc(e.title)}</td>
      </tr>`;
    })
    .join('\n');

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Wishsmith AI — Mistake Museum Encyclopedia (${entries.length} Live Checks)</title>
  <style>
    :root { --bg:#0b1120; --surface:#111827; --surface2:#1e293b; --border:#283548; --text:#f1f5f9; --muted:#94a3b8; --accent:#38bdf8; }
    * { box-sizing:border-box; }
    body { margin:0; padding:28px 20px 64px; background:var(--bg); color:var(--text); font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif; }
    .wrap { max-width:1280px; margin:0 auto; display:flex; flex-direction:column; gap:20px; }
    .hero { background:linear-gradient(135deg,#111827 0%,#1e1b4b 100%); border:1px solid var(--border); border-radius:16px; padding:24px 28px; }
    .brand { font-size:12px; font-weight:700; text-transform:uppercase; letter-spacing:0.12em; color:var(--accent); }
    h1 { margin:4px 0 8px; font-size:26px; }
    .sub { color:var(--muted); margin:0; font-size:14px; }
    .stats { display:grid; grid-template-columns:repeat(auto-fit,minmax(170px,1fr)); gap:12px; margin-top:16px; }
    .stat { background:rgba(15,23,42,0.72); border:1px solid var(--border); border-radius:12px; padding:12px 16px; }
    .stat span { display:block; font-size:11px; color:var(--muted); text-transform:uppercase; letter-spacing:0.06em; }
    .stat strong { font-size:26px; }
    .card { background:var(--surface); border:1px solid var(--border); border-radius:14px; padding:18px 20px; }
    .controls { display:flex; flex-wrap:wrap; gap:8px; align-items:center; margin-bottom:14px; }
    .pill-btn { background:var(--surface2); color:var(--text); border:1px solid var(--border); border-radius:99px; padding:6px 13px; font-size:12px; font-weight:600; cursor:pointer; }
    .pill-btn.active { background:#0284c7; border-color:#38bdf8; }
    .search { flex:1; min-width:220px; background:#0f172a; color:var(--text); border:1px solid var(--border); border-radius:9px; padding:8px 13px; font-size:13px; }
    .count-note { font-size:12px; color:var(--muted); margin-bottom:8px; }
    table { width:100%; border-collapse:collapse; font-size:13px; }
    th,td { text-align:left; padding:9px 10px; border-bottom:1px solid var(--border); vertical-align:top; }
    th { color:var(--muted); font-size:11px; text-transform:uppercase; letter-spacing:0.06em; }
    .id-tag { font-family:ui-monospace,SFMono-Regular,Consolas,monospace; font-size:12px; color:#e2e8f0; }
    .code-tag { background:#0f172a; border:1px solid var(--border); padding:2px 6px; border-radius:5px; font-family:ui-monospace,SFMono-Regular,Consolas,monospace; font-size:12px; color:#7dd3fc; }
    .badge { font-size:10px; font-weight:800; padding:2px 7px; border-radius:6px; white-space:nowrap; }
    .badge.fail { background:rgba(239,68,68,0.2); color:#fca5a5; }
    .badge.good { background:rgba(34,197,94,0.2); color:#86efac; }
    .badge.fix { background:rgba(168,85,247,0.22); color:#d8b4fe; }
    .eng-tag { font-size:11px; font-weight:700; padding:2px 8px; border-radius:99px; white-space:nowrap; background:var(--surface2); }
    .eng-godot4 { color:#93c5fd; }
    .eng-web { color:#fde047; }
    .eng-unity { color:#cbd5e1; }
    .eng-pantry { color:#6ee7b7; }
    .eng-recipe { color:#f9a8d4; }
    .tier-tag { font-size:11px; color:var(--muted); font-family:ui-monospace,monospace; }
    .yes { color:#86efac; font-weight:700; }
    .no { color:var(--muted); }
    .footer { text-align:center; color:var(--muted); font-size:12px; }
  </style>
</head>
<body>
  <div class="wrap">
    <header class="hero">
      <div class="brand">Wishsmith AI · Open-Source Game Bug Encyclopedia</div>
      <h1>The Mistake Museum</h1>
      <p class="sub">Every bug we caught in Godot 4, HTML5/WebGL, Unity, GLB assets, and Recipes is permanently preserved as an automated regression trap and paired with false-positive guards.</p>
      <div class="stats">
        <div class="stat"><span>Total Live Checks</span><strong>${entries.length}</strong></div>
        <div class="stat"><span>Failure Traps</span><strong>${failures.length}</strong></div>
        <div class="stat"><span>Known-Good Guards</span><strong>${goods.length}</strong></div>
        <div class="stat"><span>Auto-Fix Proofs</span><strong>${autofixes.length}</strong></div>
        <div class="stat"><span>Auto-Fixable Cases</span><strong>${autoFixableCount}</strong></div>
      </div>
    </header>

    <section class="card">
      <div class="controls">
        <button class="pill-btn active" onclick="setEngine('all', this)">All Engines</button>
        <button class="pill-btn" onclick="setEngine('godot4', this)">Godot 4</button>
        <button class="pill-btn" onclick="setEngine('web', this)">HTML5 / WebGL</button>
        <button class="pill-btn" onclick="setEngine('unity', this)">Unity</button>
        <button class="pill-btn" onclick="setEngine('pantry', this)">GLB Pantry</button>
        <button class="pill-btn" onclick="setEngine('recipe', this)">Recipe Schema</button>
        <button class="pill-btn" id="btn-good" onclick="toggleFlag('good', this)">Known-Good Only</button>
        <button class="pill-btn" id="btn-fix" onclick="toggleFlag('autofix', this)">Auto-Fixable Only</button>
        <input id="q" type="search" class="search" placeholder="Search ID, error code (e.g. FC-RT-SUNK, FC-WEB), or bug description..." oninput="renderFilter()" />
      </div>
      <div class="count-note" id="count-note">Showing ${entries.length} of ${entries.length} checks</div>
      <div style="overflow-x:auto">
        <table>
          <thead><tr><th>ID</th><th>Type</th><th>Engine</th><th>Expected Code</th><th>Tier</th><th>Auto-Fix</th><th>Description</th></tr></thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>
    </section>

    <footer class="footer">
      Generated offline by <code>wishsmith museum-catalog</code> · 100% self-contained static HTML · MIT License · wishsmithai.ai
    </footer>
  </div>
  <script>
    let engineFilter = 'all';
    let onlyGood = false;
    let onlyAutofix = false;
    function setEngine(eng, btn) {
      engineFilter = eng;
      document.querySelectorAll('.pill-btn').forEach((b) => { if (b.id !== 'btn-good' && b.id !== 'btn-fix') b.classList.remove('active'); });
      if (btn) btn.classList.add('active');
      renderFilter();
    }
    function toggleFlag(kind, btn) {
      if (kind === 'good') onlyGood = !onlyGood;
      if (kind === 'autofix') onlyAutofix = !onlyAutofix;
      btn.classList.toggle('active');
      renderFilter();
    }
    function renderFilter() {
      const q = (document.getElementById('q').value || '').trim().toLowerCase();
      const rows = document.querySelectorAll('.cat-row');
      let shown = 0;
      rows.forEach((r) => {
        const engOk = engineFilter === 'all' || r.dataset.engine === engineFilter;
        const goodOk = !onlyGood || r.dataset.cat === 'known-good';
        const fixOk = !onlyAutofix || r.dataset.autofix === '1';
        const qOk = !q || (r.dataset.search || '').includes(q);
        const vis = engOk && goodOk && fixOk && qOk;
        r.style.display = vis ? '' : 'none';
        if (vis) shown++;
      });
      document.getElementById('count-note').textContent = 'Showing ' + shown + ' of ' + rows.length + ' checks';
    }
  </script>
</body>
</html>
`;
}

export function generateMuseumCatalog(outDir = __dirname) {
  const absOut = resolve(outDir);
  const entries = collectMuseumCatalog();
  const htmlPath = join(absOut, 'CATALOG.html');
  const mdPath = join(absOut, 'CATALOG.md');
  writeFileSync(htmlPath, renderCatalogHtml(entries), 'utf8');
  writeFileSync(mdPath, renderCatalogMarkdown(entries), 'utf8');
  return {
    ok: true,
    total: entries.length,
    failures: entries.filter((e) => e.category === 'failure').length,
    knownGood: entries.filter((e) => e.category === 'known-good').length,
    autofixes: entries.filter((e) => e.category === 'autofix').length,
    htmlPath,
    mdPath,
  };
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  const jsonFlag = process.argv.includes('--json');
  const res = generateMuseumCatalog(__dirname);
  if (jsonFlag) {
    console.log(JSON.stringify(res, null, 2));
  } else {
    console.log(
      `MUSEUM_CATALOG ok total=${res.total} failures=${res.failures} known_good=${res.knownGood} autofixes=${res.autofixes} html=${res.htmlPath}`,
    );
  }
}

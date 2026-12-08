#!/usr/bin/env node
// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR Apache-2.0
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runPantryAudit, inspectGlbFile } from '../doubt-kit/float-check/checks/pantry_check.mjs';
import { runFloatCheck } from '../doubt-kit/float-check/cli.mjs';
import { generateDiagnosticReport } from '../doubt-kit/reporter/html_report.mjs';
import { compileWebRecipe } from '../recipes/compiler/compile_web.mjs';
import { validateRecipeFile } from '../recipes/schema/validator.mjs';
import { runMuseumSuite } from '../mistake-museum/run_museum.mjs';
import { runChaosStressSuite } from './chaos-stress-test.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = resolve(__dirname, '..');

const SKIP_DIRS = new Set(['.git', '.godot', '.wishsmith-cache', 'build', 'build-web', 'node_modules', 'dist', 'dist-web', 'dist-pages']);
const TEXT_EXTS = new Set(['.md', '.mjs', '.js', '.json', '.gd', '.tscn', '.sh', '.py', '.yml', '.yaml', '.cfg', '.html', '.txt', '.gdshader', '.ipynb']);

// Build sensitive patterns dynamically so this verifier never false-matches its own source text
const FORBIDDEN_PATTERNS = [
  { name: 'parent_repo_leak', rx: new RegExp('bram' + 'ble', 'i') },
  { name: 'parent_game_relpath', rx: new RegExp('\\.\\./ga' + 'me\\b', 'i') },
  { name: 'windows_user_path', rx: new RegExp('[A-Za-z]:\\\\Us' + 'ers\\\\') },
  { name: 'macos_user_path', rx: new RegExp('/Us' + 'ers/[A-Za-z0-9._-]+/') },
  { name: 'openai_secret_token', rx: new RegExp('sk-' + '[A-Za-z0-9]{10,}') },
  { name: 'github_pat_token', rx: new RegExp('gh' + 'p_[A-Za-z0-9]{10,}') },
  { name: 'google_api_key', rx: new RegExp('AI' + 'za[A-Za-z0-9_-]{12,}') },
];

function walkRepoTextFiles(dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(entry.name)) continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      walkRepoTextFiles(full, out);
    } else {
      const dot = entry.name.lastIndexOf('.');
      const ext = dot >= 0 ? entry.name.slice(dot).toLowerCase() : '';
      if (TEXT_EXTS.has(ext) || entry.name === 'LICENSE' || entry.name === 'project.godot') {
        out.push(full);
      }
    }
  }
  return out;
}

function checkDecouplingAndSecrets() {
  const hits = [];
  const files = walkRepoTextFiles(ROOT_DIR);
  for (const f of files) {
    const rel = relative(ROOT_DIR, f).replace(/\\/g, '/');
    const txt = readFileSync(f, 'utf8');
    for (const pat of FORBIDDEN_PATTERNS) {
      if (pat.rx.test(txt)) {
        hits.push({ file: rel, rule: pat.name });
      }
    }
  }
  return { ok: hits.length === 0, filesScanned: files.length, hits };
}

function checkReadmeLinks() {
  const readmePath = join(ROOT_DIR, 'README.md');
  const txt = readFileSync(readmePath, 'utf8');
  const broken = [];
  let checked = 0;
  const rx = /\]\(\.\/([^)#\s]+)\)/g;
  let m;
  while ((m = rx.exec(txt)) !== null) {
    checked++;
    const target = resolve(ROOT_DIR, m[1]);
    if (!existsSync(target)) broken.push(m[1]);
  }
  return { ok: broken.length === 0, checked, broken };
}

export function verifyStandaloneRelease(opts = {}) {
  const godotPath = opts.godotPath || process.env.GODOT || null;
  const checks = [];

  // 1. Decoupling + secrets audit
  const decouple = checkDecouplingAndSecrets();
  checks.push({ id: 'decoupling_and_secrets', ok: decouple.ok, detail: `scanned=${decouple.filesScanned} hits=${decouple.hits.length}`, hits: decouple.hits });

  // 2. Package metadata, license, zero dependencies
  const pkg = JSON.parse(readFileSync(join(ROOT_DIR, 'package.json'), 'utf8'));
  const licenseOk = existsSync(join(ROOT_DIR, 'LICENSE')) && pkg.license === 'Apache-2.0';
  const zeroDepOk = pkg.dependencies && Object.keys(pkg.dependencies).length === 0;
  const versionOk = typeof pkg.version === 'string' && /^\d+\.\d+\.\d+$/.test(pkg.version);
  checks.push({
    id: 'package_and_spdx',
    ok: licenseOk && zeroDepOk && versionOk,
    detail: `version=${pkg.version} license=${pkg.license} deps=${Object.keys(pkg.dependencies || {}).length}`,
  });

  // 3. CC0 GLB Pantry gate
  const pantry = runPantryAudit(join(ROOT_DIR, 'assets', 'pantry'));
  checks.push({
    id: 'pantry_cc0_gate',
    ok: pantry.ok && pantry.stats.assetsChecked >= 25,
    detail: `assets=${pantry.stats.assetsChecked} tris=${pantry.stats.totalTriangles} findings=${pantry.findings.length}`,
  });

  // 4. MCP self-test (12 tools)
  const mcpRes = spawnSync(process.execPath, [join(ROOT_DIR, 'bin', 'wishsmith-mcp.mjs'), '--self-test'], {
    encoding: 'utf8',
    timeout: 20000,
  });
  checks.push({
    id: 'mcp_selftest',
    ok: mcpRes.status === 0 && /MCP_SELFTEST ok tools=12/.test(mcpRes.stdout || ''),
    detail: (mcpRes.stdout || mcpRes.stderr || '').trim().split(/\r?\n/).pop() || '',
  });

  // 5. All 3 Homeschool Portal v2 recipes + 3 Showcase Games + bespoke creator GLB
  const portalsDir = join(ROOT_DIR, 'recipes', 'templates', 'homeschool-portals');
  const recipeFiles = readdirSync(portalsDir).filter((f) => f.endsWith('.recipe.json')).sort();
  let recipesOk = recipeFiles.length >= 3;
  for (const rf of recipeFiles) {
    const v = validateRecipeFile(join(portalsDir, rf));
    if (!v.ok || v.recipe?.schema_version !== 'wishsmith.recipe/2') recipesOk = false;
  }
  checks.push({ id: 'homeschool_recipes_v2', ok: recipesOk, detail: `recipes=${recipeFiles.length}` });

  const showcaseDir = join(ROOT_DIR, 'recipes', 'templates', 'showcase-games');
  const showcaseFiles = existsSync(showcaseDir) ? readdirSync(showcaseDir).filter((f) => f.endsWith('.recipe.json')).sort() : [];
  let showcaseOk = showcaseFiles.length >= 3;
  for (const sf of showcaseFiles) {
    const v = validateRecipeFile(join(showcaseDir, sf));
    if (!v.ok || v.recipe?.schema_version !== 'wishsmith.recipe/2') showcaseOk = false;
  }
  const customGlb = inspectGlbFile(join(ROOT_DIR, 'assets', 'custom', 'starlight_obelisk.glb'));
  showcaseOk = showcaseOk && customGlb.ok && customGlb.externalImages.length === 0;
  checks.push({ id: 'showcase_games_and_custom_glb', ok: showcaseOk, detail: `games=${showcaseFiles.length} custom_tris=${customGlb.triangles || 0}` });

  // 6. HITL Handoff sandbox self-test (traversal block + approve/reject lifecycle)
  const handoffRes = spawnSync(process.execPath, [join(ROOT_DIR, 'handoff', 'handoff.mjs'), '--self-test'], {
    encoding: 'utf8',
    timeout: 15000,
  });
  checks.push({
    id: 'handoff_selftest',
    ok: handoffRes.status === 0 && /HANDOFF_SELFTEST ok/.test(handoffRes.stdout || ''),
    detail: (handoffRes.stdout || handoffRes.stderr || '').trim().split(/\r?\n/).pop() || '',
  });

  // 6b. Multi-Engine Standalone HTML5 / WebGL Games (auto-detected web_game adapter)
  const webGamesDir = join(ROOT_DIR, 'recipes', 'templates', 'web-games');
  const webGameDirs = existsSync(webGamesDir) ? readdirSync(webGamesDir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort() : [];
  let webGamesOk = webGameDirs.length >= 2;
  for (const wg of webGameDirs) {
    const r = runFloatCheck(join(webGamesDir, wg), { tier: godotPath ? 'full' : 'fast' });
    if (!r.ok || r.engine !== 'web_game') webGamesOk = false;
  }
  checks.push({ id: 'web_games_multi_engine', ok: webGamesOk, detail: `web_games=${webGameDirs.length} tier=${godotPath ? 'full_cdp' : 'fast'}` });

  // 7. Mistake Museum regression suite (161 live multi-engine checks with Godot + Chrome)
  const museum = runMuseumSuite({ godotPath, requireVisual: Boolean(godotPath) });
  checks.push({
    id: 'mistake_museum',
    ok: museum.ok && museum.passed >= (godotPath ? 160 : 108),
    detail: `passed=${museum.passed} failed=${museum.failed} skipped=${museum.skipped} godot=${Boolean(godotPath)} browser=${Boolean(museum.browserUsed)}`,
  });

  // 8. Cross-Engine Chaos Mutation Stress Suite (Godot + Unity + HTML5 Web)
  const chaos = runChaosStressSuite({ godotPath });
  checks.push({
    id: 'chaos_mutation_stress',
    ok: chaos.ok && chaos.passed >= (godotPath ? 8 : 5),
    detail: `passed=${chaos.passed}/${chaos.total} godot=${chaos.godotUsed} browser=${chaos.browserUsed}`,
  });

  // 9. Dual-Target Instant HTML5 Web Recipe Compiler (all 6 wishsmith.recipe/2 games across 5 kits)
  const allRecipePaths = [
    ...recipeFiles.map((f) => join(portalsDir, f)),
    ...showcaseFiles.map((f) => join(showcaseDir, f)),
  ];
  const tmpWebComp = mkdtempSync(join(tmpdir(), 'ws-rel-webcomp-'));
  let webCompiledPassed = 0;
  try {
    for (const rp of allRecipePaths) {
      const id = rp.split(/[\\/]/).pop().replace(/\.recipe\.json$/, '');
      const dst = join(tmpWebComp, id);
      const comp = compileWebRecipe(rp, dst);
      const chk = comp.ok ? runFloatCheck(dst, { engine: 'web_game', tier: 'fast' }) : { ok: false };
      if (comp.ok && chk.ok) webCompiledPassed++;
    }
  } finally {
    rmSync(tmpWebComp, { recursive: true, force: true });
  }
  checks.push({
    id: 'dual_target_web_compiler',
    ok: webCompiledPassed === allRecipePaths.length && allRecipePaths.length >= 6,
    detail: `compiled_and_checked=${webCompiledPassed}/${allRecipePaths.length}`,
  });

  // 10. Offline HTML Diagnostic Studio & Mistake Museum Catalog Encyclopedia
  const catHtmlPath = join(ROOT_DIR, 'mistake-museum', 'CATALOG.html');
  const catMdPath = join(ROOT_DIR, 'mistake-museum', 'CATALOG.md');
  const tmpRep = mkdtempSync(join(tmpdir(), 'ws-rel-rep-'));
  let studioOk = false;
  let repBytes = 0;
  try {
    const outRep = join(tmpRep, 'report.html');
    const r = generateDiagnosticReport(join(ROOT_DIR, 'mistake-museum', 'known-good', 'MM-GOOD-01_lamp_on_table'), { tier: 'fast', outPath: outRep });
    repBytes = r.bytes || 0;
    studioOk = r.ok && r.verdict === 'PASS' && existsSync(outRep) && existsSync(catHtmlPath) && existsSync(catMdPath);
  } finally {
    rmSync(tmpRep, { recursive: true, force: true });
  }
  checks.push({
    id: 'offline_studio_and_catalog',
    ok: studioOk,
    detail: `catalog_html=${existsSync(catHtmlPath)} catalog_md=${existsSync(catMdPath)} report_bytes=${repBytes}`,
  });

  // 11. Turnkey Google Colab QA & Mistake Museum Lab Notebook
  const nbPath = join(ROOT_DIR, 'contrib', 'orchestrators', 'wishsmith_colab_lab.ipynb');
  let nbOk = false;
  let nbCells = 0;
  if (existsSync(nbPath)) {
    try {
      const nb = JSON.parse(readFileSync(nbPath, 'utf8'));
      nbCells = Array.isArray(nb.cells) ? nb.cells.length : 0;
      nbOk = nb.nbformat === 4 && nbCells >= 5;
    } catch {
      nbOk = false;
    }
  }
  checks.push({
    id: 'colab_notebook_valid',
    ok: nbOk,
    detail: `exists=${existsSync(nbPath)} cells=${nbCells}`,
  });

  // 12. WishBench-QA baseline manifest & honest external model leaderboard gate
  const resultsDir = join(ROOT_DIR, 'wishbench', 'results');
  const manifestPath = join(resultsDir, 'baseline_deterministic.manifest.json');
  const sitePath = join(ROOT_DIR, 'wishbench', 'site', 'index.html');
  let wbOk = false;
  let wbDetail = 'missing';
  if (existsSync(manifestPath) && existsSync(sitePath)) {
    const m = JSON.parse(readFileSync(manifestPath, 'utf8'));
    const html = readFileSync(sitePath, 'utf8');
    const extManifests = readdirSync(resultsDir)
      .filter((f) => f.endsWith('.manifest.json'))
      .map((f) => JSON.parse(readFileSync(join(resultsDir, f), 'utf8')))
      .filter((d) => d?.schema === 'wishsmith.bench_manifest/1' && d.agent_harness !== 'deterministic-compiler');
    const honestGateOk =
      extManifests.length >= 3
        ? html.includes('<table>') && extManifests.every((em) => html.includes(em.model_id))
        : html.includes('Pending &ge; 3 Reproducible External Model Runs');
    wbOk = m.schema === 'wishsmith.bench_manifest/1' && m.track_a?.checks_failed === 0 && honestGateOk;
    wbDetail = `trackA=${m.track_a?.metrics?.composite}/100 trackB=${m.track_b?.metrics?.composite}/100 external_models=${extManifests.length} honest_gate=${honestGateOk}`;
  }
  checks.push({ id: 'wishbench_honest_baseline', ok: wbOk, detail: wbDetail });

  // 13. One-command agent bootstrap (`wishsmith init-agent`) self-test
  const tmpInit = mkdtempSync(join(tmpdir(), 'ws-rel-init-'));
  let initOk = false;
  let initFiles = 0;
  try {
    const initRes = spawnSync(process.execPath, [join(ROOT_DIR, 'bin', 'wishsmith.mjs'), 'init-agent', tmpInit, '--force'], {
      encoding: 'utf8',
      timeout: 15000,
    });
    const reqFiles = ['.mcp.json', '.cursor/rules/wishsmith-qa.mdc', 'WISHSMITH_AGENT.md', '.github/workflows/wishsmith-qa.yml'];
    initFiles = reqFiles.filter((f) => existsSync(join(tmpInit, f))).length;
    initOk = initRes.status === 0 && initFiles === reqFiles.length;
  } finally {
    rmSync(tmpInit, { recursive: true, force: true });
  }
  checks.push({ id: 'init_agent_bootstrap', ok: initOk, detail: `generated_files=${initFiles}/4` });

  // 14. Legal checklist + README links
  const legalExists = existsSync(join(ROOT_DIR, 'docs', 'LEGAL_AND_RELEASE_CHECKLIST.md'));
  const links = checkReadmeLinks();
  checks.push({
    id: 'docs_and_legal_checklist',
    ok: legalExists && links.ok,
    detail: `legal_doc=${legalExists} readme_links=${links.checked} broken=${links.broken.length}`,
    broken: links.broken,
  });

  // 15. VLM Visual Playtest Judge zero-dep self-test (`wishsmith judge --self-test`)
  const judgeRes = spawnSync(process.execPath, [join(ROOT_DIR, 'bin', 'wishsmith.mjs'), 'judge', '--self-test'], {
    encoding: 'utf8',
    timeout: 15000,
  });
  checks.push({
    id: 'vlm_visual_judge',
    ok: judgeRes.status === 0 && /VLM_JUDGE_SELFTEST ok/.test(judgeRes.stdout || ''),
    detail: (judgeRes.stdout || judgeRes.stderr || '').trim().split(/\r?\n/).pop() || '',
  });

  // 16. Unified 3D Wishsmith Studio E2E (server + DoubtKitGuard + live web check)
  const studioRes = spawnSync(process.execPath, [join(ROOT_DIR, 'bin', 'wishsmith.mjs'), 'studio', '--self-test'], {
    encoding: 'utf8',
    timeout: 15000,
  });
  const studioWebChk = runFloatCheck(join(ROOT_DIR, 'studio'), { engine: 'web_game', tier: godotPath ? 'full' : 'fast' });
  checks.push({
    id: 'wishsmith_studio_e2e',
    ok: studioRes.status === 0 && /STUDIO_SELFTEST ok/.test(studioRes.stdout || '') && studioWebChk.ok,
    detail: `${(studioRes.stdout || '').trim().split(/\r?\n/).pop() || 'fail'} web_check=${studioWebChk.ok}`,
  });

  // 17. Clean-Room SPDX License Firewall + Dual-Physics Smart GLB Self-Test
  const provRes = spawnSync(process.execPath, [join(ROOT_DIR, 'bin', 'wishsmith.mjs'), 'provenance', ROOT_DIR], {
    encoding: 'utf8',
    timeout: 15000,
  });
  const sglbRes = spawnSync(process.execPath, [join(ROOT_DIR, 'bin', 'wishsmith.mjs'), 'smart-glb', '--self-test'], {
    encoding: 'utf8',
    timeout: 15000,
  });
  checks.push({
    id: 'license_firewall_and_smart_glb',
    ok:
      provRes.status === 0 &&
      /PROVENANCE ok/.test(provRes.stdout || '') &&
      sglbRes.status === 0 &&
      /SMART_GLB_SELFTEST ok=true/.test(sglbRes.stdout || ''),
    detail: `${(provRes.stdout || '').trim().split(/\r?\n/).pop() || 'fail'} | ${(sglbRes.stdout || '').trim().split(/\r?\n/).pop() || 'fail'}`,
  });

  const ok = checks.every((c) => c.ok);
  return { ok, version: pkg.version, checks };
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  const args = process.argv.slice(2);
  const gIdx = args.indexOf('--godot');
  const godotPath = gIdx !== -1 && args[gIdx + 1] ? args[gIdx + 1] : process.env.GODOT || null;
  const res = verifyStandaloneRelease({ godotPath });
  if (args.includes('--json')) {
    console.log(JSON.stringify(res, null, 2));
  } else {
    for (const c of res.checks) {
      console.log(`${c.ok ? 'PASS' : 'FAIL'} ${c.id} (${c.detail})`);
      if (c.hits?.length) console.log('  hits:', JSON.stringify(c.hits.slice(0, 10)));
      if (c.broken?.length) console.log('  broken_links:', JSON.stringify(c.broken));
    }
    console.log(`RELEASE_VERIFY ok=${res.ok} version=${res.version} passed=${res.checks.filter((c) => c.ok).length}/${res.checks.length}`);
  }
  process.exit(res.ok ? 0 : 1);
}

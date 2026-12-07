#!/usr/bin/env node
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateRecipeFile } from '../recipes/schema/validator.mjs';
import { compileWebRecipe } from '../recipes/compiler/compile_web.mjs';
import { runFloatCheck } from '../doubt-kit/float-check/cli.mjs';
import { runPantryAudit } from '../doubt-kit/float-check/checks/pantry_check.mjs';
import { findBrowserBinary } from '../doubt-kit/adapters/web_game_adapter.mjs';
import { runFloatFix } from '../doubt-kit/float-fix/cli.mjs';
import { runGatekeeper } from '../doubt-kit/gatekeeper/evaluator.mjs';
import { runHealLoop } from '../doubt-kit/heal/cli.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const KNOWN_DIR = resolve(__dirname, 'known-failures');
const KNOWN_GOOD_DIR = resolve(__dirname, 'known-good');
const BROKEN_FIXTURE_DIR = resolve(__dirname, 'broken-game-fixture');

export function recordFailure({ id, title, code, fixtureDir, autoFixable = false, kind = 'project' }) {
  if (!id || !code || !fixtureDir) {
    throw new Error('recordFailure requires id, code, and fixtureDir');
  }
  const dest = join(KNOWN_DIR, id);
  if (existsSync(dest)) {
    throw new Error(`Museum case '${id}' already exists`);
  }
  mkdirSync(dest, { recursive: true });
  cpSync(resolve(fixtureDir), dest, { recursive: true });
  writeFileSync(
    join(dest, 'case.json'),
    JSON.stringify(
      {
        id,
        title: title || id,
        kind,
        expectedCode: code,
        autoFixable: Boolean(autoFixable),
        requiresGodot: code.startsWith('FC-RT'),
        recordedAt: new Date().toISOString(),
      },
      null,
      2,
    ) + '\n',
    'utf8',
  );
  return dest;
}

export function runMuseumSuite(opts = {}) {
  const godotPath = opts.godotPath || process.env.GODOT || null;
  const browserPath = findBrowserBinary(opts.browserPath || null);
  const requireVisual = Boolean(opts.requireVisual);
  const hasDisplay =
    process.platform === 'win32' ||
    process.platform === 'darwin' ||
    Boolean(process.env.DISPLAY || process.env.WAYLAND_DISPLAY);
  const results = [];
  let passed = 0;
  let failed = 0;
  let skipped = 0;

  const caseDirs = readdirSync(KNOWN_DIR, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort();

  for (const name of caseDirs) {
    const dir = join(KNOWN_DIR, name);
    const meta = JSON.parse(readFileSync(join(dir, 'case.json'), 'utf8'));

    if ((meta.requiresGodot || meta.requiresVisual) && !meta.requiresBrowser && !godotPath) {
      skipped++;
      results.push({ id: meta.id, status: 'SKIPPED_NO_GODOT', expectedCode: meta.expectedCode });
      continue;
    }

    if (meta.requiresBrowser && !browserPath) {
      skipped++;
      results.push({ id: meta.id, status: 'SKIPPED_NO_BROWSER', expectedCode: meta.expectedCode });
      continue;
    }

    if (meta.requiresVisual && !meta.requiresBrowser && !hasDisplay) {
      if (requireVisual) {
        failed++;
        results.push({ id: meta.id, status: 'FAIL', expectedCode: meta.expectedCode, detail: 'no visual display available' });
      } else {
        skipped++;
        results.push({ id: meta.id, status: 'SKIPPED_NO_DISPLAY', expectedCode: meta.expectedCode });
      }
      continue;
    }

    let codes = [];
    if (meta.kind === 'recipe') {
      const r = validateRecipeFile(join(dir, 'recipe.json'));
      codes = r.errors.map((e) => e.code);
    } else if (meta.kind === 'pantry') {
      const r = runPantryAudit(dir);
      codes = r.findings.map((f) => f.code);
    } else if (meta.kind === 'web') {
      const tier = meta.requiresBrowser ? (meta.requiresVisual ? 'visual' : 'full') : 'fast';
      const r = runFloatCheck(dir, { tier, engine: 'web_game', browserPath });
      codes = r.findings.map((f) => f.code);
    } else if (meta.kind === 'unity') {
      const r = runFloatCheck(dir, { tier: 'fast', engine: 'unity_static' });
      codes = r.findings.map((f) => f.code);
    } else {
      const tier = meta.requiresVisual ? 'visual' : meta.requiresGodot ? 'full' : 'fast';
      const r = runFloatCheck(dir, { tier, godotPath });
      codes = r.findings.map((f) => f.code);
    }

    const ok = codes.includes(meta.expectedCode);
    if (ok) passed++;
    else failed++;
    results.push({ id: meta.id, status: ok ? 'PASS' : 'FAIL', expectedCode: meta.expectedCode, observedCodes: codes });
  }

  // Known-good positive false-positive guards (MUST PASS with 0 findings)
  if (existsSync(KNOWN_GOOD_DIR)) {
    const goodDirs = readdirSync(KNOWN_GOOD_DIR, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name)
      .sort();

    for (const name of goodDirs) {
      const dir = join(KNOWN_GOOD_DIR, name);
      const meta = JSON.parse(readFileSync(join(dir, 'case.json'), 'utf8'));
      if (meta.kind === 'pantry') {
        const pantryRes = runPantryAudit(dir);
        const ok = pantryRes.ok && pantryRes.findings.length === 0;
        if (ok) passed++;
        else failed++;
        results.push({
          id: meta.id,
          status: ok ? 'PASS' : 'FAIL',
          expectPass: true,
          observedCodes: pantryRes.findings.map((f) => f.code),
        });
        continue;
      }
      if (meta.kind === 'unity') {
        const uRes = runFloatCheck(dir, { tier: 'fast', engine: 'unity_static' });
        const ok = uRes.ok && uRes.findings.length === 0;
        if (ok) passed++;
        else failed++;
        results.push({ id: meta.id, status: ok ? 'PASS' : 'FAIL', expectPass: true, observedCodes: uRes.findings.map((f) => f.code) });
        continue;
      }
      if (meta.kind === 'web') {
        const tier = meta.requiresBrowser && browserPath ? 'full' : 'fast';
        const wRes = runFloatCheck(dir, { tier, engine: 'web_game', browserPath });
        const blocking = wRes.findings.filter((f) => f.severity !== 'warn');
        const ok = wRes.ok && blocking.length === 0;
        if (ok) passed++;
        else failed++;
        results.push({ id: meta.id, status: ok ? 'PASS' : 'FAIL', expectPass: true, observedCodes: blocking.map((f) => f.code) });
        continue;
      }
      const fastRes = runFloatCheck(dir, { tier: 'fast' });

      let runtimeRes = null;
      let skippedRuntime = false;
      let visualMissingDisplay = false;
      if (meta.requiresVisual || meta.requiresGodot) {
        if (!godotPath) {
          skippedRuntime = true;
        } else if (meta.requiresVisual && !hasDisplay) {
          if (requireVisual) visualMissingDisplay = true;
          else skippedRuntime = true;
        } else {
          runtimeRes = runFloatCheck(dir, { tier: meta.requiresVisual ? 'visual' : 'full', godotPath });
        }
      }

      const fastOk = fastRes.ok && (meta.allowWarnings ? fastRes.findings.every((f) => f.severity === 'warn') : fastRes.findings.length === 0);
      const runtimeOk = visualMissingDisplay
        ? false
        : runtimeRes
          ? runtimeRes.ok && (meta.allowWarnings ? runtimeRes.findings.every((f) => f.severity === 'warn') : runtimeRes.findings.length === 0)
          : skippedRuntime || !(meta.requiresGodot || meta.requiresVisual);
      const allFindings = [...fastRes.findings, ...(runtimeRes ? runtimeRes.findings : [])];
      const ok = fastOk && runtimeOk;
      if (ok) passed++;
      else failed++;
      results.push({
        id: meta.id,
        status: ok ? 'PASS' : 'FAIL',
        expectPass: true,
        skippedRuntime,
        observedCodes: allFindings.map((f) => f.code),
      });
    }
  }

  // Chaos fixture check + auto-repair + gatekeeper verification
  const brokenCheck = runFloatCheck(BROKEN_FIXTURE_DIR, { tier: 'fast' });
  const brokenCodes = new Set(brokenCheck.findings.map((f) => f.code));
  const expectedChaosCodes = ['FC-FLOAT-01', 'FC-PHYS-01', 'FC-SCALE-01', 'FC-CAM-01', 'FC-GD-01'];
  const chaosDetectedAll = expectedChaosCodes.every((c) => brokenCodes.has(c)) && brokenCheck.findings.length >= 6;
  if (chaosDetectedAll) passed++;
  else failed++;
  results.push({
    id: 'CHAOS_BROKEN_FIXTURE_DETECT',
    status: chaosDetectedAll ? 'PASS' : 'FAIL',
    expectedCodes: expectedChaosCodes,
    observedCount: brokenCheck.findings.length,
    observedCodes: [...brokenCodes],
  });

  const tmpCopy = mkdtempSync(join(tmpdir(), 'wishsmith-chaos-'));
  try {
    cpSync(BROKEN_FIXTURE_DIR, tmpCopy, { recursive: true });
    const fixRes = runFloatFix(tmpCopy, { apply: true });
    const postCheck = runFloatCheck(tmpCopy, { tier: godotPath ? 'full' : 'fast', godotPath });
    const gateRes = runGatekeeper(tmpCopy, { tier: godotPath ? 'full' : 'fast', godotPath });
    const repairOk = fixRes.ok && postCheck.ok && gateRes.verdict === 'PASS';
    if (repairOk) passed++;
    else failed++;
    results.push({
      id: 'CHAOS_BROKEN_FIXTURE_REPAIR',
      status: repairOk ? 'PASS' : 'FAIL',
      fixesApplied: fixRes.fixesPlannedOrApplied,
      postCheckOk: postCheck.ok,
      gateVerdict: gateRes.verdict,
      remainingFindings: postCheck.findings,
    });
  } finally {
    rmSync(tmpCopy, { recursive: true, force: true });
  }

  // Multi-surface auto-repair check: floating lamp snaps cleanly onto desk (y≈1.05), NOT slammed to floor
  const tableDir = join(KNOWN_DIR, 'MM-009_floating_above_table');
  if (existsSync(tableDir)) {
    const tmpTable = mkdtempSync(join(tmpdir(), 'wishsmith-table-fix-'));
    try {
      cpSync(tableDir, tmpTable, { recursive: true });
      const fixRes = runFloatFix(tmpTable, { apply: true, godotPath });
      const postCheck = runFloatCheck(tmpTable, { tier: godotPath ? 'full' : 'fast', godotPath });
      const repairedTscn = readFileSync(join(tmpTable, 'scenes', 'main.tscn'), 'utf8');
      const lampMatch = repairedTscn.match(/\[node name="TableLamp"[\s\S]*?position = Vector3\([^,]+,\s*([+-]?[\d.]+),/);
      const lampY = lampMatch ? Number(lampMatch[1]) : -999;
      const onDeskOk = fixRes.ok && postCheck.ok && lampY >= 1.0 && lampY <= 1.1;
      if (onDeskOk) passed++;
      else failed++;
      results.push({
        id: 'MM-009_AUTOFIX_TABLE_SNAP',
        status: onDeskOk ? 'PASS' : 'FAIL',
        repairedLampY: lampY,
        fixesApplied: fixRes.fixesPlannedOrApplied,
      });
    } finally {
      rmSync(tmpTable, { recursive: true, force: true });
    }
  }

  // Collision bitmask auto-repair check (FIX-MASK-01)
  const maskDir = join(KNOWN_DIR, 'MM-014_collision_mask_mismatch');
  if (existsSync(maskDir)) {
    const tmpMask = mkdtempSync(join(tmpdir(), 'wishsmith-mask-fix-'));
    try {
      cpSync(maskDir, tmpMask, { recursive: true });
      const fixRes = runFloatFix(tmpMask, { apply: true });
      const postCheck = runFloatCheck(tmpMask, { tier: 'fast' });
      const maskOk = fixRes.ok && postCheck.ok && fixRes.fixes.some((fx) => fx.code === 'FIX-MASK-01');
      if (maskOk) passed++;
      else failed++;
      results.push({
        id: 'MM-014_AUTOFIX_MASK',
        status: maskOk ? 'PASS' : 'FAIL',
        fixesApplied: fixRes.fixesPlannedOrApplied,
      });
    } finally {
      rmSync(tmpMask, { recursive: true, force: true });
    }
  }

  // StaticBody3D sunk crate auto-repair check (prevents parent+child double-shift)
  const sunkDir = join(KNOWN_DIR, 'MM-017_sunk_crate_in_floor');
  if (existsSync(sunkDir) && godotPath) {
    const tmpSunk = mkdtempSync(join(tmpdir(), 'wishsmith-sunk-fix-'));
    try {
      cpSync(sunkDir, tmpSunk, { recursive: true });
      const fixRes = runFloatFix(tmpSunk, { apply: true, godotPath });
      const postCheck = runFloatCheck(tmpSunk, { tier: 'full', godotPath });
      const ok = fixRes.ok && postCheck.ok && fixRes.fixesPlannedOrApplied === 1;
      if (ok) passed++;
      else failed++;
      results.push({ id: 'MM-017_AUTOFIX_STATICBODY_SUNK', status: ok ? 'PASS' : 'FAIL', fixesApplied: fixRes.fixesPlannedOrApplied });
    } finally {
      rmSync(tmpSunk, { recursive: true, force: true });
    }
  }

  // Negative scale & Transform3D determinant auto-repair checks (FIX-SCALE-01)
  for (const [caseName, testId] of [
    ['MM-027_negative_scale_inverted_normal', 'MM-027_AUTOFIX_NEG_SCALE'],
    ['MM-052_negative_transform3d_det', 'MM-052_AUTOFIX_NEG_TRANSFORM3D'],
  ]) {
    const scDir = join(KNOWN_DIR, caseName);
    if (existsSync(scDir)) {
      const tmpSc = mkdtempSync(join(tmpdir(), 'wishsmith-scale-fix-'));
      try {
        cpSync(scDir, tmpSc, { recursive: true });
        const fixRes = runFloatFix(tmpSc, { apply: true });
        const postCheck = runFloatCheck(tmpSc, { tier: 'fast' });
        const ok = fixRes.ok && postCheck.ok && fixRes.fixes.some((fx) => fx.code === 'FIX-SCALE-01');
        if (ok) passed++;
        else failed++;
        results.push({ id: testId, status: ok ? 'PASS' : 'FAIL', fixesApplied: fixRes.fixesPlannedOrApplied });
      } finally {
        rmSync(tmpSc, { recursive: true, force: true });
      }
    }
  }

  // Godot 3->4 GDScript syntax auto-repair check (FIX-GD-01)
  const gdDir = join(KNOWN_DIR, 'MM-020_godot3_move_and_slide_args');
  if (existsSync(gdDir)) {
    const tmpGd = mkdtempSync(join(tmpdir(), 'wishsmith-gd-fix-'));
    try {
      cpSync(gdDir, tmpGd, { recursive: true });
      const fixRes = runFloatFix(tmpGd, { apply: true });
      const postCheck = runFloatCheck(tmpGd, { tier: 'fast' });
      const ok = fixRes.ok && postCheck.ok && fixRes.fixes.some((fx) => fx.code === 'FIX-GD-01');
      if (ok) passed++;
      else failed++;
      results.push({ id: 'MM-020_AUTOFIX_GD3_SYNTAX', status: ok ? 'PASS' : 'FAIL', fixesApplied: fixRes.fixesPlannedOrApplied });
    } finally {
      rmSync(tmpGd, { recursive: true, force: true });
    }
  }

  // Underground Camera3D auto-repair check (FIX-CAM-01)
  const camDir = join(KNOWN_DIR, 'MM-002_sunk_camera_underground');
  if (existsSync(camDir)) {
    const tmpCam = mkdtempSync(join(tmpdir(), 'wishsmith-cam-fix-'));
    try {
      cpSync(camDir, tmpCam, { recursive: true });
      const fixRes = runFloatFix(tmpCam, { apply: true });
      const postCheck = runFloatCheck(tmpCam, { tier: 'fast' });
      const ok = fixRes.ok && postCheck.ok && fixRes.fixes.some((fx) => fx.code === 'FIX-CAM-01');
      if (ok) passed++;
      else failed++;
      results.push({ id: 'MM-002_AUTOFIX_UNDERGROUND_CAM', status: ok ? 'PASS' : 'FAIL', fixesApplied: fixRes.fixesPlannedOrApplied });
    } finally {
      rmSync(tmpCam, { recursive: true, force: true });
    }
  }

  // Visual-only floor missing StaticBody3D collider auto-repair check (FIX-FLOOR-01, live Godot 4.4.1 proof!)
  const floorDir = join(KNOWN_DIR, 'MM-008_player_falls_through_void');
  if (existsSync(floorDir) && godotPath) {
    const tmpFloor = mkdtempSync(join(tmpdir(), 'wishsmith-floor-fix-'));
    try {
      cpSync(floorDir, tmpFloor, { recursive: true });
      const fixRes = runFloatFix(tmpFloor, { apply: true, godotPath });
      const postCheck = runFloatCheck(tmpFloor, { tier: 'full', godotPath });
      const ok = fixRes.ok && postCheck.ok && fixRes.fixes.some((fx) => fx.code === 'FIX-FLOOR-01');
      if (ok) passed++;
      else failed++;
      results.push({ id: 'MM-008_AUTOFIX_MISSING_FLOOR', status: ok ? 'PASS' : 'FAIL', fixesApplied: fixRes.fixesPlannedOrApplied });
    } finally {
      rmSync(tmpFloor, { recursive: true, force: true });
    }
  }

  // 32B-harvested .tscn syntax auto-repair check (FIX-TSCN-01: unquoted attrs, parent=Main, type="GDScript", live Godot 4.4.1 proof!)
  const tscnDir = join(KNOWN_DIR, 'MM-064_unquoted_tscn_node_and_root_parent');
  if (existsSync(tscnDir)) {
    const tmpTscn = mkdtempSync(join(tmpdir(), 'wishsmith-tscn-fix-'));
    try {
      cpSync(tscnDir, tmpTscn, { recursive: true });
      const fixRes = runFloatFix(tmpTscn, { apply: true, godotPath });
      const postCheck = runFloatCheck(tmpTscn, { tier: godotPath ? 'full' : 'fast', godotPath });
      const ok = fixRes.ok && postCheck.ok && fixRes.fixes.some((fx) => fx.code === 'FIX-TSCN-01');
      if (ok) passed++;
      else failed++;
      results.push({ id: 'MM-064_AUTOFIX_TSCN_SYNTAX', status: ok ? 'PASS' : 'FAIL', fixesApplied: fixRes.fixesPlannedOrApplied });
    } finally {
      rmSync(tmpTscn, { recursive: true, force: true });
    }
  }

  // Deep structural .tscn & project.godot auto-repair proofs (FIX-TSCN-02: inline constructors, sub_resource reorder, braces,
  // [gd_scene_root]/header props, BoxShape3D.extents, unquoted SubResource(1), dangling mesh/shape refs, YAML project.godot)
  for (const [caseName, testId] of [
    ['MM-065_inline_resource_constructor_in_tscn', 'MM-065_AUTOFIX_INLINE_MESH_CTOR'],
    ['MM-068_subresource_brace_and_after_node', 'MM-068_AUTOFIX_SUBRESOURCE_REORDER'],
    ['MM-069_hallucinated_tscn_root_and_inline_header_props', 'MM-069_AUTOFIX_HEADER_PROPS'],
    ['MM-070_boxshape3d_godot3_extents', 'MM-070_AUTOFIX_BOXSHAPE3D_EXTENTS'],
    ['MM-071_tscn_unquoted_subresource_ref', 'MM-071_AUTOFIX_UNQUOTED_SUBRESOURCE_REF'],
    ['MM-072_tscn_dangling_mesh_and_shape_refs', 'MM-072_AUTOFIX_DANGLING_MESH_SHAPE'],
    ['MM-073_project_godot_yaml_syntax', 'MM-073_AUTOFIX_PROJECT_GODOT_YAML'],
  ]) {
    const fDir = join(KNOWN_DIR, caseName);
    if (existsSync(fDir)) {
      const tmpT2 = mkdtempSync(join(tmpdir(), 'wishsmith-tscn2-fix-'));
      try {
        cpSync(fDir, tmpT2, { recursive: true });
        const fixRes = runFloatFix(tmpT2, { apply: true });
        const postCheck = runFloatCheck(tmpT2, { tier: godotPath ? 'full' : 'fast', godotPath });
        const ok = fixRes.ok && postCheck.ok && fixRes.fixes.some((fx) => fx.code === 'FIX-TSCN-02');
        if (ok) passed++;
        else failed++;
        results.push({ id: testId, status: ok ? 'PASS' : 'FAIL', fixesApplied: fixRes.fixesPlannedOrApplied });
      } finally {
        rmSync(tmpT2, { recursive: true, force: true });
      }
    }
  }

  // Frontier LLM .tscn structural & missing Camera3D auto-repair proofs (FIX-TSCN-03, FIX-CAM-01)
  for (const [caseName, testId, expectedFixCode] of [
    ['MM-075_tscn_toml_bare_node_blocks', 'MM-075_AUTOFIX_TOML_NODE_BLOCKS', 'FIX-TSCN-03'],
    ['MM-076_tscn_class_section_headers_and_children_prop', 'MM-076_AUTOFIX_CLASS_HEADERS', 'FIX-TSCN-03'],
    ['MM-077_tscn_node_subresource_and_mesh_as_shape', 'MM-077_AUTOFIX_NODE_SUBRES_AND_MESH_SHAPE', 'FIX-TSCN-03'],
    ['MM-078_missing_camera3d_in_scene', 'MM-078_AUTOFIX_MISSING_CAMERA3D', 'FIX-CAM-01'],
  ]) {
    const fDir = join(KNOWN_DIR, caseName);
    if (existsSync(fDir)) {
      const tmpT3 = mkdtempSync(join(tmpdir(), 'wishsmith-tscn3-fix-'));
      try {
        cpSync(fDir, tmpT3, { recursive: true });
        const fixRes = runFloatFix(tmpT3, { apply: true });
        const postCheck = runFloatCheck(tmpT3, { tier: godotPath ? 'full' : 'fast', godotPath });
        const ok = fixRes.ok && postCheck.ok && fixRes.fixes.some((fx) => fx.code === expectedFixCode);
        if (ok) passed++;
        else failed++;
        results.push({ id: testId, status: ok ? 'PASS' : 'FAIL', fixesApplied: fixRes.fixesPlannedOrApplied });
      } finally {
        rmSync(tmpT3, { recursive: true, force: true });
      }
    }
  }

  // Unity static YAML auto-repair checks (FIX-UNI-SCALE-01, FIX-UNI-PHYS-01, FIX-UNI-CAM-01)
  for (const [caseName, testId, expectedFixCode] of [
    ['MM-UNI-002_zero_local_scale', 'MM-UNI-002_AUTOFIX_SCALE', 'FIX-UNI-SCALE-01'],
    ['MM-UNI-006_dynamic_rb_nonconvex_meshcollider', 'MM-UNI-006_AUTOFIX_CONVEX', 'FIX-UNI-PHYS-01'],
    ['MM-UNI-005_missing_camera_in_scene', 'MM-UNI-005_AUTOFIX_MISSING_CAM', 'FIX-UNI-CAM-01'],
    ['MM-UNI-013_hallucinated_camera_class_id', 'MM-UNI-013_AUTOFIX_CAMERA_CLASSID', 'FIX-UNI-CAM-01'],
  ]) {
    const uDir = join(KNOWN_DIR, caseName);
    if (existsSync(uDir)) {
      const tmpU = mkdtempSync(join(tmpdir(), 'wishsmith-uni-fix-'));
      try {
        cpSync(uDir, tmpU, { recursive: true });
        const fixRes = runFloatFix(tmpU, { apply: true, engine: 'unity_static' });
        const postCheck = runFloatCheck(tmpU, { tier: 'fast', engine: 'unity_static' });
        const ok = fixRes.ok && postCheck.ok && fixRes.fixes.some((fx) => fx.code === expectedFixCode);
        if (ok) passed++;
        else failed++;
        results.push({ id: testId, status: ok ? 'PASS' : 'FAIL', fixesApplied: fixRes.fixesPlannedOrApplied });
      } finally {
        rmSync(tmpU, { recursive: true, force: true });
      }
    }
  }

  // HTML5 / Web deterministic auto-repair checks (FIX-WEB-PRIV-01, FIX-WEB-HUD-01, FIX-WEB-CANVAS-01, FIX-WEB-RAF-01)
  for (const [caseName, testId, expectedFixCode, needsBrowser] of [
    ['MM-WEB-005_coppa_analytics_script', 'MM-WEB-005_AUTOFIX_COPPA', 'FIX-WEB-PRIV-01', false],
    ['MM-WEB-013_clipped_offscreen_hud', 'MM-WEB-013_AUTOFIX_HUD_CLIP', 'FIX-WEB-HUD-01', true],
    ['MM-WEB-014_zero_sized_canvas', 'MM-WEB-014_AUTOFIX_CANVAS_SIZE', 'FIX-WEB-CANVAS-01', true],
    ['MM-WEB-023_canvas_requestanimationframe_hallucination', 'MM-WEB-023_AUTOFIX_CANVAS_RAF', 'FIX-WEB-RAF-01', false],
    ['MM-081_web_unresolved_api_fetch_404', 'MM-081_AUTOFIX_WEB_API_404', 'FIX-WEB-API-01', true],
  ]) {
    const wDir = join(KNOWN_DIR, caseName);
    if (existsSync(wDir)) {
      if (needsBrowser && !browserPath) {
        skipped++;
        results.push({ id: testId, status: 'SKIPPED_NO_BROWSER' });
        continue;
      }
      const tmpW = mkdtempSync(join(tmpdir(), 'wishsmith-web-fix-'));
      try {
        cpSync(wDir, tmpW, { recursive: true });
        const fixRes = runFloatFix(tmpW, { apply: true, engine: 'web_game', browserPath: needsBrowser ? browserPath : null });
        const postCheck = runFloatCheck(tmpW, { tier: needsBrowser ? 'full' : 'fast', engine: 'web_game', browserPath });
        const ok = fixRes.ok && postCheck.ok && fixRes.fixes.some((fx) => fx.code === expectedFixCode);
        if (ok) passed++;
        else failed++;
        results.push({ id: testId, status: ok ? 'PASS' : 'FAIL', fixesApplied: fixRes.fixesPlannedOrApplied });
      } finally {
        rmSync(tmpW, { recursive: true, force: true });
      }
    }
  }

  // Binary GLB Godot 4.4 EXT_texture_webp compatibility auto-repair check (FIX-GLB-01)
  {
    const gDir = join(KNOWN_DIR, 'MM-079_glb_ext_texture_webp_missing_source');
    if (existsSync(gDir)) {
      const tmpG = mkdtempSync(join(tmpdir(), 'wishsmith-glb-fix-'));
      try {
        cpSync(gDir, tmpG, { recursive: true });
        const fixRes = runFloatFix(tmpG, { apply: true, engine: 'glb_pantry' });
        const postCheck = runFloatCheck(tmpG, { tier: 'fast', engine: 'glb_pantry' });
        const ok = fixRes.ok && postCheck.ok && fixRes.fixes.some((fx) => fx.code === 'FIX-GLB-01');
        if (ok) passed++;
        else failed++;
        results.push({ id: 'MM-079_AUTOFIX_GLB_WEBP', status: ok ? 'PASS' : 'FAIL', fixesApplied: fixRes.fixesPlannedOrApplied });
      } finally {
        rmSync(tmpG, { recursive: true, force: true });
      }
    }
  }

  // Godot 4 unguarded $AnimationPlayer.play() null-crash auto-repair check (FIX-ANIM-01)
  {
    const aDir = join(KNOWN_DIR, 'MM-080_godot4_unsafe_animation_play_null');
    if (existsSync(aDir)) {
      const tmpA = mkdtempSync(join(tmpdir(), 'wishsmith-anim-fix-'));
      try {
        cpSync(aDir, tmpA, { recursive: true });
        const fixRes = runFloatFix(tmpA, { apply: true, godotPath });
        const postCheck = runFloatCheck(tmpA, { tier: godotPath ? 'full' : 'fast', godotPath });
        const ok = fixRes.ok && postCheck.ok && fixRes.fixes.some((fx) => fx.code === 'FIX-ANIM-01');
        if (ok) passed++;
        else failed++;
        results.push({ id: 'MM-080_AUTOFIX_GODOT_ANIM_GUARD', status: ok ? 'PASS' : 'FAIL', fixesApplied: fixRes.fixesPlannedOrApplied });
      } finally {
        rmSync(tmpA, { recursive: true, force: true });
      }
    }
  }

  // Binary GLB OMI_physics_body missing collider.shape auto-repair check (FIX-GLB-02)
  {
    const omiDir = join(KNOWN_DIR, 'MM-082_glb_omi_physics_missing_collider');
    if (existsSync(omiDir)) {
      const tmpOmi = mkdtempSync(join(tmpdir(), 'wishsmith-omi-fix-'));
      try {
        cpSync(omiDir, tmpOmi, { recursive: true });
        const fixRes = runFloatFix(tmpOmi, { apply: true, engine: 'glb_pantry' });
        const postCheck = runFloatCheck(tmpOmi, { tier: 'fast', engine: 'glb_pantry' });
        const ok = fixRes.ok && postCheck.ok && fixRes.fixes.some((fx) => fx.code === 'FIX-GLB-02');
        if (ok) passed++;
        else failed++;
        results.push({ id: 'MM-082_AUTOFIX_OMI_COLLIDER', status: ok ? 'PASS' : 'FAIL', fixesApplied: fixRes.fixesPlannedOrApplied });
      } finally {
        rmSync(tmpOmi, { recursive: true, force: true });
      }
    }
  }

  // Godot 4 undefined InputMap action typo auto-repair check (FIX-GD-INPUT-01)
  {
    const inDir = join(KNOWN_DIR, 'MM-083_godot4_inputmap_action_typo');
    if (existsSync(inDir)) {
      const tmpIn = mkdtempSync(join(tmpdir(), 'wishsmith-input-fix-'));
      try {
        cpSync(inDir, tmpIn, { recursive: true });
        const fixRes = runFloatFix(tmpIn, { apply: true });
        const postCheck = runFloatCheck(tmpIn, { tier: 'fast' });
        const ok = fixRes.ok && postCheck.ok && fixRes.fixes.some((fx) => fx.code === 'FIX-GD-INPUT-01');
        if (ok) passed++;
        else failed++;
        results.push({ id: 'MM-083_AUTOFIX_INPUTMAP_TYPO', status: ok ? 'PASS' : 'FAIL', fixesApplied: fixRes.fixesPlannedOrApplied });
      } finally {
        rmSync(tmpIn, { recursive: true, force: true });
      }
    }
  }

  // Godot 4 static GLB cache _exit_tree() cleanup auto-repair check (FIX-GD-CACHE-01)
  {
    const cDir = join(KNOWN_DIR, 'MM-084_godot4_static_glb_cache_leak');
    if (existsSync(cDir)) {
      const tmpC = mkdtempSync(join(tmpdir(), 'wishsmith-cache-fix-'));
      try {
        cpSync(cDir, tmpC, { recursive: true });
        const fixRes = runFloatFix(tmpC, { apply: true });
        const postCheck = runFloatCheck(tmpC, { tier: 'fast' });
        const ok = fixRes.ok && postCheck.ok && fixRes.fixes.some((fx) => fx.code === 'FIX-GD-CACHE-01');
        if (ok) passed++;
        else failed++;
        results.push({ id: 'MM-084_AUTOFIX_GLB_CACHE_EXIT', status: ok ? 'PASS' : 'FAIL', fixesApplied: fixRes.fixesPlannedOrApplied });
      } finally {
        rmSync(tmpC, { recursive: true, force: true });
      }
    }
  }

  // Oversized uncompressed > 5 MB WAV audio detection proof (ephemeral in tmpdir to keep git lightweight)
  {
    const tmpWav = mkdtempSync(join(tmpdir(), 'wishsmith-wav-big-'));
    try {
      writeFileSync(join(tmpWav, 'index.html'), '<!doctype html><html><body><canvas id="c" width="800" height="600"></canvas></body></html>\n', 'utf8');
      const bigWav = Buffer.alloc(5 * 1024 * 1024 + 1024, 0);
      bigWav.write('RIFF', 0, 'ascii');
      bigWav.write('WAVE', 8, 'ascii');
      writeFileSync(join(tmpWav, 'bgm.wav'), bigWav);
      const chk = runFloatCheck(tmpWav, { tier: 'fast', engine: 'web_game' });
      const ok = !chk.ok && chk.findings.some((f) => f.code === 'FC-AUDIO-01');
      if (ok) passed++;
      else failed++;
      results.push({ id: 'MM-AST-006_OVERSIZED_WAV_E2E', status: ok ? 'PASS' : 'FAIL', expectedCode: 'FC-AUDIO-01' });
    } finally {
      rmSync(tmpWav, { recursive: true, force: true });
    }
  }

  // Closed-loop wishsmith heal E2E proofs across Godot 4, Unity, and HTML5 Web
  {
    const tmpHG = mkdtempSync(join(tmpdir(), 'wishsmith-heal-gd-'));
    try {
      cpSync(BROKEN_FIXTURE_DIR, tmpHG, { recursive: true });
      const h = runHealLoop(tmpHG, { tier: 'fast', apply: true });
      const ok = h.ok && h.before.verdict === 'BLOCK' && h.after.overall === 100 && Boolean(h.reportHtml) && existsSync(h.reportHtml);
      if (ok) passed++;
      else failed++;
      results.push({ id: 'HEAL_GODOT_BROKEN_E2E', status: ok ? 'PASS' : 'FAIL', fixesApplied: h.fixesApplied });
    } finally {
      rmSync(tmpHG, { recursive: true, force: true });
    }
  }
  {
    const uScale = join(KNOWN_DIR, 'MM-UNI-002_zero_local_scale');
    const tmpHU = mkdtempSync(join(tmpdir(), 'wishsmith-heal-uni-'));
    try {
      cpSync(uScale, tmpHU, { recursive: true });
      const h = runHealLoop(tmpHU, { engine: 'unity_static', tier: 'fast', apply: true });
      const ok = h.ok && h.after.overall === 100 && Boolean(h.reportHtml) && existsSync(h.reportHtml);
      if (ok) passed++;
      else failed++;
      results.push({ id: 'HEAL_UNITY_BROKEN_E2E', status: ok ? 'PASS' : 'FAIL', fixesApplied: h.fixesApplied });
    } finally {
      rmSync(tmpHU, { recursive: true, force: true });
    }
  }
  if (browserPath) {
    const wHud = join(KNOWN_DIR, 'MM-WEB-013_clipped_offscreen_hud');
    const tmpHW = mkdtempSync(join(tmpdir(), 'wishsmith-heal-web-'));
    try {
      cpSync(wHud, tmpHW, { recursive: true });
      const h = runHealLoop(tmpHW, { engine: 'web_game', tier: 'full', apply: true, browserPath });
      const ok = h.ok && h.before.errors >= 1 && h.after.overall === 100 && Boolean(h.reportHtml) && existsSync(h.reportHtml);
      if (ok) passed++;
      else failed++;
      results.push({ id: 'HEAL_WEB_CLIPPED_HUD_E2E', status: ok ? 'PASS' : 'FAIL', fixesApplied: h.fixesApplied });
    } finally {
      rmSync(tmpHW, { recursive: true, force: true });
    }

    const tmpCW = mkdtempSync(join(tmpdir(), 'wishsmith-compile-web-'));
    try {
      const recipePath = resolve(__dirname, '..', 'recipes', 'templates', 'showcase-games', 'lantern_keep_courtyard.recipe.json');
      const comp = compileWebRecipe(recipePath, tmpCW);
      const chk = comp.ok ? runFloatCheck(tmpCW, { engine: 'web_game', tier: 'full', browserPath }) : { ok: false };
      const ok = comp.ok && chk.ok && Number(chk.runtimeStats?.input_frame_diff || 0) > 0;
      if (ok) passed++;
      else failed++;
      results.push({ id: 'COMPILE_WEB_RECIPE_LIVE_E2E', status: ok ? 'PASS' : 'FAIL', diff: chk.runtimeStats?.input_frame_diff || 0 });
    } finally {
      rmSync(tmpCW, { recursive: true, force: true });
    }
  }

  return { ok: failed === 0, passed, failed, skipped, godotUsed: Boolean(godotPath), browserUsed: Boolean(browserPath), results };
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  const args = process.argv.slice(2);
  const jsonFlag = args.includes('--json');

  if (args.includes('--record')) {
    const getArg = (flag) => {
      const idx = args.indexOf(flag);
      return idx !== -1 && args[idx + 1] ? args[idx + 1] : null;
    };
    const dest = recordFailure({
      id: getArg('--id'),
      title: getArg('--title'),
      code: getArg('--code'),
      fixtureDir: getArg('--fixture'),
      autoFixable: getArg('--auto-fixable') === 'true',
      kind: getArg('--kind') || 'project',
    });
    console.log(`MUSEUM_RECORD ok path=${dest}`);
    process.exit(0);
  }

  let godotPath = process.env.GODOT || null;
  const gIdx = args.indexOf('--godot');
  if (gIdx !== -1 && args[gIdx + 1]) godotPath = args[gIdx + 1];
  const requireVisual = args.includes('--visual');

  const suite = runMuseumSuite({ godotPath, requireVisual });
  if (jsonFlag) {
    console.log(JSON.stringify(suite, null, 2));
  } else {
    for (const r of suite.results) {
      console.log(`${r.status} ${r.id}${r.expectedCode ? ` (${r.expectedCode})` : ''}`);
    }
    console.log(`MUSEUM ok=${suite.ok} passed=${suite.passed} failed=${suite.failed} skipped=${suite.skipped}`);
  }
  process.exit(suite.ok ? 0 : 1);
}

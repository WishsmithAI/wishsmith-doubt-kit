// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR Apache-2.0
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { runStaticChecks } from '../float-check/checks/static_checks.mjs';
import { runGodotRuntimeCheck } from '../float-check/checks/godot_runtime_check.mjs';
import { runPantryAudit } from '../float-check/checks/pantry_check.mjs';
import { runWebStaticChecks, runWebRuntimeCheckSync } from './web_game_adapter.mjs';
import { runUnityStaticChecks } from './unity_static_adapter.mjs';

function hasFileWithExt(dir, exts, depth = 0) {
  if (depth > 3 || !existsSync(dir)) return false;
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (e.name.startsWith('.') || e.name === 'node_modules' || e.name === 'Library') continue;
    const full = join(dir, e.name);
    if (e.isDirectory()) {
      if (hasFileWithExt(full, exts, depth + 1)) return true;
    } else if (exts.some((ext) => e.name.toLowerCase().endsWith(ext))) {
      return true;
    }
  }
  return false;
}

/**
 * Auto-detects the game engine / asset format of any project directory.
 * Supported adapters: 'godot4' | 'web_game' | 'unity_static' | 'glb_pantry'
 */
export function detectProjectEngine(projectDir, forcedEngine = null) {
  if (forcedEngine) {
    const norm = String(forcedEngine).toLowerCase();
    if (norm === 'godot' || norm === 'godot4') return 'godot4';
    if (norm === 'web' || norm === 'web_game' || norm === 'html5' || norm === 'threejs') return 'web_game';
    if (norm === 'unity' || norm === 'unity_static') return 'unity_static';
    if (norm === 'glb' || norm === 'pantry' || norm === 'glb_pantry') return 'glb_pantry';
  }
  const absDir = resolve(projectDir);
  if (existsSync(join(absDir, 'project.godot'))) return 'godot4';
  if (
    existsSync(join(absDir, 'ProjectSettings', 'ProjectVersion.txt')) ||
    (existsSync(join(absDir, 'Assets')) && hasFileWithExt(join(absDir, 'Assets'), ['.unity', '.prefab', '.cs']))
  ) {
    return 'unity_static';
  }
  if (existsSync(join(absDir, 'index.html'))) return 'web_game';
  if (existsSync(join(absDir, 'index.json'))) {
    try {
      const idx = JSON.parse(readFileSync(join(absDir, 'index.json'), 'utf8'));
      if (idx?.schema === 'wishsmith.pantry/1' || Array.isArray(idx?.assets)) return 'glb_pantry';
    } catch {
      return 'glb_pantry';
    }
  }
  return 'godot4';
}

export function runAdapterCheck(projectDir, opts = {}) {
  const absDir = resolve(projectDir);
  const tier = opts.tier || 'fast';
  const engine = detectProjectEngine(absDir, opts.engine || null);

  if (engine === 'godot4') {
    const staticRes = runStaticChecks(absDir);
    let allFindings = [...staticRes.findings];
    let runtimeRes = null;
    if (tier === 'full' || tier === 'visual') {
      runtimeRes = runGodotRuntimeCheck(absDir, opts);
      const runtimeProbeRan = runtimeRes.stats && runtimeRes.stats.schema === 'wishsmith.probe_report/2';
      if (runtimeProbeRan) {
        allFindings = allFindings.filter(
          (f) => !(f.code === 'FC-FLOAT-01' && f.file !== 'data/recipe_baked.json') && f.code !== 'FC-CAM-01',
        );
      }
      allFindings.push(...runtimeRes.findings);
    }
    return {
      ok: allFindings.every((f) => f.severity !== 'error'),
      engine: 'godot4',
      tier,
      projectDir: absDir,
      findings: allFindings,
      staticStats: { ...staticRes.stats, engine: 'godot4' },
      runtimeStats: runtimeRes ? runtimeRes.stats : null,
    };
  }

  if (engine === 'web_game') {
    const staticRes = runWebStaticChecks(absDir);
    const allFindings = [...staticRes.findings];
    let runtimeRes = null;
    if (tier === 'full' || tier === 'visual') {
      runtimeRes = runWebRuntimeCheckSync(absDir, {
        tier,
        browserPath: opts.browserPath || null,
        screenshotPath: opts.screenshotPath || null,
      });
      allFindings.push(...(runtimeRes.findings || []));
    }
    return {
      ok: allFindings.every((f) => f.severity !== 'error'),
      engine: 'web_game',
      tier,
      projectDir: absDir,
      findings: allFindings,
      staticStats: staticRes.stats,
      runtimeStats: runtimeRes ? runtimeRes.stats : null,
    };
  }

  if (engine === 'unity_static') {
    const staticRes = runUnityStaticChecks(absDir);
    return {
      ok: staticRes.ok,
      engine: 'unity_static',
      tier: 'fast',
      projectDir: absDir,
      findings: staticRes.findings,
      staticStats: staticRes.stats,
      runtimeStats: null,
    };
  }

  if (engine === 'glb_pantry') {
    const pantryRes = runPantryAudit(absDir);
    return {
      ok: pantryRes.ok,
      engine: 'glb_pantry',
      tier: 'fast',
      projectDir: absDir,
      findings: pantryRes.findings,
      staticStats: { ...pantryRes.stats, engine: 'glb_pantry' },
      runtimeStats: null,
    };
  }

  throw new Error(`Unsupported engine adapter: ${engine}`);
}

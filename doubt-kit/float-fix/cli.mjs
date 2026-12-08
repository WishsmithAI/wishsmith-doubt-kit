#!/usr/bin/env node
// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR Apache-2.0
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runFloatCheck } from '../float-check/cli.mjs';
import { detectProjectEngine } from '../adapters/registry.mjs';
import { fixUnityProject } from '../adapters/unity_fixer.mjs';
import { runWebAutoFix } from '../adapters/web_fixer.mjs';
import { fixScenesInProject } from './fixers/scene_fixer.mjs';
import { fixGdscriptsInProject } from './fixers/gdscript_fixer.mjs';
import { fixBakedRecipeInProject } from './fixers/recipe_fixer.mjs';
import { fixGlbsInProject } from './fixers/glb_fixer.mjs';
import { fixVoxelBlueprintsInProject } from '../float-check/checks/v21_guards.mjs';

export function runFloatFix(projectDir, opts = {}) {
  const absDir = resolve(projectDir);
  const apply = Boolean(opts.apply);
  const godotPath = opts.godotPath || null;
  const engine = detectProjectEngine(absDir, opts.engine || null);

  if (engine === 'web_game') {
    const checkTier = opts.browserPath ? 'full' : 'fast';
    const before = runFloatCheck(absDir, { tier: checkTier, engine: 'web_game', browserPath: opts.browserPath || null });
    const fixRes = runWebAutoFix(absDir, { apply, ensureScrollLock: Boolean(opts.ensureScrollLock) });
    const voxelFixes = fixVoxelBlueprintsInProject(absDir, apply);
    const allWebFixes = [...fixRes.fixes, ...voxelFixes];
    const after = apply
      ? runFloatCheck(absDir, { tier: checkTier, engine: 'web_game', browserPath: opts.browserPath || null })
      : before;
    const report = {
      engine: 'web_game',
      mode: apply ? 'apply' : 'dry-run',
      projectDir: absDir,
      beforeErrors: before.findings.filter((f) => f.severity !== 'warn').length,
      fixesPlannedOrApplied: allWebFixes.length,
      afterErrors: after.findings.filter((f) => f.severity !== 'warn').length,
      ok: apply ? after.ok : true,
      fixes: allWebFixes,
      remainingFindings: after.findings,
    };
    if (apply) {
      writeFileSync(join(absDir, '.wishsmith-fix-report.json'), JSON.stringify(report, null, 2) + '\n', 'utf8');
    }
    return report;
  }

  if (engine === 'unity_static') {
    const before = runFloatCheck(absDir, { tier: 'fast', engine: 'unity_static' });
    const fixes = fixUnityProject(absDir, apply);
    const after = apply ? runFloatCheck(absDir, { tier: 'fast', engine: 'unity_static' }) : before;
    const report = {
      engine: 'unity_static',
      mode: apply ? 'apply' : 'dry-run',
      projectDir: absDir,
      beforeErrors: before.findings.length,
      fixesPlannedOrApplied: fixes.length,
      afterErrors: after.findings.length,
      ok: apply ? after.ok : true,
      fixes,
      remainingFindings: after.findings,
    };
    if (apply) {
      writeFileSync(join(absDir, '.wishsmith-fix-report.json'), JSON.stringify(report, null, 2) + '\n', 'utf8');
    }
    return report;
  }

  if (engine === 'glb_pantry') {
    const before = runFloatCheck(absDir, { tier: 'fast', engine: 'glb_pantry' });
    const fixes = fixGlbsInProject(absDir, apply);
    const after = apply ? runFloatCheck(absDir, { tier: 'fast', engine: 'glb_pantry' }) : before;
    const report = {
      engine: 'glb_pantry',
      mode: apply ? 'apply' : 'dry-run',
      projectDir: absDir,
      beforeErrors: before.findings.length,
      fixesPlannedOrApplied: fixes.length,
      afterErrors: after.findings.length,
      ok: apply ? after.ok : true,
      fixes,
      remainingFindings: after.findings,
    };
    if (apply) {
      writeFileSync(join(absDir, '.wishsmith-fix-report.json'), JSON.stringify(report, null, 2) + '\n', 'utf8');
    }
    return report;
  }

  let groundY = 0;
  const bakedPath = join(absDir, 'data', 'recipe_baked.json');
  if (existsSync(bakedPath)) {
    try {
      const baked = JSON.parse(readFileSync(bakedPath, 'utf8'));
      if (Array.isArray(baked?.towns) && typeof baked.towns[0]?.ground_y === 'number') {
        groundY = baked.towns[0].ground_y;
      }
    } catch {
      // ignore
    }
  }

  const checkTier = godotPath ? 'full' : 'fast';
  const before = runFloatCheck(absDir, { tier: checkTier, godotPath });
  let probeFindings = before.findings.filter((f) => typeof f.snap_delta_y === 'number');
  if (probeFindings.length === 0) {
    const cachedProbePath = opts.probeReportPath
      ? resolve(opts.probeReportPath)
      : join(absDir, '.wishsmith-cache', 'probe_report.json');
    if (existsSync(cachedProbePath)) {
      try {
        const cached = JSON.parse(readFileSync(cachedProbePath, 'utf8'));
        probeFindings = (cached.findings || []).filter((f) => typeof f.snap_delta_y === 'number');
      } catch {
        // ignore
      }
    }
  }

  const sceneFixes = fixScenesInProject(absDir, groundY, apply, { probeFindings });
  const gdFixes = fixGdscriptsInProject(absDir, apply);
  const recipeFixes = fixBakedRecipeInProject(absDir, apply);
  const voxelFixes = fixVoxelBlueprintsInProject(absDir, apply);
  const glbFixes = fixGlbsInProject(absDir, apply);
  const fixes = [...sceneFixes, ...gdFixes, ...recipeFixes, ...voxelFixes, ...glbFixes];
  const after = apply ? runFloatCheck(absDir, { tier: checkTier, godotPath }) : before;

  const report = {
    mode: apply ? 'apply' : 'dry-run',
    projectDir: absDir,
    beforeErrors: before.findings.length,
    fixesPlannedOrApplied: fixes.length,
    afterErrors: after.findings.length,
    ok: apply ? after.ok : true,
    fixes,
    remainingFindings: after.findings,
  };

  if (apply) {
    writeFileSync(join(absDir, '.wishsmith-fix-report.json'), JSON.stringify(report, null, 2) + '\n', 'utf8');
  }
  return report;
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  const args = process.argv.slice(2);
  const jsonFlag = args.includes('--json');
  const applyFlag = args.includes('--apply');
  let godotPath = null;
  let browserPath = null;
  let engine = null;
  let probeReportPath = null;
  let projectDir = null;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--godot' && args[i + 1]) godotPath = args[++i];
    else if (a === '--browser' && args[i + 1]) browserPath = args[++i];
    else if (a === '--engine' && args[i + 1]) engine = args[++i];
    else if (a === '--probe-report' && args[i + 1]) probeReportPath = args[++i];
    else if (!a.startsWith('--') && !projectDir) projectDir = a;
  }
  if (!projectDir) {
    console.error('Usage: float-fix <project-dir> [--engine auto|godot4|unity|web] [--apply|--dry-run] [--godot <path>] [--browser <path>] [--probe-report <json>] [--json]');
    process.exit(2);
  }
  const res = runFloatFix(projectDir, { apply: applyFlag, engine, godotPath, browserPath, probeReportPath });
  if (jsonFlag) {
    console.log(JSON.stringify(res, null, 2));
  } else {
    for (const fx of res.fixes) {
      console.log(`${fx.code} ${fx.file} ${fx.detail}`);
    }
    console.log(`FLOAT_FIX mode=${res.mode} fixes=${res.fixesPlannedOrApplied} before=${res.beforeErrors} after=${res.afterErrors}`);
  }
  process.exit(applyFlag && !res.ok ? 1 : 0);
}

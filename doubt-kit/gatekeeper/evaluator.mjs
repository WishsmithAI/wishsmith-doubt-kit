// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR Apache-2.0
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { validateRecipe, validateRecipeFile } from '../../recipes/schema/validator.mjs';
import { runFloatCheck } from '../float-check/cli.mjs';
import { computeScores } from './scoring.mjs';
export {
  autofixThreeR187InProject,
  autofixThreeR187Source,
  checkHud960x540NonOverlap,
  detectThreeR187Deprecations,
  isValidGodot47SceneHeader,
  runGodot47AndThree187Gates,
  runGodot47Gates,
} from './godot47_and_three187_gates.mjs';

export function runGatekeeper(projectDir, opts = {}) {
  const absDir = resolve(projectDir);
  const tier = opts.tier || (opts.godotPath ? 'full' : 'fast');

  let recipeRes = null;
  if (opts.recipePath) {
    recipeRes = validateRecipeFile(resolve(opts.recipePath));
  } else if (existsSync(join(absDir, 'data', 'recipe_baked.json'))) {
    try {
      const raw = JSON.parse(readFileSync(join(absDir, 'data', 'recipe_baked.json'), 'utf8'));
      delete raw._meta;
      recipeRes = validateRecipe(raw);
    } catch (err) {
      recipeRes = { ok: false, errors: [{ code: 'RC-ENV-01', path: '$', detail: `invalid recipe_baked.json: ${err.message}` }] };
    }
  }

  const floatRes = runFloatCheck(absDir, {
    tier,
    godotPath: opts.godotPath,
    screenshotPath: opts.screenshotPath,
  });

  let baselineDiff = null;
  if (opts.baselinePath && existsSync(resolve(opts.baselinePath))) {
    try {
      const base = JSON.parse(readFileSync(resolve(opts.baselinePath), 'utf8'));
      baselineDiff = {
        baselineVerdict: base.verdict,
        baselineOverall: base.scores?.overall ?? null,
      };
    } catch {
      baselineDiff = null;
    }
  }

  const scores = computeScores(recipeRes, floatRes, null);
  const regressions = [];
  if (baselineDiff && typeof baselineDiff.baselineOverall === 'number' && scores.overall < baselineDiff.baselineOverall) {
    regressions.push(`score regressed from ${baselineDiff.baselineOverall} to ${scores.overall}`);
  }

  const report = {
    schema: 'wishsmith.gatekeeper/1',
    projectDir: absDir,
    tier,
    verdict: regressions.length > 0 && scores.verdict === 'PASS' ? 'WARN' : scores.verdict,
    scores,
    recipeOk: recipeRes ? recipeRes.ok : null,
    recipeErrors: recipeRes ? recipeRes.errors : [],
    floatCheckOk: floatRes.ok,
    findings: floatRes.findings,
    runtimeStats: floatRes.runtimeStats,
    regressions,
    timestamp: new Date().toISOString(),
  };

  writeFileSync(join(absDir, 'gatekeeper-report.json'), JSON.stringify(report, null, 2) + '\n', 'utf8');
  return report;
}

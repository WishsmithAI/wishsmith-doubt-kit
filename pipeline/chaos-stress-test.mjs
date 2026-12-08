#!/usr/bin/env node
// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * Adversarial Chaos Mutation Stress Suite for Wishsmith Doubt Kit.
 * Compiles real games into isolated temp directories, injects 6 distinct real-world
 * runtime, physics, security, web-export, and custom-asset defects, and asserts 100% catch rate.
 */
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compileRecipe } from '../recipes/compiler/compile_recipe.mjs';
import { runFloatCheck } from '../doubt-kit/float-check/cli.mjs';
import { runGatekeeper } from '../doubt-kit/gatekeeper/evaluator.mjs';
import { findBrowserBinary } from '../doubt-kit/adapters/web_game_adapter.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');
const BASE_RECIPE = join(ROOT, 'recipes/templates/homeschool-portals/voxel_fractions_quarry.recipe.json');

export function runChaosStressSuite(opts = {}) {
  const godotPath = opts.godotPath || process.env.GODOT || null;
  const results = [];

  const withCompiledCopy = (fn) => {
    const dir = mkdtempSync(join(tmpdir(), 'ws-chaos-mut-'));
    try {
      const comp = compileRecipe(BASE_RECIPE, dir);
      if (!comp.ok) throw new Error('base compile failed');
      return fn(dir);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  };

  // Mutation 1: Missing custom_assets .glb must fail fast (RC-AST-03), never silently fallback
  {
    const dir = mkdtempSync(join(tmpdir(), 'ws-chaos-ast-'));
    try {
      const r = JSON.parse(readFileSync(BASE_RECIPE, 'utf8'));
      r.custom_assets = { cottage: 'assets/custom/does_not_exist.glb' };
      const rPath = join(dir, 'bad_custom.recipe.json');
      writeFileSync(rPath, JSON.stringify(r, null, 2));
      const comp = compileRecipe(rPath, join(dir, 'out'));
      const ok = !comp.ok && comp.errors.some((e) => e.code === 'RC-AST-03');
      results.push({ id: 'MUT-01_missing_custom_glb_failfast', ok, expected: 'RC-AST-03', observed: (comp.errors || []).map((e) => e.code) });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }

  // Mutation 2: Tampering baked recipe_baked.json with kid-safety banned word must BLOCK Gatekeeper (RC-KS-01)
  withCompiledCopy((dir) => {
    const bp = join(dir, 'data', 'recipe_baked.json');
    const baked = JSON.parse(readFileSync(bp, 'utf8'));
    baked.arc.opening_prompt = 'Bring a weapon into the quarry!';
    writeFileSync(bp, JSON.stringify(baked, null, 2));
    const gk = runGatekeeper(dir, { tier: 'fast' });
    const ok = gk.verdict === 'BLOCK' && gk.recipeErrors.some((e) => e.code === 'RC-KS-01');
    results.push({ id: 'MUT-02_tampered_baked_recipe_kidsafety', ok, expected: 'RC-KS-01', observed: gk.recipeErrors.map((e) => e.code) });
  });

  // Mutation 3: Injecting HTTPRequest.new() into compiled kids' portal must BLOCK (FC-PRIV-01)
  withCompiledCopy((dir) => {
    writeFileSync(join(dir, 'scripts', 'sneaky_ping.gd'), 'extends Node\nfunc ping():\n\tvar h = HTTPRequest.new()\n\tadd_child(h)\n');
    const fc = runFloatCheck(dir, { tier: 'fast' });
    const ok = !fc.ok && fc.findings.some((f) => f.code === 'FC-PRIV-01');
    results.push({ id: 'MUT-03_injected_coppa_httprequest', ok, expected: 'FC-PRIV-01', observed: fc.findings.map((f) => f.code) });
  });

  // Mutation 4: Injecting Thread.new() into single-threaded Web portal must BLOCK (FC-WEB-01)
  withCompiledCopy((dir) => {
    writeFileSync(join(dir, 'scripts', 'web_thread.gd'), 'extends Node\nfunc run():\n\tvar t = Thread.new()\n\tprint(t)\n');
    const fc = runFloatCheck(dir, { tier: 'fast' });
    const ok = !fc.ok && fc.findings.some((f) => f.code === 'FC-WEB-01');
    results.push({ id: 'MUT-04_injected_web_thread', ok, expected: 'FC-WEB-01', observed: fc.findings.map((f) => f.code) });
  });

  if (godotPath) {
    // Mutation 5: Breaking GroundBody collider inside compiled world must catch FC-RT-FALL live
    withCompiledCopy((dir) => {
      const wbPath = join(dir, 'scripts', 'world_builder.gd');
      const wb = readFileSync(wbPath, 'utf8').replace(
        '_attach_box_collider(floor_body, Vector3(radius * 2.2, 1.0, radius * 2.2), Vector3(0.0, -0.5, 0.0))',
        '# MUTATED: removed floor collider!',
      );
      writeFileSync(wbPath, wb);
      const fc = runFloatCheck(dir, { tier: 'full', godotPath });
      const ok = !fc.ok && fc.findings.some((f) => f.code === 'FC-RT-FALL' || f.code === 'FC-RT-COLLIDER');
      results.push({ id: 'MUT-05_deleted_floor_collider_live', ok, expected: 'FC-RT-FALL|FC-RT-COLLIDER', observed: [...new Set(fc.findings.map((f) => f.code))] });
    });

    // Mutation 6: Disabling _on_toggle_room in main.gd must be caught by real bot room round-trip check (FC-RT-INTERACT)
    withCompiledCopy((dir) => {
      const mp = join(dir, 'scripts', 'main.gd');
      const m = readFileSync(mp, 'utf8').replace('func _on_toggle_room() -> void:\n', 'func _on_toggle_room() -> void:\n\treturn\n');
      writeFileSync(mp, m);
      const fc = runFloatCheck(dir, { tier: 'full', godotPath });
      const ok = !fc.ok && fc.findings.some((f) => f.code === 'FC-RT-INTERACT');
      results.push({ id: 'MUT-06_broken_room_toggle_live_bot', ok, expected: 'FC-RT-INTERACT', observed: [...new Set(fc.findings.map((f) => f.code))] });
    });
  }

  // Mutation 7: Deleting a Unity .meta file on a clean Unity project must trigger FC-UNI-GUID-01
  {
    const dir = mkdtempSync(join(tmpdir(), 'ws-chaos-uni-'));
    try {
      cpSync(join(ROOT, 'mistake-museum/known-good/MM-GOOD-UNI-01_clean_unity_3d_scene'), dir, { recursive: true });
      rmSync(join(dir, 'Assets/Scripts/HeroController.cs.meta'));
      const fc = runFloatCheck(dir, { tier: 'fast' });
      const ok = !fc.ok && fc.engine === 'unity_static' && fc.findings.some((f) => f.code === 'FC-UNI-GUID-01');
      results.push({ id: 'MUT-07_deleted_unity_meta_guid', ok, expected: 'FC-UNI-GUID-01', observed: fc.findings.map((f) => f.code) });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }

  // Mutation 8: Breaking event listener on live HTML5 Web game must be caught by CDP FC-RT-STUCK
  const browserBin = findBrowserBinary(opts.browserPath || null);
  if (browserBin) {
    const dir = mkdtempSync(join(tmpdir(), 'ws-chaos-web-'));
    try {
      cpSync(join(ROOT, 'recipes/templates/web-games/starlight_math_glider'), dir, { recursive: true });
      const jsPath = join(dir, 'game.js');
      // Freeze loop + strip key listener so canvas never updates
      writeFileSync(
        jsPath,
        `const ctx=document.getElementById('game-canvas').getContext('2d');ctx.fillStyle='#0f172a';ctx.fillRect(0,0,1280,720);ctx.fillStyle='#38bdf8';ctx.fillRect(200,300,120,80);ctx.fillStyle='#4ade80';ctx.fillRect(600,260,90,90);\n`,
      );
      const fc = runFloatCheck(dir, { tier: 'full', browserPath: browserBin });
      const ok = !fc.ok && fc.engine === 'web_game' && fc.findings.some((f) => f.code === 'FC-RT-STUCK');
      results.push({ id: 'MUT-08_frozen_html5_game_live_cdp', ok, expected: 'FC-RT-STUCK', observed: fc.findings.map((f) => f.code) });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }

  return {
    ok: results.every((r) => r.ok),
    passed: results.filter((r) => r.ok).length,
    total: results.length,
    godotUsed: Boolean(godotPath),
    browserUsed: Boolean(browserBin),
    results,
  };
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  const args = process.argv.slice(2);
  const gIdx = args.indexOf('--godot');
  const godotPath = gIdx !== -1 && args[gIdx + 1] ? args[gIdx + 1] : process.env.GODOT || null;
  const res = runChaosStressSuite({ godotPath });
  for (const r of res.results) {
    console.log(`${r.ok ? 'PASS' : 'FAIL'} ${r.id} (${r.expected})`);
  }
  console.log(`CHAOS_STRESS ok=${res.ok} passed=${res.passed}/${res.total} godot=${res.godotUsed}`);
  process.exit(res.ok ? 0 : 1);
}

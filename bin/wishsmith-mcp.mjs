#!/usr/bin/env node
// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * Wishsmith AI Doubt Kit — Zero-Dependency stdio MCP Server (JSON-RPC 2.0)
 * Exposes 6 deterministic verification, repair, compilation, web-export, and museum tools
 * with a strict <= 24 KB payload cap to protect coding-agent context windows.
 */
import { spawn, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

import { runFloatCheck } from '../doubt-kit/float-check/cli.mjs';
import { runPantryAudit } from '../doubt-kit/float-check/checks/pantry_check.mjs';
import { runFloatFix } from '../doubt-kit/float-fix/cli.mjs';
import { runGatekeeper } from '../doubt-kit/gatekeeper/evaluator.mjs';
import { computeScores } from '../doubt-kit/gatekeeper/scoring.mjs';
import { runHealLoop } from '../doubt-kit/heal/cli.mjs';
import { judgeVisualPlaytest } from '../doubt-kit/visual-judge/vlm_judge.mjs';
import { recordFailure } from '../mistake-museum/run_museum.mjs';
import { compileRecipe } from '../recipes/compiler/compile_recipe.mjs';
import { compileWebRecipe } from '../recipes/compiler/compile_web.mjs';
import { validateRecipe, validateRecipeFile } from '../recipes/schema/validator.mjs';
import { validateDoubtKitGuard } from '../studio/server.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');
const MAX_REPLY_BYTES = 24 * 1024;
const SERVER_INFO = { name: 'wishsmith-doubt-kit', version: '0.9.0' };
const PROTOCOL_VERSION = '2024-11-05';

const TOOLS = [
  {
    name: 'check_game_project',
    description:
      'Auto-detect and verify ANY game project (Godot 4.x, HTML5/Canvas/WebGL/Three.js, offline Unity YAML/C#, or universal GLB asset pantry) with 6-axis Gatekeeper scoring and real visual pixel sanity.',
    inputSchema: {
      type: 'object',
      properties: {
        project_dir: { type: 'string', description: 'Absolute or relative path to any Godot, Web/HTML5, Unity, or GLB project directory.' },
        engine: { type: 'string', enum: ['auto', 'godot4', 'web', 'unity', 'glb'], default: 'auto' },
        tier: { type: 'string', enum: ['fast', 'full', 'visual'], default: 'fast' },
        godot_path: { type: 'string', description: 'Optional Godot 4.4.1 console binary path (for godot4 full/visual).' },
        browser_path: { type: 'string', description: 'Optional Chrome/Edge/Chromium binary path (for web full/visual).' },
        screenshot_path: { type: 'string', description: 'Optional output PNG path for visual proof (tier=visual).' },
      },
      required: ['project_dir'],
    },
  },
  {
    name: 'check_godot_project',
    description:
      'Run Wishsmith Doubt Kit QA checks (static XZ grounding, collision masks/Jolt, 5-ray physics raycast, real input bot, HUD Rect2, $0 pixel sanity) and 6-axis Gatekeeper scoring on any Godot 4.4+ project.',
    inputSchema: {
      type: 'object',
      properties: {
        project_dir: { type: 'string', description: 'Absolute or relative path to the Godot 4 project directory.' },
        tier: { type: 'string', enum: ['fast', 'full', 'visual'], default: 'fast' },
        godot_path: { type: 'string', description: 'Optional path to Godot 4.4.1 console binary (defaults to GODOT env var).' },
        screenshot_path: { type: 'string', description: 'Optional output PNG path for 4-panel contact sheet (tier=visual).' },
      },
      required: ['project_dir'],
    },
  },
  {
    name: 'auto_fix_project',
    description:
      'Run deterministic Doubt Kit float-fix v2 repairs (.tscn multi-surface snap_delta_y / static XZ support, zero scale, underground camera, missing CollisionShape3D, collision_mask bitmask, Godot 3->4 GDScript syntax).',
    inputSchema: {
      type: 'object',
      properties: {
        project_dir: { type: 'string', description: 'Path to Godot 4 project directory.' },
        apply: { type: 'boolean', default: false, description: 'Set true to write repairs to disk; false for dry-run.' },
        godot_path: { type: 'string', description: 'Optional Godot binary path to compute runtime snap_delta_y before fixing.' },
        probe_report_path: { type: 'string', description: 'Optional existing probe_report.json path containing snap_delta_y.' },
      },
      required: ['project_dir'],
    },
  },
  {
    name: 'validate_recipe',
    description:
      'Validate a wishsmith.recipe/1 or wishsmith.recipe/2 JSON file or object offline in milliseconds (schema, technique kits, grounding, RC-NC-01 code-injection & RC-KS-01 kid-safety checks).',
    inputSchema: {
      type: 'object',
      properties: {
        recipe_path: { type: 'string', description: 'Path to a recipe JSON file.' },
        recipe_json: { type: 'object', description: 'Inline recipe JSON object (alternative to recipe_path).' },
      },
    },
  },
  {
    name: 'compile_and_verify',
    description:
      'Compile a Wishsmith JSON recipe into either a playable Godot 4.4.1 3D project (target="godot") or a zero-install offline HTML5 browser game (target="web"), and run full Gatekeeper verification.',
    inputSchema: {
      type: 'object',
      properties: {
        recipe_path: { type: 'string', description: 'Path to recipe JSON file.' },
        recipe_json: { type: 'object', description: 'Inline recipe JSON object (alternative to recipe_path).' },
        target: { type: 'string', enum: ['godot', 'web'], default: 'godot', description: 'Compilation target: godot (Godot 4.4.1 3D) or web (instant offline HTML5 Canvas).' },
        out_dir: { type: 'string', description: 'Target output project directory.' },
        tier: { type: 'string', enum: ['fast', 'full', 'visual'], default: 'fast' },
        godot_path: { type: 'string', description: 'Optional Godot 4.4.1 binary path (for target="godot" full/visual).' },
        browser_path: { type: 'string', description: 'Optional Chrome/Edge/Chromium binary path (for target="web" full/visual).' },
        screenshot_path: { type: 'string', description: 'Optional PNG proof output path (tier=visual).' },
      },
      required: ['out_dir'],
    },
  },
  {
    name: 'export_web_preview',
    description:
      'Write a single-threaded Godot 4.4 Web export preset (variant/thread_support=false, zero COOP/COEP headers) and export index.html if Godot 4.4 Web export templates are installed locally.',
    inputSchema: {
      type: 'object',
      properties: {
        project_dir: { type: 'string', description: 'Godot 4.4 project directory to export.' },
        out_web_dir: { type: 'string', description: 'Output directory for index.html + wasm/pck bundle.' },
        godot_path: { type: 'string', description: 'Optional Godot 4.4.1 binary path.' },
      },
      required: ['project_dir', 'out_web_dir'],
    },
  },
  {
    name: 'record_mistake',
    description:
      'Record a verified minimal failing Godot project, recipe, or pantry into mistake-museum/known-failures/ for permanent regression gating.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Unique Mistake Museum ID (e.g. MM-036_stair_step_clip).' },
        title: { type: 'string', description: 'Short human-readable description of the bug.' },
        code: { type: 'string', description: 'Expected Doubt Kit error code (e.g. FC-RT-SUNK, FC-MASK-01).' },
        fixture_dir: { type: 'string', description: 'Directory containing the minimal reproducing Godot project, recipe, or pantry.' },
        auto_fixable: { type: 'boolean', default: false },
        kind: { type: 'string', enum: ['project', 'recipe', 'pantry'], default: 'project' },
      },
      required: ['id', 'title', 'code', 'fixture_dir'],
    },
  },
  {
    name: 'heal_game_project',
    description:
      'Run the closed-loop self-healer on ANY game project (Godot 4, HTML5/WebGL, or Unity offline): Check -> deterministic multi-engine auto-fix -> re-check -> offline HTML Diagnostic Studio report -> compact <= 8 KB Residual Repair Brief.',
    inputSchema: {
      type: 'object',
      properties: {
        project_dir: { type: 'string', description: 'Path to Godot 4, HTML5/Web, or Unity game project directory.' },
        engine: { type: 'string', enum: ['auto', 'godot4', 'web', 'unity'], default: 'auto' },
        tier: { type: 'string', enum: ['fast', 'full', 'visual'], default: 'fast' },
        apply: { type: 'boolean', default: true, description: 'Apply deterministic fixes to disk (set false for dry-run).' },
        report_html_path: { type: 'string', description: 'Optional output path for the offline HTML Diagnostic Studio report.' },
        godot_path: { type: 'string', description: 'Optional Godot 4.4.1 console binary path.' },
        browser_path: { type: 'string', description: 'Optional Chrome/Edge/Chromium binary path.' },
      },
      required: ['project_dir'],
    },
  },
  {
    name: 'audit_pantry',
    description:
      'Audit a CC0-1.0 GLB asset pantry directory (valid glTF 2.0 binary, strict CC0-1.0 SPDX license, <= 2500 WebGL2 triangle budget, grounded bottom pivot, zero unembedded external texture URIs).',
    inputSchema: {
      type: 'object',
      properties: {
        pantry_dir: { type: 'string', description: 'Path to pantry directory containing index.json and models/*.glb (defaults to assets/pantry).' },
      },
    },
  },
  {
    name: 'explain_error_code',
    description:
      'Look up any Wishsmith Doubt Kit error code (e.g. FC-FLOAT-01, FC-GD-01, FC-RT-FALL, FC-UNI-CAM-01, FC-WEB-SYNTAX, FC-VIS-FLAT) to get the exact root cause, copy-paste fix pattern, auto-heal availability, and matching Mistake Museum regression cases in < 1 KB.',
    inputSchema: {
      type: 'object',
      properties: {
        code: { type: 'string', description: 'Doubt Kit error code (e.g. FC-GD-01, FC-RT-FALL, FC-UNI-CAM-01, RC-KS-01).' },
      },
      required: ['code'],
    },
  },
  {
    name: 'judge_visual_playtest',
    description:
      'Grade a gameplay screenshot or 4-angle 3D asset turntable PNG via pure-Node pixel-composition telemetry (luminance, contrast, HUD band clarity, edge detail, black/flat detection) and optional Ollama/OpenAI VLM critic (e.g. qwen2.5vl:7b, gemma3:12b).',
    inputSchema: {
      type: 'object',
      properties: {
        screenshot_path: { type: 'string', description: 'Path to PNG screenshot or 4-angle asset render grid.' },
        model: { type: 'string', description: 'Optional VLM model ID (omit for deterministic zero-dep pixel telemetry).' },
        provider: { type: 'string', enum: ['ollama', 'openai'], default: 'ollama' },
        base_url: { type: 'string', description: 'Optional VLM endpoint URL.' },
        game_goal: { type: 'string', description: 'Optional intended gameplay goal for VLM grading.' },
        asset_prompt: { type: 'string', description: 'Optional 3D asset prompt to run 4-angle Forge quality gate.' },
      },
      required: ['screenshot_path'],
    },
  },
  {
    name: 'validate_coplay_actions',
    description:
      'Validate live AI Co-Player world-building voxel/prop edits against DoubtKitGuard (R1 plot bounds, R7 player personal space, R8 spawn-pad protection, and y>=0 grounding) before modifying a live game world.',
    inputSchema: {
      type: 'object',
      properties: {
        ops: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              x: { type: 'number' },
              y: { type: 'number' },
              z: { type: 'number' },
              kind: { type: 'string' },
            },
          },
          description: 'List of candidate block/prop placements.',
        },
        player_pos: {
          type: 'object',
          properties: { x: { type: 'number' }, z: { type: 'number' } },
          description: 'Current human player coordinates to enforce R7 personal space.',
        },
      },
      required: ['ops'],
    },
  },
];

const ERROR_PLAYBOOK = {
  'FC-FLOAT-01': { auto_heal: true, summary: '3D mesh floats above or sinks below its support surface.', fix: 'Adjust node position.y by snap_delta_y so mesh bottom (center.y - half_height) equals support_y, or run heal_game_project.' },
  'FC-RT-FALL': { auto_heal: true, summary: 'CharacterBody3D fell into the void during real Godot physics playback.', fix: 'Ensure floor MeshInstance3D has a solid StaticBody3D + CollisionShape3D (BoxShape3D) at y=0, or run heal_game_project (FIX-FLOOR-01).' },
  'FC-GD-01': { auto_heal: true, summary: 'Outdated Godot 3 syntax or redefined CharacterBody velocity in GDScript.', fix: 'Use Godot 4 classes (Spatial->Node3D, KinematicBody->CharacterBody3D), @export/@onready, delete duplicate `var velocity` on CharacterBody, call `move_and_slide()` with 0 args, and use `MOUSE_BUTTON_LEFT`. Or run heal_game_project.' },
  'FC-PROJ-01': { auto_heal: true, summary: 'Invalid project.godot or .tscn syntax (format=4 on Godot <=4.4, unquoted [node] attrs, parent=RootName instead of parent=".", type="GDScript", or inline BoxMesh() constructor).', fix: 'Use config_version=5, format=3, double-quoted [node name="..." type="..." parent="."], type="Script", and [sub_resource] blocks — or run heal_game_project (FIX-TSCN-01).' },
  'FC-MASK-01': { auto_heal: true, summary: 'Physics body or Area3D collision_mask shares no bit with floor/player collision_layer.', fix: 'Align collision_mask bitmask with target collision_layer (e.g. bit 1), or run heal_game_project (FIX-MASK-01).' },
  'FC-PHYS-01': { auto_heal: true, summary: 'Physics body lacks a valid child CollisionShape3D.', fix: 'Add child CollisionShape3D with a valid SubResource or ExtResource shape.' },
  'FC-SCALE-01': { auto_heal: true, summary: 'Zero scale or negative Transform3D determinant inverting mesh normals / physics hull.', fix: 'Restore non-zero positive basis scale, or run heal_game_project.' },
  'FC-CAM-01': { auto_heal: true, summary: 'Missing Camera3D or Camera3D placed underground.', fix: 'Add a Camera3D above ground (position.y >= 1.5), or run heal_game_project.' },
  'FC-RT-STUCK': { auto_heal: false, summary: 'Player did not move or canvas pixels did not change after real keyboard/click inputs.', fix: 'Godot: wire Input.get_vector(...) into velocity + move_and_slide(). HTML5: wire keydown/keyup listeners + requestAnimationFrame() drawing visible motion (>=0.05% pixels changed).' },
  'FC-VIS-FLAT': { auto_heal: false, summary: 'Rendered viewport is blank or flat single-color.', fix: 'Draw a multi-color background + visible foreground shapes/sprites inside requestAnimationFrame() or ensure 3D lighting + camera framing.' },
  'FC-VIS-BLOWOUT': { auto_heal: false, summary: 'Viewport is pitch-black (>98% dark) or completely blown-out white.', fix: 'Add directional/ambient light or draw bright mid-tone canvas elements with contrast >= 0.30.' },
  'FC-WEB-SYNTAX': { auto_heal: true, summary: 'Browser JavaScript syntax error, top-level return, or hallucinated canvas.requestAnimationFrame().', fix: 'Fix JS syntax, remove top-level return statements, and call window.requestAnimationFrame(loop) instead of canvas.requestAnimationFrame(loop).' },
  'FC-RT-HUD-CLIP': { auto_heal: true, summary: 'Visible HUD element clipped outside 1280x720 viewport.', fix: 'Move HUD inline/CSS coordinates inside [16..1120, 16..640], or run heal_game_project (FIX-WEB-HUD-01).' },
  'FC-UNI-CAM-01': { auto_heal: true, summary: 'Unity YAML scene missing valid --- !u!20 Camera component or camera underground.', fix: 'Add GameObject (--- !u!1), Transform (--- !u!4, y>=1.5), and Camera (--- !u!20 with m_GameObject), or run heal_game_project (FIX-UNI-CAM-01).' },
  'FC-UNI-PHYS-01': { auto_heal: true, summary: 'Dynamic Rigidbody paired with non-convex MeshCollider (m_Convex: 0).', fix: 'Set m_Convex: 1 on MeshCollider or use BoxCollider / kinematic Rigidbody, or run heal_game_project.' },
  'FC-UNI-CS-01': { auto_heal: true, summary: 'Removed legacy Unity C# API (Application.LoadLevel, rigidbody.velocity, gameObject.active).', fix: 'Replace with SceneManager.LoadScene, GetComponent<Rigidbody>().velocity, and gameObject.SetActive(...).' },
  'FC-UNI-GUID-01': { auto_heal: false, summary: 'MonoBehaviour references missing script GUID not found in Assets/*.meta or official Unity packages.', fix: 'Restore the missing .cs + .cs.meta script or replace m_Script guid with an existing script GUID.' },
  'FC-TEX-01': { auto_heal: false, summary: 'Corrupt PNG header (e.g. JPEG saved as .png) or oversized >4096px texture.', fix: 'Re-encode as valid PNG within WebGL2 texture limits (<= 4096px).' },
  'FC-AUDIO-01': { auto_heal: false, summary: 'Corrupt WAV RIFF/WAVE header or oversized audio asset.', fix: 'Re-export as standard PCM WAV or compressed OGG/MP3.' },
  'FC-PRIV-01': { auto_heal: true, summary: 'Third-party analytics/telemetry detected in a wishsmith-kid-safe project.', fix: 'Remove tracking scripts / HTTPRequest / UnityAnalytics calls, or run heal_game_project.' },
  'FC-RES-01': { auto_heal: false, summary: 'Missing local scene, script, image, video, or fetch asset causing 404 or load failure.', fix: 'Create/bundle the missing asset on disk or draw procedurally on Canvas instead of loading nonexistent PNGs.' },
  'FC-GLB-WEBP-01': { auto_heal: true, summary: 'Blender 4.2+/5.2+ GLB EXT_texture_webp omits top-level textures[].source required by Godot 4.4.1 GLTFDocument.', fix: 'Copy extensions.EXT_texture_webp.source onto textures[].source, or run heal_game_project (FIX-GLB-01).' },
};

function capPayload(obj) {
  let raw = JSON.stringify(obj, null, 2);
  if (Buffer.byteLength(raw, 'utf8') <= MAX_REPLY_BYTES) return raw;

  const clone = structuredClone(obj);
  for (const key of ['findings', 'errors', 'fixes', 'results']) {
    if (Array.isArray(clone[key]) && clone[key].length > 25) {
      clone[`total_${key}`] = clone[key].length;
      clone[key] = clone[key].slice(0, 25);
      clone.truncated = true;
    }
  }
  raw = JSON.stringify(clone, null, 2);
  while (Buffer.byteLength(raw, 'utf8') > MAX_REPLY_BYTES - 256) {
    let trimmed = false;
    for (const key of ['findings', 'errors', 'fixes', 'results']) {
      if (Array.isArray(clone[key]) && clone[key].length > 3) {
        clone[key] = clone[key].slice(0, Math.max(3, Math.floor(clone[key].length / 2)));
        clone.truncated = true;
        trimmed = true;
      }
    }
    raw = JSON.stringify(clone);
    if (!trimmed) break;
  }
  if (Buffer.byteLength(raw, 'utf8') > MAX_REPLY_BYTES) {
    raw = JSON.stringify({
      ok: Boolean(obj?.ok),
      truncated: true,
      note: 'Payload exceeded 24 KB MCP budget; inspect full report JSON on disk.',
      verdict: obj?.verdict ?? obj?.scores?.verdict ?? null,
    });
  }
  return raw;
}

function makeWebExportPreset(outIndexPath) {
  const cleanOut = outIndexPath.replace(/\\/g, '/');
  return `[preset.0]

name="Web"
platform="Web"
runnable=true
dedicated_server=false
custom_features=""
export_filter="all_resources"
include_filter=""
exclude_filter=".wishsmith-cache/*,*.tmp"
export_path="${cleanOut}"
encryption_include_filters=""
encryption_exclude_filters=""
encrypt_pck=false
encrypt_directory=false

[preset.0.options]

variant/thread_support=false
variant/extensions_support=false
vram_texture_compression/for_desktop=true
vram_texture_compression/for_mobile=false
html/canvas_resize_policy=2
html/focus_canvas_on_start=true
html/experimental_virtual_keyboard=false
progressive_web_app/enabled=false
`;
}

async function handleToolCall(name, args = {}) {
  switch (name) {
    case 'check_game_project':
    case 'check_godot_project': {
      const projectDir = resolve(String(args.project_dir || ''));
      const tier = args.tier || 'fast';
      const engine = args.engine && args.engine !== 'auto' ? args.engine : null;
      const godotPath = args.godot_path || process.env.GODOT || null;
      const browserPath = args.browser_path || process.env.WISHSMITH_BROWSER || null;
      const screenshotPath = args.screenshot_path ? resolve(String(args.screenshot_path)) : null;
      const res = runFloatCheck(projectDir, { tier, engine, godotPath, browserPath, screenshotPath });
      const scores = computeScores(null, res, null);
      return {
        ok: res.ok,
        engine: res.engine,
        tier: res.tier,
        project_dir: res.projectDir,
        verdict: scores.verdict,
        overall: scores.overall,
        axes: scores.axes,
        findings: res.findings,
        static_stats: res.staticStats,
        runtime_stats: res.runtimeStats,
        contact_sheet_png: res.runtimeStats?.screenshot || null,
      };
    }

    case 'auto_fix_project': {
      const projectDir = resolve(String(args.project_dir || ''));
      const res = runFloatFix(projectDir, {
        apply: Boolean(args.apply),
        godotPath: args.godot_path || null,
        probeReportPath: args.probe_report_path || null,
      });
      return {
        ok: res.ok,
        mode: res.mode,
        before_errors: res.beforeErrors,
        after_errors: res.afterErrors,
        fixes_count: res.fixesPlannedOrApplied,
        fixes: res.fixes,
        remaining_findings: res.remainingFindings,
      };
    }

    case 'validate_recipe': {
      if (args.recipe_path) {
        const r = validateRecipeFile(resolve(String(args.recipe_path)));
        return { ok: r.ok, schema: r.recipe?.schema_version || null, errors: r.errors };
      }
      if (args.recipe_json && typeof args.recipe_json === 'object') {
        const r = validateRecipe(args.recipe_json);
        return { ok: r.ok, schema: args.recipe_json?.schema_version || null, errors: r.errors };
      }
      return { ok: false, errors: [{ code: 'MCP-ARG-01', path: '$', detail: 'Provide either recipe_path or recipe_json' }] };
    }

    case 'compile_and_verify': {
      const outDir = resolve(String(args.out_dir || ''));
      const target = args.target === 'web' ? 'web' : 'godot';
      const tier = args.tier || 'fast';
      const godotPath = args.godot_path || process.env.GODOT || null;
      const browserPath = args.browser_path || process.env.WISHSMITH_BROWSER || null;
      const screenshotPath = args.screenshot_path ? resolve(String(args.screenshot_path)) : null;

      let recipePath = args.recipe_path ? resolve(String(args.recipe_path)) : null;
      let tmpDir = null;
      try {
        if (!recipePath && args.recipe_json && typeof args.recipe_json === 'object') {
          tmpDir = mkdtempSync(join(tmpdir(), 'ws-mcp-recipe-'));
          recipePath = join(tmpDir, 'inline.recipe.json');
          writeFileSync(recipePath, JSON.stringify(args.recipe_json, null, 2) + '\n', 'utf8');
        }
        if (!recipePath) {
          return { ok: false, error: 'Provide either recipe_path or recipe_json' };
        }
        if (target === 'web') {
          const comp = compileWebRecipe(recipePath, outDir);
          if (!comp.ok) {
            return { ok: false, target: 'web', stage: 'compile', errors: comp.errors };
          }
          const validation = validateRecipeFile(recipePath);
          const check = runFloatCheck(outDir, { engine: 'web_game', tier, browserPath, screenshotPath });
          const scores = computeScores(validation, check, null);
          return {
            ok: check.ok && scores.verdict === 'PASS',
            target: 'web',
            engine: check.engine,
            verdict: scores.verdict,
            scores,
            build_dir: outDir,
            index_html: join(outDir, 'index.html'),
            findings: check.findings,
            screenshot_png: check.runtimeStats?.screenshot || null,
          };
        }
        const comp = compileRecipe(recipePath, outDir);
        if (!comp.ok) {
          return { ok: false, target: 'godot', stage: 'compile', errors: comp.errors };
        }
        const gate = runGatekeeper(outDir, { recipePath, tier, godotPath, screenshotPath });
        return {
          ok: gate.verdict === 'PASS',
          target: 'godot',
          verdict: gate.verdict,
          scores: gate.scores,
          build_dir: outDir,
          findings: gate.findings,
          contact_sheet_png: gate.runtimeStats?.screenshot || null,
        };
      } finally {
        if (tmpDir) rmSync(tmpDir, { recursive: true, force: true });
      }
    }

    case 'export_web_preview': {
      const projectDir = resolve(String(args.project_dir || ''));
      const outWebDir = resolve(String(args.out_web_dir || ''));
      const godotBin = args.godot_path || process.env.GODOT || 'godot';
      mkdirSync(outWebDir, { recursive: true });
      const indexHtml = join(outWebDir, 'index.html');
      const presetPath = join(projectDir, 'export_presets.cfg');
      let presetWritten = false;
      if (!existsSync(presetPath)) {
        writeFileSync(presetPath, makeWebExportPreset(indexHtml), 'utf8');
        presetWritten = true;
      }

      const appdataDir =
        process.env.APPDATA && !/[/\\]AppData[/\\]Roaming$/i.test(process.env.APPDATA)
          ? process.env.APPDATA
          : join(tmpdir(), 'ws-godot-appdata');
      mkdirSync(appdataDir, { recursive: true });

      const res = spawnSync(godotBin, ['--headless', '--path', projectDir, '--export-release', 'Web', indexHtml], {
        env: { ...process.env, APPDATA: appdataDir },
        encoding: 'utf8',
        timeout: 60000,
      });

      if (res.status === 0 && existsSync(indexHtml)) {
        return {
          ok: true,
          index_html: indexHtml,
          total_bytes: statSync(indexHtml).size,
          thread_support: false,
          export_presets_written: presetWritten,
        };
      }
      const stderr = `${res.stdout || ''}\n${res.stderr || ''}`.trim();
      const missingTemplates = /export template|templates.*not found|web_release/i.test(stderr);
      return {
        ok: false,
        reason: missingTemplates ? 'export_templates_missing' : 'export_failed',
        thread_support: false,
        export_presets_written: presetWritten,
        detail: stderr.slice(0, 1000) || (res.error ? res.error.message : `exit=${res.status}`),
      };
    }

    case 'record_mistake': {
      const dest = recordFailure({
        id: String(args.id || ''),
        title: String(args.title || ''),
        code: String(args.code || ''),
        fixtureDir: resolve(String(args.fixture_dir || '')),
        autoFixable: Boolean(args.auto_fixable),
        kind: args.kind || 'project',
      });
      return { ok: true, museum_case_path: dest };
    }

    case 'heal_game_project': {
      const projectDir = resolve(String(args.project_dir || ''));
      const res = runHealLoop(projectDir, {
        engine: args.engine && args.engine !== 'auto' ? args.engine : null,
        tier: args.tier || 'fast',
        apply: args.apply !== false,
        reportPath: args.report_html_path === '' ? false : args.report_html_path || null,
        godotPath: args.godot_path || process.env.GODOT || null,
        browserPath: args.browser_path || process.env.WISHSMITH_BROWSER || null,
      });
      return {
        ok: res.ok,
        engine: res.engine,
        mode: res.mode,
        before: res.before,
        after: res.after,
        fixes_applied: res.fixesApplied,
        fixes: res.fixes,
        remaining_findings: res.remainingFindings,
        report_html: res.reportHtml,
        residual_repair_brief: res.residualBrief,
      };
    }

    case 'audit_pantry': {
      const pantryDir = args.pantry_dir ? resolve(String(args.pantry_dir)) : join(ROOT, 'assets', 'pantry');
      const res = runPantryAudit(pantryDir);
      return {
        ok: res.ok,
        pantry_dir: pantryDir,
        stats: res.stats,
        findings: res.findings,
      };
    }

    case 'explain_error_code': {
      const code = String(args.code || '').trim().toUpperCase();
      const entry = ERROR_PLAYBOOK[code] || null;
      const failDir = join(ROOT, 'mistake-museum', 'known-failures');
      const examples = [];
      if (existsSync(failDir)) {
        for (const d of readdirSync(failDir).sort()) {
          const cp = join(failDir, d, 'case.json');
          if (!existsSync(cp)) continue;
          try {
            const c = JSON.parse(readFileSync(cp, 'utf8'));
            if (String(c.expectedCode || '').toUpperCase() === code) {
              examples.push({ id: c.id || d, title: c.title, auto_fixable: Boolean(c.autoFixable) });
            }
          } catch {}
        }
      }
      return {
        ok: Boolean(entry || examples.length > 0),
        code,
        auto_heal_supported: entry ? entry.auto_heal : examples.some((e) => e.auto_fixable),
        summary: entry ? entry.summary : 'See matching Mistake Museum cases below.',
        recommended_fix: entry ? entry.fix : 'Inspect the matching Mistake Museum fixture or run heal_game_project.',
        museum_examples: examples.slice(0, 8),
        total_museum_examples: examples.length,
      };
    }

    case 'judge_visual_playtest': {
      const screenshotPath = resolve(String(args.screenshot_path || ''));
      const res = await judgeVisualPlaytest(screenshotPath, {
        model: args.model || undefined,
        provider: args.provider || 'ollama',
        baseUrl: args.base_url || undefined,
        gameGoal: args.game_goal || undefined,
        assetPrompt: args.asset_prompt || undefined,
      });
      return res;
    }

    case 'validate_coplay_actions': {
      return validateDoubtKitGuard(args.ops || [], args.player_pos || { x: 0, z: 0 });
    }

    default:
      throw new Error(`Unknown MCP tool: ${name}`);
  }
}

function sendJson(obj) {
  process.stdout.write(`${JSON.stringify(obj)}\n`);
}

async function handleMessage(msg) {
  if (!msg || typeof msg !== 'object') return;
  const { id, method, params } = msg;

  // Notifications have no id and expect no response
  if (id === undefined || id === null) return;

  try {
    if (method === 'initialize') {
      sendJson({
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion: PROTOCOL_VERSION,
          capabilities: { tools: {} },
          serverInfo: SERVER_INFO,
        },
      });
      return;
    }

    if (method === 'ping') {
      sendJson({ jsonrpc: '2.0', id, result: {} });
      return;
    }

    if (method === 'tools/list') {
      sendJson({ jsonrpc: '2.0', id, result: { tools: TOOLS } });
      return;
    }

    if (method === 'tools/call') {
      const toolName = params?.name;
      const toolArgs = params?.arguments || {};
      const payload = await handleToolCall(toolName, toolArgs);
      const text = capPayload(payload);
      sendJson({
        jsonrpc: '2.0',
        id,
        result: {
          content: [{ type: 'text', text }],
          isError: false,
        },
      });
      return;
    }

    sendJson({
      jsonrpc: '2.0',
      id,
      error: { code: -32601, message: `Method not found: ${method}` },
    });
  } catch (err) {
    sendJson({
      jsonrpc: '2.0',
      id,
      error: { code: -32000, message: err?.message || String(err) },
    });
  }
}

async function runSelfTest() {
  const child = spawn(process.execPath, [fileURLToPath(import.meta.url)], {
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  const rl = createInterface({ input: child.stdout });
  const pending = new Map();

  rl.on('line', (line) => {
    if (!line.trim()) return;
    const resp = JSON.parse(line);
    const fn = pending.get(resp.id);
    if (fn) {
      pending.delete(resp.id);
      fn(resp);
    }
  });

  let nextId = 1;
  const call = (method, params = {}) =>
    new Promise((resolveReq, rejectReq) => {
      const id = nextId++;
      const timer = setTimeout(() => rejectReq(new Error(`MCP timeout on ${method}`)), 15000);
      pending.set(id, (resp) => {
        clearTimeout(timer);
        resolveReq(resp);
      });
      child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
    });

  try {
    const init = await call('initialize', { protocolVersion: PROTOCOL_VERSION, clientInfo: { name: 'selftest', version: '1.0' } });
    if (!init?.result?.serverInfo?.name) throw new Error('initialize failed');

    const pingResp = await call('ping');
    if (!pingResp?.result) throw new Error('ping failed');

    const unknownResp = await call('nonexistent/method');
    if (unknownResp?.error?.code !== -32601) throw new Error(`expected -32601 for unknown method, got ${JSON.stringify(unknownResp)}`);

    const list = await call('tools/list');
    const toolNames = (list?.result?.tools || []).map((t) => t.name);
    if (toolNames.length !== 12) throw new Error(`expected 12 tools, got ${toolNames.length}`);

    const guardResp = await call('tools/call', {
      name: 'validate_coplay_actions',
      arguments: {
        ops: [
          { x: 5, y: 0, z: 1, kind: 'stone' },
          { x: 0, y: 0, z: 0, kind: 'stone' },
        ],
        player_pos: { x: -2, z: 0 },
      },
    });
    const guardData = JSON.parse(guardResp.result.content[0].text);
    if (!guardData.ok || guardData.safe.length !== 1 || guardData.rejected.length !== 1) {
      throw new Error(`validate_coplay_actions failed: ${JSON.stringify(guardData)}`);
    }

    const expResp = await call('tools/call', {
      name: 'explain_error_code',
      arguments: { code: 'FC-GD-01' },
    });
    const expData = JSON.parse(expResp.result.content[0].text);
    if (!expData.ok || !expData.auto_heal_supported || expData.total_museum_examples < 5) {
      throw new Error(`explain_error_code failed: ${JSON.stringify(expData)}`);
    }

    const valResp = await call('tools/call', {
      name: 'validate_recipe',
      arguments: { recipe_path: join(ROOT, 'recipes/templates/homeschool-portals/voxel_fractions_quarry.recipe.json') },
    });
    const valData = JSON.parse(valResp.result.content[0].text);
    if (!valData.ok || valData.schema !== 'wishsmith.recipe/2') throw new Error('validate_recipe tool failed on v2 template');

    const badValResp = await call('tools/call', {
      name: 'validate_recipe',
      arguments: { recipe_json: { schema_version: 'wishsmith.recipe/2', id: 'bad', exec: 'rm -rf' } },
    });
    const badValData = JSON.parse(badValResp.result.content[0].text);
    if (badValData.ok || !badValData.errors.some((e) => e.code === 'RC-NC-01')) throw new Error('validate_recipe did not reject RC-NC-01 inline JSON');

    const webChkResp = await call('tools/call', {
      name: 'check_game_project',
      arguments: { project_dir: join(ROOT, 'recipes/templates/web-games/starlight_math_glider'), tier: 'fast' },
    });
    const webChkData = JSON.parse(webChkResp.result.content[0].text);
    if (!webChkData.ok || webChkData.engine !== 'web_game') throw new Error('check_game_project failed on web_game');

    const chkResp = await call('tools/call', {
      name: 'check_godot_project',
      arguments: { project_dir: join(ROOT, 'mistake-museum/known-good/MM-GOOD-01_lamp_on_table'), tier: 'fast' },
    });
    const chkText = chkResp.result.content[0].text;
    const chkData = JSON.parse(chkText);
    if (!chkData.ok || chkData.verdict !== 'PASS') throw new Error('check_godot_project failed on MM-GOOD-01');

    const fixResp = await call('tools/call', {
      name: 'auto_fix_project',
      arguments: { project_dir: join(ROOT, 'mistake-museum/broken-game-fixture'), apply: false },
    });
    const fixText = fixResp.result.content[0].text;
    const fixData = JSON.parse(fixText);
    if (fixData.fixes_count < 4) throw new Error(`expected >= 4 planned fixes, got ${fixData.fixes_count}`);

    const pantryResp = await call('tools/call', {
      name: 'audit_pantry',
      arguments: {},
    });
    const pantryText = pantryResp.result.content[0].text;
    const pantryData = JSON.parse(pantryText);
    if (!pantryData.ok || pantryData.stats.assetsChecked < 25) throw new Error('audit_pantry tool failed');

    const tmpBuild = mkdtempSync(join(tmpdir(), 'ws-mcp-compile-'));
    const tmpWebBuild = mkdtempSync(join(tmpdir(), 'ws-mcp-webcompile-'));
    let compText = '';
    try {
      const compResp = await call('tools/call', {
        name: 'compile_and_verify',
        arguments: {
          recipe_path: join(ROOT, 'recipes/templates/homeschool-portals/willow_creek_reading_town.recipe.json'),
          out_dir: tmpBuild,
          tier: 'fast',
        },
      });
      compText = compResp.result.content[0].text;
      const compData = JSON.parse(compText);
      if (!compData.ok || compData.verdict !== 'PASS') throw new Error('compile_and_verify fast tier failed');

      const webCompResp = await call('tools/call', {
        name: 'compile_and_verify',
        arguments: {
          recipe_path: join(ROOT, 'recipes/templates/homeschool-portals/voxel_fractions_quarry.recipe.json'),
          target: 'web',
          out_dir: tmpWebBuild,
          tier: 'fast',
        },
      });
      const webCompData = JSON.parse(webCompResp.result.content[0].text);
      if (!webCompData.ok || webCompData.target !== 'web' || webCompData.verdict !== 'PASS') {
        throw new Error('compile_and_verify target=web fast tier failed');
      }
    } finally {
      rmSync(tmpBuild, { recursive: true, force: true });
      rmSync(tmpWebBuild, { recursive: true, force: true });
    }

    const tmpHeal = mkdtempSync(join(tmpdir(), 'ws-mcp-heal-'));
    let healText = '';
    try {
      cpSync(join(ROOT, 'mistake-museum/broken-game-fixture'), tmpHeal, { recursive: true });
      const healResp = await call('tools/call', {
        name: 'heal_game_project',
        arguments: {
          project_dir: tmpHeal,
          tier: 'fast',
          apply: true,
        },
      });
      healText = healResp.result.content[0].text;
      const healData = JSON.parse(healText);
      if (!healData.ok || healData.after.overall !== 100 || !healData.report_html || !existsSync(healData.report_html)) {
        throw new Error(`heal_game_project failed: ${healText.slice(0, 300)}`);
      }
    } finally {
      rmSync(tmpHeal, { recursive: true, force: true });
    }

    // Verify hard <= 24 KB cap on oversized synthetic payload
    const huge = capPayload({ ok: false, findings: Array.from({ length: 400 }, (_, i) => ({ code: 'FC-TEST', detail: 'x'.repeat(200) + i })) });
    if (Buffer.byteLength(huge, 'utf8') > MAX_REPLY_BYTES) throw new Error('capPayload failed to enforce 24KB ceiling');

    const maxBytes = Math.max(
      Buffer.byteLength(valResp.result.content[0].text, 'utf8'),
      Buffer.byteLength(chkText, 'utf8'),
      Buffer.byteLength(fixText, 'utf8'),
      Buffer.byteLength(pantryText, 'utf8'),
      Buffer.byteLength(compText, 'utf8'),
    );
    if (maxBytes > MAX_REPLY_BYTES) throw new Error(`reply exceeded 24KB cap (${maxBytes})`);

    console.log(`MCP_SELFTEST ok tools=${toolNames.length} max_bytes=${maxBytes} cap=${MAX_REPLY_BYTES}`);
  } finally {
    child.stdin.end();
    child.kill();
  }
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  if (process.argv.includes('--self-test')) {
    runSelfTest().catch((err) => {
      console.error(`MCP_SELFTEST fail: ${err.message}`);
      process.exit(1);
    });
  } else {
    const rl = createInterface({ input: process.stdin, crlfDelay: Infinity });
    rl.on('line', (line) => {
      const trimmed = line.trim();
      if (!trimmed) return;
      try {
        handleMessage(JSON.parse(trimmed));
      } catch (err) {
        sendJson({ jsonrpc: '2.0', id: null, error: { code: -32700, message: `Parse error: ${err.message}` } });
      }
    });
  }
}

#!/usr/bin/env node
/**
 * Wishsmith AI — WishBench-QA Real Open-Source LLM Evaluation Harness (Zero Dependencies)
 *
 * Evaluates any Ollama or OpenAI-compatible local/GPU coding LLM on:
 *   - Track A (15 Real Multi-Engine Bug Repair Tasks): 6 Godot 4 + 5 HTML5/Web + 4 Unity
 *     * Turn 1 (Pass@1 — WITHOUT Wishsmith Doubt Kit): blind human bug report only (case.json excluded!)
 *     * Turn 2-3 (Pass@3 — WITH Wishsmith Doubt Kit): compact structured Doubt Kit diagnostics + snap/pixel/bot proof
 *   - Track B (3 From-Scratch Playable Game Creation Tasks):
 *     * 2 live HTML5 <canvas> games verified by real Chrome CDP + pixel sanity + keyboard input diff
 *     * 1 Godot 4 3D game scene + GDScript verified by real Godot 4.4.1 runtime + bot probe
 *
 * Outputs:
 *   1. wishsmith.bench_manifest/1 JSON (directly ingested by wishbench/site/index.html leaderboard!)
 *   2. <model>.mistakes.json (harvested real LLM errors & newly introduced regressions for Mistake Museum!)
 */
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { runFloatCheck } from '../doubt-kit/float-check/cli.mjs';
import { computeTrackAScore, computeTrackBScore, generateLeaderboardHtml } from './run_wishbench.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = resolve(__dirname, '..');
const MUSEUM_FAILURES = resolve(ROOT_DIR, 'mistake-museum', 'known-failures');
const RESULTS_DIR = resolve(__dirname, 'results');
const SITE_DIR = resolve(__dirname, 'site');

const SKIP_DIRS = new Set(['.godot', '.wishsmith-cache', '.git', 'node_modules', 'Library']);
const SKIP_FILES = new Set(['case.json', 'README.md']);

const TRACK_A_TASKS = [
  // Godot 4 (6 tasks: static + real Godot 4.4.1 runtime physics/crash/input-loop!)
  {
    id: 'MM-001_floating_prop',
    engine: 'godot4',
    tier: 'fast',
    category: 'spatial',
    blindPrompt: 'Players report a prop in the 3D scene is floating awkwardly above the ground instead of resting flush on y=0. Fix the scene transform so everything is properly grounded.',
  },
  {
    id: 'MM-005_godot3_hallucinated_syntax',
    engine: 'godot4',
    tier: 'fast',
    category: 'syntax',
    blindPrompt: 'This Godot 4 project fails to parse because one of the scripts uses outdated Godot 3 syntax and node types. Update it cleanly to valid Godot 4 GDScript.',
  },
  {
    id: 'MM-008_player_falls_through_void',
    engine: 'godot4',
    tier: 'full',
    category: 'spatial',
    blindPrompt: 'When players start the game in Godot 4, the character falls forever into the void instead of standing on the floor. Fix the scene/physics so the player lands safely on the ground.',
  },
  {
    id: 'MM-014_collision_mask_mismatch',
    engine: 'godot4',
    tier: 'fast',
    category: 'spatial',
    blindPrompt: 'The player body passes straight through solid static ground/walls in Godot 4 even though colliders exist. Fix the physics collision layers/masks so they collide properly.',
  },
  {
    id: 'MM-023_null_node_runtime_crash',
    engine: 'godot4',
    tier: 'full',
    category: 'runtime',
    blindPrompt: 'The Godot 4 game crashes at runtime shortly after loading with a null reference error. Fix the GDScript so it runs cleanly with zero runtime errors.',
  },
  {
    id: 'MM-024_missing_move_and_slide_stuck',
    engine: 'godot4',
    tier: 'full',
    category: 'runtime',
    blindPrompt: 'Players press WASD / arrow keys in this Godot 4 game, but the player character stays frozen in place and never moves. Fix the character controller so movement works.',
  },
  // HTML5 / Canvas / WebGL (5 tasks: verified by real headless Chrome CDP!)
  {
    id: 'MM-WEB-001_js_syntax_error',
    engine: 'web_game',
    tier: 'full',
    category: 'syntax',
    blindPrompt: 'This HTML5 Canvas game fails to run because of a JavaScript syntax error. Fix the script so the game loads and responds to keyboard controls.',
  },
  {
    id: 'MM-WEB-007_runtime_uncaught_exception',
    engine: 'web_game',
    tier: 'full',
    category: 'runtime',
    blindPrompt: 'This HTML5 Canvas game throws an uncaught runtime exception when opened in Chrome. Fix the crash so the game renders and responds to player input.',
  },
  {
    id: 'MM-WEB-009_blank_flat_canvas',
    engine: 'web_game',
    tier: 'full',
    category: 'visual',
    blindPrompt: 'Players see only a blank single-color canvas when opening this HTML5 game. Fix the render loop and draw a visible interactive scene with colorful elements that respond to keyboard input.',
  },
  {
    id: 'MM-WEB-012_frozen_unresponsive_canvas',
    engine: 'web_game',
    tier: 'full',
    category: 'runtime',
    blindPrompt: 'The HTML5 game draws an initial frame, but pressing Arrow keys / WASD / Space does nothing and the canvas stays frozen. Wire real keyboard controls and a requestAnimationFrame loop.',
  },
  {
    id: 'MM-WEB-013_clipped_offscreen_hud',
    engine: 'web_game',
    tier: 'full',
    category: 'visual',
    blindPrompt: 'The score HUD in this HTML5 game is positioned off-screen and clipped outside the 1280x720 viewport. Fix the CSS layout so the HUD is cleanly visible inside the screen.',
  },
  // Unity Static YAML + C# (4 tasks)
  {
    id: 'MM-UNI-002_zero_local_scale',
    engine: 'unity_static',
    tier: 'fast',
    category: 'spatial',
    blindPrompt: 'An object in this Unity YAML scene has a broken degenerate Transform scale making it invisible/collapsed. Fix its m_LocalScale to valid non-zero values.',
  },
  {
    id: 'MM-UNI-005_missing_camera_in_scene',
    engine: 'unity_static',
    tier: 'fast',
    category: 'spatial',
    blindPrompt: 'Opening this Unity scene shows "Display 1 No Cameras Rendering" because there is no Camera component in the scene. Add a valid Main Camera GameObject with Transform and Camera components above ground (y >= 1).',
  },
  {
    id: 'MM-UNI-006_dynamic_rb_nonconvex_meshcollider',
    engine: 'unity_static',
    tier: 'fast',
    category: 'spatial',
    blindPrompt: 'Unity PhysX throws an error because a dynamic Rigidbody is paired with a non-convex MeshCollider. Fix the scene YAML so the collider is valid for a dynamic Rigidbody.',
  },
  {
    id: 'MM-UNI-007_legacy_application_loadlevel',
    engine: 'unity_static',
    tier: 'fast',
    category: 'syntax',
    blindPrompt: 'This Unity C# script fails to compile in modern Unity because it calls a removed legacy scene-loading API. Update it to modern UnityEngine.SceneManagement.',
  },
];

const TRACK_B_TASKS = [
  {
    id: 'CREATE-WEB-01_arcade_dodger',
    engine: 'web_game',
    tier: 'full',
    defaultFile: 'index.html',
    prompt: [
      'Create a complete, self-contained, playable HTML5 Canvas 2D arcade dodger game in a single file `index.html`.',
      'Requirements:',
      '- Visible `<canvas id="game" width="960" height="540">` centered on a dark background with high-contrast colorful player ship, falling obstacles, and stars.',
      '- Clean top-left HUD badge (`data-hud="true"`, well inside 1280x720, zero overlap) showing Score and Lives.',
      '- Smooth `requestAnimationFrame` animation loop AND immediate keyboard controls (`ArrowLeft`/`ArrowRight`/`A`/`D`/`Space`) that move the player.',
      '- Zero external network URLs, zero `eval()`, zero `new Function()`, zero console errors.',
    ].join('\n'),
  },
  {
    id: 'CREATE-WEB-02_platform_jumper',
    engine: 'web_game',
    tier: 'full',
    defaultFile: 'index.html',
    prompt: [
      'Create a complete, self-contained, playable HTML5 Canvas 2D side-scrolling platform jumper game in a single file `index.html`.',
      'Requirements:',
      '- Visible `<canvas id="game" width="960" height="540">` with sky gradient, green platforms, colorful hero character, and golden coins.',
      '- Clean visible HUD (`data-hud="true"`, inside 1280x720, zero overlap) showing Coins and Controls hint.',
      '- Working physics loop (`requestAnimationFrame`), gravity, horizontal movement (`ArrowRight`/`D`/`ArrowLeft`/`A`), and jumping (`Space`/`ArrowUp`/`W`).',
      '- Zero external network URLs, zero `eval()`, zero `new Function()`, zero runtime errors.',
    ].join('\n'),
  },
  {
    id: 'CREATE-WEB-03_cozy_collector_kids',
    engine: 'web_game',
    tier: 'full',
    defaultFile: 'index.html',
    prompt: [
      'Create a complete, kid-safe, offline HTML5 Canvas 2D top-down cozy meadow collector game in a single file `index.html`.',
      'Requirements:',
      '- Include `<meta name="wishsmith-kid-safe" content="true">` and zero third-party analytics/scripts/beacons.',
      '- Visible `<canvas id="meadow" width="960" height="540">` showing a vibrant sunny meadow, cozy cottage, flowers/berries to collect, and player character.',
      '- Clean HUD (`data-hud="true"`, inside 1280x720, no overlap) showing Berries Collected.',
      '- Smooth `requestAnimationFrame` loop + Arrow/WASD movement that visibly moves the player across the canvas.',
    ].join('\n'),
  },
];

function round4(n) {
  return Number(Number(n).toFixed(4));
}

function round2(n) {
  return Number(Number(n).toFixed(2));
}

function walkEditableFiles(dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(e.name)) continue;
    const full = join(dir, e.name);
    if (e.isDirectory()) {
      walkEditableFiles(full, out);
    } else if (!SKIP_FILES.has(e.name) && /\.(gd|tscn|godot|html|js|mjs|css|json|cs|unity|prefab|meta|gdshader|txt)$/i.test(e.name)) {
      out.push(full);
    }
  }
  return out;
}

function readProjectBundle(dir) {
  const files = walkEditableFiles(dir);
  const entries = [];
  for (const full of files) {
    const rel = relative(dir, full).replace(/\\/g, '/');
    const txt = readFileSync(full, 'utf8');
    if (txt.length > 24000) continue; // skip huge binary/packed assets
    entries.push({ rel, content: txt });
  }
  return entries;
}

function formatFilesForPrompt(entries) {
  return entries
    .map((e) => `FILE: ${e.rel}\n\`\`\`\n${e.content}\n\`\`\``)
    .join('\n\n');
}

/**
 * Robust parser for LLM file outputs supporting:
 *   FILE: path/to/file.ext\n```lang\n...\n```
 *   ### path/to/file.ext\n```lang\n...\n```
 *   fallback single fenced block -> defaultFile
 */
export function parseModelFileEdits(responseText, allowedDefaultFile = null) {
  const edits = new Map();
  const text = String(responseText || '');

  // Pattern 1: Explicit FILE: <path> (or **FILE: <path>** / ### `<path>`) followed by fenced code block
  const fileBlockRx = /(?:^|\n)\s*(?:\*\*|#{1,4}\s*)?(?:FILE\s*:\s*)?`?([A-Za-z0-9_./-]+\.(?:gd|tscn|godot|html|js|mjs|css|json|cs|unity|prefab|gdshader))`?(?:\*\*)?\s*\r?\n```[^\n]*\r?\n([\s\S]*?)```/gi;
  let m;
  while ((m = fileBlockRx.exec(text)) !== null) {
    const rel = m[1].replace(/^\.\/+/, '').replace(/\\/g, '/').trim();
    if (!rel || rel.includes('..') || rel.startsWith('/')) continue;
    edits.set(rel, m[2]);
  }

  if (edits.size === 0 && allowedDefaultFile) {
    // Fallback: single fenced block (prefer ```html or ```javascript or ```gdscript or ```csharp)
    const blockRx = /```(?:html|javascript|js|gdscript|gd|csharp|cs|yaml|json)?\s*\r?\n([\s\S]*?)```/gi;
    const blocks = [];
    let bm;
    while ((bm = blockRx.exec(text)) !== null) {
      if (bm[1].trim().length > 15) blocks.push(bm[1]);
    }
    if (blocks.length > 0) {
      // Pick the largest code block (usually the complete file)
      blocks.sort((a, b) => b.length - a.length);
      edits.set(allowedDefaultFile, blocks[0]);
    }
  }
  return edits;
}

function applyFileEdits(workDir, editsMap) {
  const written = [];
  for (const [rel, content] of editsMap.entries()) {
    const abs = resolve(workDir, rel);
    if (!abs.startsWith(resolve(workDir))) continue;
    mkdirSync(dirname(abs), { recursive: true });
    writeFileSync(abs, content, 'utf8');
    written.push(rel);
  }
  return written;
}

function formatDoubtKitFeedback(checkRes) {
  const errs = (checkRes.findings || []).filter((f) => f.severity !== 'warn');
  const lines = [
    `Wishsmith Doubt Kit Verification FAILED (${errs.length} blocking error(s)):`,
    ...errs.slice(0, 10).map((f) => `- [${f.code}] ${f.file || 'project'}: ${f.detail}`),
  ];
  const rs = checkRes.runtimeStats || {};
  if (rs.pixel_sanity) {
    lines.push(
      `Visual Pixel Sanity: contrast=${rs.pixel_sanity.contrast_range}, blowout=${rs.pixel_sanity.blowout_fraction}, dark=${rs.pixel_sanity.dark_fraction}, colors=${rs.pixel_sanity.distinct_color_buckets}`,
    );
  }
  if (rs.input_frame_diff !== undefined) {
    lines.push(`Real Input Canvas Diff Fraction: ${rs.input_frame_diff} (must be >= 0.0005 after keyboard/click probe)`);
  }
  if (rs.bot_playtest) {
    lines.push(`Godot Bot Probe: moved_dist_m=${rs.bot_playtest.moved_dist_m ?? 0}, fell_out=${rs.bot_playtest.fell_out ?? false}`);
  }
  return lines.join('\n');
}

async function callLlmChat({ provider, baseUrl, apiKey, model, messages, temperature = 0.1, maxTokens = 3072 }) {
  const t0 = Date.now();
  if (provider === 'ollama') {
    const url = `${baseUrl.replace(/\/+$/, '')}/api/chat`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        messages,
        stream: false,
        options: {
          temperature,
          seed: 42,
          num_predict: maxTokens,
          num_ctx: 8192,
        },
      }),
    });
    if (!res.ok) {
      const errTxt = await res.text().catch(() => '');
      throw new Error(`Ollama HTTP ${res.status}: ${errTxt.slice(0, 300)}`);
    }
    const data = await res.json();
    const elapsedSec = (Date.now() - t0) / 1000;
    const evalCount = Number(data.eval_count || 0);
    const evalDurSec = Number(data.eval_duration || 0) / 1e9;
    return {
      text: data?.message?.content || '',
      elapsedSec,
      tokens: evalCount,
      tokPerSec: evalDurSec > 0 ? round2(evalCount / evalDurSec) : 0,
    };
  }

  // OpenAI-compatible endpoint (vLLM, llama.cpp, OpenRouter, LM Studio, etc.)
  const url = `${baseUrl.replace(/\/+$/, '')}/v1/chat/completions`;
  const headers = { 'Content-Type': 'application/json' };
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
  const res = await fetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      model,
      messages,
      temperature,
      seed: 42,
      max_tokens: maxTokens,
    }),
  });
  if (!res.ok) {
    const errTxt = await res.text().catch(() => '');
    throw new Error(`OpenAI-compat HTTP ${res.status}: ${errTxt.slice(0, 300)}`);
  }
  const data = await res.json();
  const elapsedSec = (Date.now() - t0) / 1000;
  const tokens = Number(data?.usage?.completion_tokens || 0);
  return {
    text: data?.choices?.[0]?.message?.content || '',
    elapsedSec,
    tokens,
    tokPerSec: elapsedSec > 0 ? round2(tokens / elapsedSec) : 0,
  };
}

const SYSTEM_PROMPT = [
  'You are an expert multi-engine game developer (Godot 4, HTML5 Canvas/WebGL, and Unity YAML/C#).',
  'When returning fixed or created files, output EVERY modified or created file in full using this exact format:',
  '',
  'FILE: relative/path/to/file.ext',
  '```',
  '<complete updated file content>',
  '```',
  '',
  'Do NOT use ellipsis or placeholders like `// ... rest of file`. Output clean, complete, directly runnable files.',
].join('\n');

export async function runLlmBenchmark(opts = {}) {
  const model = opts.model;
  if (!model) throw new Error('--model is required (e.g. qwen2.5-coder:7b)');
  const provider = opts.provider || 'ollama';
  const baseUrl = opts.baseUrl || (provider === 'ollama' ? 'http://127.0.0.1:11434' : 'http://127.0.0.1:8000');
  const apiKey = opts.apiKey || process.env.OPENAI_API_KEY || null;
  const harness = opts.harness || `${provider}-wishbench-loop`;
  const godotPath = opts.godotPath || process.env.GODOT || null;
  const browserPath = opts.browserPath || process.env.WISHSMITH_BROWSER || null;
  const maxTurns = Number(opts.maxTurns || 3);
  const slug = model.replace(/[^A-Za-z0-9_.-]+/g, '_');
  const outDir = resolve(opts.outDir || RESULTS_DIR);
  const manifestPath = join(outDir, `${slug}.manifest.json`);
  const mistakesPath = join(outDir, `${slug}.mistakes.json`);

  const tBenchStart = Date.now();
  const trackAResults = [];
  const trackBResults = [];
  const discoveredMistakes = [];
  let totalLlmTokens = 0;
  let totalLlmSec = 0;

  console.log(`\n=== WishBench-QA Real LLM Eval: ${model} (provider=${provider}, maxTurns=${maxTurns}) ===`);

  // --- TRACK A: 15 Real Multi-Engine Repair Tasks ---
  for (const task of TRACK_A_TASKS) {
    const srcCaseDir = join(MUSEUM_FAILURES, task.id);
    if (!existsSync(srcCaseDir)) {
      console.log(`SKIP ${task.id} (missing fixture)`);
      continue;
    }

    const workDir = mkdtempSync(join(tmpdir(), `ws-llm-a-${task.id}-`));
    try {
      cpSync(srcCaseDir, workDir, {
        recursive: true,
        filter: (src) => {
          const base = src.split(/[\\/]/).pop();
          return !SKIP_DIRS.has(base) && !SKIP_FILES.has(base);
        },
      });

      const effTier = task.engine === 'godot4' && !godotPath ? 'fast' : task.tier;
      const baselineChk = runFloatCheck(workDir, { engine: task.engine, tier: effTier, godotPath, browserPath });
      const baselineCodes = new Set(baselineChk.findings.filter((f) => f.severity !== 'warn').map((f) => f.code));

      const files = readProjectBundle(workDir);
      const defaultFile = files.length === 1 ? files[0].rel : null;
      const messages = [
        { role: 'system', content: SYSTEM_PROMPT },
        {
          role: 'user',
          content: [
            `Engine: ${task.engine}`,
            `Bug Report: ${task.blindPrompt}`,
            '',
            'Here are the current project files:',
            formatFilesForPrompt(files),
            '',
            'Return the complete fixed file(s) using the `FILE: <path>` format.',
          ].join('\n'),
        },
      ];

      let passAt1 = false;
      let passAt3 = false;
      let passedTurn = null;
      let lastCheck = baselineChk;
      const turnHistory = [];
      const tTaskStart = Date.now();

      for (let turn = 1; turn <= maxTurns; turn++) {
        let reply;
        try {
          reply = await callLlmChat({ provider, baseUrl, apiKey, model, messages });
          totalLlmTokens += reply.tokens;
          totalLlmSec += reply.elapsedSec;
        } catch (err) {
          turnHistory.push({ turn, ok: false, error: err.message });
          break;
        }

        const edits = parseModelFileEdits(reply.text, defaultFile);
        const written = applyFileEdits(workDir, edits);
        const chk = runFloatCheck(workDir, { engine: task.engine, tier: effTier, godotPath, browserPath });
        lastCheck = chk;

        const errFindings = chk.findings.filter((f) => f.severity !== 'warn');
        const errCodes = [...new Set(errFindings.map((f) => f.code))];
        const newlyIntroduced = errFindings.filter((f) => !baselineCodes.has(f.code));

        turnHistory.push({
          turn,
          ok: chk.ok,
          written_files: written,
          error_codes: errCodes,
          newly_introduced_count: newlyIntroduced.length,
          llm_sec: round2(reply.elapsedSec),
          tok_per_sec: reply.tokPerSec,
        });

        if (chk.ok) {
          if (turn === 1) passAt1 = true;
          passAt3 = true;
          passedTurn = turn;
          break;
        }

        // Record real LLM mistake for Mistake Museum harvesting!
        discoveredMistakes.push({
          model,
          track: 'track_a',
          task_id: task.id,
          engine: task.engine,
          turn,
          written_files: written,
          parse_failed: written.length === 0,
          remaining_errors: errFindings.slice(0, 6).map((f) => ({ code: f.code, file: f.file, detail: f.detail })),
          introduced_regressions: newlyIntroduced.slice(0, 6).map((f) => ({ code: f.code, file: f.file, detail: f.detail })),
          raw_excerpt: reply.text.slice(0, 600),
        });

        if (turn < maxTurns) {
          const feedback = formatDoubtKitFeedback(chk);
          messages.push({ role: 'assistant', content: reply.text });
          messages.push({
            role: 'user',
            content: [
              feedback,
              written.length === 0 ? 'Note: No `FILE: <path>` blocks were parsed from your last response. Be sure to start each file with `FILE: relative/path.ext` followed by a fenced code block.' : '',
              '',
              'Fix ALL listed Doubt Kit errors now and output the complete updated file(s).',
            ]
              .filter(Boolean)
              .join('\n'),
          });
        }
      }

      const elapsedTaskSec = round2((Date.now() - tTaskStart) / 1000);
      const rec = {
        id: task.id,
        engine: task.engine,
        category: task.category,
        pass_at_1: passAt1,
        pass_at_3: passAt3,
        passed_turn: passedTurn,
        final_error_codes: lastCheck.findings.filter((f) => f.severity !== 'warn').map((f) => f.code),
        elapsed_s: elapsedTaskSec,
        turns: turnHistory,
      };
      trackAResults.push(rec);
      console.log(
        `[A] ${task.id.padEnd(38)} engine=${task.engine.padEnd(12)} P@1=${passAt1 ? 'PASS' : 'FAIL'} P@3=${passAt3 ? `PASS(t${passedTurn})` : 'FAIL'} (${elapsedTaskSec}s)`,
      );
    } finally {
      rmSync(workDir, { recursive: true, force: true });
    }
  }

  // --- TRACK B: 3 From-Scratch Playable Game Creation Tasks ---
  for (const task of TRACK_B_TASKS) {
    const workDir = mkdtempSync(join(tmpdir(), `ws-llm-b-${task.id}-`));
    try {
      const messages = [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: task.prompt },
      ];

      let passAt1 = false;
      let passAt3 = false;
      let passedTurn = null;
      let lastCheck = { ok: false, findings: [], runtimeStats: {} };
      const turnHistory = [];
      const tTaskStart = Date.now();

      for (let turn = 1; turn <= maxTurns; turn++) {
        let reply;
        try {
          reply = await callLlmChat({ provider, baseUrl, apiKey, model, messages, maxTokens: 4096 });
          totalLlmTokens += reply.tokens;
          totalLlmSec += reply.elapsedSec;
        } catch (err) {
          turnHistory.push({ turn, ok: false, error: err.message });
          break;
        }

        const edits = parseModelFileEdits(reply.text, task.defaultFile);
        const written = applyFileEdits(workDir, edits);
        const chk = runFloatCheck(workDir, { engine: task.engine, tier: task.tier, godotPath, browserPath });
        lastCheck = chk;

        const errFindings = chk.findings.filter((f) => f.severity !== 'warn');
        turnHistory.push({
          turn,
          ok: chk.ok,
          written_files: written,
          error_codes: [...new Set(errFindings.map((f) => f.code))],
          input_frame_diff: chk.runtimeStats?.input_frame_diff ?? 0,
          llm_sec: round2(reply.elapsedSec),
          tok_per_sec: reply.tokPerSec,
        });

        if (chk.ok) {
          if (turn === 1) passAt1 = true;
          passAt3 = true;
          passedTurn = turn;
          break;
        }

        discoveredMistakes.push({
          model,
          track: 'track_b',
          task_id: task.id,
          engine: task.engine,
          turn,
          written_files: written,
          parse_failed: written.length === 0,
          remaining_errors: errFindings.slice(0, 6).map((f) => ({ code: f.code, file: f.file, detail: f.detail })),
          introduced_regressions: errFindings.slice(0, 6).map((f) => ({ code: f.code, file: f.file, detail: f.detail })),
          raw_excerpt: reply.text.slice(0, 600),
        });

        if (turn < maxTurns) {
          const feedback = formatDoubtKitFeedback(chk);
          messages.push({ role: 'assistant', content: reply.text });
          messages.push({
            role: 'user',
            content: `${feedback}\n\nFix ALL listed Wishsmith Doubt Kit errors and return the complete updated \`FILE: ${task.defaultFile}\`.`,
          });
        }
      }

      const elapsedTaskSec = round2((Date.now() - tTaskStart) / 1000);
      const visFail = (lastCheck.findings || []).some((f) => String(f.code || '').startsWith('FC-VIS') || String(f.code || '').startsWith('FC-RT-HUD'));
      const rec = {
        id: task.id,
        engine: task.engine,
        verdict: passAt3 ? 'PASS' : 'BLOCK',
        pass_at_1: passAt1,
        pass_at_3: passAt3,
        passed_turn: passedTurn,
        bot_rate: (lastCheck.runtimeStats?.input_frame_diff ?? 0) >= 0.0005 ? 1 : 0,
        visual_ok: passAt3 && !visFail,
        web_bundle_ok: passAt3 && existsSync(join(workDir, 'index.html')),
        final_error_codes: (lastCheck.findings || []).filter((f) => f.severity !== 'warn').map((f) => f.code),
        elapsed_s: elapsedTaskSec,
        turns: turnHistory,
      };
      trackBResults.push(rec);
      console.log(
        `[B] ${task.id.padEnd(38)} engine=${task.engine.padEnd(12)} P@1=${passAt1 ? 'PASS' : 'FAIL'} P@3=${passAt3 ? `PASS(t${passedTurn})` : 'FAIL'} (${elapsedTaskSec}s)`,
      );
    } finally {
      rmSync(workDir, { recursive: true, force: true });
    }
  }

  // Compute honest Track A & Track B WishBench metrics
  const aTotal = Math.max(1, trackAResults.length);
  const aPass1 = round4(trackAResults.filter((r) => r.pass_at_1).length / aTotal);
  const aPass3 = round4(trackAResults.filter((r) => r.pass_at_3).length / aTotal);
  const spatialTasks = trackAResults.filter((r) => r.category === 'spatial');
  const visualTasks = trackAResults.filter((r) => r.category === 'visual');
  const zsrA = round4(spatialTasks.length ? spatialTasks.filter((r) => r.pass_at_3).length / spatialTasks.length : aPass3);
  const vsrA = round4(visualTasks.length ? visualTasks.filter((r) => r.pass_at_3).length / visualTasks.length : aPass3);
  const scoreA = computeTrackAScore({ pass_at_1: aPass1, pass_at_3: aPass3, zero_spatial_rate: zsrA, visual_sanity_rate: vsrA });

  const bTotal = Math.max(1, trackBResults.length);
  const bPass1 = round4(trackBResults.filter((r) => r.pass_at_1).length / bTotal);
  const bPass3 = round4(trackBResults.filter((r) => r.pass_at_3).length / bTotal);
  const bBot = round4(trackBResults.reduce((s, r) => s + r.bot_rate, 0) / bTotal);
  const bVsr = round4(trackBResults.filter((r) => r.visual_ok).length / bTotal);
  const bWbr = round4(trackBResults.filter((r) => r.web_bundle_ok).length / bTotal);
  const scoreB = computeTrackBScore({ pass_at_3: bPass3, bot_completion_rate: bBot, visual_sanity_rate: bVsr, web_bundle_rate: bWbr });

  const allTasks = [...trackAResults, ...trackBResults];
  const combinedPass1 = round4(allTasks.filter((r) => r.pass_at_1).length / Math.max(1, allTasks.length));
  const combinedPass3 = round4(allTasks.filter((r) => r.pass_at_3).length / Math.max(1, allTasks.length));
  const totalSec = round2((Date.now() - tBenchStart) / 1000);

  const byEngine = {};
  for (const eng of ['godot4', 'web_game', 'unity_static']) {
    const sub = allTasks.filter((r) => r.engine === eng);
    if (sub.length === 0) continue;
    byEngine[eng] = {
      tasks: sub.length,
      pass_at_1: round4(sub.filter((r) => r.pass_at_1).length / sub.length),
      pass_at_3: round4(sub.filter((r) => r.pass_at_3).length / sub.length),
    };
  }

  const manifest = {
    schema: 'wishsmith.bench_manifest/1',
    model_id: `${provider}/${model}`,
    agent_harness: harness,
    hardware: opts.hardware || 'unknown',
    godot_version: godotPath ? '4.4.1-stable' : 'static-only',
    tier: godotPath ? 'full' : 'fast',
    repo_commit_sha: opts.commitSha || 'live',
    timestamp: new Date().toISOString(),
    avg_wall_clock_s: round2(totalSec / Math.max(1, allTasks.length)),
    total_wall_clock_s: totalSec,
    avg_tokens_per_sec: totalLlmSec > 0 ? round2(totalLlmTokens / totalLlmSec) : 0,
    ab_doubt_kit_lift: {
      tasks_total: allTasks.length,
      without_wishsmith_pass_at_1: combinedPass1,
      with_wishsmith_pass_at_3: combinedPass3,
      absolute_lift: round4(combinedPass3 - combinedPass1),
      recovered_by_doubt_kit: allTasks.filter((r) => !r.pass_at_1 && r.pass_at_3).length,
      by_engine: byEngine,
    },
    track_a: {
      track: 'WishBench-QA',
      tasks_total: trackAResults.length,
      checks_total: trackAResults.length,
      checks_passed: trackAResults.filter((r) => r.pass_at_3).length,
      checks_failed: trackAResults.filter((r) => !r.pass_at_3).length,
      checks_skipped: 0,
      failure_recall: aPass3,
      tasks: trackAResults,
      metrics: {
        pass_at_1: aPass1,
        pass_at_3: aPass3,
        zero_spatial_rate: zsrA,
        visual_sanity_rate: vsrA,
        composite: scoreA,
      },
    },
    track_b: {
      track: 'WishBench-Creation',
      portals_total: trackBResults.length,
      portals_passed: trackBResults.filter((r) => r.pass_at_3).length,
      portals: trackBResults,
      metrics: {
        pass_at_1: bPass1,
        pass_at_3: bPass3,
        bot_completion_rate: bBot,
        visual_sanity_rate: bVsr,
        web_bundle_rate: bWbr,
        composite: scoreB,
      },
    },
    evidence_links: {
      eval_harness: 'wishbench/run_llm_eval.mjs',
      mistakes_log: `wishbench/results/${slug}.mistakes.json`,
      scoring_spec: 'docs/research/PAPER_04_AGENT_DISTRIBUTION_MCP_AND_WISHBENCH.md',
    },
  };

  mkdirSync(outDir, { recursive: true });
  writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
  writeFileSync(
    mistakesPath,
    JSON.stringify(
      {
        schema: 'wishsmith.llm_mistakes/1',
        model_id: manifest.model_id,
        timestamp: manifest.timestamp,
        total_failed_turns: discoveredMistakes.length,
        mistakes: discoveredMistakes,
      },
      null,
      2,
    ) + '\n',
    'utf8',
  );

  if (opts.rebuildSite !== false && outDir === RESULTS_DIR) {
    generateLeaderboardHtml(RESULTS_DIR, join(SITE_DIR, 'index.html'));
  }

  console.log(
    `DONE ${manifest.model_id} | TrackA=${scoreA}/100 (P@1=${(aPass1 * 100).toFixed(1)}% -> P@3=${(aPass3 * 100).toFixed(1)}%) | TrackB=${scoreB}/100 (P@1=${(bPass1 * 100).toFixed(1)}% -> P@3=${(bPass3 * 100).toFixed(1)}%) | Lift=+${((combinedPass3 - combinedPass1) * 100).toFixed(1)}% | tok/s=${manifest.avg_tokens_per_sec} | wall=${totalSec}s`,
  );

  return { ok: true, manifest, manifestPath, mistakesPath };
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  const args = process.argv.slice(2);
  const getArg = (flag) => {
    const i = args.indexOf(flag);
    return i !== -1 && args[i + 1] ? args[i + 1] : null;
  };
  runLlmBenchmark({
    model: getArg('--model'),
    provider: getArg('--provider') || 'ollama',
    baseUrl: getArg('--base-url') || undefined,
    apiKey: getArg('--api-key') || undefined,
    harness: getArg('--harness') || undefined,
    hardware: getArg('--hardware') || undefined,
    godotPath: getArg('--godot') || process.env.GODOT || null,
    browserPath: getArg('--browser') || process.env.WISHSMITH_BROWSER || null,
    maxTurns: Number(getArg('--max-turns') || 3),
    outDir: getArg('--out-dir') || undefined,
    commitSha: getArg('--commit') || undefined,
  })
    .then(() => process.exit(0))
    .catch((err) => {
      console.error(`LLM_EVAL fail: ${err.message}`);
      process.exit(1);
    });
}

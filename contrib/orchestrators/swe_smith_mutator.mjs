#!/usr/bin/env node
// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * Wishsmith AI — Zero-Dep, 100% Clean-Room CPU SWE-smith Reverse Bug Mutator
 * Generates unlimited verified (broken_game -> exact_doubt_kit_diagnostics -> minimal_verified_fix)
 * SFT & Anchored-DPO pairs directly from clean working Godot 4 / HTML5 / Unity games at 0 GPU CU
 * and ZERO frontier-LLM (Claude/Gemini/GPT/Grok) token contamination!
 *
 * Usage:
 *   node contrib/orchestrators/swe_smith_mutator.mjs --source-dir <games-root> --out-dir <out> [--max-pairs 200]
 *   node contrib/orchestrators/swe_smith_mutator.mjs --self-test
 */
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runFloatCheck } from '../../doubt-kit/float-check/cli.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = resolve(__dirname, '..', '..');

// Strict 57-task WishBench-QA v2 + v3-heldout + v4 zero-leak blocklist
const HELD_OUT_SLUGS = [
  'MM-001_floating_prop', 'MM-005_godot3_hallucinated_syntax', 'MM-008_player_falls_through_void',
  'MM-014_collision_mask_mismatch', 'MM-023_null_node_runtime_crash', 'MM-024_missing_move_and_slide_stuck',
  'MM-WEB-001_js_syntax_error', 'MM-WEB-007_runtime_uncaught_exception', 'MM-WEB-009_blank_flat_canvas',
  'MM-WEB-012_frozen_unresponsive_canvas', 'MM-WEB-013_hud_clipped_offscreen', 'MM-UNI-001_unity_floating_prop',
  'MM-UNI-003_unity_nonconvex_rigidbody', 'MM-UNI-005_unity_obsolete_loadlevel', 'MM-UNI-008_unity_zero_scale',
  'CREATE-GD-01', 'CREATE-GD-02', 'CREATE-WEB-01', 'CREATE-WEB-02', 'CREATE-WEB-03', 'CREATE-UNI-01',
  'V3-GD-01', 'V3-GD-02', 'V3-GD-03', 'V3-GD-04', 'V3-WEB-01', 'V3-WEB-02', 'V3-WEB-03', 'V3-WEB-04',
  'V3-UNI-01', 'V3-UNI-02', 'V3-UNI-03', 'V3-UNI-04',
  'V4-GD-01', 'V4-GD-02', 'V4-GD-03', 'V4-GD-04', 'V4-GD-05', 'V4-GD-06', 'V4-GD-07', 'V4-GD-08',
  'V4-WEB-01', 'V4-WEB-02', 'V4-WEB-03', 'V4-WEB-04', 'V4-WEB-05', 'V4-WEB-06', 'V4-WEB-07', 'V4-WEB-08',
  'V4-UNI-01', 'V4-UNI-02', 'V4-UNI-03', 'V4-UNI-04', 'V4-UNI-05', 'V4-UNI-06', 'V4-UNI-07', 'V4-UNI-08',
];

// Deterministic reverse mutations matching real high-frequency LLM multi-engine bugs
export const MUTATORS = [
  {
    id: 'godot_gd3_move_and_slide_arg',
    engine: 'godot4',
    ext: '.gd',
    expectedCode: 'FC-GD-01',
    mutate: (src) => (src.includes('move_and_slide()') ? src.replace('move_and_slide()', 'move_and_slide(velocity)') : null),
  },
  {
    id: 'godot_tscn_format4_hallucination',
    engine: 'godot4',
    ext: '.tscn',
    expectedCode: 'FC-SCENE-01',
    mutate: (src) => (src.includes('[gd_scene') && src.includes('format=3') ? src.replace('format=3', 'format=4') : null),
  },
  {
    id: 'godot_zero_scale_prop',
    engine: 'godot4',
    ext: '.tscn',
    expectedCode: 'FC-SCALE-01',
    mutate: (src) => {
      const m = src.match(/\[node name="[^"]+" type="MeshInstance3D"[^\]]*\]/);
      if (!m) return null;
      return src.replace(m[0], `${m[0]}\nscale = Vector3(0, 0, 0)`);
    },
  },
  {
    id: 'web_syntax_brace_drop',
    engine: 'web_game',
    ext: '.html',
    expectedCode: 'FC-WEB-SYNTAX',
    mutate: (src) => {
      const idx = src.lastIndexOf('</script>');
      if (idx === -1) return null;
      return `${src.slice(0, idx)}\nfunction __broken_mut() { const x = [1, 2;\n${src.slice(idx)}`;
    },
  },
  {
    id: 'web_coppa_tracker_inject',
    engine: 'web_game',
    ext: '.html',
    expectedCode: 'FC-PRIV-01',
    mutate: (src) => {
      const idx = src.indexOf('</head>');
      if (idx === -1) return null;
      return `${src.slice(0, idx)}<script src="https://www.googletagmanager.com/gtag/js?id=G-TEST"></script>\n${src.slice(idx)}`;
    },
  },
  {
    id: 'web_raf_canvas_hallucination',
    engine: 'web_game',
    ext: '.html',
    expectedCode: 'FC-WEB-API-01',
    mutate: (src) => (src.includes('requestAnimationFrame(') ? src.replace('requestAnimationFrame(', 'canvas.requestAnimationFrame(') : null),
  },
  {
    id: 'unity_zero_local_scale',
    engine: 'unity_static',
    ext: '.unity',
    expectedCode: 'FC-UNI-SCALE',
    mutate: (src) => (src.includes('m_LocalScale: {x: 1, y: 1, z: 1}') ? src.replace('m_LocalScale: {x: 1, y: 1, z: 1}', 'm_LocalScale: {x: 0, y: 0, z: 0}') : null),
  },
  {
    id: 'unity_obsolete_loadlevel',
    engine: 'unity_static',
    ext: '.cs',
    expectedCode: 'FC-UNI-API',
    mutate: (src) => (src.includes('void Start()') ? src.replace('void Start()', 'void RestartOld() { Application.LoadLevel(0); }\n    void Start()') : null),
  },
];

function walkFiles(dir, out = []) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (['.git', 'node_modules', '.godot', 'dist', 'build'].includes(e.name)) continue;
    const full = join(dir, e.name);
    if (e.isDirectory()) walkFiles(full, out);
    else out.push(full);
  }
  return out;
}

function detectEngine(projDir) {
  if (existsSync(join(projDir, 'project.godot'))) return 'godot4';
  if (existsSync(join(projDir, 'index.html'))) return 'web_game';
  if (existsSync(join(projDir, 'Assets'))) return 'unity_static';
  return null;
}

function isHeldOut(pathStr) {
  return HELD_OUT_SLUGS.some((s) => pathStr.includes(s));
}

export function generateCleanRoomMutations(projectDirs, { maxPairs = 100 } = {}) {
  const sftRows = [];
  const dpoRows = [];
  const stats = { projectsScanned: 0, mutationsAttempted: 0, verifiedPairs: 0, skippedHeldOut: 0 };

  for (const projDir of projectDirs) {
    if (sftRows.length >= maxPairs) break;
    const absProj = resolve(projDir);
    if (isHeldOut(absProj)) {
      stats.skippedHeldOut++;
      continue;
    }
    const engine = detectEngine(absProj);
    if (!engine) continue;

    // Baseline MUST pass cleanly first!
    const baseChk = runFloatCheck(absProj, { tier: 'fast', engine });
    if (!baseChk.ok) continue;
    stats.projectsScanned++;

    const files = walkFiles(absProj);
    const matchingMutators = MUTATORS.filter((m) => m.engine === engine);

    for (const mut of matchingMutators) {
      if (sftRows.length >= maxPairs) break;
      const candFiles = files.filter((f) => f.toLowerCase().endsWith(mut.ext));
      for (const cf of candFiles) {
        if (sftRows.length >= maxPairs) break;
        const origSrc = readFileSync(cf, 'utf8');
        if (origSrc.length > 9000) continue; // Keep concise zero-truncation examples
        const brokenSrc = mut.mutate(origSrc);
        if (!brokenSrc || brokenSrc === origSrc) continue;

        stats.mutationsAttempted++;
        const tmp = mkdtempSync(join(tmpdir(), 'ws-swesmith-'));
        try {
          cpSync(absProj, tmp, { recursive: true });
          const relFile = relative(absProj, cf).replace(/\\/g, '/');
          writeFileSync(join(tmp, relFile), brokenSrc, 'utf8');
          const mutChk = runFloatCheck(tmp, { tier: 'fast', engine });
          const caught = !mutChk.ok && mutChk.findings.length > 0;
          if (!caught) continue;

          const diagSummary = mutChk.findings
            .slice(0, 5)
            .map((f) => `- [${f.code}] ${f.file || relFile}: ${f.message || f.detail || ''}`)
            .join('\n');

          const sysPrompt = `You are Wishsmith-GameCoder, an expert ${engine} game engineer. Return the complete repaired file inside a single fenced code block labeled with its relative file path.`;
          const userPrompt = `Repair this ${engine} game file (${relFile}) so all Wishsmith Doubt Kit findings pass with 0 errors.\n\nDoubt Kit Diagnostics:\n${diagSummary}\n\nBroken \`${relFile}\`:\n\`\`\`\n${brokenSrc}\n\`\`\``;
          const cleanAnswer = `\`\`\`${relFile}\n${origSrc}\n\`\`\``;
          const rejectedAnswer = `\`\`\`${relFile}\n${brokenSrc}\n\`\`\``;

          const rowMeta = {
            source: 'wishsmith_swe_smith_deterministic_cpu',
            spdx: 'Apache-2.0',
            engine,
            mutator: mut.id,
            project: basename(absProj),
            file: relFile,
            codes: mutChk.findings.map((f) => f.code),
          };

          sftRows.push({
            ...rowMeta,
            messages: [
              { role: 'system', content: sysPrompt },
              { role: 'user', content: userPrompt },
              { role: 'assistant', content: cleanAnswer },
            ],
          });
          dpoRows.push({
            ...rowMeta,
            prompt: [
              { role: 'system', content: sysPrompt },
              { role: 'user', content: userPrompt },
            ],
            chosen: [{ role: 'assistant', content: cleanAnswer }],
            rejected: [{ role: 'assistant', content: rejectedAnswer }],
          });
          stats.verifiedPairs++;
        } finally {
          rmSync(tmp, { recursive: true, force: true });
        }
      }
    }
  }

  return { ok: true, sftRows, dpoRows, stats };
}

function discoverProjects(rootDir) {
  const out = [];
  const abs = resolve(rootDir);
  if (detectEngine(abs)) return [abs];
  if (!existsSync(abs)) return out;
  for (const e of readdirSync(abs, { withFileTypes: true })) {
    if (!e.isDirectory() || e.name.startsWith('.')) continue;
    const sub = join(abs, e.name);
    if (detectEngine(sub)) out.push(sub);
    else {
      for (const e2 of readdirSync(sub, { withFileTypes: true })) {
        if (!e2.isDirectory() || e2.name.startsWith('.')) continue;
        const sub2 = join(sub, e2.name);
        if (detectEngine(sub2)) out.push(sub2);
      }
    }
  }
  return out;
}

function runSelfTest() {
  const dirs = [
    ...discoverProjects(join(ROOT_DIR, 'mistake-museum', 'known-good')),
    ...discoverProjects(join(ROOT_DIR, 'recipes', 'templates', 'web-games')),
  ];
  const res = generateCleanRoomMutations(dirs, { maxPairs: 12 });
  const ok = res.ok && res.stats.verifiedPairs >= 3 && res.sftRows.length === res.dpoRows.length;
  console.log(
    `SWE_SMITH_SELFTEST ok=${ok} scanned=${res.stats.projectsScanned} verified_pairs=${res.stats.verifiedPairs} skipped_heldout=${res.stats.skippedHeldOut}`,
  );
  process.exit(ok ? 0 : 1);
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  const args = process.argv.slice(2);
  if (args.includes('--self-test')) runSelfTest();
  const getArg = (flag, def = null) => {
    const i = args.indexOf(flag);
    return i !== -1 && args[i + 1] ? args[i + 1] : def;
  };
  const srcDir = getArg('--source-dir');
  const outDir = getArg('--out-dir');
  const maxPairs = Number(getArg('--max-pairs', '200'));
  if (!srcDir || !outDir) {
    console.error('Usage: node swe_smith_mutator.mjs --source-dir <dir> --out-dir <dir> [--max-pairs 200] | --self-test');
    process.exit(2);
  }
  const projects = discoverProjects(srcDir);
  const res = generateCleanRoomMutations(projects, { maxPairs });
  mkdirSync(resolve(outDir), { recursive: true });
  writeFileSync(join(resolve(outDir), 'swe_smith_sft.jsonl'), res.sftRows.map((r) => JSON.stringify(r)).join('\n') + (res.sftRows.length ? '\n' : ''), 'utf8');
  writeFileSync(join(resolve(outDir), 'swe_smith_dpo.jsonl'), res.dpoRows.map((r) => JSON.stringify(r)).join('\n') + (res.dpoRows.length ? '\n' : ''), 'utf8');
  console.log(`SWE_SMITH ok projects=${res.stats.projectsScanned} verified_pairs=${res.stats.verifiedPairs} out=${resolve(outDir)}`);
}

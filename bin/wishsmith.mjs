#!/usr/bin/env node
// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR Apache-2.0
import { spawnSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');

function usage() {
  console.log(`wishsmith (Wishsmith AI Multi-Engine Doubt Kit CLI v0.11.0)
Zero-fee, offline-first QA, auto-repair, HTML5/Godot compilation, and self-healing for Godot 4, HTML5/WebGL, Unity (offline static), and GLB assets.

Commands:
  init-agent [target-dir] [--ide all|claude|cursor|codex|ci] [--portable] [--force] [--json]
  validate-recipe <recipe.json> [--json]
  compile <recipe.json> [--target godot|web] --out <dir> [--json]
  check <project-dir> [--engine auto|godot4|web|unity|glb] [--tier fast|full|visual] [--godot <path>] [--browser <path>] [--screenshot <png>] [--json]
  fix <project-dir> [--engine auto|godot4|unity|web] [--apply|--dry-run] [--json]
  heal <project-dir> [--engine auto|godot4|web|unity] [--tier fast|full|visual] [--dry-run] [--report <html>|--no-report] [--godot <path>] [--browser <path>] [--json]
  report <project-dir> [--out <report.html>] [--engine auto|godot4|web|unity|glb] [--tier fast|full|visual] [--godot <path>] [--browser <path>] [--json]
  judge <screenshot.png> [more.png...] [--model qwen2.5vl:7b] [--provider ollama|openai] [--asset-prompt "<text>"] [--self-test] [--json]
  studio [--port 4173] [--ollama http://127.0.0.1:11434] [--model wishsmith-gamecoder:14b]  (launch unified 3D Wishsmith Studio + AI Co-Player)
  gate <project-dir> [--recipe <file>] [--museum <dir>] [--baseline <file>] [--godot <path>] [--json]
  museum-test [--godot <path>] [--visual] [--json]
  museum-catalog [--json]
  museum-record --id <MM-xxx> --title <text> --code <FC-xxx> --fixture <dir> [--auto-fixable true|false]
  hunt [--engine all|godot4|web|unity] [--tier fast|full] [--limit <N>] [--concurrency <N>] [--cache-dir <dir>] [--repo <url>] [--local-dir <dir>] [--out <dir>] [--json]
  pantry-check [pantry-dir] [--json]
  wishbench [--godot <path>] [--visual] [--model <id>] [--harness <name>] [--json]
  llm-bench --model <id> [--provider ollama|openai] [--base-url <url>] [--godot <path>] [--browser <path>] [--max-turns 3] [--out-dir <dir>]
  chaos-test [--godot <path>]
  release-verify [--godot <path>] [--json]
  handoff <submit|run-inbox|approve|reject|status|--self-test> [args...]
  bus <post|read|learn|learnings|status|sync|--self-test> [args...]  (cross-session + Git-synced JSONL blackboard)
  hq <sync|--self-test> [--archive-outbox] [--auto-stop-idle] [--config <path>]  (Google Drive HQ dashboard, advisory airlock & watchdog)
  provenance [repo-dir] [--write-provenance] [--self-test] [--json]  (SPDX clean-room license firewall + PROVENANCE.json)
  smart-glb <file.glb|dir> [--category prop|animal|character] [--apply] [--self-test]  (dual KHR_physics + OMI_physics Smart GLB stamper)
  mcp [--self-test]  (starts zero-dep stdio JSON-RPC 2.0 MCP server — 12 tools)`);
}

function forward(scriptRel, args) {
  const script = resolve(ROOT, scriptRel);
  const res = spawnSync(process.execPath, [script, ...args], {
    stdio: 'inherit',
    env: process.env,
  });
  process.exit(res.status ?? 1);
}

const [, , cmd, ...rest] = process.argv;

if (!cmd || cmd === '--help' || cmd === '-h' || cmd === 'help') {
  usage();
  process.exit(0);
}

switch (cmd) {
  case 'init-agent':
    forward('bin/init_agent.mjs', rest);
    break;
  case 'validate-recipe':
    forward('recipes/schema/validator.mjs', rest);
    break;
  case 'compile':
    forward('recipes/compiler/compile_recipe.mjs', rest);
    break;
  case 'check':
    forward('doubt-kit/float-check/cli.mjs', rest);
    break;
  case 'fix':
    forward('doubt-kit/float-fix/cli.mjs', rest);
    break;
  case 'heal':
    forward('doubt-kit/heal/cli.mjs', rest);
    break;
  case 'report':
    forward('doubt-kit/reporter/html_report.mjs', rest);
    break;
  case 'judge':
    forward('doubt-kit/visual-judge/vlm_judge.mjs', rest);
    break;
  case 'studio':
    forward('studio/server.mjs', rest);
    break;
  case 'gate':
    forward('doubt-kit/gatekeeper/cli.mjs', rest);
    break;
  case 'museum-test':
    forward('mistake-museum/run_museum.mjs', rest);
    break;
  case 'museum-catalog':
    forward('mistake-museum/generate_catalog.mjs', rest);
    break;
  case 'museum-record':
    forward('mistake-museum/run_museum.mjs', ['--record', ...rest]);
    break;
  case 'hunt':
    forward('pipeline/museum-hunter.mjs', rest);
    break;
  case 'pantry-check':
    forward('doubt-kit/float-check/checks/pantry_cli.mjs', rest);
    break;
  case 'wishbench':
    forward('wishbench/run_wishbench.mjs', rest);
    break;
  case 'llm-bench':
    forward('wishbench/run_llm_eval.mjs', rest);
    break;
  case 'chaos-test':
    forward('pipeline/chaos-stress-test.mjs', rest);
    break;
  case 'release-verify':
    forward('pipeline/verify-standalone-release.mjs', rest);
    break;
  case 'handoff':
    forward('handoff/handoff.mjs', rest);
    break;
  case 'bus':
    forward('bin/wishsmith-bus.mjs', rest);
    break;
  case 'hq':
    forward('bin/wishsmith-hq.mjs', rest);
    break;
  case 'provenance':
    forward('doubt-kit/provenance/license_firewall.mjs', rest);
    break;
  case 'smart-glb':
    forward('doubt-kit/float-fix/fixers/glb_fixer.mjs', rest);
    break;
  case 'mcp':
    forward('bin/wishsmith-mcp.mjs', rest);
    break;
  default:
    console.error(`Unknown wishsmith command: ${cmd}`);
    usage();
    process.exit(2);
}

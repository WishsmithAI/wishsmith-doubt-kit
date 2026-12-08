#!/usr/bin/env node
// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * Wishsmith AI — One-Command Agent Integration Installer (`wishsmith init-agent`)
 * Drops ready-to-use MCP server configs, AI coding-agent QA rules (Claude Code, Cursor,
 * Codex, Antigravity), and optional GitHub Actions CI game QA workflow into ANY game repo.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const KIT_ROOT = resolve(__dirname, '..');
const MCP_ABS = resolve(KIT_ROOT, 'bin', 'wishsmith-mcp.mjs').replace(/\\/g, '/');

const AGENT_RULES_MD = `# Wishsmith AI Doubt Kit — Automated Game QA Rules

Whenever you create or modify game files (\`.tscn\`, \`.gd\`, \`.gdshader\`, \`.html\`, \`.js\`, \`.unity\`, \`.prefab\`, \`.cs\`, \`.glb\`, \`.png\`, \`.wav\`):

1. **Always verify before declaring done:** Call the \`wishsmith-doubt-kit\` MCP tool \`heal_game_project\` (or run \`wishsmith heal . --tier full\`).
2. **Never ship with blocking \`FC-*\` / \`RC-*\` errors:** Let \`heal_game_project\` apply deterministic fixes first (grounding snaps, collision masks, Godot 3→4 syntax, missing floor/camera colliders, Unity classIDs, offscreen HTML5 HUD clamps, \`canvas.requestAnimationFrame\`).
3. **Need a fix pattern?** Call MCP tool \`explain_error_code\` with any \`FC-*\` / \`RC-*\` code to retrieve exact remediation code and Mistake Museum examples in < 1 KB.
4. **Visual & input proof:** For Godot 4 and HTML5/Canvas games, prefer \`tier: "full"\` or \`tier: "visual"\` so real physics, pixel sanity, and keyboard input diffs are verified.
`;

const CURSOR_MDC = `---
description: Run Wishsmith AI Doubt Kit verification and self-healing after editing game scenes, scripts, or assets
globs: ["**/*.tscn", "**/*.gd", "**/*.gdshader", "**/*.html", "**/*.js", "**/*.unity", "**/*.prefab", "**/*.cs"]
alwaysApply: true
---

${AGENT_RULES_MD}`;

const CI_WORKFLOW_YML = `name: Wishsmith Game QA Gate
on:
  push:
  pull_request:
jobs:
  wishsmith-qa:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: "22"
      - name: Install Wishsmith Doubt Kit
        run: git clone --depth 1 https://github.com/WishsmithAI/wishsmith-doubt-kit.git /tmp/wishsmith-doubt-kit
      - name: Run Multi-Engine Doubt Kit Verification
        run: node /tmp/wishsmith-doubt-kit/bin/wishsmith.mjs check . --tier fast --json
`;

function writeIfAllowed(targetPath, content, force) {
  if (existsSync(targetPath) && !force) return { path: targetPath, status: 'skipped_exists' };
  mkdirSync(dirname(targetPath), { recursive: true });
  writeFileSync(targetPath, content, 'utf8');
  return { path: targetPath, status: 'written' };
}

export function initAgentInRepo(targetDir, opts = {}) {
  const absTarget = resolve(targetDir || process.cwd());
  const mode = opts.ide || 'all';
  const force = Boolean(opts.force);
  const useNpx = Boolean(opts.portable);
  const results = [];

  const mcpCommand = useNpx
    ? { command: 'npx', args: ['-y', '@wishsmithai/wishsmith-doubt-kit', 'mcp'] }
    : { command: 'node', args: [MCP_ABS] };

  // 1. .mcp.json (Claude Code / Antigravity / generic MCP hosts)
  if (mode === 'all' || mode === 'claude' || mode === 'mcp') {
    const mcpJsonPath = join(absTarget, '.mcp.json');
    let cfg = { mcpServers: {} };
    if (existsSync(mcpJsonPath)) {
      try {
        cfg = JSON.parse(readFileSync(mcpJsonPath, 'utf8'));
        if (!cfg.mcpServers || typeof cfg.mcpServers !== 'object') cfg.mcpServers = {};
      } catch {
        cfg = { mcpServers: {} };
      }
    }
    if (!cfg.mcpServers['wishsmith-doubt-kit'] || force) {
      cfg.mcpServers['wishsmith-doubt-kit'] = mcpCommand;
      mkdirSync(dirname(mcpJsonPath), { recursive: true });
      writeFileSync(mcpJsonPath, JSON.stringify(cfg, null, 2) + '\n', 'utf8');
      results.push({ path: mcpJsonPath, status: 'written' });
    } else {
      results.push({ path: mcpJsonPath, status: 'skipped_exists' });
    }
  }

  // 2. Cursor rule (.cursor/rules/wishsmith-qa.mdc)
  if (mode === 'all' || mode === 'cursor') {
    results.push(writeIfAllowed(join(absTarget, '.cursor', 'rules', 'wishsmith-qa.mdc'), CURSOR_MDC, force));
  }

  // 3. Universal agent instructions (WISHSMITH_AGENT.md)
  if (mode === 'all' || mode === 'claude' || mode === 'codex') {
    results.push(writeIfAllowed(join(absTarget, 'WISHSMITH_AGENT.md'), AGENT_RULES_MD, force));
  }

  // 4. Optional GitHub Actions CI gate
  if (mode === 'all' || mode === 'ci') {
    results.push(writeIfAllowed(join(absTarget, '.github', 'workflows', 'wishsmith-qa.yml'), CI_WORKFLOW_YML, force));
  }

  return { ok: true, targetDir: absTarget, mode, results };
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  const args = process.argv.slice(2);
  let targetDir = process.cwd();
  let ide = 'all';
  let force = false;
  let portable = false;
  let json = false;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--ide' && args[i + 1]) ide = args[++i];
    else if (a === '--force') force = true;
    else if (a === '--portable') portable = true;
    else if (a === '--json') json = true;
    else if (!a.startsWith('--')) targetDir = a;
  }
  const res = initAgentInRepo(targetDir, { ide, force, portable });
  if (json) {
    console.log(JSON.stringify(res, null, 2));
  } else {
    for (const r of res.results) {
      console.log(`${r.status.padEnd(15)} ${r.path}`);
    }
    console.log(`INIT_AGENT ok target=${res.targetDir} files=${res.results.filter((r) => r.status === 'written').length}`);
  }
}

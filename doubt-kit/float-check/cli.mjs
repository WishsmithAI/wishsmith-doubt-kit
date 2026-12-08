#!/usr/bin/env node
// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR Apache-2.0
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runAdapterCheck } from '../adapters/registry.mjs';

export function runFloatCheck(projectDir, opts = {}) {
  return runAdapterCheck(projectDir, opts);
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  const args = process.argv.slice(2);
  const jsonFlag = args.includes('--json');
  let tier = 'fast';
  let godotPath = process.env.GODOT || 'godot';
  let browserPath = process.env.WISHSMITH_BROWSER || null;
  let engine = null;
  let screenshotPath = null;
  let projectDir = null;

  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--tier' && args[i + 1]) tier = args[++i];
    else if (a === '--godot' && args[i + 1]) godotPath = args[++i];
    else if (a === '--browser' && args[i + 1]) browserPath = args[++i];
    else if (a === '--engine' && args[i + 1]) engine = args[++i];
    else if (a === '--screenshot' && args[i + 1]) screenshotPath = args[++i];
    else if (!a.startsWith('--') && !projectDir) projectDir = a;
  }

  if (!projectDir) {
    console.error('Usage: float-check <project-dir> [--engine auto|godot4|web|unity|glb] [--tier fast|full|visual] [--godot <path>] [--browser <path>] [--screenshot <png>] [--json]');
    process.exit(2);
  }

  const res = runFloatCheck(projectDir, { tier, godotPath, browserPath, engine, screenshotPath });
  if (jsonFlag) {
    console.log(JSON.stringify(res, null, 2));
  } else {
    for (const f of res.findings) {
      console.log(`${f.code} ${f.file} ${f.detail}`);
    }
    console.log(res.ok ? `FLOAT_CHECK ok engine=${res.engine} tier=${res.tier}` : `FLOAT_CHECK fail ${res.findings.length} engine=${res.engine} tier=${res.tier}`);
  }
  process.exit(res.ok ? 0 : 1);
}

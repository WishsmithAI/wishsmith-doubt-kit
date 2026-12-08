#!/usr/bin/env node
// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR Apache-2.0
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runGatekeeper } from './evaluator.mjs';

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  const args = process.argv.slice(2);
  const jsonFlag = args.includes('--json');
  let projectDir = null;
  let recipePath = null;
  let baselinePath = null;
  let godotPath = process.env.GODOT || null;
  let tier = null;
  let screenshotPath = null;

  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--recipe' && args[i + 1]) recipePath = args[++i];
    else if (a === '--baseline' && args[i + 1]) baselinePath = args[++i];
    else if (a === '--godot' && args[i + 1]) godotPath = args[++i];
    else if (a === '--tier' && args[i + 1]) tier = args[++i];
    else if (a === '--screenshot' && args[i + 1]) screenshotPath = args[++i];
    else if (a === '--museum' && args[i + 1]) i++; // reserved hook
    else if (!a.startsWith('--') && !projectDir) projectDir = a;
  }

  if (!projectDir) {
    console.error('Usage: gatekeeper <project-dir> [--recipe <file>] [--baseline <file>] [--tier fast|full|visual] [--godot <path>] [--screenshot <png>] [--json]');
    process.exit(2);
  }

  const report = runGatekeeper(projectDir, { recipePath, baselinePath, godotPath, tier, screenshotPath });
  if (jsonFlag) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log(`GATEKEEPER verdict=${report.verdict} overall=${report.scores.overall} findings=${report.findings.length}`);
    for (const f of report.findings.slice(0, 12)) {
      console.log(`  ${f.code} ${f.file} ${f.detail}`);
    }
  }
  process.exit(report.verdict === 'PASS' ? 0 : 1);
}

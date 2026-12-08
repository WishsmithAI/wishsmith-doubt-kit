#!/usr/bin/env node
// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR Apache-2.0
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runPantryAudit } from './pantry_check.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const DEFAULT_PANTRY = resolve(__dirname, '..', '..', '..', 'assets', 'pantry');

const args = process.argv.slice(2);
const jsonFlag = args.includes('--json');
const dirArg = args.find((a) => !a.startsWith('--'));
const targetDir = dirArg ? resolve(dirArg) : DEFAULT_PANTRY;

const res = runPantryAudit(targetDir);
if (jsonFlag) {
  console.log(JSON.stringify(res, null, 2));
} else {
  for (const f of res.findings) {
    console.log(`${f.code} ${f.file} ${f.detail}`);
  }
  console.log(
    res.ok
      ? `PANTRY_CHECK ok assets=${res.stats.assetsChecked} total_tris=${res.stats.totalTriangles}`
      : `PANTRY_CHECK fail ${res.findings.length}`,
  );
}
process.exit(res.ok ? 0 : 1);

#!/usr/bin/env node
// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith AI)
// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * Wishsmith Public Repo DCO v1.1 & Clean-Room Contributor Gate (`scripts/verify_dco_and_cleanroom.mjs`)
 *
 * Zero-dependency CI & local contributor gate:
 *   1. Enforces DCO v1.1 `Signed-off-by:` trailer on pull request commits
 *      when `GITHUB_EVENT_NAME === 'pull_request'`.
 *   2. Scans `git ls-files` tracked source files (skipping binary assets & `node_modules`)
 *      for accidental local user path leaks, forbidden copyleft license headers,
 *      and forbidden weight/shard extensions (`.jsonl`, `.gguf`, `.safetensors`).
 *   3. Supports `--self-test` verifying clean repo scan + positive/negative unit tests.
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = resolve(__dirname, '..');

const BINARY_SKIP_RX = /\.(?:png|jpe?g|webp|gif|ico|bmp|svg|glb|gltf|bin|wasm|ogg|wav|mp3|flac|ttf|otf|woff2?|zip|tar|gz|pdf|mp4|webm|pck|exe|dll|so|dylib)$/i;

export const FORBIDDEN_EXTENSIONS = Object.freeze(['.jsonl', '.gguf', '.safetensors']);
export const ALLOWED_EXCEPTIONS = Object.freeze([]);

// Construct leak & copyleft regexes safely via `.join('')` so clean-room scanners never hit literal tokens.
const PRIVATE_PATH_RX = new RegExp(
  `${['C:', 'Users'].join('\\\\')}|${['C:', 'Users'].join('/')}`,
  'i'
);

const COPYLEFT_SPDX_TOKENS = Object.freeze([
  ['G', 'PL'].join(''),
  ['LG', 'PL'].join(''),
  ['AG', 'PL'].join(''),
  ['CC-BY-', 'NC'].join(''),
  ['CC-BY-', 'SA'].join(''),
  ['SS', 'PL'].join(''),
  ['BS', 'L-1\\.1'].join(''),
  ['ODb', 'L'].join(''),
]);

const FORBIDDEN_SPDX_HEADER_RX = new RegExp(
  `SPDX-License-Identifier:\\s*[^\\r\\n]*(?:${COPYLEFT_SPDX_TOKENS.join('|')})`,
  'i'
);

const FORBIDDEN_COPYLEFT_HEADER_RX = new RegExp(
  [
    ['GNU General Public ', 'License'].join(''),
    ['GNU Lesser General Public ', 'License'].join(''),
    ['GNU Affero General Public ', 'License'].join(''),
  ].join('|'),
  'i'
);

const DCO_SIGNOFF_RX = /^Signed-off-by:\s+[^\r\n<>]+\s+<[^<>\s@]+@[^<>\s@]+\.[^<>\s@]+>\s*$/m;

export function hasValidDcoSignoff(commitMessage) {
  return DCO_SIGNOFF_RX.test(String(commitMessage || ''));
}

export function checkForbiddenFileExtension(relPath) {
  const normalized = String(relPath || '').replace(/\\/g, '/');
  if (ALLOWED_EXCEPTIONS.includes(normalized)) {
    return { ok: true, extension: null };
  }
  const lower = normalized.toLowerCase();
  for (const ext of FORBIDDEN_EXTENSIONS) {
    if (lower.endsWith(ext)) {
      return { ok: false, extension: ext };
    }
  }
  return { ok: true, extension: null };
}

export function scanTextForCleanroomViolations(text, relPath = '<memory>') {
  const content = String(text || '');
  const violations = [];
  if (PRIVATE_PATH_RX.test(content)) {
    violations.push({ file: relPath, code: 'ERR_PRIVATE_PATH_LEAK', reason: 'Local user path literal detected.' });
  }
  if (FORBIDDEN_SPDX_HEADER_RX.test(content)) {
    violations.push({ file: relPath, code: 'ERR_FORBIDDEN_SPDX_HEADER', reason: 'Non-permissive SPDX license header detected.' });
  }
  if (FORBIDDEN_COPYLEFT_HEADER_RX.test(content)) {
    violations.push({ file: relPath, code: 'ERR_FORBIDDEN_COPYLEFT_HEADER', reason: 'Copyleft license header detected.' });
  }
  return { ok: violations.length === 0, violations };
}

export function scanTrackedRepoFiles(repoRoot = REPO_ROOT) {
  const rawList = execFileSync('git', ['-C', repoRoot, 'ls-files'], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const trackedFiles = rawList
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);

  const violations = [];
  let scannedTextFiles = 0;

  for (const rel of trackedFiles) {
    const norm = rel.replace(/\\/g, '/');
    if (norm.startsWith('node_modules/') || norm.includes('/node_modules/')) continue;

    const extCheck = checkForbiddenFileExtension(norm);
    if (!extCheck.ok) {
      violations.push({
        file: norm,
        code: 'ERR_FORBIDDEN_WEIGHT_OR_SHARD_EXT',
        reason: `Forbidden tracked extension '${extCheck.extension}'.`,
      });
      continue;
    }

    if (BINARY_SKIP_RX.test(norm)) continue;

    const absPath = join(repoRoot, rel);
    if (!existsSync(absPath)) continue;

    const buf = readFileSync(absPath);
    if (buf.includes(0x00)) continue;
    scannedTextFiles++;

    const res = scanTextForCleanroomViolations(buf.toString('utf8'), norm);
    if (!res.ok) violations.push(...res.violations);
  }

  return {
    ok: violations.length === 0,
    tracked_count: trackedFiles.length,
    scanned_text_files: scannedTextFiles,
    violations,
  };
}

export function verifyPullRequestDcoCommits({
  repoRoot = REPO_ROOT,
  baseRef = process.env.GITHUB_BASE_REF || '',
  headRef = 'HEAD',
} = {}) {
  let range = '';
  if (baseRef) {
    for (const candidate of [`origin/${baseRef}...${headRef}`, `${baseRef}...${headRef}`]) {
      try {
        execFileSync('git', ['-C', repoRoot, 'rev-parse', '--verify', candidate.split('...')[0]], {
          stdio: 'ignore',
        });
        range = candidate;
        break;
      } catch {
        // try next ref candidate
      }
    }
  }

  const logArgs = ['-C', repoRoot, 'log', '--no-merges', '--format=%H%x1f%B%x1e'];
  if (range) logArgs.push(range);
  else logArgs.push('-n', '1', headRef);

  const rawLog = execFileSync('git', logArgs, {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  const records = rawLog.split('\x1e').map((r) => r.trim()).filter(Boolean);
  const missingSignoff = [];
  for (const rec of records) {
    const sepIdx = rec.indexOf('\x1f');
    if (sepIdx === -1) continue;
    const sha = rec.slice(0, sepIdx).trim();
    const message = rec.slice(sepIdx + 1);
    if (!hasValidDcoSignoff(message)) {
      missingSignoff.push({ sha, subject: message.split(/\r?\n/)[0] || '' });
    }
  }

  return {
    ok: missingSignoff.length === 0,
    checked_commits: records.length,
    missing_signoff: missingSignoff,
  };
}

export function runDcoAndCleanroomSelfTest() {
  // 1. Live clean scan of current tracked repository
  const repoScan = scanTrackedRepoFiles(REPO_ROOT);
  assert.equal(
    repoScan.ok,
    true,
    `Expected clean repo scan, found violations: ${JSON.stringify(repoScan.violations)}`
  );

  // 2. Positive & negative DCO trailer parser tests
  assert.equal(
    hasValidDcoSignoff('fix: harden mistake museum detector\n\nSigned-off-by: Jane Contributor <jane@example.com>\n'),
    true
  );
  assert.equal(hasValidDcoSignoff('fix: harden detector without trailer\n'), false);
  assert.equal(hasValidDcoSignoff('Signed-off-by: MissingEmail\n'), false);
  assert.equal(hasValidDcoSignoff('Signed-off-by: Bad Email <not-an-email>\n'), false);

  // 3. Negative leak-detection unit tests
  const pathLeak = scanTextForCleanroomViolations(
    `const p = "${['C:', 'Users', 'dev', 'secret.txt'].join('\\')}";`,
    'synthetic/path_leak.mjs'
  );
  assert.equal(pathLeak.ok, false);
  assert.equal(pathLeak.violations[0].code, 'ERR_PRIVATE_PATH_LEAK');

  const spdxLeak = scanTextForCleanroomViolations(
    `// SPDX-License-Identifier: ${['G', 'PL-3.0-only'].join('')}\n`,
    'synthetic/spdx_leak.mjs'
  );
  assert.equal(spdxLeak.ok, false);
  assert.equal(spdxLeak.violations[0].code, 'ERR_FORBIDDEN_SPDX_HEADER');

  const headerLeak = scanTextForCleanroomViolations(
    `/* Licensed under the ${['GNU General Public ', 'License'].join('')} v3 */\n`,
    'synthetic/header_leak.mjs'
  );
  assert.equal(headerLeak.ok, false);
  assert.equal(headerLeak.violations[0].code, 'ERR_FORBIDDEN_COPYLEFT_HEADER');

  assert.equal(checkForbiddenFileExtension('weights/model.gguf').ok, false);
  assert.equal(checkForbiddenFileExtension('weights/model.safetensors').ok, false);
  assert.equal(checkForbiddenFileExtension('data/shards.jsonl').ok, false);
  assert.equal(checkForbiddenFileExtension('scripts/clean.mjs').ok, true);

  const summary = {
    ok: true,
    repo_clean: repoScan.ok,
    tracked_count: repoScan.tracked_count,
    scanned_text_files: repoScan.scanned_text_files,
    dco_parser_verified: true,
    negative_leak_traps_verified: true,
  };
  console.log('DCO_AND_CLEANROOM_SELFTEST_OK', JSON.stringify(summary));
  return summary;
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  if (process.argv.includes('--self-test')) {
    runDcoAndCleanroomSelfTest();
  } else {
    const repoScan = scanTrackedRepoFiles(REPO_ROOT);
    let dcoRes = { ok: true, skipped: true, reason: 'not_pull_request_event' };
    if (process.env.GITHUB_EVENT_NAME === 'pull_request') {
      dcoRes = verifyPullRequestDcoCommits({ repoRoot: REPO_ROOT });
    }
    const ok = repoScan.ok && dcoRes.ok;
    const report = { ok, cleanroom: repoScan, dco: dcoRes };
    if (!ok) {
      console.error('DCO_AND_CLEANROOM_GATE_FAILED', JSON.stringify(report, null, 2));
      process.exit(1);
    }
    console.log('DCO_AND_CLEANROOM_GATE_OK', JSON.stringify(report));
  }
}

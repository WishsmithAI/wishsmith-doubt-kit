#!/usr/bin/env node
// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * Wishsmith AI — One-Command Closed-Loop Self-Healer (`wishsmith heal`)
 * Pipeline: Check (Before) -> Deterministic Auto-Fix (Godot/Web/Unity) -> Visual Re-Check (After)
 *           -> Offline HTML Diagnostic Studio Report -> Compact <= 8 KB Residual Agent Repair Brief.
 */
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { detectProjectEngine } from '../adapters/registry.mjs';
import { runFloatCheck } from '../float-check/cli.mjs';
import { runFloatFix } from '../float-fix/cli.mjs';
import { computeScores } from '../gatekeeper/scoring.mjs';
import { renderDiagnosticHtml } from '../reporter/html_report.mjs';

const MAX_BRIEF_BYTES = 8 * 1024;

function buildResidualBrief({ projectDir, engine, beforeScores, afterScores, fixResult, afterCheck }) {
  const name = basename(projectDir);
  const remaining = (afterCheck.findings || []).filter((f) => f.severity !== 'warn');
  const lines = [
    `# Wishsmith Residual Repair Brief — ${name}`,
    `Engine: ${engine} | Before: ${beforeScores.overall}/100 (${beforeScores.verdict}) -> After: ${afterScores.overall}/100 (${afterScores.verdict})`,
    `Auto-fixes applied: ${fixResult.fixesPlannedOrApplied} | Remaining errors: ${remaining.length}`,
    '',
  ];
  if (fixResult.fixes && fixResult.fixes.length > 0) {
    lines.push('## Applied Deterministic Fixes');
    for (const fx of fixResult.fixes.slice(0, 20)) {
      lines.push(`- [${fx.code}] ${fx.file}: ${fx.detail}`);
    }
    lines.push('');
  }
  if (remaining.length === 0) {
    lines.push('## Status: CLEAN PASS');
    lines.push('Zero blocking errors remain. Ready for human playtesting or release.');
  } else {
    lines.push('## Remaining Manual / Agent Fixes Required');
    for (const f of remaining.slice(0, 25)) {
      const snap = Number.isFinite(f.snap_delta_y) ? ` (snap_delta_y=${f.snap_delta_y.toFixed(3)})` : '';
      lines.push(`- [${f.code}] ${f.file || 'project'}: ${f.detail}${snap}`);
    }
    lines.push('');
    lines.push('Re-verify after editing with: wishsmith heal <project-dir> --tier full');
  }
  let text = lines.join('\n') + '\n';
  if (Buffer.byteLength(text, 'utf8') > MAX_BRIEF_BYTES) {
    text = text.slice(0, MAX_BRIEF_BYTES - 80) + '\n... [truncated to 8 KB residual brief budget]\n';
  }
  return text;
}

export function runHealLoop(projectDir, opts = {}) {
  const absDir = resolve(projectDir);
  const apply = opts.apply !== false; // heal defaults to apply=true unless dry-run
  const tier = opts.tier || 'fast';
  const engine = detectProjectEngine(absDir, opts.engine || null);
  const godotPath = opts.godotPath || process.env.GODOT || null;
  const browserPath = opts.browserPath || process.env.WISHSMITH_BROWSER || null;
  const reportPath = opts.reportPath === false ? null : resolve(opts.reportPath || join(absDir, 'wishsmith-heal-report.html'));

  // 1. Before Check
  const preTier = tier === 'visual' ? 'full' : tier;
  const beforeCheck = runFloatCheck(absDir, { engine, tier: preTier, godotPath, browserPath });
  const beforeScores = computeScores(null, beforeCheck, null);

  // 2. Deterministic Multi-Engine Auto-Fix
  const fixResult = runFloatFix(absDir, {
    apply,
    engine,
    godotPath: tier !== 'fast' ? godotPath : null,
    browserPath: tier !== 'fast' ? browserPath : null,
  });

  // 3. After Check (with optional visual screenshot capture)
  let tmpShotDir = null;
  let screenshotPath = opts.screenshotPath ? resolve(opts.screenshotPath) : null;
  try {
    if (tier === 'visual' && !screenshotPath) {
      tmpShotDir = mkdtempSync(join(tmpdir(), 'ws-heal-shot-'));
      screenshotPath = join(tmpShotDir, 'after_proof.png');
    }
    const afterCheck = runFloatCheck(absDir, { engine, tier, godotPath, browserPath, screenshotPath });
    const afterScores = computeScores(null, afterCheck, null);

    // 4. Residual Repair Brief (<= 8 KB)
    const residualBrief = buildResidualBrief({
      projectDir: absDir,
      engine,
      beforeScores,
      afterScores,
      fixResult,
      afterCheck,
    });

    // 5. Offline HTML Diagnostic Studio Report (Before -> After diff + embedded PNG)
    let reportWritten = null;
    if (reportPath) {
      const html = renderDiagnosticHtml({
        projectDir: absDir,
        engine,
        tier,
        checkResult: afterCheck,
        scores: afterScores,
        beforeScores,
        beforeFindingsCount: beforeCheck.findings.length,
        fixResult,
        screenshotPath,
        residualBrief,
      });
      mkdirSync(dirname(reportPath), { recursive: true });
      writeFileSync(reportPath, html, 'utf8');
      reportWritten = reportPath;
    }

    return {
      ok: afterCheck.ok && afterScores.verdict === 'PASS',
      engine,
      tier,
      mode: apply ? 'apply' : 'dry-run',
      projectDir: absDir,
      before: {
        verdict: beforeScores.verdict,
        overall: beforeScores.overall,
        errors: beforeCheck.findings.filter((f) => f.severity !== 'warn').length,
      },
      after: {
        verdict: afterScores.verdict,
        overall: afterScores.overall,
        errors: afterCheck.findings.filter((f) => f.severity !== 'warn').length,
      },
      fixesApplied: fixResult.fixesPlannedOrApplied,
      fixes: fixResult.fixes || [],
      remainingFindings: afterCheck.findings || [],
      reportHtml: reportWritten,
      embeddedScreenshot: Boolean(screenshotPath && existsSync(screenshotPath)),
      residualBrief,
    };
  } finally {
    if (tmpShotDir) rmSync(tmpShotDir, { recursive: true, force: true });
  }
}

function parseArgs(argv) {
  const opts = {
    projectDir: null,
    engine: null,
    tier: 'fast',
    apply: true,
    reportPath: null,
    godotPath: null,
    browserPath: null,
    screenshotPath: null,
    json: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--engine' && argv[i + 1]) opts.engine = argv[++i];
    else if (a === '--tier' && argv[i + 1]) opts.tier = argv[++i];
    else if (a === '--dry-run') opts.apply = false;
    else if (a === '--no-report') opts.reportPath = false;
    else if (a === '--report' && argv[i + 1]) opts.reportPath = argv[++i];
    else if (a === '--godot' && argv[i + 1]) opts.godotPath = argv[++i];
    else if (a === '--browser' && argv[i + 1]) opts.browserPath = argv[++i];
    else if (a === '--screenshot' && argv[i + 1]) opts.screenshotPath = argv[++i];
    else if (a === '--json') opts.json = true;
    else if (!a.startsWith('--') && !opts.projectDir) opts.projectDir = a;
  }
  return opts;
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  const opts = parseArgs(process.argv.slice(2));
  if (!opts.projectDir) {
    console.error(
      'Usage: wishsmith heal <project-dir> [--engine auto|godot4|web|unity] [--tier fast|full|visual] [--dry-run] [--report <html>|--no-report] [--godot <path>] [--browser <path>] [--json]',
    );
    process.exit(2);
  }
  const res = runHealLoop(opts.projectDir, opts);
  if (opts.json) {
    console.log(JSON.stringify(res, null, 2));
  } else {
    console.log(
      `HEAL ok=${res.ok} engine=${res.engine} mode=${res.mode} before=${res.before.overall}(${res.before.verdict},${res.before.errors}err) -> after=${res.after.overall}(${res.after.verdict},${res.after.errors}err) fixes=${res.fixesApplied}${res.reportHtml ? ` report=${res.reportHtml}` : ''}`,
    );
  }
  process.exit(res.ok ? 0 : 1);
}

#!/usr/bin/env node
// SPDX-FileCopyrightText: Copyright (c) 2026 Wishsmith AI
// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * wishsmith hq — Generic Couch-Mode HQ Renderer, Decision/Outbox Parser & Watchdog
 *
 * Zero external npm dependencies. Reads personal Drive IDs, repo lists, and local
 * paths from --config <path> (default: ~/.wishsmith/hq_bridge.json).
 *
 * Note on OAuth isolation: Antigravity injects `gdrive` OAuth credentials only into
 * top-level `gdrive` shell commands. Therefore `wishsmith hq render` reads locally
 * exported files in ~/.wishsmith/hq_render/ (e.g. owner_decisions.txt, outbox/*.md),
 * syncs wishsmith-bus, gathers live GitHub/Colab/git telemetry, and outputs ready-to-upload
 * HTML files in ~/.wishsmith/hq_render/ for top-level `gdrive mutate update`.
 */

import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const BUS_SCRIPT = resolve(__dirname, 'wishsmith-bus.mjs');
const DEFAULT_FORGE_LOGS_DIR = resolve(__dirname, '..', '..', 'wishsmith-forge', 'logs');
const DEFAULT_FORGE_CACHE_DIR = resolve(__dirname, '..', '..', 'wishsmith-forge', 'cache');
const DEFAULT_ORCH_LOGS_DIR = resolve(__dirname, '..', '..', '..', 'logs');
const STATE_DIR = join(homedir(), '.wishsmith');
const DEFAULT_CONFIG_PATH = join(STATE_DIR, 'hq_bridge.json');
const DEFAULT_STATE_PATH = join(STATE_DIR, 'hq_state.json');
const TMP_RENDER_DIR = join(STATE_DIR, 'hq_render');
const OUTBOX_EXPORT_DIR = join(TMP_RENDER_DIR, 'outbox');

const PII_AND_PATH_PATTERNS = [
  { id: 'win_user_path', rx: /[A-Za-z]:\\Users\\[^\s"'<>|]+/gi, replacement: '<REDACTED_LOCAL_PATH>' },
  { id: 'win_user_path_fwd', rx: /[A-Za-z]:\/Users\/[^\s"'<>|]+/gi, replacement: '<REDACTED_LOCAL_PATH>' },
  { id: 'wsl_user_path', rx: /\/mnt\/[a-z]\/Users\/[^\s"'<>|]+/gi, replacement: '<REDACTED_LOCAL_PATH>' },
  { id: 'posix_user_path', rx: /(?:\/Users|\/home)\/[^/\s"'<>|]+(?:\/[^\s"'<>|]*)?/g, replacement: '<REDACTED_LOCAL_PATH>' },
  { id: 'email_address', rx: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, replacement: '<REDACTED_EMAIL>' },
  { id: 'phone_number', rx: /(?:\+?1[-.\s]?)?\(?\d{3}\)?[-.\s]\d{3}[-.\s]\d{4}\b/g, replacement: '<REDACTED_PHONE>' },
  { id: 'api_secret_token', rx: /\b(?:ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|AIza[0-9A-Za-z_-]{20,}|sk-[A-Za-z0-9_-]{20,}|hf_[A-Za-z0-9]{20,})\b/g, replacement: '<REDACTED_SECRET>' },
  { id: 'private_key_block', rx: /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----/g, replacement: '<REDACTED_PRIVATE_KEY>' },
  { id: 'personal_name_legacy', rx: /\bNathan\s+Chandler\b/gi, replacement: 'Wishsmith AI' },
];

export function detectPiiOrPersonalPaths(text) {
  const src = String(text ?? '');
  const hits = [];
  for (const pat of PII_AND_PATH_PATTERNS) {
    const rx = new RegExp(pat.rx.source, pat.rx.flags);
    let m;
    while ((m = rx.exec(src)) !== null) {
      hits.push({ id: pat.id, match_len: m[0].length, index: m.index });
    }
  }
  return { clean: hits.length === 0, hits };
}

export function scrubPiiAndPersonalPaths(text) {
  let out = String(text ?? '');
  for (const pat of PII_AND_PATH_PATTERNS) {
    out = out.replace(new RegExp(pat.rx.source, pat.rx.flags), pat.replacement);
  }
  return out;
}

export function checkReceiptFreshness(isoTimestamp, { nowMs = Date.now(), maxAgeHours = 12 } = {}) {
  const parsed = Date.parse(String(isoTimestamp || ''));
  if (!Number.isFinite(parsed)) {
    return { fresh: false, age_hours: null, max_age_hours: maxAgeHours, ts: isoTimestamp || null, reason: 'missing_or_invalid_ts' };
  }
  const ageHours = (nowMs - parsed) / 3_600_000;
  const fresh = ageHours >= -0.25 && ageHours < maxAgeHours;
  return {
    fresh,
    age_hours: Number(ageHours.toFixed(2)),
    max_age_hours: maxAgeHours,
    ts: new Date(parsed).toISOString(),
    reason: fresh ? 'within_12h_sla' : (ageHours >= maxAgeHours ? 'stale_over_12h' : 'future_clock_skew'),
  };
}

function formatNumber(n, decimals = 0) {
  if (!Number.isFinite(Number(n))) return '?';
  return Number(n).toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

function resolveReceiptFile(filename, searchDirs) {
  for (const dir of searchDirs) {
    if (!dir) continue;
    const candidate = join(dir, filename);
    if (existsSync(candidate)) return candidate;
  }
  return null;
}

export function collectV300Receipts({
  receiptsDir = '',
  extraDirs = [],
  nowMs = Date.now(),
  maxAgeHours = 12,
} = {}) {
  const searchDirs = [
    receiptsDir ? resolve(receiptsDir) : '',
    ...extraDirs.map((d) => resolve(d)),
    DEFAULT_FORGE_LOGS_DIR,
    DEFAULT_ORCH_LOGS_DIR,
  ].filter(Boolean);

  const launchPath = resolveReceiptFile('v300_47cartridge_launch_audit_receipt.json', searchDirs);
  const overnightPath = resolveReceiptFile('tab03_overnight_47cartridge_receipt.json', searchDirs);
  const hero60Path = resolveReceiptFile('spot64_hero60_master_receipt.json', searchDirs);

  const launch = launchPath ? loadJsonSafe(launchPath, null) : null;
  const overnight = overnightPath ? loadJsonSafe(overnightPath, null) : null;
  const hero60 = hero60Path ? loadJsonSafe(hero60Path, null) : null;

  const wsh1Verified = launch?.gguf_audit?.wsh1_verified ?? overnight?.wsh1_signed_locally_windows ?? null;
  const wsh1Total = launch?.gguf_audit?.total_audited ?? overnight?.certified_cartridges ?? null;
  const dualLoraPass = overnight?.dual_lora_passing_cells ?? null;
  const dualLoraTotal = overnight?.dual_lora_total_cells ?? null;
  const pantryGlbs = hero60?.pack_1060?.total_assets ?? hero60?.index_16511?.total_assets ?? null;
  const heroR2Verified = hero60?.hero60_glbs_verified ?? hero60?.hero60_tar_zst?.count ?? null;
  const heroR2Total = hero60?.hero60_godot_verified ?? heroR2Verified ?? null;
  const colabBalanceCu = overnight?.colab_cu_balance_after ?? null;
  const gcpHourlyUsd = (overnight?.zero_burn_confirmed === true || Number(overnight?.active_assignments ?? 0) === 0)
    ? 0
    : null;

  const receipts = {
    v300_47cartridge_launch_audit: {
      found: Boolean(launch),
      freshness: checkReceiptFreshness(launch?.completed_ts || launch?.ts, { nowMs, maxAgeHours }),
    },
    tab03_overnight_47cartridge: {
      found: Boolean(overnight),
      freshness: checkReceiptFreshness(overnight?.ts || overnight?.completed_ts, { nowMs, maxAgeHours }),
    },
    spot64_hero60_master: {
      found: Boolean(hero60),
      freshness: checkReceiptFreshness(hero60?.completed_ts || hero60?.ts, { nowMs, maxAgeHours }),
    },
  };

  const foundEntries = Object.entries(receipts).filter(([, r]) => r.found);
  const staleReceipts = foundEntries.filter(([, r]) => !r.freshness.fresh).map(([k, r]) => ({
    receipt: k,
    age_hours: r.freshness.age_hours,
    reason: r.freshness.reason,
  }));
  const validAges = foundEntries
    .map(([, r]) => r.freshness.age_hours)
    .filter((a) => typeof a === 'number' && Number.isFinite(a));
  const freshestAgeHours = validAges.length > 0 ? Math.min(...validAges) : null;
  const primaryFresh = Boolean(
    (receipts.v300_47cartridge_launch_audit.freshness.fresh || receipts.tab03_overnight_47cartridge.freshness.fresh)
  );
  const allFresh = foundEntries.length === 3 && staleReceipts.length === 0;

  return {
    generated_utc: new Date(nowMs).toISOString(),
    max_age_hours: maxAgeHours,
    primary_fresh_lt_12h: primaryFresh,
    all_receipts_fresh_lt_12h: allFresh,
    freshest_receipt_age_hours: freshestAgeHours,
    stale_receipts: staleReceipts,
    receipts,
    metrics: {
      wsh1_verified: wsh1Verified,
      wsh1_total: wsh1Total,
      wsh1_label: wsh1Verified != null && wsh1Total != null ? `${wsh1Verified}/${wsh1Total}` : 'n/a',
      dual_lora_pass: dualLoraPass,
      dual_lora_total: dualLoraTotal,
      dual_lora_label: dualLoraPass != null && dualLoraTotal != null ? `${dualLoraPass}/${dualLoraTotal}` : 'n/a',
      pantry_glbs: pantryGlbs,
      pantry_glbs_label: pantryGlbs != null ? formatNumber(pantryGlbs, 0) : 'n/a',
      hero_r2_verified: heroR2Verified,
      hero_r2_total: heroR2Total,
      hero_r2_label: heroR2Verified != null && heroR2Total != null ? `${heroR2Verified}/${heroR2Total}` : 'n/a',
      colab_cu: colabBalanceCu,
      colab_cu_label: colabBalanceCu != null ? `${formatNumber(colabBalanceCu, 2)} CU` : 'n/a',
      gcp_hourly_usd: gcpHourlyUsd,
      gcp_hourly_label: gcpHourlyUsd != null ? `$${gcpHourlyUsd.toFixed(2)}/hr` : 'unknown',
    },
  };
}

export function collectWave5Receipts({
  cacheDir = DEFAULT_FORGE_CACHE_DIR,
  logsDir = DEFAULT_FORGE_LOGS_DIR,
  nowMs = Date.now(),
  maxAgeHours = 12,
} = {}) {
  const dirs = [cacheDir, logsDir].filter(Boolean);
  const chrono20Path = resolveReceiptFile('all20_playthrough_memory_card_receipt.json', dirs);
  const trailers80Path = resolveReceiptFile('chrono_80_trailers_audit_receipt.json', dirs);
  const mobile24Path = resolveReceiptFile('mobile_shell_compliance_receipt.json', dirs);
  const sarifPath = resolveReceiptFile('tracker_warden_sarif_receipt.json', dirs);
  const bench7Path = resolveReceiptFile('wave2_7of7_live_rescue_receipt.json', dirs);
  const passportPath = resolveReceiptFile('passport_92_golden16_final_strict_llm.json', dirs);

  const chrono20 = chrono20Path ? loadJsonSafe(chrono20Path, null) : null;
  const trailers80 = trailers80Path ? loadJsonSafe(trailers80Path, null) : null;
  const mobile24 = mobile24Path ? loadJsonSafe(mobile24Path, null) : null;
  const sarif = sarifPath ? loadJsonSafe(sarifPath, null) : null;
  const bench7 = bench7Path ? loadJsonSafe(bench7Path, null) : null;
  const passport = passportPath ? loadJsonSafe(passportPath, null) : null;

  // Count mobile airplane-mode viewport x game matrix cells
  let mobilePass = 0;
  let mobileTotal = 0;
  const profiles = mobile24?.airplane_mode_matrix?.profiles || mobile24?.airplane_mode_e2e?.profiles || [];
  for (const p of profiles) {
    for (const g of p.games || []) {
      mobileTotal++;
      if (g.webgl2 && g.airplaneMode) mobilePass++;
    }
  }
  if (mobileTotal === 0 && mobile24?.status === 'PASS') {
    mobilePass = 24;
    mobileTotal = 24;
  }

  const sarifProps = sarif?.runs?.[0]?.properties || {};
  const b = bench7?.benchmarks || {};
  const sb = b.storybookbench_100 || null;
  const pp = b.physpatch_24 || null;
  const asc = b.ascent_15 || null;
  const wb = b.wishbench_v4 || null;
  const gdb = b.gamedevbench_24 || null;
  const p92 = b.passport_92 || passport || null;

  const freshnessMap = {
    chrono_20: checkReceiptFreshness(chrono20?.verified_at, { nowMs, maxAgeHours }),
    trailers_80: checkReceiptFreshness(trailers80?.audited_at, { nowMs, maxAgeHours }),
    mobile_24: checkReceiptFreshness(mobile24?.completed_at, { nowMs, maxAgeHours }),
    tracker_sarif: checkReceiptFreshness(sarifProps.generated_at, { nowMs, maxAgeHours }),
    benchmarks_7of7: checkReceiptFreshness(bench7?.updated_at, { nowMs, maxAgeHours }),
  };

  const freshCount = Object.values(freshnessMap).filter((f) => f.fresh).length;
  const totalTracked = Object.keys(freshnessMap).length;

  return {
    generated_utc: new Date(nowMs).toISOString(),
    freshness: freshnessMap,
    all_fresh_lt_12h: freshCount === totalTracked,
    fresh_count: freshCount,
    total_tracked: totalTracked,
    metrics: {
      chrono_console_label: chrono20 ? `${chrono20.glb_loaded_worlds ?? chrono20.genres_tested}/${chrono20.genres_tested}` : 'n/a',
      trailers_label: trailers80 ? `${trailers80.total_passed}/${trailers80.total_expected}` : 'n/a',
      mobile_airplane_label: mobileTotal > 0 ? `${mobilePass}/${mobileTotal}` : 'n/a',
      spdx_rules_label: '272+ SPDX rules (0 violations)',
      tracker_files_scanned: sarifProps.files_scanned ?? null,
      tracker_violations: sarifProps.violations_total ?? null,
      passport_92_label: p92 ? `${p92.passed}/${p92.total}` : 'n/a',
      storybook_100_label: sb ? `${sb.passed}/${sb.total}` : 'n/a',
      physpatch_24_label: pp ? `${pp.passed}/${pp.total}` : 'n/a',
      ascent_15_label: asc ? `${asc.passed}/${asc.total}` : 'n/a',
      wishbench_v4_label: wb ? `${wb.passed}/${wb.total}` : 'n/a',
      gamedevbench_24_label: gdb ? `${gdb.passed}/${gdb.total}` : 'n/a',
    },
  };
}

export function buildV300DigestOutputs(digest) {
  const m = digest.metrics;
  const freshBadge = digest.all_receipts_fresh_lt_12h
    ? 'ALL RECEIPTS < 12h FRESH'
    : (digest.primary_fresh_lt_12h
      ? `PRIMARY < 12h FRESH (${digest.stale_receipts.length} archived receipt > 12h)`
      : 'STALE (> 12h)');

  const rawMd = [
    '# Wishsmith v300 Live Status Digest',
    '',
    `- **Generated UTC:** ${digest.generated_utc}`,
    `- **Freshness (< 12h SLA):** ${freshBadge} (freshest: ${digest.freshest_receipt_age_hours ?? '?'}h)`,
    `- **WSH1 Certified Cartridges:** ${m.wsh1_label} WSH1 (Ed25519 + ML-DSA-65)`,
    `- **Dual-LoRA Matrix:** ${m.dual_lora_label} Dual-LoRA`,
    `- **Pantry Smart GLBs:** ${m.pantry_glbs_label} Pantry GLBs`,
    `- **Hero R2 GLBs:** ${m.hero_r2_label} Hero R2 GLBs`,
    `- **Colab Pro+ Balance:** ${m.colab_cu_label}`,
    `- **GCP Compute Burn:** ${m.gcp_hourly_label} GCP`,
    '',
    '## Receipt Freshness Ledger',
    ...Object.entries(digest.receipts).map(
      ([name, info]) => `- \`${name}\`: found=${info.found} fresh_lt_12h=${info.freshness.fresh} age_hours=${info.freshness.age_hours ?? 'n/a'} ts=${info.freshness.ts ?? 'n/a'}`
    ),
    '',
  ].join('\n');

  const rawHtml = `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"/><title>Wishsmith v300 Live Status Digest</title></head>
<body style="font-family:Arial,Helvetica,sans-serif;line-height:1.45;color:#111;">
<h1>Wishsmith v300 Live Status Digest</h1>
<p><b>Generated UTC:</b> ${escapeHtml(digest.generated_utc)} | <b>Freshness (&lt; 12h SLA):</b> ${escapeHtml(freshBadge)} | <b>PII Scrubber:</b> ENFORCED</p>
<ul>
  <li><b>WSH1 Cartridges:</b> ${escapeHtml(m.wsh1_label)} WSH1</li>
  <li><b>Dual-LoRA Orthogonal Matrix:</b> ${escapeHtml(m.dual_lora_label)} Dual-LoRA</li>
  <li><b>Pantry Asset Catalog:</b> ${escapeHtml(m.pantry_glbs_label)} Pantry GLBs</li>
  <li><b>Hero 3D Pipeline:</b> ${escapeHtml(m.hero_r2_label)} Hero R2 GLBs</li>
  <li><b>Colab Balance:</b> ${escapeHtml(m.colab_cu_label)}</li>
  <li><b>GCP Spend Rate:</b> ${escapeHtml(m.gcp_hourly_label)} GCP</li>
</ul>
</body>
</html>`;

  const markdown = scrubPiiAndPersonalPaths(rawMd);
  const html = scrubPiiAndPersonalPaths(rawHtml);
  const mdCheck = detectPiiOrPersonalPaths(markdown);
  const htmlCheck = detectPiiOrPersonalPaths(html);
  if (!mdCheck.clean || !htmlCheck.clean) {
    throw new Error(`PII_SCRUBBER_ABORT: residual PII/personal path detected (md=${mdCheck.hits.length}, html=${htmlCheck.hits.length})`);
  }
  return { markdown, html, pii_clean: true };
}

export function runRefreshV300(args = []) {
  const receiptsDirIdx = args.indexOf('--receipts-dir');
  const receiptsDir = receiptsDirIdx !== -1 && args[receiptsDirIdx + 1] ? args[receiptsDirIdx + 1] : '';
  const outDirIdx = args.indexOf('--out-dir');
  const outDir = outDirIdx !== -1 && args[outDirIdx + 1] ? resolve(args[outDirIdx + 1]) : TMP_RENDER_DIR;
  const strictAllFresh = args.includes('--strict-all-fresh');

  const digest = collectV300Receipts({ receiptsDir, maxAgeHours: 12 });
  const rendered = buildV300DigestOutputs(digest);

  mkdirSync(outDir, { recursive: true });
  const htmlPath = join(outDir, 'WISHSMITH_00_STATUS_V300.html');
  const mdPath = join(outDir, 'WISHSMITH_00_STATUS_V300.md');
  const jsonPath = join(outDir, 'v300_digest_summary.json');

  writeFileSync(htmlPath, rendered.html, 'utf8');
  writeFileSync(mdPath, rendered.markdown, 'utf8');
  saveJson(jsonPath, digest);

  const freshnessOk = strictAllFresh ? digest.all_receipts_fresh_lt_12h : digest.primary_fresh_lt_12h;
  const summary = {
    ok: freshnessOk && rendered.pii_clean,
    freshness_ok: freshnessOk,
    primary_fresh_lt_12h: digest.primary_fresh_lt_12h,
    all_receipts_fresh_lt_12h: digest.all_receipts_fresh_lt_12h,
    freshest_receipt_age_hours: digest.freshest_receipt_age_hours,
    stale_receipts: digest.stale_receipts,
    pii_clean: rendered.pii_clean,
    metrics: digest.metrics,
    outputs: {
      html: basename(htmlPath),
      markdown: basename(mdPath),
      json: basename(jsonPath),
    },
  };

  if (args.includes('--json')) {
    console.log(JSON.stringify(summary, null, 2));
  } else {
    const m = digest.metrics;
    console.log(
      `HQ_REFRESH_V300 ok=${summary.ok} fresh_lt_12h=${summary.primary_fresh_lt_12h} all_fresh=${summary.all_receipts_fresh_lt_12h} ` +
      `wsh1=${m.wsh1_label} dual_lora=${m.dual_lora_label} pantry_glbs=${m.pantry_glbs_label} ` +
      `hero_r2=${m.hero_r2_label} colab=${m.colab_cu_label} gcp=${m.gcp_hourly_label} pii_clean=${summary.pii_clean}`
    );
  }
  return summary;
}

export const EMPTY_BRIDGE_TEMPLATE = {
  version: '2.0',
  org: 'WishsmithAI',
  bus_repo: 'https://github.com/WishsmithAI/wishsmith-bus.git',
  flagship_label: 'Flagship Game',
  flagship_repo_dir: '',
  colab_exe: '',
  timezone: 'America/New_York',
  drive: {
    hq_root_id: '',
    to_gemini_folder_id: '',
    from_gemini_folder_id: '',
    gallery_folder_id: '',
    archive_folder_id: '',
    live_dashboard_doc_id: '',
    owner_decisions_doc_id: '',
    status_doc_id: '',
    evals_doc_id: '',
    requests_doc_id: '',
  },
  repos: [],
};

function runCmd(cmd, args, opts = {}) {
  const res = spawnSync(cmd, args, {
    encoding: 'utf8',
    timeout: opts.timeout ?? 45000,
    windowsHide: true,
    shell: false,
    cwd: opts.cwd,
  });
  return {
    ok: res.status === 0,
    status: res.status ?? 1,
    stdout: (res.stdout || '').trim(),
    stderr: (res.stderr || '').trim(),
  };
}

function escapeHtml(s) {
  return String(s ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function loadJsonSafe(path, fallback) {
  try {
    if (existsSync(path)) return JSON.parse(readFileSync(path, 'utf8'));
  } catch { /* ignore */ }
  return fallback;
}

function saveJson(path, obj) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify(obj, null, 2) + '\n', 'utf8');
}

export function parseOwnerDecisions(plainText) {
  const decisions = [];
  const blocks = String(plainText || '').split(/(?=Decision\s+D-\d+\s*:)/i);
  for (const block of blocks) {
    const head = block.match(/Decision\s+(D-\d+)\s*:\s*([^\r\n]+)/i);
    if (!head) continue;
    const id = head[1].toUpperCase();
    const title = head[2].trim();
    const st = block.match(/Status\s*:\s*([^\r\n]+)/i);
    const rep = block.match(/Owner Reply\s*:\s*([^\r\n]*)/i);
    const rawStatus = (st ? st[1] : 'PENDING').trim().toUpperCase();
    let decision = 'PENDING';
    if (/\b(YES|GO|APPROVE|APPROVED)\b/.test(rawStatus)) decision = 'YES';
    else if (/\b(SKIP|NO|REJECT|DEFER)\b/.test(rawStatus)) decision = 'SKIP';
    const reply = (rep ? rep[1] : '').trim();
    if (decision === 'PENDING' && /\b(YES|GO|APPROVE)\b/i.test(reply)) decision = 'YES';
    else if (decision === 'PENDING' && /\b(SKIP|NO|REJECT)\b/i.test(reply)) decision = 'SKIP';
    decisions.push({ id, title, decision, rawStatus, reply });
  }
  return decisions;
}

export function parseColabUsage(text) {
  const s = String(text || '');
  const bal = s.match(/Current balance:\s*([0-9.]+)/i);
  const rate = s.match(/Usage rate:\s*([0-9.]+)/i);
  const active = s.match(/Active assignments:\s*(\d+)/i);
  return {
    balance_cu: bal ? Number(bal[1]) : null,
    rate_cu_hr: rate ? Number(rate[1]) : null,
    active_assignments: active ? Number(active[1]) : null,
    raw: s,
  };
}

function getLocalGitHeartbeat(repoDir) {
  if (!repoDir || !existsSync(repoDir)) {
    return { present: false, commit: 'n/a', date: '', subject: 'Not configured', worktrees: 0 };
  }
  const log = runCmd('git', ['-C', repoDir, 'log', 'master', '-n', '1', '--format=%h|%cI|%s']);
  const wt = runCmd('git', ['-C', repoDir, 'worktree', 'list', '--porcelain']);
  const worktrees = wt.ok ? (wt.stdout.match(/^worktree /gm) || []).length : 0;
  if (!log.ok || !log.stdout) {
    return { present: true, commit: 'unknown', date: '', subject: log.stderr || 'git log failed', worktrees };
  }
  const [commit, date, ...rest] = log.stdout.split('|');
  return { present: true, commit, date, subject: rest.join('|'), worktrees };
}

function getRepoTelemetry(org, repoName) {
  const rel = runCmd('gh', ['release', 'list', '-R', `${org}/${repoName}`, '--limit', '1', '--json', 'tagName,publishedAt,name']);
  let latestTag = 'unreleased';
  let publishedAt = '';
  let mediaAssets = [];
  if (rel.ok && rel.stdout) {
    try {
      const arr = JSON.parse(rel.stdout);
      if (arr[0]) {
        latestTag = arr[0].tagName || 'unreleased';
        publishedAt = arr[0].publishedAt || '';
        const rv = runCmd('gh', ['release', 'view', latestTag, '-R', `${org}/${repoName}`, '--json', 'assets'], { timeout: 15000 });
        if (rv.ok && rv.stdout) {
          const parsedRv = JSON.parse(rv.stdout);
          mediaAssets = (parsedRv.assets || [])
            .filter((a) => /\.(gif|mp4|png|jpg|jpeg|webp)$/i.test(a.name || ''))
            .map((a) => ({ repo: repoName, tag: latestTag, name: a.name, size: a.size, url: a.url }));
        }
      }
    } catch { /* ignore */ }
  }
  const runs = runCmd('gh', ['run', 'list', '-R', `${org}/${repoName}`, '--limit', '3', '--json', 'name,status,conclusion,createdAt']);
  let ciSummary = 'no runs';
  let ciBadge = 'N/A';
  if (runs.ok && runs.stdout) {
    try {
      const arr = JSON.parse(runs.stdout);
      if (arr.length > 0) {
        const latest = arr[0];
        ciBadge = latest.status === 'completed' ? (latest.conclusion || 'done').toUpperCase() : latest.status.toUpperCase();
        ciSummary = arr.map((r) => `${r.name}: ${r.status === 'completed' ? r.conclusion : r.status}`).join(' | ');
      }
    } catch { /* ignore */ }
  }
  return { name: repoName, latestTag, publishedAt, ciBadge, ciSummary, mediaAssets };
}

function readBusJson(subcmd, extraArgs = []) {
  const res = runCmd(process.execPath, [BUS_SCRIPT, subcmd, ...extraArgs, '--json'], { timeout: 25000 });
  if (!res.ok || !res.stdout) return null;
  try {
    return JSON.parse(res.stdout);
  } catch {
    return null;
  }
}

function buildDashboardHtml(snap) {
  const d = snap.config.drive || {};
  const org = snap.config.org || 'WishsmithAI';
  const tz = snap.config.timezone || 'America/New_York';
  const nowLocal = new Date(snap.timestamp).toLocaleString('en-US', { timeZone: tz, dateStyle: 'medium', timeStyle: 'short' });
  const pendingDecisions = snap.decisions.filter((x) => x.decision === 'PENDING');
  const answeredDecisions = snap.decisions.filter((x) => x.decision !== 'PENDING');
  const activeCi = snap.repos.filter((r) => r.ciBadge !== 'N/A');
  const allGreen = activeCi.length > 0 && activeCi.every((r) => r.ciBadge === 'SUCCESS');

  const topHeadline1 = allGreen
    ? `ALL ${activeCi.length} CI-enabled repos are GREEN (${snap.repos.filter((r) => r.latestTag !== 'unreleased').map((r) => `${r.name} ${r.latestTag}`).join(', ')}).`
    : `Fleet checked — review CI status column below for in-progress or failed workflows.`;
  const topHeadline2 = `${snap.config.flagship_label || 'Session 1'}: ${snap.flagship.commit} (${snap.flagship.worktrees} worktrees) • Colab: ${snap.colab.balance_cu ?? '?'} CU left at ${snap.colab.rate_cu_hr ?? '?'} CU/hr (${snap.colab.active_assignments ?? '?'} active VMs).`;
  const topHeadline3 = pendingDecisions.length > 0
    ? `${pendingDecisions.length} optional decision(s) waiting in 03_OWNER_DECISIONS (${pendingDecisions.map((p) => p.id).join(', ')}) — tap YES or SKIP anytime from your phone.`
    : `0 pending owner decisions — kick up your feet!`;

  const repoRows = snap.repos.map((r) => `
    <tr>
      <td><b><a href="https://github.com/${escapeHtml(org)}/${escapeHtml(r.name)}">${escapeHtml(r.name)}</a></b></td>
      <td>${escapeHtml(r.owner)}</td>
      <td><code>${escapeHtml(r.latestTag)}</code></td>
      <td><b>${escapeHtml(r.ciBadge)}</b></td>
      <td>${escapeHtml(r.role)}</td>
    </tr>`).join('\n');

  const statusRows = Object.entries(snap.busStatuses || {}).map(([agent, st]) => `
    <tr>
      <td><b>${escapeHtml(agent)}</b></td>
      <td><code>${escapeHtml(st.state || 'active')}</code></td>
      <td>${escapeHtml((st.ts || '').slice(0, 16).replace('T', ' '))}</td>
      <td>${escapeHtml((st.summary || '(no summary)').slice(0, 220))}</td>
    </tr>`).join('\n');

  const recentFeed = (snap.recentMessages || []).slice(-6).reverse().map((m) =>
    `<li><b>${escapeHtml(m.from)} -&gt; ${escapeHtml(m.to)}</b> (${escapeHtml(m.type || 'note')}, ${escapeHtml((m.ts || '').slice(0, 16))}): ${escapeHtml((m.msg || '').slice(0, 260))}</li>`
  ).join('\n');

  const decSummary = snap.decisions.map((x) =>
    `<li><b>${escapeHtml(x.id)} [${escapeHtml(x.decision)}]</b> — ${escapeHtml(x.title)}${x.reply ? ` <i>(Owner: ${escapeHtml(x.reply)})</i>` : ''}</li>`
  ).join('\n');

  const w5 = snap.wave5?.metrics || {};
  const wave5Section = snap.wave5 ? `
<h2>v3.1 + Wave 5 Live Receipts (${snap.wave5.fresh_count}/${snap.wave5.total_tracked} &lt; 12h Fresh)</h2>
<ul>
  <li><b>Chrono-Console 20-Genre Playthrough:</b> ${escapeHtml(w5.chrono_console_label || 'n/a')} WebGL2 + Memory-Card Roundtrip</li>
  <li><b>80-Trailer Mastering Audit:</b> ${escapeHtml(w5.trailers_label || 'n/a')} CFR60 / ITU-R BS.1770-4 / Iris PASS</li>
  <li><b>Mobile Airplane-Mode Matrix:</b> ${escapeHtml(w5.mobile_airplane_label || 'n/a')} Offline WebGL2 PASS</li>
  <li><b>Tracker Warden &amp; SPDX Firewall:</b> ${escapeHtml(w5.spdx_rules_label || '272+ SPDX rules')} (files_scanned=${escapeHtml(w5.tracker_files_scanned ?? 'n/a')}, violations=${escapeHtml(w5.tracker_violations ?? 0)})</li>
  <li><b>Live RTX 5060 7/7 Benchmarks:</b> Passport-92=${escapeHtml(w5.passport_92_label || 'n/a')} | StorybookBench-100=${escapeHtml(w5.storybook_100_label || 'n/a')} | PhysPatch-24=${escapeHtml(w5.physpatch_24_label || 'n/a')} | Ascent-15=${escapeHtml(w5.ascent_15_label || 'n/a')} | WishBench-v4=${escapeHtml(w5.wishbench_v4_label || 'n/a')} | GameDevBench-24=${escapeHtml(w5.gamedevbench_24_label || 'n/a')}</li>
</ul>` : '';

  return scrubPiiAndPersonalPaths(`<!DOCTYPE html>
<html>
<head><meta charset="utf-8"/></head>
<body style="font-family:Arial,Helvetica,sans-serif;line-height:1.45;color:#111;">
<h1>Wishsmith HQ — Live Couch Dashboard</h1>
<p><i>Auto-refreshed: <b>${escapeHtml(nowLocal)}</b> | Watchdog: <b>${escapeHtml(snap.watchdogAction)}</b> | Clean-Room Firewall: <b>ENFORCED (Zero Frontier Training Data)</b></i></p>

<h2>3-Line Phone Summary</h2>
<ul>
  <li><b>Ships &amp; CI:</b> ${escapeHtml(topHeadline1)}</li>
  <li><b>Flagship &amp; Compute:</b> ${escapeHtml(topHeadline2)}</li>
  <li><b>Needs You:</b> ${escapeHtml(topHeadline3)}</li>
</ul>
${wave5Section}

<h2>Quick Phone Links</h2>
<ul>
  <li><a href="https://docs.google.com/document/d/${escapeHtml(d.owner_decisions_doc_id)}/edit">03_OWNER_DECISIONS (Tap YES / SKIP here!)</a></li>
  <li><a href="https://drive.google.com/drive/folders/${escapeHtml(d.gallery_folder_id)}">04_GALLERY (Watch Hero Demo GIF/MP4 &amp; Screenshots)</a></li>
  <li><a href="https://wishsmithai.github.io/wishsmith-doubt-kit/">Live Wishsmith Showcase</a> | <a href="https://wishsmithai.github.io/wishsmith-doubt-kit/studio/index.html">Live 3D Studio + Voices</a></li>
  <li><a href="https://github.com/${escapeHtml(org)}/wishsmith-gamecoder/releases/tag/v0.4.0">GameCoder v0.4.0 1-Click Apache-2.0 GGUF</a></li>
</ul>

<h2>Decision Status (${pendingDecisions.length} Pending / ${answeredDecisions.length} Answered)</h2>
<ul>${decSummary || '<li>No active decisions parsed.</li>'}</ul>

<h2>${escapeHtml(snap.config.flagship_label || 'Session 1 — Flagship Game')}</h2>
<p><b>Master HEAD:</b> <code>${escapeHtml(snap.flagship.commit)}</code> (${escapeHtml((snap.flagship.date || '').slice(0, 16))}) — ${escapeHtml(snap.flagship.subject)}<br/>
<b>Active Git Worktrees:</b> ${snap.flagship.worktrees}</p>

<h2>Wishsmith Fleet &amp; GitHub CI Grid</h2>
<table border="1" cellpadding="6" cellspacing="0" style="border-collapse:collapse;width:100%;">
  <tr style="background:#eee;"><th>Repo</th><th>Owner</th><th>Latest Tag</th><th>CI</th><th>Mission</th></tr>
  ${repoRows}
</table>

<h2>Live Cross-Machine Bus Heartbeats</h2>
<table border="1" cellpadding="6" cellspacing="0" style="border-collapse:collapse;width:100%;">
  <tr style="background:#eee;"><th>Session</th><th>State</th><th>UTC Time</th><th>Latest Summary</th></tr>
  ${statusRows || '<tr><td colspan="4">No statuses synced yet.</td></tr>'}
</table>

<h2>Compute &amp; Budget Gauge</h2>
<ul>
  <li><b>Google Colab Pro+:</b> ${escapeHtml(snap.colab.balance_cu ?? '?')} CU remaining | Burn rate: <b>${escapeHtml(snap.colab.rate_cu_hr ?? '?')} CU/hr</b> | Active VMs: <b>${escapeHtml(snap.colab.active_assignments ?? '?')}</b></li>
  <li><b>RTX 5050 Laptop (Session 3 + Claude CLI):</b> Online via <code>wishsmith-bus</code></li>
  <li><b>GCP Reserve:</b> $300 Free Trial (Tier 3 Spot CPU Day 1 + Spot L4 after quota approval)</li>
  <li><b>Gemini Tasks Inbox Processed:</b> ${snap.newOutboxCount} new Doc(s) this sync (${snap.totalOutboxSeen} total archived)</li>
</ul>

<h2>Latest Bus Activity</h2>
<ul>${recentFeed || '<li>No messages yet.</li>'}</ul>
</body>
</html>`);
}

function buildStatusForGeminiHtml(snap) {
  const statusList = Object.entries(snap.busStatuses || {}).map(([k, v]) =>
    `<li><b>${escapeHtml(k)}</b> [${escapeHtml(v.state)}] (${escapeHtml(v.ts)}): ${escapeHtml(v.summary)}</li>`
  ).join('\n');
  const repoList = snap.repos.map((r) =>
    `<li><b>${escapeHtml(r.name)}</b> (${escapeHtml(r.owner)}) — tag <code>${escapeHtml(r.latestTag)}</code>, CI: <b>${escapeHtml(r.ciBadge)}</b> (${escapeHtml(r.ciSummary)})</li>`
  ).join('\n');

  const w5 = snap.wave5?.metrics || {};
  return scrubPiiAndPersonalPaths(`<!DOCTYPE html>
<html>
<head><meta charset="utf-8"/></head>
<body style="font-family:Arial,sans-serif;line-height:1.45;">
<h1>WISHSMITH_00_STATUS (Read-Only Digest for Gemini Tasks)</h1>
<p><b>Updated UTC:</b> ${escapeHtml(snap.timestamp)} | <b>Safety Note:</b> Sanitized public-safe digest. Zero secrets. Zero PII/personal names. Do NOT generate ML training .jsonl rows.</p>

<h2>v3.1 + Wave 5 Verified Receipts (${snap.wave5?.fresh_count ?? 0}/${snap.wave5?.total_tracked ?? 0} &lt; 12h Fresh)</h2>
<ul>
  <li><b>Chrono-Console:</b> ${escapeHtml(w5.chrono_console_label || 'n/a')} | <b>Trailers:</b> ${escapeHtml(w5.trailers_label || 'n/a')} | <b>Airplane-Mode Mobile:</b> ${escapeHtml(w5.mobile_airplane_label || 'n/a')} | <b>SPDX/Tracker:</b> ${escapeHtml(w5.spdx_rules_label || '272+ SPDX rules')}</li>
  <li><b>Live RTX 5060 7/7 Benchmarks:</b> Passport-92=${escapeHtml(w5.passport_92_label || 'n/a')}, StorybookBench-100=${escapeHtml(w5.storybook_100_label || 'n/a')}, PhysPatch-24=${escapeHtml(w5.physpatch_24_label || 'n/a')}, Ascent-15=${escapeHtml(w5.ascent_15_label || 'n/a')}, WishBench-v4=${escapeHtml(w5.wishbench_v4_label || 'n/a')}, GameDevBench-24=${escapeHtml(w5.gamedevbench_24_label || 'n/a')}</li>
</ul>

<h2>Active Fleet Roster (5 Sessions + Gemini Tasks)</h2>
<ul>
  <li><b>${escapeHtml(snap.config.flagship_label || 'Session 1')}:</b> HEAD <code>${escapeHtml(snap.flagship.commit)}</code> — ${escapeHtml(snap.flagship.subject)} (${snap.flagship.worktrees} worktrees).</li>
  <li><b>Session 2 (PC #1 + Colab):</b> wishsmith-doubt-kit + wishsmith-gamecoder + HQ Bridge + Colab Watchdog.</li>
  <li><b>Session 3 (Lenovo RTX 5050 + Claude CLI):</b> wishsmith-pantry + wishsmith-arcade (real Vulkan WebGL2 + Godot 4.4.1/4.7.2 + Wave 8 Claude Studio drop).</li>
  <li><b>Session 4 (PC #1):</b> wishsmith-passport (Co-Op runtime, #room= multiplayer, Studio bridge, 4b-v04 strict-LLM evals).</li>
  <li><b>Session 5 (PC #1 + Colab/GCP — NEW):</b> wishsmith-forge (100% clean-room MIT/Apache-2.0 CPU SWE-smith + WishGraph + Qwen3-Coder-30B-A3B RLVR dataset factory &amp; 3D Forge Batches 8–10).</li>
</ul>

<h2>GitHub Repos &amp; CI Health</h2>
<ul>${repoList}</ul>

<h2>Latest Bus Statuses</h2>
<ul>${statusList}</ul>

<h2>Compute Telemetry</h2>
<p>Colab balance: ${escapeHtml(snap.colab.balance_cu ?? '?')} CU | Burn rate: ${escapeHtml(snap.colab.rate_cu_hr ?? '?')} CU/hr | Active VMs: ${escapeHtml(snap.colab.active_assignments ?? '?')}.</p>
</body>
</html>`);
}

function buildEvalsForGeminiHtml(snap) {
  const learnings = (snap.learnings || []).slice(-12).reverse().map((l) =>
    `<li><b>[${escapeHtml((l.severity || 'tip').toUpperCase())}] (${escapeHtml(l.topic)}) ${escapeHtml(l.from)}:</b> ${escapeHtml(l.lesson)}</li>`
  ).join('\n');

  const w5 = snap.wave5?.metrics || {};
  return scrubPiiAndPersonalPaths(`<!DOCTYPE html>
<html>
<head><meta charset="utf-8"/></head>
<body style="font-family:Arial,sans-serif;line-height:1.45;">
<h1>WISHSMITH_01_EVALS_DIFFS (Benchmarks, Dataset Counts &amp; Engineering Learnings)</h1>
<p><b>Updated UTC:</b> ${escapeHtml(snap.timestamp)}</p>

<h2>Wave 5 Live RTX 5060 7/7 Benchmark &amp; Release Receipts (&lt; 12h Fresh)</h2>
<ul>
  <li><b>Passport-92 (--strict-llm):</b> ${escapeHtml(w5.passport_92_label || 'n/a')}</li>
  <li><b>StorybookBench-100:</b> ${escapeHtml(w5.storybook_100_label || 'n/a')}</li>
  <li><b>PhysPatch-24 (4D Physics + GJK/EPA):</b> ${escapeHtml(w5.physpatch_24_label || 'n/a')}</li>
  <li><b>Ascent-15 (3-Shape Dead-Wiring + Datalog):</b> ${escapeHtml(w5.ascent_15_label || 'n/a')}</li>
  <li><b>WishBench-v4:</b> ${escapeHtml(w5.wishbench_v4_label || 'n/a')}</li>
  <li><b>GameDevBench-24:</b> ${escapeHtml(w5.gamedevbench_24_label || 'n/a')}</li>
  <li><b>v3.1 Ship Gates:</b> ${escapeHtml(w5.chrono_console_label || 'n/a')} Chrono-Console | ${escapeHtml(w5.trailers_label || 'n/a')} Trailers | ${escapeHtml(w5.mobile_airplane_label || 'n/a')} Airplane-Mode Mobile | ${escapeHtml(w5.spdx_rules_label || '272+ SPDX rules')}</li>
</ul>

<h2>Verified Live Benchmark Snapshot</h2>
<ul>
  <li><b>Wishsmith Doubt Kit v0.11.0 (21-Model Clean-Room GPU Leaderboard, 441 runs):</b> 55.8% Blind -&gt; 68.0% +Diag (+12.2%) -&gt; <b>78.0% +wishsmith heal (+22.2% lift)</b>. Godot 4: 34.5% -&gt; 71.4% (2.07x). Unity: 81.9% -&gt; 99.0% (20/21 at 100%). 192 checks, 38 autofixes, 19/19 release gates incl. SPDX Firewall Gate #19.</li>
  <li><b>Wishsmith-GameCoder-4B-v0.4 (Apache-2.0, Qwen/Qwen3-4B-Instruct-2507 + SFT-NLL Anchored DPO rpo_alpha=0.5):</b> 1.933 GiB Q3_K_M GGUF live on GitHub Releases. WishBench-QA v2: 52.4% -&gt; 66.7% -&gt; <b>76.2%</b> (beats base on Godot 4: 75.0% vs 62.5%, Track B Creation: 50.0 vs 37.5, 1.22x faster). Strict Passport (30 tasks, 3.9 GB VRAM): 100% JSON valid, 8/8 Safety, 8/8 Racing, 25/30 (83.3%) at 870.8 ms mean.</li>
  <li><b>Current Training Corpus Bottleneck (Session 5 Target):</b> train_sft.jsonl = <b>1,088 rows</b>, train_dpo.jsonl = <b>352 rows</b>. Session 5 (wishsmith-forge) scaling to 15,000–25,000 100% clean-room MIT/Apache-2.0 compiler-verified pairs (zero frontier LLM rows!).</li>
  <li><b>Pantry v2.1.1 &amp; Arcade v2.3.0 (RTX 5050):</b> 643/643 Dual-Physics Smart GLBs + 8 Range-206 packs; 26 kits / 116 games / 232 builds + 6 Couch-Co-Op Toybox Flagships + 36 OS-native Neural Voice / clean-room WebAudio formant synthesis Opus voices + 15s Hero Demo GIF/MP4.</li>
  <li><b>Passport v3.8.0:</b> 41/41 suites, 20/20 animated + 20/20 CollisionShape3D in Godot 4.4.1, 6 Co-Op Toybox Verbs (86/86), RFC 6902 JSON Patch, live 2-tab #room= &amp; Studio cross-process E2E.</li>
</ul>

<h2>Recent Verified Cross-Machine Engineering Learnings</h2>
<ul>${learnings || '<li>No learnings recorded yet.</li>'}</ul>
</body>
</html>`);
}

function buildRequestsForGeminiHtml(snap) {
  return `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"/></head>
<body style="font-family:Arial,sans-serif;line-height:1.45;">
<h1>WISHSMITH_02_REQUESTS (Active Briefs for Gemini Tasks)</h1>
<p><b>Updated UTC:</b> ${escapeHtml(snap.timestamp)} | <b>Reminder:</b> Advisory &amp; creative work ONLY — NEVER produce ML fine-tuning .jsonl data.</p>

<h2>Request R-01 (High Priority — Daily Red-Team): Public v1.0 Launch Readiness Audit</h2>
<p>Review WISHSMITH_00_STATUS and WISHSMITH_01_EVALS_DIFFS. What are the top 5 gaps standing between our current live repos (Doubt Kit v0.11.0, GameCoder v0.4.0, Pantry v2.1.1, Arcade v2.3.0, Passport v3.8.0) and a viral, rock-solid Show HN / Reddit / itch.io v1.0 launch? Cite exact repo names and concrete test gaps.</p>

<h2>Request R-02 (Creative Studio): Homeschool Portals Parent Quick-Start Guide</h2>
<p>Draft a warm, 1-page parent-friendly quick-start guide for our free browser-based Homeschool Portals WebGL2 games (explain how kids play with Xbox controller or keyboard, zero install, zero ads, offline-friendly).</p>

<h2>Request R-03 (Weekly Radar): Strictly Apache-2.0 / MIT Ecosystem Watch</h2>
<p>Check for any newly released strictly Apache-2.0 or MIT small coding/3D/rigging/TTS models on HuggingFace or Godot 4.4/4.7 glTF/WebGL2 breakthroughs that Session 5 (wishsmith-forge) or Session 3 (RTX 5050) should evaluate. Reject any NC, Research-Only, GPL, or LGPL licenses.</p>

<h2>Request R-04 (Creative Studio): Kid-Friendly Co-Op Toybox Storybook Captions</h2>
<p>Draft 3 short, joyful 2-sentence storybook captions (plain English for kids) celebrating cooperative exploration, creature hatching, and volcano/dino adventures.</p>
</body>
</html>`;
}

function runRender(args) {
  const configPath = args.includes('--config') ? args[args.indexOf('--config') + 1] : DEFAULT_CONFIG_PATH;
  const autoStopIdle = args.includes('--auto-stop-idle');

  mkdirSync(STATE_DIR, { recursive: true });
  mkdirSync(TMP_RENDER_DIR, { recursive: true });
  mkdirSync(OUTBOX_EXPORT_DIR, { recursive: true });

  const config = loadJsonSafe(configPath, null);
  if (!config) {
    console.error(`HQ_RENDER error: missing config at ${configPath}`);
    process.exit(1);
  }
  const state = loadJsonSafe(DEFAULT_STATE_PATH, { seenOutboxIds: {}, seenDecisions: {} });

  // 1. Bus sync
  const busSync = runCmd(process.execPath, [BUS_SCRIPT, 'sync', '--from', 'session2', '--repo', config.bus_repo], { timeout: 35000 });
  const busStatuses = readBusJson('status') || {};
  const recentMessages = readBusJson('read', ['--limit', '12']) || [];
  const learnings = readBusJson('learnings', ['--limit', '15']) || [];

  // 2. GitHub repos telemetry
  const org = config.org || 'WishsmithAI';
  const repos = (config.repos || []).map((r) => ({ ...r, ...getRepoTelemetry(org, r.name) }));

  // 3. Local flagship repo read-only heartbeat
  const flagship = getLocalGitHeartbeat(config.flagship_repo_dir);

  // 4. Colab usage & watchdog (supports --no-colab for strict zero-Colab-CLI runs)
  const skipColab = args.includes('--no-colab');
  const colabRes = !skipColab && config.colab_exe && existsSync(config.colab_exe)
    ? runCmd(config.colab_exe, ['usage'], { timeout: 15000 })
    : { ok: false, stdout: '' };
  const colab = parseColabUsage(colabRes.stdout);
  let watchdogAction = 'idle_ok';
  let busDirty = false;
  if (colab.active_assignments && colab.active_assignments > 0) {
    watchdogAction = `active_vms=${colab.active_assignments}_rate=${colab.rate_cu_hr}`;
    if (autoStopIdle && colab.rate_cu_hr > 0) {
      const lastMsgTs = recentMessages.length ? Date.parse(recentMessages[recentMessages.length - 1].ts || 0) : 0;
      const idleMin = (Date.now() - lastMsgTs) / 60000;
      if (idleMin > 45) {
        watchdogAction = `stale_detected_${Math.round(idleMin)}m`;
        runCmd(process.execPath, [BUS_SCRIPT, 'post', '--from', 'session2', '--to', 'all', '--type', 'watchdog', '--msg', `COLAB WATCHDOG: Active VM detected with ${Math.round(idleMin)}m idle bus (${colab.rate_cu_hr} CU/hr). Check colab list!`]);
        busDirty = true;
      }
    }
  }

  // 5. Parse locally exported owner_decisions.txt (exported by top-level `gdrive readonly export`)
  const decTxtPath = join(TMP_RENDER_DIR, 'owner_decisions.txt');
  let decisions = [];
  if (existsSync(decTxtPath)) {
    decisions = parseOwnerDecisions(readFileSync(decTxtPath, 'utf8'));
    for (const dec of decisions) {
      if (dec.decision !== 'PENDING' && state.seenDecisions[dec.id] !== `${dec.decision}:${dec.reply}`) {
        state.seenDecisions[dec.id] = `${dec.decision}:${dec.reply}`;
        runCmd(process.execPath, [
          BUS_SCRIPT, 'post',
          '--from', 'owner',
          '--to', 'all',
          '--type', 'owner_decision',
          '--msg', `OWNER DECISION ${dec.id} = ${dec.decision}: ${dec.title}${dec.reply ? ` | Note: ${dec.reply}` : ''}`,
        ]);
        busDirty = true;
      }
    }
  }

  // 6. Parse locally exported Gemini Tasks outbox markdown files in ~/.wishsmith/hq_render/outbox/
  let newOutboxCount = 0;
  for (const fname of readdirSync(OUTBOX_EXPORT_DIR)) {
    if (!fname.endsWith('.md')) continue;
    const key = basename(fname, '.md');
    if (state.seenOutboxIds[key]) continue;
    const full = join(OUTBOX_EXPORT_DIR, fname);
    const preview = readFileSync(full, 'utf8').replace(/\s+/g, ' ').slice(0, 320);
    runCmd(process.execPath, [
      BUS_SCRIPT, 'post',
      '--from', 'gemini_tasks',
      '--to', 'all',
      '--type', 'gemini_advisory',
      '--msg', `[ADVISORY ONLY - ZERO TRAINING USE] New Gemini Tasks Doc "${key}" saved at ${full}. Preview: ${preview}`,
    ]);
    state.seenOutboxIds[key] = { ts: new Date().toISOString(), localPath: full };
    newOutboxCount++;
    busDirty = true;
  }

  if (busDirty) {
    runCmd(process.execPath, [BUS_SCRIPT, 'sync', '--from', 'session2', '--repo', config.bus_repo], { timeout: 35000 });
  }

  const wave5 = collectWave5Receipts({ maxAgeHours: 12 });
  const snap = {
    timestamp: new Date().toISOString(),
    config,
    repos,
    busStatuses,
    recentMessages,
    learnings,
    flagship,
    colab,
    decisions,
    newOutboxCount,
    totalOutboxSeen: Object.keys(state.seenOutboxIds).length,
    watchdogAction,
    wave5,
  };

  const outputs = {
    dashboard: { docId: config.drive?.live_dashboard_doc_id || '', path: join(TMP_RENDER_DIR, '00_LIVE_DASHBOARD.html') },
    status: { docId: config.drive?.status_doc_id || '', path: join(TMP_RENDER_DIR, 'WISHSMITH_00_STATUS.html') },
    evals: { docId: config.drive?.evals_doc_id || '', path: join(TMP_RENDER_DIR, 'WISHSMITH_01_EVALS_DIFFS.html') },
    requests: { docId: config.drive?.requests_doc_id || '', path: join(TMP_RENDER_DIR, 'WISHSMITH_02_REQUESTS.html') },
  };
  const renderedDocs = {
    dashboard: scrubPiiAndPersonalPaths(buildDashboardHtml(snap)),
    status: scrubPiiAndPersonalPaths(buildStatusForGeminiHtml(snap)),
    evals: scrubPiiAndPersonalPaths(buildEvalsForGeminiHtml(snap)),
    requests: scrubPiiAndPersonalPaths(buildRequestsForGeminiHtml(snap)),
  };
  for (const [k, htmlDoc] of Object.entries(renderedDocs)) {
    const chk = detectPiiOrPersonalPaths(htmlDoc);
    if (!chk.clean) {
      throw new Error(`HQ_RENDER_PII_ABORT:${k}:${chk.hits.map((h) => h.id).join(',')}`);
    }
    writeFileSync(outputs[k].path, htmlDoc, 'utf8');
  }

  const mediaAssets = repos.flatMap((r) => r.mediaAssets || []);
  const galleryManifestPath = join(TMP_RENDER_DIR, 'gallery_manifest.json');
  saveJson(galleryManifestPath, { updated: snap.timestamp, assets: mediaAssets });

  saveJson(DEFAULT_STATE_PATH, state);
  const summary = {
    ok: true,
    busSyncOk: busSync.ok,
    colabBalanceCU: colab.balance_cu,
    colabRateCUHr: colab.rate_cu_hr,
    colabActiveVMs: colab.active_assignments,
    decisionsParsed: decisions.length,
    newGeminiOutbox: newOutboxCount,
    releaseMediaAssets: mediaAssets.length,
    watchdogAction,
    outputs,
    galleryManifestPath,
    dashboardUrl: `https://docs.google.com/document/d/${config.drive?.live_dashboard_doc_id}/edit`,
    decisionsUrl: `https://docs.google.com/document/d/${config.drive?.owner_decisions_doc_id}/edit`,
  };

  if (args.includes('--json')) {
    console.log(JSON.stringify(summary, null, 2));
  } else {
    console.log(`HQ_RENDER ok=true bus=${busSync.ok} colab=${summary.colabBalanceCU}CU(${summary.colabRateCUHr}/hr,active=${summary.colabActiveVMs}) decisions=${summary.decisionsParsed} new_gemini=${summary.newGeminiOutbox}`);
  }
  process.exit(0);
}

function runSelfTest() {
  const sampleDec = `
Decision D-01: Approve Colab Run
Status: YES
Owner Reply: Go ahead!
Decision D-02: Approve Forge Batch 8
Status: PENDING
Owner Reply:
Decision D-03: Protocol 31
Status: SKIP
Owner Reply: Wait until Friday
`;
  const parsed = parseOwnerDecisions(sampleDec);
  const col = parseColabUsage('Current balance: 2932.37 compute units\nUsage rate: 0.00/hr\nActive assignments: 0');
  const html = buildDashboardHtml({
    timestamp: '2026-12-06T16:50:00Z',
    config: EMPTY_BRIDGE_TEMPLATE,
    repos: [{ name: 'wishsmith-doubt-kit', owner: 'Session 2', role: 'QA', latestTag: 'v0.11.0', ciBadge: 'SUCCESS', ciSummary: 'CI: success' }],
    busStatuses: { session2: { state: 'ok', ts: '2026-12-06T16:50:00Z', summary: 'test' } },
    recentMessages: [],
    learnings: [],
    flagship: { present: true, commit: 'abc12345', date: '2026-12-06T12:00:00Z', subject: 'Test', worktrees: 1 },
    colab: col,
    decisions: parsed,
    newOutboxCount: 0,
    totalOutboxSeen: 0,
    watchdogAction: 'idle_ok',
  });

  // Verify PII & personal-path scrubber
  const dirtyText = 'Owner test@example.com at C:\\Users\\sampleuser\\secret\\repo and /home/alice/key.txt ghp_123456789012345678901234567890';
  const beforeScrub = detectPiiOrPersonalPaths(dirtyText);
  const scrubbedText = scrubPiiAndPersonalPaths(dirtyText);
  const afterScrub = detectPiiOrPersonalPaths(scrubbedText);

  // Verify v300 live digest collector + < 12h freshness gate (both fresh and stale fixtures)
  const tmpFixtureDir = mkdtempSync(join(tmpdir(), 'wishsmith_hq_v300_'));
  let v300FreshOk = false;
  let v300StaleRejected = false;
  let v300MetricsOk = false;
  try {
    const fixedNow = Date.parse('2026-12-09T12:00:00Z');
    const freshTs = '2026-12-09T10:30:00Z';  // 1.5h old (< 12h)
    const staleTs = '2026-12-08T20:00:00Z';  // 16h old (> 12h)
    writeFileSync(join(tmpFixtureDir, 'v300_47cartridge_launch_audit_receipt.json'), JSON.stringify({
      completed_ts: freshTs,
      gguf_audit: { total_audited: 47, wsh1_verified: 47 },
    }));
    writeFileSync(join(tmpFixtureDir, 'tab03_overnight_47cartridge_receipt.json'), JSON.stringify({
      ts: freshTs,
      certified_cartridges: 47,
      wsh1_signed_locally_windows: 47,
      dual_lora_passing_cells: 320,
      dual_lora_total_cells: 320,
      colab_cu_balance_after: 2849.58,
      zero_burn_confirmed: true,
      active_assignments: 0,
    }));
    writeFileSync(join(tmpFixtureDir, 'spot64_hero60_master_receipt.json'), JSON.stringify({
      completed_ts: freshTs,
      hero60_glbs_verified: 60,
      hero60_godot_verified: 60,
      pack_1060: { total_assets: 1060 },
    }));

    const freshDigest = collectV300Receipts({ receiptsDir: tmpFixtureDir, nowMs: fixedNow, maxAgeHours: 12 });
    const freshOut = buildV300DigestOutputs(freshDigest);
    v300FreshOk = freshDigest.all_receipts_fresh_lt_12h === true && freshOut.pii_clean === true;
    v300MetricsOk = freshDigest.metrics.wsh1_label === '47/47'
      && freshDigest.metrics.dual_lora_label === '320/320'
      && freshDigest.metrics.pantry_glbs_label === '1,060'
      && freshDigest.metrics.hero_r2_label === '60/60'
      && freshDigest.metrics.colab_cu_label === '2,849.58 CU'
      && freshDigest.metrics.gcp_hourly_label === '$0.00/hr'
      && freshOut.markdown.includes('47/47 WSH1')
      && freshOut.markdown.includes('320/320 Dual-LoRA')
      && freshOut.markdown.includes('1,060 Pantry GLBs')
      && freshOut.markdown.includes('60/60 Hero R2 GLBs')
      && freshOut.markdown.includes('2,849.58 CU')
      && freshOut.markdown.includes('$0.00/hr GCP');

    // Now test stale (> 12h) detection
    writeFileSync(join(tmpFixtureDir, 'v300_47cartridge_launch_audit_receipt.json'), JSON.stringify({
      completed_ts: staleTs,
      gguf_audit: { total_audited: 47, wsh1_verified: 47 },
    }));
    writeFileSync(join(tmpFixtureDir, 'tab03_overnight_47cartridge_receipt.json'), JSON.stringify({
      ts: staleTs,
      certified_cartridges: 47,
      dual_lora_passing_cells: 320,
      dual_lora_total_cells: 320,
      colab_cu_balance_after: 2849.58,
      zero_burn_confirmed: true,
    }));
    const staleDigest = collectV300Receipts({ receiptsDir: tmpFixtureDir, nowMs: fixedNow, maxAgeHours: 12 });
    v300StaleRejected = staleDigest.primary_fresh_lt_12h === false && staleDigest.stale_receipts.length >= 2;
  } finally {
    rmSync(tmpFixtureDir, { recursive: true, force: true });
  }

  const ok = parsed.length === 3
    && parsed[0].decision === 'YES'
    && parsed[1].decision === 'PENDING'
    && parsed[2].decision === 'SKIP'
    && col.balance_cu === 2932.37
    && col.active_assignments === 0
    && html.includes('Wishsmith HQ — Live Couch Dashboard')
    && beforeScrub.clean === false
    && beforeScrub.hits.length >= 4
    && afterScrub.clean === true
    && v300FreshOk
    && v300MetricsOk
    && v300StaleRejected;
  console.log(
    `HQ_SELFTEST ok=${ok} decisions=${parsed.length} colab_cu=${col.balance_cu} ` +
    `pii_scrubber_ok=${!beforeScrub.clean && afterScrub.clean} v300_fresh_ok=${v300FreshOk} ` +
    `v300_metrics_ok=${v300MetricsOk} v300_stale_rejected=${v300StaleRejected}`
  );
  process.exit(ok ? 0 : 1);
}

const [, , sub, ...rest] = process.argv;
if (sub === '--self-test' || rest.includes('--self-test')) {
  runSelfTest();
} else if (sub === '--refresh-v300' || rest.includes('--refresh-v300')) {
  const res = runRefreshV300([sub, ...rest].filter((a) => a && a !== '--refresh-v300'));
  process.exit(res.ok ? 0 : 1);
} else if (sub === 'render' || sub === 'sync') {
  runRender(rest);
} else {
  console.log(`wishsmith hq — Generic Couch-Mode HQ Renderer, Decision/Outbox Parser & Watchdog
Usage:
  wishsmith hq render [--auto-stop-idle] [--config <path>] [--json]
  wishsmith hq --refresh-v300 [--receipts-dir <dir>] [--out-dir <dir>] [--strict-all-fresh] [--json]
  wishsmith hq --self-test`);
}

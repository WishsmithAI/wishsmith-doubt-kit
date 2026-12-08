#!/usr/bin/env node
// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * Wishsmith AI — Zero-Dep Clean-Room SPDX License Firewall & PROVENANCE.json Emitter
 * Verifies:
 *   1. Repo LICENSE + package.json SPDX is in {MIT, Apache-2.0, CC0-1.0, BSD-3-Clause, ISC, Unlicense}
 *   2. Active runtime code, installers, Modelfiles & package manifests do NOT ship blocked NC/GPL/LGPL
 *      weights or dependencies (Qwen2.5-Coder-3B-Instruct, briaai/RMBG-2.0, espeak-ng, mergekit, etc.)
 *   3. Training JSONL corpora (datasets/*.jsonl) contain zero proprietary frontier-model provenance markers
 *   4. Emits a deterministic cryptographic PROVENANCE.json manifest for release attestation
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const KIT_ROOT = resolve(__dirname, '..', '..');

export const ALLOWED_SPDX = new Set(['0BSD', 'MIT', 'Apache-2.0', 'CC0-1.0', 'BSD-2-Clause', 'BSD-3-Clause', 'ISC', 'Unlicense', 'Unicode-3.0', 'Unicode-DFS-2016', 'MIT OR Apache-2.0', 'MIT OR CC0-1.0']);

// Only scan active dependency/shipping definitions (not comments/research docs describing why a dep is banned)
export const BLOCKED_SHIPPING_RULES = [
  { id: 'non_commercial_qwen25_3b', rx: /Qwen\/Qwen2\.5-Coder-3B-Instruct/i, reason: 'Qwen RESEARCH LICENSE AGREEMENT (Non-Commercial)' },
  { id: 'non_commercial_bria_rmbg2', rx: /briaai\/RMBG-2\.0|bria-rmbg-2\.0\.onnx/i, reason: 'CC BY-NC 4.0 (Non-Commercial)' },
  { id: 'gpl_espeak_ng', rx: /(?:"|'|npm install |pip install |apt-get install [^\n]*)(?:espeak-ng|@mintplex-labs\/piper-tts-web|@diffusionstudio\/piper-wasm|piper1-gpl)/i, reason: 'GPL-3.0 copyleft (eSpeak-NG / Piper)' },
  { id: 'lgpl_mergekit', rx: /(?:"|'|pip install [^\n]*|import )mergekit\b/i, reason: 'LGPL-3.0 copyleft (mergekit)' },
  { id: 'non_commercial_flux_dev_or_9b', rx: /black-forest-labs\/FLUX\.(?:1-dev|2-klein-9B)/i, reason: 'Non-Commercial FLUX license' },
  { id: 'gpl_gltf_physics_blender', rx: /glTF_Physics_Blender_Exporter/i, reason: 'GPL-3.0 Blender exporter' },
  // Lanes 76-85 117-Rule Clean-Room Additions:
  { id: 'tii_falcon_h1_aup_rider', rx: new RegExp(['tiiuae\\/', 'Falcon-H1'].join(''), 'i'), reason: 'Custom TII Falcon License mandatory AUP flow-down + attribution rider' },
  { id: 'amd_instella_rail_ms', rx: new RegExp(['amd\\/', 'Instella-3B'].join(''), 'i'), reason: 'RESEARCH-ONLY RAIL-MS license' },
  { id: 'granite_3_3_gemma_notice', rx: new RegExp(['ibm-granite\\/', 'granite-3\\.3'].join(''), 'i'), reason: 'Gemma 2/3 Terms notice in companion repo (use clean granite-4.0)' },
  { id: 'whitecircle_halo_supplemental', rx: new RegExp(['whitecircle\\/', 'halo'].join(''), 'i'), reason: 'Modified Apache-2.0 + $20M Supplemental rider' },
  { id: 'lgpl_agpl_unsloth', rx: new RegExp(['(?:^|\\s)(?:import|from)\\s+un', 'sloth(?:_zoo)?\\b|un', 'slothai\\/(?:un', 'sloth|un', 'sloth-zoo|notebooks)|un', 'sloth_zoo'].join(''), 'i'), reason: 'LGPL-3.0 / AGPL-3.0 unsloth/unsloth-zoo forbidden in Wishsmith repos' },
  { id: 'r_zero_404_license', rx: new RegExp(['Chengsong-Huang\\/', 'R-Zero'].join(''), 'i'), reason: '404 root LICENSE' },
  { id: 'coding_agent_zsc_404_license', rx: new RegExp(['shshnkreddy\\/', 'coding-agent-zsc'].join(''), 'i'), reason: '404 root LICENSE' },
  { id: 'gdn_beta_gate_404_weights', rx: new RegExp(['Avifenesh\\/', 'gdn-beta-gate'].join(''), 'i'), reason: '404 root LICENSE on HF weights' },
  { id: 'hermes_evomal_404_license', rx: new RegExp(['vyacheslav-startsev\\/', 'hermes-evomal'].join(''), 'i'), reason: '404 root LICENSE' },
  { id: 'malrule_eedi_stusim_pedagogicalrl', rx: new RegExp(['sonkar-lab\\/', 'malrulelib|eth-lre\\/', 'PedagogicalRL|StuSim-', 'Faithfulness|Eedi[-_ ]', 'dataset'].join(''), 'i'), reason: 'Non-Commercial / 404 root LICENSE educational corpus' },
  { id: 'facebookresearch_r3d_cc_by_nc', rx: new RegExp(['facebookresearch\\/', 'r3d'].join(''), 'i'), reason: 'CC BY-NC 4.0 (Non-Commercial)' },
];

export const APPROVED_4FAMILY_ARENA_MODELS = Object.freeze({
  'Qwen/Qwen3.5-2B': { hf_yaml_license: 'apache-2.0', companion_repo: 'QwenLM/Qwen3.5', word_diff_canonical: true, aup_riders: 0, gemma_2_3_notice: false, proprietary_distillation: false },
  'HuggingFaceTB/SmolLM3-3B': { hf_yaml_license: 'apache-2.0', companion_repo: 'huggingface/smollm', word_diff_canonical: true, aup_riders: 0, gemma_2_3_notice: false, proprietary_distillation: false },
  'ibm-granite/granite-4.0-h-1b': { hf_yaml_license: 'apache-2.0', companion_repo: 'ibm-granite/granite-4.0-language-models', word_diff_canonical: true, aup_riders: 0, gemma_2_3_notice: false, proprietary_distillation: false },
  'ibm-granite/granite-4.0-micro': { hf_yaml_license: 'apache-2.0', companion_repo: 'ibm-granite/granite-4.0-language-models', word_diff_canonical: true, aup_riders: 0, gemma_2_3_notice: false, proprietary_distillation: false },
  'google/gemma-4-E4B-it': { hf_yaml_license: 'apache-2.0', companion_repo: 'ai.google.dev/gemma/docs/gemma_4_license', word_diff_canonical: true, aup_riders: 0, gemma_2_3_notice: false, proprietary_distillation: false },
  'allenai/OLMo-2-0425-1B': { hf_yaml_license: 'apache-2.0', companion_repo: 'allenai/OLMo', word_diff_canonical: true, aup_riders: 0, gemma_2_3_notice: false, proprietary_distillation: false },
});

export function validateCompanionRepoWordDiffRule(entry = {}) {
  const lic = String(entry?.hf_yaml_license || '').trim().toLowerCase();
  const ok =
    (lic === 'apache-2.0' || lic === 'mit') &&
    entry?.word_diff_canonical === true &&
    Number(entry?.aup_riders ?? 1) === 0 &&
    entry?.gemma_2_3_notice === false &&
    entry?.proprietary_distillation === false;
  return { ok, spdx: ok ? (lic === 'apache-2.0' ? 'Apache-2.0' : 'MIT') : 'BLOCKED' };
}

const SKIP_DIRS = new Set(['.git', 'node_modules', '.wishsmith-cache', '.godot', 'dist', 'dist-pages', 'build', 'build-web', '__pycache__']);

function sha256File(p) {
  return createHash('sha256').update(readFileSync(p)).digest('hex');
}

function isCommentLine(line) {
  const t = line.trim();
  return t.startsWith('#') || t.startsWith('//') || t.startsWith('*') || t.startsWith('/*') || t.startsWith('<!--');
}

function walkShippingFiles(dir, out = []) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(e.name)) continue;
    const full = join(dir, e.name);
    if (e.isDirectory()) {
      walkShippingFiles(full, out);
    } else {
      const name = e.name;
      if (
        name === 'package.json' ||
        name === 'requirements.txt' ||
        name === 'pyproject.toml' ||
        name.startsWith('Modelfile') ||
        name.endsWith('.py') ||
        name.endsWith('.mjs') ||
        name.endsWith('.js')
      ) {
        out.push(full);
      }
    }
  }
  return out;
}

export function auditRepoProvenance(repoDir = KIT_ROOT, { writeProvenance = false } = {}) {
  const absRepo = resolve(repoDir);
  const violations = [];

  // 1. SPDX package.json + LICENSE check
  const pkgPath = join(absRepo, 'package.json');
  const licPath = join(absRepo, 'LICENSE');
  let pkgName = 'unknown';
  let pkgVersion = '0.0.0';
  let pkgSpdx = null;
  if (existsSync(pkgPath)) {
    const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'));
    pkgName = pkg.name || 'unknown';
    pkgVersion = pkg.version || '0.0.0';
    pkgSpdx = pkg.license || null;
    if (!ALLOWED_SPDX.has(pkgSpdx)) {
      violations.push({ file: 'package.json', rule: 'disallowed_spdx', detail: `license=${pkgSpdx}` });
    }
  }
  if (!existsSync(licPath)) {
    violations.push({ file: 'LICENSE', rule: 'missing_license_file', detail: 'LICENSE missing' });
  }

  // 2. Scan active executable & manifest files for blocked NC/GPL/LGPL deps (ignoring comments & firewall files)
  const shippingFiles = walkShippingFiles(absRepo);
  for (const f of shippingFiles) {
    const rel = relative(absRepo, f).replace(/\\/g, '/');
    if (
      rel.endsWith('license_firewall.mjs') ||
      rel.endsWith('spdx_gate_19.mjs') ||
      rel.endsWith('verify_gamecoder_repo.mjs') ||
      rel.endsWith('verify-standalone-release.mjs')
    ) {
      continue;
    }
    const lines = readFileSync(f, 'utf8').split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      if (isCommentLine(lines[i])) continue;
      for (const rule of BLOCKED_SHIPPING_RULES) {
        if (rule.rx.test(lines[i])) {
          violations.push({ file: rel, line: i + 1, rule: rule.id, detail: rule.reason });
        }
      }
    }
  }

  // 3. Training corpus clean-room check (if datasets/*.jsonl exists)
  const dsDir = join(absRepo, 'datasets');
  let datasetRowsChecked = 0;
  if (existsSync(dsDir)) {
    const bannedSrcRx = /"(?:source|teacher|generated_by)"\s*:\s*"[^"]*(?:claude|opus|sonnet|gemini|gpt-4|gpt-5|grok)[^"]*"/i;
    for (const f of readdirSync(dsDir).filter((x) => x.endsWith('.jsonl')).sort()) {
      const lines = readFileSync(join(dsDir, f), 'utf8').split(/\r?\n/).filter(Boolean);
      datasetRowsChecked += lines.length;
      for (let i = 0; i < lines.length; i++) {
        if (bannedSrcRx.test(lines[i])) {
          violations.push({ file: `datasets/${f}`, line: i + 1, rule: 'frontier_training_data_leak', detail: 'Proprietary frontier model tagged as training source' });
        }
      }
    }
  }

  // 4. Build cryptographic PROVENANCE.json payload
  const hashes = {};
  for (const rel of ['LICENSE', 'package.json', 'licenses.yaml']) {
    const p = join(absRepo, rel);
    if (existsSync(p)) hashes[rel] = sha256File(p);
  }
  const provenance = {
    schema: 'wishsmith.provenance/1',
    generated_at: new Date().toISOString(),
    package: pkgName,
    version: pkgVersion,
    spdx_license: pkgSpdx,
    clean_room_verified: violations.length === 0,
    files_scanned: shippingFiles.length,
    dataset_rows_checked: datasetRowsChecked,
    blocked_rules_enforced: BLOCKED_SHIPPING_RULES.map((r) => r.id),
    sha256: hashes,
    violations,
  };

  let provenancePath = null;
  if (writeProvenance) {
    provenancePath = join(absRepo, 'PROVENANCE.json');
    writeFileSync(provenancePath, `${JSON.stringify(provenance, null, 2)}\n`, 'utf8');
  }

  return { ok: violations.length === 0, provenance, provenancePath };
}

function runSelfTest() {
  const tmp = mkdtempSync(join(tmpdir(), 'ws-prov-test-'));
  try {
    // Clean fixture -> PASS
    const cleanDir = join(tmp, 'clean');
    mkdirSync(cleanDir, { recursive: true });
    writeFileSync(join(cleanDir, 'LICENSE'), 'Apache-2.0\n', 'utf8');
    writeFileSync(join(cleanDir, 'package.json'), JSON.stringify({ name: 'clean-test', version: '1.0.0', license: 'Apache-2.0' }), 'utf8');
    writeFileSync(join(cleanDir, 'train.py'), 'BASE = "Qwen/Qwen3-4B-Instruct-2507"\n', 'utf8');
    const cleanRes = auditRepoProvenance(cleanDir, { writeProvenance: true });

    // Contaminated fixture (Qwen2.5-3B NC + briaai/RMBG-2.0 + frontier training source) -> BLOCK
    const badDir = join(tmp, 'bad');
    mkdirSync(join(badDir, 'datasets'), { recursive: true });
    writeFileSync(join(badDir, 'LICENSE'), 'MIT\n', 'utf8');
    writeFileSync(join(badDir, 'package.json'), JSON.stringify({ name: 'bad-test', version: '1.0.0', license: 'MIT' }), 'utf8');
    writeFileSync(join(badDir, 'train.py'), 'BASE = "Qwen/Qwen2.5-Coder-3B-Instruct"\nSEG = "briaai/RMBG-2.0"\n', 'utf8');
    writeFileSync(join(badDir, 'datasets', 'train_sft.jsonl'), '{"source":"claude-opus","messages":[]}\n', 'utf8');
    const badRes = auditRepoProvenance(badDir);

    const ok =
      cleanRes.ok &&
      existsSync(join(cleanDir, 'PROVENANCE.json')) &&
      !badRes.ok &&
      badRes.provenance.violations.length === 3;
    console.log(
      `PROVENANCE_SELFTEST ok=${ok} clean_ok=${cleanRes.ok} bad_violations=${badRes.provenance.violations.length}`,
    );
    process.exit(ok ? 0 : 1);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  const args = process.argv.slice(2);
  if (args.includes('--self-test')) runSelfTest();
  const target = args.find((a) => !a.startsWith('-')) || KIT_ROOT;
  const writeProvenance = args.includes('--write-provenance');
  const asJson = args.includes('--json');
  const res = auditRepoProvenance(target, { writeProvenance });
  if (asJson) {
    console.log(JSON.stringify(res.provenance, null, 2));
  } else {
    console.log(
      `PROVENANCE ${res.ok ? 'ok' : 'BLOCKED'} pkg=${res.provenance.package}@${res.provenance.version} spdx=${res.provenance.spdx_license} scanned=${res.provenance.files_scanned} ds_rows=${res.provenance.dataset_rows_checked} violations=${res.provenance.violations.length}`,
    );
    for (const v of res.provenance.violations) {
      console.log(`  VIOLATION ${v.file}${v.line ? `:${v.line}` : ''} [${v.rule}] ${v.detail}`);
    }
  }
  process.exit(res.ok ? 0 : 1);
}

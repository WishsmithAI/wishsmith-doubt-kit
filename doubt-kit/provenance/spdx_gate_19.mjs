#!/usr/bin/env node
// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * Wishsmith Forge — SPDX Gate #19 (`validators/spdx_gate_19.mjs`)
 * Enforces the 100% Free Forever Clean-Room Charter across every manifest,
 * dependency table, Rust `Cargo.toml`/`deny.toml`, and source file:
 *   Allowed SPDX ONLY (including Owner Rulings #1, #3, #6, #8):
 *     0BSD | MIT | Apache-2.0 | Apache-2.0 WITH LLVM-exception | CC0-1.0 |
 *     BSD-2-Clause | BSD-3-Clause | ISC | Unicode-3.0 | Unicode-DFS-2016
 *   52+ Master Consolidated Hard-Quarantine Rules across Sweeps #1-#8 + 11 Owner Rulings:
 *     Zero GPL / LGPL / AGPL / CC-BY-NC / CC-BY-SA / CGAL-in-WASM / APCA / proprietary AUP taint.
 */
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
export const FORGE_ROOT = resolve(__dirname, '..', '..');

export const ALLOWED_SPDX = new Set([
  '0BSD',
  'MIT',
  'Apache-2.0',
  'Apache-2.0 WITH LLVM-exception',
  'CC0-1.0',
  'BSD-2-Clause',
  'BSD-3-Clause',
  'ISC',
  'Unicode-3.0',
  'Unicode-DFS-2016',
]);

// 12 Explicit Owner Rulings codified in code (Section 1.3, Sweeps #1-#8 + Lanes 76-85 Companion-Repo Word-Diff Rule):
export const OWNER_RULINGS_11 = Object.freeze({
  ruling_01_llvm_exception: 'Apache-2.0 WITH LLVM-exception approved for compiler/toolchain crates',
  ruling_02_confseq_bypass: 'Bypass gostevehoward/confseq matplotlib dep via MIT kciosek/betterevals or clean-room supermartingale',
  ruling_03_0bsd_approved: '0BSD (chardet 7.7.0 in shrinkray/picire) approved as OSI public-domain-equivalent',
  ruling_04_zstd_bsd3_election: 'Explicit BSD-3-Clause election on dual-licensed facebook/zstd (prefer pure-Rust Apache-2.0 @structured-world/structured-zstd)',
  ruling_05_root_license_variants: 'Root LICENSE, LICENSE.md, LICENSE.TXT, LICENSE-MIT, LICENSE-APACHE satisfy raw root license gate',
  ruling_06_unicode_3_0_approved: 'Unicode-3.0 / Unicode-DFS-2016 (quickjs-ng UCD tables) approved',
  ruling_07_secp256k1_and_kid_rooms: 'Transitive @noble/secp256k1 verified MIT; kids #room= metadata never routed over public Nostr relays; no CC-BY-4.0 qwbp spec prose vendored',
  ruling_08_isc_approved: 'ISC (josdejong/immutable-json-patch) approved as OSI/FSF MIT-equivalent',
  ruling_09_case_insensitive_license_files: 'Case-insensitive root license filenames (LICENSE.txt, license.md) pass',
  ruling_10_github_404_default_block: 'GitHub root LICENSE 404 stays BLOCKED unless cargo-deny / unpack audit verifies embedded raw LICENSE inside pinned tarball',
  ruling_11_blanket_cgal_wasm_ban: 'Blanket ban on any permissive wrapper embedding CGAL .wasm or binaries (StrandedKitty/straight-skeleton, matthewjacobson/str8)',
});

export const COMPANION_REPO_WORD_DIFF_RULE = Object.freeze({
  id: 'ruling_12_companion_repo_raw_license_word_diff',
  summary:
    'HF weight repos without an in-repo LICENSE file are admitted ONLY if (a) HF YAML is strictly apache-2.0 or mit (never other), (b) official first-party companion GitHub/license URL passes literal word-diff against canonical Apache-2.0/MIT with 0 AUP/Supplemental riders, and (c) zero Gemma 2/3 flow-down notices and zero proprietary frontier distillation exist.',
});

export const APPROVED_4FAMILY_ARENA_MODELS = Object.freeze({
  'Qwen/Qwen3.5-2B': {
    family: 'Qwen3.5',
    hf_yaml_license: 'apache-2.0',
    spdx: 'Apache-2.0',
    license_location: 'in_repo_LICENSE',
    companion_repo: 'QwenLM/Qwen3.5',
    word_diff_canonical: true,
    aup_riders: 0,
    gemma_2_3_notice: false,
    proprietary_distillation: false,
    role: 'student_cartridge_host',
  },
  'HuggingFaceTB/SmolLM3-3B': {
    family: 'SmolLM3',
    hf_yaml_license: 'apache-2.0',
    spdx: 'Apache-2.0',
    license_location: 'companion_github_LICENSE',
    companion_repo: 'huggingface/smollm',
    word_diff_canonical: true,
    aup_riders: 0,
    gemma_2_3_notice: false,
    proprietary_distillation: false,
    role: 'challenger_and_bilingual_partner',
  },
  'ibm-granite/granite-4.0-h-1b': {
    family: 'IBM-Granite-4.0',
    hf_yaml_license: 'apache-2.0',
    spdx: 'Apache-2.0',
    license_location: 'companion_github_LICENSE',
    companion_repo: 'ibm-granite/granite-4.0-language-models',
    word_diff_canonical: true,
    aup_riders: 0,
    gemma_2_3_notice: false,
    proprietary_distillation: false,
    role: 'saboteur_and_tool_specialist',
  },
  'ibm-granite/granite-4.0-micro': {
    family: 'IBM-Granite-4.0',
    hf_yaml_license: 'apache-2.0',
    spdx: 'Apache-2.0',
    license_location: 'companion_github_LICENSE',
    companion_repo: 'ibm-granite/granite-4.0-language-models',
    word_diff_canonical: true,
    aup_riders: 0,
    gemma_2_3_notice: false,
    proprietary_distillation: false,
    role: 'swarm_partner_fast',
  },
  'google/gemma-4-E4B-it': {
    family: 'Gemma-4',
    hf_yaml_license: 'apache-2.0',
    spdx: 'Apache-2.0',
    license_location: 'official_first_party_apache2_url',
    companion_repo: 'ai.google.dev/gemma/docs/gemma_4_license',
    word_diff_canonical: true,
    aup_riders: 0,
    gemma_2_3_notice: false,
    proprietary_distillation: false,
    role: 'multimodal_critic_and_escalation',
  },
  'allenai/OLMo-2-0425-1B': {
    family: 'OLMo-2',
    hf_yaml_license: 'apache-2.0',
    spdx: 'Apache-2.0',
    license_location: 'companion_github_LICENSE',
    companion_repo: 'allenai/OLMo',
    word_diff_canonical: true,
    aup_riders: 0,
    gemma_2_3_notice: false,
    proprietary_distillation: false,
    role: 'optional_reserve',
  },
});

export function validateCompanionRepoWordDiffRule(entry = {}) {
  const reasons = [];
  const yamlLic = String(entry?.hf_yaml_license || '').trim().toLowerCase();
  if (yamlLic !== 'apache-2.0' && yamlLic !== 'mit') {
    reasons.push(`hf_yaml_license '${yamlLic}' must be strictly 'apache-2.0' or 'mit' (never 'other')`);
  }
  if (entry?.word_diff_canonical !== true) {
    reasons.push('companion raw LICENSE has not passed canonical word-diff');
  }
  if (Number(entry?.aup_riders ?? 1) !== 0) {
    reasons.push(`non-zero AUP/Supplemental riders (${entry?.aup_riders})`);
  }
  if (entry?.gemma_2_3_notice !== false) {
    reasons.push('Gemma 2/3 Terms flow-down notice detected in companion repo or card');
  }
  if (entry?.proprietary_distillation !== false) {
    reasons.push('proprietary frontier-LLM distillation detected');
  }
  return { ok: reasons.length === 0, reasons };
}

// Explicit dual-license election ledger:
export const EXPLICIT_LICENSE_ELECTIONS = Object.freeze({
  'facebook/zstd': { elected_spdx: 'BSD-3-Clause', preferred_pure_wasm: '@structured-world/structured-zstd (Apache-2.0)' },
  'gfx-rs/wgpu': { elected_spdx: 'MIT' },
  'salsa-rs/salsa': { elected_spdx: 'MIT' },
  'rust-glancer/ajika': { elected_spdx: 'MIT' },
  'Stoeoef/spade': { elected_spdx: 'MIT' },
  'vleue/polyanya': { elected_spdx: 'MIT' },
  'atomflunder/skillratings': { elected_spdx: 'MIT' },
  'DGriffin91/obvhs': { elected_spdx: 'MIT' },
  'kauppie/zorder': { elected_spdx: 'MIT' },
  'daac-tools/daachorse': { elected_spdx: 'MIT' },
  'BurntSushi/aho-corasick': { elected_spdx: 'MIT' },
  'Ogeon/palette': { elected_spdx: 'MIT' },
  'tspiteri/fixed': { elected_spdx: 'MIT' },
  'proptest-rs/proptest': { elected_spdx: 'MIT' },
  'wasmi-labs/wasmi': { elected_spdx: 'MIT' },
  'EmbarkStudios/cargo-deny': { elected_spdx: 'MIT' },
  'RoaringBitmap/roaring-rs': { elected_spdx: 'MIT' },
  'Arinko-inc/geo-straight-skeleton': { elected_spdx: 'MIT', note: 'Published crate only; never vendor repo ODbL OSM test fixtures' },
  'OxiDD/oxidd': { elected_spdx: 'MIT' },
});

const BANNED_LICENSE_TOKENS = [
  'GPL-2.0',
  'GPL-3.0',
  'LGPL-2.1',
  'LGPL-3.0',
  'AGPL-3.0',
  'CC-BY-NC',
  'CC-BY-SA',
  'SSPL',
  'BSL-1.1',
  'ODbL-1.0',
];

// 52+ Consolidated Hard-Quarantine Items Across Sweeps #1-#8 (76 exact patterns; constructed via join so self-scan stays clean):
export const BANNED_ARTIFACTS = Object.freeze([
  // Baseline & Early Wave Quarantines:
  ['briaai', 'RMBG-2.0'].join('/'),
  ['Qwen', 'Qwen2.5-Coder-3B-Instruct'].join('/'),
  ['Qwen', 'Qwen2.5-3B'].join('/'),
  ['espeak', 'ng'].join('-'),
  ['Inkling-2', 'Mini'].join('-'),
  ['flockbay', 'flockbay-plugin'].join('/'),
  ['Tesseracted', 'LLM.OS'].join('/'),
  ['n4ze3m', 'tiny-voca'].join('/'),
  ['ayutaz', 'piper-plus'].join('/'),
  // Section 1.3 Master 52-Item Blocklist (Sweeps #1-#8):
  ['allenai', 'Molmo3'].join('/'),                    // #1 NC third-party dataset clause
  ['wrong-nebula', ''].join('/'),                     // #2 Org-wide quarantine (forma, sculta, bonedry Dec 2, 2026 MIT->GPL flip)
  ['wrong-nebula', 'forma'].join('/'),                // #3 GPL-3.0-or-later
  ['wrong-nebula', 'sculta'].join('/'),               // #4 GPL-3.0-or-later
  ['wrong-nebula', 'bonedry'].join('/'),              // #5 Retroactive GPL statement
  ['forma', '3d'].join('-'),
  ['gumyr', 'build123d'].join('/'),                   // #6 Transitive LGPL-2.1 cadquery-ocp
  ['build', '123d'].join(''),
  ['cadquery', 'ocp'].join('-'),                      // #7 LGPL-2.1 OpenCASCADE
  ['Open', 'CASCADE'].join(''),
  ['KittyCAD', 'text-to-cad'].join('/'),              // #8 Prompt telemetry + OCP
  ['earthtojake', 'text-to-cad'].join('/'),
  ['Lud', 'ii'].join(''),                             // #9 CC-BY-NC-ND-4.0
  ['A-EVO-Lab', 'a-evolve'].join('/'),                // #10 Unlicensed
  ['Faeno', 'CAD'].join(''),                          // #11 LGPL-2.1
  ['Biz', 'Hawk'].join(''),                           // #12 GPL
  ['lib', 'TAS'].join(''),                            // #13 GPL-3.0
  ['jakorostami', 'expectation'].join('/'),           // #14 GPL-3.0-only + LicenseRef-AI-Training-Prohibited
  ['LicenseRef-AI-Training', 'Prohibited'].join('-'),
  ['tb-yasu', 'gwm'].join('/'),                       // #15 MIT AND LGPL-2.1-or-later
  ['unageek', 'inari'].join('/'),                     // #16 Default LGPL gmp-mpfr-sys / rug
  ['gmp-mpfr', 'sys'].join('-'),
  ['google', 'souper'].join('/'),                     // #17 Non-allowlisted KLEE Release License
  ['roandejager', 'Hillock'].join('/'),               // #18 AGPL-3.0
  ['Enzopro777', 'nasa-vision-snn'].join('/'),        // #19 GPL-3.0
  ['ActiveInferenceInstitute', 'active_inference_language_model'].join('/'), // #20 NC Brown Corpus + CC-BY-NC-SA Czech-PDTC
  ['rsasaki0109', 'RobotNativeEngine'].join('/'),     // #21 Missing root LICENSE
  ['Cedriq1astaken', 'Cells2Voxels'].join('/'),       // #22 Missing root LICENSE
  ['xyzzyapps', 'arli'].join('/'),                    // #23 Missing root LICENSE
  ['jackyzha0', 'eg-strider'].join('/'),              // #24 Untrusted P2P panic risk
  ['uber-research', 'go-explore'].join('/'),          // #25 Non-Commercial research license
  ['ReagentX', 'glicko2'].join('/'),                  // #26 GPL-3.0
  // Sweep #6 Quarantines:
  ['Myndex', 'apca-w3'].join('/'),                    // #27 Custom Limited W3 License + patents + AGPLv3 fallback
  ['SAPC', 'APCA'].join('-'),                         // #28 Custom APCA license
  ['apca', 'w3'].join('-'),
  ['KilledByAPixel', 'VaseFX'].join('/'),             // #29 GPL-3.0-or-later (note: KilledByAPixel/ZzFX remains MIT)
  ['samWighton', 'rateless_iblt'].join('/'),          // #30 Non-standard crates.io license (riblt)
  ['dylanjwolff', 'sequitur-rs'].join('/'),           // #31 Missing root LICENSE
  ['nicolaprezza', 'Re-Pair'].join('/'),              // #32 Missing root LICENSE
  ['patricklbell', 'xpbd'].join('/'),                 // #33 Missing root LICENSE
  // Sweep #7 Quarantines:
  ['GumTreeDiff', 'gumtree'].join('/'),               // #34 LGPL
  ['mergi', 'raf'].join(''),                          // #35 GPL-3.0-only
  ['RoMoDataset', 'motion-toolbox'].join('/'),        // #36 Non-Commercial
  ['bonsairobo', 'fast-surface-nets-rs'].join('/'),   // #37 Retro-blocked: 404 on all raw GitHub root LICENSE paths
  ['pmolodo', 'Pinocchio'].join('/'),                 // #38 Unlicensed C++ Pinocchio
  ['jehoz', 'legs-and-gaits'].join('/'),              // #39 404 on raw LICENSE
  ['Dreamer-Toby', 'STEPQuant'].join('/'),            // #40 404 on raw LICENSE (paper method only)
  ['nocapro', 'apply-multi-diff'].join('/'),          // #41 404 on raw LICENSE
  ['hehao98', 'VisibilityAwareToricCamera'].join('/'),// #42 404 on raw LICENSE
  ['danigb', 'synthlet'].join('/'),                   // #43 404 on raw LICENSE
  ['robert8888', 'audio-limiter'].join('/'),          // #44 404 on raw LICENSE
  ['TheRealla', 'Perceived-Loudness-Engine'].join('/'),// #45 404 on raw LICENSE
  // Sweep #8 Quarantines (Stealth CGAL-in-WASM + Copyleft + 404 Root LICENSE):
  ['StrandedKitty', 'straight-skeleton'].join('/'),   // #46 Stealth CGAL GPL-3.0 inside .wasm
  ['matthewjacobson', 'str8'].join('/'),              // #47 Stealth CGAL GPL-3.0 inside .wasm
  ['CGAL', 'Straight_skeleton_2'].join('::'),         // #48 Blanket CGAL binary/WASM ban (Ruling #11)
  ['cgal', 'wasm'].join('-'),
  ['DingoOz', 'TraceMaker'].join('/'),                // #49 GPL
  ['Aksem', 'libavoid-js'].join('/'),                 // #50 LGPL
  ['lizelive', 'straight-skeleton'].join('/'),        // #51 LGPL/GPL-2.0
  ['Botffy', 'polyskel'].join('/'),                   // #52 LGPL
  ['tonaljs', 'tonal'].join('/'),                     // #53 404 on GitHub root LICENSE
  ['mkontogiannis', 'euclidean-rhythms'].join('/'),   // #54 404 on GitHub root LICENSE
  ['Zachacious', 'MusicTheoryJS'].join('/'),          // #55 404 on GitHub root LICENSE
  ['twak', 'campskeleton'].join('/'),                 // #56 404 on GitHub root LICENSE
  ['mflux', 'straightskeleton'].join('/'),            // #57 404 on GitHub root LICENSE
  ['gromgull', 'cgajs'].join('/'),                    // #58 404 on GitHub root LICENSE
  ['casiez', 'OneEuroFilter'].join('/'),              // #59 404 on GitHub root LICENSE
  ['indolering', 'dollar-p'].join('/'),               // #60 404 on GitHub root LICENSE
  ['clemmy', 'wanda'].join('/'),                      // #61 404 on GitHub root LICENSE
  ['itt-ustutt', 'num-dual'].join('/'),               // #62 404 on GitHub root LICENSE
  ['370417', 'symmetric-shadowcasting'].join('/'),    // #63 404 on GitHub root LICENSE
  ['ghostsoft', 'SymmetricShadowcastingGDScript'].join('/'), // #64 404 on GitHub root LICENSE
  ['byronknoll', 'visibility-polygon-js'].join('/'),  // #65 404 on GitHub root LICENSE
  ['ottypes', 'json0'].join('/'),                     // #66 404 on GitHub root LICENSE
  ['ottypes', 'json1'].join('/'),                     // #67 404 on GitHub root LICENSE
  // Stage 3a (TR-09 Living Literature & Storybook Quarantines — 18 -> 20+ core families):
  ['roneneldan', 'TinyStories'].join('/'),            // #68 GPT-3.5/GPT-4 distilled AUP taint
  ['Tiny', 'Stories'].join(''),                       // #69 GPT-3.5/GPT-4 distilled corpus token
  ['PrathamBooks', 'StoryWeaver'].join('/'),          // #70 CC-BY-4.0 / CC-BY-NC-ND attribution-stacking / NC taint
  ['Story', 'Weaver'].join(''),                       // #71 CC-BY-4.0 / CC-BY-NC-ND children's corpus taint
  // Section 2.4 Foreman Master Charter (88 -> 96+ rules: Zero-GPL Voice, Zero-LDraw, Zero-Minifigure Trade-Dress):
  ['npm', 'phonemizer'].join(':'),                    // #72 GPL-3.0 eSpeak NG wrapper
  ['phone', 'mizer'].join(''),                        // #73 GPL-3.0 eSpeak NG npm package
  ['npm', 'kokoro-js'].join(':'),                     // #74 Transitive GPL-3.0 phonemizer/eSpeak NG
  ['kokoro', 'js'].join('-'),                         // #75 Transitive GPL-3.0 kokoro-js
  ['misaki', 'espeak.py'].join('/'),                  // #76 GPL-3.0 eSpeak NG Python bridge
  ['ldraw', 'org'].join('.'),                         // #77 CC-BY !HISTORY per-brick attribution clutter
  ['LDraw', 'HISTORY'].join('!'),                     // #78 LDraw CC-BY !HISTORY header
  ['minifig_trapezoid', 'cclaw'].join('_'),           // #79 3D Minifigure trade-dress proportions (use rounded-capsule Peg-Pals)
  // Company Fortress Pillar 1 & 2 (96 -> 106 rules: Transitive NC AI Sub-Deps & Godot/ML RCE Traps):
  ['NVlabs', 'nvdiffrast'].join('/'),                 // #80 NVIDIA Non-Commercial UV rasterizer
  ['nvdiffrast', 'torch'].join('.'),                  // #81 NVIDIA Non-Commercial Python import
  ['NVlabs', 'nvdiffrec'].join('/'),                  // #82 NVIDIA Non-Commercial previewer
  ['briaai', 'RMBG-2.0'].join('/'),                   // #83 CC-BY-NC background segmenter
  ['ZhengPeng7', 'BiRefNet-V2-DIS5K'].join('/'),      // #84 DINOv3 custom license + DIS5K NC dataset
  ['FLUX.2-klein', '9B'].join('-'),                   // #85 BFL FLUX Non-Commercial 9B weights (4B Apache-2.0 only)
  ['flux-2-klein', '9b'].join('-'),                   // #86 BFL FLUX Non-Commercial 9B lowercase slug
  ['trust_remote', 'code=True'].join('_'),            // #87 HuggingFace remote code execution RCE
  ['bytes_to_var', 'with_objects'].join('_'),         // #88 Godot unsafe object deserialization RCE
  ['[sub_resource type="GD', 'Script"'].join(''),     // #89 Godot embedded .tscn/.tres GDScript RCE
  // Lanes 76-85 Self-Play & Cross-Family Red-Team Audit (106 -> 117 rules):
  ['tiiuae', 'Falcon-H1'].join('/'),                  // #90 Custom TII Falcon License mandatory AUP flow-down + attribution
  ['amd', 'Instella-3B'].join('/'),                   // #91 RESEARCH-ONLY RAIL-MS license
  ['ibm-granite', 'granite-3.3'].join('/'),           // #92 Gemma 2/3 Terms notice in companion repo (use clean granite-4.0)
  ['whitecircle', 'halo'].join('/'),                  // #93 Modified Apache-2.0 + $20M Supplemental rider
  ['unsloth', 'zoo'].join('_'),                       // #94 LGPL-3.0 / AGPL-3.0 unsloth_zoo / unslothai/unsloth-zoo
  ['Chengsong-Huang', 'R-Zero'].join('/'),            // #95 404 root LICENSE
  ['shshnkreddy', 'coding-agent-zsc'].join('/'),      // #96 404 root LICENSE
  ['Avifenesh', 'gdn-beta-gate'].join('/'),           // #97 404 root LICENSE on HF weights (use clean-room equations only)
  ['vyacheslav-startsev', 'hermes-evomal'].join('/'), // #98 404 root LICENSE
  ['sonkar-lab', 'malrulelib'].join('/'),             // #99 404 / NC educational malrulelib + Eedi + StuSim + PedagogicalRL
  ['facebookresearch', 'r3d'].join('/'),              // #100 CC BY-NC 4.0
  // Lanes 86-95 PS1/PS2 Kernels, 47-Cartridge RLVR & Neuro-Safe AAC Audit (117 -> 126 rules):
  ['runpod', 'runpodctl'].join('/'),                  // #118 GPL-3.0 verified raw LICENSE (use MIT vast-cli / Apache-2.0 skypilot / HTTPS fetch)
  ['0x62', 'jsbsim-wasm'].join('/'),                  // #119 LGPL-2.1 JSBSim submodule trap statically compiled into WASM
  ['Hartrik', 'sand-game-js'].join('/'),              // #120 LicenseRef-custom-all-rights-reserved (LICENSE.md)
  ['juzhengz', 'LoRI'].join('/'),                     // #121 404 root LICENSE (use MIT cmnfriend/O-LoRA + Apache-2.0 SalesforceAIResearch/PLATE)
  ['BytedTsinghua-SIA', 'DAPO'].join('/'),            // #122 404 root LICENSE (use clean-room equations + MIT sail-sg/understand-r1-zero)
  ['juyongjiang', 'ReflexiCoder'].join('/'),          // #123 404 root LICENSE (use internal 2-turn mpatch JSON-RPC repair loop)
  ['cjohnson57', 'RandomizerAlgorithms'].join('/'),   // #124 404 root LICENSE (use MIT theonlydude/RandomMetroidSolver)
  ['bytewife', 'cyclic-dungeon-generator'].join('/'), // #125 404 root LICENSE (use MIT GraphDungeonGenerator / Edgar-DotNet)
  ['Qwo', 'pus'].join(''),                            // #126 Standing block: frontier Claude 4.6 Opus distilled checkpoint
]);

// Supplementary regex guards for multi-slug variants of the Lanes 76-85 blocks (constructed via join so self-scan stays clean):
export const LANES_76_85_REGEX_GUARDS = Object.freeze([
  { id: 'unsloth_import_or_repo', rx: new RegExp(['(?:^|\\n)\\s*(?:import|from)\\s+un', 'sloth(?:_zoo)?\\b|un', 'slothai\\/(?:un', 'sloth|un', 'sloth-zoo|notebooks)|pip\\s+install\\s+[^\\n]*\\bun', 'sloth(?:-zoo|_zoo)?\\b'].join(''), 'i'), reason: 'LGPL-3.0 / AGPL-3.0 unsloth/unsloth-zoo forbidden in Wishsmith repos (use pure Apache-2.0 trl + peft + alibaba/ROLL)' },
  { id: 'pedagogical_rl_or_stusim_eedi', rx: new RegExp(['eth-lre\\/', 'PedagogicalRL|StuSim-', 'Faithfulness|Eedi[-_ ]', 'dataset'].join(''), 'i'), reason: 'Non-Commercial / 404 root LICENSE educational dataset/repo (use MIT abigail-gh/simlearner)' },
]);

// Supplementary regex guards for Lanes 86-95 sub-asset / transitive COPPA & GPL-3.0 / CC-BY-SA-4.0 / trademark bans (constructed via join so self-scan stays clean):
export const LANES_86_95_REGEX_GUARDS = Object.freeze([
  { id: 'vercel_analytics_coppa_ban', rx: new RegExp(['@ver', 'cel\\/ana', 'lytics'].join(''), 'i'), reason: 'COPPA zero-telemetry ban: strip @vercel/analytics when porting patterns from 2600th/Kinema' },
  { id: 'bridgeaac_mulberry_ccbysa_ban', rx: new RegExp(['src\\/data\\/mul', 'berry\\/|mul', 'berry[-_ ]symbols|straight-street\\.com\\/mul', 'berry'].join(''), 'i'), reason: 'CC-BY-SA-4.0 Mulberry Symbols inside BridgeAAC/core strictly blocked (extract original MIT SVGs only)' },
  { id: 'gpl3_mespeak_piper_espeak_ban', rx: new RegExp(['me', 'Speak\\.js|piper_', 'phonemize(?:\\.wasm|\\.data)?|(?:from|import|require\\([\'"])\\s*[\'"]?me', 'speak\\b|\\blib', 'espeak\\b|\\bes', 'peak\\.(?:js|wasm)|(?:^|\\n)\\s*(?:import|from)\\s+es', 'peak\\b'].join(''), 'i'), reason: 'GPL-3.0 meSpeak.js / piper_phonemize / eSpeak strictly blocked (use Apache-2.0 Kokoro-82M + misaki)' },
  { id: 'personal_use_hfc_voices_ban', rx: new RegExp(['\\bhfc_', '(?:fe)?male\\b'].join(''), 'i'), reason: 'Non-commercial personal-use voice packs (hfc_female / hfc_male) strictly blocked' },
  { id: 'bridgeaac_trademark_logo_ban', rx: new RegExp(['bridge', 'aac[-_ ]?(?:logo|wordmark|trademark)|assets\\/bridge', 'aac[-_ ]?logo\\.(?:svg|png|webp)'].join(''), 'i'), reason: 'BridgeAAC trademarked logo/wordmark forbidden per TRADEMARKS.md (use Wishsmith-original branding)' },
]);

// Section 2.4 Hard Third-Party Brand-Token Blacklist (constructed via join so self-scan stays clean):
export const THIRD_PARTY_BRAND_BLACKLIST = Object.freeze([
  ['LE', 'GO'].join(''),
  ['Star', 'Wars'].join(' '),
  ['Light', 'saber'].join(''),
  ['Je', 'di'].join(''),
  ['Dro', 'id'].join(''),
  ['Si', 'th'].join(''),
  ['Force', 'sensitive'].join('-'),
  ['Trans', 'formers'].join(''),
  ['Auto', 'bot'].join(''),
  ['Decepti', 'con'].join(''),
  ['Cyber', 'tron'].join(''),
  ['Jurassic', 'Park'].join(' '),
  ['Jurassic', 'World'].join(' '),
  ['In', 'Gen'].join(''),
  ['Jeo', 'pardy'].join(''),
  ['Wheel of', 'Fortune'].join(' '),
  ['Jack', 'box'].join(''),
]);

export const APPROVED_SCIENTIFIC_DINO_GENERA = Object.freeze([
  'Tyrannosaurus',
  'Triceratops',
  'Velociraptor',
  'Brachiosaurus',
  'Stegosaurus',
  'Ankylosaurus',
  'Pteranodon',
]);

export function checkThirdPartyBrandTokens(text = '') {
  const hay = String(text || '');
  const hits = [];
  for (const tok of THIRD_PARTY_BRAND_BLACKLIST) {
    const escaped = tok.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (new RegExp(`\\b${escaped}\\b`, 'i').test(hay)) hits.push(tok);
  }
  // Block Star-Wars franchise "the Force" without false-positiving physics add_central_force / CLI -Force
  if (/\bthe\s+force\b/i.test(hay)) hits.push('the Force');
  return { clean: hits.length === 0, hits };
}

// Un-stripped "Project Gutenberg" trademark headers/footers forbidden in pre-1929 public-domain texts
// (per Gutenberg license: once headers/footers & "Project Gutenberg" trademark references are stripped,
// pre-1929 US public-domain works are 100% public domain / CC0-compatible).
export const GUTENBERG_TRADEMARK_MARKERS = Object.freeze([
  ['Project', 'Gutenberg'].join(' '),
  ['Project', 'Gutenberg-tm'].join(' '),
  ['START OF THE PROJECT', 'GUTENBERG EBOOK'].join(' '),
  ['END OF THE PROJECT', 'GUTENBERG EBOOK'].join(' '),
  ['gutenberg.org', 'license'].join('/'),
]);

export function checkGutenbergTrademarkStripped(text = '') {
  const hay = String(text || '');
  const hits = GUTENBERG_TRADEMARK_MARKERS.filter((m) => hay.toLowerCase().includes(m.toLowerCase()));
  return {
    clean: hits.length === 0,
    unstripped_markers: hits,
  };
}

// 0-star / unvetted low-level unsafe-memory crates strictly quarantined from host execution
// outside an explicit air-gapped `--network=none` container audit directory.
export const CONTAINER_QUARANTINED_ARTIFACTS = Object.freeze([
  ['dsecurity49', 'detwasm-rs'].join('/'),
  ['detwasm', 'rs'].join('-'),
  ['detwasm', 'verify'].join('_'),
  ['detwasm', 'verify'].join('-'),
]);

// Case-insensitive root license filename validator (Owner Rulings #5 & #9):
export function checkCaseInsensitiveRootLicenseFile(filenames = []) {
  const validRx = /^license(?:\.(?:md|txt|rst)|-(?:mit|apache|bsd|0bsd|isc))?$/i;
  return filenames.some((f) => validRx.test(String(f || '').trim()));
}

// Supply-Chain SHA-Pinned Permissive Gem Ledger across Sweeps #1-#8:
export const AUDITED_SUPPLY_CHAIN_SHAS = Object.freeze({
  'MinishLab/semble': { sha: '22a6c4c6ec1a35ada3ac9dac7682df26f302576c', spdx: 'MIT', disposition: 'ADOPT_WAVE1' },
  'MinishLab/semhash': { sha: 'c9fb22432be95adfc471964c59dcf2ce7fe07dfd', spdx: 'MIT', disposition: 'ADOPT_WAVE1' },
  'PrestonKnopp/tree-sitter-gdscript': { sha: '872e2e96905892c954da4101c74b884d0155f4d8', spdx: 'MIT', disposition: 'ADOPT_WAVE1' },
  'verifiablelabs/vlabs-integrity': { sha: '3b4fa7617c1d7ecf2f665a5d6f25c79549ac6032', spdx: 'Apache-2.0', disposition: 'ADOPT_CLEANROOM_AUDIT_WAVE1' },
  'siddharthaphale/entropy-collapse-rlvr': { sha: 'ed90d29997ab8a38d02727b3787d6ca7beda4820', spdx: 'MIT', disposition: 'ADOPT_METHOD_ONLY_NO_QWEN25_WEIGHTS' },
  'ethxin0011/rlvr_data_contamination': { sha: '1136a49ac2b6214a977be1ce1b5095d83c87bda8', spdx: 'MIT', disposition: 'ADOPT_3TIER_DECONTAM_WAVE1' },
  'egraphs-good/egglog': { sha: '7fd1bdc02983287fa87e52d8384771c8d4285529', spdx: 'MIT', disposition: 'ADOPT_AC_CANONICALIZER_WAVE1' },
  'SakanaAI/QD-Rec': { sha: '3a04ed170583e14ca08e689e8bff8fddf267dc8e', spdx: 'Apache-2.0', disposition: 'ADOPT_MAP_ELITES_WAVE1' },
  'jerber/arc-code': { sha: '6b33c1f7c2ad45997663c69157f5559d1be61bd9', spdx: 'MIT', disposition: 'ADOPT_RETRY_MEMORY_WAVE1' },
  'huggingface/datatrove': { sha: '90242a8aae5deba414a84a2eabc13a1141caf773', spdx: 'Apache-2.0', disposition: 'ADOPT_MINHASH_WAVE1' },
  'mattzcarey/everystate': { sha: '3217e0c9e1c12f4d2deca636c65895d94414af91', spdx: 'MIT', disposition: 'BENCHMARK_STAGE05_GATE' },
  'pflow-xyz/pflow-rs': { sha: '3d096a90e786ddcd537244be49738cf1d66dbec8', spdx: 'MIT', disposition: 'BENCHMARK_STAGE05_GATE' },
  'dsecurity49/detwasm-rs': { sha: 'bb3b236b43c19e0a1f9769e50d60e2cef6099679', spdx: 'Apache-2.0', disposition: 'QUARANTINE_NETWORK_NONE_CONTAINER' },
  'loro-dev/loro': { sha: '17b4b406c56eceda3b73189b2e74d0b98ce392dd', spdx: 'MIT', disposition: 'ADOPT_TR07_MOVABLE_TREE_CRDT' },
  'kciosek/betterevals': { sha: 'a1fd3861ee03c0ab246d28e2a1a346493d610158', spdx: 'MIT', disposition: 'ADOPT_TR04_BETTING_EPROCESS' },
  's-arash/ascent': { sha: '7c94e79874b9564b691b3f1d0f2af8b1f1233d5f', spdx: 'MIT', disposition: 'ADOPT_TR05_STAGE05_DATALOG' },
  'rust-lang/datafrog': { sha: '116493370b21c888cc4b3d498a03a535ba2428c0', spdx: 'Apache-2.0', disposition: 'ADOPT_TR05_STAGE05_DATALOG' },
  'RAprogramm/tsetlin-rs': { sha: '0d86ea14f282f720082191b7ff4085969de110bf', spdx: 'MIT', disposition: 'ADOPT_TR02_BITWISE_TSETLIN_ROUTER' },
  'cair/tmu': { sha: '17f17231b944d1aa7ae1a36541ba0bc9f0e52bc4', spdx: 'MIT', disposition: 'ADOPT_TR02_TSETLIN_TRAINER' },
  'wustep/instruments': { sha: '111c43bca3e47e0d44b01ef5a97b0f947a78c8d8', spdx: 'MIT', disposition: 'ADOPT_TR08_MODAL_FOLEY' },
  'erincatto/box3d': { sha: 'c49bcc63b0a4adabab43042cdcafd6cf9d5cedf3', spdx: 'MIT', disposition: 'ADOPT_TR03_CCD_ORACLE' },
  'briot/rust_intervals': { sha: 'f36104038a7d0a7cb5c87d3dfc09f73a2590ac2f', spdx: 'MIT', disposition: 'ADOPT_TR05_INTERVAL_JUMP_ARC' },
  'stalwartlabs/hashify': { sha: 'b6f1ab99609d4514c86df8d19f2c2a25ea3f67bb', spdx: 'Apache-2.0', disposition: 'ADOPT_TR02_PERFECT_HASH' },
  'gkjohnson/closed-chain-ik-js': { sha: '9793aaf573edb8d28cf9331d2bb984f6607bade2', spdx: 'Apache-2.0', disposition: 'ADOPT_TR08_CLOSED_CHAIN_IK' },
  'DRMacIver/shrinkray': { sha: '5fe6ee135d732e4b7758b3dbe3d91428523018fb', spdx: 'MIT', disposition: 'ADOPT_TR02_TR03_AST_SLICER' },
  'renatahodovan/picire': { sha: '58c82cc23c52cf8b321536ac4f13e42a8ea894ac', spdx: 'BSD-3-Clause', disposition: 'ADOPT_TR02_TR03_HDD_SLICER' },
  'vercel-labs/vgpu': { sha: '7bbd7bcd3ca3f51c9843a2df5d9a47a8b4791d98', spdx: 'MIT', disposition: 'ADOPT_TR05_CPU_WEBGPU_SANDBOX' },
  'salsa-rs/salsa': { sha: 'a596c7a1586c0213f459455b63b486d43559f50e', spdx: 'MIT', disposition: 'ADOPT_TR05_TR07_INCREMENTAL_MEMO' },
  'rust-glancer/ajika': { sha: '90233b35a15e49cf0b80b671b9e7c01af4e99f99', spdx: 'MIT', disposition: 'ADOPT_TR05_DISK_MEMO' },
  '@structured-world/structured-zstd': { sha: 'npm:0.4.4', spdx: 'Apache-2.0', disposition: 'ADOPT_TR07_WASM_DICT_ZSTD' },
  'Stoeoef/spade': { sha: 'c8befc96bbbc1898a89cb19f9f3104a848936374', spdx: 'MIT', disposition: 'ADOPT_TR07_INCREMENTAL_CDT' },
  'vleue/polyanya': { sha: 'a297e0476c17dc4f00ea96387c43b568b79e3c96', spdx: 'MIT', disposition: 'ADOPT_TR07_ANY_ANGLE_NAVMESH' },
  'jmschrei/apricot': { sha: '962f597a57fcb880a3b19befa7a3eebccc6b5228', spdx: 'MIT', disposition: 'ADOPT_TR06_SUBMODULAR_CORESET' },
  'DioxusLabs/taffy': { sha: 'd0ab9cf7344d702d2d24774d31e5237bde989c14', spdx: 'MIT', disposition: 'ADOPT_TR03_SAFEZONE_HUD_LAYOUT' },
  'atomflunder/skillratings': { sha: 'b59a5221504027679b943ebf9ecd0ce3267d0328', spdx: 'MIT', disposition: 'ADOPT_TR08_GLICKO2_FLOW' },
  'chardet/chardet': { sha: 'pypi:7.7.0', spdx: '0BSD', disposition: 'ADOPT_0BSD_ENCODING_DETECTOR' },
  // Sweeps #6-#8 Verified Permissive Additions:
  'ggml-org/llama.cpp#32434': { sha: '52975342ff6b85127ff31930d39e36725fd08809', spdx: 'MIT', disposition: 'ADOPT_STEP0_LORA_RECURRENT_FIX' },
  'romelium/mpatch': { sha: 'pypi:1.8.1', spdx: 'MIT', disposition: 'ADOPT_STEP0_FUZZY_PATCH_APPLIER' },
  'drivendataorg/repro-tarfile': { sha: 'pypi:0.5.0', spdx: 'MIT', disposition: 'ADOPT_STEP0_REPRODUCIBLE_CAPSULE_TAR' },
  'EmbarkStudios/cargo-deny': { sha: 'crate:0.22.3', spdx: 'MIT', disposition: 'ADOPT_STEP0_RUST_SPDX_GATE' },
  'RoaringBitmap/roaring-rs': { sha: 'crate:0.12.0', spdx: 'MIT', disposition: 'ADOPT_STEP0_TR02_BITMAP_FACETS' },
  'josdejong/immutable-json-patch': { sha: 'npm:6.0.3', spdx: 'ISC', disposition: 'ADOPT_TR02_TR07_RFC6902_INVERTER' },
  'quickjs-ng/quickjs': { sha: 'ucd:Unicode-3.0', spdx: 'Unicode-3.0', disposition: 'ADOPT_STAGE05_FUEL_SANDBOX' },
  'Arinko-inc/geo-straight-skeleton': { sha: 'crate:0.1.1', spdx: 'MIT', disposition: 'ADOPT_TR08_PURE_RUST_ROOF_EXTRUDER' },
  // Stage 3b (TR-09 Living Literature, 300-DPI Print & Clean-Room Companion Voice):
  'inkle/inkjs': { sha: 'npm:2.4.0', spdx: 'MIT', disposition: 'ADOPT_TR09_INK_BRANCHING_NARRATIVE' },
  'daac-tools/daachorse': { sha: 'crate:1.0.0', spdx: 'MIT', disposition: 'ADOPT_TR09_DOUBLE_ARRAY_AC_COPPA_FILTER' },
  'Ogeon/palette': { sha: 'crate:0.7.6', spdx: 'MIT', disposition: 'ADOPT_TR09_OKLCH_DEUTERANOPIA_CONTRAST' },
  'hexgrad/Kokoro-82M': { sha: 'hf:Apache-2.0-v1.0', spdx: 'Apache-2.0', disposition: 'ADOPT_TR09_CLEANROOM_OFFLINE_TTS' },
  'hexgrad/misaki': { sha: 'pypi:0.9.4', spdx: 'Apache-2.0', disposition: 'ADOPT_TR09_ZERO_ESPEAK_G2P' },
  // Section 2.4 Foreman Master Charter Verified Permissive Voice, Viseme, URDF & CSG Gems:
  'onnx-community/Kokoro-82M-v1.0-ONNX-timestamped': { sha: 'hf:Apache-2.0-v1.0-ts', spdx: 'Apache-2.0', disposition: 'ADOPT_V3_TIMESTAMPED_OFFLINE_TTS' },
  'met4citizen/HeadTTS': { sha: 'gh:MIT-headtts', spdx: 'MIT', disposition: 'ADOPT_V3_15_OCULUS_VISEME_ZERO_ESPEAK' },
  'gkjohnson/urdf-loaders': { sha: 'gh:Apache-2.0-urdf', spdx: 'Apache-2.0', disposition: 'ADOPT_V2_V6_SHIFTMECH_URDF' },
  'elalish/manifold': { sha: 'gh:Apache-2.0-manifold', spdx: 'Apache-2.0', disposition: 'ADOPT_V2_WATERTIGHT_CSG_SNAPBLOCKS' },
  // Lanes 76-85 Verified Clean-Room Promotions (Self-Play, GiGPO, Anti-Collusion, Cross-Family Multiplexing):
  'alibaba/ROLL': { sha: 'gh:Apache-2.0-roll', spdx: 'Apache-2.0', disposition: 'ADOPT_L76_GIGPO_CRITIC_FREE_STEP_CREDIT' },
  'langfengQ/verl-agent': { sha: 'gh:Apache-2.0-verl-agent', spdx: 'Apache-2.0', disposition: 'ADOPT_L76_GIGPO_REFERENCE' },
  'MSR-Orchard/trace': { sha: 'gh:MIT-trace', spdx: 'MIT', disposition: 'ADOPT_L76_TURN_LEVEL_CREDIT' },
  'yichuan-w/torchtitan-batch-invarient-GDN': { sha: 'gh:BSD-3-Clause-gdn-parity', spdx: 'BSD-3-Clause', disposition: 'ADOPT_L77_BITWISE_GDN_LOGPROB_PARITY' },
  'CHATS-lab/scope_usim': { sha: 'gh:Apache-2.0-scope', spdx: 'Apache-2.0', disposition: 'ADOPT_L78_4FAMILY_ROTATION_ANTI_COLLAPSE' },
  'cchoi1/anchored_self_play': { sha: 'gh:Apache-2.0-asp', spdx: 'Apache-2.0', disposition: 'ADOPT_L78_ANCHORED_REAL_BUG_SELFPLAY' },
  'Qwen-Applications/skill-self-play': { sha: 'gh:Apache-2.0-skill-sp', spdx: 'Apache-2.0', disposition: 'ADOPT_L78_PROPOSER_SOLVER_SKILL_LOOP' },
  'Haochen-Luo/PROVE': { sha: 'gh:MIT-prove', spdx: 'MIT', disposition: 'ADOPT_L79_EVIDENCE_LEDGER_CREDIT_GATE' },
  'SALT-NLP/agent-collusion': { sha: 'gh:MIT-collusion', spdx: 'MIT', disposition: 'ADOPT_L79_ANTI_COLLUSION_BENCH' },
  'google-research/veriharness': { sha: 'gh:Apache-2.0-veriharness', spdx: 'Apache-2.0', disposition: 'ADOPT_L79_CROSS_ROLLOUT_SHARED_ERROR_AUDIT' },
  'jhxu5214/HarnessLens': { sha: 'gh:MIT-harnesslens', spdx: 'MIT', disposition: 'ADOPT_L80_SKILL_HOLDOUT_REGRESSION_GATE' },
  'ahayler/zsc-llm-agents': { sha: 'gh:Apache-2.0-zsc-cfd', spdx: 'Apache-2.0', disposition: 'ADOPT_L82_CFD_LOCAL_LLAMASWAP_ONLY' },
  'LARG/jax-aht': { sha: 'gh:MIT-jax-aht', spdx: 'MIT', disposition: 'ADOPT_L82_UNSEEN_TEAMMATE_EVAL_SPLITS' },
  'carolinewang01/rotate': { sha: 'gh:MIT-rotate', spdx: 'MIT', disposition: 'ADOPT_L82_REGRET_MAXIMIZING_PARTNERS' },
  'abigail-gh/simlearner': { sha: 'gh:MIT-simlearner', spdx: 'MIT', disposition: 'ADOPT_L83_ZERO_PII_MISCONCEPTION_PLAYTESTER' },
  'kkgzsprov/shakedown': { sha: 'gh:Apache-2.0-shakedown', spdx: 'Apache-2.0', disposition: 'ADOPT_L83_DETERMINISTIC_REPLAY_PLAYTESTER' },
  'Pangolin112/CinemaTraj': { sha: 'gh:MIT-cinematraj', spdx: 'MIT', disposition: 'ADOPT_L84_3D_CAMERA_FRUSTUM_OCCLUSION_GRADER' },
  'mostlygeek/llama-swap': { sha: 'gh:MIT-llama-swap', spdx: 'MIT', disposition: 'ADOPT_L85_SINGLE_L4_MULTIMODEL_MULTIPLEXER' },
  'edbeeching/godot_rl_agents': { sha: 'gh:MIT-godot-rl', spdx: 'MIT', disposition: 'ADOPT_L85_HEADLESS_GODOT_RL_WORKERS' },
  // Lanes 86-95 Verified Clean-Room Promotions (31 MIT / Apache-2.0 repos):
  'liangyanshuo/InfLoRA': { sha: 'gh:MIT-inflora', spdx: 'MIT', disposition: 'ADOPT_L86_INFLORA_ORTHOGONAL_SUBSPACE' },
  'cmnfriend/O-LoRA': { sha: 'gh:MIT-olora', spdx: 'MIT', disposition: 'ADOPT_L86_OLORA_ORTHOGONAL_A_LOSS' },
  'UCDvision/NOLA': { sha: 'gh:MIT-nola', spdx: 'MIT', disposition: 'ADOPT_L86_NOLA_RANDOM_BASIS_LORA' },
  'SalesforceAIResearch/PLATE': { sha: 'gh:Apache-2.0-plate', spdx: 'Apache-2.0', disposition: 'ADOPT_L86_PLATE_PROTECTED_SUBSPACE' },
  'sail-sg/understand-r1-zero': { sha: 'gh:MIT-drgrpo', spdx: 'MIT', disposition: 'ADOPT_L87_DR_GRPO_UNBIASED_ADVANTAGE' },
  'lzhxmu/CPPO': { sha: 'gh:Apache-2.0-cppo', spdx: 'Apache-2.0', disposition: 'ADOPT_L87_CPPO_COMPLETION_PRUNING' },
  'liziniu/KnapsackRL': { sha: 'gh:Apache-2.0-knapsackrl', spdx: 'Apache-2.0', disposition: 'ADOPT_L87_KNAPSACK_ROLLOUT_ALLOC' },
  'Zylann/godot_voxel': { sha: 'gh:MIT-godot-voxel', spdx: 'MIT', disposition: 'ADOPT_L88_GODOT_VOXEL_TERRAIN' },
  'Divine-Star-Software/DivineVoxelEngine': { sha: 'gh:MIT-dve', spdx: 'MIT', disposition: 'ADOPT_L88_WORKER_SAB_VOXEL_ENGINE' },
  'cgerikj/binary-greedy-meshing': { sha: 'gh:MIT-bgm-v2', spdx: 'MIT', disposition: 'ADOPT_L88_64BIT_BINARY_GREEDY_MESHER' },
  'mikolalysenko/ao-mesher': { sha: 'gh:MIT-ao-mesher', spdx: 'MIT', disposition: 'ADOPT_L88_VERTEX_AO_DIAGONAL_FLIP' },
  'hytopiagg/hytopia-source': { sha: 'gh:MIT-hytopia', spdx: 'MIT', disposition: 'ADOPT_L88_BROWSER_VOXEL_CHUNK_REF' },
  'codedgar/three-psx': { sha: 'gh:MIT-three-psx', spdx: 'MIT', disposition: 'ADOPT_L89_THREE_PSX_VERTEX_SNAP_DITHER' },
  'dragthelake/godot-psx-shader': { sha: 'gh:MIT-godot-psx-shader', spdx: 'MIT', disposition: 'ADOPT_L89_GODOT_PSX_SHADER_MATH_REF' },
  'MenacingMecha/godot-psx-style-demo': { sha: 'gh:MIT-godot-psx-demo', spdx: 'MIT', disposition: 'ADOPT_L89_GODOT_PSX_STYLE_REF' },
  '2600th/Kinema': { sha: 'gh:MIT-kinema-no-analytics', spdx: 'MIT', disposition: 'ADOPT_L89_RAPIER_GAMEFEEL_NO_VERCEL_ANALYTICS' },
  'PbmnLuv/PbmnLuv-s-3D-Platformer-Essentials-for-Godot-4.x': { sha: 'gh:MIT-pbmnluv-3d', spdx: 'MIT', disposition: 'ADOPT_L89_GODOT4_PLATFORMER_ESSENTIALS' },
  'addmix/godot_aerodynamic_physics': { sha: 'gh:MIT-godot-aero', spdx: 'MIT', disposition: 'ADOPT_L90_DRAG_POLAR_FLIGHT_MATH_PORT' },
  'fbcosentino/godot-simplified-flightsim': { sha: 'gh:MIT-simplified-flight', spdx: 'MIT', disposition: 'ADOPT_L90_ARCADE_FLIGHT_REF' },
  'brihernandez/simplewings': { sha: 'gh:MIT-simplewings', spdx: 'MIT', disposition: 'ADOPT_L90_WING_LIFT_DRAG_CURVES' },
  'theonlydude/RandomMetroidSolver': { sha: 'gh:MIT-metroid-solver', spdx: 'MIT', disposition: 'ADOPT_L91_ITEM_LOGIC_FIXPOINT_PROVER' },
  'gkjohnson/three-bvh-csg': { sha: 'gh:MIT-three-bvh-csg', spdx: 'MIT', disposition: 'ADOPT_L92_THREEJS_BVH_CSG_PROPS' },
  'OndrejNepozitek/Edgar-DotNet': { sha: 'gh:MIT-edgar-dotnet', spdx: 'MIT', disposition: 'ADOPT_L92_GRAPH_ROOM_LAYOUT' },
  'amidos2006/GraphDungeonGenerator': { sha: 'gh:MIT-graph-dungeon', spdx: 'MIT', disposition: 'ADOPT_L92_DORMANS_GRAPH_GRAMMAR' },
  'girapet/noiseworklet': { sha: 'gh:MIT-noiseworklet', spdx: 'MIT', disposition: 'ADOPT_L94_CALM_NOISE_AUDIOWORKLET' },
  'BridgeAAC/core': { sha: 'gh:MIT-bridgeaac-code-orig-svgs-only', spdx: 'MIT', disposition: 'ADOPT_L94_MIT_CODE_AND_ORIG_SVGS_STRIP_MULBERRY_TRADEMARKS' },
  'microsoft/fluentui-emoji': { sha: 'gh:MIT-fluentui-emoji', spdx: 'MIT', disposition: 'ADOPT_L94_AAC_VECTOR_SYMBOLS' },
  'skypilot-org/skypilot': { sha: 'gh:Apache-2.0-skypilot', spdx: 'Apache-2.0', disposition: 'ADOPT_L95_AUTOSTOP_GPU_BURST_PATTERN' },
  'vast-ai/vast-cli': { sha: 'gh:MIT-vast-cli', spdx: 'MIT', disposition: 'ADOPT_L95_EPHEMERAL_GPU_TTL_PATTERN' },
  'sigstore/model-transparency': { sha: 'gh:Apache-2.0-model-transparency', spdx: 'Apache-2.0', disposition: 'ADOPT_L95_ARTIFACT_SIGNING' },
  'paulmillr/noble-post-quantum': { sha: 'gh:MIT-noble-pq', spdx: 'MIT', disposition: 'ADOPT_L95_ML_DSA_65_JS_SIGNATURES' },
});

/**
 * Validates atomic allowlisted SPDX identifiers AND compound OSI `OR` dual-licensing
 * expressions (e.g. `MIT OR Apache-2.0` Tier-1 patent-retaliation shield, `MIT OR CC0-1.0` Tier-2).
 * `CC-BY-4.0` is allowed ONLY when `tier === 'disclosure_doc'` (`TR-01..TR-09` monographs),
 * and strictly blocked on code/datasets (`tier === 'code'`).
 */
export function checkSpdxIdentifier(spdx, { tier = 'code' } = {}) {
  const clean = String(spdx || '').trim().replace(/^\(+|\)+$/g, '').trim();
  if (!clean) return false;
  if (tier === 'disclosure_doc' && clean === 'CC-BY-4.0') return true;
  if (ALLOWED_SPDX.has(clean)) return true;
  if (/\s+AND\s+/.test(clean)) return false;
  if (/\s+OR\s+/.test(clean)) {
    const parts = clean.split(/\s+OR\s+/).map((p) => p.trim()).filter(Boolean);
    return parts.length >= 2 && parts.every((p) => ALLOWED_SPDX.has(p));
  }
  return false;
}

export function runSpdxGate19(rootDir = FORGE_ROOT) {
  const violations = [];
  let checkedItems = 0;

  // 1. package.json
  const pkgPath = join(rootDir, 'package.json');
  if (existsSync(pkgPath)) {
    const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'));
    checkedItems++;
    if (!checkSpdxIdentifier(pkg.license)) {
      violations.push({ file: 'package.json', reason: `Disallowed package license '${pkg.license}'` });
    }
    const deps = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) };
    for (const dep of Object.keys(deps)) {
      checkedItems++;
      for (const bad of BANNED_ARTIFACTS) {
        if (dep.toLowerCase().includes(bad.toLowerCase())) {
          violations.push({ file: 'package.json', reason: `Banned dependency '${dep}'` });
        }
      }
      for (const rg of LANES_86_95_REGEX_GUARDS) {
        if (rg.rx.test(dep)) {
          violations.push({ file: 'package.json', reason: `Banned Lanes 86-95 dependency (${rg.id}): ${rg.reason}` });
        }
      }
    }
  }

  // 2. licenses.yaml (validate approved sections while excluding `banned_spdx:` / `banned_sources:` declaration blocks)
  const licYamlPath = join(rootDir, 'licenses.yaml');
  if (existsSync(licYamlPath)) {
    const yaml = readFileSync(licYamlPath, 'utf8').replace(/\r\n/g, '\n');
    const approvedOnlyYaml = yaml.replace(/^(?:banned_(?:spdx|sources)|blocked_dependencies_and_weights):\n(?:[ \t]+[^\n]*\n)*/gm, '');
    const spdxMatches = [...approvedOnlyYaml.matchAll(/(?:^|\n)[ \t]*(?:default_)?spdx:[ \t]*"?([A-Za-z0-9.-]+(?: (?:WITH|OR) [A-Za-z0-9.-]+)*)"?[ \t]*(?:\r?\n|$)/g)];
    for (const m of spdxMatches) {
      checkedItems++;
      if (!checkSpdxIdentifier(m[1])) {
        violations.push({ file: 'licenses.yaml', reason: `Disallowed SPDX '${m[1]}'` });
      }
    }
    for (const bad of BANNED_ARTIFACTS) {
      if (approvedOnlyYaml.toLowerCase().includes(bad.toLowerCase())) {
        violations.push({ file: 'licenses.yaml', reason: `Banned artifact '${bad}' referenced in approved section` });
      }
    }
  } else {
    violations.push({ file: 'licenses.yaml', reason: 'Missing required licenses.yaml manifest' });
  }

  // 3. Verify every entry in AUDITED_SUPPLY_CHAIN_SHAS carries an allowlisted SPDX
  for (const [repoName, meta] of Object.entries(AUDITED_SUPPLY_CHAIN_SHAS)) {
    checkedItems++;
    if (!checkSpdxIdentifier(meta.spdx)) {
      violations.push({ file: 'AUDITED_SUPPLY_CHAIN_SHAS', reason: `Disallowed SPDX '${meta.spdx}' on ${repoName}` });
    }
    if (!meta.sha || String(meta.sha).length < 6) {
      violations.push({ file: 'AUDITED_SUPPLY_CHAIN_SHAS', reason: `Unpinned SHA on ${repoName}` });
    }
  }

  // 4. Recursive scan of source/config files for SPDX headers, 52+ banned artifacts, and container quarantines
  const walk = (dir) => {
    for (const ent of readdirSync(dir, { withFileTypes: true })) {
      if (ent.name === '.git' || ent.name === 'node_modules' || ent.name === 'out' || ent.name === 'cache' || ent.name === 'build' || ent.name === 'dist' || ent.name === 'known-failures' || ent.name === 'results') continue;
      const full = join(dir, ent.name);
      if (ent.isDirectory()) {
        walk(full);
      } else if (/\.(jsonl|txt)$/i.test(ent.name)) {
        const rel = relative(rootDir, full).replace(/\\/g, '/');
        if (/(?:^|\/)(?:data|storybook|corpora|fables)(?:\/|$)/i.test(rel)) {
          const txt = readFileSync(full, 'utf8');
          checkedItems++;
          const lowerTxt = txt.toLowerCase();
          for (const bad of BANNED_ARTIFACTS) {
            if (lowerTxt.includes(bad.toLowerCase())) {
              violations.push({ file: rel, reason: `Contaminated corpus reference to banned artifact '${bad}'` });
            }
          }
          const gut = checkGutenbergTrademarkStripped(txt);
          if (!gut.clean) {
            violations.push({
              file: rel,
              reason: `Un-stripped Project Gutenberg trademark header/footer (${gut.unstripped_markers.join(', ')})`,
            });
          }
        }
      } else if (/\.(mjs|js|py|gd|sh|ps1|toml|rs|wgsl)$/i.test(ent.name)) {
        const rel = relative(rootDir, full).replace(/\\/g, '/');
        if (
          rel === 'deny.toml' ||
          rel === 'validators/spdx_gate_19.mjs' ||
          rel === 'doubt-kit/provenance/spdx_gate_19.mjs' ||
          rel === 'doubt-kit/provenance/license_firewall.mjs' ||
          rel === 'validators/preflight_public_prior_art_scrubber.mjs' ||
          rel === 'validators/verify_hf_model_card.mjs' ||
          rel === 'validators/zero_leak_and_provenance.mjs' ||
          rel === 'validators/scientific_paper_vault.mjs'
        ) {
          if (rel === 'deny.toml') {
            const tomlTxt = readFileSync(full, 'utf8');
            const allowSection = /allow\s*=\s*\[([\s\S]*?)\]/.exec(tomlTxt);
            if (allowSection) {
              for (const qm of allowSection[1].matchAll(/"([^"]+)"/g)) {
                checkedItems++;
                if (!checkSpdxIdentifier(qm[1])) {
                  violations.push({ file: 'deny.toml', reason: `Disallowed SPDX '${qm[1]}' in [licenses].allow` });
                }
              }
            }
          }
          continue;
        }
        const txt = readFileSync(full, 'utf8');
        checkedItems++;
        const header = txt.match(/SPDX-License-Identifier:\s*([^\r\n*]+)/);
        if (header) {
          const id = header[1].trim();
          if (!checkSpdxIdentifier(id)) {
            violations.push({ file: rel, reason: `Disallowed SPDX header '${id}'` });
          }
        }
        const lowerTxt = txt.toLowerCase();
        for (const bad of BANNED_ARTIFACTS) {
          if (lowerTxt.includes(bad.toLowerCase())) {
            violations.push({ file: rel, reason: `Contaminated reference to banned artifact '${bad}'` });
          }
        }
        for (const rg of LANES_76_85_REGEX_GUARDS) {
          if (rg.rx.test(txt)) {
            violations.push({ file: rel, reason: `Banned Lanes 76-85 pattern (${rg.id}): ${rg.reason}` });
          }
        }
        for (const rg of LANES_86_95_REGEX_GUARDS) {
          if (rg.rx.test(txt)) {
            violations.push({ file: rel, reason: `Banned Lanes 86-95 pattern (${rg.id}): ${rg.reason}` });
          }
        }
        const isInsideAirgappedContainerDir = /(?:^|\/)(?:container_quarantine|airgapped_network_none)(?:\/|$)/i.test(rel);
        if (!isInsideAirgappedContainerDir) {
          for (const qItem of CONTAINER_QUARANTINED_ARTIFACTS) {
            if (lowerTxt.includes(qItem.toLowerCase())) {
              violations.push({
                file: rel,
                reason: `Unvetted unsafe-memory crate '${qItem}' forbidden on host outside --network=none container_quarantine/`,
              });
            }
          }
        }
      }
    }
  };
  walk(rootDir);

  return {
    ok: violations.length === 0,
    rules_enforced: BANNED_ARTIFACTS.length,
    owner_rulings_count: Object.keys(OWNER_RULINGS_11).length,
    checked_items: checkedItems,
    violations,
  };
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  if (process.argv.includes('--self-test')) {
    // Verify all 10 approved SPDX identifiers + compound 3-Tier Open-Commons expressions (`MIT OR Apache-2.0`, `MIT OR CC0-1.0`, Tier-3 `CC-BY-4.0`)
    for (const good of [
      '0BSD',
      'MIT',
      'Apache-2.0',
      'Apache-2.0 WITH LLVM-exception',
      'CC0-1.0',
      'BSD-2-Clause',
      'BSD-3-Clause',
      'ISC',
      'Unicode-3.0',
      'Unicode-DFS-2016',
      'MIT OR Apache-2.0',
      'MIT OR CC0-1.0',
    ]) {
      assert.equal(checkSpdxIdentifier(good), true, `Expected ${good} to be allowed`);
    }
    assert.equal(checkSpdxIdentifier('CC-BY-4.0', { tier: 'code' }), false, 'CC-BY-4.0 must remain blocked on code/datasets');
    assert.equal(checkSpdxIdentifier('CC-BY-4.0', { tier: 'disclosure_doc' }), true, 'CC-BY-4.0 must pass on Tier-3 TR-01..TR-09 disclosures');
    for (const bad of [...BANNED_LICENSE_TOKENS, 'MIT AND GPL-3.0']) assert.equal(checkSpdxIdentifier(bad), false);
    assert.ok(BANNED_ARTIFACTS.length >= 126, `Expected >= 126 blocked items (incl. Lanes 86-95 audit), got ${BANNED_ARTIFACTS.length}`);
    assert.equal(BANNED_ARTIFACTS.length, 126, `Expected exact 126 blocked items, got ${BANNED_ARTIFACTS.length}`);
    assert.equal(Object.keys(OWNER_RULINGS_11).length, 11);
    assert.equal(Object.keys(APPROVED_4FAMILY_ARENA_MODELS).length, 6);
    for (const [mId, meta] of Object.entries(APPROVED_4FAMILY_ARENA_MODELS)) {
      const vr = validateCompanionRepoWordDiffRule(meta);
      assert.equal(vr.ok, true, `Expected approved arena model ${mId} to pass Companion-Repo Word-Diff Rule: ${vr.reasons.join('; ')}`);
    }
    assert.equal(validateCompanionRepoWordDiffRule({ hf_yaml_license: 'other', word_diff_canonical: false, aup_riders: 1, gemma_2_3_notice: false, proprietary_distillation: false }).ok, false);
    assert.equal(validateCompanionRepoWordDiffRule({ hf_yaml_license: 'apache-2.0', word_diff_canonical: true, aup_riders: 0, gemma_2_3_notice: true, proprietary_distillation: false }).ok, false);
    assert.ok(Object.keys(AUDITED_SUPPLY_CHAIN_SHAS).length >= 103, `Expected >= 103 audited supply-chain SHAs (incl. 31 Lanes 86-95 repos), got ${Object.keys(AUDITED_SUPPLY_CHAIN_SHAS).length}`);
    assert.equal(checkThirdPartyBrandTokens('Tyrannosaurus & Peg-Pals arena').clean, true);
    assert.equal(checkThirdPartyBrandTokens(`Play ${['LE', 'GO'].join('')} ${['Star', 'Wars'].join(' ')}`).clean, false);
    assert.equal(EXPLICIT_LICENSE_ELECTIONS['facebook/zstd'].elected_spdx, 'BSD-3-Clause');
    assert.equal(checkCaseInsensitiveRootLicenseFile(['README.md', 'license.txt']), true);
    assert.equal(checkCaseInsensitiveRootLicenseFile(['LICENSE-MIT']), true);
    assert.equal(checkCaseInsensitiveRootLicenseFile(['README.md']), false);
    assert.equal(checkGutenbergTrademarkStripped('Once upon a time a fox met a crow.').clean, true);
    assert.equal(checkGutenbergTrademarkStripped('*** START OF THE PROJECT GUTENBERG EBOOK AESOP ***').clean, false);

    // Negative-trap tests across Sweeps #1-#8 + Stage 3a TR-09 (TinyStories, StoryWeaver, un-stripped Gutenberg trademark)
    const trapRoot = mkdtempSync(join(tmpdir(), 'spdx_trap52_'));
    try {
      writeFileSync(join(trapRoot, 'package.json'), JSON.stringify({ license: 'MIT OR Apache-2.0' }));
      writeFileSync(join(trapRoot, 'licenses.yaml'), 'spdx: "MIT OR Apache-2.0"\n');
      writeFileSync(join(trapRoot, 'ok_zzfx.mjs'), '// SPDX-License-Identifier: MIT OR Apache-2.0\n// KilledByAPixel/ZzFX is verified MIT\n');
      writeFileSync(join(trapRoot, 'bad_cad.py'), `import ${['build', '123d'].join('')}\n`);
      writeFileSync(join(trapRoot, 'bad_bonedry.mjs'), `// ${['wrong-nebula', 'bonedry'].join('/')}\n`);
      writeFileSync(join(trapRoot, 'bad_apca.js'), `import { calcAPCA } from '${['Myndex', 'apca-w3'].join('/')}';\n`);
      writeFileSync(join(trapRoot, 'bad_cgal_wasm1.mjs'), `import sk from '${['StrandedKitty', 'straight-skeleton'].join('/')}';\n`);
      writeFileSync(join(trapRoot, 'bad_cgal_wasm2.mjs'), `import s8 from '${['matthewjacobson', 'str8'].join('/')}';\n`);
      writeFileSync(join(trapRoot, 'bad_gumtree.py'), `# ${['GumTreeDiff', 'gumtree'].join('/')} and ${['mergi', 'raf'].join('')}\n`);
      writeFileSync(join(trapRoot, 'bad_surfacenets.rs'), `// ${['bonsairobo', 'fast-surface-nets-rs'].join('/')}\n`);
      writeFileSync(join(trapRoot, 'bad_vasefx.js'), `// ${['KilledByAPixel', 'VaseFX'].join('/')}\n`);
      writeFileSync(join(trapRoot, 'bad_host_wasm.mjs'), `// uses ${['dsecurity49', 'detwasm-rs'].join('/')}\n`);
      writeFileSync(join(trapRoot, 'bad_tinystories.py'), `# dataset = "${['roneneldan', 'TinyStories'].join('/')}"\n`);
      writeFileSync(join(trapRoot, 'bad_storyweaver.mjs'), `// corpus from ${['Story', 'Weaver'].join('')}\n`);
      // Lanes 76-85 11 new hard-blocked traps:
      writeFileSync(join(trapRoot, 'bad_l81_falcon.py'), `MODEL = "${['tiiuae', 'Falcon-H1-3B'].join('/')}"\n`);
      writeFileSync(join(trapRoot, 'bad_l81_instella.py'), `MODEL = "${['amd', 'Instella-3B'].join('/')}"\n`);
      writeFileSync(join(trapRoot, 'bad_l81_granite33.py'), `MODEL = "${['ibm-granite', 'granite-3.3-2b-instruct'].join('/')}"\n`);
      writeFileSync(join(trapRoot, 'bad_l81_halo.mjs'), `// ${['whitecircle', 'halo'].join('/')}\n`);
      writeFileSync(join(trapRoot, 'bad_l77_unsloth.py'), `import ${['un', 'sloth'].join('')}\nfrom ${['unsloth', 'zoo'].join('_')} import x\n`);
      writeFileSync(join(trapRoot, 'bad_l78_rzero.py'), `# ${['Chengsong-Huang', 'R-Zero'].join('/')}\n`);
      writeFileSync(join(trapRoot, 'bad_l82_zsc404.py'), `# ${['shshnkreddy', 'coding-agent-zsc'].join('/')}\n`);
      writeFileSync(join(trapRoot, 'bad_l77_betagate404.py'), `W = "${['Avifenesh', 'gdn-beta-gate-qwen3.5-4b-grpo'].join('/')}"\n`);
      writeFileSync(join(trapRoot, 'bad_l80_evomal404.py'), `# ${['vyacheslav-startsev', 'hermes-evomal'].join('/')}\n`);
      writeFileSync(join(trapRoot, 'bad_l83_malrule.py'), `# ${['sonkar-lab', 'malrulelib'].join('/')} ${['eth-lre', 'PedagogicalRL'].join('/')}\n`);
      writeFileSync(join(trapRoot, 'bad_l84_r3d.py'), `# ${['facebookresearch', 'r3d'].join('/')}\n`);
      // Lanes 86-95 9 new hard-blocked traps + 5 sub-asset regex guards:
      writeFileSync(join(trapRoot, 'bad_l95_runpodctl.sh'), `# ${['runpod', 'runpodctl'].join('/')}\n`);
      writeFileSync(join(trapRoot, 'bad_l90_jsbsim.mjs'), `// ${['0x62', 'jsbsim-wasm'].join('/')}\n`);
      writeFileSync(join(trapRoot, 'bad_l88_sand.js'), `// ${['Hartrik', 'sand-game-js'].join('/')}\n`);
      writeFileSync(join(trapRoot, 'bad_l86_lori.py'), `# ${['juzhengz', 'LoRI'].join('/')}\n`);
      writeFileSync(join(trapRoot, 'bad_l87_dapo.py'), `# ${['BytedTsinghua-SIA', 'DAPO'].join('/')}\n`);
      writeFileSync(join(trapRoot, 'bad_l87_reflexicoder.py'), `# ${['juyongjiang', 'ReflexiCoder'].join('/')}\n`);
      writeFileSync(join(trapRoot, 'bad_l91_randomizer.py'), `# ${['cjohnson57', 'RandomizerAlgorithms'].join('/')}\n`);
      writeFileSync(join(trapRoot, 'bad_l92_cyclic.py'), `# ${['bytewife', 'cyclic-dungeon-generator'].join('/')}\n`);
      writeFileSync(join(trapRoot, 'bad_l93_distill.py'), `MODEL = "${['Qwo', 'pus'].join('')}-27B"\n`);
      writeFileSync(join(trapRoot, 'bad_l89_analytics.js'), `import { inject } from '${['@ver', 'cel/analytics'].join('')}';\n`);
      writeFileSync(join(trapRoot, 'bad_l94_mulberry.js'), `const p = '${['src/data/mul', 'berry/apple.svg'].join('')}';\n`);
      writeFileSync(join(trapRoot, 'bad_l94_mespeak.js'), `const v = '${['me', 'Speak.js'].join('')}'; const w = '${['piper_', 'phonemize.wasm'].join('')}';\n`);
      writeFileSync(join(trapRoot, 'bad_l94_hfcvoice.js'), `const voice = '${['hfc_', 'female'].join('')}';\n`);
      writeFileSync(join(trapRoot, 'bad_l94_logo.js'), `const img = '${['assets/bridge', 'aac-logo.svg'].join('')}';\n`);
      mkdirSync(join(trapRoot, 'data', 'fables'), { recursive: true });
      writeFileSync(
        join(trapRoot, 'data', 'fables', 'unstripped_gutenberg.txt'),
        `*** ${['START OF THE PROJECT', 'GUTENBERG EBOOK'].join(' ')} AESOP ***\n`
      );
      mkdirSync(join(trapRoot, 'containers', 'airgapped_network_none'), { recursive: true });
      writeFileSync(
        join(trapRoot, 'containers', 'airgapped_network_none', 'allowed_spike.sh'),
        `# isolated --network=none spike for ${['dsecurity49', 'detwasm-rs'].join('/')}\n`
      );
      const trapRes = runSpdxGate19(trapRoot);
      assert.equal(trapRes.ok, false, 'Expected 52+TR09 trap fixture to fail Gate #19');
      const badFiles = [...new Set(trapRes.violations.map((v) => v.file))].sort();
      assert.deepEqual(badFiles, [
        'bad_apca.js',
        'bad_bonedry.mjs',
        'bad_cad.py',
        'bad_cgal_wasm1.mjs',
        'bad_cgal_wasm2.mjs',
        'bad_gumtree.py',
        'bad_host_wasm.mjs',
        'bad_l77_betagate404.py',
        'bad_l77_unsloth.py',
        'bad_l78_rzero.py',
        'bad_l80_evomal404.py',
        'bad_l81_falcon.py',
        'bad_l81_granite33.py',
        'bad_l81_halo.mjs',
        'bad_l81_instella.py',
        'bad_l82_zsc404.py',
        'bad_l83_malrule.py',
        'bad_l84_r3d.py',
        'bad_l86_lori.py',
        'bad_l87_dapo.py',
        'bad_l87_reflexicoder.py',
        'bad_l88_sand.js',
        'bad_l89_analytics.js',
        'bad_l90_jsbsim.mjs',
        'bad_l91_randomizer.py',
        'bad_l92_cyclic.py',
        'bad_l93_distill.py',
        'bad_l94_hfcvoice.js',
        'bad_l94_logo.js',
        'bad_l94_mespeak.js',
        'bad_l94_mulberry.js',
        'bad_l95_runpodctl.sh',
        'bad_storyweaver.mjs',
        'bad_surfacenets.rs',
        'bad_tinystories.py',
        'bad_vasefx.js',
        'data/fables/unstripped_gutenberg.txt',
      ]);
    } finally {
      rmSync(trapRoot, { recursive: true, force: true });
    }
  }
  const res = runSpdxGate19();
  console.log(
    `SPDX_GATE_19_${res.ok ? 'PASS' : 'FAIL'}`,
    JSON.stringify({
      rules_enforced: res.rules_enforced,
      owner_rulings: res.owner_rulings_count,
      checked_items: res.checked_items,
      violations: res.violations.length,
    })
  );
  if (!res.ok) {
    console.error(JSON.stringify(res.violations, null, 2));
    process.exit(1);
  }
}

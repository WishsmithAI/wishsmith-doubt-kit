#!/usr/bin/env node
// SPDX-FileCopyrightText: Copyright (c) 2026 Wishsmith AI
// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * Wishsmith Doubt Kit — Clean 7-Skill Three.js & 22-Table MIT Motion-Design Skill Vendorer
 * (`threejs_qa/vendor_clean_threejs_skills.mjs`)
 *
 * Generates the sanitized offline 7-skill Three.js Markdown QA kit + 22 pure-Markdown MIT
 * `motion-design-skill` timing/easing tables into `wishsmith-arcade/.agents/skills/`
 * (strictly OUTSIDE `public_portal/`!).
 *
 * Explicitly strips & remaps the 3 cloud/proprietary generator skills:
 *   - `threejs-3d-generator`    -> `wishsmith-pantry` (offline CC0/MIT GLB & procedural CSG/voxel)
 *   - `threejs-image-generator` -> `tsl-textures` (offline MIT procedural TSL/Canvas PBR textures)
 *   - `threejs-audio-generator` -> `Faust / ZzFXM` (offline MIT procedural -23 LUFS WebAudio synth)
 */
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
export const DOUBT_KIT_ROOT = resolve(__dirname, '..');
export const DEFAULT_SKILLS_OUT = resolve(DOUBT_KIT_ROOT, '..', 'wishsmith-arcade', '.agents', 'skills');

export const STRIPPED_GENERATOR_SKILLS = Object.freeze([
  {
    stripped_skill: 'threejs-3d-generator',
    reason: 'Stripped cloud/proprietary 3D generation endpoints to preserve 100% offline zero-telemetry clean-room charter.',
    remapped_to: 'wishsmith-pantry',
    guidance: 'Load verified CC0/MIT GLB props from wishsmith-pantry packs or build procedural Three.js / manifold CSG geometry locally.',
  },
  {
    stripped_skill: 'threejs-image-generator',
    reason: 'Stripped cloud/proprietary image generation APIs to preserve 100% offline zero-telemetry clean-room charter.',
    remapped_to: 'tsl-textures',
    guidance: 'Synthesize deterministic procedural albedo, roughness, normal, and bump textures locally via MIT tsl-textures or OffscreenCanvas.',
  },
  {
    stripped_skill: 'threejs-audio-generator',
    reason: 'Stripped cloud/proprietary audio/TTS APIs to preserve 100% offline zero-telemetry clean-room charter.',
    remapped_to: 'Faust / ZzFXM',
    guidance: 'Generate deterministic -23 LUFS / -1 dBFS calm sensory foley, pentatonic chimes, and music offline via Faust WebAudio DSP or MIT ZzFX / ZzFXM.',
  },
]);

export const CLEAN_7_THREEJS_SKILLS = Object.freeze([
  {
    id: 'threejs-scene-architecture',
    title: 'Three.js Scene Architecture & Zero-Leak Lifecycle',
    focus: 'Deterministic scene-graph hierarchy, 16:9 responsive camera framing, strict geometry/material/texture disposal on level transitions.',
    checklist: [
      'Always dispose every BufferGeometry, Material, Texture, and RenderTarget on stage unload (`geometries_delta === 0`, `textures_delta === 0`).',
      'Use right-handed Y-up meters (1 unit = 1m) and explicit `near >= 0.1`, `far <= 2000` to avoid depth-buffer fighting on mobile WebGL2.',
      'Clamp `renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))` and handle `webglcontextlost` gracefully.',
      'Keep all assets 100% local/offline; never import remote CDNs or external generator APIs.',
    ],
  },
  {
    id: 'threejs-pbr-materials-and-tsl',
    title: 'Three.js PBR Materials & Offline tsl-textures',
    focus: 'Clean-room procedural PBR materials using MIT `tsl-textures` and CanvasTexture with zero external image generation.',
    checklist: [
      'Remap all `threejs-image-generator` needs to procedural `tsl-textures` (wood, stone, fabric, terrain noise, brick, water caustics).',
      'Reuse shared `MeshStandardMaterial` / `MeshLambertMaterial` instances across meshes to minimize shader program switches.',
      'Use power-of-two texture dimensions (`<= 512x512` on mobile) with mipmaps enabled and keep live GPU textures `<= 40`.',
      'Avoid JPEG alpha hacks and never embed Draco/unverified binary blobs.',
    ],
  },
  {
    id: 'threejs-lighting-and-atmosphere',
    title: 'Three.js Lighting, Shadows & 6-Parameter Atmosphere',
    focus: 'Warm readable key/fill/rim illumination, crisp shadow cascades, and neuro-safe contrast across all 4 Console Eras.',
    checklist: [
      'Use at most 1 shadow-casting `DirectionalLight` (1024x1024 shadow map) plus 1 `HemisphereLight` for mobile-friendly fill.',
      'Tighten shadow camera frustum (`left/right/top/bottom`) around active gameplay bounds to prevent shimmering.',
      'Pair atmospheric fog (`FogExp2` or linear `Fog`) with sky dome gradients and avoid harsh strobing (> 3 Hz flash ban).',
      'Ensure silhouette readability against floor and sky for color-vision accessibility.',
    ],
  },
  {
    id: 'threejs-instancing-and-lod',
    title: 'Three.js Instancing, Batching & Mobile Render Budget',
    focus: 'Hard mobile/WebGL2 budget enforcement: `calls <= 150`, `triangles <= 300,000`, `textures <= 40` at 60 FPS.',
    checklist: [
      'Batch repeated foliage, crates, coins, particles, and voxel chunks using `InstancedMesh` or merged static `BufferGeometry`.',
      'Assert `renderer.info.render.calls <= 150`, `renderer.info.render.triangles <= 300000`, and `renderer.info.memory.textures <= 40`.',
      'Source hero and modular 3D props strictly from `wishsmith-pantry` (never `threejs-3d-generator` cloud APIs).',
      'Pre-allocate temporary `Vector3`, `Matrix4`, and `Quaternion` scratch objects outside `requestAnimationFrame` to prevent GC stutters.',
    ],
  },
  {
    id: 'threejs-physics-and-collision',
    title: 'Three.js Fixed-Timestep Physics & Forgiving Game Feel',
    focus: 'Deterministic 60 Hz / 120 Hz accumulator stepping, BVH/Rapier collision, coyote time, and jump buffering.',
    checklist: [
      'Run physics inside a clamped fixed-timestep accumulator (`dt = Math.min(rawDt, 0.05)`) decoupled from display refresh rate.',
      'Include 110 ms coyote-time ledge forgiveness, 120 ms jump input buffering, and clear ground drop-shadows in 3D platformers.',
      'Validate zero-softlock reachability and Mercy Assist recovery after 3 consecutive stage failures.',
      'Support keyboard, mouse/touch, and standard USB/Bluetooth Gamepad API polling with deadzone clamping (`0.15`).',
    ],
  },
  {
    id: 'threejs-postprocessing-and-shaders',
    title: 'Three.js Era Shaders, Bayer Dither & Offline Audio Hookup',
    focus: 'Clean-room Era I–IV stylization (`codedgar/three-psx` vertex snap/dither, PBR, splat glow) + offline Faust/`ZzFXM` audio.',
    checklist: [
      'Keep post-processing passes `<= 2` on mobile; prefer lightweight vertex/fragment shader uniforms over heavy full-screen passes.',
      'Remap all `threejs-audio-generator` needs strictly to offline Faust WebAudio DSP or MIT `ZzFX` / `ZzFXM` at `-23 LUFS` / `-1 dBFS`.',
      'Respect Calm Sensory Mode toggles: disable screen shake, dampen saturation spikes, and cap audio peaks cleanly.',
      'Preserve zero-telemetry isolation: zero external fonts, analytics, or shader CDN fetches.',
    ],
  },
  {
    id: 'threejs-hud-and-bilingual-renderlint',
    title: 'Three.js HUD Layout & Bilingual EN/ES Renderlint QA',
    focus: 'Zero text-box overflow across `EN` and `ES-419 (tú)` HUDs at `960x540` and `1280x720`.',
    checklist: [
      'Assert `scrollWidth <= clientWidth + 2` and `scrollHeight <= clientHeight + 2` on every visible HUD container and button in both `EN` and `ES`.',
      'Allow Spanish (`ES-419 tú`) labels +25% horizontal expansion via `flex-wrap: wrap`, `min-width: 0`, and `white-space: normal`.',
      'Maintain >= 4.5:1 WCAG AA contrast on HUD badges and >= 44x44 CSS px touch targets on mobile/tablet controls.',
      'Verify bilingual toggle updates HUD strings without clipping or pushing the 16:9 WebGL canvas off-screen.',
    ],
  },
]);

export const MOTION_DESIGN_22_TABLES = Object.freeze([
  { id: '01_micro_button_press', title: 'Micro Button Press & Release', durationMs: '90–140ms', easing: 'cubic-bezier(0.2, 0.0, 0.0, 1.0)', spring: 'stiffness: 520, damping: 32, mass: 0.8', calmVariant: '120ms ease-out, scale 0.98' },
  { id: '02_hud_badge_pop', title: 'HUD Score & Badge Pop', durationMs: '180–240ms', easing: 'cubic-bezier(0.34, 1.56, 0.64, 1.0)', spring: 'stiffness: 420, damping: 22, mass: 1.0', calmVariant: '200ms ease-out, zero overshoot' },
  { id: '03_modal_entrance', title: 'Modal & Pause Dialog Entrance', durationMs: '220–280ms', easing: 'cubic-bezier(0.16, 1.0, 0.3, 1.0)', spring: 'stiffness: 320, damping: 28, mass: 1.0', calmVariant: '240ms opacity fade only' },
  { id: '04_modal_exit', title: 'Modal & Pause Dialog Exit', durationMs: '150–200ms', easing: 'cubic-bezier(0.4, 0.0, 1.0, 1.0)', spring: 'stiffness: 400, damping: 34, mass: 0.9', calmVariant: '160ms opacity fade only' },
  { id: '05_drawer_slide', title: 'Side Drawer & AAC Dock Slide', durationMs: '260–320ms', easing: 'cubic-bezier(0.22, 1.0, 0.36, 1.0)', spring: 'stiffness: 280, damping: 30, mass: 1.0', calmVariant: '280ms linear-ease-out' },
  { id: '06_card_flip_3d', title: '3D Tabletop Card Flip', durationMs: '340–420ms', easing: 'cubic-bezier(0.45, 0.05, 0.55, 0.95)', spring: 'stiffness: 240, damping: 24, mass: 1.1', calmVariant: '380ms ease-in-out' },
  { id: '07_stage_transition_wipe', title: 'Stage & Warp-Hub Transition Wipe', durationMs: '380–520ms', easing: 'cubic-bezier(0.65, 0.0, 0.35, 1.0)', spring: 'N/A (deterministic timeline)', calmVariant: '450ms soft crossfade' },
  { id: '08_toast_notification', title: 'Memory Card Save Toast', durationMs: '220ms in / 180ms out', easing: 'cubic-bezier(0.2, 0.9, 0.3, 1.0)', spring: 'stiffness: 360, damping: 28, mass: 0.9', calmVariant: '240ms fade, no vertical bounce' },
  { id: '09_tooltip_reveal', title: 'Control Hint & Tooltip Reveal', durationMs: '140–180ms (delay 120ms)', easing: 'cubic-bezier(0.0, 0.0, 0.2, 1.0)', spring: 'stiffness: 480, damping: 36, mass: 0.7', calmVariant: '160ms opacity fade' },
  { id: '10_hitstop_impact', title: 'Gameplay Hitstop & Impact Frame', durationMs: '35–65ms freeze', easing: 'step-end (0 -> 1)', spring: 'N/A (discrete simulation pause)', calmVariant: '0ms (disabled in Calm Mode)' },
  { id: '11_squash_and_stretch', title: 'Jump Anticipation & Landing Squash', durationMs: '110ms squash / 160ms recover', easing: 'cubic-bezier(0.3, 1.35, 0.5, 1.0)', spring: 'stiffness: 380, damping: 18, mass: 1.0', calmVariant: '150ms gentle 6% scale ease' },
  { id: '12_camera_follow_damping', title: '3D Chase Camera Crit-Damped Follow', durationMs: 'lambda = 8.0–12.0 s^-1', easing: 'exponential decay `1 - exp(-lambda * dt)`', spring: 'stiffness: 180, damping: 26, mass: 1.0', calmVariant: 'lambda = 5.5 s^-1 (extra smooth)' },
  { id: '13_camera_orbit_inertia', title: 'Diorama Orbit Inertia & Snap', durationMs: '300–450ms settle', easing: 'cubic-bezier(0.12, 0.8, 0.2, 1.0)', spring: 'stiffness: 200, damping: 28, mass: 1.2', calmVariant: '420ms overdamped settle' },
  { id: '14_collectible_magnet', title: 'Collectible Arc & Magnet Pull', durationMs: '240–360ms', easing: 'cubic-bezier(0.55, 0.0, 0.85, 0.35)', spring: 'stiffness: 310, damping: 24, mass: 0.8', calmVariant: '340ms gentle Bezier arc' },
  { id: '15_progress_bar_fill', title: 'Campaign & Craft Progress Fill', durationMs: '280–400ms', easing: 'cubic-bezier(0.25, 0.8, 0.25, 1.0)', spring: 'stiffness: 260, damping: 30, mass: 1.0', calmVariant: '360ms smooth linear-out' },
  { id: '16_aac_tile_selection', title: 'Bilingual AAC Tile Tap Feedback', durationMs: '160–220ms', easing: 'cubic-bezier(0.2, 0.0, 0.0, 1.0)', spring: 'stiffness: 420, damping: 30, mass: 0.8', calmVariant: '200ms soft border highlight' },
  { id: '17_focus_ring_glide', title: 'Gamepad & Keyboard Focus Ring', durationMs: '120–160ms', easing: 'cubic-bezier(0.2, 0.0, 0.0, 1.0)', spring: 'stiffness: 500, damping: 34, mass: 0.7', calmVariant: '140ms high-contrast outline' },
  { id: '18_list_stagger_cascade', title: 'Era Shelf & Game Grid Stagger', durationMs: '200ms item / 28ms stagger', easing: 'cubic-bezier(0.16, 1.0, 0.3, 1.0)', spring: 'stiffness: 340, damping: 28, mass: 0.9', calmVariant: '0ms stagger (instant fade)' },
  { id: '19_victory_fanfare_card', title: 'Victory Overlay & Star Reveal', durationMs: '420–560ms', easing: 'cubic-bezier(0.22, 1.25, 0.36, 1.0)', spring: 'stiffness: 260, damping: 20, mass: 1.0', calmVariant: '360ms warm glow fade' },
  { id: '20_mercy_assist_prompt', title: 'Mercy Assist Gentle Nudge', durationMs: '300–380ms', easing: 'cubic-bezier(0.25, 0.1, 0.25, 1.0)', spring: 'stiffness: 220, damping: 28, mass: 1.0', calmVariant: '350ms calm opacity fade' },
  { id: '21_audio_gain_envelope', title: 'Calm -23 LUFS Audio Gain Ramp', durationMs: '18ms attack / 180ms release', easing: 'exponentialRampToValueAtTime', spring: 'N/A (WebAudio AudioParam)', calmVariant: '30ms attack / 260ms release' },
  { id: '22_reduced_motion_fallback', title: 'Prefers-Reduced-Motion & Calm Override', durationMs: '0–140ms opacity only', easing: 'linear', spring: 'disabled (zero translation/scale)', calmVariant: 'always active when reduced-motion set' },
]);

function renderSkillMarkdown(skill) {
  return [
    '<!-- SPDX-FileCopyrightText: Copyright (c) 2026 Wishsmith AI -->',
    '<!-- SPDX-License-Identifier: MIT OR Apache-2.0 -->',
    `---`,
    `name: ${skill.id}`,
    `description: ${skill.focus}`,
    `license: MIT`,
    `offline_only: true`,
    `---`,
    '',
    `# ${skill.title}`,
    '',
    `> **Clean-Room Offline Skill:** Zero cloud generator APIs, zero telemetry, zero external CDN dependencies.`,
    '',
    `## Focus`,
    `${skill.focus}`,
    '',
    `## Mandatory QA Checklist`,
    ...skill.checklist.map((item, idx) => `${idx + 1}. ${item}`),
    '',
    `## Remapped Offline Replacements`,
    `- \`threejs-3d-generator\` -> **\`wishsmith-pantry\`**`,
    `- \`threejs-image-generator\` -> **\`tsl-textures\`**`,
    `- \`threejs-audio-generator\` -> **Faust / \`ZzFXM\`**`,
    '',
  ].join('\n');
}

function renderMotionTableMarkdown(tbl, idx) {
  return [
    '<!-- SPDX-FileCopyrightText: Copyright (c) 2026 Wishsmith AI -->',
    '<!-- SPDX-License-Identifier: MIT -->',
    `# Motion Table ${String(idx + 1).padStart(2, '0')} — ${tbl.title}`,
    '',
    '| Parameter | Standard Arcade Value | Calm / Reduced-Motion Value |',
    '| --- | --- | --- |',
    `| Table ID | \`${tbl.id}\` | \`${tbl.id}_calm\` |`,
    `| Duration | \`${tbl.durationMs}\` | \`${tbl.calmVariant}\` |`,
    `| Easing Curve | \`${tbl.easing}\` | \`ease-out / linear\` |`,
    `| Spring Preset | \`${tbl.spring}\` | \`overdamped / disabled\` |`,
    `| Max Flash Rate | \`0 Hz (<= 3 Hz hard ceiling)\` | \`0 Hz\` |`,
    '',
  ].join('\n');
}

export function vendorCleanThreejsSkills(outRoot = DEFAULT_SKILLS_OUT) {
  const absOut = resolve(outRoot);
  // Guardrail: strictly OUTSIDE public_portal/
  if (absOut.replace(/\\/g, '/').toLowerCase().includes('/public_portal')) {
    throw new Error(`Refusing to write agent skills inside public_portal/: ${absOut}`);
  }

  mkdirSync(absOut, { recursive: true });

  // Explicitly ensure stripped generator skill directories do NOT exist
  for (const s of STRIPPED_GENERATOR_SKILLS) {
    const forbiddenDir = join(absOut, s.stripped_skill);
    if (existsSync(forbiddenDir)) {
      rmSync(forbiddenDir, { recursive: true, force: true });
    }
  }

  // 1. Write 7 clean Three.js Markdown skills
  const writtenSkills = [];
  for (const skill of CLEAN_7_THREEJS_SKILLS) {
    const dir = join(absOut, skill.id);
    mkdirSync(dir, { recursive: true });
    const mdPath = join(dir, 'SKILL.md');
    writeFileSync(mdPath, renderSkillMarkdown(skill), 'utf8');
    writtenSkills.push(skill.id);
  }

  // 2. Write 22 pure-Markdown MIT motion-design-skill timing/easing tables
  const motionRoot = join(absOut, 'motion-design-skill');
  const motionTablesDir = join(motionRoot, 'tables');
  mkdirSync(motionTablesDir, { recursive: true });

  const writtenTables = [];
  for (let i = 0; i < MOTION_DESIGN_22_TABLES.length; i++) {
    const tbl = MOTION_DESIGN_22_TABLES[i];
    const fname = `${tbl.id}.md`;
    writeFileSync(join(motionTablesDir, fname), renderMotionTableMarkdown(tbl, i), 'utf8');
    writtenTables.push(`tables/${fname}`);
  }

  const motionIndexMd = [
    '<!-- SPDX-FileCopyrightText: Copyright (c) 2026 Wishsmith AI -->',
    '<!-- SPDX-License-Identifier: MIT -->',
    '---',
    'name: motion-design-skill',
    'description: 22 pure-Markdown MIT timing, easing, spring, and calm-sensory motion design tables for Wishsmith Arcade.',
    'license: MIT',
    'offline_only: true',
    '---',
    '',
    '# Motion Design Skill (22 Pure-Markdown MIT Tables)',
    '',
    '| # | Table | Duration | Easing | Calm Override |',
    '| --- | --- | --- | --- | --- |',
    ...MOTION_DESIGN_22_TABLES.map(
      (t, i) => `| ${String(i + 1).padStart(2, '0')} | [${t.title}](./tables/${t.id}.md) | \`${t.durationMs}\` | \`${t.easing}\` | \`${t.calmVariant}\` |`
    ),
    '',
  ].join('\n');
  writeFileSync(join(motionRoot, 'SKILL.md'), motionIndexMd, 'utf8');

  // 3. Write STRIPPED_AND_REMAPPED.md & skills_manifest.json
  const strippedMd = [
    '<!-- SPDX-FileCopyrightText: Copyright (c) 2026 Wishsmith AI -->',
    '<!-- SPDX-License-Identifier: MIT OR Apache-2.0 -->',
    '# Stripped Cloud Generator Skills & Offline Clean-Room Remappings',
    '',
    'The following 3 cloud/proprietary generator skills are **explicitly stripped** from this offline kit and remapped to verified clean-room MIT/Apache-2.0/CC0 offline tooling:',
    '',
    '| Stripped Skill | Remapped Clean-Room Tool | Guidance |',
    '| --- | --- | --- |',
    ...STRIPPED_GENERATOR_SKILLS.map((s) => `| \`${s.stripped_skill}\` | **\`${s.remapped_to}\`** | ${s.guidance} |`),
    '',
  ].join('\n');
  writeFileSync(join(absOut, 'STRIPPED_AND_REMAPPED.md'), strippedMd, 'utf8');

  const manifest = {
    schema: 'wishsmith.clean_threejs_skills/1',
    generated_at: new Date().toISOString(),
    spdx_license: 'MIT OR Apache-2.0',
    copyright: 'Copyright (c) 2026 Wishsmith AI',
    output_dir: absOut.replace(/\\/g, '/'),
    outside_public_portal: true,
    clean_threejs_skills_count: writtenSkills.length,
    clean_threejs_skills: writtenSkills,
    motion_design_tables_count: writtenTables.length,
    motion_design_tables: writtenTables,
    stripped_and_remapped: STRIPPED_GENERATOR_SKILLS,
  };
  writeFileSync(join(absOut, 'skills_manifest.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf8');

  return manifest;
}

export function runSelfTest(outRoot = DEFAULT_SKILLS_OUT) {
  const manifest = vendorCleanThreejsSkills(outRoot);
  assert.equal(manifest.clean_threejs_skills_count, 7);
  assert.equal(manifest.motion_design_tables_count, 22);
  assert.equal(manifest.outside_public_portal, true);

  for (const s of STRIPPED_GENERATOR_SKILLS) {
    assert.equal(existsSync(join(outRoot, s.stripped_skill)), false, `Stripped skill ${s.stripped_skill} must not exist`);
  }
  for (const skill of CLEAN_7_THREEJS_SKILLS) {
    assert.equal(existsSync(join(outRoot, skill.id, 'SKILL.md')), true);
  }
  const tables = readdirSync(join(outRoot, 'motion-design-skill', 'tables')).filter((f) => f.endsWith('.md'));
  assert.equal(tables.length, 22);
  const strippedDoc = readFileSync(join(outRoot, 'STRIPPED_AND_REMAPPED.md'), 'utf8');
  assert.ok(strippedDoc.includes('wishsmith-pantry'));
  assert.ok(strippedDoc.includes('tsl-textures'));
  assert.ok(strippedDoc.includes('ZzFXM'));
  return manifest;
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  const manifest = process.argv.includes('--self-test') ? runSelfTest() : vendorCleanThreejsSkills();
  console.log(
    'VENDOR_CLEAN_THREEJS_SKILLS_PASS',
    JSON.stringify({
      clean_threejs_skills: manifest.clean_threejs_skills_count,
      motion_design_tables: manifest.motion_design_tables_count,
      stripped_generators: manifest.stripped_and_remapped.map((s) => `${s.stripped_skill}->${s.remapped_to}`),
      outside_public_portal: manifest.outside_public_portal,
    })
  );
}

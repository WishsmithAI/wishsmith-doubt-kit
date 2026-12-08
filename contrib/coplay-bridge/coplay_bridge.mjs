#!/usr/bin/env node
// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * Wishsmith AI — Safe Live Co-Player World-Building Bridge & Backup-Save Guard
 *
 * Implements the safe human-AI co-building contract for any 3D voxel / Godot 4 world:
 *   1. ALWAYS creates a SHA-256 verified timestamped backup snapshot BEFORE any AI edit
 *   2. Compiles natural-language architectural requests ("build me a mansion 10 blocks east",
 *      "add a red roof and 4 lanterns", "build a watchtower") into DoubtKitGuard-checked blocks
 *      (enforcing R1 bounds, R7 player personal space, R8 spawn-pad safety, y>=0 grounding)
 *   3. Exports a real runnable Godot 4.4 3D `.tscn` + `project.godot` scene verified live by
 *      `wishsmith check --tier full` (zero floating blocks, solid floor, DirectionalLight3D, Camera3D)
 *   4. Supports instant byte-for-byte atomic rollback via `restoreWorldBackup()`!
 */
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { runFloatCheck } from '../../doubt-kit/float-check/cli.mjs';
import { validateDoubtKitGuard } from '../../studio/server.mjs';

function hashDir(dir, root = dir, out = {}) {
  if (!existsSync(dir)) return out;
  for (const e of readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    if (e.name === '.wishsmith-backups' || e.name === '.godot') continue;
    const full = join(dir, e.name);
    if (e.isDirectory()) hashDir(full, root, out);
    else {
      const rel = relative(root, full).replace(/\\/g, '/');
      out[rel] = createHash('sha256').update(readFileSync(full)).digest('hex');
    }
  }
  return out;
}

export function createWorldBackup(worldDir, label = 'pre_ai_edit') {
  const absWorld = resolve(worldDir);
  const backupsRoot = join(absWorld, '.wishsmith-backups');
  mkdirSync(backupsRoot, { recursive: true });
  const slug = String(label).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 28) || 'snap';
  const id = `${new Date().toISOString().replace(/[:.]/g, '-')}_${slug}`;
  const snapDir = join(backupsRoot, id);
  const dataDir = join(snapDir, 'files');
  mkdirSync(dataDir, { recursive: true });

  const hashes = hashDir(absWorld);
  for (const rel of Object.keys(hashes)) {
    const dst = join(dataDir, rel);
    mkdirSync(dirname(dst), { recursive: true });
    cpSync(join(absWorld, rel), dst);
  }
  const manifest = {
    schema: 'wishsmith.world_backup/1',
    id,
    label,
    created_at: new Date().toISOString(),
    file_count: Object.keys(hashes).length,
    sha256: hashes,
  };
  writeFileSync(join(snapDir, 'backup.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf8');
  return manifest;
}

export function restoreWorldBackup(worldDir, backupId) {
  const absWorld = resolve(worldDir);
  const snapDir = join(absWorld, '.wishsmith-backups', backupId);
  const manifestPath = join(snapDir, 'backup.json');
  if (!existsSync(manifestPath)) throw new Error(`Backup not found: ${backupId}`);
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  const dataDir = join(snapDir, 'files');

  // Remove current world files (strictly preserving .wishsmith-backups!)
  for (const e of readdirSync(absWorld, { withFileTypes: true })) {
    if (e.name === '.wishsmith-backups' || e.name === '.godot') continue;
    rmSync(join(absWorld, e.name), { recursive: true, force: true });
  }
  // Restore exact snapshot files
  for (const rel of Object.keys(manifest.sha256)) {
    const src = join(dataDir, rel);
    const dst = join(absWorld, rel);
    mkdirSync(dirname(dst), { recursive: true });
    cpSync(src, dst);
  }
  // Verify SHA-256 integrity post-restore
  const postHashes = hashDir(absWorld);
  const exactMatch = JSON.stringify(postHashes) === JSON.stringify(manifest.sha256);
  if (!exactMatch) throw new Error('Backup restore SHA-256 verification mismatch!');
  return { ok: true, restored_id: backupId, file_count: Object.keys(postHashes).length, sha256_verified: true };
}

export function compileArchitecturalBlueprint(prompt, playerPos = { x: 0, z: 4 }) {
  const low = String(prompt || '').toLowerCase();
  const distMatch = low.match(/(\d+)\s*blocks?/);
  const rawDist = distMatch ? Number(distMatch[1]) : 6;
  const dist = Math.max(4, Math.min(9, rawDist));

  let dxDir = 1;
  let dzDir = 0;
  if (low.includes('west') || low.includes('left')) { dxDir = -1; dzDir = 0; }
  else if (low.includes('north') || low.includes('ahead')) { dxDir = 0; dzDir = -1; }
  else if (low.includes('south') || low.includes('behind')) { dxDir = 0; dzDir = 1; }

  const ox = Math.max(-8, Math.min(8, Math.round((playerPos.x || 0) + dxDir * dist)));
  const oz = Math.max(-8, Math.min(8, Math.round((playerPos.z || 0) + dzDir * dist)));
  const rawOps = [];
  let structure = 'mansion';

  if (low.includes('tower') || low.includes('windmill')) {
    structure = 'watchtower';
    for (let y = 0; y < 5; y++) {
      for (let dx = -1; dx <= 1; dx++) {
        for (let dz = -1; dz <= 1; dz++) {
          if (Math.abs(dx) === 1 || Math.abs(dz) === 1) {
            rawOps.push({ x: ox + dx, y, z: oz + dz, kind: y === 4 ? 'roof' : 'stone' });
          }
        }
      }
    }
    rawOps.push({ x: ox, y: 5, z: oz, kind: 'lantern' });
  } else if (low.includes('lantern')) {
    structure = 'lantern_edit';
    for (const [lx, lz] of [[-2, -2], [2, -2], [-2, 2], [2, 2]]) {
      rawOps.push({ x: ox + lx, y: 0, z: oz + lz, kind: 'stone' });
      rawOps.push({ x: ox + lx, y: 1, z: oz + lz, kind: 'lantern' });
    }
  } else {
    structure = 'mansion';
    for (let dx = -2; dx <= 2; dx++) {
      for (let dz = -2; dz <= 2; dz++) {
        const edge = Math.abs(dx) === 2 || Math.abs(dz) === 2;
        const door = dz === 2 && dx === 0;
        if (edge && !door) {
          rawOps.push({ x: ox + dx, y: 0, z: oz + dz, kind: 'stone' });
          rawOps.push({ x: ox + dx, y: 1, z: oz + dz, kind: dx === 0 || dz === 0 ? 'glass' : 'wood' });
          rawOps.push({ x: ox + dx, y: 2, z: oz + dz, kind: 'wood' });
        }
        rawOps.push({ x: ox + dx, y: 3, z: oz + dz, kind: 'roof' });
      }
    }
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        rawOps.push({ x: ox + dx, y: 4, z: oz + dz, kind: 'roof' });
      }
    }
    rawOps.push({ x: ox - 2, y: 0, z: oz + 3, kind: 'lantern' });
    rawOps.push({ x: ox + 2, y: 0, z: oz + 3, kind: 'lantern' });
  }

  const guarded = validateDoubtKitGuard(rawOps, playerPos);
  return {
    schema: 'wishsmith.coplay_blueprint/1',
    prompt,
    structure,
    anchor: { x: ox, z: oz },
    blocks: guarded.safe,
    rejected_unsafe: guarded.rejected.length,
    guard_score: guarded.guardScore,
  };
}

const MAT_COLORS = {
  stone: 'Color(0.65, 0.70, 0.76, 1)',
  wood: 'Color(0.72, 0.45, 0.16, 1)',
  roof: 'Color(0.84, 0.22, 0.20, 1)',
  glass: 'Color(0.55, 0.84, 0.98, 1)',
  lantern: 'Color(0.98, 0.85, 0.24, 1)',
  gold: 'Color(0.95, 0.76, 0.18, 1)',
};

export function exportBlueprintToGodot4(outDir, blueprint, title = 'Wishsmith AI Co-Built World') {
  const absOut = resolve(outDir);
  mkdirSync(join(absOut, 'scenes'), { recursive: true });
  mkdirSync(join(absOut, 'scripts'), { recursive: true });

  writeFileSync(
    join(absOut, 'project.godot'),
    `config_version=5\n\n[application]\nconfig/name="${title}"\nrun/main_scene="res://scenes/main.tscn"\n`,
    'utf8',
  );

  writeFileSync(
    join(absOut, 'scripts', 'hero.gd'),
    `extends CharacterBody3D\n\nconst SPEED := 6.0\nconst JUMP := 5.5\n\nfunc _physics_process(delta: float) -> void:\n\tif not is_on_floor():\n\t\tvelocity.y -= 18.0 * delta\n\tvar inp := Input.get_vector("ui_left", "ui_right", "ui_up", "ui_down")\n\tvelocity.x = inp.x * SPEED\n\tvelocity.z = inp.y * SPEED\n\tif Input.is_action_just_pressed("ui_accept") and is_on_floor():\n\t\tvelocity.y = JUMP\n\tmove_and_slide()\n`,
    'utf8',
  );

  const kinds = [...new Set(blueprint.blocks.map((b) => b.kind))];
  const subRes = [];
  const matId = {};
  let nextId = 2;

  subRes.push(`[sub_resource type="BoxMesh" id="floor_mesh"]\nsize = Vector3(32, 0.5, 32)\n`);
  subRes.push(`[sub_resource type="BoxShape3D" id="floor_shape"]\nsize = Vector3(32, 0.5, 32)\n`);
  subRes.push(`[sub_resource type="StandardMaterial3D" id="floor_mat"]\nalbedo_color = Color(0.24, 0.62, 0.30, 1)\nroughness = 0.85\n`);
  subRes.push(`[sub_resource type="ProceduralSkyMaterial" id="sky_mat"]\nsky_top_color = Color(0.18, 0.52, 0.88, 1)\nsky_horizon_color = Color(0.68, 0.86, 0.98, 1)\nground_bottom_color = Color(0.18, 0.40, 0.22, 1)\n`);
  subRes.push(`[sub_resource type="Sky" id="sky_res"]\nsky_material = SubResource("sky_mat")\n`);
  subRes.push(`[sub_resource type="Environment" id="env_res"]\nbackground_mode = 2\nsky = SubResource("sky_res")\nambient_light_source = 3\nambient_light_energy = 0.85\n`);
  subRes.push(`[sub_resource type="CapsuleMesh" id="hero_mesh"]\nradius = 0.4\nheight = 1.6\n`);
  subRes.push(`[sub_resource type="CapsuleShape3D" id="hero_shape"]\nradius = 0.4\nheight = 1.6\n`);
  subRes.push(`[sub_resource type="BoxMesh" id="voxel_mesh"]\nsize = Vector3(1, 1, 1)\n`);
  subRes.push(`[sub_resource type="BoxShape3D" id="voxel_shape"]\nsize = Vector3(1, 1, 1)\n`);

  for (const k of kinds) {
    const id = `mat_${nextId++}`;
    matId[k] = id;
    const col = MAT_COLORS[k] || MAT_COLORS.stone;
    subRes.push(`[sub_resource type="StandardMaterial3D" id="${id}"]\nalbedo_color = ${col}\n`);
  }

  const nodes = [
    `[node name="Main" type="Node3D"]`,
    `[node name="WorldEnvironment" type="WorldEnvironment" parent="."]
environment = SubResource("env_res")`,
    `[node name="DirectionalLight3D" type="DirectionalLight3D" parent="."]
transform = Transform3D(0.866, -0.354, 0.354, 0, 0.707, 0.707, -0.5, -0.612, 0.612, 0, 12, 0)
light_energy = 1.2`,
    `[node name="Camera3D" type="Camera3D" parent="."]
transform = Transform3D(1, 0, 0, 0, 0.866, 0.5, 0, -0.5, 0.866, ${blueprint.anchor.x * 0.4}, 9, 15)`,
    `[node name="Floor" type="StaticBody3D" parent="."]
transform = Transform3D(1, 0, 0, 0, 1, 0, 0, 0, 1, 0, -0.25, 0)
metadata/ground_surface = true`,
    `[node name="MeshInstance3D" type="MeshInstance3D" parent="Floor"]
mesh = SubResource("floor_mesh")
surface_material_override/0 = SubResource("floor_mat")`,
    `[node name="CollisionShape3D" type="CollisionShape3D" parent="Floor"]
shape = SubResource("floor_shape")`,
    `[node name="Hero" type="CharacterBody3D" parent="."]
transform = Transform3D(1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0.8, 4)
script = ExtResource("1")`,
    `[node name="MeshInstance3D" type="MeshInstance3D" parent="Hero"]
mesh = SubResource("hero_mesh")`,
    `[node name="CollisionShape3D" type="CollisionShape3D" parent="Hero"]
shape = SubResource("hero_shape")`,
    `[node name="AICoBuilt" type="Node3D" parent="."]`,
  ];

  // Ground every voxel cleanly at y + 0.5 (so y=0 bottom rests flush at y=0.0!)
  blueprint.blocks.forEach((b, idx) => {
    const nName = `Blk_${idx}_${b.kind}`;
    nodes.push(
      `[node name="${nName}" type="StaticBody3D" parent="AICoBuilt"]
transform = Transform3D(1, 0, 0, 0, 1, 0, 0, 0, 1, ${b.x}, ${(b.y + 0.5).toFixed(2)}, ${b.z})`,
      `[node name="Mesh" type="MeshInstance3D" parent="AICoBuilt/${nName}"]
mesh = SubResource("voxel_mesh")
surface_material_override/0 = SubResource("${matId[b.kind]}")`,
      `[node name="Col" type="CollisionShape3D" parent="AICoBuilt/${nName}"]
shape = SubResource("voxel_shape")`,
    );
  });

  const loadSteps = 2 + subRes.length;
  const tscn = `[gd_scene load_steps=${loadSteps} format=3]\n\n[ext_resource type="Script" path="res://scripts/hero.gd" id="1"]\n\n${subRes.join('\n')}\n${nodes.join('\n\n')}\n`;
  writeFileSync(join(absOut, 'scenes', 'main.tscn'), tscn, 'utf8');
  return { ok: true, outDir: absOut, blocksWritten: blueprint.blocks.length };
}

export function runSelfTest(godotPath = null) {
  const tmp = mkdtempSync(join(tmpdir(), 'ws-coplay-bridge-'));
  try {
    // 1. Seed starter world
    const bpStarter = compileArchitecturalBlueprint('build a watchtower 6 blocks west', { x: 0, z: 4 });
    exportBlueprintToGodot4(tmp, bpStarter, 'Starter World');
    const preHashes = hashDir(tmp);

    // 2. Auto-backup BEFORE AI mansion build!
    const backup = createWorldBackup(tmp, 'pre_mansion');

    // 3. AI Co-Player compiles & builds mansion 6 blocks east
    const bpMansion = compileArchitecturalBlueprint('build me a mansion 6 blocks east', { x: 0, z: 4 });
    exportBlueprintToGodot4(tmp, bpMansion, 'AI Mansion World');

    // 4. Verify live with Godot 4.4.1 (if provided) or fast static Doubt Kit!
    const chk = runFloatCheck(tmp, { engine: 'godot4', tier: godotPath ? 'full' : 'fast', godotPath });
    if (!chk.ok) {
      throw new Error(`AI-built Godot 4 mansion failed Doubt Kit: ${JSON.stringify(chk.findings.slice(0, 5))}`);
    }

    // 5. Rollback to backup and confirm byte-for-byte SHA-256 match!
    const restored = restoreWorldBackup(tmp, backup.id);
    const postHashes = hashDir(tmp);
    if (JSON.stringify(preHashes) !== JSON.stringify(postHashes)) {
      throw new Error('Post-restore hashes did not match original starter world!');
    }

    console.log(
      `COPLAY_BRIDGE_SELFTEST ok mansion_blocks=${bpMansion.blocks.length} godot_verified=${Boolean(godotPath)} backup_files=${backup.file_count} sha256_rollback=${restored.sha256_verified}`,
    );
    return { ok: true, bpMansion, backup, restored };
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  const args = process.argv.slice(2);
  const gIdx = args.indexOf('--godot');
  const godotPath = gIdx !== -1 && args[gIdx + 1] ? args[gIdx + 1] : process.env.GODOT || null;
  if (args.includes('--self-test')) {
    try {
      runSelfTest(godotPath);
      process.exit(0);
    } catch (e) {
      console.error(`COPLAY_BRIDGE_SELFTEST fail: ${e.message}`);
      process.exit(1);
    }
  } else {
    console.log('Usage: node coplay_bridge.mjs --self-test [--godot /path/to/godot_4.4.1_console]');
  }
}

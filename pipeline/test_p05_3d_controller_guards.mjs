#!/usr/bin/env node
// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * Wishsmith Doubt-Kit v1.4.3 Guard Suite (`pipeline/test_p05_3d_controller_guards.mjs`)
 * Verifies:
 *   1. `FC-GLB-JPEG-01`: Blocks embedded `image/jpeg` textures in `.glb` (godot#126124)
 *   2. `FC-SOFTBODY-THREAD-01`: Blocks `SoftBody3D` when `physics/3d/run_on_separate_thread=true` (godot#126053)
 *   3. `FC-INPUT-XBOX-01`: Blocks dual-gamepad `device=-1` crosstalk across `p1_*` / `p2_*` joypad bindings
 *   4. Elevated `y > 0` support surface grounding: prop resting flush on `y = 2.0` platform passes with 0 `FC-FLOAT-01`
 */
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runStaticChecks } from '../doubt-kit/float-check/checks/static_checks.mjs';

const workDir = mkdtempSync(join(tmpdir(), 'ws-p05-guards-'));
try {
  // Case A: Trigger all 3 new error guards
  const badDir = join(workDir, 'bad');
  mkdirSync(join(badDir, 'scenes'), { recursive: true });
  const jsonBuf = Buffer.from(
    JSON.stringify({ asset: { version: '2.0' }, images: [{ mimeType: 'image/jpeg', uri: 'data:image/jpeg;base64,AA==' }] }),
    'utf8'
  );
  const pad = (4 - (jsonBuf.length % 4)) % 4;
  const paddedJson = Buffer.concat([jsonBuf, Buffer.alloc(pad, 0x20)]);
  const glb = Buffer.alloc(20 + paddedJson.length);
  glb.write('glTF', 0, 'ascii');
  glb.writeUInt32LE(2, 4);
  glb.writeUInt32LE(glb.length, 8);
  glb.writeUInt32LE(paddedJson.length, 12);
  glb.write('JSON', 16, 'ascii');
  paddedJson.copy(glb, 20);
  writeFileSync(join(badDir, 'bad_jpeg.glb'), glb);

  writeFileSync(
    join(badDir, 'project.godot'),
    [
      'config_version=5',
      '[application]',
      'run/main_scene="res://scenes/main.tscn"',
      '[physics]',
      '3d/run_on_separate_thread=true',
      '[input]',
      'p1_jump={"deadzone":0.2,"events":[Object(InputEventJoypadButton,"device":-1,"button_index":0)]}',
      'p2_jump={"deadzone":0.2,"events":[Object(InputEventJoypadButton,"device":1,"button_index":0)]}',
    ].join('\n'),
    'utf8'
  );

  writeFileSync(
    join(badDir, 'scenes', 'main.tscn'),
    [
      '[gd_scene format=3]',
      '[node name="Main" type="Node3D"]',
      '[node name="Cam" type="Camera3D" parent="."]',
      'transform = Transform3D(1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 3, 6)',
      '[node name="Cape" type="SoftBody3D" parent="."]',
    ].join('\n'),
    'utf8'
  );

  const badRes = runStaticChecks(badDir);
  const badCodes = new Set(badRes.findings.map((f) => f.code));
  assert.ok(badCodes.has('FC-GLB-JPEG-01'), `Expected FC-GLB-JPEG-01, got ${[...badCodes]}`);
  assert.ok(badCodes.has('FC-SOFTBODY-THREAD-01'), `Expected FC-SOFTBODY-THREAD-01, got ${[...badCodes]}`);
  assert.ok(badCodes.has('FC-INPUT-XBOX-01'), `Expected FC-INPUT-XBOX-01, got ${[...badCodes]}`);

  // Case B: Isolated P1 device=0 / P2 device=1 + prop resting flush on y=2.0 elevated platform -> 0 errors
  const goodDir = join(workDir, 'good');
  mkdirSync(join(goodDir, 'scenes'), { recursive: true });
  writeFileSync(
    join(goodDir, 'project.godot'),
    [
      'config_version=5',
      '[application]',
      'run/main_scene="res://scenes/main.tscn"',
      '[input]',
      'p1_jump={"deadzone":0.2,"events":[Object(InputEventJoypadButton,"device":0,"button_index":0)]}',
      'p2_jump={"deadzone":0.2,"events":[Object(InputEventJoypadButton,"device":1,"button_index":0)]}',
    ].join('\n'),
    'utf8'
  );
  writeFileSync(
    join(goodDir, 'scenes', 'main.tscn'),
    [
      '[gd_scene format=3]',
      '[sub_resource type="BoxMesh" id="BoxMesh_plat"]',
      'size = Vector3(6, 0.4, 6)',
      '[sub_resource type="BoxShape3D" id="BoxShape_plat"]',
      'size = Vector3(6, 0.4, 6)',
      '[sub_resource type="BoxMesh" id="BoxMesh_crate"]',
      'size = Vector3(1, 1, 1)',
      '[node name="Main" type="Node3D"]',
      '[node name="Cam" type="Camera3D" parent="."]',
      'transform = Transform3D(1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 4, 8)',
      '[node name="ElevatedPlatform" type="StaticBody3D" parent="."]',
      'transform = Transform3D(1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 1.8, 0)',
      '[node name="PlatCol" type="CollisionShape3D" parent="ElevatedPlatform"]',
      'shape = SubResource("BoxShape_plat")',
      '[node name="PlatMesh" type="MeshInstance3D" parent="ElevatedPlatform"]',
      'mesh = SubResource("BoxMesh_plat")',
      'metadata/ground_surface = true',
      '[node name="CrateOnPlatform" type="MeshInstance3D" parent="."]',
      'transform = Transform3D(1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 2.5, 0)',
      'mesh = SubResource("BoxMesh_crate")',
    ].join('\n'),
    'utf8'
  );

  const goodRes = runStaticChecks(goodDir);
  assert.equal(goodRes.ok, true, `Expected clean pass on elevated y=2.0 support + isolated device 0/1, got ${JSON.stringify(goodRes.findings)}`);
  console.log('P05_3D_CONTROLLER_GUARDS_OK', JSON.stringify({ detected: [...badCodes], elevated_support_y: 2.0, xbox_isolated: true }));
} finally {
  rmSync(workDir, { recursive: true, force: true });
}

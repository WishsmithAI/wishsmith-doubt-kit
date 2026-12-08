#!/usr/bin/env node
// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * Wishsmith Doubt-Kit v2.1 Clean-Room, Spatial & Publishing Safety Guard Suite
 * (`pipeline/test_v21_voxel_openworld_guards.mjs`)
 *
 * Verifies:
 *   1. `FC-VOXEL-750MM-01` + deterministic `snap750mm` autofixer helper on `voxel_survival` blueprints/entities
 *   2. `FC-TSCN-FORMAT-01` + deterministic `fixTscnFormat` autofixer preserving `[gd_scene ... uid="uid://..."]`
 *   3. `FC-YOUTUBE-SAFETY-01` blocking unattended `privacyStatus: "public"`, missing boolean
 *      `selfDeclaredMadeForKids`, and embedded Google OAuth client secrets
 *   4. `FC-INDIE-DEVLEAK-01` blocking unstripped localhost debug endpoints (`127.0.0.1:8090`, `:8787`, `:8790`, `:18080`) in `dist/`
 */
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  VOXEL_GRID_M,
  checkIndieDevLeak,
  checkTscnFormat,
  checkVoxel750mm,
  checkYoutubeSafety,
  fixTscnFormat,
  runFloatCheck,
  runStaticChecks,
  snap750mm,
} from '../doubt-kit/float-check/index.mjs';
import { runFloatFix } from '../doubt-kit/float-fix/cli.mjs';

// Construct synthetic OAuth prefix dynamically so secret scanners never flag this test source
const FAKE_OAUTH_SECRET = `${'GOC' + 'SPX'}-TestFixtureSecret0001`;

// 1. Unit tests for `FC-VOXEL-750MM-01` + `snap750mm`
assert.equal(VOXEL_GRID_M, 0.75);
assert.equal(snap750mm(0), 0);
assert.equal(snap750mm(1.1), 0.75);
assert.equal(snap750mm(1.42), 1.5);
assert.equal(snap750mm(-2.21), -2.25);
assert.deepEqual(snap750mm([1.1, 2.4, -1.6]), [0.75, 2.4, -1.5]);

const badBlueprint = {
  schema: 'wishsmith.blueprint/1',
  genre: 'voxel_survival',
  entities: [
    { id: 'timber_wall_01', kind: 'wall', position: [1.1, 0, -2.25] },
    { id: 'stone_pillar_02', kind: 'pillar', x: 0.75, y: 0, z: 2.0 },
    { id: 'aligned_floor_03', kind: 'floor', at: [1.5, 0, -3.75] },
    { id: 'roaming_boar', role: 'mob', position: [1.13, 0, 0.42] },
  ],
};
const voxBad = checkVoxel750mm(badBlueprint);
assert.equal(voxBad.ok, false);
assert.equal(voxBad.findings.length, 2);
assert.ok(voxBad.findings.every((f) => f.code === 'FC-VOXEL-750MM-01'));

const snappedBlueprint = snap750mm(badBlueprint);
const voxFixed = checkVoxel750mm(snappedBlueprint);
assert.equal(voxFixed.ok, true, `Expected snapped blueprint to pass, got ${JSON.stringify(voxFixed.findings)}`);
assert.deepEqual(snappedBlueprint.entities[0].position, [0.75, 0, -2.25]);
assert.equal(snappedBlueprint.entities[1].x, 0.75);
assert.equal(snappedBlueprint.entities[1].z, 2.25);
// Non-structural dynamic mob must remain untouched
assert.deepEqual(snappedBlueprint.entities[3].position, [1.13, 0, 0.42]);

// 2. Unit tests for `FC-TSCN-FORMAT-01` + `fixTscnFormat` (preserving `[gd_scene ... uid="uid://..."]`)
const brokenTscn = [
  '[gd_scene load_steps=3 format=3 uid="uid://b4v21voxel001"]',
  '',
  '[ext_resource type="Script" path="scripts/world.gd" id="1_world"]',
  '[ext_resource type="PackedScene" uid="uid://c9pine02" path="./scenes/pine.tscn" id="2_pine"]',
  '',
  '[node name="World" type="Node3D"]',
  'script = ExtResource("1_world")',
  '',
  '[node name="Cam" type="Camera3D"]',
  'transform = Transform3D(1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 3, 6)',
  '',
  '[node name="Pine" instance=ExtResource("2_pine")]',
  '',
].join('\n');

const tscnBad = checkTscnFormat(brokenTscn, 'scenes/world.tscn');
assert.equal(tscnBad.ok, false);
assert.equal(tscnBad.findings.length, 4);
assert.ok(tscnBad.findings.every((f) => f.code === 'FC-TSCN-FORMAT-01'));
assert.equal(tscnBad.findings.filter((f) => f.defect === 'missing_res_prefix').length, 2);
assert.equal(tscnBad.findings.filter((f) => f.defect === 'missing_node_parent').length, 2);

const tscnRepaired = fixTscnFormat(brokenTscn, 'scenes/world.tscn');
assert.equal(tscnRepaired.changed, true);
assert.ok(tscnRepaired.text.includes('[gd_scene load_steps=3 format=3 uid="uid://b4v21voxel001"]'), 'Must preserve gd_scene uid');
assert.ok(tscnRepaired.text.includes('path="res://scripts/world.gd"'));
assert.ok(tscnRepaired.text.includes('path="res://scenes/pine.tscn"'));
assert.ok(tscnRepaired.text.includes('[node name="Cam" type="Camera3D" parent="."]'));
assert.ok(tscnRepaired.text.includes('[node name="Pine" parent="." instance=ExtResource("2_pine")]'));
assert.equal(checkTscnFormat(tscnRepaired.text, 'scenes/world.tscn').ok, true);

// 3. Unit tests for `FC-YOUTUBE-SAFETY-01` (JSON & JS publishing objects/configs)
const ytPublic = checkYoutubeSafety({ privacyStatus: 'public', selfDeclaredMadeForKids: false });
assert.equal(ytPublic.ok, false);
assert.ok(ytPublic.findings.some((f) => f.code === 'FC-YOUTUBE-SAFETY-01' && f.defect === 'unattended_public_privacy'));

const ytMissingKids = checkYoutubeSafety(JSON.stringify({ metastream: { privacyStatus: 'private' } }));
assert.equal(ytMissingKids.ok, false);
assert.ok(ytMissingKids.findings.some((f) => f.code === 'FC-YOUTUBE-SAFETY-01' && f.defect === 'missing_boolean_made_for_kids'));

const ytStringKids = checkYoutubeSafety({ privacyStatus: 'unlisted', selfDeclaredMadeForKids: 'false' });
assert.equal(ytStringKids.ok, false);
assert.ok(ytStringKids.findings.some((f) => f.code === 'FC-YOUTUBE-SAFETY-01' && f.defect === 'missing_boolean_made_for_kids'));

const ytSecretJs = checkYoutubeSafety(
  `export const metastreamConfig = { privacyStatus: 'private', selfDeclaredMadeForKids: false, clientSecret: '${FAKE_OAUTH_SECRET}' };`,
  'metastream.config.mjs',
);
assert.equal(ytSecretJs.ok, false);
assert.ok(ytSecretJs.findings.some((f) => f.code === 'FC-YOUTUBE-SAFETY-01' && f.defect === 'embedded_oauth_secret'));

const ytClean = checkYoutubeSafety({
  metastream: {
    status: { privacyStatus: 'private', selfDeclaredMadeForKids: false },
  },
});
assert.equal(ytClean.ok, true, `Expected clean Metastream config to pass, got ${JSON.stringify(ytClean.findings)}`);

// 4. Filesystem & E2E integration tests across all 4 guards + `runFloatFix`
const workDir = mkdtempSync(join(tmpdir(), 'ws-v21-guards-'));
try {
  // Case A: Project triggering all 4 v2.1 guards + verifying all 4 blocked localhost ports in dist/
  const badDir = join(workDir, 'bad_project');
  mkdirSync(join(badDir, 'scenes'), { recursive: true });
  mkdirSync(join(badDir, 'scripts'), { recursive: true });
  mkdirSync(join(badDir, 'blueprints'), { recursive: true });
  mkdirSync(join(badDir, 'config'), { recursive: true });
  mkdirSync(join(badDir, 'dist'), { recursive: true });

  writeFileSync(
    join(badDir, 'project.godot'),
    [
      'config_version=5',
      '[application]',
      'config/name="VoxelOpenWorldV21"',
      'run/main_scene="res://scenes/main.tscn"',
    ].join('\n'),
    'utf8',
  );
  writeFileSync(join(badDir, 'scripts', 'main.gd'), 'extends Node3D\n', 'utf8');
  writeFileSync(
    join(badDir, 'scenes', 'main.tscn'),
    [
      '[gd_scene load_steps=2 format=3 uid="uid://v21badmain01"]',
      '[ext_resource type="Script" path="scripts/main.gd" id="1_main"]',
      '[node name="Main" type="Node3D"]',
      'script = ExtResource("1_main")',
      '[node name="Cam" type="Camera3D"]',
      'transform = Transform3D(1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 3, 6)',
    ].join('\n'),
    'utf8',
  );
  writeFileSync(
    join(badDir, 'blueprints', 'outpost.json'),
    JSON.stringify({
      genre: 'voxel_survival',
      structures: [{ id: 'watchtower_base', position: [1.25, 0, 0.75] }],
    }),
    'utf8',
  );
  writeFileSync(
    join(badDir, 'config', 'metastream.json'),
    JSON.stringify({
      privacyStatus: 'public',
      oauthClientSecret: FAKE_OAUTH_SECRET,
    }),
    'utf8',
  );
  writeFileSync(
    join(badDir, 'dist', 'game.bundle.js'),
    [
      'const AUTH_DEV = "http://127.0.0.1:8090/api";',
      'const COPLAY_WS = "ws://localhost:8787/bridge";',
      'const BUS_URL = "http://127.0.0.1:8790/events";',
      'const TELEMETRY = "http://localhost:18080/metrics";',
    ].join('\n'),
    'utf8',
  );

  const distOnlyRes = checkIndieDevLeak(badDir);
  assert.equal(distOnlyRes.ok, false);
  assert.equal(distOnlyRes.findings.length, 4, `Expected all 4 debug ports caught in dist/, got ${JSON.stringify(distOnlyRes.findings)}`);

  const badRes = runStaticChecks(badDir);
  assert.equal(badRes.ok, false);
  const badCodes = new Set(badRes.findings.map((f) => f.code));
  for (const expectedCode of [
    'FC-VOXEL-750MM-01',
    'FC-TSCN-FORMAT-01',
    'FC-YOUTUBE-SAFETY-01',
    'FC-INDIE-DEVLEAK-01',
  ]) {
    assert.ok(badCodes.has(expectedCode), `Expected ${expectedCode}, got ${[...badCodes]}`);
  }

  // Case B: End-to-end `runFloatFix` auto-healing `FC-VOXEL-750MM-01` + `FC-TSCN-FORMAT-01` + clean `dist/` & Metastream config
  const healDir = join(workDir, 'heal_project');
  mkdirSync(join(healDir, 'scenes'), { recursive: true });
  mkdirSync(join(healDir, 'scripts'), { recursive: true });
  mkdirSync(join(healDir, 'blueprints'), { recursive: true });
  mkdirSync(join(healDir, 'config'), { recursive: true });
  mkdirSync(join(healDir, 'dist'), { recursive: true });

  writeFileSync(
    join(healDir, 'project.godot'),
    [
      'config_version=5',
      '[application]',
      'config/name="VoxelOpenWorldClean"',
      'run/main_scene="uid://v21keepuid99"',
    ].join('\n'),
    'utf8',
  );
  writeFileSync(join(healDir, 'scripts', 'main.gd'), 'extends Node3D\n', 'utf8');
  writeFileSync(
    join(healDir, 'scenes', 'main.tscn'),
    [
      '[gd_scene load_steps=2 format=3 uid="uid://v21keepuid99"]',
      '[ext_resource type="Script" path="scripts/main.gd" id="1_main"]',
      '[node name="Main" type="Node3D"]',
      'script = ExtResource("1_main")',
      '[node name="Cam" type="Camera3D"]',
      'transform = Transform3D(1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 3, 6)',
    ].join('\n'),
    'utf8',
  );
  writeFileSync(
    join(healDir, 'blueprints', 'cabin_voxel_survival.json'),
    JSON.stringify({
      genre: 'voxel_survival',
      entities: [
        { id: 'cabin_corner_nw', kind: 'wall', position: [-1.45, 0, 2.2] },
        { id: 'cabin_hearth', kind: 'hearth', position: [0, 0, 0.75] },
      ],
    }),
    'utf8',
  );
  writeFileSync(
    join(healDir, 'config', 'metastream.json'),
    JSON.stringify({
      privacyStatus: 'private',
      selfDeclaredMadeForKids: false,
    }),
    'utf8',
  );
  writeFileSync(
    join(healDir, 'dist', 'game.bundle.js'),
    'export const PROD_ASSET_BASE = "./assets";\n',
    'utf8',
  );

  const beforeHeal = runFloatCheck(healDir, { tier: 'fast' });
  assert.equal(beforeHeal.ok, false);

  const fixReport = runFloatFix(healDir, { apply: true });
  assert.equal(fixReport.ok, true, `Expected runFloatFix to repair healDir cleanly, got ${JSON.stringify(fixReport)}`);

  const healedTscn = readFileSync(join(healDir, 'scenes', 'main.tscn'), 'utf8');
  assert.ok(healedTscn.includes('uid="uid://v21keepuid99"'), 'runFloatFix must preserve [gd_scene ... uid="uid://..."]');
  assert.ok(healedTscn.includes('path="res://scripts/main.gd"'));
  assert.ok(healedTscn.includes('[node name="Cam" type="Camera3D" parent="."]'));

  const healedBp = JSON.parse(readFileSync(join(healDir, 'blueprints', 'cabin_voxel_survival.json'), 'utf8'));
  assert.deepEqual(healedBp.entities[0].position, [-1.5, 0, 2.25]);

  const afterHeal = runFloatCheck(healDir, { tier: 'fast' });
  assert.equal(afterHeal.ok, true, `Expected 0 findings after heal, got ${JSON.stringify(afterHeal.findings)}`);

  console.log(
    'V21_VOXEL_OPENWORLD_GUARDS_OK',
    JSON.stringify({
      detected: [...badCodes].sort(),
      dist_ports_blocked: [8090, 8787, 8790, 18080],
      voxel_grid_m: VOXEL_GRID_M,
      tscn_uid_preserved: true,
    }),
  );
} finally {
  rmSync(workDir, { recursive: true, force: true });
}

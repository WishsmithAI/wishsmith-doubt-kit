// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR Apache-2.0
export function computeScores(recipeRes, floatRes, museumRes) {
  const axes = {
    structural: 100,
    geometry_grounding: 100,
    physics_collision: 100,
    script_safety: 100,
    runtime_playability: 100,
    visual_sanity: 100,
  };

  if (recipeRes && !recipeRes.ok) {
    axes.structural = Math.max(0, axes.structural - Math.min(80, recipeRes.errors.length * 25));
  }

  for (const f of floatRes?.findings || []) {
    const c = String(f.code || '');
    const isWarn = f.severity === 'warn';
    const mult = isWarn ? 0.2 : 1.0;
    if (c.startsWith('FC-PROJ') || c.startsWith('FC-RES') || c.startsWith('FC-ASSET') || c === 'FC-AUDIO-01' || c === 'FC-UNI-GUID-01' || c === 'FC-WEB-CANVAS') {
      axes.structural = Math.max(0, Math.round(axes.structural - 35 * mult));
    } else if (
      c.startsWith('FC-FLOAT') ||
      c.startsWith('FC-SCALE') ||
      c.startsWith('FC-CAM') ||
      c === 'FC-UNI-SCALE-01' ||
      c === 'FC-UNI-CAM-01' ||
      c === 'FC-UNI-FLOAT-01' ||
      c === 'FC-RT-FLOAT' ||
      c === 'FC-RT-SUNK' ||
      c === 'FC-RT-SCALE' ||
      c === 'FC-RT-CAM'
    ) {
      axes.geometry_grounding = Math.max(0, Math.round(axes.geometry_grounding - 25 * mult));
    } else if (
      c.startsWith('FC-PHYS') ||
      c.startsWith('FC-MASK') ||
      c.startsWith('FC-SHAPE') ||
      c.startsWith('FC-JOLT') ||
      c.startsWith('FC-SLIDE') ||
      c === 'FC-UNI-PHYS-01' ||
      c === 'FC-RT-COLLIDER' ||
      c === 'FC-RT-FALL'
    ) {
      axes.physics_collision = Math.max(0, Math.round(axes.physics_collision - 30 * mult));
    } else if (c.startsWith('FC-GD') || c.startsWith('RC-NC') || c.startsWith('RC-KS') || c.startsWith('FC-PRIV') || c === 'FC-UNI-CS-01' || c === 'FC-WEB-SYNTAX') {
      axes.script_safety = Math.max(0, Math.round(axes.script_safety - 40 * mult));
    } else if (c.startsWith('FC-WEB')) {
      axes.structural = Math.max(0, Math.round(axes.structural - 35 * mult));
    } else if (
      c.startsWith('FC-VIS') ||
      c.startsWith('FC-SHADER') ||
      c === 'FC-TEX-01' ||
      c === 'FC-RT-VISUAL' ||
      c.startsWith('FC-RT-HUD')
    ) {
      axes.visual_sanity = Math.max(0, Math.round(axes.visual_sanity - 35 * mult));
    } else if (c.startsWith('FC-RT')) {
      axes.runtime_playability = Math.max(0, Math.round(axes.runtime_playability - 40 * mult));
    } else {
      axes.runtime_playability = Math.max(0, Math.round(axes.runtime_playability - 25 * mult));
    }
  }

  if (museumRes && !museumRes.ok) {
    axes.runtime_playability = Math.max(0, axes.runtime_playability - 50);
  }

  const values = Object.values(axes);
  const overall = Math.round(values.reduce((a, b) => a + b, 0) / values.length);
  const hasAnyError =
    (recipeRes && !recipeRes.ok) ||
    (floatRes && !floatRes.ok) ||
    (museumRes && !museumRes.ok);

  let verdict = 'PASS';
  if (hasAnyError || overall < 75) verdict = 'BLOCK';
  else if (overall < 95) verdict = 'WARN';

  return { overall, axes, verdict };
}

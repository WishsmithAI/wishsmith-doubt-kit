// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR Apache-2.0
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export function fixBakedRecipeInProject(absDir, apply = false) {
  const bakedPath = join(absDir, 'data', 'recipe_baked.json');
  if (!existsSync(bakedPath)) return [];
  const fixes = [];

  let baked;
  try {
    baked = JSON.parse(readFileSync(bakedPath, 'utf8'));
  } catch {
    return fixes;
  }

  let groundY = 0;
  if (Array.isArray(baked.towns) && typeof baked.towns[0]?.ground_y === 'number') {
    groundY = baked.towns[0].ground_y;
  }

  let changed = false;
  if (Array.isArray(baked.towns)) {
    for (const town of baked.towns) {
      const tg = typeof town?.ground_y === 'number' ? town.ground_y : groundY;
      for (const lm of town?.landmarks || []) {
        if (Array.isArray(lm?.size_m)) {
          for (let i = 0; i < 3; i++) {
            if (typeof lm.size_m[i] !== 'number' || lm.size_m[i] <= 0) {
              lm.size_m[i] = 1.0;
              fixes.push({ code: 'FIX-SCALE-01', file: 'data/recipe_baked.json', detail: `repaired size_m on landmark '${lm.id}'` });
              changed = true;
            }
          }
        }
        if (Array.isArray(lm?.at) && Math.abs(lm.at[1] - tg) > 0.15 && !lm.allow_float) {
          lm.at[1] = tg;
          fixes.push({ code: 'FIX-FLOAT-01', file: 'data/recipe_baked.json', detail: `grounded landmark '${lm.id}' to ground_y=${tg}` });
          changed = true;
        }
      }
    }
  }

  if (Array.isArray(baked.chars)) {
    for (const ch of baked.chars) {
      if (ch?.grounded && Array.isArray(ch?.spawn) && Math.abs(ch.spawn[1] - groundY) > 0.15) {
        ch.spawn[1] = groundY;
        fixes.push({ code: 'FIX-FLOAT-01', file: 'data/recipe_baked.json', detail: `grounded char '${ch.id}' spawn to ground_y=${groundY}` });
        changed = true;
      }
    }
  }

  if (changed && apply) {
    writeFileSync(bakedPath, JSON.stringify(baked, null, 2) + '\n', 'utf8');
  }
  return fixes;
}

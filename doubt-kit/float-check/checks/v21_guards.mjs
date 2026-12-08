// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * Wishsmith Doubt-Kit v2.1 — Clean-Room, Spatial & Publishing Safety Guards
 *
 * Modular guards & deterministic autofixers:
 *   1. `FC-VOXEL-750MM-01`: Audits `voxel_survival` blueprints/entities so structural X/Z
 *      coordinates snap cleanly to `0.75 m` (`750 mm`) increments (+ `snap750mm` autofixer).
 *   2. `FC-TSCN-FORMAT-01`: Audits Godot 4 `.tscn` text for:
 *        (a) non-root `[node ...]` blocks missing `parent="..."`
 *        (b) `[ext_resource ... path="..."]` missing mandatory `res://` prefix
 *      (+ deterministic `fixTscnFormat` autofixer preserving `[gd_scene ... uid="uid://..."]`).
 *   3. `FC-YOUTUBE-SAFETY-01`: Audits Metastream / publishing config JSON or JS objects to block
 *      unattended `privacyStatus: "public"`, missing boolean `selfDeclaredMadeForKids`, or embedded
 *      Google OAuth client secrets.
 *   4. `FC-INDIE-DEVLEAK-01`: Audits commercial export files (`dist/`) to block unstripped
 *      localhost debug endpoints (`127.0.0.1:8090`, `:8787`, `:8790`, `:18080`).
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, extname, join, relative, resolve } from 'node:path';

export const VOXEL_GRID_M = 0.75;

const OAUTH_SECRET_PREFIX = 'GOC' + 'SPX-';
const OAUTH_SECRET_RX = new RegExp(OAUTH_SECRET_PREFIX + '[A-Za-z0-9_-]*');

const NON_STRUCTURAL_ROLE_RX =
  /^(?:player|npc|mob|enemy|monster|boss|animal|creature|critter|companion|mentor|character|char|pickup|item|loot|drop|projectile|bullet|particle|fx|vfx|camera|light|sun|sky|spawner_mob|fauna)$/i;

const STRUCTURAL_CONTAINERS = new Set([
  'blocks',
  'structures',
  'voxels',
  'landmarks',
  'walls',
  'foundations',
  'pillars',
  'floors',
  'roofs',
]);

const ENTITY_CONTAINERS = [
  'entities',
  'blocks',
  'structures',
  'voxels',
  'placements',
  'props',
  'landmarks',
  'walls',
  'foundations',
  'pillars',
  'floors',
  'roofs',
];

const COORD_KEYS = ['position', 'pos', 'at', 'origin', 'coords'];

function snapScalar750mm(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return value;
  const snapped = Number((Math.round(value / VOXEL_GRID_M) * VOXEL_GRID_M).toFixed(4));
  return Object.is(snapped, -0) ? 0 : snapped;
}

export function isSnapped750mm(value, eps = 1e-4) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return false;
  const snapped = Math.round(value / VOXEL_GRID_M) * VOXEL_GRID_M;
  return Math.abs(value - snapped) <= eps;
}

export function isVoxelSurvivalObject(obj, fileRel = '') {
  if (/voxel[_-]?survival/i.test(String(fileRel || ''))) return true;
  if (!obj || typeof obj !== 'object') return false;
  const candidates = [
    obj.genre,
    obj.genre_style,
    obj.kit,
    obj.template,
    obj.mode,
    obj.kind,
    obj.blueprint_type,
    obj.schema,
    obj.game?.genre,
    obj.game?.genre_style,
    obj.technique_kit?.kind,
  ];
  return candidates.some((v) => typeof v === 'string' && /voxel[_-]?survival/i.test(v));
}

export function isVoxelStructuralEntity(entity, containerKey = 'entities') {
  if (!entity || typeof entity !== 'object') return false;
  if (entity.structural === false || entity.allow_offgrid === true) return false;
  if (entity.structural === true) return true;
  if (STRUCTURAL_CONTAINERS.has(containerKey)) return true;
  const roleTag = String(entity.role || entity.category || entity.kind || entity.type || '').trim();
  if (roleTag && NON_STRUCTURAL_ROLE_RX.test(roleTag)) return false;
  return true;
}

function extractEntityXZ(entity) {
  if (!entity || typeof entity !== 'object') return null;
  for (const key of COORD_KEYS) {
    const val = entity[key];
    if (Array.isArray(val)) {
      if (val.length >= 3 && typeof val[0] === 'number' && typeof val[2] === 'number') {
        return { kind: 'tuple3', key, x: val[0], y: val[1], z: val[2] };
      }
      if (val.length === 2 && typeof val[0] === 'number' && typeof val[1] === 'number') {
        return { kind: 'tuple2', key, x: val[0], z: val[1] };
      }
    } else if (val && typeof val === 'object' && typeof val.x === 'number' && typeof val.z === 'number') {
      return { kind: 'obj', key, x: val.x, y: val.y, z: val.z };
    }
  }
  if (typeof entity.x === 'number' && typeof entity.z === 'number') {
    return { kind: 'direct', key: null, x: entity.x, y: entity.y, z: entity.z };
  }
  return null;
}

function applySnappedXZ(clone, coordInfo) {
  const sx = snapScalar750mm(coordInfo.x);
  const sz = snapScalar750mm(coordInfo.z);
  if (coordInfo.kind === 'tuple3') {
    const nextArr = [...clone[coordInfo.key]];
    nextArr[0] = sx;
    nextArr[2] = sz;
    clone[coordInfo.key] = nextArr;
  } else if (coordInfo.kind === 'tuple2') {
    clone[coordInfo.key] = [sx, sz];
  } else if (coordInfo.kind === 'obj') {
    clone[coordInfo.key] = { ...clone[coordInfo.key], x: sx, z: sz };
  } else if (coordInfo.kind === 'direct') {
    clone.x = sx;
    clone.z = sz;
  }
  return { sx, sz };
}

function hasBlueprintContainers(obj) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return false;
  if (ENTITY_CONTAINERS.some((k) => Array.isArray(obj[k]))) return true;
  if (Array.isArray(obj.blueprints) || Array.isArray(obj.towns) || Array.isArray(obj.rooms)) return true;
  return false;
}

/**
 * Deterministic 750 mm (0.75 m) X/Z grid snapper.
 * Supports scalar numbers, `[x, z]` / `[x, y, z]` tuples, single entity objects,
 * entity arrays, or full `voxel_survival` blueprint/recipe objects (non-mutating).
 */
export function snap750mm(input) {
  if (typeof input === 'number') {
    return snapScalar750mm(input);
  }
  if (Array.isArray(input)) {
    if (input.length === 2 && input.every((v) => typeof v === 'number')) {
      return [snapScalar750mm(input[0]), snapScalar750mm(input[1])];
    }
    if (input.length === 3 && input.every((v) => typeof v === 'number')) {
      return [snapScalar750mm(input[0]), input[1], snapScalar750mm(input[2])];
    }
    return input.map((item) => {
      if (!item || typeof item !== 'object') return item;
      const cloned = structuredClone(item);
      if (isVoxelStructuralEntity(cloned, 'entities')) {
        const coords = extractEntityXZ(cloned);
        if (coords) applySnappedXZ(cloned, coords);
      }
      return cloned;
    });
  }
  if (input && typeof input === 'object') {
    const cloned = structuredClone(input);
    if (!hasBlueprintContainers(cloned)) {
      if (isVoxelStructuralEntity(cloned, 'entities')) {
        const coords = extractEntityXZ(cloned);
        if (coords) applySnappedXZ(cloned, coords);
      }
      return cloned;
    }
    for (const key of ENTITY_CONTAINERS) {
      if (!Array.isArray(cloned[key])) continue;
      for (const ent of cloned[key]) {
        if (isVoxelStructuralEntity(ent, key)) {
          const coords = extractEntityXZ(ent);
          if (coords) applySnappedXZ(ent, coords);
        }
      }
    }
    if (Array.isArray(cloned.blueprints)) {
      cloned.blueprints = cloned.blueprints.map((bp) => snap750mm(bp));
    }
    if (Array.isArray(cloned.towns)) {
      for (const town of cloned.towns) {
        if (Array.isArray(town?.landmarks)) {
          for (const lm of town.landmarks) {
            if (isVoxelStructuralEntity(lm, 'landmarks')) {
              const coords = extractEntityXZ(lm);
              if (coords) applySnappedXZ(lm, coords);
            }
          }
        }
      }
    }
    if (Array.isArray(cloned.rooms)) {
      for (const room of cloned.rooms) {
        if (Array.isArray(room?.props)) {
          for (const pr of room.props) {
            if (isVoxelStructuralEntity(pr, 'props')) {
              const coords = extractEntityXZ(pr);
              if (coords) applySnappedXZ(pr, coords);
            }
          }
        }
      }
    }
    return cloned;
  }
  return input;
}

/**
 * `FC-VOXEL-750MM-01`: Audits `voxel_survival` blueprints/entities to verify structural
 * X/Z coordinates snap cleanly to `0.75 m` (`750 mm`) increments.
 */
export function checkVoxel750mm(input, opts = {}) {
  const fileRel = opts.file || 'voxel_survival.blueprint.json';
  const eps = typeof opts.eps === 'number' ? opts.eps : 1e-4;
  const findings = [];

  let target = input;
  if (typeof input === 'string') {
    try {
      target = JSON.parse(input);
    } catch (err) {
      findings.push({
        severity: 'error',
        code: 'FC-ASSET-01',
        file: fileRel,
        detail: `invalid JSON in voxel_survival blueprint: ${err.message}`,
        autoFixable: false,
      });
      return { ok: false, findings };
    }
  }

  const inspectEntity = (ent, idx, containerKey) => {
    if (!isVoxelStructuralEntity(ent, containerKey)) return;
    const coords = extractEntityXZ(ent);
    if (!coords) return;
    const xOk = isSnapped750mm(coords.x, eps);
    const zOk = isSnapped750mm(coords.z, eps);
    if (!xOk || !zOk) {
      const entityId = String(ent.id || ent.name || `${containerKey}[${idx}]`);
      const snappedX = snapScalar750mm(coords.x);
      const snappedZ = snapScalar750mm(coords.z);
      findings.push({
        severity: 'error',
        code: 'FC-VOXEL-750MM-01',
        file: fileRel,
        detail: `voxel_survival structural entity '${entityId}' X/Z (${coords.x}, ${coords.z}) is off the 0.75m (750mm) grid; snap750mm -> (${snappedX}, ${snappedZ})`,
        autoFixable: true,
        entityId,
        x: coords.x,
        z: coords.z,
        snappedX,
        snappedZ,
      });
    }
  };

  const inspectBlueprintObj = (obj) => {
    if (!obj || typeof obj !== 'object') return;
    if (Array.isArray(obj)) {
      obj.forEach((ent, idx) => inspectEntity(ent, idx, 'entities'));
      return;
    }
    if (!hasBlueprintContainers(obj)) {
      inspectEntity(obj, 0, 'entities');
      return;
    }
    for (const key of ENTITY_CONTAINERS) {
      if (Array.isArray(obj[key])) {
        obj[key].forEach((ent, idx) => inspectEntity(ent, idx, key));
      }
    }
    if (Array.isArray(obj.blueprints)) {
      for (const bp of obj.blueprints) inspectBlueprintObj(bp);
    }
    if (Array.isArray(obj.towns)) {
      for (const town of obj.towns) {
        if (Array.isArray(town?.landmarks)) {
          town.landmarks.forEach((lm, idx) => inspectEntity(lm, idx, 'landmarks'));
        }
      }
    }
    if (Array.isArray(obj.rooms)) {
      for (const room of obj.rooms) {
        if (Array.isArray(room?.props)) {
          room.props.forEach((pr, idx) => inspectEntity(pr, idx, 'props'));
        }
      }
    }
  };

  inspectBlueprintObj(target);
  return { ok: findings.length === 0, findings };
}

export function normalizeGodotResPath(rawPath) {
  const trimmed = String(rawPath || '').trim();
  if (trimmed.startsWith('res://')) return trimmed;
  const cleaned = trimmed
    .replace(/^res:\/*/i, '')
    .replace(/^(?:\.\/|\/|\\)+/, '')
    .replace(/\\/g, '/');
  return `res://${cleaned}`;
}

/**
 * `FC-TSCN-FORMAT-01`: Audits Godot 4 `.tscn` text for:
 *   (a) non-root `[node ...]` blocks missing `parent="..."`
 *   (b) `[ext_resource ... path="..."]` missing mandatory `res://` prefix
 */
export function checkTscnFormat(tscnText, fileRel = 'scenes/main.tscn') {
  const findings = [];
  const lines = String(tscnText || '').split(/\r?\n/);
  let seenRootNode = false;

  lines.forEach((rawLine, idx) => {
    const line = rawLine.trim();
    const ln = idx + 1;
    if (!line || line.startsWith(';')) return;

    if (/^\[ext_resource\s/.test(line) && line.endsWith(']')) {
      const pm = line.match(/\bpath\s*=\s*"([^"]*)"/) || line.match(/\bpath\s*=\s*([^"\s\]]+)/);
      if (pm) {
        const rawPath = pm[1];
        if (!rawPath.startsWith('res://')) {
          const suggestedPath = normalizeGodotResPath(rawPath);
          findings.push({
            severity: 'error',
            code: 'FC-TSCN-FORMAT-01',
            file: `${fileRel}:${ln}`,
            detail: `[ext_resource] path="${rawPath}" is missing mandatory 'res://' prefix (expected "${suggestedPath}")`,
            autoFixable: true,
            fileRel,
            line: ln,
            defect: 'missing_res_prefix',
            rawPath,
            suggestedPath,
          });
        }
      }
      return;
    }

    if (/^\[node\s/.test(line) && line.endsWith(']')) {
      if (!seenRootNode) {
        seenRootNode = true;
        return;
      }
      if (!/\bparent\s*=/.test(line)) {
        const nm = line.match(/\bname\s*=\s*(?:"([^"]+)"|([^\s\]]+))/);
        const nodeName = nm ? nm[1] || nm[2] : '';
        findings.push({
          severity: 'error',
          code: 'FC-TSCN-FORMAT-01',
          file: `${fileRel}:${ln}`,
          detail: `non-root [node${nodeName ? ` name="${nodeName}"` : ''}] block is missing mandatory parent="..." attribute`,
          autoFixable: true,
          fileRel,
          line: ln,
          defect: 'missing_node_parent',
        });
      }
    }
  });

  return { ok: findings.length === 0, findings };
}

/**
 * Deterministic `.tscn` autofixer for `FC-TSCN-FORMAT-01`.
 * Repairs missing `parent="..."` on non-root `[node ...]` headers and missing `res://`
 * on `[ext_resource ... path="..."]` while strictly preserving `[gd_scene ... uid="uid://..."]`.
 */
export function fixTscnFormat(tscnText, fileRel = 'scenes/main.tscn') {
  const src = String(tscnText || '');
  const eol = src.includes('\r\n') ? '\r\n' : '\n';
  const lines = src.split(/\r?\n/);
  const fixes = [];
  let seenRootNode = false;

  const outLines = lines.map((rawLine, idx) => {
    const trimmed = rawLine.trim();
    const ln = idx + 1;
    if (!trimmed || trimmed.startsWith(';') || trimmed.startsWith('[gd_scene')) {
      return rawLine;
    }

    if (/^\[ext_resource\s/.test(trimmed) && trimmed.endsWith(']')) {
      const quotedMatch = rawLine.match(/\bpath\s*=\s*"([^"]*)"/);
      const unquotedMatch = !quotedMatch ? rawLine.match(/\bpath\s*=\s*([^"\s\]]+)/) : null;
      const pm = quotedMatch || unquotedMatch;
      if (pm && !pm[1].startsWith('res://')) {
        const fixedPath = normalizeGodotResPath(pm[1]);
        const nextLine = quotedMatch
          ? rawLine.replace(/\bpath\s*=\s*"[^"]*"/, `path="${fixedPath}"`)
          : rawLine.replace(/\bpath\s*=\s*[^"\s\]]+/, `path="${fixedPath}"`);
        fixes.push({
          code: 'FIX-TSCN-FORMAT-01',
          file: `${fileRel}:${ln}`,
          detail: `normalized [ext_resource] path "${pm[1]}" -> "${fixedPath}"`,
        });
        return nextLine;
      }
      return rawLine;
    }

    if (/^\[node\s/.test(trimmed) && trimmed.endsWith(']')) {
      if (!seenRootNode) {
        seenRootNode = true;
        return rawLine;
      }
      if (!/\bparent\s*=/.test(trimmed)) {
        let nextLine;
        if (/\btype\s*=\s*(?:"[^"]*"|[^\s\]]+)/.test(rawLine)) {
          nextLine = rawLine.replace(/(\btype\s*=\s*(?:"[^"]*"|[^\s\]]+))/, '$1 parent="."');
        } else if (/\bname\s*=\s*(?:"[^"]*"|[^\s\]]+)/.test(rawLine)) {
          nextLine = rawLine.replace(/(\bname\s*=\s*(?:"[^"]*"|[^\s\]]+))/, '$1 parent="."');
        } else {
          nextLine = rawLine.replace(/\](\s*)$/, ' parent="."]$1');
        }
        fixes.push({
          code: 'FIX-TSCN-FORMAT-01',
          file: `${fileRel}:${ln}`,
          detail: 'added missing parent="." on non-root [node] block',
        });
        return nextLine;
      }
    }

    return rawLine;
  });

  return {
    text: outLines.join(eol),
    changed: fixes.length > 0,
    fixes,
  };
}

export function autofixTscnFormatText(tscnText, fileRel = 'scenes/main.tscn') {
  return fixTscnFormat(tscnText, fileRel).text;
}

export function isPublishingConfigCandidate(objOrText, fileRel = '') {
  const rel = String(fileRel || '');
  if (/(?:metastream|youtube|yt[-_]?publish|publish[-_]?config|upload[-_]?config)/i.test(rel)) {
    return true;
  }
  if (typeof objOrText === 'string') {
    return /\b(?:privacyStatus|selfDeclaredMadeForKids|metastream|youtubeUpload|googleapis\.com\/upload\/youtube|videos\.insert)\b/.test(
      objOrText,
    );
  }
  if (objOrText && typeof objOrText === 'object') {
    const serialized = JSON.stringify(objOrText);
    return /"(?:privacyStatus|selfDeclaredMadeForKids|metastream|youtubeUpload)"/.test(serialized);
  }
  return false;
}

function auditYoutubeObject(rootObj, fileRel, findings) {
  const privacyValues = [];
  const kidsValues = [];
  let hasOauthSecret = false;

  const visit = (node) => {
    if (typeof node === 'string') {
      if (OAUTH_SECRET_RX.test(node)) hasOauthSecret = true;
      return;
    }
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      for (const item of node) visit(item);
      return;
    }
    for (const [k, v] of Object.entries(node)) {
      if (OAUTH_SECRET_RX.test(k) || (typeof v === 'string' && OAUTH_SECRET_RX.test(v))) {
        hasOauthSecret = true;
      }
      if (k === 'privacyStatus' || k === 'privacy_status') {
        privacyValues.push(v);
      }
      if (k === 'selfDeclaredMadeForKids') {
        kidsValues.push(v);
      }
      if (v && typeof v === 'object') {
        visit(v);
      }
    }
  };

  visit(rootObj);

  if (hasOauthSecret) {
    findings.push({
      severity: 'error',
      code: 'FC-YOUTUBE-SAFETY-01',
      file: fileRel,
      detail: `embedded Google OAuth client secret (${OAUTH_SECRET_PREFIX}*) detected in publishing config; load OAuth secrets from runtime environment/secret manager`,
      autoFixable: false,
      defect: 'embedded_oauth_secret',
    });
  }

  for (const pv of privacyValues) {
    if (typeof pv === 'string' && pv.trim().toLowerCase() === 'public') {
      findings.push({
        severity: 'error',
        code: 'FC-YOUTUBE-SAFETY-01',
        file: fileRel,
        detail: 'unattended privacyStatus="public" is blocked in Metastream/YouTube publishing config (must default to "private" or "unlisted")',
        autoFixable: false,
        defect: 'unattended_public_privacy',
      });
      break;
    }
  }

  if (kidsValues.length === 0 || !kidsValues.every((v) => typeof v === 'boolean')) {
    findings.push({
      severity: 'error',
      code: 'FC-YOUTUBE-SAFETY-01',
      file: fileRel,
      detail: 'publishing config is missing mandatory boolean selfDeclaredMadeForKids (explicit true or false required)',
      autoFixable: false,
      defect: 'missing_boolean_made_for_kids',
    });
  }
}

function stripJsComments(src) {
  return String(src || '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '');
}

/**
 * `FC-YOUTUBE-SAFETY-01`: Audits Metastream / publishing config JSON or JS objects
 * (or raw JSON/JS config source text) to block:
 *   1. Unattended `privacyStatus: "public"`
 *   2. Missing boolean `selfDeclaredMadeForKids`
 *   3. Embedded `GOCSPX-` OAuth client secrets
 */
export function checkYoutubeSafety(input, opts = {}) {
  const fileRel = typeof opts === 'string' ? opts : opts.file || 'publishing.config.json';
  const findings = [];

  if (input && typeof input === 'object') {
    auditYoutubeObject(input, fileRel, findings);
    return { ok: findings.length === 0, findings };
  }

  const rawText = String(input ?? '');
  const trimmed = rawText.trim();

  // Try JSON parse first
  if (trimmed.startsWith('{') || trimmed.startsWith('[') || fileRel.toLowerCase().endsWith('.json')) {
    try {
      const parsed = JSON.parse(rawText);
      auditYoutubeObject(parsed, fileRel, findings);
      return { ok: findings.length === 0, findings };
    } catch {
      // Fall through to JS source text parser if not strict JSON (e.g. JS object literal module)
    }
  }

  if (OAUTH_SECRET_RX.test(rawText)) {
    findings.push({
      severity: 'error',
      code: 'FC-YOUTUBE-SAFETY-01',
      file: fileRel,
      detail: `embedded Google OAuth client secret (${OAUTH_SECRET_PREFIX}*) detected in publishing config; load OAuth secrets from runtime environment/secret manager`,
      autoFixable: false,
      defect: 'embedded_oauth_secret',
    });
  }

  const codeOnly = stripJsComments(rawText);
  if (/\b(?:privacyStatus|privacy_status)\s*:\s*['"`]public['"`]/i.test(codeOnly)) {
    findings.push({
      severity: 'error',
      code: 'FC-YOUTUBE-SAFETY-01',
      file: fileRel,
      detail: 'unattended privacyStatus="public" is blocked in Metastream/YouTube publishing config (must default to "private" or "unlisted")',
      autoFixable: false,
      defect: 'unattended_public_privacy',
    });
  }

  const hasValidBooleanKids = /\bselfDeclaredMadeForKids\s*:\s*(?:true|false)\b/.test(codeOnly);
  const hasNonBooleanKids = /\bselfDeclaredMadeForKids\s*:\s*(?!true\b|false\b)\S+/.test(codeOnly);
  if (!hasValidBooleanKids || hasNonBooleanKids) {
    findings.push({
      severity: 'error',
      code: 'FC-YOUTUBE-SAFETY-01',
      file: fileRel,
      detail: 'publishing config is missing mandatory boolean selfDeclaredMadeForKids (explicit true or false required)',
      autoFixable: false,
      defect: 'missing_boolean_made_for_kids',
    });
  }

  return { ok: findings.length === 0, findings };
}

const DIST_TEXT_EXTS = new Set([
  '.html',
  '.htm',
  '.js',
  '.mjs',
  '.cjs',
  '.css',
  '.json',
  '.cfg',
  '.ini',
  '.toml',
  '.yaml',
  '.yml',
  '.xml',
  '.txt',
  '.gd',
  '.tscn',
  '.tres',
  '.map',
  '.svg',
]);

// Matches unstripped localhost / debug port endpoints in commercial dist/ bundles:
//   127.0.0.1:8090 | localhost:8090 | :8090 | :8787 | :8790 | :18080
const DEVLEAK_ENDPOINT_RX =
  /(?:(?:https?|wss?):\/\/)?(?:127\.0\.0\.1|localhost|0\.0\.0\.0|\[::1\]):(?:8090|8787|8790|18080)\b|(?:^|(?<=['"`\s=/])):(?:8090|8787|8790|18080)(?=\b|\/|['"`])/g;

const DEVLEAK_BINARY_HOST_RX =
  /(?:(?:https?|wss?):\/\/)?(?:127\.0\.0\.1|localhost|0\.0\.0\.0):(?:8090|8787|8790|18080)\b/g;

function walkDistFiles(dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (e.name === '.git' || e.name === 'node_modules') continue;
    const full = join(dir, e.name);
    if (e.isDirectory()) walkDistFiles(full, out);
    else out.push(full);
  }
  return out;
}

export function checkIndieDevLeakText(text, fileRel = 'dist/bundle.js') {
  const findings = [];
  const lines = String(text || '').split(/\r?\n/);
  lines.forEach((line, idx) => {
    DEVLEAK_ENDPOINT_RX.lastIndex = 0;
    const m = DEVLEAK_ENDPOINT_RX.exec(line);
    if (m) {
      findings.push({
        severity: 'error',
        code: 'FC-INDIE-DEVLEAK-01',
        file: `${fileRel}:${idx + 1}`,
        detail: `unstripped localhost debug endpoint '${m[0].trim()}' found in commercial export '${fileRel}'`,
        autoFixable: false,
        endpoint: m[0].trim(),
        line: idx + 1,
      });
    }
  });
  return { ok: findings.length === 0, findings };
}

/**
 * `FC-INDIE-DEVLEAK-01`: Audits commercial export files (`dist/`) to block unstripped
 * localhost debug endpoints (`127.0.0.1:8090`, `:8787`, `:8790`, `:18080`).
 *
 * Accepts either a project root containing `dist/`, a `dist/` directory path directly,
 * or `{ text, file }` for in-memory bundle auditing.
 */
export function checkIndieDevLeak(targetDirOrPayload, opts = {}) {
  if (typeof targetDirOrPayload === 'string' && opts.asText) {
    return checkIndieDevLeakText(targetDirOrPayload, opts.file || 'dist/bundle.js');
  }
  if (targetDirOrPayload && typeof targetDirOrPayload === 'object' && typeof targetDirOrPayload.text === 'string') {
    return checkIndieDevLeakText(targetDirOrPayload.text, targetDirOrPayload.file || 'dist/bundle.js');
  }

  const absTarget = resolve(String(targetDirOrPayload || '.'));
  const findings = [];
  let filesChecked = 0;

  const isDirectDist = basename(absTarget).toLowerCase() === 'dist';
  const distDir = isDirectDist ? absTarget : join(absTarget, 'dist');
  const relBase = isDirectDist ? resolve(absTarget, '..') : absTarget;

  if (!existsSync(distDir)) {
    return { ok: true, findings, stats: { filesChecked: 0 } };
  }

  for (const full of walkDistFiles(distDir)) {
    const ext = extname(full).toLowerCase();
    const rel = relative(relBase, full).replace(/\\/g, '/');
    if (DIST_TEXT_EXTS.has(ext) || ext === '') {
      filesChecked++;
      let txt;
      try {
        txt = readFileSync(full, 'utf8');
      } catch {
        continue;
      }
      const res = checkIndieDevLeakText(txt, rel);
      findings.push(...res.findings);
    } else if (ext === '.pck') {
      filesChecked++;
      let raw;
      try {
        raw = readFileSync(full).toString('latin1');
      } catch {
        continue;
      }
      DEVLEAK_BINARY_HOST_RX.lastIndex = 0;
      const m = DEVLEAK_BINARY_HOST_RX.exec(raw);
      if (m) {
        findings.push({
          severity: 'error',
          code: 'FC-INDIE-DEVLEAK-01',
          file: rel,
          detail: `unstripped localhost debug endpoint '${m[0]}' embedded in commercial export pack '${rel}'`,
          autoFixable: false,
          endpoint: m[0],
        });
      }
    }
  }

  return { ok: findings.length === 0, findings, stats: { filesChecked } };
}

/**
 * Audits a project directory for v2.1 cross-cutting JSON/JS config & commercial `dist/` guards:
 *   - `FC-VOXEL-750MM-01` on `voxel_survival` JSON blueprints/recipes
 *   - `FC-YOUTUBE-SAFETY-01` on Metastream / YouTube publishing JSON/JS configs + OAuth secret leaks
 *   - `FC-INDIE-DEVLEAK-01` on `dist/` commercial export bundles
 */
export function runV21ProjectChecks(projectDir) {
  const absDir = resolve(projectDir);
  const findings = [];

  const skipDirs = new Set([
    '.git',
    '.godot',
    '.wishsmith-cache',
    'node_modules',
    'Library',
    'Temp',
    'Obj',
    'Logs',
  ]);

  const walk = (dir, out = []) => {
    if (!existsSync(dir)) return out;
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      if (skipDirs.has(e.name)) continue;
      const full = join(dir, e.name);
      if (e.isDirectory()) {
        if (e.name.toLowerCase() === 'dist') continue; // audited dedicatedly below via checkIndieDevLeak
        walk(full, out);
      } else {
        out.push(full);
      }
    }
    return out;
  };

  for (const full of walk(absDir)) {
    const rel = relative(absDir, full).replace(/\\/g, '/');
    const lower = rel.toLowerCase();

    if (lower.endsWith('.json')) {
      let raw;
      let parsed;
      try {
        raw = readFileSync(full, 'utf8');
        if (!raw.trim()) continue;
        parsed = JSON.parse(raw);
      } catch {
        continue;
      }

      if (isVoxelSurvivalObject(parsed, rel)) {
        const voxRes = checkVoxel750mm(parsed, { file: rel });
        findings.push(...voxRes.findings);
      }

      if (isPublishingConfigCandidate(parsed, rel)) {
        const ytRes = checkYoutubeSafety(parsed, { file: rel });
        findings.push(...ytRes.findings);
      } else if (OAUTH_SECRET_RX.test(raw)) {
        findings.push({
          severity: 'error',
          code: 'FC-YOUTUBE-SAFETY-01',
          file: rel,
          detail: `embedded Google OAuth client secret (${OAUTH_SECRET_PREFIX}*) detected in '${rel}'`,
          autoFixable: false,
          defect: 'embedded_oauth_secret',
        });
      }
      continue;
    }

    if (lower.endsWith('.js') || lower.endsWith('.mjs') || lower.endsWith('.cjs')) {
      let raw;
      try {
        raw = readFileSync(full, 'utf8');
      } catch {
        continue;
      }
      if (isPublishingConfigCandidate(raw, rel)) {
        const ytRes = checkYoutubeSafety(raw, { file: rel });
        findings.push(...ytRes.findings);
      } else if (OAUTH_SECRET_RX.test(raw)) {
        findings.push({
          severity: 'error',
          code: 'FC-YOUTUBE-SAFETY-01',
          file: rel,
          detail: `embedded Google OAuth client secret (${OAUTH_SECRET_PREFIX}*) detected in '${rel}'`,
          autoFixable: false,
          defect: 'embedded_oauth_secret',
        });
      }
      continue;
    }

    if (lower.endsWith('.gd') || lower.endsWith('.cfg') || lower.endsWith('.html')) {
      let raw;
      try {
        raw = readFileSync(full, 'utf8');
      } catch {
        continue;
      }
      if (OAUTH_SECRET_RX.test(raw)) {
        findings.push({
          severity: 'error',
          code: 'FC-YOUTUBE-SAFETY-01',
          file: rel,
          detail: `embedded Google OAuth client secret (${OAUTH_SECRET_PREFIX}*) detected in '${rel}'`,
          autoFixable: false,
          defect: 'embedded_oauth_secret',
        });
      }
    }
  }

  const distRes = checkIndieDevLeak(absDir);
  findings.push(...distRes.findings);

  return { ok: findings.length === 0, findings };
}

/**
 * Deterministic project-level autofixer for `voxel_survival` JSON blueprints (`FC-VOXEL-750MM-01`).
 */
export function fixVoxelBlueprintsInProject(projectDir, apply = false) {
  const absDir = resolve(projectDir);
  const fixes = [];
  const skipDirs = new Set(['.git', '.godot', '.wishsmith-cache', 'node_modules', 'dist']);

  const walk = (dir, out = []) => {
    if (!existsSync(dir)) return out;
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      if (skipDirs.has(e.name)) continue;
      const full = join(dir, e.name);
      if (e.isDirectory()) walk(full, out);
      else if (e.name.toLowerCase().endsWith('.json')) out.push(full);
    }
    return out;
  };

  for (const full of walk(absDir)) {
    const rel = relative(absDir, full).replace(/\\/g, '/');
    let parsed;
    try {
      const raw = readFileSync(full, 'utf8');
      if (!raw.trim()) continue;
      parsed = JSON.parse(raw);
    } catch {
      continue;
    }
    if (!isVoxelSurvivalObject(parsed, rel)) continue;
    const checkBefore = checkVoxel750mm(parsed, { file: rel });
    if (checkBefore.ok) continue;

    const snapped = snap750mm(parsed);
    for (const f of checkBefore.findings) {
      if (f.code === 'FC-VOXEL-750MM-01') {
        fixes.push({
          code: 'FIX-VOXEL-750MM-01',
          file: rel,
          detail: `snapped '${f.entityId}' X/Z (${f.x}, ${f.z}) -> (${f.snappedX}, ${f.snappedZ}) on 750mm grid`,
        });
      }
    }
    if (apply) {
      writeFileSync(full, `${JSON.stringify(snapped, null, 2)}\n`, 'utf8');
    }
  }

  return fixes;
}

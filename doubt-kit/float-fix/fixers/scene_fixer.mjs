// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR Apache-2.0
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fixTscnFormat, parseTransform3D, parseTscn, parseVec2, parseVec3, walkFiles } from '../../float-check/checks/static_checks.mjs';

function estimateMeshBox(sub) {
  if (!sub) return { halfH: 0.5, size: [1, 1, 1] };
  const t = sub.attrs.type;
  if (t === 'BoxMesh' || t === 'BoxShape3D') {
    const sz = parseVec3(sub.props.size) || [1, 1, 1];
    return { halfH: sz[1] * 0.5, size: sz };
  }
  if (t === 'CylinderMesh' || t === 'CapsuleMesh') {
    const h = sub.props.height !== undefined ? Number(sub.props.height) : 2.0;
    const r =
      sub.props.bottom_radius !== undefined
        ? Number(sub.props.bottom_radius)
        : sub.props.radius !== undefined
          ? Number(sub.props.radius)
          : 0.5;
    const vh = Number.isFinite(h) ? h : 2.0;
    const vr = Number.isFinite(r) ? r : 0.5;
    return { halfH: vh * 0.5, size: [vr * 2, vh, vr * 2] };
  }
  if (t === 'SphereMesh') {
    const r = sub.props.radius !== undefined ? Number(sub.props.radius) : 0.5;
    const vr = Number.isFinite(r) ? r : 0.5;
    return { halfH: vr, size: [vr * 2, vr * 2, vr * 2] };
  }
  if (t === 'PlaneMesh') {
    const p2 = parseVec2(sub.props.size) || [2, 2];
    return { halfH: 0.0, size: [p2[0], 0.0, p2[1]] };
  }
  return { halfH: 0.5, size: [1, 1, 1] };
}

function splitTscnBlocks(text) {
  const lines = text.split(/\r?\n/);
  const blocks = [];
  let cur = { header: null, lines: [] };
  for (const line of lines) {
    if (line.trim().startsWith('[') && line.trim().endsWith(']')) {
      if (cur.header !== null || cur.lines.length > 0) blocks.push(cur);
      cur = { header: line.trim(), lines: [line] };
    } else {
      cur.lines.push(line);
    }
  }
  if (cur.header !== null || cur.lines.length > 0) blocks.push(cur);
  return blocks;
}

function replaceTransformOriginY(tfStr, newY) {
  const m = String(tfStr || '').match(/Transform3D\(([^)]+)\)/);
  if (!m) return null;
  const nums = m[1].split(',').map((s) => Number(s.trim()));
  if (nums.length !== 12 || nums.some((n) => !Number.isFinite(n))) return null;
  nums[10] = Number(newY);
  return `Transform3D(${nums.join(', ')})`;
}

function repairTransformScalePreservingRotation(tfStr) {
  const m = String(tfStr || '').match(/Transform3D\(([^)]+)\)/);
  if (!m) return null;
  const nums = m[1].split(',').map((s) => Number(s.trim()));
  if (nums.length !== 12 || nums.some((n) => !Number.isFinite(n))) return null;
  const [xx, xy, xz, yx, yy, yz, zx, zy, zz, ox, oy, oz] = nums;
  const sx = Math.hypot(xx, yx, zx);
  const sy = Math.hypot(xy, yy, zy);
  const sz = Math.hypot(xz, yz, zz);
  const det = xx * (yy * zz - yz * zy) - xy * (yx * zz - yz * zx) + xz * (yx * zy - yy * zx);
  if (sx < 0.001 || sy < 0.001 || sz < 0.001) {
    // Column collapsed: restore unit basis preserving any non-degenerate columns
    const c0 = sx >= 0.001 ? [xx / sx, yx / sx, zx / sx] : [1, 0, 0];
    const c1 = sy >= 0.001 ? [xy / sy, yy / sy, zy / sy] : [0, 1, 0];
    const c2 = sz >= 0.001 ? [xz / sz, yz / sz, zz / sz] : [0, 0, 1];
    const fixed = [c0[0], c1[0], c2[0], c0[1], c1[1], c2[1], c0[2], c1[2], c2[2], ox, oy, oz].map((v) => Number(v.toFixed(6)));
    return `Transform3D(${fixed.join(', ')})`;
  }
  if (det < -0.001) {
    // Flip first basis column to restore positive handedness while preserving rotation
    const fixed = [-xx, xy, xz, -yx, yy, yz, -zx, zy, zz, ox, oy, oz].map((v) => Number(v.toFixed(6)));
    return `Transform3D(${fixed.join(', ')})`;
  }
  return null;
}

function setOrReplaceProp(blockLines, key, valueStr) {
  const idx = blockLines.findIndex((l) => l.trim().startsWith(`${key} =`) || l.trim().startsWith(`${key}=`));
  if (idx !== -1) {
    blockLines[idx] = `${key} = ${valueStr}`;
  } else {
    let ins = blockLines.length;
    while (ins > 1 && blockLines[ins - 1].trim() === '') ins--;
    blockLines.splice(ins, 0, `${key} = ${valueStr}`);
  }
}

export function fixScenesInProject(absDir, groundY = 0.0, apply = false, opts = {}) {
  const fixes = [];

  // 00. FIX-TSCN-02: Repair YAML-style project.godot hallucinations (config_version: 5, [config] header, run/main_scene: "...")
  const projPath = join(absDir, 'project.godot');
  if (existsSync(projPath)) {
    const origProj = readFileSync(projPath, 'utf8');
    let nextProj = origProj;
    let projChanged = false;
    if (/^\s*\[config\]\s*$/m.test(nextProj)) {
      nextProj = nextProj.replace(/^\s*\[config\]\s*\r?\n?/gm, '');
      projChanged = true;
      fixes.push({ code: 'FIX-TSCN-02', file: 'project.godot', detail: 'removed invalid [config] section header above config_version' });
    }
    if (/^\s*\[general\]\s*\r?\n\s*config_version\s*[=:]\s*(\d+)/m.test(nextProj)) {
      nextProj = nextProj.replace(/^\s*\[general\]\s*\r?\n\s*config_version\s*[=:]\s*(\d+)\s*\r?\n?/m, '');
      nextProj = `config_version=5\n\n${nextProj.trimStart()}`;
      projChanged = true;
      fixes.push({ code: 'FIX-TSCN-03', file: 'project.godot', detail: 'hoisted config_version=5 out of [general] to top of project.godot' });
    }
    if (/^\s*config_version\s*:\s*(\d+)/m.test(nextProj)) {
      nextProj = nextProj.replace(/^\s*config_version\s*:\s*(\d+)/gm, 'config_version=$1');
      projChanged = true;
      fixes.push({ code: 'FIX-TSCN-02', file: 'project.godot', detail: 'repaired YAML config_version: 5 -> config_version=5' });
    }
    if (/^\s*(run\/main_scene|config\/name)\s*:\s*(.+)$/m.test(nextProj)) {
      nextProj = nextProj.replace(/^\s*(run\/main_scene|config\/name)\s*:\s*(.+)$/gm, (_, k, rawVal) => {
        const v = rawVal.trim();
        const quoted = v.startsWith('"') && v.endsWith('"') ? v : `"${v.replace(/^['"]|['"]$/g, '')}"`;
        return `${k}=${quoted}`;
      });
      projChanged = true;
      fixes.push({ code: 'FIX-TSCN-02', file: 'project.godot', detail: 'repaired YAML colon syntax in project.godot settings' });
    }
    if (projChanged && apply) {
      writeFileSync(projPath, nextProj, 'utf8');
    }
  }

  const files = walkFiles(absDir).filter((f) => f.endsWith('.tscn'));

  // Build map of runtime snap_delta_y telemetry from probe_report.json when available
  const snapByNodePath = new Map();
  for (const f of opts.probeFindings || []) {
    if ((f.code === 'FC-RT-FLOAT' || f.code === 'FC-RT-SUNK') && typeof f.snap_delta_y === 'number' && f.node_path) {
      snapByNodePath.set(String(f.node_path), f);
    }
  }

  const POOL_TO_PACKED = {
    PoolVector3Array: 'PackedVector3Array',
    PoolVector2Array: 'PackedVector2Array',
    PoolIntArray: 'PackedInt32Array',
    PoolRealArray: 'PackedFloat32Array',
    PoolStringArray: 'PackedStringArray',
    PoolColorArray: 'PackedColorArray',
    PoolByteArray: 'PackedByteArray',
  };

  for (const fullPath of files) {
    const rel = relative(absDir, fullPath).replace(/\\/g, '/');
    if (rel === 'dist' || rel.startsWith('dist/')) continue;
    let origText = readFileSync(fullPath, 'utf8');
    let preChanged = false;
    let hoistCounter = 1;

    // 00A. FIX-TSCN-FORMAT-01: Repair non-root [node] missing parent="..." and [ext_resource] missing res:// prefix (preserving [gd_scene ... uid="uid://..."])
    {
      const fmtFix = fixTscnFormat(origText, rel);
      if (fmtFix.changed) {
        origText = fmtFix.text;
        preChanged = true;
        fixes.push(...fmtFix.fixes);
      }
    }

    // 00B. FIX-TSCN-03: Repair TOML-style bare [node] blocks (devstral) & class-as-header [Camera3D name=...] (qwen3)
    {
      const rawPreBlocks = splitTscnBlocks(origText);
      let pre03Changed = false;
      let seenAnyNode03 = false;
      let tomlRootId = null;
      const tomlIdToName = new Map();
      const NODE_CLASSES_03 = new Set([
        'Node3D', 'Node2D', 'Node', 'Camera3D', 'Camera2D', 'StaticBody3D', 'CharacterBody3D',
        'RigidBody3D', 'Area3D', 'MeshInstance3D', 'CollisionShape3D', 'DirectionalLight3D',
        'WorldEnvironment', 'CanvasLayer', 'Control', 'Label', 'Sprite2D', 'CollisionShape2D',
      ]);

      for (const blk of rawPreBlocks) {
        const hdr = (blk.header || '').trim();
        if (hdr === '[node]') {
          let nName = null;
          let nType = null;
          let nParent = null;
          let nId = null;
          const keepBody = [];
          for (let li = 1; li < blk.lines.length; li++) {
            const l = blk.lines[li];
            const mName = l.match(/^\s*name\s*=\s*"?([^"\r\n]+?)"?\s*$/);
            const mType = l.match(/^\s*type\s*=\s*"?([^"\r\n]+?)"?\s*$/);
            const mParent = l.match(/^\s*parent\s*=\s*"?([^"\r\n]+?)"?\s*$/);
            const mId = l.match(/^\s*id\s*=\s*"?([^"\r\n]+?)"?\s*$/);
            if (mName) nName = mName[1].trim();
            else if (mType) nType = mType[1].trim();
            else if (mParent) nParent = mParent[1].trim();
            else if (mId) nId = mId[1].trim();
            else keepBody.push(l);
          }
          const finalName = nName || nId || nType || 'Node';
          const finalType = nType || 'Node3D';
          if (!seenAnyNode03 && !nParent) {
            tomlRootId = nId || finalName;
          }
          if (nId) tomlIdToName.set(nId, finalName);
          let resolvedParent = nParent;
          if (resolvedParent && tomlRootId && resolvedParent === tomlRootId) {
            resolvedParent = '.';
          } else if (resolvedParent && tomlIdToName.has(resolvedParent)) {
            resolvedParent = tomlIdToName.get(resolvedParent);
          }
          let newHdr = `[node name="${finalName}" type="${finalType}"`;
          if (resolvedParent) newHdr += ` parent="${resolvedParent}"`;
          else if (seenAnyNode03) newHdr += ' parent="."';
          newHdr += ']';
          seenAnyNode03 = true;
          blk.header = newHdr;
          blk.lines = [newHdr, ...keepBody];
          pre03Changed = true;
          fixes.push({ code: 'FIX-TSCN-03', file: rel, detail: `converted TOML-style bare [node] block -> ${newHdr}` });
          continue;
        }

        const clsM = hdr.match(/^\[([A-Za-z0-9_]+)(\s+[^\]]*)?\]$/);
        if (clsM && NODE_CLASSES_03.has(clsM[1])) {
          const clsName = clsM[1];
          let restAttrs = (clsM[2] || '').trim();
          const hasName = /\bname\s*=/.test(restAttrs);
          const hasParent = /\bparent\s*=/.test(restAttrs);
          let newHdr = '[node';
          if (!hasName) newHdr += ` name="${clsName}"`;
          newHdr += ` type="${clsName}"`;
          if (restAttrs) newHdr += ` ${restAttrs}`;
          if (!hasParent && seenAnyNode03) newHdr += ' parent="."';
          newHdr += ']';
          seenAnyNode03 = true;
          blk.header = newHdr;
          blk.lines[0] = newHdr;
          pre03Changed = true;
          fixes.push({ code: 'FIX-TSCN-03', file: rel, detail: `converted class section header [${clsName} ...] -> ${newHdr}` });
        } else if (hdr.startsWith('[node ')) {
          seenAnyNode03 = true;
        }

        if ((blk.header || '').startsWith('[node ')) {
          const beforeLen = blk.lines.length;
          blk.lines = blk.lines.filter((l, idx) => idx === 0 || !/^\s*children\s*=/.test(l));
          if (blk.lines.length !== beforeLen) {
            pre03Changed = true;
            fixes.push({ code: 'FIX-TSCN-03', file: rel, detail: `removed invalid 'children = ...' line inside ${blk.header}` });
          }
        }
      }

      if (pre03Changed) {
        origText = rawPreBlocks.map((b) => b.lines.join('\n')).join('\n');
        preChanged = true;
      }

      // Repair [node_name=...] typo, bare tuple position=(x,y,z), and missing [gd_scene format=3] header (FIX-TSCN-03)
      if (/^\[node_name=/m.test(origText)) {
        origText = origText.replace(/^\[node_name=/gm, '[node name=');
        preChanged = true;
        fixes.push({ code: 'FIX-TSCN-03', file: rel, detail: 'repaired malformed [node_name=...] header -> [node name=...]' });
      }
      if (/^(\s*(?:position|scale|rotation)\s*=\s*)\(([^)\r\n]+)\)\s*$/m.test(origText)) {
        origText = origText.replace(/^(\s*(?:position|scale|rotation)\s*=\s*)\(([^)\r\n]+)\)\s*$/gm, '$1Vector3($2)');
        preChanged = true;
        fixes.push({ code: 'FIX-TSCN-03', file: rel, detail: 'repaired bare tuple transform property -> Vector3(...)' });
      }
      if (!/^\s*\[gd_scene\b/m.test(origText) && /^\s*\[(?:node|sub_resource|ext_resource)\b/m.test(origText)) {
        origText = origText.replace(/^\s*format\s*=\s*\d+\s*\r?\n?/m, '');
        origText = `[gd_scene format=3]\n\n${origText.trimStart()}`;
        preChanged = true;
        fixes.push({ code: 'FIX-TSCN-03', file: rel, detail: 'prepended missing [gd_scene format=3] scene header' });
      }
    }

    // 0. FIX-TSCN-01 & FIX-TSCN-02: Repair LLM .tscn header & structural hallucinations BEFORE parsing scene graph
    {
      const tscnFmtMatch = origText.match(/^\[gd_scene[^\]]*\bformat=(\d+)/m);
      const tscnFmt = tscnFmtMatch ? Number(tscnFmtMatch[1]) : 3;
      const lines = origText.split(/\r?\n/);
      let rootName = null;
      const directDotChildren = new Set();
      const expandedLines = [];

      for (const rawLine of lines) {
        let next = rawLine;
        // Strip hallucinated [gd_scene_root] directive (FIX-TSCN-02)
        if (/^\s*\[gd_scene_root[^\]]*\]\s*$/i.test(next)) {
          preChanged = true;
          fixes.push({ code: 'FIX-TSCN-02', file: rel, detail: `removed hallucinated section '${next.trim()}'` });
          continue;
        }

        // Extract inline position/scale/rotation placed inside [node ...] header brackets (FIX-TSCN-02)
        const extractedProps = [];
        if (/^\s*\[node\s/.test(next) && /\b(?:position|scale|rotation)\s*=/.test(next)) {
          const propRe = /\s+\b(position|scale|rotation)\s*=\s*(Vector3\([^)]*\)|\([^)]*\))/g;
          next = next.replace(propRe, (_, k, rawV) => {
            const vec = rawV.startsWith('Vector3') ? rawV : `Vector3${rawV}`;
            extractedProps.push(`${k} = ${vec}`);
            return '';
          });
          if (extractedProps.length > 0) {
            preChanged = true;
            fixes.push({ code: 'FIX-TSCN-02', file: rel, detail: `moved inline header prop(s) (${extractedProps.join('; ')}) below [node]` });
          }
        }

        if (/^\s*\[(?:node|ext_resource|sub_resource)\s/.test(next)) {
          const before = next;
          next = next.replace(/\b(name|type|parent|path)=([^"\s\]]+)/g, '$1="$2"');
          if (next !== before) {
            preChanged = true;
            fixes.push({ code: 'FIX-TSCN-01', file: rel, detail: `quoted unquoted .tscn attributes in ${next.trim().slice(0, 72)}` });
          }
          if (/^\s*\[(?:ext_resource|sub_resource)\s/.test(next)) {
            const beforeId = next;
            next = next.replace(/\bid=([A-Za-z0-9_]+)(?=[\s\]])/g, 'id="$1"');
            if (next !== beforeId) {
              preChanged = true;
              fixes.push({ code: 'FIX-TSCN-01', file: rel, detail: `quoted unquoted resource id in ${next.trim().slice(0, 72)}` });
            }
          }
          if (/^\s*\[ext_resource\s/.test(next) && /\btype="GDScript"/.test(next)) {
            next = next.replace(/\btype="GDScript"/g, 'type="Script"');
            preChanged = true;
            fixes.push({ code: 'FIX-TSCN-01', file: rel, detail: 'repaired ext_resource type="GDScript" -> type="Script"' });
          }
          if (/^\s*\[node\s/.test(next)) {
            const nm = next.match(/\bname="([^"]+)"/);
            const pm = next.match(/\bparent="([^"]+)"/);
            if (!pm && nm && rootName === null) rootName = nm[1];
            if (pm && pm[1] === '.' && nm) directDotChildren.add(nm[1]);
          }
        }

        expandedLines.push(next);
        for (const ep of extractedProps) expandedLines.push(ep);
      }

      const finalLines = expandedLines.map((line) => {
        let next = line;
        if (rootName && !directDotChildren.has(rootName) && /^\s*\[node\s/.test(next)) {
          const escapedRoot = rootName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          const exactRe = new RegExp(`\\bparent="${escapedRoot}"`);
          const prefixRe = new RegExp(`\\bparent="${escapedRoot}/([^"]+)"`);
          if (exactRe.test(next)) {
            next = next.replace(exactRe, 'parent="."');
            preChanged = true;
            fixes.push({ code: 'FIX-TSCN-01', file: rel, detail: `repaired parent="${rootName}" -> parent="."` });
          } else if (prefixRe.test(next)) {
            next = next.replace(prefixRe, 'parent="$1"');
            preChanged = true;
            fixes.push({ code: 'FIX-TSCN-01', file: rel, detail: `stripped root name prefix from parent="${rootName}/..."` });
          }
        }

        if (!/^\s*\[/.test(next) && !/^\s*;/.test(next)) {
          // Repair SubResource{ id: 1 } / ExtResource{ "1" } brace hallucinations (FIX-TSCN-02)
          const beforeBrace = next;
          next = next.replace(/\b(SubResource|ExtResource)\s*\{\s*(?:id\s*:\s*)?"?([A-Za-z0-9_]+)"?\s*\}/g, '$1("$2")');
          if (next !== beforeBrace) {
            preChanged = true;
            fixes.push({ code: 'FIX-TSCN-02', file: rel, detail: 'repaired SubResource/ExtResource brace syntax -> parentheses' });
          }

          // Always quote integer SubResource( 1 ) / ExtResource( 1 ) in format >= 3 (FIX-TSCN-02)
          if (tscnFmt >= 3) {
            const beforeRef = next;
            next = next.replace(/\b(SubResource|ExtResource)\(\s*(\d+)\s*\)/g, '$1("$2")');
            if (next !== beforeRef) {
              preChanged = true;
              fixes.push({ code: 'FIX-TSCN-02', file: rel, detail: 'quoted unquoted integer SubResource/ExtResource id reference' });
            }
          }

          // Upgrade Godot 3 Pool*Array -> Godot 4 Packed*Array (FIX-TSCN-02)
          const beforePool = next;
          next = next.replace(/\b(Pool(?:Vector3|Vector2|Int|Real|String|Color|Byte)Array)\b/g, (m) => POOL_TO_PACKED[m] || m);
          if (next !== beforePool) {
            preChanged = true;
            fixes.push({ code: 'FIX-TSCN-02', file: rel, detail: 'upgraded Godot 3 Pool*Array -> Godot 4 Packed*Array' });
          }

          // Strip invalid C++/JS // trailing comments outside quotes in .tscn property lines
          if (/(?:^|\s)\/\//.test(next.replace(/"[^"]*"/g, '""'))) {
            let inQ = false;
            let cut = -1;
            for (let ci = 0; ci < next.length - 1; ci++) {
              if (next[ci] === '"' && next[ci - 1] !== '\\') inQ = !inQ;
              else if (!inQ && next[ci] === '/' && next[ci + 1] === '/' && (ci === 0 || /\s/.test(next[ci - 1]))) {
                cut = ci;
                break;
              }
            }
            if (cut >= 0) {
              next = next.slice(0, cut).trimEnd();
              preChanged = true;
              fixes.push({ code: 'FIX-TSCN-01', file: rel, detail: "stripped invalid '//' comment from .tscn line" });
            }
          }
        }
        return next;
      });

      if (preChanged) {
        origText = finalLines.join('\n');
      }
    }

    // 0B. FIX-TSCN-02 Block-level structural repair: reorder [ext_resource]/[sub_resource] before [node],
    //     upgrade BoxShape3D.extents -> size, hoist inline constructors & repair dangling mesh/shape refs!
    {
      let rawBlocks = splitTscnBlocks(origText);
      let blockChanged = false;

      // 0B.1 Reorder any [ext_resource] / [sub_resource] appearing after a [node]
      let seenNodeBlk = false;
      let needsReorder = false;
      for (const b of rawBlocks) {
        const h = b.header || '';
        if (h.startsWith('[node ')) seenNodeBlk = true;
        else if (seenNodeBlk && (h.startsWith('[ext_resource ') || h.startsWith('[sub_resource '))) {
          needsReorder = true;
          break;
        }
      }
      if (needsReorder) {
        const leading = [];
        const exts = [];
        const subs = [];
        const nodeBlks = [];
        const trailing = [];
        for (const b of rawBlocks) {
          const h = b.header || '';
          if (!h || h.startsWith('[gd_scene')) leading.push(b);
          else if (h.startsWith('[ext_resource ')) exts.push(b);
          else if (h.startsWith('[sub_resource ')) subs.push(b);
          else if (h.startsWith('[node ')) nodeBlks.push(b);
          else trailing.push(b);
        }
        rawBlocks = [...leading, ...exts, ...subs, ...nodeBlks, ...trailing];
        blockChanged = true;
        fixes.push({ code: 'FIX-TSCN-02', file: rel, detail: 'reordered [ext_resource]/[sub_resource] blocks before [node] sections' });
      }

      // 0B.2 Upgrade Godot 3 BoxShape3D extents -> size (= 2 * extents)
      for (const b of rawBlocks) {
        if (b.header && b.header.startsWith('[sub_resource ') && /\btype="BoxShape3D"/.test(b.header)) {
          const hasSize = b.lines.some((l) => /^\s*size\s*=/.test(l));
          for (let li = 1; li < b.lines.length; li++) {
            const em = b.lines[li].match(/^\s*extents\s*=\s*Vector3\(\s*([+-]?[\d.eE+-]+)\s*,\s*([+-]?[\d.eE+-]+)\s*,\s*([+-]?[\d.eE+-]+)\s*\)/);
            if (em && !hasSize) {
              const sx = Number((Number(em[1]) * 2).toFixed(4));
              const sy = Number((Number(em[2]) * 2).toFixed(4));
              const sz = Number((Number(em[3]) * 2).toFixed(4));
              b.lines[li] = `size = Vector3(${sx}, ${sy}, ${sz})`;
              blockChanged = true;
              fixes.push({ code: 'FIX-TSCN-02', file: rel, detail: `converted Godot 3 BoxShape3D extents -> size = Vector3(${sx}, ${sy}, ${sz})` });
            }
          }
        }
      }

      // 0B.25 FIX-TSCN-03: Drop invalid Node-class [sub_resource type="StaticBody3D"|"CollisionShape3D"|...] blocks
      const INVALID_SUB_NODE_TYPES = new Set([
        'Node', 'Node2D', 'Node3D', 'StaticBody3D', 'StaticBody2D', 'CharacterBody3D', 'CharacterBody2D',
        'RigidBody3D', 'RigidBody2D', 'Area3D', 'Area2D', 'MeshInstance3D', 'CollisionShape3D',
        'CollisionShape2D', 'Camera3D', 'Camera2D', 'Control', 'CanvasLayer',
      ]);
      rawBlocks = rawBlocks.filter((b) => {
        const h = b.header || '';
        if (!h.startsWith('[sub_resource ')) return true;
        const tm = h.match(/\btype="([^"]+)"/);
        if (tm && INVALID_SUB_NODE_TYPES.has(tm[1])) {
          blockChanged = true;
          fixes.push({ code: 'FIX-TSCN-03', file: rel, detail: `dropped invalid Node-class [sub_resource type="${tm[1]}"] block` });
          return false;
        }
        return true;
      });

      // 0B.3 Index existing ext_resources and sub_resources, then hoist inline constructors & repair dangling/broken mesh/shape refs
      const validSubs = new Map();
      const extInfoMap = new Map();
      for (const b of rawBlocks) {
        const h = b.header || '';
        if (h.startsWith('[sub_resource ')) {
          const idm = h.match(/\bid="([^"]+)"/);
          const tm = h.match(/\btype="([^"]+)"/);
          if (idm) validSubs.set(idm[1], { type: tm ? tm[1] : '', block: b });
        } else if (h.startsWith('[ext_resource ')) {
          const idm = h.match(/\bid="([^"]+)"/);
          const tm = h.match(/\btype="([^"]+)"/);
          const pm = h.match(/\bpath="([^"]+)"/);
          if (idm) {
            const rp = pm ? pm[1] : '';
            const existsOnDisk = rp.startsWith('res://') ? existsSync(join(absDir, rp.replace(/^res:\/\//, ''))) : true;
            extInfoMap.set(idm[1], { type: tm ? tm[1] : '', path: rp, existsOnDisk, block: b });
          }
        }
      }

      const hoistedSubBlocks = [];
      const parseInlineProps = (ctorName, argsStr, isFloorHint) => {
        const propLines = [];
        const szM = argsStr.match(/\bsize\s*=\s*(Vector[23]\([^)]*\))/);
        const radM = argsStr.match(/\bradius\s*=\s*([+-]?[\d.eE+-]+)/);
        const hM = argsStr.match(/\bheight\s*=\s*([+-]?[\d.eE+-]+)/);
        if (szM) propLines.push(`size = ${szM[1]}`);
        if (radM) propLines.push(`radius = ${radM[1]}`);
        if (hM) propLines.push(`height = ${hM[1]}`);
        if (propLines.length === 0 && (ctorName === 'BoxMesh' || ctorName === 'BoxShape3D')) {
          propLines.push(isFloorHint ? 'size = Vector3(24, 0.5, 24)' : 'size = Vector3(1, 1, 1)');
        }
        return propLines;
      };

      const siblingMeshSizeByParent = new Map();
      for (const b of rawBlocks) {
        const h = b.header || '';
        if (!h.startsWith('[node ')) continue;
        const tm = h.match(/\btype="([^"]+)"/);
        const nm = h.match(/\bname="([^"]+)"/);
        const pm = h.match(/\bparent="([^"]+)"/);
        const nodeType = tm ? tm[1] : '';
        const nodeName = nm ? nm[1] : '';
        const parentAttr = pm ? pm[1] : '.';
        const isFloorHint =
          /^(Floor|Ground)/i.test(nodeName) ||
          /^(Floor|Ground)/i.test(parentAttr) ||
          b.lines.some((l) => /^\s*metadata\/ground_surface\s*=\s*true\b/.test(l));

        if (nodeType === 'MeshInstance3D') {
          for (let li = 1; li < b.lines.length; li++) {
            const mm = b.lines[li].match(/^\s*mesh\s*=\s*(.+)$/);
            if (!mm) continue;
            const rhs = mm[1].trim();
            const inlineM = rhs.match(/^(BoxMesh|PlaneMesh|SphereMesh|CylinderMesh|CapsuleMesh)\s*\((.*)\)\s*$/);
            const subM = rhs.match(/^SubResource\(\s*"([^"]+)"\s*\)$/);
            const extM = rhs.match(/^ExtResource\(\s*"([^"]+)"\s*\)$/);
            const isBrokenSub = subM && !validSubs.has(subM[1]);
            const isBrokenExt = extM && (!extInfoMap.has(extM[1]) || !extInfoMap.get(extM[1]).existsOnDisk || extInfoMap.get(extM[1]).type === 'Script');
            const isStringLit = /^"[^"]*"$/.test(rhs);

            if (inlineM || isBrokenSub || isBrokenExt || isStringLit) {
              const meshType = inlineM ? inlineM[1] : 'BoxMesh';
              const props = inlineM ? parseInlineProps(meshType, inlineM[2], isFloorHint) : [isFloorHint ? 'size = Vector3(24, 0.5, 24)' : 'size = Vector3(1, 1, 1)'];
              const newId = `${meshType}_wsfix_${hoistCounter++}`;
              const subBlk = { header: `[sub_resource type="${meshType}" id="${newId}"]`, lines: [`[sub_resource type="${meshType}" id="${newId}"]`, ...props, ''] };
              hoistedSubBlocks.push(subBlk);
              validSubs.set(newId, { type: meshType, block: subBlk });
              b.lines[li] = `mesh = SubResource("${newId}")`;
              const szLine = props.find((p) => p.startsWith('size = Vector3'));
              if (szLine) siblingMeshSizeByParent.set(parentAttr, szLine.replace(/^size\s*=\s*/, ''));
              blockChanged = true;
              fixes.push({ code: 'FIX-TSCN-02', file: rel, detail: `hoisted valid ${meshType} (${newId}) for MeshInstance3D '${nodeName}' (replaced '${rhs.slice(0, 48)}')` });
            } else if (subM && validSubs.has(subM[1])) {
              const sb = validSubs.get(subM[1]).block;
              const szLine = sb.lines.find((l) => /^\s*size\s*=\s*Vector3/.test(l));
              if (szLine) siblingMeshSizeByParent.set(parentAttr, szLine.replace(/^\s*size\s*=\s*/, '').trim());
            }
          }
        }
      }

      for (const b of rawBlocks) {
        const h = b.header || '';
        if (!h.startsWith('[node ')) continue;
        const tm = h.match(/\btype="([^"]+)"/);
        const nm = h.match(/\bname="([^"]+)"/);
        const pm = h.match(/\bparent="([^"]+)"/);
        const nodeType = tm ? tm[1] : '';
        const nodeName = nm ? nm[1] : '';
        const parentAttr = pm ? pm[1] : '.';
        const isFloorHint = /^(Floor|Ground)/i.test(nodeName) || /^(Floor|Ground)/i.test(parentAttr);

        if (nodeType === 'CollisionShape3D') {
          for (let li = 1; li < b.lines.length; li++) {
            const sm = b.lines[li].match(/^\s*shape\s*=\s*(.+)$/);
            if (!sm) continue;
            const rhs = sm[1].trim();
            const inlineM = rhs.match(/^(BoxShape3D|SphereShape3D|CapsuleShape3D|CylinderShape3D)\s*\((.*)\)\s*$/);
            const subM = rhs.match(/^SubResource\(\s*"([^"]+)"\s*\)$/);
            const extM = rhs.match(/^ExtResource\(\s*"([^"]+)"\s*\)$/);
            const isBrokenSub = subM && !validSubs.has(subM[1]);
            const isWrongTypeSub = subM && validSubs.has(subM[1]) && !/Shape3D$/i.test(validSubs.get(subM[1]).type);
            const isBrokenExt = extM && (!extInfoMap.has(extM[1]) || !extInfoMap.get(extM[1]).existsOnDisk || extInfoMap.get(extM[1]).type === 'Script');
            const isStringLit = /^"[^"]*"$/.test(rhs);

            if (inlineM || isBrokenSub || isWrongTypeSub || isBrokenExt || isStringLit) {
              const shapeType = inlineM ? inlineM[1] : 'BoxShape3D';
              let derivedSize = siblingMeshSizeByParent.get(parentAttr) || (isFloorHint ? 'Vector3(24, 0.5, 24)' : 'Vector3(1, 1, 1)');
              if (isWrongTypeSub) {
                const wrongBlk = validSubs.get(subM[1]).block;
                const p2Line = wrongBlk.lines.find((l) => /^\s*size\s*=\s*Vector2\(([^)]+)\)/.test(l));
                const p3Line = wrongBlk.lines.find((l) => /^\s*size\s*=\s*Vector3\(([^)]+)\)/.test(l));
                if (p3Line) derivedSize = p3Line.replace(/^\s*size\s*=\s*/, '').trim();
                else if (p2Line) {
                  const p2m = p2Line.match(/Vector2\(\s*([+-]?[\d.]+)\s*,\s*([+-]?[\d.]+)\s*\)/);
                  if (p2m) derivedSize = `Vector3(${p2m[1]}, 0.5, ${p2m[2]})`;
                }
              }
              const props = inlineM ? parseInlineProps(shapeType, inlineM[2], isFloorHint) : [`size = ${derivedSize}`];
              const newId = `${shapeType}_wsfix_${hoistCounter++}`;
              const subBlk = { header: `[sub_resource type="${shapeType}" id="${newId}"]`, lines: [`[sub_resource type="${shapeType}" id="${newId}"]`, ...props, ''] };
              hoistedSubBlocks.push(subBlk);
              validSubs.set(newId, { type: shapeType, block: subBlk });
              b.lines[li] = `shape = SubResource("${newId}")`;
              blockChanged = true;
              fixes.push({ code: isWrongTypeSub ? 'FIX-TSCN-03' : 'FIX-TSCN-02', file: rel, detail: `hoisted valid ${shapeType} (${newId}) for CollisionShape3D '${nodeName}' (replaced '${rhs.slice(0, 48)}')` });
            }
          }
        }
      }

      if (hoistedSubBlocks.length > 0) {
        const firstNodeIdx = rawBlocks.findIndex((b) => b.header && b.header.startsWith('[node '));
        if (firstNodeIdx !== -1) rawBlocks.splice(firstNodeIdx, 0, ...hoistedSubBlocks);
        else rawBlocks.push(...hoistedSubBlocks);
      }

      // Prune unreferenced broken [ext_resource] entries whose res:// target does not exist on disk
      if (blockChanged) {
        const bodyText = rawBlocks
          .filter((b) => !(b.header || '').startsWith('[ext_resource '))
          .map((b) => b.lines.join('\n'))
          .join('\n');
        rawBlocks = rawBlocks.filter((b) => {
          const h = b.header || '';
          if (!h.startsWith('[ext_resource ')) return true;
          const idm = h.match(/\bid="([^"]+)"/);
          if (!idm) return true;
          const info = extInfoMap.get(idm[1]);
          if (info && !info.existsOnDisk && !bodyText.includes(`ExtResource("${idm[1]}")`)) {
            fixes.push({ code: 'FIX-TSCN-02', file: rel, detail: `pruned unreferenced missing ext_resource '${info.path}'` });
            return false;
          }
          return true;
        });

        // Recompute load_steps accurately on [gd_scene ...]
        const extCnt = rawBlocks.filter((b) => (b.header || '').startsWith('[ext_resource ')).length;
        const subCnt = rawBlocks.filter((b) => (b.header || '').startsWith('[sub_resource ')).length;
        const gdBlk = rawBlocks.find((b) => (b.header || '').startsWith('[gd_scene'));
        if (gdBlk) {
          const nextSteps = extCnt + subCnt + 1;
          if (/\bload_steps=\d+/.test(gdBlk.lines[0])) {
            gdBlk.lines[0] = gdBlk.lines[0].replace(/\bload_steps=\d+/, `load_steps=${nextSteps}`);
          } else {
            gdBlk.lines[0] = gdBlk.lines[0].replace(/^\[gd_scene\b/, `[gd_scene load_steps=${nextSteps}`);
          }
          gdBlk.header = gdBlk.lines[0].trim();
        }

        // Ensure clean blank line separation between blocks
        origText = rawBlocks
          .map((b) => b.lines.join('\n').replace(/\n+$/, ''))
          .filter((s) => s.length > 0)
          .join('\n\n') + '\n';
        preChanged = true;
      }
    }

    const parsedSections = parseTscn(origText);
    const blocks = splitTscnBlocks(origText);

    const subResources = new Map();
    const nodes = [];
    for (const sec of parsedSections) {
      if (sec.kind === 'sub_resource' && sec.attrs.id) subResources.set(sec.attrs.id, sec);
      if (sec.kind === 'node') {
        const path =
          sec.attrs.parent === undefined
            ? '.'
            : sec.attrs.parent === '.'
              ? sec.attrs.name
              : `${sec.attrs.parent}/${sec.attrs.name}`;
        nodes.push({ path, sec });
      }
    }
    const nodeMap = new Map(nodes.map((n) => [n.path, n]));

    const resolveWorldTransform = (sec) => {
      let localPos = [0, 0, 0];
      let localScale = [1, 1, 1];
      if (sec.props.transform) {
        const tf = parseTransform3D(sec.props.transform);
        if (tf) {
          localPos = [...tf.origin];
          localScale = [...tf.scale];
        }
      }
      if (sec.props.position) {
        const p = parseVec3(sec.props.position);
        if (p) localPos = [...p];
      }
      if (sec.props.scale) {
        const s = parseVec3(sec.props.scale);
        if (s) localScale = [...s];
      }

      let parentWorldPos = [0, 0, 0];
      let worldScale = [...localScale];
      let pCur = sec.attrs.parent;
      while (pCur && pCur !== '.') {
        const anc = nodeMap.get(pCur);
        if (!anc) break;
        let ap = [0, 0, 0];
        let asc = [1, 1, 1];
        if (anc.sec.props.transform) {
          const atf = parseTransform3D(anc.sec.props.transform);
          if (atf) {
            ap = atf.origin;
            asc = atf.scale;
          }
        }
        if (anc.sec.props.position) {
          const p2 = parseVec3(anc.sec.props.position);
          if (p2) ap = p2;
        }
        if (anc.sec.props.scale) {
          const s2 = parseVec3(anc.sec.props.scale);
          if (s2) asc = s2;
        }
        parentWorldPos[0] += ap[0];
        parentWorldPos[1] += ap[1];
        parentWorldPos[2] += ap[2];
        worldScale[0] *= asc[0];
        worldScale[1] *= asc[1];
        worldScale[2] *= asc[2];
        pCur = anc.sec.attrs.parent;
      }
      const worldPos = [
        parentWorldPos[0] + localPos[0],
        parentWorldPos[1] + localPos[1],
        parentWorldPos[2] + localPos[2],
      ];
      return { localPos, localScale, parentWorldPos, worldPos, worldScale };
    };

    // Collect XZ support surfaces and collision layer/mask graphs for multi-surface & bitmask repair
    const supportSurfaces = [];
    const staticBodies = [];
    const dynamicBodies = [];
    for (const { path, sec } of nodes) {
      const nt = sec.attrs.type || '';
      const layer = sec.props.collision_layer !== undefined ? Number(sec.props.collision_layer) : 1;
      const mask = sec.props.collision_mask !== undefined ? Number(sec.props.collision_mask) : 1;
      if (nt === 'StaticBody3D') staticBodies.push({ path, layer, mask });
      else if (nt === 'CharacterBody3D' || nt === 'RigidBody3D') dynamicBodies.push({ path, layer, mask });

      if (nt !== 'MeshInstance3D' && nt !== 'CollisionShape3D') continue;
      const propKey = nt === 'MeshInstance3D' ? sec.props.mesh : sec.props.shape;
      const sm = String(propKey || '').match(/SubResource\("([^"]+)"\)/);
      const sub = sm ? subResources.get(sm[1]) : null;
      if (!sub) continue;
      const { size, halfH } = estimateMeshBox(sub);
      const { worldPos, worldScale } = resolveWorldTransform(sec);
      const hx = Math.abs(size[0] * worldScale[0]) * 0.5;
      const hz = Math.abs(size[2] * worldScale[2]) * 0.5;
      const topY = worldPos[1] + halfH * Math.abs(worldScale[1]);
      supportSurfaces.push({
        path,
        parent: sec.attrs.parent || '.',
        minX: worldPos[0] - hx,
        maxX: worldPos[0] + hx,
        minZ: worldPos[2] - hz,
        maxZ: worldPos[2] + hz,
        topY,
      });
    }

    let changed = preChanged;
    const newSubResources = [];
    const appendedNodes = [];
    const snappedEntityPaths = new Set();
    let fixCounter = 1;

    const hasSnappedAncestor = (pAttr) => {
      let cur = pAttr;
      while (cur && cur !== '.') {
        if (snappedEntityPaths.has(cur)) return true;
        const anc = nodeMap.get(cur);
        if (!anc) break;
        cur = anc.sec.attrs.parent;
      }
      return false;
    };

    for (const blk of blocks) {
      if (blk.header && blk.header.startsWith('[gd_scene ')) {
        const fm = blk.header.match(/\bformat=(\d+)\b/);
        if (fm && Number(fm[1]) !== 3) {
          const oldFmt = fm[1];
          blk.header = blk.header.replace(/\bformat=\d+\b/, 'format=3');
          blk.lines[0] = blk.lines[0].replace(/\bformat=\d+\b/, 'format=3');
          changed = true;
          fixes.push({
            file: rel,
            code: 'FC-PROJ-01',
            detail: `repaired hallucinated [gd_scene format=${oldFmt}] header -> format=3`,
          });
        }
        continue;
      }
      if (!blk.header || !blk.header.startsWith('[node ')) continue;
      const nameMatch = blk.header.match(/name="([^"]+)"/);
      const typeMatch = blk.header.match(/type="([^"]+)"/);
      const parentMatch = blk.header.match(/parent="([^"]+)"/);
      const nodeName = nameMatch ? nameMatch[1] : 'Node';
      const nodeType = typeMatch ? typeMatch[1] : '';
      const parentAttr = parentMatch ? parentMatch[1] : undefined;
      const nodePath = parentAttr === undefined ? '.' : parentAttr === '.' ? nodeName : `${parentAttr}/${nodeName}`;
      const nodeInfo = nodeMap.get(nodePath);
      if (!nodeInfo) continue;

      const sec = nodeInfo.sec;

      // 1. Scale fix (zero scale + negative determinant inverted normals, preserving rotation basis)
      if (sec.props.transform) {
        const tf = parseTransform3D(sec.props.transform);
        if (tf && (tf.scale.some((v) => Math.abs(v) < 0.001) || tf.det < -0.001)) {
          const repaired = repairTransformScalePreservingRotation(sec.props.transform);
          if (repaired) {
            setOrReplaceProp(blk.lines, 'transform', repaired);
            sec.props.transform = repaired;
            fixes.push({ code: 'FIX-SCALE-01', file: rel, detail: `repaired degenerate/inverted Transform3D scale on '${nodeName}'` });
            changed = true;
          }
        }
      }
      if (sec.props.scale) {
        const sc = parseVec3(sec.props.scale);
        if (sc && (sc.some((v) => Math.abs(v) < 0.001) || sc[0] * sc[1] * sc[2] < -0.001)) {
          const nextSc = sc.map((v) => (Math.abs(v) < 0.001 ? 1 : Math.abs(v)));
          const scStr = `Vector3(${nextSc[0]}, ${nextSc[1]}, ${nextSc[2]})`;
          setOrReplaceProp(blk.lines, 'scale', scStr);
          sec.props.scale = scStr;
          fixes.push({ code: 'FIX-SCALE-01', file: rel, detail: `repaired zero/negative scale vector on '${nodeName}' -> ${scStr}` });
          changed = true;
        }
      }

      const { localPos, parentWorldPos, worldPos, worldScale } = resolveWorldTransform(sec);
      const parentWorldY = parentWorldPos[1];
      const worldY = worldPos[1];

      // 2. Camera underground fix (preserves camera orientation in Transform3D)
      if (nodeType === 'Camera3D' && worldY < groundY + 0.2) {
        const targetLocalY = Number((groundY + 2.5 - parentWorldY).toFixed(3));
        if (sec.props.transform) {
          const updatedTf = replaceTransformOriginY(sec.props.transform, targetLocalY) || `Transform3D(1, 0, 0, 0, 1, 0, 0, 0, 1, ${localPos[0]}, ${targetLocalY}, ${localPos[2]})`;
          setOrReplaceProp(blk.lines, 'transform', updatedTf);
        } else {
          setOrReplaceProp(blk.lines, 'position', `Vector3(${localPos[0]}, ${targetLocalY}, ${localPos[2]})`);
        }
        fixes.push({ code: 'FIX-CAM-01', file: rel, detail: `lifted underground Camera3D '${nodeName}' to y=${(parentWorldY + targetLocalY).toFixed(2)}` });
        changed = true;
      }

      // 3. Multi-surface grounding fix (runtime snap_delta_y works on ANY Node3D/StaticBody3D/MeshInstance3D!)
      const allowFloat = sec.props['metadata/allow_float'] === 'true';
      const allowBuried = sec.props['metadata/allow_buried'] === 'true';
      const isGround = sec.props['metadata/ground_surface'] === 'true';
      const runtimeSnap = snapByNodePath.get(nodePath);
      if (runtimeSnap && !allowFloat && !allowBuried && !isGround) {
        const targetLocalY = Number((localPos[1] + runtimeSnap.snap_delta_y).toFixed(3));
        if (sec.props.transform) {
          const updatedTf = replaceTransformOriginY(sec.props.transform, targetLocalY) || `Transform3D(1, 0, 0, 0, 1, 0, 0, 0, 1, ${localPos[0]}, ${targetLocalY}, ${localPos[2]})`;
          setOrReplaceProp(blk.lines, 'transform', updatedTf);
          sec.props.transform = updatedTf;
        } else {
          const posStr = `Vector3(${localPos[0]}, ${targetLocalY}, ${localPos[2]})`;
          setOrReplaceProp(blk.lines, 'position', posStr);
          sec.props.position = posStr;
        }
        snappedEntityPaths.add(nodePath);
        fixes.push({
          code: 'FIX-FLOAT-01',
          file: rel,
          detail: `snapped '${nodeName}' (${nodeType}) onto '${runtimeSnap.support_node || 'support'}' via snap_delta_y=${runtimeSnap.snap_delta_y} (local y=${targetLocalY})`,
        });
        changed = true;
      } else if (nodeType === 'MeshInstance3D' && !allowFloat && !allowBuried && !isGround && !hasSnappedAncestor(sec.attrs.parent)) {
        const sm = String(sec.props.mesh || '').match(/SubResource\("([^"]+)"\)/);
        const sub = sm ? subResources.get(sm[1]) : null;
        const { halfH } = estimateMeshBox(sub);
        const bottomY = worldY - halfH * Math.abs(worldScale[1]);
        const myParent = sec.attrs.parent || '.';
        const covering = supportSurfaces.filter(
          (s) =>
            s.path !== nodePath &&
            s.parent !== nodePath &&
            (myParent === '.' || s.parent !== myParent) &&
            worldPos[0] >= s.minX - 0.15 &&
            worldPos[0] <= s.maxX + 0.15 &&
            worldPos[2] >= s.minZ - 0.15 &&
            worldPos[2] <= s.maxZ + 0.15,
        );
        let effectiveSupportY = groundY;
        if (covering.length > 0) {
          const belowOrFlush = covering.filter((s) => s.topY <= bottomY + 0.15);
          effectiveSupportY =
            belowOrFlush.length > 0
              ? Math.max(...belowOrFlush.map((s) => s.topY))
              : Math.min(...covering.map((s) => s.topY));
        }
        if (bottomY > effectiveSupportY + 0.15 || bottomY < effectiveSupportY - 0.15) {
          const targetLocalY = Number((effectiveSupportY + halfH * Math.abs(worldScale[1]) - parentWorldY).toFixed(3));
          if (sec.props.transform) {
            const updatedTf = replaceTransformOriginY(sec.props.transform, targetLocalY) || `Transform3D(1, 0, 0, 0, 1, 0, 0, 0, 1, ${localPos[0]}, ${targetLocalY}, ${localPos[2]})`;
            setOrReplaceProp(blk.lines, 'transform', updatedTf);
          } else {
            setOrReplaceProp(blk.lines, 'position', `Vector3(${localPos[0]}, ${targetLocalY}, ${localPos[2]})`);
          }
          fixes.push({
            code: 'FIX-FLOAT-01',
            file: rel,
            detail: `snapped '${nodeName}' bottom to support_y=${effectiveSupportY.toFixed(2)} (local y=${targetLocalY})`,
          });
          changed = true;
        }
      }

      // 4. Collision bitmask reachability auto-fix (FIX-MASK-01)
      if ((nodeType === 'CharacterBody3D' || nodeType === 'RigidBody3D') && staticBodies.length > 0) {
        const curMask = sec.props.collision_mask !== undefined ? Number(sec.props.collision_mask) : 1;
        if (!staticBodies.some((st) => (curMask & st.layer) !== 0)) {
          const nextMask = curMask | staticBodies[0].layer;
          setOrReplaceProp(blk.lines, 'collision_mask', String(nextMask));
          sec.props.collision_mask = String(nextMask);
          fixes.push({
            code: 'FIX-MASK-01',
            file: rel,
            detail: `updated ${nodeType} '${nodeName}' collision_mask ${curMask} -> ${nextMask} to match floor layer ${staticBodies[0].layer}`,
          });
          changed = true;
        }
      }
      if (nodeType === 'Area3D' && dynamicBodies.length > 0) {
        const curMask = sec.props.collision_mask !== undefined ? Number(sec.props.collision_mask) : 1;
        if (!dynamicBodies.some((d) => (curMask & d.layer) !== 0)) {
          const nextMask = curMask | dynamicBodies[0].layer;
          setOrReplaceProp(blk.lines, 'collision_mask', String(nextMask));
          sec.props.collision_mask = String(nextMask);
          fixes.push({
            code: 'FIX-MASK-01',
            file: rel,
            detail: `updated Area3D '${nodeName}' collision_mask ${curMask} -> ${nextMask} to match dynamic layer ${dynamicBodies[0].layer}`,
          });
          changed = true;
        }
      }

      // 5. Missing CollisionShape3D on StaticBody3D / CharacterBody3D / RigidBody3D / Area3D
      if (['StaticBody3D', 'CharacterBody3D', 'RigidBody3D', 'Area3D'].includes(nodeType)) {
        const hasCol = nodes.some((other) => other.sec.attrs.type === 'CollisionShape3D' && other.sec.attrs.parent === nodePath);
        if (!hasCol) {
          let boxSz = [1, 1, 1];
          const childMesh = nodes.find((other) => other.sec.attrs.type === 'MeshInstance3D' && other.sec.attrs.parent === nodePath);
          if (childMesh) {
            const sm = String(childMesh.sec.props.mesh || '').match(/SubResource\(\s*"([^"]+)"\s*\)/);
            const sub = sm ? subResources.get(sm[1]) : null;
            boxSz = estimateMeshBox(sub).size;
          }
          const subId = `BoxShape3D_wsfix_${fixCounter++}`;
          newSubResources.push(`[sub_resource type="BoxShape3D" id="${subId}"]\nsize = Vector3(${boxSz[0]}, ${boxSz[1]}, ${boxSz[2]})\n`);
          appendedNodes.push(`[node name="CollisionShape3D" type="CollisionShape3D" parent="${nodePath}"]\nshape = SubResource("${subId}")\n`);
          fixes.push({ code: 'FIX-PHYS-01', file: rel, detail: `added CollisionShape3D (${subId}) to ${nodeType} '${nodeName}'` });
          changed = true;
        }
      }

      // 6. Visual-only ground floor MeshInstance3D with dynamic CharacterBody3D/RigidBody3D and ZERO StaticBody3D (FIX-FLOOR-01)
      if (
        nodeType === 'MeshInstance3D' &&
        sec.props['metadata/ground_surface'] === 'true' &&
        dynamicBodies.length > 0 &&
        staticBodies.length === 0
      ) {
        const sm = String(sec.props.mesh || '').match(/SubResource\(\s*"([^"]+)"\s*\)/);
        const sub = sm ? subResources.get(sm[1]) : null;
        const dims = estimateMeshBox(sub);
        const sx = Math.max(4, dims.size[0] * Math.abs(worldScale[0]));
        const sz = Math.max(4, dims.size[2] * Math.abs(worldScale[2]));
        const subId = `BoxShape3D_floor_wsfix_${fixCounter++}`;
        const bodyName = `${nodeName}Collider`;
        newSubResources.push(`[sub_resource type="BoxShape3D" id="${subId}"]\nsize = Vector3(${sx}, 0.5, ${sz})\n`);
        appendedNodes.push(
          `[node name="${bodyName}" type="StaticBody3D" parent="."]\nposition = Vector3(${worldPos[0]}, ${(worldPos[1] - 0.25).toFixed(3)}, ${worldPos[2]})\n\n[node name="CollisionShape3D" type="CollisionShape3D" parent="${bodyName}"]\nshape = SubResource("${subId}")\n`,
        );
        staticBodies.push({ path: bodyName, layer: 1, mask: 1 });
        fixes.push({
          code: 'FIX-FLOOR-01',
          file: rel,
          detail: `added solid StaticBody3D floor collider (${sx}x0.5x${sz}) under visual-only ground '${nodeName}'`,
        });
        changed = true;
      }
    }

    if (changed && apply) {
      let finalBlocks = [...blocks];
      if (newSubResources.length > 0) {
        const firstNodeIdx = finalBlocks.findIndex((b) => b.header && b.header.startsWith('[node '));
        const subBlocks = newSubResources.map((s) => ({ header: '[sub_resource]', lines: s.split('\n') }));
        if (firstNodeIdx !== -1) finalBlocks.splice(firstNodeIdx, 0, ...subBlocks);
        else finalBlocks.push(...subBlocks);
        if (finalBlocks[0]?.header?.startsWith('[gd_scene')) {
          const m = finalBlocks[0].lines[0].match(/load_steps=(\d+)/);
          if (m) {
            const nextSteps = Number(m[1]) + newSubResources.length;
            finalBlocks[0].lines[0] = finalBlocks[0].lines[0].replace(/load_steps=\d+/, `load_steps=${nextSteps}`);
          }
        }
      }
      let outText = finalBlocks.map((b) => b.lines.join('\n')).join('\n');
      if (appendedNodes.length > 0) {
        if (!outText.endsWith('\n\n')) outText = outText.replace(/\n*$/, '\n\n');
        outText += appendedNodes.join('\n');
      }
      writeFileSync(fullPath, outText.replace(/\n*$/, '\n'), 'utf8');
    }
  }

  // 7. FIX-CAM-01: If a 3D Godot project has ZERO Camera3D across all scenes & scripts, inject one into main_scene
  if (files.length > 0) {
    const allProjectFiles = walkFiles(absDir);
    let hasAnyCam3D = false;
    let hasAnyCam2D = false;
    for (const f of allProjectFiles) {
      if (f.endsWith('.tscn') || f.endsWith('.gd')) {
        const txt = readFileSync(f, 'utf8');
        if (/\bCamera3D\b/.test(txt)) hasAnyCam3D = true;
        if (/\bCamera2D\b/.test(txt)) hasAnyCam2D = true;
      }
    }
    if (!hasAnyCam3D && !hasAnyCam2D) {
      let targetScenePath = null;
      if (existsSync(projPath)) {
        const pt = readFileSync(projPath, 'utf8');
        const mm = pt.match(/run\/main_scene\s*=\s*"res:\/\/([^"]+)"/);
        if (mm && existsSync(join(absDir, mm[1]))) targetScenePath = join(absDir, mm[1]);
      }
      if (!targetScenePath) targetScenePath = files[0];
      if (targetScenePath && existsSync(targetScenePath)) {
        const sceneTxt = readFileSync(targetScenePath, 'utf8');
        const is3DScene = /\btype="(Node3D|StaticBody3D|CharacterBody3D|RigidBody3D|MeshInstance3D|Area3D)"/.test(sceneTxt);
        if (is3DScene) {
          const relMain = relative(absDir, targetScenePath).replace(/\\/g, '/');
          fixes.push({
            code: 'FIX-CAM-01',
            file: relMain,
            detail: 'injected missing Camera3D (AutoCamera3D at y=4.5, z=9.0 looking at origin) into 3D main scene',
          });
          if (apply) {
            const camBlock = '\n[node name="AutoCamera3D" type="Camera3D" parent="."]\ntransform = Transform3D(1, 0, 0, 0, 0.906308, 0.422618, 0, -0.422618, 0.906308, 0, 4.5, 9)\n';
            writeFileSync(targetScenePath, sceneTxt.replace(/\n*$/, '\n') + camBlock, 'utf8');
          }
        }
      }
    }
  }

  return fixes;
}

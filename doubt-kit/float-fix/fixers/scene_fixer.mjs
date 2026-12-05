import { readFileSync, writeFileSync } from 'node:fs';
import { relative } from 'node:path';
import { parseTransform3D, parseTscn, parseVec2, parseVec3, walkFiles } from '../../float-check/checks/static_checks.mjs';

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
  const files = walkFiles(absDir).filter((f) => f.endsWith('.tscn'));

  // Build map of runtime snap_delta_y telemetry from probe_report.json when available
  const snapByNodePath = new Map();
  for (const f of opts.probeFindings || []) {
    if ((f.code === 'FC-RT-FLOAT' || f.code === 'FC-RT-SUNK') && typeof f.snap_delta_y === 'number' && f.node_path) {
      snapByNodePath.set(String(f.node_path), f);
    }
  }

  for (const fullPath of files) {
    const rel = relative(absDir, fullPath).replace(/\\/g, '/');
    let origText = readFileSync(fullPath, 'utf8');
    let preChanged = false;

    // 0. FIX-TSCN-01: Repair 32B-class LLM .tscn header syntax hallucinations BEFORE parsing scene graph
    {
      const lines = origText.split(/\r?\n/);
      let rootName = null;
      const directDotChildren = new Set();
      let quotedUnquotedIds = false;
      const repairedLines = lines.map((line) => {
        let next = line;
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
              quotedUnquotedIds = true;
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
        return next;
      });

      const finalLines = repairedLines.map((line) => {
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
        if (quotedUnquotedIds && !/^\s*\[/.test(next)) {
          const beforeRef = next;
          next = next.replace(/\b(SubResource|ExtResource)\(\s*(\d+)\s*\)/g, '$1("$2")');
          if (next !== beforeRef) preChanged = true;
        }
        // Strip invalid C++/JS // trailing comments outside quotes in .tscn property lines
        if (!/^\s*\[/.test(next) && !/^\s*;/.test(next) && /(?:^|\s)\/\//.test(next.replace(/"[^"]*"/g, '""'))) {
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
        return next;
      });

      if (preChanged) {
        origText = finalLines.join('\n');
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

  return fixes;
}

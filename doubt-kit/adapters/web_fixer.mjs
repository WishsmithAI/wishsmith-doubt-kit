// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * Wishsmith AI — Deterministic HTML5 / WebGL Auto-Fixer (`web_fixer.mjs`)
 * Repairs safe, deterministic web game defects without breaking game logic:
 *   - FIX-WEB-PRIV-01:   Strips disallowed third-party analytics <script> tags in wishsmith-kid-safe pages
 *   - FIX-WEB-CANVAS-01: Sets explicit width="1280" height="720" on zero-sized or unsized <canvas> elements
 *   - FIX-WEB-HUD-01:    Clamps offscreen clipped inline-positioned HUD elements back inside 1280x720 viewport
 *   - FIX-WEB-SCROLL-01: Adds overflow: hidden scroll lock when inline HTML lacks scroll locking
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { autofixThreeR187Source } from '../gatekeeper/godot47_and_three187_gates.mjs';

const TRACKER_SCRIPT_RX =
  /<script\b[^>]*src=["'][^"']*(?:google-analytics|googletagmanager|mixpanel|segment\.io|facebook\.net|doubleclick|amplitude\.com)[^"']*["'][^>]*>\s*<\/script>\s*/gi;

export function runWebAutoFix(projectDir, opts = {}) {
  const absDir = resolve(projectDir);
  const apply = Boolean(opts.apply);
  const indexPath = join(absDir, 'index.html');
  const fixes = [];

  if (!existsSync(indexPath)) {
    return {
      ok: false,
      engine: 'web_game',
      mode: apply ? 'apply' : 'dry-run',
      fixesPlannedOrApplied: 0,
      fixes: [],
      detail: 'index.html not found',
    };
  }

  let html = readFileSync(indexPath, 'utf8');
  const original = html;
  const isKidSafe =
    /name=["']wishsmith-kid-safe["'][^>]*content=["']true["']/i.test(html) ||
    /data-wishsmith-kid-safe=["']true["']/i.test(html);

  // 1. FIX-WEB-PRIV-01: Remove disallowed third-party analytics script tags in kid-safe games
  if (isKidSafe && TRACKER_SCRIPT_RX.test(html)) {
    TRACKER_SCRIPT_RX.lastIndex = 0;
    html = html.replace(TRACKER_SCRIPT_RX, (match) => {
      fixes.push({
        code: 'FIX-WEB-PRIV-01',
        file: 'index.html',
        detail: `Removed disallowed third-party tracking script tag (${match.trim().slice(0, 80)})`,
      });
      return '';
    });
  }

  // 2. FIX-WEB-CANVAS-01: Repair zero-sized or missing width/height on <canvas>
  html = html.replace(/<canvas\b([^>]*)>/gi, (full, attrs) => {
    const wMatch = attrs.match(/\bwidth\s*=\s*["']?(\d+)["']?/i);
    const hMatch = attrs.match(/\bheight\s*=\s*["']?(\d+)["']?/i);
    const curW = wMatch ? Number(wMatch[1]) : null;
    const curH = hMatch ? Number(hMatch[1]) : null;
    const badStyleZero = /style\s*=\s*["'][^"']*(?:width\s*:\s*0(?:px)?|height\s*:\s*0(?:px)?)/i.test(attrs);
    if ((curW !== null && curW < 100) || (curH !== null && curH < 100) || badStyleZero) {
      let nextAttrs = attrs
        .replace(/\bwidth\s*=\s*["']?\d+["']?/i, 'width="1280"')
        .replace(/\bheight\s*=\s*["']?\d+["']?/i, 'height="720"')
        .replace(/width\s*:\s*0(?:px)?/gi, 'width: 1280px')
        .replace(/height\s*:\s*0(?:px)?/gi, 'height: 720px');
      if (!/\bwidth\s*=/i.test(nextAttrs)) nextAttrs += ' width="1280"';
      if (!/\bheight\s*=/i.test(nextAttrs)) nextAttrs += ' height="720"';
      fixes.push({
        code: 'FIX-WEB-CANVAS-01',
        file: 'index.html',
        detail: `Restored degenerate <canvas> dimensions (${curW ?? 'unset'}x${curH ?? 'unset'}) -> 1280x720`,
      });
      return `<canvas${nextAttrs}>`;
    }
    return full;
  });

  // 3. FIX-WEB-HUD-01: Pull offscreen clipped fixed/absolute HUD inline offsets back inside 1280x720 viewport
  html = html.replace(/(<[a-z0-9]+\b[^>]*style=["'])([^"']+)(["'][^>]*>)/gi, (full, pre, styleStr, post) => {
    let nextStyle = styleStr;
    let changed = false;

    nextStyle = nextStyle.replace(/\b(left|top)\s*:\s*(-?\d+(?:\.\d+)?)px/gi, (m, prop, rawVal) => {
      const val = Number(rawVal);
      const maxAllow = prop.toLowerCase() === 'left' ? 1120 : 640;
      if (val < 0 || val > maxAllow) {
        changed = true;
        const clamped = val < 0 ? 16 : prop.toLowerCase() === 'left' ? 980 : 620;
        fixes.push({
          code: 'FIX-WEB-HUD-01',
          file: 'index.html',
          detail: `Clamped offscreen HUD CSS ${prop}:${val}px -> ${prop}:${clamped}px`,
        });
        return `${prop}: ${clamped}px`;
      }
      return m;
    });

    nextStyle = nextStyle.replace(/\b(right|bottom)\s*:\s*(-\d+(?:\.\d+)?)px/gi, (m, prop, rawVal) => {
      changed = true;
      fixes.push({
        code: 'FIX-WEB-HUD-01',
        file: 'index.html',
        detail: `Clamped negative offscreen HUD CSS ${prop}:${rawVal}px -> ${prop}:16px`,
      });
      return `${prop}: 16px`;
    });

    return changed ? `${pre}${nextStyle}${post}` : full;
  });

  // Also check inline <style> blocks for negative or >1240px offscreen HUD selectors
  html = html.replace(/(<style\b[^>]*>)([\s\S]*?)(<\/style>)/gi, (full, open, css, close) => {
    let nextCss = css;
    nextCss = nextCss.replace(/\b(left|top)\s*:\s*(-?\d+(?:\.\d+)?)px/gi, (m, prop, rawVal) => {
      const val = Number(rawVal);
      const maxAllow = prop.toLowerCase() === 'left' ? 1160 : 660;
      if (val < 0 || val > maxAllow) {
        const clamped = val < 0 ? 16 : prop.toLowerCase() === 'left' ? 980 : 620;
        fixes.push({
          code: 'FIX-WEB-HUD-01',
          file: 'index.html',
          detail: `Clamped offscreen <style> rule ${prop}:${val}px -> ${prop}:${clamped}px`,
        });
        return `${prop}: ${clamped}px`;
      }
      return m;
    });
    nextCss = nextCss.replace(/\b(right|bottom)\s*:\s*(-\d+(?:\.\d+)?)px/gi, (m, prop, rawVal) => {
      fixes.push({
        code: 'FIX-WEB-HUD-01',
        file: 'index.html',
        detail: `Clamped negative <style> rule ${prop}:${rawVal}px -> ${prop}:16px`,
      });
      return `${prop}: 16px`;
    });
    return `${open}${nextCss}${close}`;
  });

  // 4. FIX-WEB-SCROLL-01: Add overflow:hidden if another fix touched the file or explicit scrollLock opt requested
  if (opts.ensureScrollLock && !/overflow\s*:\s*hidden/i.test(html) && /<\/head>/i.test(html)) {
    html = html.replace(/<\/head>/i, '  <style>html, body { overflow: hidden; }</style>\n</head>');
    fixes.push({
      code: 'FIX-WEB-SCROLL-01',
      file: 'index.html',
      detail: 'Injected html, body { overflow: hidden; } scroll lock to prevent Space/Arrow viewport scrolling',
    });
  }

  // 5. FIX-WEB-RAF-01: Repair hallucinated canvas.requestAnimationFrame(...) -> requestAnimationFrame(...)
  const fixBadRaf = (src, relFile) => {
    let next = src;
    next = next.replace(/\b([A-Za-z_$][A-Za-z0-9_$]*)\.requestAnimationFrame\s*\(/g, (full, recv) => {
      if (['window', 'globalThis', 'self'].includes(recv)) return full;
      fixes.push({
        code: 'FIX-WEB-RAF-01',
        file: relFile,
        detail: `Repaired hallucinated '${recv}.requestAnimationFrame(' -> 'requestAnimationFrame('`,
      });
      return 'requestAnimationFrame(';
    });
    // 6. FIX-WEB-API-01: Guard unguarded static-web fetch('/api/...') calls so offline/Pages builds never fire HTTP 404
    if (!next.includes('__WISHSMITH_STUDIO_API__')) {
      next = next.replace(/\bfetch\(\s*(['"])(\/api\/[^'"]+)\1\s*\)/g, (full, q, apiPath) => {
        fixes.push({
          code: 'FIX-WEB-API-01',
          file: relFile,
          detail: `Guarded unguarded static fetch(${q}${apiPath}${q}) behind window.__WISHSMITH_STUDIO_API__`,
        });
        return `(window.__WISHSMITH_STUDIO_API__ ? fetch(${q}${apiPath}${q}) : Promise.resolve(new Response('{}', { status: 200 })))`;
      });
    }
    // 7. THREE-R187-AUTOFIX: Deterministic Three.js r186 -> r187 migration rewrites
    const threeRes = autofixThreeR187Source(next, relFile);
    if (threeRes.changed) {
      next = threeRes.text;
      fixes.push(...threeRes.fixes);
    }
    return next;
  };

  html = fixBadRaf(html, 'index.html');
  if (apply && html !== original) {
    writeFileSync(indexPath, html, 'utf8');
  }

  // Also scan local .js files for hallucinated <nonWindow>.requestAnimationFrame()
  const walkJs = (dir) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      if (['node_modules', '.git', '.wishsmith-cache', 'dist'].includes(e.name)) continue;
      const full = join(dir, e.name);
      if (e.isDirectory()) walkJs(full);
      else if (e.name.endsWith('.js') || e.name.endsWith('.mjs')) {
        const jsOrig = readFileSync(full, 'utf8');
        const rel = relative(absDir, full).replace(/\\/g, '/');
        const jsNext = fixBadRaf(jsOrig, rel);
        if (apply && jsNext !== jsOrig) writeFileSync(full, jsNext, 'utf8');
      }
    }
  };
  walkJs(absDir);

  return {
    ok: true,
    engine: 'web_game',
    mode: apply ? 'apply' : 'dry-run',
    fixesPlannedOrApplied: fixes.length,
    fixes,
  };
}

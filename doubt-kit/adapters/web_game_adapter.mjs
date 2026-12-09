// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR Apache-2.0
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, extname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Script } from 'node:vm';
import { analyzePngVisualSanity, computePngDiffFraction } from './png_sanity.mjs';
import { runAssetHygieneChecks } from './asset_hygiene.mjs';
import { runV21ProjectChecks } from '../float-check/checks/v21_guards.mjs';
import { detectThreeR187Deprecations } from '../gatekeeper/godot47_and_three187_gates.mjs';

const VENDOR_JS_RX = /(?:^|\/)(?:vendor|vendors|lib|libs|third_party|third-party|external)\/|\.min\.js$/i;

function resolveEntryHtml(absDir) {
  const indexPath = join(absDir, 'index.html');
  if (!existsSync(indexPath)) {
    // Support single-file HTML5 games whose root page is named e.g. invaders.html or match3.html
    try {
      const rootHtmls = readdirSync(absDir, { withFileTypes: true })
        .filter((e) => e.isFile() && /\.html?$/i.test(e.name))
        .map((e) => e.name)
        .sort();
      for (const name of rootHtmls) {
        const candPath = join(absDir, name);
        const cHtml = readFileSync(candPath, 'utf8');
        if (/<canvas\b/i.test(cHtml)) return { entryRel: name, entryPath: candPath, exists: true };
      }
      if (rootHtmls.length > 0) {
        return { entryRel: rootHtmls[0], entryPath: join(absDir, rootHtmls[0]), exists: true };
      }
    } catch {
      // fall through to missing index.html
    }
    return { entryRel: 'index.html', entryPath: indexPath, exists: false };
  }
  const html = readFileSync(indexPath, 'utf8');
  if (/<canvas\b/i.test(html)) return { entryRel: 'index.html', entryPath: indexPath, exists: true };
  // If index.html is a menu linking directly to sibling HTML game pages (e.g., v1..v4.final.html), pick the last linked page containing <canvas>
  const linkRx = /<a\b[^>]+href=["']([^"'#?]+\.html)["']/gi;
  let match;
  const linkedWithCanvas = [];
  while ((match = linkRx.exec(html)) !== null) {
    const rel = match[1].trim().replace(/^\.\//, '');
    if (/^(?:https?:)?\/\//i.test(rel)) continue;
    const candPath = resolve(absDir, rel);
    if (candPath.startsWith(absDir) && existsSync(candPath)) {
      const cHtml = readFileSync(candPath, 'utf8');
      if (/<canvas\b/i.test(cHtml)) linkedWithCanvas.push({ entryRel: rel.replace(/\\/g, '/'), entryPath: candPath, exists: true });
    }
  }
  if (linkedWithCanvas.length > 0) {
    return linkedWithCanvas[linkedWithCanvas.length - 1];
  }
  return { entryRel: 'index.html', entryPath: indexPath, exists: true };
}

const SKIP_DIRS = new Set(['node_modules', '.git', '.wishsmith-cache', 'dist', '.godot']);
const MIME_MAP = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.wasm': 'application/wasm',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.mp3': 'audio/mpeg',
};

function walkWebFiles(dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(e.name)) continue;
    const full = join(dir, e.name);
    if (e.isDirectory()) walkWebFiles(full, out);
    else out.push(full);
  }
  return out;
}

export function findBrowserBinary(preferred = null) {
  const candidates = [
    preferred,
    process.env.WISHSMITH_BROWSER,
    process.env.CHROME_PATH,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium-browser',
    '/usr/bin/chromium',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ].filter(Boolean);

  for (const c of candidates) {
    if (existsSync(c)) return c;
  }
  return null;
}

/**
 * Fast static verification for HTML5 / Canvas2D / WebGL / Three.js / Phaser / Vanilla JS web games.
 */
export function runWebStaticChecks(projectDir) {
  const absDir = resolve(projectDir);
  const findings = [];
  const add = (severity, code, file, detail, autoFixable = false) => {
    findings.push({ severity, code, file, detail, autoFixable });
  };

  const entry = resolveEntryHtml(absDir);
  if (!entry.exists) {
    add('error', 'FC-PROJ-01', 'index.html', 'missing index.html in HTML5 web game root');
    return { ok: false, findings, stats: { filesChecked: 0, engine: 'web_game' } };
  }

  const html = readFileSync(entry.entryPath, 'utf8');
  const isKidSafe =
    /name=["']wishsmith-kid-safe["'][^>]*content=["']true["']/i.test(html) ||
    /data-wishsmith-kid-safe=["']true["']/i.test(html);
  let hasCanvas = /<canvas\b/i.test(html);

  // Check local <script src="...">, <link href="...">, <img src="...">
  const attrRx = /<(?:script|img|link)\b[^>]+(?:src|href)=["']([^"']+)["']/gi;
  let m;
  while ((m = attrRx.exec(html)) !== null) {
    const ref = m[1].trim();
    if (!ref || ref.startsWith('data:') || ref.startsWith('#')) continue;
    if (/^(?:https?:)?\/\//i.test(ref)) {
      if (isKidSafe && /(google-analytics|googletagmanager|mixpanel|segment\.io|facebook\.net|doubleclick)/i.test(ref)) {
        add('error', 'FC-PRIV-01', entry.entryRel, `third-party tracking script '${ref}' disallowed in zero-tracking kids game`, true);
      }
      continue;
    }
    const cleanRef = ref.split('?')[0].split('#')[0].replace(/^\//, '');
    if (!existsSync(join(dirname(entry.entryPath), cleanRef)) && !existsSync(join(absDir, cleanRef))) {
      const isOptionalPwaMeta = /(?:^|\/)(?:favicon\.(?:ico|png|svg)|manifest\.json|site\.webmanifest|apple-touch-icon[^/]*\.png)$/i.test(cleanRef);
      add(isOptionalPwaMeta ? 'warn' : 'error', 'FC-RES-01', entry.entryRel, `missing local web resource '${ref}'`);
    }
  }

  // Check inline scripts for tracking or eval()
  if (isKidSafe && /(google-analytics|googletagmanager|mixpanel|segment\.io|amplitude\.com)/i.test(html)) {
    add('error', 'FC-PRIV-01', entry.entryRel, 'tracking telemetry reference disallowed in zero-tracking kids game', true);
  }
  if (/\beval\s*\(/.test(html) || /\bnew\s+Function\s*\(/.test(html)) {
    add('error', 'FC-GD-02', entry.entryRel, 'unsafe eval() / new Function() detected in HTML');
  }
  for (const tf of detectThreeR187Deprecations(html, entry.entryRel)) {
    findings.push(tf);
  }

  const allFiles = walkWebFiles(absDir);
  let jsFilesChecked = 0;

  for (const full of allFiles) {
    const rel = relative(absDir, full).replace(/\\/g, '/');
    if (rel.endsWith('.json')) {
      try {
        JSON.parse(readFileSync(full, 'utf8'));
      } catch (err) {
        add('error', 'FC-ASSET-01', rel, `invalid JSON: ${err.message}`);
      }
      continue;
    }

    if (rel.endsWith('.js') || rel.endsWith('.mjs')) {
      jsFilesChecked++;
      const src = readFileSync(full, 'utf8');
      const isVendor = VENDOR_JS_RX.test(rel);
      if (/createElement\(\s*['"]canvas['"]\s*\)|new\s+THREE\.WebGLRenderer|new\s+Phaser\.Game|new\s+BABYLON\.Engine/i.test(src)) {
        hasCanvas = true;
      }

      // Browser-accurate syntax check via built-in node:vm Script (<1ms, catches top-level `return` that CommonJS `node --check` misses!),
      // falling back to `node --check` only for ES module files using `import`/`export`.
      let syntaxErr = null;
      const looksLikeEsm = /^\s*(?:import|export)\b/m.test(src) || rel.endsWith('.mjs');
      if (!looksLikeEsm) {
        try {
          new Script(src, { filename: rel });
        } catch (err) {
          const msg = String(err?.message || err);
          if (/Cannot use import statement|Unexpected token 'export'|Cannot use 'import\.meta'/i.test(msg)) {
            const syn = spawnSync(process.execPath, ['--check', full], { encoding: 'utf8', timeout: 25000 });
            if (syn.status !== 0 && syn.error?.code !== 'ETIMEDOUT') {
              syntaxErr = (syn.stderr || syn.stdout || 'JS syntax error').trim().split(/\r?\n/).slice(0, 3).join(' | ');
            }
          } else {
            syntaxErr = `${err.name || 'SyntaxError'}: ${msg}`;
          }
        }
      } else {
        const syn = spawnSync(process.execPath, ['--check', full], { encoding: 'utf8', timeout: 25000 });
        if (syn.status !== 0 && syn.error?.code !== 'ETIMEDOUT') {
          syntaxErr = (syn.stderr || syn.stdout || 'JS syntax error').trim().split(/\r?\n/).slice(0, 3).join(' | ');
        }
      }
      if (syntaxErr) {
        add('error', 'FC-WEB-SYNTAX', rel, syntaxErr);
      }

      if (!isVendor) {
        for (const tf of detectThreeR187Deprecations(src, rel)) {
          findings.push(tf);
        }
      }
      const lines = src.split(/\r?\n/);
      lines.forEach((line, i) => {
        const trimmed = line.trim();
        if (trimmed.startsWith('//')) return;
        if (/\beval\s*\(/.test(line) || /\bnew\s+Function\s*\(/.test(line)) {
          const sev = !isKidSafe && isVendor ? 'warn' : 'error';
          add(sev, 'FC-GD-02', `${rel}:${i + 1}`, `disallowed dynamic code execution (eval / new Function)${isVendor ? ' in vendored library' : ''}`);
        }
        const badRaf = line.match(/\b([A-Za-z_$][A-Za-z0-9_$]*)\.requestAnimationFrame\s*\(/);
        if (badRaf && !['window', 'globalThis', 'self'].includes(badRaf[1])) {
          add('error', 'FC-WEB-SYNTAX', `${rel}:${i + 1}`, `invalid '${badRaf[1]}.requestAnimationFrame()' call (requestAnimationFrame belongs on window, not ${badRaf[1]})`, true);
        }
        if (isKidSafe && /(google-analytics|googletagmanager|mixpanel|segment\.io|amplitude\.com|navigator\.sendBeacon)/i.test(line)) {
          add('error', 'FC-PRIV-01', `${rel}:${i + 1}`, 'network analytics/beacon disallowed in zero-tracking kids web game');
        }
        // Check obvious local relative fetch('./assets/...') paths
        const fetchMatches = line.matchAll(/\bfetch\s*\(\s*['"](\.\/[^'"]+)['"]\s*\)/g);
        for (const fm of fetchMatches) {
          const targetRel = fm[1].replace(/^\.\//, '').split('?')[0];
          if (!existsSync(join(absDir, targetRel))) {
            add('error', 'FC-RES-01', `${rel}:${i + 1}`, `fetch target '${fm[1]}' does not exist on disk`);
          }
        }
      });
    }
  }

  // Universal PNG/WAV asset hygiene checks (4096px max dim + 4.19 MP WebGL texture area budget allows 2D sprite strips)
  const hygiene = runAssetHygieneChecks(absDir, { engine: 'web_game', maxTexDim: 4096, maxTexPixels: 2048 * 2048 });
  for (const hf of hygiene.findings) findings.push(hf);

  // v2.1 Clean-Room, Spatial & Publishing Safety Guards (voxel_survival blueprints, YouTube/Metastream safety, dist/ devleaks)
  const v21 = runV21ProjectChecks(absDir);
  for (const vf of v21.findings) findings.push(vf);

  if (!hasCanvas) {
    add('error', 'FC-WEB-CANVAS', entry.entryRel, 'web game defines no <canvas> element and creates no WebGL/Canvas renderer');
  }

  return {
    ok: findings.every((f) => f.severity !== 'error'),
    findings,
    stats: {
      engine: 'web_game',
      entryHtml: entry.entryRel,
      filesChecked: allFiles.length,
      jsFilesChecked,
      pngsChecked: hygiene.stats.pngsChecked,
      wavsChecked: hygiene.stats.wavsChecked,
      hasCanvas,
      isKidSafe,
    },
  };
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function waitForCdpWsUrl(port, timeoutMs = 10000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/list`);
      if (res.ok) {
        const targets = await res.json();
        const page = targets.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
        if (page) return page.webSocketDebuggerUrl;
      }
    } catch {
      // browser still booting
    }
    await sleep(120);
  }
  throw new Error(`Timed out waiting for headless browser CDP on port ${port}`);
}

/**
 * Live headless Chromium/Edge runtime + real keyboard input + DOM HUD + PNG pixel sanity probe
 * using ONLY built-in Node HTTP + built-in WebSocket + pure-Node PNG decoder (ZERO npm deps).
 */
export async function runWebRuntimeCheckAsync(projectDir, opts = {}) {
  const absDir = resolve(projectDir);
  const tier = opts.tier || 'full';
  const browserBin = findBrowserBinary(opts.browserPath || null);
  const findings = [];

  if (!browserBin) {
    findings.push({
      severity: 'error',
      code: 'FC-RT-EXEC',
      file: 'browser',
      detail: 'No Chrome/Edge/Chromium binary found (set WISHSMITH_BROWSER or pass --browser)',
      autoFixable: false,
    });
    return { ok: false, findings, stats: { engine: 'web_game', browser: null } };
  }

  // 1. Start ephemeral local static HTTP server (127.0.0.1 only)
  const server = createServer((req, res) => {
    const cleanUrl = (req.url || '/').split('?')[0].split('#')[0];
    let relPath = cleanUrl === '/' ? 'index.html' : cleanUrl.replace(/^\/+/, '');
    const filePath = resolve(absDir, relPath);
    if (!filePath.startsWith(absDir) || !existsSync(filePath)) {
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end('Not Found');
      return;
    }
    const mime = MIME_MAP[extname(filePath).toLowerCase()] || 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': mime, 'Cache-Control': 'no-store' });
    res.end(readFileSync(filePath));
  });

  await new Promise((resolveListen) => server.listen(0, '127.0.0.1', resolveListen));
  const httpPort = server.address().port;
  const resolvedEntry = resolveEntryHtml(absDir);
  const baseUrl = `http://127.0.0.1:${httpPort}/${resolvedEntry.entryRel}`;

  // Pick free CDP port
  const tmpProbeServer = createServer();
  await new Promise((r) => tmpProbeServer.listen(0, '127.0.0.1', r));
  const cdpPort = tmpProbeServer.address().port;
  await new Promise((r) => tmpProbeServer.close(r));

  const angleBackend =
    opts.angleBackend ||
    process.env.WISHSMITH_CDP_ANGLE ||
    (process.env.CI === 'true' ? 'swiftshader' : 'gl');
  const userDataDir = mkdtempSync(join(tmpdir(), 'ws-cdp-profile-'));
  const browserArgs = [
    '--headless=new',
    ...(process.platform === 'linux' ? ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'] : []),
    `--remote-debugging-port=${cdpPort}`,
    `--user-data-dir=${userDataDir}`,
    '--window-size=1280,720',
    '--disable-gpu-sandbox',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-background-networking',
    '--autoplay-policy=no-user-gesture-required',
    '--enable-webgl',
    '--ignore-gpu-blocklist',
    '--use-gl=angle',
    `--use-angle=${angleBackend}`,
    'about:blank',
  ];

  const child = spawn(browserBin, browserArgs, { stdio: 'ignore' });
  let ws = null;

  try {
    const wsUrl = await waitForCdpWsUrl(cdpPort, 30000);
    ws = new WebSocket(wsUrl);
    await new Promise((resOpen, rejOpen) => {
      ws.addEventListener('open', resOpen, { once: true });
      ws.addEventListener('error', (e) => rejOpen(new Error(`CDP WS error: ${e.message || 'failed'}`)), { once: true });
    });

    let msgId = 1;
    const pending = new Map();
    const runtimeErrors = [];
    const failedAssets = [];

    ws.addEventListener('message', (evt) => {
      const data = JSON.parse(String(evt.data));
      if (data.id && pending.has(data.id)) {
        const { resolveReq, rejectReq } = pending.get(data.id);
        pending.delete(data.id);
        if (data.error) rejectReq(new Error(data.error.message || JSON.stringify(data.error)));
        else resolveReq(data.result || {});
        return;
      }
      if (data.method === 'Runtime.exceptionThrown') {
        const details = data.params?.exceptionDetails;
        const msg = details?.exception?.description || details?.text || 'Uncaught JS exception';
        runtimeErrors.push(String(msg).split(/\r?\n/)[0]);
      } else if (data.method === 'Runtime.consoleAPICalled' && data.params?.type === 'error') {
        const text = (data.params.args || []).map((a) => a.value ?? a.description ?? '').join(' ').trim();
        if (text && !/favicon\.ico/i.test(text)) runtimeErrors.push(`console.error: ${text}`);
      } else if (data.method === 'Network.responseReceived') {
        const resp = data.params?.response;
        if (resp && resp.status >= 400 && !/(?:favicon\.ico|manifest\.json|site\.webmanifest)/i.test(resp.url || '')) {
          failedAssets.push(`${resp.status} ${resp.url}`);
        }
      }
    });

    const cdp = (method, params = {}) =>
      new Promise((resolveReq, rejectReq) => {
        const id = msgId++;
        const timer = setTimeout(() => {
          pending.delete(id);
          rejectReq(new Error(`CDP timeout on ${method}`));
        }, 25000);
        pending.set(id, {
          resolveReq: (r) => {
            clearTimeout(timer);
            resolveReq(r);
          },
          rejectReq: (e) => {
            clearTimeout(timer);
            rejectReq(e);
          },
        });
        ws.send(JSON.stringify({ id, method, params }));
      });

    await cdp('Page.enable');
    await cdp('Runtime.enable');
    await cdp('Network.enable');
    await cdp('Emulation.setDeviceMetricsOverride', {
      width: 1280,
      height: 720,
      deviceScaleFactor: 1,
      mobile: false,
    });

    await cdp('Page.navigate', { url: baseUrl });
    await sleep(450);
    // Poll briefly up to ~2.2s so async JS-initialized games (e.g. bundled canvas builders) finish mounting under parallel load
    for (let attempt = 0; attempt < 8; attempt++) {
      const ready = await cdp('Runtime.evaluate', {
        returnByValue: true,
        expression: `[...document.querySelectorAll('canvas')].some(c => { const r = c.getBoundingClientRect(); return r.width >= 100 && r.height >= 100; })`,
      });
      if (ready?.result?.value === true) break;
      await sleep(220);
    }
    await sleep(180);

    // Inspect live DOM: <canvas> bounds + leaf HUD controls overlap/clipping
    const domEval = await cdp('Runtime.evaluate', {
      returnByValue: true,
      expression: `(() => {
        const vw = window.innerWidth, vh = window.innerHeight;
        const canvases = [...document.querySelectorAll('canvas')].map(c => {
          const r = c.getBoundingClientRect();
          return { w: Math.round(r.width), h: Math.round(r.height), left: Math.round(r.left), top: Math.round(r.top), isStatic: c.dataset.wishsmithStatic === 'true' };
        });
        const staticPage = document.body?.dataset?.wishsmithStatic === 'true' || canvases.some(c => c.isStatic);
        const isHiddenInOffscreenDrawer = (el, r) => {
          if (el.hasAttribute('data-hud')) return false;
          const completelyOffscreen = r.bottom <= -2 || r.top >= vh + 2 || r.right <= -2 || r.left >= vw + 2;
          if (!completelyOffscreen) return false;
          let p = el.parentElement;
          while (p && p !== document.body && p !== document.documentElement) {
            const pst = getComputedStyle(p);
            if (pst.overflow === 'hidden' || pst.overflowY === 'hidden' || pst.overflowX === 'hidden' || pst.transform !== 'none') {
              return true;
            }
            p = p.parentElement;
          }
          return false;
        };
        const hudEls = [...document.querySelectorAll('button, [data-hud], .hud-item, h1, h2, .badge, .score, .hint, label')]
          .filter(el => {
            const st = getComputedStyle(el);
            if (st.display === 'none' || st.visibility === 'hidden' || parseFloat(st.opacity) < 0.05) return false;
            const r = el.getBoundingClientRect();
            if (r.width < 6 || r.height < 6) return false;
            if (isHiddenInOffscreenDrawer(el, r)) return false;
            return true;
          });
        const rects = hudEls.map(el => {
          const r = el.getBoundingClientRect();
          return { el, id: el.id || el.className || el.tagName, x: r.left, y: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height };
        });
        const clipped = [];
        const overlaps = [];
        for (const item of rects) {
          if (item.x < -2 || item.y < -2 || item.r > vw + 2 || item.b > vh + 2) {
            clipped.push({ id: item.id, rect: [Math.round(item.x), Math.round(item.y), Math.round(item.r), Math.round(item.b)] });
          }
        }
        for (let i = 0; i < rects.length; i++) {
          for (let j = i + 1; j < rects.length; j++) {
            const a = rects[i], b = rects[j];
            if (a.el.contains(b.el) || b.el.contains(a.el)) continue;
            const ix = Math.max(0, Math.min(a.r, b.r) - Math.max(a.x, b.x));
            const iy = Math.max(0, Math.min(a.b, b.b) - Math.max(a.y, b.y));
            if (ix * iy > 16) {
              overlaps.push({ a: a.id, b: b.id, area: Math.round(ix * iy) });
            }
          }
        }
        return { vw, vh, canvases, staticPage, hudCount: rects.length, clipped, overlaps };
      })()`,
    });
    const domInfo = domEval?.result?.value || { vw: 1280, vh: 720, canvases: [], clipped: [], overlaps: [], hudCount: 0, staticPage: false };

    const validCanvases = (domInfo.canvases || []).filter((c) => c.w >= 100 && c.h >= 100);
    const validCanvas = validCanvases.length > 0;
    const primaryCanvas = validCanvases.sort((a, b) => b.w * b.h - a.w * a.h)[0] || null;
    const canvasCropRect = primaryCanvas ? { x: primaryCanvas.left, y: primaryCanvas.top, w: primaryCanvas.w, h: primaryCanvas.h } : null;

    if (!validCanvas) {
      findings.push({
        severity: 'error',
        code: 'FC-WEB-CANVAS',
        file: resolvedEntry.entryRel,
        detail: `No visible <canvas> >= 100x100 rendered (found=${JSON.stringify(domInfo.canvases)})`,
        autoFixable: true,
      });
    }

    for (const cl of domInfo.clipped || []) {
      findings.push({
        severity: 'error',
        code: 'FC-RT-HUD-CLIP',
        file: 'dom-hud',
        detail: `HUD element '${cl.id}' clipped outside ${domInfo.vw}x${domInfo.vh} viewport (rect=${JSON.stringify(cl.rect)})`,
        autoFixable: true,
      });
    }
    for (const ov of domInfo.overlaps || []) {
      findings.push({
        severity: 'error',
        code: 'FC-RT-HUD-OVERLAP',
        file: 'dom-hud',
        detail: `HUD elements '${ov.a}' and '${ov.b}' overlap by ${ov.area} px^2`,
        autoFixable: false,
      });
    }

    // Capture BEFORE-input screenshot & run $0 visual pixel sanity strictly on primary <canvas> area (avoids false blowout from white page body margins!)
    const shotBefore = await cdp('Page.captureScreenshot', { format: 'png' });
    const pngBefore = Buffer.from(shotBefore.data, 'base64');
    const pixelSanity = analyzePngVisualSanity(pngBefore, canvasCropRect);

    const isBlownOut =
      (pixelSanity.blowout_fraction > 0.35 && pixelSanity.contrast_range < 0.35) ||
      (pixelSanity.pure_white_fraction > 0.96 && pixelSanity.luma_stddev < 0.04);
    const isPitchDark =
      (pixelSanity.dark_fraction > 0.80 && pixelSanity.contrast_range < 0.30) ||
      (pixelSanity.dark_fraction > 0.985 && pixelSanity.luma_stddev < 0.02);

    if (isBlownOut || isPitchDark) {
      findings.push({
        severity: 'error',
        code: 'FC-VIS-BLOWOUT',
        file: 'viewport',
        detail: `Canvas luminance out of range (blowout=${pixelSanity.blowout_fraction}, dark=${pixelSanity.dark_fraction}, contrast=${pixelSanity.contrast_range})`,
        autoFixable: false,
      });
    }
    const isFlat =
      (pixelSanity.distinct_color_buckets <= 2 && pixelSanity.contrast_range < 0.20) ||
      (pixelSanity.low_sat_fraction > 0.92 && pixelSanity.histogram_bins <= 2 && pixelSanity.contrast_range < 0.25);
    if (isFlat) {
      findings.push({
        severity: 'error',
        code: 'FC-VIS-FLAT',
        file: 'viewport',
        detail: `Blank or flat single-color render detected (colors=${pixelSanity.distinct_color_buckets}, bins=${pixelSanity.histogram_bins}, contrast=${pixelSanity.contrast_range})`,
        autoFixable: false,
      });
    }

    // Real player click + optional DOM Start/Play button + keyboard input probe via CDP
    const startBtnEval = await cdp('Runtime.evaluate', {
      returnByValue: true,
      expression: `(() => {
        const vw = window.innerWidth, vh = window.innerHeight;
        const cands = [...document.querySelectorAll('button, a, input[type="button"], input[type="submit"], [role="button"]')];
        const rx = /^\\s*(play|start|new game|begin|easy|beginner|normal|medium|play sprint|go|start game)\\b/i;
        for (const el of cands) {
          const txt = (el.innerText || el.value || '').trim();
          if (!rx.test(txt)) continue;
          const st = getComputedStyle(el);
          if (st.display === 'none' || st.visibility === 'hidden' || parseFloat(st.opacity) < 0.1) continue;
          const r = el.getBoundingClientRect();
          if (r.width >= 16 && r.height >= 12 && r.left >= 0 && r.top >= 0 && r.right <= vw && r.bottom <= vh) {
            return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2), label: txt.slice(0, 32) };
          }
        }
        return null;
      })()`,
    });
    const startBtn = startBtnEval?.result?.value || null;
    if (startBtn) {
      await cdp('Input.dispatchMouseEvent', { type: 'mousePressed', x: startBtn.x, y: startBtn.y, button: 'left', clickCount: 1 });
      await sleep(35);
      await cdp('Input.dispatchMouseEvent', { type: 'mouseReleased', x: startBtn.x, y: startBtn.y, button: 'left', clickCount: 1 });
      await sleep(160);
    }
    if (primaryCanvas) {
      const cx = Math.max(4, Math.min(1276, Math.round(primaryCanvas.left + primaryCanvas.w / 2)));
      const cy = Math.max(4, Math.min(716, Math.round(primaryCanvas.top + primaryCanvas.h / 2)));
      await cdp('Input.dispatchMouseEvent', { type: 'mousePressed', x: cx, y: cy, button: 'left', clickCount: 1 });
      await sleep(30);
      await cdp('Input.dispatchMouseEvent', { type: 'mouseReleased', x: cx, y: cy, button: 'left', clickCount: 1 });
      await sleep(40);
    }
    const keySeq = [
      { key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 },
      { key: '1', code: 'Digit1', windowsVirtualKeyCode: 49 },
      { key: 'ArrowRight', code: 'ArrowRight', windowsVirtualKeyCode: 39 },
      { key: 'd', code: 'KeyD', windowsVirtualKeyCode: 68 },
      { key: ' ', code: 'Space', windowsVirtualKeyCode: 32 },
      { key: 'e', code: 'KeyE', windowsVirtualKeyCode: 69 },
    ];
    for (const k of keySeq) {
      await cdp('Input.dispatchKeyEvent', { type: 'keyDown', ...k });
      await sleep(85);
      await cdp('Input.dispatchKeyEvent', { type: 'keyUp', ...k });
      await sleep(25);
    }
    await sleep(160);
    // Reset accidental browser scroll from Space/Arrow keys so page scrolling never spoofs canvas animation!
    await cdp('Runtime.evaluate', { expression: 'window.scrollTo(0, 0);' });
    await sleep(30);

    const shotAfter = await cdp('Page.captureScreenshot', { format: 'png' });
    const pngAfter = Buffer.from(shotAfter.data, 'base64');
    const frameDiff = computePngDiffFraction(pngBefore, pngAfter, canvasCropRect);

    if (validCanvas && !domInfo.staticPage && runtimeErrors.length === 0 && frameDiff < 0.0005) {
      findings.push({
        severity: 'error',
        code: 'FC-RT-STUCK',
        file: 'canvas',
        detail: `Game frame did not change after real keyboard inputs (diff=${frameDiff}); player loop appears frozen or unwired`,
        autoFixable: false,
      });
    }

    for (const err of runtimeErrors) {
      findings.push({ severity: 'error', code: 'FC-RT-ERR', file: 'browser-runtime', detail: err, autoFixable: false });
    }
    for (const fa of failedAssets) {
      findings.push({ severity: 'error', code: 'FC-RES-01', file: 'browser-network', detail: `HTTP asset load failed: ${fa}`, autoFixable: false });
    }

    let screenshotAbs = null;
    if (tier === 'visual' || opts.screenshotPath) {
      screenshotAbs = resolve(opts.screenshotPath || join(absDir, '.wishsmith-cache', 'web_visual_proof.png'));
      mkdirSync(dirname(screenshotAbs), { recursive: true });
      writeFileSync(screenshotAbs, pngAfter);
    }

    return {
      ok: findings.every((f) => f.severity !== 'error'),
      findings,
      stats: {
        schema: 'wishsmith.web_probe_report/1',
        engine: 'web_game',
        browser: browserBin,
        canvases: domInfo.canvases.length,
        hud_controls: domInfo.hudCount,
        pixel_sanity: pixelSanity,
        input_frame_diff: frameDiff,
        screenshot: screenshotAbs,
        screenshot_bytes: screenshotAbs ? pngAfter.length : 0,
      },
    };
  } finally {
    try {
      if (ws) ws.close();
    } catch {}
    try {
      child.kill();
    } catch {}
    await new Promise((r) => server.close(r));
    await sleep(80);
    try {
      rmSync(userDataDir, { recursive: true, force: true });
    } catch {}
  }
}

/**
 * Synchronous wrapper matching runFloatCheck() ergonomics by invoking this module in a clean child process.
 */
export function runWebRuntimeCheckSync(projectDir, opts = {}) {
  const selfPath = fileURLToPath(import.meta.url);
  const args = [selfPath, '--runtime-check', resolve(projectDir), '--tier', opts.tier || 'full'];
  if (opts.browserPath) args.push('--browser', opts.browserPath);
  if (opts.screenshotPath) args.push('--screenshot', resolve(opts.screenshotPath));
  const res = spawnSync(process.execPath, args, { encoding: 'utf8', timeout: 75000 });
  if (res.error) {
    return {
      ok: false,
      findings: [{ severity: 'error', code: 'FC-RT-EXEC', file: 'web-adapter', detail: res.error.message, autoFixable: false }],
      stats: { engine: 'web_game' },
    };
  }
  try {
    return JSON.parse((res.stdout || '').trim());
  } catch {
    return {
      ok: false,
      findings: [{ severity: 'error', code: 'FC-RT-PROBE', file: 'web-adapter', detail: (res.stderr || res.stdout || 'web probe crashed').slice(0, 400), autoFixable: false }],
      stats: { engine: 'web_game' },
    };
  }
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  const args = process.argv.slice(2);
  if (args[0] === '--runtime-check' && args[1]) {
    const getArg = (flag) => {
      const i = args.indexOf(flag);
      return i !== -1 && args[i + 1] ? args[i + 1] : null;
    };
    runWebRuntimeCheckAsync(args[1], {
      tier: getArg('--tier') || 'full',
      browserPath: getArg('--browser'),
      screenshotPath: getArg('--screenshot'),
    })
      .then((report) => {
        process.stdout.write(JSON.stringify(report));
        process.exit(0);
      })
      .catch((err) => {
        process.stdout.write(
          JSON.stringify({
            ok: false,
            findings: [{ severity: 'error', code: 'FC-RT-PROBE', file: 'web-adapter', detail: err.message, autoFixable: false }],
            stats: { engine: 'web_game' },
          }),
        );
        process.exit(0);
      });
  }
}

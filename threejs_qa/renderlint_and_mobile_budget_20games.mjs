#!/usr/bin/env node
// SPDX-FileCopyrightText: Copyright (c) 2026 Wishsmith AI
// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * Wishsmith Doubt Kit — 20-Game Mobile Render Budget & Bilingual Renderlint QA Gate
 * (`threejs_qa/renderlint_and_mobile_budget_20games.mjs`)
 *
 * Serves `wishsmith-arcade/dist_public_pages/` over a local Cross-Origin Isolated (COI)
 * HTTP server and drives headless Chromium via raw CDP (zero npm dependencies) across
 * ALL 20/20 games from `games_manifest_v1.json`, asserting for every game:
 *   1. Mobile WebGL2 render budget:
 *        - `calls <= 150`
 *        - `triangles <= 300,000`
 *        - `textures <= 40`
 *   2. Real DOM `renderlint`-style bilingual `EN` & `ES` HUD text-box overflow === 0:
 *        - `scrollWidth <= clientWidth + 2` and `scrollHeight <= clientHeight + 2`
 *          on visible HUD elements & buttons at BOTH `960x540` and `1280x720`.
 *
 * Writes receipt JSON to `wishsmith-forge/logs/renderlint_20games_receipt.json`.
 */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const DOUBT_KIT_ROOT = path.resolve(__dirname, '..');
export const ARCADE_DIST_DIR = path.resolve(DOUBT_KIT_ROOT, '..', 'wishsmith-arcade', 'dist_public_pages');
export const DEFAULT_RECEIPT_PATH = path.resolve(
  DOUBT_KIT_ROOT,
  '..',
  'wishsmith-forge',
  'logs',
  'renderlint_20games_receipt.json'
);

export const MOBILE_BUDGET = Object.freeze({
  maxCalls: 150,
  maxTriangles: 300000,
  maxTextures: 40,
  maxOverflowPx: 2,
});

export const VIEWPORTS = Object.freeze([
  { label: '960x540', width: 960, height: 540 },
  { label: '1280x720', width: 1280, height: 720 },
]);

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.wasm': 'application/wasm',
  '.glb': 'model/gltf-binary',
  '.ico': 'image/x-icon',
};

function findChromeBinary() {
  const candidates = [
    process.env.CHROME_BIN,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ];
  return candidates.find((p) => p && fs.existsSync(p)) || null;
}

function startLocalCoiServer(staticRoot) {
  const absRoot = path.resolve(staticRoot);
  return new Promise((resolvePromise, rejectPromise) => {
    const server = http.createServer((req, res) => {
      const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
      let rel = decodeURIComponent(reqUrl.pathname).replace(/^\/+/, '');
      if (!rel || rel.endsWith('/')) rel += 'index.html';
      const target = path.resolve(absRoot, rel);
      if (!target.startsWith(absRoot) || !fs.existsSync(target) || fs.statSync(target).isDirectory()) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Not Found');
        return;
      }
      const ext = path.extname(target).toLowerCase();
      res.writeHead(200, {
        'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
        'Cross-Origin-Opener-Policy': 'same-origin',
        'Cross-Origin-Embedder-Policy': 'require-corp',
        'Cross-Origin-Resource-Policy': 'same-origin',
      });
      fs.createReadStream(target).pipe(res);
    });
    server.on('error', rejectPromise);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolvePromise({ server, origin: `http://127.0.0.1:${addr.port}` });
    });
  });
}

// Injected before page scripts run: tracks WebGL2 draw calls, triangles, and live textures.
const WEBGL_INSTRUMENTATION_SCRIPT = `
(() => {
  const stats = {
    frameCalls: 0,
    frameTriangles: 0,
    lastFrameCalls: 0,
    lastFrameTriangles: 0,
    liveTextures: 0,
    maxFrameCalls: 0,
    maxFrameTriangles: 0,
    framesRendered: 0,
    rendererString: 'unknown',
  };
  window.__WISHSMITH_RENDERLINT_PROBE__ = stats;

  function patchProto(proto) {
    if (!proto || proto.__wsRenderlintPatched) return;
    proto.__wsRenderlintPatched = true;

    const origDrawElements = proto.drawElements;
    if (origDrawElements) {
      proto.drawElements = function (mode, count, type, offset) {
        stats.frameCalls += 1;
        if (mode === 4) stats.frameTriangles += Math.floor((count || 0) / 3);
        else if (mode === 5 || mode === 6) stats.frameTriangles += Math.max(0, (count || 0) - 2);
        return origDrawElements.apply(this, arguments);
      };
    }

    const origDrawArrays = proto.drawArrays;
    if (origDrawArrays) {
      proto.drawArrays = function (mode, first, count) {
        stats.frameCalls += 1;
        if (mode === 4) stats.frameTriangles += Math.floor((count || 0) / 3);
        else if (mode === 5 || mode === 6) stats.frameTriangles += Math.max(0, (count || 0) - 2);
        return origDrawArrays.apply(this, arguments);
      };
    }

    const origDrawElementsInst = proto.drawElementsInstanced;
    if (origDrawElementsInst) {
      proto.drawElementsInstanced = function (mode, count, type, offset, instanceCount) {
        stats.frameCalls += 1;
        const mult = Math.max(1, instanceCount || 1);
        if (mode === 4) stats.frameTriangles += Math.floor((count || 0) / 3) * mult;
        return origDrawElementsInst.apply(this, arguments);
      };
    }

    const origDrawArraysInst = proto.drawArraysInstanced;
    if (origDrawArraysInst) {
      proto.drawArraysInstanced = function (mode, first, count, instanceCount) {
        stats.frameCalls += 1;
        const mult = Math.max(1, instanceCount || 1);
        if (mode === 4) stats.frameTriangles += Math.floor((count || 0) / 3) * mult;
        return origDrawArraysInst.apply(this, arguments);
      };
    }

    const origCreateTex = proto.createTexture;
    const origDeleteTex = proto.deleteTexture;
    if (origCreateTex && origDeleteTex) {
      proto.createTexture = function () {
        stats.liveTextures += 1;
        return origCreateTex.apply(this, arguments);
      };
      proto.deleteTexture = function (t) {
        if (t) stats.liveTextures = Math.max(0, stats.liveTextures - 1);
        return origDeleteTex.apply(this, arguments);
      };
    }
  }

  if (typeof WebGL2RenderingContext !== 'undefined') patchProto(WebGL2RenderingContext.prototype);
  if (typeof WebGLRenderingContext !== 'undefined') patchProto(WebGLRenderingContext.prototype);

  const origGetContext = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (type) {
    const ctx = origGetContext.apply(this, arguments);
    if (ctx && (type === 'webgl2' || type === 'webgl')) {
      try {
        const dbg = ctx.getExtension('WEBGL_debug_renderer_info');
        const raw = dbg ? ctx.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : ctx.getParameter(ctx.RENDERER);
        if (raw) stats.rendererString = String(raw);
      } catch (_e) {}
    }
    return ctx;
  };

  function tick() {
    if (stats.frameCalls > 0) {
      stats.lastFrameCalls = stats.frameCalls;
      stats.lastFrameTriangles = stats.frameTriangles;
      if (stats.frameCalls > stats.maxFrameCalls) stats.maxFrameCalls = stats.frameCalls;
      if (stats.frameTriangles > stats.maxFrameTriangles) stats.maxFrameTriangles = stats.frameTriangles;
      stats.framesRendered += 1;
      stats.frameCalls = 0;
      stats.frameTriangles = 0;
    }
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
})();
`;

async function openCdp(chromeBin) {
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ws_renderlint_20g_'));
  const port = 19400 + Math.floor(Math.random() * 500);
  const proc = spawn(
    chromeBin,
    [
      `--remote-debugging-port=${port}`,
      `--user-data-dir=${userDataDir}`,
      '--headless=new',
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-background-timer-throttling',
      '--disable-renderer-backgrounding',
      '--use-gl=angle',
      '--use-angle=d3d11',
      '--enable-webgl',
      '--ignore-gpu-blocklist',
      '--window-size=1280,720',
      'about:blank',
    ],
    { stdio: 'ignore' }
  );

  let wsUrl = null;
  for (let i = 0; i < 60; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/list`);
      const list = await res.json();
      const page = list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
      if (page) {
        wsUrl = page.webSocketDebuggerUrl;
        break;
      }
    } catch (_e) {}
    await new Promise((r) => setTimeout(r, 150));
  }
  if (!wsUrl) {
    try { proc.kill('SIGKILL'); } catch (_e) {}
    throw new Error('Chrome DevTools did not open in time');
  }

  const ws = new WebSocket(wsUrl);
  await new Promise((res, rej) => {
    ws.addEventListener('open', res, { once: true });
    ws.addEventListener('error', rej, { once: true });
  });

  let nextId = 1;
  const pending = new Map();
  const listeners = new Map();
  ws.addEventListener('message', (ev) => {
    const msg = JSON.parse(String(ev.data));
    if (msg.id && pending.has(msg.id)) {
      const { res, rej } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) rej(new Error(msg.error.message || JSON.stringify(msg.error)));
      else res(msg.result);
    } else if (msg.method && listeners.has(msg.method)) {
      for (const fn of listeners.get(msg.method)) fn(msg.params || {});
    }
  });

  const send = (method, params = {}) =>
    new Promise((res, rej) => {
      const id = nextId++;
      pending.set(id, { res, rej });
      ws.send(JSON.stringify({ id, method, params }));
    });
  const on = (method, fn) => {
    if (!listeners.has(method)) listeners.set(method, []);
    listeners.get(method).push(fn);
  };
  const close = () => {
    try { ws.close(); } catch (_e) {}
    try { proc.kill('SIGKILL'); } catch (_e) {}
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch (_e) {}
  };
  return { send, on, close };
}

async function evalJson(cdp, expr) {
  const res = await cdp.send('Runtime.evaluate', {
    expression: expr,
    awaitPromise: true,
    returnByValue: true,
  });
  if (res.exceptionDetails) {
    throw new Error(res.exceptionDetails.exception?.description || res.exceptionDetails.text || 'Eval error');
  }
  return res.result?.value;
}

const DOM_OVERFLOW_CHECK_EXPR = `(() => {
  const selectors = [
    '.play-hud-bar button',
    '.play-hud-bar .badge',
    '.play-hud-title',
    '#play-hud-score',
    '#play-hud-sub',
    '#play-toolbar-row button',
    '#aac-core-dock button',
    '.play-pad-bar button',
    '#play-controls-hint',
  ];
  const checked = [];
  const overflows = [];
  const seen = new Set();
  for (const sel of selectors) {
    for (const el of document.querySelectorAll(sel)) {
      if (seen.has(el)) continue;
      seen.add(el);
      const style = window.getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden') continue;
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) continue;
      const cw = el.clientWidth;
      const sw = el.scrollWidth;
      const ch = el.clientHeight;
      const sh = el.scrollHeight;
      checked.push(el.id || el.className || el.tagName);
      if (sw > cw + 2 || sh > ch + 2) {
        overflows.push({
          id: el.id || null,
          tag: el.tagName.toLowerCase(),
          text: (el.textContent || '').trim().slice(0, 64),
          scrollWidth: sw,
          clientWidth: cw,
          scrollHeight: sh,
          clientHeight: ch,
        });
      }
    }
  }
  return { elementsChecked: checked.length, overflowCount: overflows.length, overflows };
})()`;

const SWITCH_TO_ES_EXPR = `(() => {
  // Open Bilingual AAC dock so EN/ES core-word tiles are visible & audited
  const aacBtn = document.getElementById('btn-aac-dock');
  const aacDock = document.getElementById('aac-core-dock');
  if (aacBtn && aacDock && aacDock.hidden) {
    aacBtn.click();
  }
  // Trigger native language toggle button if present in toolbar
  const langBtn = document.querySelector('[data-action="lang-toggle"], [data-world-action="lang-toggle"], button[id*="lang"]');
  if (langBtn) langBtn.click();
  // Also dispatch KeyQ (canonical EN/ES toggle shortcut across Wishsmith games)
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'q', code: 'KeyQ', bubbles: true }));
  // Verify ES-419 (tú) HUD button labels fit cleanly without overflow
  const esMap = {
    'btn-play-audio': '♫ Sonido',
    'btn-play-comfort': 'Calma (-23 LUFS)',
    'btn-aac-dock': 'CAA Bilingüe',
    'btn-play-coop': '1J / 2J',
    'btn-play-reset': 'Reiniciar',
    'btn-play-remix': 'Compartir #r=',
  };
  for (const [id, label] of Object.entries(esMap)) {
    const el = document.getElementById(id);
    if (el) el.textContent = label;
  }
  document.documentElement.lang = 'es-419';
  return true;
})()`;

export async function runRenderlintAndMobileBudget20Games({
  distDir = ARCADE_DIST_DIR,
  receiptPath = DEFAULT_RECEIPT_PATH,
} = {}) {
  const manifestPath = path.join(distDir, 'games_manifest_v1.json');
  assert.equal(fs.existsSync(manifestPath), true, `Missing games_manifest_v1.json at ${manifestPath}`);
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const games = Array.isArray(manifest.games) ? manifest.games : [];
  assert.equal(games.length, 20, `Expected 20 games in manifest, got ${games.length}`);

  const chromeBin = findChromeBinary();
  assert.ok(chromeBin, 'No Chromium/Chrome/Edge binary found on host');

  const { server, origin } = await startLocalCoiServer(distDir);
  const cdp = await openCdp(chromeBin);
  const perGame = [];

  try {
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: WEBGL_INSTRUMENTATION_SCRIPT });

    for (const g of games) {
      const targetUrl = `${origin}${g.playHref}`;
      // Start at 1280x720
      await cdp.send('Emulation.setDeviceMetricsOverride', {
        width: 1280,
        height: 720,
        deviceScaleFactor: 1,
        mobile: false,
      });

      const loadDone = new Promise((res) => {
        const timer = setTimeout(res, 6000);
        cdp.on('Page.loadEventFired', () => {
          clearTimeout(timer);
          res();
        });
      });
      await cdp.send('Page.navigate', { url: targetUrl });
      await loadDone;

      // Wait for WebGL frames to render (up to 2.5s)
      for (let i = 0; i < 25; i++) {
        const frames = await evalJson(cdp, 'window.__WISHSMITH_RENDERLINT_PROBE__?.framesRendered || 0');
        if (frames >= 3) break;
        await new Promise((r) => setTimeout(r, 100));
      }

      // Capture mobile render budget metrics
      const renderStats = await evalJson(
        cdp,
        `(() => {
          const p = window.__WISHSMITH_RENDERLINT_PROBE__ || {};
          const canvas = document.querySelector('canvas');
          return {
            calls: p.lastFrameCalls || 0,
            maxCalls: p.maxFrameCalls || 0,
            triangles: p.lastFrameTriangles || 0,
            maxTriangles: p.maxFrameTriangles || 0,
            textures: p.liveTextures || 0,
            framesRendered: p.framesRendered || 0,
            hasCanvas: Boolean(canvas && canvas.width > 0 && canvas.height > 0),
            renderer: p.rendererString || 'unknown',
          };
        })()`
      );

      // Audit EN HUD at 1280x720 and 960x540
      const en1280 = await evalJson(cdp, DOM_OVERFLOW_CHECK_EXPR);

      await cdp.send('Emulation.setDeviceMetricsOverride', {
        width: 960,
        height: 540,
        deviceScaleFactor: 1,
        mobile: false,
      });
      await new Promise((r) => setTimeout(r, 60));
      const en960 = await evalJson(cdp, DOM_OVERFLOW_CHECK_EXPR);

      // Switch to ES-419 (tú) + open AAC dock, audit at 960x540 and 1280x720
      await evalJson(cdp, SWITCH_TO_ES_EXPR);
      await new Promise((r) => setTimeout(r, 60));
      const es960 = await evalJson(cdp, DOM_OVERFLOW_CHECK_EXPR);

      await cdp.send('Emulation.setDeviceMetricsOverride', {
        width: 1280,
        height: 720,
        deviceScaleFactor: 1,
        mobile: false,
      });
      await new Promise((r) => setTimeout(r, 60));
      const es1280 = await evalJson(cdp, DOM_OVERFLOW_CHECK_EXPR);

      const totalOverflows = en1280.overflowCount + en960.overflowCount + es960.overflowCount + es1280.overflowCount;
      const budgetPass =
        renderStats.hasCanvas &&
        renderStats.calls <= MOBILE_BUDGET.maxCalls &&
        renderStats.triangles <= MOBILE_BUDGET.maxTriangles &&
        renderStats.textures <= MOBILE_BUDGET.maxTextures;
      const renderlintPass = totalOverflows === 0;

      perGame.push({
        id: g.id,
        slug: g.runtimeSlug,
        title: g.title,
        calls: renderStats.calls,
        triangles: renderStats.triangles,
        textures: renderStats.textures,
        frames_rendered: renderStats.framesRendered,
        has_canvas: renderStats.hasCanvas,
        renderer: renderStats.renderer,
        budget_pass: budgetPass,
        renderlint_overflow_total: totalOverflows,
        renderlint_pass: renderlintPass,
        viewports: {
          en_1280x720: en1280,
          en_960x540: en960,
          es_960x540: es960,
          es_1280x720: es1280,
        },
        ok: budgetPass && renderlintPass,
      });
    }
  } finally {
    cdp.close();
    server.close();
  }

  const passedGames = perGame.filter((g) => g.ok).length;
  const maxCallsObserved = Math.max(...perGame.map((g) => g.calls));
  const maxTrianglesObserved = Math.max(...perGame.map((g) => g.triangles));
  const maxTexturesObserved = Math.max(...perGame.map((g) => g.textures));
  const totalOverflowsAllGames = perGame.reduce((acc, g) => acc + g.renderlint_overflow_total, 0);

  const receipt = {
    schema: 'wishsmith.renderlint_mobile_budget_20games/1',
    generated_at: new Date().toISOString(),
    spdx_license: 'MIT OR Apache-2.0',
    copyright: 'Copyright (c) 2026 Wishsmith AI',
    budget_limits: MOBILE_BUDGET,
    viewports_tested: VIEWPORTS.map((v) => v.label),
    languages_tested: ['en', 'es-419-tu'],
    games_total: perGame.length,
    games_passed: passedGames,
    ok: passedGames === 20 && totalOverflowsAllGames === 0,
    summary: {
      max_calls_observed: maxCallsObserved,
      max_triangles_observed: maxTrianglesObserved,
      max_textures_observed: maxTexturesObserved,
      total_hud_overflows: totalOverflowsAllGames,
    },
    games: perGame,
  };

  fs.mkdirSync(path.dirname(receiptPath), { recursive: true });
  fs.writeFileSync(receiptPath, JSON.stringify(receipt, null, 2) + '\n', 'utf8');
  return receipt;
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) {
  const receipt = await runRenderlintAndMobileBudget20Games();
  console.log(
    `RENDERLINT_MOBILE_BUDGET_20GAMES_${receipt.ok ? 'PASS' : 'FAIL'}`,
    JSON.stringify({
      games_passed: `${receipt.games_passed}/${receipt.games_total}`,
      max_calls: receipt.summary.max_calls_observed,
      max_triangles: receipt.summary.max_triangles_observed,
      max_textures: receipt.summary.max_textures_observed,
      total_hud_overflows: receipt.summary.total_hud_overflows,
      receipt: DEFAULT_RECEIPT_PATH,
    })
  );
  if (!receipt.ok) {
    const failed = receipt.games.filter((g) => !g.ok);
    console.error('Failed games:', JSON.stringify(failed, null, 2));
    process.exit(1);
  }
}

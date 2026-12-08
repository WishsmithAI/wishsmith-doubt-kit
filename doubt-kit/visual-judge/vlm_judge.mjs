#!/usr/bin/env node
// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * Wishsmith AI — Zero-Dependency VLM Visual Playtest Critic & 4-Angle 3D Asset Gate
 *
 * Combines:
 *   1. Pure-Node PNG pixel-composition telemetry (zlib inflate + scanline unfilter, 0 npm deps):
 *      - Luminance mean/std, dynamic range, color saturation entropy, edge detail density
 *      - Center subject occupancy vs background, top/bottom HUD band contrast
 *      - Instant deterministic rejection of black, white, flat, or severely clipped frames
 *   2. Pluggable Vision-Language Model (VLM) Critic (Ollama `qwen2.5vl:7b` / `gemma3:12b` or OpenAI-compat):
 *      - Game Playtest Mode: scores visual_clarity, lighting_and_contrast, hud_readability,
 *        spatial_composition, playability_polish (0-100) + structured repair_directives[]
 *      - 3D Asset 4-Angle Gate (`--asset-prompt`): scores silhouette, prompt_fidelity, texture_quality (1-10)
 *        and outputs `pass` (>= 7.0) + `retry_prompt` for Forge v2 auto-regeneration.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync, inflateSync } from 'node:zlib';

const PNG_SIG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

function paeth(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

export function decodePngRgba(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 33 || !buf.subarray(0, 8).equals(PNG_SIG)) {
    throw new Error('Invalid PNG signature');
  }
  let pos = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  const idatChunks = [];
  let palette = null;

  while (pos + 12 <= buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.subarray(pos + 4, pos + 8).toString('ascii');
    const data = buf.subarray(pos + 8, pos + 8 + len);
    pos += 12 + len;
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
    } else if (type === 'PLTE') {
      palette = data;
    } else if (type === 'IDAT') {
      idatChunks.push(data);
    } else if (type === 'IEND') {
      break;
    }
  }
  if (!width || !height || !idatChunks.length) throw new Error('Incomplete PNG chunks');
  if (bitDepth !== 8) throw new Error(`Unsupported PNG bitDepth=${bitDepth}`);

  const bppMap = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };
  const bpp = bppMap[colorType];
  if (!bpp) throw new Error(`Unsupported PNG colorType=${colorType}`);

  const raw = inflateSync(Buffer.concat(idatChunks));
  const stride = width * bpp;
  const recon = Buffer.alloc(height * stride);

  let inOff = 0;
  for (let y = 0; y < height; y++) {
    const ftype = raw[inOff++];
    const rowOff = y * stride;
    const prevOff = (y - 1) * stride;
    for (let x = 0; x < stride; x++) {
      const val = raw[inOff++];
      const a = x >= bpp ? recon[rowOff + x - bpp] : 0;
      const b = y > 0 ? recon[prevOff + x] : 0;
      const c = x >= bpp && y > 0 ? recon[prevOff + x - bpp] : 0;
      let out = val;
      if (ftype === 1) out = (val + a) & 255;
      else if (ftype === 2) out = (val + b) & 255;
      else if (ftype === 3) out = (val + ((a + b) >> 1)) & 255;
      else if (ftype === 4) out = (val + paeth(a, b, c)) & 255;
      recon[rowOff + x] = out;
    }
  }

  const rgba = new Uint8Array(width * height * 4);
  for (let i = 0, p = 0; i < width * height; i++, p += 4) {
    const src = i * bpp;
    if (colorType === 6) {
      rgba[p] = recon[src];
      rgba[p + 1] = recon[src + 1];
      rgba[p + 2] = recon[src + 2];
      rgba[p + 3] = recon[src + 3];
    } else if (colorType === 2) {
      rgba[p] = recon[src];
      rgba[p + 1] = recon[src + 1];
      rgba[p + 2] = recon[src + 2];
      rgba[p + 3] = 255;
    } else if (colorType === 0) {
      rgba[p] = rgba[p + 1] = rgba[p + 2] = recon[src];
      rgba[p + 3] = 255;
    } else if (colorType === 4) {
      rgba[p] = rgba[p + 1] = rgba[p + 2] = recon[src];
      rgba[p + 3] = recon[src + 1];
    } else if (colorType === 3 && palette) {
      const idx = recon[src] * 3;
      rgba[p] = palette[idx] ?? 0;
      rgba[p + 1] = palette[idx + 1] ?? 0;
      rgba[p + 2] = palette[idx + 2] ?? 0;
      rgba[p + 3] = 255;
    }
  }
  return { width, height, rgba };
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const tBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([tBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([lenBuf, body, crcBuf]);
}

export function encodePngRgba(width, height, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const raw = Buffer.alloc(height * (1 + width * 4));
  for (let y = 0; y < height; y++) {
    const dst = y * (1 + width * 4);
    raw[dst] = 0;
    raw.set(rgba.subarray(y * width * 4, (y + 1) * width * 4), dst + 1);
  }
  return Buffer.concat([
    PNG_SIG,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', deflateSync(raw)),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

export function analyzePngTelemetry(pngPath) {
  const buf = readFileSync(pngPath);
  const { width, height, rgba } = decodePngRgba(buf);
  const stepX = Math.max(1, Math.floor(width / 160));
  const stepY = Math.max(1, Math.floor(height / 120));

  let n = 0;
  let lumSum = 0;
  let lumSqSum = 0;
  let satSum = 0;
  let edgeSum = 0;
  let edgeCount = 0;
  let darkPx = 0;
  let brightPx = 0;
  const colorBuckets = new Set();

  let hudN = 0;
  let hudLumSum = 0;
  let hudLumSq = 0;

  let centerNonBg = 0;
  let centerN = 0;
  // Corner median estimate for background color (asset studio checks)
  const bgR = rgba[0];
  const bgG = rgba[1];
  const bgB = rgba[2];

  const lumAt = (x, y) => {
    const i = (y * width + x) * 4;
    return 0.2126 * rgba[i] + 0.7152 * rgba[i + 1] + 0.0722 * rgba[i + 2];
  };

  for (let y = 0; y < height; y += stepY) {
    for (let x = 0; x < width; x += stepX) {
      const i = (y * width + x) * 4;
      const r = rgba[i];
      const g = rgba[i + 1];
      const b = rgba[i + 2];
      const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      const maxC = Math.max(r, g, b);
      const minC = Math.min(r, g, b);
      const sat = maxC > 0 ? (maxC - minC) / maxC : 0;

      n++;
      lumSum += lum;
      lumSqSum += lum * lum;
      satSum += sat;
      if (lum < 14) darkPx++;
      if (lum > 245) brightPx++;
      colorBuckets.add(((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4));

      if (x + stepX < width && y + stepY < height) {
        const dx = Math.abs(lum - lumAt(x + stepX, y));
        const dy = Math.abs(lum - lumAt(x, y + stepY));
        edgeSum += dx + dy;
        edgeCount++;
      }

      if (y < height * 0.16) {
        hudN++;
        hudLumSum += lum;
        hudLumSq += lum * lum;
      }

      if (x > width * 0.2 && x < width * 0.8 && y > height * 0.2 && y < height * 0.8) {
        centerN++;
        const dist = Math.abs(r - bgR) + Math.abs(g - bgG) + Math.abs(b - bgB);
        if (dist > 45) centerNonBg++;
      }
    }
  }

  const lumMean = lumSum / Math.max(1, n);
  const lumStd = Math.sqrt(Math.max(0, lumSqSum / Math.max(1, n) - lumMean * lumMean));
  const hudMean = hudLumSum / Math.max(1, hudN);
  const hudStd = Math.sqrt(Math.max(0, hudLumSq / Math.max(1, hudN) - hudMean * hudMean));
  const satMean = satSum / Math.max(1, n);
  const edgeDensity = edgeSum / Math.max(1, edgeCount);
  const darkRatio = darkPx / Math.max(1, n);
  const brightRatio = brightPx / Math.max(1, n);
  const centerSubjectRatio = centerNonBg / Math.max(1, centerN);

  return {
    width,
    height,
    sampled_pixels: n,
    unique_color_buckets: colorBuckets.size,
    luminance_mean: Number(lumMean.toFixed(2)),
    luminance_std: Number(lumStd.toFixed(2)),
    saturation_mean: Number(satMean.toFixed(3)),
    edge_density: Number(edgeDensity.toFixed(2)),
    dark_pixel_ratio: Number(darkRatio.toFixed(3)),
    bright_pixel_ratio: Number(brightRatio.toFixed(3)),
    hud_band_contrast_std: Number(hudStd.toFixed(2)),
    center_subject_ratio: Number(centerSubjectRatio.toFixed(3)),
  };
}

export function computeFrameMotionDelta(pngPathA, pngPathB, threshold = 0.008) {
  const a = decodePngRgba(readFileSync(resolve(pngPathA)));
  const b = decodePngRgba(readFileSync(resolve(pngPathB)));
  if (a.width !== b.width || a.height !== b.height) {
    return { ok: false, motion_detected: false, changed_ratio: 0, mean_abs_diff: 0, error: 'frame dimensions mismatch' };
  }
  const totalPx = a.width * a.height;
  const step = Math.max(1, Math.floor(totalPx / 25000));
  let sampled = 0;
  let changed = 0;
  let diffSum = 0;
  for (let p = 0; p < totalPx; p += step) {
    const i = p * 4;
    const d = (Math.abs(a.rgba[i] - b.rgba[i]) + Math.abs(a.rgba[i + 1] - b.rgba[i + 1]) + Math.abs(a.rgba[i + 2] - b.rgba[i + 2])) / 3;
    diffSum += d;
    if (d > 10) changed++;
    sampled++;
  }
  const changedRatio = changed / Math.max(1, sampled);
  const meanAbsDiff = diffSum / Math.max(1, sampled);
  const motionDetected = changedRatio >= threshold;
  return {
    ok: motionDetected,
    motion_detected: motionDetected,
    changed_ratio: Number(changedRatio.toFixed(4)),
    mean_abs_diff: Number(meanAbsDiff.toFixed(2)),
    threshold,
    sampled_pixels: sampled,
  };
}

export function scoreHeuristicGameFrame(t) {
  const issues = [];
  const repairDirectives = [];

  const isBlank = t.unique_color_buckets <= 3 || t.luminance_std < 4.0;
  const isPitchBlack = t.dark_pixel_ratio > 0.92;
  const isBlownWhite = t.bright_pixel_ratio > 0.92;

  let visualClarity = Math.min(100, Math.round(t.unique_color_buckets * 1.1 + t.edge_density * 2.2));
  let lighting = 82;
  if (isPitchBlack) {
    lighting = 8;
    issues.push('Frame is >92% pitch black (missing DirectionalLight3D, unlit camera, or failed render loop).');
    repairDirectives.push('Ensure Camera3D looks toward lit gameplay arena and add DirectionalLight3D + Environment ambient light.');
  } else if (isBlownWhite) {
    lighting = 20;
    issues.push('Frame is >92% blown-out white (overexposed lighting or blank background).');
    repairDirectives.push('Lower light energy or draw a sky/ground background with clear foreground contrast.');
  } else if (t.luminance_std < 12) {
    lighting = 45;
    issues.push(`Low luminance contrast (std=${t.luminance_std}). Scene looks flat or washed out.`);
    repairDirectives.push('Increase contrast between sky, ground, playable character, and obstacles.');
  } else {
    lighting = Math.min(100, Math.round(55 + Math.min(45, t.luminance_std * 0.9)));
  }

  let hudReadability = t.hud_band_contrast_std >= 10 ? Math.min(100, Math.round(62 + t.hud_band_contrast_std * 0.8)) : 45;
  if (isBlank) {
    visualClarity = 5;
    hudReadability = 5;
    issues.push(`Blank or single-color frame detected (unique_color_buckets=${t.unique_color_buckets}, lum_std=${t.luminance_std}).`);
    repairDirectives.push('Verify render loop draws visible gameplay geometry and non-empty HUD on frame 1.');
  }

  const spatialComp = isBlank
    ? 5
    : Math.min(100, Math.round(40 + Math.min(35, t.edge_density * 1.6) + Math.min(25, t.saturation_mean * 60)));

  const playabilityPolish = isBlank
    ? 5
    : Math.round((visualClarity + lighting + hudReadability + spatialComp) / 4);

  const overall = Math.round(
    visualClarity * 0.25 +
      lighting * 0.2 +
      hudReadability * 0.15 +
      spatialComp * 0.2 +
      playabilityPolish * 0.2,
  );

  const pass = !isBlank && !isPitchBlack && !isBlownWhite && overall >= 58;
  return {
    mode: 'deterministic_telemetry',
    pass,
    overall_score: overall,
    axes: {
      visual_clarity: visualClarity,
      lighting_and_contrast: lighting,
      hud_readability: hudReadability,
      spatial_composition: spatialComp,
      playability_polish: playabilityPolish,
    },
    issues,
    repair_directives: repairDirectives,
    telemetry: t,
  };
}

function extractFirstJson(text) {
  const s = String(text || '');
  const fenced = s.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1] : s;
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) {
    throw new Error(`No JSON object found in VLM response: ${s.slice(0, 200)}`);
  }
  return JSON.parse(candidate.slice(start, end + 1));
}

async function callVlm({ provider, baseUrl, apiKey, model, prompt, imagePaths }) {
  const imagesB64 = imagePaths.map((p) => readFileSync(p).toString('base64'));
  if (provider === 'ollama') {
    const url = `${(baseUrl || 'http://127.0.0.1:11434').replace(/\/+$/, '')}/api/chat`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        stream: false,
        format: 'json',
        options: { temperature: 0.1, num_predict: 900 },
        messages: [
          {
            role: 'user',
            content: prompt,
            images: imagesB64,
          },
        ],
      }),
    });
    if (!res.ok) throw new Error(`Ollama VLM HTTP ${res.status}: ${(await res.text()).slice(0, 240)}`);
    const data = await res.json();
    return data?.message?.content || '';
  }

  const url = `${(baseUrl || 'http://127.0.0.1:8000').replace(/\/+$/, '')}/v1/chat/completions`;
  const headers = { 'Content-Type': 'application/json' };
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
  const content = [
    { type: 'text', text: prompt },
    ...imagesB64.map((b64) => ({ type: 'image_url', image_url: { url: `data:image/png;base64,${b64}` } })),
  ];
  const res = await fetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      model,
      temperature: 0.1,
      max_tokens: 900,
      messages: [{ role: 'user', content }],
    }),
  });
  if (!res.ok) throw new Error(`OpenAI VLM HTTP ${res.status}: ${(await res.text()).slice(0, 240)}`);
  const data = await res.json();
  return data?.choices?.[0]?.message?.content || '';
}

export async function judgeVisualPlaytest(imagePaths, opts = {}) {
  const absPaths = (Array.isArray(imagePaths) ? imagePaths : [imagePaths]).map((p) => resolve(p));
  for (const p of absPaths) {
    if (!existsSync(p)) throw new Error(`Screenshot not found: ${p}`);
  }
  const telemetries = absPaths.map((p) => ({ file: p, ...analyzePngTelemetry(p) }));
  const primary = scoreHeuristicGameFrame(telemetries[0]);

  if (!opts.model) {
    return {
      schema: 'wishsmith.visual_judge/1',
      kind: opts.assetPrompt ? 'asset_4angle_gate' : 'gameplay_playtest',
      images: absPaths,
      ...primary,
      telemetry_all: telemetries,
    };
  }

  const prompt = opts.assetPrompt
    ? [
        `You are a strict 3D Game Art Director evaluating a 4-angle turntable render of a generated 3D game asset.`,
        `Requested asset prompt: "${opts.assetPrompt}"`,
        `Measured pixel telemetry: ${JSON.stringify(telemetries[0])}`,
        `Return ONLY valid JSON with this exact schema:`,
        `{"silhouette_score": 1-10, "prompt_fidelity": 1-10, "texture_quality": 1-10, "overall_10": 1.0-10.0, "pass": true|false, "issues": ["..."], "retry_prompt": "improved concise prompt if overall_10 < 7.0 else empty string"}`,
        `Set pass=true ONLY if overall_10 >= 7.0 AND the mesh clearly matches the requested subject without severe distortion or wrong shape.`,
      ].join('\n')
    : [
        `You are a strict Game QA Art & Playability Director inspecting live gameplay screenshot(s).`,
        opts.gameGoal ? `Intended game goal: "${opts.gameGoal}"` : '',
        `Measured pixel telemetry: ${JSON.stringify(telemetries[0])}`,
        `Return ONLY valid JSON with this exact schema:`,
        `{"visual_clarity": 0-100, "lighting_and_contrast": 0-100, "hud_readability": 0-100, "spatial_composition": 0-100, "playability_polish": 0-100, "overall_score": 0-100, "pass": true|false, "issues": ["..."], "repair_directives": ["concrete code/scene fix..."]}`,
        `Be brutally honest. Fail blank frames, unreadable/overlapping UI, missing characters, pitch-black worlds, or severe clipping.`,
      ]
        .filter(Boolean)
        .join('\n');

  const raw = await callVlm({
    provider: opts.provider || 'ollama',
    baseUrl: opts.baseUrl,
    apiKey: opts.apiKey,
    model: opts.model,
    prompt,
    imagePaths: absPaths,
  });
  const parsed = extractFirstJson(raw);

  if (opts.assetPrompt) {
    const overall10 = Number(parsed.overall_10 ?? ((Number(parsed.silhouette_score || 5) + Number(parsed.prompt_fidelity || 5) + Number(parsed.texture_quality || 5)) / 3));
    return {
      schema: 'wishsmith.visual_judge/1',
      kind: 'asset_4angle_gate',
      mode: `vlm:${opts.provider || 'ollama'}:${opts.model}`,
      images: absPaths,
      pass: Boolean(parsed.pass ?? overall10 >= 7.0) && overall10 >= 7.0,
      overall_10: Number(overall10.toFixed(2)),
      overall_score: Math.round(overall10 * 10),
      axes: {
        silhouette_score: Number(parsed.silhouette_score || 0),
        prompt_fidelity: Number(parsed.prompt_fidelity || 0),
        texture_quality: Number(parsed.texture_quality || 0),
      },
      issues: Array.isArray(parsed.issues) ? parsed.issues : [],
      retry_prompt: String(parsed.retry_prompt || ''),
      telemetry: telemetries[0],
    };
  }

  const overall = Number(parsed.overall_score ?? primary.overall_score);
  const hardFail = !primary.pass && primary.overall_score < 20;
  return {
    schema: 'wishsmith.visual_judge/1',
    kind: 'gameplay_playtest',
    mode: `vlm:${opts.provider || 'ollama'}:${opts.model}`,
    images: absPaths,
    pass: !hardFail && Boolean(parsed.pass ?? overall >= 65) && overall >= 60,
    overall_score: hardFail ? Math.min(overall, 15) : Math.round(overall),
    axes: {
      visual_clarity: Number(parsed.visual_clarity ?? primary.axes.visual_clarity),
      lighting_and_contrast: Number(parsed.lighting_and_contrast ?? primary.axes.lighting_and_contrast),
      hud_readability: Number(parsed.hud_readability ?? primary.axes.hud_readability),
      spatial_composition: Number(parsed.spatial_composition ?? primary.axes.spatial_composition),
      playability_polish: Number(parsed.playability_polish ?? primary.axes.playability_polish),
    },
    issues: Array.isArray(parsed.issues) ? parsed.issues : primary.issues,
    repair_directives: Array.isArray(parsed.repair_directives) ? parsed.repair_directives : primary.repair_directives,
    telemetry: telemetries[0],
  };
}

export async function runSelfTest() {
  const { mkdtempSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const tmp = mkdtempSync(resolve(tmpdir(), 'ws-vlm-judge-'));
  try {
    const w = 128;
    const h = 96;
    // 1. Vibrant game frame (sky gradient + green terrain + bright HUD bar + red hero)
    const good = new Uint8Array(w * h * 4);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        if (y < 14 && x > 4 && x < 72 && ((x >> 2) % 2 === 0 || y < 3 || y > 11)) {
          good[i] = 248; good[i + 1] = 250; good[i + 2] = 252; good[i + 3] = 255;
        } else if (y < 16 && x > 2 && x < 76) {
          good[i] = 15; good[i + 1] = 23; good[i + 2] = 42; good[i + 3] = 255;
        } else if (y < 52) {
          good[i] = Math.min(255, 36 + x); good[i + 1] = Math.min(255, 110 + y * 2); good[i + 2] = 235; good[i + 3] = 255;
        } else {
          good[i] = 40 + ((x * 3 + y) % 48); good[i + 1] = 135 + ((x ^ y) % 70); good[i + 2] = 54 + (y % 45); good[i + 3] = 255;
        }
        if (x > 50 && x < 76 && y > 36 && y < 78) {
          good[i] = 235; good[i + 1] = 58 + (y % 60); good[i + 2] = 46; good[i + 3] = 255;
        }
        if (x > 90 && x < 110 && y > 24 && y < 44) {
          good[i] = 250; good[i + 1] = 204; good[i + 2] = 21; good[i + 3] = 255;
        }
      }
    }
    const goodPath = resolve(tmp, 'good.png');
    writeFileSync(goodPath, encodePngRgba(w, h, good));

    // 2. Pitch-black broken frame
    const bad = new Uint8Array(w * h * 4);
    for (let i = 3; i < bad.length; i += 4) bad[i] = 255;
    const badPath = resolve(tmp, 'black.png');
    writeFileSync(badPath, encodePngRgba(w, h, bad));

    // 3. Moved frame (shifted player sprite -> Stage-2 pixel motion gate proof)
    const moved = new Uint8Array(good);
    for (let y = 36; y < 78; y++) {
      for (let x = 20; x < 46; x++) {
        const i = (y * w + x) * 4;
        moved[i] = 235; moved[i + 1] = 58 + (y % 60); moved[i + 2] = 46; moved[i + 3] = 255;
      }
    }
    const movedPath = resolve(tmp, 'moved.png');
    writeFileSync(movedPath, encodePngRgba(w, h, moved));

    const rGood = await judgeVisualPlaytest(goodPath);
    const rBad = await judgeVisualPlaytest(badPath);
    const mStatic = computeFrameMotionDelta(goodPath, goodPath);
    const mMoved = computeFrameMotionDelta(goodPath, movedPath);
    if (!rGood.pass || rGood.overall_score < 65) {
      throw new Error(`Expected good synthetic frame to PASS, got score=${rGood.overall_score}`);
    }
    if (rBad.pass || rBad.overall_score > 25) {
      throw new Error(`Expected black synthetic frame to FAIL, got pass=${rBad.pass} score=${rBad.overall_score}`);
    }
    if (mStatic.motion_detected || !mMoved.motion_detected) {
      throw new Error(`Stage-2 motion gate failed: static=${mStatic.changed_ratio} moved=${mMoved.changed_ratio}`);
    }
    console.log(`VLM_JUDGE_SELFTEST ok good_score=${rGood.overall_score} bad_score=${rBad.overall_score} motion_delta=${mMoved.changed_ratio} schema=${rGood.schema}`);
    return { ok: true, good: rGood, bad: rBad, motion: mMoved };
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  const args = process.argv.slice(2);
  if (args.includes('--self-test')) {
    runSelfTest().then(() => process.exit(0)).catch((e) => { console.error(e.message); process.exit(1); });
  } else {
    const getArg = (flag) => {
      const i = args.indexOf(flag);
      return i !== -1 && args[i + 1] ? args[i + 1] : null;
    };
    const imgArgs = args.filter((a, idx) => !a.startsWith('--') && (idx === 0 || !['--model', '--provider', '--base-url', '--api-key', '--game-goal', '--asset-prompt', '--out'].includes(args[idx - 1])));
    if (!imgArgs.length) {
      console.error('Usage: wishsmith judge <screenshot.png> [more.png...] [--model qwen2.5vl:7b] [--provider ollama|openai] [--base-url <url>] [--game-goal "<text>"] [--asset-prompt "<text>"] [--out <report.json>] [--json] [--self-test]');
      process.exit(2);
    }
    judgeVisualPlaytest(imgArgs, {
      model: getArg('--model') || undefined,
      provider: getArg('--provider') || 'ollama',
      baseUrl: getArg('--base-url') || undefined,
      apiKey: getArg('--api-key') || undefined,
      gameGoal: getArg('--game-goal') || undefined,
      assetPrompt: getArg('--asset-prompt') || undefined,
    })
      .then((res) => {
        const outPath = getArg('--out');
        if (outPath) {
          mkdirSync(dirname(resolve(outPath)), { recursive: true });
          writeFileSync(resolve(outPath), JSON.stringify(res, null, 2) + '\n', 'utf8');
        }
        if (args.includes('--json')) {
          console.log(JSON.stringify(res, null, 2));
        } else {
          console.log(`VISUAL_JUDGE ${res.pass ? 'PASS' : 'BLOCK'} score=${res.overall_score}/100 mode=${res.mode} issues=${res.issues.length}`);
          for (const iss of res.issues) console.log(`  - ${iss}`);
        }
        process.exit(res.pass ? 0 : 1);
      })
      .catch((err) => {
        console.error(`VISUAL_JUDGE error: ${err.message}`);
        process.exit(1);
      });
  }
}

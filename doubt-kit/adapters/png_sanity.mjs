// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR Apache-2.0
import { inflateSync } from 'node:zlib';

function paethPredictor(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

/**
 * Pure-Node zero-dependency 8-bit PNG decoder (color types 0, 2, 4, 6; non-interlaced).
 */
export function decodePng(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 33) {
    throw new Error('PNG buffer too small');
  }
  const sig = buf.subarray(0, 8).toString('hex');
  if (sig !== '89504e470d0a1a0a') {
    throw new Error('Invalid PNG signature');
  }

  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  const idatChunks = [];

  let offset = 8;
  while (offset + 8 <= buf.length) {
    const len = buf.readUInt32BE(offset);
    const type = buf.subarray(offset + 4, offset + 8).toString('ascii');
    const dataStart = offset + 8;
    const dataEnd = dataStart + len;
    if (dataEnd > buf.length) break;

    if (type === 'IHDR') {
      width = buf.readUInt32BE(dataStart);
      height = buf.readUInt32BE(dataStart + 4);
      bitDepth = buf[dataStart + 8];
      colorType = buf[dataStart + 9];
    } else if (type === 'IDAT') {
      idatChunks.push(buf.subarray(dataStart, dataEnd));
    } else if (type === 'IEND') {
      break;
    }
    offset = dataEnd + 4; // skip CRC
  }

  if (width <= 0 || height <= 0) throw new Error('Missing PNG IHDR dimensions');
  if (bitDepth !== 8) throw new Error(`Unsupported PNG bitDepth=${bitDepth}`);
  const bppMap = { 0: 1, 2: 3, 4: 2, 6: 4 };
  const bpp = bppMap[colorType];
  if (!bpp) throw new Error(`Unsupported PNG colorType=${colorType}`);

  const raw = inflateSync(Buffer.concat(idatChunks));
  const stride = width * bpp;
  const pixels = new Uint8Array(width * height * 4);
  const prevRow = new Uint8Array(stride);
  const curRow = new Uint8Array(stride);

  let inPos = 0;
  for (let y = 0; y < height; y++) {
    const filter = raw[inPos++];
    for (let x = 0; x < stride; x++) {
      const val = raw[inPos++];
      const a = x >= bpp ? curRow[x - bpp] : 0;
      const b = prevRow[x];
      const c = x >= bpp ? prevRow[x - bpp] : 0;
      let recon = val;
      if (filter === 1) recon = (val + a) & 0xff;
      else if (filter === 2) recon = (val + b) & 0xff;
      else if (filter === 3) recon = (val + ((a + b) >> 1)) & 0xff;
      else if (filter === 4) recon = (val + paethPredictor(a, b, c)) & 0xff;
      curRow[x] = recon;
    }
    prevRow.set(curRow);

    const rowBase = y * width * 4;
    for (let x = 0; x < width; x++) {
      const dst = rowBase + x * 4;
      const src = x * bpp;
      if (colorType === 6) {
        pixels[dst] = curRow[src];
        pixels[dst + 1] = curRow[src + 1];
        pixels[dst + 2] = curRow[src + 2];
        pixels[dst + 3] = curRow[src + 3];
      } else if (colorType === 2) {
        pixels[dst] = curRow[src];
        pixels[dst + 1] = curRow[src + 1];
        pixels[dst + 2] = curRow[src + 2];
        pixels[dst + 3] = 255;
      } else if (colorType === 4) {
        const g = curRow[src];
        pixels[dst] = g;
        pixels[dst + 1] = g;
        pixels[dst + 2] = g;
        pixels[dst + 3] = curRow[src + 1];
      } else {
        const g = curRow[src];
        pixels[dst] = g;
        pixels[dst + 1] = g;
        pixels[dst + 2] = g;
        pixels[dst + 3] = 255;
      }
    }
  }

  return { width, height, pixels };
}

function clampCrop(width, height, cropRect, insetScrollbars = false) {
  if (!cropRect || cropRect.w < 20 || cropRect.h < 20) {
    return { x0: 0, y0: Math.floor(height * 0.08), x1: width, y1: Math.floor(height * 0.92) };
  }
  const padL = insetScrollbars ? Math.min(4, Math.floor(cropRect.w * 0.02)) : 0;
  const padR = insetScrollbars ? Math.min(20, Math.floor(cropRect.w * 0.04)) : 0;
  const padY = insetScrollbars ? Math.min(6, Math.floor(cropRect.h * 0.04)) : 0;
  const x0 = Math.max(0, Math.min(width - 1, Math.floor(cropRect.x + padL)));
  const y0 = Math.max(0, Math.min(height - 1, Math.floor(cropRect.y + padY)));
  const x1 = Math.max(x0 + 1, Math.min(width - (insetScrollbars ? 22 : 0), Math.ceil(cropRect.x + cropRect.w - padR)));
  const y1 = Math.max(y0 + 1, Math.min(height - (insetScrollbars ? 22 : 0), Math.ceil(cropRect.y + cropRect.h - padY)));
  return { x0, y0, x1: Math.max(x0 + 1, x1), y1: Math.max(y0 + 1, y1) };
}

/**
 * Computes $0 pixel visual sanity metrics (optionally cropped to primary <canvas> rect).
 */
export function analyzePngVisualSanity(pngBuf, cropRect = null) {
  const { width, height, pixels } = decodePng(pngBuf);
  const { x0, y0, x1, y1 } = clampCrop(width, height, cropRect, true);
  const cw = x1 - x0;
  const ch = y1 - y0;
  const stepX = Math.max(1, Math.floor(cw / 320));
  const stepY = Math.max(1, Math.floor(ch / 180));

  let total = 0;
  let overLum = 0;
  let pureWhite = 0;
  let darkLum = 0;
  let lowSat = 0;
  let sumLum = 0;
  let sumLumSq = 0;
  let minLum = 1.0;
  let maxLum = 0.0;
  const bins = new Int32Array(16);
  const distinctRgb = new Set();

  for (let y = y0; y < y1; y += stepY) {
    for (let x = x0; x < x1; x += stepX) {
      const idx = (y * width + x) * 4;
      const r = pixels[idx] / 255;
      const g = pixels[idx + 1] / 255;
      const b = pixels[idx + 2] / 255;
      const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      const chroma = Math.max(r, g, b) - Math.min(r, g, b);

      if (lum > 0.94) overLum++;
      if (lum >= 0.985) pureWhite++;
      if (lum < 0.07) darkLum++;
      if (chroma < 0.04) lowSat++;
      sumLum += lum;
      sumLumSq += lum * lum;
      if (lum < minLum) minLum = lum;
      if (lum > maxLum) maxLum = lum;

      const bin = Math.min(15, Math.max(0, Math.floor(lum * 15.999)));
      bins[bin]++;
      if (distinctRgb.size < 64) {
        distinctRgb.add(((pixels[idx] >> 4) << 8) | ((pixels[idx + 1] >> 4) << 4) | (pixels[idx + 2] >> 4));
      }
      total++;
    }
  }

  const n = Math.max(1, total);
  const meanLum = sumLum / n;
  const variance = Math.max(0, sumLumSq / n - meanLum * meanLum);
  const lumaStddev = Math.sqrt(variance);
  let occupiedBins = 0;
  for (let i = 0; i < 16; i++) {
    if (bins[i] / n > 0.01) occupiedBins++;
  }

  return {
    width,
    height,
    cropped: Boolean(cropRect && cropRect.w >= 20 && cropRect.h >= 20),
    mean_luma: Number(meanLum.toFixed(4)),
    luma_stddev: Number(lumaStddev.toFixed(4)),
    contrast_range: Number((maxLum - minLum).toFixed(4)),
    blowout_fraction: Number((overLum / n).toFixed(4)),
    pure_white_fraction: Number((pureWhite / n).toFixed(4)),
    dark_fraction: Number((darkLum / n).toFixed(4)),
    low_sat_fraction: Number((lowSat / n).toFixed(4)),
    histogram_bins: occupiedBins,
    distinct_color_buckets: distinctRgb.size,
  };
}

/**
 * Computes fraction of sampled pixels that changed between two same-sized PNG frames.
 */
export function computePngDiffFraction(pngBufA, pngBufB, cropRect = null) {
  const a = decodePng(pngBufA);
  const b = decodePng(pngBufB);
  if (a.width !== b.width || a.height !== b.height) return 1.0;

  const { x0, y0, x1, y1 } =
    cropRect && cropRect.w >= 20 && cropRect.h >= 20
      ? clampCrop(a.width, a.height, cropRect)
      : { x0: 0, y0: 0, x1: a.width, y1: a.height };

  const stepX = Math.max(1, Math.floor((x1 - x0) / 320));
  const stepY = Math.max(1, Math.floor((y1 - y0) / 180));
  let total = 0;
  let changed = 0;

  for (let y = y0; y < y1; y += stepY) {
    for (let x = x0; x < x1; x += stepX) {
      const idx = (y * a.width + x) * 4;
      const delta =
        Math.abs(a.pixels[idx] - b.pixels[idx]) +
        Math.abs(a.pixels[idx + 1] - b.pixels[idx + 1]) +
        Math.abs(a.pixels[idx + 2] - b.pixels[idx + 2]);
      if (delta > 18) changed++;
      total++;
    }
  }
  return Number((changed / Math.max(1, total)).toFixed(4));
}

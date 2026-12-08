// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR Apache-2.0
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const PROBE_SCRIPT_SRC = resolve(__dirname, 'probe_runner.gd');
const BOT_PROBE_SCRIPT_SRC = resolve(__dirname, '..', '..', 'playtest-bot', 'bot_probe.gd');

function needsGodotImport(projectDir) {
  if (!existsSync(join(projectDir, '.godot'))) return true;
  const modelsDir = join(projectDir, 'assets', 'models');
  if (existsSync(modelsDir)) {
    for (const entry of readdirSync(modelsDir)) {
      if (/\.(glb|gltf)$/i.test(entry)) {
        const glbPath = join(modelsDir, entry);
        const impPath = `${glbPath}.import`;
        if (!existsSync(impPath) || statSync(glbPath).mtimeMs > statSync(impPath).mtimeMs) {
          return true;
        }
      }
    }
  }
  return false;
}

function checkPngValidAndNonBlank(pngPath) {
  if (!existsSync(pngPath)) return { ok: false, reason: 'screenshot file was not created' };
  const buf = readFileSync(pngPath);
  if (buf.length < 256) return { ok: false, reason: `screenshot too small (${buf.length} bytes)` };
  const sig = buf.subarray(0, 8).toString('hex');
  if (sig !== '89504e470d0a1a0a') return { ok: false, reason: 'invalid PNG signature' };
  return { ok: true, bytes: buf.length };
}

export function runGodotRuntimeCheck(projectDir, opts = {}) {
  const absDir = resolve(projectDir);
  if (!existsSync(join(absDir, 'project.godot'))) {
    return {
      ok: false,
      findings: [
        {
          severity: 'error',
          code: 'FC-RT-LOAD',
          file: 'project.godot',
          detail: 'cannot launch Godot runtime check: project.godot is missing in project root',
          autoFixable: false,
        },
      ],
      stats: {},
      stdout: '',
      stderr: '',
    };
  }
  const tier = opts.tier || 'full';
  const godotBin = opts.godotPath || process.env.GODOT || 'godot';
  const cacheRoot = resolve(opts.cacheDir || join(absDir, '.wishsmith-cache'));
  const currentAppData = process.env.APPDATA || '';
  const isDefaultRoaming = /[/\\]AppData[/\\]Roaming$/i.test(currentAppData);
  const appdataDir = opts.appdataDir
    ? resolve(opts.appdataDir)
    : (currentAppData && !isDefaultRoaming ? currentAppData : join(tmpdir(), 'ws-godot-appdata'));
  mkdirSync(cacheRoot, { recursive: true });
  mkdirSync(appdataDir, { recursive: true });

  const probeInProject = join(absDir, '.wishsmith_probe.gd');
  const botProbeInProject = join(absDir, '.wishsmith_bot_probe.gd');
  const probeOutPath = join(cacheRoot, 'probe_report.json');
  const findings = [];

  const env = { ...process.env, APPDATA: appdataDir };

  try {
    copyFileSync(PROBE_SCRIPT_SRC, probeInProject);
    if (existsSync(BOT_PROBE_SCRIPT_SRC)) {
      copyFileSync(BOT_PROBE_SCRIPT_SRC, botProbeInProject);
    }

    // Import when .godot folder is missing or newly added GLB models lack .import metadata
    if (needsGodotImport(absDir)) {
      spawnSync(godotBin, ['--headless', '--audio-driver', 'Dummy', '--path', absDir, '--import'], {
        env,
        encoding: 'utf8',
        timeout: 120000,
      });
    }

    const godotArgs = [];
    if (tier === 'visual') godotArgs.push('--rendering-driver', 'opengl3', '--audio-driver', 'Dummy');
    else godotArgs.push('--headless', '--audio-driver', 'Dummy');
    godotArgs.push('--path', absDir, '--script', 'res://.wishsmith_probe.gd', '--', `--wishsmith-probe-out=${probeOutPath}`);

    let screenshotAbs = null;
    if (tier === 'visual') {
      screenshotAbs = resolve(opts.screenshotPath || join(cacheRoot, 'visual_proof.png'));
      mkdirSync(dirname(screenshotAbs), { recursive: true });
      godotArgs.push(`--wishsmith-screenshot=${screenshotAbs}`);
    }

    const res = spawnSync(godotBin, godotArgs, {
      env,
      encoding: 'utf8',
      timeout: 45000,
    });

    const combinedOutput = `${res.stdout || ''}\n${res.stderr || ''}`;
    if (res.error) {
      findings.push({
        severity: 'error',
        code: 'FC-RT-EXEC',
        file: 'godot',
        detail: `failed to launch Godot binary '${godotBin}': ${res.error.message}`,
        autoFixable: false,
      });
      return { ok: false, findings, stats: {}, stdout: res.stdout, stderr: res.stderr };
    }

    for (const line of combinedOutput.split(/\r?\n/)) {
      if (
        /(SCRIPT ERROR|Parse Error|ERROR: )/i.test(line) &&
        !/Cannot open file.*\.import/i.test(line) &&
        !/resources? still in use at exit|ObjectDB instances leaked/i.test(line)
      ) {
        findings.push({
          severity: 'error',
          code: 'FC-RT-ERR',
          file: 'godot-stderr',
          detail: line.trim(),
          autoFixable: false,
        });
      }
    }

    let probeData = { ok: false, findings: [], stats: {} };
    if (existsSync(probeOutPath)) {
      probeData = JSON.parse(readFileSync(probeOutPath, 'utf8'));
      for (const f of probeData.findings || []) {
        let detail = f.detail;
        if (f.code === 'FC-RT-FALL' && !/StaticBody3D/.test(detail || '')) {
          detail = `${detail} (Hint: visual ground MeshInstance3D has no physics collision — add a StaticBody3D + CollisionShape3D at y=0, or run 'wishsmith heal')`;
        }
        findings.push({ ...f, detail, file: f.file || 'runtime', autoFixable: f.code === 'FC-RT-FALL' || Boolean(f.autoFixable) });
      }
    } else {
      findings.push({
        severity: 'error',
        code: 'FC-RT-PROBE',
        file: 'runtime',
        detail: `probe report not produced (exit=${res.status})`,
        autoFixable: false,
      });
    }

    if (tier === 'visual' && screenshotAbs) {
      const pngCheck = checkPngValidAndNonBlank(screenshotAbs);
      if (!pngCheck.ok) {
        findings.push({
          severity: 'error',
          code: 'FC-RT-VISUAL',
          file: screenshotAbs,
          detail: pngCheck.reason,
          autoFixable: false,
        });
      } else {
        probeData.stats = { ...(probeData.stats || {}), screenshot: screenshotAbs, screenshot_bytes: pngCheck.bytes };
      }
    }

    return {
      ok: findings.every((f) => f.severity !== 'error'),
      findings,
      stats: probeData.stats || {},
      exitCode: res.status,
    };
  } finally {
    for (const tmpFile of [probeInProject, `${probeInProject}.uid`, botProbeInProject, `${botProbeInProject}.uid`]) {
      if (existsSync(tmpFile)) {
        try {
          rmSync(tmpFile, { force: true });
        } catch {
          // ignore cleanup error
        }
      }
    }
  }
}

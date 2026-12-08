#!/usr/bin/env node
// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * Wishsmith AI — Zero-Dep Cross-Session Blackboard Message Bus (`wishsmith bus`)
 * Enables independent Antigravity / Claude / Codex sessions (e.g. Session 2 QA/Colab,
 * Session 3 Content Studio, Session 4 Agent Passport) to exchange structured messages,
 * asset forge requests, bug traces, model releases, and shared engineering learnings
 * with ZERO git merge conflicts and ZERO Windows file-lock races.
 *
 * Concurrency design:
 *   - Per-sender append-only JSONL channels (`channels/<agent>.jsonl`)
 *   - Atomic temp-file + rename heartbeats (`status/<agent>.json`)
 *   - Shared chronological `learnings/<agent>.jsonl` merged on read
 *   - Shared artifact handoff folders (`drops/{pantry,models,traces,arcade}/`)
 */
import { spawnSync } from 'node:child_process';
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');

function safeSlug(name) {
  const s = String(name || 'unknown').toLowerCase().replace(/[^a-z0-9_-]+/g, '_').replace(/^_+|_+$/g, '');
  return s || 'unknown';
}

export function resolveBusDir(explicitDir = null) {
  return resolve(explicitDir || process.env.WISHSMITH_BUS_DIR || join(ROOT, '.wishsmith-cache', 'bus'));
}

export function ensureBusLayout(busDir) {
  const dirs = [
    busDir,
    join(busDir, 'channels'),
    join(busDir, 'learnings'),
    join(busDir, 'status'),
    join(busDir, 'drops', 'pantry'),
    join(busDir, 'drops', 'models'),
    join(busDir, 'drops', 'traces'),
    join(busDir, 'drops', 'arcade'),
  ];
  for (const d of dirs) mkdirSync(d, { recursive: true });
  return busDir;
}

function readAllJsonl(dir) {
  if (!existsSync(dir)) return [];
  const items = [];
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.jsonl')).sort()) {
    const raw = readFileSync(join(dir, f), 'utf8');
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      try {
        items.push(JSON.parse(trimmed));
      } catch {
        // ignore partial line
      }
    }
  }
  items.sort((a, b) => String(a.ts || '').localeCompare(String(b.ts || '')));
  return items;
}

export function postBusMessage({ busDir, from, to = 'all', type = 'note', msg = '', data = null }) {
  const dir = ensureBusLayout(resolveBusDir(busDir));
  const sender = safeSlug(from);
  const record = {
    schema: 'wishsmith.bus_msg/1',
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    ts: new Date().toISOString(),
    from: sender,
    to: safeSlug(to),
    type: String(type || 'note'),
    msg: String(msg || ''),
    ...(data !== null && data !== undefined ? { data } : {}),
  };
  appendFileSync(join(dir, 'channels', `${sender}.jsonl`), `${JSON.stringify(record)}\n`, 'utf8');
  return record;
}

export function readBusMessages({ busDir, forAgent = null, type = null, limit = 25 } = {}) {
  const dir = ensureBusLayout(resolveBusDir(busDir));
  let msgs = readAllJsonl(join(dir, 'channels'));
  if (forAgent) {
    const target = safeSlug(forAgent);
    msgs = msgs.filter((m) => m.to === 'all' || m.to === target || m.from === target);
  }
  if (type) {
    msgs = msgs.filter((m) => m.type === type);
  }
  return msgs.slice(-Math.max(1, Number(limit || 25)));
}

export function postBusLearning({ busDir, from, topic, lesson, severity = 'important' }) {
  const dir = ensureBusLayout(resolveBusDir(busDir));
  const sender = safeSlug(from);
  const record = {
    schema: 'wishsmith.bus_learning/1',
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    ts: new Date().toISOString(),
    from: sender,
    topic: String(topic || 'general'),
    severity: String(severity || 'important'),
    lesson: String(lesson || ''),
  };
  appendFileSync(join(dir, 'learnings', `${sender}.jsonl`), `${JSON.stringify(record)}\n`, 'utf8');
  return record;
}

export function readBusLearnings({ busDir, topic = null, limit = 40 } = {}) {
  const dir = ensureBusLayout(resolveBusDir(busDir));
  let items = readAllJsonl(join(dir, 'learnings'));
  if (topic) {
    const q = String(topic).toLowerCase();
    items = items.filter((x) => String(x.topic || '').toLowerCase().includes(q));
  }
  return items.slice(-Math.max(1, Number(limit || 40)));
}

export function writeBusStatus({ busDir, from, state = 'active', summary = '', metrics = null }) {
  const dir = ensureBusLayout(resolveBusDir(busDir));
  const sender = safeSlug(from);
  const record = {
    schema: 'wishsmith.bus_status/1',
    ts: new Date().toISOString(),
    agent: sender,
    state: String(state || 'active'),
    summary: String(summary || ''),
    ...(metrics ? { metrics } : {}),
  };
  const dst = join(dir, 'status', `${sender}.json`);
  const tmp = `${dst}.${process.pid}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(record, null, 2)}\n`, 'utf8');
  renameSync(tmp, dst);
  return record;
}

export function readAllBusStatuses(busDir) {
  const dir = ensureBusLayout(resolveBusDir(busDir));
  const statusDir = join(dir, 'status');
  const out = [];
  for (const f of readdirSync(statusDir).filter((x) => x.endsWith('.json')).sort()) {
    try {
      out.push(JSON.parse(readFileSync(join(statusDir, f), 'utf8')));
    } catch {
      // ignore unreadable
    }
  }
  return out;
}

function mergeJsonlFiles(srcDir, dstDir) {
  if (!existsSync(srcDir)) return 0;
  mkdirSync(dstDir, { recursive: true });
  let added = 0;
  for (const f of readdirSync(srcDir).filter((x) => x.endsWith('.jsonl')).sort()) {
    const srcPath = join(srcDir, f);
    const dstPath = join(dstDir, f);
    const byId = new Map();
    const ingest = (p) => {
      if (!existsSync(p)) return;
      for (const line of readFileSync(p, 'utf8').split(/\r?\n/)) {
        const t = line.trim();
        if (!t) continue;
        try {
          const obj = JSON.parse(t);
          const key = obj.id || `${obj.ts || ''}|${obj.from || ''}|${obj.msg || obj.lesson || ''}`;
          byId.set(key, obj);
        } catch {
          // ignore partial line
        }
      }
    };
    const before = new Set();
    if (existsSync(dstPath)) {
      ingest(dstPath);
      for (const k of byId.keys()) before.add(k);
    }
    ingest(srcPath);
    const merged = [...byId.values()].sort((a, b) => String(a.ts || '').localeCompare(String(b.ts || '')));
    added += Math.max(0, byId.size - before.size);
    writeFileSync(dstPath, `${merged.map((x) => JSON.stringify(x)).join('\n')}${merged.length ? '\n' : ''}`, 'utf8');
  }
  return added;
}

function mergeStatusFiles(srcDir, dstDir) {
  if (!existsSync(srcDir)) return 0;
  mkdirSync(dstDir, { recursive: true });
  let updated = 0;
  for (const f of readdirSync(srcDir).filter((x) => x.endsWith('.json')).sort()) {
    const srcPath = join(srcDir, f);
    const dstPath = join(dstDir, f);
    try {
      const sObj = JSON.parse(readFileSync(srcPath, 'utf8'));
      let dObj = null;
      if (existsSync(dstPath)) {
        try {
          dObj = JSON.parse(readFileSync(dstPath, 'utf8'));
        } catch {
          dObj = null;
        }
      }
      if (!dObj || String(sObj.ts || '') > String(dObj.ts || '')) {
        writeFileSync(dstPath, `${JSON.stringify(sObj, null, 2)}\n`, 'utf8');
        updated++;
      }
    } catch {
      // ignore invalid json
    }
  }
  return updated;
}

export function syncBusWithGit({ busDir, repoUrl = 'https://github.com/WishsmithAI/wishsmith-bus.git', agent = 'session2', push = true } = {}) {
  const dir = ensureBusLayout(resolveBusDir(busDir));
  const mirrorDir = join(dir, '.git-mirror');
  const git = (args, cwd) => {
    const r = spawnSync('git', args, { cwd, encoding: 'utf8' });
    if (r.status !== 0) {
      throw new Error(`git ${args.join(' ')} failed: ${(r.stderr || r.stdout || '').trim()}`);
    }
    return (r.stdout || '').trim();
  };

  if (!existsSync(join(mirrorDir, '.git'))) {
    rmSync(mirrorDir, { recursive: true, force: true });
    git(['clone', repoUrl, mirrorDir], dir);
  } else {
    git(['pull', '--rebase', '--autostash', 'origin', 'main'], mirrorDir);
  }

  for (const sub of ['channels', 'learnings', 'status']) {
    mkdirSync(join(mirrorDir, sub), { recursive: true });
  }

  const pulledMsgs = mergeJsonlFiles(join(mirrorDir, 'channels'), join(dir, 'channels'));
  const pulledLearn = mergeJsonlFiles(join(mirrorDir, 'learnings'), join(dir, 'learnings'));
  const pulledStat = mergeStatusFiles(join(mirrorDir, 'status'), join(dir, 'status'));

  const pushedMsgs = mergeJsonlFiles(join(dir, 'channels'), join(mirrorDir, 'channels'));
  const pushedLearn = mergeJsonlFiles(join(dir, 'learnings'), join(mirrorDir, 'learnings'));
  const pushedStat = mergeStatusFiles(join(dir, 'status'), join(mirrorDir, 'status'));

  let pushed = false;
  if (push) {
    const dirty = git(['status', '--porcelain', '--', 'channels', 'learnings', 'status'], mirrorDir);
    if (dirty) {
      git(['config', 'user.name', 'Wishsmith AI'], mirrorDir);
      git(['config', 'user.email', 'wishsmith-bot@users.noreply.github.com'], mirrorDir);
      git(['add', 'channels', 'learnings', 'status'], mirrorDir);
      const staged = git(['diff', '--cached', '--name-only'], mirrorDir);
      if (staged) {
        git(['commit', '-m', `bus(${safeSlug(agent)}): sync messages/learnings/status`], mirrorDir);
        try {
          git(['push', 'origin', 'main'], mirrorDir);
        } catch {
          git(['pull', '--rebase', 'origin', 'main'], mirrorDir);
          git(['push', 'origin', 'main'], mirrorDir);
        }
        pushed = true;
      }
    }
  }
  return { ok: true, repoUrl, pulled: { msgs: pulledMsgs, learnings: pulledLearn, statuses: pulledStat }, outgoing: { msgs: pushedMsgs, learnings: pushedLearn, statuses: pushedStat }, pushed };
}

function runSelfTest() {
  const tmp = mkdtempSync(join(tmpdir(), 'ws-bus-test-'));
  try {
    postBusMessage({ busDir: tmp, from: 'session3', to: 'session2', type: 'forge_request', msg: 'need koala', data: { assets: ['animal_koala'] } });
    postBusMessage({ busDir: tmp, from: 'session2', to: 'session3', type: 'forge_ready', msg: 'koala ready' });
    postBusLearning({ busDir: tmp, from: 'session2', topic: 'godot4-glb', lesson: 'No Draco in Godot 4.4' });
    writeBusStatus({ busDir: tmp, from: 'session2', state: 'ready', summary: 'self-test ok' });
    const msgs = readBusMessages({ busDir: tmp, forAgent: 'session2', limit: 10 });
    const learns = readBusLearnings({ busDir: tmp, limit: 10 });
    const statuses = readAllBusStatuses(tmp);
    const ok = msgs.length === 2 && learns.length === 1 && statuses.length === 1 && msgs[0].data?.assets?.[0] === 'animal_koala';
    console.log(`BUS_SELFTEST ok=${ok} msgs=${msgs.length} learnings=${learns.length} statuses=${statuses.length}`);
    process.exit(ok ? 0 : 1);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

function getArg(args, flag) {
  const idx = args.indexOf(flag);
  return idx !== -1 && args[idx + 1] !== undefined ? args[idx + 1] : null;
}

function parseFlexibleJson(raw, filePath = null) {
  if (filePath) {
    return JSON.parse(readFileSync(resolve(filePath), 'utf8').replace(/^\uFEFF/, ''));
  }
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    // Graceful fallback when Windows PowerShell 5.1 strips inner double quotes
    return { raw };
  }
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  const args = process.argv.slice(2);
  const sub = args[0];
  if (!sub || sub === '--help' || sub === '-h') {
    console.log(`wishsmith bus — Zero-dep Cross-Session JSONL Blackboard Bus
Usage:
  wishsmith bus post --from <agent> [--to <agent|all>] [--type <kind>] --msg "<text>" [--data '<json>' | --data-file <path.json>] [--bus-dir <dir>]
  wishsmith bus read [--for <agent>] [--type <kind>] [--limit <N>] [--bus-dir <dir>] [--json]
  wishsmith bus learn --from <agent> --topic <tag> --lesson "<text>" [--severity important|critical|tip] [--bus-dir <dir>]
  wishsmith bus learnings [--topic <tag>] [--limit <N>] [--bus-dir <dir>] [--json]
  wishsmith bus status [--from <agent> --state <state> --summary "<text>" [--metrics '<json>' | --metrics-file <path.json>]] [--bus-dir <dir>] [--json]
  wishsmith bus sync [--repo <git-url>] [--from <agent>] [--no-push] [--bus-dir <dir>] [--json]
  wishsmith bus --self-test`);
    process.exit(0);
  }

  if (sub === '--self-test') runSelfTest();

  const busDir = getArg(args, '--bus-dir');
  const asJson = args.includes('--json');

  if (sub === 'post') {
    const from = getArg(args, '--from');
    const to = getArg(args, '--to') || 'all';
    const type = getArg(args, '--type') || 'note';
    const msg = getArg(args, '--msg') || '';
    const dataRaw = getArg(args, '--data');
    const dataFile = getArg(args, '--data-file');
    if (!from || !msg) {
      console.error('Error: --from and --msg are required');
      process.exit(2);
    }
    const data = parseFlexibleJson(dataRaw, dataFile);
    const rec = postBusMessage({ busDir, from, to, type, msg, data });
    console.log(asJson ? JSON.stringify(rec, null, 2) : `BUS_POST ok id=${rec.id} ${rec.from}->${rec.to} [${rec.type}]`);
  } else if (sub === 'read') {
    const msgs = readBusMessages({ busDir, forAgent: getArg(args, '--for'), type: getArg(args, '--type'), limit: Number(getArg(args, '--limit') || 25) });
    if (asJson) {
      console.log(JSON.stringify(msgs, null, 2));
    } else if (msgs.length === 0) {
      console.log('(no bus messages)');
    } else {
      for (const m of msgs) {
        console.log(`[${m.ts}] ${m.from} -> ${m.to} (${m.type}): ${m.msg}${m.data ? ` | data=${JSON.stringify(m.data)}` : ''}`);
      }
    }
  } else if (sub === 'learn') {
    const from = getArg(args, '--from');
    const topic = getArg(args, '--topic') || 'general';
    const lesson = getArg(args, '--lesson');
    const severity = getArg(args, '--severity') || 'important';
    if (!from || !lesson) {
      console.error('Error: --from and --lesson are required');
      process.exit(2);
    }
    const rec = postBusLearning({ busDir, from, topic, lesson, severity });
    console.log(asJson ? JSON.stringify(rec, null, 2) : `BUS_LEARN ok id=${rec.id} [${rec.severity}] (${rec.topic}) by ${rec.from}`);
  } else if (sub === 'learnings') {
    const items = readBusLearnings({ busDir, topic: getArg(args, '--topic'), limit: Number(getArg(args, '--limit') || 40) });
    if (asJson) {
      console.log(JSON.stringify(items, null, 2));
    } else if (items.length === 0) {
      console.log('(no shared learnings yet)');
    } else {
      for (const x of items) {
        console.log(`[${x.ts}] [${x.severity.toUpperCase()}] (${x.topic}) ${x.from}: ${x.lesson}`);
      }
    }
  } else if (sub === 'status') {
    const from = getArg(args, '--from');
    if (from) {
      const state = getArg(args, '--state') || 'active';
      const summary = getArg(args, '--summary') || '';
      const metricsRaw = getArg(args, '--metrics');
      const metricsFile = getArg(args, '--metrics-file');
      const rec = writeBusStatus({ busDir, from, state, summary, metrics: parseFlexibleJson(metricsRaw, metricsFile) });
      console.log(asJson ? JSON.stringify(rec, null, 2) : `BUS_STATUS ok ${rec.agent}=${rec.state}`);
    } else {
      const all = readAllBusStatuses(busDir);
      if (asJson) {
        console.log(JSON.stringify(all, null, 2));
      } else if (all.length === 0) {
        console.log('(no session statuses recorded)');
      } else {
        for (const s of all) {
          console.log(`[${s.ts}] ${s.agent} (${s.state}): ${s.summary}`);
        }
      }
    }
  } else if (sub === 'sync') {
    const repoUrl = getArg(args, '--repo') || process.env.WISHSMITH_BUS_REPO || 'https://github.com/WishsmithAI/wishsmith-bus.git';
    const agent = getArg(args, '--from') || 'session2';
    const push = !args.includes('--no-push');
    const res = syncBusWithGit({ busDir, repoUrl, agent, push });
    console.log(
      asJson
        ? JSON.stringify(res, null, 2)
        : `BUS_SYNC ok pulled=(msgs:${res.pulled.msgs},learnings:${res.pulled.learnings},statuses:${res.pulled.statuses}) outgoing=(msgs:${res.outgoing.msgs},learnings:${res.outgoing.learnings},statuses:${res.outgoing.statuses}) pushed=${res.pushed}`,
    );
  } else {
    console.error(`Unknown bus subcommand: ${sub}`);
    process.exit(2);
  }
}

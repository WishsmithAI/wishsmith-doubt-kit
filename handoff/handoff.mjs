#!/usr/bin/env node
// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR Apache-2.0
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compileRecipe } from '../recipes/compiler/compile_recipe.mjs';
import { validateRecipeFile } from '../recipes/schema/validator.mjs';
import { runGatekeeper } from '../doubt-kit/gatekeeper/evaluator.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');
const SAFE_ID_RE = /^[A-Za-z0-9_.-]{1,64}$/;

function dirsFor(baseDir = __dirname) {
  return {
    inbox: resolve(baseDir, 'inbox'),
    outbox: resolve(baseDir, 'outbox'),
    archive: resolve(baseDir, 'archive'),
  };
}

function assertSafeJobId(jobId) {
  if (!SAFE_ID_RE.test(jobId) || jobId.includes('..')) {
    throw new Error(`Unsafe job id '${jobId}' (allowed: [A-Za-z0-9_.-], no '..')`);
  }
}

function getFlag(args, name) {
  const idx = args.indexOf(name);
  return idx !== -1 && args[idx + 1] ? args[idx + 1] : null;
}

function submitJob(args, baseDir = __dirname) {
  const recipePath = getFlag(args, '--recipe');
  const jobId = getFlag(args, '--id') || `job_${Date.now()}`;
  const submittedBy = getFlag(args, '--by') || 'agent';
  const tier = getFlag(args, '--tier') || 'fast';
  if (!recipePath) {
    console.error('Usage: handoff submit --recipe <file.json> [--id <job_id>] [--by <agent>] [--tier fast|full]');
    process.exit(2);
  }
  assertSafeJobId(jobId);
  const absRecipe = resolve(recipePath);
  const check = validateRecipeFile(absRecipe);
  if (!check.ok) {
    for (const e of check.errors) console.error(`${e.code} ${e.path} ${e.detail}`);
    process.exit(1);
  }
  const relFromRoot = relative(ROOT, absRecipe).replace(/\\/g, '/');
  const storedRecipe = !relFromRoot.startsWith('..') && !/^[A-Za-z]:/.test(relFromRoot) ? relFromRoot : absRecipe;
  const { inbox } = dirsFor(baseDir);
  mkdirSync(inbox, { recursive: true });
  const job = {
    schema: 'wishsmith.handoff_job/1',
    job_id: jobId,
    submitted_by: submittedBy,
    recipe: storedRecipe,
    tier,
    submitted_at: new Date().toISOString(),
  };
  const dest = join(inbox, `${jobId}.json`);
  writeFileSync(dest, JSON.stringify(job, null, 2) + '\n', 'utf8');
  return { jobId, dest, job };
}

function runInbox(args, baseDir = __dirname) {
  const godotPath = getFlag(args, '--godot') || process.env.GODOT || null;
  const { inbox, outbox } = dirsFor(baseDir);
  mkdirSync(inbox, { recursive: true });
  mkdirSync(outbox, { recursive: true });
  const files = readdirSync(inbox).filter((f) => f.endsWith('.json') && f !== 'EXAMPLE_JOB.json').sort();
  let processed = 0;

  for (const f of files) {
    const jobPath = join(inbox, f);
    const job = JSON.parse(readFileSync(jobPath, 'utf8'));
    const jobId = job.job_id || f.replace(/\.json$/, '');
    assertSafeJobId(jobId);
    const recipePath = resolve(ROOT, job.recipe);
    const stageDir = join(outbox, jobId);
    const buildDir = join(stageDir, 'build');
    mkdirSync(buildDir, { recursive: true });

    const comp = compileRecipe(recipePath, buildDir);
    let gate = null;
    if (comp.ok) {
      gate = runGatekeeper(buildDir, {
        recipePath,
        tier: godotPath ? (job.tier || 'full') : 'fast',
        godotPath,
      });
    }

    const reviewCard = [
      `# HITL Review Card: ${jobId}`,
      '',
      `- **Submitted By:** ${job.submitted_by || 'agent'}`,
      `- **Recipe:** \`${job.recipe}\``,
      `- **Compile Status:** ${comp.ok ? 'OK' : 'FAIL'}`,
      `- **Gatekeeper Verdict:** \`${gate ? gate.verdict : 'BLOCK'}\` (score: ${gate ? gate.scores.overall : 0}/100)`,
      `- **Approve:** \`node ./bin/wishsmith.mjs handoff approve --id ${jobId}\``,
      `- **Reject:** \`node ./bin/wishsmith.mjs handoff reject --id ${jobId} --reason "..."\``,
      '',
    ].join('\n');

    writeFileSync(join(stageDir, 'REVIEW_CARD.md'), reviewCard, 'utf8');
    writeFileSync(join(stageDir, 'job.json'), JSON.stringify(job, null, 2) + '\n', 'utf8');
    if (gate) copyFileSync(join(buildDir, 'gatekeeper-report.json'), join(stageDir, 'gatekeeper-report.json'));
    renameSync(jobPath, join(stageDir, 'submitted_job.json'));
    processed++;
  }
  return { processed };
}

function decideJob(args, approved, baseDir = __dirname) {
  const jobId = getFlag(args, '--id');
  const reason = getFlag(args, '--reason') || (approved ? 'approved by human reviewer' : 'rejected by human reviewer');
  if (!jobId) {
    console.error(`Usage: handoff ${approved ? 'approve' : 'reject'} --id <job_id> [--reason "..."]`);
    process.exit(2);
  }
  assertSafeJobId(jobId);
  const { outbox, archive } = dirsFor(baseDir);
  const stageDir = join(outbox, jobId);
  if (!existsSync(stageDir)) {
    throw new Error(`No staged job '${jobId}' in handoff/outbox/`);
  }
  mkdirSync(archive, { recursive: true });
  const decision = {
    job_id: jobId,
    decision: approved ? 'APPROVED' : 'REJECTED',
    reason,
    decided_at: new Date().toISOString(),
  };
  writeFileSync(join(stageDir, 'DECISION.json'), JSON.stringify(decision, null, 2) + '\n', 'utf8');
  const dest = join(archive, jobId);
  renameSync(stageDir, dest);
  return { decision, dest };
}

function getStatus(baseDir = __dirname) {
  const { inbox, outbox, archive } = dirsFor(baseDir);
  const count = (dir) => (existsSync(dir) ? readdirSync(dir).filter((x) => !x.startsWith('.') && x !== 'EXAMPLE_JOB.json').length : 0);
  return { inbox: count(inbox), outbox: count(outbox), archive: count(archive) };
}

function runSelfTest() {
  const sandbox = mkdtempSync(join(tmpdir(), 'ws-handoff-test-'));
  try {
    // 1. Verify path traversal rejection
    let blockedTraversal = false;
    try {
      assertSafeJobId('../evil');
    } catch {
      blockedTraversal = true;
    }
    if (!blockedTraversal) throw new Error('failed to block path traversal job id');

    const recipeRel = join(ROOT, 'recipes/templates/homeschool-portals/voxel_fractions_quarry.recipe.json');
    // 2. Submit -> run-inbox -> approve
    const s1 = submitJob(['--recipe', recipeRel, '--id', 'test_ok_1', '--by', 'selftest', '--tier', 'fast'], sandbox);
    if (/[A-Za-z]:\\/.test(s1.job.recipe)) throw new Error(`leaked absolute host path into job.json: ${s1.job.recipe}`);
    const r1 = runInbox([], sandbox);
    if (r1.processed !== 1) throw new Error('runInbox did not process job 1');
    const a1 = decideJob(['--id', 'test_ok_1', '--reason', 'verified'], true, sandbox);
    if (a1.decision.decision !== 'APPROVED') throw new Error('approve decision failed');

    // 3. Submit -> run-inbox -> reject
    submitJob(['--recipe', recipeRel, '--id', 'test_rej_2', '--by', 'selftest', '--tier', 'fast'], sandbox);
    runInbox([], sandbox);
    const a2 = decideJob(['--id', 'test_rej_2', '--reason', 'needs polish'], false, sandbox);
    if (a2.decision.decision !== 'REJECTED') throw new Error('reject decision failed');

    const st = getStatus(sandbox);
    if (st.inbox !== 0 || st.outbox !== 0 || st.archive !== 2) {
      throw new Error(`unexpected final status ${JSON.stringify(st)}`);
    }
    console.log('HANDOFF_SELFTEST ok traversal_blocked=true approved=1 rejected=1 archived=2');
  } finally {
    rmSync(sandbox, { recursive: true, force: true });
  }
}

const [, , subcmd, ...rest] = process.argv;
try {
  switch (subcmd) {
    case '--self-test':
      runSelfTest();
      break;
    case 'submit': {
      const r = submitJob(rest);
      console.log(`HANDOFF_SUBMIT ok id=${r.jobId} file=${r.dest}`);
      break;
    }
    case 'run-inbox': {
      const r = runInbox(rest);
      console.log(`HANDOFF_INBOX processed=${r.processed}`);
      break;
    }
    case 'approve': {
      const r = decideJob(rest, true);
      console.log(`HANDOFF_${r.decision.decision} id=${r.decision.job_id} archived=${r.dest}`);
      break;
    }
    case 'reject': {
      const r = decideJob(rest, false);
      console.log(`HANDOFF_${r.decision.decision} id=${r.decision.job_id} archived=${r.dest}`);
      break;
    }
    case 'status':
      console.log(JSON.stringify(getStatus(), null, 2));
      break;
    default:
      console.error('Usage: handoff <submit|run-inbox|approve|reject|status|--self-test> ...');
      process.exit(2);
  }
} catch (err) {
  console.error(`HANDOFF_ERR: ${err.message}`);
  process.exit(1);
}

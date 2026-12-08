#!/usr/bin/env node
// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * Wishsmith Forge — Context-Aware Fuzzy Patch Applier (`romelium/mpatch v1.8.1` Clean-Room)
 * & 40-Line GDScript Tab/Space Indent Healer (`runtime/mpatch_and_gdscript_healer.mjs`)
 *
 * Implements Sweep #7 Lane 57 (`TR-01`, `TR-02`, `TR-03`):
 *   1. `applyMpatchAtomic(filesMap, hunks, opts)`:
 *      - Stage 1: Exact substring/line-window match.
 *      - Stage 2: Trimmed whitespace & line-number-stripped (`12: `) match.
 *      - Stage 3: Sliding-window fuzzy similarity match (`similarity >= 0.70` default)
 *        using line-level Sorensen-Dice / Levenshtein similarity, nearest-line tie-breaking
 *        when hint line is known, and strict ambiguity rejection when two distinct loci score
 *        within `< ambiguityMargin` (`0.03`) of the top similarity score.
 *      - `--atomic` (`atomic: true` default): All hunks across files succeed or ZERO files mutate.
 *   2. `healGdscriptTabsAndIndent(gdSource, { splicedRange })`:
 *      - Detects dominant GDScript indentation style (tabs vs 4-space blocks), normalizes mixed
 *        tab/space lines (which trigger `Parse Error: Mixed tabs and spaces in indentation` in
 *        Godot 4.4.1!), and heals 1-level off-by-one block indentation after `:` headers
 *        (`func`, `if`, `elif`, `else`, `for`, `while`, `match`, `class`).
 */
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

function stripOptionalLineNumberPrefix(line) {
  return String(line ?? '').replace(/^\s*\d+:\s?/, '');
}

function charBigramSimilarity(aRaw, bRaw) {
  const a = String(aRaw || '').trim();
  const b = String(bRaw || '').trim();
  if (a === b) return 1.0;
  if (a.length === 0 || b.length === 0) return 0.0;
  if (a.length === 1 || b.length === 1) return a === b ? 1.0 : 0.0;

  const counts = new Map();
  for (let i = 0; i < a.length - 1; i++) {
    const bg = a.slice(i, i + 2);
    counts.set(bg, (counts.get(bg) || 0) + 1);
  }
  let inter = 0;
  for (let i = 0; i < b.length - 1; i++) {
    const bg = b.slice(i, i + 2);
    const c = counts.get(bg) || 0;
    if (c > 0) {
      inter++;
      counts.set(bg, c - 1);
    }
  }
  return (2.0 * inter) / (a.length - 1 + (b.length - 1));
}

function windowSimilarity(fileLines, startIdx, searchLines) {
  let sum = 0.0;
  for (let j = 0; j < searchLines.length; j++) {
    sum += charBigramSimilarity(fileLines[startIdx + j], searchLines[j]);
  }
  return sum / searchLines.length;
}

function leadingWhitespace(line) {
  const m = String(line || '').match(/^[ \t]*/);
  return m ? m[0] : '';
}

function reindentReplacementLines(matchedFirstLine, searchFirstLine, replaceLines) {
  const targetIndent = leadingWhitespace(matchedFirstLine);
  const searchIndent = leadingWhitespace(searchFirstLine);
  if (targetIndent === searchIndent || replaceLines.length === 0) {
    return replaceLines;
  }
  return replaceLines.map((ln) => {
    if (!ln.trim()) return '';
    if (searchIndent.length > 0 && ln.startsWith(searchIndent)) {
      return targetIndent + ln.slice(searchIndent.length);
    }
    if (searchIndent.length === 0 && !/^[ \t]/.test(ln)) {
      return targetIndent + ln;
    }
    return ln;
  });
}

export function detectDominantGdscriptIndentUnit(gdSource) {
  let tabLines = 0;
  let spaceLines = 0;
  for (const ln of String(gdSource || '').split(/\r?\n/)) {
    if (!ln.trim() || ln.trim().startsWith('#')) continue;
    if (ln.startsWith('\t')) tabLines++;
    else if (ln.startsWith('  ')) spaceLines++;
  }
  if (tabLines === 0 && spaceLines === 0) return '    ';
  return tabLines >= spaceLines ? '\t' : '    ';
}

export function hasMixedGdscriptTabsAndSpaces(gdSource) {
  let hasTabIndent = false;
  let hasSpaceIndent = false;
  for (const ln of String(gdSource || '').split(/\r?\n/)) {
    if (!ln.trim()) continue;
    const ws = leadingWhitespace(ln);
    if (!ws) continue;
    if (ws.includes('\t') && ws.includes(' ')) return true;
    if (ws.startsWith('\t')) hasTabIndent = true;
    else if (ws.startsWith(' ')) hasSpaceIndent = true;
    if (hasTabIndent && hasSpaceIndent) return true;
  }
  return false;
}

/**
 * 40-Line GDScript Tab/Space Normalizer & Block-Colon Indent Healer (`healGdscriptTabsAndIndent`).
 * Prevents Godot 4.4.1 `Mixed tabs and spaces in indentation` and off-by-one spliced hunk indents.
 */
export function healGdscriptTabsAndIndent(gdSource, preferredUnit = null) {
  const rawLines = String(gdSource || '').replace(/\r\n/g, '\n').split('\n');
  const unit = preferredUnit || detectDominantGdscriptIndentUnit(gdSource);

  const measureLevel = (ws) => {
    let cols = 0;
    for (const ch of ws) cols += ch === '\t' ? 4 : 1;
    return Math.max(0, Math.round(cols / 4));
  };

  const out = [];
  let prevWasColonBlock = false;
  let prevLevel = 0;

  for (let i = 0; i < rawLines.length; i++) {
    const raw = rawLines[i];
    const trimmed = raw.trim();
    if (!trimmed) {
      out.push('');
      continue;
    }
    const ws = leadingWhitespace(raw);
    let level = measureLevel(ws);

    // Top-level Godot 4 declarations always reset to indent level 0
    if (/^(?:@tool\b|class_name\b|extends\b|signal\b|func\s+[A-Za-z0-9_]+\s*\()/.test(trimmed) && prevLevel <= 1 && !prevWasColonBlock) {
      level = 0;
    } else if (prevWasColonBlock && level <= prevLevel) {
      // Spliced body line immediately following `func ...:` / `if ...:` lost 1 indent level -> heal!
      level = prevLevel + 1;
    }

    out.push(unit.repeat(level) + trimmed);
    const strippedComment = trimmed.replace(/#.*$/, '').trimEnd();
    if (!trimmed.startsWith('#')) {
      prevWasColonBlock =
        strippedComment.endsWith(':') &&
        /^(?:static\s+func\b|func\b|if\b|elif\b|else\s*:|for\b|while\b|match\b|class\b)/.test(strippedComment);
      prevLevel = level;
    }
  }

  const joined = out.join('\n');
  return joined.endsWith('\n') ? joined : `${joined}\n`;
}

/**
 * Deterministic Godot 4 `.tscn` canonical section-order healer (`healGodot4TscnSectionOrder`).
 * Enforces Godot 4 `ResourceFormatLoaderText` grammar invariant:
 *   `[gd_scene]` -> `[ext_resource]` -> `[sub_resource]` -> `[node]` (exact relative order preserved) -> `[connection]` / `[editable]`
 */
export function healGodot4TscnSectionOrder(tscnSource) {
  const lines = String(tscnSource || '').replace(/\r\n/g, '\n').split('\n');
  if (!lines.some((l) => /^\[gd_scene\b/.test(l.trim()))) {
    return tscnSource;
  }
  const buckets = {
    header: [],
    ext_resource: [],
    sub_resource: [],
    node: [],
    tail: [],
  };
  let currentBucket = 'header';
  let currentBlock = [];
  const flush = () => {
    if (currentBlock.length === 0) return;
    while (currentBlock.length > 1 && currentBlock[currentBlock.length - 1].trim() === '') {
      currentBlock.pop();
    }
    buckets[currentBucket].push(currentBlock.join('\n'));
    currentBlock = [];
  };

  let seenRootNode = false;
  for (const rawLn of lines) {
    const trimmed = rawLn.trim();
    const sec = /^\[(gd_scene|ext_resource|sub_resource|node|connection|editable)\b[^\]]*\]/.exec(trimmed);
    if (sec) {
      flush();
      const kind = sec[1];
      let headerLn = trimmed;
      if (kind === 'gd_scene') {
        currentBucket = 'header';
      } else if (kind === 'ext_resource') {
        currentBucket = 'ext_resource';
      } else if (kind === 'sub_resource') {
        currentBucket = 'sub_resource';
      } else if (kind === 'node') {
        currentBucket = 'node';
        if (!seenRootNode) {
          seenRootNode = true;
          headerLn = headerLn.replace(/\s+parent="[^"]*"/g, '');
        } else if (!/\bparent=/.test(headerLn)) {
          headerLn = `${headerLn.slice(0, -1)} parent="."]`;
        }
      } else {
        currentBucket = 'tail';
      }
      currentBlock.push(headerLn);
    } else {
      currentBlock.push(rawLn);
    }
  }
  flush();

  const ordered = [
    ...buckets.header,
    ...buckets.ext_resource,
    ...buckets.sub_resource,
    ...buckets.node,
    ...buckets.tail,
  ].filter((b) => b.trim().length > 0);
  return `${ordered.join('\n\n')}\n`;
}

/**
 * Parses `FILE: path` + `<<<<<<< SEARCH ... ======= ... >>>>>>> REPLACE` hunks
 * AND standard unified diff `--- a/path\n+++ b/path\n@@ -l1,c1 +l2,c2 @@` hunks from LLM text.
 */
export function parseSearchReplaceHunks(rawText) {
  const cleaned = String(rawText || '').replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  const srRx = /(?:(?:^|\n)[ \t]*(?:#{1,4}\s*)?(?:FILE\s*:\s*)?`?([A-Za-z0-9_./-]+\.(?:gd|tscn|godot|html|js|mjs|json|gdshader|cs|unity|tres|cfg))`?[ \t]*\r?\n(?:```[^\n]*\r?\n)?)?<<<<<<<\s*SEARCH\r?\n([\s\S]*?)\r?\n=======\r?\n([\s\S]*?)\r?\n>>>>>>>\s*REPLACE/gi;
  const hunks = [];
  let lastFileHint = null;
  let m;
  while ((m = srRx.exec(cleaned)) !== null) {
    const hint = m[1]?.trim().replace(/^res:\/\//i, '').replace(/^\.\/+/, '').replace(/\\/g, '/');
    if (hint) lastFileHint = hint;
    hunks.push({
      fileHint: lastFileHint,
      search: m[2],
      replace: m[3],
    });
  }
  if (hunks.length > 0) return hunks;

  // Also parse standard unified diff hunks (`--- a/path`, `+++ b/path`, `@@ -l1,c1 +l2,c2 @@`)
  const lines = cleaned.replace(/\r\n/g, '\n').split('\n');
  let diffFileHint = null;
  for (let i = 0; i < lines.length; i++) {
    const ln = lines[i];
    const fileHdr = /^(?:\+\+\+|---|FILE:)\s+(?:[ab]\/)?`?([A-Za-z0-9_./-]+\.(?:gd|tscn|godot|html|js|mjs|json|gdshader|cs|unity|tres|cfg))`?/.exec(ln.trim());
    if (fileHdr) {
      diffFileHint = fileHdr[1].replace(/^res:\/\//i, '').replace(/^\.\/+/, '').replace(/\\/g, '/');
      continue;
    }
    const hunkHdr = /^@@\s+-(\d+)(?:,\d+)?\s+\+(\d+)(?:,\d+)?\s+@@/.exec(ln);
    if (hunkHdr) {
      const hintLine = Number(hunkHdr[1]);
      const searchLines = [];
      const replaceLines = [];
      i++;
      while (i < lines.length && !/^@@\s+-\d+/.test(lines[i]) && !/^(?:\+\+\+|---|FILE:|```)/.test(lines[i])) {
        const dl = lines[i];
        if (dl.startsWith('-') && !dl.startsWith('---')) {
          searchLines.push(dl.slice(1));
        } else if (dl.startsWith('+') && !dl.startsWith('+++')) {
          replaceLines.push(dl.slice(1));
        } else if (dl.startsWith(' ')) {
          searchLines.push(dl.slice(1));
          replaceLines.push(dl.slice(1));
        } else if (dl === '\\ No newline at end of file') {
          // skip diff marker
        } else {
          break;
        }
        i++;
      }
      i--;
      if (searchLines.length > 0) {
        hunks.push({
          fileHint: diffFileHint,
          hintLine,
          search: searchLines.join('\n'),
          replace: replaceLines.join('\n'),
        });
      }
    }
  }
  return hunks;
}

/**
 * Matches a single hunk against `fileText` using 3-tier `romelium/mpatch` resolution:
 *   1. Exact substring match
 *   2. Whitespace/line-number normalized exact window match
 *   3. Fuzzy sliding-window similarity (`>= minSimilarity`, nearest-line tie-break, ambiguity guard)
 */
export function locateAndSpliceMpatchHunk(fileText, searchRaw, replaceRaw, {
  minSimilarity = 0.70,
  ambiguityMargin = 0.03,
  hintLine = null,
  isGdscript = false,
} = {}) {
  const normFile = String(fileText || '').replace(/\r\n/g, '\n');
  const origIndentUnit = isGdscript ? detectDominantGdscriptIndentUnit(normFile) : null;
  const normSearch = String(searchRaw || '').replace(/\r\n/g, '\n');
  const normReplace = String(replaceRaw || '').replace(/\r\n/g, '\n');

  // Tier 1: Exact substring match (pick nearest hintLine if duplicate, else refuse ambiguous duplicate)
  const firstIdx = normFile.indexOf(normSearch);
  if (normSearch.length > 0 && firstIdx !== -1) {
    const secondIdx = normFile.indexOf(normSearch, firstIdx + 1);
    if (secondIdx === -1) {
      let updated = normFile.slice(0, firstIdx) + normReplace + normFile.slice(firstIdx + normSearch.length);
      if (isGdscript) updated = healGdscriptTabsAndIndent(updated, origIndentUnit);
      return { ok: true, mode: 'exact', similarity: 1.0, matchedLine: normFile.slice(0, firstIdx).split('\n').length, text: updated };
    }
    if (typeof hintLine === 'number') {
      const occs = [];
      let pos = 0;
      while (true) {
        const idx = normFile.indexOf(normSearch, pos);
        if (idx === -1) break;
        occs.push({ idx, line: normFile.slice(0, idx).split('\n').length });
        pos = idx + Math.max(1, normSearch.length);
      }
      occs.sort((a, b) => Math.abs(a.line - hintLine) - Math.abs(b.line - hintLine));
      if (occs.length >= 2 && Math.abs(occs[0].line - hintLine) === Math.abs(occs[1].line - hintLine)) {
        return { ok: false, reason: 'ambiguous_duplicate_exact_match_equidistant' };
      }
      const chosen = occs[0];
      let updated = normFile.slice(0, chosen.idx) + normReplace + normFile.slice(chosen.idx + normSearch.length);
      if (isGdscript) updated = healGdscriptTabsAndIndent(updated, origIndentUnit);
      return { ok: true, mode: 'exact_nearest_tiebreak', similarity: 1.0, matchedLine: chosen.line, text: updated };
    }
    return { ok: false, reason: 'ambiguous_duplicate_exact_match' };
  }

  const fileLines = normFile.split('\n');
  const searchLines = normSearch
    .split('\n')
    .map(stripOptionalLineNumberPrefix);
  const replaceLines = normReplace
    .split('\n')
    .map(stripOptionalLineNumberPrefix);

  // Trim leading/trailing blank lines on search window while preserving internal structure
  while (searchLines.length > 0 && searchLines[0].trim() === '') searchLines.shift();
  while (searchLines.length > 0 && searchLines[searchLines.length - 1].trim() === '') searchLines.pop();
  if (searchLines.length === 0 || searchLines.length > fileLines.length) {
    return { ok: false, reason: 'empty_or_oversized_search_hunk' };
  }

  // Tier 2: Trimmed exact line-window match
  const exactTrimMatches = [];
  for (let i = 0; i <= fileLines.length - searchLines.length; i++) {
    let allEq = true;
    for (let j = 0; j < searchLines.length; j++) {
      if (fileLines[i + j].trim() !== searchLines[j].trim()) {
        allEq = false;
        break;
      }
    }
    if (allEq) exactTrimMatches.push(i);
  }
  if (exactTrimMatches.length === 1 || (exactTrimMatches.length > 1 && typeof hintLine === 'number')) {
    const chosenIdx = exactTrimMatches.length === 1
      ? exactTrimMatches[0]
      : exactTrimMatches.sort((a, b) => Math.abs(a + 1 - hintLine) - Math.abs(b + 1 - hintLine))[0];
    const alignedReplace = reindentReplacementLines(fileLines[chosenIdx], searchLines[0], replaceLines);
    let updated = [...fileLines.slice(0, chosenIdx), ...alignedReplace, ...fileLines.slice(chosenIdx + searchLines.length)].join('\n');
    if (isGdscript) updated = healGdscriptTabsAndIndent(updated, origIndentUnit);
    return { ok: true, mode: 'normalized_indent', similarity: 1.0, matchedLine: chosenIdx + 1, text: updated };
  }
  if (exactTrimMatches.length > 1) {
    return { ok: false, reason: 'ambiguous_normalized_matches' };
  }

  // Tier 3: Context-aware fuzzy match (`>= 0.70` similarity, nearest-line tie-break, ambiguity rejection)
  const candidates = [];
  for (let i = 0; i <= fileLines.length - searchLines.length; i++) {
    const sim = windowSimilarity(fileLines, i, searchLines);
    if (sim >= minSimilarity) {
      candidates.push({ idx: i, line: i + 1, sim });
    }
  }
  if (candidates.length === 0) {
    return { ok: false, reason: 'below_similarity_threshold_0.70' };
  }

  candidates.sort((a, b) => {
    if (Math.abs(b.sim - a.sim) > 1e-6) return b.sim - a.sim;
    if (typeof hintLine === 'number') {
      return Math.abs(a.line - hintLine) - Math.abs(b.line - hintLine);
    }
    return a.idx - b.idx;
  });

  const best = candidates[0];
  const runnerUp = candidates.find((c) => Math.abs(c.idx - best.idx) >= Math.max(1, searchLines.length));
  if (runnerUp && (best.sim - runnerUp.sim) < ambiguityMargin) {
    if (typeof hintLine === 'number') {
      const dBest = Math.abs(best.line - hintLine);
      const dRunner = Math.abs(runnerUp.line - hintLine);
      if (dBest === dRunner) {
        return { ok: false, reason: 'ambiguous_fuzzy_tie_equidistant' };
      }
      const winner = dBest < dRunner ? best : runnerUp;
      const alignedReplace = reindentReplacementLines(fileLines[winner.idx], searchLines[0], replaceLines);
      let updated = [...fileLines.slice(0, winner.idx), ...alignedReplace, ...fileLines.slice(winner.idx + searchLines.length)].join('\n');
      if (isGdscript) updated = healGdscriptTabsAndIndent(updated, origIndentUnit);
      return { ok: true, mode: 'fuzzy_nearest_tiebreak', similarity: Number(winner.sim.toFixed(4)), matchedLine: winner.line, text: updated };
    }
    return { ok: false, reason: `ambiguous_fuzzy_match (${best.sim.toFixed(3)} vs ${runnerUp.sim.toFixed(3)})` };
  }

  const alignedReplace = reindentReplacementLines(fileLines[best.idx], searchLines[0], replaceLines);
  let updated = [...fileLines.slice(0, best.idx), ...alignedReplace, ...fileLines.slice(best.idx + searchLines.length)].join('\n');
  if (isGdscript) updated = healGdscriptTabsAndIndent(updated, origIndentUnit);
  return { ok: true, mode: 'fuzzy_context', similarity: Number(best.sim.toFixed(4)), matchedLine: best.line, text: updated };
}

/**
 * Atomic multi-hunk `romelium/mpatch` applier (`--atomic` default: all hunks apply or 0 files change).
 */
export function applyMpatchAtomic(origFiles, hunksInput, opts = {}) {
  const atomic = opts.atomic !== false;
  const minSimilarity = Number(opts.minSimilarity ?? 0.70);
  const hunks = Array.isArray(hunksInput) ? hunksInput : parseSearchReplaceHunks(hunksInput);
  if (hunks.length === 0) {
    return { ok: false, appliedCount: 0, files: structuredClone(origFiles), reports: [] };
  }

  const staged = structuredClone(origFiles);
  const keys = Object.keys(staged);
  const reports = [];
  let appliedCount = 0;

  for (let hIdx = 0; hIdx < hunks.length; hIdx++) {
    const h = hunks[hIdx];
    const order = h.fileHint && staged[h.fileHint] !== undefined
      ? [h.fileHint, ...keys.filter((k) => k !== h.fileHint)]
      : keys;

    let matched = false;
    let lastFailReason = 'no_candidate_files';
    for (const rel of order) {
      const res = locateAndSpliceMpatchHunk(staged[rel], h.search, h.replace, {
        minSimilarity,
        hintLine: h.hintLine ?? null,
        isGdscript: rel.endsWith('.gd'),
      });
      if (res.ok) {
        let finalTxt = res.text.endsWith('\n') ? res.text : `${res.text}\n`;
        if (rel.endsWith('.tscn')) finalTxt = healGodot4TscnSectionOrder(finalTxt);
        staged[rel] = finalTxt;
        reports.push({ hunk: hIdx, file: rel, mode: res.mode, similarity: res.similarity, line: res.matchedLine });
        appliedCount++;
        matched = true;
        break;
      }
      lastFailReason = res.reason;
    }

    if (!matched) {
      reports.push({ hunk: hIdx, file: h.fileHint || null, ok: false, reason: lastFailReason });
      if (atomic) {
        return {
          ok: false,
          atomicRolledBack: true,
          appliedCount: 0,
          files: structuredClone(origFiles),
          reports,
        };
      }
    }
  }

  return {
    ok: appliedCount === hunks.length,
    atomicRolledBack: false,
    appliedCount,
    files: staged,
    reports,
  };
}

export function runMpatchAndGdscriptHealerSelfTest() {
  // 1. Test fuzzy >=70% similarity + GDScript mixed tab/space + off-by-one colon-block indent heal!
  const origFiles = {
    'scripts/player.gd': [
      'extends CharacterBody3D',
      '',
      'var move_speed: float = 4.5',
      'var score: int = 0',
      '',
      'func _physics_process(delta: float) -> void:',
      '\tvelocity.x = move_speed * 0.0166667',
      '\tmove_and_slide()',
      '',
    ].join('\n'),
  };

  // Simulated 2B SEARCH/REPLACE patch with:
  //   (a) slightly drifted comment/float literal in SEARCH (fuzzy >= 0.70 match), AND
  //   (b) mixed 4-spaces instead of tabs + off-by-one unindented body line after `if score > 0:`
  const driftedPatch = [
    'FILE: scripts/player.gd',
    '<<<<<<< SEARCH',
    'func _physics_process(delta: float) -> void:',
    '    velocity.x = move_speed * 0.0167',
    '    move_and_slide()',
    '=======',
    'func _physics_process(delta: float) -> void:',
    '    velocity.x = move_speed * delta',
    '    if score > 0:',
    '    visible = true',
    '    move_and_slide()',
    '>>>>>>> REPLACE',
  ].join('\n');

  const res = applyMpatchAtomic(origFiles, driftedPatch);
  assert.equal(res.ok, true, `Expected fuzzy mpatch to apply cleanly: ${JSON.stringify(res.reports)}`);
  assert.equal(res.reports[0].mode, 'fuzzy_context');
  assert.ok(res.reports[0].similarity >= 0.70);
  const healedGd = res.files['scripts/player.gd'];
  assert.ok(healedGd.includes('\tvelocity.x = move_speed * delta'), 'Expected tab normalization');
  assert.ok(healedGd.includes('\tif score > 0:\n\t\tvisible = true'), 'Expected off-by-one block indent heal');
  assert.ok(!/^ +/m.test(healedGd), 'Expected zero mixed leading space lines in tab-indented GDScript');

  // 2. Test ambiguity rejection + `--atomic` rollback when two identical blocks exist without hintLine
  const dupFiles = {
    'a.js': 'function f() {\n  let x = 1;\n}\nfunction g() {\n  let x = 1;\n}\n',
  };
  const ambigRes = applyMpatchAtomic(dupFiles, [
    { fileHint: 'a.js', search: '  let x = 1;', replace: '  let x = 99;' },
  ]);
  assert.equal(ambigRes.ok, false, 'Expected ambiguous duplicate hunk to be rejected');
  assert.equal(ambigRes.atomicRolledBack, true);
  assert.equal(ambigRes.files['a.js'], dupFiles['a.js'], 'Atomic rollback must leave original file untouched');

  // 3. Test nearest-line tie-break when hintLine resolves ambiguity
  const tieBreakRes = applyMpatchAtomic(dupFiles, [
    { fileHint: 'a.js', hintLine: 5, search: '  let x = 1;', replace: '  let x = 99;' },
  ]);
  assert.equal(tieBreakRes.ok, true);
  assert.ok(tieBreakRes.files['a.js'].includes('function f() {\n  let x = 1;\n}\nfunction g() {\n  let x = 99;\n}'));

  // 4. Test standard unified diff (`--- a/path`, `+++ b/path`, `@@ -l,c +l,c @@`) parsing + fuzzy splice
  const udiffPatch = [
    '--- a/scripts/player.gd',
    '+++ b/scripts/player.gd',
    '@@ -6,3 +6,3 @@',
    ' func _physics_process(delta: float) -> void:',
    '-    velocity.x = move_speed * 0.0166667',
    '+    velocity.x = move_speed * delta',
    '     move_and_slide()',
  ].join('\n');
  const udiffRes = applyMpatchAtomic(origFiles, udiffPatch);
  assert.equal(udiffRes.ok, true, `Expected unified diff mpatch to apply: ${JSON.stringify(udiffRes.reports)}`);
  assert.ok(udiffRes.files['scripts/player.gd'].includes('\tvelocity.x = move_speed * delta'));

  const summary = {
    fuzzy_mode: res.reports[0].mode,
    fuzzy_similarity: res.reports[0].similarity,
    gdscript_tab_and_colon_indent_healed: true,
    ambiguous_atomic_rollback_verified: true,
    nearest_line_tiebreak_verified: true,
  };
  console.log('MPATCH_AND_GDSCRIPT_HEALER_SELFTEST_OK', JSON.stringify(summary));
  return summary;
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  runMpatchAndGdscriptHealerSelfTest();
}

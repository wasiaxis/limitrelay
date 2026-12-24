import { tmpdir } from 'node:os';
import path from 'node:path';
import { turned } from '../live.js';
import { now, readJson, run, stateDir, which, writeJson } from '../core.js';

/** The `quota` object agy hands to its status line: bucket ids ending in -5h or -weekly. */
export function fromStatusLine(input) {
  const groups = {};
  for (const [id, b] of Object.entries(input?.quota ?? {})) {
    const m = /^(.*?)-?(5h|weekly)$/.exec(id);
    if (!m || b?.remaining_fraction == null) continue;
    const label = m[1].startsWith('gemini') ? 'Gemini' : 'Claude/GPT';
    groups[label] ??= { provider: 'antigravity', label, windows: {}, models: '', note: '', t: now() };
    groups[label].windows[m[2] === '5h' ? 'five_hour' : 'seven_day'] = { pct: Math.round((1 - b.remaining_fraction) * 1000) / 10, resets: b.reset_time ? Date.parse(b.reset_time) / 1000 : null };
  }
  return Object.values(groups);
}

export function record(rows) {
  if (rows.length) writeJson(path.join(stateDir(), 'antigravity.json'), { t: now(), rows });
}

export function parse(text) {
  let groups;
  try { groups = JSON.parse(text).command.data.groups; } catch { return null; }
  return groups.map((g) => {
    const windows = {};
    for (const b of g.buckets || []) {
      const key = { '5h': 'five_hour', weekly: 'seven_day' }[b.window];
      if (!key || b.remaining_fraction == null) continue;
      windows[key] = { pct: Math.round((1 - b.remaining_fraction) * 1000) / 10, resets: b.reset_time ? Date.parse(b.reset_time) / 1000 : null };
    }
    return {
      provider: 'antigravity', label: /claude/i.test(g.name || '') ? 'Claude/GPT' : 'Gemini',
      windows, models: (g.description || '').split(':').slice(1).join(':').trim(),
    };
  });
}

/** Live, from `agy usage --json` (takes about ten seconds). */
export async function read() {
  const exe = which('agy');
  if (!exe) return [];
  // asking takes about ten seconds, so an answer is reused for half a minute
  const cache = path.join(stateDir(), 'antigravity.json');
  const saved = readJson(cache, null);
  if (saved && now() - saved.t < 30 && !turned(saved.rows, saved.t)) return saved.rows;
  const out = await run(exe, ['usage', '--json'], { cwd: tmpdir() });
  const rows = out ? parse(out) : null;
  if (!rows?.length) return [{ provider: 'antigravity', label: '', windows: {}, t: null, note: 'Antigravity did not answer (signed in?)' }];
  const fresh = rows.map((r) => ({ ...r, t: now(), note: '' }));
  writeJson(cache, { t: now(), rows: fresh });
  return fresh;
}

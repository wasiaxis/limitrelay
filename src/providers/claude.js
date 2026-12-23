import { tmpdir } from 'node:os';
import path from 'node:path';
import { current, env as accountEnv, names } from '../accounts.js';
import { now, readJson, run, stateDir, which, writeJson } from '../core.js';

const file = (account = current('claude')) => path.join(stateDir(), account === 'main' ? 'claude.json' : `claude@${account}.json`);

/** Stores a reading. One reading can carry only one window, so keep the other until it resets. */
export function record(windows, source, account) {
  if (!Object.keys(windows).length) return;
  const old = readJson(file(account), {}).windows || {};
  for (const [k, v] of Object.entries(old)) {
    if (!(v.resets > now())) continue;
    if (!windows[k]) windows[k] = v;
    // use only grows until the reset: a lower figure for the same window is an idle chat's old one
    else if (source !== 'probe' && Math.abs(v.resets - windows[k].resets) < 120 && v.pct > windows[k].pct) windows[k] = v;
  }
  writeJson(file(account), { windows, t: now(), source });
}

/** The `rate_limits` object Claude Code hands to a status line. */
export function fromStatusLine(input) {
  const out = {};
  for (const k of ['five_hour', 'seven_day']) {
    const v = input?.rate_limits?.[k];
    if (v?.used_percentage != null) out[k] = { pct: v.used_percentage, resets: v.resets_at ?? null };
  }
  return out;
}

export function fromStream(text) {
  const out = {};
  for (const line of text.split('\n')) {
    let ev;
    try { ev = JSON.parse(line); } catch { continue; }
    if (ev.type !== 'rate_limit_event') continue;
    const info = ev.rate_limit_info || {};
    for (const [k, v] of Object.entries(info.unifiedWindows || {})) {
      if (v?.utilization != null) out[k] = { pct: Math.round(v.utilization * 1000) / 10, resets: v.resetsAt ?? null };
    }
    if (info.utilization != null && info.rateLimitType) {
      out[info.rateLimitType] ??= { pct: Math.round(info.utilization * 1000) / 10, resets: info.resetsAt ?? null };
    }
  }
  return out;
}

/** One tiny Haiku request, only when asked for: it uses a little of the plan. */
export async function probe() {
  const exe = which('claude');
  if (!exe) return false;
  const env = accountEnv('claude', current('claude'));
  delete env.CLAUDECODE;
  const out = await run(exe, ['-p', 'OK', '--model', 'haiku', '--output-format', 'stream-json', '--verbose', '--strict-mcp-config'],
    { cwd: tmpdir(), env, timeout: 120000 });
  const windows = out ? fromStream(out) : {};
  record(windows, 'probe');
  return Object.keys(windows).length > 0;
}

export function read() {
  if (!which('claude') && !readJson(file('main'), null)) return [];
  return names('claude').map((account) => {
    const saved = readJson(file(account), null);
    const hint = account === 'main' ? 'no reading yet: run `limitrelay setup` (or `limitrelay --probe`)' : 'no reading yet: chat on this account once';
    return { provider: 'claude', label: '', account, windows: saved?.windows || {}, t: saved?.t ?? null, note: saved ? '' : hint };
  });
}

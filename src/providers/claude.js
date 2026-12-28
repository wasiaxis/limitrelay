import { tmpdir } from 'node:os';
import path from 'node:path';
import { current, env as accountEnv, names } from '../accounts.js';
import { now, readJson, run, stateDir, which, writeJson } from '../core.js';

const file = (account = current('claude')) => path.join(stateDir(), account === 'main' ? 'claude.json' : `claude@${account}.json`);

const near = (a, b) => Math.abs((a?.resets ?? 0) - (b?.resets ?? 0)) < 120;

/**
 * Stores a reading. One reading can carry only one window, so keep the other until it resets.
 * Every open chat reports, and an idle one repeats what it was told long ago: `chat` tells them apart, so that only
 * something new from a chat counts. `mark` changes with each reply, also when the figures stay the same.
 */
export function record(given, source, account, { chat, mark } = {}) {
  const t = now();
  // a chat that was idle over a reset still reports the window that is over
  const windows = Object.fromEntries(Object.entries(given).filter(([, w]) => !(w.resets && w.resets <= t)));
  if (!Object.keys(windows).length) return;
  const saved = readJson(file(account), {});
  const id = chat ? `${source}:${chat}` : null;
  const before = saved.chats?.[id];
  // one chat open in two windows reports from both: a mark it had earlier is that window repeating itself, not a reply
  const told = (mark !== undefined && before?.mark !== mark && before?.old?.find((o) => o.mark === mark)) || before;
  const next = { ...windows };
  let news = !told || told.mark !== mark;
  // the chat had a reply since it last reported, so its figures are Claude's own of this moment
  const live = Boolean(told) && mark !== undefined && told.mark !== mark;
  for (const k of new Set([...Object.keys(windows), ...Object.keys(saved.windows ?? {})])) {
    const [v, w, last] = [saved.windows?.[k], windows[k], told?.windows[k]];
    const repeated = w && last && last.pct === w.pct && near(last, w);
    if (w && !repeated) news = true;
    if (!(v?.resets > t)) {
      // Claude does not mention a limit between its reset and its next use: it is empty, not gone
      if (!w && v) next[k] = { pct: 0, resets: null };
      continue;
    }
    if (!w || (repeated && source !== 'probe' && !(live && v.pct - w.pct > 2))) next[k] = v;
    else if (source !== 'probe') {
      // use grows until the reset, so a lower figure is an idle chat's old one. But Claude also gives limits back early:
      // then the chat saw its own figure fall, or has just had a reply (where two busy chats may differ by a point or two)
      const older = near(v, w)
        ? v.pct > w.pct && !(last && near(last, w) && w.pct < last.pct) && !(live && v.pct - w.pct > 2)
        : w.resets && w.resets < v.resets && !live && !(last?.resets > w.resets);
      if (older) next[k] = v;
    }
  }
  // nothing new: leave the file alone, as every open window looks again when it changes
  if (!news && t - (saved.t ?? 0) < (source === 'panel' ? 60 : Infinity)) return;
  const chats = id ? { ...saved.chats, [id]: { t, mark, windows, old: [...(before?.old ?? []), ...(before ? [{ mark: before.mark, windows: before.windows }] : [])].filter((o) => o.mark !== mark).slice(-8) } } : saved.chats;
  const kept = chats && Object.fromEntries(Object.entries(chats).sort((a, b) => b[1].t - a[1].t).slice(0, 40));
  // when this account last answered a chat: a figure that only came in again is not use
  const used = live ? t : saved.used;
  writeJson(file(account), { windows: next, t, source, ...(used ? { used } : {}), ...(kept ? { chats: kept } : {}) });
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
    return { provider: 'claude', label: '', account, windows: saved?.windows || {}, t: saved?.t ?? null, used: saved?.used ?? (saved?.t && now() - saved.t > 600 ? saved.t : null), note: saved ? '' : hint };
  });
}

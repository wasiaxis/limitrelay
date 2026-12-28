import { createInterface } from 'node:readline';
import { readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { env, folder, names } from '../accounts.js';
import { now, start, which } from '../core.js';

/** Live, from `codex app-server` (no model request). */
export async function read() {
  const exe = which('codex');
  if (!exe) return [];
  return Promise.all(names('codex').map(async (account) => {
    const limits = await ask(exe, env('codex', account));
    const windows = {};
    for (const [from, to] of [['primary', 'five_hour'], ['secondary', 'seven_day']]) {
      const v = limits?.[from];
      if (v) windows[to] = { pct: v.usedPercent ?? 0, resets: v.resetsAt ?? null };
    }
    return { provider: 'codex', label: '', account, windows, plan: /^[a-z]{2,12}$/i.test(limits?.planType ?? '') && !/unknown/i.test(limits.planType) ? limits.planType : '', t: limits ? now() : null, note: limits ? '' : 'Codex did not answer (signed in?)' };
  }));
}

/** When a Codex chat of today last wrote something, in seconds: its limits have moved since. */
export function used(account, day = new Date()) {
  const dir = path.join(folder('codex', account), 'sessions', String(day.getFullYear()), String(day.getMonth() + 1).padStart(2, '0'), String(day.getDate()).padStart(2, '0'));
  try { return Math.max(0, ...readdirSync(dir).map((f) => (statSync(path.join(dir, f), { throwIfNoEntry: false })?.mtimeMs ?? 0) / 1000)); } catch { return 0; }
}

/** The same, looking back over the last month. */
export function lastUsed(account, today = new Date()) {
  for (let back = 0; back < 31; back++) {
    const at = used(account, new Date(today.getFullYear(), today.getMonth(), today.getDate() - back));
    if (at) return at;
  }
  return 0;
}

/** A short talk with `codex app-server`: `work` gets `call(method, params)`. Null when Codex cannot answer. */
export async function appServer(exe, env, work) {
  let child;
  try { child = start(exe, ['app-server'], { env, stdio: ['pipe', 'pipe', 'ignore'] }); } catch { return null; }
  const waiting = new Map();
  let last = 0;
  const giveUp = () => { for (const done of waiting.values()) done(null); waiting.clear(); };
  const timer = setTimeout(giveUp, 20000);
  child.on('error', giveUp);
  child.on('close', giveUp);
  child.stdin.on('error', giveUp);
  createInterface({ input: child.stdout }).on('line', (line) => {
    let d;
    try { d = JSON.parse(line); } catch { return; }
    waiting.get(d.id)?.(d.result ?? null);
    waiting.delete(d.id);
  });
  const send = (m) => child.stdin.write(JSON.stringify(m) + '\n');
  const call = (method, params) => new Promise((resolve) => {
    waiting.set(++last, resolve);
    send({ id: last, method, params });
  });
  try {
    if (!(await call('initialize', { clientInfo: { name: 'limitrelay', version: '0.1.0' } }))) return null;
    send({ method: 'initialized' });
    return await work(call);
  } finally {
    clearTimeout(timer);
    child.kill();
  }
}

const ask = async (exe, env) => (await appServer(exe, env, (call) => call('account/rateLimits/read')))?.rateLimits ?? null;

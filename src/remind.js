// "Tell me when it's back": a note on the desktop when a limit you picked starts again.
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config, current, now, readJson, stateDir, writeJson } from './core.js';
import { notify, ring } from './insights.js';

const file = () => path.join(stateDir(), 'reminders.json');
const load = () => readJson(file(), {});

/** The limits worth waiting for: those at or above the level where switching is offered, fullest first. */
export function choices(rows, { offer = config().offer, t = now() } = {}) {
  const level = offer === 'always' ? 1 : Number(offer) || 50;
  const set = load();
  return rows.flatMap((r) => {
    const full = Object.values(r.windows ?? {}).map((w) => ({ pct: current(w)?.pct ?? 0, resets: current(w)?.resets }))
      .filter((w) => w.pct >= level && w.resets > t);
    const key = `${r.provider}|${r.account ?? r.label ?? ''}`;
    if (!full.length) return [];
    // back only when every one of the high limits has started again
    const resets = Math.max(...full.map((w) => w.resets));
    const name = r.provider === 'codex' ? 'ChatGPT' : r.provider[0].toUpperCase() + r.provider.slice(1);
    return [{ key, name: r.label ? `${name} ${r.label}` : name, resets, used: Math.round(Math.max(...full.map((w) => w.pct))), on: set[key]?.until === resets }];
  }).sort((a, b) => b.used - a.used);
}

function waiter(key, until) {
  const child = spawn(process.execPath, [fileURLToPath(new URL('../bin/limitrelay.js', import.meta.url)), 'remind', '--wait', key, String(until)], { stdio: 'ignore', detached: true, windowsHide: true });
  child.on('error', () => {});
  child.unref();
}

/** Sets the reminder, or takes it away when it was set. */
export function toggle(rows, key, { wait = waiter, t = now(), offer } = {}) {
  const set = load();
  if (set[key]) {
    delete set[key];
    writeJson(file(), set);
    return 'Reminder removed.';
  }
  const found = choices(rows, { offer, t }).find((c) => c.key === key);
  if (!found) throw new Error('nothing to wait for there: that limit still has room');
  writeJson(file(), { ...set, [key]: { name: found.name, until: found.resets } });
  wait(key, found.resets);
  return `I will tell you when ${found.name} is back.`;
}

/** Sends the notes whose time has come. The widget calls it too, so one survives a restart of the computer. */
export function due({ say = (text) => { notify(text); ring(); }, t = now() } = {}) {
  const set = load();
  const ready = Object.entries(set).filter(([, r]) => r.until <= t);
  if (!ready.length) return 0;
  for (const [key] of ready) delete set[key];
  writeJson(file(), set);
  for (const [, r] of ready) say(`${r.name} is back: its limit has started again.`);
  return ready.length;
}

export async function waitFor(key, until) {
  while (now() < Number(until)) {
    if (load()[key]?.until !== Number(until)) return; // removed in the meantime
    await new Promise((r) => setTimeout(r, Math.min(30000, (Number(until) - now()) * 1000 + 50)));
  }
  due();
}

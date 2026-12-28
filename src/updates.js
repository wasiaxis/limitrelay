// Is there a newer LimitRelay? Asked every hour and when the widget starts, in the background. Set `updates` to off to never ask.
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sendBehind } from './counts.js';
import { config, now, readJson, stateDir, writeJson } from './core.js';
import { notify } from './insights.js';

export const VERSION = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;
const file = () => path.join(stateDir(), 'update.json');
const EVERY = 3600;
const RETRY = 15 * 60; // when GitHub could not be asked
const newer = (v) => Boolean(v) && v.localeCompare(VERSION, undefined, { numeric: true }) > 0;

/** The newest release's checksum file names its version: no API, no account, nothing about you is sent. */
export async function latest() {
  try {
    const res = await fetch('https://github.com/wasiaxis/limitrelay/releases/latest/download/SHA256SUMS', { signal: AbortSignal.timeout(10000) });
    return /limitrelay-(\d+\.\d+\.\d+)\.tar\.gz/.exec(await res.text())?.[1] ?? null;
  } catch { return null; }
}

export async function check(ask = latest, { card = false } = {}) {
  const found = await ask();
  const saved = readJson(file(), {});
  const { told } = saved;
  // an open widget shows its own card: one announcement is enough
  if (newer(found) && found !== told && config().notify && !card) notify(`LimitRelay ${found} is out. Run: limitrelay update`);
  writeJson(file(), { ...saved, t: found ? now() : now() - EVERY + RETRY, latest: found ?? saved.latest ?? null, told: newer(found) ? found : told, ...(found ? { seen: now(), failed: false } : {}) });
}

/** Asked for by a person: also when `updates` is off, and a card that was put off or missed comes back. */
export async function askNow(ask = latest) {
  const found = await ask();
  const { later: putOff, ...saved } = readJson(file(), {});
  writeJson(file(), found
    ? { ...saved, t: now(), latest: found, told: newer(found) ? found : saved.told, seen: now(), asked: now(), failed: false }
    : { ...saved, ...(putOff ? { later: putOff } : {}), asked: now(), failed: true });
  return found;
}

/** The "Check for updates" row of every widget: what it says, and whether pressing it installs or asks. */
export function standing() {
  const v = available();
  const { seen, asked, failed, latest: known } = readJson(file(), {});
  if (v) return { title: `Update to ${v}`, sub: `You have ${VERSION}. Your settings are kept.`, line: `LimitRelay ${v} is ready`, ready: true, asked };
  const at = seen && new Date(seen * 1000);
  const when = at && (at.toDateString() === new Date().toDateString()
    ? at.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
    : at.toLocaleDateString([], { day: 'numeric', month: 'short' }));
  const sub = failed ? 'Could not reach GitHub. Check your connection and try again.'
    : when ? `You have ${VERSION}${newer(known) ? '' : ', the newest'}  ·  checked ${when}` : `You have ${VERSION}`;
  // the short form, for the line on the first page
  const line = failed ? 'Could not reach GitHub' : when && !newer(known) ? `\u2713 Up to date  ·  checked ${when}` : `LimitRelay ${VERSION}`;
  return { title: 'Check for updates', sub, line, ready: false, asked };
}

/** The newer version, if the last check found one. */
export function available() {
  const { latest: v, preview: until, asked } = readJson(file(), {});
  // turned off: only what a person has just asked for
  if (config().updates === 'off' && !(now() - asked < EVERY)) return null;
  // a rehearsal: the next number up, for ten minutes
  if (until > now()) return VERSION.replace(/\d+$/, (n) => Number(n) + 1);
  return newer(v) ? v : null;
}

/** Whether the card should be on screen: there is an update and it has not been put off. */
export function nudge() {
  const v = available();
  const { later } = readJson(file(), {});
  return Boolean(v) && !(later?.v === v && later.until > now());
}

/** Put the card off for a day. The update stays listed in the widget. */
export function later(hours = 24) {
  const { preview, ...saved } = readJson(file(), {});
  writeJson(file(), { ...saved, later: preview ? saved.later : { v: available(), until: now() + hours * 3600 } });
}

/** Show the card now, to see what an update looks like. Nothing is installed by looking. */
export function rehearse() {
  writeJson(file(), { ...readJson(file(), {}), preview: now() + 600, later: undefined });
}

export function checkBehind(atOnce = false) {
  sendBehind(); // feature counts, only for those who said yes
  if (config().updates === 'off' || process.env.LIMITRELAY_NO_UPDATE_CHECK) return;
  const saved = readJson(file(), {});
  if (!atOnce && saved.t && now() - saved.t < EVERY) return;
  writeJson(file(), { ...saved, t: now() }); // so that only one window asks
  const child = spawn(process.execPath, [fileURLToPath(new URL('../bin/limitrelay.js', import.meta.url)), 'update-check'], { stdio: 'ignore', detached: true, windowsHide: true });
  child.on('error', () => {});
  child.unref();
}

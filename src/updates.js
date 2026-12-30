// Is there a newer LimitRelay? Asked every hour and when the widget starts, in the background. Set `updates` to off to never ask.
import { spawn } from 'node:child_process';
import { closeSync, mkdirSync, openSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sendBehind } from './counts.js';
import { config, now, readJson, stateDir, writeJson } from './core.js';
import { notify } from './insights.js';

export const VERSION = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;
const file = () => path.join(stateDir(), 'update.json');
const EVERY = 3600;
const RETRY = 15 * 60; // when GitHub could not be asked
/** Whether version `a` came after `b`. 0.18.0 comes after 0.18.0-beta.3, as everywhere. */
export function after(a, b = VERSION) {
  if (!a || !b) return false; const [x, p = ''] = String(a).split(/-(.*)/), [y, q = ''] = String(b).split(/-(.*)/), c = x.localeCompare(y, undefined, { numeric: true });
  return c ? c > 0 : p === q || !p !== !q ? !p && Boolean(q) : p.localeCompare(q, undefined, { numeric: true }) > 0;
}
/** The version as people read it: 0.18.0 beta 3. */
export const spelled = (v) => String(v ?? '').replace(/-([a-z]+)\.?(\d*)$/, ' $1 $2').trim();
/** The version whose files are here now: another one than this program's, when LimitRelay was updated while it ran. */
export const installed = () => { try { return JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version; } catch { return ''; } };
const newer = (v) => after(v);
/** What changed after version `from`, up to `to`: [{ v, items }], the newest first. `<!-- beta 3 -->` in the changelog says from which beta the lines under it are; unmarked ones are from the first. */
export function changes(text, from, to) {
  const all = []; let v = '', beta = 1, part = null; const whole = !String(to).includes('-');
  for (const line of String(text).split('\n')) {
    const head = /^## (\d+\.\d+\.\d+)\s*$/.exec(line), mark = /^<!-- beta (\d+) -->/.exec(line);
    if (head) { v = head[1]; beta = 1; part = null; } else if (mark) { beta = Number(mark[1]); part = null; }
    else if (v && /^- /.test(line)) {
      const its = `${v}-beta.${beta}`; if (!after(its, from) && !(whole && after(v, from) && !String(from).startsWith(`${v}-`)) || after(its, to)) continue;
      const name = whole || !String(to).startsWith(`${v}-`) ? v : its; if (!part || part.v !== spelled(name)) { part = all.find((x) => x.v === spelled(name)); if (!part) all.push(part = { v: spelled(name), items: [] }); }
      part.items.push(line.slice(2).trim());
    } else if (part?.items.length && /^ {2,}\S/.test(line)) part.items[part.items.length - 1] += ` ${line.trim()}`;
  }
  return all;
}
const log_ = new Map();
/** What the version that is offered brings; without one, what this version brought. A version that is not here yet is read about at GitHub: nothing about you is sent. */
export async function news(ask = fetch) {
  const here = installed() || VERSION, out = here === VERSION ? available() : null, to = out ?? here;
  let text = ''; if (!out) text = readFileSync(new URL('../CHANGELOG.md', import.meta.url), 'utf8');
  else if (log_.has(to)) text = log_.get(to); else { try { const r = await ask(`https://raw.githubusercontent.com/wasiaxis/limitrelay/v${to}/CHANGELOG.md`, { signal: AbortSignal.timeout(8000) }); if (r.ok) { text = (await r.text()).slice(0, 400000); log_.set(to, text); } } catch { /* the page of the release has it */ } }
  const [base, beta] = VERSION.split('-beta.'), before = to !== VERSION ? VERSION : beta ? `${base}-beta.${beta - 1}` : base.replace(/\d+$/, (n) => (n > 0 ? n - 1 : 0));
  return { v: spelled(to), have: spelled(VERSION), list: changes(text, before, to), url: `https://github.com/wasiaxis/limitrelay/${String(to).includes('-') ? 'releases' : `releases/tag/v${to}`}` };
}

/** The newest release's checksum file names its version: no API, no account, nothing about you is sent. */
export async function latest() {
  try {
    const res = await fetch('https://github.com/wasiaxis/limitrelay/releases/latest/download/SHA256SUMS', { signal: AbortSignal.timeout(10000) });
    return /limitrelay-(\d+\.\d+\.\d+)\.tar\.gz/.exec(await res.text())?.[1] ?? null;
  } catch { return null; }
}

export async function check(ask = latest, { card = false, tell = (v) => notify(`LimitRelay ${v} is out. Open LimitRelay to update, or run: limitrelay update`) } = {}) {
  const found = await ask();
  const saved = readJson(file(), {});
  const { told } = saved;
  // an open widget shows its own card: one announcement is enough
  writeJson(file(), { ...saved, t: found ? now() : now() - EVERY + RETRY, latest: found ?? saved.latest ?? null, told: newer(found) ? found : told, ...(found ? { seen: now(), failed: false } : {}) });
  if (newer(found) && found !== told && config().notify && !card) await tell(found);
}

// ---- an update that was asked for with a press: from the window, the phone or a notification ----

const under = () => path.join(stateDir(), 'update-now.json'), log = () => path.join(stateDir(), 'update-now.log');
const lives = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
/** How it stands, the same for every screen: { going, done, v, said }. `done`: it is installed. `said`: why it is not. */
export function progress() {
  const p = readJson(under(), {}); if (!p.at || now() - p.at > 3600) return { going: false, done: false, v: '', said: '' };
  const going = !p.over && lives(p.pid) && now() - p.at < 1200;
  return { going, done: Boolean(p.over && p.ok && p.v && p.v !== VERSION), v: p.v ?? '', said: going || p.ok ? '' : p.said || 'The update did not finish. Try again.' };
}
/** Begins it in a program of its own, which goes on when the one that asked is replaced by the new version. */
export function begin() {
  if (progress().going) return progress();
  const v = available(); mkdirSync(stateDir(), { recursive: true }); const out = openSync(log(), 'w', 0o600);
  try {
    const child = spawn(process.execPath, [fileURLToPath(new URL('../bin/limitrelay.js', import.meta.url)), 'update', '--behind'], { stdio: ['ignore', out, out], detached: true, windowsHide: true, env: { ...process.env, NO_COLOR: '1' } });
    child.on('error', () => writeJson(under(), { at: now(), over: true, v, said: 'The update did not start.' })); child.unref();
    if (child.pid) writeJson(under(), { at: now(), pid: child.pid, v });
  } finally { closeSync(out); }
  return progress();
}
/** Written by that program when it is over. */
export function ended(result) {
  const ok = /^(Updated:|Version:)/.test(result); let said = result;
  if (/the message above says why/.test(result)) try { said = readFileSync(log(), 'utf8').split('\n').map((l) => l.replace(/\u001b\[[\d;]*m/g, '').trim()).filter((l) => l && !/message above/.test(l)).at(-1) ?? result; } catch { /* the plain words */ }
  writeJson(under(), { ...readJson(under(), {}), at: now(), over: true, ok, ...(ok ? { v: /LimitRelay ([\d.]+(?:-[\w.]*\w)?)/.exec(result)?.[1] ?? '' } : {}), said: ok ? '' : said.replace(/^Update: /, '').slice(0, 300) }); return ok;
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

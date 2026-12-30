// Work that starts by itself: every day, on some days, every few hours or once. Each time it is a chat like any other: you see it,
// it asks you what it always asks, and it moves to another account when a limit is reached. A small program waits for the next one.
import { spawn } from 'node:child_process';
import { existsSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { uptime } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { blockedUntil, pick } from './advice.js';
import * as accounts from './accounts.js';
import { now, readJson, stateDir, writeJson } from './core.js';
import { open } from './switch.js';
import { hasRoom, installed, preferred, spare, TOOLS, toolFor } from './run.js';

const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
const file = () => path.join(stateDir(), 'schedule.json'), flag = () => path.join(stateDir(), 'schedule-run.json');
const bin = fileURLToPath(new URL('../bin/limitrelay.js', import.meta.url));
export const load = () => { const l = readJson(file(), []); return Array.isArray(l) ? l : []; };
const store = (l) => writeJson(file(), l, 0o600);
const set = (id, change) => store(load().map((t) => (t.id === id ? { ...t, ...change } : t)));
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const LATE = 12 * 3600; // a computer that was asleep still does this morning's work, not that of last night

/** When it is next, in seconds. By the clock on the wall, so that summer time moves nothing. */
export function next(t, from = now()) {
  if (t.how === 'hours') return from + t.every * 3600;
  const [h, m] = t.at.split(':').map(Number);
  if (t.how === 'once') { const [y, mo, d] = t.date.split('-').map(Number), at = new Date(y, mo - 1, d, h, m).getTime() / 1000; return at > from ? at : null; }
  const day = new Date(from * 1000);
  for (let i = 0; i < 9; i++) {
    const at = new Date(day.getFullYear(), day.getMonth(), day.getDate() + i, h, m);
    if (at.getTime() / 1000 > from && (t.how === 'day' || t.days.includes(at.getDay()))) return at.getTime() / 1000;
  }
  return null;
}
export function when(t) {
  if (t.how === 'hours') return t.every === 1 ? 'Every hour' : `Every ${t.every} hours`;
  if (t.how === 'once') return `Once, ${t.date} at ${t.at}`;
  const d = [...t.days ?? []].sort((a, b) => (a || 7) - (b || 7)), key = d.join('');
  return `${t.how === 'day' || d.length === 7 ? 'Every day' : key === '12345' ? 'Monday to Friday' : key === '60' ? 'Weekends' : d.map((x) => DAYS[x]).join(', ')} at ${t.at}`;
}

/** What was asked for, made certain. */
export function checked(o) {
  const text = String(o.text ?? '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/g, '').trim();
  if (!text) throw new Error('Say what is to be done.');
  if (text.length > 8000) throw new Error('This is too long. Put it in a file and name the file here.');
  const how = o.how ?? 'day', at = String(o.at ?? '09:00').padStart(5, '0'), t = { text, how, cwd: String(o.cwd ?? ''), tool: '' };
  if (!['day', 'week', 'hours', 'once'].includes(how)) throw new Error('Choose how often.');
  if (!path.isAbsolute(t.cwd) || !existsSync(t.cwd) || !statSync(t.cwd).isDirectory()) throw new Error('Choose a folder that is there.');
  if (o.tool) { t.tool = toolFor(String(o.tool)); if (!t.tool) throw new Error(`${o.tool} is not an AI that is known here.`); }
  if (how === 'hours') { t.every = Math.round(Number(o.every)); if (!(t.every >= 1 && t.every <= 168)) throw new Error('Every how many hours? From 1 to 168.'); return t; }
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(at)) throw new Error('Give the time as 09:00.');
  t.at = at;
  if (how === 'week') { t.days = [...new Set((Array.isArray(o.days) ? o.days : []).map(Number))].filter((d) => d >= 0 && d < 7); if (!t.days.length) throw new Error('Choose at least one day.'); }
  if (how === 'once') { t.date = String(o.date ?? ''); const [y, m, d] = t.date.split('-').map(Number), is = new Date(y, m - 1, d); if (!/^\d{4}-\d\d-\d\d$/.test(t.date) || is.getMonth() !== m - 1 || is.getDate() !== d) throw new Error('Choose a day.'); if (!next(t)) throw new Error('This time is over already.'); }
  return t;
}
export function add(o) {
  const t = checked(o), l = load();
  if (l.length >= 50) throw new Error('There are 50 already. Take one away first.');
  const id = l.reduce((m, x) => Math.max(m, x.id), 0) + 1;
  store([...l, { id, ...t, on: true, next: next(t) }]); wake(); return id;
}
const find = (id) => { const t = load().find((x) => x.id === Number(id)); if (!t) throw new Error(`There is no scheduled task ${id ?? ''}.`); return t; };
export function edit(id, o) { const had = find(id), t = checked(o); store(load().map((x) => (x.id === had.id ? { id: had.id, ...t, on: true, next: next(t), ...(had.last ? { last: had.last } : {}) } : x))); wake(); }
export function turn(id, on) { const t = find(id), at = on ? next(t) : null; if (on && !at) throw new Error('This time is over. Change the day first.'); set(t.id, { on, next: at, waits: null }); wake(); }
export function remove(id) { const t = find(id); store(load().filter((x) => x.id !== t.id)); }

/** The AI and the account it starts with: yours, or the one with the most room. Null, and until when, when all are used up. */
export function choose(t, rows, have = installed(), t0 = now()) {
  const room = (tool) => { const a = accounts.TOOLS[tool] ? accounts.current(tool) : undefined; return hasRoom(rows, tool, a) ? { tool, account: a } : accounts.TOOLS[tool] && spare(rows, tool, a) ? { tool, account: spare(rows, tool, a) } : null; };
  if (t.tool && !have.includes(t.tool)) return { why: `${TOOLS[t.tool]?.name ?? t.tool} is not on this computer.` };
  const able = have.filter((x) => TOOLS[x].prompt), first = t.tool ? [t.tool] : [...new Set([pick(rows, able, preferred()), ...preferred().filter((x) => able.includes(x))])].filter(Boolean);
  for (const tool of first) { const r = room(tool); if (r) return r; }
  const back = first.flatMap((tool) => (accounts.TOOLS[tool] ? accounts.names(tool) : ['main']).map((a) => blockedUntil(rows, tool, a, t0))).filter((u) => u > t0);
  return { why: 'Every account is used up. It starts when a limit is back.', until: Math.max(t0 + 300, back.length ? Math.min(...back) + 60 : t0 + 900) };
}
/** A message that no program can take for an option or a command of its own. */
export const worded = (text) => (/^-/.test(text) || !/\s/.test(text) ? `Task: ${text}` : text);

/** Starts one now. `chats`: { start, find(pid), end(pid) } of the window's own chats. */
export async function run(id, chats, read) {
  const t = find(id), say = (last, more = {}) => set(t.id, { last: { at: now(), ...last }, waits: null, ...more });
  let before = t.last?.chat && chats.find(t.last.chat); if (before && chats.seen) before = await chats.seen(t.last.chat);
  if (before && ['works', 'asks', 'opens', 'unseen'].includes(before.state)) return say({ state: 'skipped', chat: t.last.chat, tool: before.tool, why: before.state === 'asks' ? 'The one before it still waits for your answer.' : 'The one before it is still at work.' });
  const c = choose(t, await read());
  if (!c.tool) return c.until ? set(t.id, { waits: c.until, last: { at: now(), state: 'waits', why: c.why } }) : say({ state: 'failed', why: c.why });
  // the chat of last time is closed when nobody went on in it: it stays under the earlier chats
  if (before && !(await chats.used(t.last.chat, worded(t.text)).catch(() => true))) await chats.end(t.last.chat).catch(() => {});
  try { const chat = await chats.start({ tool: c.tool, account: c.account, at: t.cwd, say: worded(t.text) }); say({ state: 'started', chat, tool: c.tool }); return chat; } catch (e) { say({ state: 'failed', tool: c.tool, why: String(e.message).slice(0, 240) }); return null; }
}

/** One look at the clock. The next time is written down before anything starts, so that nothing runs twice. */
export async function tick(chats, read, t0 = now()) {
  for (const t of load()) {
    if (!t.on) continue;
    if (t.waits && t.waits <= t0) { set(t.id, { waits: null }); await run(t.id, chats, read); continue; }
    if (!t.next || t.next > t0) continue;
    const late = t0 - t.next, at = next(t, t0);
    set(t.id, { next: at, waits: null, ...(at ? {} : { on: false }) });
    if (late > LATE && t.how !== 'hours') set(t.id, { last: { at: t0, state: 'missed', why: 'The computer was off or asleep.' } });
    else await run(t.id, chats, read);
  }
}

// ---- the program that waits ----
const made = () => statSync(fileURLToPath(import.meta.url)).mtimeMs;
const running = () => { const d = readJson(flag(), {}); return Boolean(d.pid && alive(d.pid) && d.at > now() - uptime() - 5 && d.made === made()); };
/** Starts it when there is something to wait for. Cheap: called now and then by the widget, the window and the phone's server. */
export function wake() {
  if (process.env.LIMITRELAY_NO_SCHEDULE || !load().some((t) => t.on) || running()) return;
  spawn(process.execPath, [bin, 'schedule', 'stay'], { detached: true, stdio: 'ignore', windowsHide: true }).on('error', () => {}).unref();
}
async function stay() {
  if (running()) return;
  const mine = { pid: process.pid, at: now(), made: made() }; writeJson(flag(), mine, 0o600);
  const { hands } = await import('./chat.js'), { readAll } = await import('./index.js'), chats = hands(), step = Number(process.env.LIMITRELAY_SCHEDULE_MS) || 15000;
  for (;;) {
    await new Promise((r) => setTimeout(r, step));
    if (readJson(flag(), {}).pid !== process.pid) return; // a newer one took over
    if (!load().some((t) => t.on)) return void rmSync(flag(), { force: true });
    try { if (made() !== mine.made) { rmSync(flag(), { force: true }); return wake(); } } catch { return; } // updated: the new one waits
    await tick(chats, () => readAll(undefined, 60)).catch(() => {});
  }
}

// ---- for the window, the phone and the command ----
export async function shown() {
  const { hands } = await import('./chat.js'), chats = hands();
  const used = readJson(path.join(stateDir(), 'chat-folders.json'), []), folders = [...new Set([...load().map((t) => t.cwd), ...open().map((w) => w.cwd), ...(Array.isArray(used) ? used : [])])].filter((f) => typeof f === 'string' && existsSync(f)).slice(0, 12).map((f) => ({ name: path.basename(f) || f, path: f }));
  return { folders, ais: installed().map((id) => ({ id, name: TOOLS[id].name })), tasks: load().map((t) => { const w = t.last?.chat && chats.find(t.last.chat); return { ...t, when: when(t), ai: t.tool ? TOOLS[t.tool]?.name ?? t.tool : '', folder: path.basename(t.cwd) || t.cwd, ...(t.last ? { last: { ...t.last, ai: TOOLS[t.last.tool]?.name ?? '', open: Boolean(w), now: w?.state ?? '' } } : {}) }; }).sort((a, b) => b.on - a.on || (a.next ?? 0) - (b.next ?? 0)) };
}
export async function asked(b) {
  if (b.do === 'add') add(b); else if (b.do === 'edit') edit(b.id, b); else if (b.do === 'turn') turn(b.id, b.on === true); else if (b.do === 'remove') remove(b.id);
  else if (b.do === 'run') { const { hands } = await import('./chat.js'), { readAll } = await import('./index.js'); const chat = await run(b.id, hands(), () => readAll(undefined, 60)); return { ...(await shown()), ...(chat ? { chat } : {}) }; } else throw new Error('This cannot be done here.');
  return shown();
}
const WORDS = { weekdays: [1, 2, 3, 4, 5], weekend: [6, 0], weekends: [6, 0] };
export async function command(words, cwd = process.cwd()) {
  const opt = (k) => words.find((w) => w.startsWith(`--${k}=`))?.slice(k.length + 3), [what, ...rest] = words.filter((w) => !w.startsWith('--'));
  if (what === 'stay') return stay();
  if (what === 'add') {
    const days = opt('days')?.toLowerCase(), every = opt('every');
    const list = days && (WORDS[days] ?? days.split(',').map((d) => DAYS.findIndex((x) => x.toLowerCase() === d.trim().slice(0, 3))));
    if (list?.includes(-1)) throw new Error('Days: mon,tue,wed,thu,fri,sat,sun, or weekdays, or weekend.');
    const id = add({ text: rest.join(' '), cwd, tool: opt('tool'), at: opt('at'), ...(every ? { how: 'hours', every: parseInt(every, 10) } : opt('on') ? { how: 'once', date: opt('on') } : list ? { how: 'week', days: list } : { how: 'day' }) });
    return console.log(`Scheduled as ${id}: ${when(find(id))}. It opens as a chat of its own: limitrelay chat`);
  }
  if (what === 'remove') { remove(rest[0]); return console.log(`Removed ${rest[0]}.`); }
  if (what === 'on' || what === 'off') { turn(rest[0], what === 'on'); return console.log(`Task ${rest[0]} is ${what}.`); }
  if (what === 'run') { const d = await asked({ do: 'run', id: rest[0] }), t = d.tasks.find((x) => x.id === Number(rest[0])); return console.log(d.chat ? `Started in ${t.last.ai}. See it: limitrelay chat` : t.last?.why ?? 'It did not start.'); }
  if (what) throw new Error('use: limitrelay schedule [add "task" --at=09:00 | run | on | off | remove <n>]');
  const { tasks } = await shown();
  console.log(tasks.length ? tasks.map((t) => `${String(t.id).padStart(3)}  ${t.on ? 'on ' : 'off'}  ${t.when.padEnd(26)}${(t.ai || 'most room').padEnd(13)}${t.text.replace(/\s+/g, ' ').slice(0, 56)}${t.last ? `\n          last: ${t.last.state}${t.last.why ? `. ${t.last.why}` : ''}` : ''}`).join('\n') : 'Nothing is scheduled. Add one: limitrelay schedule add "check for broken links" --at=09:00');
}

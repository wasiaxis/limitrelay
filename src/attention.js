// Tells you when an AI needs you, and takes you to that very chat. Each chat window watches its own screen, so this works
// for every AI and with remote control off.
import { execFile, spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config, now, stateDir, which } from './core.js';
import { ACCENTS, look as style } from './look.js';
import * as swap from './switch.js';
import { called } from './twins.js';
import { menu } from './screens.js';

const file = (name) => fileURLToPath(new URL(`./${name}`, import.meta.url));
const flag = () => path.join(stateDir(), 'alerts.on'); // the terminal panels keep the screen while this is fresh
const powershell = () => which('powershell') ?? 'powershell';

/** When to say something: a question that stays, or the end of real work. `s` is what is remembered of one chat. */
export function step(s, state, t, { asks = 2, done = 4, work = 20 } = {}) {
  if (!['works', 'asks', 'waits'].includes(state)) return null;
  if (state !== s.state) Object.assign(s, { state, since: t });
  const held = t - s.since;
  if (state === 'works') {
    s.from ??= t; s.last = t;
    if (held >= 1) s.told = false;
    return null;
  }
  if (state === 'asks') {
    if (s.told || held < asks) return null;
    Object.assign(s, { told: true, from: null });
    return 'asks';
  }
  if (s.from == null || held < done) return null;
  const long = s.last - s.from >= work;
  s.from = null;
  return long ? 'done' : null;
}

/** The question on a screen, in one line: what stands above the first answer. */
export function question(lines) {
  const plain = menu(lines)?.title; if (plain) return plain.length > 140 ? `${plain.slice(0, 139)}…` : plain;
  const clean = lines.map((l) => l.replace(/[│┃║╭╮╰╯─━═▌▐█]/g, ' ').replace(/\s+/g, ' ').trim());
  const at = clean.findLastIndex?.((l) => /^([❯›>●]\s*)?1[.)]\s/.test(l)) ?? -1;
  const above = (at < 0 ? clean.slice(-8) : clean.slice(Math.max(0, at - 8), at)).filter((l) => /\p{L}{2}/u.test(l));
  const said = above.findLast?.((l) => /[?؟]\s*(\(y\/n\)|\[y\/n\])?$/i.test(l)) ?? above.at(-1) ?? '';
  return said.length > 140 ? `${said.slice(0, 139)}…` : said;
}

/** Where this window is, so that it can be brought to the front later. */
export function whereabouts() {
  const e = process.env;
  if (e.LIMITRELAY_HOSTED) return { hosted: true };
  const tty = process.platform === 'win32' ? '' : (spawnSync('ps', ['-o', 'tty=', '-p', String(process.pid)], { encoding: 'utf8' }).stdout ?? '').trim();
  return { tty: /^[\w/]+$/.test(tty) ? tty : '', app: e.__CFBundleIdentifier ?? '', program: e.TERM_PROGRAM ?? '', tmux: e.TMUX ? e.TMUX_PANE ?? '' : '', socket: e.TMUX?.split(',')[0] ?? '', wezterm: e.WEZTERM_PANE ?? '', x: e.WINDOWID ?? '' };
}

const run = (exe, args, timeout = 8000) => new Promise((resolve) => { execFile(exe, args, { timeout, encoding: 'utf8', windowsHide: true }, (error, out) => resolve(error ? null : out.trim())); });
const script = (lines, ...args) => run('/usr/bin/osascript', [...['on run argv', ...lines, 'end run'].flatMap((l) => ['-e', l]), ...args]);
// a closed window can stay in the list without tabs, so each step may fail alone
const TERMINAL = ['tell application "Terminal"', 'repeat with w in windows', 'try', 'repeat with t in tabs of w', 'if tty of t is (item 1 of argv) then',
  'set selected of t to true', 'if miniaturized of w then set miniaturized of w to false', 'set index of w to 1', 'activate', 'return "ok"', 'end if', 'end repeat', 'end try', 'end repeat', 'end tell'];
const ITERM = ['tell application "iTerm2"', 'repeat with w in windows', 'try', 'repeat with t in tabs of w', 'repeat with s in sessions of t', 'if tty of s is (item 1 of argv) then',
  'select w', 'select t', 'select s', 'activate', 'return "ok"', 'end if', 'end repeat', 'end repeat', 'end try', 'end repeat', 'end tell'];

/** Brings one chat to the front: its tab where the terminal lets us, else its window. */
export async function show(w) {
  const { tty = '', app = '', program = '', tmux = '', socket = '', wezterm = '', x = '' } = w.where ?? {};
  const ours = await import('./chat.js');
  if (w.request && await ours.front(w.request)) return true; // the LimitRelay window is open: there, also for a chat of a terminal
  if (w.where?.hosted) { await ours.open(w.request); return true; }
  if (process.platform === 'win32') return (await run(powershell(), ['-NoProfile', '-STA', '-ExecutionPolicy', 'Bypass', '-File', file('notice.ps1'), '-Go', String(w.pid)], 15000)) === 'ok';
  if (tmux && which('tmux')) for (const what of ['select-window', 'select-pane']) await run(which('tmux'), [...(socket ? ['-S', socket] : []), what, '-t', tmux]);
  if (wezterm && which('wezterm')) await run(which('wezterm'), ['cli', 'activate-pane', '--pane-id', wezterm]);
  if (process.platform === 'darwin') {
    const known = { 'com.apple.Terminal': TERMINAL, 'com.googlecode.iterm2': ITERM }[app];
    if (known && tty && !tmux && await script(known, `/dev/${tty}`) === 'ok') return true;
    // an editor has a window for each folder
    return Boolean(app) && await run('/usr/bin/open', ['-b', app, ...(program === 'vscode' && existsSync(w.cwd) ? [w.cwd] : [])]) !== null;
  }
  if (x && which('xdotool')) return await run(which('xdotool'), ['windowactivate', x]) !== null;
  if (x && which('wmctrl')) return await run(which('wmctrl'), ['-ia', x]) !== null;
  return Boolean(tmux || wezterm);
}

/** Is this chat being looked at now? 'yes', 'app' when only its program is in front, or 'no'. */
async function watched(where, request) {
  try { if (Date.now() - statSync(`${request}.seen`).mtimeMs < 4000) return 'yes'; } catch { /* not in our window */ }
  if (where?.hosted) return 'no';
  if (process.platform === 'win32') return await run(powershell(), ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', file('notice.ps1'), '-Front', String(process.pid)]) || 'no';
  if (process.platform !== 'darwin' || !where.app) return 'no';
  const front = await run('/usr/bin/osascript', ['-l', 'JavaScript', '-e', "ObjC.import('AppKit'); ObjC.import('CoreGraphics'); `${$.NSWorkspace.sharedWorkspace.frontmostApplication.bundleIdentifier.js} ${Math.round($.CGEventSourceSecondsSinceLastEventType(0, 4294967295))}`"]);
  const [app, idle] = (front ?? '').split(' ');
  if (app !== where.app || Number(idle) > 60) return 'no'; // in front, but nobody has touched anything for a minute
  const tab = { 'com.apple.Terminal': ['tell application "Terminal" to return tty of selected tab of front window'], 'com.googlecode.iterm2': ['tell application "iTerm2" to return tty of current session of current window'] }[app];
  if (!tab || where.tmux) return 'app';
  const tty = await script(tab);
  return tty === null ? 'app' : tty === `/dev/${where.tty}` ? 'yes' : 'no';
}

/** A place on the screen for one notice, below those that are there. */
function place() {
  const at = (i) => path.join(stateDir(), `notice-${i}`);
  for (let i = 0; i < 5; i++) {
    let pid = 0;
    try { pid = Number(readFileSync(at(i), 'utf8')); process.kill(pid, 0); continue; } catch (e) { if (e.code === 'EPERM') continue; }
    try { writeFileSync(at(i), String(process.pid)); } catch { /* it may lie on another */ }
    return { i, free: () => rmSync(at(i), { force: true }) };
  }
  return { i: 4, free: () => {} };
}

/** Our own card, as the systems' plain notes cannot be clicked from here. `chosen` runs on a click. Returns how to take it away. */
export function card({ title, folder = '', text = '', stays, pid = process.pid, pill = false }, chosen, png) {
  const { theme, accent } = style();
  const slot = png || pill ? { i: 0, free() {} } : place();
  const spec = JSON.stringify({ title, folder, text, slot: slot.i, pid, seconds: pill ? 7200 : stays ? 30 : 12, asks: Boolean(stays), pill, sound: config().sound && !pill, theme, accent: ACCENTS[accent] });
  const [exe, args] = process.platform === 'darwin' ? ['/usr/bin/osascript', ['-l', 'JavaScript', file('notice.js'), spec, ...(png ? [png] : [])]]
    : process.platform === 'win32' ? [powershell(), ['-NoProfile', '-STA', '-ExecutionPolicy', 'Bypass', '-File', file('notice.ps1'), ...(png ? ['-Png', png] : [])]]
      : [which('notify-send') ?? 'notify-send', ['-i', file('icon.png'), '-a', 'LimitRelay', '-A', 'default=Open', '-t', stays ? '30000' : '12000', `${title} · ${folder}`, text]];
  const own = process.env.LIMITRELAY_NOTICE_TOOL; // the tests have their own, which nobody needs to click
  const child = spawn(own ?? exe, own ? [spec] : args, { stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true, env: { ...process.env, LIMITRELAY_NOTICE: spec } });
  let out = '';
  child.stdout.on('data', (d) => { out += d; });
  const over = new Promise((resolve) => {
    child.on('error', () => { slot.free(); resolve(''); });
    child.on('close', (code) => {
      slot.free(); resolve(out.trim());
      // an older notify-send has no buttons: said all the same, without the click
      if (code && !own && process.platform === 'linux' && !out) spawn(exe, ['-i', file('icon.png'), `${title} · ${folder}`, `${text}\nlmr jump`], { stdio: 'ignore' }).on('error', () => {});
      if (/^(open|default)$/.test(out.trim())) chosen?.();
    });
  });
  return { close: () => child.kill(), over };
}

/** Watches one window for as long as it is open. `about` gives its record, which changes with the account or the AI. */
export function watch(about, names) {
  if (process.env.LIMITRELAY_NO_NOTIFY || process.env.SSH_CONNECTION) return () => {};
  const every = Number(process.env.LIMITRELAY_ALERT_MS) || 1500;
  let s = {}, busy = false, open = null, touched = 0, mod = null;
  const timer = setInterval(async () => {
    const mode = config().alerts;
    if (busy || mode === 'off') { if (mode === 'off') { open?.close(); open = null; } return; }
    busy = true;
    try {
      if (now() - touched > 8) { touched = now(); const t = new Date(); try { utimesSync(flag(), t, t); } catch { mkdirSync(stateDir(), { recursive: true }); writeFileSync(flag(), '', { mode: 0o600 }); } }
      mod ??= await import('./screens.js');
      const w = about(), seen = mod.look(w.request), state = mod.doing(seen, w.request, w.tool);
      const what = step(s, state, now(), every < 1000 ? { asks: 0, done: 0, work: 0 } : { done: mod.TELLS.has(w.tool) ? 4 : 12 });
      if (open && (state === 'works' || (open.asks && state === 'waits'))) { open.close(); open = null; } // it was answered
      if (!what || (what === 'done' && mode === 'asks')) return;
      const eyes = await watched(w.where, w.request);
      if (eyes === 'yes' || (eyes === 'app' && what === 'done')) return;
      open?.close();
      const name = names(w.tool);
      const mine = card({ title: what === 'asks' ? `${name} asks you` : `${name} is done`, folder: called(w) || path.basename(w.cwd), text: (what === 'asks' && question(mod.words(seen))) || (what === 'asks' ? 'It needs an answer to go on.' : 'Your turn.'), stays: what === 'asks' }, () => { if (process.platform !== 'win32') show(about()); });
      mine.asks = what === 'asks'; open = mine;
      mine.over.then(() => { if (open === mine) open = null; });
    } catch { /* tried again */ } finally { busy = false; }
  }, every);
  timer.unref();
  return () => { clearInterval(timer); open?.close(); };
}

/** `limitrelay jump [number]`: to the chat that needs you, or one from the list. */
export async function jump(given, names) {
  const { doing, look } = await import('./screens.js');
  const list = swap.open().sort((a, b) => a.pid - b.pid).map((w) => ({ w, state: doing(look(w.request), w.request, w.tool) }));
  if (!list.length) return 'No chat is open. Start one: claude, codex, opencode…';
  const SAYS = { asks: 'asks you', works: 'working', waits: 'your turn', opens: 'opening', unseen: '' };
  const table = list.map(({ w, state }, i) => `  ${i + 1}  ${names(w.tool)} · ${called(w) || path.basename(w.cwd)}${SAYS[state] ? ` · ${SAYS[state]}` : ''}`).join('\n');
  if (given === 'list') return table;
  const one = given ? list[Number(given) - 1] : list.find((x) => x.state === 'asks') ?? (list.length === 1 ? list[0] : null);
  if (!one) return `${given ? 'There is no such number.' : 'No chat asks you anything now.'}\n${table}\n\nGo to one: limitrelay jump <number>`;
  return await show(one.w) ? `${names(one.w.tool)} in ${path.basename(one.w.cwd)}` : 'This terminal program does not let others bring it to the front.';
}

/** `limitrelay alerts test`: a card as it will look. A click comes back to this window. */
export async function trial(name) {
  const w = { pid: process.pid, cwd: process.cwd(), where: whereabouts() };
  const said = await card({ title: `${name} asks you`, folder: path.basename(process.cwd()), text: 'This is a test. Click it: it brings you back to this window.', stays: false }, null).over;
  if (/^(open|default)$/.test(said) && process.platform !== 'win32') await show(w);
  return /^(open|default)$/.test(said) ? 'It works: the click brought you here.' : 'Shown. It was not clicked.';
}

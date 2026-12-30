// The chat of a terminal in a window of its own: the same conversation with real tables, right-to-left languages and your
// own colours and letter size, on every system. A small server for this computer alone reads what the AI itself keeps of
// the chat, and types what you write into the terminal. It leaves when the window is closed.
import { execFile, spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as app from './app.js';
import * as updates from './updates.js';
import { card, question } from './attention.js';
import { config, now, openUrl, readJson, stateDir, writeJson } from './core.js';
import { has, why } from './features.js';
import { readable, transcript } from './handoff.js';
import { readNow, refreshAll } from './index.js';
import * as reader from './listen.js';
import { look as colours, rgbOf } from './look.js';
import { hidden, hide, rename } from './names.js';
import * as places from './places.js';
import * as previews from './previews.js';
import { recent } from './recent.js';
import * as twins from './twins.js';
import { hasRoom, installed, python, saidWhy, TOOLS } from './run.js';
import { doing, look, menu, snag, words } from './screens.js';
import { browsers } from './sound.js';
import { drives, keep } from './drives.js';
import { look as lookAt } from './looks.js';
import * as settings from './settings.js';
import * as swap from './switch.js';
import { VERSION } from './ui.js';
import * as connect from './connect.js';
import { hubStyle } from './hub.js';
import * as ais from './ais.js';
import * as schedule from './schedule.js';
import * as models from './choice.js';
import * as changes from './changes.js';
import * as skills from './skills.js';
import * as voice from './voice.js';
import { view } from './widget.js';

const cli = fileURLToPath(new URL('../bin/limitrelay.js', import.meta.url));
const beside = (f) => fileURLToPath(new URL(f, import.meta.url));
const file = () => path.join(stateDir(), 'chat-window.json');
const lookFile = () => path.join(stateDir(), 'chat-look.json');
const hash = (t) => createHash('sha256').update(String(t)).digest('hex');
const build = () => `${VERSION} ${['./chat.html', './chat.js', './paste.js', './handoff.js', './screens.js', './screen.js', './host.py', './recent.js', './listen.js', './voice.js', './places.js', './switch.js', './names.js', './twins.js', './attention.js', './share.js', './previews.js', './settings.js', './ais.js', './schedule.js', './choice.js', './changes.js', './logos.js', './hub.js', './looks.js', './hub.js', './connect.js', './skills.js', './apps.json'].map((f) => statSync(beside(f)).mtimeMs).join(' ')}`;
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const PORT = 47616; // the same each time, so that the browser remembers that the microphone is allowed
const IDLE = Number(process.env.LIMITRELAY_WINDOW_IDLE) || 600; // seconds

/** How the window looks: what may be chosen, the first one being how it starts. */
export const LOOK = { theme: ['system', 'light', 'dark', 'paper', 'night'], size: [16, 13, 14, 15, 17, 18, 20, 22, 24], width: ['normal', 'wide', 'full'], letters: ['system', 'serif', 'mono'], urdu: ['nastaliq', 'naskh'], steps: ['shown', 'hidden'], send: ['enter', 'ctrl'], tone: ['widget', 'leaf', 'sea', 'clay', 'iris', 'rose', 'sun', 'slate', 'own'] };
/** What a key of one's own may do in the window. */
export const ACTS = ['speak', 'hear', 'files', 'fresh', 'side', 'face', 'move', 'above', 'below', 'larger', 'smaller', 'normal', 'settings', 'keys'];
const COMBO = /^((Meta|Ctrl|Alt|Shift)\+){0,4}(F\d{1,2}|Key[A-Z]|Digit\d|Arrow(Up|Down|Left|Right)|Comma|Slash|Equal|Minus|Period|Semicolon|Quote|Bracket(Left|Right)|Backslash|Backquote|Space|Enter|Home|End|Page(Up|Down))$/;
export function chosen(patch) {
  const had = { ...readJson(lookFile(), {}), ...patch };
  const is = Object.fromEntries(Object.entries(LOOK).map(([k, list]) => [k, list.includes(had[k]) ? had[k] : list[0]]));
  is.own = /^#[0-9a-f]{6}$/i.test(had.own) ? had.own : '#2f7df6';
  is.keys = Object.fromEntries(Object.entries(had.keys && typeof had.keys === 'object' ? had.keys : {}).filter(([k, v]) => ACTS.includes(k) && typeof v === 'string' && COMBO.test(v)));
  if (patch) writeJson(lookFile(), is);
  return { ...is, accent: rgbOf(colours().accent).join(', ') };
}

// ---- the chats ----

const chatOf = (w) => { try { return readFileSync(`${w.request}.chat`, 'utf8').trim(); } catch { return undefined; } };
const windows = () => swap.open().filter((w) => w.tool).sort((a, b) => a.pid - b.pid);
const shown = (w) => ({ id: w.pid, tool: w.tool, name: TOOLS[w.tool]?.name ?? w.tool, account: swap.names(w.tool).length > 1 ? swap.label(w.tool, w.account) : '', hosted: Boolean(w.hosted), pick: pickOf(w), title: twins.called(w), ...(twins.doubles(windows()).has(w.pid) ? { twice: true } : {}), of: [chatOf(w), w.from].filter(Boolean), folder: path.basename(w.cwd || '') || w.cwd, state: doing(look(w.request), w.request, w.tool) });

/** The last `want` messages, with the steps between them counted. */
export function lastly(log, want) {
  let at = log.length;
  for (let n = 0; at > 0 && n < want; at--) if (['user', 'assistant'].includes(log[at - 1][0])) n++;
  const turns = [];
  for (const [who, text, extra] of log.slice(at)) {
    const end = turns.at(-1);
    if (who === 'tool' && end?.[0] === 'tool') { end[1] = text.slice(0, 300); end[2]++; } else turns.push(who === 'tool' ? [who, text.slice(0, 300), 1] : who === 'summary' ? [who, ''] : who === 'user' ? previews.turn(text, extra) : [who, text.slice(0, 200000)]);
  }
  return { turns, more: log.slice(0, at).some(([who]) => ['user', 'assistant'].includes(who)) };
}
/** The limits of the account a chat uses. */
function own(w) {
  const rows = readNow(60).filter((r) => r.provider === w.tool && (!r.account || !w.account || r.account === w.account)).map((r) => ({ ...r, active: true }));
  const { items: [i], look: { figures } } = view(rows);
  return i ? i.windows.map((x) => ({ tag: x.tag, left: x.left, level: x.level, resets: x.resets, figures })) : [];
}
/** Another account of this AI with clearly more room, once this one is nearly used up. */
function better(w) {
  const kind = swap.how(w.tool);
  if (!kind || kind === 'signin') return null;
  const rows = readNow(60), mine = swap.used(rows, w.tool, w.account), [best] = swap.others(rows, w.tool, w.account);
  return mine >= 85 && best?.used != null && best.used <= mine - 20 ? { name: best.name, label: best.label, used: best.used, mine } : null;
}
/** A chat from before it could be closed and opened again when asked: it is told to end, and goes on in this window. */
const movable = (w) => !w.ends && process.platform !== 'win32' && Boolean(TOOLS[w.tool]?.resume && chatOf(w));
async function endOld(w) {
  process.kill(w.pid, 'SIGTERM');
  for (let i = 0; i < 100 && alive(w.pid); i++) await wait(100);
  if (alive(w.pid)) throw new Error('It is taking long to close. Look at its terminal.');
}
async function move(w, { cols, rows }) {
  // nothing is closed before it is certain that the conversation can be opened again
  const id = chatOf(w), t = await transcript(w.tool, w.cwd, 0, w.account, id);
  if (t?.id !== id || !python()) throw new Error('This chat cannot be opened again from here. Close it in its terminal and open it again there.');
  await endOld(w);
  try { return await start({ tool: w.tool, cols, rows, pick: w.pick?.access === 'full' ? { ...w.pick, access: '' } : w.pick }, { cwd: w.cwd, chat: id, account: w.account }); } catch (e) { before = { ...before, at: 0 }; throw new Error(`${e.message} The conversation is kept: open it under New chat.`); }
}
/** The files a chat wrote, by its own record, and what was changed in its folder: src/changes.js */
const wrote = async (w) => { const id = chatOf(w); return id ? ((await transcript(w.tool, w.cwd, 0, w.account, id))?.log ?? []).flatMap(([, , more]) => more?.files ?? []) : []; };
export const diffs = (w, q) => changes.seen(w.cwd, q, () => wrote(w));
export const change = (w, b) => changes.acted(w.cwd, b);
/** What was chosen for a chat, with the model's name as people know it. */
export const pickOf = (w) => ({ ...w.pick, can: models.can(w.tool), called: w.pick?.model ? models.named(w.tool, w.pick.model) : '' });
export const picking = (w) => ({ ...pickOf(w), working: models.working(w.tool, w.cwd, chatOf(w)) });
/** Until the chat is open again with what was chosen, so that the next message meets the right one. */
async function again(w, tool) {
  const now_ = () => windows().find((x) => x.pid === w.pid); let r; for (let i = 0; i < 125; i++) { await wait(200); r = now_(); if (!r) return; if (r.at !== w.at && r.tool === tool && !r.moving) break; }
  await wait(1200); for (let i = 0; i < 60; i++) { r = now_(); if (!r || !['opens', 'unseen', 'works'].includes(doing(look(r.request), r.request, r.tool))) return; await wait(250); }
}
/** Another model, more thought or other access for an open chat, also with another AI. It opens again with it, in the same place. */
export async function choose(w, { tool, pick, cols, rows }) {
  const p = models.checked(tool, pick);
  if (tool !== w.tool) { if (!ways(w).tools.some((t) => t.id === tool)) throw new Error('This AI is not on this computer.'); writeJson(w.request, { action: 'relay', target: tool, pick: p, why: 'you asked' }); await again(w, tool); return w.pid; }
  if (p.model && p.model !== w.pick?.model && models.stays(tool) && chatOf(w)) throw new Error(models.STAYS);
  if (w.pick) { writeJson(w.request, { action: 'pick', pick: p }); await again(w, tool); return w.pid; }
  // begun with an older version, which does not know this: it is closed and opened again with the new one
  if (!w.hosted) throw new Error('This chat began with an older version. Close it in its terminal and open it again there.');
  const id = chatOf(w), t = await transcript(w.tool, w.cwd, 0, w.account, id); if (!id || t?.id !== id) throw new Error('Nothing was said in this chat yet. Close it and begin a new one.');
  if (w.ends) { writeJson(w.request, { action: 'close', why: 'you asked' }); for (let i = 0; i < 150 && alive(w.pid); i++) await wait(100); if (alive(w.pid)) throw new Error('It is taking long to close. Try again.'); } else await endOld(w);
  return start({ tool, cols, rows, pick: p }, { cwd: w.cwd, chat: id, account: w.account });
}
/** A name for an open chat. An AI that does not say which conversation is open is asked for its latest, so that the name stays with it. */
export async function name(w, said) {
  let id = chatOf(w); if (!id) { const t = await transcript(w.tool, w.cwd, w.at ?? 0, w.account); if (t && (w.goesOn || t.mtime >= (w.at ?? 0))) id = t.id; }
  return rename(w, said, /^[\w-]{6,80}$/.test(id ?? '') ? id : '');
}
/** The ways to go on for one chat: its other accounts, and the other AIs. */
function ways(w) {
  const rows = readNow(60), kind = swap.how(w.tool);
  return {
    kind, now: { label: swap.names(w.tool).length ? swap.label(w.tool, w.account) : '', limits: own(w) }, can: { close: Boolean(w.ends) || movable(w), reopen: Boolean(w.ends) || movable(w), moves: !w.ends },
    accounts: kind && kind !== 'signin' ? swap.others(rows, w.tool, w.account).map((a) => ({ ...a, limits: own({ tool: w.tool, account: a.name }) })) : [],
    tools: installed().filter((t) => t !== w.tool).map((id) => ({ id, name: TOOLS[id].name, full: !hasRoom(rows, id) })),
  };
}
const clips = new Map(); // voice messages that are being written down
function writeOut(data) {
  for (const [k, j] of clips) if (Date.now() - j.at > 1800000) clips.delete(k);
  const id = randomBytes(9).toString('hex'), job = { at: Date.now(), done: false }, at = path.join(tmpdir(), `lr-clip-${id}`);
  writeFileSync(at, data, { mode: 0o600 });
  clips.set(id, job);
  voice.message(at).then((text) => { job.text = text; }, (e) => { job.error = e.message; }).finally(() => { job.done = true; rmSync(at, { force: true }); });
  return { id };
}

// ---- a chat in this window alone, with no terminal behind it ----

const moving = new Set();
const hosts = () => path.join(stateDir(), 'hosted');
const foldersFile = () => path.join(stateDir(), 'chat-folders.json');
let before = { at: 0, list: [], busy: null };
/** The chats of before, read again at most once a minute. */
function earlier() {
  if (Date.now() - before.at > 60000) twins.tidy(windows());
  if (!before.busy && Date.now() - before.at > 60000) before.busy = recent(installed()).then((list) => { before = { at: Date.now(), list, busy: null }; }, () => { before = { ...before, at: Date.now(), busy: null }; });
  return before.busy;
}
/** What a new chat can be: the AIs here, the folders used lately, and the chats of before that are not open. */
async function fresh() {
  await earlier();
  const rows = readNow(60), had = readJson(foldersFile(), []);
  const folders = [...new Set([...windows().map((w) => w.cwd), ...(Array.isArray(had) ? had : []), ...before.list.map((c) => c.cwd)])].filter((f) => f && existsSync(f)).slice(0, 6);
  return {
    can: process.platform === 'win32' || Boolean(python()), tools: installed().map((id) => ({ id, name: TOOLS[id].name, full: !hasRoom(rows, id) })), folders: folders.map((f) => ({ name: path.basename(f) || f, path: f })),
    recent: twins.once(before.list.filter((c) => TOOLS[c.tool].resume && !hidden(c.id, c.at)), windows()).slice(0, 12).map((c) => ({ tool: c.tool, id: c.id, title: twins.given(c.id, c.cwd, c.tool) || c.title, named: Boolean(twins.given(c.id, c.cwd, c.tool)), folder: path.basename(c.cwd), at: c.at })),
  };
}
/** While this mark is fresh, the terminals write down what they show. */
const saysOn = () => { try { writeFileSync(path.join(stateDir(), 'alerts.on'), ''); } catch { /* the next time */ } };
const quoted = (a) => `"${String(a).replace(/(\\*)"/g, '$1$1\\"').replace(/(\\+)$/, '$1$1')}"`; // for a Windows command line
/** Starts an AI without a terminal, and waits until its screen is there. The id of the new chat. */
async function start({ tool, chat, at, cols, rows, say: first = '', account = '', pick = null }, back = null) {
  if (!installed().includes(tool)) throw new Error('Choose an AI.');
  let cwd, more = [];
  if (back) { cwd = back.cwd; more = TOOLS[tool].resume(back.chat); } else if (chat) {
    await earlier();
    const c = before.list.find((x) => x.id === chat && x.tool === tool), there = c && (windows().find((w) => chatOf(w) === c.id) ?? (tool === 'claude' ? twins.openTwin(c.id, c.cwd, windows()) : null));
    if (!c || !TOOLS[tool].resume) throw new Error('This chat is not there any more.');
    if (there) return there.pid;
    cwd = c.cwd; more = TOOLS[tool].resume(tool === 'claude' ? twins.newest(c.id, c.cwd) : c.id);
  } else { cwd = places.folder(at); if (first) more = TOOLS[tool].prompt(first); }
  const size = [Math.min(400, Math.max(40, Math.round(cols) || 110)), Math.min(200, Math.max(12, Math.round(rows) || 36))].map(String);
  const id = randomBytes(8).toString('hex'), log = path.join(hosts(), `${id}.log`), all = [cli, 'run', TOOLS[tool].exe, ...more];
  mkdirSync(hosts(), { recursive: true, mode: 0o700 });
  for (const f of readdirSync(hosts())) try { if (Date.now() - statSync(path.join(hosts(), f)).mtimeMs > 86400000) rmSync(path.join(hosts(), f)); } catch { /* gone already */ }
  const env = { ...process.env, LIMITRELAY_HOSTED: id, TERM: 'xterm-256color', COLORTERM: 'truecolor' };
  if (back?.account || account) env.LIMITRELAY_HOSTED_ACCOUNT = back?.account || account; else delete env.LIMITRELAY_HOSTED_ACCOUNT;
  if (pick) env.LIMITRELAY_HOSTED_PICK = JSON.stringify(pick); else delete env.LIMITRELAY_HOSTED_PICK;
  // what this server was started from is not where the chat is
  for (const k of ['LIMITRELAY_NO_UPDATE_CHECK', 'NO_COLOR', 'TERM_PROGRAM', 'TERM_PROGRAM_VERSION', 'TERM_SESSION_ID', '__CFBundleIdentifier', 'ITERM_SESSION_ID', 'TMUX', 'TMUX_PANE', 'STY', 'WEZTERM_PANE', 'WINDOWID', 'WT_SESSION', 'KITTY_WINDOW_ID', 'VSCODE_INJECTION', 'LIMITRELAY_SUPERVISOR', 'LIMITRELAY_LINE', 'LIMITRELAY_TOOL', 'LIMITRELAY_ACCOUNT', 'LIMITRELAY_BAR', 'LIMITRELAY_OWN', 'CLAUDECODE', 'CLAUDE_CONFIG_DIR', 'CODEX_HOME']) delete env[k];
  for (const k of Object.keys(env)) if (/^CLAUDE_CODE_/.test(k)) delete env[k];
  if (process.platform === 'win32') {
    const ps = (t) => `'${String(t).replace(/'/g, "''")}'`;
    // a console of its own that is not shown; it stays when this server leaves
    const line = `Start-Process -FilePath ${ps(process.execPath)} -ArgumentList ${ps(all.map(quoted).join(' '))} -WorkingDirectory ${ps(cwd)} -WindowStyle Hidden`;
    await new Promise((resolve, reject) => { execFile('powershell', ['-NoProfile', '-NonInteractive', '-Command', line], { env, windowsHide: true, timeout: 20000 }, (e) => (e ? reject(new Error('Windows did not start it.')) : resolve())); });
  } else {
    const py = python();
    if (!py) throw new Error('This needs python3. Open the chat in a terminal instead: it appears here too.');
    spawn(py, ['-I', beside('./host.py'), ...size, log, process.execPath, ...all], { cwd, env, detached: true, stdio: 'ignore' }).on('error', () => {}).unref();
  }
  const list = readJson(foldersFile(), []);
  writeJson(foldersFile(), [cwd, ...(Array.isArray(list) ? list : []).filter((f) => f !== cwd)].slice(0, 12), 0o600);
  for (let i = 0; i < 300; i++) {
    if (i % 20 === 0) saysOn(); // also when no window of ours is open, as for a scheduled task
    const w = windows().find((x) => x.hosted === id);
    if (w && !existsSync(`${w.request}.size`)) try { writeFileSync(`${w.request}.size`, size.join(' '), { mode: 0o600 }); } catch { /* it ended */ }
    if (w && look(w.request)?.screen.text().trim()) { await wait(450); if (alive(w.pid) && windows().some((x) => x.hosted === id)) return w.pid; } // some end at once, with a word about why
    if (existsSync(log)) {
      const said = readFileSync(log, 'utf8').replace(/\x1b\][^\x07\x1b]*(\x07|\x1b\\)|\x1b\[[0-?]*[ -/]*[@-~]|\x1b./g, '').split(/[\r\n]+/).map((l) => l.trim()).filter(Boolean).slice(-3).join(' ').slice(0, 300);
      throw new Error(`${TOOLS[tool].name} did not start. ${said}`);
    }
    await wait(100);
  }
  throw new Error(`${TOOLS[tool].name} did not start in time.`);
}
/** Opens a chat in the LimitRelay window, asked for from elsewhere (the phone), and brings that window up on this computer. */
export async function openHere(what) {
  const pid = await start(what); if (process.env.LIMITRELAY_NO_OPEN || process.env.LIMITRELAY_NO_SHOW) return pid;
  if (await app.show(pid).catch(() => false)) return pid;
  const d = readJson(file(), {}); if (!(d.pid && alive(d.pid))) await open(windows().find((w) => w.pid === pid)?.request).catch(() => {}); // one that is open shows it by itself
  return pid;
}
let backs = null; const fails_ = new Map();
/** The chats that you did not close and that are gone all the same (the computer stopped, or something ended them) are opened again, one after the other. */
export const comeBack = (notice = () => {}) => (backs ??= (async () => {
  if (!config().keep) return;
  for (const k of swap.cutOff().sort((a, b) => b.seen - a.seen)) {
    const drop = () => rmSync(k.file, { force: true }); if (Date.now() - k.seen > 7 * 86400000 || !TOOLS[k.tool]?.resume) { drop(); continue; }
    if (!existsSync(k.cwd)) continue; // its drive is not there yet
    const chat = k.chat || (await transcript(k.tool, k.cwd, k.at, k.account).catch(() => null))?.id; if (!chat || hidden(chat, now())) { drop(); continue; }
    const last = k.tool === 'claude' ? twins.newest(chat, k.cwd) : chat; if (windows().some((x) => [chat, last].includes(chatOf(x)) && (k.tool !== 'claude' || x.tool === 'claude'))) { drop(); continue; }
    const lock = path.join(stateDir(), 'requests', `again-${hash(chat).slice(0, 16)}`); mkdirSync(path.dirname(lock), { recursive: true }); // several of ours look: one of them does it
    try { if (Date.now() - statSync(lock).mtimeMs > 60000) rmSync(lock); } catch { /* none */ } try { writeFileSync(lock, '', { flag: 'wx' }); } catch { continue; }
    try { await start({ tool: k.tool }, { cwd: k.cwd, chat: last, account: k.account }); drop(); notice(k); } catch { const n = (fails_.get(k.file) ?? 0) + 1; fails_.set(k.file, n); if (n > 2) drop(); } // it is under Recent
  }
})().finally(() => { backs = null; }));
const known_ = new Map(), again_ = new Map();
/** A chat whose program was cut off without a word (a crash, or the computer ended it) is opened again in the window, where it was. */
export async function watchOver(notice = () => {}) {
  comeBack(notice).catch(() => {});
  const open_ = windows(); for (const w of open_) known_.set(w.pid, { w, chat: chatOf(w) || known_.get(w.pid)?.chat || w.from });
  for (const [pid, { w, chat }] of known_) {
    if (open_.some((x) => x.pid === pid) || alive(pid)) continue; known_.delete(pid);
    if (w.kept || !w.logs || !chat || saidWhy(pid) || !TOOLS[w.tool]?.resume || (again_.get(chat) ?? 0) > now() - 600) continue; again_.set(chat, now());
    const lock = path.join(stateDir(), 'requests', `again-${hash(chat).slice(0, 16)}`); // the phone's server and the window's both look: one of them does it
    try { if (now() - statSync(lock).mtimeMs / 1000 > 600) rmSync(lock); } catch { /* none */ } try { writeFileSync(lock, '', { flag: 'wx' }); } catch { continue; }
    if (windows().some((x) => chatOf(x) === chat)) continue;
    try { await start({ tool: w.tool }, { cwd: w.cwd, chat, account: w.account }); notice(w); } catch { /* it is under Recent */ }
  }
}
const talks = new Map();
async function talk(w, want) {
  if (!readable(w.tool)) return null;
  const had = talks.get(w.pid);
  // Codex is asked itself, which starts a program, and a very long chat takes time to read: not more often than needed
  if (had?.tool === w.tool && had.want === want && Date.now() - had.read < Math.max(w.tool === 'codex' ? 5000 : 900, had.took * 15)) return had;
  const chat = chatOf(w), began = Date.now();
  let got = { turns: [], more: false };
  if (w.tool !== 'claude' || chat || w.goesOn) for (let size = 4e6; ; size *= 4) {
    const t = await transcript(w.tool, w.cwd, w.at ?? 0, w.account, chat, size);
    if (!t || !(chat || w.goesOn || t.mtime >= (w.at ?? 0))) break; // a chat from before this window is another one
    got = lastly(t.log, want);
    if (!t.part || got.more || size >= 256e6) break;
  }
  const fresh = { tool: w.tool, want, read: Date.now(), took: Date.now() - began, ...got, v: hash(JSON.stringify(got)).slice(0, 12) };
  talks.set(w.pid, fresh);
  if (talks.size > 20) talks.delete(talks.keys().next().value);
  return fresh;
}

async function type(request, data) {
  const to = `${request}.keys`;
  for (let i = 0; existsSync(to); i++) { if (i > 200) throw new Error('This chat does not answer.'); await wait(10); }
  writeFileSync(`${to}.new`, data, { mode: 0o600 });
  renameSync(`${to}.new`, to);
}
let turn = Promise.resolve();
export const OPEN = 'It asks you something. Answer that first, then send this.';
/** Sends a whole message. False when something is half written in the terminal that would be mixed up with it. */
function say(request, text, pictures = '') {
  const clean = text.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/g, '').trim();
  const mine = turn.catch(() => {}).then(async () => {
    if (!clean && !pictures) throw new Error('There is nothing to send.');
    free(request);
    if (Buffer.byteLength(clean) > 60000) throw new Error('This is too long for one message. Save it as a file and name the file.');
    const seen = look(request), all = `${pictures}${clean.includes('\n') ? `\x1b[200~${clean}\x1b[201~` : clean}`;
    if (!seen) throw new Error('This chat is not ready yet. Try again in a moment.');
    if (menu(words(seen))) throw Object.assign(new Error(OPEN), { code: 423 }); // its Enter would answer the question
    if (!seen.says) { // opened before its panel knew how to take a whole message
      await type(request, all);
      await wait(pictures ? 1500 : 300); // a picture takes a moment to be read
      await type(request, '\r');
      return true;
    }
    const said = `${request}.said`;
    rmSync(said, { force: true });
    await type(request, `\0say\n${all}`);
    for (let i = 0; i < 300; i++) {
      await wait(50);
      let word = '';
      try { word = readFileSync(said, 'utf8'); } catch { continue; }
      rmSync(said, { force: true });
      return word !== 'draft';
    }
    throw new Error('This chat does not answer.');
  });
  turn = mine;
  return mine;
}
const KEYS = { esc: '\x1b', enter: '\r', up: '\x1b[A', down: '\x1b[B', left: '\x1b[D', right: '\x1b[C', ...Object.fromEntries([...'123456789'].map((n) => [n, n])) };

const asked = (request) => { const seen = look(request); return seen && menu(words(seen)); };
/** The other chats that wait for an answer: seen in whatever chat you are. */
export const asking = (but) => windows().filter((w) => w.pid !== but).map((w) => [w, asked(w.request)]).filter(([, m]) => m).map(([w, m]) => ({ id: w.pid, title: twins.called(w) || path.basename(w.cwd), text: (m.code || m.title).split('\n')[0].slice(0, 200), approval: Boolean(m.approval) }));
/** Gives an answer to a question. Enter is pressed only when that very answer is marked. */
export async function pick(request, answer, words_ = '') {
  for (let i = 0; i < 12; i++) {
    const m = asked(request), to = m?.answers.indexOf(answer) ?? -1;
    if (to < 0) throw new Error('This question is not open any more.');
    if (m.at === to) {
      const own_ = String(words_).replace(/\s+/g, ' ').replace(/[\u0000-\u001f\u007f-\u009f]/g, '').trim().slice(0, 4000);
      if (own_ && /^(write-in|type your own)/i.test(answer)) { await type(request, KEYS.enter); await wait(600); } // Antigravity and OpenCode open a line for it first
      if (own_) { await type(request, own_); await wait(350); } // an answer in your own words is written where the mark is
      return type(request, KEYS.enter);
    }
    await type(request, m.side ? (to > m.at ? KEYS.right : KEYS.left) : to > m.at ? KEYS.down : KEYS.up);
    for (let n = 0; n < 40; n++) { await wait(50); const now_ = asked(request); if (now_ && now_.at !== m.at) break; } // a marked line may be missing while it is drawn
  }
  throw new Error('The answer could not be chosen. Choose it in the Terminal tab.');
}
/** A message must not answer such a question by its Enter: the first answer may well be to leave. */
export function free(request) { const m = asked(request); if (m) throw new Error(`Answer the question first: ${m.title}`); }

/** A chat by the number it had, also when it was opened again since (then it has another one) or has ended: { w } or { p }. */
export function which(id) {
  const all = windows(), w = all.find((x) => String(x.pid) === String(id)); if (w) return { w }; const p = swap.past().find((x) => String(x.pid) === String(id)); if (!p) return {};
  const on = all.find((x) => same_(x, p)); return on ? { w: on } : { p };
}
const same_ = (w, p) => w.tool === p.tool && [p.chat, p.tool === 'claude' ? twins.newest(p.chat, p.cwd) : p.chat].includes(chatOf(w));
const clock_ = (t) => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
const became = (p) => `This chat is not open: ${p.by === 'other' ? 'another program ended it' : 'it was closed'} at ${clock_(p.ended)}. Nothing of it is lost.`;
/** Another AI that went on in the same folder after a chat ended. */
async function after(p) {
  for (const tool of Object.keys(TOOLS)) { if (tool === p.tool || !readable(tool)) continue; const t = await transcript(tool, p.cwd, p.ended / 1000, undefined, undefined).catch(() => null); if (t?.turns.length && t.mtime * 1000 > p.ended) return { name: TOOLS[tool].name, turns: t.turns.slice(-4) }; }
  return null;
}
/** Why a chat is not there, for the page that still shows it. */
export const gone = (id) => { const { p } = which(id); return p ? `${became(p)} Open it again under Recent.` : 'This chat was closed.'; };
const GONE = 'This chat is not open any more.', lines_ = (turns) => turns.map(([who, x]) => `${who}: ${String(x).slice(-2500)}`).join('\n\n');
/** The chats of this computer, for the assistant. */
/** What a scheduled task does with chats: src/schedule.js. */
export const hands = () => ({
  find: (pid) => { const w = windows().find((x) => x.pid === Number(pid)); return w ? shown(w) : null; },
  /** The same, once its screen can be read: with no window open, nobody had asked for it. */
  async seen(pid) { let w; for (let i = 0; i < 40; i++) { if (i % 10 === 0) saysOn(); w = this.find(pid); if (!w || !['unseen', 'opens'].includes(w.state)) break; await wait(200); } return w; },
  async start(o) { const pid = await start(o); if (!TOOLS[o.tool].prompt(o.say).length) { const w = windows().find((x) => x.pid === pid); if (w) await say(w.request, o.say); } return pid; },
  /** Did somebody go on in it after its first message? */
  async used(pid, text) { const w = windows().find((x) => x.pid === Number(pid)); if (!w) return false; const t = await transcript(w.tool, w.cwd, w.at ?? 0, w.account, chatOf(w)); return !t || t.turns.filter(([who]) => who === 'user').length > 1; },
  end: async (pid) => { const w = windows().find((x) => x.pid === Number(pid)); if (w) await endOld(w); },
});
export const helm = () => ({
  chats: async () => {
    const all = windows(), gone = swap.past(), seen = new Set();
    return [...all.map((w) => { const c = shown(w), was = gone.filter((p) => p.pid !== w.pid && same_(w, p)).map((p) => String(p.pid)); return { id: String(w.pid), title: c.title || path.basename(w.cwd), ai: TOOLS[w.tool]?.name ?? w.tool, folder: w.cwd, state: c.state, ...(was.length ? { was } : {}) }; }),
      // what you did not close is still there for a day: it can be read, and opened again
      ...gone.filter((p) => p.by === 'other' && Date.now() - p.ended < 86400000 && !seen.has(p.chat) && seen.add(p.chat) && !hidden(p.chat, now()) && !all.some((w) => same_(w, p))).map((p) => ({ id: String(p.pid), title: p.title || path.basename(p.cwd), ai: TOOLS[p.tool]?.name ?? p.tool, folder: p.cwd, state: 'ended', why: `${became(p)} A message opens it again.` }))];
  },
  async read(id) {
    const { w, p } = which(id); if (!w && !p) throw new Error(GONE);
    if (p) { const t = await transcript(p.tool, p.cwd, p.at ?? 0, p.account, p.chat), on = await after(p); return `${became(p)}\n\n${lines_((t?.turns ?? []).slice(-8))}${on ? `\n\nSince then ${on.name} has worked in the same folder. The last of that:\n${lines_(on.turns)}` : ''}`; }
    const t = await talk(w, 40), lines = look(w.request); return `${(t?.turns ?? []).slice(-8).map(([who, x]) => `${who}: ${String(x).slice(-2500)}`).join('\n\n')}${lines && doing(lines, w.request, w.tool) === 'asks' ? `\n\nIt asks now:\n${words(lines).filter((l) => l.trim()).slice(-16).join('\n')}` : ''}`;
  },
  /** One that has ended is opened again for it, and then has another number: { id }. */
  async say(id, text) {
    const { w, p } = which(id); if (w) { const sent = await say(w.request, text); return sent === false || String(w.pid) === String(id) ? sent : { id: String(w.pid) }; } if (!p) throw new Error(GONE);
    if (!TOOLS[p.tool]?.resume || !existsSync(p.cwd)) throw new Error('This chat cannot be opened again from here.');
    const pid = await start({ tool: p.tool }, { cwd: p.cwd, chat: p.tool === 'claude' ? twins.newest(p.chat, p.cwd) : p.chat, account: p.account }), n = windows().find((x) => x.pid === pid); if (!n) throw new Error('It was opened again, but is not there.'); await say(n.request, text); return { id: String(pid) };
  },
  async start({ tool, at, text }) { const pid = await start({ tool, at }), w = windows().find((x) => x.pid === pid); if (text && w) await say(w.request, text); return pid; },
  limits: () => { const v = view(readNow(60)); return { percentIs: v.look.figures === 'left' ? 'what is left' : 'what is used', accounts: v.items.map((i) => ({ account: i.name.replace('  ✓', ''), inUse: i.name.endsWith('✓'), limits: i.windows.map((x) => ({ which: x.tag, percent: x.left, level: x.level, comesBack: x.resets })) })) }; },
  async pick(id, answer) { const { w } = which(id); if (!w) throw new Error(GONE); await pick(w.request, answer); },
  asks(id) { const { w } = which(id); return w ? asked(w.request) : null; },
  open: (address) => openUrl(address),
});

// ---- the window's own server ----

const DRIVE = 'Your Mac no longer lets LimitRelay read the drive it is on. Quit LimitRelay, open it again, and choose Allow when your Mac asks.';
/** macOS takes the leave to read a drive away from an app that was changed while it was open. */
const shutOut = () => { try { readFileSync(beside('../package.json')); return false; } catch (e) { return e.code === 'EPERM'; } };

export async function serve() {
  const helper = await import('./plus.js').then((p) => p.part('assistant.js')).catch(() => null), [style, script] = helper?.page() ?? ['', 'const talk_ = null;']; let one = null;
  // LimitRelay was updated another way while this ran: the window moves on to the new one by itself, once the files have settled
  let looked = 0, seen_ = '', since_ = 0, moved = false;
  const works = () => [...clips.values()].some((c) => !c.done) || Boolean(helper?.working?.()); // what a change to the new version would cut off
  const changed = () => { if (Date.now() - looked > 5000) { looked = Date.now(); let b = ''; try { b = build(); } catch { /* being replaced */ } if (b !== seen_) { seen_ = b; since_ = looked; } moved = Boolean(b) && b !== mine && looked - since_ > 14000; } return moved; };
  const mine = build(), html = readFileSync(beside('./chat.html'), 'utf8').replace('/*PASTE*/', () => readFileSync(beside('./paste.js'), 'utf8').replace(/^export /gm, '')).replace('/*TALKSTYLE*/', () => style + hubStyle).replace('/*TALK*/', () => script).replace('/*SHARE*/', () => ['./logos.js', './share.js', './hub.js'].map((f) => readFileSync(beside(f), 'utf8').replace(/^export /gm, '')).join('\n'));
  const sum = (tag) => [...html.matchAll(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, 'g'))].map(([, text]) => `'sha256-${createHash('sha256').update(text).digest('base64')}'`).join(' ');
  const headers = {
    'Content-Security-Policy': `default-src 'none'; script-src ${sum('script')}; style-src ${sum('style')}; connect-src 'self'; img-src 'self' blob:; media-src 'self' blob: mediastream:; frame-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,
    'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Cache-Control': 'no-store', 'Cross-Origin-Resource-Policy': 'same-origin', 'Cross-Origin-Opener-Policy': 'same-origin',
  };
  const tickets = new Set(), marker = path.join(stateDir(), 'alerts.on');
  let last = now();
  let marked = 0; const watching = () => { marked = now(); try { writeFileSync(marker, ''); } catch { /* the next time */ } }; // while this is fresh, the terminals say what they show
  const server = createServer(async (req, res) => {
    const answer = (code, data, more = {}) => { res.writeHead(code, { ...headers, 'Content-Type': 'application/json', ...more }); res.end(JSON.stringify(data)); };
    try {
      const { port } = server.address(), host = String(req.headers.host ?? ''), jar = `limitrelay-chat-${port}`;
      if (![`127.0.0.1:${port}`, `limitrelay.localhost:${port}`].includes(host)) return answer(421, { error: 'unknown address' });
      const url = new URL(req.url, 'http://x'), post = req.method === 'POST';
      if (!post && req.method !== 'GET') return answer(405, { error: 'not allowed' });
      if (!post && url.pathname === '/') { res.writeHead(200, { ...headers, 'Content-Type': 'text/html; charset=utf-8' }); return res.end(html); }
      if (!post && url.pathname === '/icon.png') { res.writeHead(200, { ...headers, 'Content-Type': 'image/png' }); return res.end(readFileSync(beside('./icon.png'))); }
      const known = tickets.has(new RegExp(`(?:^|; )${jar}=([\\w-]+)`).exec(req.headers.cookie ?? '')?.[1]);
      const raw = post && { '/api/picture': /^image\/[\w.+-]+$/, '/api/voice': /^application\/octet-stream$/, '/api/sound': /^application\/octet-stream$/, '/api/attach': /^application\/octet-stream$/, '/api/assistant/ear': /^application\/octet-stream$/ }[url.pathname];
      let body = null;
      if (post) {
        if (req.headers.origin !== `http://${host}` || !(raw || /^application\/json/).test(req.headers['content-type'] ?? '')) return answer(403, { error: 'not from this window' });
        if (raw && !known) return answer(401, { error: 'Open this window again.' });
        const parts = []; let size = 0;
        for await (const part of req) { parts.push(part); size += part.length; if (size > (raw ? 15000000 : 1000000)) return answer(413, { error: 'This is too large.' }, { Connection: 'close' }); }
        body = raw ? { data: Buffer.concat(parts) } : JSON.parse(Buffer.concat(parts).toString('utf8') || '{}') ?? {};
      }
      if (post && url.pathname === '/api/enter') { // a key works once, for the window it was made for
        const d = readJson(file(), {}), key = (d.keys ?? []).find((k) => k.hash === hash(body.key) && k.until > now());
        if (!key) return answer(403, { error: 'This window is too old. Open it again: press F6 in a chat, or type lmr chat.' });
        writeJson(file(), { ...d, keys: d.keys.filter((k) => k !== key) }, 0o600);
        const ticket = randomBytes(24).toString('base64url');
        tickets.add(ticket); last = now(); watching();
        return answer(200, { ok: true }, { 'Set-Cookie': `${jar}=${ticket}; Path=/; HttpOnly; SameSite=Strict` });
      }
      if (!known) return answer(401, { error: 'Open this window again: press F6 in a chat, or type lmr chat.' });
      if (now() - marked > 5 || !existsSync(marker)) watching(); // by its own clock: with alerts off nobody else keeps it fresh, and the chats went blank
      last = now();
      if (!post && url.pathname === '/api/chats') return answer(200, { version: VERSION, update: { newer: updates.available(), ...updates.progress(), ...(changed() && updates.installed() !== VERSION ? { ready: updates.spelled(updates.installed()) || 'new', works: works() } : {}) }, shown: updates.spelled(VERSION), chats: windows().map(shown), look: chosen(), choices: LOOK, voice: voice.status() });
      if (!post && url.pathname === '/api/news') return answer(200, await updates.news());
      if (post && url.pathname === '/api/update') {
        if (!body.fresh) return answer(200, { newer: updates.available(), ...updates.begin() });
        // the new version takes this place, at the same address: the key lets the page in there
        const key = randomBytes(24).toString('base64url'), d = readJson(file(), {}); writeJson(file(), { ...d, keys: [...(d.keys ?? []).filter((k) => k.until > now()), { hash: hash(key), until: now() + 120 }].slice(-8) }, 0o600);
        answer(200, { key }); return void spawn(app.lasting(process.execPath), [app.lasting(cli), 'chat', 'address'], { detached: true, stdio: 'ignore', windowsHide: true, env: { ...process.env, LIMITRELAY_NO_OPEN: '1' } }).on('error', () => {}).unref();
      }
      if (post && url.pathname === '/api/look') return answer(200, chosen(body));
      if (post && url.pathname === '/api/attach') return answer(200, places.take({ id: url.searchParams.get('id'), name: url.searchParams.get('name'), at: url.searchParams.get('at'), data: body.data }));
      if (post && url.pathname === '/api/fetched') return answer(200, await places.fetched(body.url)); // a picture of a page that was copied
      if (post && url.pathname === '/api/picture') return answer(200, { id: places.keep(body.data) });
      if (post && raw && !voice.ready()) return answer(409, { error: 'Speech to text is not set up on this computer.' });
      if (post && url.pathname === '/api/voice') return answer(200, await voice.write(body.data, url.searchParams.get('language') ?? 'auto', url.searchParams.get('last') ?? ''));
      if (post && url.pathname === '/api/sound') return answer(200, writeOut(body.data));
      if (!post && url.pathname === '/api/sound') { // how far a voice message is
        const id = url.searchParams.get('id'), j = clips.get(id);
        if (j?.done) clips.delete(id);
        return j ? answer(200, { done: j.done, text: j.text, error: j.error }) : answer(404, { error: 'Add the voice message again.' });
      }
      if (post && url.pathname === '/api/voice/setup') { voice.setup().catch(() => {}); return answer(200, voice.status()); } // how it goes is in the status
      if (post && url.pathname === '/api/rename') return answer(200, { title: rename(String(body.chat), body.name) }); // an earlier chat, by its conversation
      if (post && url.pathname === '/api/hide') { hide(String(body.chat)); return answer(200, { ok: true }); }
      if (post && url.pathname === '/api/refresh') { await refreshAll(); return answer(200, { ok: true }); }
      if (!post && url.pathname === '/api/listen') { // the languages, or how far one reading is
        const id = url.searchParams.get('id'), n = url.searchParams.get('n');
        if (!id) return answer(200, { languages: reader.languages(), settings: reader.settings(), how: reader.HOW });
        if (n !== null) { const b = reader.part(id, Number(n)); if (!b) return answer(404, { error: 'not found' }); res.writeHead(200, { ...headers, 'Content-Type': 'application/octet-stream', 'Content-Length': b.length }); return res.end(b); }
        const p = reader.progress(id);
        return p ? answer(200, p) : answer(404, { error: 'Press Listen again.' });
      }
      if (post && url.pathname === '/api/listen') { // what was chosen, and a sentence to try it
        const { listenVoice } = reader.settings(), kept = reader.keep({ ...body.settings, ...(body.settings?.listenVoice === 'phone' ? { listenVoice } : {}) }); // the browser's own voice is for this window alone
        return answer(200, body.try ? reader.begin('', String(body.language), {}, body.settings, 'try') : kept);
      }
      if (!post && url.pathname === '/api/new') return answer(200, await fresh());
      if (url.pathname === '/api/folders') return answer(200, post ? places.make(body.at, body.name) : url.searchParams.get('at') ? places.inside(url.searchParams.get('at')) : { places: places.places() });
      if (post && url.pathname === '/api/open') return answer(200, places.show(body.what, windows().find((x) => String(x.pid) === String(body.id))?.cwd));
      if (url.pathname === '/api/apps') return answer(200, !post ? connect.shown() : await connect.asked(body, (o) => helm().start({ tool: o.tool, at: o.at, text: o.say })));
      if (url.pathname === '/api/skills') return answer(200, !post ? skills.shown() : await skills.asked(body));
      if (url.pathname === '/api/settings') return answer(200, !post ? settings.shown() : body.fresh ? settings.fresh(body.fresh === true ? undefined : String(body.fresh)) : settings.change(String(body.key), body.value));
      if (url.pathname === '/api/devices') { const r = await import('./plus.js').then((p) => p.part('remote.js')).catch(() => null); if (!r?.kin) return answer(404, { error: 'not found' }); return answer(200, await r.kin(post ? body : null)); }
      if (!post && url.pathname === '/api/used') return answer(200, settings.used());
      if (url.pathname.startsWith('/api/assistant')) {
        if (!helper || !has('assistant')) return answer(402, { error: why('assistant') });
        one ??= helper.assistant({ ...helm(), hands: async (stopped) => (await import('./plus.js')).part('pc.js').then((p) => p.hands(() => (process.env.LIMITRELAY_NO_SHOW || process.platform === 'linux' ? null : card({ title: 'The assistant is using this computer', pill: true }, null)), stopped)) });
        return await helper.serve(one, { url, post, body, answer, res, headers });
      }
      if (!post && url.pathname === '/api/drives') return answer(200, { drives: drives().map(({ id, name }) => ({ id, name })) });
      if (url.pathname === '/api/models') return answer(200, post ? models.asked(body) : (models.glance().catch(() => {}), models.shown()));
      if (url.pathname === '/api/ais') return answer(200, post ? await ais.asked(body) : (ais.glance().catch(() => {}), ais.shown()));
      if (url.pathname === '/api/schedule') return answer(200, post ? await schedule.asked(body) : await schedule.shown());
      if (post && url.pathname === '/api/start') return answer(200, { id: await start({ tool: body.tool, chat: body.chat, at: body.at, cols: body.cols, rows: body.rows }) });
      const [, one_, act] = /^\/api\/chat\/(\d+)\/(\w+)$/.exec(url.pathname) ?? [];
      const w = String(url.searchParams.get('what')).startsWith('made:') && helper ? { cwd: '' } : which(one_ ?? body?.id ?? url.searchParams.get('id')).w;
      if (!w) return answer(410, { error: gone(one_ ?? body?.id ?? url.searchParams.get('id')) });
      if (!post && ['/api/media', '/api/page', '/api/look'].includes(url.pathname)) { // a file that an answer names, seen here
        const what = String(url.searchParams.get('what')), said = w.pid && places.spoken((await talk(w, 5000))?.turns, what), get = (at) => places.piece(what, w.cwd, said, at);
        if (url.pathname === '/api/media') return await places.stream(req, res, headers, places.allowed(what, w.cwd, said), get);
        if (url.pathname === '/api/page') return await places.page(res, headers, get);
        const p = await lookAt(places.allowed(what, w.cwd, said), url.searchParams.get('page')); res.writeHead(200, { ...headers, 'Content-Type': 'image/jpeg', 'Content-Length': p.data.length, 'X-Frame': String(p.pages) }); return res.end(p.data);
      }
      if (!post && url.pathname === '/api/inside') { const what = url.searchParams.get('what'); return answer(200, places.contents(what, w.cwd, w.pid && places.spoken((await talk(w, 5000))?.turns, what, true))); }
      if (!post && url.pathname === '/api/file') { const p = places.piece(url.searchParams.get('what'), w.cwd, w.pid && places.spoken((await talk(w, 5000))?.turns, url.searchParams.get('what')), url.searchParams.get('at')); res.writeHead(200, { ...headers, 'Content-Type': 'application/octet-stream', 'Content-Length': p.data.length, 'X-Frame': String(p.size) }); return res.end(p.data); }
      if (!post && url.pathname === '/api/shot') { const b = previews.picture(url.searchParams.get('of')); res.writeHead(200, { ...headers, 'Content-Type': 'application/octet-stream', 'Content-Length': b.length, 'X-Frame': String(b.length) }); return res.end(b); }
      if (!post && url.pathname === '/api/talk') {
        if (url.searchParams.has('eyes')) try { writeFileSync(`${w.request}.seen`, '', { mode: 0o600 }); } catch { /* the next time */ } // no alert for what is being read
        const t = await talk(w, Math.min(5000, Math.max(20, Number(url.searchParams.get('n')) || 40))), about = shown(w);
        const lines = about.state === 'asks' ? words(look(w.request)) : [];
        return answer(200, { ...about, limits: own(w), better: better(w), ...(about.state === 'works' ? { snag: snag(look(w.request)) } : {}), asking: asking(w.pid), asks: lines.length ? { title: question(lines), menu: menu(lines), lines: lines.filter((l) => l.trim()).slice(-16) } : null, readable: Boolean(t), v: t?.v ?? '', ...(t && t.v !== url.searchParams.get('v') ? { turns: t.turns, more: t.more } : {}) });
      }
      if (!post && url.pathname === '/api/screen') { // held until something changes, so that it is seen at once
        for (let i = 0, gone = false; ; i++) {
          if (!i) req.on('close', () => { gone = true; });
          if (!w.hosted && i % 30 === 0) try { utimesSync(`${w.request}.size`, new Date(), new Date()); } catch { /* it keeps the size of its terminal */ } // while this is fresh the AI writes for the window
          const s = look(w.request), v = s && `${w.request.slice(-12)} ${s.version}`;
          if (!s) return answer(200, { none: true });
          if (v !== url.searchParams.get('v') || i > 400) { const { screen: t } = s; last = now(); return answer(200, { v, cols: t.cols, fits: Boolean(w.hosted || s.fits), lines: t.drawn(), at: [t.x, (t.main ? 0 : t.above.length) + t.y, t.modes.has(25)], modes: [...t.modes].filter((m) => [1, 1000, 1002, 1003, 1049].includes(m)) }); }
          await wait(30); if (gone || res.destroyed) return;
        }
      }
      if (post && url.pathname === '/api/size') {
        const [cols, rows] = [body.cols, body.rows].map(Math.round);
        if (!(w.hosted || look(w.request)?.fits) || !(cols >= 20 && cols <= 500 && rows >= 5 && rows <= 300)) return answer(400, { error: 'not this one' });
        writeFileSync(`${w.request}.size`, `${cols} ${rows}`, { mode: 0o600 }); return answer(200, { ok: true });
      }
      if (post && url.pathname === '/api/type') {
        if (typeof body.data !== 'string' || !body.data || body.data.length > 60000 || body.data.startsWith('\0say')) return answer(400, { error: 'nothing to type' });
        if (!look(w.request)) return answer(409, { error: 'This chat is not ready yet. Try again in a moment.' });
        await type(w.request, body.data); return answer(200, { ok: true });
      }
      if (post && url.pathname === '/api/say') return answer(200, { sent: await say(w.request, String(body.text ?? ''), Array.isArray(body.pictures) && body.pictures.length ? places.attached(body.pictures.slice(0, 8)) : '') });
      if (post && url.pathname === '/api/keep') { const what = String(body.what); return answer(200, keep(places.allowed(what, w.cwd, w.pid && places.spoken((await talk(w, 5000))?.turns, what)), body.drive)); }
      if (post && url.pathname === '/api/pick') { await pick(w.request, String(body.answer), body.text); return answer(200, { ok: true }); }
      if (post && url.pathname === '/api/key' && Object.hasOwn(KEYS, body.key)) { await type(w.request, KEYS[body.key]); return answer(200, { ok: true }); }
      if (post && act === 'listen') {
        if (typeof body.text !== 'string' || !body.text.trim()) return answer(400, { error: 'There is nothing to read.' });
        return answer(200, reader.begin(body.text.slice(0, 20001), String(body.language), { tool: w.tool, account: w.account }, body.settings, body.translate ? (body.draft ? 'draft' : 'translate') : 'listen'));
      }
      if (!post && act === 'ways') return answer(200, ways(w));
      if (!post && act === 'pick') return answer(200, picking(w));
      if (act === 'changes') return answer(200, post ? await change(w, body) : await diffs(w, url.searchParams));
      if (post && act === 'rename') return answer(200, { title: await name(w, body.name) });
      if (post && act === 'keys' && Object.hasOwn(KEYS, body.key)) { await type(w.request, KEYS[body.key]); return answer(200, { ok: true }); }
      if (w.moving && ['switch', 'relay', 'reopen', 'close', 'pick'].includes(act)) return answer(409, { error: 'It is moving already. A few seconds more.' });
      if (post && act === 'pick') { if (moving.has(w.pid)) return answer(409, { error: 'It is moving already. A few seconds more.' }); moving.add(w.pid); try { return answer(200, { ok: true, id: await choose(w, body) }); } finally { moving.delete(w.pid); } }
      if (post && ['close', 'reopen'].includes(act) && movable(w)) {
        if (moving.has(w.pid)) return answer(409, { error: 'It is moving already. A few seconds more.' });
        moving.add(w.pid);
        try { if (act === 'reopen') return answer(200, { ok: true, id: await move(w, body) }); await endOld(w); return answer(200, { ok: true }); } finally { moving.delete(w.pid); }
      }
      const does = !post ? null : act === 'switch' && ways(w).accounts.some((a) => a.name === body.account) ? { action: 'switch', account: body.account } : act === 'relay' && ways(w).tools.some((t) => t.id === body.tool) ? { action: 'relay', target: body.tool } : ['close', 'reopen'].includes(act) && w.ends ? { action: act } : null;
      if (does) { writeJson(w.request, { ...does, why: 'you asked' }); return answer(200, { ok: true }); }
      return answer(404, { error: 'not found' });
    } catch (e) {
      if (e.code === 'EPERM' && shutOut()) { if (!res.headersSent) answer(400, { error: DRIVE }); setTimeout(() => process.exit(0), 500); return; } // the next one is started by the app, which may ask again
      if (!res.headersSent) answer(400, { error: e.message }); else res.end();
    }
  });
  const at = (port) => new Promise((resolve, reject) => { server.once('error', reject); server.listen(port, '127.0.0.1', () => { server.off('error', reject); resolve(); }); });
  await at(PORT).catch(() => at(readJson(file(), {}).port || 0)).catch(() => at(0)); // the one before it had this address too: its window comes back here
  places.tidyPictures();
  writeJson(file(), { ...readJson(file(), {}), pid: process.pid, port: server.address().port, build: mine }, 0o600);
  for (const s of ['SIGTERM', 'SIGINT', 'SIGHUP']) process.on(s, () => process.exit(0));
  // counted in turns, not by the clock: after this computer has slept the window is still there
  const step = Math.min(5000, IDLE * 250);
  setInterval(() => { watchOver().catch(() => {}); }, 4000).unref();
  schedule.wake(); setInterval(schedule.wake, 60000).unref();
  setInterval(() => { if (readJson(path.join(stateDir(), 'remote.json'), {}).wanted) import('./plus.js').then(async (p) => (await p.plus())?.revive()).catch(() => {}); }, 45000).unref(); // the way in from the phone was ended by something
  let quiet = 0, before = last;
  setInterval(() => { if (last !== before) { before = last; quiet = 0; } else if ((quiet += step) > IDLE * 1000) process.exit(0); }, step);
}

// a window of ours that is open already: to this chat, and to the front. The browser is only asked when it runs, never started
const FRONT = `function run([app, address, chat]) {
  const b = Application(app); if (!b.running()) return '';
  for (const w of b.windows()) { let tab; try { tab = w.activeTab; if (!tab.url().startsWith(address)) continue; } catch (e) { continue; }
    tab.url = address + '#chat=' + chat; try { if (w.minimized()) w.minimized = false; } catch (e) { } w.index = 1; b.activate(); return 'ok'; }
  return ''; }`;
/** Goes to a chat in the window that is open now. False when there is none, or the system does not let us: only a Mac can. */
export async function front(request) {
  const d = readJson(file(), {}), w = windows().find((x) => x.request === request);
  if (process.env.LIMITRELAY_NO_OPEN || !w || !d.pid || !alive(d.pid)) return false;
  if (await app.runs() && await app.show(w.pid)) return true;
  if (process.platform !== 'darwin') return false;
  for (const exe of browsers()) if (await new Promise((r) => { execFile('/usr/bin/osascript', ['-l', 'JavaScript', '-e', FRONT, exe.split('/Contents/')[0], `http://limitrelay.localhost:${d.port}/`, String(w.pid)], { timeout: 6000 }, (e, out) => r(!e && out.trim() === 'ok')); })) return true;
  return false;
}
/** Opens the window, on the chat it was asked from. The address, when no window may be opened, or `only` that is wanted. */
export async function open(request = process.env.LIMITRELAY_SUPERVISOR, only = Boolean(process.env.LIMITRELAY_NO_OPEN)) {
  let d; if (!only && await app.show(request ? windows().find((w) => w.request === request)?.pid : '')) return ''; // the app asks for the address itself
  const up = () => { d = readJson(file(), {}); return d.pid && alive(d.pid) && d.build === build(); };
  if (!up()) {
    // one from before an update makes room: the new one is to have its address
    if (d.pid && alive(d.pid) && d.port) { try { process.kill(d.pid); } catch { /* it left */ } for (let i = 0; i < 20 && alive(d.pid); i++) await wait(50); }
    const env = { ...process.env, LIMITRELAY_NO_UPDATE_CHECK: '1' };
    for (const k of ['LIMITRELAY_SUPERVISOR', 'LIMITRELAY_LINE', 'LIMITRELAY_TOOL', 'LIMITRELAY_ACCOUNT', 'CLAUDECODE', 'CLAUDE_CONFIG_DIR', 'CODEX_HOME']) delete env[k]; // it serves every chat
    spawn(process.execPath, [cli, 'chat', 'stay'], { detached: true, stdio: 'ignore', windowsHide: true, env }).unref();
    for (let i = 0; i < 100 && !up(); i++) await wait(100);
    if (!up()) throw new Error('The window could not be opened. Try again: limitrelay chat');
  }
  const key = randomBytes(24).toString('base64url'), id = request ? windows().find((w) => w.request === request)?.pid : '';
  writeJson(file(), { ...d, keys: [...(d.keys ?? []).filter((k) => k.until > now()), { hash: hash(key), until: now() + 120 }].slice(-8) }, 0o600);
  // the number makes it another page: with only the part after # changed, an open window would keep its old page, which the new server does not know
  const url = `http://127.0.0.1:${d.port}/?n=${Date.now().toString(36)}#k=${key}${id ? `&chat=${id}` : ''}`;
  if (only) return url; app.once();
  const [exe] = browsers();
  if (!exe) openUrl(url);
  else spawn(exe, [`--app=${url.replace('127.0.0.1', 'limitrelay.localhost')}`, '--window-size=980,860'], { detached: true, stdio: 'ignore' }).on('error', () => openUrl(url)).unref();
  return '';
}

export async function command([what, more]) {
  if (what === 'stay') return serve();
  if (what === 'back') { for (let i = 0; i < 40; i++) { await wait(i ? 5000 : 3000); await comeBack(); if (!swap.cutOff().length) return; } return; } // what was open before is opened again
  if (what === 'address') return console.log(await open(undefined, true)); // for the app itself
  if (what === 'icon') {
    if (more === 'off') { const at = app.remove(); return console.log(at ? `The icon is gone: ${at}` : 'There was no icon.'); }
    const at = app.add(); return console.log(at ? `LimitRelay is among your apps now. Open it like any other: ${at}` : 'LimitRelay is among your apps already.');
  }
  if (what) throw new Error('Just: limitrelay chat, or: limitrelay chat icon');
  const url = await open();
  console.log(url || 'Your chats are open in a window of their own.');
}

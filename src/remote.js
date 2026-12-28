// Remote control: your open AI chats on your phone, from anywhere. This computer serves the page itself, to this computer
// only; Tailscale, a private network between your own devices, carries it to your phone. Nothing goes through us.
import { spawn, spawnSync } from 'node:child_process';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { appendFileSync, closeSync, existsSync, fstatSync, mkdirSync, openSync, readFileSync, readSync, readdirSync, renameSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { hostname } from 'node:os';
import path from 'node:path';
import { StringDecoder } from 'node:string_decoder';
import { fileURLToPath } from 'node:url';
import { now, readJson, stateDir, which, writeJson } from './core.js';
import { terminal } from './dialogs.js';
import { readNow } from './index.js';
import { draw } from './qr.js';
import { hasRoom, installed, TOOLS } from './run.js';
import { Screen } from './screen.js';
import * as swap from './switch.js';
import { view } from './widget.js';

const cli = fileURLToPath(new URL('../bin/limitrelay.js', import.meta.url));
const PORT = 47615;
const OUTSIDE = 8443; // the port on the private network
const store = () => path.join(stateDir(), 'remote.json');
const flag = () => path.join(stateDir(), 'remote.on'); // the terminal panels look for this one
const hash = (t) => createHash('sha256').update(String(t)).digest('hex');
const same = (a, b) => { const [x, y] = [Buffer.from(String(a)), Buffer.from(String(b))]; return x.length === y.length && timingSafeEqual(x, y); };
const load = () => ({ devices: [], hosts: [], ...readJson(store(), {}) });
function save(data) { writeFileSync(`${store()}.new`, JSON.stringify(data, null, 2), { mode: 0o600 }); renameSync(`${store()}.new`, store()); }
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
export const running = () => { const { pid } = load(); return Boolean(pid && existsSync(flag()) && alive(pid)); };
/** What was done from a phone, without the words that were typed. */
function note(device, what) { try { appendFileSync(path.join(stateDir(), 'remote.log'), `${new Date().toISOString()}  ${device}  ${what}\n`, { mode: 0o600 }); } catch { /* only a record */ } }

// ---- the chats ----

const screens = new Map();
/** The screen of a window, brought up to date from what its panel keeps. Null when it keeps nothing. */
export function look(request) {
  const file = `${request}.out`;
  let fd;
  try { fd = openSync(file, 'r'); } catch { screens.delete(request); return null; }
  try {
    const { size, ino, mtimeMs } = fstatSync(fd);
    let s = screens.get(request);
    // a new file: started again after a change of size, or because the old one had grown long
    if (!s || s.ino !== ino || size < s.at) { s = { ino, at: 0, screen: null, head: '', words: new StringDecoder('utf8'), version: (s?.version ?? 0) + 1 }; screens.set(request, s); }
    const buf = Buffer.alloc(65536);
    for (let n; (n = readSync(fd, buf, 0, buf.length, s.at)) > 0;) {
      s.at += n;
      let text = s.words.write(buf.subarray(0, n));
      if (!s.screen) {
        s.head += text;
        const end = s.head.indexOf('\n');
        if (end < 0) continue;
        const [cols, rows] = s.head.slice(0, end).split(' ').map(Number);
        s.screen = new Screen(cols || 80, rows || 24);
        text = s.head.slice(end + 1);
      }
      s.screen.write(text);
      s.version++;
    }
    return s.screen ? { screen: s.screen, version: s.version, quiet: Math.max(0, now() - mtimeMs / 1000) } : null;
  } finally { closeSync(fd); }
}

const BUSY = /\b(esc|ctrl\+c) to (interrupt|cancel|stop)\b/i;
const ASKS = /(❯|›|>|●)\s*1[.)]\s|\(y\/n\)|\[y\/n\]|do you want to|allow (this|command|once)|press enter to (confirm|continue)/i;
/** What a chat is doing, told from its screen: asks (a question for you), works or waits. */
export function doing(seen) {
  if (!seen) return 'unseen';
  const tail = seen.screen.text().split('\n').slice(-30).join('\n');
  if (BUSY.test(tail)) return 'works';
  if (ASKS.test(tail)) return 'asks';
  return seen.quiet < 3 ? 'works' : 'waits';
}

const windows = () => swap.open().sort((a, b) => a.pid - b.pid);
const placeOf = (cwd) => path.basename(cwd || '') || cwd;
const KEYS = { enter: '\r', esc: '\x1b', up: '\x1b[A', down: '\x1b[B', right: '\x1b[C', left: '\x1b[D', tab: '\t', backtab: '\x1b[Z', backspace: '\x7f', space: ' ', stop: '\x03' };

async function type(request, data) {
  const file = `${request}.keys`;
  // one at a time: the panel takes the last ones first
  for (let i = 0; existsSync(file); i++) { if (i > 40) throw new Error('This chat does not answer.'); await new Promise((r) => setTimeout(r, 50)); }
  writeFileSync(`${file}.new`, data, { mode: 0o600 });
  renameSync(`${file}.new`, file);
}

// macOS may take its host name from the network, even an address
const NAME = (process.platform === 'darwin' && spawnSync('/usr/sbin/scutil', ['--get', 'ComputerName'], { encoding: 'utf8' }).stdout?.trim()) || hostname();

function state(viewOnly) {
  const rows = readNow(60);
  const v = view(rows);
  return {
    computer: NAME, viewOnly,
    chats: windows().map((w) => {
      const account = swap.names(w.tool).length > 1 ? swap.label(w.tool, w.account) : '';
      return { id: w.pid, tool: w.tool, name: TOOLS[w.tool]?.name ?? w.tool ?? 'Terminal', account, folder: placeOf(w.cwd), state: doing(look(w.request)), full: Boolean(w.tool && !hasRoom(rows, w.tool, w.account)) };
    }),
    limits: v.items.map((i) => ({ provider: i.provider, name: i.name.replace('  ✓', ''), level: i.level, left: i.left, windows: i.windows.map((x) => ({ tag: x.tag, left: x.left, level: x.level, resets: x.resets, at: x.at })) })),
    figures: v.look.figures,
    start: installed().map((id) => ({ id, name: TOOLS[id].name })),
    folders: [...new Map([...windows().map((w) => w.cwd), ...(load().folders ?? [])].filter((f) => f && existsSync(f)).map((f) => [f, { id: hash(f).slice(0, 16), name: placeOf(f) }])).values()].slice(0, 12),
  };
}

/** The ways to go on for one chat: its other accounts, and the other AIs. */
function ways(w) {
  const rows = readNow(60);
  return {
    accounts: w.tool && swap.how(w.tool) !== 'signin' ? swap.others(rows, w.tool, w.account) : [],
    tools: installed().filter((t) => t !== w.tool).map((id) => ({ id, name: TOOLS[id].name, full: !hasRoom(rows, id) })),
  };
}

// ---- the page and what it may ask for ----

const COOKIE = '__Host-limitrelay';
const page = () => readFileSync(new URL('./remote.html', import.meta.url), 'utf8');
const ICON = readFileSync(new URL('./icon.png', import.meta.url));
const failed = [];

export function serve({ port = PORT, viewOnly = false } = {}) {
  const html = page();
  const sums = [...html.matchAll(/<(script|style)>([\s\S]*?)<\/\1>/g)].map(([, kind, text]) => [kind, `'sha256-${createHash('sha256').update(text).digest('base64')}'`]);
  const allowed = (kind) => sums.filter(([k]) => k === kind).map(([, s]) => s).join(' ');
  const headers = {
    'Content-Security-Policy': `default-src 'none'; script-src ${allowed('script')}; style-src ${allowed('style')}; connect-src 'self'; img-src 'self'; manifest-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,
    'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Cache-Control': 'no-store', 'Cross-Origin-Resource-Policy': 'same-origin', 'Cross-Origin-Opener-Policy': 'same-origin',
  };
  const server = createServer(async (req, res) => {
    const answer = (code, data, more = {}) => { res.writeHead(code, { ...headers, 'Content-Type': 'application/json', ...more }); res.end(JSON.stringify(data)); };
    try {
      const host = String(req.headers.host ?? '').toLowerCase();
      const here = [`127.0.0.1:${server.address().port}`, `localhost:${server.address().port}`];
      // only by the names we know, so that another web site cannot reach us through a name of its own
      if (![...here, ...load().hosts].includes(host)) return answer(421, { error: 'unknown address' });
      const url = new URL(req.url, 'http://x');
      if (req.method === 'GET' && url.pathname === '/') { res.writeHead(200, { ...headers, 'Content-Type': 'text/html; charset=utf-8' }); return res.end(html); }
      if (req.method === 'GET' && url.pathname === '/icon.png') { res.writeHead(200, { ...headers, 'Content-Type': 'image/png' }); return res.end(ICON); }
      if (req.method === 'GET' && url.pathname === '/app.webmanifest') return answer(200, { name: 'LimitRelay', short_name: 'LimitRelay', start_url: '/', display: 'standalone', background_color: '#0e1512', theme_color: '#0e1512', icons: [{ src: '/icon.png', sizes: '512x512', type: 'image/png' }] }, { 'Content-Type': 'application/manifest+json' });
      if (!url.pathname.startsWith('/api/')) return answer(404, { error: 'not found' });

      let body = {};
      if (req.method === 'POST') {
        const from = req.headers.origin;
        if (!from || new URL(from).host.toLowerCase() !== host || !/^application\/json/.test(req.headers['content-type'] ?? '')) return answer(403, { error: 'not from this page' });
        let text = '';
        for await (const part of req) { text += part; if (text.length > 100000) return answer(413, { error: 'too long' }); }
        body = JSON.parse(text || '{}');
        if (!body || typeof body !== 'object') return answer(400, { error: 'bad request' });
      } else if (req.method !== 'GET') return answer(405, { error: 'not allowed' });

      if (url.pathname === '/api/pair' && req.method === 'POST') {
        while (failed.length && failed[0] < Date.now() - 60000) failed.shift();
        if (failed.length >= 10) return answer(429, { error: 'Too many tries. Wait a minute.' });
        const data = load();
        const { pair } = data;
        if (!pair || pair.until < now() || !same(hash(body.key), pair.hash)) { failed.push(Date.now()); return answer(403, { error: 'This link has been used or is too old. Make a new one: lmr remote' }); }
        const key = randomBytes(32).toString('base64url');
        const name = String(body.name ?? '').replace(/[^\w .-]/g, '').trim().slice(0, 40) || 'Phone';
        save({ ...data, pair: null, devices: [...data.devices, { name, hash: hash(key), added: now(), seen: now() }].slice(-10) }); // the link works once
        note(name, 'paired');
        const plain = here.includes(host);
        return answer(200, { ok: true }, { 'Set-Cookie': `${plain ? 'limitrelay' : COOKIE}=${key}; Path=/; HttpOnly; SameSite=Strict; Max-Age=7776000${plain ? '' : '; Secure'}` });
      }

      const given = new RegExp(`(?:^|; )(?:${COOKIE}|limitrelay)=([\\w-]+)`).exec(req.headers.cookie ?? '')?.[1];
      const data = load();
      const device = given && data.devices.find((d) => same(d.hash, hash(given)));
      if (!device) return answer(401, { error: 'not paired' });
      if (now() - (device.seen ?? 0) > 300) { device.seen = now(); save(data); }

      if (req.method === 'GET' && url.pathname === '/api/state') return answer(200, state(viewOnly));
      const [, , what, id, act] = url.pathname.split('/');
      const w = what === 'chat' && windows().find((x) => String(x.pid) === id);
      if (what === 'chat' && !w) return answer(410, { error: 'This chat has ended.' });
      if (w && req.method === 'GET' && !act) {
        const seen = look(w.request);
        const mode = doing(seen);
        if (!seen) return answer(200, { state: mode });
        return String(seen.version) === url.searchParams.get('v') ? answer(200, { state: mode, v: seen.version }) : answer(200, { state: mode, v: seen.version, cols: seen.screen.cols, lines: seen.screen.drawn() });
      }
      if (w && req.method === 'GET' && act === 'ways') return answer(200, ways(w));
      if (req.method !== 'POST') return answer(404, { error: 'not found' });
      if (viewOnly) return answer(403, { error: 'This computer only lets you look.' });
      const said = `${TOOLS[w?.tool]?.name ?? ''} in ${placeOf(w?.cwd)}`;
      if (w && act === 'keys') {
        if (KEYS[body.key]) await type(w.request, KEYS[body.key]);
        else if (typeof body.text === 'string' && body.text.trim()) {
          // as a paste, so that a new line in it does not send half of it
          const text = body.text.replace(/\r\n?/g, '\n').replace(/[\x00-\x08\x0b-\x1f\x7f-\x9f]/g, '').slice(0, 20000);
          await type(w.request, text.includes('\n') ? `\x1b[200~${text}\x1b[201~` : text);
          if (body.send !== false) { await new Promise((r) => setTimeout(r, 250)); await type(w.request, '\r'); }
        } else return answer(400, { error: 'nothing to type' });
        note(device.name, `typed: ${said}`);
        return answer(200, { ok: true });
      }
      if (w && act === 'switch') {
        if (!ways(w).accounts.some((a) => a.name === body.account)) return answer(400, { error: 'no such account' });
        writeJson(w.request, { action: 'switch', account: body.account, why: 'you asked' });
        note(device.name, `changed account: ${said}`);
        return answer(200, { ok: true });
      }
      if (w && act === 'relay') {
        if (!ways(w).tools.some((t) => t.id === body.tool)) return answer(400, { error: 'no such AI' });
        writeJson(w.request, { action: 'relay', target: body.tool, why: 'you asked' });
        note(device.name, `moved to ${TOOLS[body.tool].name}: ${said}`);
        return answer(200, { ok: true });
      }
      if (what === 'start') {
        const at = [...windows().map((x) => x.cwd), ...(data.folders ?? [])].find((f) => f && hash(f).slice(0, 16) === body.folder && existsSync(f));
        if (!installed().includes(body.tool) || !at) return answer(400, { error: 'choose an AI and a folder' });
        if (await terminal(cli, ['run', TOOLS[body.tool].exe], at) === null) return answer(500, { error: 'This computer did not open a terminal.' });
        note(device.name, `started ${TOOLS[body.tool].name} in ${placeOf(at)}`);
        return answer(200, { ok: true });
      }
      return answer(404, { error: 'not found' });
    } catch (e) { if (!res.headersSent) answer(e instanceof SyntaxError ? 400 : 500, { error: e instanceof SyntaxError ? 'bad request' : e.message }); }
  });
  server.requestTimeout = 20000;
  return new Promise((resolve, reject) => { server.on('error', reject); server.listen(port, '127.0.0.1', () => resolve(server)); });
}

/** The program that stays on while remote control is on. */
export async function stay(options) {
  mkdirSync(stateDir(), { recursive: true });
  const server = await serve(options);
  save({ ...load(), pid: process.pid });
  writeFileSync(flag(), '', { mode: 0o600 });
  const leave = () => { if (load().pid === process.pid) rmSync(flag(), { force: true }); process.exit(0); };
  for (const s of ['SIGTERM', 'SIGINT', 'SIGHUP']) process.on(s, leave);
  // a sleeping computer cannot answer; its screen may still go dark
  if (process.platform === 'darwin') spawn('/usr/bin/caffeinate', ['-i', '-w', String(process.pid)], { stdio: 'ignore' }).on('error', () => {});
  setInterval(() => {
    if (!existsSync(flag())) process.exit(0);
    const t = new Date();
    utimesSync(flag(), t, t); // a panel stops recording when this grows old
    // the folders worked in, to start a new chat there later
    const data = load();
    const folders = [...new Set([...windows().map((w) => w.cwd).filter(Boolean), ...(data.folders ?? [])])].slice(0, 12);
    if (JSON.stringify(folders) !== JSON.stringify(data.folders ?? [])) save({ ...data, folders });
  }, 5000);
  return server;
}

// ---- on, off, and the way in ----

const tailscaleExe = () => [which('tailscale'), '/Applications/Tailscale.app/Contents/MacOS/Tailscale', process.env.ProgramFiles && path.join(process.env.ProgramFiles, 'Tailscale', 'tailscale.exe')]
  .find((f) => f && existsSync(f) && spawnSync(f, ['version'], { stdio: 'ignore', timeout: 10000 }).status === 0) ?? null;
/** This computer's name on the private network, or why there is none. */
export function network(exe = tailscaleExe()) {
  if (!exe) return { problem: 'missing' };
  const r = spawnSync(exe, ['status', '--json'], { encoding: 'utf8', timeout: 15000 });
  let s = {};
  try { s = JSON.parse(r.stdout); } catch { /* not running */ }
  const name = s.Self?.DNSName?.replace(/\.$/, '').toLowerCase();
  return s.BackendState === 'Running' && name ? { exe, name } : { exe, problem: 'off' };
}

function link(host) {
  const key = randomBytes(18).toString('base64url');
  const data = load();
  save({ ...data, pair: { hash: hash(key), until: now() + 600 } });
  // after the #, so that no server on the way ever sees it
  return `${host.startsWith('127.') ? 'http' : 'https'}://${host}/#k=${key}`;
}

export async function on({ viewOnly = false, host = '', port = PORT } = {}) {
  const net = host ? {} : network();
  const outside = host ? host.toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '') : net.name ? `${net.name}:${OUTSIDE}` : '';
  if (running() && load().viewOnly !== viewOnly) stopServer();
  save({ ...load(), hosts: outside ? [outside] : [], viewOnly, port });
  if (!running()) {
    spawn(process.execPath, [cli, 'remote', 'stay', `--port=${port}`, ...(viewOnly ? ['--view'] : [])], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
    for (let i = 0; i < 50 && !running(); i++) await new Promise((r) => setTimeout(r, 100));
    if (!running()) throw new Error(`Remote control did not start. Is something else using port ${port}? Try: limitrelay remote on --port=47616`);
  }
  let problem = net.problem;
  if (net.name) {
    const r = spawnSync(net.exe, ['serve', '--bg', `--https=${OUTSIDE}`, `http://127.0.0.1:${port}`], { encoding: 'utf8', timeout: 20000 });
    if (r.status !== 0) problem = `${r.stdout ?? ''}${r.stderr ?? ''}`.trim() || 'Tailscale did not answer.';
    else save({ ...load(), served: true });
  }
  return { url: outside && !problem ? link(outside) : null, local: `127.0.0.1:${port}`, problem };
}

function stopServer() {
  const { pid } = load();
  rmSync(flag(), { force: true });
  if (pid && alive(pid)) try { process.kill(pid); } catch { /* it leaves by itself when the flag is gone */ }
}

export function off() {
  const was = running();
  const data = load();
  stopServer();
  if (data.served) {
    const exe = tailscaleExe();
    if (exe) spawnSync(exe, ['serve', `--https=${OUTSIDE}`, 'off'], { stdio: 'ignore', timeout: 20000 });
  }
  if (existsSync(store())) save({ ...data, pid: null, pair: null, hosts: [], served: false });
  // nothing of a screen stays behind
  const dir = path.join(stateDir(), 'requests');
  if (existsSync(dir)) for (const f of readdirSync(dir)) if (/\.(out|keys)(\.new)?$/.test(f)) rmSync(path.join(dir, f), { force: true });
  return was ? 'Remote control is off. Your phone can no longer see this computer.' : 'Remote control was not on.';
}

const TAILSCALE = 'https://tailscale.com/download';
export async function command([what = 'on', which_] = [], { viewOnly = false, host = '', port = PORT } = {}) {
  if (what === 'off' || what === 'stop') return off();
  if (what === 'stay') { await stay({ port, viewOnly }); return null; }
  const { devices } = load();
  const list = devices.map((d, i) => `  ${i + 1}  ${d.name}  ·  added ${new Date(d.added * 1000).toLocaleDateString('en-GB')}  ·  last here ${new Date(d.seen * 1000).toLocaleString('en-GB')}`).join('\n') || '  none yet';
  if (what === 'devices') return `Phones that can control this computer\n${list}\n\nTake one out: limitrelay remote forget <number>, or all`;
  if (what === 'forget') {
    const keep = which_ === 'all' ? [] : devices.filter((_, i) => String(i + 1) !== which_);
    if (which_ !== 'all' && keep.length === devices.length) throw new Error('use: limitrelay remote forget <number>|all');
    save({ ...load(), devices: keep });
    return 'Done. It cannot get in any more.';
  }
  if (what === 'status') return `Remote control is ${running() ? `on${load().viewOnly ? ' (view only)' : ''}` : 'off'}.${running() && load().hosts[0] ? `\nAddress: https://${load().hosts[0]}/` : ''}\n\nPhones\n${list}`;
  if (what !== 'on') throw new Error('use: limitrelay remote [on|off|status|devices|forget <number>]');
  const { url, local, problem } = await on({ viewOnly, host, port });
  const open = windows().length;
  if (!url) {
    return [`Remote control is on, but only this computer can reach it: http://${local}/`, '',
      problem === 'missing' ? `To reach it from your phone, anywhere:\n  1. Install Tailscale here and on your phone, and sign in with the same account (free): ${TAILSCALE}\n  2. Run this again: limitrelay remote`
        : problem === 'off' ? 'Tailscale is installed but not connected. Open it, sign in, and run this again: limitrelay remote'
          : `Tailscale would not open the way in:\n${problem}\n\nAfter that, run this again: limitrelay remote`,
      '', 'Tailscale is a private network between your own devices. Your chats do not pass through LimitRelay.'].join('\n');
  }
  return [draw(url), '', 'Scan this with your phone, which needs Tailscale on and the same account.', `Or open: ${url}`, '',
    'The link works once, for ten minutes. For another phone, run this again.',
    viewOnly ? 'View only: phones can look, not type.' : 'Whoever has your unlocked phone can type into your AI chats. View only: limitrelay remote on --view',
    `${open ? `${open} open chat${open > 1 ? 's' : ''} will show up` : 'Chats show up'} when started through LimitRelay (claude, codex and so on, after setup).`,
    'Keep this computer on and awake. Turn it off: limitrelay remote off'].join('\n');
}

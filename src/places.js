// What a phone may ask of this computer's folders and pictures: see and make folders, to start a chat in any of them, and
// hand over a picture for a chat.
import { randomBytes } from 'node:crypto';
import { appendFileSync, closeSync, existsSync, mkdirSync, openSync, readSync, readdirSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { lookup } from 'node:dns';
import { BlockList, isIP } from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config, home, openUrl, stateDir } from './core.js';

const isFolder = (f) => { try { return statSync(f).isDirectory(); } catch { return false; } };
const wrong = (text) => Object.assign(new Error(text), { code: 400 });

/** Where to begin looking: the usual folders, and the disks. */
export function places() {
  const usual = ['', 'Desktop', 'Documents', 'Downloads', 'Projects', 'projects', 'Developer', 'dev', 'code', 'src'].map((n) => path.join(home(), n));
  const under = (dir) => { try { return readdirSync(dir).filter((n) => !n.startsWith('.')).map((n) => path.join(dir, n)); } catch { return []; } };
  const disks = process.platform === 'win32' ? [...'CDEFGHIJKLMNOPQRSTUVWXYZ'].map((l) => `${l}:\\`)
    : process.platform === 'darwin' ? under('/Volumes') : ['/', ...under('/mnt'), ...under(`/media/${process.env.USER ?? ''}`)];
  const seen = new Set();
  return [...usual, ...disks].filter((f) => {
    if (!isFolder(f)) return false;
    const s = statSync(f);
    const key = s.ino ? `${s.dev}:${s.ino}` : f; // "Projects" and "projects" are one folder on most Macs
    return !seen.has(key) && seen.add(key);
  }).map((f) => ({ name: f === home() ? 'Home' : path.basename(f) || f, path: f }));
}

const checked = (at) => {
  if (typeof at !== 'string' || !path.isAbsolute(at) || at.includes('\0')) throw wrong('no such folder');
  const f = path.resolve(at);
  if (!isFolder(f)) throw wrong('This folder is not there any more.');
  return f;
};
/** A folder a chat can be started in. */
export const folder = checked;

/** The folders in a folder. */
export function inside(at) {
  const f = checked(at);
  let all;
  try { all = readdirSync(f, { withFileTypes: true }); } catch { throw wrong('This computer does not let LimitRelay look in this folder.'); }
  const up = path.dirname(f);
  const folders = all.filter((e) => !/^[.$]/.test(e.name) && (e.isDirectory() || (e.isSymbolicLink() && isFolder(path.join(f, e.name)))))
    .map((e) => ({ name: e.name, path: path.join(f, e.name) })).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));
  return { at: f, name: f === home() ? 'Home' : path.basename(f) || f, up: up === f ? null : up, folders: folders.slice(0, 1000) };
}

export function make(at, name) {
  const f = checked(at);
  const n = String(name ?? '').trim();
  if (!n || n.length > 100 || /[\x00-\x1f/\\:*?"<>|]/.test(n) || /^\.+$|^[. ]|[. ]$/.test(n)) throw wrong('Choose another name: letters, numbers, spaces, - and _ are fine.');
  const made = path.join(f, n);
  if (existsSync(made)) throw wrong('There is a folder of that name already.');
  try { mkdirSync(made); } catch { throw wrong('This computer did not let LimitRelay make a folder here.'); }
  return inside(made);
}

// ---- links ----

const TO_READ = /\.(txt|md|markdown|log|csv|tsv|json|pdf|png|jpe?g|gif|webp|svg|heic|mp3|m4a|ogg|opus|wav|mp4|mov|webm|docx?|xlsx?|pptx?|rtf|html?)$/i;
/** The file or folder that a chat means by these words. */
function meant(t, cwd) {
  const no = () => wrong('This link cannot be opened.');
  if (!t || t.length > 8000 || /[\x00-\x1f]/.test(t)) throw no();
  let f = t;
  if (/^file:/i.test(t)) { try { f = fileURLToPath(t); } catch { throw no(); } } else if (/^[a-z][\w+.-]+:/i.test(t)) throw no();
  f = f.replace(/^~(?=[\\/]|$)/, () => home());
  if (/^[\\/]{2}/.test(f)) throw no(); // another computer's folder
  if (!path.isAbsolute(f) && !cwd) throw no();
  f = path.resolve(cwd || '/', f);
  if (!existsSync(f)) f = f.replace(/(#L\d+(-L?\d+)?|(:\d+){1,2})$/, '');
  if (!existsSync(f)) throw Object.assign(new Error('This file is not there.'), { code: 404 });
  return f;
}

const KEEPS = /(^|[\\/])\.(?!github([\\/]|$))[^\\/]|\.(pem|key|p12|pfx|keystore|jks|kdbx|lrp)$|(^|[\\/])(id_(rsa|dsa|ecdsa|ed25519)|credentials|secrets?)(\.\w+)?$/i;
const MADE_BY = /^.*?[\\/]\.(gemini[\\/]antigravity(-cli|-ide)?[\\/]brain[\\/][0-9a-f-]{36}|codex[\\/]generated_images)[\\/]/;
/** Whether an answer named this file: true, or the folder above it that was named; false when neither. */
export function spoken(turns, what, folder = false) {
  const said = (turns ?? []).filter(([who]) => who === 'assistant').map(([, t]) => t), t = String(what ?? '');
  if (!folder && t && said.some((s) => s.includes(t))) return true;
  if (/(^|[\\/])\.\.([\\/]|$)|%2e|%2f|%5c/i.test(t)) return false;
  const whole = (s, p) => { for (let i = s.indexOf(p); i >= 0; i = s.indexOf(p, i + 1)) if (/^[\\/]?($|[^\w.%@\\/-]|\.(\s|$))/.test(s.slice(i + p.length, i + p.length + 2))) return true; return false; };
  for (let p = t.replace(/[\\/]+$/, ''), first = true; /[\\/][^\\/]+[\\/][^\\/]/.test(p); p = p.replace(/[\\/]+[^\\/]*$/, ''), first = false) if ((folder || !first) && said.some((s) => whole(s, p))) return p;
  return false;
}
/** What is in a folder that an answer named, or in the chat's own: names and sizes. Hidden files and keys are left out. */
export function contents(target, cwd, named) {
  const at = allowed(target, cwd, named, true), all = [];
  for (const e of readdirSync(at, { withFileTypes: true })) { if (KEEPS.test(e.name) || e.name.startsWith('.')) continue; try { const s = statSync(path.join(at, e.name)); if (s.isDirectory() || s.isFile()) all.push({ name: e.name, dir: s.isDirectory(), size: s.isFile() ? s.size : 0, at: Math.round(s.mtimeMs / 1000) }); } catch { /* gone, or not ours to see */ } }
  all.sort((a, b) => b.dir - a.dir || a.name.localeCompare(b.name, undefined, { numeric: true }));
  return { name: path.basename(at), all: all.slice(0, 400), more: Math.max(0, all.length - 400) };
}
/** A piece of a file to share: one of the chat's own folder, or one that an answer named. Hidden files and keys stay here. */
export function allowed(target, cwd, named, folder = false) {
  const t = String(target ?? '').trim(), sent = /^sent:([0-9a-f]{18})$/.exec(t)?.[1];
  if (sent) { // one that you sent yourself
    const dir = path.join(stateDir(), 'files', sent), name = existsSync(dir) && readdirSync(dir)[0]; if (!name) throw Object.assign(new Error('This file is no longer here.'), { code: 404 });
    return path.join(dir, name);
  }
  if (t.startsWith('made:')) { // what the assistant made for you
    const at = realpathSync([process.env.LIMITRELAY_WORK, config().work].find((d) => d && existsSync(d)) ?? path.join(home(), 'LimitRelay')); let f; try { f = realpathSync(path.join(at, t.slice(5))); } catch { throw Object.assign(new Error('This file is no longer there. It was moved, renamed or deleted.'), { code: 404 }); }
    if (!f.startsWith(at + path.sep) || KEEPS.test(path.relative(at, f)) || !statSync(f).isFile()) throw wrong('This file cannot be shown.');
    return f;
  }
  const f = realpathSync(meant(t, cwd)), root = cwd && existsSync(cwd) ? realpathSync(cwd) : '', inFolder = root && root !== realpathSync(home()) && f.startsWith(root.replace(/[\\/]$/, '') + path.sep);
  // `named` can be a folder that the answer named: then only what is really in it, and never a folder that holds your whole home or disk
  const wide = (d) => { const mine = realpathSync(home()); return d === mine || mine.startsWith(d.replace(/[\\/]$/, '') + path.sep) || d.split(/[\\/]/).filter(Boolean).length < 3; };
  if (!inFolder && typeof named === 'string') { const top = realpathSync(meant(named, cwd)); if (wide(top) || !(f === top || f.startsWith(top.replace(/[\\/]$/, '') + path.sep))) named = false; }
  if (folder && f !== root && !inFolder && wide(f)) throw Object.assign(new Error('This folder holds too much to be shown here.'), { code: 403 });
  if (f === root && folder && root !== realpathSync(home())) return f;
  const own = MADE_BY.exec(f)?.[0]; // what an AI made and keeps in a hidden folder of its own
  if (!inFolder && !named) throw Object.assign(new Error('Only a file that the chat names can be shared.'), { code: 403 });
  if (KEEPS.test(inFolder ? path.relative(root, f) : own ? f.slice(own.length) : f)) throw Object.assign(new Error('This file can hold keys, so it is not shared from here.'), { code: 403 });
  if (folder) { if (statSync(f).isDirectory()) return f; throw wrong('This is not a folder.'); }
  if (!statSync(f).isFile()) throw wrong('This is a folder. Ask the AI to make a zip of it, then share that.');
  return f;
}
export function piece(target, cwd, named, at = 0) {
  const f = allowed(target, cwd, named), about = statSync(f);
  if (about.size > 100e6 && !playable(f)) throw wrong('This file is over 100 MB.');
  const from = Math.max(0, Math.min(about.size, Number(at) || 0)), data = Buffer.alloc(Math.min(3000000, about.size - from)), fd = openSync(f, 'r');
  try { return { size: about.size, data: data.subarray(0, readSync(fd, data, 0, data.length, from)) }; } finally { closeSync(fd); }
}

const PLAYS = { mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm', mp3: 'audio/mpeg', m4a: 'audio/mp4', ogg: 'audio/ogg', opus: 'audio/ogg', wav: 'audio/wav', aac: 'audio/aac', flac: 'audio/flac' };
/** What kind of film or sound a file is, by its name; undefined when it is neither. */
export const playable = (f) => PLAYS[path.extname(String(f).replace(/(:\d+){1,2}$/, '')).slice(1).toLowerCase()];
/** Plays a film or sound of this computer in a page: only the part the player asks for travels. `get(at)`: { size, data } from there. */
export async function stream(req, res, headers, name, get) {
  const type = playable(name); if (!type) throw wrong('This file cannot be played.');
  const [, a, b] = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '') ?? [], part = Boolean(a || b);
  let from = Number(a) || 0, p = await get(from);
  const { size } = p; let end = size - 1;
  if (part && !a) { from = Math.max(0, size - Number(b)); p = await get(from); } else if (b) end = Math.min(end, Number(b));
  if (part && (from >= size || end < from)) { res.writeHead(416, { ...headers, 'Content-Range': `bytes */${size}` }); return res.end(); }
  res.writeHead(part ? 206 : 200, { ...headers, 'Content-Type': type, 'Accept-Ranges': 'bytes', 'Content-Length': end - from + 1, ...(part ? { 'Content-Range': `bytes ${from}-${end}/${size}` } : {}) });
  let gone = false; res.on('close', () => { gone = true; });
  try {
    for (let at = from; at <= end && !gone;) {
      if (at > from) p = await get(at);
      if (!p.data.length || p.size !== size) return res.destroy(); // it changed on the way
      const data = p.data.subarray(0, end - at + 1); at += data.length;
      if (!res.write(data) && !gone) await new Promise((r) => { const on = () => { res.off('drain', on); res.off('close', on); r(); }; res.on('drain', on); res.on('close', on); });
    }
    res.end();
  } catch { res.destroy(); }
}

/** A web page that was made, shown in a frame that is shut off from this app: it has no way to its cookies, chats or files. */
export async function page(res, headers, get) {
  const parts = []; let at = 0, size = 1;
  while (at < size) { const p = await get(at); size = p.size; if (size > 20e6) throw wrong('This page is too large to show here.'); if (!p.data.length) break; parts.push(p.data); at += p.data.length; }
  res.writeHead(200, { ...headers, 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': "sandbox allow-scripts; default-src 'none'; script-src 'unsafe-inline' https:; style-src 'unsafe-inline' https:; img-src data: blob: https:; font-src data: https:; media-src data: blob: https:; connect-src 'none'; form-action 'none'; base-uri 'none'; frame-ancestors 'self'" });
  res.end(Buffer.concat(parts));
}

/** Opens what a chat names: an address in the browser of this computer, a file in its program. A file that could run is only shown in its folder. */
export function show(target, cwd = '') {
  const t = String(target ?? '').trim(), no = () => wrong('This link cannot be opened.'), dry = process.env.LIMITRELAY_NO_SHOW;
  if (!t || t.length > 8000 || /[\x00-\x1f]/.test(t)) throw no();
  if (/^https?:\/\//i.test(t)) {
    let u; try { u = new URL(t); } catch { throw no(); }
    if (!dry) openUrl(u.href);
    return { opened: u.host, how: 'browser' };
  }
  const f = meant(t, cwd);
  const plain = statSync(f).isDirectory() ? !path.extname(f) : TO_READ.test(f); // on a Mac a program is a folder too
  if (dry) return { opened: path.basename(f), how: plain ? 'file' : 'folder' };
  if (plain) openUrl(f);
  else {
    const [exe, args, more] = process.platform === 'darwin' ? ['/usr/bin/open', ['-R', f]] : process.platform === 'win32' ? ['explorer.exe', [`/select,"${f}"`], { windowsVerbatimArguments: true }] : ['xdg-open', [path.dirname(f)]];
    spawn(exe, args, { ...more, detached: true, stdio: 'ignore' }).on('error', () => {}).unref();
  }
  return { opened: path.basename(f), how: plain ? 'file' : 'folder' };
}

// ---- pictures ----

const pictures = () => path.join(stateDir(), 'pictures');
const KINDS = [['jpg', (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff], ['png', (b) => b.toString('latin1', 0, 8) === '\x89PNG\r\n\x1a\n'],
  ['gif', (b) => /^GIF8[79]a/.test(b.toString('latin1', 0, 6))], ['webp', (b) => b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP']];

// ---- the pictures of a page that you copied: the clipboard has only their addresses ----
const nearby = new BlockList();
for (const [at, bits] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.168.0.0', 16], ['224.0.0.0', 3]]) nearby.addSubnet(at, bits, 'ipv4');
for (const [at, bits] of [['::', 96], ['64:ff9b::', 96], ['64:ff9b:1::', 48], ['2002::', 16], ['fc00::', 7], ['fe80::', 10], ['fec0::', 10], ['ff00::', 8]]) nearby.addSubnet(at, bits, 'ipv6');
/** An address of this computer or of your own network: a page may not send us there. */
export const homely = (ip) => { const v4 = /^::ffff:([\d.]+)$/i.exec(ip)?.[1]; return v4 ? nearby.check(v4, 'ipv4') : /^::ffff:/i.test(ip) || !isIP(ip) || nearby.check(ip, isIP(ip) === 6 ? 'ipv6' : 'ipv4'); };
/** A drawing: <svg after the usual words before it, which are skipped one by one. */
function drawn(b) {
  let t = b.toString('utf8', 0, 3000).replace(/^\uFEFF/, '').trimStart();
  for (const [from, to] of [['<?xml', '>'], ['<!--', '-->'], ['<!DOCTYPE svg', '>'], ['<!--', '-->']]) while (t.toLowerCase().startsWith(from.toLowerCase())) { const end = t.indexOf(to, from.length); if (end < 0) return false; t = t.slice(end + to.length).trimStart(); }
  return /^<svg[\s>]/i.test(t);
}
const SHOWN = [...KINDS.map(([k, is]) => [k === 'jpg' ? 'image/jpeg' : `image/${k}`, is]), ['image/avif', (b) => /^ftypavi[fs]/.test(b.toString('latin1', 4, 12))], ['image/bmp', (b) => b.toString('latin1', 0, 2) === 'BM'], ['image/svg+xml', drawn]];
/** Fetches one picture from the open internet: without cookies, never from your own network, and only when it is a picture. `may` is for the tests. */
export async function fetched(address, { may = (ip) => !homely(ip), most = 10000000, wait = 12000 } = {}) {
  const none = () => wrong('This picture could not be copied.'), until = Date.now() + wait;
  let url; try { url = new URL(String(address).slice(0, 8000)); } catch { throw none(); }
  for (let hop = 0; hop < 5; hop++) {
    if (!/^https?:$/.test(url.protocol) || url.username || url.password) throw none();
    const literal = url.hostname.replace(/^\[|\]$/g, ''); if (isIP(literal) && !may(literal)) throw none(); // these are never looked up
    const { get } = await import(url.protocol === 'https:' ? 'node:https' : 'node:http');
    const got = await new Promise((ok, no) => {
      const r = get(url, { agent: false, headers: { Accept: 'image/*', 'User-Agent': 'Mozilla/5.0' }, lookup: (host, o, done) => lookup(host, { ...o, all: true }, (e, all) => { const good = (all ?? []).filter((a) => may(a.address)); if (e || !good.length || good.length !== all.length) return done(e ?? none()); return o.all ? done(null, good) : done(null, good[0].address, good[0].family); }) }, (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) { r.destroy(); return ok({ to: res.headers.location }); }
        if (res.statusCode !== 200) { r.destroy(); return no(none()); }
        const parts = []; let size = 0; res.on('data', (d) => { size += d.length; parts.push(d); if (size > most) { no(none()); r.destroy(); } }).on('end', () => ok({ data: Buffer.concat(parts) })).on('error', () => no(none()));
      });
      const late = setTimeout(() => { no(none()); r.destroy(); }, Math.max(1, until - Date.now())); r.on('error', () => no(none())).on('close', () => clearTimeout(late));
    });
    if (got.to) { try { url = new URL(got.to, url); } catch { throw none(); } continue; }
    const type = SHOWN.find(([, is]) => is(got.data))?.[0]; if (!type) throw none(); return { type, data: got.data.toString('base64') };
  }
  throw none();
}

/** Keeps a picture from the phone, and gives the name to ask for it by. */
export function keep(data) {
  const kind = KINDS.find(([, is]) => is(data))?.[0]; // by what it is, not by what it says it is
  if (!kind) throw wrong('This is not a picture that the AIs can read (JPEG, PNG, GIF or WebP).');
  mkdirSync(pictures(), { recursive: true, mode: 0o700 });
  const id = `${randomBytes(9).toString('hex')}.${kind}`;
  writeFileSync(path.join(pictures(), id), data, { mode: 0o600 });
  return id;
}

const given = () => path.join(stateDir(), 'files');
/** Any other file for the AI comes in pieces. It keeps its name, without what a terminal could stumble over. */
export function take({ id, name, at, data }) {
  const from = Number(at) || 0;
  if (id ? !/^[0-9a-f]{18}$/.test(id) : from !== 0) throw wrong('The file did not arrive. Attach it again.');
  if (from + data.length > 100e6) throw wrong('This file is over 100 MB.');
  const key = id || randomBytes(9).toString('hex'), dir = path.join(given(), key), clean = (String(name ?? '').split(/[\\/]/).pop().normalize('NFC').slice(-300).replace(/[^\p{L}\p{M}\p{N}._]+/gu, '-').replace(/-\./g, '.').replace(/^[-.]+/, '').slice(-90) || 'file');
  if (!id) mkdirSync(dir, { recursive: true, mode: 0o700 });
  const f = path.join(dir, id ? readdirSync(dir)[0] ?? clean : clean);
  if ((existsSync(f) ? statSync(f).size : 0) !== from) throw wrong('The file did not arrive. Attach it again.');
  appendFileSync(f, data, { mode: 0o600 });
  return { id: key };
}

/** Pasting the path of a picture is what the AIs take for attaching it. */
export function attached(ids) {
  return ids.map((id) => {
    const other = /^[0-9a-f]{18}$/.test(id) && existsSync(path.join(given(), id)), f = other ? path.join(given(), id, readdirSync(path.join(given(), id))[0] ?? '') : path.join(pictures(), String(id));
    if (!(other || /^[0-9a-f]{18}\.(jpg|png|gif|webp)$/.test(id)) || !existsSync(f)) throw wrong('A picture did not arrive. Attach it again.');
    const said = !/\s/.test(f) ? f : process.platform === 'win32' ? `"${f}"` : f.replace(/([\s\\'"()&])/g, '\\$1');
    return `\x1b[200~${said}\x1b[201~ `;
  }).join('');
}

/** A picture is needed while its chat goes on: a week is plenty. */
export function tidyPictures() {
  try {
    for (const n of readdirSync(pictures())) if (Date.now() - statSync(path.join(pictures(), n)).mtimeMs > 7 * 86400000) rmSync(path.join(pictures(), n), { force: true });
  } catch { /* none yet */ }
  try {
    for (const n of readdirSync(given())) if (/^[0-9a-f]{18}$/.test(n) && Date.now() - statSync(path.join(given(), n)).mtimeMs > 7 * 86400000) rmSync(path.join(given(), n), { recursive: true, force: true });
  } catch { /* none yet */ }
}

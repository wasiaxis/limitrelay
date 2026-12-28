// What a phone may ask of this computer's folders and pictures: see and make folders, to start a chat in any of them, and
// hand over a picture for a chat.
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { home, stateDir } from './core.js';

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

// ---- pictures ----

const pictures = () => path.join(stateDir(), 'pictures');
const KINDS = [['jpg', (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff], ['png', (b) => b.toString('latin1', 0, 8) === '\x89PNG\r\n\x1a\n'],
  ['gif', (b) => /^GIF8[79]a/.test(b.toString('latin1', 0, 6))], ['webp', (b) => b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP']];

/** Keeps a picture from the phone, and gives the name to ask for it by. */
export function keep(data) {
  const kind = KINDS.find(([, is]) => is(data))?.[0]; // by what it is, not by what it says it is
  if (!kind) throw wrong('This is not a picture that the AIs can read (JPEG, PNG, GIF or WebP).');
  mkdirSync(pictures(), { recursive: true, mode: 0o700 });
  const id = `${randomBytes(9).toString('hex')}.${kind}`;
  writeFileSync(path.join(pictures(), id), data, { mode: 0o600 });
  return id;
}

/** Pasting the path of a picture is what the AIs take for attaching it. */
export function attached(ids) {
  return ids.map((id) => {
    const f = path.join(pictures(), String(id));
    if (!/^[0-9a-f]{18}\.(jpg|png|gif|webp)$/.test(id) || !existsSync(f)) throw wrong('A picture did not arrive. Attach it again.');
    const said = !/\s/.test(f) ? f : process.platform === 'win32' ? `"${f}"` : f.replace(/([\s\\'"()&])/g, '\\$1');
    return `\x1b[200~${said}\x1b[201~ `;
  }).join('');
}

/** A picture is needed while its chat goes on: a week is plenty. */
export function tidyPictures() {
  try {
    for (const n of readdirSync(pictures())) if (Date.now() - statSync(path.join(pictures(), n)).mtimeMs > 7 * 86400000) rmSync(path.join(pictures(), n), { force: true });
  } catch { /* none yet */ }
}

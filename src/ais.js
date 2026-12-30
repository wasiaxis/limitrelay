// Every coding AI that can be used here, for the settings: those on this computer, with their version and their updates, and those that can be added.
import { execFile } from 'node:child_process';
import { realpathSync, statSync } from 'node:fs';
import path from 'node:path';
import * as accounts from './accounts.js';
import { config, now, readJson, setConfig, stateDir, which, writeJson } from './core.js';
import { catalog, tools as change, updateCommand } from './manage.js';
import { ready, startWords, TOOLS } from './run.js';
import { open } from './switch.js';
import { after } from './updates.js';

const agents = () => catalog().tools.filter((t) => !t.category);
const doing = new Map(); // what is being installed or updated now, or why it did not work
const file = () => path.join(stateDir(), 'ais.json'); // { seen: { id: { mark, v } }, newest: { id: v }, at }
const PACKAGE = /^(@[a-z0-9~][\w.~-]*\/)?[a-z0-9~][\w.~-]*$/, EVERY = 6 * 3600;
const run = (exe, args, timeout) => new Promise((done) => { const cmd = /\.(cmd|bat)$/i.test(exe); execFile(cmd ? `"${exe}"` : exe, args, { shell: cmd, timeout, windowsHide: true, maxBuffer: 1e7, env: { ...process.env, NO_COLOR: '1' } }, (e, out, err) => done({ e, out: String(out ?? ''), err: String(err ?? '') })).stdin?.end(); });
/** The version in what a program says about itself. */
export const versionIn = (said) => (/\bpublic (\d+(?:\.\d+)+)/.exec(said) ?? /\d+(?:\.\d+)+(?:-[a-z]+[.\d]*\d)?/i.exec(said) ?? [])[1] ?? /\d+(?:\.\d+)+(?:-[a-z]+[.\d]*\d)?/i.exec(said)?.[0] ?? '';
const markOf = (exe) => { try { const f = realpathSync(exe); return `${f}:${Math.round(statSync(f).mtimeMs)}`; } catch { return exe; } };

const mine = () => { const all = agents(), { custom } = config(); return [...all, ...Object.keys(custom).filter((id) => !all.some((t) => t.id === id)).map((id) => ({ id, name: custom[id].name, command: custom[id].command, about: 'Added by you' }))]; };
let looking = null;
/** Asks each AI here for its version, and npm's public list for the newest one. Only the names of the packages are sent. */
export function look(fresh = false, ask = fetch) {
  return looking ??= (async () => {
    const had = readJson(file(), {}), seen = {}, newest = { ...had.newest }, here = mine().filter((t) => which(t.command));
    const due = config().updates !== 'off' && (fresh || !(now() - had.at < EVERY));
    await Promise.all(here.map(async (t) => {
      const exe = which(t.command), mark = markOf(exe), old = had.seen?.[t.id];
      if (old?.mark === mark && old.v && !fresh) seen[t.id] = old; else { const r = await run(exe, ['--version'], 10000); seen[t.id] = { mark, v: versionIn(r.out || r.err) }; }
      if (due && t.npm) try { const r = await ask(`https://registry.npmjs.org/${t.npm.replaceAll('/', '%2F')}/latest`, { signal: AbortSignal.timeout(8000) }); if (r.ok) newest[t.id] = versionIn(String((await r.json()).version)); } catch { /* not reachable: what was known stays */ }
    }));
    writeJson(file(), { seen, newest, at: due ? now() : had.at ?? 0 });
  })().finally(() => { looking = null; });
}

let last = 0;
/** The same when the page is opened; it asks for the figures again and again while something is under way. */
export const glance = async () => { if (Date.now() - last < 60000) return; last = Date.now(); await look(); };
const byNpm = (how) => how?.[1]?.[0] === 'install';
const chats = (id) => open(id).length;
export function shown() {
  const { hidden, custom } = config(), { seen = {}, newest = {}, at = 0 } = readJson(file(), {});
  return { at, looking: Boolean(looking), ais: mine().map((t) => {
    const here = Boolean(which(t.command)), works = Boolean(TOOLS[t.id]), v = here ? seen[t.id]?.v ?? '' : '', how = here ? updateCommand(t) : null, to = v && after(newest[t.id], v) ? newest[t.id] : '';
    return { id: t.id, name: t.name, maker: t.maker ?? '', about: t.about ?? '', command: t.command, here, works, on: works && !hidden.includes(t.id), own: Boolean(custom[t.id]), v, to, can: Boolean(how), by: how?.[2] ?? '',
      accounts: here && accounts.TOOLS[t.id] ? accounts.names(t.id).length : 0, open: here ? chats(t.id) : 0, start: startWords(t.id).join(' '), login: t.login ?? '',
      npm: Boolean(t.npm), get: t.npm ? `npm install -g ${t.npm}` : t.run ?? '', site: t.site ?? (/^https:/.test(t.get ?? '') ? t.get : t.repo ? `https://github.com/${t.repo}` : ''), ...(doing.get(t.id) ?? {}) };
  }) };
}

const why = (r) => {
  if (/EACCES|EPERM/.test(r.err)) return 'This computer wants your password for it. Copy the command and run it in a terminal.';
  if (r.e?.killed) return 'It took too long and was stopped. Copy the command and run it in a terminal.';
  const line = `${r.err}\n${r.out}`.replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, '').split('\n').map((l) => l.replace(/^npm (error|ERR!)\s*/i, '').trim()).find((l) => l && !/^A complete log|^code |^npm warn/i.test(l)) ?? '';
  return `It did not finish. ${line.slice(0, 160)}`.trim();
};
async function work(id, what, exe, args) {
  doing.set(id, { busy: what });
  const r = await run(exe, args, 600000);
  if (r.e) doing.set(id, { said: why(r) }); else doing.delete(id);
  await look().catch(() => {});
}
/** Only packages of our own list, by their exact name; anything else is a command for you to run. */
function install(id) {
  const t = agents().find((x) => x.id === id);
  if (!t?.npm || !PACKAGE.test(t.npm)) throw new Error('This one is installed from its own site.');
  if (which(t.command) || doing.get(id)?.busy) return null;
  const npm = which('npm'); if (!npm) throw new Error('npm is needed: get Node.js from https://nodejs.org');
  return work(id, 'install', npm, ['install', '-g', t.npm]);
}
/** npm takes the old files away while a chat may still need them; an AI's own updater puts the new version beside the old one. */
function update(id) {
  const t = mine().find((x) => x.id === id), how = t && updateCommand(t);
  if (!how) throw new Error('Update it the way you installed it.');
  if (doing.get(id)?.busy) return null;
  if (byNpm(how) && chats(id)) throw new Error(`${t.name} has ${chats(id) === 1 ? 'an open chat' : `${chats(id)} open chats`}. Updating now could break ${chats(id) === 1 ? 'it' : 'them'}: close first, then update.`);
  return work(id, 'update', how[0], how[1]);
}
async function updateAll() { for (const a of shown().ais.filter((x) => x.to && x.can && !x.busy)) try { await update(a.id); } catch (e) { doing.set(a.id, { said: e.message }); } }

/** Words that go with every start of this AI, as in a terminal. A key does not belong here: this is an ordinary file. */
export function words(id, text) {
  const t = String(text ?? '').trim(), list = t ? t.match(/"[^"]*"|'[^']*'|\S+/g).map((w) => w.replace(/^(["'])(.*)\1$/, '$2')) : [];
  if (!TOOLS[id]) throw new Error('This AI is not used here yet.');
  if (t.length > 400 || /[\u0000-\u001f\u007f]/.test(t)) throw new Error('This is too long, or has signs that cannot be used.');
  if (list.some((w) => /(api[-_]?key|token|secret|password)/i.test(w) || /^(sk|ghp|gho|xai|AIza)[-_]?\w{16,}/.test(w))) throw new Error('Leave keys and passwords out: this is kept in an ordinary file. Sign in with the AI itself.');
  if (list.length && !list[0].startsWith('-')) throw new Error('Begin with an option, such as --model.');
  const { starts = {} } = config(), { [id]: _, ...rest } = starts; setConfig({ starts: list.length ? { ...rest, [id]: list } : rest });
}

export async function asked({ do: what, id, text }) {
  if (what === 'look') await look(true); else if (what === 'all') updateAll().catch(() => {});
  else {
    if (typeof id !== 'string' || !/^[\w.-]{1,40}$/.test(id)) throw new Error('Choose an AI.');
    if (what === 'install') install(id)?.catch(() => {}); else if (what === 'update') update(id)?.catch(() => {}); else if (what === 'words') words(id, text);
    else if (['show', 'hide', 'add', 'remove'].includes(what)) { change([what, id]); ready(); } else throw new Error('This cannot be done here.');
  }
  return shown();
}

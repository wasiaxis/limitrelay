import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';

export const home = () => homedir();
export const stateDir = () => process.env.LIMITRELAY_HOME || path.join(home(), '.limitrelay');
export const now = () => Date.now() / 1000;

export function readJson(file, fallback) {
  try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return fallback; }
}

export function writeJson(file, data, mode) {
  mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n', mode ? { mode } : {});
  // Windows refuses for the moment in which another of our processes has the file open
  for (let left = 40; ; left--) {
    try { return renameSync(tmp, file); } catch (e) {
      if (!left || !['EPERM', 'EACCES', 'EBUSY'].includes(e.code) || process.platform !== 'win32') { rmSync(tmp, { force: true }); throw e; }
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 10);
    }
  }
}

export function which(name) {
  const exts = process.platform === 'win32' ? ['.exe', '.cmd', '.bat'] : [''];
  for (const dir of (process.env.PATH || '').split(path.delimiter)) {
    for (const ext of exts) {
      const file = path.join(dir, name + ext);
      if (dir && existsSync(file)) return file;
    }
  }
  return null;
}

/** Starts a tool. Windows .cmd shims need a shell, so arguments are quoted for it. */
export function start(exe, args, opts = {}) {
  const shell = /\.(cmd|bat)$/i.test(exe);
  const quoted = shell ? args.map((x) => `"${String(x).replace(/"/g, '""')}"`) : args;
  return spawn(shell ? `"${exe}"` : exe, quoted, { shell, windowsHide: true, ...opts });
}

/** Runs a tool to the end and returns its stdout, or null if it cannot answer in time. */
export function run(exe, args, { timeout = 60000, cwd, env } = {}) {
  return new Promise((resolve) => {
    let out = '';
    let child;
    try { child = start(exe, args, { cwd, env, stdio: ['ignore', 'pipe', 'ignore'] }); } catch { return resolve(null); }
    const timer = setTimeout(() => { child.kill(); resolve(null); }, timeout);
    child.stdout.setEncoding('utf8').on('data', (d) => { out += d; });
    child.on('error', () => { clearTimeout(timer); resolve(null); });
    child.on('close', () => { clearTimeout(timer); resolve(out); });
  });
}

/** A window whose reset time has passed is empty again. */
export function current(w) {
  if (!w) return null;
  if (w.resets && w.resets < now()) return { pct: 0, resets: null };
  return { pct: w.pct, resets: w.resets ?? null };
}

const REPO = 'https://github.com/wasiaxis/limitrelay';
// sponsor stays empty until WasiAxis has a real sponsorship page; it shows everywhere once set
/** Name, contacts and footer: the maintainer changes them in this one file. */
export const BRAND = JSON.parse(readFileSync(new URL('./brand.json', import.meta.url), 'utf8'));
export const SUPPORT = { site: BRAND.site, repo: REPO, issues: `${REPO}/issues`, ideas: `${REPO}/issues/new?template=feature_request.md`, feedback: `${REPO}/issues/new?template=feedback.md&title=Feedback`, email: BRAND.email, whatsapp: BRAND.whatsapp, sponsor: `${REPO}/blob/main/SPONSORS.md`, supporters: `${REPO}/blob/main/SPONSORS.md#for-supporters` };
/** The line at the foot of the widget and its windows. Windows draws no flags, only their two letters. */
export function credit() {
  const win = process.platform === 'win32';
  const words = { ...BRAND, year: new Date().getFullYear(), version: JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version, love: win ? '♥' : '❤️', flag: win ? '' : BRAND.flag };
  return BRAND.footer.replace(/\{(\w+)\}/g, (all, key) => words[key] ?? all).trim();
}

/** In the browser this computer uses for links, where its owner is signed in. On Windows without a shell, which would take part of an address for a command. */
/** On a Mac a browser that runs hidden, for a program, is taken for the browser itself: what is opened then goes to it, and nobody sees anything.
 * The app that opens addresses, when such a one of it runs now. */
export function hiddenBrowser() {
  try {
    const all = execFileSync('/bin/ps', ['-Axo', 'command'], { encoding: 'utf8', maxBuffer: 2e7, timeout: 3000 }).split('\n').filter((l) => l.includes(' --headless')); if (!all.length) return null;
    const at = execFileSync('/usr/bin/osascript', ['-l', 'JavaScript', '-e', "ObjC.import('AppKit'); $.NSWorkspace.sharedWorkspace.URLForApplicationToOpenURL($.NSURL.URLWithString('https://example.com')).path.js"], { encoding: 'utf8', timeout: 5000 }).trim();
    return at.endsWith('.app') && all.some((l) => l.startsWith(`${at}/Contents/MacOS/`)) ? at : null;
  } catch { return null; }
}
export function openUrl(url) {
  const hidden = process.platform === 'darwin' && /^https?:/.test(url) && hiddenBrowser(); // a new start of it hands the address to the one with windows
  const [cmd, args] = hidden ? ['open', ['-n', '-a', hidden, '--args', url]] : process.platform === 'darwin' ? ['open', [url]] : process.platform === 'win32' ? ['rundll32.exe', ['url.dll,FileProtocolHandler', url]] : ['xdg-open', [url]];
  const child = spawn(cmd, args, { stdio: 'ignore', detached: true, windowsHide: true });
  child.on('error', () => {});
  child.unref();
}

export const accountsDir = () => path.join(stateDir(), 'accounts');
const VARS = { claude: ['CLAUDE_CONFIG_DIR', '.claude'], codex: ['CODEX_HOME', '.codex'] };

/** The tool's own folder, also when this process runs inside one of our extra accounts. */
export function mainDir(tool) {
  const [name, dir] = VARS[tool];
  const set = process.env[name];
  return set && !path.resolve(set).startsWith(path.resolve(accountsDir())) ? set : path.join(home(), dir);
}

export const DEFAULTS = {
  theme: 'default', listen: '', listenVoice: 'woman', listenSpeed: 1, listenHow: 'simple', warn: 70, crit: 90, sound: true, offer: 50, cap5h: 97, capweek: 98, auto: 'off', notify: true, alerts: 'all', bar: true, tips: true, goodbye: true, keep: true, opens: 'app', updates: 'notify', counts: false, phoneApps: false, webhook: '', panel: 'full', clock: '12', hidden: [], custom: {}, starts: {}, picks: {}, stars: [], status: true, checkpoint: true, teamDir: '', teamName: '',
  order: ['claude', 'codex', 'antigravity', 'opencode', 'copilot', 'cursor', 'qwen', 'kimi', 'pi'],
};
const configFile = () => path.join(stateDir(), 'config.json');
export function config() {
  const { cap, ...mine } = readJson(configFile(), {});
  return { ...DEFAULTS, ...(cap ? { cap5h: cap, capweek: cap } : {}), ...mine }; // `cap` is the one setting older versions had
}
export const setConfig = (patch) => writeJson(configFile(), { ...readJson(configFile(), {}), ...patch });
export const unsetConfig = (key) => { const { [key]: _, ...rest } = readJson(configFile(), {}); writeJson(configFile(), rest); };
export const resetConfig = () => writeJson(configFile(), {});

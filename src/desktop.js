// The desktop apps, one window per account. Each extra account gets a data folder of its own, which the app
// is told to use: no login is copied or moved, the app is not changed, and the normal window stays as it was.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import * as accounts from './accounts.js';
import { home, readJson, stateDir, writeJson } from './core.js';

// tool: the accounts it shares with the terminal; variable: where its coding part keeps that login
export const APPS = {
  claude: { title: 'Claude', tool: 'claude', variable: 'CLAUDE_CONFIG_DIR', mac: 'Claude.app', win: ['AnthropicClaude', 'claude.exe'] },
  codex: { title: 'ChatGPT', tool: 'codex', variable: 'CODEX_HOME', mac: 'ChatGPT.app', needs: 'Contents/Frameworks/Codex Framework.framework' },
  antigravity: { title: 'Antigravity', mac: 'Antigravity.app', win: ['Programs', 'Antigravity', 'Antigravity.exe'] },
};

const own = () => path.join(stateDir(), 'desktop.json');

/** Where the app is installed, or null. */
export function find(id, platform = process.platform) {
  const app = APPS[id];
  if (!app) return null;
  if (platform === 'darwin') {
    const places = process.env.LIMITRELAY_APPS ? [process.env.LIMITRELAY_APPS] : ['/Applications', path.join(home(), 'Applications')];
    return places.map((d) => path.join(d, app.mac))
      .find((p) => existsSync(p) && (!app.needs || existsSync(path.join(p, app.needs)))) ?? null;
  }
  if (platform === 'win32' && app.win && process.env.LOCALAPPDATA && !process.env.LIMITRELAY_APPS) {
    const exe = path.join(process.env.LOCALAPPDATA, ...app.win);
    return existsSync(exe) ? exe : null;
  }
  return null;
}

/** Claude and ChatGPT use your terminal accounts; Antigravity keeps its own list. */
export const profiles = (id) => (APPS[id].tool ? accounts.names(APPS[id].tool) : ['main', ...(readJson(own(), {})[id] ?? [])]);
export const label = (id, name) => (APPS[id].tool ? accounts.label(APPS[id].tool, name) : name);

/** Whether that account's window is up, from `ps -axo command=`. The usual one has no data folder of ours. */
export const running = (list, app, data) => list.split('\n').some((line) => line.startsWith(`${app}/Contents/MacOS/`)
  && (data ? `${line} `.includes(`--user-data-dir=${data} `) : !line.includes('--user-data-dir=')));

/** The apps on this computer and their accounts: which windows are open, signed in, and as whom. */
export function installed() {
  const found = Object.keys(APPS).map((id) => [id, find(id)]).filter(([, app]) => app);
  const list = found.length && process.platform === 'darwin' ? spawnSync('ps', ['-axo', 'command='], { encoding: 'utf8' }).stdout ?? '' : '';
  return found.map(([id, app]) => {
    const { title, tool } = APPS[id];
    return {
      id, title, tool: tool ?? null, extra: !tool,
      profiles: profiles(id).map((name) => {
        // only ChatGPT's window signs in with the login we can read; Claude's has one of its own
        const email = tool === 'codex' ? accounts.email(tool, name) : '';
        return { name, label: label(id, name), email, ready: tool === 'codex' ? Boolean(email) : !fresh(id, name), open: running(list, app, name === 'main' ? null : dataDir(id, name)) };
      }),
    };
  });
}

export function add(id, raw) {
  const name = String(raw ?? '').toLowerCase().replace(/[^a-z0-9_-]/g, '');
  if (!APPS[id] || !name || name === 'main') throw new Error('use: limitrelay app add antigravity <short name, not "main">');
  if (APPS[id].tool) return accounts.create(APPS[id].tool, name);
  const saved = readJson(own(), {});
  if (!profiles(id).includes(name)) writeJson(own(), { ...saved, [id]: [...(saved[id] ?? []), name] });
  return name;
}

/** The folder that holds this account's login to the app. It follows the account's folder, so a rename keeps it. */
export const dataDir = (id, name) => path.join(stateDir(), 'desktop', APPS[id].tool ? path.basename(accounts.folder(APPS[id].tool, name)) : `${id}-${name}`);

/** How to start it: program, arguments, and the variables only this window gets. */
export function command(id, name, { platform = process.platform, app = find(id, platform) } = {}) {
  const env = {};
  const args = [];
  if (name !== 'main') {
    const data = dataDir(id, name);
    args.push(`--user-data-dir=${data}`);
    const { tool, variable } = APPS[id];
    if (tool) env[variable] = accounts.folder(tool, name);
    if (tool === 'codex') env.CODEX_ELECTRON_USER_DATA_PATH = data;
  }
  if (platform !== 'darwin') return { cmd: app, args, env };
  // -n: a window of its own; the app itself brings it forward when that account is already open
  return { cmd: '/usr/bin/open', args: ['-n', '-a', app, ...Object.entries(env).flatMap(([k, v]) => ['--env', `${k}=${v}`]), ...(args.length ? ['--args', ...args] : [])], env };
}

/** Never opened on this account before: it will ask to sign in. */
export const fresh = (id, name) => name !== 'main' && !existsSync(dataDir(id, name));

export function open(id, name) {
  if (!APPS[id] || !profiles(id).includes(name)) throw new Error(`no ${APPS[id]?.title ?? id} account called "${name}"`);
  const app = find(id);
  if (!app) throw new Error(`the ${APPS[id].title} desktop app was not found on this computer`);
  if (name !== 'main') {
    if (APPS[id].tool) accounts.share(APPS[id].tool, name);
    mkdirSync(dataDir(id, name), { recursive: true, mode: 0o700 });
  }
  const { cmd, args, env } = command(id, name, { app });
  const child = spawn(cmd, args, { detached: true, stdio: 'ignore', env: { ...process.env, ...env } });
  child.on('error', () => {});
  child.unref();
  return true;
}

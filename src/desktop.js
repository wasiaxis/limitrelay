// The desktop apps, one window per account. Each extra account gets a data folder of its own, which the app
// is told to use: no login is copied or moved, the app is not changed, and the normal window stays as it was.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, renameSync, rmSync } from 'node:fs';
import path from 'node:path';
import * as accounts from './accounts.js';
import { home, readJson, stateDir, writeJson } from './core.js';
import * as usual from './profiles.js';

// store: the name Windows gives the app when it came as a package (from the Store, or a newer installer)
// tool: the accounts it shares with the terminal; variable: where its coding part keeps that login
export const APPS = {
  claude: { title: 'Claude', tool: 'claude', variable: 'CLAUDE_CONFIG_DIR', mac: 'Claude.app', win: [['AnthropicClaude', 'claude.exe'], ['Programs', 'claude-desktop', 'Claude.exe']], store: 'Claude_pzs8sxrjxfjjc', get: 'https://claude.com/download' },
  codex: { title: 'ChatGPT', tool: 'codex', variable: 'CODEX_HOME', mac: 'ChatGPT.app', needs: 'Contents/Frameworks/Codex Framework.framework', store: 'OpenAI.Codex_2p2nqsd0c76g0', get: 'https://chatgpt.com/download' },
  antigravity: { title: 'Antigravity', mac: 'Antigravity.app', win: [['Programs', 'Antigravity', 'Antigravity.exe']], get: 'https://antigravity.google/download' },
  cursor: { title: 'Cursor', mac: 'Cursor.app', win: [['Programs', 'cursor', 'Cursor.exe']], get: 'https://cursor.com/download' },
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
  if (platform === 'win32' && process.env.LOCALAPPDATA && !process.env.LIMITRELAY_APPS) {
    const exe = (app.win ?? []).map((p) => path.join(process.env.LOCALAPPDATA, ...p)).find((p) => existsSync(p));
    // a package lives in a folder nobody may list, but Windows keeps one for its data under this name
    return exe ?? (app.store && existsSync(path.join(process.env.LOCALAPPDATA, 'Packages', app.store)) ? `${PACKAGE}${app.store}` : null);
  }
  return null;
}
const PACKAGE = 'package:';

/** The apps we know that are not on this computer, with where to get them. */
export const missing = (platform = process.platform) => (['darwin', 'win32'].includes(platform) ? Object.keys(APPS).filter((id) => !find(id, platform)).map((id) => ({ id, title: APPS[id].title, url: APPS[id].get })) : []);

/** Claude and ChatGPT use your terminal accounts; Antigravity keeps its own list. */
export const profiles = (id) => (APPS[id].tool ? accounts.names(APPS[id].tool) : ['main', ...(readJson(own(), {})[id] ?? [])]);
export const label = (id, name) => (APPS[id].tool ? accounts.label(APPS[id].tool, name) : (name === 'main' && usual.label(id, 'main')) || name);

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
  if (!APPS[id] || !name || name === 'main') throw new Error('use: limitrelay app add claude|chatgpt|antigravity|cursor <short name, not "main">');
  if (APPS[id].tool) return accounts.create(APPS[id].tool, name);
  const saved = readJson(own(), {});
  if (!profiles(id).includes(name)) writeJson(own(), { ...saved, [id]: [...(saved[id] ?? []), name] });
  return name;
}

const ownNames = (id, name) => {
  const all = readJson(own(), {});
  if (!APPS[id] || APPS[id].tool || !all[id]?.includes(name)) throw new Error(`no extra ${APPS[id]?.title ?? id} account called "${name}"`);
  return all;
};
// moving the folder fails while its window is open, before anything has been touched
function move(id, from, to) {
  if (!existsSync(from)) return;
  try { renameSync(from, to); } catch { throw new Error(`Close the ${APPS[id].title} window of this account first.`); }
}

/** A new name for an account of an app that keeps its own list; its sign-in comes along. */
export function rename(id, name, raw) {
  // the usual window has no folder of ours: only the name shown changes
  if (name === 'main' && APPS[id] && !APPS[id].tool) {
    usual.rename(id, name, raw); // one sign-in with the terminal, so one name
    return usual.label(id, name);
  }
  const all = ownNames(id, name);
  const to = String(raw ?? '').toLowerCase().replace(/[^a-z0-9_-]/g, '');
  if (!to || to === 'main' || (to !== name && profiles(id).includes(to))) throw new Error('Use a short name that is not taken, and not "main".');
  if (to === name) return to;
  move(id, dataDir(id, name), dataDir(id, to));
  writeJson(own(), { ...all, [id]: all[id].map((n) => (n === name ? to : n)) });
  return to;
}

export function remove(id, name) {
  const all = ownNames(id, name);
  const gone = `${dataDir(id, name)}.removed`;
  rmSync(gone, { recursive: true, force: true });
  move(id, dataDir(id, name), gone);
  writeJson(own(), { ...all, [id]: all[id].filter((n) => n !== name) });
  rmSync(gone, { recursive: true, force: true });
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
  if (app?.startsWith(PACKAGE)) return { cmd: 'powershell.exe', args: ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded(packaged(app.slice(PACKAGE.length), args, env))], env: {}, wait: true };
  if (platform !== 'darwin') return { cmd: app, args, env };
  // -n: a window of its own; the app itself brings it forward when that account is already open
  return { cmd: '/usr/bin/open', args: ['-n', '-a', app, ...Object.entries(env).flatMap(([k, v]) => ['--env', `${k}=${v}`]), ...(args.length ? ['--args', ...args] : [])], env };
}

const encoded = (script) => Buffer.from(script, 'utf16le').toString('base64');
const ps = (t) => `'${t.replace(/'/g, "''")}'`;
/** Opens an app that Windows installed as a package. Another account needs its own folder, so it is started inside the package. */
export function packaged(family, args, env) {
  const find = [`$ErrorActionPreference = 'Stop'`, `$p = Get-AppxPackage | Where-Object { $_.PackageFamilyName -eq ${ps(family)} } | Select-Object -First 1`,
    `if (-not $p) { throw 'Windows does not list this app as installed.' }`, '$a = @((Get-AppxPackageManifest $p).Package.Applications.Application)[0]'];
  if (!args.length) return [...find, `Start-Process explorer.exe "shell:AppsFolder\\${family}!$($a.Id)"`].join('\n');
  const inner = [...Object.entries(env).map(([k, v]) => `$env:${k} = ${ps(v)}`), `Start-Process -FilePath $exe -ArgumentList ${args.map((a) => ps(`"${a}"`)).join(', ')}`].join('\n');
  return [...find, `$inner = "\`$exe = '" + (Join-Path $p.InstallLocation $a.Executable).Replace("'", "''") + "'\`n" + ${ps(inner)}`,
    '$code = [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($inner))',
    `Invoke-CommandInDesktopPackage -PackageFamilyName ${ps(family)} -AppId $a.Id -Command 'powershell.exe' -Args "-NoProfile -WindowStyle Hidden -EncodedCommand $code" -PreventBreakaway`].join('\n');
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
  const { cmd, args, env, wait } = command(id, name, { app });
  if (wait) {
    const r = spawnSync(cmd, args, { encoding: 'utf8', windowsHide: true, timeout: 60000 });
    if (r.status !== 0) throw new Error(`Windows did not open ${APPS[id].title}${name === 'main' ? '' : ' with a second account'}.\n\n${(r.stderr || r.error?.message || '').replace(/#< CLIXML[\s\S]*/, '').trim().split('\n')[0]}`.trim());
    return true;
  }
  const child = spawn(cmd, args, { detached: true, stdio: 'ignore', env: { ...process.env, ...env } });
  child.on('error', () => {});
  child.unref();
  return true;
}

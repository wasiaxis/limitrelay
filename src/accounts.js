// More than one login per tool, sharing one history: an extra account is a folder holding only its own login.
// Everything else is linked to the main folder, so resuming on the other account continues the same conversation.
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, linkSync, lstatSync, mkdirSync, readdirSync, rmSync, statSync, symlinkSync } from 'node:fs';
import path from 'node:path';
import { accountsDir, home, mainDir, readJson, run, stateDir, which, writeJson } from './core.js';

export const TOOLS = {
  claude: {
    variable: 'CLAUDE_CONFIG_DIR', login: ['auth', 'login'], sharedDirs: ['projects', 'file-history', 'plans', 'skills', 'agents', 'plugins'],
    private: ['.credentials.json', '.claude.json', 'backups', 'daemon', 'jobs', 'sessions', 'ide', 'spares', 'state', 'session-env', 'cache', 'telemetry', 'debug', 'stats-cache.json', 'mcp-needs-auth-cache.json'],
  },
  codex: {
    variable: 'CODEX_HOME', login: ['login'], sharedDirs: ['sessions', 'skills', 'rules'],
    private: ['auth.json', '.tmp', 'tmp', 'ipc', 'app-server-control', 'app-server-daemon', 'cache', 'mcp-oauth-locks', 'process_manager', 'thread-writer-locks'],
  },
};

const registry = () => path.join(stateDir(), 'accounts.json');
const load = () => readJson(registry(), {});

export const names = (tool) => ['main', ...(load()[tool]?.list ?? [])];
export const folder = (tool, name) => (name === 'main' ? mainDir(tool) : path.join(accountsDir(), `${tool}-${name}`));

export function selected(tool) {
  const n = load()[tool]?.current ?? 'main';
  return names(tool).includes(n) ? n : 'main';
}

/** The account this process is signed in to when it runs inside a chat; otherwise the selected one. */
export function current(tool) {
  if (!TOOLS[tool]) return 'main';
  const dir = process.env[TOOLS[tool].variable];
  if (dir) return names(tool).find((n) => path.resolve(folder(tool, n)) === path.resolve(dir)) ?? 'main';
  if (tool === 'claude' && process.env.CLAUDECODE) return 'main';
  return selected(tool);
}

/** A process environment signed in to that account. */
export function env(tool, name = selected(tool)) {
  const e = { ...process.env };
  if (!TOOLS[tool]) return e;
  if (name === 'main') {
    if (e[TOOLS[tool].variable] && path.resolve(e[TOOLS[tool].variable]) !== path.resolve(mainDir(tool))) delete e[TOOLS[tool].variable];
  } else e[TOOLS[tool].variable] = folder(tool, name);
  return e;
}

function link(src, dst) {
  try { lstatSync(dst); return; } catch { /* not there yet */ }
  if (process.platform !== 'win32') symlinkSync(src, dst);
  else if (statSync(src).isDirectory()) symlinkSync(src, dst, 'junction'); // junctions and hard links need no admin rights
  else try { linkSync(src, dst); } catch { copyFileSync(src, dst); }
}

/** (Re)links everything except the login into the account folder. */
export function share(tool, name) {
  if (name === 'main') return;
  const t = TOOLS[tool];
  const main = mainDir(tool);
  const dir = folder(tool, name);
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  for (const s of t.sharedDirs) mkdirSync(path.join(main, s), { recursive: true });
  for (const f of readdirSync(main)) {
    if (t.private.includes(f) || /\.lock$|-wal$|-shm$/.test(f)) continue;
    if (process.platform === 'win32' && /\.sqlite$/.test(f)) continue; // a hard-linked database can be damaged
    link(path.join(main, f), path.join(dir, f));
  }
  if (tool !== 'claude') return;
  // connectors and folder trust live in .claude.json, which also holds the login: copy only those keys
  const out = path.join(dir, '.claude.json');
  if (existsSync(out)) return;
  const own = process.env.CLAUDE_CONFIG_DIR && main === process.env.CLAUDE_CONFIG_DIR ? main : home();
  const m = readJson(path.join(own, '.claude.json'), {});
  writeJson(out, { mcpServers: m.mcpServers ?? {}, projects: m.projects ?? {}, hasCompletedOnboarding: true, theme: m.theme ?? 'dark' });
}

/** Who is signed in, or null. Shown on screen only, never stored. */
export async function who(tool, name) {
  const exe = which(tool);
  if (!exe) return null;
  if (tool === 'claude') {
    const out = await run(exe, ['auth', 'status'], { env: env(tool, name) });
    try {
      const d = JSON.parse(out);
      return d.loggedIn ? `${d.email ?? 'signed in'} (${d.subscriptionType ?? '?'})` : null;
    } catch { return null; }
  }
  const r = spawnSync(exe, ['login', 'status'], { env: env(tool, name), encoding: 'utf8', timeout: 60000, shell: /\.(cmd|bat)$/i.test(exe) });
  const out = `${r.stdout ?? ''}${r.stderr ?? ''}`.trim();
  return r.status === 0 && out && !/not logged in/i.test(out) ? out.split('\n').pop() : null;
}

export function create(tool, raw) {
  const name = String(raw ?? '').toLowerCase().replace(/[^a-z0-9_-]/g, '');
  if (!TOOLS[tool] || !name || name === 'main') throw new Error('use: limitrelay account add claude|codex <short name, not "main">');
  const d = load();
  d[tool] ??= {};
  d[tool].list ??= [];
  if (!d[tool].list.includes(name)) d[tool].list.push(name);
  writeJson(registry(), d);
  share(tool, name);
  return name;
}

export async function add(tool, raw) {
  const name = create(tool, raw);
  if (await who(tool, name)) return `${tool} "${name}" is already signed in.`;
  console.log(`Signing in ${tool} "${name}". In the browser choose the OTHER account (sign out there first if it opens the one you already use).`);
  const exe = which(tool);
  if (!exe) throw new Error(`${tool} is not installed`);
  spawnSync(exe, TOOLS[tool].login, { stdio: 'inherit', env: env(tool, name), shell: /\.(cmd|bat)$/i.test(exe) });
  const signed = await who(tool, name);
  return signed ? `Signed in: ${signed}. Check your provider's terms before using a second account to get around limits.` : 'Not signed in yet; run the same command again.';
}

export function use(tool, name) {
  if (!TOOLS[tool] || !names(tool).includes(name)) throw new Error(`no ${tool} account called "${name}" (have: ${TOOLS[tool] ? names(tool).join(', ') : 'claude and codex only'})`);
  share(tool, name);
  const d = load();
  d[tool] = { list: [], ...d[tool], current: name };
  writeJson(registry(), d);
}

/** Forgets the account and deletes its folder; links are removed, what they point to stays. */
export function remove(tool, name) {
  if (name === 'main' || !names(tool).includes(name)) throw new Error(`no extra ${tool} account called "${name}"`);
  const dir = folder(tool, name);
  if (existsSync(dir)) {
    for (const f of readdirSync(dir)) rmSync(path.join(dir, f), { recursive: !lstatSync(path.join(dir, f)).isSymbolicLink(), force: true });
    rmSync(dir, { recursive: true, force: true });
  }
  const d = load();
  d[tool].list = d[tool].list.filter((n) => n !== name);
  if (d[tool].current === name) d[tool].current = 'main';
  writeJson(registry(), d);
}

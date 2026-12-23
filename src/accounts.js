// More than one login per tool, sharing one history: an extra account is a folder holding only its own login.
// Everything else is linked to the main folder, so resuming on the other account continues the same conversation.
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, linkSync, lstatSync, mkdirSync, readdirSync, renameSync, rmSync, statSync, symlinkSync } from 'node:fs';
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
// a renamed account keeps its folder: Claude ties the saved login to the folder's path
const slug = (tool, name) => load()[tool]?.dirs?.[name] ?? name;
export const folder = (tool, name) => (name === 'main' ? mainDir(tool) : path.join(accountsDir(), `${tool}-${slug(tool, name)}`));

export function selected(tool) {
  const n = load()[tool]?.current ?? 'main';
  return names(tool).includes(n) ? n : 'main';
}

/** What an account is called on screen. "main" can be given a name of your own; inside it stays "main". */
export const label = (tool, name) => (name === 'main' ? (load()[tool]?.mainName ?? 'main') : name);
export const idOf = (tool, text) => names(tool).find((n) => n === text || label(tool, n) === text) ?? text;

/** The account tied to this folder or one above it. */
export function pinned(tool, cwd = process.cwd()) {
  const pins = load()[tool]?.pins ?? {};
  for (let dir = path.resolve(cwd); ; dir = path.dirname(dir)) {
    if (names(tool).includes(pins[dir])) return pins[dir];
    if (path.dirname(dir) === dir) return null;
  }
}

/** What a new window in this folder uses. */
export const chosen = (tool, cwd) => pinned(tool, cwd) ?? selected(tool);

/** Ties a folder to an account; no name unties it. */
export function pin(tool, name, cwd = process.cwd()) {
  if (!TOOLS[tool] || (name && !names(tool).includes(name))) throw new Error(`no ${tool} account called "${name}"`);
  const d = load();
  d[tool] = { list: [], ...d[tool] };
  d[tool].pins = { ...d[tool].pins };
  if (name) d[tool].pins[path.resolve(cwd)] = name;
  else delete d[tool].pins[path.resolve(cwd)];
  writeJson(registry(), d);
  if (name) share(tool, name);
}

export const pins = (tool) => Object.entries(load()[tool]?.pins ?? {});

/** The account this process is signed in to when it runs inside a chat; otherwise the one for this folder. */
export function current(tool) {
  if (!TOOLS[tool]) return 'main';
  // set by the LimitRelay window this runs in, which may differ from what new windows use
  // the name is taken from our own list, never passed through from the environment
  const mine = process.env.LIMITRELAY_TOOL === tool && names(tool).find((n) => n === process.env.LIMITRELAY_ACCOUNT);
  if (mine) return mine;
  const dir = process.env[TOOLS[tool].variable];
  if (dir) return names(tool).find((n) => path.resolve(folder(tool, n)) === path.resolve(dir)) ?? 'main';
  if (tool === 'claude' && process.env.CLAUDECODE) return 'main';
  return chosen(tool);
}

/** For code a chat itself runs, such as its status line: an extra account always sets the folder variable, so
 *  without it the chat is on main, whatever new windows use. */
export function inside(tool) {
  const dir = process.env[TOOLS[tool].variable];
  return dir ? (names(tool).find((n) => path.resolve(folder(tool, n)) === path.resolve(dir)) ?? 'main') : 'main';
}

/** For what belongs to the desktop rather than to one chat or window, such as the widget: forget which session
 *  happened to start it, so it says what a new window would use. A folder you set yourself is kept. */
export function outside() {
  for (const k of ['CLAUDECODE', 'LIMITRELAY_TOOL', 'LIMITRELAY_ACCOUNT', 'LIMITRELAY_SUPERVISOR']) delete process.env[k];
  for (const { variable } of Object.values(TOOLS)) {
    const dir = process.env[variable];
    if (dir && path.resolve(dir).startsWith(path.resolve(accountsDir()) + path.sep)) delete process.env[variable];
  }
  process.chdir(home()); // and not the account tied to whichever project it was started in
  // started at login it gets the system's short PATH, which misses where the tools are usually installed
  if (process.platform !== 'win32') {
    const usual = ['.local/bin', '.opencode/bin', '.npm-global/bin', '.bun/bin', '.cargo/bin'].map((d) => path.join(home(), d))
      .concat('/opt/homebrew/bin', '/usr/local/bin', path.dirname(process.execPath));
    const have = (process.env.PATH ?? '').split(path.delimiter);
    process.env.PATH = have.concat(usual.filter((d) => !have.includes(d))).join(path.delimiter);
  }
}

/** A process environment signed in to that account. */
export function env(tool, name = chosen(tool)) {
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

// What each tool saved about the login in a folder: the email, and a key for comparing. Never stored by us.
// Kept as two functions: only Codex's is ever used to say who is signed in.
function claudeSaved(name) {
  const own = process.env.CLAUDE_CONFIG_DIR && mainDir('claude') === process.env.CLAUDE_CONFIG_DIR ? mainDir('claude') : home();
  const a = readJson(path.join(name === 'main' ? own : folder('claude', name), '.claude.json'), {}).oauthAccount;
  return a?.accountUuid ? { email: a.emailAddress ?? '', key: `${a.accountUuid} ${a.organizationUuid}` } : null;
}

function codexSaved(name) {
  try {
    const claims = JSON.parse(Buffer.from(readJson(path.join(folder('codex', name), 'auth.json'), {}).tokens.id_token.split('.')[1], 'base64url'));
    const about = claims['https://api.openai.com/auth'] ?? {};
    return claims.email && about.chatgpt_account_id ? { email: claims.email, plan: about.chatgpt_plan_type ?? '', key: `${claims.email} ${about.chatgpt_account_id}` } : null;
  } catch { return null; }
}

const saved = (tool, name) => (tool === 'claude' ? claudeSaved(name) : codexSaved(name));

/** The email an account is signed in with, or ''. For showing on screen. */
export const email = (tool, name) => (TOOLS[tool] && saved(tool, name)?.email) || '';

/** Another account signed in to the very same login, or null. */
export function twin(tool, name) {
  const mine = TOOLS[tool] && saved(tool, name)?.key;
  return (mine && names(tool).find((n) => n !== name && saved(tool, n)?.key === mine)) || null;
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
  if (r.status !== 0 || !out || /not logged in/i.test(out)) return null;
  // Codex only says that someone is signed in; the email is what tells two accounts apart
  const me = codexSaved(name);
  return me ? `${me.email}${me.plan ? ` (${me.plan})` : ''}` : out.split('\n').pop();
}

export function create(tool, raw) {
  const name = String(raw ?? '').toLowerCase().replace(/[^a-z0-9_-]/g, '');
  if (!TOOLS[tool] || !name || name === 'main' || name === label(tool, 'main')) throw new Error('use: limitrelay account add claude|codex <short name, not "main">');
  const d = load();
  d[tool] ??= {};
  d[tool].list ??= [];
  if (!d[tool].list.includes(name)) {
    // the folder of that name may belong to an account that was renamed since
    const taken = new Set(d[tool].list.map((n) => slug(tool, n)));
    let free = name;
    for (let i = 2; taken.has(free); i++) free = `${name}-${i}`;
    d[tool].list.push(name);
    if (free !== name) d[tool].dirs = { ...d[tool].dirs, [name]: free };
  }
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

export function rename(tool, from, raw) {
  const to = String(raw ?? '').toLowerCase().replace(/[^a-z0-9_-]/g, '');
  if (!TOOLS[tool] || !names(tool).includes(from)) throw new Error(`no ${tool} account called "${from}"`);
  const taken = names(tool).filter((n) => n !== from).flatMap((n) => [n, label(tool, n)]);
  if (!to || taken.includes(to) || (to === 'main' && from !== 'main')) throw new Error(`pick a new name made of letters or numbers`);
  const d = load();
  if (from === 'main') {
    d[tool] = { list: [], ...d[tool], mainName: to };
    writeJson(registry(), d);
    return to;
  }
  const t = d[tool];
  const kept = slug(tool, from);
  // the figures read for it go by its name, so they go with it
  const figures = (n) => path.join(stateDir(), `claude@${n}.json`);
  if (tool === 'claude' && existsSync(figures(from))) renameSync(figures(from), figures(to));
  rmSync(path.join(stateDir(), 'rows.json'), { force: true });
  t.list = t.list.map((n) => (n === from ? to : n));
  t.dirs = { ...t.dirs, [to]: kept };
  delete t.dirs[from];
  if (t.current === from) t.current = to;
  for (const [dir, n] of Object.entries(t.pins ?? {})) if (n === from) t.pins[dir] = to;
  writeJson(registry(), d);
  return to;
}

/** Signs that account out with the tool's own command; its folder and your chats stay. */
export async function logout(tool, name) {
  const exe = which(tool);
  if (!exe) return false;
  await run(exe, tool === 'claude' ? ['auth', 'logout'] : ['logout'], { env: env(tool, name) });
  forget(tool, name);
  return !(await who(tool, name));
}

/** The figures kept for a login that has changed belong to someone else now. */
export function forget(tool, name) {
  if (tool === 'claude') rmSync(path.join(stateDir(), name === 'main' ? 'claude.json' : `claude@${name}.json`), { force: true });
  rmSync(path.join(stateDir(), 'rows.json'), { force: true });
}

/** Forgets the account and deletes its folder; links are removed, what they point to stays. */
export function remove(tool, name) {
  if (name === 'main' || !names(tool).includes(name)) throw new Error(`no extra ${tool} account called "${name}"`);
  const dir = folder(tool, name);
  if (existsSync(dir)) {
    for (const f of readdirSync(dir)) rmSync(path.join(dir, f), { recursive: !lstatSync(path.join(dir, f)).isSymbolicLink(), force: true });
    rmSync(dir, { recursive: true, force: true });
  }
  // and the desktop app's login for it (see desktop.js)
  rmSync(path.join(stateDir(), 'desktop', path.basename(dir)), { recursive: true, force: true });
  const d = load();
  d[tool].list = d[tool].list.filter((n) => n !== name);
  delete d[tool].dirs?.[name];
  if (d[tool].current === name) d[tool].current = 'main';
  for (const [at, n] of Object.entries(d[tool].pins ?? {})) if (n === name) delete d[tool].pins[at];
  writeJson(registry(), d);
}

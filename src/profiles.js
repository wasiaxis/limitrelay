// Extra logins for tools that keep them in a folder they can be pointed at. Unlike Claude and Codex, LimitRelay
// only signs these in and opens them: no history is shared, and no limits are read per account.
import { spawnSync } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { accountsDir, readJson, start, stateDir, which, writeJson } from './core.js';

export const TOOLS = {
  opencode: { title: 'OpenCode', variable: 'XDG_DATA_HOME', login: ['auth', 'login', '--standalone'], args: ['--standalone'] },
  copilot: { title: 'Copilot', variable: 'COPILOT_HOME', login: ['login'], args: [] },
  // Qwen and Pi ask for the sign-in themselves when they open
  qwen: { title: 'Qwen Code', variable: 'QWEN_HOME', login: [], args: [] },
  kimi: { title: 'Kimi Code', variable: 'KIMI_CODE_HOME', login: ['login'], args: [] },
  pi: { title: 'Pi', variable: 'PI_CODING_AGENT_DIR', login: [], args: [] },
  // no variable: these cannot be pointed at another folder, so there is only the usual login
  antigravity: { title: 'Antigravity', exe: 'agy', login: ['login'], logout: ['logout'], args: [], status: ['login', '--status'], app: true },
  cursor: { title: 'Cursor', exe: 'cursor-agent', login: ['login'], logout: ['logout'], args: [], status: ['status'] },
};

const exeOf = (tool) => which(TOOLS[tool].exe ?? tool);
const registry = () => path.join(stateDir(), 'profiles.json');
export const names = (tool) => ['main', ...(readJson(registry(), {})[tool] ?? [])];
/** The name shown for an account, when it was given one; '' otherwise. */
export const label = (tool, name) => readJson(registry(), {}).labels?.[tool]?.[name] ?? '';
/** Which account new windows use. */
export function selected(tool) {
  const n = readJson(registry(), {}).current?.[tool] ?? 'main';
  return names(tool).includes(n) ? n : 'main';
}
export function use(tool, name) {
  if (!TOOLS[tool] || !names(tool).includes(name)) throw new Error(`no ${tool} account called "${name}"`);
  const all = readJson(registry(), {});
  writeJson(registry(), { ...all, current: { ...all.current, [tool]: name } });
}
export function rename(tool, name, raw) {
  const to = String(raw ?? '').replace(/[\x00-\x1f\x7f]/g, '').trim().slice(0, 40);
  if (!TOOLS[tool] || !names(tool).includes(name) || !to) throw new Error('Use a short name.');
  const all = readJson(registry(), {});
  writeJson(registry(), { ...all, labels: { ...all.labels, [tool]: { ...all.labels?.[tool], [name]: to } } });
}
export const folder = (tool, name) => path.join(accountsDir(), `${tool}-${name}`);

/** The tools on this computer, for the widget. */
export const installed = () => Object.keys(TOOLS).filter(exeOf).map((t) => ({ tool: t, title: TOOLS[t].title, names: names(t), labels: names(t).map((n) => label(t, n)), selected: selected(t), more: Boolean(TOOLS[t].variable), app: Boolean(TOOLS[t].app) }));

/** From what a tool answers when asked who is signed in: the email, '' for nobody, null when it does not say. */
export const whoIn = (status, text) => (status === 0 ? /not logged in/i.test(text) ? '' : /(?:signed|logged) in as (\S+@[^\s()]+)/i.exec(text)?.[1] ?? null : status === 1 ? '' : null);

/** Who the usual login of each tool is, for those that tell. Takes a second. Shown on screen only, never stored. */
export const who = () => Object.fromEntries(Object.keys(TOOLS).filter((t) => TOOLS[t].status && exeOf(t)).map((t) => {
  const r = spawnSync(exeOf(t), TOOLS[t].status, { encoding: 'utf8', timeout: 20000, windowsHide: true, shell: /\.(cmd|bat)$/i.test(exeOf(t)) });
  return [t, whoIn(r.status, `${r.stdout ?? ''}${r.stderr ?? ''}`)];
}));

export function add(tool, raw) {
  const name = String(raw ?? '').toLowerCase().replace(/[^a-z0-9_-]/g, '');
  if (!TOOLS[tool] || !name || name === 'main') throw new Error('use: limitrelay profile opencode|copilot|qwen|kimi|pi <short name, not "main">');
  if (!TOOLS[tool].variable) throw new Error(`${TOOLS[tool].title} keeps one login in the terminal: a second one cannot be kept apart`);
  const all = readJson(registry(), {});
  if (!names(tool).includes(name)) writeJson(registry(), { ...all, [tool]: [...(all[tool] ?? []), name] });
  mkdirSync(folder(tool, name), { recursive: true, mode: 0o700 });
  return name;
}

export function remove(tool, name) {
  if (name === 'main' || !TOOLS[tool] || !names(tool).includes(name)) throw new Error(`no extra ${tool} account called "${name}"`);
  rmSync(folder(tool, name), { recursive: true, force: true });
  const all = readJson(registry(), {});
  const { [name]: gone, ...labels } = all.labels?.[tool] ?? {};
  writeJson(registry(), { ...all, [tool]: all[tool].filter((n) => n !== name), labels: { ...all.labels, [tool]: labels } });
}

/** What to run for an account: "main" is the tool exactly as you have it. */
export function command(tool, name, signIn = false) {
  if (!TOOLS[tool] || !names(tool).includes(name)) throw new Error(`no ${tool} account called "${name}"`);
  const t = TOOLS[tool];
  if (name === 'main') return { args: signIn ? t.login.filter((a) => a !== '--standalone') : [], env: {} };
  return { args: signIn ? t.login : t.args, env: { [t.variable]: folder(tool, name) } };
}

/** Signs the usual login out, for a tool that keeps one. True when nobody is signed in afterwards. */
export function signOut(tool) {
  if (!TOOLS[tool]?.logout || !exeOf(tool)) return false;
  spawnSync(exeOf(tool), TOOLS[tool].logout, { stdio: 'ignore', timeout: 60000, windowsHide: true, shell: /\.(cmd|bat)$/i.test(exeOf(tool)) });
  return who()[tool] === '';
}

/** For a tool that keeps one login: out of this account, then in with another. */
export async function change(tool) {
  if (!TOOLS[tool]?.logout) throw new Error(`add another account instead: limitrelay profile add ${tool} <short name>`);
  const code = await run(tool, 'main', false, TOOLS[tool].logout);
  return code || run(tool, 'main', true);
}

/** Runs it in this terminal. */
export function run(tool, name, signIn = false, instead = null) {
  const { args: usual, env } = command(tool, name, signIn);
  const args = instead ?? usual;
  const exe = exeOf(tool);
  if (!exe) throw new Error(`${TOOLS[tool].title} is not installed`);
  return new Promise((resolve) => {
    const child = start(exe, args, { env: { ...process.env, ...env }, stdio: 'inherit', windowsHide: false });
    child.on('error', () => resolve(1));
    child.on('close', (code) => resolve(code ?? 1));
  });
}

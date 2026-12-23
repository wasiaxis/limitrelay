// Extra logins for tools that keep them in a folder they can be pointed at. Unlike Claude and Codex, LimitRelay
// only signs these in and opens them: no history is shared, and no limits are read per account.
import { mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { accountsDir, readJson, start, stateDir, which, writeJson } from './core.js';

export const TOOLS = {
  opencode: { title: 'OpenCode', variable: 'XDG_DATA_HOME', login: ['auth', 'login', '--standalone'], args: ['--standalone'] },
  copilot: { title: 'Copilot', variable: 'COPILOT_HOME', login: ['login'], args: [] },
};

const registry = () => path.join(stateDir(), 'profiles.json');
export const names = (tool) => ['main', ...(readJson(registry(), {})[tool] ?? [])];
export const folder = (tool, name) => path.join(accountsDir(), `${tool}-${name}`);

/** The tools on this computer, for the widget. */
export const installed = () => Object.keys(TOOLS).filter((t) => which(t)).map((t) => ({ tool: t, title: TOOLS[t].title, names: names(t) }));

export function add(tool, raw) {
  const name = String(raw ?? '').toLowerCase().replace(/[^a-z0-9_-]/g, '');
  if (!TOOLS[tool] || !name || name === 'main') throw new Error('use: limitrelay profile opencode|copilot <short name, not "main">');
  const all = readJson(registry(), {});
  if (!names(tool).includes(name)) writeJson(registry(), { ...all, [tool]: [...(all[tool] ?? []), name] });
  mkdirSync(folder(tool, name), { recursive: true, mode: 0o700 });
  return name;
}

export function remove(tool, name) {
  if (name === 'main' || !TOOLS[tool] || !names(tool).includes(name)) throw new Error(`no extra ${tool} account called "${name}"`);
  rmSync(folder(tool, name), { recursive: true, force: true });
  const all = readJson(registry(), {});
  writeJson(registry(), { ...all, [tool]: all[tool].filter((n) => n !== name) });
}

/** What to run for an account: "main" is the tool exactly as you have it. */
export function command(tool, name, signIn = false) {
  if (!TOOLS[tool] || !names(tool).includes(name)) throw new Error(`no ${tool} account called "${name}"`);
  const t = TOOLS[tool];
  if (name === 'main') return { args: signIn ? t.login.filter((a) => a !== '--standalone') : [], env: {} };
  return { args: signIn ? t.login : t.args, env: { [t.variable]: folder(tool, name) } };
}

/** Runs it in this terminal. */
export function run(tool, name, signIn = false) {
  const { args, env } = command(tool, name, signIn);
  const exe = which(tool);
  if (!exe) throw new Error(`${tool} is not installed`);
  return new Promise((resolve) => {
    const child = start(exe, args, { env: { ...process.env, ...env }, stdio: 'inherit', windowsHide: false });
    child.on('error', () => resolve(1));
    child.on('close', (code) => resolve(code ?? 1));
  });
}

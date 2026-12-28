// Changing account, the same way from the terminal panel, the Claude panel, the widget and the command line.
// Claude and Codex keep the conversation; Copilot, OpenCode, Qwen and Pi get a handoff file;
// Antigravity and Cursor keep one login, so they sign in again.
import { spawn } from 'node:child_process';
import { mkdirSync, readdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as logins from './accounts.js';
import * as profiles from './profiles.js';
import { current, readJson, stateDir, which, writeJson } from './core.js';

const cli = fileURLToPath(new URL('../bin/limitrelay.js', import.meta.url));
const TITLES = { claude: 'Claude', codex: 'ChatGPT · Codex' };

/** The tools that can change account, each with how: 'same' chat, 'handoff' to a new one, or 'signin' again. */
export const how = (tool) => (logins.TOOLS[tool] ? 'same' : !profiles.TOOLS[tool] ? null : profiles.TOOLS[tool].variable ? 'handoff' : 'signin');
export const title = (tool) => TITLES[tool] ?? profiles.TOOLS[tool]?.title ?? tool;
const store = (tool) => (logins.TOOLS[tool] ? logins : profiles);
export const names = (tool) => (how(tool) ? store(tool).names(tool) : ['main']);
export const label = (tool, name) => store(tool).label(tool, name) || name;
export const selected = (tool) => (how(tool) ? store(tool).selected(tool) : 'main');
export const use = (tool, name) => store(tool).use(tool, name);
export const idOf = (tool, text) => names(tool).find((n) => n === text || label(tool, n) === text) ?? null;
/** The account this window or chat is on; elsewhere, the one new windows use. */
export function now(tool) {
  const mine = process.env.LIMITRELAY_TOOL === tool && names(tool).find((n) => n === process.env.LIMITRELAY_ACCOUNT);
  return mine || (logins.TOOLS[tool] ? logins.current(tool) : selected(tool));
}
/** What starts a tool on that account: its environment, and any words it needs first. */
export function start(tool, name) {
  if (logins.TOOLS[tool] || !how(tool)) return { env: logins.env(tool, name), args: [] };
  const { env, args } = profiles.command(tool, name);
  return { env: { ...process.env, ...env }, args };
}
const installed = (tool) => Boolean(which(profiles.TOOLS[tool]?.exe ?? tool));

/** How full the fullest limit of an account is, or null when it has not said. Only Claude and Codex say it per account. */
export function used(rows, tool, name) {
  const r = how(tool) === 'same' && rows.find((x) => x.provider === tool && (x.account ?? 'main') === name);
  const each = Object.values(r?.windows ?? {}).map((w) => current(w)?.pct).filter((n) => n != null);
  return each.length ? Math.round(Math.max(...each)) : null;
}

/** The accounts of a tool to change to from `now`, the one with most room first and those without a reading last. */
export const others = (rows, tool, now) => names(tool).filter((n) => n !== now)
  .map((name) => ({ name, label: label(tool, name), used: used(rows, tool, name) })).sort((a, b) => (a.used ?? 101) - (b.used ?? 101));

// ---- the windows open now ----

const folder = () => path.join(stateDir(), 'windows');
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };

/** Kept by each LimitRelay window for as long as it is open. */
export function here(data) {
  const file = path.join(folder(), `${process.pid}.json`);
  if (!data) return rmSync(file, { force: true });
  mkdirSync(folder(), { recursive: true });
  writeJson(file, { ...data, pid: process.pid });
}

export function open(tool) {
  let files = [];
  try { files = readdirSync(folder()).filter((f) => /^\d+\.json$/.test(f)); } catch { /* none yet */ }
  return files.flatMap((f) => {
    const w = readJson(path.join(folder(), f), null);
    if (w?.pid && alive(w.pid)) return !tool || w.tool === tool ? [w] : [];
    rmSync(path.join(folder(), f), { force: true });
    return [];
  });
}

/** Asks those windows to change over. Each closes its AI, then reopens it on the other account. */
export function move(windows, account) {
  for (const w of windows) writeJson(w.request, { action: 'switch', account, why: 'you asked' });
  return windows.length;
}

// ---- what the widget draws ----

/** One group for each AI on this computer, ready to draw: its accounts, then a way to add one. `run` follows `limitrelay widget`. */
export const groups = (rows, figures = 'used') => ['claude', 'codex', 'antigravity', 'copilot', 'opencode', 'cursor', 'qwen', 'kimi', 'pi'].filter(installed).map((tool) => {
  const kind = how(tool);
  if (kind === 'signin') return { tool, title: title(tool), rows: [{ title: 'Sign in with another account…', sub: 'It keeps one account at a time', on: false, add: true, run: `profile ${tool} main switch` }] };
  const now = selected(tool);
  const list = names(tool).map((name) => {
    const full = used(rows, tool, name);
    const email = logins.email(tool, name);
    return { title: label(tool, name), sub: [name === now ? 'In use' : 'Click to switch', full === null ? '' : `${figures === 'left' ? 100 - full : full}% ${figures}`, email].filter(Boolean).join('  ·  '), on: name === now, add: false, run: `switch ${tool} ${name}` };
  });
  return { tool, title: title(tool), rows: [...list, { title: 'Add another account…', sub: '', on: false, add: true, run: kind === 'same' ? `add ${tool}` : `profile ${tool} - add` }] };
});

/** For the Claude panel: the AIs whose limits are not read per account, each with the accounts it can change to. */
export const elsewhere = () => Object.keys(profiles.TOOLS).filter(installed).flatMap((tool) => {
  const list = how(tool) === 'handoff' ? others([], tool, selected(tool)).map(({ name, label: text }) => ({ name, label: text })) : [];
  return list.length || how(tool) === 'signin' ? [{ tool, title: title(tool), now: how(tool) === 'signin' ? '' : label(tool, selected(tool)), list }] : [];
});

/** Opens the "add an account" window without holding up the AI. */
export function add(tool) {
  const words = how(tool) === 'same' ? ['add', tool] : how(tool) === 'handoff' ? ['profile', tool, '-', 'add'] : ['profile', tool, 'main', 'switch'];
  spawn(process.execPath, [cli, 'widget', ...words], { detached: true, stdio: 'ignore', windowsHide: true }).on('error', () => {}).unref();
}

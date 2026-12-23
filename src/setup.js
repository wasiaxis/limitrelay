import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { home, mainDir, readJson, stateDir, which, writeJson } from './core.js';
import { TOOLS } from './run.js';

/** Homebrew and Scoop keep each version in its own folder and remove old ones: write down the path that stays. */
export const stable = (p) => p.replace(/\/Cellar\/([^/]+)\/[^/]+\//, '/opt/$1/')
  .replace(/([\\/]scoop[\\/]apps[\\/][^\\/]+[\\/])\d[^\\/]*(?=[\\/])/i, '$1current');
const bin = stable(fileURLToPath(new URL('../bin/limitrelay.js', import.meta.url)));
const node = stable(process.execPath);
const settingsFile = () => path.join(mainDir('claude'), 'settings.json');
const previousFile = () => path.join(stateDir(), 'previous-statusline.json');
export const previous = () => readJson(previousFile(), {}).statusLine ?? null;
const ours = (s) => Boolean(s?.command?.includes('limitrelay') && s.command.endsWith(' statusline'));

function settings(file = settingsFile()) {
  if (!existsSync(file)) return {};
  try { return JSON.parse(readFileSync(file, 'utf8')); } catch { throw new Error(`${file} is not valid JSON; nothing was changed`); }
}

/** Opt-in: makes Claude Code hand us its limits. An existing status line keeps showing. */
export function setupClaude() {
  const s = settings();
  if (ours(s.statusLine)) return 'Claude status line: already set up.';
  if (existsSync(settingsFile())) copyFileSync(settingsFile(), `${settingsFile()}.before-limitrelay`);
  writeJson(previousFile(), { statusLine: s.statusLine ?? null });
  s.statusLine = { type: 'command', command: `"${node}" "${bin}" statusline` };
  writeJson(settingsFile(), s);
  return 'Claude status line: set up; limits update with each reply.';
}

export function uninstallClaude() {
  const s = settings();
  if (!ours(s.statusLine)) return 'Claude status line: nothing to undo.';
  const old = previous();
  if (old) s.statusLine = old;
  else delete s.statusLine;
  writeJson(settingsFile(), s);
  rmSync(previousFile(), { force: true });
  return 'Claude status line: removed; your earlier one is back.';
}

const agyDir = () => path.join(home(), '.gemini', 'antigravity-cli');
const agyFile = () => path.join(agyDir(), 'settings.json');
export const previousAgy = () => readJson(path.join(stateDir(), 'previous-agy-statusline.json'), {}).statusLine ?? null;

/** Antigravity's own status line hands us its quota, also when it is not started through LimitRelay. */
function setupAgy() {
  if (!existsSync(agyDir())) return null;
  const s = settings(agyFile());
  if (s.statusLine?.command?.includes('limitrelay') && s.statusLine.command.endsWith(' statusline agy')) return 'Antigravity status line: already set up.';
  if (existsSync(agyFile())) copyFileSync(agyFile(), `${agyFile()}.before-limitrelay`);
  writeJson(path.join(stateDir(), 'previous-agy-statusline.json'), { statusLine: s.statusLine ?? null });
  s.statusLine = { type: 'command', command: `"${node}" "${bin}" statusline agy`, stack_with_default: true };
  writeJson(agyFile(), s);
  return 'Antigravity status line: set up.';
}

function uninstallAgy() {
  if (!existsSync(agyFile())) return null;
  const s = settings(agyFile());
  if (!s.statusLine?.command?.endsWith(' statusline agy')) return null;
  const old = previousAgy();
  if (old) s.statusLine = old;
  else delete s.statusLine;
  writeJson(agyFile(), s);
  return 'Antigravity status line: removed.';
}

const START = '# >>> limitrelay >>>';
const END = '# <<< limitrelay <<<';
const BLOCK = new RegExp(`\\n?${START}[\\s\\S]*?${END}\\n?`);

function profiles() {
  if (process.platform === 'win32') {
    const docs = path.join(home(), 'Documents');
    return ['PowerShell', 'WindowsPowerShell'].map((d) => ({ file: path.join(docs, d, 'Microsoft.PowerShell_profile.ps1'), powershell: true }));
  }
  const zsh = path.join(process.env.ZDOTDIR || home(), '.zshrc');
  const bash = path.join(home(), '.bashrc');
  const shell = process.env.SHELL || '';
  return [zsh, bash].filter((f) => existsSync(f) || shell.endsWith(f === zsh ? 'zsh' : 'bash')).map((file) => ({ file }));
}

function shim(name, powershell) {
  if (powershell) {
    return `function ${name} { if (Test-Path '${bin}') { & '${node}' '${bin}' run ${name} @args } else { & (Get-Command ${name} -CommandType Application | Select-Object -First 1) @args } }`;
  }
  return `function ${name} { if [ -x '${node}' ] && [ -f '${bin}' ]; then '${node}' '${bin}' run ${name} "$@"; else command ${name} "$@"; fi; }`;
}

/** So that typing `codex`, `agy`, `opencode`… opens it with the panel under it. */
export function setupShell() {
  const found = Object.values(TOOLS).map((t) => t.exe).filter((n) => which(n));
  if (!found.length) return 'Terminal panel: no supported CLI found.';
  const done = [];
  for (const { file, powershell } of profiles()) {
    const old = existsSync(file) ? readFileSync(file, 'utf8') : '';
    const block = [START, '# Opens these with the LimitRelay panel. Undo: limitrelay uninstall', ...found.map((n) => shim(n, powershell)), END].join('\n');
    mkdirSync(path.dirname(file), { recursive: true });
    if (old && !BLOCK.test(old)) copyFileSync(file, `${file}.before-limitrelay`);
    writeFileSync(file, `${old.replace(BLOCK, '\n').replace(/\n+$/, '')}\n\n${block}\n`.replace(/^\n+/, ''));
    done.push(file);
  }
  return done.length ? `Terminal panel: on for ${found.join(', ')} (${done.join(', ')}). Open a new terminal tab.` : 'Terminal panel: no shell profile found; use `limitrelay run <tool>`.';
}

function uninstallShell() {
  const done = profiles().filter(({ file }) => existsSync(file) && BLOCK.test(readFileSync(file, 'utf8')));
  for (const { file } of done) writeFileSync(file, readFileSync(file, 'utf8').replace(BLOCK, '\n'));
  return done.length ? 'Terminal panel: removed from your shell profile.' : null;
}

export const setup = (only) => [
  (!only || only === 'claude') && setupClaude(),
  (!only || only === 'agy') && setupAgy(),
  (!only || only === 'shell') && setupShell(),
].filter(Boolean).join('\n');

export const uninstall = () => [uninstallClaude(), uninstallAgy(), uninstallShell()].filter(Boolean).join('\n');

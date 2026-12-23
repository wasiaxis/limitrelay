import { spawnSync } from 'node:child_process';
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
// Windows runs a status line through Git Bash or PowerShell; this form works in both
const command = () => (process.platform === 'win32' ? `node "${bin.replace(/\\/g, '/')}" statusline` : `"${node}" "${bin}" statusline`);
const ours = (s) => Boolean(s?.command?.includes('limitrelay') && s.command.endsWith(' statusline'));

function settings(file = settingsFile()) {
  if (!existsSync(file)) return {};
  try { return JSON.parse(readFileSync(file, 'utf8')); } catch { throw new Error(`${file} is not valid JSON; nothing was changed`); }
}

/** Opt-in: makes Claude Code hand us its limits. An existing status line keeps showing. */
export function setupClaude() {
  const s = settings();
  if (s.statusLine?.command === command()) return 'Claude status line: already set up.';
  if (existsSync(settingsFile())) copyFileSync(settingsFile(), `${settingsFile()}.before-limitrelay`);
  if (!ours(s.statusLine)) writeJson(previousFile(), { statusLine: s.statusLine ?? null });
  s.statusLine = { type: 'command', command: command() };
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
  s.statusLine = { type: 'command', command: `${command()} agy`, stack_with_default: true };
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

const powershell = (exe, script) => spawnSync(exe, ['-NoProfile', '-NonInteractive', '-Command', script], { encoding: 'utf8', timeout: 15000, windowsHide: true }).stdout?.trim() || null;

/** A new Windows refuses to load profile scripts; says how to allow your own, or null when they already load. */
export function profileBlocked() {
  if (process.platform !== 'win32') return null;
  const exe = which('powershell') ?? which('pwsh');
  return exe && /^(restricted|allsigned)$/i.test(powershell(exe, 'Get-ExecutionPolicy') ?? '') ? 'Set-ExecutionPolicy -Scope CurrentUser RemoteSigned' : null;
}

export function profiles() {
  if (process.platform === 'win32') {
    // ask each PowerShell where its profile is: OneDrive often moves Documents
    const asked = ['pwsh', 'powershell'].map((n) => which(n) && powershell(which(n), '$PROFILE.CurrentUserCurrentHost')).filter(Boolean);
    const files = asked.length ? asked : ['PowerShell', 'WindowsPowerShell'].map((d) => path.join(home(), 'Documents', d, 'Microsoft.PowerShell_profile.ps1'));
    return [...new Set(files)].map((file) => ({ file, powershell: true }));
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
  if (!done.length) return 'Terminal panel: no shell profile found; use `limitrelay run <tool>`.';
  if (process.platform !== 'win32') return `Terminal panel: on for ${found.join(', ')} (${done.join(', ')}). Open a new terminal tab.`;
  const blocked = profileBlocked();
  return [`Terminal: ${found.join(', ')} now show your limits as they start (${done.join(', ')}).`,
    'On Windows there is no live panel under the CLI yet. Claude Code shows your limits in its status line; for the others keep `limitrelay watch` open.',
    blocked ? `ONE STEP LEFT: PowerShell is blocking profile scripts. Run:  ${blocked}` : 'Open a new PowerShell window.'].join('\n');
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

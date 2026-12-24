import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { home, mainDir, readJson, stateDir, which, writeJson } from './core.js';
import { TOOLS } from './run.js';
import { powershellExe } from './winbridge.js';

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
  // drawn again every few seconds, so that an idle window shows what the others use; not when it is your own line that shows
  const own = ours(s.statusLine) ? previous() : s.statusLine;
  const every = own?.command ? {} : { refreshInterval: s.statusLine?.refreshInterval ?? 3 };
  if (s.statusLine?.command === command() && s.statusLine.refreshInterval === every.refreshInterval) return 'Claude status line: already set up.';
  // your settings from before LimitRelay: never replaced by a copy that has it already
  if (existsSync(settingsFile()) && !ours(s.statusLine)) copyFileSync(settingsFile(), `${settingsFile()}.before-limitrelay`);
  if (!ours(s.statusLine)) writeJson(previousFile(), { statusLine: s.statusLine ?? null });
  s.statusLine = { type: 'command', command: command(), ...every };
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

// Codex's native footer statusline is a custom MCP server: ndjson JSON-RPC over stdio.
const CODEX_SERVER = 'limitrelay-statusline';
const quoteArg = (value) => `"${String(value).replace(/"/g, '""')}"`;
function codex(args) {
  const exe = which('codex');
  if (!exe) return null;
  const shell = /\.(cmd|bat)$/i.test(exe);
  return spawnSync(shell ? `"${exe}"` : exe, shell ? args.map(quoteArg) : args, { encoding: 'utf8', timeout: 20000, windowsHide: true, shell });
}
function codexServer() {
  const r = codex(['mcp', 'get', CODEX_SERVER, '--json']);
  if (!r || r.status !== 0) return null;
  try { return JSON.parse(r.stdout); } catch { return null; }
}
const codexOurs = (cfg) => {
  const t = cfg?.transport;
  const args = t?.args ?? [];
  return t?.type === 'stdio' && args.some((a) => String(a).endsWith('limitrelay.js')) && args.includes('statusline') && args.includes('codex');
};
const codexWanted = () => [node, bin, 'statusline', 'codex'];

/** Adds LimitRelay as a custom Codex status line provider; Codex picks it in /statusline. */
function setupCodex(only) {
  if (!which('codex')) return only ? 'Codex status line: codex is not installed.' : null;
  const existing = codexServer();
  if (existing && !codexOurs(existing)) return `Codex status line: skipped; an MCP server named ${CODEX_SERVER} already exists.`;
  const [wantedCommand, ...wantedArgs] = codexWanted();
  const transport = existing?.transport;
  if (existing && transport?.command === wantedCommand && JSON.stringify(transport.args) === JSON.stringify(wantedArgs)) {
    return 'Codex status line: already added. In Codex open /statusline and choose LimitRelay limits.';
  }
  if (existing) {
    const removed = codex(['mcp', 'remove', CODEX_SERVER]);
    if (!removed || removed.status !== 0) return 'Codex status line: could not update its MCP server.';
  }
  const added = codex(['mcp', 'add', CODEX_SERVER, '--', wantedCommand, ...wantedArgs]);
  if (!added || added.status !== 0) return 'Codex status line: could not add its MCP server.';
  return 'Codex status line: added. In Codex open /statusline and choose LimitRelay limits.';
}

function uninstallCodex() {
  const existing = codexServer();
  if (!existing || !codexOurs(existing)) return null;
  const removed = codex(['mcp', 'remove', CODEX_SERVER]);
  return removed?.status === 0 ? 'Codex status line: removed from Codex.' : null;
}

// OpenCode discovers local TUI plugins under <config>/plugins/<name>/.
const opencodeDir = () => path.join(process.env.XDG_CONFIG_HOME || path.join(home(), '.config'), 'opencode');
const opencodePluginDir = () => path.join(opencodeDir(), 'plugins', 'limitrelay');
const pluginSource = (name) => fileURLToPath(new URL(`../plugin/opencode/${name}`, import.meta.url));
const OPENCODE_FILES = ['tui.tsx', 'format.js'];

/** Copies LimitRelay's native OpenCode sidebar plugin where OpenCode discovers it. */
function setupOpenCode(only) {
  const hasTool = Boolean(which('opencode')) || existsSync(opencodeDir());
  if (!hasTool) return only ? 'OpenCode status line: opencode is not installed.' : null;
  const dir = opencodePluginDir();
  if (existsSync(dir) && !existsSync(path.join(dir, 'command.json'))) {
    return 'OpenCode status line: skipped; the plugins/limitrelay folder already exists.';
  }
  mkdirSync(dir, { recursive: true });
  let changed = false;
  for (const name of OPENCODE_FILES) {
    const from = pluginSource(name);
    const to = path.join(dir, name);
    if (!existsSync(to) || readFileSync(to, 'utf8') !== readFileSync(from, 'utf8')) {
      copyFileSync(from, to);
      changed = true;
    }
  }
  const commandFile = path.join(dir, 'command.json');
  const old = readJson(commandFile, null);
  if (!old || old.plugin !== 'limitrelay' || old.node !== node || old.bin !== bin) {
    writeJson(commandFile, { plugin: 'limitrelay', node, bin });
    changed = true;
  }
  return changed ? 'OpenCode status line: set up. Restart OpenCode to see your limits in the sidebar.' : 'OpenCode status line: already set up.';
}

function uninstallOpenCode() {
  const dir = opencodePluginDir();
  const marker = readJson(path.join(dir, 'command.json'), null);
  if (!marker || marker.plugin !== 'limitrelay') return null;
  rmSync(dir, { recursive: true, force: true });
  return 'OpenCode status line: removed.';
}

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
  return [`Terminal panel: on for ${found.join(', ')} (${done.join(', ')}).`,
    ...(powershellExe() ? [] : ['The panel needs Windows 10 (1809) or newer; on this one, keep `limitrelay watch` open.']),
    blocked ? `ONE STEP LEFT: PowerShell is blocking profile scripts. Run:  ${blocked}` : 'Open a new PowerShell window.'].join('\n');
}

function uninstallShell() {
  const done = profiles().filter(({ file }) => existsSync(file) && BLOCK.test(readFileSync(file, 'utf8')));
  for (const { file } of done) writeFileSync(file, readFileSync(file, 'utf8').replace(BLOCK, '\n'));
  return done.length ? 'Terminal panel: removed from your shell profile.' : null;
}

// The panel inside Claude Code, and its /limits command, are a plugin. It is added from this copy, so both
// stay the same version.
const PLUGIN = 'limitrelay@limitrelay';
const pluginMark = () => path.join(stateDir(), 'claude-plugin.json');
function claude(args) {
  const exe = which('claude');
  const shell = /\.(cmd|bat)$/i.test(exe);
  return spawnSync(shell ? `"${exe}"` : exe, shell ? args.map(quoteArg) : args, { encoding: 'utf8', timeout: 90000, windowsHide: true, shell });
}

function setupPlugin() {
  if (process.env.LIMITRELAY_NO_PLUGIN || !which('claude')) return null;
  // added before, or switched off by you: left as it is
  if (settings().enabledPlugins?.[PLUGIN] !== undefined) return 'Claude panel: already added; /limits shows and hides it.';
  const root = stable(fileURLToPath(new URL('..', import.meta.url))).replace(/[\\/]$/, '');
  claude(['plugin', 'marketplace', 'add', root]); // fails harmlessly when it is there already
  if (claude(['plugin', 'install', PLUGIN]).status !== 0) return `Claude panel: could not be added. Run: claude plugin marketplace add wasiaxis/limitrelay, then: claude plugin install ${PLUGIN}`;
  writeJson(pluginMark(), { added: true });
  return 'Claude panel: added. Open a new Claude window; /limits shows and hides it.';
}

function uninstallPlugin() {
  if (!readJson(pluginMark(), null)?.added || !which('claude')) return null;
  if (claude(['plugin', 'uninstall', PLUGIN]).status !== 0) return null;
  rmSync(pluginMark(), { force: true });
  return 'Claude panel: removed.';
}

export const setup = (only) => [
  (!only || only === 'claude') && setupClaude(),
  (!only || only === 'claude') && setupPlugin(),
  (!only || only === 'codex') && setupCodex(only === 'codex'),
  (!only || only === 'agy') && setupAgy(),
  (!only || only === 'opencode') && setupOpenCode(only === 'opencode'),
  (!only || only === 'shell') && setupShell(),
].filter(Boolean).join('\n');

/** Point what an earlier copy set up at this one, before that copy is removed. Adds nothing new. */
export function adopt() {
  const done = [];
  const attempt = (what, fn) => {
    try { done.push(fn()); } catch (e) { done.push(`${what}: ${e.message}`); }
  };
  attempt('Claude status line', () => ours(settings().statusLine) && setupClaude());
  attempt('Antigravity status line', () => {
    if (!existsSync(agyFile())) return null;
    const s = settings(agyFile());
    const line = s.statusLine?.command;
    if (!line?.includes('limitrelay') || !line.endsWith(' statusline agy') || line === `${command()} agy`) return null;
    s.statusLine.command = `${command()} agy`;
    writeJson(agyFile(), s);
    return 'Antigravity status line: now from this copy.';
  });
  attempt('OpenCode status line', () => readJson(path.join(opencodePluginDir(), 'command.json'), null)?.plugin === 'limitrelay' && setupOpenCode());
  attempt('Codex status line', () => codexOurs(codexServer()) && setupCodex());
  attempt('Terminal panel', () => profiles().some(({ file }) => existsSync(file) && BLOCK.test(readFileSync(file, 'utf8'))) && setupShell());
  // the Claude panel is added from a folder: move it, unless it was switched off
  attempt('Claude panel', () => {
    if (!readJson(pluginMark(), null)?.added || !which('claude') || settings().enabledPlugins?.[PLUGIN] !== true) return null;
    claude(['plugin', 'marketplace', 'remove', 'limitrelay']);
    claude(['plugin', 'marketplace', 'add', stable(fileURLToPath(new URL('..', import.meta.url))).replace(/[\\/]$/, '')]);
    return claude(['plugin', 'install', PLUGIN]).status === 0 ? 'Claude panel: now from this copy.' : 'Claude panel: run limitrelay setup claude.';
  });
  return done.filter(Boolean).join('\n');
}

export const uninstall = () => [uninstallClaude(), uninstallPlugin(), uninstallCodex(), uninstallAgy(), uninstallOpenCode(), uninstallShell()].filter(Boolean).join('\n');

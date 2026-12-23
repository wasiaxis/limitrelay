// The housekeeping commands a CLI is expected to have: config, handoffs, doctor, update, completion.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config, DEFAULTS, home, mainDir, readJson, resetConfig, setConfig, stateDir, unsetConfig, which } from './core.js';
import { THEMES } from './render.js';
import { profileBlocked, profiles } from './setup.js';
import { TOOLS } from './run.js';
import { VERSION } from './ui.js';
import { powershellExe } from './winbridge.js';
import { latest } from './updates.js';

const root = fileURLToPath(new URL('..', import.meta.url)).replace(/[\\/]$/, '');

const bool = (v) => {
  if (['on', 'true'].includes(v)) return true;
  if (['off', 'false'].includes(v)) return false;
  throw new Error('say on or off');
};
const percent = (v) => {
  const n = Number(v);
  if (!(n > 0 && n <= 100)) throw new Error('give a number from 1 to 100');
  return n;
};
const CHECKS = {
  theme: (v) => { if (!THEMES[v]) throw new Error(`themes: ${Object.keys(THEMES).join(', ')}`); return v; },
  warn: percent, crit: percent, cap5h: percent, capweek: percent,
  auto: (v) => (bool(v) ? 'on' : 'off'),
  notify: bool, bar: bool, tips: bool, goodbye: bool,
  updates: (v) => { if (!['notify', 'auto', 'off'].includes(v)) throw new Error('say notify, auto or off'); return v; },
  webhook: (v) => {
    if (!v || v === 'off') return '';
    if (!/^https:\/\/\S+$/.test(v)) throw new Error('give an https:// address, or off');
    return v;
  },
  panel: (v) => { if (!['full', 'compact'].includes(v)) throw new Error('say full or compact'); return v; },
  order: (v) => {
    const list = String(v ?? '').split(',').filter(Boolean);
    if (!list.length || list.some((t) => !TOOLS[t])) throw new Error(`a comma list of: ${Object.keys(TOOLS).join(', ')}`);
    return list;
  },
};

export function set(key, value) {
  if (!CHECKS[key]) throw new Error(`unknown setting: ${key} (have: ${Object.keys(DEFAULTS).join(', ')})`);
  const v = CHECKS[key](value);
  setConfig({ [key]: v });
  return v;
}

/** `cap 97` sets both windows; `cap 5h 97` or `cap week 98` sets one. */
export function cap(which_, value) {
  const keys = { '5h': ['cap5h'], week: ['capweek'] }[which_] ?? ['cap5h', 'capweek'];
  if (keys.length === 2) unsetConfig('cap');
  const v = keys.map((k) => set(k, keys.length === 2 ? which_ : value))[0];
  return `${keys.length === 2 ? '5-hour and weekly cap' : which_ === '5h' ? '5-hour cap' : 'weekly cap'}: ${v}%`;
}

const MENU = [
  ['cap5h', 'Switch when the 5-hour limit reaches (%)'],
  ['capweek', 'Switch when the weekly limit reaches (%)'],
  ['auto', 'Switch by itself (on/off)'],
  ['warn', 'Warn me at (%)'],
  ['crit', 'Warn me strongly at (%)'],
  ['notify', 'Desktop notifications (on/off)'],
  ['theme', `Colours (${Object.keys(THEMES).join('/')})`],
  ['bar', 'Panel under the terminal (on/off)'],
  ['panel', 'Panel size (full/compact)'],
  ['tips', 'Tips on the panel (on/off)'],
  ['goodbye', 'Goodbye line after a session (on/off)'],
  ['updates', 'New versions (notify/auto/off)'],
  ['webhook', 'Tell a web address when a limit resets'],
];

/** A menu for people who would rather not remember commands. */
export async function settingsMenu(ask) {
  for (;;) {
    const all = config();
    const shown = (v) => (v === true ? 'on' : v === false ? 'off' : v);
    console.log(`\nLimitRelay settings\n\n${MENU.map(([k, text], i) => `  ${String(i + 1).padStart(2)}  ${text.padEnd(48)}${shown(all[k])}`).join('\n')}\n\n   r  put everything back to the defaults\n`);
    const pick = (await ask('Number to change (Enter to finish): ')).trim().toLowerCase();
    if (!pick) return 'Saved.';
    if (pick === 'r') { resetConfig(); continue; }
    const item = MENU[Number(pick) - 1];
    if (!item) continue;
    const value = (await ask(`${item[1]} [${shown(all[item[0]])}]: `)).trim();
    if (!value) continue;
    try { set(item[0], value); } catch (e) { console.log(e.message); }
  }
}

export function configCommand([action = 'list', key, value]) {
  const all = config();
  const known = () => { if (!(key in DEFAULTS)) throw new Error(`unknown setting: ${key ?? ''} (have: ${Object.keys(DEFAULTS).join(', ')})`); };
  if (action === 'list') return Object.keys(DEFAULTS).map((k) => `${k.padEnd(9)}${String(all[k]).padEnd(46)}${String(all[k]) === String(DEFAULTS[k]) ? 'default' : 'changed'}`).join('\n');
  if (action === 'get') { known(); return String(all[key]); }
  if (action === 'set') return `${key}: ${set(key, value)}`;
  if (action === 'unset') { known(); unsetConfig(key); return `${key}: back to ${DEFAULTS[key]}`; }
  if (action === 'reset') { resetConfig(); return 'All settings are back to their defaults.'; }
  if (action === 'path') return path.join(stateDir(), 'config.json');
  throw new Error('use: limitrelay config list|get|set|unset|reset|path');
}

export function handoffs([action = 'list', which_]) {
  const dir = path.join(stateDir(), 'handoffs');
  const files = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.md')).sort().reverse() : [];
  if (action === 'list') return files.length ? files.map((f, i) => `${String(i + 1).padStart(2)}  ${f}`).join('\n') : 'No handoffs yet.';
  if (action === 'clear') { rmSync(dir, { recursive: true, force: true }); return `Deleted ${files.length} handoff file(s).`; }
  const file = files[Number(which_ ?? 1) - 1];
  if (!file) throw new Error('no handoff with that number; see: limitrelay handoffs');
  if (action === 'show') return readFileSync(path.join(dir, file), 'utf8').trimEnd();
  if (action === 'remove') { rmSync(path.join(dir, file)); return `Deleted ${file}`; }
  throw new Error('use: limitrelay handoffs list|show <n>|remove <n>|clear');
}

export function doctor() {
  const rows = [];
  const check = (ok, what, fix = '') => rows.push(`${ok ? '✓' : '✗'} ${what}${ok || !fix ? '' : `  → ${fix}`}`);
  check(Number(process.versions.node.split('.')[0]) >= 18, `Node ${process.versions.node}`, 'install Node 18 or newer');
  if (process.platform === 'win32') {
    check(Boolean(powershellExe()), 'Windows can show the panel under a CLI', 'needs Windows 10 (1809) or newer');
    check(!profileBlocked(), 'PowerShell loads your profile', profileBlocked());
    check(profiles().some(({ file }) => existsSync(file) && readFileSync(file, 'utf8').includes('# >>> limitrelay >>>')), 'panel opens by itself in new terminals', 'limitrelay setup shell');
  }
  else check(Boolean(which('python3')), 'python3 for the terminal panel', 'install Python 3');
  const found = Object.values(TOOLS).filter((t) => which(t.exe));
  check(found.length > 0, `AI CLIs: ${found.map((t) => t.exe).join(', ') || 'none'}`, 'install claude, codex, agy, opencode or gemini');
  const claude = readJson(path.join(mainDir('claude'), 'settings.json'), {});
  if (which('claude')) check(Boolean(claude.statusLine?.command?.includes('limitrelay')) || Object.keys(claude.enabledPlugins ?? {}).some((k) => k.startsWith('limitrelay@')), 'Claude Code reports its limits', 'limitrelay setup claude');
  const rcs = ['.zshrc', '.bashrc'].map((f) => path.join(process.env.ZDOTDIR || home(), f));
  if (process.platform !== 'win32') check(rcs.some((f) => existsSync(f) && readFileSync(f, 'utf8').includes('# >>> limitrelay >>>')), 'panel opens by itself in new terminals', 'limitrelay setup shell');
  return rows.join('\n');
}

/** How this copy was installed decides how it is updated. */
export function updater() {
  const at = root.replace(/\\/g, '/');
  if (at.includes('/Cellar/')) return ['brew', ['upgrade', 'limitrelay']];
  if (/\/scoop\/apps\//i.test(at)) return ['scoop', ['update', 'limitrelay']];
  if (existsSync(path.join(root, '.git'))) return ['git', ['-C', root, 'pull', '--ff-only']];
  const raw = 'https://raw.githubusercontent.com/wasiaxis/limitrelay/main';
  if (at.endsWith('/.local/share/limitrelay/current')) return ['bash', ['-c', `curl -fsSL ${raw}/install.sh | bash`]];
  if (/\/AppData\/Local\/limitrelay\/current$/i.test(at)) return ['powershell', ['-NoProfile', '-Command', `irm ${raw}/install.ps1 | iex`]];
  return null;
}

export async function update(run = true) {
  const found = await latest();
  if (!found) return `You have ${VERSION}. Could not ask GitHub for the newest version.`;
  const newer = found.localeCompare(VERSION, undefined, { numeric: true }) > 0;
  if (!newer) return `LimitRelay ${VERSION} is up to date.`;
  const how = updater();
  if (!how || !run) return `LimitRelay ${found} is out (you have ${VERSION}). Update it with the package manager you installed it with.`;
  const exe = which(how[0]);
  if (!exe) return `LimitRelay ${found} is out. Run: ${how[0]} ${how[1].join(' ')}`;
  console.log(`Updating ${VERSION} → ${found}: ${how[0]} ${how[1].join(' ')}`);
  const r = spawnSync(exe, how[1], { stdio: 'inherit', shell: /\.(cmd|bat)$/i.test(exe) });
  return r.status === 0 ? 'Updated. Run `limitrelay setup` again if the panel stops appearing.' : 'The update did not finish.';
}

export function completion(shell) {
  const words = 'watch best report models card run account use switch relay handoffs config settings auto theme warn crit cap notify bar setup uninstall doctor update support about completion version help';
  if (shell === 'bash') return `complete -W "${words}" limitrelay`;
  if (shell === 'zsh') return `compdef '_arguments "1:command:(${words})"' limitrelay`;
  if (shell === 'powershell') return `Register-ArgumentCompleter -Native -CommandName limitrelay -ScriptBlock { param($w) '${words}'.Split(' ') | Where-Object { $_ -like "$w*" } }`;
  if (shell === 'fish') return `complete -c limitrelay -f -a '${words}'`;
  throw new Error('use: limitrelay completion zsh|bash|fish|powershell');
}

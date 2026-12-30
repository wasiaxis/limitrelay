// The housekeeping commands a CLI is expected to have: config, handoffs, doctor, update, completion.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, realpathSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as accounts from './accounts.js';
import { WORDS } from './help.js';
import { config, current, DEFAULTS, home, mainDir, readJson, resetConfig, setConfig, stateDir, unsetConfig, which } from './core.js';
import { meter, THEMES } from './render.js';
import { profileBlocked, profiles } from './setup.js';
import { TOOLS } from './run.js';
import { VERSION, header } from './ui.js';
import { powershellExe } from './winbridge.js';
import { askNow, latest, after } from './updates.js';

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
  offer: (v) => (['always', 'never'].includes(v) ? v : percent(v)),
  auto: (v) => (bool(v) ? 'on' : 'off'),
  checkpoint: bool,
  status: bool,
  counts: bool,
  phoneApps: bool,
  notify: bool, bar: bool, tips: bool, goodbye: bool, keep: bool, opens: (v) => { if (!['app', 'terminal'].includes(v)) throw new Error('app or terminal'); return v; },
  alerts: (v) => { if (v === 'on') return 'all'; if (!['all', 'asks', 'off'].includes(v)) throw new Error('say all, asks or off'); return v; },
  updates: (v) => { if (!['notify', 'auto', 'off'].includes(v)) throw new Error('say notify, auto or off'); return v; },
  listen: (v) => { if (!/^[a-z]{2}$/.test(v)) throw new Error('see: limitrelay listen languages'); return v; },
  listenVoice: (v) => { if (!/^(woman|man|[a-z][fm]_[a-z]+)$/.test(v)) throw new Error('see: limitrelay listen voice'); return v; },
  listenHow: (v) => { if (!['short', 'simple', 'full'].includes(v)) throw new Error('say short, simple or full'); return v; },
  listenSpeed: (v) => { const n = Number(v); if (!(n >= 0.5 && n <= 4)) throw new Error('give a number from 0.5 to 4'); return n; },
  webhook: (v) => {
    if (!v || v === 'off') return '';
    if (!/^https:\/\/\S+$/.test(v)) throw new Error('give an https:// address, or off');
    return v;
  },
  clock: (v) => {
    if (!['on', 'off', '12', '24'].includes(String(v))) throw new Error('say on, off, 12 or 24');
    return v === 'on' ? '12' : String(v);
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
  ['offer', 'Widget offers to switch when the account in use reaches (%, always or never)'],
  ['warn', 'Warn me at (%)'],
  ['crit', 'Warn me strongly at (%)'],
  ['notify', 'Desktop notifications (on/off)'],
  ['alerts', 'When an AI needs you (all/asks/off)'],
  ['theme', `Colours (${Object.keys(THEMES).join('/')})`],
  ['bar', 'Panel under the terminal (on/off)'],
  ['panel', 'Panel size (full/compact)'],
  ['tips', 'Tips on the panel (on/off)'],
  ['goodbye', 'Goodbye line after a session (on/off)'],
  ['keep', 'Chats go on when their terminal closes, and open again after a restart (on/off)'],
  ['opens', 'Where a chat you open from the phone runs: app (the LimitRelay window) or terminal'],
  ['updates', 'New versions (notify/auto/off)'],
  ['status', 'Provider outage warnings'],
  ['counts', 'Share anonymous feature counts (on/off)'],
  ['webhook', 'Tell a web address when a limit resets'],
];

/** Asked at setup; Enter means no. */
export const COUNTS_ASK = 'Share which features you use, to help decide what to build? Anonymous counts only: no names, accounts, chats or files.';

/** The first run: each step is asked, then done; Enter takes the answer in capitals. */
export async function firstSteps(ask, steps, say = console.log, name = 'limitrelay') {
  const answer = async (question, usual) => {
    const said = (await ask(`\n  ${question} ${usual ? '[Y/n]' : '[y/N]'} `)).trim();
    return said ? /^y/i.test(said) : usual;
  };
  const step = async (run) => {
    try { say(await run()); } catch (e) { say(`  That did not work: ${e.message}\n  Check with: ${name} doctor`); }
  };
  if (await answer('Turn on the panel under your AI CLIs? It adds a status line to them and shortcuts to your shell.', true)) await step(steps.setup);
  if (await answer('Show your limits beside the clock, now and at every login?', true)) await step(steps.widget);
  if (steps.accounts && await answer('Add a second Claude or ChatGPT account now?', false)) await step(steps.accounts);
  if (steps.counts && await answer(COUNTS_ASK, false)) await step(steps.counts);
  say(`\n  Ready. ${name} shows your limits, ${name} help shows the rest.\n`);
}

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
  if (action === 'list') return Object.keys(DEFAULTS).filter((k) => !['custom', 'teamDir', 'teamName'].includes(k)).map((k) => `${k.padEnd(9)}${String(all[k]).padEnd(46)}${String(all[k]) === String(DEFAULTS[k]) ? 'default' : 'changed'}`).join('\n');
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
  if (action === 'remove') { for (const f of [file, file.replace(/\.md$/, '.full.txt'), file.replace(/\.md$/, '.log.json')]) rmSync(path.join(dir, f), { force: true }); return `Deleted ${file}`; }
  throw new Error('use: limitrelay handoffs list|show <n>|remove <n>|clear');
}

/** Every login with the room it has left, numbered for the menu. */
export function accountList(rows) {
  const items = [];
  const lines = [];
  for (const tool of Object.keys(accounts.TOOLS).filter((t) => which(t))) {
    lines.push('', TOOLS[tool].name);
    for (const account of accounts.names(tool)) {
      const row = rows.find((r) => r.provider === tool && (r.account ?? 'main') === account);
      const used = Object.values(row?.windows ?? {}).map((w) => current(w)?.pct).filter((v) => v != null);
      const left = used.length ? Math.round(100 - Math.max(...used)) : null;
      items.push({ tool, account });
      lines.push(`  ${String(items.length).padStart(2)}  ${accounts.selected(tool) === account ? '●' : ' '} ${account.padEnd(14)}${left === null ? 'no reading yet' : `${meter(100 - left, 16).join('')} ${String(left).padStart(3)}% left`}`);
    }
  }
  return { items, text: items.length ? ['Your accounts (● is used for the next window)', ...lines].join('\n') : 'Accounts work with Claude Code and Codex; neither is installed.' };
}

const APPS = { claude: 'Claude Code', codex: 'ChatGPT · Codex' };
const style = (code, t) => (process.stdout.isTTY && process.env.NO_COLOR === undefined ? `\x1b[${code}m${t}\x1b[0m` : t);
const key = (k) => style('1;7', ` ${k} `);

/** The account screen: who is signed in where, and what can be done about it. */
export function accountScreen(rows, emails = {}, message = '') {
  const lines = [header('Accounts'), '  Keep several logins and switch between them. Your chats and settings are shared.', ''];
  const items = [];
  for (const tool of Object.keys(accounts.TOOLS).filter((t) => which(t))) {
    lines.push(`  ${style('1', APPS[tool])}`);
    for (const account of accounts.names(tool)) {
      items.push({ tool, account });
      const row = rows.find((r) => r.provider === tool && (r.account ?? 'main') === account);
      const used = Object.values(row?.windows ?? {}).map((w) => current(w)?.pct).filter((v) => v != null);
      const room = used.length ? `${meter(Math.max(...used), 12).join('')} ${Math.round(100 - Math.max(...used))}% left` : style('2', 'no reading yet');
      const on = accounts.selected(tool) === account;
      const email = emails[`${tool} ${account}`];
      lines.push(`   ${key(items.length)}  ${accounts.label(tool, account).padEnd(10)} ${room}  ${on ? style('1;32', '● in use') : ''}`);
      if (email !== undefined) lines.push(`        ${style('2', email ?? 'not signed in: remove it and add it again')}`);
    }
    lines.push('');
  }
  if (!items.length) return { items, text: 'Accounts work with Claude Code and ChatGPT Codex; neither is installed.' };
  lines.push('  What would you like to do?', '',
    `   ${key(items.length > 1 ? `1-${items.length}` : '1')}  use that account from the next window`,
    `   ${key('a')}  add another account`,
    `   ${key('n')}  rename an account`,
    `   ${key('r')}  remove an account`,
    `   ${key('Enter')}  close`);
  if (message) lines.push('', `  ${message}`);
  return { items, text: lines.join('\n') };
}

/** Three steps, each saying what to do; an empty answer goes back. */
async function addSteps(ask, say, tool) {
  const tools = Object.keys(accounts.TOOLS).filter((t) => which(t));
  if (!tools.includes(tool)) {
    say(`\n  ${style('1', 'Step 1 of 3 · Which app is the other account for?')}\n`);
    tools.forEach((t, i) => say(`   ${key(i + 1)}  ${APPS[t]}`));
    tool = tools[Number((await ask('\n  Type a number (Enter goes back): ')).trim()) - 1];
    if (!tool) return '';
  }
  say(`\n  ${style('1', `Step 2 of 3 · Name this ${APPS[tool]} account`)}\n  A short word you will recognise, such as work or personal.`);
  const name = (await ask('\n  Name (Enter goes back): ')).trim();
  if (!name) return '';
  say(`\n  ${style('1', 'Step 3 of 3 · Sign in')}\n  Your browser will open. Sign in with the OTHER account.\n  If it shows the account you already use, sign out there first, or copy the link into a private window.`);
  if ((await ask('\n  Press Enter to open the browser, or type q to cancel: ')).trim().toLowerCase() === 'q') return '';
  const result = await accounts.add(tool, name);
  const added = accounts.names(tool).at(-1);
  if (!result.startsWith('Signed in') && !result.includes('already')) return result;
  say(`\n  ✓ ${result}`);
  if (/^y/i.test((await ask(`\n  Use "${added}" from the next window? (y/n): `)).trim())) accounts.use(tool, added);
  return `✓ "${added}" is ready.`;
}

export async function accountsMenu(ask, rows, say = console.log, first = null) {
  const emails = {};
  let message = '';
  if (first && process.stdout.isTTY) say('\x1b[2J\x1b[3J\x1b[H' + header('Accounts'));
  if (first) message = await addSteps(ask, say, first.tool).catch((e) => e.message);
  for (;;) {
    for (const tool of Object.keys(accounts.TOOLS).filter((t) => which(t))) {
      for (const account of accounts.names(tool)) {
        const at = `${tool} ${account}`;
        if (!emails[at]) emails[at] = await accounts.who(tool, account);
      }
    }
    const { items, text } = accountScreen(rows, emails, message);
    if (process.stdout.isTTY) say('\x1b[2J\x1b[H');
    say(text);
    if (!items.length) return;
    const answer = (await ask('\n  Your choice: ')).trim().toLowerCase();
    if (!answer || answer === 'q') return;
    message = '';
    try {
      if (answer === 'a') message = await addSteps(ask, say);
      else if (answer === 'n') {
        const pick = items[Number((await ask('  Which number should be renamed? (Enter goes back): ')).trim()) - 1];
        if (!pick) continue;
        const to = (await ask(`  New name for "${pick.account}": `)).trim();
        if (to) message = `✓ Renamed to "${accounts.rename(pick.tool, pick.account, to)}". You stay signed in.`;
      } else if (answer === 'r') {
        const number = (await ask('  Which number should be removed? (Enter goes back): ')).trim();
        if (!number) continue;
        const pick = items[Number(number) - 1];
        if (!pick) throw new Error('There is no such number.');
        if (pick.account === 'main') throw new Error('That is your own login and stays; only added accounts can be removed.');
        if (!/^y/i.test((await ask(`  Remove "${pick.account}" from ${APPS[pick.tool]}? (y/n): `)).trim())) continue;
        accounts.remove(pick.tool, pick.account);
        message = '✓ Removed. Your chats and settings are untouched.';
      } else {
        const pick = items[Number(answer) - 1];
        if (!pick) throw new Error('Type one of the keys shown above.');
        accounts.use(pick.tool, pick.account);
        message = `✓ ${APPS[pick.tool]} now uses "${pick.account}". Open a new window with: limitrelay ${pick.tool}`;
      }
    } catch (e) { message = e.message; }
  }
}

export const catalog = () => readJson(fileURLToPath(new URL('./catalog.json', import.meta.url)), { checked: '', tools: [], retired: [] });
export const CATEGORIES = { agent: 'Coding agents', mcp: 'MCP servers', local: 'Run models yourself', editor: 'Editors and agent apps', helper: 'Helpers' };
// only coding agents run under the panel; the rest of the catalog is for the leaderboard
const agents = () => catalog().tools.filter((t) => !t.category);
const short = (n) => (n == null ? '–' : n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${Math.round(n / 1e3)}k` : String(n));

/** The CLIs LimitRelay works with, then the others people use, most downloaded first. */
export function toolList() {
  const { checked, retired } = catalog();
  const all = agents();
  const { hidden, custom } = config();
  const known = (t) => Boolean(TOOLS[t.id]);
  const row = (t) => {
    const here = Boolean(which(t.command));
    const state = hidden.includes(t.id) ? 'hidden' : here ? 'installed' : t.get;
    return `  ${here ? '✓' : '·'} ${t.name.padEnd(13)}${t.command.padEnd(14)}${short(t.weekly).padStart(6)}${short(t.stars).padStart(7)}  ${state}`;
  };
  const extra = Object.keys(custom).filter((id) => !all.some((t) => t.id === id)).map((id) => ({ id, name: id, command: custom[id].command, get: 'added by you' }));
  const by = (a, b) => (b.weekly ?? 0) - (a.weekly ?? 0) || (b.stars ?? 0) - (a.stars ?? 0);
  const head = `    ${'name'.padEnd(13)}${'command'.padEnd(14)}${'npm/wk'.padStart(6)}${'stars'.padStart(7)}`;
  return ['Works with LimitRelay', head, ...[...all.filter(known), ...extra].sort(by).map(row), '',
    'Also popular (add one: limitrelay tools add <command>)', ...all.filter((t) => !known(t)).sort(by).map(row), '',
    ...retired.map((r) => `Retired: ${r.name} (${r.since}), use ${r.instead}`),
    `Figures from npm and GitHub on ${checked}; stars can include editor extensions.`].join('\n');
}

/** Installs one CLI with npm, the only kind we can do safely by ourselves; says where to get the rest. */
export function installTool(name) {
  const t = agents().find((x) => x.id === name || x.command === name);
  if (!t) throw new Error(`not in the list: ${name ?? ''} (see: limitrelay tools)`);
  if (which(t.command)) return `${t.name} is already installed.`;
  if (!t.npm) return `${t.name}: install it from ${t.get}, then run: limitrelay setup shell`;
  const npm = which('npm');
  if (!npm) throw new Error('npm is needed: get Node.js from https://nodejs.org');
  console.log(`Running: npm install -g ${t.npm}`);
  const r = spawnSync(/\.(cmd|bat)$/i.test(npm) ? `"${npm}"` : npm, ['install', '-g', t.npm], { stdio: 'inherit', shell: /\.(cmd|bat)$/i.test(npm) });
  return r.status === 0 ? `${t.name} is installed. Run \`${t.command}\` once to sign in, then: limitrelay setup shell`
    : `${t.name} was not installed; npm's message above says why.`;
}

// these CLIs update themselves, however they were installed
const SELF = { claude: ['update'], codex: ['update'], antigravity: ['update'], opencode: ['upgrade'], copilot: ['update'], cursor: ['update'], grok: ['update'] };

/** How to update an installed CLI: its own updater, or npm only if npm is what installed it. */
export function updateCommand(t) {
  const exe = which(t.command);
  if (!exe) return null;
  if (SELF[t.id]) return [exe, SELF[t.id], `${t.command} ${SELF[t.id].join(' ')}`];
  let real = exe;
  try { real = realpathSync(exe); } catch { /* keep the path */ }
  const byNpm = t.npm && (/node_modules/.test(real) || /[\\/]npm[\\/][^\\/]+\.cmd$/i.test(exe));
  const npm = which('npm');
  return byNpm && npm ? [npm, ['install', '-g', `${t.npm}@latest`], `npm install -g ${t.npm}@latest`] : null;
}

const runShown = ([exe, args, text]) => {
  console.log(`\nRunning: ${text}`);
  const shell = /\.(cmd|bat)$/i.test(exe);
  return spawnSync(shell ? `"${exe}"` : exe, args, { stdio: 'inherit', shell }).status === 0;
};

/** `tools update` lists what would run; `tools update <name|all>` runs it. */
export function updateTools(name) {
  const here = agents().filter((t) => which(t.command));
  if (!name) {
    return ['Installed AI tools and how each is updated', '', ...here.map((t) => `  ${t.name.padEnd(14)}${updateCommand(t)?.[2] ?? 'with whatever you installed it with'}`),
      '', 'Run one: limitrelay tools update <name>   all of them: limitrelay tools update all'].join('\n');
  }
  const chosen = name === 'all' ? here : here.filter((t) => t.id === name || t.command === name);
  if (!chosen.length) throw new Error(`${name} is not installed (see: limitrelay tools)`);
  return chosen.map((t) => {
    const how = updateCommand(t);
    if (!how) return `${t.name}: update it with whatever you installed it with`;
    return `${t.name}: ${runShown(how) ? 'done' : 'the update did not finish; see the message above'}`;
  }).join('\n');
}

/** Popularity of AI developer tools. `fresh` asks npm and GitHub now and shows the change since the shipped figures. */
export async function leaderboard(fresh, category = '', fetcher = fetch) {
  const { checked, tools: all } = catalog();
  const wanted = category === 'all' ? Object.keys(CATEGORIES) : [category || 'agent'];
  if (!wanted.every((c) => CATEGORIES[c])) throw new Error(`categories: ${Object.keys(CATEGORIES).join(', ')}, all`);
  const get = async (url) => {
    try { const res = await fetcher(url, { headers: { 'User-Agent': 'limitrelay' }, signal: AbortSignal.timeout(10000) }); return res.ok ? await res.json() : null; } catch { return null; }
  };
  const figures = async (t) => {
    if (!fresh) return t;
    const weekly = t.npm ? (await get(`https://api.npmjs.org/downloads/point/last-week/${t.npm}`))?.downloads : undefined;
    const stars = t.repo ? (await get(`https://api.github.com/repos/${t.repo}`))?.stargazers_count : undefined;
    return { ...t, weekly: weekly ?? t.weekly, stars: stars ?? t.stars, change: weekly && t.weekly ? Math.round((weekly / t.weekly - 1) * 100) : null };
  };
  const out = [];
  for (const c of wanted) {
    const rows = await Promise.all(all.filter((t) => (t.category ?? 'agent') === c && (t.weekly != null || t.stars != null)).map(figures));
    // agents all have downloads to compare; the other groups mostly only have stars
    rows.sort((a, b) => (c === 'agent' ? (b.weekly ?? 0) - (a.weekly ?? 0) : 0) || (b.stars ?? 0) - (a.stars ?? 0));
    out.push('', CATEGORIES[c], `    ${'name'.padEnd(22)}${'npm/week'.padStart(9)}${'stars'.padStart(8)}${fresh ? 'change'.padStart(9) : ''}`,
      ...rows.map((t, i) => `${String(i + 1).padStart(2)}  ${t.name.padEnd(22)}${short(t.weekly).padStart(9)}${short(t.stars).padStart(8)}${fresh ? (t.change == null ? '–' : `${t.change > 0 ? '▲' : t.change < 0 ? '▼' : ''}${Math.abs(t.change)}%`).padStart(9) : ''}  ${t.command && which(t.command) ? '✓ you have it' : ''}`.trimEnd()));
  }
  return [...out.slice(1), '', fresh ? `Live figures; change is since ${checked}.` : `Figures from ${checked}. For today's: limitrelay trending --fresh`,
    `Other lists: limitrelay trending ${Object.keys(CATEGORIES).slice(1).join('|')}|all`,
    'Popularity, not a verdict on quality. Missing one? limitrelay suggest'].join('\n');
}

/** After setup, for people who have none or few of the CLIs. Nothing is installed unless picked. */
export async function offerTools(ask) {
  const missing = agents().filter((t) => TOOLS[t.id] && t.npm && !which(t.command));
  if (!missing.length) return '';
  console.log(`\nAI tools you do not have yet:\n${missing.map((t, i) => `  ${i + 1}  ${t.name.padEnd(14)}npm install -g ${t.npm}`).join('\n')}`);
  const picked = (await ask('Numbers to install, separated by spaces (Enter to skip): ')).split(/[\s,]+/).map((n) => missing[Number(n) - 1]).filter(Boolean);
  if (!picked.length) return 'Nothing installed. Later: limitrelay tools install <name>';
  return picked.map((t) => installTool(t.id)).join('\n');
}

/** `tools hide|show <id>`, `tools add <command> [flag]`, `tools remove <id>`. */
export function tools([action, id, flag] = []) {
  if (!action) return `${toolList()}\n\nChange what you see: limitrelay tools hide|show <name> · order: limitrelay config set order codex,claude`;
  const { hidden, custom } = config();
  const found = agents().find((t) => t.id === id || t.command === id);
  const key = found?.id ?? id;
  if (action === 'install') return installTool(id);
  if (action === 'update') return updateTools(id);
  if (action === 'hide' || action === 'show') {
    if (!TOOLS[key]) throw new Error(`not a tool LimitRelay knows: ${id ?? ''}`);
    setConfig({ hidden: action === 'hide' ? [...new Set([...hidden, key])] : hidden.filter((h) => h !== key) });
    return `${TOOLS[key].name}: ${action === 'hide' ? 'hidden from the panel and menus' : 'shown again'}`;
  }
  if (action === 'add') {
    const command = found?.command ?? id;
    if (!/^[\w.-]+$/.test(command ?? '')) throw new Error('use: limitrelay tools add <command> [prompt flag, e.g. -i, or positional]');
    if (TOOLS[key] && !custom[key]) throw new Error(`${TOOLS[key].name} is already supported`);
    setConfig({ custom: { ...custom, [key]: { command, name: found?.name ?? command, flag: flag ?? found?.flag ?? '' } } });
    return `Added ${command}. Run \`limitrelay setup shell\` and open a new tab.${flag ?? found?.flag ? '' : ' Moving work to it opens it and prints the handoff file for you to point it at.'}`;
  }
  if (action === 'remove') {
    if (!custom[key]) throw new Error('only tools you added can be removed; hide the others');
    const { [key]: _, ...rest } = custom;
    setConfig({ custom: rest });
    return `Removed ${key}.`;
  }
  throw new Error('use: limitrelay tools [install|update|hide|show|add|remove] <name>');
}

const tint = (code, text) => (process.stdout.isTTY && process.env.NO_COLOR === undefined ? `\x1b[${code}m${text}\x1b[0m` : text);

export function doctor() {
  const rows = [];
  let bad = 0;
  const check = (ok, what, fix = '') => {
    if (!ok) bad += 1;
    rows.push(`  ${tint(ok ? 32 : 31, ok ? '✓' : '✗')} ${what}${ok || !fix ? '' : `\n      ${tint(33, `→ ${fix}`)}`}`);
  };
  check(Number(process.versions.node.split('.')[0]) >= 18, `Node ${process.versions.node}`, 'install Node 18 or newer');
  if (process.platform === 'win32') {
    check(Boolean(powershellExe()), 'Windows can show the panel under a CLI', 'needs Windows 10 (1809) or newer');
    check(!profileBlocked(), 'PowerShell loads your profile', profileBlocked());
    check(profiles().some(({ file }) => existsSync(file) && readFileSync(file, 'utf8').includes('# >>> limitrelay >>>')), 'panel opens by itself in new terminals', 'limitrelay setup shell');
  }
  else check(Boolean(which('python3')), 'python3 for the terminal panel', 'install Python 3');
  const found = Object.values(TOOLS).filter((t) => which(t.exe));
  check(found.length > 0, `AI CLIs: ${found.map((t) => t.exe).join(', ') || 'none'}`, 'install claude, codex, agy, opencode, copilot, cursor-agent or qwen');
  const claude = readJson(path.join(mainDir('claude'), 'settings.json'), {});
  if (which('claude')) check(Boolean(claude.statusLine?.command?.includes('limitrelay')) || Object.keys(claude.enabledPlugins ?? {}).some((k) => k.startsWith('limitrelay@')), 'Claude Code reports its limits', 'limitrelay setup claude');
  const rcs = ['.zshrc', '.bashrc'].map((f) => path.join(process.env.ZDOTDIR || home(), f));
  if (process.platform !== 'win32') check(rcs.some((f) => existsSync(f) && readFileSync(f, 'utf8').includes('# >>> limitrelay >>>')), 'panel opens by itself in new terminals', 'limitrelay setup shell');
  return `${rows.join('\n')}\n\n  ${bad ? tint(33, `${bad} thing${bad > 1 ? 's' : ''} to fix, shown with →`) : tint(32, 'Everything is ready.')}`;
}

/** The Windows setup puts the widget back by itself: starting it here too would be in its way. */
export const widgetComesBack = (at = root) => /\/AppData\/Local\/Programs\/LimitRelay\/app$/i.test(at.replace(/\\/g, '/'));

/** How this copy was installed decides how it is updated. */
export function updater() {
  const at = root.replace(/\\/g, '/');
  if (at.includes('/Cellar/')) return ['brew', ['upgrade', 'limitrelay']];
  if (/\/scoop\/apps\//i.test(at)) return ['scoop', ['update', 'limitrelay']];
  // npm's own global folder; pnpm, yarn and bun keep theirs elsewhere and are left to them
  if (/\/(lib|npm)\/node_modules\/limitrelay$/i.test(at)) return ['npm', ['install', '-g', 'limitrelay@latest']];
  if (existsSync(path.join(root, '.git'))) return ['git', ['-C', root, 'pull', '--ff-only']];
  const raw = 'https://raw.githubusercontent.com/wasiaxis/limitrelay/main';
  if (at.endsWith('/.local/share/limitrelay/current')) return ['bash', ['-c', `curl -fsSL ${raw}/install.sh | bash`]];
  if (/\/AppData\/Local\/limitrelay\/current$/i.test(at)) return ['powershell', ['-NoProfile', '-Command', `irm ${raw}/install.ps1 | iex`]];
  const assets = 'https://github.com/wasiaxis/limitrelay/releases/latest/download';
  // the installers with Node.js inside: get the new one, check it, run it
  if (/\/AppData\/Local\/Programs\/LimitRelay\/app$/i.test(at)) {
    return ['powershell', ['-NoProfile', '-Command', `$ErrorActionPreference='Stop'; $n='LimitRelay-Setup-x64.exe'; $f="$env:TEMP\\$n"; Invoke-WebRequest "${assets}/$n" -OutFile $f -UseBasicParsing; $s=(New-Object Net.WebClient).DownloadString('${assets}/SHA256SUMS'); $w=(($s -split "\`n" | Where-Object { $_ -like "* $n" }) -split ' ')[0]; if ((Get-FileHash $f -Algorithm SHA256).Hash -ne $w) { throw 'Checksum does not match' }; $p = Start-Process $f '/SILENT','/SUPPRESSMSGBOXES' -PassThru; $null = $p.Handle; $p.WaitForExit(); if ($p.ExitCode) { throw "Setup stopped (code $($p.ExitCode)); your version was kept" }`]];
  }
  if (at.endsWith('/.local/share/limitrelay/app')) {
    const name = `limitrelay-linux-${process.arch}.run`;
    return ['bash', ['-c', `set -e; d=$(mktemp -d); trap 'rm -rf "$d"' EXIT; cd "$d"; curl -fsSLO ${assets}/${name}; curl -fsSLO ${assets}/SHA256SUMS; grep " ${name}$" SHA256SUMS | sha256sum -c - >/dev/null; sh ${name}`]];
  }
  return null;
}

/** A git checkout left on another branch goes back to main, unless that would leave work behind. */
export function toMain(at, git = 'git') {
  const run = (...args) => spawnSync(git, ['-C', at, ...args], { encoding: 'utf8' });
  const branch = run('branch', '--show-current').stdout.trim();
  if (branch === 'main') return null;
  const stay = (why) => `Update: this folder is on ${branch || 'a single commit'} and ${why}. Nothing was changed; switch to main, then run limitrelay update.`;
  if (run('fetch', '--quiet', 'origin', 'main').status !== 0) return stay('main could not be fetched');
  if (run('status', '--porcelain', '--untracked-files=no').stdout.trim()) return stay('has changes that are not committed');
  if (run('merge-base', '--is-ancestor', 'HEAD', 'origin/main').status !== 0) return stay('has commits that are not in main');
  return run('switch', '--quiet', 'main').status === 0 ? null : stay('could not switch to main');
}

export async function update(run = true) {
  // only looking also tells the widget, so that its card shows
  const found = await (run ? latest() : askNow());
  if (!found) return `You have ${VERSION}. Could not ask GitHub for the newest version.`;
  const newer = after(found);
  if (!newer) return `Version: LimitRelay ${VERSION} is up to date.`;
  const how = updater();
  if (!how || !run) return `LimitRelay ${found} is out (you have ${VERSION}). Update it with the package manager you installed it with.`;
  const exe = which(how[0]);
  if (!exe) return `LimitRelay ${found} is out. Run: ${how[0]} ${how[1].join(' ')}`;
  console.log(`  ${VERSION}  →  ${tint('1;32', found)}\n  ${tint(2, `${how[0]} ${how[1].join(' ')}`)}\n`);
  const left = how[0] === 'git' && toMain(root, exe);
  if (left) return left;
  const r = spawnSync(exe, how[1], { stdio: 'inherit', shell: /\.(cmd|bat)$/i.test(exe) });
  return r.status === 0 ? `Updated: LimitRelay ${found} is ready.\nTip: run limitrelay setup again to get anything new.` : 'Update: did not finish; the message above says why.';
}

export function completion(shell) {
  const words = WORDS.join(' ');
  if (shell === 'bash') return `complete -W "${words}" limitrelay lmr`;
  if (shell === 'zsh') return `compdef '_arguments "1:command:(${words})"' limitrelay lmr`;
  if (shell === 'powershell') return `Register-ArgumentCompleter -Native -CommandName limitrelay,lmr -ScriptBlock { param($w) '${words}'.Split(' ') | Where-Object { $_ -like "$w*" } }`;
  if (shell === 'fish') return `complete -c limitrelay -f -a '${words}'\ncomplete -c lmr -f -a '${words}'`;
  throw new Error('use: limitrelay completion zsh|bash|fish|powershell');
}

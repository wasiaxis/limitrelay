// Runs an AI CLI with the panel under it, and moves the work to another account or AI when asked or at the cap.
import { execFile, spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as accounts from './accounts.js';
import * as profiles from './profiles.js';
import * as swap from './switch.js';
import { config, current as window, mainDir, now, openUrl, readJson, start, stateDir, SUPPORT, which, writeJson } from './core.js';
import { checked as picked, usual, fitted, words as pickWords } from './choice.js';
import { prompt, slug, transcript, writeHandoff } from './handoff.js';
import { readAll, readNow } from './index.js';
import { show, watch, whereabouts } from './attention.js';
import { carry, nameOf, rename } from './names.js';
import { chatOf as chatIn, folderOf, given as nameGiven, newest, openTwin } from './twins.js';
import { tail } from './recent.js';
import { notify } from './insights.js';
import { name, table } from './render.js';
import { rank } from './advice.js';
import { farewell } from './ui.js';
import { bridgeArgs, powershellExe } from './winbridge.js';
import { available, checkBehind } from './updates.js';
import { update } from './manage.js';

const bin = fileURLToPath(new URL('../bin/limitrelay.js', import.meta.url));
const bridge = fileURLToPath(new URL('./bridge.py', import.meta.url)), host = fileURLToPath(new URL('./host.py', import.meta.url));
/** Opens the chats again that were cut off, in the background: src/chat.js. */
export const bringBack = () => { if (config().keep && !process.env.LIMITRELAY_NO_BACK) spawn(process.execPath, [bin, 'chat', 'back'], { detached: true, stdio: 'ignore', windowsHide: true }).on('error', () => {}).unref(); };

const PRINT = ['-p', '--print', '--prompt'];
export const TOOLS = {
  claude: { exe: 'claude', name: 'Claude', prompt: (p) => [p], resume: (id) => (id ? ['--resume', id] : ['--continue']), print: PRINT,
    subs: ['mcp', 'plugin', 'auth', 'config', 'update', 'doctor', 'install', 'setup-token', 'agents'] },
  codex: { exe: 'codex', name: 'Codex', prompt: (p) => [p], resume: (id) => ['resume', id || '--last'], print: [],
    subs: ['exec', 'e', 'review', 'login', 'logout', 'mcp', 'plugin', 'app-server', 'remote-control', 'app', 'completion', 'update', 'doctor', 'sandbox', 'debug', 'archive', 'delete', 'unarchive', 'exec-server', 'features', 'help'] },
  antigravity: { exe: 'agy', name: 'Antigravity', prompt: (p) => ['-i', p], resume: () => ['--continue'], print: PRINT,
    subs: ['usage', 'models', 'login', 'logout', 'mcp', 'plugin', 'plugins', 'update', 'help', 'changelog', 'install', 'agent', 'agents', 'acp', 'server', 'conversations', 'mic-serve', 'remote-control'] },
  opencode: { exe: 'opencode', name: 'OpenCode', prompt: (p) => ['--prompt', p], resume: (id) => (id ? ['--session', id] : ['--continue']), print: [],
    subs: ['upgrade', 'update', 'uninstall', 'acp', 'api', 'debug', 'auth', 'mcp', 'plugin', 'migrate', 'models', 'stats', 'run', 'session', 'service', 'reload', 'pair', 'serve'] },
  copilot: { exe: 'copilot', name: 'Copilot CLI', prompt: (p) => ['-i', p], resume: (id) => (id ? [`--resume=${id}`] : ['--continue']), print: PRINT,
    // AWS also ships a `copilot`: its commands pass through untouched
    subs: ['login', 'logout', 'mcp', 'help', 'init', 'update', 'version', 'plugin', 'completion', 'app', 'env', 'svc', 'job', 'deploy', 'pipeline', 'task', 'secret', 'storage'] },
  cursor: { exe: 'cursor-agent', name: 'Cursor CLI', prompt: (p) => [p], resume: () => ['--continue'], print: PRINT, subs: ['login', 'logout', 'status', 'mcp', 'update', 'ls', 'resume', 'models', 'whoami', 'help', 'install-shell-integration'] },
  qwen: { exe: 'qwen', name: 'Qwen Code', prompt: (p) => ['-i', p], resume: (id) => (id ? ['--resume', id] : ['--continue']), print: PRINT, subs: ['mcp', 'extensions', 'auth', 'hooks', 'skills'] },
  pi: { exe: 'pi', name: 'Pi', prompt: (p) => [p], resume: () => ['--continue'], print: PRINT, subs: ['install', 'remove', 'uninstall', 'update', 'list', 'config', 'auth', 'mcp'] },
  // takes no first message when it starts: the panel types it once the message box is there
  kimi: { exe: 'kimi', name: 'Kimi Code', prompt: () => [], types: 'context:', resume: (id) => (id ? ['--session', id] : ['--continue']), print: PRINT,
    subs: ['login', 'acp', 'web', 'doctor', 'export', 'migrate', 'import-sessions', 'update', 'upgrade', 'help', 'mcp', 'plugin'] },
  grok: { exe: 'grok', name: 'Grok Build', prompt: (p) => [p], resume: (id) => (id ? ['--resume', id] : ['--continue']), print: ['-p', '--single'],
    subs: ['about', 'agent', 'agent-host', 'ah', 'automations', 'bedrock', 'clone', 'cloud', 'completions', 'dashboard', 'doctor', 'du', 'env', 'export', 'generate-rule', 'rule', 'help', 'inspect', 'leader', 'login', 'logout', 'mcp', 'memory', 'models', 'persist', 'plugin', 'sessions', 'setup', 'team', 'trace', 'update', 'usage', 'version', 'whoami', 'worker', 'worktree', 'wrap'] },
  gemini: { exe: 'gemini', name: 'Gemini CLI', prompt: (p) => ['-i', p], resume: (id) => ['--resume', id || 'latest'], print: ['-p', '--prompt'], subs: ['mcp', 'extensions', 'skills', 'hooks'] },
  kiro: { exe: 'kiro-cli', name: 'Kiro', prompt: (p) => ['chat', p], resume: (id) => (id ? ['chat', '--resume-id', id] : ['chat', '--resume']), print: ['--no-interactive'], subs: ['login', 'logout', 'whoami', 'mcp', 'acp', 'update', 'doctor', 'settings', 'agent', 'help'] },
  devin: { exe: 'devin', name: 'Devin', prompt: (p) => ['--', p], resume: (id) => (id ? ['--resume', id] : ['--continue']), print: ['-p', '--print'], subs: ['auth', 'mcp', 'acp', 'update', 'help'] },
  deepseek: { exe: 'deepseek', name: 'DeepSeek', prompt: (p) => [p], print: PRINT, subs: ['login', 'logout', 'doctor', 'update'] },
};

// CLIs the user added with `limitrelay tools add`
export const ready = () => { for (const [id, c] of Object.entries(config().custom)) {
  TOOLS[id] ??= { exe: c.command, name: c.name, print: PRINT, subs: [], prompt: (p) => (c.flag === 'positional' ? [p] : c.flag ? [c.flag, p] : []) };
} };
ready();
/** Options you want at every start of this AI, from the settings. */
export const startWords = (tool) => { const l = config().starts?.[tool]; return Array.isArray(l) ? l.filter((w) => typeof w === 'string') : []; };
/** The same arguments with these first; an option that was typed for this one start wins over the same one here. */
export function withWords(tool, args, mine = startWords(tool)) {
  const flag = (l, i) => (l[i] === '-c' ? `-c ${String(l[i + 1]).split('=')[0]}` : l[i].split('=')[0]), had = new Set(args.map((_, i) => flag(args, i)).filter((f) => f.startsWith('-')));
  const groups = []; mine.forEach((w, i) => { if (w.startsWith('-') || !groups.length) groups.push({ of: flag(mine, i), all: [w] }); else groups.at(-1).all.push(w); });
  const add = groups.filter((g) => !had.has(g.of)).flatMap((g) => g.all);
  return tool === 'kiro' && args[0] === 'chat' ? ['chat', ...add, ...args.slice(1)] : [...add, ...args];
}

// AIs whose own phone app can show a terminal chat, and how to ask for that
export const PHONE = { claude: ['--remote-control'], antigravity: ['--remote-control'] };
/** The same arguments with the phone app's added. Last, because Claude would take a prompt after it for its name. */
export const withPhone = (tool, args) => (!PHONE[tool] || args.includes('--') || args.some((a) => /^--(remote-control|rc)(=|$)/.test(a)) ? args : [...args, ...PHONE[tool]]);

export const toolFor = (word) => Object.keys(TOOLS).find((k) => k === word || TOOLS[k].exe === word) ?? null;
export const installed = () => Object.keys(TOOLS).filter((k) => !config().hidden.includes(k) && which(TOOLS[k].exe));
/** The user's order first, then anything it does not mention. */
export const preferred = () => [...new Set([...config().order, ...Object.keys(TOOLS)])];

/** Scripts, one-off prompts and subcommands run untouched. */
export function passthrough(tool, args, tty = Boolean(process.stdin.isTTY && process.stdout.isTTY)) {
  const t = TOOLS[tool];
  const flags = ['-h', '--help', '-v', '-V', '--version', ...(t?.print ?? [])];
  return !tty || args.some((a) => flags.includes(a)) || Boolean(t?.subs.includes(args[0]));
}

/** False once a window has reached its cap. A tool that reports no limit always has room; so does one with any free quota group. */
export function hasRoom(rows, tool, account) {
  const { cap5h, capweek } = config();
  const groups = rows.filter((r) => r.provider === tool && (!account || !r.account || r.account === account) && Object.keys(r.windows).length);
  return !groups.length || groups.some((r) => Object.entries(r.windows).every(([k, w]) => window(w).pct < (k === 'five_hour' ? cap5h : capweek)));
}
export function warnLow(rows, tool) {
  const mine = rank(rows.filter((r) => r.provider === tool))[0];
  if (!mine || 100 - mine.left < config().crit) return '';
  const other = rank(rows.filter((r) => r.provider !== tool))[0];
  return `LimitRelay: only ${mine.left}% left on ${TOOLS[tool].name}.${other && other.left > mine.left ? ` ${name(other.row)} has ${other.left}% (Ctrl+] then r to move).` : ''}`;
}
export const spare = (rows, tool, now_) => (accounts.TOOLS[tool] ? accounts.names(tool).find((n) => n !== now_ && hasRoom(rows, tool, n)) : undefined);
export const next = (rows, tool) => {
  const have = installed();
  return preferred().find((t) => t !== tool && have.includes(t) && hasRoom(rows, t));
};

/** Asks the supervisor around this chat to act. False when there is none. */
export function request(data) {
  const file = process.env.LIMITRELAY_SUPERVISOR;
  if (!file) return false;
  writeJson(file, data);
  if (['switch', 'relay'].includes(data.action)) process.send?.({ moved: true }); // asked from the chat box: src/inside.js
  return true;
}

export function python() {
  if (process.platform === 'win32') return null;
  const exe = which('python3');
  return exe && spawnSync(exe, ['-I', '-c', ''], { stdio: 'ignore', timeout: 10000 }).status === 0 ? exe : null;
}

/** Lines the full panel needs: one per AI and account, plus its frame, the summary and the keys. */
export function panelHeight() {
  if (config().panel !== 'full') return 2;
  const expected = { claude: 1, codex: 1, antigravity: 2 };
  const n = Math.max(readNow().length, installed().reduce((sum, t) => sum + (expected[t] ?? 0), 0));
  return n ? Math.min(n, 8) + 4 : 2;
}

const panelInClaude = () => Object.entries(readJson(path.join(mainDir('claude'), 'settings.json'), {}).enabledPlugins ?? {})
  .some(([k, on]) => on && k.startsWith('limitrelay@'));

function launch(cmd, args, tool, env, requestFile, away = null) {
  const wanted = process.stdout.isTTY && (config().bar || away);
  const py = wanted ? python() : null;
  const ps = wanted ? powershellExe() : null;
  const rows = process.env.LIMITRELAY_HOSTED || tool === 'claude' && panelInClaude() ? 0 : panelHeight();
  const opts = { rows, request: requestFile, dir: stateDir(), inside: [process.execPath, bin, 'inside'], bar: [process.execPath, bin, 'bar', `--tool=${tool ?? ''}`, '--desk'], desk: [process.execPath, bin], keep: Boolean(tool && config().keep && !process.env.LIMITRELAY_HOSTED) };
  if (ps) return spawn(ps, bridgeArgs(opts, cmd, args), { stdio: 'inherit', env });
  if (!py) {
    // no panel here (Windows, or no python3): show where the limits stand before the CLI takes the screen
    if (tool && process.stdout.isTTY && config().bar) console.log(`${table(readNow())}\n\nThe live panel is not available here. Keep \`limitrelay watch\` open in a second window for live figures.\n`);
    return start(cmd, args, { stdio: 'inherit', env, windowsHide: false });
  }
  const all = ['-I', bridge, JSON.stringify(opts), cmd, ...args];
  return away ? spawn(py, ['-I', host, ...away, `${requestFile}.last`, py, ...all], { stdio: 'ignore', env }) : spawn(py, all, { stdio: 'inherit', env }); // its terminal is gone: it gets one that nobody sees
}

/** Every AI is at its cap: show when each comes back and open the first that does. */
async function waitForRoom(tool) {
  notify('Every AI is at its limit; waiting for the first reset');
  for (;;) {
    const rows = await readAll();
    const free = installed().includes(tool) && hasRoom(rows, tool) ? tool : next(rows, tool);
    if (free) return free;
    process.stdout.write(`\x1b[2J\x1b[H${table(rows)}\n\nEvery AI is at its limit. Your work is safe on this computer.\nThe first one with room opens here by itself · Ctrl+C to close\n`);
    await new Promise((r) => setTimeout(r, 60000));
  }
}

/** `chosen` pins this window to one account, whatever new windows use. */
const READS = { claude: '--add-dir', copilot: '--add-dir', kimi: '--add-dir', antigravity: '--add-dir', cursor: '--add-dir', qwen: '--include-directories' };
const ALWAYS = ['claude', 'copilot', 'kimi']; // the others learned it later: an older version would refuse to start
/** What starts an AI with a briefing: the first message, and leave to read that folder without stopping to ask. */
async function briefed(tool, file, from) {
  const said = prompt(file, from), flag = READS[tool];
  const knows = flag && (ALWAYS.includes(tool) || await new Promise((resolve) => {
    execFile(which(TOOLS[tool].exe), ['--help'], { timeout: 5000, encoding: 'utf8', windowsHide: true, shell: process.platform === 'win32' }, (_, out, err) => resolve(`${out}${err}`.includes(flag)));
  }).catch(() => false));
  return [said, [...TOOLS[tool].prompt(said), ...(knows ? [flag, path.dirname(file)] : [])]];
}
/** The chat an AI was opened with, when its arguments say so. */
/** How much Claude may do without asking, as you had set it in this chat. Claude itself starts from the beginning when a chat is
 *  opened again, and then waits for a yes you did not expect. Going without any permissions is never taken along. */
export function modeOf(file) {
  let mode = ''; try { for (const m of tail(file, 4194304).matchAll(/^\{"type":"permission-mode","permissionMode":"(\w+)"/gm)) mode = m[1]; } catch { /* not there */ }
  return ['auto', 'acceptEdits', 'plan'].includes(mode) ? mode : '';
}
let about = null;
export function moded(exe, args, mode, helps = () => spawnSync(exe, ['--help'], { encoding: 'utf8', timeout: 6000, windowsHide: true, shell: /\.(cmd|bat)$/i.test(exe) }).stdout ?? '') {
  if (!mode || args.some((a) => /^(--permission-mode(=|$)|--dangerously-skip-permissions$)/.test(a))) return args;
  about ??= /--permission-mode[\s\S]{0,400}/.exec(helps())?.[0] ?? '';
  return new RegExp(`\\b${mode}\\b`).test(about) ? ['--permission-mode', mode, ...args] : args;
}
/** The name you gave a chat, for Claude's own title in the terminal too. Only where this Claude knows how to take it. */
let takes = null;
export function titled(tool, exe, args, given = '', helps = () => spawnSync(exe, ['--help'], { encoding: 'utf8', timeout: 6000, windowsHide: true, shell: /\.(cmd|bat)$/i.test(exe) }).stdout ?? '') {
  const name = tool === 'claude' && !args.some((a) => /^(-n|--name)(=|$)/.test(a)) && (nameOf(named(args) ?? '') || given);
  if (!name || name.startsWith('-')) return args;
  takes ??= /--name\b/.test(helps());
  return takes ? ['--name', name, ...args] : args;
}
const named = (args) => { const at = args.findIndex((a) => /^(--session|--resume|-s|-r|resume)$/.test(a)); return at >= 0 && /^[\w-]{8,}$/.test(args[at + 1] ?? '') ? args[at + 1] : /^--resume=([\w-]{8,})$/.exec(args.find((a) => a.startsWith('--resume=')) ?? '')?.[1]; };
/** What the panel types for an AI that takes no first message. */
const saying = (tool, text) => (TOOLS[tool]?.types && text ? { LIMITRELAY_SAY: text, LIMITRELAY_READY: TOOLS[tool].types } : {});

/** Why a chat ended, on this computer only: the time, the AI and the reason, never what was said. A chat that is gone without a line here was cut off. */
const endings = () => path.join(stateDir(), 'ended.log');
function ended(tool, why) {
  try { try { if (statSync(endings()).size > 200000) writeFileSync(endings(), readFileSync(endings(), 'utf8').split('\n').slice(-500).join('\n')); } catch { /* the first one */ } appendFileSync(endings(), `${new Date().toISOString()}  ${process.pid}  ${tool ?? 'other'}  ${String(why).replace(/\s+/g, ' ').slice(0, 200)}\n`, { mode: 0o600 }); } catch { /* the disk is full or away */ }
}
/** Did the chat with this number end in the ordinary way? */
export const saidWhy = (pid) => { try { return readFileSync(endings(), 'utf8').split('\n').some((l) => l.split('  ')[1] === String(pid) && !l.includes('  trouble: ')); } catch { return false; } };
/** The AI was cut off (a crash, or the computer ended it), as opposed to having been closed. Ctrl+C, a closed terminal and an ordinary end are not. */
export const crashed = (code) => [132, 133, 134, 135, 136, 137, 138, 139].includes(code) || (code >= 0xc0000000 && code !== 0xc000013a);

export async function supervise(word, args = [], first = null, chosen = null) {
  let tool = toolFor(word);
  const cmd = tool ? which(TOOLS[tool].exe) : which(word);
  if (!cmd) throw new Error(`${word} is not installed`);
  if (passthrough(tool, args) || process.env.LIMITRELAY_SUPERVISOR) {
    // subcommands (login, mcp…) act on your main setup; a one-off prompt uses the selected account
    const env = !tool || process.env.LIMITRELAY_SUPERVISOR || TOOLS[tool].subs.includes(args[0]) ? process.env : accounts.env(tool, accounts.current(tool));
    const child = start(cmd, args, { stdio: 'inherit', env, windowsHide: false });
    return new Promise((resolve) => child.on('close', (code) => resolve(code ?? 1)));
  }
  if (tool === 'claude') { // the same conversation twice, each without the other's work: go to the open one instead
    const goes = args.some((a) => /^(--resume(=.*)?|--continue|-c|-r)$/.test(a)), id = goes ? named(args) ?? (args.some((a) => /^(--continue|-c)$/.test(a)) ? (await transcript('claude', process.cwd(), 0).catch(() => null))?.id : '') : '';
    const twin = id && !process.env.LIMITRELAY_HOSTED_ACCOUNT ? openTwin(id, process.cwd(), swap.open()) : null;
    if (twin && process.stdin.isTTY && process.stdout.isTTY) {
      const { createInterface } = await import('node:readline/promises'), rl = createInterface({ input: process.stdin, output: process.stdout });
      const said = await rl.question(`\nThis chat is open already${nameOf(twin) ? `: ${nameOf(twin)}` : ''}. Opened twice, neither knows what the other does.\n  1  Go to the open one (recommended)\n  2  Open it here as well\n  Choose [1]: `).catch(() => '1'); rl.close();
      if (said.trim() !== '2') { const seen = await Promise.resolve(show(twin)).catch(() => false); if (seen === false) console.log('It is in another window or in the LimitRelay app.'); return 0; }
    }
    const at = args.findIndex((a) => /^(--resume|-r)$/.test(a)); if (!twin && id && named(args) && at >= 0) { const last = newest(id, process.cwd()); if (last !== id) args = args.map((a, i) => (i === at + 1 ? last : a)); } // an older copy leads to where the work went on
  }
  checkBehind();
  // remote control was on when the computer went down: it comes back with the first chat
  if (readJson(path.join(stateDir(), 'remote.json'), {}).wanted) import('./plus.js').then(async (p) => (await p.plus())?.revive()).catch(() => {});
  // a word before a long task, when this AI is nearly used up
  const low = tool && warnLow(readNow(), tool);
  if (low && process.stdout.isTTY) console.log(low);
  const requestFile = path.join(stateDir(), 'requests', `${process.pid}.json`);
  mkdirSync(path.dirname(requestFile), { recursive: true });
  // which chat is open here, as Claude's status line says; other windows in this folder have their own
  const chat = () => { try { return readFileSync(`${requestFile}.chat`, 'utf8').trim(); } catch { return named(runArgs); } };
  process.on('SIGINT', () => {}); // Ctrl+C belongs to the AI
  let child = null;
  let closing = false; // the tab was closed or we were told to quit: stop the AI cleanly and do not reopen it
  let away = null; // its terminal was closed and the AI goes on without it: [columns, rows]
  const keeps = () => Boolean(tool && config().keep);
  let leaves = () => {}; // writes down what became of this chat: 'you' closed it, or some 'other' program did
  for (const sig of ['SIGTERM', 'SIGHUP']) process.on(sig, () => {
    if (sig === 'SIGHUP' && !hosted && !closing && child?.keeps && keeps()) return child.kill('SIGHUP'); // the bridge lets go of the terminal, and the work goes on
    if (sig === 'SIGHUP' && away) return;
    if (!closing && tool) leaves('other'); if (!closing) { ended(tool, sig === 'SIGHUP' ? 'its terminal was closed' : 'it was told to end'); if (keeps()) bringBack(); else swap.remember(null); } // not by you: it is opened again
    closing = true; child?.kill(away ? 'SIGTERM' : sig);
  });
  // trouble beside the chat, such as an update under way, must not end the chat
  let last_ = ''; const trouble = (e) => { const t = `trouble: ${e?.code ?? ''} ${e?.message ?? e}`; if (t !== last_) ended(tool, last_ = t); if (['EIO', 'EPIPE'].includes(e?.code) && e?.syscall === 'write') { if (away || child?.keeps && keeps()) return; closing = true; child?.kill('SIGHUP'); } };
  process.on('uncaughtException', trouble); process.on('unhandledRejection', trouble); const falls = [];
  let exe = cmd;
  let hosted = process.env.LIMITRELAY_HOSTED; // it has no terminal, only the LimitRelay window
  const same = process.env.LIMITRELAY_HOSTED_ACCOUNT; // a chat that moves into the window stays on its account
  delete process.env.LIMITRELAY_HOSTED_ACCOUNT;
  for (const f of ['.size', '.away']) rmSync(`${requestFile}${f}`, { force: true });
  const opened = now();
  let ours = process.env.LIMITRELAY_OWN === '1'; // its terminal window was opened for this chat alone
  delete process.env.LIMITRELAY_OWN;
  let phone = args.some((a) => /^--(remote-control|rc)(=|$)/.test(a)); // in the AI's own phone app; stays so through every change
  let carried = /Read (.+?\.md) first/.exec(first ?? '')?.[1] ?? null; // the briefing this chat began with, until it is certain that the AI has it on record
  let title = ''; // the name you gave this chat: it stays, whatever account or AI it goes on with
  let mode = ''; // and how much Claude may do without asking
  let pick = {}; // the model, how long it thinks and what it may do, chosen for this chat: src/choice.js
  try { pick = process.env.LIMITRELAY_HOSTED_PICK ? picked(tool, JSON.parse(process.env.LIMITRELAY_HOSTED_PICK)) : tool ? usual(tool) : {}; } catch { /* as the AI has it */ }
  delete process.env.LIMITRELAY_HOSTED_PICK;
  let say = first; // the message this run starts with
  let runArgs = first ? [...args, ...TOOLS[tool].prompt(first)] : args;
  let account = tool && swap.how(tool) ? (chosen ?? (hosted && same && swap.names(tool).includes(same) ? same : swap.now(tool))) : 'main';
  let where = whereabouts();
  if (tool && swap.cutOff().length) bringBack(); // the computer was started again, or something ended them
  const unwatch = process.stdout.isTTY ? watch(() => ({ tool, account, cwd: process.cwd(), request: requestFile, pid: process.pid, where }), (t) => TOOLS[t]?.name ?? word) : () => {};
  for (;;) {
    rmSync(requestFile, { force: true });
    rmSync(`${requestFile}.stop`, { force: true });
    rmSync(`${requestFile}.chat`, { force: true });
    const started = now();
    if (account !== 'main' && accounts.TOOLS[tool]) accounts.share(tool, account);
    const own = tool ? swap.start(tool, account) : { env: process.env, args: [] };
    const env = { ...own.env, LIMITRELAY_SUPERVISOR: requestFile, LIMITRELAY_TOOL: tool ?? '', LIMITRELAY_ACCOUNT: account, LIMITRELAY_BAR: process.platform === 'win32' ? '' : '1', ...saying(tool, say) };
    say = null;
    if (tool && swap.names(tool).length > 1 && process.stdout.isTTY) console.log(`LimitRelay: ${TOOLS[tool].name} · account "${swap.label(tool, account)}"${accounts.TOOLS[tool] && accounts.pinned(tool) === account ? ' (tied to this project)' : ''}`);
    // `goesOn`: an earlier chat was opened again, so what is on record belongs to this window from the start
    const goesOn = runArgs.some((a) => /^(--resume(=.*)?|--continue|--session|-c|-r|-s|resume)$/.test(a));
    const me = { tool, account, cwd: process.cwd(), request: requestFile, at: started, goesOn, from: named(runArgs), ours, where, ends: true, logs: true, kept: true, pick, ...(hosted ? { hosted } : {}) };
    const own_ = { ...me, pid: process.pid };
    if (title && !nameOf(own_)) try { rename(own_, title); } catch { /* it goes on without */ }
    swap.here(me); // `ends`: it knows how to close and reopen when asked
    child = launch(exe, [...own.args, ...fitted(tool, exe, withWords(tool, titled(tool, exe, moded(exe, phone || config().phoneApps ? withPhone(tool, withWords(tool, runArgs, pickWords(tool, pick))) : withWords(tool, runArgs, pickWords(tool, pick)), tool === 'claude' ? mode : ''), title)), env)], tool, env, requestFile, away);
    child.keeps = Boolean(!hosted && python() && config().bar && process.stdout.isTTY);
    let kept_ = '', beat = 0;
    const record = () => { if (!keeps() || closing) return; const k = { tool, account, cwd: process.cwd(), chat: chat() ?? '', at: started, goesOn }, said = JSON.stringify(k); if (said !== kept_) { kept_ = said; swap.remember(k); } else if (++beat % 40 === 0) swap.stillHere(); };
    leaves = (by) => { const id = chat(); if (id) swap.ends({ tool, account, cwd: process.cwd(), chat: id, at: started, goesOn, title: nameOf(own_) || title, by }); };
    record();
    let asked = null;
    let checking = false;
    let told = false;
    const stop = () => {
      if (process.platform !== 'win32') return child.kill('SIGTERM');
      // ask the panel to close the CLI, so that it can put the console back; force it only if it does not
      writeFileSync(`${requestFile}.stop`, '');
      const running = child;
      setTimeout(() => { if (running.exitCode === null) spawnSync('taskkill', ['/T', '/F', '/PID', String(running.pid)]); }, powershellExe() ? 4000 : 0).unref();
    };
    let moved = { id: named(runArgs), tries: 0 };
    const poll = setInterval(() => {
      record();
      if (!away && existsSync(`${requestFile}.away`)) leave_().catch(() => {});
      if (tool === 'claude') { // on another account Claude goes on in a copy: it takes the chat's name along
        const id = chat(); if (id && id !== moved.id) moved = { id, tries: 20 };
        if (moved.tries > 0) { moved.tries--; try { if (carry(id, path.join(mainDir('claude'), 'projects', slug(process.cwd())))) moved.tries = 0; } catch { /* a name is not worth stopping for */ } }
      }
      const r = readJson(requestFile, null);
      if (!r || asked) return;
      rmSync(requestFile, { force: true });
      if (r.action === 'support' || r.action === 'suggest') return openUrl(r.action === 'support' ? SUPPORT.repo : SUPPORT.ideas); // the AI keeps running
      if (r.action === 'add') return swap.add(tool); // in a window of its own; the AI keeps running
      if (r.action === 'switch' && r.account && (r.account === account || !swap.names(tool).includes(r.account))) return;
      asked = r;
      if (['relay', 'switch'].includes(r.action)) swap.here({ ...me, moving: r.action === 'relay' ? r.target ?? 'next' : tool }); // so that nobody asks twice
      stop();
    }, 500);
    /** The terminal is gone. What has begun goes on; a chat in which nothing was said is over. */
    const leave_ = async () => {
      try { away = readFileSync(`${requestFile}.away`, 'utf8').split(' '); } catch { away = ['110', '36']; }
      if (!/^\d+$/.test(away[0]) || !/^\d+$/.test(away[1])) away = ['110', '36'];
      process.stdout.write = process.stderr.write = (_, a, b) => { const f = typeof a === 'function' ? a : b; if (f) setImmediate(f); return true; };
      hosted = randomBytes(8).toString('hex'); process.env.LIMITRELAY_HOSTED = hosted; ours = false; where = { hosted: true };
      Object.assign(me, { hosted, ours, where }); swap.here(me); if (!existsSync(`${requestFile}.size`)) writeFileSync(`${requestFile}.size`, away.join(' '), { mode: 0o600 });
      const t = await transcript(tool, process.cwd(), started, account, chat()).catch(() => null);
      if (!goesOn && !carried && !(t && t.mtime >= started)) { asked = { action: 'close' }; return stop(); }
      ended(tool, 'trouble: its terminal was closed, it goes on without'); notify(`Your ${TOOLS[tool].name} chat goes on without its terminal. It is in the LimitRelay window and on your phone.`);
    };
    const auto = setInterval(async () => {
      if (checking || asked || !tool || config().auto !== 'on') return;
      checking = true;
      try {
        const rows = await readAll(undefined, 25);
        if (hasRoom(rows, tool, account)) return;
        const t = await transcript(tool, process.cwd(), started, account, chat());
        if (t && now() - t.mtime < 20) return; // still answering
        const other = spare(rows, tool, account);
        const to = other ? null : next(rows, tool);
        if (other) asked = { action: 'switch', account: other, why: `${account} reached its cap` };
        else if (to) asked = { action: 'relay', target: to, why: `${tool} reached its cap` };
        else if (!told) { told = true; notify('Every AI is at its limit'); return; }
        else return;
        notify(other ? `Switching ${tool} to account "${other}"` : `Moving your work to ${TOOLS[to].name}`);
        stop();
      } finally { checking = false; }
    }, Number(process.env.LIMITRELAY_CHECK_MS) || 30000);
    const code = await new Promise((resolve) => {
      child.on('close', (c) => resolve(c ?? 1));
      child.on('error', () => resolve(1));
    });
    clearInterval(poll);
    clearInterval(auto);
    title = nameOf(own_) || nameGiven(chatIn(own_), own_.cwd, tool);
    if (!asked && !closing && tool && crashed(code)) { // it is opened again, where it was; not for ever
      ended(tool, `trouble: it was cut off (${code})`); while (falls.length && now() - falls[0] > 600) falls.shift();
      if (falls.push(now()) < 3) { asked = { action: 'reopen', why: 'it was cut off' }; notify(`${TOOLS[tool].name} stopped by itself. It is open again, where you were.`); }
    }
    // an AI that does not say which conversation is open: its name is kept by the conversation too, for Recent
    if (title && tool && !chat()) try { const t = await transcript(tool, process.cwd(), started, account); if (t?.id && (goesOn || t.mtime >= started)) rename(own_, title, t.id); } catch { /* it keeps the name while it is open */ }
    else if (title && chat()) try { rename(own_, title); } catch { /* as above */ }
    rmSync(requestFile, { force: true });
    if (closing || !asked || !tool || asked.action === 'close') {
      if (!closing || !keeps()) swap.remember(null); // you closed it
      const other = !closing && !asked && tool && code === 143; // told to end, and not by you or by us
      if (!closing && tool) leaves(other ? 'other' : 'you'); if (other) notify(`Another program ended your ${TOOLS[tool].name} chat in ${path.basename(process.cwd())}. Nothing is lost: open it again under Recent.`);
      for (const f of ['.chat', '.size', '.seen', '.away', '.last']) rmSync(`${requestFile}${f}`, { force: true });
      if (!closing) ended(tool, asked?.action === 'close' ? 'closed from the LimitRelay window or the phone' : other ? 'another program ended it (143)' : `ended (${code})`);
      swap.here(null);
      unwatch();
      if (!closing && !hosted && process.stdout.isTTY && config().goodbye) console.log(farewell(readNow(), opened));
      // updating waits until the session is over, so nothing changes under a running AI
      const v = available();
      if (v && !closing && process.stdout.isTTY && (!hosted || config().updates === 'auto')) console.log(config().updates === 'auto' ? await update() : `LimitRelay ${v} is out · run: limitrelay update`);
      return asked?.action === 'close' ? 0 : code;
    }

    mode = tool === 'claude' && chat() ? modeOf(path.join(folderOf(process.cwd()), `${chat()}.jsonl`)) : '';
    // turned on inside the chat with /remote-control
    if (tool === 'claude' && !phone) phone = Boolean((await transcript(tool, process.cwd(), started, account, chat()))?.phone);
    if (asked.action === 'pick') { try { pick = picked(tool, asked.pick); } catch (e) { console.log(`LimitRelay: ${e.message}`); } }
    else if (pick.access && (pick.access === 'full' || tool === 'claude')) { // what was set in the chat since counts (Claude writes it down); full access is never taken along
      const { access, ...rest } = pick; pick = mode || access === 'full' ? rest : { ...rest, access: 'ask' };
    }
    if (['reopen', 'pick'].includes(asked.action)) {
      const t = await transcript(tool, process.cwd(), started, account, chat());
      runArgs = t && (goesOn || t.mtime >= started) ? (TOOLS[tool].resume?.(t.id) ?? []) : goesOn ? (TOOLS[tool].resume?.(chat()) ?? []) : carried ? (await briefed(tool, carried, 'another AI'))[1] : [];
      continue;
    }
    if (asked.action === 'switch' && swap.how(tool) === 'signin') {
      const t = await transcript(tool, process.cwd(), started, account, chat());
      console.log(`\nLimitRelay: sign in to ${TOOLS[tool].name} with the other account. Your conversation reopens afterwards.`);
      if (await profiles.change(tool)) console.log(`LimitRelay: the sign-in did not finish; ${TOOLS[tool].name} may ask you to sign in.`);
      runArgs = t ? TOOLS[tool].resume() : [];
      continue;
    }
    if (asked.action === 'switch' && swap.how(tool) === 'handoff') {
      // these keep each account's chats apart, so the other account reads a handoff instead
      const name = asked.account ?? swap.others([], tool, account)[0]?.name;
      if (!name) { console.log(`LimitRelay: no other ${TOOLS[tool].name} account yet. Add one: limitrelay switch add ${tool}`); runArgs = TOOLS[tool].resume?.() ?? []; continue; }
      const t = await transcript(tool, process.cwd(), started, account);
      const file = carried || (t && t.mtime >= started) ? await writeHandoff(tool, tool, process.cwd(), { note: asked.note, why: 'you changed account', since: started, account, carried: goesOn ? null : carried }) : null;
      swap.use(tool, name);
      console.log(`\nLimitRelay: ${TOOLS[tool].name} account ${swap.label(tool, account)} → ${swap.label(tool, name)}${file ? `\nHandoff: ${file}` : ''}`);
      account = name;
      carried = file;
      [say, runArgs] = file ? await briefed(tool, file, `my other ${TOOLS[tool].name} account`) : [null, []];
      continue;
    }
    if (asked.action === 'switch') {
      const rows = await readAll(undefined, 60);
      const name = asked.account ?? spare(rows, tool, account);
      if (!name) { console.log('LimitRelay: no other account has room. Add one: limitrelay account add claude|codex <name>'); runArgs = TOOLS[tool].resume?.() ?? []; continue; }
      const t = await transcript(tool, process.cwd(), started, account, chat());
      accounts.use(tool, name);
      const said = `We are now on the "${name}" account. Same conversation: continue exactly where you stopped.${asked.note ? `\n\n${asked.note}` : ''}`;
      // carry on only if something was said during this run; otherwise there is nothing to resume
      runArgs = t && t.mtime >= started ? [...TOOLS[tool].resume(t.id), said] : carried ? (await briefed(tool, carried, 'another AI'))[1] : [];
      console.log(`\nLimitRelay: ${tool} account ${account} → ${name}`);
      account = name;
      continue;
    }

    const known = asked.target && which(TOOLS[asked.target]?.exe) ? asked.target : null;
    console.log(`\nLimitRelay: moving your work${known ? ` to ${TOOLS[known].name}` : ''}, in this same window. A few seconds…`);
    const write = (target) => writeHandoff(tool, target, process.cwd(), { note: asked.note, why: asked.why, since: started, account, chat: chat(), carried: goesOn ? null : carried });
    const early = known && write(known); // written while the limits are read
    early?.catch(() => {});
    const rows = await readAll(undefined, 60);
    const to = known ?? ((n) => (n && which(TOOLS[n]?.exe) ? n : null))(next(rows, tool)) ?? await waitForRoom(tool);
    const from = TOOLS[tool].name;
    const file = await (early || write(to));
    console.log(`\nLimitRelay: ${TOOLS[tool].name} → ${TOOLS[to].name}\nHandoff: ${file}\n`);
    tool = to;
    exe = which(TOOLS[tool].exe);
    account = asked.account && swap.names(tool).includes(asked.account) ? asked.account : !accounts.TOOLS[tool] ? swap.selected(tool) : hasRoom(rows, tool, accounts.chosen(tool)) ? accounts.chosen(tool) : (spare(rows, tool, null) ?? accounts.chosen(tool));
    carried = file;
    try { pick = asked.pick ? picked(tool, asked.pick) : usual(tool); } catch { pick = {}; }
    [say, runArgs] = await briefed(tool, file, from);
  }
}

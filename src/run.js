// Runs an AI CLI with the panel under it, and moves the work to another account or AI when asked or at the cap.
import { execFile, spawn, spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as accounts from './accounts.js';
import * as profiles from './profiles.js';
import * as swap from './switch.js';
import { config, current as window, mainDir, now, openUrl, readJson, start, stateDir, SUPPORT, which, writeJson } from './core.js';
import { prompt, transcript, writeHandoff } from './handoff.js';
import { readAll, readNow } from './index.js';
import { watch, whereabouts } from './attention.js';
import { notify } from './insights.js';
import { name, table } from './render.js';
import { rank } from './advice.js';
import { farewell } from './ui.js';
import { bridgeArgs, powershellExe } from './winbridge.js';
import { available, checkBehind } from './updates.js';
import { update } from './manage.js';

const bin = fileURLToPath(new URL('../bin/limitrelay.js', import.meta.url));
const bridge = fileURLToPath(new URL('./bridge.py', import.meta.url));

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
  deepseek: { exe: 'deepseek', name: 'DeepSeek', prompt: (p) => [p], print: PRINT, subs: ['login', 'logout', 'doctor', 'update'] },
};

// CLIs the user added with `limitrelay tools add`
for (const [id, c] of Object.entries(config().custom)) {
  TOOLS[id] ??= { exe: c.command, name: c.name, print: PRINT, subs: [], prompt: (p) => (c.flag === 'positional' ? [p] : c.flag ? [c.flag, p] : []) };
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

function python() {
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

function launch(cmd, args, tool, env, requestFile) {
  const wanted = process.stdout.isTTY && config().bar;
  const py = wanted ? python() : null;
  const ps = wanted ? powershellExe() : null;
  const rows = tool === 'claude' && panelInClaude() ? 0 : panelHeight();
  const opts = { rows, request: requestFile, dir: stateDir(), inside: [process.execPath, bin, 'inside'], bar: [process.execPath, bin, 'bar', `--tool=${tool ?? ''}`, '--desk'], desk: [process.execPath, bin] };
  if (ps) return spawn(ps, bridgeArgs(opts, cmd, args), { stdio: 'inherit', env });
  if (!py) {
    // no panel here (Windows, or no python3): show where the limits stand before the CLI takes the screen
    if (tool && process.stdout.isTTY && config().bar) console.log(`${table(readNow())}\n\nThe live panel is not available here. Keep \`limitrelay watch\` open in a second window for live figures.\n`);
    return start(cmd, args, { stdio: 'inherit', env, windowsHide: false });
  }
  return spawn(py, ['-I', bridge, JSON.stringify(opts), cmd, ...args], { stdio: 'inherit', env });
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
const named = (args) => { const at = args.findIndex((a) => /^(--session|--resume|-s|-r|resume)$/.test(a)); return at >= 0 && /^[\w-]{8,}$/.test(args[at + 1] ?? '') ? args[at + 1] : /^--resume=([\w-]{8,})$/.exec(args.find((a) => a.startsWith('--resume=')) ?? '')?.[1]; };
/** What the panel types for an AI that takes no first message. */
const saying = (tool, text) => (TOOLS[tool]?.types && text ? { LIMITRELAY_SAY: text, LIMITRELAY_READY: TOOLS[tool].types } : {});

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
  for (const sig of ['SIGTERM', 'SIGHUP']) process.on(sig, () => { closing = true; child?.kill(sig); });
  let exe = cmd;
  const opened = now();
  const ours = process.env.LIMITRELAY_OWN === '1'; // its terminal window was opened for this chat alone
  delete process.env.LIMITRELAY_OWN;
  let phone = args.some((a) => /^--(remote-control|rc)(=|$)/.test(a)); // in the AI's own phone app; stays so through every change
  let carried = /Read (.+?\.md) first/.exec(first ?? '')?.[1] ?? null; // the briefing this chat began with, until it is certain that the AI has it on record
  let say = first; // the message this run starts with
  let runArgs = first ? [...args, ...TOOLS[tool].prompt(first)] : args;
  let account = tool && swap.how(tool) ? (chosen ?? swap.now(tool)) : 'main';
  const where = whereabouts();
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
    const me = { tool, account, cwd: process.cwd(), request: requestFile, at: started, goesOn, ours, where, ends: true };
    swap.here(me); // `ends`: it knows how to close and reopen when asked
    child = launch(exe, [...own.args, ...(phone || config().phoneApps ? withPhone(tool, runArgs) : runArgs)], tool, env, requestFile);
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
    const poll = setInterval(() => {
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
    rmSync(requestFile, { force: true });
    if (closing || !asked || !tool || asked.action === 'close') {
      rmSync(`${requestFile}.chat`, { force: true });
      swap.here(null);
      unwatch();
      if (!closing && process.stdout.isTTY && config().goodbye) console.log(farewell(readNow(), opened));
      // updating waits until the session is over, so nothing changes under a running AI
      const v = available();
      if (v && !closing && process.stdout.isTTY) console.log(config().updates === 'auto' ? await update() : `LimitRelay ${v} is out · run: limitrelay update`);
      return asked?.action === 'close' ? 0 : code;
    }

    // turned on inside the chat with /remote-control
    if (tool === 'claude' && !phone) phone = Boolean((await transcript(tool, process.cwd(), started, account, chat()))?.phone);
    if (asked.action === 'reopen') {
      const t = await transcript(tool, process.cwd(), started, account, chat());
      runArgs = t && (goesOn || t.mtime >= started) ? (TOOLS[tool].resume?.(t.id) ?? []) : goesOn ? (TOOLS[tool].resume?.() ?? []) : carried ? (await briefed(tool, carried, 'another AI'))[1] : [];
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
      const file = carried || (t && t.mtime >= started) ? await writeHandoff(tool, tool, process.cwd(), { why: 'you changed account', since: started, account, carried: goesOn ? null : carried }) : null;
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
      const said = `We are now on the "${name}" account. Same conversation: continue exactly where you stopped.`;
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
    [say, runArgs] = await briefed(tool, file, from);
  }
}

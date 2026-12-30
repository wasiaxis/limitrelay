#!/usr/bin/env node
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as desktop from '../src/desktop.js';
import * as profiles from '../src/profiles.js';
import * as swap from '../src/switch.js';
import * as accounts from '../src/accounts.js';
import { best, blockedUntil, check as checkLimit, line, paces, pick, report } from '../src/advice.js';
import { serve as serveMcp } from '../src/mcp.js';
import * as checkpoints from '../src/checkpoint.js';
import { play } from '../src/demo.js';
import * as queue from '../src/queue.js';
import * as status from '../src/status.js';
import * as team from '../src/team.js';
import * as looks from '../src/look.js';
import * as widget from '../src/widget.js';
import * as counts from '../src/counts.js';
import * as copies from '../src/copies.js';
import { card } from '../src/card.js';
import * as dialogs from '../src/dialogs.js';
import { whereabouts } from '../src/attention.js';
import * as clock from '../src/clock.js';
import { notify } from '../src/insights.js';
import { config, openUrl, readJson, setConfig, stateDir, SUPPORT, writeJson } from '../src/core.js';
import { prompt, transcript, writeHandoff } from '../src/handoff.js';
import { providers, readAll, readNow, refreshAll, refreshOne } from '../src/index.js';
import { perModel } from '../src/models.js';
import * as live from '../src/live.js';
import * as manage from '../src/manage.js';
import { bar, box, modelTable, name, statusText, table, thin, until, when } from '../src/render.js';
import { available, begin, check, checkBehind, ended, later, progress, rehearse } from '../src/updates.js';
import * as usage from '../src/usage.js';
import * as focus from '../src/focus.js';
import * as tasks from '../src/tasks.js';
import * as remind from '../src/remind.js';
import { cli, commandHelp, helpText, unknown, WORDS, longer } from '../src/help.js';
import { about, checklist, goodbye, header, help, nextSteps, support, VERSION, welcome } from '../src/ui.js';
import { bringBack, installed, next, preferred, request, supervise, TOOLS, toolFor } from '../src/run.js';
import { adopt, previous, previousAgy, profileBlocked, setup, uninstall } from '../src/setup.js';
import { serveCodex } from '../src/statusline.js';

const realCli = fileURLToPath(import.meta.url);

async function stdinJson() {
  let text = '';
  for await (const chunk of process.stdin) text += chunk;
  try { return [JSON.parse(text), text]; } catch { return [{}, text]; }
}

function passOn(old, text) {
  const r = spawnSync(old.command, { shell: true, input: text, encoding: 'utf8', timeout: 4000, windowsHide: true });
  process.stdout.write(r.stdout || '');
}

async function statusline(kind) {
  const [input, text] = await stdinJson();
  if (kind === 'agy') {
    providers.antigravity.record(providers.antigravity.fromStatusLine(input));
    if (input.transcript_path && input.workspace?.current_dir) {
      const file = path.join(stateDir(), 'agy-sessions.json');
      writeJson(file, { ...readJson(file, {}), [input.workspace.current_dir]: input.transcript_path });
    }
    if (previousAgy()?.command) passOn(previousAgy(), text);
    else if (!process.env.LIMITRELAY_BAR) console.log(bar(providers.antigravity.fromStatusLine(input), 'antigravity', input.terminal_width || 100)[0]);
    return;
  }
  sayChat(input.session_id);
  providers.claude.record(providers.claude.fromStatusLine(input), 'status line', accounts.inside('claude'), { chat: input.session_id, mark: input.cost?.total_api_duration_ms });
  usage.recordCost(input, accounts.inside('claude'));
  if (previous()?.command) return passOn(previous(), text);
  const row = providers.claude.read().find((r) => r.account === accounts.inside('claude'));
  console.log(statusText(accounts.names('claude').length > 1 || accounts.label('claude', 'main') !== 'main' ? `Claude · ${accounts.label('claude', accounts.inside('claude'))}` : 'Claude', row?.windows));
}

/** What Ctrl+] offers under a running CLI. */
function menu(rows, tool, desk = null) {
  const keys = [];
  const have = installed();
  if (tool && next(rows, tool)) keys.push({ key: 'r', label: `move to ${TOOLS[next(rows, tool)].name}`, request: { action: 'relay', target: next(rows, tool) } });
  const kind = tool && swap.how(tool);
  if (kind === 'signin') keys.push({ key: 'a', label: 'other account', request: { action: 'switch' } });
  else if (kind) {
    const others = swap.others(rows, tool, swap.now(tool)).slice(0, 3);
    others.forEach((o, i) => keys.push({ key: 'abc'[i], label: `account ${o.label}${o.used === null ? '' : ` (${o.used}%)`}`, request: { action: 'switch', account: o.name } }));
    keys.push({ key: 'n', label: others.length ? 'add account' : 'add a second account', request: { action: 'add' } });
  }
  if (tool) preferred().filter((t) => t !== tool && have.includes(t)).forEach((target, i) => keys.push({ key: String(i + 1), label: TOOLS[target].name, request: { action: 'relay', target } }));
  // speak and picture only for a panel that knows them: an older one would take them for a move
  if (tool && desk) keys.push({ key: 'v', label: desk.now?.live ? 'done speaking' : 'speak', request: {}, now: desk.now }, { key: 'p', label: 'picture', request: {} }, { key: 's', label: desk.now?.live && desk.now.kind === 'listen' ? 'stop reading' : 'listen', request: {} }, { key: 'f', label: 'refresh', request: {} }, { key: 'w', label: 'chat window', request: {} });
  if (tool) keys.push({ key: 'l', label: 'any lmr command', request: {} });
  keys.push({ key: 'd', label: 'details', request: { action: 'details' } });
  keys.push({ key: 'm', label: 'more AIs', request: { action: 'more' } });
  keys.push({ key: '?', label: 'support us', request: { action: 'support' } }, { key: '!', label: 'suggest', request: { action: 'suggest' } });
  return keys;
}

/** Another computer in a window here, for supporters. */
async function otherPc(words) {
  const { plus, withPcs } = await import('../src/plus.js');
  if (!(await plus()) || !withPcs()) await locked('pc');
  return (await plus()).pcs(words);
}

/** A feature for supporters that is not open here. In a terminal a card with buttons, and on once it is open; elsewhere an error in words. */
async function locked(id) {
  const { offer, talks, words } = await import('../src/shop.js');
  if (!talks()) throw new Error(words(id));
  if (!(await offer(id))) process.exit(0);
}

/** Tells the LimitRelay window around this chat which chat it is, so that a move takes the right one. */
function sayChat(id) {
  if (process.env.LIMITRELAY_SUPERVISOR && process.env.LIMITRELAY_TOOL === 'claude' && /^[\w-]{8,64}$/.test(id ?? '')) try { writeFileSync(`${process.env.LIMITRELAY_SUPERVISOR}.chat`, id); } catch { /* the newest chat is used then */ }
}

async function relay(target, note) {
  const to = target ? toolFor(target) : null;
  if (target && !to) throw new Error(`unknown AI: ${target}`);
  if (request({ action: 'relay', target: to, note, why: 'you asked' })) return console.log(`Moving to ${to ? TOOLS[to].name : 'the next AI with room'}…`);
  // an AI that runs its commands from a service of its own, as OpenCode does, does not say which window it is in: the only chat open here is meant
  const near = process.stdin.isTTY || process.env.CLAUDECODE ? [] : swap.open().filter((w) => w.tool && w.tool !== to && w.cwd === process.cwd());
  if (near.length === 1) { writeJson(near[0].request, { action: 'relay', target: to, note, why: 'you asked' }); return console.log(`Moving to ${to ? TOOLS[to].name : 'the next AI with room'}, in the same window…`); }
  const rows = await readAll(undefined, 30);
  // from a plain terminal: the AI that was used last in this folder
  const talks = await Promise.all(Object.keys(TOOLS).map(async (t) => [t, (await transcript(t, process.cwd()))?.mtime ?? 0]));
  const [latest, at] = talks.sort((a, b) => b[1] - a[1])[0];
  const from = process.env.CLAUDECODE ? 'claude' : at ? latest : config().order.find((t) => installed().includes(t));
  const pick = to ?? next(rows, from);
  if (!pick) throw new Error('no other AI with room is installed');
  const file = await writeHandoff(from, pick, process.cwd(), { note, account: swap.how(from) === 'handoff' ? swap.now(from) : undefined, chat: from === 'claude' ? process.env.CLAUDE_CODE_SESSION_ID : undefined });
  if (process.stdin.isTTY && process.stdout.isTTY) process.exitCode = await supervise(pick, [], prompt(file, TOOLS[from].name));
  else console.log(`Handoff written: ${file}\nRun in a terminal here: limitrelay run ${TOOLS[pick].exe}   then tell it to read that file.`);
}

/** `switch`, `switch work`, `switch codex work`, `switch add codex`: inside a chat it is the chat that moves. */
async function switchAccount(first, second, { chat, all }) {
  if (first === 'add') {
    const tool = toolFor(second ?? '') ?? (process.env.LIMITRELAY_TOOL || 'claude');
    if (!swap.how(tool)) throw new Error(`use: ${cli()} switch add claude|codex|copilot|opencode|qwen|kimi|pi|agy|cursor`);
    if (dialogs.available()) { swap.add(tool); return console.log(`A window opens to add a ${swap.title(tool)} account.`); }
    return console.log(`Run in a terminal: ${cli()} ${accounts.TOOLS[tool] ? 'account' : 'profile'} add ${tool} <short name>`);
  }
  const mine = process.env.LIMITRELAY_SUPERVISOR ? process.env.LIMITRELAY_TOOL : process.env.CLAUDECODE || chat ? 'claude' : null;
  // a plain Claude window is on the login its own folder says, whatever new windows use
  const at = process.env.LIMITRELAY_SUPERVISOR || mine !== 'claude' ? (t) => swap.now(t) : (t) => (t === 'claude' ? accounts.inside(t) : swap.now(t));
  const named = first ? toolFor(first) : null;
  const name = named ? second : first;
  const rows = await readAll(undefined, 30);
  // with nothing named it only lists: looking must never move the chat it is run from
  let tool = named ?? (name || chat ? mine : null);
  if (!tool && name) {
    const owners = Object.keys(TOOLS).filter((t) => swap.how(t) && swap.idOf(t, name));
    if (owners.length !== 1) throw new Error(owners.length ? `say which: ${cli()} switch ${owners.join('|')} ${name}` : `no account called "${name}"; see: ${cli()} accounts`);
    [tool] = owners;
  }
  if (!tool) {
    const list = swap.groups(rows).flatMap((g) => g.rows.map((r) => ({ ...r, tool: g.tool, group: g.title })));
    if (!process.stdin.isTTY) return console.log(list.filter((r) => !r.add || swap.how(r.tool) === 'signin').map((r) => (r.add ? `+ ${r.group}   Keeps one account; sign in with another: ${cli()} switch ${r.tool}` : `${r.on ? '●' : '○'} ${r.group} · ${r.title}   ${r.sub}`)).join('\n'));
    let last = '';
    console.log(`${header('Switch account')}\n`);
    list.forEach((r, i) => {
      if (r.group !== last) console.log(`  ${last = r.group}`);
      console.log(`   ${String(i + 1).padStart(2)}  ${r.on ? '●' : r.add ? '+' : '○'} ${r.title}${r.sub ? `   ${r.sub}` : ''}`);
    });
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    rl.on('SIGINT', () => process.exit(0));
    const pick = list[Number(await rl.question('\nNumber to switch to (Enter to close): ')) - 1];
    rl.close();
    if (!pick) return;
    if (pick.add) return swap.how(pick.tool) === 'signin' ? void (process.exitCode = await profiles.change(pick.tool)) : switchAccount('add', pick.tool, {});
    return switchAccount(pick.tool, pick.run.split(' ')[2], { all });
  }
  const kind = swap.how(tool);
  // typed in the chat box of another AI: this chat moves there, on that account. The buttons of Claude's panel only choose for new windows
  const on = name && kind ? swap.idOf(tool, name) : undefined;
  if (mine && tool !== mine && process.send && kind !== 'signin' && (on || !name) && request({ action: 'relay', target: tool, account: on, why: 'you asked' })) return console.log(`Moving this chat to ${TOOLS[tool].name}${on ? ` on "${swap.label(tool, on)}"` : ''}, in the same window…`);
  if (!kind) throw new Error(`${TOOLS[tool]?.name ?? tool} keeps one account; move the work instead: ${cli()} relay`);
  const account = name ? swap.idOf(tool, name) : tool === mine || kind === 'signin' ? undefined : swap.others(rows, tool, at(tool))[0]?.name;
  if (name && !account) throw new Error(`no ${tool} account called "${name}" (have: ${swap.names(tool).map((n) => swap.label(tool, n)).join(', ')})`);
  // from inside its own chat, that chat reopens on the other account
  if (tool === mine) {
    const to = account ?? (kind === 'signin' ? undefined : swap.others(rows, tool, at(tool))[0]?.name);
    if (!to && kind !== 'signin') throw new Error(`no other ${swap.title(tool)} account yet; add one: ${cli()} switch add ${tool}`);
    if (to === at(tool)) return console.log(`This chat already uses "${swap.label(tool, to)}".`);
    if (request({ action: 'switch', account: to, why: 'you asked' })) return console.log(kind === 'same' ? 'Switching account; the same conversation reopens…' : 'Switching account…');
    // a plain window cannot be reopened from here: the same conversation opens in a new one
    const cwd = process.cwd();
    const words = ['open', tool, to, ...(/^[\w-]{8,}$/.test(chat ?? '') ? ['--resume', chat] : ['--continue'])];
    swap.use(tool, to);
    accounts.outside();
    if (await dialogs.terminal(realCli, words, cwd) !== null) return console.log(`This conversation opens as "${swap.label(tool, to)}" in a new tab or window. Close this one, so that only one of them writes to it.`);
    return console.log(`New windows use "${swap.label(tool, to)}". Close this chat, then continue it with: ${cli()} ${words.join(' ')}`);
  }
  if (kind === 'signin') {
    if (process.stdin.isTTY) return void (process.exitCode = await profiles.change(tool));
    // from the Claude panel there is nowhere to type: it is asked in a window
    if (!dialogs.available()) return console.log(`${swap.title(tool)} keeps one account. Change it in a terminal: ${cli()} switch ${tool}`);
    swap.add(tool);
    return console.log(`A window opens to sign in to ${swap.title(tool)} with another account.`);
  }
  if (!account) throw new Error(`no other ${swap.title(tool)} account yet; add one: ${cli()} switch add ${tool}`);
  swap.use(tool, account);
  const open = swap.open(tool).filter((w) => w.account !== account);
  if (open.length && all) swap.move(open, account);
  console.log(`${swap.title(tool)} → ${swap.label(tool, account)} for new windows.${open.length ? all ? ` ${open.length} open chat${open.length > 1 ? 's' : ''} moving too.` : `\n${open.length} open chat${open.length > 1 ? 's stay' : ' stays'} as before. Move ${open.length > 1 ? 'them' : 'it'} too: ${cli()} switch ${tool} ${swap.label(tool, account)} --all` : ''}`);
}

/** A few questions, so that nobody has to learn a command to begin. */
async function guide() {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  rl.on('SIGINT', () => process.exit(0));
  console.log(welcome());
  await manage.firstSteps((q) => rl.question(q), {
    setup: () => `${checklist(setup())}\n\n${nextSteps(profileBlocked())}`,
    widget: async () => `${widget.login(true)}\n${await widget.start()}`,
    accounts: Object.keys(accounts.TOOLS).some((t) => installed().includes(t))
      ? async () => manage.accountsMenu((q) => rl.question(q), await readAll(undefined, 30), console.log, { tool: undefined }) : null,
    counts: () => { manage.set('counts', 'on'); return `Thank you. See or stop it: ${cli()} counts`; },
  }, console.log, cli());
  rl.close();
}

/** Sleeps until the limit starts again, then reopens the last conversation in this folder. */
async function waitAndResume(word, message) {
  const tool = toolFor(word || 'claude');
  if (!accounts.TOOLS[tool]) throw new Error('use: limitrelay wait claude|codex [--then="what to say"]');
  if (!process.stdin.isTTY) throw new Error('run this in a terminal: it reopens the chat when the limit starts again');
  const account = accounts.current(tool);
  const free = blockedUntil(await readAll(undefined, 30), tool, account);
  if (free === null) throw new Error(`${TOOLS[tool].name} did not say when its limit starts again`);
  if (!free) return console.log(`${TOOLS[tool].name} has room now. Continue with: limitrelay run ${TOOLS[tool].exe} ${TOOLS[tool].resume().join(' ')}`);
  console.log(`${header('Waiting')}\n  ${TOOLS[tool].name} starts again ${when(free, free - Date.now() / 1000 > 86400)}, in ${until(free)}.\n  Keep this window open and the computer awake. Ctrl+C stops.`);
  // compared with the clock each time, so a computer that slept is not late
  while (Date.now() / 1000 < free + 30) await new Promise((r) => setTimeout(r, 30000));
  notify(`${TOOLS[tool].name} is free again; continuing your chat.`);
  process.exitCode = await supervise(tool, [...TOOLS[tool].resume(), message || 'The limit has started again. Continue exactly where you stopped.']);
}

/** `copies` lists other installs, `copies remove` keeps only this one, `copies ask` asks first. */
async function keepOne(what) {
  const found = copies.others();
  const list = found.map((c) => `  ${c.kind}: ${c.root}`).join('\n');
  if (!found.length) return what === 'ask' ? undefined : console.log('This is the only copy of LimitRelay here.');
  console.log(`\nLimitRelay is also installed another way:\n${list}\n`);
  if (what !== 'remove') {
    if (what !== 'ask' || !process.stdin.isTTY || !process.stdout.isTTY) return console.log(`To keep only this one: ${cli()} copies remove`);
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    rl.on('SIGINT', () => process.exit(0));
    const answer = await rl.question('  1  Replace: move everything to this copy and remove the other (recommended)\n  2  Keep both\n  Choose [1]: ');
    rl.close();
    if (!['', '1'].includes(answer.trim())) return console.log('Both kept; they share your settings.');
  }
  // move what points at the old copy first, so that nothing is left pointing nowhere
  widget.stop();
  const moved = [adopt(), widget.startsAtLogin() && widget.login(true)].filter(Boolean);
  const done = found.map((c) => (copies.remove(c) ? `Removed the copy from ${c.kind}.` : `Not removed, ${c.kind}: ${copies.howTo(c)}`));
  console.log(checklist([...moved, ...done].join('\n')));
}

async function main(typed) {
  const args = longer(typed);
  // `help watch` and `watch --help`; after `run <cli>` or `queue run --`, --help is the CLI's own
  const cut = args.indexOf('--');
  const own = cut < 0 ? args : args.slice(0, cut);
  const asked = !(toolFor(args[0]) || (args[0] === 'run' && args[1] && !args[1].startsWith('-'))) && own.some((a) => a === '--help' || a === '-h');
  if (asked || args[0] === 'help') {
    const topic = [...(args[0] === 'help' ? own.slice(1) : own)].find((a) => !a.startsWith('-'));
    if (!topic || topic === 'all') return console.log(help(helpText(topic === 'all')));
    const found = commandHelp(topic);
    if (!found) throw new Error(unknown(topic));
    return console.log(found);
  }
  counts.used(toolFor(args[0]) ? 'run' : counts.featureOf(own.filter((a) => !a.startsWith('-')))); // notes nothing unless you said yes
  // after `queue run --`, every word belongs to the CLI that runs the task
  if (args[0] === 'queue') {
    const [, action, ...words] = own.filter((a) => !a.startsWith('--'));
    const tool = own.find((a) => a.startsWith('--tool='))?.slice(7);
    if (action === 'add') return console.log(queue.add(words, { tool }));
    if (action === 'run') return console.log(await queue.run(cut < 0 ? [] : args.slice(cut + 1)));
    if (action === 'remove') return console.log(queue.remove(words[0]));
    if (action) throw new Error('use: limitrelay queue [add|run|remove]');
    return console.log(queue.show());
  }
  // `run` hands every later argument to the CLI untouched
  if (args[0] === 'run' || toolFor(args[0])) {
    const [word, ...rest] = args[0] === 'run' ? args.slice(1) : args;
    if (!word) throw new Error('use: limitrelay run <cli> [args]');
    process.exitCode = await supervise(word, rest);
    return;
  }
  const flags = new Set(args.filter((a) => a.startsWith('--')));
  const value = (k) => args.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
  let [command, target, extra] = args.filter((a) => !a.startsWith('--'));
  if (flags.has('--version') || args[0] === '-v') return console.log(VERSION);

  if (command === 'inside') return (await import('../src/inside.js')).inside(process.env.LIMITRELAY_LINE);
  if (command === 'widget') accounts.outside();
  if (['speak', 'picture', 'audio', 'listen'].includes(command)) return (await import('../src/desk.js')).command(command, args.filter((a) => !a.startsWith('--')).slice(1), flags, value);
  if (command === 'changes') return (await import('../src/changes.js')).command(args.slice(args.indexOf(command) + 1), { ask: (await import('../src/inside.js')).ask });
  if (command === 'model') return (await import('../src/choice.js')).command(args.slice(args.indexOf(command) + 1), { ask: (await import('../src/inside.js')).ask, request });
  if (command === 'schedule') return (await import('../src/schedule.js')).command(args.slice(args.indexOf(command) + 1));
  if (command === 'apps' || command === 'skills') return console.log(await (await import('../src/hubcli.js')).command(command, args.slice(args.indexOf(command) + 1)));
  if (command === 'chat') return (await import('../src/chat.js')).command(args.filter((a) => !a.startsWith('--')).slice(1));
  if (command === 'voice') {
    const voice = await import('../src/voice.js');
    if (target === 'off') { voice.remove(); console.log('Speech to text was removed from this computer.'); return; }
    if (target === 'on') await voice.setup((said) => (process.stdout.isTTY ? process.stdout.write(`\r${said.padEnd(50)}`) : said.includes('%') ? null : console.log(said)));
    else if (/^([a-z]{2}|auto)$/.test(target ?? '')) { setConfig({ speech: target }); console.log(target === 'auto' ? 'It works out by itself which language you speak.' : `You speak: ${new Intl.DisplayNames(['en'], { type: 'language' }).of(target)}. Back to any language: limitrelay voice auto`); }
    else if (target) throw new Error('use: limitrelay voice [on|off|auto|<language, such as ur>]');
    const { ready, size, can } = voice.status();
    console.log(`${process.stdout.isTTY && target ? '\n' : ''}${ready ? 'Speech to text is on. In a chat here: Ctrl+] then v.' : can ? `Speech to text is not set up. It downloads about ${size} MB once: limitrelay voice on` : 'On a Mac this needs Homebrew first: https://brew.sh'}`);
    return;
  }
  if (command === 'remote') {
    accounts.outside();
    const words = args.filter((a) => !a.startsWith('--')).slice(1);
    const { missing, plus } = await import('../src/plus.js');
    let full = await plus();
    const only = { link: 'phone', apps: 'phone', screen: 'screen', add: 'computers', computers: 'computers', drop: 'computers', pause: 'phone', resume: 'phone', look: 'phone', main: 'phone' }[words[0]] ?? (flags.has('--link') && 'phone');
    if (!full && only) { await locked(only); full = await plus(); }
    if (!full && missing()) console.log(`${missing()}\n`);
    const said = await (full ?? await import('../src/remote.js')).command(words, { viewOnly: flags.has('--view'), link: flags.has('--link'), host: value('host') ?? '', port: Number(value('port')) || undefined });
    return said === null ? undefined : console.log(said);
  }

  if (command === 'pc') {
    accounts.outside();
    const said = await otherPc(args.filter((a) => !a.startsWith('--')).slice(1));
    return said ? console.log(said) : undefined;
  }

  if (command === 'statusline') {
    const shown = () => readNow(60).filter((r) => !config().hidden.includes(r.provider));
    if (target === 'codex') return serveCodex({ getRows: shown });
    if (target === 'opencode') return console.log(JSON.stringify(shown()));
    return statusline(target);
  }
  if (command === 'setup') {
    // for a setup program: ask nothing, and never leave a profile that PowerShell would refuse to load
    if (flags.has('--quiet')) {
      const blocked = profileBlocked();
      console.log(checklist(['claude', 'codex', 'agy', 'opencode', ...(blocked ? [] : ['shell'])].map((t) => setup(t)).filter(Boolean).join('\n')));
      if (blocked) process.exitCode = 3;
      return;
    }
    const icon = target ? null : (await import('../src/app.js')).once(), done = [setup(target), icon && `LimitRelay among your apps: ${icon}`].filter(Boolean).join('\n');
    console.log(target ? checklist(done) : `${welcome()}\n${checklist(done)}\n\n${nextSteps(profileBlocked())}\n`);
    if (!target) await keepOne('ask');
    if (target || !process.stdin.isTTY || !process.stdout.isTTY) return;
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    rl.on('SIGINT', () => process.exit(0));
    const added = await manage.offerTools((q) => rl.question(q));
    // asked once; Enter means no
    if (!('counts' in readJson(path.join(stateDir(), 'config.json'), {}))) manage.set('counts', /^y/i.test((await rl.question(`\n${manage.COUNTS_ASK} [y/N] `)).trim()) ? 'on' : 'off');
    rl.close();
    // a new tool needs its shortcut too
    if (added) console.log(checklist(`${added}\n${added.includes('is installed') ? setup('shell') : ''}`));
    return;
  }
  // other installs of LimitRelay: list them, or keep only this one
  if (command === 'copies') return keepOne(target);
  // for the setup program: what another copy set up now comes from this one
  if (command === 'adopt') {
    const { here, once } = await import('../src/app.js'); if (here()) once(); // the icon opens this copy from now on
    return console.log([adopt(), widget.startsAtLogin() && widget.login(true)].filter(Boolean).join('\n'));
  }
  if (command === 'uninstall') {
    widget.stop();
    const gone = widget.login(false), icon = (await import('../src/app.js')).remove();
    return console.log(`${header('Uninstall')}\n${checklist([uninstall(), gone && `Widget: ${gone}`, icon && `Icon among your apps: removed (${icon})`].filter(Boolean).join('\n'))}\n${goodbye()}`);
  }
  if (command === 'account') {
    if (target === 'add') return console.log(await accounts.add(extra, args.filter((a) => !a.startsWith('--'))[3]));
    if (target === 'here') {
      const name = args.filter((a) => !a.startsWith('--'))[3];
      if (!accounts.TOOLS[extra] || !name) throw new Error('use: limitrelay account here claude|codex <account|none>');
      accounts.pin(extra, name === 'none' ? null : accounts.idOf(extra, name));
      return console.log(name === 'none' ? 'This folder is no longer tied to an account.' : `New ${extra} windows in this folder use "${name}".`);
    }
    if (target === 'rename') {
      const [from, to] = args.filter((a) => !a.startsWith('--')).slice(3);
      return console.log(`Renamed to "${accounts.rename(extra, from, to)}".`);
    }
    if (target === 'remove') {
      accounts.remove(extra, args.filter((a) => !a.startsWith('--'))[3]);
      return console.log('Removed. Your chats and settings are untouched.');
    }
    for (const tool of Object.keys(accounts.TOOLS)) {
      for (const n of accounts.names(tool)) console.log(`${accounts.selected(tool) === n ? '●' : ' '} ${tool.padEnd(7)}${accounts.label(tool, n).padEnd(14)}${(await accounts.who(tool, n)) ?? 'not signed in'}`);
      for (const [dir, n] of accounts.pins(tool)) console.log(`  ${tool.padEnd(7)}${n.padEnd(14)}always in ${dir}`);
    }
    return;
  }
  if (command === 'accounts') {
    const rows = await readAll(undefined, 30);
    if (!process.stdin.isTTY || !process.stdout.isTTY) return console.log(manage.accountList(rows).text);
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    rl.on('SIGINT', () => process.exit(0));
    // `accounts add [claude|codex]` goes straight to the steps, as the widget does
    await manage.accountsMenu((q) => rl.question(q), rows, console.log, target === 'add' ? { tool: extra } : null);
    return rl.close();
  }
  if (command === 'keys') return console.log((await import('../src/help.js')).keysText());
  if (command === 'guide') {
    if (!process.stdin.isTTY) throw new Error('run this in a terminal: it asks you a few questions');
    return guide();
  }
  if (command === 'wait') return waitAndResume(target, value('then'));
  if (command === 'focus') {
    if (flags.has('--wait')) return focus.waitFor(target);
    if (target === 'stop') return console.log(focus.stop());
    if (target === 'pause') return console.log(focus.pause());
    if (target === 'resume') return console.log(focus.resume());
    if (target === 'add') return console.log(focus.more(extra));
    if (target === 'break') return console.log(focus.start('break', extra));
    if (target) return console.log(focus.start('focus', target));
    const running = focus.status();
    return console.log(running ? `${running.mode === 'break' ? 'Break' : 'Focus'}${running.paused ? ' (paused)' : ''}: ${focus.clockLeft(running.left)} left. ${cli()} focus ${running.paused ? 'resume' : 'pause'}, add or stop` : focus.start());
  }
  if (command === 'remind') {
    if (flags.has('--wait')) return remind.waitFor(target, args.filter((a) => !a.startsWith('--'))[2]);
    const rows = await readAll();
    const list = remind.choices(rows);
    if (!target) return console.log(list.map((c) => `${c.on ? '✓' : '○'}  ${c.name}  ${c.used}% used, back in ${until(c.resets)}`).join('\n') || 'Every limit has room.');
    const found = list.find((c) => c.name.toLowerCase().startsWith(args.filter((a) => !a.startsWith('--')).slice(1).join(' ').toLowerCase()));
    if (!found) throw new Error('nothing to wait for there: that limit still has room');
    return console.log(remind.toggle(rows, found.key));
  }
  if (command === 'task') {
    const words = args.filter((a) => !a.startsWith('--')).slice(2);
    if (!target) return console.log(tasks.show());
    if (target === 'add') return console.log(tasks.add(words));
    if (target === 'done') return console.log(tasks.toggle(words[0]));
    if (target === 'remove') return console.log(tasks.remove(words[0]));
    if (target === 'clear') return console.log(tasks.clear());
    if (target === 'go') return main(['go', tasks.find(words[0]).text]);
    throw new Error(commandHelp('task'));
  }
  if (command === 'use') {
    // `use work` is enough when only one tool has an account of that name
    const owners = extra ? [] : Object.keys(accounts.TOOLS).filter((t) => accounts.names(t).includes(target));
    if (!extra && owners.length !== 1) throw new Error(owners.length ? `say which: limitrelay use ${owners.join('|')} ${target}` : `no account called "${target}"; see: limitrelay accounts`);
    const [tool, account] = extra ? [target, extra] : [owners[0], target];
    accounts.use(tool, accounts.idOf(tool, account));
    return console.log(`${tool} → ${account}: the next window opens with it.`);
  }
  if (command === 'switch') return switchAccount(target, extra, { chat: value('chat'), all: flags.has('--all') });
  if (command === 'relay') return relay(target, value('note'));
  if (command === 'feedback') {
    console.log(`Tell us what you love or what is wrong (a public page; nothing is sent until you submit it):\n  ${SUPPORT.feedback}\nPrivately: ${SUPPORT.email}`);
    if (process.stdout.isTTY) openUrl(SUPPORT.feedback);
    return;
  }
  if (command === 'counts') {
    if (target === 'send') return void (await counts.send());
    if (target) {
      manage.set('counts', target);
      if (!config().counts) counts.forget();
    }
    return console.log(counts.explain(cli()));
  }
  if (command === 'support' || command === 'suggest') {
    console.log(support());
    if (flags.has('--open')) openUrl(command === 'suggest' ? SUPPORT.ideas : SUPPORT.repo);
    return;
  }
  if (command === 'update-check') {
    // a press on the notification is all it takes
    const { card } = await import('../src/attention.js');
    return check(undefined, { card: widget.running(), tell: (v) => card({ title: `LimitRelay ${v} is ready`, folder: `You have ${VERSION}`, text: 'Press here to update. Your chats stay open.', stays: true }, () => { begin(); }).over });
  }
  if (command === 'refresh' && target === 'codex') return refreshOne('codex');
  // from the panels and widgets, in the background: accounts that are idle are asked every ten minutes
  if (command === 'refresh' && flags.has('--quiet')) { const [rows] = await Promise.all([readAll(), providers.claude.askIdle(600)]); return void team.publish(rows); }
  if (command === 'refresh' && flags.has('--behind')) { spawn(process.execPath, [fileURLToPath(import.meta.url), 'refresh', '--now'], { detached: true, stdio: 'ignore', windowsHide: true }).unref(); return; }
  if (command === 'refresh') {
    if (process.stdout.isTTY) process.stdout.write('Asking every account…');
    const rows = await refreshAll();
    team.publish(rows);
    if (flags.has('--now')) return;
    return console.log(`${process.stdout.isTTY ? '\r\x1b[K' : ''}${table(rows)}`);
  }
  if (command === 'panel-info') {
    const { warn, crit, offer } = config();
    const now = (await import('../src/desk.js')).here();
    checkBehind();
    return console.log(JSON.stringify({ desk: now ? { what: now.what, live: now.live } : null, warn, crit, offer: offer === 'always' ? 0 : offer === 'never' ? 101 : Number(offer), thin: thin(), keys: Boolean(process.env.LIMITRELAY_SUPERVISOR), clock: clock.style(), cols: clock.style() ? clock.terminalWide() : null, update: available(), version: VERSION, elsewhere: swap.elsewhere(), targets: installed().map((t) => ({ id: t, name: TOOLS[t].name })) }));
  }

  if (command === 'settings') {
    if (!process.stdin.isTTY) return console.log(manage.configCommand(['list']));
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    rl.on('SIGINT', () => process.exit(0));
    console.log(await manage.settingsMenu((q) => rl.question(q)));
    return rl.close();
  }
  if (command === 'cap') return console.log(manage.cap(target, extra));
  if (command === 'config') return console.log(manage.configCommand(args.filter((a) => !a.startsWith('--')).slice(1)));
  if (command === 'handoffs') return console.log(manage.handoffs([target, extra].filter(Boolean)));
  if (command === 'doctor') return console.log(`${header('Health check')}\n${manage.doctor()}`);
  if (command === 'trending') return console.log(await manage.leaderboard(flags.has('--fresh'), target));
  if (command === 'tools') return console.log(manage.tools(args.filter((a) => a !== 'tools')));
  if (command === 'update') {
    // the card's "Later", and a rehearsal of the card
    if (flags.has('--later')) return later();
    if (flags.has('--preview')) {
      rehearse();
      return console.log(`The update card shows in the widget within a few seconds, for ten minutes. No widget yet: ${cli()} widget`);
    }
    console.log(header('Update'));
    const result = await manage.update(!flags.has('--check'));
    console.log(checklist(result));
    // from a menu that has closed, there is nowhere else to answer; a new version has its card
    if (flags.has('--check') && flags.has('--notify') && !available()) notify(result);
    if (result.startsWith('Updated:') && !manage.widgetComesBack() && widget.restart()) console.log('The widget was restarted with the new version.');
    if (flags.has('--behind')) { const ok = ended(result), p = progress(); return notify(ok ? `LimitRelay ${/LimitRelay ([\d.]+(?:-[\w.]*\w)?)/.exec(result)?.[1] ?? ''} is installed` : `The update did not finish: ${p.said}`); }
    // opened by the widget only for this: it goes by itself, and stays when there is something to read
    if (flags.has('--close')) {
      if (!/^(Updated:|Version:)/.test(result)) {
        process.exitCode = 1;
        // Linux terminals close with their program: wait until it was read
        if (process.platform === 'linux' && process.stdin.isTTY) { console.log('\nPress Enter to close.'); await new Promise((r) => process.stdin.once('data', r)); process.stdin.pause(); }
        return;
      }
      if (result.startsWith('Updated:')) notify(`LimitRelay ${/LimitRelay ([\d.]+(?:-[\w.]*\w)?)/.exec(result)?.[1] ?? ''} is installed`);
      console.log('\nThis window closes by itself.');
      await new Promise((r) => setTimeout(r, 3000));
      dialogs.leave(whereabouts().tty);
    }
    return;
  }
  if (command === 'completion') return console.log(manage.completion(target));
  if (command === 'about') return console.log(about());
  if (command === 'version') return console.log(VERSION);
  if (command === 'supporter' && target === 'pay') return (await import('../src/shop.js')).pay(extra);
  if (command === 'supporter') return console.log(await (await import('../src/features.js')).command(target, extra));
  if (command === 'jump') return console.log(await (await import('../src/attention.js')).jump(target, (t) => TOOLS[t]?.name ?? 'Terminal'));
  if (command === 'alerts') {
    if (target === 'test') return console.log(await (await import('../src/attention.js')).trial('Claude'));
    if (target) manage.set('alerts', target);
    return console.log({ all: 'Alerts: when an AI asks you something, and when it has finished', asks: 'Alerts: only when an AI asks you something', off: 'Alerts: off' }[config().alerts]);
  }
  if (['auto', 'notify', 'bar', 'warn', 'crit', 'theme', 'offer', 'clock'].includes(command)) {
    const v = manage.set(command, target);
    if (command !== 'auto') return console.log(`${command}: ${target}${['warn', 'crit', 'offer'].includes(command) && Number(target) ? '%' : ''}`);
    return console.log(v === 'on' ? `Auto switch on: at the cap (5-hour ${config().cap5h}%, weekly ${config().capweek}%) your work moves to another account or AI (in windows opened through LimitRelay). Check your providers' terms on using several accounts.` : 'Auto switch off.');
  }

  // the Claude Code panel passes this session's own limits in
  const mine = value('claude');
  if (mine) {
    // this chat's own login is what it uses, whatever new windows use or whatever started Claude
    delete process.env.LIMITRELAY_ACCOUNT;
    process.env.CLAUDECODE = '1';
  }
  if (mine) sayChat(value('chat'));
  if (mine) providers.claude.record(JSON.parse(mine), 'panel', accounts.inside('claude'), { chat: value('chat'), mark: value('mark') });

  if (command === 'models') {
    if (target && !providers[target]) throw new Error(`unknown tool: ${target}`);
    for (const row of await readAll(target)) {
      if (row.provider === 'antigravity') console.log(`${name(row)}: ${row.models || row.note || 'shared quota'} (no per-model figures)\n`);
      else if (row.active) console.log(`${name(row)}\n${modelTable(await perModel(row.provider, row.windows))}\n`);
    }
    return;
  }
  if (command === 'go') {
    const tool = pick(await readAll(undefined, 60), installed(), preferred());
    if (!tool) throw new Error('no AI has room right now; see: limitrelay best');
    const words = args.slice(args.indexOf('go') + 1).filter((a) => !a.startsWith('--')).join(' ');
    console.log(`LimitRelay: starting ${TOOLS[tool].name}, which has the most room.`);
    process.exitCode = await supervise(tool, words ? TOOLS[tool].prompt(words) : []);
    return;
  }
  if (command === 'checkpoint') {
    if (target === 'save') return console.log(checkpoints.save(process.cwd(), 'saved by you') ?? 'Nothing to save: no changes, or not a git folder.');
    if (target === 'restore') return console.log(checkpoints.restore(process.cwd(), extra));
    return console.log(checkpoints.list(process.cwd()).map((c) => `${c.id}  ${c.label}`).join('\n') || 'No checkpoints in this folder.');
  }
  if (command === 'team') {
    const words = args.filter((a) => !a.startsWith('--')).slice(2);
    if (target === 'join') return console.log(team.join(words[0], words.slice(1).join(' '), await readAll(undefined, 60)));
    if (target === 'leave') return console.log(team.leave());
    team.publish(await readAll(undefined, 60));
    return console.log(team.show());
  }
  if (command === 'demo') return play();
  if (['widget', 'menubar', 'tray'].includes(command)) {
    const [, , tool, account] = args.filter((a) => !a.startsWith('--'));
    if (target === 'manage') return void (await widget.manageAccounts());
    if (target === 'continue') return void (await widget.continueWhenFree(tool));
    if (target === 'move') return void (await widget.moveWork());
    // from the icon in the Start menu or on the taskbar: your chats, with the widget beside them
    if (target === 'launch') { await widget.launch(); if (!process.env.LIMITRELAY_NO_SHOW) await (await import('../src/chat.js')).open(''); return; }
    if (target === 'chats') return void (await (await import('../src/chat.js')).open('').catch((e) => (dialogs.available() ? dialogs.tell(e.message) : console.log(e.message))));
    if (target === 'remind') return void remind.toggle(await readAll(), tool);
    if (target === 'focus') {
      const act = { stop: () => focus.stop(), pause: () => focus.pause(), resume: () => focus.resume(), add: () => focus.more(account) }[tool];
      return void (act ? act() : focus.start(tool === 'break' ? 'break' : 'focus', account));
    }
    if (target === 'task') {
      if (tool === 'add') return void (await widget.addTask());
      if (tool === 'go') return void (await widget.giveTask(account));
      if (tool === 'done') return void tasks.toggle(account);
      if (tool === 'remove') return void tasks.remove(account);
      return void tasks.clear();
    }
    if (target === 'offer') return void manage.set('offer', tool);
    if (target === 'pc') return void (await otherPc(tool ? [tool] : []).catch((e) => (dialogs.available() ? dialogs.tell(e.message) : console.log(e.message))));
    if (target === 'unlock') return void (await widget.unlock(tool));
    if (target === 'apps') return void (await widget.manageDesktop());
    if (target === 'profile') return void (await widget.profile(tool, account, args.filter((a) => !a.startsWith('--'))[4]));
    if (target === 'app') return void (await widget.desktopAccount(tool, account, args.filter((a) => !a.startsWith('--'))[4]));
    if (target === 'customize') return void (await widget.customize(readNow(60)));
    if (target === 'color') return void (await widget.customColour());
    if (target === 'card') return looks.toggleCard(tool);
    if (target === 'shows') return looks.showInBar(args.slice(args.indexOf(target) + 1).join(' ') || 'lowest');
    if (target === 'reset') return looks.reset();
    if (looks.CHOICES[target]) {
      // e.g. `widget theme dark`, `widget layout wide`; without a value, what it is now
      if (tool) looks.setLook(target, args.slice(args.indexOf(target) + 1).join(' '));
      return console.log(`${target}: ${looks.look()[target]}   (${looks.CHOICES[target].join(' · ')})`);
    }
    if (target === 'change') return void (await (accounts.TOOLS[tool] && accounts.names(tool).includes(account) ? widget.changeAccount({ tool, name: account }, undefined, undefined, false, args.filter((a) => !a.startsWith('--'))[4]) : widget.manageAccounts()));
    if (target === 'add') return void (await widget.addAccount(tool));
    if (target === 'pin') return void (await widget.pinAccount(tool, account));
    if (target === 'open') return void (await widget.openAccount(tool, account));
    if (target === 'switch') return void (await widget.switchTo(tool, account));
    if (target === 'remove') return void (await widget.removeAccount(tool, account));
    if (target === 'who') return console.log(JSON.stringify(profiles.who()));
    if (!target || target === 'start') { // after the computer was started: the way in from the phone, and the chats that were open
      if (readJson(path.join(stateDir(), 'remote.json'), {}).wanted) import('../src/plus.js').then(async (p) => (await p.plus())?.revive()).catch(() => {});
      if (swap.cutOff().length) bringBack();
      import('../src/schedule.js').then((s) => s.wake()).catch(() => {});
    }
    if (!target || target === 'restart') checkBehind(true); // a widget just opened should not wait to hear of a new version
    if (target === 'data') {
      checkBehind(); // every hour, so the widget hears of new versions even if no terminal is opened
      status.checkStatusBehind();
      usage.refreshBehind();
      widget.renew(); // updated since it started: a fresh widget takes its place
      // an open drop-down asks for newer figures than the idle icon needs
      return console.log(JSON.stringify(widget.view(readNow(args.includes('--fresh') ? 5 : 25))));
    }
    if (target === 'print') return console.log(widget.print(widget.view(readNow(60)), process.argv[1]));
    if (target === 'restart') return void widget.restart();
    if (target === 'stop') return console.log(widget.stop()); // start-at-login is a setting: only `logout` changes it
    if (target === 'logout') return console.log(widget.login(false) ?? 'The widget was not set to start at login.');
    if (target === 'login') {
      console.log(widget.login(true));
      return console.log(await widget.start());
    }
    if (target && target !== 'start') throw new Error('use: limitrelay widget [start|login|logout|stop|print]');
    return console.log(await widget.start());
  }
  if (command === 'profile') {
    const [, tool, name, what] = args.filter((a) => !a.startsWith('--'));
    if (tool === 'add') return console.log(`Added "${profiles.add(name, what)}". Sign it in: limitrelay profile ${name} ${what} login`);
    if (tool === 'remove') return void profiles.remove(name, what);
    if (!tool) return console.log(profiles.installed().map((p) => `${p.title}: ${p.names.join(', ')}`).join('\n') || 'Needs OpenCode, Copilot, Qwen, Pi, Antigravity or Cursor.');
    process.exitCode = what === 'switch' ? await profiles.change(tool) : await profiles.run(tool, name ?? 'main', what === 'login');
    return;
  }
  if (command === 'app') {
    const [, id, name] = args.filter((a) => !a.startsWith('--'));
    const wanted = id === 'chatgpt' ? 'codex' : id;
    if (id === 'add') {
      const app = args[2] === 'chatgpt' ? 'codex' : args[2];
      return console.log(`Added "${desktop.add(app, args[3])}". Open it: limitrelay app ${args[2]} ${args[3]}`);
    }
    if (!wanted) {
      const apps = desktop.installed();
      if (!apps.length) return console.log('No supported desktop app was found: Claude, ChatGPT, Antigravity or Cursor.');
      return console.log(apps.map((a) => `${a.title}: ${a.profiles.map((p) => p.label).join(', ')}`).join('\n') + '\n\nOpen one: limitrelay app claude|chatgpt|antigravity|cursor <account>');
    }
    if (!desktop.APPS[wanted]) throw new Error('use: limitrelay app claude|chatgpt|antigravity|cursor <account>');
    const tool = desktop.APPS[wanted].tool;
    const account = name ? (tool ? accounts.idOf(tool, name) : name) : 'main';
    if (tool && account !== 'main' && accounts.twin(tool, account)) {
      return console.log(`"${desktop.label(wanted, account)}" is signed in to the same ${desktop.APPS[wanted].title} account as "${accounts.label(tool, accounts.twin(tool, account))}". Sign it in with the other account first (limitrelay accounts).`);
    }
    desktop.open(wanted, account);
    return console.log(`Opening ${desktop.APPS[wanted].title} as "${desktop.label(wanted, account)}".`);
  }
  if (command === 'open') {
    const account = swap.how(target) && swap.idOf(target, extra);
    if (!account) throw new Error('use: limitrelay open claude|codex|copilot|opencode|qwen|kimi|pi <account>; see: limitrelay accounts');
    console.log(`This window uses the ${target} account "${swap.label(target, account)}".`);
    process.exitCode = await supervise(target, args.slice(args.indexOf(extra) + 1), null, account);
    return;
  }
  if (command === 'status-check') return status.check();
  if (command === 'line') return console.log(line(readNow(60)));
  if (command === 'mcp') {
    if (process.stdin.isTTY) return console.log('LimitRelay for your agents (MCP). Add it once:\n  claude mcp add limitrelay -- limitrelay mcp\n  codex mcp add limitrelay -- limitrelay mcp');
    return serveMcp();
  }
  if (command === 'check') {
    const tool = toolFor(target ?? '') ?? target;
    if (!tool) throw new Error('use: limitrelay check claude|codex|agy|copilot [--max=80]');
    const { code, text } = checkLimit(await readAll(undefined, 60), tool, value('max'));
    process.exitCode = code;
    return console.log(text);
  }
  if (command === 'best') return console.log(best(await readAll(undefined, 30)));
  if (command === 'usage') {
    const found = await usage.refresh();
    if (flags.has('--refresh')) return;
    const s = usage.summary(found, usage.costs(), (a) => accounts.label('claude', a));
    const list = (rows) => rows.map((r) => `  ${r.title.slice(0, 28).padEnd(30)}${r.sub}`).join('\n');
    console.log(`${header('Usage · last 7 days')}\n\n  ${s.total} tokens on this computer\n${list(s.projects)}`);
    if (s.accounts.length) console.log(`\n  Claude accounts, chats active this week (Claude Code's estimate)\n${list(s.accounts)}`);
    return;
  }
  if (command === 'report') {
    await readAll(undefined, 30);
    return console.log(report());
  }
  if (command === 'watch') {
    for (let rows = await readAll(); ; rows = readNow(15)) {
      const from = live.stamp();
      process.stdout.write(`\x1b[2J\x1b[H${table(rows)}\n\nCtrl+C to stop · updated ${new Date().toLocaleTimeString()}\n`);
      await live.news(15, live.turn(rows), from);
    }
  }
  if (command === 'card') {
    const file = path.resolve(target ?? 'limitrelay-card.svg');
    writeFileSync(file, card(await readAll()));
    return console.log(`Saved ${file}`);
  }
  // a word that is neither a command nor an AI CLI
  if (command && !WORDS.includes(command)) throw new Error(unknown(command));
  if (command) throw new Error(`${command}: not understood\n${commandHelp(command) ?? unknown(command)}`);
  if (flags.has('--probe') && !(await providers.claude.probe())) console.error('Claude did not report its limits.');
  // the first time a person runs it, say hello and set it up; scripts and pipes never see this
  const hello = path.join(stateDir(), 'welcomed');
  if (process.stdout.isTTY && !flags.has('--json') && !existsSync(hello)) {
    mkdirSync(stateDir(), { recursive: true });
    writeFileSync(hello, ''); // only ever once; `guide` brings it back
    if (process.stdin.isTTY) await guide();
    else console.log(`${welcome()}\n  Set it up with: ${cli()} guide\n`);
  }
  if (!flags.has('--json')) {
    checkBehind();
    status.checkStatusBehind();
  }
  const saved = !flags.has('--fresh') && !flags.has('--probe') && readJson(path.join(stateDir(), 'rows.json'), null);
  const rows = saved && Date.now() / 1000 - saved.t < 180 ? readNow(20) : await readAll();
  console.log(flags.has('--json') ? JSON.stringify(rows, null, 2) : [table(rows), ...paces(rows).map((p) => (thin() ? `  ${p}` : p))].join('\n'));
  if (process.stdout.isTTY && !flags.has('--json')) console.log(`\n  ${cli()} help · what else you can do`);
}

/** Internal: the two panel lines and the menu, asked for by src/bridge.py. */
async function panel(args) {
  const get = (k) => args.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
  const tool = toolFor(get('tool') || '') ?? '';
  checkBehind();
  const { hidden } = config();
  const rows = readNow().filter((r) => r.provider === tool || !hidden.includes(r.provider));
  const keys = menu(rows, tool, args.includes('--desk') ? { now: (await import('../src/desk.js')).here() } : null);
  const cols = Number(get('cols')) || 100;
  // the panel is always in colour, although it is printed into a pipe
  if (process.env.NO_COLOR === undefined) process.env.FORCE_COLOR = '1';
  const height = Number(get('height')) || 2;
  const panelLines = height > 2 ? box(rows, tool, cols, keys, height) : bar(rows, tool, cols, keys);
  const at = panelLines.clock ?? null;
  const details = table(rows, cols - 1).split('\n');
  const more = manage.toolList().split('\n');
  const turn = live.turn(rows);
  if (!args.includes('--plain')) return console.log(JSON.stringify({ lines: panelLines, keys, details, more, turn, clock: at }));
  // bridge.cs reads tab separated lines, so Windows needs no JSON library
  console.log([...panelLines.map((l) => `L\t${l}`), ...details.map((l) => `D\t${l}`), ...more.map((l) => `M\t${l}`), `T\t${turn ?? ''}`, ...(at ? [`C\t${at.kind}\t${at.line}\t${at.col}\t${at.cols}\t${at.rows}\t${at.h24 ? 24 : 12}`, ...Object.entries(at.glyphs).map(([sign, g]) => `G\t${sign}\t${g.join('\t')}`)] : []), ...keys.map((k) => `K\t${k.key}\t${JSON.stringify(k.request)}\t${k.label}`)].join('\n'));
}

const args = process.argv.slice(2);
(args[0] === 'bar' && args.some((a) => a.startsWith('--cols=')) ? panel(args) : main(args)).catch((e) => { console.error(e.message); process.exitCode = 1; });

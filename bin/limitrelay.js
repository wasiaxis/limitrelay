#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline/promises';
import path from 'node:path';
import * as desktop from '../src/desktop.js';
import * as profiles from '../src/profiles.js';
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
import { card } from '../src/card.js';
import { notify } from '../src/insights.js';
import { config, openUrl, readJson, stateDir, SUPPORT, writeJson } from '../src/core.js';
import { prompt, transcript, writeHandoff } from '../src/handoff.js';
import { providers, readAll, readNow } from '../src/index.js';
import { perModel } from '../src/models.js';
import * as manage from '../src/manage.js';
import { bar, box, modelTable, name, statusText, table, thin, until, when } from '../src/render.js';
import { available, check, checkBehind } from '../src/updates.js';
import * as usage from '../src/usage.js';
import { about, checklist, goodbye, header, help, nextSteps, support, VERSION, welcome } from '../src/ui.js';
import { installed, next, preferred, request, spare, supervise, TOOLS, toolFor } from '../src/run.js';
import { previous, previousAgy, profileBlocked, setup, uninstall } from '../src/setup.js';
import { serveCodex } from '../src/statusline.js';

const HELP = `limitrelay: your AI coding limits in one place, and your work moves on when one runs out

See your limits
  limitrelay                     usage and reset times
  limitrelay watch               keep refreshing (--fresh: ask every tool now)
  limitrelay best                which AI to use now
  limitrelay go ["task"]         start the AI with the most room, on your task
  limitrelay queue add "task"    line up work; queue run does it, waiting for limits to reset
  limitrelay checkpoint [save|restore <id>]      undo what an AI did to your files (git folders)
  limitrelay team [join <folder> <name>|leave]   see the whole team's room, no server
  limitrelay demo                what it looks like, with made-up figures
  limitrelay widget [login|stop] your limits in the menu bar or notification area
  limitrelay widget customize    theme, colour, layout and cards of the widget
  limitrelay tools               CLIs supported and popular; tools install|update|hide|show|add|remove <name>
  limitrelay trending [mcp|local|editor|helper|all] [--fresh]  what developers use most
  limitrelay report              your last 7 days
  limitrelay usage               tokens per project, and cost per account
  limitrelay models [tool]       per-model figures from this computer (claude, codex)
  limitrelay --json              the same data for scripts
  limitrelay line                one line for tmux, Starship or your prompt
  limitrelay check <tool> [--max=80]             exit 0 under, 1 over: gate scripts and jobs
  limitrelay mcp                 let your agents ask what is left
  limitrelay card [file.svg]     a shareable picture of your usage

Work across AIs
  limitrelay run <cli> [args]    open any CLI with the panel under it (also: limitrelay codex)
      Ctrl+] then a key          switch account or move the work to another AI

  limitrelay accounts                            see room on each account; pick, add, remove
  limitrelay open claude|codex <account>         this window only, on that account
  limitrelay account here claude|codex <account|none>   this project always uses it
  limitrelay wait [claude|codex]                 continue the chat when the limit starts again
  limitrelay account add claude|codex <name>     sign in a second account
  limitrelay account list | remove <tool> <name>
  limitrelay use claude|codex <name>             the account the next window opens with
  limitrelay switch [name]                       inside a chat: same conversation, other account
  limitrelay relay [tool] [--note="..."]         move the work to another AI (claude, codex, agy, opencode, copilot, cursor, qwen)

Set up and look after
  limitrelay auto on|off         switch by itself at the cap      limitrelay cap 97 · cap week 98
  limitrelay settings            change any of this from a menu
  limitrelay theme default|mono|colorblind|neon                   limitrelay warn 70 · crit 90
  limitrelay notify on|off       desktop notes at warn/crit/reset
  limitrelay setup               panel in your terminals + status lines (undo: uninstall)
  limitrelay config list|get|set|unset|reset                      every setting
  limitrelay handoffs [show|remove <n>|clear]                     what was passed on
  limitrelay doctor              check your setup            limitrelay update [--check]
  limitrelay config set updates notify|auto|off                how you hear about new versions
  limitrelay support | suggest   help us, ask for a feature  limitrelay about | version
  limitrelay completion zsh|bash|fish|powershell
  limitrelay --probe             read Claude now (sends one tiny Haiku request)`;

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
  providers.claude.record(providers.claude.fromStatusLine(input), 'status line', accounts.inside('claude'));
  usage.recordCost(input, accounts.inside('claude'));
  if (previous()?.command) return passOn(previous(), text);
  const row = providers.claude.read().find((r) => r.account === accounts.inside('claude'));
  console.log(statusText(accounts.names('claude').length > 1 || accounts.label('claude', 'main') !== 'main' ? `Claude · ${accounts.label('claude', accounts.inside('claude'))}` : 'Claude', row?.windows));
}

/** What Ctrl+] offers under a running CLI. */
function menu(rows, tool) {
  const keys = [];
  const have = installed();
  const other = accounts.TOOLS[tool] ? accounts.names(tool).filter((n) => n !== accounts.current(tool)) : [];
  if (tool && next(rows, tool)) keys.push({ key: 'r', label: `move to ${TOOLS[next(rows, tool)].name}`, request: { action: 'relay', target: next(rows, tool) } });
  other.slice(0, 3).forEach((account, i) => keys.push({ key: 'abc'[i], label: `account ${accounts.label(tool, account)}`, request: { action: 'switch', account } }));
  if (tool) preferred().filter((t) => t !== tool && have.includes(t)).forEach((target, i) => keys.push({ key: String(i + 1), label: TOOLS[target].name, request: { action: 'relay', target } }));
  keys.push({ key: 'd', label: 'details', request: { action: 'details' } });
  keys.push({ key: 'm', label: 'more AIs', request: { action: 'more' } });
  keys.push({ key: '?', label: 'support us', request: { action: 'support' } }, { key: '!', label: 'suggest', request: { action: 'suggest' } });
  return keys;
}

async function relay(target, note) {
  const to = target ? toolFor(target) : null;
  if (target && !to) throw new Error(`unknown AI: ${target}`);
  if (request({ action: 'relay', target: to, note, why: 'you asked' })) return console.log(`Moving to ${to ? TOOLS[to].name : 'the next AI with room'}…`);
  const rows = await readAll(undefined, 30);
  // from a plain terminal: the AI that was used last in this folder
  const talks = await Promise.all(Object.keys(TOOLS).map(async (t) => [t, (await transcript(t, process.cwd()))?.mtime ?? 0]));
  const [latest, at] = talks.sort((a, b) => b[1] - a[1])[0];
  const from = process.env.CLAUDECODE ? 'claude' : at ? latest : config().order.find((t) => installed().includes(t));
  const pick = to ?? next(rows, from);
  if (!pick) throw new Error('no other AI with room is installed');
  const file = await writeHandoff(from, pick, process.cwd(), { note });
  if (process.stdin.isTTY && process.stdout.isTTY) process.exitCode = await supervise(pick, [], prompt(file, TOOLS[from].name));
  else console.log(`Handoff written: ${file}\nRun in a terminal here: limitrelay run ${TOOLS[pick].exe}   then tell it to read that file.`);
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

async function main(args) {
  // after `queue run --`, every word belongs to the CLI that runs the task
  if (args[0] === 'queue') {
    const cut = args.indexOf('--');
    const own = cut < 0 ? args : args.slice(0, cut);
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
  if (flags.has('--help') || args[0] === '-h') return console.log(help(HELP));
  if (flags.has('--version') || args[0] === '-v') return console.log(VERSION);

  if (command === 'widget') accounts.outside();

  if (command === 'statusline') {
    const shown = () => readNow(60).filter((r) => !config().hidden.includes(r.provider));
    if (target === 'codex') return serveCodex({ getRows: shown });
    if (target === 'opencode') return console.log(JSON.stringify(shown()));
    return statusline(target);
  }
  if (command === 'setup') {
    const done = setup(target);
    console.log(target ? checklist(done) : `${welcome()}\n${checklist(done)}\n\n${nextSteps(profileBlocked())}\n`);
    if (target || !process.stdin.isTTY || !process.stdout.isTTY) return;
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    rl.on('SIGINT', () => process.exit(0));
    const added = await manage.offerTools((q) => rl.question(q));
    rl.close();
    // a new tool needs its shortcut too
    if (added) console.log(checklist(`${added}\n${added.includes('is installed') ? setup('shell') : ''}`));
    return;
  }
  if (command === 'uninstall') {
    widget.stop();
    const gone = widget.login(false);
    return console.log(`${header('Uninstall')}\n${checklist([uninstall(), gone && `Widget: ${gone}`].filter(Boolean).join('\n'))}\n${goodbye()}`);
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
  if (command === 'wait') return waitAndResume(target, value('then'));
  if (command === 'use') {
    // `use work` is enough when only one tool has an account of that name
    const owners = extra ? [] : Object.keys(accounts.TOOLS).filter((t) => accounts.names(t).includes(target));
    if (!extra && owners.length !== 1) throw new Error(owners.length ? `say which: limitrelay use ${owners.join('|')} ${target}` : `no account called "${target}"; see: limitrelay accounts`);
    const [tool, account] = extra ? [target, extra] : [owners[0], target];
    accounts.use(tool, accounts.idOf(tool, account));
    return console.log(`${tool} → ${account}: the next window opens with it.`);
  }
  if (command === 'switch') {
    if (request({ action: 'switch', account: target, why: 'you asked' })) return console.log('Switching account; the same conversation reopens…');
    const tool = 'claude';
    const account = target ?? spare(await readAll(undefined, 30), tool, accounts.current(tool));
    if (!account) throw new Error('no other account with room; add one: limitrelay account add claude <name>');
    accounts.use(tool, account);
    return console.log(`claude → ${account}. Close this chat, then continue it with: limitrelay run claude --continue`);
  }
  if (command === 'relay') return relay(target, value('note'));
  if (command === 'support' || command === 'suggest') {
    console.log(support());
    if (flags.has('--open')) openUrl(command === 'suggest' ? SUPPORT.ideas : SUPPORT.repo);
    return;
  }
  if (command === 'update-check') return check();
  if (command === 'refresh') return void team.publish(await readAll());
  if (command === 'panel-info') {
    const { warn, crit } = config();
    checkBehind();
    return console.log(JSON.stringify({ warn, crit, thin: thin(), update: available(), version: VERSION, targets: installed().map((t) => ({ id: t, name: TOOLS[t].name })) }));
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
    console.log(header('Update'));
    const result = await manage.update(!flags.has('--check'));
    console.log(checklist(result));
    if (result.startsWith('Updated:') && widget.restart()) console.log('The widget was restarted with the new version.');
    return;
  }
  if (command === 'completion') return console.log(manage.completion(target));
  if (command === 'about') return console.log(about());
  if (command === 'version') return console.log(VERSION);
  if (command === 'help') return console.log(help(HELP));
  if (['auto', 'notify', 'bar', 'warn', 'crit', 'theme'].includes(command)) {
    const v = manage.set(command, target);
    if (command !== 'auto') return console.log(`${command}: ${target}${['warn', 'crit'].includes(command) ? '%' : ''}`);
    return console.log(v === 'on' ? `Auto switch on: at the cap (5-hour ${config().cap5h}%, weekly ${config().capweek}%) your work moves to another account or AI (in windows opened through LimitRelay). Check your providers' terms on using several accounts.` : 'Auto switch off.');
  }

  // the Claude Code panel passes this session's own limits in
  const mine = value('claude');
  if (mine) {
    // this chat's own login is what it uses, whatever new windows use or whatever started Claude
    delete process.env.LIMITRELAY_ACCOUNT;
    process.env.CLAUDECODE = '1';
  }
  if (mine) providers.claude.record(JSON.parse(mine), 'panel', accounts.inside('claude'));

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
    if (target === 'remove') return void (await widget.removeAccount(tool, account));
    if (target === 'who') return console.log(JSON.stringify(profiles.who()));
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
    if (!tool) return console.log(profiles.installed().map((p) => `${p.title}: ${p.names.join(', ')}`).join('\n') || 'Needs OpenCode, Copilot or Antigravity.');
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
      if (!apps.length) return console.log('No supported desktop app was found: Claude, ChatGPT or Antigravity.');
      return console.log(apps.map((a) => `${a.title}: ${a.profiles.map((p) => p.label).join(', ')}`).join('\n') + '\n\nOpen one: limitrelay app claude|chatgpt|antigravity <account>');
    }
    if (!desktop.APPS[wanted]) throw new Error('use: limitrelay app claude|chatgpt|antigravity <account>');
    const tool = desktop.APPS[wanted].tool;
    const account = name ? (tool ? accounts.idOf(tool, name) : name) : 'main';
    if (tool && account !== 'main' && accounts.twin(tool, account)) {
      return console.log(`"${desktop.label(wanted, account)}" is signed in to the same ${desktop.APPS[wanted].title} account as "${accounts.label(tool, accounts.twin(tool, account))}". Sign it in with the other account first (limitrelay accounts).`);
    }
    desktop.open(wanted, account);
    return console.log(`Opening ${desktop.APPS[wanted].title} as "${desktop.label(wanted, account)}".`);
  }
  if (command === 'open') {
    if (accounts.TOOLS[target]) extra = accounts.idOf(target, extra);
    if (!accounts.TOOLS[target] || !accounts.names(target).includes(extra)) throw new Error('use: limitrelay open claude|codex <account>; see: limitrelay accounts');
    console.log(`This window uses the ${target} account "${extra}".`);
    return supervise(target, [], null, extra);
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
    for (;;) {
      const rows = await readAll();
      process.stdout.write(`\x1b[2J\x1b[H${table(rows)}\n\nCtrl+C to stop · updated ${new Date().toLocaleTimeString()}\n`);
      await new Promise((r) => setTimeout(r, 15000));
    }
  }
  if (command === 'card') {
    const file = path.resolve(target ?? 'limitrelay-card.svg');
    writeFileSync(file, card(await readAll()));
    return console.log(`Saved ${file}`);
  }
  if (command) throw new Error(`unknown command: ${command}\n${HELP}`);
  if (flags.has('--probe') && !(await providers.claude.probe())) console.error('Claude did not report its limits.');
  // the first time a person runs it, say hello; scripts and pipes never see this
  const hello = path.join(stateDir(), 'welcomed');
  if (process.stdout.isTTY && !flags.has('--json') && !existsSync(hello)) {
    mkdirSync(stateDir(), { recursive: true });
    writeFileSync(hello, '');
    console.log(`${welcome()}\n  Turn on the panel with: limitrelay setup\n`); // only ever once
  }
  if (!flags.has('--json')) {
    checkBehind();
    status.checkStatusBehind();
  }
  const saved = !flags.has('--fresh') && !flags.has('--probe') && readJson(path.join(stateDir(), 'rows.json'), null);
  const rows = saved && Date.now() / 1000 - saved.t < 180 ? readNow(20) : await readAll();
  console.log(flags.has('--json') ? JSON.stringify(rows, null, 2) : [table(rows), ...paces(rows).map((p) => (thin() ? `  ${p}` : p))].join('\n'));
}

/** Internal: the two panel lines and the menu, asked for by src/bridge.py. */
async function panel(args) {
  const get = (k) => args.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
  const tool = toolFor(get('tool') || '') ?? '';
  checkBehind();
  const { hidden } = config();
  const rows = readNow().filter((r) => r.provider === tool || !hidden.includes(r.provider));
  const keys = menu(rows, tool);
  const cols = Number(get('cols')) || 100;
  // the panel is always in colour, although it is printed into a pipe
  if (process.env.NO_COLOR === undefined) process.env.FORCE_COLOR = '1';
  const height = Number(get('height')) || 2;
  const panelLines = height > 2 ? box(rows, tool, cols, keys, height) : bar(rows, tool, cols, keys);
  const details = table(rows, cols - 1).split('\n');
  const more = manage.toolList().split('\n');
  if (!args.includes('--plain')) return console.log(JSON.stringify({ lines: panelLines, keys, details, more }));
  // bridge.cs reads tab separated lines, so Windows needs no JSON library
  console.log([...panelLines.map((l) => `L\t${l}`), ...details.map((l) => `D\t${l}`), ...more.map((l) => `M\t${l}`), ...keys.map((k) => `K\t${k.key}\t${JSON.stringify(k.request)}\t${k.label}`)].join('\n'));
}

const args = process.argv.slice(2);
(args[0] === 'bar' && args.some((a) => a.startsWith('--cols=')) ? panel(args) : main(args)).catch((e) => { console.error(e.message); process.exitCode = 1; });

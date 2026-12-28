// The menu bar (macOS) and notification area (Windows, Linux): your tightest figure always in sight, the rest one click away.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as logins from './accounts.js';
import * as desktop from './desktop.js';
import * as profiles from './profiles.js';
import * as swap from './switch.js';
import { turn } from './live.js';
import * as usage from './usage.js';
import * as focus from './focus.js';
import * as tasks from './tasks.js';
import * as remind from './remind.js';
import { through } from './insights.js';
import * as dialogs from './dialogs.js';
import { ACCENTS, CHOICES, hex, look, reset, rgbOf, setLook, showInBar, toggleCard } from './look.js';
import { blockedUntil, pick, rank } from './advice.js';
import { problems } from './status.js';
import { config, current, home, now, readJson, start as runTool, stateDir, SUPPORT, which, writeJson, credit, BRAND, openUrl } from './core.js';
import { halted, meter, name, until, when, worked } from './render.js';
import { installed, preferred, TOOLS } from './run.js';
import { AMOUNT, command as useKey, PAY, payText, receipt, shop, supporter } from './features.js';
import { bring, fileName, missing as noFile, where, withPcs } from './plus.js';
import { available, nudge, standing, VERSION } from './updates.js';

// Homebrew keeps each version in a folder of its own and deletes the old one: go through the folder that stays
const stable = (file) => file.replace(/\/Cellar\/limitrelay\/[^/]+\//, '/opt/limitrelay/');
const cli = stable(fileURLToPath(new URL('../bin/limitrelay.js', import.meta.url)));
const script = (file) => stable(fileURLToPath(new URL(`./${file}`, import.meta.url)));
const TAGS = { five_hour: '5-hour', seven_day: 'weekly', month: 'monthly' };

/** The computers that can be used from here, for supporters; null for everyone else. */
const pcs = () => (supporter() && withPcs() ? (readJson(path.join(stateDir(), 'remote.json'), {}).computers ?? []).map(({ id, name: n }) => ({ id, name: n })) : null);

/** What supporters get, for the widgets: locked ones are asked for, open ones are used. */
const forSupporters = () => {
  const s = supporter();
  // the app file is put in as soon as it is there; macOS would ask about the folder, so there it waits for a click
  if (s && !where() && process.platform !== 'darwin') bring();
  const here = Boolean(where()), left = Boolean(s) && !here;
  return { on: Boolean(s) && here, left, title: left ? 'One step left: the app file' : 'Phone app and your other PCs', sub: left ? 'Your key is in. Click here to finish' : s ? `Thank you, ${s.name}!` : 'For supporters · put your key in here', items: shop().map((o) => ({ id: o.id, title: o.title, does: o.brief, locked: o.locked || !here || Boolean(noFile(o.id)) })) };
};
/** How to pay: a click on a line copies it, and the last two send us the receipt. */
export async function howToPay(want, ui = dialogs, go = openUrl) {
  const lines = PAY.flatMap((p) => p.details), paid = receipt(want);
  let at = 0, said = 'Click a line to copy it.';
  for (;;) {
    at = await ui.pick(`How to pay\n${AMOUNT[0].toUpperCase()}${AMOUNT.slice(1)}. ${PAY.map((p) => p.name).join(' or ')}.\n\n${said}`,
      [...lines.map(([k, v]) => `${k}:  ${v}`), 'Copy all of it', 'I have paid: send the receipt on WhatsApp', 'I have paid: send the receipt by email'],
      { icons: [...lines.map(() => 'doc.on.doc'), 'doc.on.doc', 'message', 'envelope'], at });
    if (at === null) return false;
    const n = at - lines.length;
    if (n > 0) return void go(n === 1 ? paid.ask : paid.mail);
    const [k, v] = n ? lines[at] : ['Everything', payText()];
    said = (await ui.copy(v)) ? `✓ ${k} copied` : `It could not be copied here. ${k}: ${v}`;
  }
}
/** A locked feature was clicked: what it is, how to ask for it, and where a key goes in. */
export async function unlock(id, ui = dialogs, go = openUrl, straight = null) {
  const all = shop(), one = all.find((o) => o.id === id);
  if (id === 'pay') return howToPay('', ui, go);
  if (id === 'key') return unlock('phone', ui, go, 3);
  if (!one) {
    const at = await ui.pick('For supporters\nChoose one to see what it does.', all.map((o) => `${o.locked ? '🔒' : '✓'}  ${o.title}`));
    return at === null ? false : unlock(all[at].id, ui, go);
  }
  if (noFile(id)) bring();
  if (!one.locked && !noFile(id)) return ready(ui);
  if (noFile(id)) { // the key is in; the app file for this version is not
    const n = await ui.pick(`✓ Your key is in\nOne step left: the app file. It is called ${fileName()} and comes with your key.\n\nSave it in Downloads or on the Desktop and it is found by itself, or choose it here.`,
      ['Choose the app file…', 'Look again', 'Ask for it on WhatsApp', 'Ask for it by email'], { icons: ['folder', 'arrow.clockwise', 'message', 'envelope'] });
    if (n === null) return false;
    if (n > 1) return void go(n === 2 ? one.ask : one.mail);
    if (n === 1) return unlock(id, ui, go);
    const given = await ui.file('The LimitRelay app file we sent you');
    if (given) { try { await useKey(given); } catch (e) { await ui.tell(e.message.replace('limitrelay supporter', 'lmr supporter')); } }
    return unlock(id, ui, go);
  }
  const at = straight ?? await ui.pick(`🔒 ${one.title}\n${one.does}\n\nThis is for people who support LimitRelay: ${AMOUNT}. Pay, send us the receipt, and we send your key.`,
    ['How to pay', 'Ask on WhatsApp', 'Ask by email', 'I have a key…'], { icons: ['creditcard', 'message', 'envelope', 'key'] });
  if (at === 0) return howToPay(one.title, ui, go);
  if (at === 1) return void go(one.ask);
  if (at === 2) return void go(one.mail);
  if (at !== 3) return false;
  const given = await ui.ask('Your supporter key\nCopy the whole of it; it begins with LR-');
  if (!given) return false;
  try { await useKey(given); } catch (e) { await ui.tell(e.message.replace('limitrelay supporter', 'lmr supporter')); return false; }
  return unlock(id, ui, go); // the file comes next, or what can be done now
}
/** Everything is open: what people came for is one click away. */
async function ready(ui) {
  const n = await ui.pick(`✓ Everything is open\nThank you for your support${supporter()?.name ? `, ${supporter().name}` : ''}! What would you like to do?`,
    ['Connect my phone', 'Let another PC use this one', 'Use another PC from here'], { icons: ['iphone', 'terminal', 'desktopcomputer'] });
  if (n !== null) await ui.terminal(cli, [['remote'], ['pc', 'share'], ['pc']][n], home());
  return true;
}

/** The tools that can hold several logins, and which one each new window uses. */
const accounts = () => Object.keys(logins.TOOLS).filter((t) => which(TOOLS[t].exe))
  .map((t) => ({ tool: t, name: TOOLS[t].name, selected: logins.selected(t), names: logins.names(t), labels: logins.names(t).map((n) => logins.label(t, n)), emails: logins.names(t).map((n) => logins.email(t, n)) }));

/** "Codex" says little on its own: it is what a ChatGPT plan gives. */
export const title = (row) => (row.provider === 'codex' ? `ChatGPT${row.plan ? ` ${row.plan[0].toUpperCase()}${row.plan.slice(1)}` : ''} · Codex${row.label ? ` ${row.label}` : ''}` : name({ ...row, called: '' }));

/** How full the fullest limit of a reading is, or null without a reading. */
const fullest = (r) => (Object.keys(r?.windows ?? {}).length ? Math.max(...Object.values(r.windows).map((x) => current(x)?.pct ?? 0), 0) : null);
const accountRows = (rows, tool) => new Map(rows.filter((r) => r.provider === tool).map((r) => [r.account ?? 'main', r]));

/** Whether a reading is high enough to offer a way out: `offer` is a percentage used, 'always' or 'never'. */
const high = (used, offer) => offer === 'always' || (offer !== 'never' && used !== null && used >= offer);

/** A switch for each AI whose account in use has reached `offer` while another of its accounts has more room. */
export function switches(rows, { warn = config().warn, figures = look().figures, offer = config().offer } = {}) {
  const say = (pct) => `${Math.round(figures === 'used' ? pct : 100 - pct)}% ${figures}`;
  const found = [];
  for (const tool of Object.keys(logins.TOOLS)) {
    const own = accountRows(rows, tool);
    const selected = logins.selected(tool);
    const mine = fullest(own.get(selected));
    if (!high(mine, offer)) continue;
    // an account that has never been signed in is not one to switch to
    const others = [...new Set([...logins.names(tool), ...own.keys()])].filter((n) => n !== selected && (fullest(own.get(n)) !== null || logins.email(tool, n)));
    const account = others.sort((a, b) => (fullest(own.get(a)) ?? 101) - (fullest(own.get(b)) ?? 101))[0];
    if (!account) continue;
    const theirs = fullest(own.get(account));
    if (offer !== 'always' && theirs !== null && theirs >= mine) continue; // it would be no better
    const urgent = mine !== null && theirs !== null && mine >= warn && mine - theirs >= 20;
    const figure = theirs === null ? 'no reading yet' : `${say(theirs)}${mine === null ? '' : `, now ${say(mine)}`}`;
    found.push({ tool, account, urgent, title: `Switch ${tool === 'codex' ? 'ChatGPT' : 'Claude'} to ${logins.label(tool, account)}`, sub: figure });
  }
  return found.sort((a, b) => b.urgent - a.urgent);
}

/** Moving work to another AI is offered at the same level. */
export const offerMove = (rows, offer = config().offer) => offer === 'always'
  || Object.keys(logins.TOOLS).some((tool) => high(fullest(accountRows(rows, tool).get(logins.selected(tool))), offer));

/** The account new windows use is at its limit: its chat can be reopened when the limit starts again. */
export function paused(rows, t = now()) {
  for (const tool of Object.keys(logins.TOOLS)) {
    const free = blockedUntil(rows, tool, logins.selected(tool), t);
    if (free) return { tool, title: `Continue ${tool === 'codex' ? 'ChatGPT' : 'Claude'} when free`, sub: `Waits until ${when(free, free - t > 86400)}, then reopens your chat` };
  }
  return null;
}

/** Asks which project, then waits there in a terminal, as `limitrelay wait` does. */
export async function continueWhenFree(tool, ui = dialogs) {
  if (!logins.TOOLS[tool]) return false;
  const dir = await ui.folder(`Which project's ${APPS[tool]} chat should continue when the limit starts again?`);
  if (!dir) return false;
  await ui.terminal(cli, ['wait', tool], dir);
  return true;
}

/** Hands the work to another AI: pick which, then the project whose chat it should read. */
export async function moveWork(ui = dialogs) {
  const here = installed().filter((t) => !config().hidden.includes(t));
  if (!here.length) return ui.tell('No AI tool was found to move your work to.');
  const at = await ui.pick('Move your work to another AI\n\nIt starts by reading your last chat in the project you choose next.', here.map((t) => TOOLS[t].name));
  if (at === null) return false;
  // a chat that is open moves where it is, in its own window
  const open = swap.open().filter((w) => w.tool && TOOLS[w.tool] && w.tool !== here[at] && w.request && !w.moving).sort((a, b) => (b.at ?? 0) - (a.at ?? 0)).slice(0, 8);
  if (open.length) {
    const one = await ui.pick(`Which chat should go on in ${TOOLS[here[at]].name}?\n\nIt stays in its own window, with the whole conversation.`, [...open.map((w) => `${TOOLS[w.tool].name}:  ${path.basename(w.cwd)}`), 'Another project…']);
    if (one === null) return false;
    if (open[one]) {
      writeJson(open[one].request, { action: 'relay', target: here[at], why: 'you asked' });
      if (open[one].where) await (await import('./attention.js')).show(open[one]).catch(() => {});
      return true;
    }
  }
  const dir = await ui.folder(`Which project should ${TOOLS[here[at]].name} carry on with?`);
  if (!dir) return false;
  await ui.terminal(cli, ['relay', here[at]], dir);
  return true;
}

export async function addTask(ui = dialogs) {
  const text = await ui.ask('New task\n\nWhat needs doing?');
  return text ? Boolean(tasks.add(text)) : false;
}

/** Opens the AI with the most room on a task, in the project picked. It asks before changing anything, as usual. */
export async function giveTask(id, ui = dialogs) {
  const { text } = tasks.find(id);
  const dir = await ui.folder(`Which project is this task for?\n\n${text}`);
  if (!dir) return false;
  // a Windows terminal is started through a shell, which would read some characters as commands
  await ui.terminal(cli, ['task', 'go', String(id)], dir);
  return true;
}

/** One account's limits, ready to draw: each with its bar and its reset, the same in a line, and when it last worked. */
export function usageOf(rows, provider, account, figures = 'used') {
  const { warn, crit } = config();
  const own = rows.filter((r) => r.provider === provider && (r.account ?? 'main') === account);
  const show = (pct) => Math.round(figures === 'used' ? pct : 100 - pct);
  const limits = own.flatMap((r) => Object.keys(TAGS).filter((k) => current(r.windows?.[k])).map((k) => {
    const w = current(r.windows[k]);
    return { group: own.length > 1 ? r.label : '', tag: TAGS[k], left: show(w.pct), level: w.pct >= crit ? 'crit' : w.pct >= warn ? 'warn' : 'ok', resets: w.resets ? `in ${until(w.resets)}` : '', at: w.resets ? when(w.resets, w.resets - now() > 72000) : 'not started', turns: w.resets ?? 0 };
  }));
  const full = own.map(fullest).filter((n) => n !== null);
  const groups = [...new Set(limits.map((l) => l.group))];
  // for a list of accounts: a line for each limit with when it starts again, a weekly one with its date
  const day = (l) => (l.turns ? `  ↻ ${l.turns - now() > 72000 ? when(l.turns, true).replace(/ \S+$/, '') : l.at}` : '');
  const short = groups.length > 1
    ? groups.slice(0, 2).map((g) => { const its = limits.filter((l) => l.group === g); return `${g.split('/')[0]} ${its.map((l) => `${l.left}%`).join('/')}${day(its.at(-1)).replace('  ↻ ', ' ↻')}`; })
    : limits.slice(0, 2).map((l) => `${{ '5-hour': '5h', weekly: 'week', monthly: 'month' }[l.tag] ?? l.tag} ${l.left}%${day(l)}`);
  return {
    limits: limits.map(({ turns, ...l }) => l), short, lines: groups.length > 1 ? groups.map((g) => { const its = limits.filter((l) => l.group === g); return `${g}  ${its.map((l) => `${l.left}%`).join(' · ')}  ↻ ${its.at(-1).at}`; }) : limits.map((l) => `${l.tag} ${l.left}%  ${l.turns ? `↻ ${l.at}` : '·  not started'}`),
    chip: full.length ? `${show(Math.max(...full))}%` : '',
    said: groups.map((g) => `${g ? `${g} ` : ''}${limits.filter((l) => l.group === g).map((l) => `${l.tag} ${l.left}%`).join('  ·  ')}`).join('   '),
    note: own.map((r) => halted(r) || worked(r)).filter(Boolean)[0]?.replace(/^./, (c) => c.toUpperCase()) ?? (limits.length ? '' : ['claude', 'codex'].includes(provider) || (account === 'main' && ['copilot', 'antigravity'].includes(provider)) ? 'No limits read for this account yet' : 'Its limits cannot be read here'),
  };
}

/** What every widget draws. */
export function view(rows) {
  const { warn, crit } = config();
  const level = (left) => (100 - left >= crit ? 'crit' : 100 - left >= warn ? 'warn' : 'ok');
  const mine = look();
  // other accounts have no card unless asked for: they are not what a new window would use
  const chatting = (r) => r.provider === 'claude' && r.t && now() - r.t < 600;
  const shownRows = rows.map((r) => (r.active === false && (mine.accounts === 'all' || chatting(r)) ? { ...r, active: true, other: true } : r));
  const all = rank(shownRows).map((x) => ({
    id: `${x.row.provider}|${x.row.label ?? ''}`, other: Boolean(x.row.other), chat: chatting(x.row) ? (x.row.selected === false ? 1 : 2) * 1e10 + x.row.t : 0,
    old: x.row.t && now() - x.row.t > 180 ? `${until(2 * now() - x.row.t)} ago` : '',
    name: title(x.row) + (x.row.label && x.row.selected ? '  ✓' : ''), provider: x.row.provider, left: x.left, level: level(x.left),
    day: x.row.day ?? [], week: x.row.week ?? [],
    windows: Object.keys(TAGS).map((k) => [k, x.row.windows[k] ?? {}]).map(([k, w]) => ({ k, w: current(w) })).filter((y) => y.w && y.w.pct !== undefined)
      .map(({ k, w }) => {
        const full = x.row.windows[k].full; // at the pace of the last hour, when that comes before the reset
        return { tag: TAGS[k] ?? k, short: { five_hour: '5h', seven_day: 'W', month: 'M' }[k] ?? k, left: Math.round(100 - w.pct), level: level(100 - w.pct), resets: w.resets ? until(w.resets) : '', mark: through(k, w.resets) === null ? null : Math.round(100 - through(k, w.resets)), full: full > now() ? full : null, out: full > now() ? until(full) : '' };
      }),
    bar: meter(100 - x.left, 12).join(''),
    detail: `${TAGS[x.tight.k]} limit${x.tight.resets ? ` · resets in ${until(x.tight.resets)}` : ''}`,
  }));
  const order = { 'least room': (a, b) => a.left - b.left, name: (a, b) => a.name.localeCompare(b.name) }[mine.order];
  const items = all.filter((i) => !mine.hidden.includes(i.id));
  if (order) items.sort(order);
  const tightest = items.filter((i) => !i.other).reduce((a, b) => (!a || b.left < a.left ? b : a), null);
  const roomiest = items.reduce((a, b) => (!a || b.left > a.left ? b : a), null);
  // a card that was picked and has no reading now gives way to the lowest
  // the chat in use: the account new windows start on while it is chatting, else whichever chatted last
  const inUse = all.filter((i) => i.chat).sort((a, b) => b.chat - a.chat)[0];
  // the accounts to point out for each AI: every one chatting now (two windows can use two), else the one new windows use
  for (const i of all) i.live = all.some((o) => o.provider === i.provider && o.chat) ? Boolean(i.chat) : i.name.endsWith('✓');
  const picked = { lowest: tightest, highest: roomiest, 'in use': inUse ?? tightest }[mine.shows];
  const barred = picked ?? all.find((i) => i.id === mine.shows) ?? tightest;
  const soon = rank(rows).filter((x) => x.tight.resets && x.left < 100).sort((a, b) => a.tight.resets - b.tight.resets)[0];
  const first = items.flatMap((i) => i.windows.filter((w) => w.full).map((w) => ({ i, w }))).sort((a, b) => a.w.full - b.w.full)[0];
  const plain = (text) => text.replace('  ✓', '');
  const next = first ? `${plain(first.i.name)} runs out in ${first.w.out}` : soon && `${title(soon.row)} resets in ${until(soon.tight.resets)}`;
  const summary = [roomiest && `Most room: ${plain(roomiest.name)}`, next].filter(Boolean).join('  ·  ');
  // one direction everywhere: what is shown is turned round only here, after all the choosing and colouring
  if (mine.figures === 'used') {
    for (const item of items) {
      item.left = 100 - item.left;
      for (const w of item.windows) {
        w.left = 100 - w.left;
        if (w.mark !== null) w.mark = 100 - w.mark;
      }
    }
    if (barred && !items.includes(barred)) {
      barred.left = 100 - barred.left;
      for (const w of barred.windows) w.left = 100 - w.left;
    }
  }
  return { warn, crit, turn: turn(rows), focus: focus.status(), reminders: (remind.due(), remind.choices(rows).map((c) => ({ key: c.key, on: c.on, title: c.name, sub: `${c.used}% used · back ${when(c.resets, c.resets - now() > 86400)}` }))), tasks: tasks.load().slice(0, 12).map(({ id, text, done }) => ({ id, text, done: Boolean(done) })), switches: switches(rows), switcher: swap.groups(rows, mine.figures), move: offerMove(rows), offer: config().offer, resume: dialogs.available() ? paused(rows) : null, usage: usage.summary(undefined, undefined, (a) => logins.label('claude', a)), choices: CHOICES, accents: ACCENTS, look: { ...mine, rgb: rgbOf(mine.accent) }, cards: all.map(({ id, name: text }) => ({ id, name: text.replace('  ✓', ''), shown: !mine.hidden.includes(id) })), credit: credit(), accounts: accounts().map((a) => ({ ...a, usage: a.names.map((n) => usageOf(rows, a.tool, n, mine.figures)) })),
    profiles: profiles.installed().map((p) => ({ ...p, usage: p.names.map((n) => usageOf(rows, p.tool, n, mine.figures)) })),
    // Claude's window has a sign-in of its own that cannot be read: its account of the same name stands for it
    desktop: desktop.installed().map((a) => ({ ...a, profiles: a.profiles.map((p) => ({ ...p, usage: { ...usageOf(rows, a.id, p.name, mine.figures), ...(a.id === 'claude' ? { from: 'As read from the terminal account of this name' } : {}) } })) })), missing: desktop.missing(), read: when(now()), pcs: pcs(), supporters: forSupporters(), problems: problems(rows), update: available(), nudge: nudge(), current: VERSION, version: standing(), atLogin: isLogin(), best: TOOLS[pick(rows, installed(), preferred())]?.name ?? null, owner: BRAND.owner, links: { support: SUPPORT.sponsor, star: SUPPORT.repo, feedback: SUPPORT.feedback, site: SUPPORT.site, whatsapp: SUPPORT.whatsapp }, summary, left: barred?.left ?? null, level: barred?.level ?? 'ok', title: barred ? `${barred.name} ${barred.left}% ${mine.figures}` : 'no reading yet', bar: barred ? { provider: barred.provider, name: barred.name.replace('  ✓', ''), limits: barred.windows.map(({ short, left, level }) => ({ short, left, level })) } : null, items };
}

/** For SwiftBar, xbar and Argos, for those who already use one. */
export function print(v, command = 'limitrelay') {
  const tint = { ok: '', warn: ' color=orange', crit: ' color=red' };
  const trouble = (v.problems ?? []).map((p) => `⚠ ${p.name}: ${p.text} | color=red href=${p.url}`);
  return [`◆ ${v.left ?? '–'}${v.left === null ? '' : '%'} |${tint[v.level]}`, '---', ...trouble,
    ...v.items.flatMap((i) => [`${i.name.replace(/\|/g, '/').padEnd(22)}${i.bar} ${String(i.left).padStart(3)}% | font=Menlo${tint[i.level]}`, `${i.detail} | size=11`]), '---',
    ...(v.update ? [`⬆ Update to ${v.update} | bash="${command}" param1=update terminal=true`] : []), ...(v.accounts ?? []).flatMap((a) => [`${a.name} account`, ...a.names.map((n) => `--${n === a.selected ? '✓ ' : ''}${n} | bash="${command}" param1=use param2=${a.tool} param3=${n} terminal=false refresh=true`)]),
    `Open LimitRelay | bash="${command}" terminal=true`, `♥ Support LimitRelay | href=${v.links.support}`, `★ Star on GitHub | href=${v.links.star}`, `Send feedback | href=${v.links.feedback}`, `More from WasiAxis | href=${v.links.site}`, `WhatsApp us | href=${v.links.whatsapp}`, 'Refresh | refresh=true'].join('\n');
}

const pidFile = () => path.join(stateDir(), 'widget.json');
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };

function command() {
  if (process.platform === 'darwin') return ['/usr/bin/osascript', ['-l', 'JavaScript', script('menubar.js'), process.execPath, cli]];
  if (process.platform === 'win32') {
    // Bypass, for our own script only: a copy unpacked from a download is otherwise refused
    return [which('powershell') ?? which('pwsh'), ['-NoProfile', '-STA', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', script('taskbar.ps1'), '-Node', process.execPath, '-Cli', cli]];
  }
  return [which('python3'), [script('tray.py'), process.execPath, cli]];
}

export function stop() {
  const { pid } = readJson(pidFile(), {});
  rmSync(pidFile(), { force: true });
  if (!pid || !alive(pid)) return 'The widget was not running.';
  process.kill(pid);
  return 'Widget closed.';
}

export const running = () => {
  const { pid } = readJson(pidFile(), {});
  return Boolean(pid) && alive(pid);
};

/** The widget asks for figures all the time, so this is where an update made any way at all is noticed. */
const newer = (a, b) => a.localeCompare(b, undefined, { numeric: true }) > 0;

export function renew(again = () => spawn(process.execPath, [cli, 'widget', 'restart'], { detached: true, stdio: 'ignore', windowsHide: true }).unref()) {
  const saved = readJson(pidFile(), {});
  if (!saved.pid || !alive(saved.pid) || saved.version === VERSION) return false;
  // an older copy installed somewhere else never takes the widget back from a newer one
  if (saved.cli && saved.cli !== cli && saved.version && newer(saved.version, VERSION)) return false;
  writeJson(pidFile(), { ...saved, version: VERSION }); // asked for once only
  again();
  return true;
}

/** After an update: a fresh process, so that the new files are the ones drawn. */
export function restart() {
  if (!running()) return false;
  stop();
  spawnSync(process.execPath, [cli, 'widget', 'start'], { stdio: 'ignore', windowsHide: true, timeout: 30000 });
  return true;
}

// PowerShell does not run as a detached child of Node, so Windows is asked to start it; it says when its icon is up
async function startWindows(exe, args) {
  mkdirSync(stateDir(), { recursive: true });
  const ready = path.join(stateDir(), 'widget.ready');
  const log = path.join(stateDir(), 'widget.log');
  for (const f of [ready, log]) rmSync(f, { force: true });
  const ps = (t) => `'${t.replace(/'/g, "''")}'`;
  const line = [...args, '-Ready', ready, '-Log', log].map((a) => (/\s|\\/.test(a) ? `"${a}"` : a)).join(' ');
  const r = spawnSync(exe, ['-NoProfile', '-Command', `(Start-Process -FilePath ${ps(exe)} -ArgumentList ${ps(line)} -WindowStyle Hidden -PassThru).Id`], { encoding: 'utf8', windowsHide: true, timeout: 30000 });
  const pid = Number(r.stdout?.trim());
  if (!pid) return `The widget did not start. ${r.stderr?.trim() ?? ''}`.trim();
  for (let i = 0; i < 90; i++) {
    if (existsSync(ready)) {
      writeJson(pidFile(), { pid, version: VERSION, cli });
      return `${args.some((a) => a.endsWith('tray.ps1')) ? 'Widget on: a round icon with a number, by the clock. If you do not see it, open the ^ arrow there and drag it onto the taskbar.' : 'Widget on: your figures are on the taskbar, at the left (a small ring when there is little room). Rest the pointer on them to see the panel, click to keep it open.'}\nAt every login: limitrelay widget login   close: limitrelay widget stop`;
    }
    if (!alive(pid)) break;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  if (alive(pid)) process.kill(pid);
  return `The widget did not start.${existsSync(log) ? `\n${readFileSync(log, 'utf8').trim()}` : ''}`;
}

/** From the Start menu: the widget, with its panel open, so that something is seen. */
export async function launch() {
  const said = await start();
  mkdirSync(stateDir(), { recursive: true });
  writeFileSync(path.join(stateDir(), 'widget.show'), '');
  return said;
}

export async function start() {
  const saved = readJson(pidFile(), {});
  if (saved.pid && alive(saved.pid)) {
    // one widget only, the newest: one left running by another copy, or an older version, is replaced
    if (saved.version && newer(saved.version, VERSION)) return `The widget is already running, from a newer LimitRelay (${saved.version})${saved.cli ? `: ${saved.cli}` : ''}`;
    if (saved.version === VERSION && saved.cli === cli) return 'The widget is already running.';
    stop();
  }
  const [exe, args] = command();
  if (process.platform === 'win32' && exe) {
    const said = await startWindows(exe, args);
    if (!said.startsWith('The widget did not start')) return said;
    // the taskbar figures need more of Windows than a tray icon does: better that than nothing
    const icon = await startWindows(exe, args.map((a) => a.replace(/taskbar\.ps1$/, 'tray.ps1')));
    return icon.startsWith('Widget on') ? `${icon}\n(The taskbar widget could not start here. ${said})` : said;
  }
  if (!exe) throw new Error(process.platform === 'win32' ? 'PowerShell was not found' : 'python3 is needed for the tray indicator');
  const child = spawn(exe, args, { detached: true, stdio: 'ignore', windowsHide: true });
  const early = await new Promise((resolve) => {
    child.on('error', () => resolve(1));
    child.on('exit', (code) => resolve(code ?? 1));
    setTimeout(() => resolve(null), 1500);
  });
  if (early !== null) {
    return process.platform === 'linux'
      ? 'No tray support here. Install python3-gi and gir1.2-ayatanaappindicator3-0.1, or use Argos with: limitrelay widget print'
      : 'The widget did not start.';
  }
  child.unref();
  mkdirSync(stateDir(), { recursive: true });
  writeJson(pidFile(), { pid: child.pid, version: VERSION, cli });
  return `Widget on: look ${process.platform === 'darwin' ? 'in the menu bar' : 'in the notification area, by the clock'}.\nAt every login: limitrelay widget login   close: limitrelay widget stop`;
}

// ---- start at login ----

const RUN = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run';
const xml = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const loginFile = () => (process.platform === 'darwin'
  ? path.join(home(), 'Library', 'LaunchAgents', 'com.wasiaxis.limitrelay.plist')
  : path.join(process.env.XDG_CONFIG_HOME || path.join(home(), '.config'), 'autostart', 'limitrelay.desktop'));

export function isLogin() {
  if (process.platform === 'win32') return spawnSync('reg', ['query', RUN, '/v', 'LimitRelay'], { windowsHide: true }).status === 0;
  return existsSync(loginFile());
}

export const startsAtLogin = () => (process.platform === 'win32'
  ? spawnSync('reg', ['query', RUN, '/v', 'LimitRelay'], { windowsHide: true }).status === 0
  : existsSync(loginFile()));

export function login(on = true) {
  if (process.platform === 'win32') {
    // the setup file's own program opens no console window at sign-in
    const own = path.join(path.dirname(cli), '..', '..', 'LimitRelay.exe');
    const line = existsSync(own) ? `"${own}" --quiet` : `"${process.execPath}" "${cli}" widget start`;
    const r = spawnSync('reg', on ? ['add', RUN, '/v', 'LimitRelay', '/t', 'REG_SZ', '/d', line, '/f'] : ['delete', RUN, '/v', 'LimitRelay', '/f'], { windowsHide: true });
    return r.status === 0 ? (on ? 'The widget starts at every login.' : 'The widget no longer starts at login.') : (on ? 'Could not add it to login.' : null);
  }
  const file = loginFile();
  if (!on) {
    if (!existsSync(file)) return null;
    rmSync(file);
    return 'The widget no longer starts at login.';
  }
  mkdirSync(path.dirname(file), { recursive: true });
  const [exe, args] = [process.execPath, [cli, 'widget', 'start']];
  writeFileSync(file, process.platform === 'darwin'
    ? `<?xml version="1.0" encoding="UTF-8"?>\n<plist version="1.0"><dict><key>Label</key><string>com.wasiaxis.limitrelay</string><key>RunAtLoad</key><true/><key>AbandonProcessGroup</key><true/><key>ProgramArguments</key><array>${[exe, ...args].map((a) => `<string>${xml(a)}</string>`).join('')}</array></dict></plist>\n`
    : `[Desktop Entry]\nType=Application\nName=LimitRelay\nExec=${[exe, ...args].map((a) => `"${a}"`).join(' ')}\nX-GNOME-Autostart-enabled=true\n`);
  return 'The widget starts at every login.';
}

// ---- accounts, in windows of their own ----

const APPS = { claude: 'Claude Code', codex: 'ChatGPT · Codex' };

/** The tool opens the browser itself. A window stays up meanwhile with the way out if that page is no help. */
export async function signIn(tool, name, ui = dialogs, wait = 600000) {
  const child = runTool(which(TOOLS[tool].exe), logins.TOOLS[tool].login, { env: logins.env(tool, name), stdio: ['pipe', 'pipe', 'pipe'] });
  let said = '';
  for (const stream of [child.stdout, child.stderr]) stream.on('data', (d) => { said += d; });
  child.stdin.on('error', () => {});
  const over = new AbortController();
  const finished = new Promise((resolve) => {
    child.on('error', resolve);
    child.on('close', resolve);
  }).then(() => over.abort());
  const timer = setTimeout(() => child.kill(), wait);
  const link = () => /https:\/\/(?!localhost)\S+/.exec(said.replace(/\x1b\[[0-9;]*m/g, ''))?.[0];
  const paste = tool === 'claude'; // only Claude hands out a code to bring back
  let note = '';
  await new Promise((resolve) => setTimeout(resolve, 2000)); // the browser first, then our window
  while (!over.signal.aborted) {
    const choice = await ui.choose(`Waiting for you to sign in…\n\nSign in with the OTHER account in the browser. This window closes by itself.\n\nPage empty, or showing your current account? Copy the link and open it in a private window.${paste ? ' If it gives you a code, press Paste code.' : ''}${note}`,
      ['Cancel', 'Copy link', ...(paste ? ['Paste code'] : [])], over.signal, { aside: true });
    if (over.signal.aborted) break;
    if (choice === 'Copy link') {
      if (link()) ui.copy(link());
      note = link() ? '\n\n✓ Link copied.' : '\n\nNo link yet; try again in a moment.';
    } else if (choice === 'Paste code') {
      const code = await ui.ask('Paste the code from the sign-in page:');
      if (code) {
        child.stdin.write(`${code}\n`);
        note = '\n\nChecking the code…';
        await Promise.race([finished, new Promise((resolve) => setTimeout(resolve, 8000))]);
      }
    } else {
      child.kill();
      await finished;
      clearTimeout(timer);
      return null;
    }
  }
  clearTimeout(timer);
  return logins.who(tool, name);
}

export async function addAccount(tool, ui = dialogs, login = signIn) {
  if (!logins.TOOLS[tool] || !which(TOOLS[tool].exe)) return ui.tell('Accounts work with Claude Code and ChatGPT · Codex, once installed.');
  const typed = await ui.ask(`Add another ${APPS[tool]} account\n\nStep 1 of 2: give it a short name, such as work or personal.`);
  if (!typed) return null;
  const name = typed.toLowerCase().replace(/[^a-z0-9_-]/g, '');
  // a name left over from a sign-in that never finished can be used again
  if (!name || (logins.names(tool).includes(name) && (name === 'main' || (await logins.who(tool, name))))) return ui.tell(`"${typed}" cannot be used: pick a new name made of letters or numbers.`);
  if (!(await ui.confirm(`Step 2 of 2: sign in\n\nYour browser will open. Sign in with the OTHER account.\nIf it shows the one you already use, sign out there first.`, 'Open browser'))) return null;
  logins.create(tool, name);
  const signed = await login(tool, name, ui);
  if (!signed) {
    logins.remove(tool, name);
    return ui.tell(`The sign-in did not finish, so nothing was added.\n\nYou can also do it in a terminal: limitrelay account add ${tool} ${name}`);
  }
  const now_ = logins.selected(tool);
  const [keep, open, use] = [`Keep using ${now_}`, 'Open a window now', `Use ${name} for new windows`];
  const choice = await ui.choose(`✓ "${name}" is signed in and saved:\n${signed}\n\nWhere do you want to use it?\n\n•  ${keep}: nothing changes; pick it later in the widget.\n•  Open a window now: one window on ${name}, for a project you choose.\n•  Use for new windows: every new window starts on ${name}.\n\nWindows already open are not changed.`, [keep, open, use]);
  if (choice === use) logins.use(tool, name);
  else if (choice === open) await openAccount(tool, name, ui);
  return name;
}

/** One window on one account, in a folder the person picks. New windows elsewhere are not affected. */
export async function openAccount(tool, name, ui = dialogs) {
  if (!logins.TOOLS[tool] || !logins.names(tool).includes(name)) return false;
  // without a folder window, open in the home folder: `cd` takes it from there
  const dir = ui.available?.() === false ? home() : await ui.folder(`Which project should ${APPS[tool]} open, signed in as "${name}"?`);
  if (!dir) return false;
  if (logins.pinned(tool, dir) !== name && ui.choose) {
    const always = 'Always for this project';
    if ((await ui.choose(`Open ${APPS[tool]} as "${name}" in:\n${dir}\n\nShould this project always use it?`, ['Just this time', always])) === always) logins.pin(tool, name, dir);
  }
  await ui.terminal(cli, ['open', tool, name], dir);
  return true;
}

/** This project always uses this account, however it is opened through LimitRelay. */
export async function pinAccount(tool, name, ui = dialogs) {
  if (!logins.TOOLS[tool] || !logins.names(tool).includes(name)) return false;
  const dir = await ui.folder(`Which project should always use the ${APPS[tool]} account "${name}"?`);
  if (!dir) return false;
  logins.pin(tool, name, dir);
  await ui.tell(`✓ ${APPS[tool]} opened through LimitRelay in\n${dir}\nnow uses "${name}".`);
  return true;
}

/** One click on an account: new windows use it, and the chats open now can come along. */
export async function switchTo(tool, name, ui = dialogs) {
  if (!swap.how(tool) || !swap.names(tool).includes(name)) return false;
  const [what, to] = [swap.title(tool), swap.label(tool, name)];
  const same = swap.how(tool) === 'same';
  const open = swap.open(tool).filter((w) => w.account !== name);
  // without a window to ask in, only new windows change: nobody's chat is moved unasked
  if (ui.available?.() === false) { swap.use(tool, name); return true; }
  const list = [...new Set(open.map((w) => path.basename(w.cwd)))].slice(0, 4).join(', ');
  const [stay, all, one] = ['New windows only', open.length > 1 ? `Move ${open.length} open chats too` : 'Move the open chat too', 'Continue a project…'];
  const choice = open.length
    ? await ui.choose(`Switch ${what} to "${to}"\n\nNew windows start on "${to}".\n\n${open.length > 1 ? `${open.length} chats are` : 'One chat is'} open on another account: ${list}.\n${same ? 'Moved chats reopen in place with the same conversation.' : 'Moved chats reopen in place and read a summary of the conversation.'} An answer being written now is stopped.`, ['Cancel', stay, all])
    : same ? await ui.choose(`Switch ${what} to "${to}"\n\nNew windows start on "${to}".\n\nWere you in the middle of something? Choose its project, and your last chat there continues on "${to}".`, ['Cancel', stay, one]) : stay;
  if (![stay, all, one].includes(choice)) return false;
  if (choice === one) {
    const dir = await ui.folder(`Which project's ${what} chat should continue as "${to}"?`);
    if (!dir) return false;
    swap.use(tool, name);
    await ui.terminal(cli, ['open', tool, name, ...TOOLS[tool].resume()], dir);
    return true;
  }
  swap.use(tool, name);
  if (choice === all) swap.move(open, name);
  return true;
}

export async function removeAccount(tool, name, ui = dialogs) {
  if (name === 'main' || !logins.TOOLS[tool] || !logins.names(tool).includes(name)) return false;
  if (!(await ui.confirm(`Remove the ${APPS[tool]} account "${logins.label(tool, name)}"?\n\nOnly its sign-in is removed. Your chats and settings stay.`, 'Remove'))) return false;
  logins.remove(tool, name);
  return true;
}

/** Every account in one list; pick one to use, open, rename, sign in again or remove it. */
export async function manageAccounts(ui = dialogs, login = signIn) {
  const tools = Object.keys(logins.TOOLS).filter((t) => which(TOOLS[t].exe));
  if (!tools.length) return ui.tell('Accounts work with Claude Code and ChatGPT · Codex, once installed.');
  // asking each tool who is signed in takes a moment: ask again only after a change, so that Back is at once
  const known = new Map();
  const who = async (tool, name) => {
    const id = `${tool}|${name}`;
    if (!known.has(id)) known.set(id, await logins.who(tool, name));
    return known.get(id);
  };
  for (;;) {
    const all = (await Promise.all(tools.flatMap((tool) => logins.names(tool).map(async (name) => ({ tool, name, who: await who(tool, name) })))));
    const lines = all.map((a) => `${logins.selected(a.tool) === a.name ? '● ' : '○ '}${APPS[a.tool]}  —  ${logins.label(a.tool, a.name)}  —  ${a.who ?? 'not signed in'}`);
    const at = await ui.pick('Terminal accounts\nFor commands in the terminal. Choose one to change it, or add another.', [...lines, ...tools.map((t) => `＋ Add a ${APPS[t]} account`)]);
    if (at === null) return null;
    if (at >= all.length) await addAccount(tools[at - all.length], ui, login);
    else if (await changeAccount(all[at], ui, login, true)) known.clear();
  }
}

/** Everything that can be done with one account; "main" is your normal login, so it is signed out, not removed. */
export async function changeAccount({ tool, name, who }, ui = dialogs, login = signIn, back = false, chosen = null) {
  const shown = logins.label(tool, name);
  const actions = [['use', 'Use it for new windows', 'checkmark.circle'], ['open', 'Open a window with it…', 'macwindow'], ['pin', 'Always use it for a project…', 'pin'],
    ['rename', 'Rename…', 'pencil'], ['signin', 'Sign in again…', 'arrow.clockwise'],
    name === 'main' ? ['signout', 'Sign out…', 'rectangle.portrait.and.arrow.right'] : ['remove', 'Remove…', 'trash']];
  const signedAs = who === undefined && !chosen ? await logins.who(tool, name) : who;
  // a menu that already asked says which; anything it cannot know is asked here
  const at = actions.some(([id]) => id === chosen) ? actions.findIndex(([id]) => id === chosen) : await ui.pick(`${APPS[tool]} — ${shown}\n${signedAs ?? 'not signed in'}`, actions.map(([, text]) => text), { icons: actions.map((a) => a[2]), danger: [actions.length - 1], back });
  const action = at === null ? null : actions[at][0];
  const usual = name === 'main' ? `\n\nThis is your normal ${APPS[tool]} login: the plain command uses it too.` : '';
  if (action === 'use') logins.use(tool, name);
  else if (action === 'open') await openAccount(tool, name, ui);
  else if (action === 'pin') await pinAccount(tool, name, ui);
  else if (action === 'remove') await removeAccount(tool, name, ui);
  else if (action === 'rename') {
    const typed = await ui.ask(`New name for "${shown}" (you stay signed in):`);
    if (!typed) return false;
    try { logins.rename(tool, name, typed); } catch (e) { await ui.tell(e.message); }
  } else if (action === 'signin') {
    if (!(await ui.confirm(`Sign "${shown}" in again.\n\nYour browser will open: choose the account this name should use.${usual}`, 'Open browser'))) return false;
    const signed = await login(tool, name, ui);
    if (signed) logins.forget(tool, name);
    await ui.tell(signed ? `✓ "${shown}" is signed in: ${signed}` : `The sign-in did not finish. Check "${shown}" in the list.`);
  } else if (action === 'signout') {
    if (!(await ui.confirm(`Sign out of "${shown}"?${usual}\n\nYour chats and settings stay. You will need to sign in again to use it.`, 'Sign out'))) return false;
    await ui.tell((await logins.logout(tool, name)) ? `✓ Signed out of "${shown}".` : `"${shown}" is still signed in.`);
  }
  // true when something may have changed, so that the list is read again
  return action !== null;
}

const BAR = process.platform === 'win32' ? 'Taskbar' : 'Menu bar';

/** Theme, colour, layout and which cards show. A line opens its choices; the widget follows at once. */
export async function customize(rows, ui = dialogs) {
  const word = (w) => w[0].toUpperCase() + w.slice(1);
  const lines = [['theme', 'Theme', 'circle.lefthalf.filled'], ['accent', 'Colour', 'paintpalette'], ['layout', 'Layout', 'rectangle.3.group'],
    ['order', 'Card order', 'arrow.up.arrow.down'], ['links', 'Links row', 'link'], ['accounts', 'Accounts shown', 'person.2'],
    ['icon', `${BAR} icon`, 'menubar.rectangle'], ['text', `${BAR} text`, 'textformat'], ['figures', 'Figures show', 'percent'], ['clock', 'Clock and calendar', 'clock'], ['tools', 'Focus and tasks', 'timer'], ...(process.platform === 'linux' ? [] : [['border', 'Moving border', 'sparkles']]),
    ...(process.platform === 'win32' ? [['place', 'Taskbar position', 'menubar.rectangle']] : [])];
  let at = 0;
  for (;;) {
    const mine = look();
    const { cards } = view(rows);
    const shows = cards.find((c) => c.id === mine.shows)?.name ?? ({ 'in use': 'The chat in use', highest: 'Most room' }[mine.shows] ?? 'Least room');
    const items = [...lines.map(([k, text]) => `${text}:  ${word(mine[k])}`), `${BAR} figure:  ${shows}`, 'Choose which cards show…', 'Put everything back'];
    at = await ui.pick('Customize\nChoose a line to change it. The widget follows at once.', items, { icons: [...lines.map((l) => l[2]), 'gauge', 'square.grid.2x2', 'arrow.uturn.backward'], at: at ?? 0 });
    if (at === null) return;
    if (at < lines.length) {
      const [key, text] = lines[at];
      const now_ = CHOICES[key].indexOf(look()[key]);
      const extra = key === 'accent' ? [`Custom colour code…${CHOICES.accent.includes(look().accent) ? '' : `  (${look().accent})`}`] : [];
      const picked = await ui.pick(`${text}\nChoose one.`, [...CHOICES[key].map((c) => `${c === look()[key] ? '✓ ' : ''}${word(c)}`), ...extra], { back: true, at: Math.max(0, now_) });
      if (picked === CHOICES[key].length) await customColour(ui);
      else if (picked !== null) setLook(key, CHOICES[key][picked]);
    }
    else if (at === lines.length) {
      const all = [['in use', 'The chat in use'], ['lowest', 'Least room'], ['highest', 'Most room'], ...cards.map((c) => [c.id, c.name])];
      const picked = await ui.pick(`${BAR} figure\nWhose figure does it show?`, all.map(([id, text]) => `${id === look().shows ? '✓ ' : ''}${text}`), { back: true });
      if (picked !== null) showInBar(all[picked][0]);
    } else if (at === lines.length + 2) reset();
    else await chooseCards(rows, ui);
  }
}

async function chooseCards(rows, ui) {
  let at = 0;
  for (;;) {
    const { cards } = view(rows);
    if (!cards.length) return ui.tell('No AI has given a reading yet, so there are no cards to choose.');
    at = await ui.pick('Cards\nChoose a card to show or hide it.', cards.map((c) => `${c.shown ? 'Shown' : 'Hidden'}:  ${c.name}`), { icons: cards.map((c) => (c.shown ? 'eye' : 'eye.slash')), back: true, at });
    if (at === null) return;
    toggleCard(cards[at].id);
  }
}

/** A colour from its code, asked for until it is one, or given up. */
export async function customColour(ui = dialogs) {
  let why = '';
  for (;;) {
    const typed = await ui.ask(`Your own colour\nType its code, such as #ff8800.${why}`);
    if (!typed) return null;
    const code = hex(typed);
    if (code) {
      setLook('accent', code);
      return code;
    }
    why = `\n"${typed}" is not a colour code: use # and six letters or numbers (0-9, a-f).`;
  }
}

/** Opens a desktop app signed in as that account, explaining the first time what will happen. */
export async function openDesktop(id, name, ui = dialogs, launch = desktop.open, login = signIn) {
  if (!desktop.APPS[id] || !desktop.profiles(id).includes(name)) return false;
  const title = desktop.APPS[id].title;
  const tool = desktop.APPS[id].tool;
  // two names on one login would open two windows that look the same: say so, and offer to put it right
  if (name !== 'main' && logins.twin(tool, name)) {
    const other = logins.label(tool, logins.twin(tool, name));
    const shown = logins.label(tool, name);
    if (!(await ui.confirm(`"${shown}" is signed in to the same ${title} account as "${other}" (${logins.email(tool, name)}), so its window would look the same.\n\nSign "${shown}" in with your other account now? In the browser, choose that account, or sign out there first. Close any ${title} window already open for "${shown}".`, 'Sign in'))) return false;
    if (await login(tool, name, ui)) logins.forget(tool, name);
    if (logins.twin(tool, name)) {
      await ui.tell(`"${shown}" is still the same account as "${other}". Sign out of ${title} in your browser, then try again.`);
      return false;
    }
  }
  if (desktop.fresh(id, name)) {
    const said = `A separate ${title} window opens for "${desktop.label(id, name)}". Your usual window stays as it is.\n\nSign in there once; it is remembered. The browser hands the sign-in to whichever ${title} opened first, so for this first time quit your usual ${title} (⌘Q on a Mac), then select sign in again in the new window. Reopen your usual one afterwards.`;
    if (!(await ui.confirm(said, 'Open'))) return false;
  }
  try { launch(id, name); } catch (e) { await ui.tell(e.message); return false; }
  return true;
}

/** Open an account's window, or rename or remove it when it belongs to the app alone. */
export async function desktopAccount(id, name, what, ui = dialogs, launch = desktop.open) {
  if (what === 'add') return addDesktop(id, ui, launch);
  if (what !== 'rename' && what !== 'remove') return openDesktop(id, name, ui, launch);
  if (!desktop.APPS[id] || desktop.APPS[id].tool || (name === 'main' && what === 'remove') || !desktop.profiles(id).includes(name)) return false;
  const title = desktop.APPS[id].title;
  try {
    if (what === 'rename') {
      const typed = await ui.ask(`New name for the ${title} account "${desktop.label(id, name)}" (it stays signed in):`);
      if (!typed) return false;
      desktop.rename(id, name, typed);
    } else {
      if (!(await ui.confirm(`Remove the ${title} account "${name}"?\n\nIts window's sign-in and settings are deleted from this computer.`, 'Remove'))) return false;
      desktop.remove(id, name);
    }
  } catch (e) { await ui.tell(e.message); return false; }
  return true;
}

/** Another account for a desktop app. Claude and ChatGPT share theirs with the terminal, when that is installed. */
async function addDesktop(id, ui, launch) {
  if (!desktop.APPS[id]) return false;
  const { title, tool } = desktop.APPS[id];
  if (tool && which(TOOLS[tool].exe)) {
    const name = await addAccount(tool, ui);
    return typeof name === 'string' && logins.names(tool).includes(name) ? openDesktop(id, name, ui, launch) : false;
  }
  const typed = await ui.ask(`Add another ${title} account\n\nGive it a short name, such as work or personal. A window of its own then opens for you to sign in.`);
  if (!typed) return false;
  try { return await openDesktop(id, desktop.add(id, typed), ui, launch); } catch (e) { await ui.tell(e.message); return false; }
}

/** Every desktop app and the accounts it can be opened with. */
export async function manageDesktop(ui = dialogs, launch = desktop.open) {
  for (;;) {
    const apps = desktop.installed();
    const away = desktop.missing();
    if (!apps.length && !away.length) return ui.tell('Desktop apps work on macOS and Windows: Claude, ChatGPT, Antigravity and Cursor.');
    const lines = apps.flatMap((a) => [...a.profiles.map((p) => ({ id: a.id, name: p.name, text: [`${a.title}  —  ${p.label}`, a.tool && logins.email(a.tool, p.name)].filter(Boolean).join('  —  ') })),
      { id: a.id, name: null, text: `＋ Add ${/^[AEIOU]/.test(a.title) ? 'an' : 'a'} ${a.title} account` }]).concat(away.map((a) => ({ url: a.url, text: `${a.title}  —  not found on this computer (get it)` })));
    const at = await ui.pick('Desktop apps\nEach account opens in its own window.', lines.map((l) => l.text), { back: true });
    if (at === null) return null;
    const { id, name, url } = lines[at];
    if (url) return openUrl(url);
    return name === null ? addDesktop(id, ui, launch) : openDesktop(id, name, ui, launch);
  }
}

/** Accounts of the other AIs: add one, open a window or sign in with it, or remove it. */
export async function profile(tool, name, what, ui = dialogs) {
  if (!profiles.TOOLS[tool]) return false;
  const title = profiles.TOOLS[tool].title;
  const cli = fileURLToPath(new URL('../bin/limitrelay.js', import.meta.url));
  if (what === 'add') {
    const typed = await ui.ask(`Add another ${title} account\n\nGive it a short name, such as work or personal. A terminal then opens for you to sign in.`);
    if (!typed) return false;
    try { name = profiles.add(tool, typed); } catch (e) { await ui.tell(e.message); return false; }
    what = 'login';
  }
  if (!profiles.names(tool).includes(name)) return false;
  if (what === 'rename') {
    const typed = await ui.ask(`New name for the ${title} account${profiles.label(tool, name) ? ` "${profiles.label(tool, name)}"` : ''} (it stays signed in):`);
    if (!typed) return false;
    try { profiles.rename(tool, name, typed); } catch (e) { await ui.tell(e.message); return false; }
    return true;
  }
  if (what === 'logout') {
    if (!profiles.TOOLS[tool].logout || !(await ui.confirm(`Sign out of ${title}?\n\n${profiles.TOOLS[tool].app ? `The ${title} app shares this sign-in, so it may be signed out too. ` : ''}Your chats and settings stay.`, 'Sign out'))) return false;
    const out = profiles.signOut(tool);
    await ui.tell(out ? `✓ Signed out of ${title}.` : `${title} is still signed in.`);
    return out;
  }
  if (what === 'switch' && !(await ui.confirm(`Sign in to ${title} with another account?\n\n${title} keeps one account at a time, so you are signed out of this one first.${profiles.TOOLS[tool].app ? ` The ${title} app shares that sign-in.` : ''} A terminal opens for it.`, 'Continue'))) return false;
  if (what === 'remove') {
    if (name === 'main' || !(await ui.confirm(`Remove the ${title} account "${name}"?\n\nIts sign-in and its own history are deleted.`, 'Remove'))) return false;
    profiles.remove(tool, name);
    return true;
  }
  await ui.terminal(cli, ['login', 'switch'].includes(what) ? ['profile', tool, name, what] : ['open', tool, name], home());
  return true;
}

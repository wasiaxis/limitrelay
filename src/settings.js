// Every setting of the widget, the terminal panel and the alerts in one list, for the chat window and the phone app.
// The widget and the terminals read the same files, so a change shows there within moments.
import { config, DEFAULTS, unsetConfig } from './core.js';
import { ACCENTS, CHOICES, look, reset, setLook } from './look.js';
import { set } from './manage.js';
import { readNow } from './index.js';
import { THEMES } from './render.js';
import { VERSION } from './ui.js';
import { login, startsAtLogin, view } from './widget.js';

const word = (w) => String(w)[0].toUpperCase() + String(w).slice(1);
const percents = (all) => all.map((n) => [n, `${n}%`]);
const SHOWN = [['shown', 'Shown'], ['hidden', 'Hidden']];
// key, title, a word about it, the answers. No answers: on or off.
const GROUPS = [
  ['widget', 'Widget', 'What it shows, and how it looks', [
    ['look.figures', 'Figures show', 'What you have used, or what is left', [['used', 'Used'], ['left', 'Left']]],
    ['look.theme', 'Theme', '', [['system', 'Like the computer'], ['light', 'Light'], ['dark', 'Dark']]],
    ['look.accent', 'Colour', '', Object.keys(ACCENTS)],
    ['look.layout', 'Layout', '', CHOICES.layout],
    ['look.order', 'Card order', '', CHOICES.order],
    ['look.accounts', 'Accounts shown', 'Those in use, or every one', CHOICES.accounts],
    ['look.clock', 'Clock and calendar', '', SHOWN],
    ['look.tools', 'Focus timer and tasks', '', SHOWN],
    ['look.links', 'Links row', '', SHOWN],
    ...(process.platform === 'linux' ? [] : [['look.border', 'Moving border', '', CHOICES.border]]),
    ['look.icon', 'Icon beside the clock', '', CHOICES.icon],
    ['look.text', 'Text beside the clock', '', CHOICES.text],
    ...(process.platform === 'win32' ? [['look.place', 'Place in the taskbar', '', CHOICES.place]] : []),
    ['login', 'Start at login', 'The widget comes back when the computer starts'],
  ]],
  ['limits', 'Limits and switching', 'When to warn, and when to change account', [
    ['offer', 'Offer to switch', 'When the account in use has reached this', [...percents([50, 70, 80, 90]), ['always', 'Always'], ['never', 'Never']]],
    ['auto', 'Switch by itself', 'At the limit your chat goes on with an account or AI that has room'],
    ['cap5h', 'Counts as full: 5 hours', 'For switching by itself', percents([80, 90, 95, 97, 100])],
    ['capweek', 'Counts as full: week', 'For switching by itself', percents([80, 90, 95, 98, 100])],
    ['warn', 'Yellow from', '', percents([50, 60, 70, 80])],
    ['crit', 'Red from', '', percents([80, 85, 90, 95])],
  ]],
  ['alerts', 'Alerts', 'What this computer tells you', [
    ['notify', 'Notifications', 'Limits that run low or come back'],
    ['alerts', 'When an AI needs you', '', [['all', 'Questions and finished work'], ['asks', 'Only questions'], ['off', 'Off']]],
    ['status', 'Trouble at an AI company', 'Says so when their service has an outage'],
  ]],
  ['panel', 'Terminal panel', 'The lines under your AI in the terminal', [
    ['bar', 'Panel under the terminal', ''],
    ['panel', 'Panel size', '', [['full', 'Full'], ['compact', 'Compact']]],
    ['theme', 'Colours', '', Object.keys(THEMES)],
    ['clock', 'Clock', '', [['12', '12 hours'], ['24', '24 hours'], ['off', 'Off']]],
    ['tips', 'Tips', ''],
    ['goodbye', 'Summary after a chat', ''],
    ['keep', 'Chats never stop by themselves', 'They go on when their terminal closes, and open again after the computer restarts'],
    ['opens', 'Chats you open from the phone', 'Where they open on this computer', [['app', 'In the LimitRelay app'], ['terminal', 'In a terminal']]],
  ]],
  ['updates', 'Updates and privacy', '', [
    ['updates', 'New versions', '', [['notify', 'Tell me'], ['auto', 'Update by itself'], ['off', 'Off']]],
    ['counts', 'Share feature counts', 'Anonymous: no names, accounts, chats or files'],
  ]],
];
const options = (all) => all.map((o) => (Array.isArray(o) ? o : [o, word(o)]));
const find = (key) => GROUPS.flatMap(([, , , items]) => items).find(([k]) => k === key);

/** All of them with what is chosen now. */
export function shown() {
  const mine = config(), style = look();
  const now = (key) => (key === 'login' ? startsAtLogin() : key.startsWith('look.') ? style[key.slice(5)] : mine[key]);
  return { version: VERSION, groups: GROUPS.map(([id, title, sub, items]) => ({ id, title, sub, items: items.map(([key, name, about, all]) => {
    const value = now(key);
    if (!all) return { key, title: name, sub: about, on: value === true || value === 'on' };
    const list = options(all), is = String(value);
    return { key, title: name, sub: about, value: is, options: list.some(([v]) => String(v) === is) ? list.map(([v, t]) => [String(v), t]) : [[is, /^\d+$/.test(is) ? `${is}%` : is], ...list.map(([v, t]) => [String(v), t])] };
  }) })) };
}

/** Changes one of them; only those above, and only to an answer they have. */
export function change(key, value) {
  const item = find(key);
  if (!item) throw new Error('There is no such setting.');
  if (!item[3]) { if (typeof value !== 'boolean') throw new Error('Say on or off.'); if (key === 'login') login(value); else set(key, value ? 'on' : 'off'); return shown(); }
  if (!options(item[3]).some(([v]) => String(v) === String(value))) throw new Error('This cannot be chosen here.');
  if (key.startsWith('look.')) setLook(key.slice(5), String(value)); else set(key, String(value));
  return shown();
}
/** One group as it came, or the look of the widget. Starting at login stays as it is: that belongs to the computer. */
export function fresh(id = 'widget') {
  const group = GROUPS.find(([g]) => g === id);
  if (!group) throw new Error('There are no such settings.');
  if (id === 'widget') reset();
  if (id === 'limits') unsetConfig('cap');
  for (const [key] of group[3]) if (key in DEFAULTS) unsetConfig(key);
  return shown();
}

/** What every account has used, and where the last seven days went. */
export function used() {
  const v = view(readNow(60)), u = v.usage ?? {};
  return { figures: v.look.figures, limits: v.items.map((i) => ({ provider: i.provider, name: i.name.replace('  ✓', ''), now: i.name.endsWith('✓'), windows: i.windows.map((w) => ({ tag: w.tag, left: w.left, level: w.level, resets: w.resets })) })),
    ready: Boolean(u.ready), total: u.total ?? '', projects: (u.projects ?? []).slice(0, 8), accounts: (u.accounts ?? []).slice(0, 8) };
}

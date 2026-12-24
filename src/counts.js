// Which features get used, only if you said yes (`limitrelay counts on`; off to begin with).
// There is no server of ours: the "feature-counts" release on GitHub holds one tiny file per feature, and a
// computer that said yes downloads the files of what it used, once a day. GitHub shows how often each file was
// downloaded, to everyone. No name, account, project, text, number or ID is sent: the names below are all there is.
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config, readJson, stateDir, writeJson } from './core.js';

export const FEATURES = {
  run: 'an AI opened through LimitRelay', relay: 'work moved to another AI', accounts: 'accounts added or switched', limits: 'limits shown in the terminal',
  widget: 'the widget', look: 'the widget\'s look changed', focus: 'focus timer', tasks: 'task list', remind: 'reset alerts', desktop: 'desktop apps and extra profiles',
  queue: 'task queue', best: 'best AI to use', auto: 'automatic switching set', reports: 'usage and reports', checkpoint: 'checkpoints', team: 'team view', mcp: 'limits for agents (MCP)', card: 'picture of your usage',
};
const SYSTEMS = { darwin: 'macos', win32: 'windows', linux: 'linux' };
/** Every file there can be. `nobody` is never asked for: what it still counts are robots. */
export const NAMES = [...Object.keys(FEATURES), ...Object.values(SYSTEMS).map((s) => `on-${s}`), 'nobody'];
export const urlOf = (name) => `https://github.com/wasiaxis/limitrelay/releases/download/feature-counts/${name}.txt`;

const file = () => path.join(stateDir(), 'counts.json');
const day = (t = Date.now()) => new Date(t).toLocaleDateString('en-CA');
export const allowed = () => config().counts === true && !process.env.CI && !process.env.DO_NOT_TRACK;

const COMMANDS = {
  '': 'limits', watch: 'limits', run: 'run', go: 'run', open: 'run', relay: 'relay', account: 'accounts', accounts: 'accounts', use: 'accounts', switch: 'accounts',
  focus: 'focus', task: 'tasks', remind: 'remind', app: 'desktop', profile: 'desktop', queue: 'queue', best: 'best', check: 'best', auto: 'auto',
  usage: 'reports', report: 'reports', models: 'reports', checkpoint: 'checkpoint', team: 'team', mcp: 'mcp', card: 'card', theme: 'look',
};
const WIDGET = {
  data: 'widget', move: 'relay', continue: 'run', remind: 'remind', focus: 'focus', task: 'tasks', app: 'desktop', apps: 'desktop', profile: 'desktop',
  manage: 'accounts', change: 'accounts', add: 'accounts', pin: 'accounts', open: 'accounts', remove: 'accounts',
  theme: 'look', accent: 'look', layout: 'look', order: 'look', card: 'look', customize: 'look', color: 'look',
};
/** The feature a command belongs to, or null. Only the command's own word is looked at, never what follows it. */
export function featureOf([command = '', target] = []) {
  const list = ['widget', 'menubar', 'tray'].includes(command) ? [WIDGET, target] : [COMMANDS, command];
  return Object.hasOwn(list[0], list[1] ?? '') ? list[0][list[1] ?? ''] : null;
}

/** Remember that a feature was used today. Writes nothing unless you said yes. */
export function used(feature) {
  if (!Object.hasOwn(FEATURES, feature ?? '') || !allowed()) return;
  try {
    const saved = readJson(file(), {});
    const today = saved.day === day() ? saved.used ?? [] : [];
    if (today.includes(feature)) return;
    // what an earlier day left unsent waits beside today's
    const waiting = saved.day && saved.day !== day() ? [...new Set([...(saved.waiting ?? []), ...(saved.used ?? [])])] : saved.waiting ?? [];
    writeJson(file(), { ...saved, day: day(), used: [...today, feature], waiting });
  } catch {} // counting must never be in the way
}

/** The files to fetch now: what finished days used, once each, and the kind of system. */
export function due() {
  const { day: last, used: list = [], waiting = [] } = readJson(file(), {});
  const names = [...new Set([...waiting, ...(last && last !== day() ? list : [])])].filter((n) => Object.hasOwn(FEATURES, n));
  return names.length ? [...names, ...(SYSTEMS[process.platform] ? [`on-${SYSTEMS[process.platform]}`] : [])] : [];
}

export async function send(ask = (url) => fetch(url, { signal: AbortSignal.timeout(10000) }).then((r) => r.arrayBuffer())) {
  if (!allowed()) return [];
  const names = due();
  if (!names.length) return [];
  const saved = readJson(file(), {});
  // forgotten first: a day is counted once or not at all, never twice
  writeJson(file(), { ...(saved.day === day() ? { day: saved.day, used: saved.used } : {}), waiting: [] });
  for (const name of names) await Promise.resolve(ask(urlOf(name))).catch(() => {});
  return names;
}

export function sendBehind() {
  if (!allowed() || !due().length) return;
  const child = spawn(process.execPath, [fileURLToPath(new URL('../bin/limitrelay.js', import.meta.url)), 'counts', 'send'], { stdio: 'ignore', detached: true, windowsHide: true });
  child.on('error', () => {});
  child.unref();
}

/** Turned off: what was noted is forgotten too. */
export const forget = () => writeJson(file(), {});

export function explain(name = 'limitrelay') {
  const { day: last, used: list = [], waiting = [] } = readJson(file(), {});
  const noted = [...new Set([...waiting, ...(last ? list : [])])];
  return [
    `Anonymous feature counts: ${config().counts === true ? 'on' : 'off'}`,
    '',
    config().counts === true
      ? `Waiting to be counted: ${noted.map((n) => FEATURES[n]).filter(Boolean).join(', ') || 'nothing yet'}.`
      : 'Nothing is noted or sent. Turned on, it shows us which features are worth working on.',
    'What is counted, at most once a day each: a feature you used, and macOS, Windows or Linux.',
    'Never: names, accounts, projects, chats, files, limits, or an ID for you or this computer.',
    `There is no server of ours. The totals are public: ${urlOf('x').replace('/download/', '/tag/').replace('/x.txt', '')}`,
    '',
    `${config().counts === true ? 'Stop' : 'Help out'}: ${name} counts ${config().counts === true ? 'off' : 'on'}`,
  ].join('\n');
}

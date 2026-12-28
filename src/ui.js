// The welcome, the goodbye and the other things a person reads.
import { readFileSync } from 'node:fs';
import { current, now, SUPPORT } from './core.js';
import { past, until } from './render.js';

export const VERSION = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;
export const COPYRIGHT = `© 2026 WasiAxis (Waseem Saleem Samejo) · Apache 2.0 licence`;

const colour = () => process.env.NO_COLOR === undefined && process.env.TERM !== 'dumb' && (process.stdout.isTTY || process.env.FORCE_COLOR);
export const paint = (code, text) => (colour() ? `\x1b[${code}m${text}\x1b[0m` : text);
/** The designed screens are for people; scripts and pipes keep plain lines. */
const pretty = () => Boolean(process.stdout.isTTY || process.env.FORCE_COLOR);
export const width = () => Math.min(process.stdout.columns || 80, 78);
const bare = (text) => text.replace(/\x1b\[[0-9;]*m/g, '');

const LOGO = [
  '█    █ █▄ ▄█ █ ▀█▀   █▀▄ █▀▀ █    ▄▀▄ █ █',
  '█    █ █ ▀ █ █  █    █▀▄ █▀▀ █    █▀█  █ ',
  '▀▀▀  ▀ ▀   ▀ ▀  ▀    ▀ ▀ ▀▀▀ ▀▀▀  ▀ ▀  ▀ ',
];
const SHADES = [51, 45, 39, 33, 63, 99, 135];
/** Colours a line from left to right. */
const fade = (line, span = line.length) => (colour()
  ? [...line].map((c, i) => (c === ' ' ? c : `\x1b[38;5;${SHADES[Math.floor((i / span) * SHADES.length)]}m${c}`)).join('') + '\x1b[0m'
  : line);
export const logo = () => (width() < 48
  ? `  ${paint('1;36', 'LimitRelay')}`
  : [...LOGO.map((l) => `  ${fade(l, 44)}`), `  ${fade('━'.repeat(44))}`].join('\n'));

export const welcome = () => `
${logo()}

  ${paint(1, `Welcome to LimitRelay ${VERSION}`)} ${paint(2, 'by WasiAxis')}
  ${paint(2, 'Your AI limits in sight, and your work never stops at one.')}
`;

/** The one-line header of every other screen. */
export const header = (title) => (pretty() ? `\n  ${paint('1;36', '◆ LimitRelay')} ${paint(2, '·')} ${paint(1, title)}\n` : title);

/** A titled box; lines too wide for the terminal are left unboxed rather than cut. */
export function panel(title, lines) {
  const inner = Math.max(...lines.map((l) => bare(l).length), title.length + 2) + 2;
  if (!pretty() || inner + 4 > width()) return [`  ${paint(1, title)}`, ...lines.map((l) => `    ${l}`)].join('\n');
  const edge = (t) => paint('38;5;39', t);
  return [
    `  ${edge('╭─')} ${paint(1, title)} ${edge(`${'─'.repeat(inner - title.length - 3)}╮`)}`,
    ...lines.map((l) => `  ${edge('│')} ${l}${' '.repeat(inner - bare(l).length - 1)}${edge('│')}`),
    `  ${edge(`╰${'─'.repeat(inner)}╯`)}`,
  ].join('\n');
}

export const nextSteps = (blocked) => panel('Next', [
  `${paint('1;36', '1')}  ${blocked ? `run ${paint(1, blocked)}` : 'open a new terminal tab'}`,
  `${paint('1;36', '2')}  start ${paint(1, 'claude')}, ${paint(1, 'codex')} or any AI CLI`,
  `${paint('1;36', '3')}  press ${paint(1, 'Ctrl+]')} to switch or move your work`,
  `${paint(2, '?')}  ${paint(2, 'something off: limitrelay doctor')}`,
]);

const MARKS = { done: ['32', '✓'], note: ['33', '!'], skip: ['2', '·'] };
/** Turns "Thing: what happened" lines into an aligned checklist. */
export function checklist(text) {
  if (!pretty()) return text;
  const rows = String(text).split('\n').filter(Boolean).map((line) => {
    const [, label = '', rest = line] = /^([A-Z][\w ]{2,28}?): (.*)$/.exec(line) ?? [];
    const kind = /not installed|nothing to|no supported|skipped/i.test(rest) ? 'skip' : /could not|ONE STEP|did not|blocking|needs/i.test(line) ? 'note' : 'done';
    return { label, rest, kind };
  });
  const pad = Math.max(0, ...rows.map((r) => r.label.length));
  const indent = ' '.repeat(pad + 6);
  const wrap = (t) => t.split(' ').reduce((out, word) => {
    if (out.length && out[out.length - 1].length + word.length + 1 <= width() - indent.length) out[out.length - 1] += ` ${word}`;
    else out.push(word);
    return out;
  }, []);
  return rows.map(({ label, rest, kind }) => {
    if (!label) return `${indent}${paint(2, rest)}`;
    const [code, mark] = MARKS[kind];
    const [first, ...more] = wrap(rest);
    return [`  ${paint(code, mark)} ${paint(1, label.padEnd(pad))}  ${first}`, ...more.map((l) => `${indent}${l}`)].join('\n');
  }).join('\n');
}

/** Help with its headings and commands picked out. */
export const help = (text) => (pretty()
  ? `\n${logo()}\n\n${text.split('\n').slice(1).map((l) => (/^\S/.test(l) ? `  ${paint('1;36', l)}` : l.replace(/^(\s+)((?:lmr|limitrelay)(?: \S+)*?)(\s{2,}|$)/, (_, a, cmd, gap) => `${a}${paint(1, cmd)}${gap}`))).join('\n')}\n`
  : text);

export const goodbye = () => `
${logo()}

  ${paint(1, 'LimitRelay is switched off. Thanks for building with us.')}
  ${paint(2, 'Your chats, accounts and settings are still where they were.')}
  ${paint(2, `Tell us what was missing: ${SUPPORT.feedback}`)}
`;

/** One line after a session: where the limits stand. */
export function farewell(rows, since) {
  const left = rows.filter((r) => r.active !== false).map((r) => {
    const w = current(r.windows?.five_hour);
    return w ? `${r.provider} ${Math.round(100 - w.pct)}% left` : null;
  }).filter(Boolean).slice(0, 3);
  const spell = since ? ` · this session ${past(since)} to ${past(now())} (${until(now(), since)})` : '';
  return `\n${paint('1;36', 'LimitRelay')} ${paint(2, `see you soon${spell}`)}${left.length ? paint(2, ` · 5-hour room: ${[...new Set(left)].join(', ')}`) : ''}`;
}

export const about = () => `LimitRelay ${VERSION}
${COPYRIGHT}
Made by WasiAxis · ${SUPPORT.site}
Not affiliated with or endorsed by Anthropic, OpenAI, Google or DeepSeek.`;

export const support = () => `${paint(1, 'Support LimitRelay')}
  star it          ${SUPPORT.repo}
  feedback         ${SUPPORT.feedback}
  suggest          ${SUPPORT.ideas}
  report a bug     ${SUPPORT.issues}
  work with us     ${SUPPORT.email} · ${SUPPORT.site}\n  whatsapp         ${SUPPORT.whatsapp}${SUPPORT.sponsor ? `\n  sponsor          ${SUPPORT.sponsor}` : ''}`;

export const TIPS = [
  'limitrelay auto on moves your work by itself at the cap',
  'limitrelay account add claude work adds a second login',
  'limitrelay card makes a picture of your usage to share',
  'limitrelay theme colorblind changes the colours',
  'Ctrl+] then ! suggests a feature',
  'limitrelay doctor checks your setup',
];
export const tip = (t = Date.now()) => TIPS[Math.floor(t / 600000) % TIPS.length]; // a new one every ten minutes

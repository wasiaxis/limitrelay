// A short animated story of what LimitRelay does, with made-up figures: to try it before anything else, and for videos.
import { logo } from './ui.js';

const WIDTH = 66;
const colour = () => process.env.NO_COLOR === undefined && (process.stdout.isTTY || process.env.FORCE_COLOR);
const paint = (code, text) => (colour() ? `\x1b[${code}m${text}\x1b[0m` : text);
const bare = (t) => t.replace(/\x1b\[[0-9;]*m/g, '');
const tone = (pct) => (pct >= 90 ? '38;5;203' : pct >= 70 ? '38;5;220' : '38;5;84');

/** A bar that fills in eighths of a cell, so that it glides. */
export function glide(pct, width = 28) {
  const eighths = Math.round((Math.max(0, Math.min(100, pct)) / 100) * width * 8);
  const full = '█'.repeat(Math.floor(eighths / 8)) + ('▏▎▍▌▋▊▉'[(eighths % 8) - 1] ?? '');
  return `${paint(tone(pct), full)}${paint('38;5;238', '░'.repeat(width - full.length))}`;
}

const box = (title, lines, edge = '38;5;39') => [
  paint(edge, `╭─ ${title} ${'─'.repeat(WIDTH - title.length - 3)}╮`),
  ...lines.map((l) => `${paint(edge, '│')} ${l}${' '.repeat(Math.max(WIDTH - 1 - bare(l).length, 0))}${paint(edge, '│')}`),
  paint(edge, `╰${'─'.repeat(WIDTH)}╯`),
].map((l) => `  ${l}`).join('\n');

const NAMES = ['Claude', 'Codex', 'Antigravity'];
const meters = (pcts, active) => pcts.map((p, i) => `${i === active ? paint('1;36', '▶') : ' '} ${paint(i === active ? '1;97' : '37', NAMES[i].padEnd(13))}${glide(p)} ${paint(`1;${tone(p)}`, `${String(Math.round(p)).padStart(3)}% used`)}`);

/** The relay: a baton running from one AI to the next. */
const track = (at) => {
  const length = 36;
  const pos = Math.round(at * (length - 1));
  return `   ${paint('1;97', 'Claude')}  ${paint('38;5;39', '━'.repeat(pos))}${paint('1;38;5;220', '◆')}${paint('38;5;238', '╌'.repeat(length - 1 - pos))}  ${paint('1;97', 'Codex')}`;
};

const scene = (title, step, lines, extra = '') => `\n${logo()}\n\n  ${paint('38;5;245', '●'.repeat(step) + '○'.repeat(4 - step))}  ${paint('1;97', title)}\n\n${lines}\n${extra}`;

const ease = (x) => 1 - (1 - x) ** 3;
const steps = (n, draw) => Array.from({ length: n }, (_, i) => draw(ease((i + 1) / n), i));

/** Every picture of the story: [text, milliseconds to hold it]. */
export function story() {
  const start = [42, 12, 30];
  return [
    ...steps(18, (k) => [scene('All your AI limits, in one place', 1, box('LimitRelay', meters(start.map((v) => v * k), 0))), 45]),
    [scene('All your AI limits, in one place', 1, box('LimitRelay', meters(start, 0))), 1400],
    ...steps(24, (k) => [scene('Claude is working hard…', 2, box('LimitRelay', meters([42 + 55 * k, 12, 30], 0), k > 0.8 ? '38;5;203' : '38;5;39')), 70]),
    ...[0, 1, 2].flatMap((i) => [
      [scene('Claude is at its cap!', 2, box('LimitRelay', meters([97, 12, 30], 0), '38;5;203'), `\n   ${paint('1;38;5;203', '▲ Claude 5-hour limit: 3% left')}`), 330],
      [scene('Claude is at its cap!', 2, box('LimitRelay', meters([97, 12, 30], 0), '38;5;88'), ''), i === 2 ? 100 : 220],
    ]),
    [scene('One key…', 3, box('LimitRelay', meters([97, 12, 30], 0)), `\n   ${paint('7;1', ' Ctrl+] ')}  then  ${paint('7;1', ' r ')}   ${paint('2', 'move to Codex')}`), 1500],
    ...steps(22, (k) => [scene('…and your work runs on', 3, box('LimitRelay', meters([97, 12, 30], 0)), `\n${track(k)}`), 60]),
    ...['conversation carried over', 'files saved, so you can undo', 'passwords and keys stripped out'].map((_, i, all) => [
      scene('Now in Codex', 4, box('LimitRelay', meters([97, 14, 30], 1)), `\n${all.slice(0, i + 1).map((w) => `   ${paint('1;38;5;84', '✓')} ${w}`).join('\n')}`), 700]),
    [scene('Never stop at a limit', 4, box('Try it', [
      `${paint('1;36', 'limitrelay')}              your limits now`,
      `${paint('1;36', 'limitrelay go "task"')}    start the AI with most room`,
      `${paint('1;36', 'limitrelay queue')}        work while you sleep`,
      `${paint('1;36', 'limitrelay widget')}       menu bar or tray`,
    ]), `\n   ${paint('2', 'Demo with made-up figures. npm install -g limitrelay')}`), 0],
  ];
}

export async function play({ out = process.stdout } = {}) {
  const all = story();
  if (!out.isTTY) return out.write(`${all.at(-1)[0]}\n`);
  const show = () => out.write('\x1b[?25h');
  const stop = () => { show(); process.exit(0); };
  process.once('SIGINT', stop);
  out.write('\x1b[?25l\x1b[2J');
  for (const [picture, hold] of all) {
    // redraw from the top and clear what is left, so that it does not flicker
    out.write(`\x1b[H${picture.split('\n').map((l) => `${l}\x1b[K`).join('\n')}\x1b[J`);
    await new Promise((r) => setTimeout(r, hold));
  }
  out.write('\n');
  show();
  process.removeListener('SIGINT', stop);
}

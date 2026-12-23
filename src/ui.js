// The welcome, the goodbye and the other things a person reads.
import { readFileSync } from 'node:fs';
import { current, SUPPORT } from './core.js';

export const VERSION = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;
export const COPYRIGHT = `© 2026 WasiAxis (Waseem Saleem Samejo) · Apache 2.0 licence`;

const colour = () => process.env.NO_COLOR === undefined && (process.stdout.isTTY || process.env.FORCE_COLOR);
const paint = (code, text) => (colour() ? `\x1b[${code}m${text}\x1b[0m` : text);

const LOGO = [
  '█    █ █▄ ▄█ █ ▀█▀   █▀▄ █▀▀ █    ▄▀▄ █ █',
  '█    █ █ ▀ █ █  █    █▀▄ █▀▀ █    █▀█  █ ',
  '▀▀▀  ▀ ▀   ▀ ▀  ▀    ▀ ▀ ▀▀▀ ▀▀▀  ▀ ▀  ▀ ',
];
const SHADES = ['38;5;45', '38;5;39', '38;5;99'];
const logo = () => LOGO.map((l, i) => paint(SHADES[i], `  ${l}`)).join('\n');

export const welcome = () => `
${logo()}

  ${paint(1, `Welcome to LimitRelay ${VERSION}`)} ${paint(2, 'by WasiAxis')}
  ${paint(2, 'Your AI limits in sight, and your work never stops at one.')}

  ${paint(36, '1')}  open a new terminal tab and start claude, codex, agy, opencode, copilot, cursor-agent or qwen
  ${paint(36, '2')}  press ${paint(1, 'Ctrl+]')} to switch account or move your work
  ${paint(36, '3')}  run ${paint(1, 'limitrelay doctor')} if something looks off
`;

export const goodbye = () => `
${logo()}

  ${paint(1, 'LimitRelay is switched off. Thanks for building with us.')}
  ${paint(2, 'Your chats, accounts and settings are still where they were.')}
  ${paint(2, `Tell us what was missing: ${SUPPORT.ideas}`)}
`;

/** One line after a session: where the limits stand. */
export function farewell(rows) {
  const left = rows.filter((r) => r.active !== false).map((r) => {
    const w = current(r.windows?.five_hour);
    return w ? `${r.provider} ${Math.round(100 - w.pct)}% left` : null;
  }).filter(Boolean).slice(0, 3);
  return `\n${paint('1;36', 'LimitRelay')} ${paint(2, 'see you soon')}${left.length ? paint(2, ` · 5-hour room: ${[...new Set(left)].join(', ')}`) : ''}`;
}

export const about = () => `LimitRelay ${VERSION}
${COPYRIGHT}
Made by WasiAxis · ${SUPPORT.site}
Not affiliated with or endorsed by Anthropic, OpenAI, Google or DeepSeek.`;

export const support = () => `${paint(1, 'Support LimitRelay')}
  star it          ${SUPPORT.repo}
  suggest          ${SUPPORT.ideas}
  report a bug     ${SUPPORT.issues}
  work with us     ${SUPPORT.email} · ${SUPPORT.site}${SUPPORT.sponsor ? `\n  sponsor          ${SUPPORT.sponsor}` : ''}`;

export const TIPS = [
  'limitrelay auto on moves your work by itself at the cap',
  'limitrelay account add claude work adds a second login',
  'limitrelay card makes a picture of your usage to share',
  'limitrelay theme colorblind changes the colours',
  'Ctrl+] then ! suggests a feature',
  'limitrelay doctor checks your setup',
];
export const tip = (t = Date.now()) => TIPS[Math.floor(t / 600000) % TIPS.length]; // a new one every ten minutes

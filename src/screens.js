// What each open chat shows, and what it is doing: read from what its terminal panel keeps.
import { closeSync, fstatSync, openSync, readSync } from 'node:fs';
import { StringDecoder } from 'node:string_decoder';
import { now } from './core.js';
import { Screen } from './screen.js';

const screens = new Map();
/** The screen of a window, brought up to date from what its panel keeps. Null when it keeps nothing. */
export function look(request) {
  const file = `${request}.out`;
  let fd;
  try { fd = openSync(file, 'r'); } catch { screens.delete(request); return null; }
  try {
    const { size, ino, mtimeMs } = fstatSync(fd);
    let s = screens.get(request);
    // a new file: started again after a change of size, or because the old one had grown long
    if (!s || s.ino !== ino || size < s.at) { s = { ino, at: 0, screen: null, head: '', words: new StringDecoder('utf8'), version: (s?.version ?? 0) + 1 }; screens.set(request, s); }
    const buf = Buffer.alloc(65536);
    for (let n; (n = readSync(fd, buf, 0, buf.length, s.at)) > 0;) {
      s.at += n;
      let text = s.words.write(buf.subarray(0, n));
      if (!s.screen) {
        s.head += text;
        const end = s.head.indexOf('\n');
        if (end < 0) continue;
        const [cols, rows] = s.head.slice(0, end).split(' ').map(Number);
        s.screen = new Screen(cols || 80, rows || 24);
        s.says = / say$/.test(s.head.slice(0, end));
        text = s.head.slice(end + 1);
      }
      s.screen.write(text);
      s.version++;
    }
    return s.screen ? { screen: s.screen, version: s.version, says: s.says, quiet: Math.max(0, now() - mtimeMs / 1000) } : null;
  } finally { closeSync(fd); }
}

const lately = new Map(); // when a window was last seen: one that is changing account or AI is gone for a moment

const BUSY = /\b(esc|ctrl\+c) (to )?(interrupt|cancel|stop)\b/i;
const SPINS = /^\s*[^\w\s│❯›>]\s.*…\s*\(\d+[smh]/m; // ✳ Thinking… (21s · ↓ 2.1k tokens)
export const TELLS = new Set(['claude', 'codex']); // these always say when they work
const moved = new Map(); // window → { text, at }: when its words last changed
const ASKS = /(❯|›|>|●)\s*1[.)]\s|\(y\/n\)|\[y\/n\]|do you want to|allow (this|command|once)|press enter to (confirm|continue)/i;
/** What a chat is doing, told from its screen: asks (a question for you), works or waits. */
export function doing(seen, request, tool) {
  if (!seen) return now() - (lately.get(request) ?? 0) < 60 ? 'opens' : 'unseen';
  if (request) lately.set(request, now());
  // without our own panel, whose clock never stands still
  const lines = tidy(seen.screen.text().split('\n').map((t) => [[t]])).map(([[t]]) => t).filter((t) => t.trim());
  const tail = lines.slice(-30).join('\n'), foot = lines.slice(-14).join('\n'); // a reply higher up may speak of these keys too
  if (BUSY.test(foot) || SPINS.test(foot)) return 'works';
  if (ASKS.test(tail)) return 'asks';
  if (TELLS.has(tool)) return 'waits';
  const text = lines.join('\n').replace(/\d+/g, ''), had = moved.get(request); // clocks and counters are no work
  if (had?.text !== text) moved.set(request, { text, at: had ? now() : 0 });
  return now() - moved.get(request).at < 4 ? 'works' : 'waits';
}

/** The lines of a screen as words, without our own panel. */
export const words = (seen) => tidy(seen.screen.text().split('\n').map((t) => [[t]])).map(([[t]]) => t);

/** LimitRelay's own panel inside Claude: the phone shows the limits itself, and there the panel would hide the chat. */
export function tidy(lines) {
  const text = lines.map((l) => l.map(([t]) => t).join(''));
  const out = new Set();
  text.forEach((t, i) => {
    if (!/^\s*│.*LimitRelay by |^\s*│\s*\d+: [▸▾] /.test(t) || out.has(i)) return;
    let a = i, b = i;
    while (a > 0 && /^\s*[│╭]/.test(text[a - 1])) a--;
    while (b + 1 < text.length && /^\s*[│╰]/.test(text[b + 1])) b++;
    if (/^\s*↓ \d+ more\s*$/.test(text[b + 1] ?? '')) b++;
    for (let n = a; n <= b; n++) out.add(n);
  });
  // and no long empty stretches
  return lines.filter((_, i) => !out.has(i)).filter((l, i, all) => l.some(([t]) => t.trim()) || all[i - 1]?.some(([t]) => t.trim()));
}

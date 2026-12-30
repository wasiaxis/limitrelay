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
    let s = screens.get(request); const top = Buffer.alloc(48); readSync(fd, top, 0, 48, 0); const mark = top.toString('latin1').split('\n')[0]; // Linux gives a new file the number of the one that was just taken away
    // a new file: started again after a change of size, or because the old one had grown long
    if (!s || s.ino !== ino || size < s.at || (s.at > 48 && s.mark !== mark)) s = null;
    if (!s) { const old = screens.get(request); s = { ino, mark, at: 0, screen: null, head: '', words: new StringDecoder('utf8'), version: (old?.version ?? 0) + 1 }; screens.set(request, s); }
    const buf = Buffer.alloc(65536);
    for (let n; (n = readSync(fd, buf, 0, buf.length, s.at)) > 0;) {
      s.at += n; s.mark = mark;
      let text = s.words.write(buf.subarray(0, n));
      if (!s.screen) {
        s.head += text;
        const end = s.head.indexOf('\n');
        if (end < 0) continue;
        const [cols, rows] = s.head.slice(0, end).split(' ').map(Number);
        s.screen = new Screen(cols || 80, rows || 24);
        s.says = / say\b/.test(s.head.slice(0, end)); s.fits = / fit\b/.test(s.head.slice(0, end));
        text = s.head.slice(end + 1);
      }
      s.screen.write(text);
      s.version++;
    }
    return s.screen ? { screen: s.screen, version: s.version, says: s.says, fits: s.fits, quiet: Math.max(0, now() - mtimeMs / 1000) } : null;
  } finally { closeSync(fd); }
}

const lately = new Map(); // when a window was last seen: one that is changing account or AI is gone for a moment

const BUSY = /\b(esc|ctrl\+c) (to )?(interrupt|cancel|stop)\b/i;
const SPINS = /^\s*[^\w\s│❯›>]\s.*…\s*\(\d+[smh]/m; // ✳ Thinking… (21s · ↓ 2.1k tokens)
export const TELLS = new Set(['claude', 'codex']); // these always say when they work
const moved = new Map(); // window → { text, at, size, sized }: when its words last changed, and its size
const ASKS = /(❯|›|>|●)\s*1[.)]\s|\(y\/n\)|\[y\/n\]|do you want to|allow (this|command|once)|press enter to (confirm|continue)/i;
const FOOT = /(^|[·,]|\s{2})\s*(press )?(enter|return|↵)( to)? (confirm|select|choose|continue)\b/i;
// other programs say in their own way that they cannot go on without you, also where the question is no list
const STUCK = /⚑\s*\d+ needs? you|△\s*Permission required|enter submit\s+esc (close|dismiss)|^\s*Press any key to (log|sign) in/im;
const KEYS_ = /[↑↓⇆]\S*\s+(to )?(navigate|select)|\b(enter|return|↵)( to)? (select|confirm|submit)|\besc to cancel/i, BOX = /^\s*[│┃]?\s*[❯›>](\s|$)(?!\s*\d[.)])/;
/** Without what stands under a question: the program's own status line, and ours. */
function footless(lines) {
  const all = [...lines]; while (all.length && !all.at(-1).trim()) all.pop();
  for (let n = 1; n <= 3 && n < all.length; n++) if (KEYS_.test(all.at(-n - 1))) { const under = all.slice(-n); if (under.some((l) => BOX.test(l) || /[─━]{8,}/.test(l) || /^\s*\S?\s*\d[.)]\s/.test(l))) break; return all.slice(0, -n); } else if (KEYS_.test(all.at(-n))) break;
  return all;
}
const HINT = /\b(esc|enter|tab|space|ctrl|navigate|select|confirm|amend)\b|↑|↓/i, LINE = /[▔─━═]{8,}/, DOTS = /^\s*╌{8,}\s*$/;
/** A question with numbers, as Claude, Codex and others ask before they run or change something. Only at the very end of the screen: a list in an answer is none. */
function numbered(lines) {
  lines = footless(lines); const all = lines.map((l) => l.replace(/^\s*[│┃║]|[│┃║]\s*$/g, ' ').trimEnd()), wide = Math.max(...all.map((l) => l.length), 0), item = (l) => /^(\s*)([❯›>●] )?(\s*)(\d)[.)]\s+(\S.*)$/.exec(l ?? '');
  let last = all.length - 1, under = 0;
  while (last >= 0 && !item(all[last])) { const t = all[last].trim(); if (t && !/^[╰╯─]+$/.test(t) && !/^─{8,}.*─$/.test(t) && !/^\s{4,}\S/.test(all[last])) { if (!HINT.test(t) || ++under > 3) return null; } last--; }
  if (last < 0) return null;
  const n = Number(item(all[last])[4]), rows = []; let i = last, want = n, tail = [];
  if (n < 2) return null;
  for (let k = last + 1; k < all.length && /^\s{4,}\S/.test(all[k]) && !HINT.test(all[k]); k++) tail.push(all[k].trim());
  for (let gap = 0, more = tail; i >= 0 && want; i--) {
    const m = item(all[i]);
    if (m && Number(m[4]) === want) { rows.unshift({ text: m[5].trim().replace(/\s+\((\w|esc)\)$/, ''), sub: more.join(' '), on: Boolean(m[2]) }); more = []; want--; gap = 0; } else if (all[i].trim()) { if (++gap > 24 || (!/^\s{3,}\S/.test(all[i]) && !(all[i - 1]?.length > wide * 0.6))) return null; /* some break a long answer at the very edge */ more.unshift(all[i].trim()); }
  }
  const at = rows.findIndex((r) => r.on); if (want || at < 0 || rows.filter((r) => r.on).length > 1) return null;
  const above = [], code = []; let inCode = false, dots = false, inBox = false;
  for (; i >= 0 && above.length + code.length < 40; i--) {
    const l = all[i], t = l.trim(); if (/^\s*[│┃]\s*[╰╭]─{8,}[╯╮]/.test(lines[i])) { inBox = /╰/.test(t); dots = true; continue; } if (inBox) { const c = t.replace(/^│\s?|\s*│$/g, ''); if (c) code.unshift(c); continue; }
    if (/^\d+\s+[+-](\s|\S)/.test(t)) { code.unshift(t.replace(/^\d+\s+([+-])\s*/, '$1 ')); dots = true; continue; }
    if (LINE.test(l) || /^[•●⎿▸❯›╭]/.test(t)) break;
    if (DOTS.test(l)) { inCode = !inCode; dots = true; continue; }
    if (!t) continue; if (inCode) code.unshift(l.replace(/^ /, '')); else above.unshift(t);
  }
  if (!dots) for (let k = above.length; k--;) if (/^\$ /.test(above[k])) { code.unshift(...above.splice(k).filter((t, x) => !x || !/\?$/.test(t)).map((t) => t.replace(/^\$ /, ''))); break; }
  const asks_ = above.findIndex((t) => /^Requesting permission for:$/i.test(t)); if (asks_ >= 0 && !code.length) { const end = above.findLastIndex((t) => /\?$/.test(t)); if (end > asks_) code.push(...above.splice(asks_ + 1, end - asks_ - 1)); above.splice(asks_, 1); }
  let q = above.findLastIndex((t) => /^(do you want|would you like|allow|may|can) /i.test(t)); if (q < 0) q = above.findLastIndex((t) => /[?؟]$/.test(t)); if (q < 0) q = 0;
  const title = (above[q] ?? '').replace(/^Question \d+\/\d+:\s*/, '');
  return { title, more: above.filter((_, k) => k !== q), answers: rows.map((r) => r.text), at, subs: rows.map((r) => (r.sub.length > 160 ? `${r.sub.slice(0, 159)}…` : r.sub)), code: code.join('\n'), approval: /^(yes|allow|approve)\b/i.test(rows[0].text) };
}
/** A question that is open: { title, more, answers, at }, `at` the marked one, or -1 while it is drawn. Null when there is none. */
export function menu(lines) { return plainly(lines) ?? numbered(lines) ?? coloured(lines.drawn?.()); }
/** OpenCode marks an answer by its colour alone, and puts short answers side by side (`side`): the arrows go left and right there. */
function coloured(drawn) {
  if (!drawn) return null; const bar = (l) => /^\s*┃/.test(l.map(([t]) => t).join('')); let to = drawn.length - 1; while (to >= 0 && !bar(drawn[to])) { if (/\S/.test(drawn[to].map(([t]) => t).join('')) && drawn.length - to > 4) return null; to--; }
  let from = to; while (from > 0 && bar(drawn[from - 1])) from--; if (to < 0) return null;
  const rows = drawn.slice(from, to + 1).map((l) => { const s = l.map((x) => [...x]), k = s.findIndex(([t]) => t.includes('┃')); s[k][0] = s[k][0].replace(/^\s*┃/, ''); return { s: s.slice(k), t: s.slice(k).map(([t]) => t).join('').trim() }; }).filter((r) => r.t), foot = rows.at(-1); if (!foot) return null;
  const about = (list) => { const said = list.map((r) => r.t).filter((t) => !/^(Questions?|△ .*)$/.test(t)), code = said.filter((t) => /^\$ /.test(t)).map((t) => t.slice(2)); return { said: said.filter((t) => !/^\$ /.test(t)), code: code.join('\n') }; };
  if (/⇆\s*select/.test(foot.t) && /enter confirm/.test(foot.t)) {
    const answers = [], backs = []; all: for (const [t, , , bg] of foot.s) for (const x of t.split(/\s{2,}/).map((p) => p.trim()).filter(Boolean)) { if (/^(ctrl\+|⇆)/.test(x)) break all; answers.push(x); backs.push(bg); }
    const ground = foot.s.at(-1)[3], at = backs.findIndex((b) => b !== ground && backs.filter((x) => x === b).length === 1); if (answers.length < 2 || at < 0) return null;
    const head = rows.find((r) => /^△/.test(r.t))?.t.replace(/^△\s*/, ''), { said, code } = about(rows.slice(0, -1)); return { title: head ?? said[0] ?? '', more: head ? said : said.slice(1), answers, at, subs: answers.map(() => ''), code, approval: /^(allow|confirm|yes)/i.test(answers[0]), side: true };
  }
  if (!/↑↓\s*select/.test(foot.t) || !/enter (submit|confirm|toggle)/.test(foot.t)) return null;
  const list = [], first = rows.findIndex((r) => /^1\. /.test(r.t)); if (first < 0) return null;
  for (const r of rows.slice(first, -1)) { if (/^\d+\. /.test(r.t)) { const w = r.s.filter(([t]) => t.trim()); list.push({ text: r.t.replace(/^\d+\. /, ''), ink: w.at(-1)[1], sub: '' }); } else list.at(-1).sub = `${list.at(-1).sub} ${r.t}`.trim(); }
  const at = list.findIndex((a) => list.filter((b) => b.ink === a.ink).length === 1); if (list.length < 2 || at < 0) return null; const { said } = about(rows.slice(0, first));
  return { title: said.at(-1) ?? '', more: said.slice(0, -1), answers: list.map((a) => a.text), at, subs: list.map((a) => a.sub), code: '', approval: false };
}
function plainly(lines) {
  const all = footless(lines).map((l) => l.trimEnd()), foot = all.findLastIndex((l) => l.trim()), end = [foot, foot - 1, foot - 2].find((i) => FOOT.test(all[i] ?? '')) ?? -1;
  if (end < 0) return null;
  let to = end - 1; while (to >= 0 && !all[to].trim()) to--;
  let from = to; while (from > 0 && all[from - 1].trim()) from--;
  const rows = all.slice(from, to + 1).map((l) => /^(\s*)([❯›>] )?(\s*)(\S.*)$/.exec(l)), at = rows.findIndex((r) => r?.[2]), wide = (r) => r[1].length + (r[2]?.length ?? 0) + r[3].length;
  if (rows.length < 2 || rows.length > 9 || at < 0 || rows.some((r, i) => !r || (r[2] && i !== at) || wide(r) !== wide(rows[0]) || /^\d[.)]\s/.test(r[4]))) return null;
  const above = []; for (let i = from - 1; i >= 0 && above.length < 12 && !/[▔─━═]{8,}/.test(all[i]); i--) if (all[i].trim()) above.unshift(all[i].trim());
  const q = Math.max(0, above.findLastIndex((t) => /[?؟]$/.test(t)));
  return { title: above[q] ?? '', more: above.filter((_, i) => i !== q), answers: rows.map((r) => r[4].trim()), at };
}
/** Is the box to write in open? A question of Claude or Codex takes its place, so words like “allow this” above it are only an answer that speaks of them. */
function writes(lines, tool) {
  const foot = lines.slice(-14), at = foot.findLastIndex((l) => /^\s*[│┃]?\s*[❯›](\s|$)/.test(l)); if (at < 0) return false;
  const said = foot[at].replace(/^\s*[│┃]?\s*[❯›]\s*|\s*[│┃]\s*$/g, ''); if (/^\d[.)]\s/.test(said)) return false;
  return !said || tool === 'codex' || LINE.test(foot[at - 1] ?? '');
}
/** What a chat is doing, told from its screen: asks (a question for you), works or waits. */
export function doing(seen, request, tool) {
  if (!seen) return now() - (lately.get(request) ?? 0) < 60 ? 'opens' : 'unseen';
  if (request) lately.set(request, now());
  // without our own panel, whose clock never stands still
  const lines = tidy(seen.screen.text().split('\n').map((t) => [[t]])).map(([[t]]) => t).filter((t) => t.trim());
  const tail = lines.slice(-30).join('\n'), foot = lines.slice(-14).join('\n'); // a reply higher up may speak of these keys too
  if (menu(words(seen))) return 'asks'; // first: its last line may say “esc to cancel”, as at work
  if (TELLS.has(tool) && /^\s*(do you want|would you like) to\b/im.test(tail) && /^\s*[❯›] \d[.)]\s/m.test(tail) && !writes(lines, tool)) return 'asks'; // a question we cannot read as a list is still one
  if (!TELLS.has(tool) && STUCK.test(foot)) return 'asks';
  if (BUSY.test(foot) || SPINS.test(foot)) return 'works';
  if (TELLS.has(tool) && writes(lines, tool)) return 'waits';
  if (ASKS.test(tail)) return 'asks';
  if (TELLS.has(tool)) return 'waits';
  const text = lines.join('\n').replace(/\d+/g, ''), had = moved.get(request); // clocks and counters are no work
  // a window of another size is drawn anew: that is no work either
  const size = `${seen.screen.cols} ${seen.screen.rows}`, sized = !had ? 0 : had.size !== size ? now() : had.sized;
  if (had?.text !== text || had.size !== size) moved.set(request, { text, size, sized, at: !had ? 0 : now() - sized < 3 ? had.at : now() });
  return now() - moved.get(request).at < 4 ? 'works' : 'waits';
}

/** Why it goes on so long, in the AI's own words: its maker does not answer, or it waits for its turn. '' when nothing is wrong. */
export function snag(seen) {
  if (!seen) return ''; const l = words(seen).filter((t) => t.trim()).slice(-12).findLast((t) => /^\s*([\u2800-\u28ff✳✻✽✶✢·●⚠■]|└|⎿)\s*\S/u.test(t) && /\b(retrying|unavailable|overloaded|rate.?limit(ed)?|high demand|reconnecting|no internet)\b/i.test(t) && /\b(in \d+|attempt|retry|seconds?|\d+\/\d+)/i.test(t));
  return l ? l.replace(/^[^\p{L}]+/u, '').trim().slice(0, 140) : '';
}

/** The lines of a screen as words, without our own panel. */
export const words = (seen) => Object.defineProperty(tidy(seen.screen.text().split('\n').map((t) => [[t]])).map(([[t]]) => t), 'drawn', { value: () => seen.screen.drawn?.(0) });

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

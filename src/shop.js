// A feature for supporters was asked for in a terminal: a card that says what it is, and buttons to ask us for it, to
// see how to support, or to put a key in. In a pipe or inside an AI chat it is plain words with the same links.
import { emitKeypressEvents } from 'node:readline';
import { createInterface } from 'node:readline/promises';
import { openUrl, SUPPORT } from './core.js';
import { AMOUNT, command as useKey, shop } from './features.js';
import { missing } from './plus.js';
import { thin } from './render.js';
import { header, paint, panel, width } from './ui.js';

const wrap = (text, wide) => text.split(' ').reduce((out, word) => {
  if (out.length && out.at(-1).length + word.length + 1 <= wide) out[out.length - 1] += ` ${word}`; else out.push(word);
  return out;
}, []);
export const talks = () => Boolean(process.stdin.isTTY && process.stdout.isTTY && process.env.TERM !== 'dumb');
/** A path as a terminal gives it when a file is dragged in: in quotes, or with a backslash before each space. */
export const dropped = (text, os = process.platform) => { const t = text.trim().replace(/^& /, ''), q = /^(['"])(.*)\1$/.exec(t); return q ? q[2] : os === 'win32' ? t : t.replace(/\\(.)/g, '$1'); };

/** The card itself. `file` is what is missing when the key is in already. */
export function card(id, file = missing(id)) {
  const all = shop(), one = all.find((o) => o.id === id) ?? all[0], lock = thin() ? '♥' : '🔒';
  const inside = Math.min(width() - 8, 64);
  return [header('For supporters'), panel(`${lock} ${one.title}`, [
    '', ...wrap(one.does, inside), '',
    ...(file ? wrap(file, inside).map((l) => paint(33, l)) : wrap(`This is a thank-you for people who support LimitRelay: ${AMOUNT}. Send us a message: we tell you how to pay, then send your key.`, inside)), '',
  ]), '', ...(file ? [] : [`  ${paint(2, 'Supporters also get')}`, ...all.filter((o) => o !== one).map((o) => `  ${paint(32, '♥')} ${o.title}`), ''])].join('\n');
}

/** The same without a terminal to press keys in: inside an AI chat, or in a pipe. */
export function words(id) {
  const file = missing(id), one = shop().find((o) => o.id === id) ?? shop()[0];
  return [`${thin() ? '♥' : '🔒'} ${one.title}`, one.does, '', file || `This is for people who support LimitRelay: ${AMOUNT}. Send us a message: we tell you how to pay, then send your key.`, '',
    `WhatsApp:        ${one.ask}`, `Email:           ${SUPPORT.email}`, `How to support:  ${SUPPORT.supporters}`, ...(file ? [] : ['Have a key?      lmr supporter <key>'])].join('\n');
}

/** Buttons under the card: arrows and Enter, or the number. Gives the position, or -1 for closed. */
export function menu(items, input = process.stdin, output = process.stdout) {
  return new Promise((resolve) => {
    let at = 0, drawn = false;
    const draw = () => {
      if (drawn) output.write(`\x1b[${items.length + 1}A`);
      drawn = true;
      output.write(`${items.map((t, i) => `\r\x1b[2K  ${i === at ? paint('30;46;1', ` ${i + 1}  ${t.padEnd(30)}`) : ` ${paint(36, i + 1)}  ${t}`}`).join('\n')}\n\r\x1b[2K  ${paint(2, 'Arrows and Enter, or the number. Esc closes.')}\n`);
    };
    const done = (n) => { input.off('keypress', press); input.setRawMode?.(false); input.pause(); output.write('\x1b[?25h\n'); resolve(n); };
    const press = (text, key = {}) => {
      if (key.name === 'escape' || key.name === 'q' || (key.ctrl && key.name === 'c')) return done(-1);
      if (key.name === 'up' || key.name === 'down') { at = (at + (key.name === 'up' ? items.length - 1 : 1)) % items.length; return draw(); }
      if (key.name === 'return' || key.name === 'enter') return done(at);
      if (/^[1-9]$/.test(text ?? '') && Number(text) <= items.length) { at = Number(text) - 1; draw(); return done(at); }
    };
    emitKeypressEvents(input); input.setRawMode?.(true); input.resume(); input.on('keypress', press);
    output.write('\x1b[?25l'); draw();
  });
}
const line = async (words) => { const r = createInterface({ input: process.stdin, output: process.stdout }); try { return (await r.question(`  ${words} `)).trim(); } catch { return ''; } finally { r.close(); } };

/** Shows the card and does what is chosen. True when it is open here afterwards, so that the command can go on. */
export async function offer(id) {
  console.log(card(id));
  for (;;) {
    const file = missing(id), one = shop().find((o) => o.id === id) ?? shop()[0];
    if (!one.locked && !file) return true;
    const n = await menu(['Ask on WhatsApp', 'Ask by email', 'How to support', file ? 'I have the app file' : 'I have a key']);
    if (n < 0) return false;
    if (n < 3) {
      const [link, said] = [[one.ask, 'WhatsApp opens with a message to us. Nothing is sent until you press Send there.'], [one.mail, `Your mail program opens with a message to ${SUPPORT.email}.`], [SUPPORT.supporters, 'The page opens in your browser.']][n];
      openUrl(link);
      console.log(`  ${paint(32, '✓')} ${said}\n    ${paint(2, 'Nothing opened? Use this link:')}\n    ${link}\n`);
      continue;
    }
    const given = await line(file ? 'Drag the app file into this window and press Enter:' : 'Paste your key and press Enter:');
    if (!given) continue;
    try { await useKey(file ? dropped(given) : given); console.log(`\n  ${paint(32, '✓')} ${file ? 'The app file is in.' : 'Your key is in. Thank you for your support!'}\n`); } catch (e) { console.log(`\n  ${paint(33, '!')} ${e.code === 'ENOENT' ? 'That file is not there.' : e.message}\n`); }
    if (!file && missing(id)) console.log(`  ${paint(33, '!')} ${missing(id)}\n`);
  }
}

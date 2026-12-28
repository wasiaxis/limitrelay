// A feature for supporters was asked for in a terminal: a card that says what it is, and buttons to ask us for it, to
// see how to support, or to put a key in. In a pipe or inside an AI chat it is plain words with the same links.
import { emitKeypressEvents } from 'node:readline';
import { createInterface } from 'node:readline/promises';
import { openUrl, SUPPORT } from './core.js';
import { copy } from './dialogs.js';
import { AMOUNT, command as useKey, PAY, payText, receipt, shop } from './features.js';
import { bring, missing } from './plus.js';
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
    ...(file ? wrap(file, inside).map((l) => paint(33, l)) : wrap(`This is a thank-you for people who support LimitRelay: ${AMOUNT}. Pay, send us the receipt, and we send your key.`, inside)), '',
  ]), '', ...(file ? [] : [`  ${paint(2, 'Supporters also get')}`, ...all.filter((o) => o !== one).map((o) => `  ${paint(32, '♥')} ${o.title}`), ''])].join('\n');
}

/** The same without a terminal to press keys in: inside an AI chat, or in a pipe. */
export function words(id) {
  const file = missing(id), one = shop().find((o) => o.id === id) ?? shop()[0];
  return [`${thin() ? '♥' : '🔒'} ${one.title}`, one.does, '', file || `This is for people who support LimitRelay: ${AMOUNT}. Pay, send us the receipt, and we send your key.`, '',
    `WhatsApp:        ${one.ask}`, `Email:           ${SUPPORT.email}`, `How to pay:      lmr supporter pay`, ...(file ? [] : ['Have a key?      lmr supporter <key>'])].join('\n');
}

/** Buttons under the card: arrows and Enter, or the number. Gives the position, or -1 for closed. */
export function menu(items, input = process.stdin, output = process.stdout, start = 0) {
  return new Promise((resolve) => {
    let at = start, drawn = false;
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

/** How to pay: each line copies itself, and the last ones send us the receipt. */
export async function pay(id) {
  const want = id && shop().find((o) => o.id === id), paid = receipt(want?.title);
  const after = 'After paying, send us your name, email, company if you have one, the amount, and a picture of the receipt. We send your key.';
  if (!talks()) return console.log([`How to pay for LimitRelay support: ${AMOUNT}`, '', payText(), '', after, '', `WhatsApp:  ${paid.ask}`, `Email:     ${SUPPORT.email}`, `Check these details here: ${SUPPORT.sponsor}`].join('\n'));
  console.log([header('How to pay'), panel(AMOUNT[0].toUpperCase() + AMOUNT.slice(1), ['', ...wrap(after, Math.min(width() - 8, 64)), '']), ''].join('\n'));
  for (const method of PAY) {
    const wide = Math.max(...method.details.map(([k]) => k.length));
    let at = 0;
    for (;;) {
      console.log(`  ${paint(1, method.name)}  ${paint(2, 'choose a line to copy it')}\n`);
      at = await menu([...method.details.map(([k, v]) => `${k.padEnd(wide)}  ${v}`), 'Copy all of it', 'I have paid: receipt on WhatsApp', 'I have paid: receipt by email'], undefined, undefined, at);
      if (at < 0) break;
      const n = at - method.details.length;
      if (n > 0) {
        openUrl(n === 1 ? paid.ask : paid.mail);
        console.log(`  ${paint(32, '✓')} ${n === 1 ? 'WhatsApp' : 'Your mail program'} opens with a message to us. Fill it in, attach the receipt, and send it.\n    ${paint(2, 'Nothing opened? Write to:')} ${SUPPORT.email}\n`);
        continue;
      }
      const [k, v] = n ? method.details[at] : ['Everything', payText()];
      console.log((await copy(v)) ? `  ${paint(32, '✓')} ${k} copied\n` : `  ${paint(33, '!')} It could not be copied here. Select it with the mouse:\n  ${v}\n`);
    }
  }
}

/** Shows the card and does what is chosen. True when it is open here afterwards, so that the command can go on. */
export async function offer(id) {
  console.log(card(id));
  for (;;) {
    if (missing(id) && bring() && !missing(id)) console.log(`  ${paint(32, '✓')} The app file was found and put in.\n`);
    const file = missing(id), one = shop().find((o) => o.id === id) ?? shop()[0];
    if (!one.locked && !file) return true;
    const n = await menu(['How to pay', 'Ask on WhatsApp', 'Ask by email', file ? 'I have the app file' : 'I have a key']);
    if (n < 0) return false;
    if (n === 0) { await pay(one.id); continue; }
    if (n < 3) {
      const [link, said] = [null, [one.ask, 'WhatsApp opens with a message to us. Nothing is sent until you press Send there.'], [one.mail, `Your mail program opens with a message to ${SUPPORT.email}.`]][n];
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

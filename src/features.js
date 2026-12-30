// Who gets each feature. This list is the one place that decides it: everyone, supporters (people who help pay for the
// work), or off (built, not offered yet). A supporter's key is checked here, on this computer; nothing is sent anywhere.
import { createPublicKey, verify } from 'node:crypto';
import path from 'node:path';
import { BRAND, openUrl, readJson, stateDir, SUPPORT, writeJson } from './core.js';

export const FEATURES = {
  phone: { for: 'supporters', name: 'The full phone app' },
  screen: { for: 'supporters', name: 'The whole computer from your phone or another PC: screen, mouse and keyboard' },
  computers: { for: 'supporters', name: 'Several computers in one app' },
  assistant: { for: 'supporters', name: 'The assistant you talk with' },
  phoneAlerts: { for: 'supporters', name: 'Notifications on your phone when an AI needs you' },
};
/** What support costs; every card says it in these words. */
export const AMOUNT = 'from $5 a month, and $10 if you can';
/** Ways to pay, from brand.json: a new one is added there and shows up everywhere. */
export const PAY = BRAND.pay;
export const payText = () => PAY.map((p) => [p.name, ...p.details.map(([k, v]) => `${k}: ${v}`)].join('\n')).join('\n\n');
/** "I have paid": a message to us with what we need to make the key, to be filled in and sent with the receipt. */
export function receipt(title = '') {
  const words = ['Hello! I have paid to support LimitRelay.', '', 'Name: ', 'Email: ', 'Company (if any): ', 'Amount paid: ', 'Date: ', ...(title ? [`I would like: ${title}`] : []), '', 'The picture of my receipt is attached.'].join('\n');
  return { ask: `${SUPPORT.whatsapp}?text=${encodeURIComponent(words)}`, mail: `mailto:${SUPPORT.email}?subject=${encodeURIComponent('LimitRelay supporter: I have paid')}&body=${encodeURIComponent(words.replace(/\n/g, '\r\n'))}` };
}
/** What supporters get, in the words people see: in the widget, on the simple phone page and in `limitrelay supporter`. */
export const OFFER = [
  { id: 'assistant', brief: 'Talk, and it does it on your computer', needs: 'assistant', title: 'An assistant you talk with', does: 'It looks after your AI chats, researches, makes things and uses your computer, and asks before anything that matters.' },
  { id: 'phone', brief: 'Whole chats, pictures, speech, web link', needs: 'phone', title: 'The full phone app', does: 'Whole conversations, pictures, speech, new chats in any folder, and a web link without Tailscale.' },
  { id: 'pc', brief: 'Their screen, your mouse and keyboard', needs: 'screen', title: 'Your other PCs from this one', does: 'Their screen in a window, with your mouse and keyboard. Mac, Windows and Linux.' },
  { id: 'screen', brief: 'See it, click and type from anywhere', needs: 'screen', title: 'Your whole PC on your phone', does: 'See the screen, click and type, from anywhere.' },
  { id: 'computers', brief: 'One phone for every PC you work on', needs: 'computers', title: 'All your computers in one app', does: 'One phone for every PC you work on.' },
  { id: 'alerts', brief: 'Know at once when an AI needs you', needs: 'phoneAlerts', title: 'Notifications on your phone', does: 'Know at once when an AI needs you. A tap opens that chat.' },
];
export const PUBLIC = 'MCowBQYDK2VwAyEAuI0Q7D2uS2fG2CJ1Ta9BUoS9WCZwyhsYTi5U_7DAtag';
const store = () => path.join(stateDir(), 'supporter.json');

/** What a key says, or null when it is not one of ours. `pub` is given only by the tests. */
export function read(key, pub = PUBLIC) {
  const m = /^LR-([\w-]+)\.([\w-]+)$/.exec(String(key ?? '').trim());
  if (!m) return null;
  try {
    if (!verify(null, Buffer.from(m[1]), createPublicKey({ key: Buffer.from(pub, 'base64url'), format: 'der', type: 'spki' }), Buffer.from(m[2], 'base64url'))) return null;
    const { name, until } = JSON.parse(Buffer.from(m[1], 'base64url').toString('utf8'));
    return { name: String(name).replace(/[\x00-\x1f\x7f-\x9f]/g, '').slice(0, 80), until: Number(until) || 0 };
  } catch { return null; }
}
export const supporter = () => { const s = read(readJson(store(), {}).key ?? process.env.LIMITRELAY_KEY); return s && s.until > Date.now() / 1000 ? s : null; };

/** May this computer use it? */
export function has(id, list = FEATURES, who = supporter) {
  const f = list[id];
  return !f || f.for === 'everyone' || (f.for === 'supporters' && Boolean(who()));
}
export const why = (id, list = FEATURES) => (list[id]?.for === 'off' ? `${list[id].name}: not available yet.` : `${list[id]?.name}: this is for people who support LimitRelay. Ask us for it: limitrelay supporter ask. Have a key? limitrelay supporter <key>`);
/** Everything for supporters, each open or locked here, with a message to ask for it that is ready to send. */
export function shop(list = FEATURES, who = supporter) {
  return OFFER.filter((o) => list[o.needs]?.for === 'supporters').map(({ id, needs, title, does, brief }) => {
    const words = `Hello! I would like this for LimitRelay supporters: ${title}. How can I support you and get a key?`;
    return { id, title, does, brief, locked: !has(needs, list, who), ask: `${SUPPORT.whatsapp}?text=${encodeURIComponent(words)}`, mail: `mailto:${SUPPORT.email}?subject=${encodeURIComponent('LimitRelay supporter')}&body=${encodeURIComponent(words)}` };
  });
}
/** Stops here when it is not for this computer. */
export function need(id) { if (!has(id)) throw Object.assign(new Error(why(id)), { code: 402 }); }

const day = (t) => new Date(t * 1000).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
export async function command(key, id) {
  if (key === 'ask') {
    const all = shop(), one = id ? all.find((o) => o.id === id) : all[0];
    if (!one) throw new Error(`Ask for one of these: ${all.map((o) => o.id).join(', ')}`);
    const link = id ? one.ask : `${SUPPORT.whatsapp}?text=${encodeURIComponent('Hello! I would like the LimitRelay supporter features. How can I support you and get a key?')}`;
    openUrl(link);
    return `WhatsApp opens with a message to us; nothing is sent until you press Send there.\nNo WhatsApp? Write to ${SUPPORT.email}\n\n${link}`;
  }
  if (key && !key.startsWith('LR-') && key !== 'off') { // the file with the phone app
    if (!supporter()) throw new Error('Put your key in first: limitrelay supporter <key>');
    return `The phone app for supporters is in (${(await import('./plus.js')).putIn(key)}). Start it: limitrelay remote`;
  }
  if (key === 'off') { writeJson(store(), {}, 0o600); return 'The key was taken out.'; }
  if (key) {
    const s = read(key);
    if (!s) throw new Error('This is not a LimitRelay supporter key. Copy the whole of it; it begins with LR-');
    if (s.until < Date.now() / 1000) throw new Error(`This key ended on ${day(s.until)}. Thank you for your support! A new one: limitrelay support`);
    writeJson(store(), { key: key.trim() }, 0o600);
    const p = await import('./plus.js');
    if (!p.where()) p.bring(); // the app file may be in Downloads already
  }
  const s = supporter(), extra = shop().flatMap((o) => [`  ${o.locked ? '🔒' : '✓ '} ${o.title}  (${o.id})`, `      ${o.does}`]);
  return [s ? `Thank you, ${s.name}! Your support runs until ${day(s.until)}.` : 'No supporter key here. LimitRelay works without one.', ...(extra.length ? ['', `For supporters: ${AMOUNT}`, ...extra] : ['', 'Every feature is open to everyone now.']), ...(s ? [(await import('./plus.js')).missing()].filter(Boolean).flatMap((t) => ['', t]) : ['', 'Ask us for any of them:  limitrelay supporter ask', 'How to pay:              limitrelay supporter pay', 'Have a key?              limitrelay supporter <key>'])].join('\n');
}

// Who gets each feature. This list is the one place that decides it: everyone, supporters (people who help pay for the
// work), or off (built, not offered yet). A supporter's key is checked here, on this computer; nothing is sent anywhere.
import { createPublicKey, verify } from 'node:crypto';
import path from 'node:path';
import { readJson, stateDir, writeJson } from './core.js';

export const FEATURES = {
  phone: { for: 'supporters', name: 'The full phone app' },
  screen: { for: 'supporters', name: 'The whole computer from your phone or another PC: screen, mouse and keyboard' },
  computers: { for: 'supporters', name: 'Several computers in one app' },
  phoneAlerts: { for: 'supporters', name: 'Notifications on your phone when an AI needs you' },
};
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
export const why = (id, list = FEATURES) => (list[id]?.for === 'off' ? `${list[id].name}: not available yet.` : `${list[id]?.name}: this is for people who support LimitRelay. How to: limitrelay support. Have a key? limitrelay supporter <key>`);
/** Stops here when it is not for this computer. */
export function need(id) { if (!has(id)) throw Object.assign(new Error(why(id)), { code: 402 }); }

const day = (t) => new Date(t * 1000).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
export async function command(key) {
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
  }
  const s = supporter(), extra = Object.values(FEATURES).filter((f) => f.for === 'supporters').map((f) => `  ${has(Object.keys(FEATURES).find((k) => FEATURES[k] === f)) ? '✓' : '·'} ${f.name}`);
  return [s ? `Thank you, ${s.name}! Your support runs until ${day(s.until)}.` : 'No supporter key here. LimitRelay works without one.', ...(extra.length ? ['', 'For supporters', ...extra] : ['', 'Every feature is open to everyone now.']), ...(s ? [(await import('./plus.js')).missing()].filter(Boolean).flatMap((t) => ['', t]) : ['', 'Support LimitRelay: limitrelay support'])].join('\n');
}

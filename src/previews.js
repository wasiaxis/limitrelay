// Pictures and files that belong to a message: taken from what each AI itself keeps of the chat, so that they can be seen
// again in the chat window and the phone app instead of only being named.
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { stateDir } from './core.js';

const TYPES = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/jpg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp' };
const from = (url) => { const m = /^data:([\w/+.-]+);base64,/.exec(String(url ?? '').slice(0, 80)); return m && TYPES[m[1]] ? { type: TYPES[m[1]], data: url.slice(m[0].length) } : null; };
/** The pictures in a message as an AI writes it down: Claude's `source`, Codex's `image_url` or path, OpenCode's `files`. */
export function images(parts) {
  return (Array.isArray(parts) ? parts : []).map((b) => {
    if (b?.type === 'image' && b.source?.type === 'base64') return TYPES[b.source.media_type] ? { type: TYPES[b.source.media_type], data: b.source.data } : null;
    if (b?.type === 'input_image' || (b?.type === 'image' && b.url)) return from(b.image_url ?? b.url);
    if (b?.type === 'localImage' && /\.(png|jpe?g|gif|webp)$/i.test(b.path ?? '')) return { type: b.path.split('.').pop().toLowerCase().replace('jpeg', 'jpg'), path: b.path };
    if (b?.mime && TYPES[b.mime] && typeof b.data === 'string') return { type: TYPES[b.mime], data: b.data };
    return null;
  }).filter((p) => p && (p.path || typeof p.data === 'string'));
}
/** What the readers put behind a message that has pictures. */
export const withImages = (text, parts) => { const pics = images(parts); return pics.length ? ['user', text || '[Image]', { pics }] : ['user', text]; };

const MOST = 160e6; // letters of pictures kept at hand
const kept = new Map(); let held = 0;
function keep(p) {
  const h = createHash('sha256').update(p.path ?? `${p.data.length}`);
  if (p.data) for (let i = 0; i < 16; i++) h.update(p.data.slice(Math.floor(p.data.length * i / 16), Math.floor(p.data.length * i / 16) + 400));
  const id = `${h.digest('hex').slice(0, 24)}.${p.type}`;
  if (!kept.has(id)) { kept.set(id, p); held += p.data?.length ?? 0; }
  for (const [k, o] of kept) { if (held <= MOST || k === id) break; kept.delete(k); held -= o.data?.length ?? 0; }
  return id;
}
const plain = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** One message for a page: its words without the names of what is attached, and those attachments. */
export function shown(text, more) {
  const list = (more?.pics ?? []).map((p) => ({ id: keep(p), name: 'Picture', image: true })), dir = stateDir();
  let said = list.length ? text.replace(/\[Image(:[^\]]*|[ #]*\d*)\] ?/g, '').replace(/<image\b[^>]*>\n?|\n?<\/image>/g, '') : text;
  const ours = [...new Set([dir, dir.replace(/([\s\\'"()&])/g, '\\$1')])].map(plain).join('|');
  if (said.includes('pictures') || said.includes('files')) said = said.replace(new RegExp(`["']?(?:${ours})[\\\\/](?:pictures[\\\\/]([0-9a-f]{18}\\.(?:jpg|png|gif|webp))|files[\\\\/]([0-9a-f]{18})[\\\\/]([^\\s"']+))["']? ?`, 'g'), (_, pic, id, name) => {
    if (id) list.push({ id, name, image: /\.(png|jpe?g|gif|webp)$/i.test(name) }); else if (!more?.pics) list.push({ id: pic, name: 'Picture', image: true });
    return '';
  });
  return [said.trim(), list];
}
/** The picture behind such an id. */
export function picture(id) {
  const t = String(id ?? ''), gone = () => Object.assign(new Error('This picture is no longer here.'), { code: 404 }), p = kept.get(t);
  if (p?.data) return Buffer.from(p.data, 'base64');
  const sent = /^[0-9a-f]{18}$/.test(t) && path.join(stateDir(), 'files', t);
  const f = p?.path ?? (/^[0-9a-f]{18}\.(jpg|png|gif|webp)$/.test(t) ? path.join(stateDir(), 'pictures', t) : sent && existsSync(sent) ? path.join(sent, readdirSync(sent)[0] ?? '') : '');
  if (!f || !existsSync(f) || !statSync(f).isFile() || statSync(f).size > 30e6) throw gone();
  const data = readFileSync(f), head = data.toString('latin1', 0, 12);
  if (!/^(\x89PNG|\xff\xd8\xff|GIF8|RIFF....WEBP)/s.test(head)) throw gone(); // by what it is, not by its name
  return data;
}
/** The same as `shown`, as one turn of the list a page gets. */
export function turn(text, more, most = 200000) {
  const [said, list] = shown(text, more), cut = said.length > most ? `${said.slice(0, most)}…` : said;
  return list.length ? ['user', cut, 0, list] : ['user', cut];
}

// One conversation, one chat. Claude goes on in a copy when a chat changes its account, so the same work can have several ids:
// here they are known as one, so that it is not opened a second time by accident, and an older copy leads to the newest.
import { closeSync, openSync, readFileSync, readSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { mainDir } from './core.js';
import { slug } from './handoff.js';
import { carry, kept, nameOf } from './names.js';
import { claudeChat } from './recent.js';

export const folderOf = (cwd) => path.join(mainDir('claude'), 'projects', slug(cwd ?? ''));
const known = new Map(); // file → what its beginning says; that never changes
function birth(id, folder) {
  if (!/^[\w-]{6,80}$/.test(id ?? '')) return null;
  const file = path.join(folder, `${id}.jsonl`); if (known.has(file)) return known.get(file);
  let fd, text = ''; try { fd = openSync(file, 'r'); const b = Buffer.alloc(262144); text = b.toString('utf8', 0, readSync(fd, b, 0, b.length, 0)); } catch { return null; } finally { if (fd !== undefined) closeSync(fd); }
  const is = { from: /"forkedFrom":\{"sessionId":"([\w-]{6,80})"/.exec(text)?.[1] ?? '', who: /"type":"session-owner","accountUuid":"([\w-]+)"/.exec(text)?.[1] ?? '' };
  if (is.who) known.set(file, is); return is;
}
/** The first id of a conversation. A branch that you made yourself, on the same account, is a conversation of its own. */
export function root(id, folder) {
  for (let i = 0; i < 50; i++) { const b = birth(id, folder), up = b?.from && b.from !== id && birth(b.from, folder); if (!up || !b.who || !up.who || b.who === up.who) return id; id = b.from; }
  return id;
}
export const chatOf = (w) => { try { return readFileSync(`${w.request}.chat`, 'utf8').trim() || w.from; } catch { return w.from; } };
/** The open window that has this conversation already, whichever copy of it. */
export function openTwin(id, cwd, windows, but = 0) {
  if (!id) return null; const folder = folderOf(cwd), mine = root(id, folder);
  return windows.find((w) => w.pid !== but && w.tool === 'claude' && chatOf(w) && (chatOf(w) === id || (w.cwd === cwd && root(chatOf(w), folder) === mine))) ?? null;
}
/** The copy that was used last. */
export function newest(id, cwd) {
  const folder = folderOf(cwd), mine = root(id, folder); let best = id, at = 0;
  try { for (const f of readdirSync(folder)) { if (!f.endsWith('.jsonl')) continue; const one = f.slice(0, -6), t = statSync(path.join(folder, f)).mtimeMs; if (t > at && (one === id || root(one, folder) === mine)) { best = one; at = t; } } } catch { /* none here */ }
  return best;
}
/** Of these earlier chats, those that no open window has, each conversation once and by its newest copy. The list has the newest first. */
export function once(list, windows) {
  const had = new Set(windows.filter((w) => w.tool === 'claude').map((w) => root(chatOf(w), folderOf(w.cwd)))), ids = new Set(windows.map(chatOf));
  return list.filter((c) => { if (ids.has(c.id)) return false; if (c.tool !== 'claude') return true; const r = root(c.id, folderOf(c.cwd)); if (had.has(r)) return false; had.add(r); return true; });
}
/** The open chats that are the same conversation as one opened before them: pid → the pid of the first. */
export function doubles(windows) {
  const first = new Map(), out = new Map();
  for (const w of [...windows].sort((a, b) => (a.at ?? 0) - (b.at ?? 0))) { if (w.tool !== 'claude' || !chatOf(w)) continue; const r = root(chatOf(w), folderOf(w.cwd)); if (first.has(r)) out.set(w.pid, first.get(r)); else first.set(r, w.pid); }
  return out;
}
/** The name you gave a conversation, also when Claude went on in a copy of it since. */
export function given(id, cwd, tool = 'claude') {
  if (tool !== 'claude') return nameOf(id ?? '');
  const folder = folderOf(cwd);
  for (let i = 0; id && i < 50; i++) { const name = kept(id); if (name !== undefined) return name; const b = birth(id, folder), up = b?.from && b.from !== id && birth(b.from, folder); if (!up || !b.who || !up.who || b.who === up.who) return ''; id = b.from; }
  return '';
}
const titles = new Map(); // file → its title, read again after a few seconds
function titleIn(file) {
  const had = titles.get(file); if (had && Date.now() - had.at < 4000) return had.title;
  let got = { title: '' }; try { got = claudeChat(file, true); } catch { /* not written yet */ }
  if (had?.sure && !got.sure) got = had; // a long chat: its title is further up
  if (titles.size > 200) titles.clear(); titles.set(file, { title: got.title, sure: got.sure, at: Date.now() }); return got.title;
}
/** What an open chat is called, the same on every screen, phone and alert: your name for it, or else the title its AI gave it.
 *  Empty when it has neither: then it goes by its folder. */
export function called(w) {
  const mine = nameOf(w); if (mine || w.tool !== 'claude') return mine;
  const id = chatOf(w); return /^[\w-]{6,80}$/.test(id ?? '') ? given(id, w.cwd) || titleIn(path.join(folderOf(w.cwd), `${id}.jsonl`)) : '';
}
/** Names go along with a copy, also for windows that were opened by an older LimitRelay. */
export function tidy(windows) { for (const w of windows) if (w.tool === 'claude' && chatOf(w)) try { carry(chatOf(w), folderOf(w.cwd)); } catch { /* next time */ } }

// The names you give to chats. They are kept by the conversation, so that a chat has the same name in the window, on the
// phone, in its alerts and under Recent, also after a restart or a change of account.
import { closeSync, openSync, readFileSync, readSync, statSync } from 'node:fs';
import path from 'node:path';
import { now, readJson, stateDir, writeJson } from './core.js';

const file = () => path.join(stateDir(), 'chat-names.json');
let had = { at: -1, all: {} };
function all() {
  let at = 0; try { at = statSync(file()).mtimeMs; } catch { /* none yet */ }
  if (at !== had.at || had.of !== file()) { const got = readJson(file(), {}); had = { at, of: file(), all: got && typeof got === 'object' && !Array.isArray(got) ? got : {} }; }
  return had.all;
}
const idOf = (w) => { try { return readFileSync(`${w.request}.chat`, 'utf8').trim(); } catch { return ''; } };
/** Not every AI says which conversation is open: then the name belongs to this run of it. */
const runOf = (w) => `run-${w.pid}-${Math.round(w.at ?? 0)}`;
const own = (key) => (key && Object.hasOwn(all(), key) ? String(all()[key]?.name ?? '') : '');
/** The name of an open chat, or of an earlier one by its id. Empty when it was not given one. */
export const nameOf = (chat) => (typeof chat === 'string' ? own(chat) : own(idOf(chat)) || own(runOf(chat)));
/** The same by its id, but `undefined` when nobody ever said anything about it, and '' when its name was taken away. */
export const kept = (id) => (id && Object.hasOwn(all(), id) ? own(id) : undefined);
export const clean = (name) => String(name ?? '').replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);
/** Takes an earlier chat out of the lists. The conversation itself stays with its AI, and comes back to the lists when it goes on. */
export function hide(id) {
  if (!/^[\w-]{6,80}$/.test(id)) throw new Error('This chat cannot be removed.');
  keep({ ...readJson(file(), {}), [`hide:${id}`]: { at: Math.round(now()) } });
}
export const hidden = (id, at) => { const h = Object.hasOwn(all(), `hide:${id}`) && all()[`hide:${id}`]; return Boolean(h) && at <= h.at; };
const head = (file_) => { let fd; try { fd = openSync(file_, 'r'); const b = Buffer.alloc(262144); return b.toString('utf8', 0, readSync(fd, b, 0, b.length, 0)); } catch { return ''; } finally { if (fd !== undefined) closeSync(fd); } };
const owner = (text) => /"type":"session-owner","accountUuid":"([\w-]+)"/.exec(text)?.[1];
/** Claude goes on in a copy when a chat changes its account. The copy takes the name along, and the one it came from leaves
 *  Recent, so that a chat is there once. A branch that you made yourself stays a chat of its own. True when it was such a copy. */
export function carry(id, folder) {
  if (!/^[\w-]{6,80}$/.test(id)) return false;
  const text = head(path.join(folder, `${id}.jsonl`)), from = /"forkedFrom":\{"sessionId":"([\w-]{6,80})"/.exec(text)?.[1];
  if (!from || from === id || !owner(text)) return false;
  const was = owner(head(path.join(folder, `${from}.jsonl`)));
  if (!was || was === owner(text)) return false;
  if (hidden(from, 0)) return true; // done before
  // the account can have changed again before anybody looked: the name is then further back
  const list = { ...readJson(file(), {}) }; let name = own(from), back = from, text_ = head(path.join(folder, `${from}.jsonl`));
  for (let i = 0; kept(back) === undefined && i < 50; i++) { const next = /"forkedFrom":\{"sessionId":"([\w-]{6,80})"/.exec(text_)?.[1]; if (!next || next === back) break; const older = head(path.join(folder, `${next}.jsonl`)); if (!owner(older) || owner(older) === owner(text_)) break; back = next; text_ = older; name = own(back); }
  if (name && kept(id) === undefined) list[id] = { name, at: Math.round(now()) };
  keep({ ...list, [`hide:${from}`]: { at: Math.round(now()) } });
  return true;
}
// the oldest go first, after very many
function keep(list) { writeJson(file(), Object.fromEntries(Object.entries(list).sort((a, b) => (a[1]?.at ?? 0) - (b[1]?.at ?? 0)).slice(-1000)), 0o600); had.at = -1; }
/** Gives a chat a name, or takes it away again with an empty one. `id`: its conversation, when it was found in another way. */
export function rename(chat, name, id = '') {
  const said = clean(name), keys = typeof chat === 'string' ? [chat] : [idOf(chat) || id, runOf(chat)].filter(Boolean);
  if (keys.some((k) => !/^[\w-]{6,80}$/.test(k))) throw new Error('This chat cannot be renamed.');
  const list = { ...readJson(file(), {}) };
  for (const k of keys) { delete list[k]; if (said || !k.startsWith('run-')) list[k] = { name: said, at: Math.round(now()) }; }
  keep(list);
  return said;
}

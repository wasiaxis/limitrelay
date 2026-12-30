// Skills: a folder with a SKILL.md that tells an AI how you want something done. One place to write them, for every AI on this computer.
import { cpSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, statSync } from 'node:fs';
import path from 'node:path';
import { ais, put, slug } from './connect.js';
import { home, mainDir, stateDir } from './core.js';

const oops = (m) => Object.assign(new Error(m), { code: 409 });
const shared = () => path.join(home(), '.agents', 'skills'), OK = /^[A-Za-z0-9][\w.-]{0,63}$/;
// where each AI looks: its own folder first, that is the one we write to
const AT = {
  claude: () => [path.join(mainDir('claude'), 'skills')], codex: () => [path.join(mainDir('codex'), 'skills'), shared()],
  antigravity: () => [path.join(home(), '.gemini', 'config', 'skills')], opencode: () => [path.join(process.env.XDG_CONFIG_HOME || path.join(home(), '.config'), 'opencode', 'skills'), path.join(home(), '.claude', 'skills'), shared()],
  copilot: () => [path.join(home(), '.copilot', 'skills'), shared()], cursor: () => [path.join(home(), '.cursor', 'skills'), shared()],
  qwen: () => [path.join(home(), '.qwen', 'skills')], gemini: () => [path.join(home(), '.gemini', 'skills'), shared()],
};
const mine = () => ais().filter((a) => AT[a.id]);
const word = (v) => { const s = String(v).trim(); if (/^"/.test(s)) try { return JSON.parse(s); } catch { /* as it is */ } return s.replace(/^'([\s\S]*)'$/, (_, x) => x.replace(/''/g, "'")); };
/** The head of a SKILL.md, line by line, and what follows. */
function parts(text) {
  const m = /^\uFEFF?---\r?\n([\s\S]*?)\r?\n---[ \t]*\r?\n?([\s\S]*)$/.exec(text); if (!m) return { head: [], body: text };
  const head = []; for (const l of m[1].split(/\r?\n/)) { if (/^[\w-]+\s*:/.test(l) || !head.length) head.push(l); else head[head.length - 1] += `\n${l}`; } return { head, body: m[2] };
}
const field = (head, k) => { const l = head.find((x) => x.startsWith(`${k}:`)); if (!l) return ''; const v = l.slice(k.length + 1); return word(/^\s*[>|][+-]?\s*\n/.test(v) ? v.replace(/^\s*[>|][+-]?\s*\n/, '').split('\n').map((x) => x.trim()).join(' ') : v.replace(/\n\s+/g, ' ')); };
const titled = (head, id) => field(head, 'title') || id.replace(/[-_]+/g, ' ').replace(/^./, (c) => c.toUpperCase());
const inside = (dir) => { try { return readdirSync(dir).filter((f) => OK.test(f) && existsSync(path.join(dir, f, 'SKILL.md'))); } catch { return []; } };
const places = () => [...new Set(mine().flatMap((a) => AT[a.id]()))];
const homes = (id) => places().map((d) => path.join(d, id)).filter((f) => existsSync(path.join(f, 'SKILL.md')));
const seers = (id) => mine().filter((a) => AT[a.id]().some((d) => existsSync(path.join(d, id, 'SKILL.md')))).map((a) => a.id);
const valid = (id) => { if (!OK.test(String(id))) throw oops('This skill is not there any more.'); return String(id); };

export function shown() {
  const all = [...new Set(places().flatMap(inside))]; return { ais: mine(), skills: all.map((id) => { let head = []; try { head = parts(readFileSync(path.join(homes(id)[0], 'SKILL.md'), 'utf8').slice(0, 20000)).head; } catch { /* only its name then */ } return { id, title: titled(head, id), about: field(head, 'description').slice(0, 220), on: seers(id) }; }).sort((a, b) => a.title.localeCompare(b.title)) };
}
export function read(id) {
  const at = homes(valid(id))[0]; if (!at) throw oops('This skill is not there any more.'); const text = readFileSync(path.join(at, 'SKILL.md'), 'utf8'), { head, body } = parts(text);
  let files = 0; try { files = readdirSync(at, { recursive: true }).length - 1; } catch { /* not counted */ } return { id, title: titled(head, id), about: field(head, 'description'), text: body.replace(/^\n+/, ''), files, on: seers(id), long: text.length > 200000 };
}
/** A new one, or one that is there: its other lines and files stay as they are. */
export function save({ id, title, about, text, ais: to }) {
  const name = String(title ?? '').replace(/\s+/g, ' ').trim().slice(0, 80), when = String(about ?? '').replace(/\s+/g, ' ').trim().slice(0, 1000), body = String(text ?? '').trim();
  if (!name) throw oops('Give it a name.'); if (!when) throw oops('Say when it should be used. The AI decides by this.'); if (!body) throw oops('Write what the AI should do.'); if (body.length > 200000) throw oops('This is too long for a skill.');
  const q = JSON.stringify; if (id) {
    const all = homes(valid(id)); if (!all.length) throw oops('This skill is not there any more.');
    for (const at of new Set(all.map((f) => realpathSync(f)))) { const f = path.join(at, 'SKILL.md'), { head } = parts(readFileSync(f, 'utf8')), rest = head.filter((l) => l.trim() && !/^(name|description|title):/.test(l)); put(f, `---\nname: ${id}\ntitle: ${q(name)}\ndescription: ${q(when)}\n${rest.length ? `${rest.join('\n')}\n` : ''}---\n\n${body}\n`); } return { id };
  }
  const new_ = slug(name) || `skill-${Date.now().toString(36)}`; if (homes(new_).length) throw oops('There is already a skill with this name.'); const have = mine().map((a) => a.id), ids = Array.isArray(to) && to.length ? have.filter((i) => to.includes(i)) : have; if (!ids.length) throw oops('No AI that knows skills was found on this computer.');
  for (const i of ids) { if (seers(new_).includes(i)) continue; const at = path.join(AT[i]()[0], new_); mkdirSync(at, { recursive: true }); put(path.join(at, 'SKILL.md'), `---\nname: ${new_}\ntitle: ${q(name)}\ndescription: ${q(when)}\n---\n\n${body}\n`); } return { id: new_ };
}
/** Every AI that does not have it yet gets a copy, files and all. */
export function give(id, only) {
  const from = homes(valid(id))[0]; if (!from) throw oops('This skill is not there any more.');
  for (const a of mine()) { if ((only && a.id !== only) || seers(id).includes(a.id)) continue; cpSync(realpathSync(from), path.join(AT[a.id]()[0], id), { recursive: true, dereference: true }); } return { id };
}
export function without(id, ai) {
  const a = mine().find((x) => x.id === ai); if (!a) throw oops('This AI is not on this computer.'); const [own, ...others] = AT[ai]().map((d) => path.join(d, valid(id))); const more = others.find((f) => existsSync(path.join(f, 'SKILL.md')));
  if (more) throw oops(`${a.name} also reads it from ${path.dirname(more).replace(home(), '~')}, which other AIs share.`); if (seers(id).length < 2) throw oops('It is only in this AI. Use Delete to take it away.'); aside(own, id, ai);
}
const bin = () => path.join(stateDir(), 'removed-skills'); let last = null;
function aside(at, id, tag) {
  if (lstatSync(at).isSymbolicLink()) { rmSync(at); return null; } const to = path.join(bin(), `${Date.now()}-${tag}`, id); mkdirSync(path.dirname(to), { recursive: true, mode: 0o700 });
  try { renameSync(at, to); } catch { cpSync(at, to, { recursive: true }); rmSync(at, { recursive: true, force: true }); } return { at, to };
}
/** Taken out of every AI. The folders are kept for thirty days, so that it can come back. */
export function drop(id) {
  const all = homes(valid(id)); if (!all.length) throw oops('This skill is not there any more.'); try { for (const f of readdirSync(bin())) if (Date.now() - statSync(path.join(bin(), f)).mtimeMs > 30 * 86400000) rmSync(path.join(bin(), f), { recursive: true, force: true }); } catch { /* none yet */ }
  last = all.map((at, i) => aside(at, id, i)).filter(Boolean); return { id };
}
export function back() { if (!last?.length) throw oops('There is nothing to bring back.'); for (const { at, to } of last) if (!existsSync(at) && existsSync(to)) { mkdirSync(path.dirname(at), { recursive: true }); cpSync(to, at, { recursive: true }); } last = null; }

const ORDERS = 'You write a skill for AI coding agents. The message says what somebody wants. Answer with nothing but this:\nline 1: a short name, two to four English words\nline 2: when the skill should be used, one sentence that begins with "Use when"\nline 3: empty\nthen the instructions in Markdown for the agent: numbered steps, what a good result looks like, what to avoid, and one short example if it helps. Be concrete and at most 60 lines. Do not make up facts, names or addresses: say what to ask the user instead.';
/** A first version from a sentence or two, by an AI of yours that has room. */
export async function draft(wish) {
  const w = String(wish ?? '').trim(); if (w.length < 8) throw oops('Say in a sentence or two what the AI should do.'); const { write } = await import('./listen.js'), said = await write(w.slice(0, 4000), ORDERS);
  const [title = '', about = '', ...rest] = said.replace(/^```\w*\n|\n```$/g, '').split('\n'), tidy = (t) => t.replace(/^(line \d:|name:|title:|description:|#+)\s*/i, '').replace(/^["*]+|["*]+$/g, '').trim(); if (!said || !rest.join('').trim()) throw oops('Writing it needs Claude Code or Codex with some room left. You can write it yourself below.'); return { title: tidy(title).slice(0, 80), about: tidy(about), text: rest.join('\n').trim() };
}
export async function asked(body) {
  const id = String(body.id ?? '');
  switch (body.do) {
    case 'read': return read(id);
    case 'save': return { ...save(body), ...shown() };
    case 'give': give(id, body.ai); return shown();
    case 'without': without(id, String(body.ai)); return shown();
    case 'drop': drop(id); return shown();
    case 'back': back(); return shown();
    case 'draft': return draft(body.wish);
    default: throw Object.assign(new Error('not known'), { code: 400 });
  }
}

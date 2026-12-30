// The chats you had lately, of every AI that keeps a list, to open one again. Only their titles and folders are read.
import { closeSync, existsSync, fstatSync, openSync, readFileSync, readSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { home, mainDir, which } from './core.js';
import { slug } from './handoff.js';
import { appServer } from './providers/codex.js';

const MOST = 25;
/** The end of a file, in whole lines: chats grow to hundreds of megabytes. */
export function tail(file, size = 262144) {
  const fd = openSync(file, 'r');
  try {
    const whole = fstatSync(fd).size;
    const buf = Buffer.alloc(Math.min(size, whole));
    readSync(fd, buf, 0, buf.length, whole - buf.length);
    const text = buf.toString('utf8');
    return buf.length < whole ? text.slice(text.indexOf('\n') + 1) : text;
  } finally { closeSync(fd); }
}
const short = (t) => String(t ?? '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 90);
const list = (dir) => { try { return readdirSync(dir); } catch { return []; } };
const newest = (files) => files.flatMap((f) => { try { return [[f, statSync(f).mtimeMs / 1000]]; } catch { return []; } }).sort((a, b) => b[1] - a[1]).slice(0, MOST);

/** What a Claude chat is called, and the folder it belongs to. */
export function claudeChat(file, more = false) {
  let title = '', given = '', asked = '', cwd = '';
  for (const line of tail(file).split('\n')) {
    if (!/"(cwd|customTitle|aiTitle|lastPrompt)"/.test(line)) continue;
    let e;
    try { e = JSON.parse(line); } catch { continue; }
    given = e.customTitle ?? given;
    title = e.aiTitle ?? title;
    if (e.lastPrompt && !/^We are now on the "/.test(e.lastPrompt)) asked = e.lastPrompt; // that one was ours
    if (e.cwd && slug(e.cwd) === path.basename(path.dirname(file))) cwd = e.cwd; // it may have moved around since
  }
  return { cwd, title: short(given || title || asked), ...(more ? { sure: Boolean(given || title) } : {}) };
}

const lists = {
  claude() {
    const at = path.join(mainDir('claude'), 'projects');
    return newest(list(at).flatMap((d) => list(path.join(at, d)).filter((f) => f.endsWith('.jsonl')).map((f) => path.join(at, d, f))))
      .map(([f, when]) => ({ id: path.basename(f, '.jsonl'), at: when, ...claudeChat(f) }));
  },
  async codex() {
    const exe = which('codex');
    const got = exe && await appServer(exe, process.env, (call) => call('thread/list', { limit: MOST, sortKey: 'updated_at' }));
    return (got?.data ?? []).filter((t) => !t.ephemeral && !t.parentThreadId).map((t) => ({ id: t.id, at: t.updatedAt, cwd: t.cwd, title: short(t.name || t.preview) }));
  },
  async opencode() {
    const db = path.join(process.env.XDG_DATA_HOME || path.join(home(), '.local', 'share'), 'opencode', 'opencode.db');
    const sqlite = existsSync(db) && await import('node:sqlite').catch(() => null);
    if (!sqlite) return [];
    const c = new sqlite.DatabaseSync(db, { readOnly: true });
    try { return c.prepare('select id, title, directory, time_updated from session_v2 where parent_id is null order by time_updated desc limit ?').all(MOST).map((s) => ({ id: s.id, at: s.time_updated / 1000, cwd: s.directory, title: short(s.title) })); } finally { c.close(); }
  },
  copilot() {
    const at = path.join(process.env.COPILOT_HOME || path.join(home(), '.copilot'), 'session-state');
    return newest(list(at).map((id) => path.join(at, id, 'events.jsonl'))).map(([f, when]) => {
      const about = readFileSync(path.join(path.dirname(f), 'workspace.yaml'), 'utf8');
      const field = (k) => new RegExp(`^${k}: (.*)$`, 'm').exec(about)?.[1].replace(/^(["'])(.*)\1$/, '$2');
      return { id: path.basename(path.dirname(f)), at: when, cwd: field('cwd'), title: short(field('name') || field('summary')) };
    });
  },
  grok() {
    const at = path.join(process.env.GROK_HOME || path.join(home(), '.grok'), 'sessions');
    return newest(list(at).flatMap((d) => list(path.join(at, d)).map((id) => path.join(at, d, id, 'summary.json')))).map(([f, when]) => { const s = JSON.parse(readFileSync(f, 'utf8')); return { id: s.info.id, at: when, cwd: s.info.cwd, title: short(s.session_summary) }; });
  },
  kimi() {
    const at = process.env.KIMI_CODE_HOME || path.join(home(), '.kimi-code');
    const index = path.join(at, 'session_index.jsonl');
    if (!existsSync(index)) return [];
    return tail(index).split('\n').flatMap((l) => {
      try {
        const s = JSON.parse(l);
        return [{ id: s.sessionId, cwd: s.workDir, title: short(s.title), at: statSync(path.join(path.resolve(at, 'sessions', s.sessionDir), 'agents', 'main', 'wire.jsonl')).mtimeMs / 1000 }];
      } catch { return []; }
    });
  },
};

/** The latest chats of these AIs, newest first. */
export async function recent(tools) {
  const all = await Promise.all(tools.filter((t) => lists[t]).map(async (tool) => {
    try { return (await lists[tool]()).map((c) => ({ tool, ...c })); } catch { return []; } // one that changed its format hides only its own
  }));
  return all.flat().filter((c) => /^[\w-]{6,80}$/.test(c.id ?? '') && c.title && c.cwd && existsSync(c.cwd)).sort((a, b) => b.at - a.at)
    .filter((c, i, l) => l.findIndex((x) => x.tool === c.tool && x.cwd === c.cwd && x.title === c.title) === i).slice(0, 30); // of copies of one chat, the newest
}

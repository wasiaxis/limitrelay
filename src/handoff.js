// Writes what the next AI needs: the recent conversation from the tool's own session file, and the state of the folder.
// Nothing is committed, pushed or uploaded; the file stays on this computer.
import { used } from './counts.js';
import { execFile } from 'node:child_process';
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, readSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { withImages } from './previews.js';
import { save as checkpoint } from './checkpoint.js';
import { config, home, mainDir, readJson, stateDir, which } from './core.js';
import { appServer } from './providers/codex.js';
import { folder as profileFolder } from './profiles.js';
import { tail } from './recent.js';

export const slug = (cwd) => cwd.replace(/[^A-Za-z0-9]/g, '-');

function walk(dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) walk(full, out);
    else if (full.endsWith('.jsonl')) out.push(full);
  }
  return out;
}

const newest = (files) => files.map((f) => [f, statSync(f).mtimeMs / 1000]).sort((a, b) => b[1] - a[1]);

function events(file, last) {
  return (last ? tail(file, last) : readFileSync(file, 'utf8')).split('\n').flatMap((l) => { try { return [JSON.parse(l)]; } catch { return []; } });
}

const cut = (t, n) => (t.length > n ? `${t.slice(0, n)}…` : t);
// the start says what it was, the end how it went
const ends = (t, n) => (t.length > n ? `${t.slice(0, Math.floor(n / 3))}\n… (${t.length - n} characters left out) …\n${t.slice(-Math.ceil(n * 2 / 3))}` : t);
const textOf = (c) => (typeof c === 'string' ? c : (c ?? []).filter((b) => ['text', 'input_text', 'output_text'].includes(b?.type)).map((b) => b.text).join('\n'));
const clean = (t) => String(t ?? '').replace(/<(system-reminder|environment_context|command-[a-z-]+|local-command-[a-z-]+)>[\s\S]*?<\/\1>/g, '').replace(/<\/?pasted_content\b[^>]*>\n?/g, '').trim();

// ---- what was done, not only what was said ----
// A step is ['tool', what it was, { files, plan, out, bad }]; its result is added when it comes.

const words = (v) => (typeof v === 'string' ? v : Array.isArray(v) ? v.map(words).filter(Boolean).join('\n') : v && typeof v === 'object' ? words(v.text ?? v.content ?? v.output ?? v.result ?? '') : '');
const WRITES = /edit|write|patch|create|replace|update_file|insert/i;

/** One use of a tool, in a line. `input` is what the tool was given, as an object or as text. */
export function step(name, input) {
  let i = input;
  if (typeof i === 'string') { try { i = JSON.parse(i); } catch { /* plain text */ } }
  if (!i || typeof i !== 'object') return ['tool', `${name}: ${cut(String(i ?? '').trim(), 400)}`, { files: patched(String(i ?? '')) }];
  const file = i.file_path ?? i.filePath ?? i.path ?? i.target_file ?? i.notebook_path ?? i.absolute_path;
  const command = Array.isArray(i.command) ? i.command.join(' ') : i.command ?? i.cmd ?? i.CommandLine;
  const plan = [i.todos, i.plan, i.items].find((x) => Array.isArray(x) && x.some((t) => t && (t.status || t.completed !== undefined)));
  const asked = Array.isArray(i.questions) ? i.questions.map((q) => q?.question).filter((q) => typeof q === 'string').join(' ') : '';
  const about = plan ? 'plan updated' : asked ? asked : command ?? file ?? i.pattern ?? i.query ?? i.url ?? i.description ?? i.prompt ?? JSON.stringify(i);
  const edits = [i.input, i.patch, i.diff].filter((x) => typeof x === 'string').flatMap(patched);
  return ['tool', `${name}: ${cut(String(about).trim(), 400)}`, { files: [...(typeof file === 'string' && WRITES.test(name) ? [file] : []), ...edits], ...(plan ? { plan: plan.map((t) => ({ text: t.content ?? t.step ?? t.title ?? t.text ?? t.subject ?? '', status: t.status ?? (t.completed ? 'completed' : 'pending') })) } : {}) }];
}
const patched = (t) => [...t.matchAll(/^\*\*\* (?:Add|Update|Delete) File: (.+)$/gm)].map((m) => m[1].trim());

/** Steps waiting for their result, by id. */
function steps() {
  const open = new Map();
  return {
    begin(id, name, input) { const s = step(name, input); if (id) open.set(id, s); return s; },
    end(id, out, bad) { const s = open.get(id); if (s) { s[2].out = clean(words(out)); s[2].bad = Boolean(bad); } },
  };
}

function firstLine(file) {
  const fd = openSync(file, 'r');
  const buf = Buffer.alloc(262144);
  const n = readSync(fd, buf, 0, buf.length, 0);
  closeSync(fd);
  try { return JSON.parse(buf.toString('utf8', 0, n).split('\n')[0]); } catch { return null; }
}

/** Is this Claude chat open in the Claude phone app too? It notes that every little while in the chat itself. */
export function onPhone(file) {
  try { return readFileSync(file, 'utf8').trimEnd().split('\n').slice(-300).some((l) => l.includes('"type":"bridge-session"')); } catch { return false; }
}

/** Grok keeps each chat under sessions/<the folder, as in a web address>/<id>. */
const grokHome = () => path.join(process.env.GROK_HOME || path.join(home(), '.grok'), 'sessions');
const readers = {
  grok(cwd, since, account, chat) {
    const at = path.join(grokHome(), encodeURIComponent(cwd)); if (!existsSync(at)) return null;
    const all = newest(readdirSync(at).map((id) => path.join(at, id, 'chat_history.jsonl')).filter(existsSync)), hit = all.find(([f]) => chat && path.basename(path.dirname(f)) === chat) ?? all[0];
    if (!hit) return null;
    const did = steps(), told = (t) => clean(/<user_query>([\s\S]*?)<\/user_query>/.exec(t)?.[1] ?? (/^<(user_info|image_files|monitor-event)\b/.test(t) ? '' : t));
    const turns = events(hit[0]).flatMap((e) => {
      if (e.type === 'user') return e.synthetic_reason ? [] : [['user', (Array.isArray(e.content) ? e.content : [{ text: e.content }]).map((p) => told(String(p.text ?? ''))).filter(Boolean).join('\n')]];
      if (e.type === 'tool_result') { did.end(e.tool_call_id, e.content); return []; }
      if (e.type !== 'assistant') return [];
      const given = (a) => { try { return JSON.parse(a); } catch { return {}; } };
      return [['assistant', clean(textOf(e.content))], ...(e.tool_calls ?? []).map((c) => did.begin(c.id, c.name, given(c.arguments)))];
    });
    return { id: path.basename(path.dirname(hit[0])), mtime: hit[1], turns };
  },
  claude(cwd, since, account, chat, last) {
    const dir = path.join(mainDir('claude'), 'projects', slug(cwd));
    if (!existsSync(dir)) return null;
    // several chats can be open in one folder: the one of this window, when it is known
    const all = newest(readdirSync(dir).filter((f) => f.endsWith('.jsonl')).map((f) => path.join(dir, f)));
    const hit = all.find(([f]) => chat && path.basename(f, '.jsonl') === chat) ?? all[0];
    if (!hit) return null;
    const did = steps();
    const list = []; // the task list, kept with a tool of its own
    const turns = events(hit[0], last).filter((e) => (e.type === 'user' || e.type === 'assistant') && !e.isSidechain && !e.isMeta).flatMap((e) => {
      const parts = Array.isArray(e.message?.content) ? e.message.content : [];
      for (const b of parts) if (b?.type === 'tool_result') did.end(b.tool_use_id, b.content, b.is_error);
      return [e.type === 'user' && !e.isCompactSummary ? withImages(clean(textOf(e.message?.content)), parts) : [e.isCompactSummary ? 'summary' : e.type, clean(textOf(e.message?.content))], ...parts.filter((b) => b?.type === 'tool_use').map((b) => {
        const s = did.begin(b.id, b.name, b.input);
        if (b.name === 'TaskCreate') list.push({ text: b.input?.subject ?? '', status: 'pending', made: s });
        if (b.name === 'TaskUpdate') {
          const t = list.find((x) => /#(\d+)/.exec(x.made[2].out ?? '')?.[1] === String(b.input?.taskId));
          if (t && b.input.status) t.status = b.input.status;
        }
        if (/^Task(Create|Update)$/.test(b.name)) s[2].plan = list.filter((t) => t.status !== 'deleted').map(({ text, status }) => ({ text, status }));
        return s;
      })];
    });
    return { id: path.basename(hit[0], '.jsonl'), mtime: hit[1], turns, phone: last ? undefined : onPhone(hit[0]), part: Boolean(last) && statSync(hit[0]).size > last };
  },
  async codex(cwd) {
    // newer versions keep the conversation in a database of their own: ask Codex itself
    const exe = which('codex');
    const live = exe && await appServer(exe, process.env, async (call) => {
      const [t] = (await call('thread/list', { cwd, limit: 1, sortKey: 'updated_at' }))?.data ?? [];
      if (!t || t.cwd !== cwd) return null;
      const read = await call('thread/read', { threadId: t.id, includeTurns: true });
      const turns = (read?.thread.turns ?? []).flatMap((u) => u.items)
        .map((i) => {
          if (i.type === 'userMessage') return withImages(clean(textOf(i.content)), i.content);
          if (i.type === 'agentMessage') return ['assistant', clean(i.text)];
          if (i.type === 'plan') return ['assistant', `Plan:\n${clean(i.text)}`];
          const s = i.type === 'commandExecution' ? step('shell', { command: i.command }) : i.type === 'mcpToolCall' ? step(i.tool ?? 'tool', i.arguments) : i.type === 'fileChange' ? step('edit', (i.changes ?? []).map((c) => c.path).join(', ')) : null;
          if (s && i.type === 'fileChange') s[2].files = (i.changes ?? []).map((c) => c.path).filter(Boolean);
          if (s) { s[2].out = clean(words(i.aggregatedOutput ?? i.result ?? '')); s[2].bad = Boolean(i.exitCode) || i.status === 'failed'; }
          return s;
        }).filter(Boolean);
      return turns.length ? { id: t.id, mtime: t.updatedAt, turns } : null;
    });
    if (live) return live;
    for (const [file, mtime] of newest(walk(path.join(mainDir('codex'), 'sessions'))).slice(0, 200)) {
      const meta = firstLine(file)?.payload;
      if (meta?.cwd !== cwd) continue;
      const did = steps();
      const turns = events(file).map((e) => {
        const p = e.payload;
        if (e.type === 'compacted') return ['summary', clean(p?.message)];
        if (p?.type === 'message' && (p.role === 'user' || p.role === 'assistant')) return p.role === 'user' ? withImages(clean(textOf(p.content)), p.content) : [p.role, clean(textOf(p.content))];
        if (p?.type === 'function_call' || p?.type === 'custom_tool_call') return did.begin(p.call_id, p.name, p.arguments ?? p.input);
        if (p?.type === 'function_call_output' || p?.type === 'custom_tool_call_output') did.end(p.call_id, p.output);
        return null;
      }).filter((t) => t && !t[1].startsWith('# AGENTS.md'));
      return { id: meta.id ?? meta.session_id, mtime, turns };
    }
    return null;
  },
  antigravity(cwd, since) {
    const saved = readJson(path.join(stateDir(), 'agy-sessions.json'), {})[cwd];
    let file = saved && existsSync(saved) ? saved : null;
    if (!file && since) {
      const all = newest(walk(path.join(home(), '.gemini', 'antigravity-cli', 'brain')).filter((f) => /transcript[^/\\]*\.jsonl$/.test(f)));
      file = all[0]?.[1] >= since ? all[0][0] : null; // only one written during this run is surely ours
    }
    if (!file) return null;
    const did = steps(), wait = []; let n = 0;
    const plain = (v) => { if (typeof v !== 'string') return v; try { return JSON.parse(v); } catch { return v; } }; // its values are often written as JSON once more
    const turns = events(file).flatMap((e) => {
      if (e.type === 'USER_INPUT') return [['user', clean(/<USER_REQUEST>([\s\S]*?)<\/USER_REQUEST>/.exec(e.content ?? '')?.[1] ?? e.content)]]; // the rest of it is said by the program, not by you
      if (e.type !== 'PLANNER_RESPONSE') { if (wait.length && typeof e.content === 'string') did.end(wait.shift(), e.content.replace(/^(Created|Completed) At: .*\n/gm, ''), Number(e.exit_code) > 0); return []; }
      return [...(typeof e.content === 'string' ? [['assistant', clean(e.content)]] : []), ...(Array.isArray(e.tool_calls) ? e.tool_calls : []).map((t) => {
        const a = Object.fromEntries(Object.entries(t.args ?? {}).map(([k, v]) => [k, plain(v)])), asked = Array.isArray(a.questions) && a.questions.map((q) => q?.question).filter(Boolean).join(' '), file_ = a.TargetFile ?? a.AbsolutePath ?? a.Path; const id = `s${++n}`; wait.push(id);
        return did.begin(id, t.name, asked ? { description: asked } : { ...a, ...(typeof file_ === 'string' ? { file_path: file_ } : {}) });
      })];
    }).filter(([, t]) => t);
    return { id: null, mtime: statSync(file).mtimeMs / 1000, turns };
  },
  cursor(cwd) {
    // ~/.cursor/projects/<folder path with dashes>/agent-transcripts/<id>/<id>.jsonl
    const files = walk(path.join(home(), '.cursor', 'projects', slug(cwd).replace(/^-+/, ''), 'agent-transcripts'));
    const [hit] = newest(files);
    if (!hit) return null;
    const turns = events(hit[0]).filter((e) => e.role === 'user' || e.role === 'assistant')
      .flatMap((e) => [[e.role, clean(textOf(e.message?.content)).replace(/<\/?user_query>/g, '').trim()],
        ...(Array.isArray(e.message?.content) ? e.message.content : []).filter((b) => b?.type === 'tool_use').map((b) => step(b.name, b.input))]).filter(([, t]) => t);
    return { id: path.basename(hit[0], '.jsonl'), mtime: hit[1], turns };
  },
  copilot(cwd, since, account) {
    // <COPILOT_HOME>/session-state/<id>/workspace.yaml names the folder, events.jsonl holds the chat
    const at = path.join(account && account !== 'main' ? profileFolder('copilot', account) : process.env.COPILOT_HOME || path.join(home(), '.copilot'), 'session-state');
    if (!existsSync(at)) return null;
    const mine = readdirSync(at).filter((id) => {
      try { return /^cwd: (.*)$/m.exec(readFileSync(path.join(at, id, 'workspace.yaml'), 'utf8'))?.[1].replace(/^(["'])(.*)\1$/, '$2') === cwd; } catch { return false; }
    }).map((id) => path.join(at, id, 'events.jsonl')).filter(existsSync);
    const [hit] = newest(mine);
    if (!hit) return null;
    const did = steps();
    const turns = events(hit[0]).map((e) => {
      if (e.type === 'tool.execution_start') return did.begin(e.data?.toolCallId, e.data?.toolName, e.data?.arguments);
      if (e.type === 'tool.execution_complete') did.end(e.data?.toolCallId, e.data?.result ?? e.data?.error?.message, e.data?.success === false);
      return { 'user.message': 'user', 'assistant.message': 'assistant' }[e.type] ? [e.type.split('.')[0], clean(textOf(e.data?.content))] : null;
    }).filter(Boolean);
    return { id: path.basename(path.dirname(hit[0])), mtime: hit[1], turns };
  },
  qwen(cwd, since, account) {
    // <QWEN_HOME>/projects/<folder path with dashes>/chats/<id>.jsonl
    const at = account && account !== 'main' ? profileFolder('qwen', account) : process.env.QWEN_HOME || path.join(home(), '.qwen');
    const [hit] = newest(walk(path.join(at, 'projects', slug(process.platform === 'win32' ? cwd.toLowerCase() : cwd), 'chats')).filter(([f]) => !f.endsWith('.ledger.jsonl')));
    if (!hit) return null;
    const did = steps();
    const turns = events(hit[0]).filter((e) => ['user', 'assistant', 'tool_result'].includes(e.type)).flatMap((e) => {
      const parts = e.message?.parts ?? [];
      for (const { functionResponse: f } of parts) if (f) did.end(f.id ?? f.name, f.response, f.response?.error);
      return [...(e.type === 'tool_result' ? [] : [[e.type, clean(parts.filter((p) => typeof p.text === 'string' && !p.thought).map((p) => p.text).join('\n'))]]),
        ...parts.filter((p) => p.functionCall).map(({ functionCall: f }) => did.begin(f.id ?? f.name, f.name, f.args))];
    });
    return { id: path.basename(hit[0], '.jsonl'), mtime: hit[1], turns };
  },
  kimi(cwd, since, account) {
    // <KIMI_CODE_HOME>/session_index.jsonl says which folder a session belongs to; <session>/agents/main/wire.jsonl is the chat
    const at = account && account !== 'main' ? profileFolder('kimi', account) : process.env.KIMI_CODE_HOME || path.join(home(), '.kimi-code');
    const index = path.join(at, 'session_index.jsonl');
    if (!existsSync(index)) return null;
    const mine = new Map(events(index).filter((s) => s.workDir === cwd && s.sessionDir).map((s) => [path.join(path.resolve(at, 'sessions', s.sessionDir), 'agents', 'main', 'wire.jsonl'), s.sessionId]));
    const [hit] = newest([...mine.keys()].filter((f) => existsSync(f)));
    if (!hit) return null;
    const did = steps();
    const turns = [];
    const add = (who, text) => { if (text && !(turns.at(-1)?.[0] === who && turns.at(-1)[1] === text)) turns.push([who, text]); };
    for (const e of events(hit[0])) {
      const m = e.type === 'turn.prompt' ? { role: 'user', content: e.input, origin: e.origin } : e.type === 'context.append_message' ? e.message : null;
      if (m && ['user', 'assistant'].includes(m.role) && (!m.origin || m.origin.kind === 'user')) add(m.role, clean(textOf(m.content)));
      if (e.type !== 'context.append_loop_event') continue;
      const v = e.event ?? {};
      if (v.type === 'content.part' && v.part?.type === 'text') add('assistant', clean(v.part.text));
      if (v.type === 'tool.call') turns.push(did.begin(v.toolCallId, v.name, v.args ?? v.input ?? v.arguments));
      if (v.type === 'tool.result') did.end(v.toolCallId, v.result?.output, v.result?.isError);
    }
    return { id: hit && mine.get(hit[0]), mtime: hit[1], turns };
  },
  pi(cwd, since, account) {
    // <PI_CODING_AGENT_DIR>/sessions/--<folder path with dashes>--/<time>_<id>.jsonl
    const at = account && account !== 'main' ? profileFolder('pi', account) : process.env.PI_CODING_AGENT_DIR || path.join(home(), '.pi', 'agent');
    const [hit] = newest(walk(path.join(at, 'sessions', `--${cwd.replace(/^[/\\]/, '').replace(/[/\\:]/g, '-')}--`)));
    if (!hit) return null;
    const did = steps();
    const turns = events(hit[0]).flatMap((e) => {
      if (e.type === 'compaction') return [['summary', clean(e.summary)]];
      const m = e.type === 'message' ? e.message : null;
      if (m?.role === 'toolResult') did.end(m.toolCallId, m.content, m.isError);
      if (!['user', 'assistant'].includes(m?.role)) return [];
      return [[m.role, clean(textOf(m.content))], ...(Array.isArray(m.content) ? m.content : []).filter((b) => b?.type === 'toolCall').map((b) => did.begin(b.id, b.name, b.arguments))];
    });
    return { id: null, mtime: hit[1], turns };
  },
  async opencode(cwd, since, account, chat) {
    const db = path.join(account && account !== 'main' ? profileFolder('opencode', account) : process.env.XDG_DATA_HOME || path.join(home(), '.local', 'share'), 'opencode', 'opencode.db');
    const sqlite = existsSync(db) ? await import('node:sqlite').catch(() => null) : null; // needs Node 22.5+
    if (!sqlite) return null;
    const c = new sqlite.DatabaseSync(db, { readOnly: true });
    try {
      // the chat this window was opened with, when it was used since; else the newest one that is not a helper's
      const cols = c.prepare('pragma table_info(session_v2)').all().map((x) => x.name);
      const s = c.prepare(`select id, time_updated from session_v2 where directory = ?${cols.includes('parent_id') ? ' and parent_id is null' : ''} order by (id = ? and time_updated >= ?) desc, time_updated desc limit 1`).get(cwd, chat ?? '', (since ?? 0) * 1000);
      if (!s) return null;
      // newer versions keep what a reply is made of in a table of its own
      const parts = new Map();
      if (c.prepare("select 1 from sqlite_master where type = 'table' and name = 'session_part'").get()) {
        for (const p of c.prepare('select message_id, type, data from session_part where session_id = ? order by message_id, ordinal').all(s.id)) parts.set(p.message_id, [...(parts.get(p.message_id) ?? []), { type: p.type, ...JSON.parse(p.data) }]);
      }
      const turns = c.prepare("select id, type, data from session_message where session_id = ? and type in ('user','assistant','compaction') order by seq").all(s.id).flatMap((m) => {
        const d = JSON.parse(m.data);
        if (m.type === 'compaction') return [['summary', clean(d.summary)]];
        if (m.type === 'user') return [withImages(clean(d.text), d.files)];
        return (d.content?.length ? d.content : parts.get(m.id) ?? []).map((b) => {
          if (b?.type === 'text') return ['assistant', clean(b.text)];
          if (b?.type !== 'tool') return null;
          const s = step(b.name, b.state?.input);
          s[2].out = clean(words(b.state?.content ?? b.state?.error ?? ''));
          s[2].bad = b.state?.status === 'error' || Boolean(b.state?.metadata?.exit);
          return s;
        }).filter(Boolean);
      });
      return { id: s.id, mtime: s.time_updated / 1000, turns };
    } finally { c.close(); }
  },
};

/** Can the conversation of this AI be read? */
export const readable = (tool) => Boolean(readers[tool]);

/** The chat of a tool in a folder: `turns` is what was said, `log` also has the steps taken and earlier summaries.
 * `last` reads only that many bytes from the end, where a chat can be very long. */
export async function transcript(tool, cwd, since, account, chat, last) {
  try {
    const t = await readers[tool]?.(cwd, since, account, chat, last);
    if (!t) return null;
    const log = t.turns.filter(([, text]) => text);
    return { ...t, log, turns: log.filter(([who]) => who === 'user' || who === 'assistant') };
  } catch { return null; }
}

/** Keys and tokens must not travel to another provider inside the chat text. */
export const redact = (t) => t
  .replace(/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g, '[private key removed]')
  .replace(/\b(sk|rk|pk)-[A-Za-z0-9_-]{16,}|\bgh[pousr]_[A-Za-z0-9]{20,}|\bgithub_pat_[A-Za-z0-9_]{20,}|\bAKIA[0-9A-Z]{16}|\bAIza[0-9A-Za-z_-]{30,}|\bxox[abprs]-[A-Za-z0-9-]{10,}|\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]+/g, '[secret removed]')
  .replace(/\b((?:api[_-]?key|token|secret|password|passwd)["']?\s*[:=]\s*)["']?[^\s"']{8,}/gi, '$1[secret removed]');

// what git says is good to have, but nobody should wait long for it: in a very large folder it is left out
const git = (cwd, args) => new Promise((resolve) => { execFile('git', args, { cwd, encoding: 'utf8', timeout: 6000, maxBuffer: 1 << 26, windowsHide: true, env: { ...process.env, GIT_OPTIONAL_LOCKS: '0' } }, (error, out) => resolve(error ? '' : out.trim())); });
const SAVE_WITHIN = 10000;

const ROOM = 24000; // characters of conversation in the briefing: every AI can read that much in one go
const RULES = ['AGENTS.md', 'CLAUDE.md', 'GEMINI.md', 'QWEN.md', '.github/copilot-instructions.md', '.cursorrules'];
const quote = (t) => t.replace(/\n/g, '\n  ');

/** The conversation in order, newest kept in full: what does not fit is in the whole-conversation file. */
function story(log) {
  const lines = [];
  let room = ROOM;
  let at = log.length;
  for (; at > 0 && room > 0; at--) {
    const [who, text, more] = log[at - 1];
    if (who === 'summary') break; // everything before it is in the summary
    const late = log.length - at < 12;
    const line = who === 'moved' ? `_${text}_` : who === 'tool'
      ? `- *did* ${quote(text)}${more.out && (more.bad || late) ? `\n  ${more.bad ? 'failed' : 'result'}: ${quote(ends(more.out, late ? 1200 : 400))}` : ''}`
      : `**${who === 'user' ? 'User' : 'AI'}:** ${quote(ends(text, who === 'user' ? 4000 : late ? 4000 : 1200))}`;
    room -= line.length;
    lines.unshift(line);
  }
  return { lines, left: log.slice(0, at).filter(([who]) => who !== 'summary' && who !== 'moved').length };
}

// the first message after a move, and what was kept of the chat before it, so that a chat moved many times stays whole
const HANDED = /^I switched to you from .+?\. Read (.+?\.md) first, then continue my work/;
const ROLES = ['user', 'assistant', 'summary', 'tool', 'moved'];
function before(file) {
  if (path.dirname(path.resolve(file)) !== path.join(stateDir(), 'handoffs')) return null;
  const old = readJson(file.replace(/\.md$/, '.log.json'), null);
  return Array.isArray(old) ? old.filter((e) => Array.isArray(e) && ROLES.includes(e[0]) && typeof e[1] === 'string').map(([who, text, more]) => [who, text, more ?? {}]) : null;
}
/** `log` with the chat of the AIs before this one in front. `carried`: the handoff this AI was started with. */
function joined(log, carried) {
  let found = false;
  const all = log.flatMap((e) => {
    if (e[0] === 'tool' && /limitrelay[/\\]+handoffs[/\\]/.test(e[1])) return []; // only reading the briefing
    const old = e[0] === 'user' && before(HANDED.exec(e[1])?.[1] ?? '');
    if (!old) return [e];
    found = true;
    return old;
  });
  const whole = found || !carried ? all : [...(before(carried) ?? []), ...all];
  return whole.length > 6000 ? [whole.find(([who]) => who === 'user') ?? whole[0], ...whole.slice(-6000)] : whole;
}

export async function writeHandoff(from, to, cwd, { note, why = 'you asked', since, account, chat, carried } = {}) {
  used('relay');
  let t = await transcript(from, cwd, since, account, chat);
  if (carried && t && since && t.mtime < since) t = { log: [] }; // moved on before a word was said: that is an older chat
  const log = joined(t?.log ?? [], carried);
  const dir = path.join(stateDir(), 'handoffs');
  const file = path.join(dir, `${new Date().toISOString().replace(/[:.]/g, '-')}-${from}-to-${to}.md`);
  const whole = file.replace(/\.md$/, '.full.txt');

  const body = [`# Handoff: ${from} → ${to}`, `_${new Date().toLocaleString()} · why: ${why} · folder: ${cwd}_`, '',
    'You are taking over work in progress. Continue exactly where it stopped, as if you had done all of this yourself. Do not start again, redo finished work, or ask for what is written here.',
    'The steps below were taken by another AI: its tools may have other names than yours. Check a file before you change it.', ''];
  if (log.length) body.push(`The whole conversation, with every step and its result, is in \`${whole}\`. Search it when you need a detail that is not here.`, '');
  const rules = RULES.filter((f) => existsSync(path.join(cwd, f)));
  if (rules.length) body.push(`Follow this project's own rules: read ${rules.map((f) => `\`${f}\``).join(', ')} first.`, '');
  if (note) body.push('## Note from before the switch', note, '');

  const asked = log.filter(([who]) => who === 'user').map(([, text]) => text);
  const { lines, left } = story(log);
  const summary = log.findLast?.(([who]) => who === 'summary') ?? [...log].reverse().find(([who]) => who === 'summary');
  if (left && asked.length) body.push('## What was asked first', `> ${quote(ends(asked[0], 3000))}`, '');
  if (summary) body.push('## Summary of the earlier part, written by the AI itself', ends(summary[1], 12000), '');
  const plan = [...log].reverse().find(([who, , more]) => who === 'tool' && more.plan?.length)?.[2].plan;
  if (plan) body.push('## The plan and how far it is', ...plan.map((p) => `- [${p.status === 'completed' ? 'x' : ' '}] ${cut(p.text, 300)}${/progress/.test(p.status) ? '  ← in progress' : ''}`), '');
  const files = [...new Set(log.flatMap(([, , more]) => more?.files ?? []))].map((f) => (f.startsWith(cwd + path.sep) ? path.relative(cwd, f) : f));
  if (files.length) body.push('## Files changed in this chat', ...files.slice(-60).map((f) => `- ${f}`), '');
  if (lines.length) {
    body.push('## The conversation up to now (oldest first)');
    if (left) body.push(`_${left} earlier messages and steps are only in the whole conversation._`, '');
    body.push(...lines, '');
  }
  if (!t) body.push(`(${from}'s conversation could not be read; go by the folder state below and ask the user what was in progress.)`, '');
  for (const [title, asked_] of [['Uncommitted changes', git(cwd, ['status', '--short'])], ['Size of the changes', git(cwd, ['diff', '--stat', '--no-renames', 'HEAD'])], ['Recent commits', git(cwd, ['log', '-6', '--oneline'])]]) {
    const out = await asked_;
    if (out) body.push(`## ${title}`, '```', cut(out, 3000), '```', '');
  }
  const last = log.filter(([who]) => who !== 'moved').at(-1);
  if (last) body.push('## Where it stopped', last[0] === 'user' ? `The user's last message has not been answered yet: do it now.\n> ${quote(ends(last[1], 3000))}` : last[0] === 'tool' ? `In the middle of the work, after this step: ${quote(last[1])}\nLook at its result, then go on with what the user asked last:\n> ${quote(ends(asked.at(-1) ?? '', 3000))}` : 'After the last reply above. If it leaves work to do, do it; if everything is done, say so in a line and wait for the user.', '');
  const saved = config().checkpoint ? checkpoint(cwd, `before moving from ${from} to ${to}`, SAVE_WITHIN) : null;
  if (saved) body.push(`The files were saved before this move. To put them back: \`limitrelay checkpoint restore ${saved}\``, '');

  mkdirSync(dir, { recursive: true, mode: 0o700 });
  if (log.length) writeFileSync(whole, redact(log.map(([who, text, more]) => `=== ${who === 'tool' ? 'step' : who} ===\n${text}${more?.out ? `\n--- ${more.bad ? 'failed' : 'result'} ---\n${ends(more.out, 6000)}` : ''}\n`).join('\n')), { mode: 0o600 });
  if (log.length) {
    const kept = [...log, ['moved', `Up to here it was ${from}; from here on it is ${to}.`]].map(([who, text, more]) => [who, redact(text), ...(more ? [{ ...more, ...(more.out ? { out: redact(ends(more.out, 6000)) } : {}) }] : [])]);
    writeFileSync(file.replace(/\.md$/, '.log.json'), JSON.stringify(kept), { mode: 0o600 });
  }
  writeFileSync(file, redact(body.join('\n')) + '\n', { mode: 0o600 });
  for (const old of readdirSync(dir).filter((f) => f.endsWith('.md')).sort().slice(0, -20)) for (const f of [old, old.replace(/\.md$/, '.full.txt'), old.replace(/\.md$/, '.log.json')]) rmSync(path.join(dir, f), { force: true });
  return file;
}

export const prompt = (file, from) => `I switched to you from ${from}. Read ${file} first, then continue my work exactly where it stopped.`;

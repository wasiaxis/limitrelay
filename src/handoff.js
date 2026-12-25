// Writes what the next AI needs: the recent conversation from the tool's own session file, and the state of the folder.
// Nothing is committed, pushed or uploaded; the file stays on this computer.
import { used } from './counts.js';
import { execFileSync } from 'node:child_process';
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, readSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { save as checkpoint } from './checkpoint.js';
import { config, home, mainDir, readJson, stateDir, which } from './core.js';
import { appServer } from './providers/codex.js';
import { folder as profileFolder } from './profiles.js';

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

function events(file) {
  return readFileSync(file, 'utf8').split('\n').flatMap((l) => { try { return [JSON.parse(l)]; } catch { return []; } });
}

const textOf = (c) => (typeof c === 'string' ? c : (c ?? []).filter((b) => ['text', 'input_text', 'output_text'].includes(b?.type)).map((b) => b.text).join('\n'));
const clean = (t) => String(t ?? '').replace(/<(system-reminder|environment_context|command-[a-z-]+|local-command-[a-z-]+)>[\s\S]*?<\/\1>/g, '').trim();

function firstLine(file) {
  const fd = openSync(file, 'r');
  const buf = Buffer.alloc(262144);
  const n = readSync(fd, buf, 0, buf.length, 0);
  closeSync(fd);
  try { return JSON.parse(buf.toString('utf8', 0, n).split('\n')[0]); } catch { return null; }
}

const readers = {
  claude(cwd) {
    const dir = path.join(mainDir('claude'), 'projects', slug(cwd));
    if (!existsSync(dir)) return null;
    const [hit] = newest(readdirSync(dir).filter((f) => f.endsWith('.jsonl')).map((f) => path.join(dir, f)));
    if (!hit) return null;
    const turns = events(hit[0]).filter((e) => (e.type === 'user' || e.type === 'assistant') && !e.isSidechain && !e.isMeta)
      .map((e) => [e.type, clean(textOf(e.message?.content))]);
    return { id: path.basename(hit[0], '.jsonl'), mtime: hit[1], turns };
  },
  async codex(cwd) {
    // newer versions keep the conversation in a database of their own: ask Codex itself
    const exe = which('codex');
    const live = exe && await appServer(exe, process.env, async (call) => {
      const [t] = (await call('thread/list', { cwd, limit: 1, sortKey: 'updated_at' }))?.data ?? [];
      if (!t || t.cwd !== cwd) return null;
      const read = await call('thread/read', { threadId: t.id, includeTurns: true });
      const turns = (read?.thread.turns ?? []).flatMap((u) => u.items)
        .map((i) => (i.type === 'userMessage' ? ['user', clean(textOf(i.content))] : i.type === 'agentMessage' ? ['assistant', clean(i.text)] : null)).filter(Boolean);
      return turns.length ? { id: t.id, mtime: t.updatedAt, turns } : null;
    });
    if (live) return live;
    for (const [file, mtime] of newest(walk(path.join(mainDir('codex'), 'sessions'))).slice(0, 200)) {
      const meta = firstLine(file)?.payload;
      if (meta?.cwd !== cwd) continue;
      const turns = events(file).map((e) => e.payload).filter((p) => p?.type === 'message' && (p.role === 'user' || p.role === 'assistant'))
        .map((p) => [p.role, clean(textOf(p.content))]).filter(([, t]) => !t.startsWith('# AGENTS.md'));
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
    const turns = events(file).map((e) => (e.type === 'USER_INPUT' ? ['user', clean(e.content)] : e.type === 'PLANNER_RESPONSE' && typeof e.content === 'string' ? ['assistant', clean(e.content)] : null)).filter(Boolean);
    return { id: null, mtime: statSync(file).mtimeMs / 1000, turns };
  },
  cursor(cwd) {
    // ~/.cursor/projects/<folder path with dashes>/agent-transcripts/<id>/<id>.jsonl
    const files = walk(path.join(home(), '.cursor', 'projects', slug(cwd).replace(/^-+/, ''), 'agent-transcripts'));
    const [hit] = newest(files);
    if (!hit) return null;
    const turns = events(hit[0]).filter((e) => e.role === 'user' || e.role === 'assistant')
      .map((e) => [e.role, clean(textOf(e.message?.content)).replace(/<\/?user_query>/g, '').trim()]).filter(([, t]) => t);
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
    const turns = events(hit[0]).map((e) => ({ 'user.message': 'user', 'assistant.message': 'assistant' }[e.type] ? [e.type.split('.')[0], clean(textOf(e.data?.content))] : null)).filter(Boolean);
    return { id: path.basename(path.dirname(hit[0])), mtime: hit[1], turns };
  },
  qwen(cwd, since, account) {
    // <QWEN_HOME>/projects/<folder path with dashes>/chats/<id>.jsonl
    const at = account && account !== 'main' ? profileFolder('qwen', account) : process.env.QWEN_HOME || path.join(home(), '.qwen');
    const [hit] = newest(walk(path.join(at, 'projects', slug(process.platform === 'win32' ? cwd.toLowerCase() : cwd), 'chats')).filter(([f]) => !f.endsWith('.ledger.jsonl')));
    if (!hit) return null;
    const turns = events(hit[0]).filter((e) => e.type === 'user' || e.type === 'assistant')
      .map((e) => [e.type, clean((e.message?.parts ?? []).filter((p) => typeof p.text === 'string' && !p.thought).map((p) => p.text).join('\n'))]);
    return { id: path.basename(hit[0], '.jsonl'), mtime: hit[1], turns };
  },
  pi(cwd, since, account) {
    // <PI_CODING_AGENT_DIR>/sessions/--<folder path with dashes>--/<time>_<id>.jsonl
    const at = account && account !== 'main' ? profileFolder('pi', account) : process.env.PI_CODING_AGENT_DIR || path.join(home(), '.pi', 'agent');
    const [hit] = newest(walk(path.join(at, 'sessions', `--${cwd.replace(/^[/\\]/, '').replace(/[/\\:]/g, '-')}--`)));
    if (!hit) return null;
    const turns = events(hit[0]).filter((e) => e.type === 'message' && ['user', 'assistant'].includes(e.message?.role)).map((e) => [e.message.role, clean(textOf(e.message.content))]);
    return { id: null, mtime: hit[1], turns };
  },
  async opencode(cwd, since, account) {
    const db = path.join(account && account !== 'main' ? profileFolder('opencode', account) : process.env.XDG_DATA_HOME || path.join(home(), '.local', 'share'), 'opencode', 'opencode.db');
    const sqlite = existsSync(db) ? await import('node:sqlite').catch(() => null) : null; // needs Node 22.5+
    if (!sqlite) return null;
    const c = new sqlite.DatabaseSync(db, { readOnly: true });
    try {
      const s = c.prepare('select id, time_updated from session_v2 where directory = ? order by time_updated desc limit 1').get(cwd);
      if (!s) return null;
      const turns = c.prepare("select type, data from session_message where session_id = ? and type in ('user','assistant') order by seq").all(s.id)
        .map((m) => { const d = JSON.parse(m.data); return [m.type, clean(m.type === 'user' ? d.text : textOf(d.content))]; });
      return { id: s.id, mtime: s.time_updated / 1000, turns };
    } finally { c.close(); }
  },
};

export async function transcript(tool, cwd, since, account) {
  try {
    const t = await readers[tool]?.(cwd, since, account);
    return t ? { ...t, turns: t.turns.filter(([, text]) => text) } : null;
  } catch { return null; }
}

/** Keys and tokens must not travel to another provider inside the chat text. */
export const redact = (t) => t
  .replace(/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g, '[private key removed]')
  .replace(/\b(sk|rk|pk)-[A-Za-z0-9_-]{16,}|\bgh[pousr]_[A-Za-z0-9]{20,}|\bgithub_pat_[A-Za-z0-9_]{20,}|\bAKIA[0-9A-Z]{16}|\bAIza[0-9A-Za-z_-]{30,}|\bxox[abprs]-[A-Za-z0-9-]{10,}|\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]+/g, '[secret removed]')
  .replace(/\b((?:api[_-]?key|token|secret|password|passwd)["']?\s*[:=]\s*)["']?[^\s"']{8,}/gi, '$1[secret removed]');

const git = (cwd, args) => {
  try { return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 15000 }).trim(); } catch { return ''; }
};
const cut = (t, n) => (t.length > n ? `${t.slice(0, n)}…` : t);

export async function writeHandoff(from, to, cwd, { note, why = 'you asked', since, account } = {}) {
  used('relay');
  const t = await transcript(from, cwd, since, account);
  const users = t?.turns.filter(([r]) => r === 'user').slice(-14) ?? [];
  const replies = t?.turns.filter(([r]) => r === 'assistant').slice(-4) ?? [];
  const body = [`# Handoff: ${from} → ${to}`, `_${new Date().toLocaleString()} · why: ${why} · folder: ${cwd}_`, '',
    'Continue exactly where this stopped. Do not redo finished work or ask for what is written here.', ''];
  if (note) body.push('## Note from before the switch', note, '');
  if (users.length) body.push("## The user's recent messages (oldest first)", ...users.map(([, x]) => `- ${cut(x, 700).replace(/\n/g, ' ')}`), '');
  if (replies.length) body.push('## Last replies', ...replies.map(([, x]) => `> ${cut(x, 1500).replace(/\n/g, '\n> ')}\n`));
  if (!t) body.push(`(${from}'s conversation could not be read; go by the folder state below and ask the user what was in progress.)`, '');
  for (const [title, args] of [['Uncommitted changes', ['status', '--short']], ['Size of the changes', ['diff', '--stat', 'HEAD']], ['Recent commits', ['log', '-6', '--oneline']]]) {
    const out = git(cwd, args);
    if (out) body.push(`## ${title}`, '```', cut(out, 3000), '```', '');
  }
  const saved = config().checkpoint ? checkpoint(cwd, `before moving from ${from} to ${to}`) : null;
  if (saved) body.push(`The files were saved before this move. To put them back: \`limitrelay checkpoint restore ${saved}\``, '');
  const dir = path.join(stateDir(), 'handoffs');
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const file = path.join(dir, `${new Date().toISOString().replace(/[:.]/g, '-')}-${from}-to-${to}.md`);
  writeFileSync(file, redact(body.join('\n')) + '\n', { mode: 0o600 });
  for (const old of readdirSync(dir).sort().slice(0, -20)) rmSync(path.join(dir, old), { force: true });
  return file;
}

export const prompt = (file, from) => `I switched to you from ${from}. Read ${file} first, then continue my work exactly where it stopped.`;

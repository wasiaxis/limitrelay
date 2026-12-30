// The apps (MCP servers) of every AI on this computer in one place: seen, added, checked, signed in to and taken away.
// Each AI keeps its own list in its own file, and those files stay the only place: nothing of it is copied elsewhere, and no key is ever shown.
import { existsSync, mkdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import * as accounts from './accounts.js';
import { config, home, mainDir, readJson, start, stateDir, which, writeJson } from './core.js';
import { TOOLS, installed, python } from './run.js';
import { VERSION } from './ui.js';

const oops = (m) => Object.assign(new Error(m), { code: 409 });
const NAME = /^[A-Za-z0-9][\w-]{0,59}$/;
/** A name that every AI takes: small letters, digits and hyphens. */
export const slug = (t) => String(t).normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50);
export const CATALOG = readJson(new URL('./apps.json', import.meta.url), []);
const bare = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null && !(typeof v === 'object' && !Array.isArray(v) && !Object.keys(v).length)));

// ---- the files ----
/** Written whole or not at all. A file that is linked (the accounts of Codex share one) stays linked. */
export function put(file, text) {
  mkdirSync(path.dirname(file), { recursive: true }); let at = file, mode = 0o600, links = 1;
  try { at = realpathSync(file); const s = statSync(at); mode = s.mode & 0o777; links = s.nlink; } catch { /* a new one */ }
  if (links > 1) return writeFileSync(at, text);
  const tmp = `${at}.${process.pid}.tmp`; writeFileSync(tmp, text, { mode }); try { renameSync(tmp, at); } catch (e) { rmSync(tmp, { force: true }); throw e; }
}
function open(file) {
  let text; try { text = readFileSync(file, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return { data: {}, tab: 2 }; throw oops(`${path.basename(file)} cannot be read.`); }
  if (!text.trim()) return { data: {}, tab: 2 };
  try { return { data: JSON.parse(text), tab: /^\{\s*\n([ \t]+)/.exec(text)?.[1] ?? 2 }; } catch { throw oops(`${file.replace(home(), '~')} has comments or a mistake in it, so LimitRelay leaves it as it is. Change it by hand.`); }
}
const map = (o) => (o && typeof o === 'object' && !Array.isArray(o) ? o : {});
/** From any of their spellings to one: { url, headers } or { command, args, env }. */
function plain(e) {
  if (!e || typeof e !== 'object') return null; const url = e.url ?? e.httpUrl ?? e.serverUrl, off = e.enabled === false || e.disabled === true;
  if (typeof url === 'string') return { url, headers: map(e.headers ?? e.http_headers), sse: e.type === 'sse' || undefined, off };
  const [command, ...rest] = Array.isArray(e.command) ? e.command : [e.command]; if (typeof command !== 'string') return null;
  return { command, args: [...rest, ...(Array.isArray(e.args) ? e.args : [])].map(String), env: map(e.env ?? e.environment), off };
}
/** An AI whose list is a part of a JSON file. */
const json = (file, key, write) => ({
  file, read: () => { let d; try { d = open(file()).data; } catch { return {}; } return Object.fromEntries(Object.entries(map(d[key])).map(([n, e]) => [n, plain(e)]).filter(([, e]) => e)); },
  set(name, as) { const { data, tab } = open(file()); const all = { ...map(data[key]) }; if (as) all[name] = bare(write(as)); else delete all[name]; data[key] = all; put(file(), `${JSON.stringify(data, null, tab)}\n`); },
});
const under = (...p) => () => path.join(home(), ...p);

// ---- Codex keeps it in TOML: only our own sections are ever touched ----
const HEAD = /^\s*\[\[?\s*([^\]]+?)\s*\]\]?\s*(#.*)?$/;
const whose = (line) => { const h = HEAD.exec(line)?.[1]; if (h === undefined) return undefined; const m = /^mcp_servers\s*\.\s*(?:"((?:[^"\\]|\\.)*)"|'([^']*)'|([\w-]+))\s*(?:\.\s*([\w-]+)\s*)?$/.exec(h); return m ? [m[1] ?? m[2] ?? m[3], m[4] ?? ''] : null; };
function value(t) {
  const s = t.trim(); if (/^(true|false)/.test(s)) return s.startsWith('true');
  if (s[0] === '"') { const m = /^"(?:[^"\\]|\\.)*"/.exec(s); try { return JSON.parse(m[0]); } catch { return ''; } } if (s[0] === "'") return /^'([^']*)'/.exec(s)?.[1] ?? '';
  if (s[0] === '[') return [...s.matchAll(/"(?:[^"\\]|\\.)*"|'[^']*'/g)].map((m) => value(m[0]));
  if (s[0] === '{') return Object.fromEntries([...s.matchAll(/(?:"((?:[^"\\]|\\.)*)"|([\w-]+))\s*=\s*("(?:[^"\\]|\\.)*"|'[^']*')/g)].map((m) => [m[1] ?? m[2], value(m[3])]));
  return s;
}
export const toml = {
  read(text) {
    const all = {}; let at = null, held = '';
    for (const line of text.split(/\r?\n/)) {
      if (!held) { const w = whose(line); if (w !== undefined) { at = w; if (w) all[w[0]] ??= {}; continue; } }
      if (!at) continue; const whole = held ? `${held}\n${line}` : line; if (/=\s*\[/.test(whole) && !/\]\s*(#.*)?$/.test(whole)) { held = whole; continue; } held = '';
      const m = /^\s*(?:"((?:[^"\\]|\\.)*)"|([\w-]+))\s*=\s*([\s\S]+)$/.exec(whole); if (!m) continue;
      const into = at[1] ? (all[at[0]][at[1]] ??= {}) : all[at[0]]; if (typeof into === 'object') into[m[1] ?? m[2]] = value(m[3]);
    }
    return all;
  },
  without(text, name) {
    let mine = false, held = false; return text.split('\n').filter((line) => {
      if (!held) { const w = whose(line.replace(/\r$/, '')); if (w !== undefined) mine = w?.[0] === name; } if (mine && /=\s*\[[^\]]*$/.test(line)) held = true; else if (held && /\]\s*(#.*)?\r?$/.test(line)) { held = false; return !mine; } return !mine;
    }).join('\n').replace(/\n{3,}/g, '\n\n');
  },
  part(name, as) {
    const q = JSON.stringify, id = /^[\w-]+$/.test(name) ? name : q(name), rows = [`[mcp_servers.${id}]`, ...(as.url ? [`url = ${q(as.url)}`] : [`command = ${q(as.command)}`, `args = [${(as.args ?? []).map((a) => q(a)).join(', ')}]`])];
    const more = as.url ? ['http_headers', as.headers] : ['env', as.env]; if (Object.keys(more[1] ?? {}).length) rows.push('', `[mcp_servers.${id}.${more[0]}]`, ...Object.entries(more[1]).map(([k, v]) => `${q(k)} = ${q(String(v))}`)); return rows.join('\n');
  },
};
const codexFile = () => path.join(mainDir('codex'), 'config.toml'), textOf = (f) => { try { return readFileSync(f, 'utf8'); } catch { return ''; } };

// ---- Claude Code writes its file all the time, so it is asked to do it itself, once for each account ----
const claudeFile = (name = 'main') => path.join(name === 'main' ? (process.env.CLAUDE_CONFIG_DIR && mainDir('claude') === process.env.CLAUDE_CONFIG_DIR ? mainDir('claude') : home()) : accounts.folder('claude', name), '.claude.json');
const clean = (env) => { for (const k of Object.keys(env)) if (/^(LIMITRELAY_(SUPERVISOR|TOOL|ACCOUNT|LINE)|CLAUDECODE|CLAUDE_CODE_\w+)$/.test(k) && k !== 'CLAUDE_CODE_OAUTH_TOKEN') delete env[k]; return env; };
function told(exe, args, { env = process.env, input = '', ms = 30000, tty = false } = {}) {
  return new Promise((resolve) => {
    if (tty) { const py = process.platform !== 'win32' && python(); if (py) { args = ['-c', 'import pty,sys;sys.exit(1 if pty.spawn(sys.argv[1:]) else 0)', which(exe) ?? exe, ...args]; exe = py; } else if (process.platform === 'win32') { args = ['/c', 'start', '/wait', 'LimitRelay', exe, ...args]; exe = 'cmd'; } }
    let out = ''; const child = start(which(exe) ?? exe, args, { env, stdio: ['pipe', 'pipe', 'pipe'] }), late = setTimeout(() => child.kill(), ms);
    for (const s of [child.stdout, child.stderr]) s.setEncoding('utf8').on('data', (d) => { out = (out + d).slice(-4000); });
    child.stdin.on('error', () => {}); if (!tty) child.stdin.end(input); child.on('error', () => { clearTimeout(late); resolve({ ok: false, out }); }); child.on('close', (c) => { clearTimeout(late); resolve({ ok: c === 0, out }); });
  });
}
const claudeAs = (as) => bare(as.url ? { type: as.sse ? 'sse' : 'http', url: as.url, headers: as.headers } : { type: 'stdio', command: as.command, args: as.args ?? [], env: as.env });
async function claudeSet(name, as) {
  await Promise.all(accounts.names('claude').map(async (a) => {
    const file = claudeFile(a), has = () => map(readJson(file, {}).mcpServers)[name]; if (!as && !has()) return; if (a !== 'main' && !existsSync(file)) return; const env = clean(accounts.env('claude', a));
    if (has()) await told('claude', ['mcp', 'remove', '-s', 'user', name], { env });
    if (as) await told('claude', ['mcp', 'add-json', '-s', 'user', name, '-'], { env, input: JSON.stringify(claudeAs(as)) });
    if (Boolean(has()) === Boolean(as)) return;
    const { data, tab } = open(file); data.mcpServers = { ...map(data.mcpServers) }; if (as) data.mcpServers[name] = claudeAs(as); else delete data.mcpServers[name]; put(file, JSON.stringify(data, null, tab)); // an older Claude Code
  }));
}
const openFile = () => { const dir = path.join(process.env.XDG_CONFIG_HOME || path.join(home(), '.config'), 'opencode'), all = ['opencode.json', 'opencode.jsonc'].map((f) => path.join(dir, f)).filter(existsSync); return all.find((f) => readJson(f, {}).mcp) ?? all[0] ?? path.join(dir, 'opencode.json'); };
const nested = (m) => m.servers && typeof m.servers === 'object' && !m.servers.type; // its version 2 keeps them one step deeper

const AIS = {
  claude: { login: (n) => ['claude', ['mcp', 'login', n]], file: claudeFile, set: claudeSet,
    read: () => Object.assign({}, ...accounts.names('claude').filter((a) => a !== accounts.selected('claude')).concat(accounts.selected('claude')).map((a) => Object.fromEntries(Object.entries(map(readJson(claudeFile(a), {}).mcpServers)).map(([n, e]) => [n, plain(e)]).filter(([, e]) => e)))) },
  codex: { login: (n) => ['codex', ['mcp', 'login', n]], file: codexFile,
    read: () => Object.fromEntries(Object.entries(toml.read(textOf(codexFile()))).map(([n, e]) => [n, plain(e)]).filter(([, e]) => e)),
    set(name, as) { const was = textOf(codexFile()), rest = toml.without(was, name).replace(/\s+$/, ''), text = `${rest}${as ? `${rest ? '\n\n' : ''}${toml.part(name, as)}` : ''}\n`, now_ = toml.read(text), then = toml.read(was); delete now_[name]; delete then[name]; if (JSON.stringify(now_) !== JSON.stringify(then)) throw oops('The settings of Codex are written in a way LimitRelay does not know, so they stay as they are.'); put(codexFile(), text); } },
  antigravity: { ...json(under('.gemini', 'config', 'mcp_config.json'), 'mcpServers', (a) => (a.url ? { serverUrl: a.url, headers: a.headers } : { command: a.command, args: a.args, env: a.env })) },
  opencode: { login: (n) => ['opencode', ['mcp', 'auth', n]], file: openFile,
    read: () => { const m = map(readJson(openFile(), {}).mcp), { servers, ...flat } = nested(m) ? m : { ...m, servers: undefined }; return Object.fromEntries(Object.entries({ ...flat, ...servers }).map(([n, e]) => [n, plain(e)]).filter(([, e]) => e)); },
    set(name, as) { const { data, tab } = open(openFile()), m = { ...map(data.mcp) }; const v2 = nested(m); delete m[name]; const e = as && bare(as.url ? { type: 'remote', url: as.url, headers: as.headers, enabled: v2 ? undefined : true } : { type: 'local', command: [as.command, ...(as.args ?? [])], environment: as.env, enabled: v2 ? undefined : true });
      if (v2) { m.servers = { ...m.servers }; delete m.servers[name]; if (e) m.servers[name] = e; } else if (e) m[name] = e; data.mcp = m; put(openFile(), `${JSON.stringify(data, null, tab)}\n`); } },
  copilot: { ...json(under('.copilot', 'mcp-config.json'), 'mcpServers', (a) => (a.url ? { type: a.sse ? 'sse' : 'http', url: a.url, headers: a.headers, tools: ['*'] } : { type: 'local', command: a.command, args: a.args, env: a.env, tools: ['*'] })) },
  cursor: { login: (n) => ['cursor-agent', ['mcp', 'login', n]], ...json(under('.cursor', 'mcp.json'), 'mcpServers', (a) => (a.url ? { url: a.url, headers: a.headers } : { command: a.command, args: a.args, env: a.env })) },
  qwen: { ...json(under('.qwen', 'settings.json'), 'mcpServers', (a) => (a.url ? { httpUrl: a.url, headers: a.headers } : { command: a.command, args: a.args, env: a.env })) },
  gemini: { ...json(under('.gemini', 'settings.json'), 'mcpServers', (a) => (a.url ? { httpUrl: a.url, headers: a.headers } : { command: a.command, args: a.args, env: a.env })) },
};
/** The AIs on this computer that can use apps. */
export const ais = () => installed().filter((t) => AIS[t]).map((id) => ({ id, name: TOOLS[id].name }));

// ---- what there is ----
const PRIVATE = /^(limitrelay(-.*)?|lr)$/; // the footer of LimitRelay itself is no app
const found = () => { const all = new Map(); for (const { id } of ais()) { let own = {}; try { own = AIS[id].read(); } catch { /* cannot be read now */ } for (const [n, e] of Object.entries(own)) { if (PRIVATE.test(n)) continue; if (!all.has(n)) all.set(n, {}); all.get(n)[id] = e; } } return all; };
const best = (by) => Object.values(by).find((e) => !e.off) ?? Object.values(by)[0];
const host = (u) => { try { return new URL(u).host.replace(/^www\./, ''); } catch { return 'an address'; } };
const known = (name, as) => CATALOG.find((c) => (c.url && as.url && host(c.url) === host(as.url)) || (c.command && as.args?.some((a) => a === c.args.at(-1)))) ?? CATALOG.find((c) => c.id === name.toLowerCase());
const card = (name, by) => { const as = best(by), k = known(name, as); return { name, title: k?.name ?? name, about: k?.about ?? '', kind: as.url ? 'web' : 'program', where: as.url ? host(as.url) : [path.basename(as.command), ...as.args.filter((a) => /^@?[\w./-]+(@[\w.-]+)?$/.test(a) && !a.startsWith('-')).slice(0, 1).map((a) => (path.isAbsolute(a) ? path.basename(a) : a))].join(' '), key: Boolean(Object.keys(as.headers ?? as.env ?? {}).length), on: Object.keys(by).filter((k_) => !by[k_].off), asleep: Object.keys(by).filter((k_) => by[k_].off) }; };
/** Everything for the screen. Never a key, a header or a whole command. */
export function shown() {
  const all = found(), mine = [...all].map(([n, by]) => card(n, by)).sort((a, b) => a.title.localeCompare(b.title)), used = new Set([...all].map(([n, by]) => known(n, best(by))?.id));
  const through = [...new Set((readJson(claudeFile(), {}).claudeAiMcpEverConnected ?? []).map((n) => String(n).replace(/^claude\.ai /, '')))].sort();
  return { ais: ais(), apps: mine, more: CATALOG.filter((c) => !used.has(c.id)).map(({ id, name, about, kind, key, open: free, command }) => ({ id, name, about, kind, key, free: Boolean(free), program: Boolean(command) })), through, signs: Object.keys(AIS).filter((k) => AIS[k].login) };
}

// ---- changing it ----
const one = (name) => { const by = found().get(name); if (!by) throw oops('This app is not there any more.'); return by; };
/** What somebody typed, checked: an address on the internet (or on this computer), or a program. */
export function meant({ url, command, key, keyName, env }) {
  if (url) {
    let u; try { u = new URL(String(url).trim()); } catch { throw oops('This is not an address. It begins with https://'); }
    const here = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(u.hostname); if (u.protocol !== 'https:' && !(here && u.protocol === 'http:')) throw oops('The address has to begin with https://'); if (u.username || u.password) throw oops('Put the key in its own field, not in the address.');
    const k = String(key ?? '').trim(); if (/[\r\n]/.test(k)) throw oops('The key has to be one line.'); const h = String(keyName ?? '').trim() || 'Authorization'; if (!/^[\w-]{1,60}$/.test(h)) throw oops('This header name cannot be used.');
    return { url: u.href, headers: k ? { [h]: h === 'Authorization' && !/^\w+ /.test(k) ? `Bearer ${k}` : k } : {} };
  }
  const words = Array.isArray(command) ? command.map(String) : [...String(command ?? '').matchAll(/"((?:[^"\\]|\\.)*)"|'([^']*)'|(\S+)/g)].map((m) => (m[1] !== undefined ? m[1].replace(/\\(["\\])/g, '$1') : m[2] ?? m[3]));
  if (!words[0]) throw oops('Give an address or a command.'); const vars = map(env); if (Object.keys(vars).some((k) => !/^[A-Za-z_]\w*$/.test(k))) throw oops('A variable has a name that cannot be used.');
  return { command: words[0], args: words.slice(1), env: Object.fromEntries(Object.entries(vars).map(([k, v]) => [k, String(v)])) };
}
const shimmed = (as) => (process.platform === 'win32' && /^(npx|npm|uvx|pnpm|yarn|bunx)$/i.test(as.command ?? '') ? { ...as, command: 'cmd', args: ['/c', as.command, ...as.args] } : as);
async function give(name, as, ids) {
  const failed = []; for (const id of ids) try { await AIS[id].set(name, as); } catch (e) { failed.push(`${ais().find((a) => a.id === id)?.name ?? id}: ${e.message}`); }
  if (failed.length === ids.length && ids.length) throw oops(failed[0]); return failed;
}
let turn = Promise.resolve(); const queued = (f) => { const r = turn.then(f); turn = r.catch(() => {}); return r; }; // one change after the other
export const add = (given) => queued(async () => {
  const c = given.id && CATALOG.find((x) => x.id === given.id), name = c ? c.id : NAME.test(String(given.name ?? '')) ? String(given.name) : slug(given.name ?? ''); if (!name) throw oops('Give it a short name in English letters, such as my-notes.');
  if (PRIVATE.test(name)) throw oops('Choose another name.'); if (found().has(name)) throw oops(`There is already an app called ${name}.`); if (c?.key && !String(given.key ?? '').trim()) throw oops(`${c.name} needs a ${c.key.label.toLowerCase()}.`);
  const as = shimmed(meant(c ? { url: c.url, command: c.command && [c.command, ...c.args], key: c.key && given.key } : given)), have = ais().map((a) => a.id), ids = Array.isArray(given.ais) && given.ais.length ? have.filter((i) => given.ais.includes(i)) : have;
  if (!ids.length) throw oops('No AI that can use apps was found on this computer.'); return { name, failed: await give(name, as, ids) };
});
export const turnFor = (name, ai, on) => queued(async () => { const by = one(name); if (!ais().some((a) => a.id === ai)) throw oops('This AI is not on this computer.'); if (!on && by[ai] && Object.keys(by).length === 1) throw oops('It is only in this AI. Use Disconnect to take it away.'); await give(name, on ? best(by) : null, [ai]); });
let gone = null; // the one taken away last, for ten minutes, in memory only
export const drop = (name) => queued(async () => { const by = one(name); signing.delete(name); noted(name); gone = { name, by, at: Date.now() }; return { failed: await give(name, null, Object.keys(by)) }; });
export const back = () => queued(async () => { if (!gone || Date.now() - gone.at > 600000) throw oops('It is too late to bring it back. Add it again.'); const { name, by } = gone; if (found().has(name)) throw oops('There is an app with this name again.'); for (const [id, as] of Object.entries(by)) await give(name, as, [id]); gone = null; return { name }; });

// ---- does it answer? ----
const HELLO = { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'LimitRelay', version: VERSION } };
const filled = (t) => String(t).replace(/\$\{(?:env:)?(\w+)(?::-([^}]*))?\}/g, (_, n, d) => process.env[n] ?? d ?? '');
async function askWeb(as) {
  const base = { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', ...Object.fromEntries(Object.entries(as.headers ?? {}).map(([k, v]) => [k, filled(v)])) }; let session;
  const post = async (body) => fetch(filled(as.url), { method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(15000), headers: { ...base, ...(session ? { 'Mcp-Session-Id': session, 'MCP-Protocol-Version': HELLO.protocolVersion } : {}) }, body: JSON.stringify({ jsonrpc: '2.0', ...body }) });
  const says = async (r, id) => { let got = ''; const d = new TextDecoder(), web = r.body.getReader(); for (;;) { const { value: v, done } = await web.read(); if (v) got += d.decode(v, { stream: true }); if (got.length > 4e6) break; for (const l of /event-stream/.test(r.headers.get('content-type') ?? '') ? got.split('\n').filter((x) => x.startsWith('data:')).map((x) => x.slice(5)) : done ? [got] : []) try { const m = JSON.parse(l); if (m.id === id) { web.cancel().catch(() => {}); return m; } } catch { /* not whole yet */ } if (done) break; } return null; };
  const r = await post({ id: 1, method: 'initialize', params: HELLO }); if (r.status === 401 || r.status === 403) return { state: Object.keys(as.headers ?? {}).length ? 'key' : 'sign' }; if (!r.ok) return { state: 'down', why: `It answered with ${r.status}.` };
  session = r.headers.get('mcp-session-id'); if (!(await says(r, 1))?.result) return { state: 'down', why: 'It answered, but not as an app for AIs.' };
  await post({ method: 'notifications/initialized' }).then((x) => x.body?.cancel()).catch(() => {}); const t = await post({ id: 2, method: 'tools/list', params: {} }); if (t.status === 401) return { state: 'sign' }; return { state: 'works', tools: ((await says(t, 2))?.result?.tools ?? []).map((x) => String(x.title ?? x.name)).slice(0, 200) };
}
const askProgram = (as) => new Promise((resolve) => {
  let got = '', child; const done = (r) => { clearTimeout(late); try { child.kill(); } catch { /* gone */ } resolve(r); }, late = setTimeout(() => done({ state: 'down', why: 'It did not answer within 40 seconds.' }), 40000), exe = which(as.command) ?? as.command;
  try { child = start(exe, (as.args ?? []).map(filled), { env: { ...process.env, ...Object.fromEntries(Object.entries(as.env ?? {}).map(([k, v]) => [k, filled(v)])) }, cwd: home(), stdio: ['pipe', 'pipe', 'ignore'] }); } catch { return done({ state: 'down', why: 'It could not be started.' }); }
  const say = (m) => child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', ...m })}\n`); child.stdin.on('error', () => {});
  child.on('error', () => done({ state: 'down', why: `The program ${path.basename(as.command)} is not on this computer.` })); child.on('exit', () => setTimeout(() => done({ state: 'down', why: 'It stopped as soon as it was started.' }), 100));
  child.stdout.setEncoding('utf8').on('data', (d) => { got = (got + d).slice(-4e6); const lines = got.split('\n'); got = lines.pop(); for (const l of lines) { let m; try { m = JSON.parse(l); } catch { continue; } if (m.id === 1) { if (!m.result) return done({ state: 'down', why: 'It answered with an error.' }); say({ method: 'notifications/initialized' }); say({ id: 2, method: 'tools/list', params: {} }); } else if (m.id === 2) done({ state: 'works', tools: (m.result?.tools ?? []).map((x) => String(x.title ?? x.name)).slice(0, 200) }); } });
  say({ id: 1, method: 'initialize', params: HELLO });
});
/** Asks the app itself, the way an AI would. */
export async function check(name) { const as = best(one(name)); try { return as.url ? await askWeb(as) : await askProgram(as); } catch (e) { return { state: 'down', why: e.name === 'TimeoutError' ? 'It did not answer in time.' : 'It could not be reached.' }; } }

// ---- signing in: each AI does it itself, in the browser of this computer ----
const signing = new Map();
export function signIn(name, ai) {
  const by = one(name); if (!by[ai]) throw oops('This AI does not have the app.'); const how = AIS[ai].login?.(name); if (!how) throw oops('This AI asks for it in a chat, the first time it uses the app.');
  const all = signing.get(name) ?? {}; if (all[ai]?.state === 'open') return; const now_ = { state: 'open', at: Date.now() }; signing.set(name, { ...all, [ai]: now_ });
  told(how[0], how[1], { env: clean(accounts.env(ai)), ms: 300000, tty: ai === 'claude' }).then(({ ok, out }) => { now_.state = ok ? 'done' : 'failed'; if (ok) noted(name, ai); if (!ok) now_.why = Date.now() - now_.at > 290000 ? 'Nobody signed in within five minutes.' : out.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '').replace(/https?:\/\/\S+/g, '').split('\n').map((l) => l.trim()).filter(Boolean).at(-1)?.slice(0, 160) || 'It did not work.'; });
}
const signedFile = () => path.join(stateDir(), 'app-signs.json'); // which AI has signed in to which app: only the names
function noted(name, ai) { const all = readJson(signedFile(), {}); if (ai) all[name] = [...new Set([...(all[name] ?? []), ai])]; else if (all[name]) delete all[name]; else return; writeJson(signedFile(), all); }
export const signs = (name) => ({ ...Object.fromEntries((readJson(signedFile(), {})[name] ?? []).map((a) => [a, { state: 'done' }])), ...signing.get(name) });

/** The public list of the makers of MCP. The words are sent there, nothing else. */
export async function find(words) {
  const q = String(words).trim().slice(0, 60); if (!q) return []; let d;
  try { const r = await fetch(`https://registry.modelcontextprotocol.io/v0/servers?limit=40&version=latest&search=${encodeURIComponent(q)}`, { signal: AbortSignal.timeout(12000) }); if (!r.ok) throw new Error(); d = await r.json(); } catch { throw oops('The public list did not answer. Try again in a moment.'); }
  const seen = new Set(); return (d.servers ?? []).flatMap(({ server: s }) => { const r = (s.remotes ?? []).find((x) => /^https:\/\/[^{}\s]+$/.test(x.url ?? '') && x.type === 'streamable-http'); if (!r || seen.has(s.name)) return []; seen.add(s.name); const h = (r.headers ?? []).find((x) => x.isRequired); return [{ name: slug(s.title || s.name.split('/').pop()), title: String(s.title || s.name.split('/').pop()).slice(0, 60), about: String(s.description ?? '').slice(0, 160), by: s.name.split('/')[0].split('.').reverse().join('.'), url: r.url, key: h ? { label: String(h.name).slice(0, 60), header: String(h.name) } : null }]; }).slice(0, 20);
}

/** The requests of a screen: the chat window and the phone app ask in the same way. `starts` opens a chat. */
export async function asked(body, starts) {
  const name = String(body.name ?? '');
  switch (body.do) {
    case 'add': return { ...(await add(body)), ...shown() };
    case 'set': await turnFor(name, String(body.ai), body.on === true); return shown();
    case 'drop': return { ...(await drop(name)), ...shown() };
    case 'back': return { ...(await back()), ...shown() };
    case 'check': return check(name);
    case 'sign': signIn(name, String(body.ai)); return { signs: signs(name) };
    case 'signs': return { signs: signs(name) };
    case 'find': return { found: await find(body.words) };
    case 'build': { const wish = String(body.wish ?? '').trim(); if (wish.length < 8) throw oops('Say in a sentence or two what it should do.'); const w = workshop(String(body.called || wish.split(/\s+/).slice(0, 4).join(' '))); return { id: await starts({ tool: String(body.tool), at: w.at, say: recipe(wish, w.id) }) }; }
    default: throw Object.assign(new Error('not known'), { code: 400 });
  }
}
/** What a chat is told when an AI has to make a new app. */
export const recipe = (wish, id) => `Make me a small app for my AIs: an MCP server that speaks over stdio.\n\nWhat it should do: ${String(wish).trim().slice(0, 3000)}\n\nHow:\n1. Work in this folder. Use Node and as few packages as possible.\n2. Give each tool a clear name and description. Ask me before anything that sends, buys or deletes.\n3. If it needs a key, read it from an environment variable, never write it into the code, and tell me where to put it. Do not ask me to paste a key into this chat.\n4. Try it: send it initialize and tools/list, and use each tool once in a way that changes nothing.\n5. When it works, connect it to all my AIs with this command: limitrelay apps add ${id} -- node "<the whole path of the server file>"\n6. Then tell me in plain words what I can ask for now.`;
export function workshop(name) { const id = slug(name) || `app-${Date.now().toString(36)}`, base = [process.env.LIMITRELAY_WORK, config().work].find((d) => d && existsSync(d)) ?? path.join(home(), 'LimitRelay'), at = path.join(base, 'apps', id); mkdirSync(at, { recursive: true }); return { id, at }; }

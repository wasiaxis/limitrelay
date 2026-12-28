import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

process.env.LIMITRELAY_HOME = path.join(mkdtempSync(path.join(tmpdir(), 'lr-')), 'state');
// the chat or account of the window the tests are started from must not count
for (const k of ['CLAUDE_CONFIG_DIR', 'CODEX_HOME', 'CLAUDECODE', 'LIMITRELAY_SUPERVISOR', 'LIMITRELAY_TOOL', 'LIMITRELAY_ACCOUNT', 'LIMITRELAY_BAR']) delete process.env[k];
const bin = fileURLToPath(new URL('../bin/limitrelay.js', import.meta.url));
const drive = fileURLToPath(new URL('./drive.py', import.meta.url));
const python = spawnSync('python3', ['-c', 'import sys; print(sys.executable)'], { encoding: 'utf8' }).stdout?.trim();
const skip = process.platform === 'win32' || !python;

// a stand-in CLI that keeps a chat the way the real one does, says which login it has, and waits for "q"
const fake = (name) => `#!${process.execPath}
const fs = require('node:fs'); const path = require('node:path'); const args = process.argv.slice(2);
const log = path.join(process.env.HOME, 'ran.txt');
fs.appendFileSync(log, '${name} ' + args.join(' ') + '\\n');
if (['app-server', 'login', 'logout', 'auth', 'usage'].includes(args[0])) process.exit(0);
const id = '11111111-2222-3333-4444-555555555555';
const put = (dir, files) => { fs.mkdirSync(dir, { recursive: true }); for (const [f, text] of Object.entries(files)) fs.writeFileSync(path.join(dir, f), text); };
if ('${name}' === 'claude') put(path.join(process.env.CLAUDE_CONFIG_DIR || path.join(process.env.HOME, '.claude'), 'projects', process.cwd().replace(/[^A-Za-z0-9]/g, '-')), { [id + '.jsonl']: JSON.stringify({ type: 'user', message: { content: 'fix the tests' } }) + '\\n' });
if ('${name}' === 'copilot') put(path.join(process.env.COPILOT_HOME || path.join(process.env.HOME, '.copilot'), 'session-state', id), { 'workspace.yaml': 'id: ' + id + '\\ncwd: ' + process.cwd() + '\\n', 'events.jsonl': JSON.stringify({ type: 'user.message', data: { content: 'fix the tests' } }) + '\\n' });
if ('${name}' === 'qwen') put(path.join(process.env.QWEN_HOME || path.join(process.env.HOME, '.qwen'), 'projects', process.cwd().replace(/[^A-Za-z0-9]/g, '-'), 'chats'), { [id + '.jsonl']: JSON.stringify({ type: 'user', message: { role: 'user', parts: [{ text: 'fix the tests' }] } }) + '\\n' });
if ('${name}' === 'pi') put(path.join(process.env.PI_CODING_AGENT_DIR || path.join(process.env.HOME, '.pi', 'agent'), 'sessions', '--' + process.cwd().slice(1).replace(/[/:]/g, '-') + '--'), { 'a_1.jsonl': JSON.stringify({ type: 'message', message: { role: 'user', content: 'fix the tests' } }) + '\\n' });
if ('${name}' === 'cursor-agent' && args[0] === 'status') process.exit(0);
const login = path.basename(process.env.CLAUDE_CONFIG_DIR || process.env.COPILOT_HOME || process.env.QWEN_HOME || process.env.PI_CODING_AGENT_DIR || 'main');
console.log('READY-' + login + ' args=' + JSON.stringify(args));
process.stdin.setRawMode(true);
process.stdin.on('data', (d) => { if (String(d) === 'q') process.exit(3); });
`;

function sandbox(tools) {
  const dir = realpathSync(mkdtempSync(path.join(tmpdir(), 'lr-')));
  const env = { PATH: path.join(dir, 'bin'), HOME: dir, USERPROFILE: dir, LIMITRELAY_HOME: path.join(dir, 'state'), NO_COLOR: '1', LIMITRELAY_NO_NOTIFY: '1', LIMITRELAY_NO_UPDATE_CHECK: '1', TERM: 'xterm' };
  mkdirSync(env.PATH);
  symlinkSync(python, path.join(env.PATH, 'python3'));
  for (const t of tools) writeFileSync(path.join(env.PATH, t), fake(t), { mode: 0o755 });
  const cli = (...args) => execFileSync(process.execPath, [bin, ...args], { env, cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  const run = (steps, args) => spawnSync(python, [drive, JSON.stringify(steps), process.execPath, bin, ...args], { env, cwd: dir, encoding: 'utf8', timeout: 60000 });
  const extra = (tool, name) => {
    writeFileSync(path.join(dir, 'add.mjs'), `const m = await import(${JSON.stringify(new URL(tool === 'claude' ? '../src/accounts.js' : '../src/profiles.js', import.meta.url).href)}); (m.create ?? m.add)(${JSON.stringify(tool)}, ${JSON.stringify(name)});`);
    execFileSync(process.execPath, [path.join(dir, 'add.mjs')], { env, cwd: dir });
  };
  return { dir, env, cli, run, extra };
}

test('Claude: a key reopens the same conversation on the other account', { skip }, () => {
  const { run, extra, cli } = sandbox(['claude']);
  extra('claude', 'work');
  const r = run([['READY-main', ''], ['Ctrl+]', '\x1d'], ['a account work', 'a'], ['READY-claude-work', 'q']], ['claude']);
  assert.match(r.stdout, /READY-claude-work args=\["--resume","11111111-2222-3333-4444-555555555555"/);
  assert.equal(r.status, 3);
  assert.match(cli('switch'), /● Claude · work/);
});

test('a restart asked for from the phone brings the same conversation back; closing ends it', { skip }, async () => {
  const { dir, env } = sandbox(['claude']);
  const windows = path.join(dir, 'state', 'windows');
  const ask = async (action) => {
    let w;
    for (let i = 0; i < 100 && !w; i++) { await new Promise((r) => setTimeout(r, 100)); try { w = JSON.parse(readFileSync(path.join(windows, readdirSync(windows)[0]), 'utf8')); } catch { /* not yet */ } }
    assert.equal(w.ends, true);
    writeFileSync(w.request, JSON.stringify({ action }));
  };
  const child = spawn(python, [drive, JSON.stringify([['READY-main args=[]', ''], ['--resume', '']]), process.execPath, bin, 'claude'], { env, cwd: dir, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = ''; // comes when the program has ended
  child.stdout.on('data', (d) => { out += d; });
  const done = new Promise((r) => child.on('close', r));
  await new Promise((r) => setTimeout(r, 2500));
  await ask('reopen');
  await new Promise((r) => setTimeout(r, 3500));
  await ask('close');
  const code = await done;
  assert.match(out, /READY-main args=\["--resume","11111111-2222-3333-4444-555555555555"\]/);
  assert.equal(code, 0);
  assert.deepEqual(readdirSync(windows), []);
});

test('the list names every AI, also those that keep one login', { skip }, () => {
  const { dir, env, extra } = sandbox(['claude', 'copilot', 'qwen', 'agy', 'cursor-agent']);
  extra('qwen', 'work');
  const out = execFileSync(process.execPath, [bin, 'switch'], { env, cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  for (const line of [/Claude · main/, /Copilot · main/, /○ Qwen Code · work/, /\+ Antigravity .*(lmr|limitrelay) switch antigravity/, /\+ Cursor .*(lmr|limitrelay) switch cursor/]) assert.match(out, line);
});

test('switch on its own only lists, also inside a chat; a name moves the chat', { skip }, () => {
  const { dir, env, extra } = sandbox(['claude']);
  extra('claude', 'work');
  const request = path.join(dir, 'request.json');
  const inside = (...a) => execFileSync(process.execPath, [bin, 'switch', ...a], { env: { ...env, LIMITRELAY_SUPERVISOR: request, LIMITRELAY_TOOL: 'claude', LIMITRELAY_ACCOUNT: 'main' }, cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  assert.match(inside(), /● Claude · main[^]*○ Claude · work/);
  assert.equal(existsSync(request), false, 'looking moves nothing');
  inside('work');
  assert.equal(JSON.parse(readFileSync(request, 'utf8')).account, 'work');
});

for (const [tool, title, first] of [['copilot', 'Copilot CLI', '"-i",'], ['qwen', 'Qwen Code', '"-i",'], ['pi', 'Pi', '']]) {
  test(`${title}: the other account opens with a handoff, as its chats are kept apart`, { skip }, () => {
    const { dir, run, extra } = sandbox([tool]);
    extra(tool, 'work');
    const r = run([['READY-main', ''], ['Ctrl+]', '\x1d'], ['a account work', 'a'], [`READY-${tool}-work`, 'q']], [tool]);
    assert.ok(r.stdout.includes(`READY-${tool}-work args=[${first}"I switched to you from my other ${title} account`), r.stdout.slice(-900));
    assert.equal(r.status, 3);
    const [file] = readdirSync(path.join(dir, 'state', 'handoffs'));
    assert.match(readFileSync(path.join(dir, 'state', 'handoffs', file), 'utf8'), /fix the tests/);
  });
}

for (const tool of ['agy', 'cursor-agent']) test(`${tool}: signs out and in again in the same window, then reopens`, { skip }, () => {
  const { dir, run } = sandbox([tool]);
  const r = run([['READY-main', ''], ['Ctrl+]', '\x1d'], ['a other account', 'a'], ['READY-main', 'q']], [tool]);
  assert.equal(r.status, 3);
  assert.match(readFileSync(path.join(dir, 'ran.txt'), 'utf8'), new RegExp(`${tool} logout\n${tool} login\n${tool}`));
});

test('chats open in other windows move only when asked to', { skip }, async () => {
  const { dir, env, cli, extra } = sandbox(['claude']);
  extra('claude', 'work');
  const child = spawn(python, [drive, JSON.stringify([['READY-main', ''], ['READY-claude-work', 'q']]), process.execPath, bin, 'claude'], { env, cwd: dir });
  let out = '';
  child.stdout.on('data', (d) => { out += d; });
  const closed = new Promise((resolve) => child.on('close', resolve));
  const windows = path.join(dir, 'state', 'windows');
  for (let i = 0; i < 150 && !(existsSync(windows) && readdirSync(windows).length && readFileSync(path.join(dir, 'ran.txt'), { encoding: 'utf8', flag: 'a+' })); i++) await new Promise((r) => setTimeout(r, 100));
  await new Promise((r) => setTimeout(r, 1000));
  assert.match(cli('switch', 'claude', 'work'), /1 open chat stays as before/);
  assert.match(cli('switch', 'claude', 'work', '--all'), /1 open chat moving too/);
  assert.equal(await closed, 3);
  assert.match(out, /READY-claude-work args=\["--resume"/);
  assert.deepEqual(readdirSync(windows), [], 'a closed window is forgotten');
});

test('the widget asks before it touches an open chat, and lists every account', { skip }, async () => {
  const swap = await import('../src/switch.js');
  const accounts = await import('../src/accounts.js');
  const profiles = await import('../src/profiles.js');
  const { switchTo } = await import('../src/widget.js');
  const { env } = sandbox(['claude', 'copilot', 'agy']);
  Object.assign(process.env, { PATH: env.PATH, HOME: env.HOME });
  accounts.create('claude', 'work');
  profiles.add('copilot', 'office');
  const rows = [['main', 91], ['work', 12]].map(([account, pct]) => ({ provider: 'claude', account, windows: { five_hour: { pct, resets: Date.now() / 1000 + 3600 } } }));
  const groups = swap.groups(rows);
  assert.deepEqual(groups.map((g) => g.tool), ['claude', 'antigravity', 'copilot']);
  assert.deepEqual(groups[0].rows.map((r) => [r.title, r.on, r.run]), [['main', true, 'switch claude main'], ['work', false, 'switch claude work'], ['Add another account…', false, 'add claude']]);
  assert.match(groups[0].rows[1].sub, /12% used/);
  assert.match(swap.groups(rows, 'left')[0].rows[1].sub, /88% left/);
  assert.equal(groups[1].rows[0].run, 'profile antigravity main switch');
  const request = path.join(process.env.LIMITRELAY_HOME, 'request.json');
  swap.here({ tool: 'claude', account: 'main', cwd: '/code/shop', request });
  const asked = [];
  const ui = (answer) => ({ choose: async (text, buttons) => { asked.push(text); return buttons.find((b) => b.includes(answer)) ?? null; } });
  assert.equal(await switchTo('claude', 'work', ui('Cancel')), false);
  assert.equal(accounts.selected('claude'), 'main');
  await switchTo('claude', 'work', ui('New windows only'));
  assert.equal(accounts.selected('claude'), 'work');
  assert.equal(existsSync(request), false);
  await switchTo('claude', 'work', ui('Move the open chat'));
  assert.deepEqual(JSON.parse(readFileSync(request, 'utf8')), { action: 'switch', account: 'work', why: 'you asked' });
  assert.match(asked[0], /shop/);
  await switchTo('copilot', 'office', ui('x'));
  assert.equal(profiles.selected('copilot'), 'office');
  swap.here(null);
});

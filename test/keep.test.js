// A chat outlives its terminal, and comes back when something ended it.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const TERMINAL = `import fcntl, os, pty, select, struct, sys, termios, time
pid, fd = pty.fork()
if pid == 0:
    fcntl.ioctl(0, termios.TIOCSWINSZ, struct.pack("HHHH", 40, 120, 0, 0)); os.execvp(sys.argv[2], sys.argv[2:])
print(pid, flush=True)
while True:
    if os.waitpid(pid, os.WNOHANG)[0]: break
    if os.path.exists(sys.argv[1] + "/close"): os.close(fd); time.sleep(0.5); break
    if os.path.exists(sys.argv[1] + "/hang"): time.sleep(0.1); continue
    if select.select([fd], [], [], 0.1)[0]:
        try: os.read(fd, 65536)
        except OSError: break
`;
const wait = (ms) => new Promise((r) => setTimeout(r, ms)), alive = (p) => { try { process.kill(p, 0); return true; } catch { return false; } };
const until = async (what, why, ms = 25000) => { for (const t = Date.now(); Date.now() - t < ms; await wait(100)) { const r = what(); if (r) return r; } assert.fail(why); };
const skip = process.platform === 'win32' || spawnSync('python3', ['-c', '']).status !== 0;

function place(name) {
  const dir = realpathSync(mkdtempSync(path.join(tmpdir(), 'lr-keep-'))), state = path.join(dir, 'state'), at = path.join(dir, name), b = path.join(dir, 'b'), bin = fileURLToPath(new URL('../bin/limitrelay.js', import.meta.url));
  for (const d of [state, at, b]) mkdirSync(d); writeFileSync(path.join(dir, 'terminal.py'), TERMINAL);
  const log = path.join(dir, '.claude', 'projects', at.replace(/[^a-zA-Z0-9]/g, '-')); mkdirSync(log, { recursive: true });
  // it works without a pause: a line on its screen and in its record ten times a second, more than a terminal that hangs can hold
  writeFileSync(path.join(b, 'ai.cjs'), `const fs = require('fs'), a = process.argv.slice(2); if (a[0] === '--version') process.exit(console.log('2.1.0')); if (a.includes('--help') || a.includes('-p')) process.exit(console.log(''));
const id = a.includes('--resume') ? a[a.indexOf('--resume') + 1] : '11111111-2222-4333-8444-555555555555', f = ${JSON.stringify(log)} + '/' + id + '.jsonl'; fs.appendFileSync(${JSON.stringify(path.join(dir, 'runs'))}, process.pid + ' ' + a.join(' ') + '\\n');
fs.writeFileSync(process.env.LIMITRELAY_SUPERVISOR + '.chat', id); process.stdin.setRawMode(true); process.stdin.on('data', (d) => fs.appendFileSync(${JSON.stringify(path.join(dir, 'got'))}, d));
if (process.env.QUIET !== '1') fs.appendFileSync(f, JSON.stringify({ type: 'user', sessionId: id, cwd: process.cwd(), timestamp: new Date().toISOString(), message: { role: 'user', content: 'work' } }) + '\\n');
let n = 0; setInterval(() => { process.stdout.write('step ' + ++n + ' ' + 'x'.repeat(900) + '\\r\\n'); fs.writeFileSync(${JSON.stringify(path.join(dir, 'step.new'))}, process.pid + ' ' + n); fs.renameSync(${JSON.stringify(path.join(dir, 'step.new'))}, ${JSON.stringify(path.join(dir, 'step'))}); }, 100);`);
  writeFileSync(path.join(b, 'claude'), `#!/bin/sh\nexec "${process.execPath}" "${path.join(b, 'ai.cjs')}" "$@"\n`, { mode: 0o755 });
  const env = { ...process.env, HOME: dir, LIMITRELAY_HOME: state, LIMITRELAY_NO_OPEN: '1', LIMITRELAY_NO_SHOW: '1', LIMITRELAY_NO_UPDATE_CHECK: '1', LIMITRELAY_NO_NOTIFY: '1', PATH: `${b}${path.delimiter}${process.env.PATH}` };
  for (const k of Object.keys(env)) if (/^CLAUDE|^LIMITRELAY_(SUPERVISOR|HOSTED|TOOL|ACCOUNT|LINE|BAR|OWN)/.test(k)) delete env[k];
  const files = (d) => { try { return readdirSync(path.join(state, d)).filter((f) => /^\d+\.json$/.test(f)).map((f) => JSON.parse(readFileSync(path.join(state, d, f), 'utf8'))); } catch { return []; } };
  return { dir, state, env, bin, open: () => files('windows').filter((w) => alive(w.pid)), kept: () => files('kept'), step: () => { try { return readFileSync(path.join(dir, 'step'), 'utf8').split(' ').map(Number); } catch { return [0, 0]; } }, runs: () => { try { return readFileSync(path.join(dir, 'runs'), 'utf8').trim().split('\n'); } catch { return []; } },
    begin: (more = {}) => spawn('python3', [path.join(dir, 'terminal.py'), dir, process.execPath, bin, 'run', 'claude'], { cwd: at, env: { ...env, ...more }, stdio: 'ignore' }),
    end() { rmSync(path.join(state, 'kept'), { recursive: true, force: true }); for (const w of files('windows')) try { process.kill(w.pid, 'SIGKILL'); } catch { /* gone */ } try { process.kill(this.step()[0], 'SIGKILL'); } catch { /* gone */ } rmSync(path.join(state, 'kept'), { recursive: true, force: true }); } };
}

test('the terminal is closed in the middle of the work: it goes on, can be written to and is closed by you', { timeout: 90000, skip }, async () => {
  const p = place('shop'); p.begin();
  try {
    await until(() => p.step()[1] > 8 && p.kept()[0]?.chat, 'it works'); const [ai] = p.step(), [w] = p.open(); assert.ok(!w.hosted);
    writeFileSync(path.join(p.dir, 'close'), ''); const now_ = await until(() => p.open().find((x) => x.hosted), 'it is a chat of the window now');
    assert.equal(now_.pid, w.pid); const n = p.step()[1]; await until(() => p.step()[1] > n + 10, 'the work goes on'); assert.equal(p.step()[0], ai, 'the same program: nothing was begun again'); assert.equal(p.runs().length, 1);
    const on = () => writeFileSync(path.join(p.state, 'alerts.on'), ''); on(); await wait(1500); writeFileSync(`${w.request}.keys`, 'hello\r'); await until(() => { on(); try { return readFileSync(path.join(p.dir, 'got'), 'utf8').includes('hello'); } catch { return false; } }, 'what you write reaches it');
    writeFileSync(w.request, JSON.stringify({ action: 'reopen' })); await until(() => p.runs().length === 2 && p.step()[0] !== ai, 'it can be started again without a terminal'); assert.match(p.runs()[1], /--resume 11111111-/);
    await until(() => !existsSync(w.request), 'it was heard'); writeFileSync(w.request, JSON.stringify({ action: 'close' })); await until(() => !alive(w.pid), 'you closed it'); assert.equal(p.kept().length, 0, 'it stays closed');
  } finally { p.end(); }
});
test('a terminal that hangs does not hold up the work', { timeout: 60000, skip }, async () => {
  const p = place('hangs'); p.begin();
  try { await until(() => p.step()[1] > 5, 'it works'); writeFileSync(path.join(p.dir, 'hang'), ''); await wait(9000); const n = p.step()[1]; await until(() => p.step()[1] > n + 30, 'it still works', 9000); } finally { p.end(); }
});
test('ended from outside, or by a power cut: it is opened again, on its own', { timeout: 120000, skip }, async () => {
  const p = place('comes back'); p.begin();
  try {
    await until(() => p.step()[1] > 5 && p.kept()[0]?.chat, 'it works'); const [w] = p.open(); process.kill(w.pid, 'SIGTERM');
    const b = await until(() => p.open().find((x) => x.pid !== w.pid && x.hosted), 'told to end by something: it is back', 40000); await until(() => p.runs().length === 2 && p.kept().length === 1, 'with its conversation'); assert.match(p.runs()[1], /--resume 11111111-/);
    await wait(500); const [ai] = p.step(); for (const x of [b.pid, ai]) process.kill(x, 'SIGKILL'); await until(() => !alive(b.pid), 'everything is gone at once'); assert.equal(p.kept().length, 1);
    const { utimesSync } = await import('node:fs'); for (const f of readdirSync(path.join(p.state, 'requests')).filter((x) => x.startsWith('again-'))) utimesSync(path.join(p.state, 'requests', f), 1, 1);
    spawn(process.execPath, [p.bin, 'chat', 'back'], { env: p.env, stdio: 'ignore' }); await until(() => p.runs().length === 3 && p.open().length === 1, 'back after the computer was started again', 40000);
  } finally { p.end(); }
});
test('closed before anything was said, or turned off in the settings: it ends with its terminal', { timeout: 60000, skip }, async () => {
  const p = place('empty'); p.begin({ QUIET: '1' }); try { await until(() => p.step()[1] > 5, 'it is open'); const [w] = p.open(); writeFileSync(path.join(p.dir, 'close'), ''); await until(() => !alive(w.pid), 'it ends'); await until(() => !p.kept().length, 'and stays closed'); } finally { p.end(); }
  const q = place('off'); writeFileSync(path.join(q.state, 'config.json'), JSON.stringify({ keep: false })); q.begin(); try { await until(() => q.step()[1] > 5, 'it is open'); const [w] = q.open(); writeFileSync(path.join(q.dir, 'close'), ''); await until(() => !alive(w.pid), 'it ends'); assert.equal(q.kept().length, 0); } finally { q.end(); }
});

test('another program ends the AI of a chat: it can still be read, says why, and a message opens it again', { timeout: 90000, skip }, async () => {
  const p = place('ended'); p.begin();
  const ask = (code) => { const r = spawnSync(process.execPath, ['--input-type=module', '-e', `const { helm, which, gone } = await import(${JSON.stringify(new URL('../src/chat.js', import.meta.url).href)}), h = helm(), { writeFileSync } = await import('node:fs'); setInterval(() => writeFileSync(process.env.LR_ALERTS, ''), 200); const r = await (async () => { ${code} })(); console.log('\\n@' + JSON.stringify(r ?? null)); process.exit(0)`], { env: { ...p.env, LIMITRELAY_NO_BACK: '1', LR_ALERTS: path.join(p.state, 'alerts.on') }, encoding: 'utf8', timeout: 40000 }); const m = /\n@(.*)/.exec(r.stdout); assert.ok(m, r.stderr); return JSON.parse(m[1]); };
  try {
    await until(() => p.step()[1] > 8 && p.kept()[0]?.chat, 'it works'); const [w] = p.open(), id = String(w.pid);
    process.kill(p.step()[0], 'SIGTERM'); await until(() => !alive(w.pid), 'it is gone'); assert.equal(p.kept().length, 0, 'it does not come back by itself: another AI may have the work now');
    const [c] = ask('return h.chats()'); assert.deepEqual([c.id, c.state], [id, 'ended']); assert.match(c.why, /another program ended it at/); assert.match(ask(`return h.read('${id}')`), /another program ended it[\s\S]*user: work/); assert.match(ask(`return gone('${id}')`), /Recent/);
    const to = ask(`return h.say('${id}', 'go on')`); assert.notEqual(to.id, id); await until(() => p.runs().length === 2, 'it is open again'); assert.match(p.runs()[1], /--resume 11111111-/);
    const all = ask('return h.chats()'); assert.equal(all.length, 1); assert.deepEqual([all[0].id, all[0].was], [to.id, [id]]); assert.equal(ask(`return which('${id}').w.pid`), Number(to.id), 'the old number leads to it');
  } finally { p.end(); }
});

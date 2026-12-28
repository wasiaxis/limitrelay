import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { qr } from '../src/qr.js';
import { Screen } from '../src/screen.js';

const bin = fileURLToPath(new URL('../bin/limitrelay.js', import.meta.url));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

test('a screen is worked out from what a program wrote', () => {
  const s = new Screen(20, 4);
  s.write('one\r\ntwo\r\n\x1b[1;31mred\x1b[0m\x1b[2;1Htoo\x1b[K');
  assert.equal(s.text(), 'one\ntoo\nred');
  assert.deepEqual(s.drawn()[2], [['red', 'c1', 'b']]);
  s.write('\x1b[4;1Hlast\r\nnext'); // the first line goes up and is kept
  assert.equal(s.text(), 'too\nred\nlast\nnext');
  assert.equal(s.drawn().length, 5);
  s.write('\x1b[?1049h\x1b[Hfull\x1b[?1049l');
  assert.equal(s.text(), 'too\nred\nlast\nnext', 'the second screen leaves the first alone');
  s.write('\x1b]8;;https://x.test\x07\x1b[3');
  s.write('8;2;1;2;3m\x1b[H界!'); // cut in the middle of a sequence; a wide letter takes two places
  assert.deepEqual(s.drawn(0)[0], [['界!', '#010203', '']]);
  assert.equal(s.x, 3);
  const odd = new Screen(5, 2);
  for (let i = 0; i < 3000; i++) odd.write(`\x1b[${i % 99};${i % 77}${'ABCDEFGHJKLMPSTXdr@'[i % 19]}ab界\x1b[${i}m`);
  assert.ok(odd.lines.length === 2 && odd.lines.every((l) => l.length <= 6), 'nothing a program writes makes it grow');
});

test('a QR code has its three corners, and its size follows the text', () => {
  const g = qr('https://a.ts.net/');
  assert.equal(g.length, 21);
  for (const [x, y] of [[0, 0], [14, 0], [0, 14]]) assert.ok(g[y][x] && g[y][x + 6] && !g[y + 1][x + 1] && g[y + 3][x + 3]);
  assert.equal(qr('x'.repeat(200)).length, 53);
  assert.throws(() => qr('x'.repeat(400)), /too long/);
});

test('a phone sees a chat and types into it; nobody else gets in', { skip: process.platform === 'win32', timeout: 90000 }, async (t) => {
  const dir = realpathSync(mkdtempSync(path.join(tmpdir(), 'lr-remote-')));
  const home = path.join(dir, '.limitrelay');
  mkdirSync(path.join(dir, 'bin'));
  mkdirSync(home);
  const python = spawnSync('python3', ['-c', 'import sys; print(sys.executable)'], { encoding: 'utf8' }).stdout.trim();
  const put = (name, text) => { writeFileSync(path.join(dir, 'bin', name), text); chmodSync(path.join(dir, 'bin', name), 0o755); };
  put('python3', `#!/bin/sh\nexec "${python}" "$@"\n`);
  put('opencode', `#!${process.execPath}\nprocess.stdin.setRawMode(true);\nconst draw = () => process.stdout.write('\\x1b[2J\\x1b[HREADY for you');\ndraw(); process.stdout.on('resize', draw);\nlet all = '';\nprocess.stdin.on('data', (d) => { all += d; if (String(d) === '\\r') { process.stdout.write('\\r\\nGOT ' + JSON.stringify(all)); all = ''; } if (String(d) === '\\x03') process.exit(0); });\n`);
  // a private network that says yes to everything, and writes down what it was asked
  put('tailscale', `#!/bin/sh\necho "$@" >> "${dir}/asked"\n[ "$1" = status ] && echo '{"BackendState":"Running","Self":{"DNSName":"My-Mac.tail1.ts.net."}}'\nexit 0\n`);
  const env = { PATH: `${path.join(dir, 'bin')}:/usr/bin:/bin`, HOME: dir, LIMITRELAY_HOME: home, TERM: 'xterm', NO_COLOR: '1', LIMITRELAY_NO_NOTIFY: '1', LIMITRELAY_NO_UPDATE_CHECK: '1' };
  const port = 40000 + (process.pid % 20000);
  const cli = (...words) => { const r = spawnSync(process.execPath, [bin, ...words], { env, cwd: dir, encoding: 'utf8', timeout: 40000 }); return r.stdout + r.stderr; };

  const chat = spawn(python, ['-c', `import fcntl,os,pty,struct,sys,termios
pid, fd = pty.fork()
if pid == 0:
    fcntl.ioctl(0, termios.TIOCSWINSZ, struct.pack('HHHH', 40, 100, 0, 0))
    os.execvp(sys.argv[1], sys.argv[1:])
while True:
    try:
        if not os.read(fd, 65536): break
    except OSError: break`, process.execPath, bin, 'opencode'], { env, cwd: dir, stdio: 'ignore' });
  t.after(() => { cli('remote', 'off'); chat.kill('SIGKILL'); });

  const said = cli('remote', `--port=${port}`);
  const [, host, key] = /https:\/\/(my-mac\.tail1\.ts\.net:8443)\/#k=([\w-]+)/.exec(said) ?? assert.fail(said);
  assert.match(readFileSync(path.join(dir, 'asked'), 'utf8'), new RegExp(`serve --bg --https=8443 http://127.0.0.1:${port}`));
  assert.doesNotMatch(readFileSync(path.join(dir, 'asked'), 'utf8'), /funnel/);

  const ask = (where, { body, cookie, headers = {} } = {}) => new Promise((resolve, reject) => {
    const r = request({ port, host: '127.0.0.1', agent: false, path: where, method: body ? 'POST' : 'GET', headers: { host, ...(body ? { origin: `https://${host}`, 'content-type': 'application/json' } : {}), ...(cookie ? { cookie } : {}), ...headers } }, (res) => {
      let text = '';
      res.on('data', (d) => { text += d; }).on('end', () => { let data = {}; try { data = JSON.parse(text); } catch { data = text; } resolve({ code: res.statusCode, data, headers: res.headers }); });
    });
    r.on('error', reject);
    r.end(body ? JSON.stringify(body) : undefined);
  });

  assert.equal((await ask('/api/state')).code, 401);
  assert.equal((await ask('/', { headers: { host: 'evil.test' } })).code, 421);
  assert.equal((await ask('/api/pair', { body: { key: 'wrong' } })).code, 403);
  assert.equal((await ask('/api/pair', { body: { key }, headers: { origin: 'https://evil.test' } })).code, 403);
  const paired = await ask('/api/pair', { body: { key, name: 'My phone' } });
  assert.equal(paired.code, 200);
  assert.match(paired.headers['set-cookie'][0], /^__Host-limitrelay=.*HttpOnly; SameSite=Strict.*Secure/);
  const cookie = paired.headers['set-cookie'][0].split(';')[0];
  assert.equal((await ask('/api/pair', { body: { key } })).code, 403, 'the link works once');
  assert.match((await ask('/')).headers['content-security-policy'], /default-src 'none'; script-src 'sha256-/);
  const saved = readFileSync(path.join(home, 'remote.json'), 'utf8');
  assert.ok(!saved.includes(key) && !saved.includes(cookie.split('=')[1]), 'only fingerprints of the keys are kept');

  let seen;
  for (let i = 0; i < 60; i++) {
    const { data } = await ask('/api/state', { cookie });
    if (data.chats?.[0] && data.chats[0].state !== 'unseen') { seen = data; break; }
    await wait(250);
  }
  assert.equal(seen?.chats[0].name, 'OpenCode');
  const id = seen.chats[0].id;
  const screen = async () => (await ask(`/api/chat/${id}?v=`, { cookie })).data.lines.map((l) => l.map(([x]) => x).join('')).join('\n');
  for (let i = 0; i < 20 && !(await screen()).includes('READY'); i++) await wait(200);
  assert.match(await screen(), /READY for you/);
  const [out] = readdirSync(path.join(home, 'requests')).filter((f) => f.endsWith('.out'));
  assert.equal(statSync(path.join(home, 'requests', out)).mode & 0o77, 0, 'only the owner can read the screen');

  assert.equal((await ask(`/api/chat/${id}/keys`, { cookie, body: { text: 'hello \x1d\x1b[Athere' } })).code, 200);
  for (let i = 0; i < 30 && !(await screen()).includes('GOT'); i++) await wait(200);
  assert.match(await screen(), /GOT "hello \[Athere\\r"/, 'typed and sent, without the control characters');
  assert.equal((await ask(`/api/chat/${id}/relay`, { cookie, body: { tool: 'rm -rf' } })).code, 400);
  assert.equal((await ask('/api/start', { cookie, body: { tool: 'opencode', folder: '/etc' } })).code, 400);
  assert.equal((await ask(`/api/chat/${id}/keys`, { body: { text: 'x' } })).code, 401);
  const log = readFileSync(path.join(home, 'remote.log'), 'utf8');
  assert.match(log, /My phone {2}typed: OpenCode/);
  assert.doesNotMatch(log, /hello/);

  // view only: looking still works, typing does not
  cli('remote', 'on', '--view', `--port=${port}`);
  assert.equal((await ask('/api/state', { cookie })).data.viewOnly, true);
  assert.equal((await ask(`/api/chat/${id}/keys`, { cookie, body: { text: 'x' } })).code, 403);

  assert.match(cli('remote', 'devices'), /1 {2}My phone/);
  cli('remote', 'forget', '1');
  assert.equal((await ask('/api/state', { cookie })).code, 401);
  assert.match(cli('remote', 'off'), /is off/);
  await assert.rejects(ask('/'));
  assert.match(readFileSync(path.join(dir, 'asked'), 'utf8'), /serve --https=8443 off/);
  await wait(600);
  assert.ok(!existsSync(path.join(home, 'requests', out)), 'nothing of the screen stays behind');
});

// The chat in a window of its own, and what is pasted into it.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs';
import { createServer, request } from 'node:http';
import { homedir, tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { Script } from 'node:vm';
import { copied, markdown } from '../src/paste.js';
import { allowed, contents, fetched, homely, show, spoken } from '../src/places.js';
import { Screen } from '../src/screen.js';

test('what was copied keeps its tables, lists and headings', () => {
  assert.equal(markdown('<h2>Plans <a href="#p">#</a></h2><p>See <a href="https://a.test/b">it</a>.</p><table><tr><th>Name<th>Price<tr><td><b>Pro</b><td>$5 | month</table>'),
    '## Plans\n\nSee [it](https://a.test/b).\n\n| Name | Price |\n| --- | --- |\n| **Pro** | $5 \\| month |');
  assert.equal(markdown('<b style="font-weight:normal"><ul><li><p>ایک</p><ul><li>inner</li></ul></li><li>two</li></ul></b><ol start="3"><li>c</li></ol>'), '- ایک\n   - inner\n- two\n\n3. c');
  assert.equal(markdown('<table><tr><td><table><tr><td>A</td><td>B</td></tr><tr><td>1</td><td></td></tr></table></td></tr></table>'), '| A | B |\n| --- | --- |\n| 1 |  |');
});
test('ordinary words, one cell and code are left to the plain paste', () => {
  for (const html of ['', undefined, '<p>hi <b>you</b></p>', '<table><tr><td>one</td></tr></table>', '<table><tr><td class="blob-num">1</td><td class="blob-code">x</td></tr></table>']) assert.equal(markdown(html), '');
});
test('the message box keeps every shape, also of an answer with code in it, and the places of the pictures', () => {
  const r = copied('<p>Use <strong>this</strong>, <em>now</em>:</p><pre><div>js</div><button>Copy code</button><code class="hljs language-js"><span class="hljs-keyword">let</span> a;\nb()</code></pre><p>See <img src="https://a.test/x.png" alt="A map" width="300"> and <img src="https://a.test/i.png" width="16"></p><svg viewBox="0 0 200 90"><foreignObject><div>Start</div></foreignObject></svg><canvas width="90" height="90"></canvas>', 'Use this');
  assert.equal(r.text, 'Use **this**, *now*:\n\n```js\nlet a;\nb()\n```\n\nSee [Picture 1 …] and\n\n[Picture 2 …]');
  assert.deepEqual(r.pics.map((p) => [p.kind, p.alt]), [['img', 'A map'], ['svg', '']]); assert.match(r.pics[1].from, /^<svg viewBox[\s\S]*foreignObject[\s\S]*<\/svg>$/); assert.equal(r.lost, 1);
  assert.match(markdown('<h2>A</h2><pre><code class="hljs">x</code></pre>'), /^## A/); // an answer with code is no code editor
  for (const [html, plain] of [['<p>hi you</p>', 'hi you'], ['<meta><div style="color:red;white-space: pre;"><b>x</b></div>', 'x'], ['<pre><code>ls</code></pre>', 'ls'], ['<a href="https://a.b/c">T</a>', 'https://a.b/c'], ['', ''], ['', '# remark\nls']]) assert.equal(copied(html, plain), null);
  assert.equal(copied('<h1>x</h1>', '# x').text, '# x'); // what is pasted is shown as it looks, also when its words bring the marks
});
test('a picture of a page is fetched only from the open internet, and only a picture', async () => {
  for (const ip of ['127.0.0.1', '10.1.1.1', '192.168.1.5', '169.254.169.254', '100.64.0.1', '::1', 'fd00::1', 'fe80::1', '::ffff:127.0.0.1', '::ffff:7f00:1', 'x']) assert.equal(homely(ip), true, ip);
  for (const ip of ['8.8.8.8', '2606:4700::1111']) assert.equal(homely(ip), false, ip);
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
  const s = createServer((q, r) => { if (q.url === '/a.png') return r.end(png); if (q.url === '/r') return r.writeHead(302, { location: '/a.png' }).end(); if (q.url === '/out') return r.writeHead(302, { location: 'http://10.0.0.1/' }).end(); if (q.url === '/big') return r.end(Buffer.alloc(200000)); r.end('<html>'); });
  await new Promise((r) => s.listen(0, '127.0.0.1', r)); const at = `http://127.0.0.1:${s.address().port}`, may = () => true;
  try {
    for (const u of [`${at}/a.png`, at.replace('127.0.0.1', 'localhost') + '/a.png', 'http://2130706433/', 'file:///etc/hosts', '']) await assert.rejects(fetched(u), /could not be copied/);
    assert.equal((await fetched(`${at}/a.png`, { may })).type, 'image/png'); assert.equal((await fetched(`${at}/r`, { may })).data, png.toString('base64'));
    await assert.rejects(fetched(`${at}/out`, { may: (ip) => ip === '127.0.0.1' })); await assert.rejects(fetched(`${at}/x`, { may })); await assert.rejects(fetched(`${at}/big`, { may, most: 1000 }));
  } finally { s.closeAllConnections?.(); s.close(); }
});
test('a folder that an answer names can be looked into, and nothing beside it', () => {
  const top = realpathSync(mkdtempSync(path.join(tmpdir(), 'lr-'))), at = path.join(top, 'out', 'clips'), own = path.join(top, '.gemini', 'antigravity-cli', 'brain', '0a1b2c3d-0000-4000-8000-000000000000');
  for (const d of [path.join(at, 'raw'), path.join(top, 'out', 'other'), path.join(top, '.gemini', 'secret'), path.join(own, '.hidden')]) mkdirSync(d, { recursive: true });
  for (const f of [path.join(at, 'one two.mp4'), path.join(at, '.env'), path.join(at, 'my.key'), path.join(top, 'out', 'other', 'x.txt'), path.join(own, 'shot.png'), path.join(own, '.hidden', 'x.png'), path.join(top, '.gemini', 'secret', 'x.png')]) writeFileSync(f, 'x');
  const says = (t) => [['assistant', t]], turns = says(`It is in [clips](${at}).`), film = path.join(at, 'one two.mp4');
  assert.deepEqual(contents(at, '', spoken(turns, at, true)).all.map((x) => x.name), ['raw', 'one two.mp4']);
  assert.equal(allowed(film, '', spoken(turns, film)), film);
  for (const f of [path.join(top, 'out', 'other', 'x.txt'), `${at}/../other/x.txt`, path.join(at, '.env'), path.join(at, 'my.key')]) assert.throws(() => allowed(f, '', spoken(turns, f)), f);
  assert.equal(spoken(says(`${at}/one.mp4`), at, true), false); // a file in it is not the folder
  assert.equal(spoken([['user', at]], film), false); assert.throws(() => contents(at, '', false));
  if (process.platform !== 'win32') { symlinkSync(path.join(top, 'out', 'other'), path.join(at, 'away')); const f = path.join(at, 'away', 'x.txt'); assert.throws(() => allowed(f, '', spoken(turns, f))); }
  for (const wide of [homedir(), path.dirname(homedir()), path.parse(homedir()).root]) assert.throws(() => contents(wide, '', spoken(says(`See \`${wide}\``), wide, true)), wide);
  // pictures that an AI made in a hidden folder of its own
  assert.equal(allowed(path.join(own, 'shot.png'), '', true), path.join(own, 'shot.png')); for (const f of [path.join(own, '.hidden', 'x.png'), path.join(top, '.gemini', 'secret', 'x.png')]) assert.throws(() => allowed(f, '', true), /keys/);
});
test('nothing pasted can press a key', () => {
  assert.doesNotMatch(markdown('<ul><li>a&#x1b;[201~&#13;rm -rf&#x202e;</li></ul>'), /[\x00-\x09\x0b-\x1f\x7f-\x9f\u202e]/);
});

const ask = (port, where, { body, cookie, host = `127.0.0.1:${port}`, origin = `http://${host}` } = {}) => new Promise((resolve, reject) => {
  const r = request({ host: '127.0.0.1', port, path: where, method: body ? 'POST' : 'GET', headers: { Host: host, ...(cookie ? { Cookie: cookie } : {}), ...(body ? { Origin: origin, 'Content-Type': 'application/json' } : {}) } }, (res) => { let t = ''; res.on('data', (d) => { t += d; }); res.on('end', () => resolve({ code: res.statusCode, text: t, cookie: res.headers['set-cookie']?.[0].split(';')[0], csp: res.headers['content-security-policy'] })); });
  r.on('error', reject); r.end(body ? JSON.stringify(body) : undefined);
});
test('the window opens once with its key, only from this computer, and keeps how it looks', { timeout: 60000 }, async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'lr-')), bin = fileURLToPath(new URL('../bin/limitrelay.js', import.meta.url));
  const env = { ...process.env, HOME: dir, USERPROFILE: dir, LIMITRELAY_HOME: dir, LIMITRELAY_NO_OPEN: '1', LIMITRELAY_NO_UPDATE_CHECK: '1' };
  delete env.LIMITRELAY_SUPERVISOR;
  const url = await new Promise((r) => { let t = ''; const c = spawn(process.execPath, [bin, 'ch'], { env }); c.stdout.on('data', (d) => { t += d; }); c.on('close', () => r(new URL(t.trim()))); });
  const { pid } = JSON.parse(readFileSync(path.join(dir, 'chat-window.json'), 'utf8')), port = Number(url.port), key = url.hash.slice(3);
  try {
    const page = await ask(port, '/');
    assert.equal(page.code, 200); assert.match(page.csp, /default-src 'none'; script-src 'sha256-/); assert.match(page.text, /function markdown\(html\)/); assert.doesNotMatch(page.text, /\/\*PASTE\*\/|^export /m);
    assert.equal((await ask(port, '/', { host: 'evil.test' })).code, 421);
    assert.equal((await ask(port, '/api/chats')).code, 401);
    assert.equal((await ask(port, '/api/enter', { body: { key }, origin: 'http://evil.test' })).code, 403);
    assert.equal((await ask(port, '/api/enter', { body: { key: 'wrong' } })).code, 403);
    const { code, cookie } = await ask(port, '/api/enter', { body: { key } });
    assert.equal(code, 200);
    assert.equal((await ask(port, '/api/enter', { body: { key } })).code, 403, 'a key works once');
    assert.ok(existsSync(path.join(dir, 'alerts.on')));
    assert.deepEqual(JSON.parse((await ask(port, '/api/chats', { cookie })).text).chats, []);
    const look = JSON.parse((await ask(port, '/api/look', { cookie, body: { theme: 'paper', size: 20, width: 'odd' } })).text);
    assert.deepEqual([look.theme, look.size, look.width], ['paper', 20, 'normal']);
    assert.equal(JSON.parse((await ask(port, '/api/chats', { cookie })).text).look.theme, 'paper');
    for (const act of ['/api/type', '/api/chat/1/listen', '/api/chat/1/switch', '/api/chat/1/close']) assert.equal((await ask(port, act, { cookie, body: { id: 1, data: 'x' } })).code, 410, act);
    assert.equal((await ask(port, '/api/listen')).code, 401);
    assert.ok(JSON.parse((await ask(port, '/api/listen', { cookie })).text).languages.length > 5);
    const raw = (type, key) => fetch(`http://127.0.0.1:${port}/api/picture`, { method: 'POST', headers: { Origin: `http://127.0.0.1:${port}`, 'Content-Type': type, ...(key ? { Cookie: key } : {}) }, body: Buffer.from('\x89PNG\r\n\x1a\nxxxx', 'latin1') });
    assert.deepEqual([(await raw('image/png')).status, (await raw('text/html', cookie)).status], [401, 403], 'a picture needs the key too');
    assert.match((await (await raw('image/png', cookie)).json()).id, /^[0-9a-f]{18}\.png$/);
    assert.equal((await ask(port, '/api/say', { cookie, body: { id: 1, text: 'x' } })).code, 410);
  } finally { process.kill(pid); }
});
test('a chat can be started without a terminal, is as large as the window, and can be closed', { timeout: 90000, skip: process.platform !== 'win32' && spawnSync('python3', ['-c', '']).status !== 0 }, async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'lr-')), bin = fileURLToPath(new URL('../bin/limitrelay.js', import.meta.url)), state = path.join(dir, 'state'), at = path.join(dir, 'my project');
  for (const d of [state, at, path.join(dir, 'b')]) mkdirSync(d);
  const js = path.join(dir, 'b', 'ai.cjs');
  writeFileSync(js, `if (process.argv[2] === '--version') process.exit(console.log('1.0'));
const say = () => process.stdout.write('\\x1b[2J\\x1b[HSIZE ' + process.stdout.columns + 'x' + process.stdout.rows + ' in ' + require('path').basename(process.cwd()) + '\\r\\n');
process.stdin.setRawMode(true); say(); process.stdout.on('resize', say); process.stdin.on('data', (d) => process.stdout.write('GOT ' + d)); setInterval(() => {}, 1000);`);
  if (process.platform === 'win32') writeFileSync(path.join(dir, 'b', 'opencode.cmd'), `@"${process.execPath}" "${js}" %*\r\n`);
  else writeFileSync(path.join(dir, 'b', 'opencode'), `#!/bin/sh\nexec "${process.execPath}" "${js}" "$@"\n`, { mode: 0o755 });
  const env = { ...process.env, HOME: dir, USERPROFILE: dir, LIMITRELAY_HOME: state, LIMITRELAY_NO_OPEN: '1', LIMITRELAY_NO_UPDATE_CHECK: '1', LIMITRELAY_NO_NOTIFY: '1' };
  const PATH = Object.keys(env).find((k) => k.toUpperCase() === 'PATH'); env[PATH] = path.join(dir, 'b') + path.delimiter + env[PATH];
  delete env.LIMITRELAY_SUPERVISOR;
  const url = await new Promise((r) => { let t = ''; const c = spawn(process.execPath, [bin, 'chat'], { env }); c.stdout.on('data', (d) => { t += d; }); c.on('close', () => r(new URL(t.trim()))); });
  const { pid } = JSON.parse(readFileSync(path.join(state, 'chat-window.json'), 'utf8')), port = Number(url.port);
  let id;
  try {
    const { cookie } = await ask(port, '/api/enter', { body: { key: url.hash.slice(3) } });
    assert.notEqual((await ask(port, '/api/start', { cookie, body: { tool: 'opencode', at: 'relative' } })).code, 200);
    const begun = await ask(port, '/api/start', { cookie, body: { tool: 'opencode', at, cols: 90, rows: 30 } });
    assert.equal(begun.code, 200, begun.text); id = JSON.parse(begun.text).id;
    const until = async (what) => { let t = ''; for (let i = 0; i < 150; i++) { t = JSON.parse((await ask(port, `/api/screen?id=${id}&v=`, { cookie })).text).lines?.map((l) => l.map(([x]) => x).join('')).join('\n') ?? ''; if (t.includes(what)) return; await new Promise((r) => setTimeout(r, 100)); } assert.fail(`${what} was not seen: ${t}`); };
    await until('SIZE 90x30 in my project');
    assert.equal((await ask(port, '/api/size', { cookie, body: { id, cols: 70, rows: 20 } })).code, 200); await until('SIZE 70x20');
    assert.equal((await ask(port, '/api/type', { cookie, body: { id, data: 'hello' } })).code, 200); await until('GOT hello');
    assert.equal((await ask(port, `/api/chat/${id}/close`, { cookie, body: { id } })).code, 200);
    for (let i = 0; i < 100 && JSON.parse((await ask(port, '/api/chats', { cookie })).text).chats.length; i++) await new Promise((r) => setTimeout(r, 100));
    assert.deepEqual(JSON.parse((await ask(port, '/api/chats', { cookie })).text).chats, []); id = 0;
  } finally { process.kill(pid); if (id) try { process.kill(id); } catch { /* it ended */ } }
});
test('a chat in a wide terminal takes the size of the window while its Terminal tab is open, and its own again after', { timeout: 60000, skip: process.platform === 'win32' || spawnSync('python3', ['-c', '']).status !== 0 }, async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'lr-')), bin = fileURLToPath(new URL('../bin/limitrelay.js', import.meta.url)), state = path.join(dir, 'state');
  for (const d of [state, path.join(dir, 'b')]) mkdirSync(d);
  writeFileSync(path.join(dir, 'b', 'opencode'), `#!${process.execPath}
if (process.argv[2] === '--version') process.exit(console.log('1.0'));
const say = () => process.stdout.write('\\x1b[2J\\x1b[HSIZE ' + process.stdout.columns + 'x' + process.stdout.rows + ' '); process.stdin.setRawMode(true); say(); process.stdout.on('resize', say); setInterval(() => {}, 1000);`, { mode: 0o755 });
  const env = { ...process.env, HOME: dir, LIMITRELAY_HOME: state, PATH: path.join(dir, 'b') + path.delimiter + process.env.PATH, TERM: 'xterm-256color', LIMITRELAY_NO_OPEN: '1', LIMITRELAY_NO_UPDATE_CHECK: '1', LIMITRELAY_NO_NOTIFY: '1' };
  delete env.LIMITRELAY_SUPERVISOR;
  const wide = spawn('python3', ['-c', `import fcntl,os,pty,struct,sys,termios
pid,fd=pty.fork()
if pid==0:
  fcntl.ioctl(0,termios.TIOCSWINSZ,struct.pack('HHHH',50,170,0,0)); os.execvp(sys.argv[1],sys.argv[1:])
while 1:
  try:
    if not os.read(fd,65536): break
  except OSError: break`, process.execPath, bin, 'opencode'], { env, cwd: dir, stdio: 'ignore' });
  const url = await new Promise((r) => { let t = ''; const c = spawn(process.execPath, [bin, 'chat'], { env }); c.stdout.on('data', (d) => { t += d; }); c.on('close', () => r(new URL(t.trim()))); });
  const { pid } = JSON.parse(readFileSync(path.join(state, 'chat-window.json'), 'utf8')), port = Number(url.port), wait = (ms) => new Promise((r) => setTimeout(r, ms));
  try {
    const { cookie } = await ask(port, '/api/enter', { body: { key: url.hash.slice(3) } });
    let id; for (let i = 0; i < 150 && !id; i++) { id = JSON.parse((await ask(port, '/api/chats', { cookie })).text).chats[0]?.id; if (!id) await wait(100); }
    const read = async () => JSON.parse((await ask(port, `/api/screen?id=${id}&v=`, { cookie })).text), size = (d) => /SIZE (\d+)x/.exec(d.lines?.map((l) => l.map(([x]) => x).join('')).join('\n'))?.[1];
    const until = async (n) => { let d; for (let i = 0; i < 80; i++) { d = await read(); if (size(d) === n && String(d.cols) === n) return d; await wait(100); } assert.fail(`${size(d)}, not ${n}`); };
    assert.equal((await until('170')).fits, true);
    assert.equal((await ask(port, '/api/size', { cookie, body: { id, cols: 80, rows: 24 } })).code, 200);
    assert.equal((await until('80')).cols, 80);
    await wait(7000); // nobody looks any more
    const base = readdirSync(state, { recursive: true }).map(String).find((f) => f.endsWith('.out'));
    assert.match(readFileSync(path.join(state, base), 'utf8'), /^170 \d+ say fit/);
  } finally { process.kill(pid); wide.kill(); }
});
test('colours made for a dark terminal can be read on a light one', () => {
  const page = readFileSync(new URL('../src/chat.html', import.meta.url), 'utf8'), at = page.indexOf('const shades = new Map()');
  const shade = (back, c) => new Function(`${page.slice(at, page.indexOf('const grounded'))};ground='${back}';return shade('${c}')`)();
  assert.equal(shade('#0b0f0d', '#ffffff'), 'rgb(255,255,255)');
  assert.ok(Math.max(...shade('#fbfdfc', '#ffffff').match(/\d+/g).map(Number)) < 125);
  assert.ok(Math.min(...shade('#000', '#101010').match(/\d+/g).map(Number)) > 100);
});
test('where the cursor is, as a terminal says it, is not a key', () => {
  for (const f of ['bridge.py', 'bridge.cs']) assert.doesNotMatch(readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8').split('\n').filter((l) => !/^\s*(#|\/\/)/.test(l)).join('\n'), /\[1;1R/);
});
test('the colour behind words is kept', () => {
  const s = new Screen(6, 2); s.write('\x1b[48;2;55;55;55mhi\x1b[49m \x1b[41mx\x1b[0m');
  assert.deepEqual(s.drawn(0)[0].slice(0, 3).map((p) => [p[0], Boolean(p[3])]), [['hi', true], [' ', false], ['x', true]]);
});
test('the terminal knows whether its cursor is shown', () => {
  const s = new Screen(20, 4); s.write('\x1b[?25h\x1b[?1;2004hab');
  assert.deepEqual([s.x, s.y, s.modes.has(25), s.modes.has(1)], [2, 0, true, true]);
  s.write('\x1b[?25l'); assert.ok(!s.modes.has(25));
});
test('links open in the browser of the computer, and a file that could run is only shown', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'lr-')); for (const f of ['a b.md', 'run.command', 'x.bat']) writeFileSync(path.join(dir, f), '');
  process.env.LIMITRELAY_NO_SHOW = '1';
  try {
    assert.deepEqual(show('https://example.com/a?b=1&c=2|calc'), { opened: 'example.com', how: 'browser' });
    assert.equal(show('a b.md:12', dir).how, 'file'); assert.equal(show(path.join(dir, 'a b.md') + '#L3').how, 'file');
    assert.equal(show('run.command', dir).how, 'folder'); assert.equal(show('./x.bat', dir).how, 'folder');
    for (const no of ['', 'javascript:alert(1)', 'tel:1', '//server/share', '\\\\server\\share', 'not-here.md', 'a\nb']) assert.throws(() => show(no, dir), no);
    assert.throws(() => show('a b.md')); // no chat, no folder to look in
  } finally { delete process.env.LIMITRELAY_NO_SHOW; }
  assert.doesNotMatch(readFileSync(new URL('../src/core.js', import.meta.url), 'utf8'), /'start', ''/);
});
test('an address that the terminal broke is whole again', () => {
  const page = readFileSync(new URL('../src/chat.html', import.meta.url), 'utf8'), at = page.indexOf('function whole(');
  const whole = new Function(`${page.slice(at, page.indexOf('\nconst LINE'))};return whole`)(), l = (...t) => t.map((x) => [[x, '', '']]);
  const long = 'https://claude.ai/oauth/authorize?code=true&client_id=9d1c250a&scope=org%3Acreate';
  assert.equal(whole(l('Sign in here:', long.slice(0, 40), long.slice(40, 80), long.slice(80), '', 'Paste code'), 1, long.slice(0, 40)), long);
  assert.equal(whole(l('a line that is a good deal longer than the others', 'see https://a.b/c.', 'next words'), 1, 'https://a.b/c.'), 'https://a.b/c');
});
test('what the terminal shows already is not put above it a second time', () => {
  const page = readFileSync(new URL('../src/chat.html', import.meta.url), 'utf8'), at = page.indexOf('const LETTERS =');
  const from = new Function(`${page.slice(at, page.indexOf('const older = new Map'))};return shownFrom`)(), l = (...t) => t.map((x) => [[x, '', '']]);
  const turns = [['user', 'First question'], ['assistant', 'A long answer\n\n| a | b |'], ['tool', 'Bash: ls'], ['user', 'Second **question**'], ['tool', 'Read: x'], ['assistant', 'Done, see [it](https://a.b).']];
  assert.equal(from(turns, l('> Second question', '', '  Done, see it.')), 3);
  assert.equal(from(turns, l('the end of an answer that began higher up')), 6);
  assert.equal(from([], l('x')), 0);
});
test('the code of the page can be read by a browser', () => {
  const page = readFileSync(new URL('../src/chat.html', import.meta.url), 'utf8').replace('/*PASTE*/', () => readFileSync(new URL('../src/paste.js', import.meta.url), 'utf8').replace(/^export /gm, '')).replace('/*SHARE*/', () => readFileSync(new URL('../src/share.js', import.meta.url), 'utf8').replace(/^export /gm, ''));
  for (const m of page.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script[^>]*>/gi)) new Script(m[1]); // a name given twice stops the whole page
});
test('the page draws tables, and Urdu from right to left', () => {
  const page = readFileSync(new URL('../src/chat.html', import.meta.url), 'utf8'), names = [...page.matchAll(/^(?:async )?function (\w+)\(/gm)].map((m) => m[1]);
  assert.equal(new Set(names).size, names.length);
  const make = (tag, className = '', text = '') => { const n = { tag, className, text, kids: [], style: {}, append(...k) { n.kids.push(...k); } }; n.classList = { add(c) { n.className += ` ${c}`; } }; return n; };
  const rich = new Function('make', 'document', `${page.slice(page.indexOf('/** Words with `code`'), page.indexOf('async function call('))};return rich`)(make, { createTextNode: (t) => make('#', '', t) });
  assert.match(rich('| کام | حال |\n|---|---|\n| ٹیسٹ | ٹھیک ہے |')[0].className, /table right ur/);
  assert.equal(rich('| a | b |\n|---|---|\n| 1 | 2 |')[0].kids[0].kids[1].kids.length, 1);
  assert.equal(rich('a | b')[0].className, 'p');
});
test('a chat that is cut off is opened again where it was; one that you close stays closed', { timeout: 60000, skip: process.platform === 'win32' || spawnSync('python3', ['-c', '']).status !== 0 }, async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'lr-')), bin = fileURLToPath(new URL('../bin/limitrelay.js', import.meta.url)), state = path.join(dir, 'state'), chat = '11111111-2222-4333-8444-555555555555', runs = path.join(dir, 'runs');
  for (const d of [state, path.join(dir, 'b')]) mkdirSync(d);
  writeFileSync(path.join(dir, 'b', 'claude'), `#!${process.execPath}
const fs = require('fs'), a = process.argv.slice(2); if (!a.some((x) => /^--(resume|continue)/.test(x))) process.exit(console.log('1.0'));
fs.appendFileSync(${JSON.stringify(runs)}, a.join(' ') + '\\n'); process.stdout.write('READY'); process.stdin.setRawMode?.(true); const n = fs.readFileSync(${JSON.stringify(runs)}, 'utf8').split('\\n').length - 1;
if (n === 1) setTimeout(() => process.kill(process.pid, 'SIGKILL'), 1500); setInterval(() => {}, 1000);`, { mode: 0o755 });
  const env = { ...process.env, HOME: dir, LIMITRELAY_HOME: state, PATH: path.join(dir, 'b') + path.delimiter + process.env.PATH, TERM: 'xterm-256color', LIMITRELAY_NO_OPEN: '1', LIMITRELAY_NO_UPDATE_CHECK: '1', LIMITRELAY_NO_NOTIFY: '1', LIMITRELAY_NO_BACK: '1' };
  for (const k of ['LIMITRELAY_SUPERVISOR', 'CLAUDECODE', 'CLAUDE_CONFIG_DIR']) delete env[k];
  await new Promise((r) => { spawn(process.execPath, [bin, 'chat'], { env, stdio: 'ignore' }).on('close', r); });
  const { pid } = JSON.parse(readFileSync(path.join(state, 'chat-window.json'), 'utf8')), count = () => { try { return readFileSync(runs, 'utf8').trim().split('\n'); } catch { return []; } }, until = async (what, why) => { for (let i = 0; i < 200; i++) { if (what()) return; await new Promise((r) => setTimeout(r, 100)); } assert.fail(`${why}: ${count()} ${existsSync(path.join(state, 'ended.log')) ? readFileSync(path.join(state, 'ended.log'), 'utf8') : ''}`); };
  const open = () => readdirSync(path.join(state, 'windows')).map((f) => JSON.parse(readFileSync(path.join(state, 'windows', f), 'utf8'))).filter((w) => { try { process.kill(w.pid, 0); return true; } catch { return false; } });
  try {
    spawn('python3', ['-I', fileURLToPath(new URL('../src/host.py', import.meta.url)), '90', '30', path.join(dir, 'log'), process.execPath, bin, 'run', 'claude', '--resume', chat], { env: { ...env, LIMITRELAY_HOSTED: 'one' }, cwd: dir, detached: true, stdio: 'ignore' }).unref();
    await until(() => count().length === 2, 'the AI was cut off, and opened again'); assert.match(readFileSync(path.join(state, 'ended.log'), 'utf8'), /cut off \(137\)/);
    await new Promise((r) => setTimeout(r, 5000)); const was = open()[0].pid; process.kill(was, 'SIGKILL');
    await until(() => count().length === 3 && open().some((w) => w.pid !== was), 'its own program was cut off, and the window opened it again'); assert.match(count()[2], new RegExp(`--resume ${chat}`));
    const now_ = open()[0]; writeFileSync(now_.request, JSON.stringify({ action: 'close' })); await until(() => !open().length, 'it closes'); await new Promise((r) => setTimeout(r, 6000)); assert.equal(count().length, 3, 'one that was closed stays closed');
  } finally { for (const w of open()) try { process.kill(w.pid); } catch { /* it ended */ } process.kill(pid); }
});

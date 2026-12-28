// A reset, and what another window used, must show everywhere at once and be the real figure.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { turn as openCodeTurn } from '../plugin/opencode/format.js';
import { turn, turned } from '../src/live.js';

const temp = () => mkdtempSync(path.join(tmpdir(), 'lr-'));
const url = (f) => JSON.stringify(new URL(f, import.meta.url).href);
const node = (code, dir) => execFileSync(process.execPath, ['--input-type=module', '-e', code], { env: { ...process.env, LIMITRELAY_HOME: dir, PATH: '' }, encoding: 'utf8', timeout: 60000 }).trim();

/** Reports one after the other, and the 5-hour figure kept after each. */
const kept = (reports) => {
  const code = `const c = await import(${url('../src/providers/claude.js')});
    const { readFileSync } = await import('node:fs');
    const t = Math.floor(Date.now() / 1000);
    const got = [];
    for (const [chat, mark, pct, at, source] of ${JSON.stringify(reports)}) {
      c.record({ five_hour: { pct, resets: t + at } }, source ?? 'status line', 'main', { chat, mark });
      got.push(JSON.parse(readFileSync(process.env.LIMITRELAY_HOME + '/claude.json', 'utf8')).windows.five_hour.pct);
    }
    console.log(got.join());`;
  return node(code, temp());
};

test('a limit Claude gives back early shows at the next reply, and idle chats cannot bring the old figure back', () => {
  // `idle` was told 90%; then `busy` hears 2% for the same window
  assert.equal(kept([['idle', 1, 90, 3600], ['busy', 1, 2, 3600], ['busy', 2, 2, 3600], ['idle', 1, 90, 3600], ['busy', 3, 5, 3600]]), '90,90,2,2,5');
  // the chat that saw 90% itself hears 1%
  assert.equal(kept([['a', 1, 90, 3600], ['a', 2, 1, 3600], ['a', 2, 1, 3600]]), '90,1,1');
  // what a tool gave before chats were told apart
  assert.equal(kept([[undefined, undefined, 34, 3600], ['a', 1, 2, 3600], ['a', 2, 3, 3600]]), '34,34,3');
});

test('a chat that was idle over a reset cannot replace the new window', () => {
  assert.equal(kept([['busy', 1, 4, 18000], ['idle', 1, 95, -60], ['idle', 1, 95, 600]]), '4,4,4');
});

test('after a reset the limit shows as empty until it is used again', () => {
  const code = `const c = await import(${url('../src/providers/claude.js')});
    const { readFileSync, writeFileSync } = await import('node:fs');
    const file = process.env.LIMITRELAY_HOME + '/claude.json';
    const t = Math.floor(Date.now() / 1000);
    writeFileSync(file, JSON.stringify({ t: t - 60, windows: { five_hour: { pct: 97, resets: t - 5 }, seven_day: { pct: 8, resets: t + 9000 } } }));
    const five = () => JSON.stringify(JSON.parse(readFileSync(file, 'utf8')).windows.five_hour);
    const got = [];
    for (const mark of [1, 2]) { c.record({ seven_day: { pct: 8, resets: t + 9000 } }, 'status line', 'main', { chat: 'a', mark }); got.push(five()); }
    c.record({ five_hour: { pct: 1, resets: t + 18000 } }, 'status line', 'main', { chat: 'a', mark: 3 }); got.push(JSON.parse(five()).pct);
    console.log(got.join(' '));`;
  assert.equal(node(code, temp()), '{"pct":0,"resets":null} {"pct":0,"resets":null} 1');
});

test('two busy chats that differ by a point keep the higher figure', () => {
  assert.equal(kept([['a', 1, 40, 3600], ['b', 1, 39, 3600], ['b', 2, 39, 3600], ['a', 2, 41, 3600], ['b', 3, 42, 3600]]), '40,40,40,41,42');
});

test('an idle chat repeating itself does not touch the file, so other windows are not woken', () => {
  const code = `const c = await import(${url('../src/providers/claude.js')});
    const { stamp } = await import(${url('../src/live.js')});
    const w = () => ({ five_hour: { pct: 10, resets: Math.floor(Date.now() / 1000) + 3600 } });
    c.record(w(), 'status line', 'main', { chat: 'a', mark: 1 });
    const before = stamp();
    await new Promise((r) => setTimeout(r, 30));
    c.record(w(), 'status line', 'main', { chat: 'a', mark: 1 });
    const same = stamp() === before;
    c.record(w(), 'status line', 'main', { chat: 'a', mark: 2 });
    console.log(same, stamp() !== before);`;
  assert.equal(node(code, temp()), 'true true');
});

test('the next reset is known, and figures read before one are out of date after it', () => {
  const rows = [{ windows: { five_hour: { pct: 90, resets: 100 }, seven_day: { pct: 5, resets: 900 } } }, { windows: { month: { pct: 1, resets: null } } }, {}];
  assert.deepEqual([turn(rows, 50), turn(rows, 101), turn(rows, 901), turn(null, 1)], [100, 900, null, null]);
  assert.deepEqual([turned(rows, 50, 99), turned(rows, 50, 101), turned(rows, 101, 200)], [false, true, false]);
  assert.deepEqual([openCodeTurn(rows, 50), openCodeTurn(rows, 901), openCodeTurn(null)], [100, null, null]);
});

test('a Codex chat at work is noticed by what it writes', async () => {
  const dir = temp();
  const day = new Date();
  const code = `const { used } = await import(${url('../src/providers/codex.js')}); console.log(used('main') > 0);`;
  const run = () => execFileSync(process.execPath, ['--input-type=module', '-e', code], { env: { ...process.env, LIMITRELAY_HOME: path.join(dir, 'state'), CODEX_HOME: '', HOME: dir, USERPROFILE: dir }, encoding: 'utf8' }).trim();
  assert.equal(run(), 'false');
  const today = path.join(dir, '.codex', 'sessions', String(day.getFullYear()), String(day.getMonth() + 1).padStart(2, '0'), String(day.getDate()).padStart(2, '0'));
  mkdirSync(today, { recursive: true });
  writeFileSync(path.join(today, 'rollout.jsonl'), '{}');
  assert.equal(run(), 'true');
});

test('what every widget reads says when to look again', () => {
  const dir = temp();
  const resets = Math.floor(Date.now() / 1000) + 3600;
  writeFileSync(path.join(dir, 'claude.json'), JSON.stringify({ t: resets - 3600, windows: { five_hour: { pct: 90, resets } } }));
  writeFileSync(path.join(dir, 'rows.json'), JSON.stringify({ t: resets, rows: [] }));
  const code = `const { view } = await import(${url('../src/widget.js')}); const { readNow } = await import(${url('../src/index.js')}); console.log(view(readNow()).turn);`;
  assert.equal(Number(node(code, dir)), resets);
});

test('the terminal panel shows another window\'s reading, and a reset, within a second', { skip: process.platform === 'win32' }, async (t) => {
  const dir = temp();
  const bar = path.join(dir, 'bar.js');
  const reading = path.join(dir, 'claude.json');
  // the panel's figures: what is stored, or 0 once the limit started again
  writeFileSync(bar, `const w = JSON.parse(require('fs').readFileSync(${JSON.stringify(reading)}));
    const over = Date.now() / 1000 > w.resets;
    console.log(JSON.stringify({ lines: ['USED-' + (over ? 0 : w.pct) + '-'], keys: [], turn: over ? null : w.resets }));`);
  const save = (pct, resets) => writeFileSync(reading, JSON.stringify({ pct, resets }));
  save(80, Date.now() / 1000 + 3600);
  const opts = { rows: 2, request: path.join(dir, 'request.json'), dir, bar: [process.execPath, bar] };
  const drive = fileURLToPath(new URL('./drive.py', import.meta.url));
  const bridge = fileURLToPath(new URL('../src/bridge.py', import.meta.url));
  const child = spawn('python3', [drive, '[["USED-0-", "q"]]', 'python3', '-I', bridge, JSON.stringify(opts), process.execPath, '-e', 'process.stdin.once("data", () => process.exit(0)); setTimeout(() => process.exit(0), 30000)']);
  const log = path.join(dir, 'when.json');
  writeFileSync(bar, `${readFileSync(bar)}\nrequire('fs').appendFileSync(${JSON.stringify(log)}, Date.now() + ' ' + (over ? 0 : w.pct) + '\\n');`);
  const closed = new Promise((r) => child.on('close', r));
  t.after(() => child.kill());
  const when = async (pct) => {
    for (let i = 0; i < 200; i++) {
      let line;
      try { line = readFileSync(log, 'utf8').split('\n').find((l) => l.endsWith(` ${pct}`)); } catch { /* not yet */ }
      if (line) return Number(line.split(' ')[0]);
      await new Promise((r) => setTimeout(r, 50));
    }
    throw new Error(`never read ${pct}`);
  };
  await when(80);
  const changed = Date.now();
  const resets = changed / 1000 + 2.2;
  save(85, resets);
  assert.ok(await when(85) - changed < 1000);
  assert.ok(await when(0) - resets * 1000 < 1000);
  assert.equal(await closed, 0);
});

test('the clock runs in the terminal panel by itself, and stays inside it', { skip: process.platform === 'win32' }, async () => {
  const { box } = await import('../src/render.js');
  const dir = temp();
  const rows = [{ provider: 'claude', label: '', active: true, note: '', windows: {}, t: 1 }];
  for (const cols of [70, 100, 175]) {
    const lines = box(rows, 'claude', cols, [], 8);
    assert.ok(lines.clock, `${cols} columns have a clock`);
    assert.ok(lines.clock.col + (lines.clock.kind === 'big' ? 37 : 14) <= cols, `${cols}: inside the frame`);
  }
  assert.equal(box(rows, 'claude', 40, [], 8).clock ?? null, null);
  const bar = path.join(dir, 'bar.js');
  const spec = { ...box(rows, 'claude', 100, [], 8).clock, kind: 'small', cols: 80, rows: 2, line: 0, col: 40 };
  writeFileSync(bar, `console.log(JSON.stringify({ lines: ['PANEL'], keys: [], clock: ${JSON.stringify(spec)} }));`);
  const opts = { rows: 2, request: path.join(dir, 'request.json'), dir, bar: [process.execPath, bar] };
  const bridge = fileURLToPath(new URL('../src/bridge.py', import.meta.url));
  const code = `import os,pty,sys,struct,fcntl,termios,time
pid, fd = pty.fork()
if pid == 0:
    time.sleep(0.2)
    os.execvp('python3', ['python3', '-I', *sys.argv[1:]])
fcntl.ioctl(fd, termios.TIOCSWINSZ, struct.pack('HHHH', 24, 80, 0, 0))
data = b''
while True:
    try: got = os.read(fd, 65536)
    except OSError: break
    if not got: break
    data += got
sys.stdout.buffer.write(data)`;
  const child = spawn('python3', ['-c', code, bridge, JSON.stringify(opts), process.execPath, '-e', 'setTimeout(() => {}, 4000)']);
  let out = '';
  child.stdout.on('data', (d) => { out += d; });
  await new Promise((r) => child.on('close', r));
  const times = [...out.matchAll(/\x1b\[23;40H\x1b\[0m\x1b\[1;36m([ \d]\d:\d\d:\d\d)\x1b\[22;35m(\.\d\d)/g)].map((m) => m[1] + m[2]);
  assert.ok(new Set(times).size > 8, `it moves: ${times.length} times`);
});

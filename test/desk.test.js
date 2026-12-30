// Speak and picture at the computer: what comes of them goes into the chat box, and is not sent.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const dir = realpathSync(mkdtempSync(path.join(tmpdir(), 'lr-desk-')));
process.env.LIMITRELAY_HOME = path.join(dir, 'state');
delete process.env.LIMITRELAY_SUPERVISOR;
const { here, result, sound, state } = await import('../src/desk.js');
const { bar, box } = await import('../src/render.js');
const { language } = await import('../src/voice.js');
const { writeJson } = await import('../src/core.js');
const bin = fileURLToPath(new URL('../bin/limitrelay.js', import.meta.url));
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const env = { ...process.env, LIMITRELAY_NO_UPDATE_CHECK: '1' };
const lmr = (args, more = {}) => spawnSync(process.execPath, [bin, ...args], { encoding: 'utf8', env: { ...env, ...more } });

test('the sound is found in a wav file, also after other parts or when it was not closed', () => {
  const part = (name, data, size = data.length) => { const h = Buffer.alloc(8); h.write(name); h.writeUInt32LE(size, 4); return Buffer.concat([h, data]); };
  const said = Buffer.from([1, 2, 3, 4]);
  const head = Buffer.from('RIFF\0\0\0\0WAVE');
  assert.deepEqual(sound(Buffer.concat([head, part('fmt ', Buffer.alloc(16)), part('FLLR', Buffer.alloc(40)), part('data', said)])), said);
  assert.deepEqual(sound(Buffer.concat([head, part('data', said, 0)])), said);
  assert.equal(sound(Buffer.from('nothing')).length, 0);
});

test('a picture goes to the window that asked, and to no other', () => {
  const file = path.join(dir, 'a photo.png');
  writeFileSync(file, PNG);
  const request = path.join(dir, 'one.json');
  lmr(['picture', file], { LIMITRELAY_SUPERVISOR: request });
  assert.match(readFileSync(`${request}.put`, 'utf8'), /^\x1b\[200~.*pictures.[0-9a-f]{18}\.png"?\x1b\[201~ $/);
  // for the Claude panel, which asks for it once
  lmr(['picture', '--work', '--for=chat-1', file]);
  assert.deepEqual(result('chat-2'), { what: '', text: '' });
  assert.match(JSON.parse(lmr(['picture', '--result=chat-1']).stdout).text, /[0-9a-f]{18}\.png"? $/);
  assert.equal(result('chat-1').text, '');
  assert.match(lmr(['picture', path.join(dir, 'none.png')]).stderr, /no file/);
  assert.match(lmr(['audio', path.join(dir, 'none.ogg')]).stderr, /no file/);
  assert.match(lmr(['audio', file]).stderr, /not a sound file/);
  assert.equal(state(), null);
});

test('the panel shows speak and picture on the right of its head, and what is going on', () => {
  const rows = [{ provider: 'codex', label: 'a-long-account-name', account: 'x', active: true, t: Date.now() / 1000, windows: { five_hour: { pct: 10, resets: null } } }];
  const plain = (l) => l.replace(/\x1b\[[0-9;]*m|\x1b\]8;;[^\x07]*\x07/g, '');
  const keys = (now) => [{ key: 'v', label: 'speak', now }, { key: 'p', label: 'picture' }];
  assert.match(plain(box(rows, 'codex', 120, keys(null), 8)[0]), /(🎤 F2  (?:🔊 F3  )?📷 F4|F2 speak · (?:F3 listen · )?F4 picture)(?:.*all keys)? +(used · time to reset +)?─╮$/); // Windows names its columns there
  assert.match(plain(box(rows, 'codex', 120, keys({ what: 'Listening', live: true }), 8)[0]), /● Listening · F2 when done/);
  assert.match(plain(bar(rows, 'codex', 120, keys(null))[1]), /v +speak/);
  for (const cols of [40, 60, 76, 90, 120, 200]) for (const now of [null, { what: 'Listening', live: true }, { what: 'The microphone is not allowed: a long story', live: false }]) {
    for (const l of box(rows, 'codex', cols, keys(now), 8)) assert.equal(plain(l).length, cols - 1, `${cols} ${plain(l)}`);
  }
  // an older panel gets neither key: it would take them for a move
  const old = JSON.parse(lmr(['bar', '--tool=codex', '--cols=120', '--height=8']).stdout).keys.map((k) => k.key);
  assert.ok(!old.includes('v') && !old.includes('p'));
  assert.ok(JSON.parse(lmr(['bar', '--tool=codex', '--cols=120', '--height=8', '--desk']).stdout).keys.some((k) => k.key === 'v'));
});

test('only the window that listens says so', () => {
  writeJson(path.join(process.env.LIMITRELAY_HOME, 'desk.json'), { kind: 'speak', what: 'Listening', live: true, pid: process.pid, request: 'mine' });
  assert.equal(here('mine').what, 'Listening');
  assert.equal(here('other'), null);
  lmr(['speak', '--toggle']); // the second press ends it
  assert.ok(existsSync(path.join(process.env.LIMITRELAY_HOME, 'desk.stop')));
  writeJson(path.join(process.env.LIMITRELAY_HOME, 'desk.json'), { kind: 'speak', what: 'Listening', pid: 99999999 });
  assert.equal(state(), null);
});

test('the language you speak is kept', () => {
  assert.equal(language(), 'auto');
  assert.match(lmr(['voice', 'ur']).stdout, /Urdu/);
  assert.equal(language(), 'ur');
  lmr(['voice', 'auto']);
  assert.equal(language(), 'auto');
});

test('in the box of any AI, not sent until you press Enter', { skip: process.platform === 'win32', timeout: 40000 }, () => {
  const place = path.join(dir, 'bin');
  mkdirSync(place);
  const python = spawnSync('python3', ['-c', 'import sys; print(sys.executable)'], { encoding: 'utf8' }).stdout.trim();
  // shows its box, and writes down what it was sent; asked for "put", it has LimitRelay put something there
  const ai = `#!${process.execPath}
const fs = require('fs'); let b = '';
process.stdin.setRawMode(true); process.stdout.write('\\x1b[?2004hREADY');
process.stdin.on('data', (d) => { for (const c of String(d).replace(/\\x1b\\[20[01]~/g, '')) {
  if (c !== '\\r') { b += c; if (b.endsWith('from the microphone ')) process.stdout.write('ARRIVED'); continue; }
  fs.appendFileSync('sent', b + '\\n'); if (b === 'put') { fs.writeFileSync(process.env.LIMITRELAY_SUPERVISOR + '.put', '\\x1b[200~said from the microphone \\x1b[201~'); } else process.exit(0); b = '';
} });
`;
  for (const [name, text] of [['python3', `#!/bin/sh\nexec "${python}" "$@"\n`], ['opencode', ai]]) { writeFileSync(path.join(place, name), text); chmodSync(path.join(place, name), 0o755); }
  const drive = fileURLToPath(new URL('./drive.py', import.meta.url));
  const r = spawnSync(python, [drive, JSON.stringify([['READY', ''], ['speak', '\x1d'], ['LimitRelay: ', 'f'], ['speak', 'put\r'], ['ARRIVED', 'and typed\r']]), process.execPath, bin, 'opencode'], { cwd: dir, encoding: 'utf8', timeout: 30000,
    env: { PATH: `${place}:/usr/bin:/bin`, HOME: dir, LIMITRELAY_HOME: path.join(dir, 'state2'), TERM: 'xterm', LIMITRELAY_NO_NOTIFY: '1', LIMITRELAY_NO_UPDATE_CHECK: '1' } });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.ok(existsSync(path.join(dir, 'state2', 'asked-all')), 'Ctrl+] f asks every account');
  assert.deepEqual(readFileSync(path.join(dir, 'sent'), 'utf8').trim().split('\n'), ['put', 'said from the microphone and typed']);
});

test('the limits of an account no chat uses are read from what Claude Code says itself', async () => {
  const { fromUsage, moment } = await import('../src/providers/claude.js');
  const t = Date.UTC(2026, 11, 28, 5, 30) / 1000; // 10:30 in Karachi
  assert.deepEqual(fromUsage(`You are using your subscription\n\nCurrent session: 27% used · 3h 30m of 5h · resets Dec 28 at 12pm (Asia/Karachi)\nCurrent week (all models): 31% used · day 5 of 7 · resets Dec 30 at 3:30pm (Asia/Karachi)\nCurrent week (Opus): 3% used`, t),
    { five_hour: { pct: 27, resets: Date.UTC(2026, 11, 28, 7) / 1000 }, seven_day: { pct: 31, resets: Date.UTC(2026, 11, 30, 10, 30) / 1000 } });
  assert.deepEqual(fromUsage('Current session: 0% used\n', t), { five_hour: { pct: 0, resets: null } });
  assert.deepEqual(fromUsage('Please log in', t), {});
  assert.equal(moment('Jan 2 at 1am (America/New_York)', t), Date.UTC(2027, 0, 2, 6) / 1000);
  assert.equal(moment('12am (UTC)', t), Date.UTC(2026, 11, 29) / 1000);
});

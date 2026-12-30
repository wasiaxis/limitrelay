// "/lmr ..." typed in the chat box of any AI is run by LimitRelay; the AI never gets it.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { KEYS } from '../src/help.js';
import { words } from '../src/inside.js';

const bin = fileURLToPath(new URL('../bin/limitrelay.js', import.meta.url));
const src = fileURLToPath(new URL('../src', import.meta.url));
const drive = fileURLToPath(new URL('./drive.py', import.meta.url));

test('the words of a typed line', () => {
  assert.deepEqual(words('/lmr relay codex --note="finish the tests"'), ['relay', 'codex', '--note=finish the tests']);
  assert.deepEqual(words('/limitrelay'), []);
  assert.deepEqual(words("task add 'write it'"), ['task', 'add', 'write it']);
});

test('which typed lines are for LimitRelay', { skip: process.platform === 'win32' }, () => {
  const lines = {
    yes: [['/lmr\r'], ['/', 'l', 'm', 'r', '\r'], ['1', '/lmr remote\r'], ['hello\r', '/lmr a\r'], ['\x1b', '/lmr a\r'], ['\x1b[A', '\x03', '/lmr a\r'], ['/lmx', '\x7f', 'r a\r'],
      ['/lmr a', '\x1b[13u'], ['/lmr a', '\x1b[97;1:3u', '\r'], ['/lmr\x1b[I a\x1b[<0;3;4M\r'], ['\x1b[200~/lmr a\x1b[201~', '\r'], ['\x1b]11;rgb:1/2/3\x07/lmr a\r']],
    no: [['see /lmr a\r'], ['/lmrx\r'], ['/lmr a'], ['\x1b[200~/lmr a\nb\x1b[201~', '\r'], ['hi', '\x1b[D', '/lmr\r'], ['/lmr a', '\x1b[A', '\r'], ['lmr a\r'], ['/model\r']],
  };
  const r = spawnSync('python3', ['-B', '-c', `import json, sys
sys.path.insert(0, sys.argv[1])
import bridge
def last(chunks):
    line = bridge.Typed()
    return [line.feed(c) for c in chunks][-1]
print(json.dumps({k: [bool(last(c)) for c in v] for k, v in json.loads(sys.argv[2]).items()}))`, src, JSON.stringify(lines)], { encoding: 'utf8' });
  const got = JSON.parse(r.stdout || assert.fail(r.stderr));
  lines.yes.forEach((l, i) => assert.ok(got.yes[i], JSON.stringify(l)));
  lines.no.forEach((l, i) => assert.ok(!got.no[i], JSON.stringify(l)));
});

function place(scripts) {
  const dir = realpathSync(mkdtempSync(path.join(tmpdir(), 'lr-in-')));
  mkdirSync(path.join(dir, 'bin'));
  const python = spawnSync('python3', ['-c', 'import sys; print(sys.executable)'], { encoding: 'utf8' }).stdout.trim();
  for (const [name, text] of Object.entries({ python3: `#!/bin/sh\nexec "${python}" "$@"\n`, ...scripts })) { writeFileSync(path.join(dir, 'bin', name), text); chmodSync(path.join(dir, 'bin', name), 0o755); }
  const env = { PATH: `${path.join(dir, 'bin')}:/usr/bin:/bin`, HOME: dir, LIMITRELAY_HOME: path.join(dir, 'state'), TERM: 'xterm', LIMITRELAY_NO_NOTIFY: '1', LIMITRELAY_NO_UPDATE_CHECK: '1' };
  return { dir, env, run: (steps, args) => { const r = spawnSync(python, [drive, JSON.stringify(steps), process.execPath, ...args], { env, cwd: dir, encoding: 'utf8', timeout: 45000 }); assert.equal(r.status, 0, r.stdout.slice(-1500) + r.stderr); return r.stdout; } };
}
// an AI that writes down what it is sent
const ai = (box, log) => `#!${process.execPath}
const fs = require('fs'); let b = '';
process.stdin.setRawMode(true); process.stdout.write('\\x1b[?2004h${box}');
process.stdin.on('data', (d) => { for (const c of String(d).replace(/\\x1b\\[20[01]~/g, '')) { if (c === '\\r') { fs.appendFileSync('${log}', JSON.stringify([b, process.argv.slice(2)]) + '\\n'); process.stdout.write('GOT-' + b.slice(0, 4)); if (b === 'quit') process.exit(0); b = ''; } else if (c === '\\x7f') b = b.slice(0, -1); else b += c; } });
`;

test('/lmr runs in the chat of an AI, which never sees it', { skip: process.platform === 'win32', timeout: 60000 }, () => {
  const at = place({ opencode: ai('READY', 'sent') });
  const out = at.run([['READY', '/lmr version\r'], ['another command', 'about\r'], ['WasiAxis (', '\r'], ['\x1b[?1049l', 'quit\r']], [bin, 'opencode']);
  assert.match(out, /\n?\d+\.\d+\.\d+/);
  assert.match(out, /goes back to OpenCode/);
  assert.deepEqual(readFileSync(path.join(at.dir, 'sent'), 'utf8').trim().split('\n').map((l) => JSON.parse(l)[0]), ['quit']);
});

test('/lmr relay moves the chat, and an AI that takes no first message gets it typed', { skip: process.platform === 'win32', timeout: 60000 }, () => {
  const at = place({ opencode: ai('READY', 'sent'), kimi: ai('Trust this project? context: 0%', 'kimi') });
  at.run([['READY', '/lmr relay kimi\r'], ['GOT-', 'quit\r']], [bin, 'opencode']);
  const [[said, args]] = readFileSync(path.join(at.dir, 'kimi'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  assert.match(said, /handoff/i);
  assert.equal(args[0], '--add-dir');
});

test('a message from the phone does not mix with what is half written at the computer', { skip: process.platform === 'win32', timeout: 60000 }, async () => {
  const at = place({ opencode: ai('READY', 'sent') });
  const state = path.join(at.dir, 'state');
  mkdirSync(state);
  writeFileSync(path.join(state, 'remote.on'), '');
  writeFileSync(path.join(at.dir, 'phone.mjs'), `import { existsSync, readdirSync, readFileSync, writeFileSync, renameSync, rmSync } from 'node:fs';
const dir = ${JSON.stringify(path.join(state, 'requests'))};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let out; for (let i = 0; i < 200 && !out; i++) { await wait(50); try { out = readdirSync(dir).find((f) => f.endsWith('.out')); } catch {} }
const base = dir + '/' + out.slice(0, -4);
const say = async (text) => { writeFileSync(base + '.new', '\\0say\\n' + text); renameSync(base + '.new', base + '.keys'); for (let i = 0; i < 200 && !existsSync(base + '.said'); i++) await wait(50); const r = readFileSync(base + '.said', 'utf8'); rmSync(base + '.said'); return r; };
await wait(2500);
const all = [await say('from the phone'), await say('/status')];
writeFileSync(${JSON.stringify(path.join(at.dir, 'answers'))}, readFileSync(base + '.out', 'utf8').split('\\n')[0] + '|' + all.join('|'));
`);
  const { spawn } = await import('node:child_process');
  const phone = spawn(process.execPath, [path.join(at.dir, 'phone.mjs')], { stdio: 'inherit' });
  // half a sentence, then the phone sends, then the rest and Enter: "quit" ends the AI
  at.run([['READY', 'half a '], ['GOT-from', ''], ['GOT-from', 'sentence\r'], ['GOT-half', 'quit\r']], [bin, 'opencode']);
  if (phone.exitCode === null) await new Promise((r) => phone.on('close', r));
  assert.deepEqual(readFileSync(path.join(at.dir, 'sent'), 'utf8').trim().split('\n').map((l) => JSON.parse(l)[0]), ['from the phone', 'half a sentence', 'quit']);
  assert.match(readFileSync(path.join(at.dir, 'answers'), 'utf8'), /^\d+ \d+ say fit \d+\|ok\|/);
});

test('Ctrl+V puts every copied picture into the chat, and is left alone when none was copied', { skip: process.platform === 'win32', timeout: 90000 }, (t) => {
  const mac = process.platform === 'darwin';
  const seen = `#!${process.execPath}\nprocess.stdin.setRawMode(true); process.stdout.write('\\x1b[?2004hREADY');\nlet all = ''; process.stdin.on('data', (d) => { all += d; const n = all.split('201~').length - 1; if (String(d).includes('\\x16')) process.stdout.write('PLAIN-KEY'); if (n && String(d).includes('201~')) process.stdout.write('PICTURES-' + n + JSON.stringify(all)); if (String(d) === 'q') process.exit(0); });\n`;
  const at = place({ opencode: seen, ...(mac ? {} : { xclip: '#!/bin/sh\n[ "$4" = text/uri-list ] && [ -f "$HOME/copied" ] && cat "$HOME/copied"\nexit 0\n' }) });
  const files = ['one.png', 'a b.png'].map((n) => path.join(at.dir, n));
  for (const f of files) writeFileSync(f, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'));
  const board = `limitrelay-test-${process.pid}`;
  const copy = (list) => {
    if (!mac) return writeFileSync(path.join(at.dir, 'copied'), list.map((f) => new URL(`file://${encodeURI(f)}`).href).join('\r\n'));
    const r = spawnSync('/usr/bin/osascript', ['-l', 'JavaScript', '-e', `ObjC.import('AppKit'); function run([name, ...files]) { const b = $.NSPasteboard.pasteboardWithName($(name)); b.clearContents; if (files.length) b.writeObjects($(files.map((f) => $.NSURL.fileURLWithPath($(f))))); }`, board, ...list], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
  };
  at.env.LIMITRELAY_CLIPBOARD = board;
  t.after(() => mac && copy([]));
  copy(files);
  const out = at.run([['READY', '\x16'], ['PICTURES-2', 'q']], [bin, 'opencode']);
  assert.equal(out.match(/pictures\/[0-9a-f]{18}\.png/g)?.length >= 2, true, out.slice(-600));
  copy([]);
  at.run([['READY', '\x16'], ['PLAIN-KEY', 'q']], [bin, 'opencode']);
});

test('a table copied from a page is pasted as one, and other words as they were', { skip: process.platform === 'win32', timeout: 90000 }, (t) => {
  const mac = process.platform === 'darwin', html = '<table><tr><th>کام</th><th>Size</th></tr><tr><td>one</td><td>5</td></tr></table>';
  const at = place({ opencode: `#!${process.execPath}\nprocess.stdin.setRawMode(true); process.stdout.write('\\x1b[?2004hREADY'); let all = '', n = 0; process.stdin.on('data', (d) => { all += d; if (String(d) === 'q') process.exit(0); if (all.endsWith('\\x1b[201~')) { process.stdout.write('GOT' + ++n + JSON.stringify(all) + 'END'); all = ''; } });`,
    ...(mac ? {} : { xclip: `#!/bin/sh\n[ "$4" = text/html ] && printf '%s' '${html}'\nexit 0\n` }) });
  const board = `limitrelay-page-${process.pid}`, put = (text) => { const r = spawnSync('/usr/bin/osascript', ['-l', 'JavaScript', '-e', `ObjC.import('AppKit'); function run([name, text]) { const b = $.NSPasteboard.pasteboardWithName($(name)); b.clearContents; if (text) b.setStringForType($(text), $('public.html')); }`, board, text], { encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr); };
  if (mac) { put(html); t.after(() => put('')); }
  at.env.LIMITRELAY_CLIPBOARD = board;
  const out = at.run([['READY', '\x16'], ['GOT1', '\x1b[200~کام\tSize\none\t5\x1b[201~'], ['GOT2', '\x1b[200~else\twhere\x1b[201~'], ['GOT3', 'q']], [bin, 'opencode']);
  const got = [...out.replace(/[\r\n]/g, '').matchAll(/GOT(\d)("(?:[^"\\]|\\.)*")END/g)].map((m) => JSON.parse(m[2]).replace(/\x1b\[20[01]~/g, ''));
  const table = '| کام | Size |\n| --- | --- |\n| one | 5 |';
  assert.deepEqual(got, [table, table, 'else\twhere']);
});

test('F2 speaks, F4 adds pictures and Ctrl+] h lists the keys; the AI gets none of them', { skip: process.platform === 'win32', timeout: 60000 }, () => {
  const at = place({ opencode: ai('READY', 'sent') });
  const r = spawnSync('python3', ['-B', '-c', `import sys
sys.path.insert(0, sys.argv[1])
import bridge
print(sorted({v[0] for v in bridge.DIRECT.values()}), bridge.DIRECT[b"\\x1bOQ"][0], bridge.DIRECT[b"\\x1bOS"][0])`, src], { encoding: 'utf8' });
  assert.equal(r.stdout.trim(), "['chat', 'listen', 'picture', 'speak'] speak picture", r.stderr);
  const out = at.run([['READY', '\x1d'], ['', 'h'], ['move to the next AI with room', '\r'], ['\x1b[?1049l', 'quit\r']], [bin, 'opencode']);
  assert.match(out, /F2 .*speak/);
  assert.deepEqual(readFileSync(path.join(at.dir, 'sent'), 'utf8').trim().split('\n').map((l) => JSON.parse(l)[0]), ['quit']);
});

test('the shortcuts page and the list in the terminal name the same keys', () => {
  const page = readFileSync(new URL('../docs/shortcuts.md', import.meta.url), 'utf8');
  for (const [, list] of KEYS) for (const [key] of list) for (const k of key.split('  ').flatMap((x) => (/^. . .$/.test(x) ? x.split(' ') : x.split('-')))) assert.ok(page.includes(k), k);
});

// The Windows panel, in a real pseudo console.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { bridgeArgs, commandLine, powershellExe } from '../src/winbridge.js';

test('command lines are quoted for Windows', () => {
  assert.equal(commandLine('C:\\a b\\x.exe', ['say "hi"', 'c:\\d\\']), '"C:\\a b\\x.exe" "say \\"hi\\"" "c:\\d\\\\"');
  assert.equal(commandLine('C:\\n\\codex.cmd', ['resume', 'a b']), 'cmd.exe /d /s /c ""C:\\n\\codex.cmd" "resume" "a b""');
});

test('a CLI gets a shorter console with the panel under it; Ctrl+] picks an action', { skip: !powershellExe() }, async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'lr-'));
  const cli = path.join(dir, 'cli.js');
  writeFileSync(cli, `console.log('ROWS=' + process.stdout.rows);
process.stdin.setRawMode(true);
process.stdin.on('data', (d) => { process.stdout.write('SAW' + JSON.stringify(String(d)).replace(/\\x7f/g, '\\\\u007f'));  if (String(d).includes('q')) process.exit(3); });`);
  const bar = path.join(dir, 'bar.js');
  writeFileSync(bar, `console.log('L\\tPANEL-ONE\\nL\\tPANEL-2\\nL\\tPANEL-3\\nL\\tPANEL-4\\nL\\tPANEL-5\\nL\\tPANEL-SIX\\nD\\tDETAIL-LINE\\nK\\td\\t{}\\tdetails\\nK\\t1\\t{"action":"relay"}\\tother');`);
  const inside = path.join(dir, 'inside.js');
  writeFileSync(inside, `console.log('INSIDE<' + process.env.LIMITRELAY_LINE + '>' + process.argv[2]);`);
  const request = path.join(dir, 'request.json');
  writeFileSync(path.join(dir, 'remote.on'), '');
  const child = spawn(powershellExe(), bridgeArgs({ rows: 6, request, dir, bar: [process.execPath, bar], inside: [process.execPath, inside, 'a b'] }, process.execPath, [cli]),
    { env: { ...process.env, LIMITRELAY_SIZE: '100x30' } });
  let out = '';
  let err = '';
  child.stdout.on('data', (d) => { out += d; });
  child.stderr.on('data', (d) => { err += d; });
  const closed = new Promise((resolve) => child.on('close', resolve));
  const seen = async (text) => {
    for (let i = 0; i < 600 && !out.includes(text); i++) await new Promise((r) => setTimeout(r, 100));
    assert.ok(out.includes(text), `never saw ${text}\n${JSON.stringify(out.slice(-1500))}\n${err.slice(-1500)}`);
  };
  try {
    await seen('ROWS=24'); // 30 lines less the 6 line panel
    await seen('PANEL-SIX');
    child.stdin.write('\x1d');
    await seen('1 other');
    child.stdin.write('d');
    await seen('DETAIL-LINE');
    child.stdin.write('x'); // back
    child.stdin.write('\x1d');
    await new Promise((r) => setTimeout(r, 500));
    child.stdin.write('1');
    for (let i = 0; i < 100 && !existsSync(request); i++) await new Promise((r) => setTimeout(r, 100));
    assert.equal(JSON.parse(readFileSync(request, 'utf8')).action, 'relay');
    // a LimitRelay command typed in the chat box runs, and the CLI never gets its Enter
    await new Promise((r) => setTimeout(r, 300));
    child.stdin.write('/lmr best\r');
    await seen('INSIDE</lmr best>a b');
    await seen('\x1b[?1049l');
    assert.doesNotMatch(out, /SAW"[^"]*\\r/);
    await new Promise((r) => setTimeout(r, 500));
    // a message from the phone: the half written line is taken out, and put back after it
    child.stdin.write('half');
    await new Promise((r) => setTimeout(r, 500));
    writeFileSync(`${request}.new`, '\0say\nphone');
    renameSync(`${request}.new`, `${request}.keys`);
    for (let i = 0; i < 200 && !existsSync(`${request}.said`); i++) await new Promise((r) => setTimeout(r, 50));
    assert.equal(readFileSync(`${request}.said`, 'utf8'), 'ok');
    const read = () => [...out.matchAll(/SAW("(?:[^"\\]|\\.)*")/g)].map((m) => JSON.parse(m[1])).join('');
    for (let i = 0; i < 200 && !read().endsWith('phone\rhalf'); i++) await new Promise((r) => setTimeout(r, 50)); // “half” is there twice: wait for the second
    const got = read();
    assert.match(got, /half[\x7f\b]{4}phone\rhalf$/);
    child.stdin.write('q');
    assert.equal(await closed, 3, err);
  } finally { child.kill(); }
});

test('paste asks for the copied pictures and puts them in', { skip: !powershellExe(), timeout: 60000 }, async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'lr-')), request = path.join(dir, 'request.json');
  const file = (name, text) => { writeFileSync(path.join(dir, name), text); return path.join(dir, name); };
  const cli = file('cli.js', `process.stdin.setRawMode(true); console.log('READY'); process.stdin.on('data', (d) => { console.log('SAW' + JSON.stringify(String(d))); if (String(d).includes('q')) process.exit(0); });`);
  const bar = file('bar.js', `console.log('L\\tONE\\nL\\tTWO');`);
  const us = file('us.js', `const fs = require('fs'), r = ${JSON.stringify(request)}; fs.writeFileSync(r + '.new', 'PUT-' + process.argv.slice(2).join('+')); fs.renameSync(r + '.new', r + '.put');`);
  const child = spawn(powershellExe(), bridgeArgs({ rows: 2, request, dir, bar: [process.execPath, bar], inside: [process.execPath, us, 'inside'] }, process.execPath, [cli]), { env: { ...process.env, LIMITRELAY_SIZE: '100x30' } });
  let out = '', err = '';
  child.stdout.on('data', (d) => { out += d; }); child.stderr.on('data', (d) => { err += d; });
  const closed = new Promise((r) => child.on('close', r));
  const seen = async (text) => { for (let i = 0; i < 300 && !out.includes(text); i++) await new Promise((r) => setTimeout(r, 100)); assert.ok(out.includes(text), `never saw ${text}\n${JSON.stringify(out.slice(-1200))}\n${err.slice(-800)}`); };
  try {
    await seen('READY');
    child.stdin.write('\x16');
    await seen('PUT-picture+--paste=16');
    child.stdin.write('\x1bOQ');
    await seen('PUT-speak+--toggle');
    child.stdin.write('\x1bOR');
    await seen('PUT-listen+--toggle');
    child.stdin.write('\x1bOS');
    await seen('PUT-picture+--toggle');
    child.stdin.write('\x1b[17~');
    await seen('PUT-chat');
    child.stdin.write('\x1b[200~کام\t5\x1b[201~');
    await seen(`PUT-picture+--paste=${Buffer.from('\x1b[200~کام\t5\x1b[201~').toString('hex')}`);
    child.stdin.write('q');
    await closed;
  } finally { child.kill(); }
});

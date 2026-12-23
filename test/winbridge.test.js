// The Windows panel, in a real pseudo console.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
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
process.stdin.on('data', (d) => { if (String(d).includes('q')) process.exit(3); });`);
  const bar = path.join(dir, 'bar.js');
  writeFileSync(bar, `console.log('L\\tPANEL-ONE\\nL\\tPANEL-2\\nL\\tPANEL-3\\nL\\tPANEL-4\\nL\\tPANEL-5\\nL\\tPANEL-SIX\\nD\\tDETAIL-LINE\\nK\\td\\t{}\\tdetails\\nK\\t1\\t{"action":"relay"}\\tother');`);
  const request = path.join(dir, 'request.json');
  const child = spawn(powershellExe(), bridgeArgs({ rows: 6, request, bar: [process.execPath, bar] }, process.execPath, [cli]),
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
    child.stdin.write('q');
    assert.equal(await closed, 3, err);
  } finally { child.kill(); }
});

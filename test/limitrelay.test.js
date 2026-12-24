import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { current, now } from '../src/core.js';
import { parse } from '../src/providers/antigravity.js';
import { fromStream } from '../src/providers/claude.js';

const bin = fileURLToPath(new URL('../bin/limitrelay.js', import.meta.url));

function sandbox() {
  const dir = mkdtempSync(path.join(tmpdir(), 'lr-'));
  const env = { PATH: path.join(dir, 'bin'), HOME: dir, USERPROFILE: dir, NO_COLOR: '1', LIMITRELAY_NO_UPDATE_CHECK: '1' };
  mkdirSync(env.PATH);
  const cli = (args, input) => execFileSync(process.execPath, [bin, ...args], { env, input, encoding: 'utf8' });
  return { dir, env, cli };
}

test('a passed reset time means the window is empty again', () => {
  assert.deepEqual(current({ pct: 80, resets: now() - 5 }), { pct: 0, resets: null });
  assert.equal(current({ pct: 80, resets: now() + 500 }).pct, 80);
  assert.equal(current(undefined), null);
});

test('reads Claude and Antigravity replies', () => {
  const ev = { type: 'rate_limit_event', rate_limit_info: { unifiedWindows: { five_hour: { utilization: 0.06, resetsAt: 5 } } } };
  assert.equal(fromStream(`noise\n${JSON.stringify(ev)}`).five_hour.pct, 6);
  const agy = { command: { data: { groups: [{ name: 'Claude and GPT models', buckets: [{ window: 'weekly', remaining_fraction: 0.5 }] }] } } };
  assert.equal(parse(JSON.stringify(agy))[0].windows.seven_day.pct, 50);
  assert.equal(parse('not json'), null);
});

test('status line readings are kept, and a partial one keeps the other window', () => {
  const { cli } = sandbox();
  const later = now() + 3600;
  cli(['statusline'], JSON.stringify({ rate_limits: { five_hour: { used_percentage: 10, resets_at: later }, seven_day: { used_percentage: 40, resets_at: later } } }));
  cli(['statusline'], JSON.stringify({ rate_limits: { five_hour: { used_percentage: 20, resets_at: later } } }));
  const [row] = JSON.parse(cli(['--json']));
  assert.equal(row.windows.five_hour.pct, 20);
  assert.equal(row.windows.seven_day.pct, 40);
});

test('setup keeps the old status line and uninstall restores it', { skip: process.platform === 'win32' }, () => {
  const { dir, cli } = sandbox();
  const file = path.join(dir, '.claude', 'settings.json');
  mkdirSync(path.dirname(file));
  const original = { model: 'x', statusLine: { type: 'command', command: 'echo mine' } };
  writeFileSync(file, JSON.stringify(original));
  cli(['setup']);
  assert.match(JSON.parse(readFileSync(file)).statusLine.command, /statusline$/);
  assert.equal(cli(['statusline'], '{}').trim(), 'mine');
  cli(['uninstall']);
  assert.deepEqual(JSON.parse(readFileSync(file)), original);
});

test('the status line keeps up in an idle window, also when set up by an earlier version', { skip: process.platform === 'win32' }, () => {
  const { dir, cli } = sandbox();
  const file = path.join(dir, '.claude', 'settings.json');
  mkdirSync(path.dirname(file));
  const line = () => JSON.parse(readFileSync(file)).statusLine;
  writeFileSync(file, '{}');
  cli(['setup']);
  assert.equal(line().refreshInterval, 3);
  const { refreshInterval, ...earlier } = line();
  writeFileSync(file, JSON.stringify({ statusLine: earlier }));
  cli(['setup']);
  assert.equal(line().refreshInterval, 3);
  writeFileSync(file, JSON.stringify({ statusLine: { ...earlier, refreshInterval: 10 } })); // your own choice stays
  cli(['setup']);
  assert.equal(line().refreshInterval, 10);
  assert.equal(readFileSync(`${file}.before-limitrelay`, 'utf8'), '{}');
});

test('a broken settings file is left alone', () => {
  const { dir, cli } = sandbox();
  mkdirSync(path.join(dir, '.claude'));
  writeFileSync(path.join(dir, '.claude', 'settings.json'), '{ broken');
  assert.throws(() => cli(['setup']));
  assert.equal(readFileSync(path.join(dir, '.claude', 'settings.json'), 'utf8'), '{ broken');
});

test('asks Codex over its app server', { skip: process.platform === 'win32' }, () => {
  const { env, cli } = sandbox();
  const fake = path.join(env.PATH, 'codex');
  writeFileSync(fake, `#!${process.execPath}
require('readline').createInterface({ input: process.stdin }).on('line', (l) => {
  const m = JSON.parse(l);
  if (m.id === 1) console.log(JSON.stringify({ id: 1, result: {} }));
  if (m.id === 2) console.log(JSON.stringify({ id: 2, result: { rateLimits: { primary: { usedPercent: 7 } } } }));
});`);
  chmodSync(fake, 0o755);
  assert.equal(JSON.parse(cli(['--json']))[0].windows.five_hour.pct, 7);
});

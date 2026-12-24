import assert from 'node:assert/strict';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { howTo, kindOf, others, remove } from '../src/copies.js';

test('a copy is told apart by where it is', () => {
  assert.equal(kindOf('/opt/homebrew/Cellar/limitrelay/1.0.0/libexec'), 'Homebrew');
  assert.equal(kindOf('C:\\Users\\a\\scoop\\apps\\limitrelay\\current'), 'Scoop');
  assert.equal(kindOf('/usr/local/lib/node_modules/limitrelay'), 'npm');
  assert.equal(kindOf('/home/a/.local/share/limitrelay/app'), 'the Linux setup');
  assert.equal(kindOf('C:\\Users\\a\\AppData\\Local\\limitrelay\\current'), 'the PowerShell command');
});

test('a .deb or .rpm copy is named, with the command that removes it', () => {
  assert.equal(kindOf('/usr/lib/limitrelay', '/usr/bin/limitrelay', import.meta.filename ?? process.execPath), 'the .deb package');
  assert.equal(kindOf('/usr/lib/limitrelay', '/usr/bin/limitrelay', '/no/such/list'), 'the .rpm package');
  const copy = { kind: 'the .deb package', root: '/usr/lib/limitrelay', launcher: '/usr/bin/limitrelay' };
  assert.equal(howTo(copy), 'sudo apt remove limitrelay');
  assert.equal(howTo({ ...copy, kind: 'the .rpm package' }), 'sudo dnf remove limitrelay');
  assert.equal(remove(copy, () => assert.fail('nothing is run for it')), false);
});

test('another copy in PATH is found, and this one is not counted', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'lr-copies-'));
  const root = path.join(dir, 'node_modules', 'limitrelay');
  mkdirSync(path.join(root, 'bin'), { recursive: true });
  writeFileSync(path.join(root, 'bin', 'limitrelay.js'), '');
  const launcher = path.join(dir, process.platform === 'win32' ? 'limitrelay.cmd' : 'limitrelay');
  writeFileSync(launcher, process.platform === 'win32' ? '@echo off\r\n' : `#!/bin/sh\nexec node "${path.join(root, 'bin', 'limitrelay.js')}" "$@"\n`);
  chmodSync(launcher, 0o755);
  const [copy] = others({ here: dir, dirs: [dir] }).filter((c) => c.launcher === launcher);
  assert.equal(copy.kind, 'npm');
  assert.equal(howTo(copy), 'npm uninstall -g limitrelay');
  assert.equal(others({ here: root, dirs: [dir] }).filter((c) => c.launcher === launcher).length, 0);
});

test('a source checkout or an unknown copy is never deleted', () => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'lr-keep-'));
  for (const kind of ['a source checkout', 'another tool']) assert.equal(remove({ kind, root, launcher: '' }), false);
  assert.ok(existsSync(root));
});

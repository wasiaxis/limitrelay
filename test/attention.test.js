// Being told when an AI needs you: when to speak, what to say, the card at the computer and the locked message to a phone.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createDecipheriv, createECDH, createHash, hkdfSync, randomBytes, verify } from 'node:crypto';
import { appendFileSync, chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer, request } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { card, question, show, step } from '../src/attention.js';

const bin = fileURLToPath(new URL('../bin/limitrelay.js', import.meta.url));
const drive = fileURLToPath(new URL('./drive.py', import.meta.url));
const until = async (what, ms = 15000) => { for (const end = Date.now() + ms; Date.now() < end;) { const got = await Promise.resolve().then(what).catch(() => null); if (got) return got; await new Promise((r) => setTimeout(r, 80)); } assert.fail(`never: ${what}`); };

test('it speaks once for a question, and at the end of real work only', () => {
  const s = {}, at = (state, t) => step(s, state, t);
  assert.equal(at('asks', 0), null); // just appeared: it may be answered already
  assert.equal(at('asks', 3), 'asks');
  assert.equal(at('asks', 90), null);
  at('works', 91); at('works', 95);
  assert.equal(at('waits', 96), null);
  assert.equal(at('waits', 101), null, 'a short answer is not worth a card');
  at('works', 110); at('works', 140);
  assert.equal(at('waits', 141), null);
  at('works', 142); // a pause between two steps is not the end
  assert.equal(at('waits', 150), null);
  assert.equal(at('waits', 155), 'done');
  assert.equal(at('waits', 300), null);
  assert.equal(at('unseen', 301), null);
});

test('the question is found above its answers', () => {
  assert.equal(question(['● Edit(index.html)', '╭──────╮', '│ Do you want to make this edit to index.html? │', '│ ❯ 1. Yes │', '│   2. No │', '╰──────╯']), 'Do you want to make this edit to index.html?');
  assert.equal(question(['Running npm test', '', 'Allow this command? (y/n)']), 'Allow this command? (y/n)');
  assert.equal(question(['', '']), '');
  assert.ok(question([`${'long '.repeat(60)}?`, '› 1. Yes']).length <= 140);
});

const python = process.platform !== 'win32' && spawnSync('python3', ['-c', ''], { stdio: 'ignore' }).status === 0;
test('a chat window shows a card for a question, with remote control off', { skip: !python, timeout: 60000 }, () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'lr-ask-')), project = path.join(dir, 'my-shop'), bins = path.join(dir, 'bin');
  for (const d of [project, bins, path.join(dir, 'state')]) mkdirSync(d);
  const exe = (name, text) => { writeFileSync(path.join(bins, name), text); chmodSync(path.join(bins, name), 0o755); };
  exe('codex', '#!/bin/sh\nprintf "\\033[2J\\033[HREADY\\n"\nsleep 1\nprintf "Working (esc to interrupt)\\n"\nsleep 1\nprintf "\\033[2J\\033[HAllow this command to run?\\n\\n> 1. Yes\\n  2. No\\n"\nfor i in 1 2 3 4 5 6 7 8 9 10; do [ -f "$SHOWN" ] && break; sleep 1; done\nprintf "\\nOVER\\n"\nsleep 1\n');
  exe('card', '#!/bin/sh\nprintf "%s" "$1" > "$SHOWN"\necho close\n');
  const shown = path.join(dir, 'shown');
  const { SSH_CONNECTION: _, LIMITRELAY_NO_NOTIFY: __, LIMITRELAY_SUPERVISOR: ___, ...env } = process.env;
  spawnSync('python3', [drive, JSON.stringify([['OVER', '']]), process.execPath, bin, 'run', 'codex'], { cwd: project, encoding: 'utf8', timeout: 45000, env: { ...env, PATH: `${bins}:${path.dirname(process.execPath)}:/usr/bin:/bin`, HOME: dir, LIMITRELAY_HOME: path.join(dir, 'state'), LIMITRELAY_NO_UPDATE_CHECK: '1', LIMITRELAY_ALERT_MS: '250', LIMITRELAY_NOTICE_TOOL: path.join(bins, 'card'), SHOWN: shown, TERM: 'xterm-256color', __CFBundleIdentifier: '' } });
  assert.ok(existsSync(shown), 'no card came');
  const card = JSON.parse(readFileSync(shown, 'utf8'));
  assert.deepEqual([card.title, card.folder, card.text], ['Codex asks you', 'my-shop', 'Allow this command to run?']);
});

test('on a Mac a click on the card is heard: to open the chat, and to close it', { skip: process.platform !== 'darwin', timeout: 30000 }, () => {
  // off the screen, so that nobody sees it
  for (const [tap, said] of [[[60, 50], 'open'], [[320, 80], 'close']]) assert.equal(spawnSync('/usr/bin/osascript', ['-l', 'JavaScript', fileURLToPath(new URL('../src/notice.js', import.meta.url)), JSON.stringify({ title: 'Claude asks you', folder: 'my-shop', text: 'Go on?', slot: 0, seconds: 5, asks: true, tap })], { encoding: 'utf8' }).stdout.trim(), said);
});

test('the card is drawn, and a window that cannot be found is no harm', { skip: process.platform === 'linux', timeout: 60000 }, async () => {
  const at = path.join(process.env.LIMITRELAY_DRAWINGS ?? mkdtempSync(path.join(tmpdir(), 'lr-card-')), 'notice.png');
  mkdirSync(path.dirname(at), { recursive: true });
  assert.equal(await card({ title: 'Claude asks you', folder: 'my-shop', text: 'Do you want to make this edit to index.html, and allow all edits during this session?', stays: true }, null, at).over, 'drawn');
  assert.ok(readFileSync(at).length > 2000);
  if (process.platform === 'win32') assert.equal(await show({ pid: 999999, cwd: '.', where: {} }), false);
});

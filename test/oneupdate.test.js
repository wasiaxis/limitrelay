import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';

const dir = mkdtempSync(path.join(tmpdir(), 'lr-one-')); process.env.LIMITRELAY_HOME = dir; process.env.LIMITRELAY_NO_NOTIFY = '1';
const { after, changes, check, ended, installed, news, progress, spelled, VERSION } = await import('../src/updates.js'); const put = (p) => writeFileSync(path.join(dir, 'update-now.json'), JSON.stringify({ at: Date.now() / 1000, ...p }));

test('an update begun with one press is told the same to every screen', () => {
  assert.deepEqual(progress(), { going: false, done: false, v: '', said: '' }); put({ pid: process.pid, v: '99.1.0' }); assert.equal(progress().going, true);
  put({ pid: 999999, v: '99.1.0' }); assert.equal(progress().going, false); assert.match(progress().said, /did not finish/, 'one that was cut off');
  assert.equal(ended('Updated: LimitRelay 99.1.0 is ready.\nTip: more'), true); assert.deepEqual(progress(), { going: false, done: true, v: '99.1.0', said: '' });
  assert.equal(ended(`Version: LimitRelay ${VERSION} is up to date.`), true); assert.equal(progress().done, false, 'the new one itself has nothing to open');
  writeFileSync(path.join(dir, 'update-now.log'), '\n  npm install\n\u001b[31mnpm error no space left\u001b[0m\n'); assert.equal(ended('Update: did not finish; the message above says why.'), false); assert.equal(progress().said, 'npm error no space left');
});
test('a new version is told once', async () => {
  const told = [], tell = (v) => told.push(v); await check(async () => '99.1.0', { tell }); await check(async () => '99.1.0', { tell }); assert.deepEqual(told, ['99.1.0']); await check(async () => '99.2.0', { tell, card: true }); assert.equal(told.length, 1, 'the widget has a card of its own'); await check(async () => VERSION, { tell }); assert.equal(told.length, 1);
});
test('versions follow each other as everywhere: every beta has its number, and the finished one comes after them', () => {
  for (const [a, b, is] of [['0.18.0', '0.18.0-beta.3', true], ['0.18.0-beta.3', '0.18.0', false], ['0.18.0-beta.10', '0.18.0-beta.9', true], ['0.17.9', '0.18.0-beta.1', false], ['0.18.0', '0.18.0', false], ['0.18.1', '0.18.0', true], ['', '0.18.0', false]]) assert.equal(after(a, b), is, `${a} after ${b}`);
  assert.equal(spelled('0.18.0-beta.3'), '0.18.0 beta 3'); assert.equal(spelled('0.18.0'), '0.18.0'); assert.equal(installed(), VERSION);
});
test('an update says what it brings, from the version you have', async () => {
  const log = '# Changelog\n\n## 1.2.0\n\n<!-- beta 3 -->\n- c\n  goes on\n<!-- beta 2 -->\n- b\n<!-- beta 1 -->\n- a\n\n## 1.1.0\n\n- old\n\n## 1.0.0\n\n- older\n', of = (from, to) => changes(log, from, to).map((x) => [x.v, ...x.items].join('|'));
  assert.deepEqual(of('1.2.0-beta.1', '1.2.0-beta.3'), ['1.2.0 beta 3|c goes on', '1.2.0 beta 2|b']); assert.deepEqual(of('1.0.0', '1.2.0'), ['1.2.0|c goes on|b|a', '1.1.0|old']);
  assert.deepEqual(of('1.2.0-beta.2', '1.2.0'), ['1.2.0|c goes on']); assert.deepEqual(of('1.1.0', '1.2.0-beta.1'), ['1.2.0 beta 1|a']); assert.deepEqual(of('1.2.0', '1.2.0'), []);
  assert.ok((await news()).list[0].items.length, 'without an update: what this version brought');
});

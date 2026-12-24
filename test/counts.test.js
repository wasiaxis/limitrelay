import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

process.env.LIMITRELAY_HOME = mkdtempSync(path.join(os.tmpdir(), 'lr-counts-'));
delete process.env.CI;
delete process.env.DO_NOT_TRACK;
const c = await import('../src/counts.js');
const { setConfig, writeJson, readJson } = await import('../src/core.js');
const file = path.join(process.env.LIMITRELAY_HOME, 'counts.json');
const never = async () => assert.fail('nothing may be sent');

test('nothing is noted or sent until the person says yes', async () => {
  c.used('focus');
  assert.equal(existsSync(file), false);
  writeJson(file, { day: '2020-01-01', used: ['focus'] });
  assert.deepEqual(await c.send(never), []);
});

test('after a yes: each feature once a day, sent when the day is over, once', async () => {
  c.forget();
  setConfig({ counts: true });
  c.used('focus'); c.used('focus'); c.used('tasks'); c.used('secret project');
  assert.deepEqual(readJson(file).used, ['focus', 'tasks']);
  assert.deepEqual(await c.send(never), []); // today is not over
  writeJson(file, { ...readJson(file), day: '2020-01-01' });
  c.used('relay'); // a new day starts; yesterday waits
  const asked = [];
  await c.send(async (url) => { asked.push(url); throw new Error('offline'); });
  assert.deepEqual(asked.slice(0, 2), [c.urlOf('focus'), c.urlOf('tasks')]);
  assert.ok(asked.length <= 3 && asked.every((u) => c.NAMES.some((n) => c.urlOf(n) === u)));
  assert.deepEqual(readJson(file).used, ['relay']);
  assert.deepEqual(await c.send(never), []);
  for (const off of ['CI', 'DO_NOT_TRACK']) {
    writeJson(file, { day: '2020-01-01', used: ['focus'] });
    process.env[off] = '1';
    assert.deepEqual(await c.send(never), []);
    delete process.env[off];
  }
});

test('only the command word decides the feature, and every feature has a name on the list', () => {
  assert.equal(c.featureOf(['task', 'add', 'my secret']), 'tasks');
  assert.equal(c.featureOf(['widget', 'data']), 'widget');
  assert.equal(c.featureOf([]), 'limits');
  for (const odd of [['constructor'], ['widget', 'toString'], ['nonsense'], ['statusline']]) assert.equal(c.featureOf(odd), null);
  assert.ok(!Object.keys(c.FEATURES).includes('nobody'));
});

test('the setups leave the box unticked', () => {
  const iss = readFileSync(new URL('../packaging/windows/limitrelay.iss', import.meta.url), 'utf8');
  assert.match(iss, /Name: "counts";.*Flags: unchecked/);
  assert.match(readFileSync(new URL('../packaging/linux/install.sh', import.meta.url), 'utf8'), /chats or files\. \[y\/N\]/);
});

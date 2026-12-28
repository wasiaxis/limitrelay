// Who gets which feature, and that only what we signed gets in.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { generateKeyPairSync, sign } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import * as features from '../src/features.js';
import { VERSION } from '../src/updates.js';

test('a supporter key opens what is for supporters, until its day, and cannot be made up', () => {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519'), pub = publicKey.export({ type: 'spki', format: 'der' }).toString('base64url');
  const make = (d) => { const body = Buffer.from(JSON.stringify(d)).toString('base64url'); return `LR-${body}.${sign(null, Buffer.from(body), privateKey).toString('base64url')}`; };
  const key = make({ name: 'Ada', until: 4e9 });
  assert.deepEqual(features.read(key, pub), { name: 'Ada', until: 4e9 });
  assert.equal(features.read(key), null, 'signed by someone else');
  assert.equal(features.read(key.replace(/^LR-./, 'LR-x'), pub), null);
  assert.equal(features.read('LR-', pub), null);
  const list = { a: { for: 'everyone', name: 'A' }, b: { for: 'supporters', name: 'B' }, c: { for: 'off', name: 'C' } };
  assert.deepEqual(['a', 'b', 'c'].map((f) => features.has(f, list, () => null)), [true, false, false]);
  assert.deepEqual(['a', 'b', 'c'].map((f) => features.has(f, list, () => ({}))), [true, true, false]);
  for (const f of Object.values(features.FEATURES)) assert.ok(['everyone', 'supporters', 'off'].includes(f.for));
});

test('the supporters’ part is taken only from us, for this version, and never needed', async () => {
  const home = path.join(mkdtempSync(path.join(tmpdir(), 'lr-plus-')), 'state'), file = path.join(path.dirname(home), 'a.lrp'), was = process.env.LIMITRELAY_HOME;
  const { privateKey, publicKey } = generateKeyPairSync('ed25519'), pub = publicKey.export({ type: 'spki', format: 'der' }).toString('base64url');
  const pack = (d) => { const body = gzipSync(JSON.stringify(d)); writeFileSync(file, Buffer.concat([Buffer.from(`LimitRelay Plus 1\n${sign(null, body, privateKey).toString('base64url')}\n`), body])); };
  process.env.LIMITRELAY_HOME = home;
  try {
    const { putIn } = await import('../src/plus.js');
    pack({ version: VERSION, files: { 'remote.js': 'export const a = 1;' } });
    assert.throws(() => putIn(file), /not from LimitRelay/, 'signed by someone else');
    assert.equal(putIn(file, pub), VERSION);
    assert.equal(readFileSync(path.join(home, 'plus', 'app', 'remote.js'), 'utf8'), 'export const a = 1;');
    pack({ version: '9.9.9', files: {} }); assert.throws(() => putIn(file, pub), /Update first/);
    pack({ version: VERSION, files: { '../out.js': '' } }); assert.throws(() => putIn(file, pub)); assert.ok(!existsSync(path.join(home, 'plus', 'out.js')));
  } finally { if (was === undefined) delete process.env.LIMITRELAY_HOME; else process.env.LIMITRELAY_HOME = was; }
  const lmr = (...words) => spawnSync(process.execPath, [fileURLToPath(new URL('../bin/limitrelay.js', import.meta.url)), ...words], { encoding: 'utf8', env: { ...process.env, LIMITRELAY_HOME: `${home}2`, LIMITRELAY_NO_UPDATE_CHECK: '1' } });
  assert.match(lmr('remote', 'screen', 'on').stderr, /support/);
  assert.equal(lmr('remote', 'status').status, 0); // the simple phone page is there for everyone
});

test('other computers in the widget are only there for supporters', async () => {
  const { view } = await import('../src/widget.js');
  const key = process.env.LIMITRELAY_KEY;
  delete process.env.LIMITRELAY_KEY;
  try { if (!features.supporter()) assert.equal(view([]).pcs, null); } finally { if (key) process.env.LIMITRELAY_KEY = key; }
});

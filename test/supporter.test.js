// Who gets which feature, and that only what we signed gets in.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { generateKeyPairSync, sign } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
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
    // found by itself where downloads land: the newest one that is for this version and from us
    const { bring, fileName, where } = await import('../src/plus.js'), at = path.join(path.dirname(home), 'Downloads');
    mkdirSync(at); copyFileSync(file, path.join(at, fileName())); writeFileSync(path.join(at, 'limitrelay-plus-9.lrp'), 'x'); writeFileSync(path.join(at, 'holiday.lrp'), 'x');
    assert.equal(bring([path.join(at, 'not-there'), at], pub), VERSION);
    assert.equal(bring([at]), null, 'signed by someone else');
    assert.ok(where());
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

test('what is for supporters is shown with a lock, and can be asked for', async () => {
  const locked = features.shop(features.FEATURES, () => null), open = features.shop(features.FEATURES, () => ({ name: 'Ada', until: 4e9 }));
  assert.ok(locked.length >= 5 && locked.every((o) => o.locked && o.title && o.does && o.brief.length < 42), 'each says what it is');
  assert.ok(open.every((o) => !o.locked));
  for (const o of locked) {
    assert.ok(new URL(o.ask).searchParams.get('text').includes(o.title), 'the message names what is asked for');
    assert.match(o.mail, /^mailto:[^?]+\?subject=[^&\s]+&body=[^&\s]+$/);
  }
  assert.deepEqual(features.shop({ ...features.FEATURES, screen: { for: 'everyone' } }, () => null).map((o) => o.id), ['assistant', 'phone', 'computers', 'alerts'], 'what is free is not offered');
  const home = path.join(mkdtempSync(path.join(tmpdir(), 'lr-shop-')), 'state'), was = [process.env.LIMITRELAY_HOME, process.env.LIMITRELAY_KEY];
  process.env.LIMITRELAY_HOME = home; delete process.env.LIMITRELAY_KEY;
  try {
    const { unlock, view } = await import('../src/widget.js'), { dropped, menu, words } = await import('../src/shop.js');
    const v = view([]).supporters;
    assert.equal(v.on, false); assert.ok(v.items.every((o) => o.locked));
    const went = [], told = [], ui = (at, key) => ({ pick: async () => at, ask: async () => key, tell: async (t) => { told.push(t); } });
    for (const at of [1, 2]) await unlock('pc', ui(at), (u) => went.push(u));
    assert.match(went[0], /wa\.me/); assert.match(went[1], /^mailto:/);
    // how to pay: a line copies itself, the page stays, and the receipt names what is wanted
    const copied = [], picks = [0, 3, 6, 7], shown = [];
    await unlock('pc', { ...ui(0), pick: async (text) => { shown.push(text); return picks.shift(); }, copy: async (t) => { copied.push(t); return true; } }, (u) => went.push(u));
    assert.equal(copied[0], features.PAY[0].details[3][1]); assert.ok(features.PAY[0].details.every(([, v]) => copied[1].includes(v)));
    assert.match(shown[2], /IBAN copied/);
    const message = new URL(went[2]).searchParams.get('text');
    for (const word of ['Name:', 'Email:', 'Company', 'Amount paid:', 'receipt', 'Your other PCs from this one']) assert.ok(message.includes(word), word);
    assert.equal(await unlock('key', ui(null, 'LR-made.up')), false); assert.match(told[0], /not a LimitRelay supporter key/);
    assert.equal(await unlock('pc', ui(null)), false, 'closed');
    assert.equal(await unlock('pay', ui(null)), false);
    assert.match(words('pc'), /people who support LimitRelay[^]*wa\.me[^]*lmr supporter <key>/);
    assert.equal(dropped("/Users/a/My\\ File.lrp ", 'darwin'), '/Users/a/My File.lrp');
    assert.equal(dropped('"C:\\Users\\a b\\x.lrp"', 'win32'), 'C:\\Users\\a b\\x.lrp');
    assert.equal(dropped("'/home/a b/x.lrp'", 'linux'), '/home/a b/x.lrp');
    // the buttons in a terminal: down, down, Enter; a number; Esc
    const { PassThrough } = await import('node:stream');
    for (const [typed, n] of [['\x1b[B\x1b[B\r', 2], ['4', 3], ['9q', -1]]) { const i = new PassThrough(), o = new PassThrough(), done = menu(['a', 'b', 'c', 'd'], i, o); i.write(typed); assert.equal(await done, n); }
  } finally { for (const [i, k] of ['LIMITRELAY_HOME', 'LIMITRELAY_KEY'].entries()) if (was[i] === undefined) delete process.env[k]; else process.env[k] = was[i]; }
});

test('the bank details are the same wherever they are shown', () => {
  const page = readFileSync(new URL('../SPONSORS.md', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  for (const way of features.PAY) for (const [k, v] of way.details) { assert.ok(page.includes(`**${k}**\n\n\`\`\`text\n${v}\n\`\`\``), k); assert.ok(features.payText().includes(`${k}: ${v}`)); }
  const get = (k) => features.PAY[0].details.find(([n]) => n === k)[1], iban = get('IBAN');
  assert.ok(iban.endsWith(get('Account number')));
  const digits = (iban.slice(4) + iban.slice(0, 4)).replace(/[A-Z]/g, (c) => c.charCodeAt(0) - 55);
  assert.equal(BigInt(digits) % 97n, 1n, 'the IBAN has no typing mistake');
});

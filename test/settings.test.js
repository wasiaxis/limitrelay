import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';

process.env.LIMITRELAY_HOME = mkdtempSync(path.join(tmpdir(), 'lr-settings-')); process.env.HOME = process.env.LIMITRELAY_HOME; process.env.USERPROFILE = process.env.LIMITRELAY_HOME;
const { change, fresh, shown, used } = await import('../src/settings.js'), { config, setConfig } = await import('../src/core.js'), { look } = await import('../src/look.js');
const item = (key, d = shown()) => d.groups.flatMap((g) => g.items).find((i) => i.key === key);

test('every setting shows an answer that can be given again', () => {
  for (const i of shown().groups.flatMap((g) => g.items)) { if (!i.options) { assert.equal(typeof i.on, 'boolean', i.key); continue; } assert.ok(i.options.some(([v]) => v === i.value), i.key); for (const [, name] of i.options) assert.ok(name && name !== 'undefined', i.key); if (i.key !== 'login') change(i.key, i.value); }
});
test('a change is what the widget and the terminals read', () => {
  assert.equal(item('look.layout', change('look.layout', 'rings')).value, 'rings'); assert.equal(look().layout, 'rings'); assert.equal(item('look.layout', fresh()).value, 'tall');
  assert.equal(item('auto', change('auto', true)).on, true); assert.equal(config().auto, 'on'); assert.equal(item('auto', change('auto', false)).on, false); change('offer', '80'); assert.equal(config().offer, 80);
  setConfig({ warn: 66 }); assert.deepEqual(item('warn').options[0], ['66', '66%']);
});
test('one page goes back to how it came, and the others stay', () => {
  change('warn', '60'); change('clock', '24'); change('look.layout', 'rings'); fresh('limits');
  assert.equal(config().warn, 70); assert.equal(config().clock, '24'); assert.equal(look().layout, 'rings');
  fresh('panel'); assert.notEqual(config().clock, '24'); assert.throws(() => fresh('constructor'), /no such/);
});
test('a colour of your own can be read, by day and by night', async () => {
  const { toned, TONES } = await import('../src/share.js');
  const light = (c) => { const [r, g, b] = c.map((v) => { v /= 255; return v <= 0.04 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; }, rgb = (h) => h.slice(1).match(/../g).map((x) => parseInt(x, 16));
  for (const hex of [...Object.values(TONES).map(([, h]) => h), '#ffff00', '#000000', '#ffffff', '#0000ff']) for (const dark of [false, true]) {
    const t = toned(hex, dark), a = light(t.tint.split(', ').map(Number)); for (const on of [t.back, t.card, t.side]) { const b = light(rgb(on)); assert.ok((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) >= 4.5, `${hex} ${dark} ${on}`); }
  }
});
test('keys and colours of the window are kept only when they make sense', async () => {
  const { chosen } = await import('../src/chat.js');
  const l = chosen({ tone: 'own', own: '#123abc', keys: { speak: 'Ctrl+KeyJ', fresh: '<b>', other: 'F9', constructor: 'F9' } });
  assert.deepEqual([l.tone, l.own, l.keys], ['own', '#123abc', { speak: 'Ctrl+KeyJ' }]); assert.equal(chosen({ own: 'red;', tone: 'x' }).tone, 'widget'); assert.deepEqual(chosen({ keys: 5 }).keys, {});
});
test('nothing else can be changed from there', () => {
  for (const [k, v] of [['webhook', 'https://x.test'], ['order', 'claude'], ['constructor', 'x'], ['look.hidden', 'x']]) assert.throws(() => change(k, v), /no such setting/);
  assert.throws(() => change('look.layout', 'huge'), /cannot be chosen/); assert.throws(() => change('bar', 'on'), /on or off/); assert.ok(Array.isArray(used().limits));
});

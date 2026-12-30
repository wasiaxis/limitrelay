import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';

const state = mkdtempSync(path.join(tmpdir(), 'lr-pics-')); process.env.LIMITRELAY_HOME = state;
const { images, picture, turn, withImages } = await import('../src/previews.js');
const PNG = Buffer.from('\x89PNG\r\n\x1a\nrest of it', 'latin1'), b64 = PNG.toString('base64'), url = `data:image/png;base64,${b64}`;

test('a picture is found in what Claude, Codex and OpenCode keep, and can be fetched again', () => {
  for (const parts of [[{ type: 'text', text: 'x' }, { type: 'image', source: { type: 'base64', media_type: 'image/png', data: b64 } }], [{ type: 'input_image', image_url: url }], [{ type: 'image', url }], [{ mime: 'image/png', data: b64 }]]) {
    assert.equal(images(parts).length, 1);
    const [who, text, , list] = turn(...withImages('[Image #3] look at this', parts).slice(1));
    assert.deepEqual([who, text, list.length, list[0].image], ['user', 'look at this', 1, true]); assert.deepEqual(picture(list[0].id), PNG);
  }
  assert.deepEqual(images([{ type: 'image', source: { type: 'base64', media_type: 'text/html', data: 'x' } }, { mime: 'image/svg+xml', data: 'x' }, null]), []);
});
test('a message with only a picture is still a message', () => {
  assert.equal(withImages('', [{ mime: 'image/png', data: b64 }])[1], '[Image]'); assert.equal(turn('[Image]', { pics: [{ type: 'png', data: b64 }] })[1], '');
});
test('files that were sent are shown by their name, not by where they are kept', () => {
  const id = 'ab'.repeat(9), pic = `${'cd'.repeat(9)}.png`; mkdirSync(path.join(state, 'files', id), { recursive: true }); mkdirSync(path.join(state, 'pictures'), { recursive: true });
  writeFileSync(path.join(state, 'files', id, 'price-list.pdf'), '%PDF'); writeFileSync(path.join(state, 'pictures', pic), PNG);
  assert.deepEqual(turn(`${path.join(state, 'files', id, 'price-list.pdf')} ${path.join(state, 'pictures', pic)} read these`), ['user', 'read these', 0, [{ id, name: 'price-list.pdf', image: false }, { id: pic, name: 'Picture', image: true }]]);
  assert.deepEqual(picture(pic), PNG); assert.throws(() => picture(id), /no longer/); // not a picture
  assert.deepEqual(turn('see /etc/files/x and [Image #1]'), ['user', 'see /etc/files/x and [Image #1]']);
  for (const no of ['../../etc/passwd', '/etc/hosts', '', null, `${'ef'.repeat(9)}.png`]) assert.throws(() => picture(no), /no longer/);
});

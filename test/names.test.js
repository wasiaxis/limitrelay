import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';

const state = mkdtempSync(path.join(tmpdir(), 'lr-names-')); process.env.LIMITRELAY_HOME = state;
const { clean, hidden, hide, nameOf, rename } = await import('../src/names.js');

test('a name stays with the conversation, also when it is opened again', () => {
  const id = '11111111-2222-3333-4444-555555555555', w = { pid: 101, at: 5, request: path.join(state, 'a.json') }, again = { pid: 202, at: 9, request: path.join(state, 'b.json') };
  writeFileSync(`${w.request}.chat`, id); writeFileSync(`${again.request}.chat`, `${id}\n`);
  assert.equal(nameOf(w), ''); assert.equal(rename(w, '  قیمتوں   کی فہرست '), 'قیمتوں کی فہرست');
  assert.equal(nameOf(w), 'قیمتوں کی فہرست'); assert.equal(nameOf(again), 'قیمتوں کی فہرست'); assert.equal(nameOf(id), 'قیمتوں کی فہرست');
  rename(id, 'Prices'); assert.equal(nameOf(again), 'Prices'); rename(again, ''); assert.equal(nameOf(again), ''); assert.equal(nameOf(id), '');
});
test('a chat whose conversation is not known keeps its name while it runs, and later when it was found', () => {
  const w = { pid: 7, at: 3, request: path.join(state, 'none.json') };
  rename(w, 'One'); assert.equal(nameOf(w), 'One'); assert.equal(nameOf({ ...w, at: 4 }), '');
  rename(w, 'Two', 'abcdef-123456'); assert.equal(nameOf('abcdef-123456'), 'Two');
});
test('a chat taken out of the list comes back when it goes on, and keeps its name', () => {
  const id = 'aaaaaaaa-1111', at = Date.now() / 1000; rename(id, 'Mine'); assert.equal(hidden(id, at), false);
  hide(id); assert.equal(hidden(id, at - 5), true); assert.equal(hidden(id, at + 60), false); assert.equal(nameOf(id), 'Mine'); assert.throws(() => hide('../x'), /cannot be removed/);
});
test('names cannot carry control signs, be endless, or reach other keys', () => {
  assert.equal(clean('a\u0007\n\u202eb'), 'a b'); assert.equal(clean('x'.repeat(200)).length, 60);
  for (const no of ['../x', '__proto__ x', '', 'a']) assert.throws(() => rename(no, 'x'), /cannot be renamed/);
  assert.equal(nameOf('constructor'), ''); JSON.parse(readFileSync(path.join(state, 'chat-names.json'), 'utf8'));
});

test('a copy for another account takes the name along and stands in for the first one; a branch does not', async () => {
  const { carry } = await import('../src/names.js'), dir = mkdtempSync(path.join(tmpdir(), 'lr-carry-')), old = 'aaaaaaaa-0000-1111', copy = 'bbbbbbbb-0000-1111', branch = 'cccccccc-0000-1111';
  const put = (id, who, from) => writeFileSync(path.join(dir, `${id}.jsonl`), [{ type: 'session-owner', accountUuid: who }, { type: 'user', ...(from ? { forkedFrom: { sessionId: from } } : {}) }].map((x) => JSON.stringify(x)).join('\n'));
  put(old, 'one-1'); put(copy, 'two-2', old); put(branch, 'one-1', old); rename(old, 'Prices');
  assert.equal(carry(branch, dir), false); assert.equal(nameOf(branch), ''); assert.equal(hidden(old, 5), false);
  assert.equal(carry(copy, dir), true); assert.equal(nameOf(copy), 'Prices'); assert.equal(hidden(old, 5), true);
  rename(copy, 'New'); assert.equal(carry(copy, dir), true); assert.equal(nameOf(copy), 'New'); assert.equal(carry('../../x', dir), false); assert.equal(carry('nothing-there', dir), false);
});

test('the name goes to Claude for its own title, where it can take one', async () => {
  const { titled } = await import('../src/run.js'), id = 'dddddddd-0000-1111'; rename(id, 'Price list');
  assert.deepEqual(titled('claude', 'x', ['--resume', 'eeeeeeee-0000'], '', () => '--name'), ['--resume', 'eeeeeeee-0000']);
  assert.deepEqual(titled('codex', 'x', ['resume', id], '', () => '--name'), ['resume', id]);
  assert.deepEqual(titled('claude', 'x', ['--resume', id, 'go on'], '', () => '-n, --name <name>'), ['--name', 'Price list', '--resume', id, 'go on']);
  assert.deepEqual(titled('claude', 'x', ['Read the handoff'], 'From Codex'), ['--name', 'From Codex', 'Read the handoff']);
  assert.deepEqual(titled('claude', 'x', ['--name', 'Mine', '--resume', id]), ['--name', 'Mine', '--resume', id]);
});

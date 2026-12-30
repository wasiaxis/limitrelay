import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { asOne, asPage, asWords, covered, didWhat, forAnother, ownGround, worthTaking } from '../src/share.js';

const TABLE = '**Done.** Here:\n\n| Plan | Price |\n|---|--:|\n| Basic | $5 |\n| Team | `$10` |\n\n- one\n- [two](https://example.com)';

test('WhatsApp gets its own bold, other apps no stray signs, and a table can be read without lines', () => {
  assert.equal(asWords(TABLE), '*Done.* Here:\n\n*Basic*\nPrice: $5\n\n*Team*\nPrice: $10\n\n• one\n• two (https://example.com)');
  assert.doesNotMatch(asWords(TABLE, false), /[*`|]/);
});

test('Word and mail get a real table, and Urdu from the right', () => {
  const page = asPage(TABLE);
  assert.match(page, /<table[^>]*>.*<th[^>]*>Plan<\/th>.*<td[^>]*>\$5<\/td>/); assert.match(page, /<ul><li>one<\/li><li><a href="https:\/\/example.com">two<\/a><\/li><\/ul>/);
  assert.match(asPage('یہ **ٹھیک** ہے'), /^<div dir="rtl"/); assert.doesNotMatch(asPage('<img src=x onerror=alert(1)>'), /<img/);
  assert.equal(asWords('یہ دیکھیں:\n1. App کھولیں').split('\n')[1], '\u200f1. App کھولیں');
});

test('several messages each stand under the name of who said them', () => {
  const all = asOne([{ who: 'user', text: 'Hi' }, { who: 'assistant', text: 'Hello' }], 'Claude');
  assert.match(all, /^👤 \*You\*\nHi\n\n─+\n\n🤖 \*Claude\*\nHello$/); assert.equal(asOne([{ who: 'assistant', text: 'Hello' }], 'Claude'), 'Hello');
});

test('keys and passwords are covered', () => {
  const [t, n] = covered(`a ghp_${'a1'.repeat(15)} b\napi_key: "abcdef123456" and password=hunter22 ok`);
  assert.equal(n, 3); assert.doesNotMatch(t, /ghp_|abcdef|hunter/); assert.match(t, / ok$/);
  assert.deepEqual(covered('the password field is empty'), ['the password field is empty', 0]);
});

test('a file of the chat can be shared, anything else only when it was named, and keys never', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'lr-share-')), at = path.join(dir, 'project'), out = path.join(dir, 'other.pdf');
  process.env.LIMITRELAY_HOME = path.join(dir, 'state'); mkdirSync(at);
  const { piece, take, attached } = await import('../src/places.js');
  writeFileSync(path.join(at, 'a.pdf'), 'hello'); writeFileSync(path.join(at, '.env'), 'x'); writeFileSync(path.join(at, 'server.pem'), 'x'); writeFileSync(out, 'other');
  assert.equal(String(piece('a.pdf', at, false).data), 'hello'); assert.equal(String(piece('./a.pdf:3', at, false, 3).data), 'lo');
  for (const f of ['.env', 'server.pem']) assert.throws(() => piece(f, at, true), /keys/);
  assert.throws(() => piece(out, at, false), /names/); assert.throws(() => piece('../other.pdf', at, false), /names/); assert.equal(String(piece(out, at, true).data), 'other');
  if (process.platform !== 'win32') { symlinkSync(out, path.join(at, 'link.pdf')); assert.throws(() => piece('link.pdf', at, false), /names/); }

  const { id } = take({ name: '../../my report (final).docx', at: 0, data: Buffer.from('abc') }); take({ id, at: 3, data: Buffer.from('def') });
  assert.throws(() => take({ id, at: 1, data: Buffer.from('x') }), /again/); assert.throws(() => take({ id: '../x', at: 0, data: Buffer.from('x') }), /again/);
  const f = path.join(dir, 'state', 'files', id, 'my-report-final.docx'); assert.ok(existsSync(f)); assert.equal(readFileSync(f, 'utf8'), 'abcdef');
  assert.match(attached([id]), /my-report-final\.docx/); assert.throws(() => attached(['0'.repeat(18)]), /again/);
});

test('a message for another chat goes as it was, and more than one says whose words they are', () => {
  assert.equal(forAnother([{ who: 'user', raw: 'Fix | this |' }], 'Claude'), 'Fix | this |');
  assert.equal(forAnother([{ who: 'assistant', raw: '**Done**' }], 'Claude'), 'From my chat with Claude:\n\n**Done**');
  assert.equal(forAnother([{ who: 'user', raw: 'Hi' }, { who: 'assistant', raw: 'Hello' }], 'Codex'), 'From my chat with Codex:\n\nMe:\nHi\n\n---\n\nCodex:\nHello');
  assert.deepEqual(worthTaking('See `out/a.pdf`, `src/x.js`, ![p](./b.png), [web](https://a.b/c.png), `*.png` and `out/a.pdf`'), ['out/a.pdf', './b.png']);
});

test('a mark or a crop stays inside the picture, whichever corner it was drawn from', async () => {
  const { boxOf, cropOf } = await import('../src/share.js');
  assert.deepEqual(boxOf([90, 80], [10, 20], [0, 0, 100, 100]), [10, 20, 80, 60]); assert.deepEqual(boxOf([-50, 20], [400, 40], [0, 0, 100, 100]), [0, 20, 100, 20]);
  assert.deepEqual(cropOf([], 300, 200), [0, 0, 300, 200]); assert.deepEqual(cropOf([{ kind: 'crop', box: [1, 1, 9, 9] }, { kind: 'pen' }, { kind: 'crop', box: [2, 2, 5, 5] }], 300, 200), [2, 2, 5, 5]);
});

test('unsent words are found again by either name of a conversation, and gone once sent', async () => {
  const { unsent } = await import('../src/share.js'); let kept = 'not json'; const u = unsent(() => kept, (k, v) => { kept = v; });
  assert.equal(u.of(['a']), ''); u.put(['a'], 'میرا پیغام'); assert.equal(u.of(['b', 'a']), 'میرا پیغام'); u.put(['b', 'a'], 'more'); assert.deepEqual(Object.keys(JSON.parse(kept)), ['b']);
  u.put(['b'], ' '); assert.equal(kept, '{}'); u.put([], 'x'); assert.equal(kept, '{}'); for (let i = 0; i < 30; i++) u.put([`c${i}`], 'x'); assert.equal(Object.keys(JSON.parse(kept)).length, 20);
});

test('a film plays from any place in it, and nothing else is played', async () => {
  const { playable, stream } = await import('../src/places.js'), { createServer } = await import('node:http');
  const all = Buffer.from(Array.from({ length: 2500 }, (_, i) => i % 251)), get = async (at) => ({ size: all.length, data: all.subarray(at, at + 700) });
  assert.equal(playable('/a/b.MP4'), 'video/mp4'); for (const f of ['a.html', 'a.svg', 'a', '.env']) assert.equal(playable(f), undefined);
  const s = createServer((req, res) => stream(req, res, {}, req.url, get).catch((e) => { res.writeHead(e.code); res.end(); })); await new Promise((r) => s.listen(0, '127.0.0.1', r));
  const ask = async (range, f = 'a.mp4') => { const r = await fetch(`http://127.0.0.1:${s.address().port}/${f}`, { headers: range ? { Range: range } : {} }); return [r.status, r.headers.get('content-range'), Buffer.from(await r.arrayBuffer())]; };
  try {
    for (const [range, from, to] of [['bytes=0-1', 0, 1], ['bytes=600-1900', 600, 1900], ['bytes=1000-', 1000, 2499], ['bytes=-30', 2470, 2499], ['bytes=2400-9999', 2400, 2499]]) { const [code, where, data] = await ask(range); assert.equal(code, 206); assert.equal(where, `bytes ${from}-${to}/2500`); assert.ok(data.equals(all.subarray(from, to + 1)), range); }
    const [code, , data] = await ask(); assert.equal(code, 200); assert.ok(data.equals(all)); assert.equal((await ask('bytes=2500-'))[0], 416); assert.equal((await ask('', 'a.html'))[0], 400);
  } finally { s.close(); }
});

test('a file you sent opens by its number, and a page is shut off from the app', async () => {
  const { allowed, page } = await import('../src/places.js'), { stateDir } = await import('../src/core.js'), id = 'ab'.repeat(9), dir = path.join(stateDir(), 'files', id);
  mkdirSync(dir, { recursive: true }); writeFileSync(path.join(dir, 'plan.docx'), 'x'); assert.equal(path.basename(allowed(`sent:${id}`, '', false)), 'plan.docx');
  assert.throws(() => allowed('sent:../../x', '', false)); assert.throws(() => allowed(`sent:${'0'.repeat(18)}`, '', false), /no longer/);
  let head, body; await page({ writeHead: (_, h) => { head = h; }, end: (b) => { body = String(b); } }, {}, async (at) => ({ size: 5, data: Buffer.from('<b>hi').subarray(at, at + 2) }));
  assert.equal(body, '<b>hi'); assert.match(head['Content-Security-Policy'], /^sandbox allow-scripts;/); assert.match(head['Content-Security-Policy'], /connect-src 'none'/); assert.doesNotMatch(head['Content-Security-Policy'], /allow-same-origin/);
});

test('what an AI did is said in the same words for every AI', () => {
  for (const x of ['Bash: npm test', 'run_command: npm test', 'shell: npm test', 'exec_command: npm test', 'run_shell_command: npm test', 'bash: cd /tmp/shop && npm test']) assert.equal(didWhat(x), 'Ran npm test');
  for (const x of ['Read: /a/b/notes.md', 'read_file: /a/b/notes.md', 'view_file: C:\\a\\notes.md', 'read: /a/b/notes.md']) assert.equal(didWhat(x), 'Read notes.md');
  for (const x of ['Edit: /a/b.js', 'replace_file_content: /a/b.js', 'apply_patch: /a/b.js']) assert.equal(didWhat(x), 'Changed b.js');
  assert.deepEqual(['write_to_file: /a/b.js', 'TodoWrite: plan updated', 'edit: a.js, b.js', 'grep_search: "price"', 'search_web: cheap flights', 'question: Which colour?', 'mcp__linear__get_issue: {"id":1}', 'WaitForThing: {"ms":5}', 'list_dir: /a/shop/'].map(didWhat), ['Wrote b.js', 'Updated its plan', 'Changed 2 files', 'Searched for "price"', 'Searched the web for cheap flights', 'Asked: Which colour?', 'Used linear: get issue', 'Wait For Thing', 'Looked in shop']);
});

test('a terminal painted all over takes the ground of the window, and a marked row stays marked', () => {
  const row = (back, n = 40) => ['x'.repeat(n), '#ffffff', [], back];
  assert.deepEqual(ownGround([[row('#0a0a0a')], [row('#0a0a0a')], [row('#1e1e1e')]]).map((l) => l[0][3]), ['', '', '#1e1e1e']);
  const few = [[row('')], [row('')], [row('#1e1e1e')]]; assert.equal(ownGround(few), few);
});

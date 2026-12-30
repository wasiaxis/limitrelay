import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';

process.env.LIMITRELAY_HOME = mkdtempSync(path.join(tmpdir(), 'lr-'));
const { clean, onceOnly, ready, write } = await import('../src/voice.js');

test('what was said loses its ums and repeats, and nothing else', () => {
  for (const [said, language, meant] of [
    ['Um, I want to add a search box to the the settings page. And uh, when somebody types, show it.', 'en', 'I want to add a search box to the settings page. And when somebody types, show it.'],
    ['Regarding that the phone regarding that the phone, OK so, um.', 'en', 'Regarding that the phone, OK so.'],
    ['I think I think I think we should go', 'en', 'I think we should go'],
    ['It is very very good. No, no, that that is fine.', 'en', 'It is very very good. No, no, that that is fine.'],
    ['call 10 20 10 20 and 5 5', 'en', 'call 10 20 10 20 and 5 5'],
    ['Eu quero um um carro', 'pt', 'Eu quero um um carro'],
    ['مجھے مجھے سیٹنگ پیج میں کبھی کبھی امم سرچ باکس چاہیے', 'ur', 'مجھے سیٹنگ پیج میں کبھی کبھی سرچ باکس چاہیے'],
    ['धीरे धीरे करो', 'hi', 'धीरे धीरे करो'],
    ['Umm.', 'en', ''], ['[BLANK_AUDIO]', 'en', ''], ['', '', ''],
  ]) assert.equal(clean(said, language), meant);
});

test('a sound file is opened as plain sound, with what the computer has', { timeout: 90000 }, async (t) => {
  const { byBrowser, open } = await import('../src/sound.js');
  const file = path.join(process.env.LIMITRELAY_HOME, 'a.wav'), pcm = Buffer.alloc(16000 * 2 * 2), h = Buffer.alloc(44);
  for (let i = 0; i < 32000; i++) pcm.writeInt16LE(Math.round(8000 * Math.sin(i / 6)), i * 2);
  h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
  h.writeUInt32LE(16000, 24); h.writeUInt32LE(32000, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(pcm.length, 40);
  writeFileSync(file, Buffer.concat([h, pcm]));
  const near = (b) => Math.abs(b.length - pcm.length) < 3200;
  const seen = await byBrowser(file); // what Windows uses, where Edge is always there
  if (seen || process.platform === 'win32') assert.ok(near(seen)); else t.diagnostic('no browser here');
  if (seen || process.platform === 'darwin') assert.ok(near(await open(file)));
  writeFileSync(file, 'not a sound');
  await assert.rejects(open(file), /could not be opened/);
});

test('without the speech model it says so', async () => {
  assert.equal(ready(), false);
  await assert.rejects(write(Buffer.alloc(32000)), /not set up/);
});

test('the voice command says how it stands, removes it, and refuses other words', () => {
  const lmr = (...args) => spawnSync(process.execPath, ['bin/limitrelay.js', 'voice', ...args], { encoding: 'utf8', env: { ...process.env, LIMITRELAY_NO_UPDATE_CHECK: '1' } });
  assert.match(lmr().stdout, /not set up|Homebrew/);
  assert.match(lmr('off').stdout, /removed/);
  assert.match(lmr('loudly').stderr, /voice \[on\|off/);
});

test('listening: the marks of writing go, and the text comes in pieces that can be said one by one', async () => {
  const { pieces, plain, sample } = await import('../src/listen.js');
  assert.equal(plain('## Done\n- **One** `two` [three](https://x.test)\n```\ncode\n```\nhttps://x.test/a').replace(/\s+/g, ' ').trim(), 'Done One two three link');
  const text = 'پہلا کام: ونڈو بند کریں۔ دوسرا کام: اسے کھولیں۔ کیا آپ تیار ہیں؟\n...\nVersion 0.17.4 is here. ' + 'A longer sentence that goes on for a while. '.repeat(12);
  const all = pieces(text);
  assert.ok(all.length > 2 && all.every((p) => p.length < 230 && /\p{L}/u.test(p)));
  assert.equal(all.join(' ').replace(/\s+/g, ' '), text.replace('...', '').replace(/\s+/g, ' ').trim(), 'nothing is left out');
  assert.match(sample('ur').spoken, /[\u0900-\u097f]/, 'the voice gets Urdu in the letters it knows');
});

test('listening: what was chosen is kept, and nothing odd gets in', async () => {
  const { base, choose, chosen, keep, languages, LANGUAGES, sample, settings, speedOf } = await import('../src/listen.js');
  assert.equal(chosen(), null);
  assert.throws(() => choose('xx'), /no voice/);
  choose('ur');
  keep({ listenSpeed: 4, listenVoice: 'man', listenHow: 'short' });
  assert.deepEqual(settings(), { listen: 'ur', listenVoice: 'man', listenSpeed: 4, listenHow: 'short' });
  assert.deepEqual(settings({ listen: '__proto__', listenVoice: 'x', listenSpeed: 99, listenHow: 'constructor' }), { listen: '', listenVoice: 'woman', listenSpeed: 1, listenHow: 'simple' });
  const { speaker, voiceOf, voices } = await import('../src/listen.js');
  if (voices('ur').length) { // this kind of computer has our voices
    assert.equal(speaker('ur', 'woman').id, 'hf_alpha'); assert.equal(speaker('ur', 'man').id, 'hm_omega');
    assert.equal(speaker('fr', 'hm_omega').who, 'man', 'a language without that voice takes one of the same kind');
    assert.equal(voiceOf('Psi', 'ur'), 'hm_psi'); assert.throws(() => voiceOf('nobody', 'ur'), /Alpha/);
    for (const c of ['en', 'ur', 'hi', 'es', 'fr', 'pt', 'it', 'zh']) { const all = voices(c).map((v) => v.id); assert.ok(all.length >= 5 && new Set(all).size === all.length, c); }
    assert.deepEqual(voices('de'), []);
  }
  assert.equal(settings({ listenVoice: 'am_puck' }).listenVoice, 'am_puck');
  assert.equal(speedOf('2x'), 2);
  for (const bad of ['5', '0', 'fast', '']) assert.throws(() => speedOf(bad), /0.5 to 4/);
  for (const v of [0.5, 1, 1.5, 2, 3, 4]) assert.ok(v / base(v) <= 2, `${v}`);
  assert.ok(Object.keys(LANGUAGES).every((c) => sample(c).text && sample(c).spoken));
  assert.equal(languages().length, Object.keys(LANGUAGES).length);
});

test('listening: faster keeps the pitch and only takes less time', async () => {
  const { tempo } = await import('../src/listen.js');
  const rate = 24000, n = rate * 2, wav = Buffer.alloc(44 + n * 2);
  wav.write('RIFF', 0); wav.write('WAVE', 8); wav.writeUInt32LE(rate, 24); wav.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) wav.writeInt16LE(Math.round(9000 * Math.sin((2 * Math.PI * 200 * i) / rate)), 44 + i * 2);
  for (const by of [0.5, 1.5, 2]) {
    const out = tempo(wav, by), len = (out.length - 44) / 2;
    assert.ok(Math.abs(len - n / by) < rate * 0.1, `${by}: ${len}`);
    assert.equal(out.readUInt32LE(40), len * 2);
    let ups = 0; for (let i = 2000; i < len - 2000; i++) if (out.readInt16LE(44 + i * 2) < 0 && out.readInt16LE(46 + i * 2) >= 0) ups++;
    assert.ok(Math.abs(ups / ((len - 4000) / rate) - 200) < 8, `${by}: ${ups / ((len - 4000) / rate)} Hz`);
  }
  assert.equal(tempo(wav, 1), wav);
});

// downloads a voice: on GitHub's Windows, where nobody of us can try it, the small one
test('a voice speaks here', { skip: !(process.env.LIMITRELAY_TEST_VOICE || (process.env.CI && process.platform === 'win32')), timeout: 240000 }, async () => {
  const { sample, setup, sound } = await import('../src/listen.js'), code = process.env.LIMITRELAY_TEST_VOICE || 'fa';
  await setup(code);
  const s = await sound([sample(code).spoken], code);
  await s.whole;
  assert.ok(readFileSync(path.join(s.dir, '0.wav')).length > 60000);
  s.end();
});

test('a sentence that was written down twice is there once', () => {
  assert.equal(onceOnly('Tell me a long story.\n Tell me a long story.'), 'Tell me a long story.');
  assert.equal(onceOnly('आपकी चैट खुली है। क्या मैं बोलूँ? आपकी चैट खुली है। क्या मैं बोलूँ?'), 'आपकी चैट खुली है। क्या मैं बोलूँ?');
  assert.equal(onceOnly('No. No.'), 'No. No.');
  assert.equal(onceOnly('Open it. Then close it.'), 'Open it. Then close it.');
});

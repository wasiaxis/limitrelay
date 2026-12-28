import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';

process.env.LIMITRELAY_HOME = mkdtempSync(path.join(tmpdir(), 'lr-'));
const { clean, ready, write } = await import('../src/voice.js');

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

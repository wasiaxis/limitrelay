import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

process.env.LIMITRELAY_HOME = mkdtempSync(path.join(os.tmpdir(), 'lr-card-'));
process.env.LIMITRELAY_NO_NOTIFY = '1';
const u = await import('../src/updates.js');

test('a newer version shows the card until it is put off, and stays listed', async () => {
  assert.equal(u.nudge(), false);
  await u.check(async () => '999.0.0');
  assert.equal(u.available(), '999.0.0');
  assert.equal(u.nudge(), true);
  u.later();
  assert.equal(u.nudge(), false);
  assert.equal(u.available(), '999.0.0');
  await u.check(async () => '999.0.0'); // asking again does not bring the card back
  assert.equal(u.nudge(), false);
  await u.check(async () => '999.0.1'); // a newer one does
  assert.equal(u.nudge(), true);
});

test('a rehearsal shows the next number up and ends with Later', async () => {
  await u.check(async () => u.VERSION);
  assert.equal(u.nudge(), false);
  u.rehearse();
  assert.equal(u.available(), u.VERSION.replace(/\d+$/, (n) => Number(n) + 1));
  assert.equal(u.nudge(), true);
  u.later();
  assert.equal(u.available(), null);
});

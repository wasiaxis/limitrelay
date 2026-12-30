import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { keep } from '../src/drives.js';

test('a file goes to a drive under its own name, and nothing there is written over', () => {
  const at = mkdtempSync(path.join(tmpdir(), 'lr-drive-')), f = path.join(at, 'film.mp4'), d = path.join(at, 'drive'); mkdirSync(d); writeFileSync(f, 'one');
  const all = [{ id: '0', name: 'Google Drive', at: d }];
  assert.deepEqual(keep(f, 0, all), { name: 'film.mp4', drive: 'Google Drive' });
  writeFileSync(f, 'two'); assert.equal(keep(f, '0', all).name, 'film (2).mp4');
  assert.deepEqual(readdirSync(path.join(d, 'LimitRelay')).sort(), ['film (2).mp4', 'film.mp4']); assert.equal(readFileSync(path.join(d, 'LimitRelay', 'film.mp4'), 'utf8'), 'one');
  assert.throws(() => keep(f, '7', all), /not on the computer/);
});

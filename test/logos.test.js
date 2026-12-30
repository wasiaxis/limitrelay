import test from 'node:test';
import assert from 'node:assert/strict';
import { LOGOS } from '../src/logos.js';
import { TOOLS } from '../src/run.js';

test('every AI that chats here has its own sign, and a sign is only a drawing', () => {
  for (const id of Object.keys(TOOLS)) assert.ok(LOGOS[id], id);
  for (const [id, s] of Object.entries(LOGOS)) { assert.match(s, /^<svg viewBox="[\d. -]+"/, id); assert.doesNotMatch(s, /<script|<image|<foreign|\son\w+=|href=|https?:/i, id); }
});

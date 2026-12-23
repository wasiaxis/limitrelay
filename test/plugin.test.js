// The small helpers the OpenCode TUI plugin uses to pick and colour rows.
import assert from 'node:assert/strict';
import test from 'node:test';
import { activeRows, best, clip, displayName, tone } from '../plugin/opencode/format.js';

test('OpenCode rows keep the active account and reported windows', () => {
  const now = 1000;
  const rows = [
    { provider: 'claude', label: 'work', active: true, windows: { five_hour: { pct: 30, resets: now + 50 }, seven_day: { pct: 95, resets: now + 50 } } },
    { provider: 'codex', label: '', active: false, windows: { five_hour: { pct: 1, resets: null } } },
    { provider: 'codex', label: 'two', active: true, windows: { five_hour: { pct: 10, resets: now - 50 }, seven_day: { pct: 80, resets: null } } },
    { provider: 'antigravity', label: 'Claude/GPT', active: true, windows: { five_hour: { pct: 20, resets: now - 1 } } },
    { provider: 'gemini', label: '', active: true, windows: {} },
    null,
  ];
  assert.deepEqual(activeRows(rows, now), [
    { name: 'Claude work', windows: [{ tag: '5h', pct: 30 }, { tag: 'wk', pct: 95 }] },
    { name: 'Codex two', windows: [{ tag: '5h', pct: 0 }, { tag: 'wk', pct: 80 }] },
    { name: 'Antigravity Claude/GPT', windows: [{ tag: '5h', pct: 0 }] },
  ]);
  assert.deepEqual(activeRows(null, now), []);
  assert.equal(displayName({ provider: 'opencode', label: 'x' }), 'opencode x');
  assert.equal(clip('abcdefghij', 5), 'abcd…');
  assert.equal(clip('short', 5), 'short');
  assert.equal(clip(null), '');
});

test('OpenCode picks the AI with the most room and tones by threshold', () => {
  const rows = [
    { provider: 'claude', label: '', active: true, windows: { five_hour: { pct: 60, resets: null } } },
    { provider: 'codex', label: '', active: true, windows: { five_hour: { pct: 20, resets: null }, seven_day: { pct: 30, resets: null } } },
    { provider: 'antigravity', label: '', active: true, windows: { five_hour: { pct: 10, resets: 1 } } }, // expired, so empty
  ];
  assert.equal(best(rows, 100).name, 'Antigravity');
  assert.equal(best(rows, 100).left, 100);
  assert.equal(best(rows.slice(0, 2), 100).name, 'Codex');
  assert.equal(best(rows.slice(0, 2), 100).left, 70);
  assert.equal(best([], 100), null);
  assert.equal(tone(69, 70, 90), 'ok');
  assert.equal(tone(70, 70, 90), 'warning');
  assert.equal(tone(90, 70, 90), 'error');
});

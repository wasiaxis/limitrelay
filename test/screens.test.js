// What a chat is doing, told from its screen.
import assert from 'node:assert/strict';
import test from 'node:test';
import { Screen } from '../src/screen.js';
import { doing, tidy } from '../src/screens.js';

test('the phone does not show the panel in Claude, only the chat around it', () => {
  const row = (t) => [[t, '', '']];
  const text = (l) => l.map((r) => r.map(([t]) => t).join(''));
  assert.deepEqual(text(tidy(['hello', '╭────╮ [-]', '│ LimitRelay by WasiAxis │', '│ 1: ▸ Claude 5h │', '↓ 2 more', '', '', '❯ '].map(row))), ['hello', '', '❯ ']);
  const table = ['│ name │ size │', '│ a    │ 1    │'];
  assert.deepEqual(text(tidy(table.map(row))), table, 'a table in a reply stays');
});

test('a chat that is done is not shown as working', () => {
  const panel = (clock) => `╭──────╮\n│ LimitRelay by WasiAxis  ${clock} │\n│ 1: ▸ Claude 5h ░░ 3% │\n╰──────╯`;
  const seen = (text) => ({ quiet: 0, screen: { text: () => text } });
  const rest = '⏺ Done. Press esc to interrupt a job.\n' + 'a line\n'.repeat(15);
  assert.equal(doing(seen(`${rest}${panel('9:45:01')}\n❯ `), 'c', 'claude'), 'waits');
  assert.equal(doing(seen(`${rest}${panel('9:45:02')}\n❯ `), 'c', 'claude'), 'waits', 'our own clock is no work');
  assert.equal(doing(seen(`${rest}✳ Thinking… (21s · ↓ 2.1k tokens)\n${panel('9:45:03')}\n❯ `), 'c', 'claude'), 'works');
  assert.equal(doing(seen(`${rest}${panel('9:45:03')}\n❯ \n  auto mode on · esc to interrupt`), 'c', 'claude'), 'works');
  assert.equal(doing(seen('• Working (3s • esc to interrupt)\n› '), 'x', 'codex'), 'works');
  assert.equal(doing(seen('Allow this?\n❯ 1. Yes\n  2. No'), 'c', 'claude'), 'asks');
  // others are told by words that change
  assert.equal(doing(seen('hello 9:45:01\n> '), 'o', 'opencode'), 'waits');
  assert.equal(doing(seen('hello 9:45:02\n> '), 'o', 'opencode'), 'waits');
  assert.equal(doing(seen('hello there 9:45:03\n> '), 'o', 'opencode'), 'works');
});

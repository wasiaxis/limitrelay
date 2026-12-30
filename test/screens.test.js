// What a chat is doing, told from its screen.
import assert from 'node:assert/strict';
import test from 'node:test';
import { Screen } from '../src/screen.js';
import { doing, menu, tidy, snag, words } from '../src/screens.js';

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
  const speaks = '1. **iPhone:** Allow this phone first\n2. Do you want to go on?\n✻ Worked for 5m 32s\n';
  assert.equal(doing(seen(`${speaks}${'─'.repeat(30)}\n❯ \n${'─'.repeat(30)}\n  auto mode on (shift+tab to cycle)`), 'c', 'claude'), 'waits', 'an answer that speaks of allowing is no question');
  assert.equal(doing(seen(`${speaks}${'─'.repeat(30)}\n❯ and then\n${'─'.repeat(30)}`), 'c', 'claude'), 'waits', 'also while something is being written');
  assert.equal(doing(seen(`${speaks}› Ask anything`), 'x', 'codex'), 'waits');
  assert.equal(doing(seen('Allow this command to run? (y/n)'), 'x', 'codex'), 'asks');
  // others are told by words that change
  assert.equal(doing(seen('hello 9:45:01\n> '), 'o', 'opencode'), 'waits');
  assert.equal(doing(seen('hello 9:45:02\n> '), 'o', 'opencode'), 'waits');
  assert.equal(doing(seen('hello there 9:45:03\n> '), 'o', 'opencode'), 'works');
});

test('a question without numbers is one too, with its answers and the marked one', () => {
  const rule = '▔'.repeat(60), q = (rows, foot = 'esc to exit') => ['an answer above', rule, '  This session belongs to another account', '', '  Started as    another account', '  Logged in as  me@example.com', '', ...rows, '', '', `  enter to confirm · ${foot}`];
  const m = menu(q(['  ❯ Exit Claude Code', '    Change login', '    Copy to me@example.com and continue']));
  assert.deepEqual(m, { title: 'This session belongs to another account', more: ['Started as    another account', 'Logged in as  me@example.com'], answers: ['Exit Claude Code', 'Change login', 'Copy to me@example.com and continue'], at: 0 });
  assert.equal(menu(q(['    Exit Claude Code', '  ❯ Change login'])).at, 1);
  assert.equal(menu(q(['    Exit Claude Code', '    Change login'])), null, 'half drawn: nothing is marked');
  const claude = ['❯ list them', '  ⎿  $ curl -sI https://example.com | wc -l', '─'.repeat(90), ' Bash command', ' Count lines', '╌'.repeat(90), ' curl -sI https://example.com | wc -l', '╌'.repeat(90), ' Do you want to proceed?', ' ❯ 1. Yes', '   2. Yes, and don’t ask again for: curl', '   3. No', ' tab to amend · ctrl+x r to report unwanted prompt · esc to cancel'];
  assert.deepEqual(menu(claude), { title: 'Do you want to proceed?', more: ['Bash command', 'Count lines'], answers: ['Yes', 'Yes, and don’t ask again for: curl', 'No'], at: 0, subs: ['', '', ''], code: 'curl -sI https://example.com | wc -l', approval: true });
  const wide = new Screen(100, 30); wide.write(claude.join('\r\n')); assert.equal(doing({ screen: wide }, 'n', 'claude'), 'asks', '“esc to cancel” under a question is no work');
  const codex = menu(['• I’ll run it.', '    ▸ Running curl', '', '  Would you like to run the following command?', '', '  Reason: Allow network access?', '', '  $ curl -sI https://example.com', '', '› 1. Yes, proceed (y)', '  2. No, and tell Codex what to do differently (esc)', '', '  Press enter to confirm or esc to cancel']);
  assert.equal(codex.title, 'Would you like to run the following command?'); assert.equal(codex.code, 'curl -sI https://example.com'); assert.deepEqual(codex.answers, ['Yes, proceed', 'No, and tell Codex what to do differently']);
  const ask = menu(['─'.repeat(90), '  Ask · Colour', '', '  Which colour do you like?', '', '  ❯ 1. Red', '       A bold colour.', '    2. Green', '       A calm one.', '    3. Type something else', '', '  ↑/↓ to navigate · enter to select · esc to cancel']);
  assert.deepEqual([ask.title, ask.answers, ask.subs, ask.approval], ['Which colour do you like?', ['Red', 'Green', 'Type something else'], ['A bold colour.', 'A calm one.', ''], false]);
  assert.equal(menu(['Steps:', '❯ 1. Yes', '  2. No', '', 'That is what it showed before.', '❯ ']), null, 'a list higher up is no question');
  assert.equal(menu(['It says "enter to confirm" there.', '', '❯ ', '  auto mode on']), null);
  const s = new Screen(90, 30); s.write(q(['  ❯ Copy', '    Go back'], 'esc to cancel').join('\r\n')); assert.equal(doing({ screen: s }, 'm', 'claude'), 'asks');
});
test('a question under a very long command, in a chat that has a name, is still a question', () => {
  const long = Array.from({ length: 9 }, (_, i) => `      part ${i} of the command that goes on; `), at = ['────────────────────────────', ' Bash command', ' See how far it got', '', '╌╌╌╌╌╌╌╌╌╌╌╌', ' │ git status', '╌╌╌╌╌╌╌╌╌╌╌╌', '', ' Do you want to proceed?', ' ❯ 1. Yes', '   2. Yes, and don’t ask again for: git', ...long, '   3. Yes, and switch to auto mode', '   4. No', '', ' tab to amend · esc to cancel', '─────────────────────────────── My shop ─'];
  const m = menu(at); assert.equal(m.title, 'Do you want to proceed?'); assert.equal(m.at, 0); assert.equal(m.answers.length, 4); assert.equal(m.approval, true); assert.ok(m.subs[1].length <= 160);
  const said = (lines) => doing({ screen: { text: () => lines.join('\n') } }, '', 'claude'); assert.equal(said(at), 'asks'); assert.equal(said([...at.slice(0, -4), '   4. No', ' something new under it', ' esc to cancel']), 'asks', 'also one that cannot be read as a list');
});
test('Antigravity, OpenCode and Copilot ask in their own way, and that is seen too', () => {
  const rule = '─'.repeat(100), under = ['esc to cancel                 accept-edits · Gemini · medium · ⚑ 1 needs you · alt+[ agents', ' LimitRelay  │ Antigravity  Claude/GPT   5h ░░░░ 0%'], said = (lines, tool) => { const s = new Screen(100, 40); s.write(lines.join('\r\n')); return doing({ screen: s }, '', tool); };
  const run = ['> do it', '● Ran (curl) (ctrl+o to expand)', 'Command', rule, 'Requesting permission for:', '   curl -sI https://example.com -o head2.txt', 'Run this command?', '> 1. Yes, run command', "  2. Yes, and always allow in this conversation for commands that start with 'curl -sI", "https://example.com -o head2.txt'", '  3. No, cancel', '  ↑/↓ Navigate · tab Amend · ctrl+g edit/expand command', ...under];
  let m = menu(run); assert.deepEqual([m.title, m.code, m.answers.length, m.at, m.approval, m.subs[1]], ['Run this command?', 'curl -sI https://example.com -o head2.txt', 3, 0, true, "https://example.com -o head2.txt'"]); assert.equal(said(run, 'antigravity'), 'asks');
  m = menu(['Create file', rule, '/tmp/a.txt  +2', '  1  +  one', '  2  +  two', 'Allow creation of this file?', '> 1. Yes, allow creation', '  2. No, deny creation', '  ↑/↓ Navigate · f full diff', ...under]); assert.deepEqual([m.title, m.code, m.more], ['Allow creation of this file?', '+ one\n+ two', ['/tmp/a.txt  +2']]);
  m = menu(['Question', rule, 'Question 1/1: Which colour do you like?', '  1. Red', '> 2. Green', '  3. Write-in...', '  ↑/↓ Navigate · enter Select · esc Skip', ...under]); assert.deepEqual([m.title, m.at, m.approval], ['Which colour do you like?', 1, false]);
  const trust = ['Accessing workspace:', '', '/tmp/shop', '', 'Do you trust the contents of this project?', '', 'Antigravity CLI requires permission to read, edit, and execute files here.', '', '> Yes, I trust this folder', '  No, exit', '', '  ↑/↓ Navigate · enter Confirm', '', '                          auto · Gemini · medium', under[1]];
  m = menu(trust); assert.deepEqual([m.title, m.answers, m.at], ['Do you trust the contents of this project?', ['Yes, I trust this folder', 'No, exit'], 0]); assert.equal(said(trust, 'antigravity'), 'asks');
  assert.equal(menu(['● It has two parts:', '  1. Yes', '  2. No', rule, '>', rule, '? for shortcuts       auto · Gemini', under[1]]), null, 'the box to write in is open');
  m = menu(['╭' + '─'.repeat(60) + '╮', '│ Fetch' + ' '.repeat(54) + '│', '│ ' + '─'.repeat(58) + ' │', '│ It wants this address:' + ' '.repeat(37) + '│', '│ ╭' + '─'.repeat(56) + '╮ │', '│ │ https://example.com' + ' '.repeat(36) + '│ │', '│ ╰' + '─'.repeat(56) + '╯ │', '│ Do you want to allow this access?' + ' '.repeat(26) + '│', '│ ❯ 1. Yes' + ' '.repeat(51) + '│', '│   2. No' + ' '.repeat(52) + '│', '│ ↑/↓ to navigate · enter to select · esc to cancel' + ' '.repeat(10) + '│', '╰' + '─'.repeat(60) + '╯']); assert.deepEqual([m.title, m.code, m.more], ['Do you want to allow this access?', 'https://example.com', ['It wants this address:']]);
  // OpenCode says by colour alone which answer is marked
  const open = (rows) => { const s = new Screen(100, 30); s.write(rows.join('\r\n')); return s; }, on = '\x1b[48;2;250;178;131m', off = '\x1b[48;2;30;30;30m', bar = '  ┃  ';
  let s = open(['     Working', `${bar}△ Permission required`, '  ┃', `${bar}$ touch a.txt`, '  ┃', `  ┃${off}  ${on} Allow once ${off}  Always allow   Reject      ctrl+f fullscreen  ⇆ select  enter confirm`, '\x1b[0m  ┃']); m = menu(words({ screen: s })); assert.deepEqual([m.title, m.code, m.answers, m.at, m.side], ['Permission required', 'touch a.txt', ['Allow once', 'Always allow', 'Reject'], 0, true]); assert.equal(doing({ screen: s }, '', 'opencode'), 'asks');
  const ink = (c, t) => `\x1b[38;2;${c}m${t}\x1b[0m`; s = open([`${bar}Questions`, '  ┃', `${bar}Which colour?`, '  ┃', `${bar}${ink('9;9;9', '1.')} ${ink('200;200;200', 'Red')}`, `${bar}   A bold one.`, `${bar}${ink('250;1;1', '2.')} ${ink('250;1;1', 'Green')}`, `${bar}${ink('9;9;9', '3.')} ${ink('200;200;200', 'Type your own answer')}`, '  ┃', `${bar}↑↓ select  enter submit  esc dismiss`, '  ┃']); m = menu(words({ screen: s })); assert.deepEqual([m.title, m.at, m.answers, m.subs[0]], ['Which colour?', 1, ['Red', 'Green', 'Type your own answer'], 'A bold one.']);
  assert.equal(said(['   Cursor Agent', '   Press any key to log in...'], 'cursor'), 'asks');
  const busy = new Screen(100, 20); busy.write(['> hello', '⢿ Model unavailable (attempt 5/9), retrying in 15s...', rule, '>', rule, 'esc to cancel'].join('\r\n')); assert.equal(snag({ screen: busy }), 'Model unavailable (attempt 5/9), retrying in 15s...'); busy.write('\x1b[2J\x1b[H● The service is unavailable at night.'); assert.equal(snag({ screen: busy }), '');
});

test('a terminal that is only drawn anew for another size does not work, one with new words does', () => {
  const of = (cols, t) => { const s = new Screen(cols, 20); s.write(t); return { screen: s }; }, id = `/x/size-${process.pid}`, is = (cols, t) => doing(of(cols, t), id, 'opencode');
  assert.equal(is(100, 'Your answer is ready and stands here'), 'waits');
  assert.equal(is(60, 'Your answer is\r\nready and stands here'), 'waits'); assert.equal(is(60, 'Your answer\r\nis ready and stands here'), 'waits');
  const other = `${id}b`; doing(of(60, 'one'), other, 'opencode'); assert.equal(doing(of(60, 'one, two'), other, 'opencode'), 'works');
  assert.equal(doing(of(90, 'one, two'), other, 'opencode'), 'works', 'work that goes on stays work');
});

import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';

const state = mkdtempSync(path.join(tmpdir(), 'lr-twins-')); process.env.LIMITRELAY_HOME = state; process.env.CLAUDE_CONFIG_DIR = path.join(state, 'claude');
const { called, doubles, folderOf, given, newest, once, openTwin, root, tidy } = await import('../src/twins.js'), { hidden, nameOf, rename } = await import('../src/names.js');
const cwd = '/work/shop', dir = folderOf(cwd), A = 'aaaaaaaa-0000-1111', B = 'bbbbbbbb-0000-1111', C = 'cccccccc-0000-1111', D = 'dddddddd-0000-1111', E = 'eeeeeeee-0000-1111';
mkdirSync(dir, { recursive: true });
const put = (id, who, from, at) => { const f = path.join(dir, `${id}.jsonl`); writeFileSync(f, [{ type: 'session-owner', accountUuid: who }, { type: 'user', ...(from ? { forkedFrom: { sessionId: from } } : {}) }].map((x) => JSON.stringify(x)).join('\n')); utimesSync(f, at, at); };
put(A, 'one-1', '', 100); put(B, 'two-2', A, 300); put(C, 'two-2', A, 200); put(D, 'two-2', B, 400); put(E, 'one-1', '', 50);
const win = (pid, id, at = pid) => { const request = path.join(state, `${pid}.json`); writeFileSync(`${request}.chat`, id); return { pid, tool: 'claude', cwd, request, at }; };

test('copies for other accounts are one conversation, a branch of your own and another chat are not', () => {
  assert.equal(root(B, dir), A); assert.equal(root(C, dir), A); assert.equal(root(D, dir), D); assert.equal(root(E, dir), E); assert.equal(root('../../x', dir), '../../x');
  assert.equal(newest(A, cwd), B, 'the old one leads to where the work went on'); assert.equal(newest(E, cwd), E); assert.equal(newest('ffffffff-0000', cwd), 'ffffffff-0000');
});
test('an open conversation is found under any of its ids, and listed once', () => {
  const w = [win(1, B), win(2, E)]; assert.equal(openTwin(A, cwd, w).pid, 1); assert.equal(openTwin(C, cwd, w).pid, 1); assert.equal(openTwin(A, cwd, w, 1), null); assert.equal(openTwin(D, cwd, w), null); assert.equal(openTwin('', cwd, w), null);
  const list = [D, B, C, A, E].map((id) => ({ id, tool: 'claude', cwd })); assert.deepEqual(once(list, w).map((c) => c.id), [D]); assert.deepEqual(once(list, []).map((c) => c.id), [D, B, E]);
  assert.deepEqual([...doubles([win(5, C), win(3, B), win(4, E)])], [[5, 3]]);
});
test('the name goes along although the window was opened by an older LimitRelay', () => { rename(A, 'Shop'); tidy([win(1, B)]); assert.equal(nameOf(B), 'Shop'); assert.equal(hidden(A, 5), true); });
test('a chat is called the same everywhere: your name through every copy, then the title of its AI, then nothing', () => {
  const F = 'f0f0f0f0-0000-1111', G = 'a1a1a1a1-0000-1111', H = 'b2b2b2b2-0000-1111', I = 'c3c3c3c3-0000-1111'; put(F, 'one-1', '', 500); put(G, 'two-2', F, 600); put(H, 'six-6', G, 700);
  rename(F, 'Editor'); assert.equal(called(win(7, H)), 'Editor'); assert.equal(given(G, cwd), 'Editor', 'under Recent too'); tidy([win(7, H)]); assert.equal(nameOf(H), 'Editor', 'the one between was never looked at');
  rename(H, ''); assert.equal(called(win(7, H)), '', 'a name taken away does not come back from an older copy'); assert.equal(given(D, cwd), '', 'your own branch has no name yet');
  writeFileSync(path.join(dir, `${I}.jsonl`), `${JSON.stringify({ type: 'ai-title', aiTitle: 'Fix the till' })}\n${JSON.stringify({ lastPrompt: 'go on' })}\n`); assert.equal(called(win(8, I)), 'Fix the till'); assert.equal(called({ pid: 9, tool: 'codex', cwd, request: path.join(state, 'none'), at: 1 }), '');
});

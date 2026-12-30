import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { modeOf, moded } from '../src/run.js';

test('a chat that changes its account goes on with the same permissions, never with none at all', () => {
  const f = path.join(mkdtempSync(path.join(tmpdir(), 'lr-mode-')), 'a.jsonl'), put = (...m) => writeFileSync(f, m.map((x) => JSON.stringify({ type: 'permission-mode', permissionMode: x, sessionId: 'a' })).join('\n'));
  put('default', 'auto'); assert.equal(modeOf(f), 'auto'); put('auto', 'default'); assert.equal(modeOf(f), ''); put('auto', 'bypassPermissions'); assert.equal(modeOf(f), ''); assert.equal(modeOf(`${f}x`), '');
  writeFileSync(f, JSON.stringify({ type: 'user', message: { content: '{"type":"permission-mode","permissionMode":"auto"' } })); assert.equal(modeOf(f), '', 'words in a message are no setting');
  const helps = () => '--permission-mode <mode>  (choices: "acceptEdits", "auto", "manual", "plan")'; assert.deepEqual(moded('claude', ['--resume', 'x'], 'auto', helps), ['--permission-mode', 'auto', '--resume', 'x']);
  assert.deepEqual(moded('claude', ['--permission-mode=plan'], 'auto', helps), ['--permission-mode=plan']); assert.deepEqual(moded('claude', ['a'], '', helps), ['a']); assert.deepEqual(moded('claude', ['a'], 'later', helps), ['a'], 'one that this Claude does not know');
});

// A Kimi Code chat is read from its own records, to move it to another AI.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { transcript } from '../src/handoff.js';

test('a Kimi chat is read from its own records', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'lr-kimi-'));
  const at = path.join(dir, 'sessions', 'w', 's1');
  mkdirSync(path.join(at, 'agents', 'main'), { recursive: true });
  writeFileSync(path.join(dir, 'session_index.jsonl'), `${JSON.stringify({ sessionId: 's1', sessionDir: at, workDir: '/my/app' })}\n`);
  const user = { role: 'user', content: [{ type: 'text', text: 'Add a search box' }], origin: { kind: 'user' } };
  const loop = (event) => ({ type: 'context.append_loop_event', event });
  writeFileSync(path.join(at, 'agents', 'main', 'wire.jsonl'), [
    { type: 'metadata' },
    { type: 'turn.prompt', input: user.content, origin: user.origin },
    { type: 'context.append_message', message: user },
    loop({ type: 'content.part', part: { type: 'think', think: 'hm' } }),
    loop({ type: 'tool.call', toolCallId: 'a', name: 'Shell', args: { command: 'npm test' } }),
    loop({ type: 'tool.result', toolCallId: 'a', result: { output: '3 passed' } }),
    loop({ type: 'content.part', part: { type: 'text', text: 'Done.' } }),
  ].map((e) => JSON.stringify(e)).join('\n'));
  process.env.KIMI_CODE_HOME = dir; // this file runs in a process of its own
  const t = await transcript('kimi', '/my/app', 0);
  assert.equal(t.id, 's1');
  assert.deepEqual(t.turns.map(([who, text]) => [who, text]), [['user', 'Add a search box'], ['assistant', 'Done.']]);
  assert.ok(t.log.some(([who, text, more]) => who === 'tool' && /npm test/.test(text) && /3 passed/.test(more.out)));
  assert.equal(await transcript('kimi', '/other', 0), null);
});

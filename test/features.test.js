import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';

process.env.LIMITRELAY_HOME = path.join(mkdtempSync(path.join(tmpdir(), 'lr-')), 'state');
process.env.LIMITRELAY_NO_NOTIFY = '1';
const { blockedUntil, paces } = await import('../src/advice.js');

const t = Math.floor(Date.now() / 1000);
const row = (five, week, resets5 = t + 3600, resets7 = t + 3 * 86400) => ({ provider: 'codex', account: 'main', windows: { five_hour: { pct: five, resets: resets5 }, seven_day: { pct: week, resets: resets7 } } });

test('waiting lasts until every used-up limit has started again', () => {
  assert.equal(blockedUntil([row(10, 10)], 'codex', 'main', t), 0);
  assert.equal(blockedUntil([row(100, 10)], 'codex', 'main', t), t + 3600);
  assert.equal(blockedUntil([row(100, 100)], 'codex', 'main', t), t + 3 * 86400);
  assert.equal(blockedUntil([row(100, 10, null)], 'codex', 'main', t), null);
  assert.equal(blockedUntil([row(100, 10, t - 5)], 'codex', 'main', t), 0);
});

test('a week spent faster than it passes is pointed out', () => {
  assert.match(paces([row(0, 80)], t)[0], /80% of the week used with 57% of it gone/);
  assert.deepEqual(paces([row(0, 60)], t), []);
});

test('Copilot\'s monthly allowance is read, and an unlimited one is not shown', async () => {
  const { parse } = await import('../src/providers/copilot.js');
  const [row] = parse(JSON.stringify({ quota_reset_date_utc: '2027-01-01T00:00:00.000Z', quota_snapshots: { premium_interactions: { entitlement: 0 }, chat: { entitlement: 200, percent_remaining: 75, unlimited: false } } }));
  assert.equal(row.windows.month.pct, 25);
  assert.equal(row.windows.month.resets, 1798761600);
  assert.equal(parse(JSON.stringify({ quota_snapshots: { chat: { unlimited: true, entitlement: 1 } } })), null);
  assert.equal(parse('not json'), null);
});

test('line, check and the MCP server say what is left', async () => {
  const { check, line } = await import('../src/advice.js');
  const { handle } = await import('../src/mcp.js');
  const rows = [row(85, 10)];
  assert.equal(line(rows), 'Codex 15%');
  assert.equal(check(rows, 'codex').code, 0);
  assert.equal(check(rows, 'codex', '80').code, 1);
  assert.equal(check(rows, 'claude').code, 2);
  assert.throws(() => check(rows, 'codex', 'abc'));
  const listed = await handle({ id: 1, method: 'tools/list' });
  assert.deepEqual(listed.result.tools.map((x) => x.name), ['limits', 'best_ai', 'can_continue']);
  const said = await handle({ id: 2, method: 'tools/call', params: { name: 'can_continue', arguments: { tool: 'codex', max: 50 } } }, async () => rows);
  assert.match(said.result.content[0].text, /85% used, at or over 50%/);
  assert.equal(await handle({ method: 'notifications/initialized' }), null);
});

test('a Cursor conversation is carried over', async () => {
  const { mkdirSync, writeFileSync } = await import('node:fs');
  const { slug, transcript } = await import('../src/handoff.js');
  const home = mkdtempSync(path.join(tmpdir(), 'lr-'));
  process.env.HOME = process.env.USERPROFILE = home;
  const cwd = path.join(home, 'work', 'app');
  const dir = path.join(home, '.cursor', 'projects', slug(cwd).replace(/^-+/, ''), 'agent-transcripts', 'abc');
  mkdirSync(dir, { recursive: true });
  const msg = (role, text) => JSON.stringify({ role, message: { content: [{ type: 'text', text }, { type: 'tool_use' }] } });
  writeFileSync(path.join(dir, 'abc.jsonl'), [msg('user', '<user_query>fix the login</user_query>'), msg('assistant', 'Done.'), '{"type":"turn_ended"}'].join('\n'));
  assert.deepEqual((await transcript('cursor', cwd)).turns, [['user', 'fix the login'], ['assistant', 'Done.']]);
});

test('go starts the AI with most room, else one that reports no limit', async () => {
  const { pick } = await import('../src/advice.js');
  const rows = [row(90, 10), { ...row(20, 10), provider: 'claude' }];
  assert.equal(pick(rows, ['codex', 'claude'], ['codex', 'claude']), 'claude');
  assert.equal(pick([row(100, 10)], ['codex', 'opencode'], ['codex', 'opencode']), 'opencode');
  assert.equal(pick([row(100, 10)], ['codex'], ['codex']), null);
});

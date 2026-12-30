import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, mkdirSync, chmodSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';

const at = realpathSync(mkdtempSync(path.join(tmpdir(), 'lr-sch-'))), bins = path.join(at, 'bin'), win = process.platform === 'win32';
Object.assign(process.env, { HOME: at, USERPROFILE: at, LIMITRELAY_HOME: path.join(at, 'state'), LIMITRELAY_NO_SCHEDULE: '1', PATH: bins }); mkdirSync(bins); mkdirSync(path.join(at, 'state'));
const put = (n, v) => { const f = path.join(bins, win ? `${n}.cmd` : n); writeFileSync(f, win ? `@echo ${v}\r\n` : `#!/bin/sh\necho "${v}"\n`); chmodSync(f, 0o755); };
put('claude', '2.1.0 (Claude Code)'); put('codex', 'codex-cli 0.150.0');
const s = await import('../src/schedule.js'), ais = await import('../src/ais.js'), { withWords } = await import('../src/run.js');
const T = (d) => new Date(d).getTime() / 1000;

test('the next time goes by the days that were chosen', () => {
  assert.equal(s.next({ how: 'day', at: '09:00' }, T('2027-01-04T08:00')), T('2027-01-04T09:00'));
  assert.equal(s.next({ how: 'day', at: '09:00' }, T('2027-01-04T09:00')), T('2027-01-05T09:00'));
  assert.equal(s.next({ how: 'week', at: '09:00', days: [1] }, T('2027-01-04T10:00')), T('2027-01-11T09:00'));
  assert.equal(s.next({ how: 'once', at: '09:00', date: '2027-01-04' }, T('2027-01-04T10:00')), null);
  assert.equal(s.next({ how: 'hours', every: 4 }, 100), 100 + 4 * 3600);
  assert.equal(s.when({ how: 'week', at: '09:00', days: [5, 1, 2, 3, 4] }), 'Monday to Friday at 09:00');
  assert.equal(s.when({ how: 'week', at: '09:00', days: [0, 6] }), 'Weekends at 09:00');
});
test('what cannot be done is refused', () => {
  const ok = { text: 'x y', cwd: at };
  for (const bad of [{ text: ' ' }, { cwd: '/not/there' }, { at: '25:00' }, { how: 'week', days: [] }, { how: 'once', date: '2027-02-31' }, { how: 'once', date: '2020-01-01' }, { how: 'hours', every: 0 }, { tool: 'nobody' }]) assert.throws(() => s.checked({ ...ok, ...bad }), undefined, JSON.stringify(bad));
  assert.equal(s.worded('--dangerous thing').startsWith('Task: '), true); assert.equal(s.worded('login'), 'Task: login');
});
test('it starts once, leaves out the next while one is at work, and says what was missed', async () => {
  const id = s.add({ text: 'look around', cwd: at, at: '09:00', tool: 'codex' }), begun = []; let state = 'works', used = false, ended = 0;
  const chats = { find: (p) => (p === 7 ? { state, tool: 'codex' } : null), start: async (o) => { begun.push(o); return 7; }, used: async () => used, end: async () => { ended++; } }, read = async () => [];
  const its = () => s.load().find((t) => t.id === id), due = its().next;
  await s.tick(chats, read, due - 5); assert.equal(begun.length, 0);
  await s.tick(chats, read, due + 5); await s.tick(chats, read, due + 9);
  assert.equal(begun.length, 1); assert.deepEqual([begun[0].tool, begun[0].at, begun[0].say, its().last.state], ['codex', at, 'look around', 'started']);
  await s.tick(chats, read, its().next + 5); assert.equal(begun.length, 1); assert.equal(its().last.state, 'skipped');
  state = 'done'; await s.tick(chats, read, its().next + 5); assert.equal(begun.length, 2); assert.equal(ended, 1, 'the untouched chat of last time is closed');
  used = true; await s.tick(chats, read, its().next + 5); assert.equal(ended, 1, 'a chat you went on in stays');
  await s.tick(chats, read, its().next + 13 * 3600); assert.equal(begun.length, 3); assert.equal(its().last.state, 'missed');
  s.turn(id, false); assert.equal(its().next, null); s.remove(id); assert.equal(s.load().length, 0);
});
test('a one-time task turns itself off', async () => {
  const id = s.add({ text: 'a b', cwd: at, how: 'once', date: '2099-01-01', at: '09:00', tool: 'codex' }), t = s.load()[0];
  await s.tick({ find: () => null, start: async () => 9 }, async () => [], t.next + 1); assert.deepEqual([s.load()[0].on, s.load()[0].last.chat], [false, 9]); s.remove(id);
});
test('with every account used up it waits for the reset', () => {
  const t0 = 1000, rows = [{ provider: 'codex', account: 'main', windows: { five_hour: { pct: 100, resets_at: t0 + 5000 } } }], c = s.choose({ tool: 'codex' }, rows, ['codex'], t0);
  assert.equal(c.tool, undefined); assert.ok(c.until > t0);
  assert.equal(s.choose({ tool: '' }, rows, ['claude', 'codex'], t0).tool, 'claude');
  assert.match(s.choose({ tool: 'kiro' }, [], ['claude'], t0).why, /not on this computer/);
});
test('versions, updates and start options', async () => {
  assert.equal(ais.versionIn('grok 2.0.25 (d45bc0d81417, public 1.0.116) [unified]'), '1.0.116'); assert.equal(ais.versionIn('GitHub Copilot CLI 1.0.129.'), '1.0.129'); assert.equal(ais.versionIn('none'), '');
  const asked = []; await ais.look(true, async (u) => { asked.push(u); return { ok: true, json: async () => ({ version: u.includes('claude') ? '2.2.0' : '0.150.0' }) }; });
  const by = Object.fromEntries(ais.shown().ais.map((a) => [a.id, a]));
  assert.deepEqual([by.claude.v, by.claude.to, by.codex.to, by.kiro.here], ['2.1.0', '2.2.0', '', false]); assert.equal(asked.length, 2, 'only what is installed is asked about');
  await assert.rejects(ais.asked({ do: 'install', id: 'kiro' }), /own site/); await assert.rejects(ais.asked({ do: 'install', id: 'x; rm' }), /Choose/);
  ais.words('claude', '--model "opus 5"'); assert.deepEqual(withWords('claude', ['hi']), ['--model', 'opus 5', 'hi']); assert.deepEqual(withWords('claude', ['--model=x']), ['--model=x']);
  for (const bad of ['--api-key=1', 'login', '--x sk-abcdefghijklmnopqrstuv']) assert.throws(() => ais.words('claude', bad)); ais.words('claude', ''); assert.deepEqual(withWords('claude', ['hi']), ['hi']);
});

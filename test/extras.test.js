import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const temp = () => mkdtempSync(path.join(tmpdir(), 'lr-'));
process.env.LIMITRELAY_HOME = path.join(temp(), 'state');
process.env.LIMITRELAY_NO_NOTIFY = '1';
const bin = fileURLToPath(new URL('../bin/limitrelay.js', import.meta.url));

test('a checkpoint puts files back without touching the branch or staging', async () => {
  const { list, restore, save } = await import('../src/checkpoint.js');
  const dir = temp();
  const git = (...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'core.autocrlf=false', ...a], { cwd: dir, encoding: 'utf8' });
  git('init', '-q');
  git('config', 'core.autocrlf', 'false');
  writeFileSync(path.join(dir, 'a.txt'), 'one\n');
  git('add', '-A');
  git('commit', '-qm', 'first');
  assert.equal(save(dir), null, 'nothing changed');
  writeFileSync(path.join(dir, 'a.txt'), 'two\n');
  writeFileSync(path.join(dir, 'new.txt'), 'new\n');
  const head = git('rev-parse', 'HEAD');
  const status = git('status', '--porcelain');
  const id = save(dir, 'test');
  assert.ok(id);
  assert.equal(git('status', '--porcelain'), status);
  assert.equal(git('rev-parse', 'HEAD'), head);
  writeFileSync(path.join(dir, 'a.txt'), 'broken\n');
  assert.match(restore(dir, id), /To undo this/);
  assert.equal(readFileSync(path.join(dir, 'a.txt'), 'utf8'), 'two\n');
  assert.equal(list(dir).length, 2);
  assert.throws(() => restore(dir, 'nope'));
});

test('the queue keeps tasks and refuses what would be read as a flag', async () => {
  const queue = await import('../src/queue.js');
  assert.match(queue.add(['fix', 'the', 'tests'], { tool: 'codex' }), /Queued as 1/);
  assert.throws(() => queue.add(['--yolo']));
  assert.throws(() => queue.add(['x'], { tool: 'cursor' }));
  assert.match(queue.show(), /waiting +codex +fix the tests/);
  assert.deepEqual(queue.HEADLESS.codex('t', ['--x']), ['exec', '--x', 't']);
  queue.remove('1');
  assert.match(queue.show(), /empty/);
});

test('a queued task runs in its folder and is marked done', { skip: process.platform === 'win32' }, async () => {
  const dir = temp();
  writeFileSync(path.join(dir, 'codex'), '#!/bin/sh\nif [ "$1" = exec ]; then echo "ran: $2 in $(pwd)"; else exit 1; fi\n', { mode: 0o755 });
  const env = { PATH: `${dir}:/bin:/usr/bin`, HOME: dir, LIMITRELAY_HOME: path.join(dir, 'state'), LIMITRELAY_NO_NOTIFY: '1', LIMITRELAY_NO_UPDATE_CHECK: '1' };
  const cli = (...a) => execFileSync(process.execPath, [bin, ...a], { env, cwd: dir, encoding: 'utf8', timeout: 60000 });
  cli('queue', 'add', 'say hello');
  assert.match(cli('queue', 'run'), /done/);
  assert.match(readFileSync(path.join(dir, 'state', 'queue', '1.log'), 'utf8'), /ran: say hello in /);
});

test('the team view shows percentages and strips control codes from others', async () => {
  const team = await import('../src/team.js');
  const shared = temp();
  const rows = [{ provider: 'codex', account: 'main', windows: { five_hour: { pct: 25, resets: Date.now() / 1000 + 100 } } }];
  team.join(shared, 'Sam', rows);
  writeFileSync(path.join(shared, 'x.limitrelay.json'), JSON.stringify({ who: 'ev\u001b[2Jil', t: Date.now() / 1000, ais: [{ name: 'A', left: 5 }] }));
  const out = team.show();
  assert.match(out, /Sam +Codex 75%/);
  assert.doesNotMatch(out, /\u001b/);
  team.leave();
  assert.match(team.show(), /Not in a team/);
});

test('the demo tells its story and the widgets show the tightest figure', async () => {
  const { glide, story } = await import('../src/demo.js');
  const { print, view } = await import('../src/widget.js');
  assert.equal(glide(100, 4).replace(/\u001b\[[0-9;]*m/g, ''), '████');
  assert.equal(glide(0, 4).replace(/\u001b\[[0-9;]*m/g, ''), '░░░░');
  assert.match(story().at(-1)[0], /made-up figures/);
  const v = view([{ provider: 'codex', account: 'main', windows: { five_hour: { pct: 25, resets: null } } }, { provider: 'claude', account: 'main', windows: { five_hour: { pct: 95, resets: null } } }]);
  assert.equal(v.left, 5);
  assert.match(print({ ...v, update: '9.9.9' }), /Update to 9\.9\.9 \| bash="limitrelay" param1=update/);
  assert.equal(v.level, 'crit');
  assert.equal(v.items.length, 2);
  assert.match(print(v), /^◆ 5% \| color=red\n---\nCodex/);
});

test('a provider outage is shown for the tools you use, and can be turned off', async () => {
  const status = await import('../src/status.js');
  const { setConfig, unsetConfig } = await import('../src/core.js');
  await status.check(async (url) => ({ json: async () => ({ status: new URL(url).host === 'status.claude.com' ? { indicator: 'major', description: 'Down\u001b[2J' } : { indicator: 'none' } }) }));
  const [p] = status.problems([{ provider: 'claude' }]);
  assert.equal(p.name, 'Claude');
  assert.doesNotMatch(p.text, /\u001b/);
  assert.deepEqual(status.problems([{ provider: 'codex' }]), []);
  setConfig({ status: false });
  assert.deepEqual(status.problems([{ provider: 'claude' }]), []);
  unsetConfig('status');
});

test('the forecast ignores a leap in the readings and does not look days ahead', async () => {
  const { forecast } = await import('../src/insights.js');
  assert.equal(forecast([[0, 1], [300, 1], [360, 16], [420, 16]], null, 420), null);
  assert.equal(forecast([[0, 10], [600, 14]], null, 600), 600 + (86 * 600) / 4);
  assert.equal(forecast([[0, 10], [3600, 12]], null, 3600), null);
});

test('the Windows tray script draws its icon and menu', { skip: process.platform !== 'win32' }, () => {
  const script = fileURLToPath(new URL('../src/tray.ps1', import.meta.url));
  const out = execFileSync('powershell', ['-NoProfile', '-STA', '-ExecutionPolicy', 'Bypass', '-File', script, '-Node', process.execPath, '-Cli', bin, '-Once'], { encoding: 'utf8', timeout: 90000 });
  assert.match(out, /LimitRelay:[\s\S]*rows=\d+/);
});

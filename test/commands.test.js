// Every command answers, on every operating system.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { hourly } from '../src/insights.js';
import { meter, spark, table, until } from '../src/render.js';

const bin = fileURLToPath(new URL('../bin/limitrelay.js', import.meta.url));

test('every command answers', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'lr-'));
  mkdirSync(path.join(dir, 'bin'));
  const env = { ...process.env, PATH: path.join(dir, 'bin'), Path: path.join(dir, 'bin'), HOME: dir, USERPROFILE: dir, LIMITRELAY_HOME: path.join(dir, 'state'), LIMITRELAY_NO_NOTIFY: '1', LIMITRELAY_NO_UPDATE_CHECK: '1', NO_COLOR: '1' };
  delete env.DEEPSEEK_API_KEY;
  delete env.CLAUDE_CONFIG_DIR;
  delete env.CODEX_HOME;
  delete env.LIMITRELAY_SUPERVISOR;
  const cli = (args, input = '') => execFileSync(process.execPath, [bin, ...args], { env, cwd: dir, input, encoding: 'utf8', timeout: 60000 });
  const reset = Math.round(Date.now() / 1000) + 7200;
  assert.match(cli(['statusline'], JSON.stringify({ rate_limits: { five_hour: { used_percentage: 26, resets_at: reset }, seven_day: { used_percentage: 93, resets_at: reset + 86400 } } })), /Claude {2}5h ██░+ 26%.*week ███████░ 93%/);
  const shown = cli([]);
  assert.match(shown, /74% left/);
  assert.match(shown, /Most room now: Claude \(7% left\)/);
  assert.match(shown, /Next reset: Claude 5-hour in (2h|1h 59m)/);
  assert.equal(JSON.parse(cli(['--json']))[0].windows.seven_day.pct, 93);
  for (const [args, expected] of [
    [['--help'], /limitrelay settings/], [['help'], /limitrelay watch/], [['version'], /^\d+\.\d+/], [['--version'], /^\d+\.\d+/], [['about'], /WasiAxis/],
    [['support'], /star it/], [['suggest'], /suggest/], [['doctor'], /Node /], [['config'], /capweek/], [['config', 'path'], /config\.json/],
    [['settings'], /cap5h/], [['cap', '5h', '96'], /96%/], [['warn', '60'], /60%/], [['crit', '85'], /85%/], [['theme', 'mono'], /mono/],
    [['auto', 'on'], /Auto switch on/], [['auto', 'off'], /off/], [['notify', 'off'], /off/], [['bar', 'on'], /on/],
    [['handoffs'], /No handoffs/], [['handoffs', 'clear'], /Deleted 0/], [['panel-info'], /"targets"/], [['models', 'claude'], /Claude|figures|^$/],
    [['completion', 'fish'], /complete -c limitrelay/], [['best'], /Use Claude|used up/], [['report'], /last 7 days/],
    [['config', 'set', 'webhook', 'https://example.invalid/x'], /example/], [['config', 'set', 'webhook', 'off'], /webhook: /],
    [['completion', 'zsh'], /compdef/], [['completion', 'bash'], /complete/], [['completion', 'powershell'], /Register-ArgumentCompleter/],
    [['setup'], /status line/], [['uninstall'], /switched off/],
  ]) assert.match(cli(args), expected, args.join(' '));
  assert.equal(cli(['account', 'list']), cli(['account']));
  assert.match(cli(['bar', '--cols=120', '--tool=claude']), /"lines"/);
  // a newer version found by the daily check is announced; turning updates off silences it
  writeFileSync(path.join(dir, 'state', 'update.json'), JSON.stringify({ t: Date.now() / 1000, latest: '99.0.0' }));
  assert.match(cli([]), /LimitRelay 99\.0\.0 is out/);
  cli(['config', 'set', 'updates', 'off']);
  assert.doesNotMatch(cli([]), /99\.0\.0/);
  cli(['card', 'c.svg']);
  assert.ok(existsSync(path.join(dir, 'c.svg')));
});

test('meters, charts and countdowns', () => {
  assert.deepEqual(meter(0, 4), ['', '░░░░']);
  assert.deepEqual(meter(1, 4), ['█', '░░░']); // anything used shows
  assert.deepEqual(meter(100, 4), ['████', '']);
  assert.equal(spark([null, 0, 50, 100]), '·▁▅█');
  assert.equal(until(90000, 0), '1d 1h');
  assert.equal(until(5400, 0), '1h 30m');
  assert.deepEqual(hourly({ 0: 5, 30: 10 }, 40, 30 * 3600), { 30: 40 });
  const narrow = table([{ provider: 'codex', label: '', windows: { five_hour: { pct: 50, resets: null } } }], 60);
  assert.ok(narrow.split('\n').every((l) => l.replace(/\x1b\[[0-9;]*m/g, '').length <= 60), narrow);
});

test('the panel is two lines that fit, with the keys always on show', async () => {
  const { bar } = await import('../src/render.js');
  const rows = [{ provider: 'codex', label: '', active: true, windows: { five_hour: { pct: 40, resets: null }, seven_day: { pct: 95, resets: null } } },
    { provider: 'claude', label: '', active: true, windows: { five_hour: { pct: 10, resets: null } } }];
  const keys = [{ key: 'r', label: 'move to Claude' }, { key: 'd', label: 'details' }];
  for (const cols of [60, 80, 120, 200]) {
    const lines = bar(rows, 'codex', cols, keys).map((l) => l.replace(/\x1b\]8;;[^\x07]*\x07/g, '').replace(/\x1b\[[0-9;]*m/g, ''));
    assert.equal(lines.length, 2);
    for (const l of lines) assert.ok(l.length < cols, `${cols}: ${l.length} ${l}`);
    assert.match(lines[0], /LimitRelay.*Codex/);
    assert.match(lines[1], /only 5% of your week left|Ctrl\+\]/);
  }
});

test('best picks the most room, then the week that lapses soonest', async () => {
  const { rank } = await import('../src/advice.js');
  const row = (provider, pct, resets) => ({ provider, label: '', windows: { seven_day: { pct, resets } } });
  const later = Date.now() / 1000;
  assert.deepEqual(rank([row('a', 50, later + 900), row('b', 20, later + 9000), row('c', 20, later + 900)]).map((x) => x.row.provider), ['c', 'b', 'a']);
});

test('the full panel lists every AI in a box of the asked size', async () => {
  const { box } = await import('../src/render.js');
  const window_ = { pct: 40, resets: Date.now() / 1000 + 3600 };
  const rows = ['claude', 'codex', 'antigravity'].map((provider) => ({ provider, label: '', active: true, windows: { five_hour: window_, seven_day: window_ } }));
  const keys = [{ key: 'r', label: 'move to Claude' }, { key: '1', label: 'Claude' }, { key: 'd', label: 'details' }, { key: '?', label: 'support us' }];
  for (const cols of [60, 80, 100, 180]) {
    const lines = box(rows, 'codex', cols, keys, 7).map((l) => l.replace(/\x1b\[[0-9;]*m/g, ''));
    assert.equal(lines.length, 7);
    for (const l of lines) assert.equal(l.length, cols - 1, `${cols}: ${l.length} ${l}`);
    assert.match(lines[1], /▶ Codex/);
    for (const who of ['Claude', 'Antigravity']) assert.ok(lines.some((l) => l.includes(who)), who);
    assert.match(lines[5], /Ctrl\+\] then/);
  }
});

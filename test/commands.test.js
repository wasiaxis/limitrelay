// Every command answers, on every operating system.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { commandHelp, GROUPS, longer, SHORT, unknown, WORDS } from '../src/help.js';
import { hourly } from '../src/insights.js';
import { bar, box, meter, spark, table, until } from '../src/render.js';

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
  assert.match(cli(['statusline'], JSON.stringify({ rate_limits: { five_hour: { used_percentage: 26, resets_at: reset }, seven_day: { used_percentage: 93, resets_at: reset + 86400 } } })), /● Claude {2}│ {2}5h (██░+|━━─+) 26%.*week (███████░|━━━━━━━╾) 93%/);
  const shown = cli([]);
  assert.match(shown, /74% left/);
  assert.match(shown, /Most room now: Claude \(7% left\)/);
  assert.match(shown, /Next reset: Claude 5-hour in (2h|1h 59m)/);
  assert.equal(JSON.parse(cli(['--json']))[0].windows.seven_day.pct, 93);
  for (const [args, expected] of [
    [['--help'], /limitrelay settings/], [['help'], /(lmr|limitrelay) watch/], [['help', 'all'], /checkpoint/], [['help', 'account'], /account add/], [['watch', '--help'], /15 seconds/], [['version'], /^\d+\.\d+/], [['--version'], /^\d+\.\d+/], [['about'], /WasiAxis/],
    [['support'], /star it/], [['suggest'], /suggest/], [['doctor'], /Node /], [['config'], /capweek/], [['config', 'path'], /config\.json/],
    [['settings'], /cap5h/], [['cap', '5h', '96'], /96%/], [['warn', '60'], /60%/], [['crit', '85'], /85%/], [['theme', 'mono'], /mono/],
    [['auto', 'on'], /Auto switch on/], [['auto', 'off'], /off/], [['notify', 'off'], /off/], [['bar', 'on'], /on/],
    [['handoffs'], /No handoffs/], [['handoffs', 'clear'], /Deleted 0/], [['panel-info'], /"targets"/], [['models', 'claude'], /Claude|figures|^$/],
    [['tools'], /Also popular[\s\S]*Amp +amp/], [['tools', 'hide', 'codex'], /hidden/], [['tools', 'show', 'codex'], /shown/],
    [['tools', 'add', 'aider'], /Added aider/], [['tools'], /Aider +aider/], [['tools', 'remove', 'aider'], /Removed/],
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

test('tools install runs npm only for what was asked', { skip: process.platform === 'win32' }, () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'lr-'));
  writeFileSync(path.join(dir, 'npm'), `#!/bin/sh\necho "NPM $@"\n`, { mode: 0o755 });
  const env = { PATH: dir, HOME: dir, LIMITRELAY_HOME: path.join(dir, 'state'), LIMITRELAY_NO_UPDATE_CHECK: '1' };
  const cli = (args) => execFileSync(process.execPath, [bin, ...args], { env, encoding: 'utf8' });
  assert.match(cli(['tools', 'install', 'qwen']), /NPM install -g @qwen-code\/qwen-code[\s\S]*is installed/);
  assert.match(cli(['tools', 'install', 'aider']), /install it from https:\/\/aider\.chat/);
  assert.throws(() => cli(['tools', 'install', 'nothing']));
});

test('tool updates use the tool\'s own updater, and the leaderboard shows the change', { skip: process.platform === 'win32' }, async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'lr-'));
  writeFileSync(path.join(dir, 'claude'), `#!/bin/sh\necho "CLAUDE $@"\n`, { mode: 0o755 });
  writeFileSync(path.join(dir, 'qwen'), '#!/bin/sh\n', { mode: 0o755 });
  const env = { PATH: dir, HOME: dir, LIMITRELAY_HOME: path.join(dir, 'state'), LIMITRELAY_NO_UPDATE_CHECK: '1' };
  const cli = (args) => execFileSync(process.execPath, [bin, ...args], { env, encoding: 'utf8' });
  assert.match(cli(['tools', 'update']), /claude update[\s\S]*Qwen Code +with whatever you installed it with/);
  assert.match(cli(['tools', 'update', 'claude']), /CLAUDE update[\s\S]*Claude Code: done/);
  assert.match(cli(['trending']), /Coding agents[\s\S]*1 +Codex/);
  assert.match(cli(['trending', 'all']), /MCP servers[\s\S]*Ollama/);
  assert.doesNotMatch(cli(['tools']), /Ollama/);
  const { catalog, leaderboard } = await import('../src/manage.js');
  const doubled = async (url) => ({ ok: true, json: async () => ({ downloads: 2 * (catalog().tools.find((t) => t.npm && url.endsWith(t.npm))?.weekly ?? 0), stargazers_count: 5 }) });
  assert.match(await leaderboard(true, '', doubled), /▲100%/);
});

test('the Windows look: fine bars to half a cell, and nothing wider than the terminal', (t) => {
  const was = process.env.LIMITRELAY_LOOK;
  t.after(() => { if (was === undefined) delete process.env.LIMITRELAY_LOOK; else process.env.LIMITRELAY_LOOK = was; });
  process.env.LIMITRELAY_LOOK = 'thin';
  assert.deepEqual(meter(0, 4), ['', '────']);
  assert.deepEqual(meter(1, 4), ['╾', '───']); // anything used shows
  assert.deepEqual(meter(50, 4), ['━━', '──']);
  assert.deepEqual(meter(100, 4), ['━━━━', '']);
  const soon = Date.now() / 1000 + 5400;
  const rows = [{ provider: 'claude', account: 'main', label: 'a-rather-long-account-name', active: true, t: soon - 5400, windows: { five_hour: { pct: 100, resets: soon }, seven_day: { pct: 7, resets: soon + 500000 } }, day: [null, 10, 90] },
    { provider: 'claude', account: 'b', label: 'b', active: false, windows: { seven_day: { pct: 12, resets: null } } }, { provider: 'copilot', label: '', windows: { month: { pct: 0, resets: soon } } }, { provider: 'deepseek', label: '', note: 'balance 5 USD', windows: {} }];
  const keys = [{ key: 'r', label: 'move to Codex' }, { key: 'a', label: 'account b' }, { key: 'd', label: 'details' }, { key: '?', label: 'support us' }];
  const bare = (l) => l.replace(/\x1b\[[0-9;]*m/g, '');
  assert.match(box(rows, 'claude', 100, keys, 8)[1], /\x1b\[1;5;32m●/); // the account in use pulses
  assert.doesNotMatch(box(rows, 'claude', 100, keys, 8)[2], /\x1b\[1;5;32m/);
  assert.match(bar(rows, 'claude', 120, keys)[0], /\x1b\[1;5;32m●/);
  for (const cols of [40, 60, 76, 80, 90, 100, 120, 200]) {
    const drawn = box(rows, 'claude', cols, keys, 8).map(bare);
    assert.equal(drawn.length, 8);
    assert.deepEqual([...new Set(drawn.map((l) => l.length))], [cols - 1], `${cols}\n${drawn.join('\n')}`);
    for (const l of table(rows, cols).split('\n')) if (cols >= 60 && !/weekly limit|reports/.test(l)) assert.ok(bare(l).length <= cols, `${cols}: ${bare(l)}`);
  }
});

test('meters, charts and countdowns', (t) => {
  const was = process.env.LIMITRELAY_LOOK;
  t.after(() => { if (was === undefined) delete process.env.LIMITRELAY_LOOK; else process.env.LIMITRELAY_LOOK = was; });
  process.env.LIMITRELAY_LOOK = 'blocks';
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

test('the weekly report lines up shorter and longer AI names', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'lr-'));
  const env = { ...process.env, PATH: path.join(dir, 'bin'), HOME: dir, USERPROFILE: dir, LIMITRELAY_HOME: path.join(dir, 'state'), NO_COLOR: '1', LIMITRELAY_NO_UPDATE_CHECK: '1' };
  mkdirSync(env.PATH);
  mkdirSync(env.LIMITRELAY_HOME, { recursive: true });
  const today = Math.floor(Date.now() / 86400000);
  writeFileSync(path.join(env.LIMITRELAY_HOME, 'history.json'), JSON.stringify({
    'claude|main|five_hour': { days: { [today]: 10 }, hits: [] },
    'antigravity|Claude/GPT|seven_day': { days: { [today]: 50 }, hits: [] },
  }));
  const out = execFileSync(process.execPath, [bin, 'report'], { env, encoding: 'utf8', timeout: 15000 });
  const lines = out.split('\n').filter((line) => /5-hour|weekly/.test(line) && /peak/.test(line));
  assert.equal(lines.length, 2);
  const starts = lines.map((line) => line.search(/5-hour|weekly/));
  assert.equal(starts[0], starts[1], lines.join('\n'));
  assert.ok(lines.some((line) => line.includes('Antigravity Claude/GPT')));
  assert.ok(lines.some((line) => /Claude\s+5-hour/.test(line)));
});

test('the full panel lists every AI in a box of the asked size', async () => {
  const window_ = { pct: 40, resets: Date.now() / 1000 + 3600 };
  const rows = ['claude', 'codex', 'antigravity'].map((provider) => ({ provider, label: '', active: true, windows: { five_hour: window_, seven_day: window_ } }));
  const keys = [{ key: 'r', label: 'move to Claude' }, { key: '1', label: 'Claude' }, { key: 'd', label: 'details' }, { key: '?', label: 'support us' }];
  for (const cols of [60, 80, 100, 180]) {
    const lines = box(rows, 'codex', cols, keys, 7).map((l) => l.replace(/\x1b\[[0-9;]*m/g, ''));
    assert.equal(lines.length, 7);
    for (const l of lines) assert.equal(l.length, cols - 1, `${cols}: ${l.length} ${l}`);
    assert.match(lines[1], /[▶●] Codex/);
    for (const who of ['Claude', 'Antigravity']) assert.ok(lines.some((l) => l.includes(who)), who);
    assert.match(lines[5], /Ctrl\+\] then/);
  }
});

test('every command in help is in the command reference, and a mistyped one is suggested', () => {
  const docs = readFileSync(new URL('../docs/commands.md', import.meta.url), 'utf8');
  for (const word of WORDS.filter((w) => w !== 'help')) assert.match(docs, new RegExp(`lmr ${word}\\b`), word);
  for (const [, rows] of GROUPS) {
    for (const [usage] of rows) {
      const word = usage.replace(/^\*/, '').split(' ')[0];
      if (word) assert.ok(commandHelp(word, 'lmr'), word);
    }
  }
  assert.match(unknown('wach', 'lmr'), /lmr watch/);
  assert.equal(commandHelp('nothing', 'lmr'), null);
});

test('every command the program knows is listed, and everyday ones have a short form', () => {
  const docs = readFileSync(new URL('../docs/commands.md', import.meta.url), 'utf8');
  const source = readFileSync(bin, 'utf8');
  // run by LimitRelay itself, never typed by a person
  const internal = ['statusline', 'adopt', 'update-check', 'refresh', 'panel-info', 'status-check', 'bar', 'inside'];
  const known = [...new Set([...source.matchAll(/(?:command|args\[0\]) === '([a-z][a-z-]*)'/g)].map((m) => m[1]))];
  assert.ok(known.length > 40);
  for (const word of known) assert.ok(WORDS.includes(word) || internal.includes(word), `"${word}" is not in src/help.js`);
  const everyday = GROUPS.flatMap(([, rows]) => rows).filter(([u]) => u.startsWith('*')).map(([u]) => u.slice(1).split(' ')[0]);
  for (const word of everyday) assert.ok(word.length <= 4 || Object.values(SHORT).includes(word), `"${word}" needs a short form in SHORT`);
  for (const [short, full] of Object.entries(SHORT)) {
    assert.ok(WORDS.includes(full) && !WORDS.includes(short), short);
    assert.match(docs, new RegExp(`\\| \`lmr ${short}\` \\| \`lmr ${full}\` \\|`));
    assert.equal(commandHelp(short, 'lmr'), commandHelp(full, 'lmr'));
  }
  assert.deepEqual(longer(['sw', 'codex', 'w']), ['switch', 'codex', 'w']);
  assert.deepEqual(longer(['run', 'q']), ['run', 'q']);
});

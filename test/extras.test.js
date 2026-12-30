import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const temp = () => mkdtempSync(path.join(tmpdir(), 'lr-'));
process.env.LIMITRELAY_HOME = path.join(temp(), 'state');
process.env.LIMITRELAY_NO_NOTIFY = '1';
const bin = fileURLToPath(new URL('../bin/limitrelay.js', import.meta.url));

// whatever is installed on the machine running the tests must not change what they see
process.env.LIMITRELAY_APPS = '/nonexistent';
// nor may the chat or account of the window the tests are started from
for (const k of ['CLAUDE_CONFIG_DIR', 'CODEX_HOME', 'CLAUDECODE', 'LIMITRELAY_SUPERVISOR', 'LIMITRELAY_TOOL', 'LIMITRELAY_ACCOUNT', 'LIMITRELAY_BAR']) delete process.env[k];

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
  // a large new file, such as a video, is not copied; and it gives up when it takes too long
  writeFileSync(path.join(dir, 'film.mov'), Buffer.alloc(21e6));
  writeFileSync(path.join(dir, 'ünï سلام.txt'), 'x');
  const kept = git('-c', 'core.quotePath=false', 'ls-tree', '-r', '--name-only', `refs/limitrelay/${save(dir, 'big')}`);
  assert.ok(!kept.includes('film.mov') && kept.includes('ünï سلام.txt') && kept.includes('new.txt'));
  assert.equal(save(dir, 'late', 0), null);
  assert.ok(git('status', '--porcelain').includes('film.mov'), 'nothing was staged');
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
  assert.equal(v.left, 95); // used, as the terminal says it
  assert.match(print({ ...v, accounts: [{ tool: 'claude', name: 'Claude Code', selected: 'work', names: ['main', 'work'] }] }), /--✓ work \| bash="limitrelay" param1=use param2=claude param3=work/);
  assert.match(print({ ...v, update: '9.9.9' }), /Update to 9\.9\.9 \| bash="limitrelay" param1=update/);
  assert.equal(v.level, 'crit');
  assert.equal(v.items.length, 2);
  assert.match(print(v), /^◆ 95% \| color=red\n---\nChatGPT · Codex/);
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

test('on Windows the widget really starts, stays up and closes', { skip: process.platform !== 'win32' }, () => {
  const env = { ...process.env, LIMITRELAY_HOME: path.join(temp(), 'state'), LIMITRELAY_NO_NOTIFY: '1', LIMITRELAY_NO_UPDATE_CHECK: '1' };
  const cli = (...a) => execFileSync(process.execPath, [bin, ...a], { env, encoding: 'utf8', timeout: 120000 });
  try {
    assert.match(cli('widget'), /Widget on/);
    assert.match(cli('widget'), /already running/);
  } finally {
    assert.match(cli('widget', 'stop'), /closed|not running/);
  }
});

test('on Windows the update window closes by itself, and stays when something went wrong', { skip: process.platform !== 'win32' }, () => {
  // the widget's own line, with a stand-in for the update
  const widget = readFileSync(new URL('../src/taskbar.ps1', import.meta.url), 'utf8');
  const quote = /^function Quote.*$/m.exec(widget)[0];
  const line = /'terminal' \{ Hide-Panel; (Start-Process powershell .*) \}\s*$/m.exec(widget)[1];
  const dir = temp();
  const script = path.join(dir, 'open.ps1');
  const window = (code) => {
    const stand = path.join(dir, `update ${code}.js`);
    writeFileSync(stand, `process.exitCode = ${code};`);
    writeFileSync(script, `${quote}\n$Node = ${JSON.stringify(process.execPath)}; $Cli = '${stand}'; $value = 'update --close'\n$p = ${line} -PassThru\nif ($p.WaitForExit(25000)) { 'closed' } else { 'open'; $p.Kill() }\n`);
    return execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', script], { encoding: 'utf8', timeout: 90000 }).trim();
  };
  assert.equal(window(0), 'closed');
  assert.equal(window(1), 'open');
});

test('the widget says whose limits Codex shows', async () => {
  const { title } = await import('../src/widget.js');
  assert.equal(title({ provider: 'codex', plan: 'plus', label: '' }), 'ChatGPT Plus · Codex');
  assert.equal(title({ provider: 'codex', label: 'work' }), 'ChatGPT · Codex work');
});

test('the account screen says what can be done, and adding can be cancelled', { skip: process.platform === 'win32' }, () => {
  const dir = temp();
  writeFileSync(path.join(dir, 'codex'), '#!/bin/sh\necho "Logged in using ChatGPT"\n', { mode: 0o755 });
  const code = `const m = await import(${JSON.stringify(new URL('../src/manage.js', import.meta.url).href)});
    const answers = ['a', '1', ''];
    const out = [];
    await m.accountsMenu(async () => answers.shift() ?? '', [], (t) => out.push(t));
    console.log(out.join('\\n'));`;
  const out = execFileSync(process.execPath, ['--input-type=module', '-e', code], { env: { PATH: `${dir}:/bin:/usr/bin`, HOME: dir, LIMITRELAY_HOME: path.join(dir, 'state'), LIMITRELAY_APPS: process.env.LIMITRELAY_APPS }, encoding: 'utf8', timeout: 60000 });
  assert.match(out, /What would you like to do/);
  assert.match(out, /add another account/);
  assert.match(out, /Step 2 of 3/);
  assert.match(out, /Logged in using ChatGPT/);
});

test('adding and removing an account from the widget asks in windows, and a failed sign-in adds nothing', { skip: process.platform === 'win32' }, () => {
  const dir = temp();
  writeFileSync(path.join(dir, 'codex'), '#!/bin/sh\nexit 1\n', { mode: 0o755 });
  const code = `const w = await import(${JSON.stringify(new URL('../src/widget.js', import.meta.url).href)});
    const a = await import(${JSON.stringify(new URL('../src/accounts.js', import.meta.url).href)});
    const said = [];
    const ui = { ask: async () => 'My Work!', confirm: async () => true, tell: async (t) => said.push(t), choose: async (t, buttons) => buttons.at(-1) };
    await w.addAccount('codex', ui, async () => null);
    const afterFail = a.names('codex').join();
    await w.addAccount('codex', ui, async () => 'me@example.com');
    const added = a.names('codex').join() + ' using ' + a.selected('codex');
    await w.removeAccount('codex', 'mywork', ui);
    console.log([afterFail, added, a.names('codex').join(), said.length].join('|'));`;
  const out = execFileSync(process.execPath, ['--input-type=module', '-e', code], { env: { PATH: `${dir}:/bin:/usr/bin`, HOME: dir, LIMITRELAY_HOME: path.join(dir, 'state'), LIMITRELAY_APPS: process.env.LIMITRELAY_APPS }, encoding: 'utf8', timeout: 60000 });
  assert.equal(out.trim(), 'main|main,mywork using mywork|main|1');
});

test('the widget command passes the tool and account on', () => {
  assert.match(readFileSync(bin, 'utf8'), /const \[, , tool, account\] = args\.filter/);
});

test('while signing in, the link can be copied and a code pasted', { skip: process.platform === 'win32' }, () => {
  const dir = temp();
  writeFileSync(path.join(dir, 'claude'), '#!/bin/sh\nif [ "$2" = login ]; then echo "visit: https://claude.ai/oauth/x?a=1"; read code; echo "$code" > "$CLAUDE_CONFIG_DIR/code"; else [ -f "$CLAUDE_CONFIG_DIR/code" ] && echo \'{"loggedIn":true,"email":"b@example.com","subscriptionType":"pro"}\'; fi\n', { mode: 0o755 });
  const code = `const w = await import(${JSON.stringify(new URL('../src/widget.js', import.meta.url).href)});
    const a = await import(${JSON.stringify(new URL('../src/accounts.js', import.meta.url).href)});
    a.create('claude', 'work');
    const presses = ['Copy link', 'Paste code'];
    let copied;
    const ui = { choose: async () => presses.shift() ?? 'Cancel', ask: async () => 'abc123', copy: (t) => { copied = t; } };
    console.log((await w.signIn('claude', 'work', ui)) + '|' + copied);`;
  const out = execFileSync(process.execPath, ['--input-type=module', '-e', code], { env: { PATH: `${dir}:/bin:/usr/bin`, HOME: dir, LIMITRELAY_HOME: path.join(dir, 'state'), LIMITRELAY_APPS: process.env.LIMITRELAY_APPS }, encoding: 'utf8', timeout: 60000 });
  assert.equal(out.trim(), 'b@example.com (pro)|https://claude.ai/oauth/x?a=1');
});

test('one window can be opened on one account without changing the others', { skip: process.platform === 'win32' }, () => {
  const dir = temp();
  writeFileSync(path.join(dir, 'codex'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
  const code = `const w = await import(${JSON.stringify(new URL('../src/widget.js', import.meta.url).href)});
    const a = await import(${JSON.stringify(new URL('../src/accounts.js', import.meta.url).href)});
    a.create('codex', 'work');
    let opened;
    await w.openAccount('codex', 'work', { folder: async () => '/tmp/p', terminal: async (cli, words, cwd) => { opened = words.join(' ') + ' in ' + cwd; } });
    console.log(opened + '|' + a.selected('codex'));`;
  const out = execFileSync(process.execPath, ['--input-type=module', '-e', code], { env: { PATH: `${dir}:/bin:/usr/bin`, HOME: dir, LIMITRELAY_HOME: path.join(dir, 'state'), LIMITRELAY_APPS: process.env.LIMITRELAY_APPS }, encoding: 'utf8', timeout: 60000 });
  assert.equal(out.trim(), 'open codex work in /tmp/p|main');
});

test('managing accounts: rename keeps the login folder, and a new account of the old name gets its own', { skip: process.platform === 'win32' }, () => {
  const dir = temp();
  writeFileSync(path.join(dir, 'codex'), '#!/bin/sh\necho "Logged in using ChatGPT"\n', { mode: 0o755 });
  const code = `const w = await import(${JSON.stringify(new URL('../src/widget.js', import.meta.url).href)});
    const a = await import(${JSON.stringify(new URL('../src/accounts.js', import.meta.url).href)});
    a.create('codex', 'work'); a.use('codex', 'work');
    const before = a.folder('codex', 'work');
    const picks = [1, 3, null]; // the second account, then Rename, then close
    await w.manageAccounts({ pick: async () => picks.shift(), ask: async () => 'Office', tell: async () => {} });
    const same = a.folder('codex', 'office') === before;
    a.create('codex', 'work');
    console.log([a.names('codex').join(), a.selected('codex'), same, a.folder('codex', 'work') === before].join('|'));
    a.remove('codex', 'office');
    console.log(a.names('codex').join());`;
  const out = execFileSync(process.execPath, ['--input-type=module', '-e', code], { env: { PATH: `${dir}:/bin:/usr/bin`, HOME: dir, LIMITRELAY_HOME: path.join(dir, 'state'), LIMITRELAY_APPS: process.env.LIMITRELAY_APPS }, encoding: 'utf8', timeout: 60000 });
  assert.equal(out.trim(), 'main,office,work|office|true|false\nmain,work');
});

test('the pop-up window draws every kind of dialog', { skip: !['win32', 'darwin'].includes(process.platform) }, async () => {
  const { show } = await import('../src/dialogs.js');
  const out = process.env.LIMITRELAY_SHOTS || temp();
  const shots = {
    name: { text: 'Add another account\nGive it a short name.', input: true, buttons: ['Cancel', 'Continue'] },
    actions: { text: 'Claude Code — work\nyou@example.com', items: ['Use it for new windows', 'Rename…', 'Remove…'], icons: ['checkmark.circle', 'pencil', 'trash'], danger: [2], buttons: ['Back'] },
    remove: { text: 'Remove "work"?\nOnly its sign-in is removed.', buttons: ['Cancel', 'Remove'] },
    list: { text: 'Your accounts\nChoose one.', items: ['● Claude Code  —  main  —  you@example.com (pro)', '○ ChatGPT · Codex  —  work  —  Logged in', '＋ Add a Claude Code account'], buttons: ['Close'] },
    where: { text: 'Signed in\nWhere do you want to use it?', buttons: ['Keep using main', 'Open a window now', 'Use work for new windows'] },
  };
  for (const [name, spec] of Object.entries(shots)) {
    const png = path.join(out, `${name}.png`);
    await show(spec, undefined, png);
    assert.ok(readFileSync(png).length > 2000, name);
  }
});

test('a project folder can be tied to an account, and the window says which account it has', { skip: process.platform === 'win32' }, () => {
  const dir = temp();
  writeFileSync(path.join(dir, 'codex'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
  const code = `const a = await import(${JSON.stringify(new URL('../src/accounts.js', import.meta.url).href)});
    const { bar } = await import(${JSON.stringify(new URL('../src/render.js', import.meta.url).href)});
    a.create('codex', 'work');
    a.pin('codex', 'work', '/tmp/proj');
    const got = [a.chosen('codex', '/tmp/proj/src'), a.chosen('codex', '/tmp/other'), a.selected('codex')];
    a.rename('codex', 'work', 'office');
    got.push(a.chosen('codex', '/tmp/proj'));
    process.env.LIMITRELAY_TOOL = 'codex'; process.env.LIMITRELAY_ACCOUNT = 'office';
    got.push(a.current('codex'));
    got.push(/Codex  office/.test(bar([{ provider: 'codex', account: 'office', label: 'office', active: true, windows: {} }], 'codex', 120)[0].replace(/\\u001b\\[[0-9;]*m/g, '')));
    a.remove('codex', 'office');
    got.push(a.chosen('codex', '/tmp/proj'));
    console.log(got.join());`;
  const out = execFileSync(process.execPath, ['--input-type=module', '-e', code], { env: { PATH: `${dir}:/bin:/usr/bin`, HOME: dir, LIMITRELAY_HOME: path.join(dir, 'state'), LIMITRELAY_APPS: process.env.LIMITRELAY_APPS }, encoding: 'utf8', timeout: 60000 });
  assert.equal(out.trim(), 'work,main,main,office,office,true,main');
});

test('a main chat never records under another account, whatever new windows use', { skip: process.platform === 'win32' }, () => {
  const dir = temp();
  writeFileSync(path.join(dir, 'claude'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
  const env = { PATH: `${dir}:/bin:/usr/bin`, HOME: dir, LIMITRELAY_HOME: path.join(dir, 'state'), LIMITRELAY_NO_NOTIFY: '1', LIMITRELAY_NO_UPDATE_CHECK: '1', NO_COLOR: '1' };
  const set = `const a = await import(${JSON.stringify(new URL('../src/accounts.js', import.meta.url).href)}); a.create('claude', 'work'); a.use('claude', 'work');`;
  execFileSync(process.execPath, ['--input-type=module', '-e', set], { env, timeout: 60000 });
  const out = execFileSync(process.execPath, [bin, 'statusline'], { env, input: JSON.stringify({ rate_limits: { five_hour: { used_percentage: 7, resets_at: 9999999999 } } }), encoding: 'utf8', timeout: 60000 });
  assert.match(out, /^● Claude · main /); // the dot marks the account this chat is on
  assert.match(readFileSync(path.join(dir, 'state', 'claude.json'), 'utf8'), /"pct": 7/);
  assert.throws(() => readFileSync(path.join(dir, 'state', 'claude@work.json')));
});

test('the main login can be renamed and signed out, and keeps working under its new name', { skip: process.platform === 'win32' }, () => {
  const dir = temp();
  writeFileSync(path.join(dir, 'codex'), '#!/bin/sh\nif [ "$1" = logout ]; then : > "$HOME/out"; exit 0; fi\n[ -f "$HOME/out" ] && exit 1; echo "Logged in using ChatGPT"\n', { mode: 0o755 });
  const code = `const w = await import(${JSON.stringify(new URL('../src/widget.js', import.meta.url).href)});
    const a = await import(${JSON.stringify(new URL('../src/accounts.js', import.meta.url).href)});
    const said = [];
    await w.changeAccount({ tool: 'codex', name: 'main' }, { pick: async () => 3, ask: async () => 'Personal' });
    const got = [a.label('codex', 'main'), a.idOf('codex', 'personal'), a.names('codex').join()];
    try { a.create('codex', 'personal'); } catch { got.push('refused'); }
    await w.changeAccount({ tool: 'codex', name: 'main' }, { pick: async () => 5, confirm: async () => true, tell: async (t) => said.push(t) });
    console.log([...got, said[0]].join('|'));`;
  const out = execFileSync(process.execPath, ['--input-type=module', '-e', code], { env: { PATH: `${dir}:/bin:/usr/bin`, HOME: dir, LIMITRELAY_HOME: path.join(dir, 'state'), LIMITRELAY_APPS: process.env.LIMITRELAY_APPS }, encoding: 'utf8', timeout: 60000 });
  assert.equal(out.trim(), 'personal|main|main|refused|✓ Signed out of "personal".');
});

test('the widget follows the chosen theme, order and hidden cards', async () => {
  const code = `const l = await import(${JSON.stringify(new URL('../src/look.js', import.meta.url).href)});
    const w = await import(${JSON.stringify(new URL('../src/widget.js', import.meta.url).href)});
    const t = Date.now() / 1000;
    const rows = [['claude', 10], ['copilot', 60]].map(([provider, pct]) => ({ provider, label: '', active: true, t, note: '', windows: { month: { pct, resets: t + 3600 } } }));
    const got = [w.view(rows).look.layout, w.view(rows).items.length];
    const picks = [0, 1, 2, 1, 3, 1, null]; // theme: light · layout: wide · order: least room
    await w.customize(rows, { pick: async () => picks.shift() });
    l.toggleCard('claude|');
    const v = w.view(rows);
    got.push(v.look.theme, v.look.layout, v.look.order, v.items.map((i) => i.provider).join(), v.cards.filter((c) => !c.shown).length);
    try { l.setLook('theme', 'neon'); } catch { got.push('refused'); }
    l.setLook('icon', 'battery'); l.showInBar('claude|');
    got.push(w.view(rows).left, w.view(rows).bar.provider);
    got.push(w.view(rows).bar.limits[0].short);
    const typed = ['blue-ish', '#F80'];
    await w.customColour({ ask: async () => typed.shift() });
    got.push(w.view(rows).look.accent, w.view(rows).look.rgb.join('.'));
    l.reset(); got.push(w.view(rows).items.length);
    console.log(got.join('|'));`;
  const out = execFileSync(process.execPath, ['--input-type=module', '-e', code], { env: { ...process.env, LIMITRELAY_HOME: temp() }, encoding: 'utf8', timeout: 60000 });
  assert.equal(out.trim(), 'tall|2|light|wide|least room|copilot|1|refused|10|claude|M|#ff8800|255.136.0|2');
});

test('an idle chat cannot lower a figure that has already been seen', async () => {
  const code = `const c = await import(${JSON.stringify(new URL('../src/providers/claude.js', import.meta.url).href)});
    const { readFileSync } = await import('node:fs');
    const resets = Math.floor(Date.now() / 1000) + 3600;
    const got = [];
    for (const [pct, at, source] of [[40, resets, 'status line'], [12, resets, 'status line'], [55, resets, 'panel'], [3, resets + 18000, 'status line'], [1, resets + 18000, 'probe']]) {
      c.record({ five_hour: { pct, resets: at } }, source, 'main');
      got.push(JSON.parse(readFileSync(process.env.LIMITRELAY_HOME + '/claude.json', 'utf8')).windows.five_hour.pct);
    }
    console.log(got.join());`;
  const out = execFileSync(process.execPath, ['--input-type=module', '-e', code], { env: { ...process.env, LIMITRELAY_HOME: temp() }, encoding: 'utf8', timeout: 60000 });
  assert.equal(out.trim(), '40,40,55,3,1');
});

test('the menu bar says the same as the terminal: the chat in use, and how much is used', async () => {
  const code = `const w = await import(${JSON.stringify(new URL('../src/widget.js', import.meta.url).href)});
    const l = await import(${JSON.stringify(new URL('../src/look.js', import.meta.url).href)});
    const t = Date.now() / 1000;
    const row = (provider, label, pct, extra) => ({ provider, label, active: true, selected: true, t: t - 30, note: '', windows: { five_hour: { pct, resets: t + 3600 } }, ...extra });
    const rows = [row('antigravity', 'Gemini', 90), row('claude', 'main', 14, { t: t - 3000 }), row('claude', 'work', 54, { active: false, selected: false })];
    const v = w.view(rows);
    const got = [v.bar.name, v.left, v.level, v.items.find((i) => i.name.includes('work')).left];
    l.setLook('figures', 'left');
    got.push(w.view(rows).left, w.view(rows).items.filter((i) => i.live && i.provider === 'claude').map((i) => i.name));
    console.log(got.join('|'));`;
  const out = execFileSync(process.execPath, ['--input-type=module', '-e', code], { env: { ...process.env, LIMITRELAY_HOME: temp() }, encoding: 'utf8', timeout: 60000 });
  assert.match(out.trim(), /^Claude work\|54\|ok\|54\|46\|Claude work$/);
});

test('a desktop app gets a folder of its own for each extra account, and loses it with the account', async () => {
  const code = `const d = await import(${JSON.stringify(new URL('../src/desktop.js', import.meta.url).href)});
    const a = await import(${JSON.stringify(new URL('../src/accounts.js', import.meta.url).href)});
    const fs = await import('node:fs');
    a.create('codex', 'work');
    const main = d.command('codex', 'main', { platform: 'darwin', app: '/A/ChatGPT.app' });
    const work = d.command('codex', 'work', { platform: 'darwin', app: '/A/ChatGPT.app' });
    const win = d.command('antigravity', d.add('antigravity', 'Side'), { platform: 'win32', app: 'ag.exe' });
    const data = d.dataDir('codex', 'work');
    fs.mkdirSync(data, { recursive: true });
    a.rename('codex', 'work', 'job');
    const kept = d.dataDir('codex', 'job') === data;
    a.remove('codex', 'job');
    console.log(JSON.stringify([main.args, work.args.includes('--user-data-dir=' + data), Object.keys(work.env).sort(), win.cmd, win.args.length, d.profiles('antigravity'), kept, fs.existsSync(data)]));`;
  const dir = temp();
  const out = execFileSync(process.execPath, ['--input-type=module', '-e', code], { env: { ...process.env, LIMITRELAY_HOME: dir, HOME: temp(), CODEX_HOME: temp() }, encoding: 'utf8', timeout: 60000 });
  assert.deepEqual(JSON.parse(out.trim()), [['-n', '-a', '/A/ChatGPT.app'], true, ['CODEX_ELECTRON_USER_DATA_PATH', 'CODEX_HOME'], 'ag.exe', 1, ['main', 'side'], true, false]);
});

test('Windows apps are found in their folder or as a package, and a second account starts inside the package', async () => {
  const d = await import('../src/desktop.js');
  const local = temp();
  const was = { local: process.env.LOCALAPPDATA, apps: process.env.LIMITRELAY_APPS };
  process.env.LOCALAPPDATA = local;
  delete process.env.LIMITRELAY_APPS;
  try {
    assert.deepEqual(d.missing('win32').map((a) => a.id), ['claude', 'codex', 'antigravity', 'cursor']);
    mkdirSync(path.join(local, 'Packages', 'OpenAI.Codex_2p2nqsd0c76g0'), { recursive: true });
    mkdirSync(path.join(local, 'Packages', 'Claude_pzs8sxrjxfjjc'));
    assert.equal(d.find('codex', 'win32'), 'package:OpenAI.Codex_2p2nqsd0c76g0');
    assert.equal(d.find('claude', 'win32'), 'package:Claude_pzs8sxrjxfjjc');
    mkdirSync(path.join(local, 'AnthropicClaude'));
    writeFileSync(path.join(local, 'AnthropicClaude', 'claude.exe'), '');
    assert.match(d.find('claude', 'win32'), /claude\.exe$/, 'the plain install is simpler to start');
    assert.deepEqual(d.missing('win32').map((a) => a.id), ['antigravity', 'cursor']);
    assert.deepEqual(d.missing('linux'), []);
  } finally {
    for (const [k, v] of [['LOCALAPPDATA', was.local], ['LIMITRELAY_APPS', was.apps]]) if (v === undefined) delete process.env[k]; else process.env[k] = v;
  }
  const main = d.command('codex', 'main', { platform: 'win32', app: 'package:Fam_x' });
  const script = Buffer.from(main.args.at(-1), 'base64').toString('utf16le');
  assert.match(script, /shell:AppsFolder\\Fam_x!\$\(\$a\.Id\)/);
  const second = d.packaged('Fam_x', ["--user-data-dir=C:\\It's here\\one"], { CODEX_HOME: 'C:\\two' });
  assert.match(second, /Invoke-CommandInDesktopPackage/);
  assert.match(second, /\$env:CODEX_HOME = ''C:\\two''/);
  if (process.platform === 'win32') {
    // PowerShell itself reads both scripts without a mistake
    for (const text of [script, second]) {
      const file = path.join(temp(), 'open.ps1');
      writeFileSync(file, text);
      assert.equal(execFileSync('powershell', ['-NoProfile', '-Command', `$e = $null; [void][Management.Automation.Language.Parser]::ParseFile('${file}', [ref]$null, [ref]$e); @($e).Count`], { encoding: 'utf8', timeout: 60000 }).trim(), '0');
    }
  }
});

test('two names on one ChatGPT login are noticed', async () => {
  const code = `const a = await import(${JSON.stringify(new URL('../src/accounts.js', import.meta.url).href)});
    const fs = await import('node:fs');
    const save = (name, email, workspace) => fs.writeFileSync(a.folder('codex', name) + '/auth.json', JSON.stringify({ tokens: { id_token: 'x.' + Buffer.from(JSON.stringify({ email, 'https://api.openai.com/auth': { chatgpt_account_id: workspace } })).toString('base64url') + '.y' } }));
    a.create('codex', 'work');
    const got = [a.twin('codex', 'work')];
    for (const [mail, ws] of [['a@x.test', '1'], ['a@x.test', '2'], ['b@x.test', '1']]) {
      save('main', 'a@x.test', '1');
      save('work', mail, ws);
      got.push(a.twin('codex', 'work'));
    }
    console.log(JSON.stringify(got));`;
  const out = execFileSync(process.execPath, ['--input-type=module', '-e', code], { env: { ...process.env, LIMITRELAY_HOME: temp(), CODEX_HOME: temp() }, encoding: 'utf8', timeout: 60000 });
  assert.deepEqual(JSON.parse(out.trim()), [null, 'main', null, null]);
});

test('an open desktop window is told apart from the other accounts of the same app', async () => {
  const { running } = await import('../src/desktop.js');
  const app = '/Applications/Claude.app';
  const list = `${app}/Contents/MacOS/Claude --user-data-dir=/d/claude-work\n${app}/Contents/Frameworks/Claude Helper.app/Contents/MacOS/Claude Helper --type=gpu`;
  assert.deepEqual([running(list, app, null), running(list, app, '/d/claude-work'), running(list, app, '/d/claude-wor'), running(`${app}/Contents/MacOS/Claude\n`, app, null)], [false, true, false, true]);
});

test('an extra OpenCode account is pointed at its own folder; the usual one is left alone', async () => {
  const code = `const p = await import(${JSON.stringify(new URL('../src/profiles.js', import.meta.url).href)});
    const fs = await import('node:fs');
    p.add('opencode', 'Work');
    const work = p.command('opencode', 'work', true), main = p.command('opencode', 'main');
    const dir = p.folder('opencode', 'work');
    const got = [work.args, work.env.XDG_DATA_HOME === dir, main.args, Object.keys(main.env)];
    p.remove('opencode', 'work');
    console.log(JSON.stringify([...got, p.names('opencode'), fs.existsSync(dir)]));`;
  const out = execFileSync(process.execPath, ['--input-type=module', '-e', code], { env: { ...process.env, LIMITRELAY_HOME: temp() }, encoding: 'utf8', timeout: 60000 });
  assert.deepEqual(JSON.parse(out.trim()), [['auth', 'login', '--standalone'], true, [], [], ['main'], false]);
});

test('Antigravity is a terminal tool with one login: it opens and signs in, and takes no second account', async () => {
  const p = await import('../src/profiles.js');
  assert.deepEqual(p.command('antigravity', 'main'), { args: [], env: {} });
  assert.deepEqual(p.command('antigravity', 'main', true), { args: ['login'], env: {} });
  assert.throws(() => p.add('antigravity', 'work'), /one login/);
  assert.deepEqual(p.names('antigravity'), ['main']);
  assert.equal(p.whoIn(0, 'Signed in as someone@example.com (Google OAuth).\n'), 'someone@example.com');
  assert.equal(p.whoIn(0, 'Signed in.'), null); // it does not say as whom
  assert.equal(p.whoIn(1, 'Not signed in.'), '');
  assert.equal(p.whoIn(0, 'Not logged in'), ''); // Cursor says so without an error
  assert.equal(p.whoIn(null, ''), null); // no answer is not the same as nobody
});

test('usage is counted per project, cost kept per chat, and a switch is offered only when it helps', async () => {
  const usage = await import('../src/usage.js');
  const { switches, offerMove, moveWork } = await import('../src/widget.js');
  const t = Math.floor(Date.now() / 1000);
  usage.recordCost({ session_id: 'a', cost: { total_cost_usd: 1 }, workspace: { project_dir: '/x/shop' } }, 'main', t);
  usage.recordCost({ session_id: 'a', cost: { total_cost_usd: 3 }, workspace: { project_dir: '/x/shop' } }, 'main', t);
  usage.recordCost({ session_id: 'b', cost: { total_cost_usd: 2 } }, 'work', t);
  assert.deepEqual(usage.costs(t), { total: 5, project: { shop: 3, unknown: 2 }, account: { main: 3, work: 2 } });
  const s = usage.summary({ projects: { shop: { claude: 1500000, codex: 2000 } } }, usage.costs(t));
  assert.equal(s.total, '1.5M');
  assert.match(s.projects[0].sub, /Claude 1\.5M.*ChatGPT 2k.*about \$3\.00/);

  const row = (account, pct, selected) => ({ provider: 'claude', account, selected, windows: { five_hour: { pct, resets: t + 3600 } } });
  // offered only once the one in use reaches the level chosen, and only when the other has more room
  const at = (pct, other, offer = 50) => switches([row('main', pct, true), row('work', other)], { warn: 70, figures: 'left', offer });
  assert.deepEqual(at(40, 10), []);
  assert.deepEqual([at(50, 10)[0].account, at(50, 10)[0].urgent, at(50, 10)[0].sub], ['work', false, '90% left, now 50% left']);
  assert.equal(at(85, 10)[0].urgent, true);
  assert.deepEqual(at(60, 75), []);
  assert.equal(at(5, 75, 'always').length, 1);
  assert.deepEqual(at(99, 10, 'never'), []);
  assert.equal(offerMove([row('main', 40, true)], 50), false);
  assert.equal(offerMove([row('main', 60, true)], 50), true);
  const chosen = [];
  const ui = { pick: async () => 0, folder: async () => '/work/app', terminal: async (_, words) => chosen.push(words[0]), tell: async () => null };
  await moveWork(ui);
  assert.ok(chosen.every((w) => w === 'relay'));
  // a chat that is open goes on where it is: no new window
  const { here } = await import('../src/switch.js'), { readJson } = await import('../src/core.js');
  const asked = path.join(temp(), 'request.json'), before = chosen.length;
  here({ tool: 'opencode', cwd: '/work/app', request: asked, at: 1 });
  try {
    const moved = await moveWork(ui);
    if (moved) { assert.equal(readJson(asked, {}).action, 'relay'); assert.equal(chosen.length, before); }
  } finally { here(null); }
});

test('a new version is asked for again soon after a failure, and every hour otherwise', async () => {
  const { check } = await import('../src/updates.js');
  const { now, readJson, stateDir } = await import('../src/core.js');
  const age = () => now() - readJson(path.join(stateDir(), 'update.json'), {}).t;
  await check(async () => null);
  assert.ok(age() > 3600 - 15 * 60 - 5, 'due again in 15 minutes');
  await check(async () => '0.0.1');
  assert.ok(age() < 5);
});

test('a limit is warned about once, however many windows look at it and however old their figures are', async () => {
  const { track } = await import('../src/insights.js');
  const { now } = await import('../src/core.js');
  const said = [];
  const see = (pct, resets) => track([{ provider: 'claude', label: 'once', account: 'once', t: now(), windows: { five_hour: { pct, resets } } }], (text) => said.push(text));
  const end = now() + 3600;
  for (let i = 0; i < 5; i++) { see(76, end); see(65, end + 1); }
  assert.deepEqual(said, ['claude once 5-hour limit at 76%']);
  for (let i = 0; i < 5; i++) { see(91, end); see(76, end); see(65, end); }
  assert.deepEqual(said.slice(1), ['claude once 5-hour limit at 91%']);
  for (let i = 0; i < 3; i++) see(2, end + 18000);
  assert.deepEqual(said.slice(2), ['claude once 5-hour limit has reset']);
  see(80, end + 18000); see(80, end + 18000);
  assert.deepEqual(said.slice(3), ['claude once 5-hour limit at 80%'], 'the next round is told again');
  for (let i = 0; i < 3; i++) track([{ provider: 'copilot', label: 'once', t: now(), windows: { month: { pct: 75, resets: null } } }], (text) => said.push(text));
  assert.equal(said.length, 5, 'also when the end is not known');
});

test('one chat open in two windows does not make its figure jump', async () => {
  const { record } = await import('../src/providers/claude.js');
  const { now, readJson, stateDir } = await import('../src/core.js');
  const resets = now() + 3600;
  const say = (pct, mark) => record({ five_hour: { pct, resets } }, 'panel', 'twice', { chat: 'both', mark });
  const shown = () => readJson(path.join(stateDir(), 'claude@twice.json'), {}).windows.five_hour.pct;
  say(65, '3.6'); say(78, '2.1');
  for (let i = 0; i < 4; i++) { say(65, '3.6'); assert.equal(shown(), 78); say(78, '2.1'); assert.equal(shown(), 78); }
  say(80, '2.2'); assert.equal(shown(), 80);
  say(5, '2.3'); assert.equal(shown(), 5, 'a reply that tells of an early reset still counts');
});

test('each account shows its own limits, and an AI says when it last worked and when it ran out', async () => {
  const { usageOf } = await import('../src/widget.js');
  const { track } = await import('../src/insights.js');
  const { now } = await import('../src/core.js');
  const { halted, worked } = await import('../src/render.js');
  const t = now();
  const rows = [{ provider: 'claude', account: 'work', label: 'work', used: t - 7200, windows: { five_hour: { pct: 72, resets: t + 9600 }, seven_day: { pct: 31, resets: t + 400000 } } }, { provider: 'claude', account: 'main', label: 'home', windows: {} }];
  const u = usageOf(rows, 'claude', 'work');
  assert.deepEqual([u.chip, u.said, u.limits[0].resets], ['72%', '5-hour 72%  ·  weekly 31%', 'in 2h 40m']);
  assert.match(u.note, /^Last worked /);
  assert.equal(usageOf(rows, 'claude', 'work', 'left').limits[0].left, 28);
  assert.match(usageOf(rows, 'claude', 'main').note, /No limits read/);
  assert.match(usageOf(rows, 'opencode', 'main').note, /cannot be read/);
  const see = (pct, at = now()) => track([{ provider: 'claude', account: 'full', label: 'full', t: at, windows: { five_hour: { pct, resets: t + 3600 } } }], () => {})[0];
  see(98, t - 200);
  const full = see(100);
  assert.equal(full.stopped.k, 'five_hour');
  assert.match(halted(full), /^5-hour limit reached .*, back .*\(in 1h 0m\)$/);
  assert.equal(worked(full), 'working now', 'the figure has just gone up');
  assert.equal(see(100).stopped.at, full.stopped.at, 'since the first time it was full');
  assert.equal(see(3).stopped, null);
});

test('checking by hand brings back a card that was missed, and says when GitHub could not be asked', async () => {
  const u = await import('../src/updates.js');
  const { setConfig, stateDir } = await import('../src/core.js');
  await u.askNow(async () => u.VERSION);
  assert.match(u.standing().sub, /the newest .* checked/);
  assert.equal(u.standing().ready, false);
  await u.askNow(async () => null);
  assert.match(u.standing().sub, /Could not reach GitHub/);
  await u.check(async () => '99.0.0');
  u.later();
  assert.equal(u.nudge(), false, 'put off');
  await u.askNow(async () => '99.0.0');
  assert.equal(u.nudge(), true, 'asked for, so it shows again');
  assert.deepEqual([u.standing().title, u.standing().ready], ['Update to 99.0.0', true]);
  setConfig({ updates: 'off' });
  assert.equal(u.available(), '99.0.0', 'asked just now');
  rmSync(path.join(stateDir(), 'update.json'));
  setConfig({ updates: 'notify' });
});

test('a widget started before an update is replaced, once', async () => {
  const { renew } = await import('../src/widget.js');
  const { readJson, stateDir, writeJson } = await import('../src/core.js');
  const file = path.join(stateDir(), 'widget.json');
  let started = 0;
  const again = () => { started += 1; };
  assert.equal(renew(again), false, 'no widget, nothing to replace');
  writeJson(file, { pid: process.pid, version: '0.0.1' });
  assert.equal(renew(again), true);
  assert.equal(renew(again), false);
  assert.equal(started, 1);
  assert.notEqual(readJson(file, {}).version, '0.0.1');
  writeJson(file, {});
});

test('the Windows taskbar widget draws its panel and its strip', { skip: process.platform !== 'win32' }, () => {
  const script = fileURLToPath(new URL('../src/taskbar.ps1', import.meta.url));
  const view = fileURLToPath(new URL('./fixtures/view.json', import.meta.url));
  // LIMITRELAY_DRAWINGS keeps the pictures, so that the design can be looked at
  const png = path.join(process.env.LIMITRELAY_DRAWINGS || temp(), 'panel.png');
  mkdirSync(path.dirname(png), { recursive: true });
  const out = execFileSync('powershell', ['-NoProfile', '-STA', '-ExecutionPolicy', 'Bypass', '-File', script, '-Node', process.execPath, '-Cli', bin, '-Once', '-View', view, '-Png', png], { encoding: 'utf8', timeout: 90000 });
  const history = png.replace(/\.png$/, '-history.png');
  execFileSync('powershell', ['-NoProfile', '-STA', '-ExecutionPolicy', 'Bypass', '-File', script, '-Node', process.execPath, '-Cli', bin, '-Once', '-View', view, '-Show', 'history', '-Png', history], { encoding: 'utf8', timeout: 90000 });
  assert.ok(readFileSync(history).length > 5000);
  const calendar = png.replace(/\.png$/, '-calendar.png');
  execFileSync('powershell', ['-NoProfile', '-STA', '-ExecutionPolicy', 'Bypass', '-File', script, '-Node', process.execPath, '-Cli', bin, '-Once', '-View', view, '-Show', 'calendar', '-Png', calendar], { encoding: 'utf8', timeout: 90000 });
  assert.ok(readFileSync(calendar).length > 5000);
  assert.match(out, /cards=2/); // Copilot has no desktop app, so the first side shows the other two
  assert.ok(readFileSync(png).length > 10000);
  // a page inside the panel: Back and each line can be chosen
  const page = execFileSync('powershell', ['-NoProfile', '-STA', '-ExecutionPolicy', 'Bypass', '-File', script, '-Node', process.execPath, '-Cli', bin, '-Once', '-View', view, '-Show', 'customize'], { encoding: 'utf8', timeout: 90000 });
  assert.match(page, /choices=14/);
  const accounts = png.replace(/\.png$/, '-switch.png');
  const said = execFileSync('powershell', ['-NoProfile', '-STA', '-ExecutionPolicy', 'Bypass', '-File', script, '-Node', process.execPath, '-Cli', bin, '-Once', '-View', view, '-Show', 'switch', '-Png', accounts], { encoding: 'utf8', timeout: 90000 });
  assert.match(said, /choices=5/); // Back, two accounts, a way to add one, and Antigravity signing in again
  const settings = png.replace(/\.png$/, '-settings.png');
  const set = execFileSync('powershell', ['-NoProfile', '-STA', '-ExecutionPolicy', 'Bypass', '-File', script, '-Node', process.execPath, '-Cli', bin, '-Once', '-View', view, '-Show', 'settings', '-Png', settings], { encoding: 'utf8', timeout: 90000 });
  assert.match(set, /choices=10/); // Back, and nine settings with "Check for updates", the phone, other PCs and "Restart" among them
  // other computers, for supporters: Back, each of them, a way to add one, and a way to share this one
  for (const [pcs, choices] of [[[{ id: 'a1', name: 'Office PC' }, { id: 'b2', name: 'Studio Mac' }], 5], [[], 3]]) {
    const file = path.join(temp(), 'pcs.json');
    writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(view, 'utf8')), pcs }));
    const drawn = execFileSync('powershell', ['-NoProfile', '-STA', '-ExecutionPolicy', 'Bypass', '-File', script, '-Node', process.execPath, '-Cli', bin, '-Once', '-View', file, '-Show', 'pcs', '-Png', png.replace(/\.png$/, `-pcs${pcs.length}.png`)], { encoding: 'utf8', timeout: 90000 });
    assert.match(drawn, new RegExp(`choices=${choices}\\b`));
    if (pcs.length) execFileSync('powershell', ['-NoProfile', '-STA', '-ExecutionPolicy', 'Bypass', '-File', script, '-Node', process.execPath, '-Cli', bin, '-Once', '-View', file, '-Png', png.replace(/\.png$/, '-supporter.png')], { encoding: 'utf8', timeout: 90000 });
  }
  // what supporters get, locked: Back, five features, a key, and how to support
  const shopFile = path.join(temp(), 'shop.json');
  writeFileSync(shopFile, JSON.stringify({ ...JSON.parse(readFileSync(view, 'utf8')), supporters: { on: false, sub: 'Phone app, other PCs, notifications', items: ['The full phone app', 'Your other PCs from this one', 'Your whole PC on your phone', 'All your computers in one app', 'Notifications on your phone'].map((title, i) => ({ id: `f${i}`, title, does: 'What it does', locked: true })) } }));
  const shop = (...more) => execFileSync('powershell', ['-NoProfile', '-STA', '-ExecutionPolicy', 'Bypass', '-File', script, '-Node', process.execPath, '-Cli', bin, '-Once', '-View', shopFile, ...more], { encoding: 'utf8', timeout: 90000 });
  assert.match(shop('-Show', 'supporters', '-Png', png.replace(/\.png$/, '-shop.png')), /choices=8\b/);
  shop('-Png', png.replace(/\.png$/, '-locked.png'));
  const apps = execFileSync('powershell', ['-NoProfile', '-STA', '-ExecutionPolicy', 'Bypass', '-File', script, '-Node', process.execPath, '-Cli', bin, '-Once', '-View', view, '-Show', 'desktop', '-Png', png.replace(/\.png$/, '-desktop.png')], { encoding: 'utf8', timeout: 90000 });
  assert.match(apps, /choices=8/); // Back, three accounts, one more for each app, and two apps to get
  const own = png.replace(/\.png$/, '-account.png');
  const its = execFileSync('powershell', ['-NoProfile', '-STA', '-ExecutionPolicy', 'Bypass', '-File', script, '-Node', process.execPath, '-Cli', bin, '-Once', '-View', view, '-Show', 'account:claude:work', '-Png', own], { encoding: 'utf8', timeout: 90000 });
  assert.match(its, /choices=7/); // its limits are read, not pressed
  // with a newer version out: the line under the name, and the card in the corner
  const told = path.join(temp(), 'update.json');
  writeFileSync(told, JSON.stringify({ ...JSON.parse(readFileSync(view, 'utf8')), update: '9.9.9', current: '9.9.8', nudge: true }));
  const out2 = png.replace(/\.png$/, '-new.png');
  execFileSync('powershell', ['-NoProfile', '-STA', '-ExecutionPolicy', 'Bypass', '-File', script, '-Node', process.execPath, '-Cli', bin, '-Once', '-View', told, '-Png', out2], { encoding: 'utf8', timeout: 60000 });
  assert.ok(readFileSync(out2.replace(/\.png$/, '-update.png')).length > 5000);
});

test('a chosen action is done at once, without a second list, and any login can be given a name', async () => {
  const w = await import('../src/widget.js');
  const p = await import('../src/profiles.js');
  const a = await import('../src/accounts.js');
  const d = await import('../src/desktop.js');
  const asked = [];
  const ui = { pick: async () => assert.fail('a second list'), ask: async (t) => { asked.push(t); return 'My Google'; }, confirm: async () => false, tell: async (t) => assert.fail(t) };
  await w.changeAccount({ tool: 'claude', name: 'main' }, ui, undefined, false, 'rename');
  assert.equal(asked.length, 1);
  assert.notEqual(a.label('claude', 'main'), 'main');
  assert.equal(await w.profile('antigravity', 'main', 'rename', ui), true);
  assert.equal(p.label('antigravity', 'main'), 'My Google');
  assert.equal(await w.profile('antigravity', 'main', 'logout', ui), false, 'answered no: still signed in');
  assert.equal(await w.desktopAccount('antigravity', 'main', 'rename', ui), true);
  assert.equal(d.label('antigravity', 'main'), 'My Google');
  assert.deepEqual(d.profiles('antigravity')[0], 'main');
  assert.equal(await w.desktopAccount('antigravity', 'main', 'remove', ui), false);
});

test('an extra account of a desktop app can be renamed and removed, and its folder goes with it', async () => {
  const d = await import('../src/desktop.js');
  const { existsSync } = await import('node:fs');
  const w = await import('../src/widget.js');
  d.add('antigravity', 'tmpone');
  const data = d.dataDir('antigravity', 'tmpone');
  mkdirSync(data, { recursive: true });
  const ui = { ask: async () => 'Tmp Two', confirm: async () => true, tell: async (t) => assert.fail(t) };
  assert.equal(await w.desktopAccount('antigravity', 'tmpone', 'rename', ui), true);
  assert.deepEqual([d.profiles('antigravity').includes('tmptwo'), existsSync(data), existsSync(d.dataDir('antigravity', 'tmptwo'))], [true, false, true]);
  assert.throws(() => d.rename('antigravity', 'tmptwo', 'main'), /not taken/);
  assert.equal(await w.desktopAccount('antigravity', 'tmptwo', 'remove', { ...ui, confirm: async () => false }), false);
  assert.ok(d.profiles('antigravity').includes('tmptwo'), 'kept when the question is answered no');
  assert.equal(await w.desktopAccount('antigravity', 'tmptwo', 'remove', ui), true);
  assert.deepEqual([d.profiles('antigravity').includes('tmptwo'), existsSync(d.dataDir('antigravity', 'tmptwo'))], [false, false]);
  assert.throws(() => d.remove('antigravity', 'main'), /no extra/);
  assert.throws(() => d.remove('claude', 'main'), /no extra/);
});

test('the Windows panel keeps the chosen layout on a small screen, and stays on it', { skip: process.platform !== 'win32' }, () => {
  const quote = (t) => `'${t.replace(/'/g, "''")}'`;
  const script = fileURLToPath(new URL('../src/taskbar.ps1', import.meta.url));
  const view = fileURLToPath(new URL('./fixtures/view.json', import.meta.url));
  const layouts = ['tall', 'wide', 'compact', 'tiles', 'rings'];
  const ask = layouts.map((l) => `& ${quote(script)} -Node n -Cli c -Once -View ${quote(view)} -Half terminal -Tall 520 -Layout ${l}`).join('; ');
  const out = execFileSync('powershell', ['-NoProfile', '-STA', '-ExecutionPolicy', 'Bypass', '-Command', ask], { encoding: 'utf8', timeout: 90000 }).trim().split(/\r?\n/);
  assert.equal(out.length, layouts.length);
  for (const line of out) assert.ok(Number(/size=\d+x(\d+)/.exec(line)[1]) <= 520, line);
  assert.equal(new Set(out.map((line) => /drawn=.*/.exec(line)[0])).size, layouts.length, out.join('\n')); // each its own
});

test('a page of the Windows widget stays where it was scrolled when new figures are drawn', { skip: process.platform !== 'win32' }, () => {
  const script = fileURLToPath(new URL('../src/taskbar.ps1', import.meta.url));
  const out = execFileSync('powershell', ['-NoProfile', '-STA', '-ExecutionPolicy', 'Bypass', '-File', script, '-Node', process.execPath, '-Cli', bin, '-Once', '-Roll', '-Show', 'settings', '-Tall', '260'], { encoding: 'utf8', timeout: 90000 });
  assert.match(out, /rolled=60/);
});

test('the Windows taskbar widget keeps its side and never covers an icon', { skip: process.platform !== 'win32' }, () => {
  const script = fileURLToPath(new URL('../src/taskbar.ps1', import.meta.url));
  const cases = [
    ['16,82,498,1422,1460,207,53,left', 'x=88 small=False above=False'], // 150%: room for all of it
    ['18,95,207,1287,1390,242,61,left', 'x=101 small=True above=False'], // 175%: the same side, the icon alone
    ['18,95,207,1287,1390,242,61,right', 'x=1323 small=True above=False'],
    ['20,110,120,1310,1315,276,70,left', 'x=6 small=True above=True'], // full: above the taskbar
    ['1200,1300,0,600,1390,242,61,left', 'x=952 small=False above=False'], // icons start at the left, weather by the clock
  ];
  const ask = cases.map(([fit]) => `& '${script.replace(/'/g, "''")}' -Node n -Cli c -Fit '${fit}'`).join('; ');
  const out = execFileSync('powershell', ['-NoProfile', '-STA', '-ExecutionPolicy', 'Bypass', '-Command', ask], { encoding: 'utf8', timeout: 90000 });
  assert.deepEqual(out.trim().split(/\r?\n/), cases.map(([, said]) => said));
});

test('updating a checkout left on a merged branch goes back to main, and leaves other work alone', async () => {
  const { toMain } = await import('../src/manage.js');
  const from = temp();
  const dir = path.join(temp(), 'copy');
  const git = (at, ...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-C', at, ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  const commit = (at, name) => { writeFileSync(path.join(at, name), name); git(at, 'add', name); git(at, 'commit', '-qm', name); };
  git(from, 'init', '-q');
  git(from, 'checkout', '-q', '-b', 'main');
  commit(from, 'a');
  git(from, 'branch', 'done');
  execFileSync('git', ['clone', '-q', from, dir], { stdio: 'ignore' });
  git(dir, 'switch', '-q', 'done');
  git(from, 'branch', '-D', 'done');
  commit(from, 'b');
  assert.equal(toMain(dir), null);
  assert.equal(git(dir, 'branch', '--show-current'), 'main');

  git(dir, 'switch', '-q', '-c', 'mine');
  commit(dir, 'c');
  assert.match(toMain(dir), /commits that are not in main/);
  assert.equal(git(dir, 'branch', '--show-current'), 'mine');
});

test('the widget does not take the account of the window that started it, and a rename keeps the figures', async () => {
  const accounts = await import('../src/accounts.js');
  const { stateDir, writeJson, readJson } = await import('../src/core.js');
  accounts.create('claude', 'work');
  accounts.use('claude', 'work');
  const before = process.cwd();
  process.env.CLAUDECODE = '1';
  assert.equal(accounts.current('claude'), 'main');
  accounts.outside();
  process.chdir(before);
  assert.equal(accounts.current('claude'), 'work');

  writeJson(path.join(stateDir(), 'claude@work.json'), { windows: {}, t: 5 });
  accounts.rename('claude', 'work', 'job');
  assert.equal(readJson(path.join(stateDir(), 'claude@job.json'), {}).t, 5);
  accounts.remove('claude', 'job');
});

test('a full account is offered to be continued, and the first run does only what was agreed to', async () => {
  const { paused, continueWhenFree } = await import('../src/widget.js');
  const { firstSteps } = await import('../src/manage.js');
  const t = 1_800_000_000;
  const full = [{ provider: 'claude', windows: { five_hour: { pct: 100, resets: t + 3600 } } }];
  assert.equal(paused(full, t).tool, 'claude');
  assert.match(paused(full, t).sub, /then reopens your chat/);
  assert.equal(paused([{ provider: 'claude', windows: { five_hour: { pct: 10, resets: t + 3600 } } }], t), null);
  const opened = [];
  const ui = { folder: async () => '/work/app', terminal: async (_, words, dir) => opened.push([words, dir]) };
  assert.equal(await continueWhenFree('claude', ui), true);
  assert.deepEqual(opened, [[['wait', 'claude'], '/work/app']]);
  assert.equal(await continueWhenFree('claude', { ...ui, folder: async () => null }), false);

  const done = [];
  const replies = ['', 'n', ''];
  const steps = Object.fromEntries(['setup', 'widget', 'accounts'].map((k) => [k, () => (done.push(k), k)]));
  await firstSteps(async () => replies.shift(), steps, () => {});
  assert.deepEqual(done, ['setup']);
});

test('Windows scripts keep to plain characters: PowerShell 5 reads a file without a mark as ANSI', () => {
  for (const file of ['taskbar.ps1', 'tray.ps1', 'window.ps1']) {
    const bad = readFileSync(new URL(`../src/${file}`, import.meta.url), 'utf8').split('\n')
      .filter((line) => !line.trim().startsWith('#') && /[^\x00-\x7f]/.test(line.replace(/\s#.*$/, '')));
    assert.deepEqual(bad, [], file);
  }
});

test('the focus timer goes on to a break, tasks are kept, and a reminder is sent once', () => {
  const at = (file) => JSON.stringify(new URL(`../src/${file}`, import.meta.url).href);
  const code = `const f = await import(${at('focus.js')});
    const k = await import(${at('tasks.js')});
    const r = await import(${at('remind.js')});
    const t = Math.floor(Date.now() / 1000), got = [], waits = [], wait = (...a) => waits.push(a);
    f.start('focus', 25, { wait });
    got.push(f.status().mode, f.finish(1, { say: (s) => got.push(s), wait }));
    f.finish(waits[0][0], { say: (s) => got.push(s), wait });
    got.push(f.status().mode, f.stop(), f.status());
    k.add(['write', 'the note']); k.add('ship it'); k.toggle(1);
    got.push(k.load().map((x) => x.id + ':' + Boolean(x.done)).join()); k.clear(); got.push(k.load().length);
    const rows = [{ provider: 'claude', label: 'work', account: 'work', windows: { five_hour: { pct: 90, resets: t + 3600 } } }, { provider: 'copilot', label: '', windows: { month: { pct: 10, resets: t + 3600 } } }];
    got.push(r.choices(rows, { offer: 50 }).length);
    r.toggle(rows, 'claude|work', { wait, offer: 50 });
    got.push(r.choices(rows, { offer: 50 })[0].on, r.due({ say: (s) => got.push(s) }), r.due({ say: (s) => got.push(s), t: t + 3601 }), r.due({ t: t + 3601 }));
    console.log(got.join('|'));`;
  const out = execFileSync(process.execPath, ['--input-type=module', '-e', code], { env: { ...process.env, LIMITRELAY_HOME: temp() }, encoding: 'utf8', timeout: 60000 });
  assert.equal(out.trim(), 'focus|false|Focus done. Take 5 minutes.|break|Timer stopped.||2:false,1:true|1|1|Claude work is back: its limit has started again.|true|0|1|0');
});

test('a week used faster than it can last says when it runs out', async () => {
  const { pace, through } = await import('../src/insights.js');
  const t = 2e9, day = 86400;
  assert.equal(through('seven_day', t + 3.5 * day, t), 50);
  assert.equal(pace('seven_day', 80, t + 3.5 * day, t), Math.round(t + 0.875 * day)); // 80% in half a week
  assert.equal(pace('seven_day', 40, t + 3.5 * day, t), null); // lasts
  assert.equal(pace('seven_day', 30, t + 6.5 * day, t), null); // too early to say
  assert.equal(through('five_hour', t + 3600, t), null);
  assert.ok(pace('month', 90, t + 15 * day, t) > t);
});

test('a focus timer can be paused, given more time and taken up again', () => {
  const code = `const f = await import(${JSON.stringify(new URL('../src/focus.js', import.meta.url).href)});
    const t = 2e9, waits = [], wait = (u) => waits.push(u - t), got = [];
    f.start('focus', 25, { wait, t });
    f.pause(t + 600); got.push(f.status(t + 9000).left, f.finish(t + 1500, { say: () => got.push('rang'), t: t + 1500 }));
    f.more(5, { wait, t: t + 9000 }); got.push(f.status(t + 9000).left);
    f.resume({ wait, t: t + 9000 }); f.more(5, { wait, t: t + 9000 });
    got.push(f.status(t + 9000).left, waits.join());
    console.log(got.join('|'));`;
  const out = execFileSync(process.execPath, ['--input-type=module', '-e', code], { env: { ...process.env, LIMITRELAY_HOME: temp() }, encoding: 'utf8', timeout: 60000 });
  assert.equal(out.trim(), '900|false|1200|1500|1500,10200,10500');
});

test('the newest copy takes the widget; an older one does not take it back', async () => {
  const { renew } = await import('../src/widget.js');
  const { stateDir, writeJson } = await import('../src/core.js');
  const file = path.join(stateDir(), 'widget.json');
  let started = 0;
  writeJson(file, { pid: process.pid, version: '999.0.0', cli: '/another/copy' });
  assert.equal(renew(() => { started += 1; }), false);
  writeJson(file, { pid: process.pid, version: '0.0.1', cli: '/another/copy' });
  assert.equal(renew(() => { started += 1; }), true);
  assert.equal(started, 1);
  writeJson(file, {});
});

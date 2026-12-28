import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { forecast } from '../src/insights.js';
import { redact, slug } from '../src/handoff.js';
import { stable } from '../src/setup.js';

const bin = fileURLToPath(new URL('../bin/limitrelay.js', import.meta.url));
const drive = fileURLToPath(new URL('./drive.py', import.meta.url));
const python = spawnSync('python3', ['-c', 'import sys; print(sys.executable)'], { encoding: 'utf8' }).stdout?.trim();
const skip = process.platform === 'win32' || !python;

// a fake CLI: says which it is, how tall its terminal is and what it was given, then waits for "q"
const fake = (name) => `#!${process.execPath}
if (process.argv[2] === 'app-server') process.exit(0);
console.log('I-AM ${name} rows=' + process.stdout.rows + ' home=' + (process.env.CODEX_HOME || 'main') + ' args=' + JSON.stringify(process.argv.slice(2)));
process.stdout.write('\\x1b[r');
console.log('READY-${name}');
process.stdin.setRawMode(true);
process.stdin.on('data', (d) => { if (String(d) === 'q') process.exit(3); });
`;

function sandbox(tools) {
  const dir = realpathSync(mkdtempSync(path.join(tmpdir(), 'lr-')));
  const env = { PATH: path.join(dir, 'bin'), HOME: dir, USERPROFILE: dir, NO_COLOR: '1', LIMITRELAY_NO_NOTIFY: '1', LIMITRELAY_NO_UPDATE_CHECK: '1', TERM: 'xterm' };
  mkdirSync(env.PATH);
  if (!skip) symlinkSync(python, path.join(env.PATH, 'python3'));
  for (const t of tools) {
    writeFileSync(path.join(env.PATH, t), fake(t));
    chmodSync(path.join(env.PATH, t), 0o755);
  }
  const cli = (args) => execFileSync(process.execPath, [bin, ...args], { env, cwd: dir, encoding: 'utf8' });
  const run = (steps, args) => spawnSync(python, [drive, JSON.stringify(steps), process.execPath, bin, ...args], { env, cwd: dir, encoding: 'utf8', timeout: 60000 });
  return { dir, env, cli, run };
}

test('a CLI gets a shorter terminal, the panel below it, and its exit code back', { skip }, () => {
  const { run } = sandbox(['opencode']);
  const r = run([['LimitRelay', ''], ['READY-opencode', 'q']], ['opencode']);
  assert.match(r.stdout, /I-AM opencode rows=38/);
  assert.match(r.stdout, /\x1b\[1;38r/); // its "reset the scroll region" was kept above the panel
  assert.equal(r.status, 3);
});

test('Ctrl+] then a number moves the work to another AI with a handoff file', { skip }, () => {
  const { dir, run } = sandbox(['opencode', 'qwen']);
  const r = run([['READY-opencode', ''], ['Ctrl+]', '\x1d'], ['1 Qwen Code', '1'], ['READY-qwen', 'q']], ['opencode']);
  assert.equal(r.status, 3, r.stdout.slice(-2000));
  assert.match(r.stdout, /I-AM qwen rows=\d+ .*args=\["-i","I switched to you from OpenCode\. Read /);
  const files = readdirSync(path.join(dir, '.limitrelay', 'handoffs'));
  assert.match(readFileSync(path.join(dir, '.limitrelay', 'handoffs', files[0]), 'utf8'), /# Handoff: opencode → qwen/);
});

test('switching account reopens the same conversation with only the login separate', { skip }, () => {
  const { dir, cli, run } = sandbox(['codex']);
  const session = path.join(dir, '.codex', 'sessions');
  mkdirSync(session, { recursive: true });
  writeFileSync(path.join(dir, '.codex', 'auth.json'), '{}');
  writeFileSync(path.join(dir, '.codex', 'config.toml'), '');
  // a conversation "said" while the run is going on
  writeFileSync(path.join(session, 'a.jsonl'), [{ type: 'session_meta', payload: { id: 'abc', cwd: dir } },
    { type: 'response_item', payload: { type: 'message', role: 'user', content: [{ type: 'input_text', text: 'hi' }] } }].map((e) => JSON.stringify(e)).join('\n'));
  const later = new Date(Date.now() + 60000);
  execFileSync(process.execPath, ['-e', `require('fs').utimesSync(${JSON.stringify(path.join(session, 'a.jsonl'))}, new Date(${+later}), new Date(${+later}))`]);
  mkdirSync(path.join(dir, '.limitrelay'));
  writeFileSync(path.join(dir, '.limitrelay', 'accounts.json'), JSON.stringify({ codex: { list: ['work'] } }));
  const r = run([['READY-codex', ''], ['Ctrl+]', '\x1d'], ['a account work', 'a'], ['codex-main-work-done', ''], ['READY-codex', 'q']].filter(([w]) => w !== 'codex-main-work-done'), ['codex']);
  assert.match(r.stdout, /home=.*codex-work args=\["resume","abc","We are now on the/, r.stdout.slice(-2000));
  const work = path.join(dir, '.limitrelay', 'accounts', 'codex-work');
  assert.ok(lstatSync(path.join(work, 'config.toml')).isSymbolicLink());
  assert.throws(() => lstatSync(path.join(work, 'auth.json')));
  assert.match(cli(['use', 'codex', 'main']), /codex → main/);
});

test('/lmr switch codex work, typed in OpenCode, moves that chat to that account in the same window', { skip }, () => {
  const { dir, env, run } = sandbox(['opencode', 'codex']);
  env.PATH += ':/usr/bin:/bin';
  mkdirSync(path.join(dir, '.codex')); writeFileSync(path.join(dir, '.codex', 'auth.json'), '{}');
  mkdirSync(path.join(dir, '.limitrelay'));
  writeFileSync(path.join(dir, '.limitrelay', 'accounts.json'), JSON.stringify({ codex: { list: ['work'] } }));
  const r = run([['READY-opencode', '/lmr switch codex work\r'], ['READY-codex', 'q']], ['opencode']);
  assert.match(r.stdout, /in this same window/, r.stdout.slice(-2000));
  assert.match(r.stdout, /I-AM codex .*home=.*codex-work args=\["I switched to you from OpenCode\. Read /);
  assert.equal(r.status, 3);
});

test('an AI whose commands run outside its window still moves the chat that is open here', { skip }, async () => {
  const { dir, cli } = sandbox(['opencode', 'qwen']);
  const request = path.join(dir, 'request.json');
  mkdirSync(path.join(dir, '.limitrelay', 'windows'), { recursive: true });
  writeFileSync(path.join(dir, '.limitrelay', 'windows', `${process.pid}.json`), JSON.stringify({ tool: 'opencode', cwd: dir, request, pid: process.pid }));
  assert.match(cli(['relay', 'qwen']), /Moving to Qwen Code, in the same window/);
  assert.equal(JSON.parse(readFileSync(request, 'utf8')).target, 'qwen');
});

test('every AI can hand over to every other, one after another in the same window', { skip, timeout: 150000 }, () => {
  const all = ['claude', 'codex', 'agy', 'opencode', 'copilot', 'cursor-agent', 'qwen', 'pi', 'deepseek'];
  const { env, dir, run } = sandbox(all);
  env.PATH += ':/usr/bin:/bin';
  const steps = all.map((t, i) => [`READY-${t}`, i < all.length - 1 ? `/lmr relay ${all[i + 1]}\r` : 'q']);
  const r = run(steps, ['claude']);
  assert.equal(r.status, 3, r.stdout.slice(-2000));
  for (const t of all.slice(1)) assert.match(r.stdout, new RegExp(`I-AM ${t} .*I switched to you from .*Read .*first`), t);
  assert.equal(readdirSync(path.join(dir, '.limitrelay', 'handoffs')).filter((f) => f.endsWith('.md')).length, all.length - 1);
});

test('the whole conversation goes along through several AIs', async () => {
  const { dir, env } = sandbox([]);
  const cwd = path.join(dir, 'shop');
  mkdirSync(cwd);
  const script = `
    import { writeHandoff, prompt } from ${JSON.stringify(new URL('../src/handoff.js', import.meta.url).href)};
    import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'; import path from 'node:path';
    import { slug } from ${JSON.stringify(new URL('../src/handoff.js', import.meta.url).href)};
    const cwd = ${JSON.stringify(cwd)}, home = ${JSON.stringify(dir)};
    const put = (f, l) => { mkdirSync(path.dirname(f), { recursive: true }); writeFileSync(f, l.map((x) => JSON.stringify(x)).join('\\n')); };
    put(path.join(home, '.claude', 'projects', slug(cwd), 'one.jsonl'), [{ type: 'user', message: { content: 'build the blue checkout, token=abcdefgh12345' } }, { type: 'assistant', message: { content: [{ type: 'text', text: 'The cart is done.' }] } }]);
    const a = await writeHandoff('claude', 'qwen', cwd);
    const at = process.platform === 'win32' ? cwd.toLowerCase() : cwd;
    put(path.join(home, '.qwen', 'projects', slug(at), 'chats', 'two.jsonl'), [{ type: 'user', message: { parts: [{ text: prompt(a, 'Claude') }] } }, { type: 'assistant', message: { parts: [{ text: 'The payment page is done.' }] } }]);
    const b = await writeHandoff('qwen', 'deepseek', cwd, { carried: a });
    // DeepSeek's chat cannot be read, and Pi is left before a word is said
    const c = await writeHandoff('deepseek', 'pi', cwd, { carried: b });
    const d = await writeHandoff('pi', 'codex', cwd, { carried: c, since: Date.now() / 1000 });
    console.log(readFileSync(d, 'utf8'));`;
  const file = path.join(dir, 'chain.mjs');
  writeFileSync(file, script);
  const out = execFileSync(process.execPath, ['--no-warnings', file], { env: { ...process.env, ...env, PATH: process.env.PATH, LIMITRELAY_HOME: path.join(dir, 'state'), CLAUDE_CONFIG_DIR: '', CODEX_HOME: '', QWEN_HOME: '' }, encoding: 'utf8' });
  for (const words of [/build the blue checkout/, /The cart is done/, /it was claude; from here on it is qwen/, /The payment page is done/, /After the last reply above/]) assert.match(out, words);
  assert.doesNotMatch(out, /abcdefgh12345|I switched to you/);
});

test('at the cap the work moves by itself', { skip }, () => {
  const { dir, env, cli, run } = sandbox(['codex', 'qwen']);
  // a codex whose limit is nearly used up
  writeFileSync(path.join(env.PATH, 'codex'), fake('codex').replace("if (process.argv[2] === 'app-server') process.exit(0);", `if (process.argv[2] === 'app-server') {
  require('readline').createInterface({ input: process.stdin }).on('line', (l) => {
    const m = JSON.parse(l);
    if (m.id === 1) console.log(JSON.stringify({ id: 1, result: {} }));
    if (m.id === 2) { console.log(JSON.stringify({ id: 2, result: { rateLimits: { primary: { usedPercent: 99 } } } })); process.exit(0); }
  });
  return;
}`));
  env.LIMITRELAY_CHECK_MS = '1500';
  assert.match(cli(['auto', 'on']), /Auto switch on/);
  const r = run([['READY-qwen', 'q']], ['codex']);
  assert.match(r.stdout, /I-AM qwen .*switched to you from Codex/, r.stdout.slice(-2000));
});

test('shell setup adds its block once and uninstall takes only that away', { skip }, () => {
  const { dir, env, cli } = sandbox(['codex']);
  env.SHELL = '/bin/zsh';
  const rc = path.join(dir, '.zshrc');
  writeFileSync(rc, 'export A=1\n');
  cli(['setup', 'shell']);
  cli(['setup', 'shell']);
  const text = readFileSync(rc, 'utf8');
  assert.equal(text.split('# >>> limitrelay >>>').length, 2);
  assert.match(text, /function codex \{/);
  cli(['uninstall']);
  assert.equal(readFileSync(rc, 'utf8').trim(), 'export A=1');
});

test('setup writes paths that survive a Homebrew upgrade', () => {
  assert.equal(stable('/opt/homebrew/Cellar/node/22.1.0/bin/node'), '/opt/homebrew/opt/node/bin/node');
  assert.equal(stable('/usr/local/bin/node'), '/usr/local/bin/node');
  assert.equal(stable('C:\\Users\\a\\scoop\\apps\\limitrelay\\0.1.1\\bin\\x.js'), 'C:\\Users\\a\\scoop\\apps\\limitrelay\\current\\bin\\x.js');
});

test('settings can be listed, changed, undone and reset', () => {
  const { cli } = sandbox([]);
  assert.match(cli(['config', 'set', 'cap5h', '80']), /cap5h: 80/);
  assert.equal(cli(['config', 'get', 'cap5h']).trim(), '80');
  assert.match(cli(['config']), /cap5h\s+80\s+changed/);
  cli(['config', 'unset', 'cap5h']);
  assert.equal(cli(['config', 'get', 'cap5h']).trim(), '97');
  assert.equal(cli(['config', 'get', 'capweek']).trim(), '98');
  cli(['cap', '90']);
  cli(['cap', 'week', '99']);
  assert.equal(cli(['config', 'get', 'cap5h']).trim(), '90');
  assert.equal(cli(['config', 'get', 'capweek']).trim(), '99');
  assert.throws(() => cli(['config', 'set', 'theme', 'nope']));
  assert.throws(() => cli(['config', 'set', 'nothing', '1']));
  assert.match(cli(['handoffs']), /No handoffs yet/);
  assert.match(cli(['version']), /^\d+\.\d+\.\d+/);
  assert.match(cli(['about']), /WasiAxis/);
  assert.match(cli(['doctor']), /Node /);
  assert.match(cli(['setup']), /Welcome to LimitRelay/);
  assert.match(cli(['uninstall']), /switched off/);
});

test('forecast, redaction and folder names', () => {
  assert.equal(forecast([[0, 50], [600, 60]], 99999, 600), 3000);
  assert.equal(forecast([[0, 50], [600, 60]], 2000, 600), null); // resets first
  assert.equal(forecast([[0, 50], [100, 60]], null, 100), null); // too short to tell
  assert.equal(redact('key sk-abcdefghijklmnop1234 and password=hunter2hunter2'), 'key [secret removed] and password=[secret removed]');
  assert.equal(slug('/a/b c'), '-a-b-c');
});

test('a name given to an only account shows in every view, and Antigravity has one name', () => {
  const { cli, dir } = sandbox(['codex']);
  const home = JSON.stringify(dir);
  const code = `process.env.HOME = process.env.USERPROFILE = ${home};
    const { name } = await import(${JSON.stringify(new URL('../src/render.js', import.meta.url).href)});
    const profiles = await import(${JSON.stringify(new URL('../src/profiles.js', import.meta.url).href)});
    const desktop = await import(${JSON.stringify(new URL('../src/desktop.js', import.meta.url).href)});
    const { title } = await import(${JSON.stringify(new URL('../src/widget.js', import.meta.url).href)});
    desktop.rename('antigravity', 'main', 'Studio');
    console.log([profiles.label('antigravity', 'main'), desktop.label('antigravity', 'main'),
      name({ provider: 'codex', label: '', called: 'office' }), name({ provider: 'antigravity', label: 'Gemini', called: 'Studio' }), name({ provider: 'claude', label: 'work', called: '' }),
      title({ provider: 'antigravity', label: 'Gemini', called: 'Studio' })].join('|'));`;
  const out = execFileSync(process.execPath, ['--input-type=module', '-e', code], { env: { ...process.env, LIMITRELAY_HOME: path.join(dir, 'lr-names') }, encoding: 'utf8' });
  assert.equal(out.trim(), 'Studio|Studio|Codex office|Antigravity Gemini · Studio|Claude work|Antigravity Gemini');
});

test('on Windows a new terminal starts in the right folder, with every word as it was', { skip: process.platform !== 'win32', timeout: 90000 }, async () => {
  const { terminal } = await import('../src/dialogs.js');
  const dir = path.join(realpathSync(mkdtempSync(path.join(tmpdir(), 'lr-'))), "my project; it's");
  mkdirSync(dir);
  const out = path.join(dir, 'ran.json'), script = path.join(dir, 'say.mjs');
  writeFileSync(script, `import { writeFileSync } from 'node:fs'; writeFileSync(${JSON.stringify(out)}, JSON.stringify([process.cwd(), process.env.LIMITRELAY_OWN, process.argv.slice(2)]));`);
  assert.notEqual(await terminal(script, ['run', "it's; here"], dir, true), null);
  let got = null;
  for (let i = 0; i < 120 && !got; i++) { await new Promise((r) => setTimeout(r, 500)); try { got = JSON.parse(readFileSync(out, 'utf8')); } catch { /* not yet */ } }
  assert.deepEqual(got && [realpathSync.native(got[0]), ...got.slice(1)], [realpathSync.native(dir), '1', ['run', "it's; here"]]);
});

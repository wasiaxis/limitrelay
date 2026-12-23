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

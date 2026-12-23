// setup/uninstall for the native Codex and OpenCode status lines.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { stable } from '../src/setup.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const bin = fileURLToPath(new URL('../bin/limitrelay.js', import.meta.url));
const pluginDir = path.join(root, 'plugin', 'opencode');

function sandbox() {
  const dir = mkdtempSync(path.join(tmpdir(), 'lr-'));
  const env = {
    ...process.env, PATH: path.join(dir, 'bin'), HOME: dir, USERPROFILE: dir,
    LIMITRELAY_HOME: path.join(dir, 'state'), LIMITRELAY_NO_NOTIFY: '1', LIMITRELAY_NO_UPDATE_CHECK: '1', NO_COLOR: '1',
  };
  delete env.XDG_CONFIG_HOME;
  delete env.CLAUDE_CONFIG_DIR;
  delete env.CODEX_HOME;
  mkdirSync(env.PATH);
  const cli = (args) => execFileSync(process.execPath, [bin, ...args], { env, encoding: 'utf8', timeout: 20000 });
  return { dir, env, cli };
}

// A stand-in `codex mcp` that keeps its servers in a JSON file, printed like the real one.
const fakeCodex = `#!${process.execPath}
const fs = require('fs');
const file = process.env.FAKE_CODEX_FILE;
let db = {};
try { db = JSON.parse(fs.readFileSync(file, 'utf8')); } catch {}
const save = () => fs.writeFileSync(file, JSON.stringify(db));
const [cmd, sub, name, ...rest] = process.argv.slice(2);
if (cmd !== 'mcp') process.exit(2);
if (sub === 'get') {
  if (!db[name]) { console.error('No MCP server named ' + name); process.exit(1); }
  console.log(JSON.stringify({ name, enabled: true, transport: db[name] }));
} else if (sub === 'add') {
  const at = rest.indexOf('--');
  db[name] = { type: 'stdio', command: rest[at + 1], args: rest.slice(at + 2) };
  save();
} else if (sub === 'remove') {
  if (!db[name]) process.exit(1);
  delete db[name];
  save();
} else process.exit(2);
`;

test('setup codex adds its MCP status line once and uninstall removes only it', { skip: process.platform === 'win32' }, () => {
  const { dir, env, cli } = sandbox();
  const fake = path.join(env.PATH, 'codex');
  const store = path.join(dir, 'codex-servers.json');
  writeFileSync(fake, fakeCodex);
  chmodSync(fake, 0o755);
  env.FAKE_CODEX_FILE = store;

  const first = cli(['setup', 'codex']);
  assert.match(first, /Codex status line: added\. In Codex open \/statusline and choose LimitRelay limits\./);
  const saved = JSON.parse(readFileSync(store, 'utf8'));
  assert.deepEqual(saved['limitrelay-statusline'], { type: 'stdio', command: stable(process.execPath), args: [stable(bin), 'statusline', 'codex'] });

  const second = cli(['setup', 'codex']);
  assert.match(second, /Codex status line: already added\./);
  assert.deepEqual(JSON.parse(readFileSync(store, 'utf8')), saved);

  assert.match(cli(['uninstall']), /Codex status line: removed from Codex\./);
  assert.deepEqual(JSON.parse(readFileSync(store, 'utf8')), {});
  cli(['uninstall']);
  assert.deepEqual(JSON.parse(readFileSync(store, 'utf8')), {});
});

test('setup codex refuses to replace a stranger with its server name', { skip: process.platform === 'win32' }, () => {
  const { dir, env, cli } = sandbox();
  const fake = path.join(env.PATH, 'codex');
  const store = path.join(dir, 'codex-servers.json');
  const foreign = { 'limitrelay-statusline': { type: 'stdio', command: '/bin/echo', args: ['mine'] } };
  writeFileSync(store, JSON.stringify(foreign));
  writeFileSync(fake, fakeCodex);
  chmodSync(fake, 0o755);
  env.FAKE_CODEX_FILE = store;

  assert.match(cli(['setup', 'codex']), /skipped; an MCP server named limitrelay-statusline already exists/);
  assert.deepEqual(JSON.parse(readFileSync(store, 'utf8')), foreign);
  cli(['uninstall']);
  assert.deepEqual(JSON.parse(readFileSync(store, 'utf8')), foreign);

  // Without codex on PATH, the explicit setup says so.
  env.PATH = path.join(dir, 'empty');
  mkdirSync(env.PATH);
  assert.match(cli(['setup', 'codex']), /codex is not installed/);
});

test('setup opencode copies the TUI plugin beside its config and uninstall takes it away', { skip: process.platform === 'win32' }, () => {
  const { dir, env, cli } = sandbox();
  const xdg = path.join(dir, 'xdg');
  const config = path.join(xdg, 'opencode');
  const dest = path.join(config, 'plugins', 'limitrelay');
  mkdirSync(config, { recursive: true });
  env.XDG_CONFIG_HOME = xdg;

  assert.match(cli(['setup', 'opencode']), /OpenCode status line: set up\./);
  for (const name of ['tui.tsx', 'format.js']) {
    assert.equal(readFileSync(path.join(dest, name), 'utf8'), readFileSync(path.join(pluginDir, name), 'utf8'));
  }
  assert.deepEqual(JSON.parse(readFileSync(path.join(dest, 'command.json'), 'utf8')), {
    plugin: 'limitrelay', node: stable(process.execPath), bin: stable(bin),
  });

  assert.match(cli(['setup', 'opencode']), /OpenCode status line: already set up\./);
  assert.match(cli(['uninstall']), /OpenCode status line: removed\./);
  assert.equal(existsSync(dest), false);

  // A folder with the same name that is not ours is left alone.
  mkdirSync(dest, { recursive: true });
  writeFileSync(path.join(dest, 'mine.txt'), 'keep');
  assert.match(cli(['setup', 'opencode']), /skipped; the plugins\/limitrelay folder already exists/);
  cli(['uninstall']);
  assert.equal(readFileSync(path.join(dest, 'mine.txt'), 'utf8'), 'keep');

  // Without opencode or its config folder, the explicit setup says so.
  env.XDG_CONFIG_HOME = path.join(dir, 'none');
  assert.match(cli(['setup', 'opencode']), /opencode is not installed/);
});

test('setup adds the Claude panel once, and uninstall takes away only what setup added', { skip: process.platform === 'win32' }, () => {
  const { dir, env, cli } = sandbox();
  const log = path.join(dir, 'asked');
  writeFileSync(path.join(env.PATH, 'claude'), `#!${process.execPath}\nrequire('fs').appendFileSync(${JSON.stringify(log)}, process.argv.slice(2).join(' ') + '\\n');\n`, { mode: 0o755 });
  assert.match(cli(['setup', 'claude']), /Claude panel.*added/);
  assert.match(readFileSync(log, 'utf8'), /plugin marketplace add .+\nplugin install limitrelay@limitrelay/);
  assert.match(cli(['uninstall']), /Claude panel.*removed/);
  assert.match(readFileSync(log, 'utf8'), /plugin uninstall limitrelay@limitrelay/);
  assert.doesNotMatch(cli(['uninstall']), /Claude panel/);
});

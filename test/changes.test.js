import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import * as c from '../src/changes.js';

const top = realpathSync(mkdtempSync(path.join(tmpdir(), 'lr-changes-'))), at = path.join(top, 'work'), far = path.join(top, 'far.git'), win = process.platform === 'win32';
for (const [k, v] of Object.entries({ GIT_CONFIG_GLOBAL: path.join(top, 'none'), GIT_CONFIG_SYSTEM: path.join(top, 'none'), GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.invalid', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.invalid' })) process.env[k] = v;
writeFileSync(path.join(top, 'none'), '');
const g = (...a) => execFileSync('git', a, { cwd: at, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim(), put = (f, t) => writeFileSync(path.join(at, f), t), get = (f) => readFileSync(path.join(at, f), 'utf8');
const ODD = process.platform === 'win32' ? '!odd.txt' : ':odd.txt'; // a name that git could take for a command; Windows has no : in names
mkdirSync(at); execFileSync('git', ['init', '-q', '--bare', '-b', 'main', far]); g('init', '-q', '-b', 'main'); put('a.txt', 'one\ntwo\nthree\n'); put('gone.txt', 'x\n'); g('add', '.'); g('commit', '-qm', 'first'); g('remote', 'add', 'origin', far); g('push', '-q', '-u', 'origin', 'main');
put('a.txt', 'one\n2\nthree\n'); rmSync(path.join(at, 'gone.txt')); put('new file ü.txt', 'hello\nthere\n'); put('.env', 'KEY=1\n'); put(ODD, 'x\n');

test('every changed file is listed, with what it is', { skip: win }, async () => {
  const d = await c.look(at, 'now', ['a.txt']), by = Object.fromEntries(d.files.map((f) => [f.file, f]));
  assert.deepEqual([by['a.txt'].is, by['a.txt'].plus, by['a.txt'].minus, by['a.txt'].mine], ['changed', 1, 1, true]); assert.equal(by['gone.txt'].is, 'gone'); assert.deepEqual([by['new file ü.txt'].is, by['new file ü.txt'].plus], ['new', 2]); assert.equal(by['.env'].secret, true); assert.equal(d.files[0].file, 'a.txt'); assert.equal(d.branch, 'main');
  assert.deepEqual((await c.look(top)).git, false);
});
test('the lines of a file, with their numbers', { skip: win }, async () => {
  assert.deepEqual((await c.lines(at, 'now', 'a.txt')).lines, [['@', ''], [' ', 'one', 1, 1], ['-', 'two', 2, 0], ['+', '2', 0, 2], [' ', 'three', 3, 3]]);
  assert.deepEqual((await c.lines(at, 'now', 'new file ü.txt')).lines.slice(1), [['+', 'hello', 0, 1], ['+', 'there', 0, 2]]); assert.equal((await c.lines(at, 'now', ODD)).lines.length, 2);
  for (const f of ['../far.git/config', '/etc/hosts', '--output=x']) await assert.rejects(c.lines(at, 'now', f));
});
test('one file goes back, and can be brought again', { skip: win }, async () => {
  for (const [f, was, now] of [['a.txt', 'one\n2\nthree\n', 'one\ntwo\nthree\n'], ['new file ü.txt', 'hello\nthere\n', null], ['gone.txt', null, 'x\n']]) {
    const is = (t) => (t === null ? assert.ok(!existsSync(path.join(at, f)), f) : assert.equal(get(f), t)); const { id } = await c.undo(at, f); is(now); await c.back(at, f, id); is(was);
  }
});
test('a file that looks like a secret stops everything until it is confirmed', { skip: win }, async () => {
  assert.deepEqual(await c.publish(at, { files: ['.env'], title: 'x' }), { risky: ['.env'] }); put('a.txt', `one\n${'AKIA'}ABCDEFGHIJKLMNOP\n`); assert.deepEqual(await c.publish(at, { files: ['a.txt'], title: 'x' }), { risky: ['a.txt'] }); put('a.txt', 'one\n2\nthree\n'); assert.equal(g('rev-list', '--count', 'HEAD'), '1');
});
test('a commit takes only what was chosen', { skip: win }, async () => {
  await assert.rejects(c.publish(at, { files: ['a.txt'] }), /title/); await assert.rejects(c.publish(at, { files: ['nothing'], title: 'x' }));
  const r = await c.publish(at, { files: ['gone.txt', ODD], title: 'Second', body: 'Why' }); assert.equal(r.branch, 'main'); assert.equal(g('log', '-1', '--format=%B'), 'Second\n\nWhy'); assert.ok(g('status', '--porcelain').includes('a.txt'));
});
test('a pull request gets a branch of its own; main is never sent', { skip: win }, async () => {
  const bin = path.join(top, 'bin'); mkdirSync(bin); writeFileSync(path.join(bin, 'gh'), `#!/bin/sh\nexit 1\n`); chmodSync(path.join(bin, 'gh'), 0o755); process.env.PATH = `${bin}:${process.env.PATH}`;
  await assert.rejects(c.publish(at, { files: ['a.txt'], title: 'x', pr: true }), /branch of its own/); await assert.rejects(c.publish(at, { files: ['a.txt'], title: 'x', branch: '--bad', pr: true }), /name of a branch/); assert.equal(g('branch', '--show-current'), 'main');
  const r = await c.publish(at, { files: ['a.txt'], title: 'Third', branch: c.named('Third: a Ü thing!'), pr: true }); assert.deepEqual([r.branch, r.half], ['third-a-u-thing', true]); assert.equal(g('ls-remote', 'origin', 'refs/heads/third-a-u-thing').slice(0, 7), g('rev-parse', 'HEAD').slice(0, 7)); assert.equal(g('ls-remote', 'origin', 'refs/heads/main').split('\t')[0], g('rev-parse', 'main~1'));
  assert.deepEqual((await c.look(at, 'branch')).files.filter((f) => !f.secret && !f.loose).map((f) => f.file).sort(), [ODD, 'a.txt', 'gone.txt']);
});
test('an address is read without the key in it', () => {
  for (const u of ['git@github.com:o/r.git', 'https://me:secret@github.com/o/r.git', 'ssh://git@github.com:22/o/r', 'https://github.com/o/r/']) assert.deepEqual(c.repoOf(u), { host: 'github.com', repo: 'o/r' }, u); assert.equal(c.repoOf('C:\\x\\y'), null); assert.equal(c.repoOf('/tmp/far.git'), null);
});

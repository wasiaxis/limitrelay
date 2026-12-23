// Guards against the two easiest ways to slip something harmful into a pull request.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const files = (dir) => readdirSync(dir).flatMap((name) => {
  if (['.git', 'node_modules', 'notes', 'dist', 'build'].includes(name)) return [];
  const file = path.join(dir, name);
  return statSync(file).isDirectory() ? files(file) : [file];
});

test('no dependencies and no install scripts', () => {
  const p = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'));
  for (const key of ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies']) assert.equal(Object.keys(p[key] ?? {}).length, 0, key);
  for (const key of ['preinstall', 'install', 'postinstall', 'prepare']) assert.equal(p.scripts?.[key], undefined, key);
});

test('no invisible or direction-changing characters in the source', () => {
  const hidden = /[\u200B-\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069]/;
  const bad = files(root).filter((f) => /\.(js|mjs|tsx?|py|cs|sh|ps1|ya?ml|json)$/.test(f) && hidden.test(readFileSync(f, 'utf8')));
  assert.deepEqual(bad, []);
});

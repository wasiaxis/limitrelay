import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';

const dir = mkdtempSync(path.join(tmpdir(), 'lr-hub-')), bin = path.join(dir, 'bin'), win = process.platform === 'win32';
mkdirSync(bin); for (const f of ['codex', 'agy', 'opencode', 'copilot', 'cursor-agent', 'qwen', 'gemini', 'claude']) writeFileSync(path.join(bin, win ? `${f}.cmd` : f), win ? '@exit /b 1\r\n' : '#!/bin/sh\nexit 1\n', { mode: 0o755 }); // an older Claude Code, which cannot be asked
for (const k of Object.keys(process.env)) if (/^(CLAUDE|CODEX|XDG_CONFIG)/.test(k)) delete process.env[k];
Object.assign(process.env, { HOME: dir, USERPROFILE: dir, LIMITRELAY_HOME: path.join(dir, '.limitrelay'), LIMITRELAY_WORK: '', PATH: win ? `${bin}${path.delimiter}${process.env.SystemRoot}\\System32` : `${bin}:/usr/bin:/bin` });
const at = (...p) => path.join(dir, ...p), text = (...p) => readFileSync(at(...p), 'utf8'), json = (...p) => JSON.parse(text(...p));
mkdirSync(at('.codex')); const TOML = 'model = "x"\n# mine\n[mcp_servers.old]\ncommand = "a"\nargs = [\n  "b",\n  "c"\n]\n\n[mcp_servers.old.env]\nA = "1"\n\n[projects."/x"]\ntrust_level = "trusted"\n'; writeFileSync(at('.codex', 'config.toml'), TOML);
mkdirSync(at('.gemini')); writeFileSync(at('.gemini', 'settings.json'), '{\n    "theme": "dark"\n}');
mkdirSync(at('.config', 'opencode'), { recursive: true }); writeFileSync(at('.config', 'opencode', 'opencode.json'), JSON.stringify({ mcp: { flat: { type: 'remote', url: 'https://a.example/mcp', enabled: false }, servers: { deep: { type: 'local', command: ['node', 'x'] } } } }));
const connect = await import('../src/connect.js'), skills = await import('../src/skills.js');

test('an app is connected to every AI at once, and taken out without a trace', async () => {
  assert.equal(connect.ais().length, 8);
  const { name, failed } = await connect.add({ name: 'My Shop', url: 'https://shop.example/mcp', key: 'k"1' }); assert.equal(name, 'my-shop'); assert.deepEqual(failed, []);
  const h = { Authorization: 'Bearer k"1' };
  assert.deepEqual(json('.claude.json').mcpServers['my-shop'], { type: 'http', url: 'https://shop.example/mcp', headers: h });
  assert.deepEqual(json('.gemini', 'config', 'mcp_config.json').mcpServers['my-shop'], { serverUrl: 'https://shop.example/mcp', headers: h });
  assert.deepEqual(json('.config', 'opencode', 'opencode.json').mcp.servers['my-shop'], { type: 'remote', url: 'https://shop.example/mcp', headers: h });
  assert.deepEqual(json('.copilot', 'mcp-config.json').mcpServers['my-shop'].tools, ['*']); assert.equal(json('.gemini', 'settings.json').theme, 'dark'); assert.match(text('.gemini', 'settings.json'), /^\{\n {4}"theme"/);
  assert.match(text('.codex', 'config.toml'), /\[mcp_servers\.my-shop\]\nurl = "https:\/\/shop\.example\/mcp"\n\n\[mcp_servers\.my-shop\.http_headers\]\n"Authorization" = "Bearer k\\"1"/);
  const s = connect.shown(), a = s.apps.find((x) => x.name === 'my-shop'); assert.equal(a.on.length, 8); assert.equal(a.key, true); assert.doesNotMatch(JSON.stringify(s), /k\\*"1/, 'a key is never shown');
  assert.deepEqual(s.apps.find((x) => x.name === 'flat').asleep, ['opencode']); assert.equal(s.apps.find((x) => x.name === 'old').where.startsWith('a'), true);
  await connect.turnFor('my-shop', 'codex', false); assert.equal(text('.codex', 'config.toml'), TOML); assert.equal(connect.shown().apps.find((x) => x.name === 'my-shop').on.length, 7);
  await connect.drop('my-shop'); assert.equal(connect.shown().apps.some((x) => x.name === 'my-shop'), false); assert.doesNotMatch(text('.config', 'opencode', 'opencode.json'), /my-shop/);
  await connect.back(); assert.equal(connect.shown().apps.find((x) => x.name === 'my-shop').on.length, 7); await connect.drop('my-shop');
});
test('what cannot be kept safely is refused in plain words', async () => {
  await assert.rejects(connect.add({ name: 'x', url: 'http://shop.example/mcp' }), /https/); await assert.rejects(connect.add({ name: 'x', url: 'https://me:pw@shop.example' }), /key in its own field/); await assert.rejects(connect.add({ id: 'github' }), /personal access token/); await assert.rejects(connect.add({ name: 'old', command: 'b' }), /already/); await assert.rejects(connect.add({ name: 'دکان', url: 'https://a.example' }), /English letters/);
  writeFileSync(at('.qwen-was'), ''); mkdirSync(at('.qwen'), { recursive: true }); writeFileSync(at('.qwen', 'settings.json'), '{ // mine\n}'); const r = await connect.add({ name: 'y', command: 'node "a b.js"' }); assert.match(r.failed[0], /Qwen Code: .*comments/); assert.equal(text('.qwen', 'settings.json'), '{ // mine\n}'); assert.deepEqual(json('.cursor', 'mcp.json').mcpServers.y, { command: 'node', args: ['a b.js'] }); await connect.drop('y'); writeFileSync(at('.qwen', 'settings.json'), '{}');
});
test('TOML of others stays as it is, however it is written', () => {
  const t = '[a]\nx = [\n  ["mcp_servers.z"],\n]\n[mcp_servers."my app"]\nurl = "https://q" # yes\nenabled = false\n[mcp_servers.z]\ncommand = \'c\'\nenv = { A = "1", "B-c" = "2" }\n[b]\ny = 1\n'; const all = connect.toml.read(t);
  assert.deepEqual(all, { 'my app': { url: 'https://q', enabled: false }, z: { command: 'c', env: { A: '1', 'B-c': '2' } } }); assert.equal(connect.toml.without(t, 'z'), t.replace(/\[mcp_servers\.z\][\s\S]*?(?=\[b\])/, '')); assert.equal(connect.toml.without(connect.toml.without(t, 'z'), 'my app'), '[a]\nx = [\n  ["mcp_servers.z"],\n]\n[b]\ny = 1\n');
});
test('the app itself is asked: works, sign in, a wrong key, gone', async () => {
  let how = 'works'; const server = createServer(async (q, r) => { let b = ''; for await (const p of q) b += p; const m = JSON.parse(b); if (how === '401' || (how === 'works' && q.headers.authorization === 'Bearer bad')) { r.writeHead(401); return r.end(); } if (m.id === undefined) { r.writeHead(202); return r.end(); }
    const out = JSON.stringify({ jsonrpc: '2.0', id: m.id, result: m.method === 'initialize' ? { protocolVersion: '2025-06-18', capabilities: {} } : { tools: [{ name: 'todays_orders' }] } }); if (m.id === 2) { assert.equal(q.headers['mcp-session-id'], 's1'); r.writeHead(200, { 'content-type': 'text/event-stream' }); return r.end(`event: message\ndata: ${out}\n\n`); } r.writeHead(200, { 'content-type': 'application/json', 'mcp-session-id': 's1' }); r.end(out); });
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); const url = `http://127.0.0.1:${server.address().port}/mcp`; await connect.add({ name: 'here', url }); await connect.add({ name: 'keyed', url, key: 'bad' });
  assert.deepEqual(await connect.check('here'), { state: 'works', tools: ['todays_orders'] }); assert.equal((await connect.check('keyed')).state, 'key'); how = '401'; assert.equal((await connect.check('here')).state, 'sign'); server.closeAllConnections?.(); await new Promise((r) => server.close(r)); assert.match((await connect.check('here')).why, /reached/);
  writeFileSync(at('srv.mjs'), "process.stdin.on('data',(d)=>{for(const l of String(d).trim().split('\\n')){const m=JSON.parse(l);if(m.id)console.log(JSON.stringify({jsonrpc:'2.0',id:m.id,result:m.id===1?{protocolVersion:'x'}:{tools:[{name:process.env.WHO}]}}))}})"); await connect.add({ name: 'prog', command: [process.execPath, at('srv.mjs')], env: { WHO: 'me' } }); assert.deepEqual(await connect.check('prog'), { state: 'works', tools: ['me'] }); await connect.add({ name: 'nope', command: 'not-there-at-all' }); assert.equal((await connect.check('nope')).state, 'down');
  for (const n of ['here', 'keyed', 'prog', 'nope']) await connect.drop(n);
});
test('a skill is written once for every AI, changed everywhere, and comes back after a delete', () => {
  const { id } = skills.save({ title: 'Product texts', about: 'Use when: "a" product', text: 'Write short.' }); assert.equal(id, 'product-texts'); const s = skills.shown().skills[0]; assert.equal(s.title, 'Product texts'); assert.equal(s.about, 'Use when: "a" product'); assert.equal(s.on.length, 8); assert.ok(existsSync(at('.qwen', 'skills', id, 'SKILL.md')));
  assert.ok(!existsSync(at('.config', 'opencode', 'skills', id)), 'OpenCode reads that of Claude: not twice'); const f = at('.claude', 'skills', id, 'SKILL.md'); writeFileSync(f, readFileSync(f, 'utf8').replace('---\n\nWrite', 'license: MIT\nmetadata:\n  a: 1\n---\n\nWrite'));
  skills.save({ id, title: 'Product texts', about: 'Use always', text: 'Write long.' }); assert.match(text('.claude', 'skills', id, 'SKILL.md'), /license: MIT\nmetadata:\n {2}a: 1\n---\n\nWrite long\./); assert.match(text('.qwen', 'skills', id, 'SKILL.md'), /Write long\./); assert.throws(() => skills.save({ title: 'Product texts', about: 'x', text: 'y' }), /already/); assert.throws(() => skills.read('../../x'), /not there/);
  skills.drop(id); assert.equal(skills.shown().skills.length, 0); skills.back(); assert.equal(skills.shown().skills[0].on.length, 8);
  mkdirSync(at('.claude', 'skills', 'alone', 'more'), { recursive: true }); writeFileSync(at('.claude', 'skills', 'alone', 'SKILL.md'), '---\nname: alone\ndescription: >\n  Two\n  lines\n---\nHi'); writeFileSync(at('.claude', 'skills', 'alone', 'more', 'a.txt'), 'x'); assert.equal(skills.read('alone').about, 'Two lines'); skills.give('alone'); assert.ok(existsSync(at('.codex', 'skills', 'alone', 'more', 'a.txt'))); skills.without('alone', 'qwen'); assert.ok(!existsSync(at('.qwen', 'skills', 'alone')));
});

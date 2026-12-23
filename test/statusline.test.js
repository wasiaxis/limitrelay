// The Codex status line provider: protocol, rendering and the cached rows it reads.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { PassThrough } from 'node:stream';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { CODEX_TOOL, CODEX_URI, codexWindows, handleCodexRequest, renderCodex, serveCodex } from '../src/statusline.js';

const bin = fileURLToPath(new URL('../bin/limitrelay.js', import.meta.url));
const future = () => Math.round(Date.now() / 1000) + 3600;
const past = () => Math.round(Date.now() / 1000) - 60;

function state(extra = {}) {
  const resets = future();
  return {
    thread: { model: { display_name: 'GPT-5 Codex' }, agent: { state: 'running' } },
    account: {
      rate_limits: [{
        limit_id: 'codex',
        primary_limit: { used_percent: 42, window_minutes: 300, resets_at: resets },
        secondary_limit: { used_percent: 88, window_minutes: 10080, resets_at: resets + 86400 },
      }],
    },
    ...extra,
  };
}

const rows = [
  { provider: 'codex', label: '', active: true, windows: { five_hour: { pct: 10, resets: null } } },
  { provider: 'claude', label: 'work', active: true, windows: { five_hour: { pct: 95, resets: future() }, seven_day: { pct: 25, resets: null } } },
  { provider: 'antigravity', label: 'Claude/GPT', active: true, windows: { five_hour: { pct: 80, resets: past() } } },
  { provider: 'gemini', label: '', active: false, windows: { five_hour: { pct: 1, resets: null } } },
];

// Flatten a UI tree into text nodes and rows, keeping their props for assertions.
function walk(node, out = []) {
  assert.ok(node && typeof node === 'object', 'node');
  assert.ok(['row', 'text'].includes(node.type), node.type);
  out.push(node);
  for (const child of node.children ?? []) {
    if (typeof child === 'string') continue;
    walk(child, out);
  }
  return out;
}
const words = (node) => walk(node).filter((n) => n.type === 'text').map((n) => ({ text: n.children.join(''), ...n.props }));
const rowsOf = (node) => walk(node).filter((n) => n.type === 'row');

test('the Codex status line MCP server answers the protocol Codex sends', () => {
  const init = handleCodexRequest({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} });
  assert.equal(init.result.protocolVersion, '2025-06-18');
  assert.deepEqual(init.result.capabilities, { tools: {}, resources: {} });
  assert.equal(handleCodexRequest({ jsonrpc: '2.0', method: 'notifications/initialized' }), null);
  assert.deepEqual(handleCodexRequest({ jsonrpc: '2.0', id: 2, method: 'ping' }), { jsonrpc: '2.0', id: 2, result: {} });

  const tools = handleCodexRequest({ jsonrpc: '2.0', id: 3, method: 'tools/list' }).result.tools;
  assert.deepEqual(tools, [CODEX_TOOL]);
  assert.deepEqual(tools[0]._meta['openai/ui'].entrypoints, [{ type: 'statusline', resourceUri: CODEX_URI }]);
  assert.equal(handleCodexRequest({ jsonrpc: '2.0', id: 4, method: 'resources/list' }).result.resources[0].uri, CODEX_URI);
  assert.deepEqual(handleCodexRequest({ jsonrpc: '2.0', id: 5, method: 'resources/templates/list' }).result.resourceTemplates, []);

  const read = handleCodexRequest({ jsonrpc: '2.0', id: 6, method: 'resources/read', params: { uri: CODEX_URI, _meta: { 'com.openai/codex-statusline-state': state() } } }, () => rows);
  const content = read.result.contents[0];
  assert.equal(content.uri, CODEX_URI);
  assert.deepEqual(JSON.parse(content.text), renderCodex(state(), rows));

  const called = handleCodexRequest({ jsonrpc: '2.0', id: 7, method: 'tools/call', params: { name: CODEX_TOOL.name, arguments: {} } });
  assert.match(called.result.content[0].text, /ui:\/\/limitrelay\/footer/);

  for (const [request, code] of [
    [{ jsonrpc: '2.0', id: 8, method: 'resources/read', params: { uri: 'ui://other/footer' } }, -32602],
    [{ jsonrpc: '2.0', id: 9, method: 'tools/call', params: { name: 'other' } }, -32602],
    [{ jsonrpc: '2.0', id: 10, method: 'nope' }, -32601],
    [{ jsonrpc: '2.0', id: 11, method: 'resources/read', params: {} }, -32602],
    [null, -32600],
    [[], -32600],
    [{ jsonrpc: '2.0', id: 12 }, -32600],
  ]) assert.equal(handleCodexRequest(request).error.code, code, JSON.stringify(request));
  // A provider that throws while reading cached rows still answers.
  const empty = handleCodexRequest({ jsonrpc: '2.0', id: 13, method: 'resources/read', params: { uri: CODEX_URI } }, () => { throw new Error('no cache'); });
  assert.equal(empty.result.contents[0].mimeType, 'application/json');
});

test('the footer draws Codex limits first, then other AIs, with their colours', () => {
  const tree = renderCodex(state(), rows);
  assert.equal(tree.type, 'row');
  const all = words(tree);
  assert.equal(all[0].text, 'GPT-5 Codex');
  assert.equal(all[0].weight, 'bold');
  assert.equal(all[1].text, 'running');
  assert.equal(all[1].italic, true);
  const five = all.find((w) => w.color === 'green' && /42%/.test(w.text));
  const week = all.find((w) => w.color === 'yellow' && /88%/.test(w.text));
  assert.ok(five, '42% is green');
  assert.ok(week, '88% is yellow');
  assert.ok(all.some((w) => w.text.startsWith('↻')));

  const labels = all.map((w) => w.text);
  assert.ok(labels.includes('Claude work'));
  assert.ok(labels.includes('Antigravity Claude/GPT'));
  assert.equal(labels.some((t) => t.startsWith('Gemini')), false, 'inactive rows are skipped');
  // The live snapshot is used, not the older cached Codex row.
  assert.equal(labels.filter((t) => /42%/.test(t)).length, 1);
  assert.equal(labels.some((t) => /10%/.test(t)), false);
  // An expired window is empty and green, no reset time shown.
  const expired = all.find((w) => w.text.includes('5h 0%'));
  assert.equal(expired?.color, 'green');
  assert.equal(all.find((w) => w.text === 'Claude work').color, 'status-metadata');
  assert.equal(all.find((w) => w.text.includes('95%')).color, 'red');
  assert.equal(all.find((w) => w.text.includes('25%')).color, 'green');

  // Small tree: model + state + two Codex windows + three other rows.
  assert.equal(rowsOf(tree).length, 5);
  assert.ok(all.length < 30);
});

test('Codex windows are inferred from the snapshot, and a cached row is the fallback', () => {
  assert.deepEqual(codexWindows({}), {});
  const snapshot = state();
  assert.deepEqual(codexWindows(snapshot), {
    five_hour: { pct: 42, resets: snapshot.account.rate_limits[0].primary_limit.resets_at },
    seven_day: { pct: 88, resets: snapshot.account.rate_limits[0].secondary_limit.resets_at },
  });
  // Without window_minutes, the first window is the 5-hour one and the second is the week.
  const bare = codexWindows({ account: { rate_limits: [{ limit_id: 'other', primary_limit: { used_percent: 1 } }, { limit_id: 'codex', primary_limit: { used_percent: 5 }, secondary_limit: { used_percent: 6 } }] } });
  assert.deepEqual(bare, { five_hour: { pct: 5, resets: null }, seven_day: { pct: 6, resets: null } });

  const fallback = words(renderCodex({ thread: { model: { display_name: 'Codex' } } }, rows));
  assert.equal(fallback[0].text, 'Codex');
  assert.ok(fallback.some((w) => /10%/.test(w.text)));
  assert.equal(renderCodex({}, []).children.length, 1);
});

test('serveCodex reads lines over stdio, skips notifications and reports bad JSON', async () => {
  const input = new PassThrough();
  const output = new PassThrough();
  let text = '';
  output.setEncoding('utf8');
  output.on('data', (chunk) => { text += chunk; });
  const done = serveCodex({ input, output, getRows: () => rows });
  input.write(`${JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize' })}\n`);
  input.write(`${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`);
  input.write('\n');
  input.write('{broken\n');
  input.write(`${JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'resources/read', params: { uri: CODEX_URI } })}\n`);
  input.end();
  await done;
  await new Promise((resolve) => setImmediate(resolve));
  const replies = text.trim().split('\n').map((line) => JSON.parse(line));
  assert.equal(replies.length, 3);
  assert.equal(replies[0].id, 1);
  assert.equal(replies[1].error.code, -32700);
  assert.equal(replies[1].id, null);
  assert.equal(replies[2].id, 2);
  assert.equal(JSON.parse(replies[2].result.contents[0].text).type, 'row');
});

test('the CLI runs the Codex status line provider with its cache', { skip: process.platform === 'win32' }, () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'lr-'));
  const env = {
    ...process.env, PATH: path.join(dir, 'bin'), HOME: dir, USERPROFILE: dir,
    LIMITRELAY_HOME: path.join(dir, 'state'), LIMITRELAY_NO_NOTIFY: '1', NO_COLOR: '1',
  };
  delete env.CLAUDE_CONFIG_DIR;
  delete env.CODEX_HOME;
  mkdirSync(env.PATH);
  mkdirSync(env.LIMITRELAY_HOME, { recursive: true });
  const resets = future();
  writeFileSync(path.join(env.LIMITRELAY_HOME, 'claude.json'), JSON.stringify({ windows: { five_hour: { pct: 33, resets } }, t: Date.now() / 1000, source: 'test' }));
  const input = [
    { jsonrpc: '2.0', id: 1, method: 'initialize' },
    { jsonrpc: '2.0', id: 2, method: 'resources/read', params: { uri: CODEX_URI, _meta: { 'com.openai/codex-statusline-state': state() } } },
    'not json',
  ].map((x) => typeof x === 'string' ? x : JSON.stringify(x)).join('\n') + '\n';
  const out = execFileSync(process.execPath, [bin, 'statusline', 'codex'], { env, input, encoding: 'utf8', timeout: 15000 });
  const replies = out.trim().split('\n').map((line) => JSON.parse(line));
  assert.equal(replies.length, 3);
  const tree = JSON.parse(replies[1].result.contents[0].text);
  const labels = words(tree).map((w) => w.text);
  assert.ok(labels.includes('GPT-5 Codex'));
  assert.ok(labels.some((t) => t.includes('33%')), 'the cached Claude row is included');
  assert.equal(replies[2].error.code, -32700);

  // The OpenCode plugin asks for the cached rows as JSON without waiting on every provider.
  const cached = JSON.parse(execFileSync(process.execPath, [bin, 'statusline', 'opencode'], { env, encoding: 'utf8', timeout: 15000 }));
  assert.equal(cached[0].provider, 'claude');
  assert.equal(cached[0].windows.five_hour.pct, 33);
  assert.equal(cached[0].active, true);
});

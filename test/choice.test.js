import assert from 'node:assert/strict';
import { chmodSync, mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';

const at = realpathSync(mkdtempSync(path.join(tmpdir(), 'lr-pick-'))), bins = path.join(at, 'bin'), win = process.platform === 'win32'; mkdirSync(bins); mkdirSync(path.join(at, '.codex'));
for (const k of Object.keys(process.env)) if (/^(CLAUDE|CODEX|LIMITRELAY)/.test(k)) delete process.env[k];
Object.assign(process.env, { HOME: at, USERPROFILE: at, LIMITRELAY_HOME: path.join(at, 'state'), PATH: bins });
for (const [n, said] of [['claude', ''], ['codex', ''], ['agy', 'Fetching\ngem-high\tGem (High)']]) { const f = path.join(bins, win ? `${n}.cmd` : n); writeFileSync(f, win ? '@exit /b 0\r\n' : `#!/bin/sh\nprintf '${said.replace(/\n/g, '\\n').replace(/\t/g, '\\t')}\\n'\n`); chmodSync(f, 0o755); }
writeFileSync(path.join(at, '.codex', 'models_cache.json'), JSON.stringify({ models: [{ slug: 'gpt-x', display_name: 'GPT-X', visibility: 'list', supported_reasoning_levels: [{ effort: 'low' }, { effort: 'ultra' }], additional_speed_tiers: ['fast'] }, { slug: 'gpt-secret', visibility: 'hide' }, { slug: '--bad', visibility: 'list' }] }));
const c = await import('../src/choice.js'), { withWords } = await import('../src/run.js');

test('a choice becomes the options of that AI', () => {
  assert.deepEqual(c.words('claude', { model: 'opus', effort: 'high', access: 'edits' }), ['--model', 'opus', '--effort', 'high', '--permission-mode', 'acceptEdits']);
  assert.deepEqual(c.words('codex', { model: 'gpt-x', effort: 'ultra', fast: true, access: 'full' }), ['--model', 'gpt-x', '-c', 'model_reasoning_effort="ultra"', '-c', 'service_tier="fast"', '--sandbox', 'danger-full-access', '--ask-for-approval', 'never']);
  assert.deepEqual(c.words('pi', { model: 'x' }), []);
});
test('what was typed for one start wins, and only over the same option', () => {
  const mine = c.words('codex', { model: 'a', effort: 'high', access: 'auto' });
  assert.deepEqual(withWords('codex', ['--model=b', 'resume', 'id'], mine), ['-c', 'model_reasoning_effort="high"', '--sandbox', 'workspace-write', '--ask-for-approval', 'on-request', '--model=b', 'resume', 'id']);
  assert.deepEqual(withWords('codex', ['-c', 'x=1'], ['-c', 'y=2']), ['-c', 'y=2', '-c', 'x=1']); assert.deepEqual(withWords('codex', ['-c', 'y=1'], ['-c', 'y=2']), ['-c', 'y=1']);
});
test('nothing but a model, a level and an access gets through', () => {
  for (const p of [{ model: '--yolo' }, { model: 'a b' }, { model: 'x"; rm' }, { effort: 'toString' }, { access: 'constructor' }, { access: 'edits' }]) assert.throws(() => c.checked('codex', p), undefined, JSON.stringify(p));
  assert.throws(() => c.checked('pi', { model: 'x' })); assert.deepEqual(c.checked('claude', { model: 'opus', fast: true, more: 1 }), { model: 'opus' });
});
test('OpenCode is given its model the way its version takes it', { skip: win }, () => {
  const exe = (n, help) => { const f = path.join(bins, n); writeFileSync(f, `#!/bin/sh\necho '${help}'\n`); chmodSync(f, 0o755); return f; }, two = exe('oc2', '--standalone --auto'), one = exe('oc1', '--model --prompt');
  const env = { OPENCODE_CONFIG_CONTENT: '{"theme":"x"}' }; assert.deepEqual(c.fitted('opencode', two, ['--model', 'a/b', '--session', 's'], env), ['--standalone', '--session', 's']); assert.deepEqual(JSON.parse(env.OPENCODE_CONFIG_CONTENT), { theme: 'x', model: 'a/b' });
  assert.deepEqual(c.fitted('opencode', one, ['--model=a/b'], {}), ['--model=a/b']); assert.deepEqual(c.fitted('codex', two, ['--model', 'x'], {}), ['--model', 'x']); assert.deepEqual(c.fitted('opencode', two, ['--auto'], {}), ['--auto']);
});
test('full access is never what new chats start with', () => { c.keep('claude', { model: 'opus', access: 'full' }); assert.deepEqual(c.usual('claude'), { model: 'opus' }); c.keep('claude', { effort: 'low', access: 'plan' }); assert.deepEqual(c.usual('claude'), { effort: 'low', access: 'plan' }); });
test('each AI is asked for its own models, and favourites stay', { skip: win }, async () => {
  await c.look(true); const by = Object.fromEntries(c.shown().ais.map((a) => [a.id, a]));
  assert.deepEqual(by.codex.models.map((m) => [m.id, m.efforts, m.fast]), [['gpt-x', ['low', 'ultra'], true]]); assert.deepEqual(by.antigravity.models, [{ id: 'gem-high', name: 'Gem (High)' }]); assert.ok(by.claude.models.length > 4);
  assert.deepEqual(c.asked({ do: 'star', tool: 'codex', model: 'gpt-x' }).stars, ['codex gpt-x']); assert.deepEqual(c.asked({ do: 'star', tool: 'codex', model: 'gpt-x' }).stars, []);
});

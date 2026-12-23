// Is the provider itself having trouble? Read from their public status pages: a plain request that carries
// nothing about you, at most every ten minutes. Turn it off with: limitrelay config set status off
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config, now, readJson, stateDir, writeJson } from './core.js';
import { notify } from './insights.js';

export const PAGES = {
  claude: { name: 'Claude', url: 'https://status.claude.com' },
  codex: { name: 'OpenAI', url: 'https://status.openai.com' },
  cursor: { name: 'Cursor', url: 'https://status.cursor.com' },
};

const file = () => path.join(stateDir(), 'status.json');
const clean = (t) => String(t ?? '').replace(/[\x00-\x1f\x7f-\x9f|]/g, ' ').slice(0, 80); // someone else's words

export async function check(get = fetch) {
  const before = readJson(file(), {}).problems ?? {};
  const problems = {};
  await Promise.all(Object.entries(PAGES).map(async ([id, page]) => {
    try {
      const { status } = await (await get(`${page.url}/api/v2/status.json`, { signal: AbortSignal.timeout(10000) })).json();
      if (status.indicator !== 'none') problems[id] = clean(status.description);
    } catch {
      if (before[id]) problems[id] = before[id]; // no answer is not an all-clear
    }
  }));
  for (const [id, text] of Object.entries(problems)) if (!before[id] && config().notify) notify(`${PAGES[id].name} reports a problem: ${text}`);
  writeJson(file(), { t: now(), problems });
}

/** What is wrong now, for the tools you use. A reading over an hour old says nothing. */
export function problems(rows) {
  const saved = readJson(file(), {});
  if (!config().status || !saved.t || now() - saved.t > 3600) return [];
  return Object.entries(saved.problems ?? {})
    .filter(([id]) => PAGES[id] && rows.some((r) => r.provider === id))
    .map(([id, text]) => ({ provider: id, name: PAGES[id].name, text, url: PAGES[id].url }));
}

export function checkStatusBehind() {
  if (!config().status || process.env.LIMITRELAY_NO_UPDATE_CHECK) return;
  const saved = readJson(file(), {});
  if (saved.asked && now() - saved.asked < 600) return;
  writeJson(file(), { ...saved, asked: now() }); // so that only one window asks
  const child = spawn(process.execPath, [fileURLToPath(new URL('../bin/limitrelay.js', import.meta.url)), 'status-check'], { stdio: 'ignore', detached: true, windowsHide: true });
  child.on('error', () => {});
  child.unref();
}

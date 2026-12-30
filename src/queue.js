// Tasks lined up to run one after another, waiting for limits to reset. Each CLI runs with its own normal
// permissions: LimitRelay never adds a flag that skips approvals. Extra flags after -- are yours to choose.
import { closeSync, mkdirSync, openSync } from 'node:fs';
import path from 'node:path';
import * as accounts from './accounts.js';
import { blockedUntil, pick } from './advice.js';
import { now, readJson, start, stateDir, which, writeJson } from './core.js';
import { readAll } from './index.js';
import { notify } from './insights.js';
import { hasRoom, installed, preferred, TOOLS, toolFor } from './run.js';
import { until } from './render.js';

/** How each CLI runs one task and exits. */
export const HEADLESS = {
  claude: (t, x) => ['-p', ...x, t],
  codex: (t, x) => ['exec', ...x, t],
  antigravity: (t, x) => [...x, '--print', t],
  opencode: (t, x) => ['run', ...x, t],
  copilot: (t, x) => [...x, '-p', t],
  qwen: (t, x) => [...x, t],
  pi: (t, x) => ['--print', ...x, t],
  grok: (t, x) => [...x, '-p', t],
  gemini: (t, x) => [...x, '-p', t],
  devin: (t, x) => [...x, '-p', t],
};

const file = () => path.join(stateDir(), 'queue.json');
export const load = () => readJson(file(), []);
const store = (list) => writeJson(file(), list);
const set = (id, change) => store(load().map((t) => (t.id === id ? { ...t, ...change } : t)));

export function add(words, { tool, cwd = process.cwd() } = {}) {
  const text = words.join(' ').replace(/\s*\n\s*/g, ' ').trim();
  if (!text || text.startsWith('-')) throw new Error('use: limitrelay queue add "what to do" [--tool=codex]');
  const chosen = tool ? toolFor(tool) : null;
  if (tool && !HEADLESS[chosen]) throw new Error(`cannot queue for ${tool}; use one of: ${Object.keys(HEADLESS).join(', ')}`);
  const list = load();
  const id = list.reduce((max, t) => Math.max(max, t.id), 0) + 1;
  store([...list, { id, text, tool: chosen, cwd, state: 'waiting' }]);
  return `Queued as ${id}. Start the queue with: limitrelay queue run`;
}

export function show() {
  const list = load();
  const mark = (s) => (process.stdout.isTTY && process.env.NO_COLOR === undefined ? { waiting: '\x1b[33m○\x1b[0m ', done: '\x1b[32m✓\x1b[0m ', failed: '\x1b[31m✗\x1b[0m ' }[s] : '');
  return list.length ? list.map((t) => `${String(t.id).padStart(3)}  ${mark(t.state)}${t.state.padEnd(8)}${(t.tool ?? 'any').padEnd(12)}${t.text.slice(0, 60)}${t.log ? `\n     log: ${t.log}` : ''}`).join('\n') : 'The queue is empty. Add a task: limitrelay queue add "what to do"';
}

export function remove(id) {
  if (id === 'done') { store(load().filter((t) => t.state === 'waiting')); return 'Removed the finished tasks.'; }
  if (!load().some((t) => t.id === Number(id))) throw new Error(`no task ${id ?? ''}`);
  store(load().filter((t) => t.id !== Number(id)));
  return `Removed ${id}.`;
}

function launch(tool, task, extra, log) {
  const fd = openSync(log, 'a', 0o600);
  return new Promise((resolve) => {
    const child = start(which(TOOLS[tool].exe), HEADLESS[tool](task.text, extra), { cwd: task.cwd, env: accounts.env(tool, accounts.current(tool)), stdio: ['ignore', fd, fd] });
    child.on('error', () => resolve(1));
    child.on('close', (code) => resolve(code ?? 1));
  }).finally(() => closeSync(fd));
}

export async function run(extra = [], say = console.log, sleep = (ms) => new Promise((r) => setTimeout(r, ms))) {
  mkdirSync(path.join(stateDir(), 'queue'), { recursive: true, mode: 0o700 });
  let done = 0;
  for (const task of load().filter((t) => t.state === 'waiting')) {
    for (let tries = 0; ; tries++) {
      const rows = await readAll(undefined, tries ? 0 : 60);
      const able = installed().filter((t) => HEADLESS[t]);
      const tool = task.tool ? (able.includes(task.tool) && hasRoom(rows, task.tool) ? task.tool : null) : pick(rows, able, preferred());
      if (!tool) {
        const waits = (task.tool ? [task.tool] : able).map((t) => blockedUntil(rows, t, accounts.current(t))).filter((u) => u > now());
        if (!waits.length) { set(task.id, { state: 'failed' }); say(`Task ${task.id}: no AI can take it (not installed, or no reset time known).`); break; }
        const next = Math.min(...waits);
        say(`Task ${task.id}: waiting ${until(next)} for a limit to reset. Ctrl+C stops; the queue is kept.`);
        while (now() < next + 30) await sleep(30000);
        continue;
      }
      const log = path.join(stateDir(), 'queue', `${task.id}.log`);
      say(`Task ${task.id}: ${TOOLS[tool].name} is working on it…`);
      const code = await launch(tool, task, extra, log);
      // a tool that stopped because its limit filled keeps the task for later
      if (code !== 0 && tries < 4 && !hasRoom(await readAll(undefined, 0), tool)) continue;
      set(task.id, { state: code === 0 ? 'done' : 'failed', log });
      say(`Task ${task.id}: ${code === 0 ? 'done' : 'failed'} · ${log}`);
      done += code === 0 ? 1 : 0;
      break;
    }
  }
  if (done) notify(`${done} queued task${done > 1 ? 's' : ''} done.`);
  return show();
}

// Tokens per project and model from this computer's own session files, and Claude Code's own cost estimate per
// account and project, noted as its status line reports it. Project folder names are kept, never what was said.
import { spawn } from 'node:child_process';
import { statSync, writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { files, lines } from './models.js';
import { mainDir, now, readJson, stateDir, writeJson } from './core.js';

const DAYS = 7;
const saved = () => path.join(stateDir(), 'usage.json');
const costFile = () => path.join(stateDir(), 'cost.json');
const projectOf = (dir) => (dir ? path.basename(String(dir).replace(/[\\/]+$/, '')) || String(dir) : 'unknown');

/** One reading of a chat's running cost. It only grows within a chat, so the last one is the chat's total. */
export function recordCost(input, account, t = now()) {
  const usd = input?.cost?.total_cost_usd;
  if (!input?.session_id || !(usd > 0)) return;
  const all = readJson(costFile(), {});
  const kept = Object.fromEntries(Object.entries(all).filter(([, c]) => t - c.t < 30 * 86400));
  const id = `${input.session_id}|${account}`;
  if (kept[id]?.usd === usd) return; // nothing new: no need to write
  kept[id] = { usd, account, project: projectOf(input.workspace?.project_dir ?? input.workspace?.current_dir ?? input.cwd), t };
  writeJson(costFile(), kept);
}

/** What the chats of the last week cost at API prices, by project and by account. */
export function costs(t = now()) {
  const recent = Object.values(readJson(costFile(), {})).filter((c) => t - c.t < DAYS * 86400);
  const by = (key) => recent.reduce((out, c) => ({ ...out, [c[key]]: (out[c[key]] ?? 0) + c.usd }), {});
  return { total: recent.reduce((a, c) => a + c.usd, 0), project: by('project'), account: by('account') };
}

/** Reads the week's session files: {projects: {name: {claude, codex}}, models: {name: tokens}}. */
export async function collect(t = now()) {
  const since = t - DAYS * 86400;
  const projects = {};
  const models = {};
  const add = (project, tool, model, tokens) => {
    if (!(tokens > 0)) return;
    const p = (projects[project] ??= { claude: 0, codex: 0 });
    p[tool] += tokens;
    models[model] = (models[model] ?? 0) + tokens;
  };
  const seen = new Set();
  for (const file of files(path.join(mainDir('claude'), 'projects'), since)) {
    const stream = lines(file);
    if (!stream) continue;
    for await (const line of stream) {
      if (!line.includes('"usage"')) continue;
      let e;
      try { e = JSON.parse(line); } catch { continue; }
      const m = e.message || {};
      if (!m.usage || !m.model || m.model.startsWith('<') || seen.has(m.id) || !(Date.parse(e.timestamp) / 1000 >= since)) continue;
      seen.add(m.id); // one reply is written on several lines
      const u = m.usage;
      // what was newly read and written; re-reading cached context would dwarf everything else
      add(projectOf(e.cwd), 'claude', m.model, (u.input_tokens || 0) + (u.cache_creation_input_tokens || 0) + (u.output_tokens || 0));
    }
  }
  for (const file of files(path.join(mainDir('codex'), 'sessions'), since)) {
    const stream = lines(file);
    if (!stream) continue;
    let model = '?';
    let project = 'unknown';
    let last;
    for await (const line of stream) {
      if (!line.includes('"session_meta"') && !line.includes('"turn_context"') && !line.includes('"token_count"')) continue;
      let e;
      try { e = JSON.parse(line); } catch { continue; }
      if (e.type === 'session_meta') { project = projectOf(e.payload?.cwd); continue; }
      if (e.type === 'turn_context') { model = e.payload?.model || model; continue; }
      const u = e.payload?.info?.last_token_usage;
      const total = e.payload?.info?.total_token_usage?.total_tokens;
      if (!u || (total != null && total === last) || !(Date.parse(e.timestamp) / 1000 >= since)) continue;
      last = total;
      add(project, 'codex', model, (u.input_tokens || 0) - (u.cached_input_tokens || 0) + (u.output_tokens || 0));
    }
  }
  return { projects, models };
}

export async function refresh() {
  const found = await collect();
  writeJson(saved(), { t: now(), ...found });
  return found;
}

export const tokens = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(n >= 1e7 ? 0 : 1)}M` : n >= 1e3 ? `${Math.round(n / 1e3)}k` : String(Math.round(n)));
const money = (usd) => `$${usd.toFixed(usd >= 100 ? 0 : 2)}`;

/** The same figures for every screen: a row for each of the busiest projects, then the cost of each account. */
export function summary(data = readJson(saved(), null), cost = costs(), label = (a) => a) {
  const busiest = Object.entries(data?.projects ?? {}).map(([name, p]) => ({ name, ...p, all: p.claude + p.codex })).sort((a, b) => b.all - a.all);
  const projects = busiest.slice(0, 8).map((p) => ({
    title: p.name,
    sub: [p.claude ? `Claude ${tokens(p.claude)}` : '', p.codex ? `ChatGPT ${tokens(p.codex)}` : '', cost.project[p.name] ? `about ${money(cost.project[p.name])}` : ''].filter(Boolean).join('  ·  '),
  }));
  const accounts = Object.entries(cost.account).sort((a, b) => b[1] - a[1]).map(([name, usd]) => ({ title: `Claude ${label(name)}`, sub: `about ${money(usd)} at API prices` }));
  return { ready: Boolean(data), total: tokens(busiest.reduce((a, p) => a + p.all, 0)), projects, accounts };
}

/** Reading a week of files takes a while: it is done in its own process, at most every quarter hour. */
export function refreshBehind(t = now()) {
  if (t - (readJson(saved(), {}).t ?? 0) < 900) return;
  const lock = path.join(stateDir(), 'counting');
  try { if (Date.now() - statSync(lock).mtimeMs < 120000) return; } catch { /* none running */ }
  mkdirSync(stateDir(), { recursive: true });
  writeFileSync(lock, '');
  const child = spawn(process.execPath, [fileURLToPath(new URL('../bin/limitrelay.js', import.meta.url)), 'usage', '--refresh'], { stdio: 'ignore', detached: true, windowsHide: true });
  child.on('error', () => {});
  child.unref();
}

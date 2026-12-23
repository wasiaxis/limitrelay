import path from 'node:path';
import { current, selected } from './accounts.js';
import { now, readJson, stateDir, writeJson } from './core.js';
import { track } from './insights.js';
import * as antigravity from './providers/antigravity.js';
import * as claude from './providers/claude.js';
import * as codex from './providers/codex.js';
import * as deepseek from './providers/deepseek.js';

export const providers = { claude, codex, antigravity, deepseek };

/** Every account of every tool. `maxAge` lets the bar reuse a recent answer instead of asking the tools again. */
export async function readAll(only, maxAge = 0) {
  const cache = path.join(stateDir(), 'rows.json');
  const saved = maxAge ? readJson(cache, null) : null;
  let rows = saved && now() - saved.t < maxAge ? saved.rows : null;
  if (!rows) {
    const list = Object.entries(providers).filter(([n]) => !only || n === only);
    rows = (await Promise.all(list.map(([, p]) => p.read()))).flat();
    if (!only) writeJson(cache, { t: now(), rows });
  }
  rows = rows.filter((r) => !only || r.provider === only).map((r) => {
    if (!r.account) return { ...r, active: true };
    const many = rows.filter((o) => o.provider === r.provider).length > 1;
    return { ...r, label: many ? r.account : '', active: r.account === current(r.provider), selected: r.account === selected(r.provider) };
  });
  return track(rows);
}

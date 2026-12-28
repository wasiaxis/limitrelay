import { spawn } from 'node:child_process';
import { mkdirSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { current, label as title, selected } from './accounts.js';
import { now, readJson, stateDir, writeJson } from './core.js';
import { track } from './insights.js';
import { turned } from './live.js';
import { label as given } from './profiles.js';
import * as antigravity from './providers/antigravity.js';
import * as claude from './providers/claude.js';
import * as codex from './providers/codex.js';
import * as copilot from './providers/copilot.js';
import * as deepseek from './providers/deepseek.js';

export const providers = { claude, codex, antigravity, copilot, deepseek };

const cacheFile = () => path.join(stateDir(), 'rows.json');

// `called` is the name an only account was given; `label` tells several apart, and is part of what a card is known by
function decorate(rows, only) {
  return track(rows.filter((r) => !only || r.provider === only).map((r) => {
    // accounts share their chats, so with several these files do not say whose they were
    if (r.provider === 'codex' && rows.filter((o) => o.provider === 'codex').length === 1) r = { ...r, used: codex.lastUsed(r.account) || null };
    if (!r.account) return { ...r, called: given(r.provider, 'main'), active: true };
    const many = rows.filter((o) => o.provider === r.provider).length > 1;
    const shown = title(r.provider, r.account);
    return { ...r, label: many ? shown : '', called: many || shown === 'main' ? '' : shown, active: r.account === current(r.provider), selected: r.account === selected(r.provider) };
  }));
}

/** A tool that misses one answer keeps its last figures for an hour, so the panel does not blank. */
export const keepLast = (rows, before) => rows.map((r) => {
  if (Object.keys(r.windows).length || !r.note) return r;
  const old = before.find((o) => o.provider === r.provider && o.account === r.account && o.t && now() - o.t < 3600 && Object.keys(o.windows).length);
  return old ?? r;
});

/** Every account of every tool. `maxAge` reuses a recent answer instead of asking the tools again. */
export async function readAll(only, maxAge = 0) {
  const saved = maxAge ? readJson(cacheFile(), null) : null;
  let rows = saved && now() - saved.t < maxAge && !turned(saved.rows, saved.t) ? saved.rows : null;
  if (!rows) {
    const list = Object.entries(providers).filter(([n]) => !only || n === only);
    const before = readJson(cacheFile(), null);
    // Antigravity takes seconds: what the others say is shown without waiting for it
    let sofar = before?.rows ?? [];
    rows = (await Promise.all(list.map(async ([n, p]) => {
      const got = keepLast(await p.read(), before?.rows ?? []);
      const figures = (all) => JSON.stringify(all.filter((r) => r.provider === n).map((r) => [r.account, r.label, r.windows]));
      if (!only && before && figures(got) !== figures(sofar)) {
        sofar = [...sofar.filter((r) => r.provider !== n), ...got];
        writeJson(cacheFile(), { t: before.t, rows: sofar });
      }
      return got;
    }))).flat();
    if (!only) writeJson(cacheFile(), { t: now(), rows });
  }
  return decorate(rows, only);
}

/** Asks every account of every AI now, also those no chat is using. */
export async function refreshAll(maxAge = 15) {
  mkdirSync(stateDir(), { recursive: true });
  writeFileSync(path.join(stateDir(), 'asked-all'), ''); // when it was last asked for
  const [rows] = await Promise.all([readAll(), claude.askIdle(maxAge)]);
  return [...claudeRows(rows), ...rows.filter((r) => r.provider !== 'claude')];
}
const claudeRows = (rows) => { const fresh = decorate([...claude.read(), ...rows.filter((r) => r.provider !== 'claude')]); return fresh.filter((r) => r.provider === 'claude'); };

/** Asks one quick tool again and puts its answer among the others. */
export async function refreshOne(tool) {
  const got = await providers[tool].read();
  const saved = readJson(cacheFile(), null);
  if (saved) writeJson(cacheFile(), { t: saved.t, rows: [...saved.rows.filter((r) => r.provider !== tool), ...keepLast(got, saved.rows)] });
}

// asking Antigravity takes seconds: do it in a separate process, never while something waits to be drawn
export function refreshBehind(tool) {
  const lock = path.join(stateDir(), tool ? `refreshing-${tool}` : 'refreshing');
  try { if (Date.now() - statSync(lock).mtimeMs < (tool ? 5000 : 20000)) return; } catch { /* none running */ }
  mkdirSync(stateDir(), { recursive: true });
  writeFileSync(lock, '');
  const child = spawn(process.execPath, [fileURLToPath(new URL('../bin/limitrelay.js', import.meta.url)), 'refresh', ...(tool ? [tool] : ['--quiet'])], { stdio: 'ignore', detached: true, windowsHide: true });
  child.on('error', () => {});
  child.unref();
}

/** Answers at once: Claude's reading is a local file, the others come from the last refresh. */
export function readNow(maxAge = 30) {
  const saved = readJson(cacheFile(), null);
  if (!saved || now() - saved.t >= maxAge || turned(saved.rows, saved.t)) refreshBehind();
  // a Codex chat is at work: ask Codex alone, which is quick
  else if (saved.rows.some((r) => r.provider === 'codex' && r.t && codex.used(r.account) > r.t)) refreshBehind('codex');
  // an open Antigravity chat stores its own figures as it goes
  const chat = readJson(path.join(stateDir(), 'antigravity.json'), null);
  const rows = (saved?.rows ?? []).map((r) => {
    const later = r.provider === 'antigravity' && chat?.rows?.find((c) => c.label === r.label && c.t > (r.t ?? 0));
    return later ? { ...later, models: later.models || r.models } : r;
  });
  return decorate([...claude.read(), ...rows.filter((r) => r.provider !== 'claude')]);
}

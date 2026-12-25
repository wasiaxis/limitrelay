// When something shown on screen must be drawn again: the next reset, and the files readings are written to.
import { readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { now, stateDir } from './core.js';

const FIGURES = /^(claude.*|rows|antigravity|copilot|accounts|profiles)\.json$/;
const resets = (rows) => (rows ?? []).flatMap((r) => Object.values(r?.windows ?? {})).map((w) => w?.resets).filter(Boolean);

/** The moment the next limit starts again, in seconds. */
export const turn = (rows, t = now()) => resets(rows).filter((at) => at >= t).sort((a, b) => a - b)[0] ?? null;

/** A limit has started again since these were read at `since`: the figures are of a window that is over. */
export const turned = (rows, since, t = now()) => resets(rows).some((at) => at >= since && at < t);

/** Changes whenever any window, project or terminal stores a new reading. */
export function stamp(dir = stateDir()) {
  try {
    return readdirSync(dir).filter((n) => FIGURES.test(n)).sort().map((n) => `${n}${statSync(path.join(dir, n), { throwIfNoEntry: false })?.mtimeMs ?? ''}`).join();
  } catch { return ''; }
}

/** Waits up to `seconds`, less when a reading changes or a limit starts again. `from` is the stamp of what is shown. */
export async function news(seconds, at, from = stamp()) {
  const end = now() + seconds;
  while (now() < end && stamp() === from && !(at && now() > at)) await new Promise((r) => setTimeout(r, 250));
}

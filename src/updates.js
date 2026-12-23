// Is there a newer LimitRelay? Asked every hour and when the widget starts, in the background. Set `updates` to off to never ask.
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config, now, readJson, stateDir, writeJson } from './core.js';
import { notify } from './insights.js';

export const VERSION = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;
const file = () => path.join(stateDir(), 'update.json');
const EVERY = 3600;
const RETRY = 15 * 60; // when GitHub could not be asked
const newer = (v) => Boolean(v) && v.localeCompare(VERSION, undefined, { numeric: true }) > 0;

/** The newest release's checksum file names its version: no API, no account, nothing about you is sent. */
export async function latest() {
  try {
    const res = await fetch('https://github.com/wasiaxis/limitrelay/releases/latest/download/SHA256SUMS', { signal: AbortSignal.timeout(10000) });
    return /limitrelay-(\d+\.\d+\.\d+)\.tar\.gz/.exec(await res.text())?.[1] ?? null;
  } catch { return null; }
}

export async function check(ask = latest) {
  const found = await ask();
  const told = readJson(file(), {}).told;
  if (newer(found) && found !== told && config().notify) notify(`LimitRelay ${found} is out. Run: limitrelay update`);
  writeJson(file(), { t: found ? now() : now() - EVERY + RETRY, latest: found ?? readJson(file(), {}).latest ?? null, told: newer(found) ? found : told });
}

/** The newer version, if the last check found one. */
export function available() {
  if (config().updates === 'off') return null;
  const v = readJson(file(), {}).latest;
  return newer(v) ? v : null;
}

export function checkBehind(atOnce = false) {
  if (config().updates === 'off' || process.env.LIMITRELAY_NO_UPDATE_CHECK) return;
  const saved = readJson(file(), {});
  if (!atOnce && saved.t && now() - saved.t < EVERY) return;
  writeJson(file(), { ...saved, t: now() }); // so that only one window asks
  const child = spawn(process.execPath, [fileURLToPath(new URL('../bin/limitrelay.js', import.meta.url)), 'update-check'], { stdio: 'ignore', detached: true, windowsHide: true });
  child.on('error', () => {});
  child.unref();
}

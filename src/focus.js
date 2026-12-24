// A focus timer: 25 minutes of work, then a 5 minute break. A small process of its own waits for the end,
// so the note arrives whether or not the widget is open.
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { now, readJson, stateDir, writeJson } from './core.js';
import { notify, ring } from './insights.js';

export const FOCUS = 25;
export const BREAK = 5;
const file = () => path.join(stateDir(), 'focus.json');

const alarm = (text) => { notify(text); ring(); };

/** The running or paused timer, or null. */
export function status(t = now()) {
  const s = readJson(file(), null);
  if (s?.paused > 0) return { mode: s.mode, paused: true, left: s.paused };
  return s?.until > t ? { mode: s.mode, paused: false, until: s.until, left: s.until - t } : null;
}

export const clockLeft = (seconds) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

function waiter(until) {
  const child = spawn(process.execPath, [fileURLToPath(new URL('../bin/limitrelay.js', import.meta.url)), 'focus', '--wait', String(until)], { stdio: 'ignore', detached: true, windowsHide: true });
  child.on('error', () => {});
  child.unref();
}

export function start(mode = 'focus', minutes = mode === 'break' ? BREAK : FOCUS, { wait = waiter, t = now() } = {}) {
  const n = Number(minutes);
  if (!(n >= 1 && n <= 180)) throw new Error('give the minutes, from 1 to 180');
  const until = Math.round(t + n * 60);
  writeJson(file(), { mode, until });
  wait(until);
  return `${mode === 'break' ? 'Break' : 'Focus'} for ${n} minutes.`;
}

export function pause(t = now()) {
  const s = status(t);
  if (!s || s.paused) return 'No timer is running.';
  writeJson(file(), { mode: s.mode, paused: Math.ceil(s.left) });
  return `Paused with ${clockLeft(s.left)} left.`;
}

export function resume({ wait = waiter, t = now() } = {}) {
  const s = status(t);
  if (!s?.paused) return 'No timer is paused.';
  const until = Math.round(t + s.left);
  writeJson(file(), { mode: s.mode, until });
  wait(until);
  return `Going again: ${clockLeft(s.left)} left.`;
}

/** More time on the timer that is running or paused. */
export function more(minutes = 5, { wait = waiter, t = now() } = {}) {
  const n = Number(minutes);
  if (!(n >= 1 && n <= 180)) throw new Error('give the minutes, from 1 to 180');
  const s = status(t);
  if (!s) return 'No timer is running.';
  if (s.paused) writeJson(file(), { mode: s.mode, paused: s.left + n * 60 });
  else {
    writeJson(file(), { mode: s.mode, until: s.until + n * 60 });
    wait(s.until + n * 60);
  }
  return `Added ${n} minutes.`;
}

export function stop() {
  const running = status();
  writeJson(file(), {});
  return running ? 'Timer stopped.' : 'No timer was running.';
}

/** The end of one timer: says so, and a focus goes on to its break. A stopped or replaced timer says nothing. */
export function finish(until, { say = alarm, wait = waiter, t = now() } = {}) {
  const s = readJson(file(), null);
  if (s?.until !== Number(until)) return false;
  writeJson(file(), {});
  if (s.mode === 'break') say('Break over. Ready for the next one?');
  else {
    start('break', BREAK, { wait, t });
    say(`Focus done. Take ${BREAK} minutes.`);
  }
  return true;
}

export async function waitFor(until) {
  // compared with the clock each time, so a computer that slept is not late
  while (now() < Number(until)) await new Promise((r) => setTimeout(r, Math.min(15000, (Number(until) - now()) * 1000 + 50)));
  finish(until);
}

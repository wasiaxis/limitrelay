// What the numbers mean: when a window will fill at the current pace, and a desktop note when it nearly has.
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { config, current, now, readJson, stateDir, writeJson } from './core.js';

/** When the window reaches 100% at the pace of the last hour, if that is before it resets. */
export function forecast(samples, resets, t = now()) {
  const hour = samples.filter(([at]) => t - at <= 3600);
  // a leap between two readings is an old figure catching up, not a pace: count from after it
  const recent = hour.slice(Math.max(0, hour.findLastIndex((s, i) => i && s[1] - hour[i - 1][1] >= 10 && s[0] - hour[i - 1][0] <= 120)));
  if (recent.length < 2) return null;
  const [t0, p0] = recent[0];
  const [t1, p1] = recent[recent.length - 1];
  if (t1 - t0 < 300 || p1 - p0 < 2 || p1 >= 100) return null;
  const full = t1 + ((100 - p1) * (t1 - t0)) / (p1 - p0);
  // an hour of work says nothing about days from now
  return (!resets || full < resets) && full - t <= 5 * 3600 ? Math.round(full) : null;
}

/** How far through a weekly or monthly window we are, in percent; null for a short one or an unknown end. */
export function through(window, resets, t = now()) {
  if (!resets || resets <= t || (window !== 'seven_day' && window !== 'month')) return null;
  let start = resets - 7 * 86400;
  if (window === 'month') {
    const d = new Date(resets * 1000);
    d.setUTCMonth(d.getUTCMonth() - 1);
    start = d.getTime() / 1000;
  }
  return Math.min(100, Math.max(0, (100 * (t - start)) / (resets - start)));
}

/** When a long window reaches 100% at the pace it has had since it began, if that is before it resets. */
export function pace(window, pct, resets, t = now()) {
  const gone = through(window, resets, t);
  // a day in, and a tenth used: less than that says too little about the rest
  if (gone === null || pct < 10 || pct >= 100) return null;
  const elapsed = (gone / 100) * (window === 'month' ? 30 : 7) * 86400;
  if (elapsed < 86400) return null;
  const full = t + ((100 - pct) * elapsed) / pct;
  return full < resets ? Math.round(full) : null;
}

/** An alarm you can hear, with the system's own sound. Notes alone are silent, or easy to miss. */
export function ring() {
  if (process.env.LIMITRELAY_NO_NOTIFY || config().sound === false) return;
  const [cmd, args] = {
    darwin: ['/bin/sh', ['-c', 'for n in 1 2 3; do /usr/bin/afplay /System/Library/Sounds/Glass.aiff; done']],
    linux: ['/bin/sh', ['-c', 'f=/usr/share/sounds/freedesktop/stereo/alarm-clock-elapsed.oga; paplay "$f" 2>/dev/null || pw-play "$f" 2>/dev/null || canberra-gtk-play -i alarm-clock-elapsed']],
    win32: ['powershell', ['-NoProfile', '-Command', "$p = New-Object System.Media.SoundPlayer (Join-Path $env:WINDIR 'Media\\Alarm01.wav'); $p.PlaySync()"]],
  }[process.platform] ?? [];
  if (!cmd) return;
  const child = spawn(cmd, args, { stdio: 'ignore', detached: true, windowsHide: true });
  child.on('error', () => {});
  child.unref();
}

const ICON = fileURLToPath(new URL('./icon.png', import.meta.url));

export function notify(text) {
  if (process.env.LIMITRELAY_NO_NOTIFY) return;
  const q = JSON.stringify(text);
  const cmd = {
    darwin: ['osascript', ['-e', `display notification ${q} with title "LimitRelay"`]],
    linux: ['notify-send', ['-i', ICON, 'LimitRelay', text]],
    win32: ['powershell', ['-NoProfile', '-Command', `Add-Type -AssemblyName System.Windows.Forms; $n = New-Object System.Windows.Forms.NotifyIcon; $n.Icon = [System.Drawing.Icon]::FromHandle((New-Object System.Drawing.Bitmap '${ICON.replace(/'/g, "''")}').GetHicon()); $n.Visible = $true; $n.ShowBalloonTip(5000, 'LimitRelay', '${text.replace(/'/g, "''")}', 'Info'); Start-Sleep 6; $n.Dispose()`]],
  }[process.platform];
  if (!cmd) return;
  const child = spawn(cmd[0], cmd[1], { stdio: 'ignore', detached: true, windowsHide: true });
  child.on('error', () => {});
  child.unref();
}

const TAGS = { five_hour: '5-hour', seven_day: 'weekly', month: 'monthly' };

/** Keeps the highest reading of each of the last 24 hours, for the dashboard's chart. */
export function hourly(hours, pct, t) {
  const slot = Math.floor(t / 3600);
  const kept = Object.fromEntries(Object.entries(hours ?? {}).filter(([h]) => slot - h < 24));
  kept[slot] = Math.max(kept[slot] ?? 0, pct);
  return kept;
}
/** The highest reading of each of the last 8 days, for the weekly report. */
export function daily(days, pct, t) {
  const slot = Math.floor(t / 86400);
  const kept = Object.fromEntries(Object.entries(days ?? {}).filter(([d]) => slot - d < 8));
  kept[slot] = Math.max(kept[slot] ?? 0, pct);
  return kept;
}

/** Tells a web address you chose that a limit is free again. Off unless `webhook` is set. */
export function hook(url, body) {
  if (!url) return;
  fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(5000) }).catch(() => {});
}

const day = (hours, t) => Array.from({ length: 24 }, (_, i) => hours?.[Math.floor(t / 3600) - 23 + i] ?? null);
const week = (days, t) => Array.from({ length: 7 }, (_, i) => days?.[Math.floor(t / 86400) - 6 + i] ?? null);

/** For the alert: another account of the same AI with much more room, when the one in use runs high. */
export function roomElsewhere(rows, row, pct) {
  if (!row.selected) return '';
  const used = (r) => Math.max(...Object.values(r.windows ?? {}).map((w) => current(w)?.pct ?? 0));
  const other = rows.filter((r) => r !== row && r.provider === row.provider && r.account && Object.keys(r.windows ?? {}).length).sort((a, b) => used(a) - used(b))[0];
  return other && pct - used(other) >= 20 ? `. ${other.label || other.account} has room: limitrelay use ${row.provider} ${other.account}` : '';
}

/** Adds `full` (forecast) to each window, and tells the user once when one crosses warn/crit or empties again. */
export function track(rows) {
  const file = path.join(stateDir(), 'history.json');
  const history = readJson(file, {});
  const { warn, crit, notify: on, webhook } = config();
  let changed = false;
  const out = rows.map((r) => {
    const windows = {};
    let chart = null;
    let weekly = null;
    for (const [k, w] of Object.entries(r.windows ?? {})) {
      const c = current(w);
      const key = `${r.provider}|${r.account ?? r.label}|${k}`;
      const h = (history[key] ??= { samples: [], level: 0 });
      const last = h.samples[h.samples.length - 1];
      if (r.t && (!last || r.t - last[0] >= 60)) {
        if (last && c.pct < last[1]) h.samples = []; // the window reset
        h.samples = [...h.samples, [r.t, c.pct]].filter(([at]) => r.t - at <= 7200);
        h.hours = hourly(h.hours, c.pct, r.t);
        h.days = daily(h.days, c.pct, r.t);
        changed = true;
      }
      const level = c.pct >= crit ? 2 : c.pct >= warn ? 1 : 0;
      if (level !== h.level) {
        const who = `${r.provider}${r.label ? ` ${r.label}` : ''} ${TAGS[k]}`;
        if (on && level > h.level) notify(`${who} limit at ${Math.round(c.pct)}%${roomElsewhere(rows, r, c.pct)}`);
        else if (on && h.level === 2 && level === 0) notify(`${who} limit has reset`);
        if (level === 2) h.hits = [...(h.hits ?? []), now()].slice(-50);
        if (h.level === 2 && level === 0) hook(webhook, { text: `${who} limit has reset`, content: `${who} limit has reset` }); // Slack reads text, Discord content
        h.level = level;
        changed = true;
      }
      windows[k] = { ...w, full: forecast(h.samples, c.resets) ?? pace(k, c.pct, c.resets) };
      // the shortest limit a tool has is the one its chart follows
      if (k === 'five_hour' || !chart) { chart = day(h.hours, now()); weekly = week(h.days, now()); }
    }
    return { ...r, windows, ...(chart ? { day: chart, week: weekly } : {}) };
  });
  if (changed) writeJson(file, history);
  return out;
}

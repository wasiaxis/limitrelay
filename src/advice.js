// "Which AI should I use now?" and the week in review.
import path from 'node:path';
import { config, current, now, readJson, stateDir } from './core.js';
import { alert, meter, name, spark, until, when } from './render.js';

const TAGS = { five_hour: '5-hour', seven_day: 'weekly', month: 'monthly' };

/** Most room first. Among equals, the one whose week starts again soonest: unused room there would be lost. */
export function rank(rows, t = now()) {
  return rows.filter((r) => r.active !== false).map((r) => {
    const each = Object.entries(r.windows ?? {}).map(([k, w]) => ({ k, ...current(w) }));
    if (!each.length) return null;
    const tight = each.reduce((a, b) => (b.pct > a.pct ? b : a));
    const week = each.find((w) => w.k === 'seven_day');
    return { row: r, left: Math.round(100 - tight.pct), tight, lapses: week?.resets ? week.resets - t : Infinity };
  }).filter(Boolean).sort((a, b) => b.left - a.left || a.lapses - b.lapses);
}

export function best(rows) {
  const list = rank(rows);
  if (!list.length) return 'No AI has reported a limit yet. Chat once, then ask again.';
  const [first] = list;
  if (first.left <= 0) {
    const soon = list.filter((x) => x.tight.resets).sort((a, b) => a.tight.resets - b.tight.resets)[0];
    return soon ? `Every AI is used up. ${name(soon.row)} comes back first, in ${until(soon.tight.resets)}.` : 'Every AI is used up.';
  }
  return [`Use ${name(first.row)}: ${first.left}% left${first.tight.resets ? `, its ${TAGS[first.tight.k]} limit starts again ${when(first.tight.resets, first.tight.k !== 'five_hour')}` : ''}.`,
    '', ...list.map((x, i) => `  ${i + 1}. ${name(x.row).padEnd(24)}${meter(100 - x.left, 16).join('')}  ${String(x.left).padStart(3)}% left  (${TAGS[x.tight.k]})`)].join('\n');
}

/** 0 when the tool has room now; else when its used-up limits have all started again; null if it did not say. */
export function blockedUntil(rows, tool, account, t = now()) {
  const { cap5h, capweek } = config();
  const row = rows.find((r) => r.provider === tool && (r.account ?? 'main') === account);
  const full = Object.entries(row?.windows ?? {}).filter(([k, w]) => current(w)?.pct >= (k === 'five_hour' ? cap5h : capweek) && !(w.resets && w.resets <= t));
  if (!full.length) return 0;
  return full.every(([, w]) => w.resets) ? Math.max(...full.map(([, w]) => w.resets)) : null;
}

/** One short line for a tmux bar, a shell prompt or an agent: what is left of each AI's tightest limit. */
export function line(rows, { resets = false } = {}, t = now()) {
  return rank(rows, t).sort((a, b) => a.row.provider.localeCompare(b.row.provider))
    .map((x) => `${name(x.row)} ${x.left}%${resets && x.tight.resets ? ` (${TAGS[x.tight.k]} resets in ${until(x.tight.resets)})` : ''}`).join(resets ? '\n' : ' · ');
}

/** The installed AI to start now: most room first, then the user's order for those that report no limit. */
export function pick(rows, installed, order) {
  const best = rank(rows).find((x) => x.left > 0 && installed.includes(x.row.provider));
  return best?.row.provider ?? order.find((t) => installed.includes(t) && !rows.some((r) => r.provider === t && Object.keys(r.windows).length)) ?? null;
}

/** For scripts: is this tool still under `max` percent used? 0 yes, 1 no, 2 it has not said. */
export function check(rows, tool, max) {
  const limit = max === undefined || max === '' ? null : Number(max);
  if (limit !== null && !(limit > 0 && limit <= 100)) throw new Error('give a number from 1 to 100');
  const row = rows.find((r) => r.provider === tool && r.active !== false);
  const each = Object.entries(row?.windows ?? {}).map(([k, w]) => ({ k, pct: current(w)?.pct, cap: limit ?? (k === 'five_hour' ? config().cap5h : config().capweek) })).filter((w) => w.pct != null);
  if (!each.length) return { code: 2, text: `${tool || 'that tool'} has not reported a limit` };
  const over = each.find((w) => w.pct >= w.cap);
  const worst = over ?? each.reduce((a, b) => (b.cap - b.pct < a.cap - a.pct ? b : a));
  return { code: over ? 1 : 0, text: `${name(row)} ${TAGS[worst.k]} limit ${Math.round(worst.pct)}% used, ${over ? 'at or over' : 'under'} ${worst.cap}%` };
}

/** A weekly limit being spent faster than the week passes. */
export function paces(rows, t = now()) {
  return rows.filter((r) => r.active !== false).flatMap((r) => {
    const w = r.windows?.seven_day;
    if (!w?.resets || w.resets <= t) return [];
    const gone = 100 * (1 - (w.resets - t) / (7 * 86400));
    if (gone < 10 || gone > 95 || w.pct - gone < 15) return [];
    return [`${alert()} ${name(r)}: ${Math.round(w.pct)}% of the week used with ${Math.round(gone)}% of it gone`];
  });
}

/** Seven days of peaks and how often each limit ran high, from what this computer has seen. */
export function report(t = now()) {
  const history = readJson(path.join(stateDir(), 'history.json'), {});
  const today = Math.floor(t / 86400);
  const rows = Object.entries(history).map(([key, h]) => {
    const [provider, account, window] = key.split('|');
    const days = Array.from({ length: 7 }, (_, i) => h.days?.[today - 6 + i] ?? null);
    const hits = (h.hits ?? []).filter((at) => t - at < 7 * 86400).length;
    const seen = days.filter((d) => d != null);
    return seen.length ? { title: name({ provider, label: account && account !== 'main' ? account : '' }), window: TAGS[window] ?? window, days, hits, peak: Math.max(...seen), total: seen.reduce((a, b) => a + b, 0) } : null;
  }).filter(Boolean);
  if (!rows.length) return 'Nothing to report yet: the week fills in as you use your AIs.';
  const busiest = rows.filter((r) => r.window === '5-hour').sort((a, b) => b.total - a.total)[0];
  const top = Math.max(22, ...rows.map((r) => r.title.length + 2));
  return ['Your last 7 days (oldest first, highest reading of each day)', '',
    ...rows.map((r) => `  ${r.title.padEnd(top)}${r.window.padEnd(8)}${spark(r.days)}  peak ${String(Math.round(r.peak)).padStart(3)}%  ran high ${r.hits}×`),
    '', ...(busiest ? [`Used most: ${busiest.title}`] : []), `"Ran high" means it passed ${config().crit}%.`].join('\n');
}

import { config, current, now, SUPPORT } from './core.js';
import { tip } from './ui.js';
import { available } from './updates.js';

const NAMES = { claude: 'Claude', codex: 'Codex', antigravity: 'Antigravity', deepseek: 'DeepSeek' };
const colour = () => process.env.NO_COLOR === undefined && (process.stdout.isTTY || process.env.FORCE_COLOR);
const paint = (code, text) => (colour() ? `\x1b[${code}m${text}\x1b[0m` : text);
export const THEMES = { default: [32, 33, 31], mono: [39, 1, 7], colorblind: [34, 33, 35], neon: [96, 95, 91] };
const shade = (pct) => {
  const { theme, warn, crit } = config();
  return (THEMES[theme] ?? THEMES.default)[pct >= crit ? 2 : pct >= warn ? 1 : 0];
};

export function when(ts, date) {
  if (!ts) return '';
  const d = new Date(ts * 1000);
  const time = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).replace(' ', '').toLowerCase();
  return date ? `${d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }).replace(',', '')} ${time}` : time;
}

/** The same meter everywhere: table, panel, status line. Plain blocks draw alike on macOS, Linux and Windows. */
export function meter(pct, width) {
  const full = Math.max(pct > 0 ? 1 : 0, Math.min(width, Math.round((pct / 100) * width)));
  return [ '█'.repeat(full), '░'.repeat(width - full) ];
}

const SPARK = '▁▂▃▄▅▆▇█';
/** Hourly readings, oldest first; an hour with no reading shows as a dot. */
export const spark = (values) => values.map((v) => (v == null ? '·' : SPARK[Math.min(7, Math.floor(v / 12.5))])).join('');

/** "2h 5m", "3d 4h": how long until a time. */
export function until(ts, t = now()) {
  const m = Math.max(0, Math.round((ts - t) / 60));
  return m >= 1440 ? `${Math.floor(m / 1440)}d ${Math.floor((m % 1440) / 60)}h` : m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}m`;
}

export const name = (r) => `${NAMES[r.provider] ?? r.provider} ${r.label}`.trim();
const TAGS = [['five_hour', '5-hour'], ['seven_day', 'weekly']];

/** The two figures worth knowing before starting: where there is most room, and what frees up next. */
export function summary(rows) {
  const open = rows.filter((r) => r.active !== false).map((r) => ({ r, each: TAGS.map(([k, tag]) => ({ tag, ...current(r.windows?.[k]) })).filter((w) => w.pct != null) })).filter((x) => x.each.length);
  if (!open.length) return [];
  const room = open.map(({ r, each }) => [name(r), 100 - Math.max(...each.map((w) => w.pct))]).sort((a, b) => b[1] - a[1])[0];
  const reset = open.flatMap(({ r, each }) => each.filter((w) => w.resets && w.pct > 0).map((w) => [`${name(r)} ${w.tag}`, w.resets])).sort((a, b) => a[1] - b[1])[0];
  return [`Most room now: ${room[0]} (${Math.round(room[1])}% left)`, ...(reset ? [`Next reset: ${reset[0]} in ${until(reset[1])}`] : [])];
}

function line(r, k, tag, cols) {
  const c = current(r.windows?.[k]);
  if (!c) return null;
  const [full, rest] = meter(c.pct, Math.max(10, Math.min(28, cols - 52)));
  const pct = Math.round(c.pct);
  const left = cols >= 72 ? paint(2, `${String(100 - pct).padStart(3)}% left  `) : '';
  const date = k === 'seven_day';
  const reset = c.resets ? `↻ ${when(c.resets, date)}${cols >= 90 ? ` (in ${until(c.resets)})` : ''}` : 'not started';
  return `  ${paint(2, tag)}  ${paint(shade(c.pct), full)}${paint(2, rest)} ${paint(shade(c.pct), `${String(pct).padStart(3)}%`)}  ${left}${paint(2, reset)}`;
}

/** The dashboard: one block per tool or account. */
export function table(rows, cols = process.stdout.columns || 90) {
  if (!rows.length) return 'No supported AI tool found (claude, codex, agy).';
  const many = (r) => rows.some((o) => o !== r && o.provider === r.provider && o.account !== r.account);
  const out = [`${paint('1;36', 'LimitRelay')} ${paint(2, '· your AI coding limits')}  ${paint(2, 'by')} ${paint('1;35', 'WasiAxis')}`];
  for (const r of rows) {
    const age = r.t && now() - r.t > 120 ? paint(33, `  ${Math.round((now() - r.t) / 60)} min old`) : '';
    out.push('', `${paint(1, name(r))}${r.active && r.account && many(r) ? ' ●' : ''}${age}`);
    if (r.note) out.push(`  ${paint(2, r.note)}`);
    else out.push(...TAGS.map(([k, tag]) => line(r, k, tag, cols)).filter(Boolean));
    if (r.day?.filter((v) => v != null).length >= 3) out.push(`  ${paint(2, 'last 24h')}  ${paint(36, spark(r.day))}  ${paint(2, '5-hour use, hour by hour')}`);
  }
  const facts = summary(rows);
  if (facts.length) out.push('', ...(facts.join('   ·   ').length < cols ? [facts.join('   ·   ')] : facts).map((t) => paint(36, t)));
  const v = available();
  return [...out, ...warnings(rows).map((w) => paint(33, w)), ...(v ? [paint('1;32', `⬆ LimitRelay ${v} is out · run: limitrelay update`)] : [])].join('\n');
}

/** "At this pace" warnings, one per window that will fill before it resets. */
export function warnings(rows) {
  return rows.flatMap((r) => Object.entries(r.windows ?? {}).filter(([, w]) => w.full > now())
    .map(([k, w]) => `⚠ ${name(r)} ${k === 'five_hour' ? '5-hour' : 'weekly'} limit full around ${when(w.full, w.full - now() > 86400)} at this pace`));
}

// joins coloured pieces while they fit the width
function fit(parts, cols, gap) {
  let out = '';
  let width = 0;
  for (const [plain, painted] of parts) {
    const add = (width ? gap.length : 0) + plain.length;
    if (width + add > cols - 1) break;
    out += (width ? `\x1b[2m${gap}\x1b[0m` : '') + painted;
    width += add;
  }
  return out;
}

const ansi = (code, text) => `\x1b[${code}m${text}\x1b[0m`;
const link = (url, text) => `\x1b]8;;${url}\x07${text}\x1b]8;;\x07`; // terminals without links just show the text

/** The two panel lines shown under a running CLI. */
export function bar(rows, tool, cols, keys = []) {
  const ordered = [...rows].filter((r) => r.active !== false || r.provider === tool).sort((a, b) => (b.provider === tool) - (a.provider === tool) || (b.active === true) - (a.active === true));
  const parts = [['LimitRelay', ansi('1;36', 'LimitRelay')]];
  for (const r of ordered) {
    const bits = [[name(r), ansi(1, name(r))]];
    for (const [k, tag] of [['five_hour', '5h'], ['seven_day', 'wk']]) {
      const c = current(r.windows?.[k]);
      if (!c) continue;
      const pct = `${Math.round(c.pct)}%`;
      const gauge = r.provider === tool && cols >= 90 ? `${meter(c.pct, 8).join('')} ` : '';
      const day = k === 'seven_day' && c.resets ? `${new Date(c.resets * 1000).toLocaleDateString('en-US', { weekday: 'short' })} ` : '';
      const reset = r.provider === tool && c.resets ? ` ↻${day}${when(c.resets)}` : '';
      bits.push([`${tag} ${gauge}${pct}${reset}`, `${ansi(2, tag)} ${ansi(shade(c.pct), gauge + pct)}${ansi(2, reset)}`]);
    }
    if (bits.length === 1) {
      if (!r.note || (r.provider !== 'deepseek' && r.provider !== tool)) continue;
      bits.push([r.note, ansi(2, r.note)]);
    }
    parts.push([bits.map((b) => b[0]).join(' '), bits.map((b) => b[1]).join(' ')]);
  }
  const warn = warnings(rows.filter((r) => r.active !== false))[0];
  const hint = keys.length ? 'Ctrl+] then a key: switch account or move your work to another AI' : 'Ctrl+] opens the LimitRelay menu';
  // every other ten seconds the hint gives way to a tip about something else LimitRelay can do
  const showTip = config().tips && Math.floor(Date.now() / 10000) % 4 === 3;
  const v = available();
  const second = warn ? `${warn} · Ctrl+] to move` : v ? `LimitRelay ${v} is out · run: limitrelay update` : showTip ? `Tip: ${tip()}` : hint;
  const left = second.slice(0, Math.max(cols - 1, 0));
  const brand = 'by WasiAxis · Ctrl+] ? support';
  const space = cols - 1 - left.length - brand.length;
  const right = space >= 3 ? `${' '.repeat(space)}${ansi(2, 'by ')}${link(SUPPORT.site, ansi('1;35', 'WasiAxis'))}${ansi(2, ' · Ctrl+] ? support')}` : '';
  return [fit(parts, cols, '  │  '), ansi(warn ? 33 : 2, left) + right];
}

const short = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${Math.round(n / 1e3)}k` : String(n));

export function modelTable(usage) {
  const names = [...new Set([...Object.keys(usage.five_hour), ...Object.keys(usage.seven_day)])]
    .sort((a, b) => (usage.seven_day[b]?.[3] || 0) - (usage.seven_day[a]?.[3] || 0));
  if (!names.length) return '  no figures found in session files on this computer for the last week (newer Codex keeps them in its own database)';
  const out = [`  ${'model'.padEnd(34)}${'window'.padEnd(8)}${'replies'.padStart(8)}${'input'.padStart(9)}${'cached'.padStart(9)}${'output'.padStart(9)}`];
  for (const m of names) {
    for (const [k, tag] of [['five_hour', '5h'], ['seven_day', 'week']]) {
      const v = usage[k][m] || [0, 0, 0, 0];
      out.push(`  ${(tag === '5h' ? m : '').padEnd(34)}${tag.padEnd(8)}${String(v[0]).padStart(8)}${v.slice(1).map((n) => short(n).padStart(9)).join('')}`);
    }
  }
  if (usage.skipped) out.push(`  ${usage.skipped} compressed session file(s) skipped: Node 22.15+ reads them`);
  return out.join('\n');
}

/** One line for a CLI's own status line, which is all the panel there is on Windows. */
export function statusText(title, windows) {
  const plain = process.env.NO_COLOR !== undefined;
  const c = (code, text) => (plain ? text : ansi(code, text));
  const parts = [['five_hour', '5h'], ['seven_day', 'week']].map(([k, tag]) => {
    const w = current(windows?.[k]);
    if (!w) return '';
    const [full, rest] = meter(w.pct, 8);
    return `${c(2, tag)} ${c(shade(w.pct), full)}${c(2, rest)} ${c(shade(w.pct), `${Math.round(w.pct)}%`)}${w.resets ? c(2, ` ↻ ${when(w.resets, k === 'seven_day')}`) : ''}`;
  });
  return [c(1, title), ...parts].filter(Boolean).join('  ');
}

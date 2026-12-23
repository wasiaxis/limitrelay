import { config, current, now, SUPPORT } from './core.js';
import { tip } from './ui.js';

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

function cell(tag, w, date) {
  const c = current(w);
  if (!c) return paint(2, `${tag} –`.padEnd(40));
  const full = Math.min(10, Math.round(c.pct / 10));
  return `${paint(2, tag)} ${paint(shade(c.pct), '█'.repeat(full))}${paint(2, '░'.repeat(10 - full))} ${paint(shade(c.pct), `${String(Math.round(c.pct)).padStart(3)}%`)}  ${paint(2, (c.resets ? `↻ ${when(c.resets, date)}` : 'not started').padEnd(21 - (tag.length - 2)))}`;
}

export const name = (r) => `${NAMES[r.provider] ?? r.provider} ${r.label}`.trim();

export function table(rows) {
  if (!rows.length) return 'No supported AI tool found (claude, codex, agy).';
  const many = (r) => rows.some((o) => o !== r && o.provider === r.provider && o.account !== r.account);
  const lines = rows.map((r) => {
    const who = `${name(r)}${r.active && r.account && many(r) ? ' ●' : ''}`;
    if (r.note) return `${paint(1, who.padEnd(24))}${paint(2, r.note)}`;
    const age = r.t && now() - r.t > 120 ? paint(33, `${Math.round((now() - r.t) / 60)} min old`) : '';
    return `${paint(1, who.padEnd(24))}${cell('5h', r.windows.five_hour)} ${cell('week', r.windows.seven_day, true)}${age}`.trimEnd();
  });
  return [...lines, ...warnings(rows).map((w) => paint(33, w))].join('\n');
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
      const full = Math.min(8, Math.round(c.pct / 12.5));
      const meter = r.provider === tool && cols >= 90 ? `${'█'.repeat(full)}${'░'.repeat(8 - full)} ` : '';
      const day = k === 'seven_day' && c.resets ? `${new Date(c.resets * 1000).toLocaleDateString('en-US', { weekday: 'short' })} ` : '';
      const reset = r.provider === tool && c.resets ? ` ↻${day}${when(c.resets)}` : '';
      bits.push([`${tag} ${meter}${pct}${reset}`, `${ansi(2, tag)} ${ansi(shade(c.pct), meter + pct)}${ansi(2, reset)}`]);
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
  const second = warn ? `${warn} · Ctrl+] to move` : showTip ? `Tip: ${tip()}` : hint;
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

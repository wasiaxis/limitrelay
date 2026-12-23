// A picture of this week's usage that is safe to share: tool names and percentages only, no account names.
import { current } from './core.js';

const NAMES = { claude: 'Claude', codex: 'Codex', antigravity: 'Antigravity' };
const xml = (t) => String(t).replace(/[<>&"]/g, (c) => `&#${c.charCodeAt(0)};`);
const fill = (p) => (p >= 90 ? '#f87171' : p >= 70 ? '#fbbf24' : '#4ade80');

export function card(rows, date = new Date()) {
  const seen = {};
  const list = rows.filter((r) => Object.keys(r.windows).length).map((r) => {
    const base = `${NAMES[r.provider] ?? r.provider}${r.provider === 'antigravity' ? ` ${r.label}` : ''}`;
    seen[base] = (seen[base] ?? 0) + 1;
    return { title: seen[base] > 1 ? `${base} ${seen[base]}` : base, r };
  });
  const height = 190 + list.length * 110;
  const meter = (x, y, tag, w) => {
    const c = current(w);
    const p = c ? Math.round(c.pct) : null;
    return `<text x="${x}" y="${y}" class="dim">${tag}</text><rect x="${x + 80}" y="${y - 18}" width="300" height="20" rx="10" fill="#273043"/>`
      + (p ? `<rect x="${x + 80}" y="${y - 18}" width="${Math.max(20, p * 3)}" height="20" rx="10" fill="${fill(p)}"/>` : '')
      + `<text x="${x + 395}" y="${y}">${p == null ? '–' : `${p}%`}</text>`;
  };
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="${height}" viewBox="0 0 1200 ${height}" font-family="ui-monospace, Menlo, Consolas, monospace" font-size="24" fill="#e5e7eb">
<style>.dim{fill:#94a3b8}</style><rect width="1200" height="${height}" rx="24" fill="#111827"/>
<text x="60" y="78" font-size="40" font-weight="bold">My AI coding limits</text><text x="1140" y="78" text-anchor="end" class="dim">${xml(date.toDateString())}</text>
${list.map(({ title, r }, i) => `<text x="60" y="${150 + i * 110}" font-weight="bold">${xml(title)}</text>${r.windows.month ? meter(60, 190 + i * 110, 'month', r.windows.month) : `${meter(60, 190 + i * 110, '5h', r.windows.five_hour)}${meter(620, 190 + i * 110, 'week', r.windows.seven_day)}`}`).join('\n')}
<text x="60" y="${height - 36}" class="dim">made with LimitRelay</text></svg>
`;
}

// Small pure helpers for the OpenCode TUI plugin; kept out of tui.tsx so Node tests can import them.
export const NAMES = { claude: 'Claude', codex: 'Codex', antigravity: 'Antigravity', deepseek: 'DeepSeek', copilot: 'Copilot' };
export const TAGS = [['five_hour', '5h'], ['seven_day', 'wk'], ['month', 'mo']];

export const displayName = (row) => [`${NAMES[row.provider] ?? row.provider ?? ''} ${row.label ?? ''}`.trim(), row.called].filter(Boolean).join(row.label ? ' · ' : ' ');

export function clip(value, max = 18) {
  const text = String(value ?? '');
  return text.length > max ? `${text.slice(0, Math.max(0, max - 1))}…` : text;
}

/** Only the selected account of each AI that has at least one reported window. */
export function activeRows(rows, t = Date.now() / 1000) {
  return (Array.isArray(rows) ? rows : []).filter((r) => r && r.active !== false).map((row) => {
    const windows = TAGS.flatMap(([key, tag]) => {
      const w = row.windows?.[key];
      if (!w || w.pct == null) return [];
      const pct = w.resets && w.resets < t ? 0 : Number(w.pct);
      return Number.isFinite(pct) ? [{ tag, pct }] : [];
    });
    return { name: displayName(row), windows };
  }).filter((r) => r.name && r.windows.length);
}

/** The moment the next limit starts again: the figures are drawn again then. */
export const turn = (rows, t = Date.now() / 1000) => (Array.isArray(rows) ? rows : [])
  .flatMap((r) => Object.values(r?.windows ?? {}).map((w) => w?.resets)).filter((at) => at >= t).sort((a, b) => a - b)[0] ?? null;

export const FIGURES = /^(claude.*|rows|antigravity|copilot|accounts|profiles)\.json$/;

/** The AI with the most room in its fullest window. */
export function best(rows, t = Date.now() / 1000) {
  return activeRows(rows, t).map((r) => ({ ...r, left: Math.round(100 - Math.max(...r.windows.map((w) => w.pct))) }))
    .sort((a, b) => b.left - a.left)[0] ?? null;
}

export const tone = (pct, warn = 70, crit = 90) => (pct >= crit ? 'error' : pct >= warn ? 'warning' : 'ok');

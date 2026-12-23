#!/usr/bin/env node
// Refreshes the popularity figures in src/catalog.json from npm and GitHub. Run monthly, then read the diff.
import { readFileSync, writeFileSync } from 'node:fs';

const file = new URL('../src/catalog.json', import.meta.url);
const data = JSON.parse(readFileSync(file, 'utf8'));
const get = async (url) => {
  const res = await fetch(url, { headers: { 'User-Agent': 'limitrelay-check', ...(process.env.GH_TOKEN && url.startsWith('https://api.github.com/') ? { authorization: `Bearer ${process.env.GH_TOKEN}` } : {}) }, signal: AbortSignal.timeout(20000) });
  return res.ok ? res.json() : null;
};
for (const t of data.tools) {
  if (t.npm) t.weekly = (await get(`https://api.npmjs.org/downloads/point/last-week/${t.npm}`))?.downloads ?? t.weekly;
  if (t.repo) t.stars = (await get(`https://api.github.com/repos/${t.repo}`))?.stargazers_count ?? t.stars;
}
data.checked = new Date().toISOString().slice(0, 10);
writeFileSync(file, `{\n  "checked": "${data.checked}",\n  "tools": [\n${data.tools.map((t) => `    ${JSON.stringify(t)}`).join(',\n')}\n  ],\n  "retired": ${JSON.stringify(data.retired)}\n}\n`);
console.log(`Updated ${data.tools.length} tools.`);

// the same table for people browsing the repository
const short = (n) => (n == null ? '–' : n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${Math.round(n / 1e3)}k` : String(n));
const { TOOLS } = await import('../src/run.js');
const { CATEGORIES } = await import('../src/manage.js');
const table = (category) => {
  const agent = category === 'agent';
  const rows = data.tools.filter((t) => (t.category ?? 'agent') === category && (t.weekly != null || t.stars != null))
    .sort((a, b) => (agent ? (b.weekly ?? 0) - (a.weekly ?? 0) : 0) || (b.stars ?? 0) - (a.stars ?? 0));
  return `## ${CATEGORIES[category]}\n\n| # | Tool | npm / week | Stars |${agent ? ' Works with LimitRelay |' : ''}\n|---|------|-----------|-------|${agent ? '----|' : ''}\n${rows.map((t, i) => `| ${i + 1} | ${t.repo ? `[${t.name}](https://github.com/${t.repo})` : t.name} | ${short(t.weekly)} | ${short(t.stars)} |${agent ? ` ${TOOLS[t.id] ? 'yes' : 'not yet'} |` : ''}`).join('\n')}`;
};
writeFileSync(new URL('../LEADERBOARD.md', import.meta.url), `# AI developer tools leaderboard

Measured on ${data.checked} from npm downloads (last week) and GitHub stars. It shows popularity, not quality; stars can include editor extensions. The lists are chosen by the maintainers and are not complete.

${Object.keys(CATEGORIES).map(table).join('\n\n')}

Current figures: \`limitrelay trending all --fresh\`. To suggest a tool, open an issue. Places cannot be bought.
`);

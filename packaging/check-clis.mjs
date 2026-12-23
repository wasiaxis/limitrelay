#!/usr/bin/env node
// Are the CLIs we offer still alive? Looks for deprecated packages, archived repositories and long silences.
// An announcement can retire a tool without any of these, so a person still reads the news (see MAINTAINING.md).
import { readFileSync } from 'node:fs';

const { TOOLS } = await import('../src/run.js');
const WATCH = Object.fromEntries(JSON.parse(readFileSync(new URL('../src/catalog.json', import.meta.url), 'utf8')).tools.map((t) => [t.id, t]));
const get = async (url) => {
  const res = await fetch(url, { headers: { 'User-Agent': 'limitrelay-check', ...(process.env.GH_TOKEN && url.startsWith('https://api.github.com/') ? { authorization: `Bearer ${process.env.GH_TOKEN}` } : {}) }, signal: AbortSignal.timeout(20000) });
  return res.ok ? res.json() : null;
};
const problems = [];
for (const tool of Object.keys(TOOLS)) {
  const w = WATCH[tool];
  if (!w) { problems.push(`${tool}: offered but not on the watch list`); continue; }
  if (w.npm) {
    const p = await get(`https://registry.npmjs.org/${w.npm}`);
    const latest = p?.['dist-tags']?.latest;
    if (!latest) problems.push(`${tool}: npm package ${w.npm} not found`);
    else {
      if (p.versions[latest].deprecated) problems.push(`${tool}: ${w.npm} is deprecated: ${p.versions[latest].deprecated}`);
      const days = Math.round((Date.now() - Date.parse(p.time[latest])) / 86400000);
      if (days > 90) problems.push(`${tool}: no release of ${w.npm} for ${days} days`);
    }
  }
  if (w.repo) {
    const r = await get(`https://api.github.com/repos/${w.repo}`);
    if (r?.archived) problems.push(`${tool}: ${w.repo} is archived`);
  }
  if (!w.npm && !w.repo) console.log(`check by hand: ${tool} (no public package to watch)`);
}
console.log(problems.length ? problems.map((p) => `- ${p}`).join('\n') : 'No package of an offered CLI looks abandoned.');
process.exitCode = problems.length ? 2 : 0;

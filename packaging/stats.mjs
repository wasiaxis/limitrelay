#!/usr/bin/env node
// For maintainers: how LimitRelay is being picked up, from GitHub's own counters. Nothing is collected from users.
// Run: node packaging/stats.mjs   (needs `gh` signed in with push access). Keeps a history in notes/stats.jsonl.
import { execFileSync } from 'node:child_process';
import { appendFileSync, mkdirSync } from 'node:fs';

const api = (p) => { try { return JSON.parse(execFileSync('gh', ['api', p], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })); } catch { return null; } };
const R = 'repos/wasiaxis/limitrelay';
const repo = api(R);
if (!repo) { console.error('Could not ask GitHub. Is `gh` signed in?'); process.exit(1); }

const downloads = {};
for (const release of api(`${R}/releases?per_page=100`) ?? []) {
  for (const a of release.assets) {
    const kind = a.name.endsWith('.deb') ? 'Debian/Ubuntu (.deb)' : a.name.endsWith('.rpm') ? 'Fedora/RHEL (.rpm)'
      : a.name.endsWith('.zip') ? 'Windows installer (.zip)' : a.name.endsWith('.tar.gz') ? 'macOS/Linux installer (.tar.gz)' : 'version checks (SHA256SUMS)';
    downloads[kind] = (downloads[kind] ?? 0) + a.download_count;
  }
}
const traffic = (name) => { const t = api(`${R}/traffic/${name}`); return t ? `${t.count} (${t.uniques} people)` : 'needs push access'; };
const now = {
  date: new Date().toISOString().slice(0, 10), stars: repo.stargazers_count, forks: repo.forks_count, watchers: repo.subscribers_count,
  openIssuesAndPulls: repo.open_issues_count, pullRequests: api('search/issues?q=repo:wasiaxis/limitrelay+is:pr')?.total_count ?? null,
  clones14days: traffic('clones'), views14days: traffic('views'), downloads,
};

console.log(`LimitRelay on ${now.date}\n`);
for (const [k, v] of Object.entries(now)) if (k !== 'date' && k !== 'downloads') console.log(`  ${k.padEnd(22)}${v}`);
console.log('\n  downloads, all releases');
for (const [k, v] of Object.entries(downloads)) console.log(`    ${k.padEnd(34)}${v}`);
const from = api(`${R}/traffic/popular/referrers`);
if (from?.length) console.log(`\n  visitors come from: ${from.map((f) => `${f.referrer} ${f.uniques}`).join(', ')}`);
console.log('\n  Our own install tests are counted too. Homebrew and package-manager installs from the source archive are not.');
mkdirSync('notes', { recursive: true });
appendFileSync('notes/stats.jsonl', `${JSON.stringify(now)}\n`);

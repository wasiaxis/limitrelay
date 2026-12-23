// Copilot's monthly allowance, asked through the GitHub CLI: it signs the request, so no token passes through here.
// GitHub does not document this address; if it changes, Copilot simply shows no figures.
import path from 'node:path';
import { config, now, readJson, run, stateDir, which, writeJson } from '../core.js';

export function parse(text) {
  let data;
  try { data = JSON.parse(text); } catch { return null; }
  // paid plans count premium requests; the free plan counts chats
  const quota = [data?.quota_snapshots?.premium_interactions, data?.quota_snapshots?.chat].find((q) => q && !q.unlimited && q.entitlement > 0);
  if (quota?.percent_remaining == null) return null;
  const resets = Date.parse(data.quota_reset_date_utc ?? data.quota_reset_date) / 1000 || null;
  return [{ provider: 'copilot', label: '', windows: { month: { pct: Math.round((100 - quota.percent_remaining) * 10) / 10, resets } }, models: '', note: '' }];
}

export async function read() {
  if (config().hidden.includes('copilot') || !which('copilot')) return [];
  const gh = which('gh');
  if (!gh) return [];
  const cache = path.join(stateDir(), 'copilot.json');
  const saved = readJson(cache, null);
  if (saved && now() - saved.t < 300) return saved.rows;
  const rows = (parse(await run(gh, ['api', '/copilot_internal/user'])) ?? []).map((r) => ({ ...r, t: now() }));
  writeJson(cache, { t: now(), rows });
  return rows;
}

import { env } from 'node:process';
import { now } from '../core.js';

/** DeepSeek sells credit, not time windows: show the balance, only when the user's own API key is set. */
export async function read() {
  const key = env.DEEPSEEK_API_KEY;
  if (!key) return [];
  const row = { provider: 'deepseek', label: '', windows: {}, t: null, note: 'DeepSeek did not answer' };
  try {
    const res = await fetch('https://api.deepseek.com/user/balance', { headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(10000) });
    const b = (await res.json()).balance_infos?.[0];
    if (b) Object.assign(row, { t: now(), note: `balance ${b.total_balance} ${b.currency}` });
  } catch { /* offline */ }
  return [row];
}

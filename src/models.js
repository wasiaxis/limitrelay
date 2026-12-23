import { createReadStream, existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { Readable } from 'node:stream';
import zlib from 'node:zlib';
import { mainDir, now } from './core.js';

const SPANS = { five_hour: 5 * 3600, seven_day: 7 * 86400 };

export function* files(dir, since) {
  if (!existsSync(dir)) return;
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) yield* files(full, since);
    else if (/\.jsonl(\.zst)?$/.test(e.name)) {
      try { if (statSync(full).mtimeMs / 1000 >= since) yield full; } catch { /* removed while reading */ }
    }
  }
}

export function lines(file) {
  let input;
  if (file.endsWith('.zst')) {
    if (!zlib.zstdDecompressSync) return null; // needs Node 22.15 or newer
    input = Readable.from([zlib.zstdDecompressSync(readFileSync(file)).toString('utf8')]);
  } else input = createReadStream(file, 'utf8');
  return createInterface({ input, crlfDelay: Infinity });
}

/** {five_hour: {model: [replies, new input, cached input, output]}, seven_day: {...}} from this computer's own session files. */
export async function perModel(provider, windows = {}) {
  const out = { five_hour: {}, seven_day: {}, skipped: 0 };
  if (provider !== 'claude' && provider !== 'codex') return out;
  const starts = Object.fromEntries(Object.entries(SPANS).map(([k, span]) => {
    const resets = windows[k]?.resets;
    return [k, resets > now() ? resets - span : now() - span];
  }));
  const add = (time, model, input, cached, output) => {
    for (const k of Object.keys(SPANS)) {
      if (time < starts[k]) continue;
      const row = (out[k][model] ??= [0, 0, 0, 0]);
      [1, input, cached, output].forEach((v, i) => { row[i] += v || 0; });
    }
  };
  const dir = provider === 'claude' ? path.join(mainDir('claude'), 'projects') : path.join(mainDir('codex'), 'sessions');
  const seen = new Set();
  for (const file of files(dir, Math.min(...Object.values(starts)))) {
    const stream = lines(file);
    if (!stream) { out.skipped += 1; continue; }
    let model = '?';
    let lastTotal;
    for await (const line of stream) {
      if (provider === 'claude' ? !line.includes('"usage"') : !line.includes('"turn_context"') && !line.includes('"token_count"')) continue;
      let e;
      try { e = JSON.parse(line); } catch { continue; }
      const time = Date.parse(e.timestamp) / 1000 || 0;
      if (provider === 'claude') {
        const m = e.message || {};
        if (!m.usage || !m.model || m.model.startsWith('<') || seen.has(m.id)) continue;
        seen.add(m.id); // one reply is written on several lines
        const u = m.usage;
        add(time, m.model, (u.input_tokens || 0) + (u.cache_creation_input_tokens || 0), u.cache_read_input_tokens, u.output_tokens);
        continue;
      }
      if (e.type === 'turn_context') { model = e.payload?.model || model; continue; }
      const u = e.payload?.info?.last_token_usage;
      const total = e.payload?.info?.total_token_usage?.total_tokens;
      if (!u || (total != null && total === lastTotal)) continue; // the same count can be written twice
      lastTotal = total;
      add(time, model, u.input_tokens - (u.cached_input_tokens || 0), u.cached_input_tokens, u.output_tokens);
    }
  }
  return out;
}

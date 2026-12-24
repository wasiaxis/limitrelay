// A custom status line for Codex: a small MCP server that renders LimitRelay's limits in the footer.
import { createInterface } from 'node:readline';
import { config, current } from './core.js';
import { readNow, refreshBehind } from './index.js';
import { meter, name, until } from './render.js';
import { VERSION } from './ui.js';

export const CODEX_URI = 'ui://limitrelay/footer';
export const CODEX_TOOL = {
  name: 'statusline',
  title: 'LimitRelay limits',
  description: "Show this account's Codex limits and your other AIs in the Codex footer.",
  inputSchema: { type: 'object', properties: {} },
  _meta: { 'openai/ui': { entrypoints: [{ type: 'statusline', resourceUri: CODEX_URI }] } },
};

const TAGS = [['five_hour', '5h'], ['seven_day', 'week'], ['month', 'month']];

function tone(pct) {
  const { warn, crit } = config();
  return pct >= crit ? 'red' : pct >= warn ? 'yellow' : 'green';
}

/** The Codex account's live windows from the snapshot Codex hands the provider. */
export function codexWindows(state = {}) {
  const snapshots = Array.isArray(state?.account?.rate_limits) ? state.account.rate_limits : [];
  const snap = snapshots.find((s) => s?.limit_id === 'codex' && (s.primary_limit || s.secondary_limit))
    ?? snapshots.find((s) => s?.primary_limit || s?.secondary_limit);
  const windows = {};
  for (const slot of ['primary_limit', 'secondary_limit']) {
    const w = snap?.[slot];
    if (w?.used_percent == null) continue;
    const key = w.window_minutes === 300 ? 'five_hour' : w.window_minutes === 10080 ? 'seven_day' : slot === 'primary_limit' ? 'five_hour' : 'seven_day';
    windows[key] = { pct: w.used_percent, resets: w.resets_at ?? null };
  }
  return windows;
}

const text = (color, value, extra = {}) => ({ type: 'text', props: { color, ...extra }, children: [String(value)] });

function windowRow(tag, w) {
  const pct = Math.round(w.pct);
  const [full, rest] = meter(w.pct, 8);
  const reset = w.resets ? until(w.resets) : '';
  return {
    type: 'row',
    props: { gap: 1, rowGap: 0, wrap: 'wrap' },
    children: [
      text('status-metadata', tag),
      text(tone(pct), `${full}${rest} ${pct}%`),
      ...(reset ? [text('status-metadata', `↻ ${reset}`)] : []),
    ],
  };
}

function otherRow(r) {
  const each = TAGS.map(([k, tag]) => ({ tag, w: current(r.windows?.[k]) })).filter((x) => x.w);
  if (!each.length) return null;
  return {
    type: 'row',
    props: { gap: 1, rowGap: 0, wrap: 'wrap' },
    children: [
      text('status-metadata', name(r)),
      ...each.map(({ tag, w }) => text(tone(w.pct), `${tag} ${Math.round(w.pct)}%`)),
    ],
  };
}

/** The UI tree Codex draws in its footer for one statusline snapshot. */
export function renderCodex(state = {}, rows = []) {
  const thread = state?.thread ?? {};
  const model = thread.model?.display_name || 'Codex';
  const children = [text('status-model', model, { weight: 'bold' })];
  if (thread.agent?.state) children.push(text('status-state', thread.agent.state, { italic: true }));

  let own = codexWindows(state);
  const active = rows.filter((r) => r?.active !== false);
  if (!Object.keys(own).length) {
    const fallback = active.find((r) => r.provider === 'codex');
    if (fallback) own = fallback.windows ?? {};
  }
  for (const [k, tag] of TAGS) {
    const w = current(own[k]);
    if (w) children.push(windowRow(tag, w));
  }
  for (const r of active) {
    if (r.provider === 'codex') continue;
    const row = otherRow(r);
    if (row) children.push(row);
  }
  return { type: 'row', props: { gap: 1, rowGap: 0, wrap: 'wrap' }, children };
}

const error = (id, code, message) => ({ jsonrpc: '2.0', id: id ?? null, error: { code, message } });
const result = (id, value) => ({ jsonrpc: '2.0', id, result: value });

/** One JSON-RPC request from Codex, or null when it is a notification and needs no answer. */
export function handleCodexRequest(request, getRows = () => []) {
  if (!request || typeof request !== 'object' || Array.isArray(request) || typeof request.method !== 'string') {
    return error(request && typeof request === 'object' ? request.id : null, -32600, 'Invalid request');
  }
  if (!('id' in request)) return null;
  const { id, method } = request;
  const params = request.params && typeof request.params === 'object' ? request.params : {};
  if (method === 'initialize') {
    return result(id, { protocolVersion: '2025-06-18', capabilities: { tools: {}, resources: {} }, serverInfo: { name: 'limitrelay-statusline', version: VERSION } });
  }
  if (method === 'ping') return result(id, {});
  if (method === 'tools/list') return result(id, { tools: [CODEX_TOOL] });
  if (method === 'tools/call') {
    if (params.name !== CODEX_TOOL.name) return error(id, -32602, 'Unknown tool name');
    return result(id, { content: [{ type: 'text', text: `The LimitRelay statusline resource is ${CODEX_URI}.` }] });
  }
  if (method === 'resources/list') return result(id, { resources: [{ name: 'footer', uri: CODEX_URI, mimeType: 'application/json' }] });
  if (method === 'resources/templates/list') return result(id, { resourceTemplates: [] });
  if (method === 'resources/read') {
    if (params.uri !== CODEX_URI) return error(id, -32602, 'Unknown resource URI');
    const state = params._meta?.['com.openai/codex-statusline-state'] ?? {};
    let rows = [];
    try {
      const got = getRows();
      if (Array.isArray(got)) rows = got;
    } catch { rows = []; }
    return result(id, { contents: [{ uri: CODEX_URI, mimeType: 'application/json', text: JSON.stringify(renderCodex(state, rows)) }] });
  }
  return error(id, -32601, 'Method not found');
}

/** Newline-delimited MCP over stdio, as Codex runs its custom statusline providers. */
export function serveCodex({ input = process.stdin, output = process.stdout, getRows = () => readNow(60), ask = () => refreshBehind('codex') } = {}) {
  let own = '';
  return new Promise((resolve) => {
    output.on?.('error', () => {});
    const lines = createInterface({ input });
    lines.on('line', (line) => {
      if (!line.trim()) return;
      let request;
      let reply;
      try { request = JSON.parse(line); } catch { reply = error(null, -32700, 'Parse error'); }
      if (!reply) reply = handleCodexRequest(request, getRows);
      // this chat used some of the limit: ask Codex again, so that every other window hears of it
      const used = codexWindows(request?.params?._meta?.['com.openai/codex-statusline-state']);
      if (Object.keys(used).length && JSON.stringify(used) !== own) {
        if (own) ask();
        own = JSON.stringify(used);
      }
      if (!reply || output.destroyed) return;
      try { output.write(`${JSON.stringify(reply)}\n`); } catch { /* Codex closed its end */ }
    });
    lines.on('close', resolve);
  });
}

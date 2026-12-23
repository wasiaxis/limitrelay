// An MCP server, so that an agent can ask what is left before it starts something big. Newline JSON-RPC over stdio.
import { createInterface } from 'node:readline';
import { best, check, line } from './advice.js';
import { readAll } from './index.js';
import { VERSION } from './ui.js';

export const TOOLS = [
  { name: 'limits', description: 'How much of each AI coding limit is left on this computer (Claude, Codex, Antigravity, Copilot and others), and when each starts again. Call before long or expensive work.', inputSchema: { type: 'object', properties: {} } },
  { name: 'best_ai', description: 'Which AI has the most room right now.', inputSchema: { type: 'object', properties: {} } },
  { name: 'can_continue', description: 'Whether a tool is still under a percentage of its limits.', inputSchema: { type: 'object', properties: { tool: { type: 'string', description: 'claude, codex, antigravity or copilot' }, max: { type: 'number', description: 'highest percentage used that is still fine (default: the caps in settings)' } }, required: ['tool'] } },
];

async function call(name, args, read) {
  if (name === 'limits') return line(await read(), { resets: true }) || 'No tool has reported a limit yet.';
  if (name === 'best_ai') return best(await read());
  if (name === 'can_continue') return check(await read(), String(args?.tool ?? ''), args?.max).text;
  throw new Error('Unknown tool name');
}

export async function handle(request, read = () => readAll(undefined, 60)) {
  const { id, method, params = {} } = request ?? {};
  if (typeof method !== 'string') return { jsonrpc: '2.0', id: id ?? null, error: { code: -32600, message: 'Invalid request' } };
  if (id === undefined) return null; // a notification
  const ok = (result) => ({ jsonrpc: '2.0', id, result });
  if (method === 'initialize') return ok({ protocolVersion: params.protocolVersion ?? '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'limitrelay', version: VERSION } });
  if (method === 'ping') return ok({});
  if (method === 'tools/list') return ok({ tools: TOOLS });
  if (method === 'tools/call') {
    try { return ok({ content: [{ type: 'text', text: await call(params.name, params.arguments, read) }] }); }
    catch (e) { return ok({ content: [{ type: 'text', text: e.message }], isError: true }); }
  }
  return { jsonrpc: '2.0', id, error: { code: -32601, message: 'Method not found' } };
}

export function serve({ input = process.stdin, output = process.stdout } = {}) {
  return new Promise((resolve) => {
    output.on?.('error', () => {});
    let queue = Promise.resolve();
    const lines = createInterface({ input });
    lines.on('line', (text) => {
      if (!text.trim()) return;
      queue = queue.then(async () => {
        let reply;
        try { reply = await handle(JSON.parse(text)); } catch { reply = { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }; }
        if (reply && !output.destroyed) output.write(`${JSON.stringify(reply)}\n`);
      });
    });
    lines.on('close', () => queue.then(resolve));
  });
}

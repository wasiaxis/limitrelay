// Which model an AI works with, how long it thinks and what it may do without asking: chosen in the chat window, on the phone or
// with `lmr model`. The AI is given its own options for it, so it is the real thing; its own settings are not touched.
import { execFile, spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { config, mainDir, now, readJson, setConfig, stateDir, which, writeJson } from './core.js';
import { installed, TOOLS } from './run.js';
import { slug } from './handoff.js';
import { tail } from './recent.js';

const LEVELS = ['low', 'medium', 'high', 'xhigh', 'max'];
export const EFFORT = { none: 'None', minimal: 'Minimal', low: 'Low', medium: 'Medium', high: 'High', xhigh: 'Extra high', max: 'Max', ultra: 'Ultra', persistent: 'Persistent' };
export const ACCESS = {
  plan: ['Plan only', 'It looks and makes a plan. It changes nothing.'], ask: ['Ask first', 'It asks before it changes files or runs commands.'],
  edits: ['Edit files', 'It changes files by itself, and asks before commands.'], auto: ['Automatic', 'It goes on by itself, and asks only about what is risky.'],
  full: ['Full access', 'It never asks. Any command can run, also one that deletes things.'],
};
const flags = (m) => Object.fromEntries(Object.entries(m).map(([k, v]) => [k, v.split(' ')]));
const HOW = {
  claude: { model: '--model', effort: '--effort', efforts: LEVELS, access: flags({ plan: '--permission-mode plan', ask: '--permission-mode manual', edits: '--permission-mode acceptEdits', auto: '--permission-mode auto', full: '--permission-mode bypassPermissions' }) },
  codex: { model: '--model', config: 'model_reasoning_effort', efforts: LEVELS, access: flags({ plan: '--sandbox read-only --ask-for-approval on-request', auto: '--sandbox workspace-write --ask-for-approval on-request', full: '--sandbox danger-full-access --ask-for-approval never' }) },
  antigravity: { model: '--model', access: flags({ plan: '--mode plan', edits: '--mode accept-edits', auto: '--mode auto', full: '--dangerously-skip-permissions' }) },
  opencode: { model: '--model', access: flags({ full: '--auto' }) },
  copilot: { model: '--model', effort: '--reasoning-effort', efforts: LEVELS, access: flags({ plan: '--mode plan', full: '--allow-all' }) },
  cursor: { model: '--model', access: flags({ plan: '--mode plan', full: '--force' }) },
  qwen: { model: '--model', access: flags({ plan: '--approval-mode plan', ask: '--approval-mode default', edits: '--approval-mode auto-edit', full: '--approval-mode yolo' }) },
  gemini: { model: '--model', access: flags({ plan: '--approval-mode plan', ask: '--approval-mode default', edits: '--approval-mode auto_edit', full: '--approval-mode yolo' }) },
  grok: { model: '--model', effort: '--effort', efforts: LEVELS, access: flags({ plan: '--permission-mode plan', ask: '--permission-mode default', edits: '--permission-mode acceptEdits', auto: '--permission-mode auto', full: '--permission-mode bypassPermissions' }) },
};
export const can = (tool) => Boolean(HOW[tool]);

/** A choice, made certain: { model, effort, access, fast }. What this AI does not have is refused. */
export function checked(tool, p = {}) {
  const how = HOW[tool], out = {}; if (!how) throw new Error(`${TOOLS[tool]?.name ?? 'This AI'} is chosen in its own window: LimitRelay cannot do it here.`);
  if (p.model) { if (!/^[a-z0-9~@][\w.:/@~[\]=,-]{0,119}$/i.test(p.model)) throw new Error('This is not the name of a model.'); out.model = String(p.model); }
  if (p.effort) { if (!how.efforts || !Object.hasOwn(EFFORT, p.effort)) throw new Error(`${TOOLS[tool].name} has no such level.`); out.effort = p.effort; }
  if (p.access) { if (!Object.hasOwn(how.access, p.access)) throw new Error(`${TOOLS[tool].name} has: ${Object.keys(how.access).join(', ')}.`); out.access = p.access; }
  if (p.fast && tool === 'codex') out.fast = true;
  return out;
}
/** The options that make an AI start so. */
export function words(tool, p) {
  const how = HOW[tool]; if (!how || !p) return [];
  return [...(p.model ? [how.model, p.model] : []), ...(p.effort && how.effort ? [how.effort, p.effort] : p.effort && how.config ? ['-c', `${how.config}="${p.effort}"`] : []), ...(p.fast && tool === 'codex' ? ['-c', 'service_tier="fast"'] : []), ...(p.access ? how.access[p.access] ?? [] : [])];
}
/** OpenCode 2 takes a model for a new chat from its settings only, and a chat that was begun keeps its own. */
const heard = new Map();
export function stays(tool, exe = which(TOOLS[tool]?.exe ?? '')) {
  if (tool !== 'opencode' || !exe) return false;
  if (!heard.has(exe)) { const cmd = /\.(cmd|bat)$/i.test(exe), r = spawnSync(cmd ? `"${exe}"` : exe, ['--help'], { encoding: 'utf8', timeout: 6000, windowsHide: true, shell: cmd }), said = `${r.stdout ?? ''}${r.stderr ?? ''}`; heard.set(exe, /--standalone\b/.test(said) && !/--model\b/.test(said)); }
  return heard.get(exe);
}
export const STAYS = 'An OpenCode chat keeps the model it began with. Change it in its Terminal with /models, or begin a new chat.';
/** The same arguments, as this very version of the AI takes them. */
export function fitted(tool, exe, args, env) {
  const i = args.findIndex((a) => /^(--model|-m)(=|$)/.test(a)); if (tool !== 'opencode' || i < 0 || !stays(tool, exe)) return args;
  const whole = args[i].includes('='), model = whole ? args[i].slice(args[i].indexOf('=') + 1) : args[i + 1]; let had = {}; try { had = JSON.parse(env.OPENCODE_CONFIG_CONTENT || process.env.OPENCODE_CONFIG_CONTENT || '{}'); } catch { /* not ours to mend */ }
  if (model) env.OPENCODE_CONFIG_CONTENT = JSON.stringify({ ...had, model });
  const rest = args.filter((_, n) => n !== i && (whole || n !== i + 1)); return rest.includes('--standalone') ? rest : ['--standalone', ...rest]; // its shared service would not hear of it
}
/** What new chats of this AI start with. Full access is never among it: that is said for one chat at a time. */
export const usual = (tool) => { const p = config().picks?.[tool]; if (!p) return {}; try { const { access, ...rest } = checked(tool, p); return access && access !== 'full' ? { ...rest, access } : rest; } catch { return {}; } };
export function keep(tool, p) { const { access, ...rest } = checked(tool, p), { picks = {} } = config(); setConfig({ picks: { ...picks, [tool]: access && access !== 'full' ? { ...rest, access } : rest } }); }

// ---- which models there are ----
const CLAUDE = [['claude-opus-5-6', 'Opus 5.6'], ['claude-sonnet-5-6', 'Sonnet 5.6'], ['claude-fable-5-2', 'Fable 5.2'], ['claude-haiku-5-5', 'Haiku 5.5'], ['claude-opus-5-5', 'Opus 5.5'], ['claude-sonnet-5-5', 'Sonnet 5.5'], ['claude-fable-5-1', 'Fable 5.1'], ['claude-opus-5', 'Opus 5'], ...['Opus', 'Sonnet', 'Fable', 'Haiku'].map((n) => [n.toLowerCase(), `Newest ${n}`, 'Also when a newer one comes out'])];
const run = (exe, args) => new Promise((done) => { const cmd = /\.(cmd|bat)$/i.test(exe); execFile(cmd ? `"${exe}"` : exe, args, { shell: cmd, timeout: 20000, windowsHide: true, maxBuffer: 1e7, env: { ...process.env, NO_COLOR: '1' } }, (e, out) => done(e ? '' : String(out ?? '').replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, ''))).stdin?.end(); });
const plain = (id) => /^[a-z0-9][\w.:/-]{1,119}$/i.test(id);
const LISTS = {
  claude: async () => CLAUDE.map(([id, name, note = '']) => ({ id, name, note })),
  /** Codex writes down what your plan may use. */
  codex: async () => (readJson(path.join(mainDir('codex'), 'models_cache.json'), {}).models ?? []).filter((m) => m.visibility === 'list' && plain(m.slug)).map((m) => ({ id: m.slug, name: m.display_name || m.slug, note: m.description ?? '', efforts: (m.supported_reasoning_levels ?? []).map((l) => l.effort).filter((l) => EFFORT[l]), usual: m.default_reasoning_level ?? '', fast: Boolean(m.additional_speed_tiers?.includes('fast')) })),
  antigravity: async (exe) => (await run(exe, ['models'])).split('\n').map((l) => l.split('\t')).filter(([id, name]) => name && plain(id.trim())).map(([id, name]) => ({ id: id.trim(), name: name.trim() })),
  opencode: async (exe) => (await run(exe, stays('opencode', exe) ? ['--standalone', 'models'] : ['models'])).split('\n').map((l) => l.trim()).filter((l) => /^[\w.-]+\/\S+$/.test(l) && plain(l)).map((id) => ({ id, name: id.slice(id.indexOf('/') + 1), note: id.split('/')[0] })),
  copilot: async (exe) => { const all = await run(exe, ['help', 'config']), part = /`model`:[^\n]*\n((?:\s*- "[^"\n]+"\n?)+)/.exec(all)?.[1] ?? ''; return [{ id: 'auto', name: 'Auto', note: 'Copilot chooses' }, ...[...part.matchAll(/"([^"]+)"/g)].map(([, id]) => id).filter(plain).map((id) => ({ id, name: id }))]; },
  cursor: async (exe) => (await run(exe, ['--list-models'])).split('\n').map((l) => /^\s*(?:[*•-]\s+)?([\w.-]+)\s+-\s+(.+)$/.exec(l)).filter(Boolean).map(([, id, name]) => ({ id, name: name.trim() })),
  grok: async (exe) => (await run(exe, ['models'])).split('\n').map((l) => /^\s*[*-]\s+([\w.-]+)/.exec(l)?.[1]).filter((id) => id && id !== 'default').map((id) => ({ id, name: id })),
};
const file = () => path.join(stateDir(), 'choice.json');
let looking = null, last = 0;
/** Asks each AI on this computer for its list, at most every six hours. */
export const look = (fresh = false) => looking ??= (async () => {
  const had = readJson(file(), {}); if (!fresh && now() - had.at < 6 * 3600 && installed().every((t) => !LISTS[t] || had.list?.[t])) return;
  const list = { ...had.list }; await Promise.all(installed().filter((t) => LISTS[t]).map(async (t) => { try { const l = await LISTS[t](which(TOOLS[t].exe)); if (l.length || !list[t]) list[t] = l.slice(0, 400); } catch { list[t] ??= []; } }));
  writeJson(file(), { at: now(), list });
})().finally(() => { looking = null; });
export const glance = async () => { if (Date.now() - last < 60000) return; last = Date.now(); await look(); };
export const named = (tool, id) => readJson(file(), {}).list?.[tool]?.find((m) => m.id === id)?.name ?? CLAUDE.find(([x]) => x === id)?.[1] ?? id ?? '';

export function shown() {
  const { list = {} } = readJson(file(), {}), { stars = [] } = config();
  return { looking: Boolean(looking), stars, effort: EFFORT, access: ACCESS, ais: installed().filter(can).map((id) => ({ id, name: TOOLS[id].name, models: id === 'claude' ? CLAUDE.map(([i, name, note = '']) => ({ id: i, name, note })) : list[id] ?? [], efforts: HOW[id].efforts ?? [], access: Object.keys(HOW[id].access), usual: usual(id) })) };
}
/** The model an open chat really works with, from its own record. */
export function working(tool, cwd, chat) {
  if (tool === 'codex') { try { return /^model\s*=\s*"([\w.:/-]+)"/m.exec(readFileSync(path.join(mainDir('codex'), 'config.toml'), 'utf8').split(/^\[/m)[0])?.[1] ?? ''; } catch { return ''; } } // what it starts with
  if (tool !== 'claude' || !/^[\w-]{6,80}$/.test(chat ?? '')) return '';
  try { return [...tail(path.join(mainDir('claude'), 'projects', slug(cwd), `${chat}.jsonl`)).matchAll(/"model":"(claude-[\w.-]+)"/g)].at(-1)?.[1] ?? ''; } catch { return ''; }
}
export function asked({ do: what, tool, model, pick }) {
  if (what === 'star') { const id = `${tool} ${checked(tool, { model }).model}`, { stars = [] } = config(); setConfig({ stars: stars.includes(id) ? stars.filter((s) => s !== id) : [...stars, id].slice(-40) }); } else if (what === 'keep') keep(tool, pick); else if (what === 'look') last = 0; else throw new Error('This cannot be done here.');
  return shown();
}

/** `lmr model`: in a chat it changes this chat; elsewhere, what new chats start with. */
export async function command(args, { ask, request }) {
  const opt = (k) => args.find((w) => w.startsWith(`--${k}=`))?.slice(k.length + 3), here = process.env.LIMITRELAY_SUPERVISOR ? process.env.LIMITRELAY_TOOL : '', tool = opt('tool') || here || installed().find(can);
  if (!HOW[tool]) throw new Error(`use: limitrelay model [name] --tool=${installed().filter(can).join('|')}`);
  await look(); const a = shown().ais.find((x) => x.id === tool); if (!a) throw new Error(`${TOOLS[tool].name} is not on this computer.`);
  let said = args.filter((w) => !w.startsWith('--')); const p = { effort: opt('effort'), access: opt('access'), fast: args.includes('--fast') };
  if (!said.length && !p.effort && !p.access && !p.fast) {
    const star = (m) => shown().stars.includes(`${tool} ${m.id}`), most = a.models.length > 40 ? [...a.models.filter(star), ...a.models.filter((m) => !star(m))].slice(0, 40) : a.models;
    console.log(`${a.name}\n\n${most.map((m, i) => `${String(i + 1).padStart(3)}  ${m.name}${star(m) ? ' ★' : ''}${m.note ? `  ${m.note.slice(0, 60)}` : ''}`).join('\n') || '  Its models are not known here: type the name of one.'}${most.length < a.models.length ? `\n     and ${a.models.length - most.length} more: type the name` : ''}\n${a.efforts.length ? `\nThinks   ${[...new Set([...a.efforts, ...a.models.flatMap((m) => m.efforts ?? [])])].join(' · ')}` : ''}\nAccess   ${a.access.join(' · ')}`);
    if (!process.stdin.isTTY || !ask) return;
    said = (await ask('\nA number or a name, then how it thinks and what it may do, such as: 2 high edits\n> ') ?? '').trim().split(/\s+/).filter(Boolean); if (!said.length) return;
    if (/^\d+$/.test(said[0])) { const m = most[said[0] - 1]; if (!m) throw new Error('There is no such number.'); said[0] = m.id; }
  }
  for (const w of said) { const k = w.toLowerCase(); if (a.access.includes(k)) p.access = k; else if (Object.hasOwn(EFFORT, k)) p.effort = k; else if (k === 'fast') p.fast = true; else p.model = a.models.find((m) => [m.id, m.name, m.name.replace(/ .*/, '')].some((x) => x.toLowerCase() === k))?.id ?? w; }
  const pick = checked(tool, p), tells = () => [pick.model && named(tool, pick.model), pick.effort && EFFORT[pick.effort], pick.fast && 'fast', pick.access && ACCESS[pick.access][0]].filter(Boolean).join(', ');
  if (here && here === tool) {
    if (pick.model && stays(tool)) throw new Error(STAYS);
    if (pick.access === 'full') { if (!process.stdin.isTTY || !ask || !/^y(es)?$/i.test((await ask('Full access: it never asks, and any command can run. For this chat only. Sure? [y/N] ') ?? '').trim())) return console.log('Nothing was changed.'); }
    request({ action: 'pick', pick }); return console.log(`${tells()}. The chat opens again with it.`);
  }
  if (pick.access === 'full') throw new Error('Full access is given to one chat at a time, inside it: /lmr model full');
  keep(tool, { ...usual(tool), ...pick }); console.log(`New ${a.name} chats start with ${tells()}.`);
}

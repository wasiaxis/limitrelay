// lmr apps and lmr skills: the same as the screen "Apps and skills", in the terminal.
import * as connect from './connect.js';
import * as skills from './skills.js';

const list = (ids, all) => (ids.length === all.length && ids.length > 1 ? `all ${ids.length} AIs` : ids.map((i) => all.find((a) => a.id === i)?.name ?? i).join(', ') || 'turned off');
const flag = (args, name) => args.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const lines = (rows) => { const wide = Math.min(34, Math.max(0, ...rows.map(([a]) => a.length))); return rows.map(([a, b]) => `  ${a.padEnd(wide)}  ${b}`).join('\n'); };
export async function command(what, all) {
  const cut = all.indexOf('--'), args = cut < 0 ? all : all.slice(0, cut), program = cut < 0 ? [] : all.slice(cut + 1), [action = 'list', name = '', more = ''] = args.filter((a) => !a.startsWith('--')), ids = flag(args, 'for')?.split(',').map((x) => x.trim()).filter(Boolean);
  const known = (part) => { const have = part.ais().map((a) => a.id), wrong = ids?.find((i) => !have.includes(i)); if (wrong) throw new Error(`${wrong} is not here. Choose from: ${have.join(', ')}`); };
  if (what === 'apps') {
    if (action === 'list') { const s = connect.shown(); return `${s.apps.length ? `Connected\n${lines(s.apps.map((a) => [a.name, `${list(a.on, s.ais)}  (${a.where})`]))}` : 'No apps are connected yet.'}\n\nReady to add\n${lines(s.more.map((a) => [a.id, a.about]))}\n\nAdd one:        limitrelay apps add notion\nYour own:       limitrelay apps add my-app https://… or limitrelay apps add my-app -- <command>\nWith a screen:  limitrelay chat, then Apps and skills`; }
    if (action === 'add') {
      known(connect); const c = connect.CATALOG.find((x) => x.id === name), from = flag(args, 'key-from'), key = from && process.env[from]; if (from && !key) throw new Error(`${from} is empty`); if (c?.key && !key && !more && !program.length) throw new Error(`${c.name} needs a key: ${c.key.page}\nPut it in a variable, then: limitrelay apps add ${name} --key-from=NAME_OF_THE_VARIABLE\nOr add it in the window: limitrelay chat, then Apps and skills`);
      const own = more || program.length, r = await connect.add({ ...(c && !own ? { id: name } : { name, url: more, command: program }), key, ais: ids }), s = connect.shown(), a = s.apps.find((x) => x.name === r.name); return `${a.title} is connected to ${list(a.on, s.ais)}.${r.failed.length ? `\nNot to ${r.failed.join('; ')}` : ''}\nChats that are open now see it after a restart. Try it: limitrelay apps check ${r.name}`;
    }
    if (action === 'remove') { await connect.drop(name); return `${name} is disconnected.`; }
    if (action === 'check') { const r = await connect.check(name); return r.state === 'works' ? `It works.${r.tools.length ? ` ${r.tools.length} tools: ${r.tools.join(', ')}` : ''}` : r.state === 'sign' ? `Sign in first: limitrelay apps login ${name} <${connect.shown().signs.join('|')}>` : r.state === 'key' ? 'It does not take the key.' : r.why; }
    if (action === 'login') { connect.signIn(name, more || 'claude'); console.log('Sign in on the page that opens in your browser…'); for (;;) { await new Promise((r) => setTimeout(r, 500)); const s = connect.signs(name)[more || 'claude']; if (s.state === 'done') return 'Signed in.'; if (s.state === 'failed') throw new Error(s.why); } }
    if (action === 'find') { const all_ = await connect.find([name, more].join(' ')); return all_.length ? `${lines(all_.map((a) => [a.name, `${a.url}  by ${a.by}`]))}\n\nAnybody can put an app on this list: add only those of a maker you trust.` : 'Nothing was found.'; }
    throw new Error('use: limitrelay apps [add <name> [<address>|-- <command>]|remove|check|login <name>|find <words>]');
  }
  const s = skills.shown(); if (action === 'list') return s.skills.length ? `${lines(s.skills.map((x) => [x.id, list(x.on, s.ais)]))}\n\nGive one to every AI: limitrelay skills share <name>\nWrite one:            limitrelay chat, then Apps and skills` : 'No skills yet. Write one: limitrelay chat, then Apps and skills';
  if (action === 'show') { const r = skills.read(name); return `${r.title}\n${r.about}\n\n${r.text}`; }
  if (action === 'share') { known({ ais: () => s.ais }); for (const i of ids ?? [undefined]) skills.give(name, i); const now = skills.shown(); return `${name}: ${list(now.skills.find((x) => x.id === name).on, now.ais)}`; }
  if (action === 'remove') { skills.drop(name); return `${name} was taken out of every AI. For thirty days it stays in ~/.limitrelay/removed-skills.`; }
  throw new Error('use: limitrelay skills [show|share|remove <name>]');
}

import { BIG, smallWide, spot } from './clock.js';
import { config, current, now, SUPPORT } from './core.js';
import { problems } from './status.js';
import { available } from './updates.js';

const NAMES = { claude: 'Claude', codex: 'Codex', antigravity: 'Antigravity', deepseek: 'DeepSeek', copilot: 'Copilot' };
const colour = () => process.env.NO_COLOR === undefined && (process.stdout.isTTY || process.env.FORCE_COLOR);
const paint = (code, text) => (colour() ? `\x1b[${code}m${text}\x1b[0m` : text);
export const THEMES = { default: [32, 33, 31], mono: [39, 1, 7], colorblind: [34, 33, 35], neon: [96, 95, 91] };
/** Windows Terminal draws dotted blocks as noise and an emoji over its neighbour, so Windows has a look of its own. */
export const thin = () => (process.env.LIMITRELAY_LOOK ? process.env.LIMITRELAY_LOOK === 'thin' : process.platform === 'win32');
/** The dot of the account in use. On Windows it pulses: the terminal blinks it by itself (code 5), nothing is redrawn. */
const LIVE = () => '1;5;32'; // the terminal blinks it by itself, nothing is redrawn
export const alert = () => (thin() ? '▲' : '⚠');
const shade = (pct) => {
  const { theme, warn, crit } = config();
  return (THEMES[theme] ?? THEMES.default)[pct >= crit ? 2 : pct >= warn ? 1 : 0];
};

export function when(ts, date) {
  if (!ts) return '';
  const d = new Date(ts * 1000);
  const time = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).replace(' ', '').toLowerCase();
  return date ? `${d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }).replace(',', '')} ${time}` : time;
}

/** The same meter everywhere: table, panel, status line. On Windows a fine line, to half a cell. */
export function meter(pct, width) {
  if (thin()) {
    const halves = Math.max(pct > 0 ? 1 : 0, Math.min(width * 2, Math.round((pct / 100) * width * 2)));
    return ['━'.repeat(halves >> 1) + (halves % 2 ? '╾' : ''), '─'.repeat(width - Math.ceil(halves / 2))];
  }
  const full = Math.max(pct > 0 ? 1 : 0, Math.min(width, Math.round((pct / 100) * width)));
  return [ '█'.repeat(full), '░'.repeat(width - full) ];
}

const SPARK = '▁▂▃▄▅▆▇█';
/** Hourly readings, oldest first; an hour with no reading shows as a dot. */
export const spark = (values) => values.map((v) => (v == null ? '·' : SPARK[Math.min(7, Math.floor(v / 12.5))])).join('');

/** "2h 5m", "3d 4h": how long until a time. */
export function until(ts, t = now()) {
  const m = Math.max(0, Math.round((ts - t) / 60));
  return m >= 1440 ? `${Math.floor(m / 1440)}d ${Math.floor((m % 1440) / 60)}h` : m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}m`;
}

export const name = (r) => [`${NAMES[r.provider] ?? r.provider} ${r.label ?? ''}`.trim(), r.called].filter(Boolean).join(r.label ? ' · ' : ' ');
/** A time gone by: "2:14pm" today, "Sun 27 Dec 9:14pm" before. */
export const past = (ts) => when(ts, new Date(ts * 1000).toDateString() !== new Date(now() * 1000).toDateString());
/** When an AI last did something: 'working now', 'last worked 2:14pm', or '' when that was never seen. */
export const worked = (r) => (!r.used ? '' : now() - r.used < 300 ? 'working now' : `last worked ${past(r.used)}`);
/** An AI that is out of its limit: when it stopped, and when it is back. */
export const halted = (r) => (r.stopped ? `${{ five_hour: '5-hour', seven_day: 'weekly', month: 'monthly' }[r.stopped.k]} limit reached ${past(r.stopped.at)}${r.stopped.resets ? `, back ${when(r.stopped.resets, r.stopped.resets - now() > 72000)} (in ${until(r.stopped.resets)})` : ''}` : '');
const stops = (rows) => rows.filter((r) => r.active !== false && r.stopped).map((r) => `${alert()} ${name(r)}: ${halted(r)}`);

const TAGS = [['five_hour', '5-hour'], ['seven_day', 'weekly'], ['month', 'month']];

/** The two figures worth knowing before starting: where there is most room, and what frees up next. */
export function summary(rows) {
  const open = rows.filter((r) => r.active !== false).map((r) => ({ r, each: TAGS.map(([k, tag]) => ({ tag, ...current(r.windows?.[k]) })).filter((w) => w.pct != null) })).filter((x) => x.each.length);
  if (!open.length) return [];
  const room = open.map(({ r, each }) => [name(r), 100 - Math.max(...each.map((w) => w.pct))]).sort((a, b) => b[1] - a[1])[0];
  const reset = open.flatMap(({ r, each }) => each.filter((w) => w.resets && w.pct > 0).map((w) => [`${name(r)} ${w.tag}`, w.resets])).sort((a, b) => a[1] - b[1])[0];
  return [`Most room now: ${room[0]} (${Math.round(room[1])}% left)`, ...(reset ? [`Next reset: ${reset[0]} in ${until(reset[1])}`] : [])];
}

function line(r, k, tag, cols) {
  const c = current(r.windows?.[k]);
  if (!c) return null;
  const [full, rest] = meter(c.pct, Math.max(10, Math.min(28, cols - 52)));
  const pct = Math.round(c.pct);
  const left = cols >= 72 ? paint(2, `${String(100 - pct).padStart(3)}% left  `) : '';
  const date = k !== 'five_hour';
  const reset = c.resets ? `↻ ${when(c.resets, date)}${cols >= 90 ? ` (in ${until(c.resets)})` : ''}` : 'not started';
  return `  ${paint(2, tag)}  ${paint(shade(c.pct), full)}${paint(2, rest)} ${paint(shade(c.pct), `${String(pct).padStart(3)}%`)}  ${left}${paint(2, reset)}`;
}

/** Beside the name: that it ran out, else when it last worked, else how old its figures are. */
const age = (r) => (r.stopped ? paint(31, `  ${halted(r)}`) : worked(r) ? paint(2, `  ${worked(r)}`)
  : r.t && now() - r.t > 120 ? paint(33, `  ${Math.round((now() - r.t) / 60)} min old`) : '');

/** The dashboard on Windows: every figure in a column of its own, so that the eye can run down them. */
function thinTable(rows, cols) {
  const wide = Math.min(cols - 2, 98);
  const size = Math.max(10, Math.min(30, cols - (cols >= 90 ? 64 : 45)));
  const by = 'by WasiAxis';
  const heading = '◆ LimitRelay  your AI coding limits';
  const out = [`  ${paint('1;36', '◆ LimitRelay')}  ${paint(2, 'your AI coding limits')}${' '.repeat(Math.max(2, wide - heading.length - by.length - 2))}${paint(2, 'by')} ${paint('1;35', 'WasiAxis')}`];
  const many = (r) => rows.some((o) => o !== r && o.provider === r.provider && o.account !== r.account);
  for (const r of rows) {
    const using = r.active && r.account && many(r);
    const old = age(r);
    out.push(paint('38;5;238', `  ${'─'.repeat(wide - 2)}`), `  ${paint(1, name(r))}${using ? `  ${paint(LIVE(), '●')} ${paint('1;32', 'in use')}` : ''}${old}`);
    if (r.note) { out.push(`    ${paint(2, r.note)}`); continue; }
    for (const [k, tag] of TAGS) {
      const c = current(r.windows?.[k]);
      if (!c) continue;
      const [full, rest] = meter(c.pct, size);
      const pct = Math.round(c.pct);
      const reset = c.resets ? `in ${until(c.resets)}`.padEnd(11) : 'not started';
      out.push(`    ${paint(2, tag.padEnd(8))}${paint(shade(c.pct), full)}${paint('38;5;240', rest)}  ${paint(`1;${shade(c.pct)}`, `${String(pct).padStart(3)}%`)}  ${paint(2, `${String(100 - pct).padStart(3)}% left`)}   ${reset}${c.resets && cols >= 90 ? paint(2, `  ${when(c.resets, k !== 'five_hour')}`) : ''}`);
    }
    // a day without use is a flat line that says nothing
    if (r.day?.filter((v) => v != null).length >= 3 && Math.max(...r.day.map((v) => v ?? 0)) >= 5) out.push(`    ${paint(2, 'last 24h')}${r.day.map((v) => (v == null ? paint('38;5;238', '▁') : paint(36, spark([v])))).join('')}`);
  }
  out.push(paint('38;5;238', `  ${'─'.repeat(wide - 2)}`));
  const facts = summary(rows);
  const v = available();
  return [...out, ...(facts.join('   ·   ').length < wide - 2 && facts.length ? [facts.join('   ·   ')] : facts).map((t) => `  ${paint(36, t.length > cols - 3 ? `${t.slice(0, cols - 4)}…` : t)}`),
    ...problems(rows).map((p) => `  ${paint(31, `▲ ${p.name} reports a problem: ${p.text} · ${p.url}`)}`), ...warnings(rows).map((w) => `  ${paint(33, w)}`),
    ...(v ? [`  ${paint('1;32', `↑ LimitRelay ${v} is out · run: limitrelay update`)}`] : [])].join('\n');
}

/** The dashboard: one block per tool or account. */
export function table(rows, cols = process.stdout.columns || 90) {
  if (!rows.length) return 'No supported AI tool found (claude, codex, agy).';
  if (thin()) return thinTable(rows, cols);
  const many = (r) => rows.some((o) => o !== r && o.provider === r.provider && o.account !== r.account);
  const out = [`${paint('1;36', 'LimitRelay')} ${paint(2, '· your AI coding limits')}  ${paint(2, 'by')} ${paint('1;35', 'WasiAxis')}`];
  for (const r of rows) {
    out.push('', `${paint(1, name(r))}${r.active && r.account && many(r) ? ' ●' : ''}${age(r)}`);
    if (r.note) out.push(`  ${paint(2, r.note)}`);
    else out.push(...TAGS.map(([k, tag]) => line(r, k, tag, cols)).filter(Boolean));
    if (r.day?.filter((v) => v != null).length >= 3) out.push(`  ${paint(2, 'last 24h')}  ${paint(36, spark(r.day))}  ${paint(2, '5-hour use, hour by hour')}`);
  }
  const facts = summary(rows);
  if (facts.length) out.push('', ...(facts.join('   ·   ').length < cols ? [facts.join('   ·   ')] : facts).map((t) => paint(36, t)));
  const v = available();
  return [...out, ...problems(rows).map((p) => paint(31, `⚠ ${p.name} reports a problem: ${p.text} · ${p.url}`)), ...warnings(rows).map((w) => paint(33, w)), ...(v ? [paint('1;32', `⬆ LimitRelay ${v} is out · run: limitrelay update`)] : [])].join('\n');
}

/** "At this pace" warnings, one per window that will fill before it resets. */
export function warnings(rows) {
  return rows.flatMap((r) => Object.entries(r.windows ?? {}).filter(([, w]) => w.full > now())
    .map(([k, w]) => `${alert()} ${name(r)} ${Object.fromEntries(TAGS)[k]} limit full around ${when(w.full, w.full - now() > 86400)} at this pace`));
}

const ansi = (code, text) => `\x1b[${code}m${text}\x1b[0m`;
const link = (url, text) => `\x1b]8;;${url}\x07${text}\x1b]8;;\x07`; // terminals without links just show the text

// a piece of the panel carries its plain text, so that widths are right whatever the colours
const piece = (plain, painted = plain) => ({ plain, painted });
const join = (pieces, gap = '') => piece(pieces.map((p) => p.plain).join(gap), pieces.map((p) => p.painted).join(gap));
/** The pieces that fit, in order of importance. */
function fit(pieces, cols, gap) {
  const kept = [];
  for (const p of pieces) {
    if (join([...kept, p], gap.plain).plain.length > cols - 1) break;
    kept.push(p);
  }
  return join(kept.map((p) => p), '').plain ? piece(kept.map((p) => p.plain).join(gap.plain), kept.map((p) => p.painted).join(gap.painted)) : piece('');
}

const SHORT = [['five_hour', '5h'], ['seven_day', 'week'], ['month', 'month']];

/** The running AI, in full: a bar for each window, the figure and when it starts again. */
function mine(r, cols) {
  const width = cols >= 120 ? 12 : cols >= 96 ? 8 : 0;
  const who = name({ provider: r.provider });
  const badge = [r.label, r.called].filter(Boolean).join(' · ');
  const parts = [badge ? piece(`${who}  ${badge} `, `${ansi('1;97', who)} ${ansi('7;1;36', ` ${badge} `)}`) : piece(who, ansi('1;97', who))];
  if (thin()) parts[0] = piece(`● ${parts[0].plain}`, `${ansi(LIVE(), '●')} ${parts[0].painted}`);
  for (const [k, tag] of SHORT) {
    const c = current(r.windows?.[k]);
    if (!c) continue;
    const [full, rest] = width ? meter(c.pct, width) : ['', ''];
    const pct = `${Math.round(c.pct)}%`;
    const reset = c.resets && cols >= 80 ? ` ↻ ${k !== 'five_hour' ? `${new Date(c.resets * 1000).toLocaleDateString('en-US', { weekday: 'short' })} ` : ''}${when(c.resets)}` : '';
    parts.push(piece(`${tag} ${width ? `${full}${rest} ` : ''}${pct}${reset}`,
      `${ansi(2, tag)} ${width ? `${ansi(shade(c.pct), full)}${ansi(2, rest)} ` : ''}${ansi(`1;${shade(c.pct)}`, pct)}${ansi(2, reset)}`));
  }
  if (parts.length === 1) parts.push(piece(r.note || 'no reading yet', ansi(2, r.note || 'no reading yet')));
  return join(parts, '  ');
}

/** Every other AI, short: its fullest window decides the colour. */
function other(row) {
  const r = { ...row, called: '' }; // short: the names are in the full panel
  const each = SHORT.map(([k]) => current(r.windows?.[k])).filter(Boolean);
  if (!each.length) return r.provider === 'deepseek' && r.note ? piece(`${name(r)} ${r.note}`, ansi(2, `${name(r)} ${r.note}`)) : null;
  const worst = Math.max(...each.map((c) => c.pct));
  const figures = each.map((c) => `${Math.round(c.pct)}%`).join(' ');
  return piece(`● ${name(r)} ${figures}`, `${ansi(shade(worst), '●')} ${ansi(2, name(r))} ${ansi(shade(worst), figures)}`);
}

const chip = (key, label) => (thin() ? piece(`${key} ${label}  `, `${ansi('1;36', key)} ${ansi(2, label)}  `) : piece(` ${key}  ${label}`, `${ansi('7;1', ` ${key} `)} ${ansi(2, label)}`));

/** Speak and picture, on the right of the panel's head; or what is going on with them. */
function desk(keys, room) {
  const own = keys.filter((k) => k.key === 'v' || k.key === 'p');
  const now = own.find((k) => k.now)?.now;
  if (!own.length) return piece('');
  const all = now ? [` ${now.live ? '● ' : ''}${now.what}${now.live ? now.kind === 'listen' ? ' · F3 stops' : ' · F2 when done' : ''} `, ` ${now.live ? now.kind === 'listen' ? '● F3 stops' : '● F2 ends' : now.what} `] : thin() ? [' F2 speak · F3 listen · F4 picture · F6 window · Ctrl+] h all keys ', ' F2 speak · F3 listen · F4 picture ', ' F2 speak · F4 picture '] : [' 🎤 F2  🔊 F3  📷 F4  💬 F6  Ctrl+] h all keys ', ' 🎤 F2  🔊 F3  📷 F4 ', ' 🎤 F2  📷 F4 '];
  const text = all.find((t) => t.length <= room);
  return text ? piece(text, ansi(now?.live ? '1;31' : now ? '33' : '1;35', text)) : piece('');
}

/** The two panel lines shown under a running CLI. */
export function bar(rows, tool, cols, keys = []) {
  const shown = rows.filter((r) => r.active !== false || r.provider === tool)
    .sort((a, b) => (b.provider === tool) - (a.provider === tool) || (b.active === true) - (a.active === true));
  const badge = piece(' LimitRelay ', ansi(thin() ? '30;46' : '1;30;46', ' LimitRelay '));
  const current_ = shown.find((r) => r.provider === tool);
  const others = shown.filter((r) => r !== current_).map(other).filter(Boolean);
  const top = fit([badge, ...(current_ ? [mine(current_, cols)] : []), ...others], cols, piece('   ', ansi(2, ' │ ')));

  // the second line: what is urgent first, then the keys
  const warn = warnings(rows.filter((r) => r.active !== false))[0];
  const low = current_ && SHORT.map(([k, tag]) => ({ tag, c: current(current_.windows?.[k]) })).find((w) => w.c && w.c.pct >= config().crit);
  const move = keys.find((k) => k.key === 'r');
  const account = keys.find((k) => k.key === 'a');
  const v = available();
  const notice = current_?.stopped ? stops([{ ...current_, active: true }])[0] : low ? `${alert()} only ${Math.round(100 - low.c.pct)}% of your ${low.tag === '5h' ? '5-hour limit' : 'week'} left` : warn || (v ? `⬆ ${v} is out: limitrelay update` : '');
  const talk = keys.find((k) => k.key === 'v'), busy = talk?.now;
  const first = [...(busy ? [piece(`${busy.live ? '● ' : ''}${busy.what}`, ansi(busy.live ? '1;31' : 33, `${busy.live ? '● ' : ''}${busy.what}`))] : []), ...(notice ? [piece(notice, ansi(low || warn || current_?.stopped ? '1;33' : '1;32', notice))] : [])];
  const chips = [piece('Ctrl+]', ansi('1;36', 'Ctrl+]')), ...(account ? [chip('a', account.label)] : []), ...(move ? [chip('r', move.label)] : []), ...(talk ? [chip('v', busy?.live ? 'done' : 'speak'), chip('p', 'picture')] : []),
    ...(keys.length ? [chip('d', 'details'), ...(move ? [] : [chip('1', 'other AI')]), chip('?', 'support')] : [piece('menu', ansi(2, 'menu'))])];
  const left = fit([...first, ...chips], cols, piece('  '));
  const brand = 'by WasiAxis';
  const space = cols - 1 - left.plain.length - brand.length;
  const wide = smallWide();
  const lines = (list) => { if (wide && space >= wide + 6) list.clock = spot('small', 1, cols - brand.length - wide - 2, cols, 2); return list; };
  const right = space >= 3 ? `${' '.repeat(space)}${ansi(2, 'by ')}${link(SUPPORT.site, ansi('1;35', 'WasiAxis'))}` : '';
  return lines([top.painted, left.painted + right]);
}

const framedWith = (clock, lines) => { if (clock) lines.clock = clock; return lines; };
/** Where the clock goes in a box: three lines high beside the AIs where there is room, else on the top edge. */
function placeClock(list, height, cols, inner) {
  const wide = smallWide();
  if (!wide) return { room: 0, edge: 0 };
  const longest = Math.max(0, ...list.map((p) => p.plain.length));
  if (list.length >= BIG.high && longest + 3 + BIG.wide <= inner) {
    return { room: BIG.wide + 3, edge: 0, clock: spot('big', 1 + Math.floor((list.length - BIG.high) / 2), 3 + inner - BIG.wide, cols, height) };
  }
  return { room: 0, edge: cols >= 60 ? wide + 2 : 0, clock: cols >= 60 ? spot('small', 0, cols - wide - 3, cols, height) : null };
}
/** When each last worked, at the end of its line, where that fits. */
const withWorked = (list, shown, room) => list.map((p, i) => {
  const said = shown[i] && (shown[i].stopped ? `out since ${past(shown[i].stopped.at)}` : worked(shown[i]));
  return said ? fit([p, piece(said, ansi(shown[i].stopped ? 31 : 2, said))], room + 1, piece('  ')) : p;
});

/** The box on Windows: fine bars as wide as there is room for, and the time left instead of a date. */
function thinBox(rows, tool, cols, keys, height) {
  const inner = cols - 5;
  const shown = [...rows].sort((a, b) => (b.provider === tool) - (a.provider === tool) || (b.active !== false) - (a.active !== false));
  // as wide as the names need, where there is room
  const label = cols >= 110 ? Math.max(26, Math.min(42, 2 + Math.max(0, ...shown.map((r) => name(r).length)))) : cols >= 90 ? 26 : 20;
  const timed = cols >= 76;
  const size = Math.max(4, Math.min(cols >= 170 && cols < 190 ? 16 : 22, Math.floor((inner - label - 4 - 2 * (5 + 5 + (timed ? 11 : 0))) / 2)));
  const cellWide = 5 + size + 5 + (timed ? 11 : 0);
  const cell = (tag, w) => {
    const c = current(w);
    if (!c) return piece(' '.repeat(cellWide));
    const [full, rest] = meter(c.pct, size);
    const pct = `${String(Math.round(c.pct)).padStart(4)}%`;
    const left = timed ? `  ${(c.resets ? until(c.resets) : 'unused').padEnd(9)}` : '';
    return piece(`${tag.padEnd(5)}${full}${rest}${pct}${left}`, `${ansi(2, tag.padEnd(5))}${ansi(shade(c.pct), full)}${ansi('38;5;240', rest)}${ansi(`1;${shade(c.pct)}`, pct)}${ansi(2, left)}`);
  };
  const line = (r) => {
    const here = r.provider === tool && r.active !== false;
    const text = `${name(r)}${r.account && r.active === false && !r.label ? ` (${r.account})` : ''}`;
    const cut = (text.length > label - 2 ? `${text.slice(0, label - 3)}…` : text).padEnd(label - 2);
    const head = piece(`${here ? '●' : ' '} ${cut}`, `${here ? ansi(LIVE(), '●') : ' '} ${ansi(here ? '1;97' : r.active === false ? '2' : '0', cut)}`);
    if (r.note) { const note = r.note.slice(0, Math.max(inner - label - 2, 0)); return fit([head, piece(note, ansi(2, note))], inner + 1, piece('  ')); }
    return fit([head, ...(r.windows.month ? [cell('mon', r.windows.month)] : [cell('5h', r.windows.five_hour), cell('week', r.windows.seven_day)])], inner + 1, piece('  '));
  };
  const warn = warnings(rows.filter((r) => r.active !== false))[0];
  const v = available();
  const out_ = stops(rows)[0];
  const facts = out_ || warn || summary(rows).join('   ·   ') || 'Waiting for the first reading…';
  const note = (v ? `↑ ${v} is out: limitrelay update   ${facts}` : facts).slice(0, Math.max(inner, 0));
  const chips = fit([piece('Ctrl+] then  ', `${ansi(2, 'Ctrl+] then')}  `), ...['a', 'r', 'f', 'l', 'b', 'c', 'n', 'd', 'm', '1', '2', '3', '4', '5', '6', '7', '8', '9', '?'].flatMap((x) => keys.filter((k) => k.key === x)).map((k) => chip(k.key, k.label))], inner + 1, piece(''));
  let list = shown.slice(0, Math.max(height - 4, 0)).map(line);
  while (list.length < height - 4) list.push(piece(''));
  const at = placeClock(list, height, cols, inner);
  list = withWorked(list, shown, inner - at.room);
  const edge = (t) => ansi('38;5;240', t);
  const framed = [...list, piece(note, ansi(out_ || warn ? 33 : 36, note)), chips]
    .map((p) => `${edge('│')} ${p.painted}${' '.repeat(Math.max(inner - p.plain.length, 0))} ${edge('│')}`);
  const title = ' LimitRelay ';
  const end = cols >= 60 ? ' used · time to reset ' : '';
  const talk = desk(keys, cols - 7 - title.length - end.length - at.edge);
  const top = `${edge('╭─')}${ansi('1;36', title)}${edge('─'.repeat(Math.max(cols - 5 - title.length - end.length - at.edge - talk.plain.length, 0)))}${talk.painted}${ansi(2, end)}${' '.repeat(at.edge)}${edge('─╮')}`;
  return framedWith(at.clock, [top, ...framed, edge(`╰${'─'.repeat(Math.max(cols - 3, 0))}╯`)]);
}

/** The same box Claude Code shows, drawn in the lines under any other CLI: every AI, where to go and which keys. */
export function box(rows, tool, cols, keys, height) {
  if (thin()) return thinBox(rows, tool, cols, keys, height);
  const inner = cols - 5; // the frame and a space on each side; the last column stays free
  const shown = [...rows].sort((a, b) => (b.provider === tool) - (a.provider === tool));
  const width = cols >= 100 ? 10 : 6;
  const dated = cols >= 108;
  const timed = cols >= 80;
  const cell = (tag, w, day) => {
    const c = current(w);
    if (!c) return piece(''.padEnd(tag.length + width + 6 + (dated ? 23 : timed ? 14 : 0)));
    const [full, rest] = meter(c.pct, width);
    const pct = `${String(Math.round(c.pct)).padStart(3)}%`;
    const reset = dated || timed ? `  ${(c.resets ? `↻ ${day && !dated ? new Date(c.resets * 1000).toLocaleDateString('en-US', { weekday: 'short' }) : when(c.resets, day)}` : 'not started').padEnd(dated ? 21 : 12)}` : '';
    return piece(`${tag} ${full}${rest} ${pct}${reset}`, `${ansi(2, tag)} ${ansi(shade(c.pct), full)}${ansi(2, rest)} ${ansi(`1;${shade(c.pct)}`, pct)}${ansi(2, reset)}`);
  };
  const line = (r) => {
    const here = r.provider === tool && r.active !== false;
    const title = `${here ? '▶' : ' '} ${name(r)}${r.account && r.active === false && !r.label ? ` (${r.account})` : ''}`;
    const label = title.length > 24 ? `${title.slice(0, 23)}…` : title.padEnd(24);
    const head = piece(label, ansi(here ? '1;36' : '1', label));
    if (r.note) return fit([head, piece(r.note.slice(0, Math.max(inner - 26, 0)), ansi(2, r.note.slice(0, Math.max(inner - 26, 0))))], inner + 1, piece('  '));
    return fit([head, ...(r.windows.month ? [cell('month', r.windows.month, true)] : [cell('5h', r.windows.five_hour, false), cell('week', r.windows.seven_day, true)])], inner + 1, piece('  '));
  };
  const warn = warnings(rows.filter((r) => r.active !== false))[0];
  const v = available();
  const out_ = stops(rows)[0];
  const facts = out_ || warn || summary(rows).join('   ·   ') || 'Waiting for the first reading…';
  const note = v ? `⬆ ${v} is out: limitrelay update   ${facts}` : facts;
  const tight = (t) => t.slice(0, Math.max(inner, 0));
  const chips = fit([piece('Ctrl+] then', ansi('1;36', 'Ctrl+] then')), ...['a', 'r', 'f', 'l', 'b', 'c', 'n', 'd', 'm', '1', '2', '3', '4', '5', '6', '7', '8', '9', '?'].flatMap((x) => keys.filter((k) => k.key === x)).map((k) => chip(k.key, k.label))], inner + 1, piece(' '));
  const body = height - 2;
  let list = shown.slice(0, Math.max(body - 2, 0)).map(line);
  while (list.length < body - 2) list.push(piece(''));
  const at = placeClock(list, height, cols, inner);
  list = withWorked(list, shown, inner - at.room);
  const framed = [...list, piece(tight(note), ansi(out_ || warn ? 33 : 36, tight(note))), chips]
    .map((p) => `${ansi(2, '│')} ${p.painted}${' '.repeat(Math.max(inner - p.plain.length, 0))} ${ansi(2, '│')}`);
  const mineNow = shown.find((r) => r.provider === tool && r.active !== false && r.label);
  const title = (mineNow ? ` LimitRelay · this window: ${name({ provider: tool })} account "${mineNow.label}" ` : ' LimitRelay by WasiAxis · used % and reset time ').slice(0, Math.max(cols - 5 - at.edge, 0));
  const talk = desk(keys, cols - 7 - title.length - at.edge);
  const top = `${ansi(2, '╭─')}${ansi('1;36', title)}${ansi(2, '─'.repeat(Math.max(cols - 5 - title.length - at.edge - talk.plain.length, 0)))}${talk.painted}${ansi(2, `${' '.repeat(at.edge)}─╮`)}`;
  return framedWith(at.clock, [top, ...framed, ansi(2, `╰${'─'.repeat(Math.max(cols - 3, 0))}╯`)]);
}

const short = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${Math.round(n / 1e3)}k` : String(n));

export function modelTable(usage) {
  const names = [...new Set([...Object.keys(usage.five_hour), ...Object.keys(usage.seven_day)])]
    .sort((a, b) => (usage.seven_day[b]?.[3] || 0) - (usage.seven_day[a]?.[3] || 0));
  if (!names.length) return '  no figures found in session files on this computer for the last week (newer Codex keeps them in its own database)';
  const out = [`  ${'model'.padEnd(34)}${'window'.padEnd(8)}${'replies'.padStart(8)}${'input'.padStart(9)}${'cached'.padStart(9)}${'output'.padStart(9)}`];
  for (const m of names) {
    for (const [k, tag] of [['five_hour', '5h'], ['seven_day', 'week']]) {
      const v = usage[k][m] || [0, 0, 0, 0];
      out.push(`  ${(tag === '5h' ? m : '').padEnd(34)}${tag.padEnd(8)}${String(v[0]).padStart(8)}${v.slice(1).map((n) => short(n).padStart(9)).join('')}`);
    }
  }
  if (usage.skipped) out.push(`  ${usage.skipped} compressed session file(s) skipped: Node 22.15+ reads them`);
  return out.join('\n');
}

/** One line for a CLI's own status line, which is all the panel there is on Windows. */
export function statusText(title, windows) {
  const plain = process.env.NO_COLOR !== undefined;
  const c = (code, text) => (plain ? text : ansi(code, text));
  const parts = SHORT.map(([k, tag]) => {
    const w = current(windows?.[k]);
    if (!w) return '';
    const [full, rest] = meter(w.pct, 8);
    return `${c(2, tag)} ${c(shade(w.pct), full)}${c(2, rest)} ${c(shade(w.pct), `${Math.round(w.pct)}%`)}${w.resets ? c(2, thin() ? ` ${until(w.resets)}` : ` ↻ ${when(w.resets, k !== 'five_hour')}`) : ''}`;
  });
  // the account is a badge of its own, so that two windows are told apart at a glance
  const [tool, ...who] = title.split(' · ');
  const head = plain || !who.length ? c(1, title) : `${c(1, tool)} ${c('1;7;32', ` ${who.join(' · ')} `)}`;
  return [`${c(LIVE(), '●')} ${head}`, ...parts].filter(Boolean).join(c('38;5;240', '  │  '));
}

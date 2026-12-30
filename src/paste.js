// What was copied from a web page, Word, a spreadsheet or a mail, with its tables, lists and headings written the way every
// AI reads them (Markdown). Plain functions without the browser or Node: the windows and the terminal use the same ones.
const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', hellip: '…', bull: '•', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', copy: '©', reg: '®', trade: '™', euro: '€', pound: '£', middot: '·', times: '×', zwnj: '\u200c', zwj: '\u200d', rlm: '', lrm: '' };
const VOID = /^(br|hr|img|input|meta|link|col|wbr|base|area|source|o:p)$/, HIDDEN = /^(style|script|head|title|template|noscript|svg|button|select|textarea)$/;
const BLOCK = /^(p|div|section|article|main|header|footer|aside|nav|figure|figcaption|address|dl|dt|dd|body|html|form|fieldset|center|details|summary|ul|ol|li|table|pre|blockquote|hr|h[1-6])$/;
const CLOSES = { li: /^li$/, tr: /^(tr|td|th)$/, td: /^(td|th)$/, th: /^(td|th)$/, p: /^p$/, tbody: /^(thead|tbody|tr|td|th)$/, tfoot: /^(thead|tbody|tr|td|th)$/ }, STOPS = { li: /^(ul|ol)$/, tr: /^table$/, td: /^(tr|table)$/, th: /^(tr|table)$/, p: /./, tbody: /^table$/, tfoot: /^table$/ };
const plainly = (t) => t.replace(/&(?:#(\d{1,7})|#x([0-9a-f]{1,6})|(\w{2,8}));/gi, (all, d, x, name) => { const n = d ? Number(d) : x ? parseInt(x, 16) : 0; return n ? (n < 0x110000 ? String.fromCodePoint(n) : '') : NAMED[name] ?? all; });

let gathers = null; // the pictures of what is read now, when somebody wants them
/** A picture's place in the text. Signs and trackers are none; the same one twice is one. */
function pictured(k, raw) {
  const size = (n) => Number(/^\s*([\d.]+)(px)?\s*$/.exec(about(k, n))?.[1] ?? /^\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)/.exec(k.tag === 'svg' ? about(k, 'viewbox') : '')?.[n === 'width' ? 1 : 2] ?? NaN), w = size('width'), h = size('height'), alt = about(k, k.tag === 'svg' ? 'aria-label' : 'alt').replace(/\s+/g, ' ').trim().slice(0, 120);
  if (alt.length <= 14 && /^(\p{Extended_Pictographic}|\p{Regional_Indicator}|[\d#*]\ufe0f?\u20e3)/u.test(alt)) return alt; // a face in a message is a picture on many pages
  if (w <= 32 || h <= 32 || (k.tag === 'svg' && !(w && h) && !/width|height/.test(about(k, 'style'))) || /\bemoji\b/i.test(about(k, 'class'))) return alt.length <= 4 ? alt : '';
  let from = k.tag === 'svg' ? raw : about(k, 'src') || about(k, 'data-src'); if (/^\/\//.test(from)) from = `https:${from}`;
  if (k.tag === 'canvas' || !from || (k.tag === 'img' && !/^(https?:|blob:|data:image\/)/i.test(from))) { gathers.lost++; return ''; }
  let n = gathers.pics.findIndex((p) => p.from === from); if (n < 0) { if (gathers.pics.length >= 8) { gathers.lost++; return ''; } n = gathers.pics.push({ kind: k.tag, from, alt }) - 1; }
  return ` [Picture ${n + 1} …] `;
}
const find = (e, test) => { for (const k of e.kids) if (k.tag) { if (test(k)) return k; const f = find(k, test); if (f) return f; } return null; };

function tree(html) {
  const top = { tag: '', more: '', kids: [] }, open = [top];
  for (const { 0: all, 1: end, 2: name, 3: more, index } of html.matchAll(/<!--[\s\S]*?-->|<!\[[^>]*>|<[!?][^>]*>|<(\/?)([a-z][\w:-]*)((?:"[^"]*"|'[^']*'|[^'">])*)>|[^<]+|</gi)) {
    if (!name) { if (!/^<[!?]/.test(all)) open.at(-1).kids.push(plainly(all)); continue; }
    const tag = name.toLowerCase();
    if (end) { for (let i = open.length - 1; i > 0; i--) if (open[i].tag === tag) { if (tag === 'svg') open[i].raw = html.slice(open[i].at, index + all.length); open.length = i; break; } continue; }
    if (CLOSES[tag]) for (let i = open.length - 1; i > 0; i--) { if (CLOSES[tag].test(open[i].tag)) { open.length = i; if (tag !== 'tr' && tag !== 'tbody') break; } else if (STOPS[tag].test(open[i].tag)) break; }
    const e = { tag, more, kids: [], ...(tag === 'svg' ? { at: index } : {}) };
    open.at(-1).kids.push(e);
    if (!VOID.test(tag) && !/\/\s*$/.test(more) && open.length < 400) open.push(e);
  }
  return top;
}
const about = (e, name) => plainly(new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'>]+))`, 'i').exec(e.more)?.slice(1).find((x) => x !== undefined) ?? '');
const all = (e, tag, within = []) => { for (const k of e.kids) if (k.tag) { if (tag.test(k.tag)) within.push(k); else if (k.tag !== 'table') all(k, tag, within); } return within; };
const has = (e, test) => e.kids.some((k) => k.tag && (test(k) || has(k, test)));

/** Words in one line, with what is bold, code or a link. */
function words(e) {
  return e.kids.map((k) => {
    if (typeof k === 'string') return k.replace(/[ \t\r\n\u00a0]+/g, ' ');
    if (k.tag === 'br') return '\n';
    if (gathers && /^(img|svg|canvas)$/.test(k.tag)) return pictured(k, k.raw);
    if (k.tag === 'input' && /checkbox/i.test(about(k, 'type'))) return /\bchecked\b/i.test(k.more) ? '[x] ' : '[ ] ';
    if (HIDDEN.test(k.tag)) return '';
    const sum = about(k, 'data-math') || (/^(span|div)$/.test(k.tag) && /\bmath\b/.test(about(k, 'class')) ? about(k, 'data-tex') || about(k, 'data-latex') : ''); if (sum) return `$${sum.trim()}$`;
    if (k.tag === 'math' || /\bkatex\b/.test(about(k, 'class'))) { const tex = find(k, (x) => x.tag === 'annotation' && /tex/i.test(about(x, 'encoding'))); if (tex) return `$${words(tex).trim()}$`; } // a formula is there twice: as it is seen, and as it was written
    const t = words(k), bare = t.trim(), style = about(k, 'style'), around = (a) => (bare && !bare.includes('\n') ? t.replace(bare, () => a + bare + a) : t);
    if (/\[Picture \d …\]/.test(t)) return BLOCK.test(k.tag) ? `\n${t}\n` : t;
    if (k.tag === 'a') { const to = about(k, 'href'); if (/^[#¶§]?$/.test(bare) && !has(k, (x) => x.tag === 'img')) return ''; return bare && /^https?:\/\//i.test(to) && !/[\s()]/.test(to) && !bare.includes('\n') ? (bare.replace(/\/$/, '') === to.replace(/\/$/, '') ? to : `[${bare.replace(/[[\]]/g, '')}](${to})`) : t; }
    if (/^(code|kbd|samp|tt)$/.test(k.tag)) return bare.includes('`') ? t : around('`');
    const weight = /font-weight:\s*(\w+)/i.exec(style)?.[1];
    if (weight ? /^(bold|[6-9]00)$/i.test(weight) : /^(b|strong)$/.test(k.tag)) return /^[^*]+$/.test(bare) ? around('**') : t;
    if ((/^(i|em)$/.test(k.tag) && !/font-style:\s*normal/i.test(style)) || /font-style:\s*italic/i.test(style)) return /^[^*]+$/.test(bare) ? around('*') : t;
    if (/^(s|del|strike)$/.test(k.tag)) return around('~~');
    return BLOCK.test(k.tag) ? `\n${t}\n` : t;
  }).join('');
}
const lineOf = (e) => words(e).replace(/ *\n */g, '\n').replace(/\n{2,}/g, '\n').replace(/ {2,}/g, ' ').trim();
const inOne = (e) => lineOf(e).replace(/\*\*/g, '').replace(/\n/g, ' ');

function grid(e) {
  const rows = all(e, /^tr$/).map((r) => ({ head: r.kids.some((k) => k.tag === 'th'), cells: r.kids.filter((k) => /^t[dh]$/.test(k.tag ?? '')).flatMap((c) => [lineOf(c).replace(/\n/g, ' ').replace(/[\\|]/g, (c, i, all) => (c === '|' || /^\\*\|/.test(all.slice(i, i + 40)) ? '\\' + c : c)), ...Array(Math.min(30, Math.max(1, Number(about(c, 'colspan')) || 1) - 1)).fill('')]) })).filter((r) => r.cells.some(Boolean));
  let wide = Math.max(0, ...rows.map((r) => r.cells.length));
  while (wide && rows.every((r) => !r.cells[wide - 1])) wide--; // empty columns at the end of a sheet
  if (wide < 2 || rows.length < 2) return null;
  const line = (list) => `| ${Array.from({ length: wide }, (_, i) => list[i] ?? '').join(' | ')} |`;
  return [line(rows[0].cells.map((c) => c.replace(/^\*\*(.*)\*\*$/, '$1'))), `|${' --- |'.repeat(wide)}`, ...rows.slice(1).map((r) => line(r.cells))].join('\n');
}
function listed(e, deep = 0) {
  let n = Number(about(e, 'start')) || 1;
  return e.kids.filter((k) => k.tag).map((k) => {
    if (/^[uo]l$/.test(k.tag)) return listed(k, deep + 1);
    if (k.tag !== 'li') return '';
    const inner = [], own = { kids: k.kids.filter((x) => { if (/^[uo]l$/.test(x.tag ?? '')) { inner.push(listed(x, deep + 1)); return false; } return true; }) };
    const pad = '   '.repeat(deep), mark = e.tag === 'ol' ? `${n++}.` : '-';
    return [`${pad}${mark} ${lineOf(own).replace(/\n/g, `\n${pad}   `)}`, ...inner].filter((t) => t.trim()).join('\n');
  }).filter(Boolean).join('\n');
}
const LANGS = new Set('python javascript typescript js ts jsx tsx java c c++ cpp c# csharp go rust ruby php swift kotlin dart sql html css scss json yaml yml xml bash shell sh zsh powershell markdown md text plaintext txt mermaid latex r scala perl lua diff dockerfile toml ini graphql vue svelte'.split(' ')); // the title over a piece of code
function blocks(e) {
  const all_ = [], out = { push: (text, near = false) => all_.push({ text, near }) }; let run = [];
  const flush = () => { const t = lineOf({ kids: run }); run = []; if (t) out.push(t); };
  for (const k of e.kids) {
    if (!k.tag || k.tag === 'svg' || (!BLOCK.test(k.tag) && !has(k, (x) => BLOCK.test(x.tag)))) { run.push(k); continue; }
    flush();
    if (HIDDEN.test(k.tag)) continue;
    const word = k.tag === 'p' && /mso-list:\s*l\d+\s+level(\d)/i.exec(about(k, 'style')); // Word writes its lists as lines with a sign in front
    if (word) { const sign = find(k, (x) => /mso-list:\s*ignore/i.test(about(x, 'style'))), m = sign ? lineOf(sign) : ''; if (sign) sign.kids = []; const t = lineOf(k).replace(/\n/g, ' '); if (t) out.push(`${'   '.repeat(Number(word[1]) - 1)}${/^\w{1,3}[.)]$/.test(m) ? (/^\d/.test(m) ? m.replace(')', '.') : `- ${m}`) : '-'} ${t}`, 'list'); continue; }
    if (/^h[1-6]$/.test(k.tag)) { const t = inOne(k); if (t) out.push(`${'#'.repeat(Number(k.tag[1]))} ${t}`); }
    else if (/^[uo]l$/.test(k.tag)) out.push(listed(k));
    else if (k.tag === 'hr') out.push('---');
    else if (k.tag === 'pre' || /\b(view-lines|cm-content)\b/.test(about(k, 'class'))) { // its lines may be boxes; its title and buttons are not the code
      const raw = (x) => x.kids.reduce((s, y) => s + (typeof y === 'string' ? y : y.tag === 'br' ? '\n' : HIDDEN.test(y.tag) ? '' : BLOCK.test(y.tag) ? `${s && !s.endsWith('\n') ? '\n' : ''}${raw(y)}\n` : raw(y)), '');
      const inner = find(k, (x) => x.tag === 'code' || /\b(cm-content|view-lines)\b/.test(about(x, 'class'))), only = inner && !has(k, (x) => x.tag === 'code' && x !== inner) ? inner : k, lang = /\blanguage-([\w+#-]{1,20})/.exec(`${about(only, 'class')} ${about(k, 'class')}`)?.[1] ?? '';
      const code = raw(only).replace(/^\n|\s+$/g, ''), fence = code.includes('```') ? '````' : '```'; const over = all_.at(-1), inside_ = only !== k && !lang ? raw({ kids: k.kids.filter((x) => x !== only && !(typeof x !== 'string' && has(x, (y) => y === only))) }).trim() : '', title = (s) => { const w = /^(\w[\w+#.-]{0,14})(\s*(copy|download|run|edit|code|collapse|wrap)){0,4}$/i.exec(s ?? '')?.[1].toLowerCase(); return LANGS.has(w) ? w : ''; }, above = title(over?.text), its = above || title(inside_); if (above) all_.pop(); if (code) out.push(`${fence}${lang || its}\n${code}\n${fence}`); }
    else if (k.tag === 'blockquote') out.push(blocks(k).split('\n').map((l) => `> ${l}`.trimEnd()).join('\n'));
    else if (k.tag === 'table' && !has(k, (x) => x.tag === 'table')) out.push(grid(k) ?? all(k, /^t[dh]$/).map(blocks).filter(Boolean).join('\n'));
    else { const leaf = k.tag === 'div' && !has(k, (x) => BLOCK.test(x.tag)), t = blocks(k); if (t || (leaf && has(k, (x) => x.tag === 'br'))) out.push(t, leaf && 'line'); }
  }
  flush();
  let text = '';
  for (const [i, x] of all_.entries()) if (x.text.trim() || x.near === 'line') text += (i ? (x.near && x.near === all_[i - 1].near ? '\n' : '\n\n') : '') + x.text;
  return text.replace(/\n{3,}(?![^`]*\n```)/g, '\n\n').replace(/^\n+|\s+$/g, '');
}
// from a program for code, with its colours: only its plain text is right. The code in an answer or an article is not meant by this
const EDITOR = /class\s*=\s*["'][^"']*\b(blob-code|blob-num|hljs|lineno|linenos|CodeMirror|monaco|view-line)/i;
const ofCode = (html) => (EDITOR.test(html.replace(/<pre[\s>][\s\S]*?<\/pre>/gi, '')) && (/\bblob-(code|num)|\blineno/i.test(html) || !/<(p|h[1-6]|li|blockquote)[\s>]/i.test(html))) || /^(\s|<(meta|html|head|body|!--)[^>]*>|<\/head>)*<(div|span)[^>]*white-space:\s*pre;/i.test(html);
// nothing that a terminal would take for a key
const safe = (t) => t.replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, '').trim();
/** Empty when there is nothing in it that plain text would lose: ordinary words and code are pasted as they always were. */
export function markdown(html) {
  if (!html || html.length > 2000000 || !/<(table|li|h[1-6])[\s>]/i.test(html) || ofCode(html)) return '';
  const text = safe(blocks(tree(html)));
  return /^(\||#{1,6} |\s*(-|\d+\.) )/m.test(text) ? text : '';
}
/** Text that brings its own marks, as every AI writes them. One # alone can be a remark in a script. */
const marked_ = (t) => /^#{2,6} \S|^```|\*\*[^\s*][^\n]*?\*\*|^\s*\|?\s*:?-{3,}:?\s*\|/m.test(t ?? '');
/** For the message box: everything that has a shape, and the pictures, sketches and diagrams with their places. Null: paste it plainly. */
export function copied(html, plain = '') {
  const own = () => (marked_(plain) ? { text: safe(plain.replace(/\r\n?/g, '\n')), pics: [], lost: 0 } : null); // from a phone's app, a file or a terminal: no page, but the marks
  if (html && ofCode(html) || /^\s*https?:\/\/\S+\s*$/.test(plain)) return null;
  if (!html || html.length > 12000000) return own();
  if (!/<(table|li|h[1-6]|pre|code|blockquote|img|svg|canvas|hr|b|strong|i|em|a|s|del|math)[\s>/]|font-weight:\s*(bold|[6-9]00)|font-style:\s*italic|mso-list:/i.test(html)) return own();
  const mine = gathers = { pics: [], lost: 0 }; let text;
  try { text = safe(blocks(tree(html))); } finally { gathers = null; }
  if (!mine.pics.length && !mine.lost) {
    if (/^```[^\n]*\n[\s\S]*\n```$/.test(text) && text.split('```').length === 3) return null; // only code
    if (marked_(plain)) return { text: safe(plain.replace(/\r\n?/g, '\n')), ...mine }; // a Copy button: its plain text has the marks already, better than we can read them
  }
  return { text, ...mine };
}

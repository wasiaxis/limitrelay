// Sharing what was said: messages chosen in the chat window or the phone app, as words for WhatsApp and mail or as a picture
// with every message in a bubble of its own. Nothing is sent from here: the app you choose shows it to you first.
const PRIVATE = [/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g, /\b(?:sk|pk|rk)[-_][\w-]{20,}/g, /\bgh[oprsu]_\w{20,}|\bgithub_pat_\w{20,}|\bnpm_\w{30,}/g, /\bA(?:KIA|SIA)[0-9A-Z]{16}\b/g, /\bAIza[\w-]{30,}/g, /\bxox[abeprs]-[\w-]{10,}/g, /\beyJ[\w-]{8,}\.[\w-]{8,}\.[\w-]{8,}/g];
const NAMED_AS = /((?:password|passwd|secret|api[_-]?key|access[_-]?token|auth[_-]?token)["']?\s*[:=]\s*["']?)([^\s"'`,;|]{6,})/gi;
/** Keys and passwords do not travel along: [the text, how many were covered]. */
export function covered(text) {
  let n = 0; const dots = () => { n++; return '••••••'; };
  let t = String(text); for (const p of PRIVATE) t = t.replace(p, dots);
  return [t.replace(NAMED_AS, (all, name, what) => (/^•/.test(what) ? all : name + dots())), n];
}
const cellsOf = (l) => l.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
const isLine = (l) => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(l ?? '') && l.includes('|');
/** A message in its parts: headings, points, tables, code and ordinary lines. */
export function partsOf(text) {
  const out = [];
  for (const piece of String(text).trim().split(/(```[\s\S]*?(?:```|$))/)) {
    if (piece.startsWith('```')) { out.push({ kind: 'code', text: piece.replace(/^```[^\n]*\n?/, '').replace(/\n?\s*```$/, '') }); continue; }
    const lines = piece.split('\n');
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i]; let m;
      if (!l.trim()) { if (out.length && out.at(-1).kind !== 'gap') out.push({ kind: 'gap' }); }
      else if (l.includes('|') && isLine(lines[i + 1])) { const rows = [cellsOf(l)]; i++; while (lines[i + 1]?.includes('|')) rows.push(cellsOf(lines[++i])); out.push({ kind: 'table', rows }); }
      else if ((m = /^\s*#{1,6}\s+(.+)$/.exec(l))) out.push({ kind: 'head', text: m[1] });
      else if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(l)) out.push({ kind: 'gap' });
      else if ((m = /^(\s*)([-*+•]|\d{1,3}[.)])\s+(.+)$/.exec(l))) out.push({ kind: 'point', deep: Math.min(3, m[1].length >> 1), sign: /\d/.test(m[2]) ? m[2] : '•', text: m[3] });
      else out.push({ kind: 'line', text: l.replace(/^\s*>\s?/, '') });
    }
  }
  while (out.at(-1)?.kind === 'gap') out.pop();
  return out;
}
const unlinked = (t) => t.replace(/!?\[([^\]]+)\]\(([^)\s]+)\)/g, (all, name, to) => (/^https?:/.test(to) && to !== name ? `${name} (${to})` : name));
const bare_words = (t) => unlinked(t).replace(/\*\*([^*]+)\*\*|__([^_]+)__/g, (all, a, b) => a ?? b).replace(/`([^`]+)`/g, '$1');
const rightward = (t) => { const w = t.replace(/```[\s\S]*?(```|$)|`[^`\n]*`|https?:\S+/g, ''), n = (w.match(/[\u0590-\u08ff]/g) ?? []).length; return n > 1 && n >= (w.match(/[a-z]/gi) ?? []).length / 2; };
/** For any app: `stars` writes *bold* as WhatsApp reads it, without it no sign is left over. A table is one short paragraph for every line of it. */
export function asWords(text, stars = true) {
  const plain_ = (t) => bare_words(t).replace(/\*/g, '').trim(), bold = (t) => (stars ? `*${plain_(t)}*` : plain_(t)), say = !stars ? bare_words : (t) => unlinked(t).replace(/\*\*([^*]+)\*\*|__([^_]+)__/g, (all, a, b) => `*${(a ?? b).trim()}*`).replace(/`([^`]+)`/g, '$1');
  return partsOf(text).map((p) => {
    if (p.kind === 'gap') return '';
    if (p.kind === 'code') return stars ? '```\n' + p.text + '\n```' : p.text;
    if (p.kind === 'head') return bold(p.text);
    if (p.kind === 'point') return `${'  '.repeat(p.deep)}${p.sign} ${say(p.text)}`;
    if (p.kind === 'table') { const [head, ...rows] = p.rows; return rows.map((r) => [r[0] ? bold(r[0]) : '', ...r.slice(1).map((c, i) => (c ? `${head[i + 1] ? `${bare_words(head[i + 1])}: ` : ''}${say(c)}` : ''))].filter(Boolean).join('\n')).join('\n\n'); }
    return say(p.text);
  }).join('\n').replace(/\n{3,}/g, '\n\n').trim().split('\n').map((l) => (l && rightward(text) && /^[^a-z\u0590-\u08ff]*[a-z].*[\u0590-\u08ff]/i.test(l) ? '\u200f' + l : l)).join('\n'); // such a line begins at the right also when its first word is English
}
const safe_ = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** For Word, Google Docs, Gmail and Slack: real headings, lists and tables with their lines, from the right where the words are. */
export function asPage(text) {
  const way = rightward(text) ? ' dir="rtl" style="text-align:right"' : '', say = (t) => safe_(t).replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*|__([^_]+)__/g, (all, a, b) => `<b>${a ?? b}</b>`).replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '<a href="$2">$1</a>').replace(/\[([^\]]+)\]\([^)\s]+\)/g, '$1');
  let out = '', list = ''; const shut = () => { if (list) out += `</${list}>`; list = ''; };
  for (const p of partsOf(text)) {
    if (p.kind === 'point') { const kind = p.sign === '•' ? 'ul' : 'ol'; if (list !== kind) { shut(); out += kind === 'ol' ? `<ol start="${parseInt(p.sign, 10) || 1}">` : '<ul>'; list = kind; } out += `<li${p.deep ? ` style="margin-inline-start:${p.deep * 18}px"` : ''}>${say(p.text)}</li>`; continue; }
    if (p.kind === 'gap') continue; shut();
    if (p.kind === 'head') out += `<h3>${say(p.text)}</h3>`;
    else if (p.kind === 'code') out += `<pre dir="ltr" style="text-align:left;background:#f2f4f3;padding:8px;font-family:Consolas,Menlo,monospace">${safe_(p.text)}</pre>`;
    else if (p.kind === 'table') out += `<table${way ? ' dir="rtl"' : ''} style="border-collapse:collapse;margin:8px 0">${p.rows.map((r, i) => `<tr>${p.rows[0].map((_, k) => { const tag = i ? 'td' : 'th'; return `<${tag} style="border:1px solid #b8c2bd;padding:6px 10px;text-align:${way ? 'right' : 'left'}${i ? '' : ';background:#eef2f0'}">${say(r[k] ?? '')}</${tag}>`; }).join('')}</tr>`).join('')}</table>`;
    else out += `<p>${say(p.text)}</p>`;
  }
  shut(); return `<div${way}>${out}</div>`;
}
/** Several messages in one text, each under the name of who said it. */
export function asOne(list, name, stars = true) {
  if (list.length === 1) return asWords(list[0].text, stars);
  const b = stars ? '*' : '';
  return list.map((m) => `${m.who === 'user' ? `👤 ${b}You${b}` : `🤖 ${b}${name}${b}`}\n${asWords(m.text, stars)}`).join('\n\n──────────\n\n');
}

// ---- from here on the page around it is needed ----
/** The messages as pictures, drawn here: bubbles as in the chat, a new picture where one gets too long. */
export async function asPictures(list, name, from) {
  const W = 760, PAD = 26, IN = 18, css = getComputedStyle(document.documentElement), get = (v, or) => css.getPropertyValue(v).trim() || or, probe = document.createElement('div');
  probe.className = 'say ur'; probe.style.position = 'absolute'; probe.style.visibility = 'hidden'; from.append(probe);
  const urdu = getComputedStyle(probe).fontFamily, high = parseFloat(getComputedStyle(probe).lineHeight) / parseFloat(getComputedStyle(probe).fontSize) || 2.1; probe.className = 'say'; const plain_ = getComputedStyle(probe).fontFamily; probe.remove();
  const mono = 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace', back = get('--back', '#fff'), ink = get('--ink', '#111'), soft = get('--soft', '#666'), line = get('--line', '#ddd'), card = get('--card', '#fff'), mine = get('--mine', '#dff3e6'), lift = get('--lift', '#eee');
  await document.fonts?.ready;
  const g = document.createElement('canvas').getContext('2d'), arabic = (t) => /[\u0600-\u06ff]/.test(t), right = (t) => { const s = script(t); return s.includes('right'); };
  const face = (t, size, bold, code) => { const ur = !code && arabic(t); return { font: `${bold ? 650 : 400} ${size}px ${code ? mono : ur ? urdu : plain_}`, step: size * (code ? 1.5 : ur ? high : 1.5) }; };
  const fold = (t, font, room) => { // words into lines; a word longer than the line is cut
    g.font = font; const all = [];
    for (const row of t.split('\n')) { let now = ''; for (let w of row.split(/(\s+)/)) { if (g.measureText(now + w).width <= room) { now += w; continue; } if (now.trim()) all.push(now.trimEnd()); now = ''; w = w.trimStart(); while (w && g.measureText(w).width > room) { let n = w.length; while (n > 1 && g.measureText(w.slice(0, n)).width > room) n = Math.max(1, Math.min(n - 1, Math.floor(n * room / g.measureText(w.slice(0, n)).width))); all.push(w.slice(0, n)); w = w.slice(n); } now = w; } all.push(now.trimEnd()); }
    return all;
  };
  /** Rows of a message: how high each is, and how it is drawn at (x, y). */
  const rowsOf = (m, room) => {
    const rows = [], rtl = right(m.text), put = (t, size, { bold, code, inset = 0, sign, colour } = {}) => {
      const f = face(t, size, bold, code), way = !code && (rtl || right(t));
      fold(t, f.font, room - inset - (code ? 20 : 0)).forEach((l, i) => rows.push({ high: f.step, wide: () => { g.font = f.font; return g.measureText(l).width + inset + (code ? 20 : 0); }, draw: (c, x, y, w) => {
        if (code) { c.fillStyle = lift; c.fillRect(x, y, w, f.step + 1); }
        c.font = f.font; c.fillStyle = colour ?? ink; c.direction = way ? 'rtl' : 'ltr'; c.textAlign = way ? 'right' : 'left'; c.textBaseline = 'middle';
        const at = way ? x + w - inset : x + inset + (code ? 10 : 0); c.fillText(l, at, y + f.step / 2); if (sign && !i) { c.fillStyle = soft; c.fillText(sign, way ? x + w - inset + 20 : x + inset - 20, y + f.step / 2); } } }));
    };
    for (const p of partsOf(m.text)) {
      if (p.kind === 'gap') rows.push({ high: 9, wide: () => 0, draw: () => {} });
      else if (p.kind === 'table') {
        const n = Math.max(...p.rows.map((r) => r.length)), size = n > 4 ? 13 : 15, want = Array.from({ length: n }, (_, i) => Math.max(44, ...p.rows.map((r) => { const t = bare_words(r[i] ?? ''); g.font = face(t, size, true).font; return g.measureText(t).width + 22; }))), sum = want.reduce((a, b) => a + b, 0), least = Math.min(70, room / n);
        let wide = want; if (sum > room) { const spare = room - least * n, more = want.map((w) => Math.max(0, w - least)), all = more.reduce((a, b) => a + b, 0) || 1; wide = more.map((x) => least + spare * x / all); }
        const total = wide.reduce((a, b) => a + b, 0);
        p.rows.forEach((r, k) => { const cells_ = Array.from({ length: n }, (_, i) => { const t = bare_words(r[i] ?? ''), f = face(t, size, k === 0); return { t, f, lines: fold(t, f.font, wide[i] - 20) }; }), tall = Math.max(...cells_.map((c) => c.lines.length * c.f.step)) + 12;
          rows.push({ high: tall, wide: () => total, draw: (c, x, y, w) => { const left = rtl ? x + w - total : x; if (k === 0) { c.fillStyle = lift; c.fillRect(left, y, total, tall); } c.strokeStyle = line; c.lineWidth = 1; let at = rtl ? left + total : left; cells_.forEach((e, i) => { if (rtl) at -= wide[i]; c.strokeRect(at + .5, y + .5, wide[i], tall); const way = rtl || right(e.t); c.font = e.f.font; c.fillStyle = k === 0 ? soft : ink; c.direction = way ? 'rtl' : 'ltr'; c.textAlign = way ? 'right' : 'left'; c.textBaseline = 'middle'; e.lines.forEach((l, j) => c.fillText(l, way ? at + wide[i] - 10 : at + 10, y + 6 + (j + .5) * e.f.step)); if (!rtl) at += wide[i]; }); } }); });
      } else put(bare_words(p.text), p.kind === 'head' ? 19 : p.kind === 'code' ? 13 : 16.5, { bold: p.kind === 'head' || /^\*\*[^*]+\*\*:?$/.test(p.text), code: p.kind === 'code', ...(p.kind === 'point' ? { inset: 24 + p.deep * 18, sign: p.sign } : {}) });
    }
    return rows;
  };
  const pages = [[]], MOST = 2600; let used = 0;
  for (const m of list) {
    const me = m.who === 'user', most = W - PAD * 2 - IN * 2 - (me ? 90 : 0); let rows = rowsOf(m, most), first = true;
    while (rows.length) { // a message longer than a picture goes on in the next
      let high_ = 0, n = 0; const free = MOST - used - 70; while (n < rows.length && (high_ + rows[n].high <= free || (!n && !used))) high_ += rows[n++].high;
      if (!n || (n < rows.length && n < 4 && used)) { pages.push([]); used = 0; continue; }
      const own = rows.slice(0, n); rows = rows.slice(n); const wide = Math.min(most, Math.max(60, ...own.map((r) => r.wide())));
      pages.at(-1).push({ me, own, high: high_, wide, name: first ? (me ? 'You' : name) : '' }); used += high_ + (first ? 62 : 40); first = false;
    }
  }
  const out = [];
  for (const page of pages.filter((p) => p.length)) {
    const H = PAD * 2 + 22 + page.reduce((a, b) => a + b.high + IN * 1.5 + 14 + (b.name ? 24 : 0), 0), can = document.createElement('canvas'); can.width = W * 2; can.height = Math.ceil(H * 2);
    const c = can.getContext('2d'); c.scale(2, 2); c.fillStyle = back; c.fillRect(0, 0, W, H); let y = PAD;
    for (const b of page) {
      const w = b.wide + IN * 2, x = b.me ? W - PAD - w : PAD;
      if (b.name) { c.font = `600 13px ${plain_}`; c.fillStyle = soft; c.direction = 'ltr'; c.textAlign = b.me ? 'right' : 'left'; c.textBaseline = 'middle'; c.fillText(b.name, b.me ? W - PAD - 4 : PAD + 4, y + 9); y += 24; }
      const h = b.high + IN * 1.5; c.beginPath(); if (c.roundRect) c.roundRect(x, y, w, h, 18); else c.rect(x, y, w, h); c.fillStyle = b.me ? mine : card; c.fill(); c.strokeStyle = line; c.lineWidth = 1; if (!b.me) c.stroke();
      let at = y + IN * .75; for (const r of b.own) { r.draw(c, x + IN, at, b.wide); at += r.high; } y += h + 14;
    }
    c.font = `500 12px ${plain_}`; c.fillStyle = soft; c.direction = 'ltr'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('LimitRelay', W / 2, H - PAD + 4);
    out.push(await new Promise((r) => can.toBlob(r, 'image/png')));
  }
  return out;
}

/**
 * Choosing messages and sharing them, the same in both pages. `on.box` holds the messages (each element with its `turn`),
 * `on.out(url)` opens an address, `on.name()` is the AI, `on.all()` brings the whole chat, `on.touch` is a phone.
 */
export function sharing(on) {
  const chosen = new Map(), keyOf = (t) => t[0] + '\0' + t[1] + '\0' + (t[2] ?? []).map((s) => s.id).join(), bar = make('div'), files = (all) => all.map((b, i) => new File([b], `chat${all.length > 1 ? `-${i + 1}` : ''}.png`, { type: 'image/png' })); let picking = false, last = null;
  bar.id = 'chosen'; bar.hidden = true; on.bar.before(bar);
  const bubbles = () => [...on.box.querySelectorAll('.say')].filter((e) => e.turn);
  const inOrder = () => { const list = bubbles().filter((e) => chosen.has(keyOf(e.turn))).map((e) => e.turn); return list.filter((t, i) => list.findIndex((o) => keyOf(o) === keyOf(t)) === i).map(asked); };
  const asked = ([who, text, with_]) => ({ who, raw: text, with_, text: text.trim() ? on.shown?.(text) ?? text : '📎 ' + (with_ ?? []).map((s) => s.name).join(', ') });
  const mark_ = () => { for (const e of bubbles()) e.classList.toggle('taken', picking && chosen.has(keyOf(e.turn))); on.box.classList.toggle('picking', picking); };
  const stop = () => { picking = false; chosen.clear(); last = null; bar.hidden = true; mark_(); on.changed?.(false); };
  const toggle = (e, only) => { const k = keyOf(e.turn); if (!only && chosen.has(k)) chosen.delete(k); else chosen.set(k, 1); last = e.turn; if (!chosen.size) return stop(); draw_(); };
  function draw_() {
    const b = (name, sign, act) => { const x = button('', undefined, act); x.append(icon(sign), make('span', '', name)); return x; }, end = button('round', undefined, stop); end.append(icon('x')); end.ariaLabel = 'Stop choosing';
    bar.replaceChildren(end, make('b', '', chosen.size + (chosen.size === 1 ? ' message' : ' messages')), b('All', 'tick', () => { for (const e of bubbles()) chosen.set(keyOf(e.turn), 1); draw_(); }),
      ...(on.touch && chosen.size === 1 ? [b('Words', 'text', () => { const e = bubbles().find((x) => chosen.has(keyOf(x.turn))); stop(); if (!e) return; e.classList.add('words_'); getSelection().selectAllChildren(e); })] : []),
      b('Copy', 'copy', () => { copyWords(inOrder()); stop(); }), b('Share', 'share', () => { const list = inOrder(); stop(); sheet_(list); }));
    bar.hidden = false; mark_();
  }
  const begin_ = (e) => { picking = true; toggle(e, true); on.changed?.(true); };
  const copyWords = async (list) => {
    const [text, hid] = covered(asOne(list, on.name())), html = '<meta charset="utf-8">' + list.map((m) => (list.length > 1 ? `<h4 style="margin:14px 0 4px;color:#5a6b62">${m.who === 'user' ? 'You' : safe_(on.name())}</h4>` : '') + asPage(covered(m.text)[0])).join('<hr>');
    try { await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([text], { type: 'text/plain' }) })]); } catch { try { await navigator.clipboard.writeText(text); } catch { tell('It could not be copied here.'); return false; } }
    const n = remember(list, text); tell('Copied.' + (n ? ' Paste it in another chat: ' + (n === 1 ? 'its attachment comes' : 'its ' + n + ' attachments come') + ' along.' : '') + (hid ? ' Keys and passwords were covered.' : '')); return true;
  };
  // what was copied is known here with its pictures and files, which no clipboard carries: pasted in another chat, they come along
  const note_ = make('div'); note_.id = 'pasting'; note_.hidden = true; on.bar.before(note_);
  const board = (set) => { try { if (set !== undefined) localStorage.setItem('copied', JSON.stringify(set)); const c = JSON.parse(localStorage.getItem('copied')); return c && Date.now() - c.at < 3600000 && c.where === on.address('') ? c : null; } catch { return null; } };
  const bare__ = (t) => String(t ?? '').replace(/\s+/g, ' ').trim();
  function remember(list, plain) {
    const n = list.reduce((a, m) => a + (m.with_?.length ?? 0) + (m.who === 'assistant' ? worthTaking(m.raw ?? '').length : 0), 0);
    board(on.put && n && plain.length < 300000 ? { at: Date.now(), from: on.chat(), where: on.address(''), name: on.name(), plain, n, list: list.map(({ who, raw, text, with_ }) => ({ who, raw, text, with_ })) } : null); offer(); return on.put && n ? n : 0;
  }
  async function putIn(c) {
    note_.hidden = true; const to_ = on.chat(); tell('Bringing it over…');
    const { text, ready, files, missed } = await packed(on, c.list, c.name, c.from, c.list.length === 1 ? c.list[0].raw : undefined); if (on.chat() !== to_) return;
    on.put(text, ready, files); board(null); tell(missed ? 'Here it is, without ' + missed + (missed === 1 ? ' attachment.' : ' attachments.') : 'Here it is. Look at it, then press Send.');
  }
  /** In another chat than the one it was copied in, one press brings it all: a phone's own Paste has no pictures. */
  function offer() {
    const c = board(); note_.hidden = !(c && on.put && c.from !== on.chat()); if (note_.hidden) return;
    const go = button('', 'Paste it here', () => attempt(() => putIn(c))), no = button('round', undefined, () => { board(null); offer(); }); no.append(icon('x')); no.ariaLabel = 'Not now';
    note_.replaceChildren(icon('clip'), make('span', '', 'Copied message with ' + (c.n === 1 ? 'an attachment' : c.n + ' attachments')), go, no);
  }
  document.addEventListener('paste', (e) => { const c = on.put && e.target.id === 'words' && board(); if (!c || bare__(e.clipboardData?.getData('text/plain')) !== bare__(c.plain)) return; e.preventDefault(); e.stopImmediatePropagation(); attempt(() => putIn(c)); }, true);
  function sheet_(list, whole) {
    if (!list.length) return;
    const box = on.sheet, [text, hid] = covered(asOne(list, on.name())), [clean] = covered(asOne(list, on.name(), false)), hidden = list.map((m) => ({ ...m, text: covered(m.text)[0] })), seg = make('div', 'pick'), rows = make('div', 'rows'), show = make('div', 'pages_'); let pics = null, how = 'words';
    const done = () => box.close(), off = (e) => { if (e?.name !== 'AbortError') tell('That app did not take it. Use Copy.'); };
    const words = () => [
      ...(navigator.share ? [row(on.touch ? 'Share…' : 'More apps…', on.touch ? 'WhatsApp, Mail, Notes and every app on this phone' : 'The share window of this computer', icon('share'), () => { navigator.share({ text: clean }).then(done, off); })] : []),
      row('WhatsApp', 'In its own format. You choose the person there', icon('chat'), async () => { const url = (on.touch ? 'whatsapp://send?text=' : 'https://wa.me/?text=') + encodeURIComponent(text); if (url.length > (on.touch ? 30000 : 1900)) { if (!await copyWords(list)) return; tell('It is long, so it was copied. Paste it in WhatsApp.'); on.out(on.touch ? 'whatsapp://' : 'https://web.whatsapp.com/'); } else on.out(url); done(); }),
      row('Email', 'In your mail app', icon('mail'), async () => { let body = clean; if (encodeURIComponent(body).length > 1800) { if (!await copyWords(list)) return; body = ''; tell('It is long, so it was copied. Paste it in the mail.'); } on.out('mailto:?subject=' + encodeURIComponent('From my chat with ' + on.name()) + '&body=' + encodeURIComponent(body)); done(); }),
      row('Copy', 'Tables and lists stay as they are in Word, Docs and mail', icon('copy'), async () => { if (await copyWords(list)) done(); })];
    const pictures = () => { const all = files(pics); return [
      ...(navigator.canShare?.({ files: all }) ? [row('Share…', 'As ' + (all.length > 1 ? all.length + ' pictures' : 'a picture'), icon('share'), () => { navigator.share({ files: all }).then(done, off); })] : []),
      ...(all.length === 1 ? [row('Copy the picture', 'Then paste it in any chat', icon('copy'), async () => { try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': pics[0] })]); tell('Copied. Paste it in any chat.'); done(); } catch { tell('It could not be copied here. Save it instead.'); } })] : []),
      row('Save', KEEPS_(), icon('get'), () => { keepFiles(all).then((ok) => { if (ok) box.close(); }, () => tell('Press Save once more.')); })]; };
    const turn = async (to) => { how = to; for (const b of seg.children) b.ariaPressed = String(b.way === to); show.replaceChildren(); rows.hidden = false;
      if (to === 'words') return rows.replaceChildren(...words());
      if (!pics) { rows.hidden = true; show.textContent = 'Drawing…'; try { pics = await asPictures(hidden, on.name(), on.box); } catch { show.textContent = ''; tell('The picture could not be drawn.'); return turn('words'); } if (how !== to) return; }
      const see = pics.slice(0, 3).map((p) => { const i = make('img'); i.src = URL.createObjectURL(p); i.onload = () => URL.revokeObjectURL(i.src); i.alt = 'How it will look'; return i; }); show.replaceChildren(...see); rows.hidden = false; rows.replaceChildren(...pictures()); };
    seg.append(...[['words', 'Text'], ['pictures', 'Picture']].map(([way, name]) => { const b = button('', name, () => turn(way)); b.way = way; return b; }));
    const more = !whole && on.all ? [row('The whole chat instead', 'Every message, without the steps in between', icon('next'), () => entire())] : [], extra = make('div', 'rows'); extra.append(...more);
    box.replaceChildren(make('h2', '', whole ? 'Share the whole chat' : list.length === 1 ? 'Share this message' : 'Share ' + list.length + ' messages'), ...(on.give ? [(() => { const r = make('div', 'rows'); r.append(row('Another chat here', 'With its pictures and files. You look at it, then press Send', icon('swap'), () => attempt(() => toChat(list)))); return r; })()] : []), seg, show, rows, ...(more.length ? [extra] : []), make('p', 'note', hid ? 'Keys and passwords in it are covered. Look through the rest before you send it.' : 'Look through it before you send it: it can hold names, folders or code.'), button('quiet full', 'Close', done));
    turn('words'); if (!box.open) box.showModal(); box.scrollTop = 0; document.activeElement?.blur();
  }
  /** The same messages for another chat of this computer: they wait in its message box, with what was attached. */
  async function toChat(list) {
    const from = on.chat(), all = (await on.chats()).filter((c) => c.id !== from), box = on.sheet, rows = make('div', 'rows');
    rows.append(...all.map((c) => row(c.title, c.about, icon('next'), () => attempt(async () => {
      box.close(); tell('Bringing it over…');
      const { text, ready, files, missed } = await packed(on, list, on.name()); if (on.chat() !== from) return;
      await on.give(c.id, text, ready, files); tell(missed ? 'Here it is, without ' + missed + (missed === 1 ? ' attachment' : ' attachments') + '. Look at it, then press Send.' : 'Here it is. Look at it, then press Send.');
    }))));
    box.replaceChildren(make('h2', '', 'Which chat is it for?'), all.length ? rows : make('p', 'note', 'No other chat is open. Open the one it is for, then share this again.'), button('quiet full', 'Close', () => box.close()));
    if (!box.open) box.showModal(); box.scrollTop = 0; document.activeElement?.blur();
  }
  const entire = () => attempt(async () => { tell('Getting the whole chat…'); const list = (await on.all()).filter(([who, t, , with_]) => (who === 'user' || who === 'assistant') && (t.trim() || with_)).map(([who, text, , with_]) => ({ ...asked([who, text, with_]), text: text.trim() ? text : asked([who, text, with_]).text })); if (!list.length) return tell('Nothing was said yet.'); tell(list.length + ' messages'); sheet_(list, true); });

  // a phone: hold a message, then tap others. A computer: the circle beside it, then click others; Shift takes all between
  let held = null, from = null;
  const letGo = () => { clearTimeout(held); held = null; }, say = (e) => { const s = e.target.closest?.('.say'); return s?.turn ? s : null; };
  on.box.addEventListener('pointerdown', (e) => { const s = say(e); if (!on.touch || picking || !s || s.classList.contains('words_')) return; from = [e.clientX, e.clientY]; held = setTimeout(() => { held = null; navigator.vibrate?.(12); begin_(s); sharing.just = Date.now(); }, 420); });
  on.box.addEventListener('pointermove', (e) => { if (held && Math.hypot(e.clientX - from[0], e.clientY - from[1]) > 9) letGo(); });
  for (const n of ['pointerup', 'pointercancel', 'scroll']) on.box.addEventListener(n, letGo, { passive: true });
  if (on.touch) on.box.addEventListener('contextmenu', (e) => { const s = say(e); if (s && !s.classList.contains('words_')) e.preventDefault(); });
  on.box.addEventListener('click', (e) => {
    const s = say(e); if (!s) return; const circle = !on.touch && !picking && e.target.classList.contains('take');
    if (circle) { e.stopPropagation(); return begin_(s); }
    if (!picking) return; e.preventDefault(); e.stopPropagation(); if (Date.now() - (sharing.just ?? 0) < 600) return;
    if (e.shiftKey && last) { const all = bubbles(), a = all.findIndex((x) => keyOf(x.turn) === keyOf(last)), b = all.indexOf(s); for (const x of all.slice(Math.min(a, b), Math.max(a, b) + 1)) chosen.set(keyOf(x.turn), 1); getSelection().removeAllRanges(); last = s.turn; return draw_(); }
    toggle(s);
  }, true);
  new MutationObserver(() => { if (picking) mark_(); if (!on.touch) for (const e of bubbles()) if (!e.querySelector(':scope > .take')) { const c = make('button', 'take'); c.type = 'button'; c.tabIndex = -1; c.title = 'Choose this message'; c.ariaLabel = 'Choose this message'; e.append(c); } }).observe(on.box, { childList: true, subtree: true });

  // words marked with the mouse get the same two buttons beside them
  if (!on.touch) {
    const pop = make('div'); pop.id = 'marked'; pop.hidden = true; document.body.append(pop);
    const marked = () => { const s = getSelection(), t = String(s).trim(), n = s.rangeCount ? s.getRangeAt(0).commonAncestorContainer : null; return t && n && on.box.contains(n) ? t : ''; };
    document.addEventListener('mouseup', () => setTimeout(() => { const t = !picking && marked(); pop.hidden = !t; if (!t) return; const r = getSelection().getRangeAt(0).getBoundingClientRect(), one = [{ who: 'assistant', raw: t, text: t }];
      pop.replaceChildren(button('', 'Copy', () => { pop.hidden = true; navigator.clipboard.writeText(t).then(() => tell('Copied.'), () => tell('It could not be copied here.')); }), button('', 'Share', () => { pop.hidden = true; sheet_(one); }));
      pop.style.top = Math.max(8, r.top > 60 ? r.top - 46 : r.bottom + 8) + 'px'; pop.style.left = Math.max(8, Math.min(innerWidth - 150, r.left + r.width / 2 - 70)) + 'px'; }, 0));
    document.addEventListener('mousedown', (e) => { if (!pop.contains(e.target)) pop.hidden = true; }); on.scroller?.addEventListener('scroll', () => { pop.hidden = true; }, { passive: true });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && picking && !document.querySelector('dialog[open]')) { e.preventDefault(); e.stopImmediatePropagation(); stop(); } }, true);
  }
  const link = (text) => { const b = button('hear', undefined, () => sheet_([asked(['assistant', text])])); b.append(icon('share'), make('span', '', 'Share')); return b; };
  const copy_ = (text) => { const b = button('hear', undefined, () => copyWords([asked(['assistant', text])])); b.append(icon('copy'), make('span', '', 'Copy')); return b; };
  return { on, link, copy: copy_, entire, stop, offer, begin: begin_, sheet: sheet_, get picking() { return picking; } };
}

// ---- keeping a file on this phone or computer ----
const APPLE_ = typeof navigator !== 'undefined' && /iPhone|iPad|iPod/.test(navigator.userAgent ?? '') || typeof navigator !== 'undefined' && (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const KEEPS_ = () => (APPLE_ ? 'Choose “Save to Files” or “Save Image”' : matchMedia('(pointer: coarse)').matches ? 'Straight into Downloads' : 'Goes to your Downloads');
/** Keeps files without leaving the app. An iPhone lets a page do that only through its own sheet. True when they are kept. */
export async function keepFiles(all) {
  if (APPLE_) {
    if (!navigator.canShare?.({ files: all })) { tell('This iPhone does not take this kind of file from an app like this. Open it on the computer.'); return false; }
    try { await navigator.share({ files: all }); return true; } catch (e) { if (e?.name === 'NotAllowedError') throw e; return false; }
  }
  for (const f of all) { const a = make('a'); a.href = URL.createObjectURL(f); a.download = f.name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); }
  tell(all.length > 1 ? all.length + ' files are in your Downloads.' : 'Saved in your Downloads.'); return true;
}

// ---- files: one of the computer to share, and any file for the AI ----
const PIECE = 3000000, sizeOf = (n) => (n < 1e6 ? Math.max(1, Math.round(n / 1000)) + ' KB' : (n / 1e6).toFixed(n < 1e7 ? 1 : 0) + ' MB');
const KIND = { pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml', txt: 'text/plain', md: 'text/plain', log: 'text/plain', csv: 'text/csv', html: 'text/html', mp4: 'video/mp4', m4v: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime', mp3: 'audio/mpeg', m4a: 'audio/mp4', ogg: 'audio/ogg', opus: 'audio/ogg', wav: 'audio/wav', aac: 'audio/aac', flac: 'audio/flac', srt: 'text/plain', vtt: 'text/plain', json: 'application/json' };
/** Any file goes to the computer in pieces and waits there for the message; `how` says how far it is. */
export async function sendFile(address, file, how = () => {}) {
  if (file.size > 100e6) throw new Error('This file is over 100 MB. Put it in the folder of the project and write its name.');
  let id = '', at = 0;
  do {
    const r = await fetch(address('/api/attach?name=' + encodeURIComponent(file.name || 'file') + '&at=' + at + (id ? '&id=' + id : '')), { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: file.slice(at, at + PIECE) }), d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(r.status === 404 ? 'Update LimitRelay on that computer first: it cannot take files yet.' : d.error || 'The file did not arrive.');
    id = d.id; at += PIECE; how(Math.min(100, Math.floor(100 * at / Math.max(1, file.size))));
  } while (at < file.size);
  return id;
}
const FILM_ = /\.(mp4|m4v|mov|webm)$/i, SOUND_ = /\.(mp3|m4a|ogg|opus|wav|aac|flac)$/i, bare_ = (f) => f.replace(/(:\d+){1,2}$|#L\d+.*$/, '');
/** The name of a file as people read it. */
const called_ = (f) => { let n = bare_(f.replace(/^made:/, '').replace(/[\\/]+$/, '')).split(/[\\/]/).pop(); if (/%[0-9a-f]{2}/i.test(n)) try { n = decodeURIComponent(n); } catch { /* it is written so */ } return n || f; };
const NOFOLDER_ = /\.\w{1,8}$/;
const DOCS_ = /\.(pdf|docx?|xlsx?|pptx?|pages|numbers|key|psd|ai|eps|tiff?|heic|rtf)$/i, PAGE_ = /\.html?$/i, GIVEN_ = /\.(pdf|docx?|xlsx?|pptx?|pages|numbers|key|psd|ai|csv|html?|zip|heic|tiff?|rtf|srt|vtt|txt|md|markdown|json|log|epub|apk|dmg|gz|mkv|avi)$/i, NOTE_ = /\.(txt|md|markdown|json|log)$/i;
const fileAt = (on, kind, id, what, more = '') => on.address('/api/' + kind + '?id=' + id + '&what=' + encodeURIComponent(what) + more);
const filmAt = (on, id, what, name) => fileAt(on, 'media', id, what, name ? '&name=' + encodeURIComponent(name) : '');
/** The pages of a document as pictures, each fetched when it comes near. A touch shows one large. */
function pagesOf(on, id, what, name, urls) {
  const box = make('div', 'leaves_'); box.hidden = true;
  const one = async (n, at) => { const r = await fetch(fileAt(on, 'look', id, what, '&page=' + n)); if (!r.ok) throw new Error(); const b = await r.blob(), f = new File([b], name.replace(/\.\w+$/, '') + '-' + n + '.jpg', { type: 'image/jpeg' }), url = URL.createObjectURL(f); urls.push(url); at.src = url; at.onclick = () => large({ f, url }); return Number(r.headers.get('x-frame')) || 1; };
  const first = make('img'); first.alt = 'Page 1'; box.append(first);
  box.ready = one(1, first).then((all) => {
    box.hidden = false; if (all < 2) return all;
    const near = new IntersectionObserver((list) => { for (const e of list) if (e.isIntersecting) { near.unobserve(e.target); one(e.target.n_, e.target).catch(() => e.target.remove()); } }, { root: box, rootMargin: '600px' });
    for (let n = 2; n <= Math.min(all, 300); n++) { const i = make('img', 'next_'); i.n_ = n; i.alt = 'Page ' + n; box.append(i); near.observe(i); } return all;
  }, () => { box.remove(); return 0; });
  return box;
}
/** A file that an answer names, or that you sent: seen or played here; anything can be shared, saved or opened on the computer. */
async function whole_(on, id, what, name, how = () => {}, over = () => false) {
  const parts = []; let at = 0, all = 1;
  while (at < all || !parts.length) {
    const r = await fetch(on.address('/api/file?id=' + id + '&what=' + encodeURIComponent(what) + '&at=' + at)); if (over()) return null;
    if (!r.ok) throw new Error(r.status === 404 && !/json/.test(r.headers.get('content-type')) ? 'Update LimitRelay on that computer first.' : (await r.json().catch(() => ({}))).error || 'It did not arrive.');
    all = Number(r.headers.get('x-frame')) || 0; if (all > 100e6) throw new Error('This file is ' + sizeOf(all) + '. Up to 100 MB can be saved or shared from here.'); const b = await r.blob(); if (!b.size && at < all) throw new Error('It changed on the way. Try again.'); parts.push(b); at += b.size; if (at < all) how(Math.floor(100 * at / all)); if (over()) return null;
  }
  return new File(parts, name, { type: KIND[name.split('.').pop().toLowerCase()] ?? 'application/octet-stream' });
}
/** What is in a folder that an answer names. `up`: the folder before it. */
export async function folderSheet(on, what, up, file) {
  const id = on.chat(), box = on.sheet; let d;
  try { const r = await fetch(on.address('/api/inside?id=' + id + '&what=' + encodeURIComponent(what))); d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(r.status === 404 && !d.error ? 'Update LimitRelay on that computer first.' : d.error || 'It did not arrive.'); } catch (e) { return file ? file() : tell(e.message); }
  const base = what.replace(/[\\/]+$/, ''), rows = make('div', 'rows'), child = (n) => base + '/' + (/^file:/i.test(base) ? encodeURIComponent(n) : n), sign = (n) => (PICTURE.test(n) ? 'picture' : FILM_.test(n) || SOUND_.test(n) ? 'play' : 'clip');
  rows.append(...d.all.map((x) => row(x.name, x.dir ? 'Folder' : sizeOf(x.size), icon(x.dir ? 'folder' : sign(x.name)), () => (x.dir ? folderSheet(on, child(x.name), what) : fileSheet(on, child(x.name), x.name, true)))));
  const open_ = row('Open on the computer', 'In its own window there', icon('folder'), () => { box.close(); on.open(what); }), top = make('div', 'rows'); top.append(open_);
  box.replaceChildren(make('h2', '', d.name), top, ...(d.all.length ? [rows] : [make('p', 'note', 'There is nothing in it.')]), ...(d.more ? [make('p', 'note', d.more + ' more are there.')] : []), ...(up ? [button('quiet full', 'Back', () => folderSheet(on, up))] : []), button('quiet full', 'Close', () => box.close()));
  if (!box.open) box.showModal(); box.scrollTop = 0; document.activeElement?.blur();
}
export function fileSheet(on, what, called, sure) {
  if (!sure && !/^(sent|made):/.test(what) && !NOFOLDER_.test(called_(what))) return folderSheet(on, what, null, () => fileSheet(on, what, called, true));
  const box = on.sheet, name = called ?? called_(what), rows = make('div', 'rows'), note = make('p', 'note', ''), id = on.chat(), film = FILM_.test(name), plays = film || SOUND_.test(name); let over = false, player = null, sight = null; const seen = [];
  const open_ = row('Open on the computer', 'In the program it belongs to', icon('folder'), () => { box.close(); on.open(what); });
  const get = async () => {
    note.textContent = 'Getting it…'; const f = await whole_(on, id, what, name, (n) => { note.textContent = 'Getting it… ' + n + '%'; }, () => over); if (!f) return;
    if (f.type.startsWith('image/')) { const pic = make('img', 'player'), url = URL.createObjectURL(f); seen.push(url); pic.src = url; pic.alt = name; pic.onclick = () => large({ f, url }); pic.onerror = () => pic.remove(); rows.before(pic); }
    else if (!plays && !sight && f.size < 2e6) { // words: a note, a table, a piece of code
      let text = null; try { text = new TextDecoder('utf-8', { fatal: true }).decode(await f.arrayBuffer()); } catch { /* not words */ } if (over) return;
      if (text?.trim() && !text.includes('\0')) { const md = /\.(md|markdown)$/i.test(name), peek = make(md ? 'div' : 'pre', 'peek'), cut = text.slice(0, 60000); if (md) peek.append(...rich(cut)); else peek.textContent = cut; peek.dir = 'auto'; peek.tabIndex = 0; if (cut.length < text.length) peek.append(make('p', 'note', 'Only the beginning is shown.')); rows.before(peek); }
    }
    got = f;
    note.textContent = sizeOf(f.size);
  };
  let got = null, on_ = null;
  /** Gets the file first when it is not here yet. A phone gives a page only a moment after a touch: when that is over, the row asks for one more. */
  const with_ = (b, act) => async () => {
    if (!got) { on_ ??= get(); try { await on_; } catch (e) { on_ = null; if (!over) note.textContent = e.message; return; } if (over || !got) return; }
    if (navigator.userActivation && !navigator.userActivation.isActive) { b().querySelector('small').textContent = 'It is here. Press once more.'; return; }
    try { await act(got); } catch (e) { if (e?.name === 'NotAllowedError') b().querySelector('small').textContent = 'It is here. Press once more.'; else if (e?.name !== 'AbortError') tell('That app did not take it. Use Save.'); }
  };
  const save = row('Save', KEEPS_(), icon('get'), with_(() => save, async (f) => { if (await keepFiles([f])) box.close(); })), share = row('Share…', 'WhatsApp, Drive, mail and other apps', icon('share'), with_(() => share, async (f) => { if (!navigator.canShare({ files: [f] })) return tell('This kind of file cannot be shared from here. Save it first.'); await navigator.share({ files: [f] }); box.close(); }));
  rows.append(save, ...(navigator.canShare ? [share] : []));
  // straight into a drive of the computer: nothing has to come to this phone first
  fetch(on.address('/api/drives')).then((r) => (r.ok ? r.json() : { drives: [] })).then((d) => { if (over) return; save.after(...d.drives.map((x) => { const b = row('Save to ' + x.name, 'Into its folder LimitRelay', icon('folder'), async () => {
    const small_ = b.querySelector('small'); b.disabled = true; small_.textContent = 'Saving…';
    try { const r = await fetch(on.address('/api/keep'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, what, drive: x.id }) }), k = await r.json(); if (!r.ok) throw new Error(k.error); small_.textContent = 'Saved there as ' + k.name; } catch (e) { b.disabled = false; small_.textContent = e.message; }
  }); return b; })); }, () => {});
  const bring_ = () => (on_ ??= get()).catch((e) => { if (!over) note.textContent = e.message; });
  if (plays) {
    player = make(film ? 'video' : 'audio', 'player'); player.controls = player.autoplay = player.playsInline = true; player.src = filmAt(on, id, what, name);
    player.onerror = async () => { if (over) return; const r = await fetch(player.src, { headers: { Range: 'bytes=0-0' } }).catch(() => null); if (over) return; player.remove(); note.textContent = r?.ok ? 'This phone or browser cannot play this kind of file. Ask the AI to turn it into an MP4 (H.264), or save it.' : (await r?.json().catch(() => null))?.error ?? 'It did not arrive. Try again.'; };
  }
  if (DOCS_.test(name)) sight = pagesOf(on, id, what, name, seen);
  else if (PAGE_.test(name)) { sight = make('iframe', 'player web_'); sight.setAttribute('sandbox', 'allow-scripts'); sight.title = name; sight.src = fileAt(on, 'page', id, what); }
  if (!what.startsWith('sent:')) rows.append(open_); box.replaceChildren(make('h2', '', name), ...(player ?? sight ? [player ?? sight] : []), rows, note, button('quiet full', 'Close', () => box.close())); if (!box.open) box.showModal(); document.activeElement?.blur();
  const end = () => { if (box.open && box.contains(rows)) return; box.removeEventListener('close', end); over = true; if (player) { player.onerror = null; player.pause(); player.removeAttribute('src'); player.load(); } setTimeout(() => seen.forEach((u) => URL.revokeObjectURL(u)), 60000); };
  box.addEventListener('close', end); // the end of the sheet before this one may still be on its way
  if (!plays) bring_();
}
/** The files an answer names, if any: one opens its sheet, several a list. */
export function filesOf(on, bubble) {
  const all = [...new Set([...bubble.querySelectorAll('a.file')].map((a) => a.dataset.file))]; if (!all.length) return null;
  const b = button('hear', undefined, () => { if (all.length === 1) return fileSheet(on, all[0]); const rows = make('div', 'rows'); rows.append(...all.slice(0, 40).map((f) => row(called_(f), f, icon('next'), () => fileSheet(on, f)))); on.sheet.replaceChildren(make('h2', '', 'Files in this answer'), rows, button('quiet full', 'Close', () => on.sheet.close())); on.sheet.showModal(); document.activeElement?.blur(); });
  b.append(icon('clip'), make('span', '', all.length === 1 ? (NOFOLDER_.test(called_(all[0])) ? 'File' : 'Folder') : all.length + ' files')); return b;
}

// ---- pictures of the chat: those that were sent, and those an answer names ----
const PICTURE = /\.(png|jpe?g|gif|webp|svg|avif)$/i, had_ = new Map();
/** Fetches a picture once; the pieces of a file, or one that belongs to a message. */
function bring(on, key, path) {
  if (!had_.has(key)) had_.set(key, (async () => {
    const parts = []; let at = 0, all = 1;
    while (at < all || !parts.length) {
      const r = await fetch(on.address(path + (path.includes('/file?') ? '&at=' + at : ''))); if (!r.ok) throw new Error('gone');
      all = Number(r.headers.get('x-frame')) || 0; if (all > 15e6) throw new Error('large'); const b = await r.blob(); if (!b.size) throw new Error('empty'); parts.push(b); at += b.size;
    }
    const name = key.split('\0')[1], f = new File(parts, name, { type: KIND[name.split('.').pop().toLowerCase()] ?? 'image/png' }); return { f, url: URL.createObjectURL(f) };
  })().catch((e) => { had_.delete(key); throw e; }));
  return had_.get(key);
}
/** Clipboards take only PNG. */
const asPng = async (pic, f) => { if (f.type === 'image/png') return f; await pic.decode(); const c = document.createElement('canvas'); c.width = pic.naturalWidth || 1000; c.height = pic.naturalHeight || 1000; c.getContext('2d').drawImage(pic, 0, 0, c.width, c.height); return new Promise((r, no) => c.toBlob((b) => (b ? r(b) : no(new Error())), 'image/png')); };
/** The whole picture over the page; a tap shows it in its own size. */
function large({ f, url }) {
  const box = make('dialog', 'large'), pic = make('img'), bar = make('div', 'bar_'), b = (name, sign, act) => { const x = button('', undefined, act); x.append(icon(sign), make('span', '', name)); return x; };
  pic.src = url; pic.alt = f.name; pic.onclick = () => box.classList.toggle('real'); const out = () => { keepFiles([f]).catch(() => tell('Press Save once more.')); };
  bar.append(...(navigator.canShare?.({ files: [f] }) ? [b('Share', 'share', () => { navigator.share({ files: [f] }).catch(() => {}); })] : []), ...(typeof ClipboardItem === 'function' ? [b('Copy', 'copy', () => { navigator.clipboard.write([new ClipboardItem({ 'image/png': asPng(pic, f) })]).then(() => tell('Copied. Paste it in any chat or app.'), () => tell('It could not be copied here. Save it instead.')); })] : []), b('Save', 'get', out), b('Close', 'x', () => box.close()));
  const room = make('div', 'room_'); room.append(pic); room.onclick = (e) => { if (e.target === room) box.close(); };
  box.append(room, bar); box.addEventListener('close', () => box.remove()); document.body.append(box); box.showModal(); document.activeElement?.blur();
}
const seen_ = typeof IntersectionObserver === 'function' ? new IntersectionObserver((all) => { for (const e of all) if (e.isIntersecting) { seen_.unobserve(e.target); e.target.load_?.(); } }, { rootMargin: '500px' }) : null;
function small(on, key, path, name, lost) {
  const b = button('pic'), pic = make('img'); b.ariaLabel = 'Look at ' + name; pic.alt = name; pic.draggable = false; b.append(pic);
  const get = () => bring(on, key, path).then((d) => { pic.src = d.url; b.onclick = () => large(d); pic.onerror = () => lost(b); }, () => lost(b));
  if (seen_) { b.load_ = get; seen_.observe(b); } else get();
  return b;
}
const GOES = /\.(png|jpe?g|gif|webp|pdf|docx?|xlsx?|pptx?|csv|zip|mp3|m4a|ogg|opus|wav|mp4|mov|webm)$/i;
/** The files a message names that are worth taking along: documents, pictures and sound, not code. */
export const worthTaking = (text) => [...new Set([...text.matchAll(/`([^`\n]+)`|\]\(([^)\s]+)\)/g)].map((m) => m[1] ?? m[2]).filter((f) => GOES.test(f) && !/^https?:|[*?{}<>|]/i.test(f)))];
/** Words for another AI. One message of yours goes as it was; anything else says whose words they are. */
export function forAnother(list, name) {
  if (list.length === 1 && list[0].who === 'user') return list[0].raw;
  return 'From my chat with ' + name + ':\n\n' + list.map((m) => (list.length > 1 ? (m.who === 'user' ? 'Me' : name) + ':\n' : '') + (m.raw || m.text)).join('\n\n---\n\n');
}
async function packed(on, list, name, id = on.chat(), text = forAnother(list, name)) {
  const ready = [], files = [], sent_ = list.flatMap((m) => m.with_ ?? []); let missed = 0;
  if (text.length > 12000) { files.push(new File([text], 'chat.md', { type: 'text/markdown' })); text = 'Read the attached file: it is from my chat with ' + name + '.'; }
  const get = async (key, path) => { try { return await bring(on, key, path); } finally { had_.delete(key); } };
  for (const s of sent_) {
    if (ready.length + files.length >= 8) { missed++; continue; }
    if (!s.image) { ready.push({ id: s.id, doc: true, url: '', says: s.name, name: s.name }); continue; }
    try { const d = await bring(on, s.id + '\0' + (s.name.includes('.') ? s.name : 'picture.' + (s.id.split('.')[1] ?? 'png')), '/api/shot?id=' + on.chat() + '&of=' + encodeURIComponent(s.id)); if (/^[0-9a-f]{18}(\.\w+)?$/.test(s.id)) ready.push({ id: s.id, url: d.url, name: s.name }); else files.push(d.f); } catch { missed++; }
  }
  for (const f of [...new Set(list.filter((m) => m.who === 'assistant').flatMap((m) => worthTaking(m.raw)))]) {
    if (ready.length + files.length >= 8) break;
    try { files.push((await get('give|' + id + '|' + f + '\0' + f.split(/[\\/]/).pop(), '/api/file?look=1&id=' + id + '&what=' + encodeURIComponent(f))).f); } catch { /* only named, not there */ }
  }
  return { text, ready, files, missed };
}
// ---- settings of the widget and the terminals ----

const SIGNS_ = { phone: 'M8 3h8a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM11 18h2', ais: 'M7 8h10v9H7zM12 8V4M4 11v3M20 11v3M10 12h.01M14 12h.01', jobs: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4M12 13v3l2 1', look: 'M12 3a9 9 0 1 0 0 18c1.5 0 2-1 1.5-2.2-.6-1.5.4-2.8 2-2.800H18a3 3 0 0 0 3-3c0-5.5-4-10-9-10zM7.5 11.500h.01M10.5 7.500h.01M15 7.500h.01', chat: 'M4 5h16v11H9l-5 4zM8 9h8M8 12h5', voice: 'M12 3a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3zM5 11a7 7 0 0 0 14 0M12 18v3', keys: 'M3 7h18v10H3zM7 11h.01M11 11h.01M15 11h.01M8 14h8', usage: 'M4 20V10M10 20V4M16 20v-7M21 20H3', apps: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM17 14v6M14 17h6', widget: 'M3 5h18v14H3zM14 5v14M17 9h1M17 12h1', limits: 'M4 8h13l-3-3M20 16H7l3 3', alerts: 'M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4', panel: 'M3 5h18v14H3zM7 9l3 3-3 3M13 15h4', updates: 'M12 4v11M8 11l4 4 4-4M5 20h14', about: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 11v5M12 8h.01', find: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4', back: 'M4 12a8 8 0 1 0 3-6.200M4 4v4h4', bad: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 8v5M12 16h.01' };
function sign_(name) { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); s.setAttribute('class', 'i'); s.setAttribute('viewBox', '0 0 24 24'); s.ariaHidden = 'true'; p.setAttribute('d', SIGNS_[name] ?? SIGNS_.about); s.append(p); return s; }

/** Every setting in one window: the parts on the left, a search over all of them, and each one changed where it stands. On a phone the parts come first.
 *  `on`: { box, get, save, used, pages, notes }. `pages`: this app's own parts, [{ id, title, over, sign, items, draw, set, fresh }]; `notes`: what needs a look, [[words, press]]. */
export function tuningSheet(on, at = null) {
  const box = on.box, own = () => on.pages?.() ?? [], room = make('div', 'room_'), nav = make('nav'), list = make('div', 'parts_'), find = make('input'), main = make('section'), body = make('div', 'page_');
  let data = null, used = null, lost = '', page = null;
  const wide = () => matchMedia('(min-width: 721px)').matches;
  const all = () => [...own(), ...(on.used ? [{ id: 'usage', title: 'Accounts and usage', over: 'AIs', sign: 'usage', draw: usage, words: 'limits tokens projects 7 days' }] : []),
    ...(data?.groups ?? []).map((g) => ({ ...g, over: 'This computer', sign: g.id, fixed: data.fixed, set: (key, value) => on.save({ key, value }).then((d) => { data = { ...d, fixed: data.fixed }; }), fresh: g.id === 'updates' ? null : () => on.save({ fresh: g.id }).then((d) => { data = { ...d, fixed: data.fixed }; }) }))].sort((a, b) => ORDER.indexOf(a.over) - ORDER.indexOf(b.over));
  const ORDER = ['This app', 'AIs', 'This computer', 'More'];

  /** One setting, with its answer beside it. */
  function item(p, i) {
    const d = make('label', 'set_'), t = make('span', 't'); t.append(make('b', '', i.title)); if (i.sub) t.append(make('small', '', i.sub));
    if (i.go) { const b = button('set_ goes_', undefined, i.go); if (i.now) t.append(make('small', '', i.now)); b.append(t, icon('next')); return b; }
    d.append(t);
    const give = (value, back) => Promise.resolve(p.set(i.key, value)).catch((e) => { tell(e.message); back(); });
    if (i.options) {
      const s = make('select'); s.append(...i.options.map(([v, name]) => { const o = make('option', '', name); o.value = v; return o; })); s.value = String(i.value); s.disabled = Boolean(p.fixed); s.ariaLabel = i.title; let was = s.value;
      s.onchange = () => { const old = was; was = i.value = s.value; give(i.number ? Number(s.value) : s.value, () => { s.value = was = i.value = old; }); }; d.append(s);
    } else {
      const b = button('sw_', undefined, () => { const to = b.ariaChecked !== 'true'; b.ariaChecked = String(to); i.on = to; give(to, () => { b.ariaChecked = String(!to); i.on = !to; }); });
      b.setAttribute('role', 'switch'); b.ariaChecked = String(i.on); b.ariaLabel = i.title; b.disabled = Boolean(p.fixed); b.append(make('span', 'flip')); d.append(b);
    }
    return d;
  }
  const card = (p, items) => { const c = make('div', 'card_s'); c.append(...items.map((i) => item(p, i))); return c; };
  /** Words above a page: where you are, back to how it came, and out. */
  function top(p) {
    const h = make('header'), out = button('round', undefined, () => box.close()); out.append(icon('x')); out.ariaLabel = 'Close';
    const back = button('round back_', undefined, () => { page = null; draw(); }); back.append(icon('next')); back.ariaLabel = 'All settings';
    h.append(back, make('h2', '', p.title));
    if (p.fresh && !p.fixed) { const r = button('fresh_s', undefined, async () => { if (!(await certain({ title: 'Put “' + p.title + '” back to how it came?', detail: 'Only this page. Everything else stays as you have it.', yes: 'Put it back', sign: 'again', bad: false }))) return; try { await p.fresh(); draw(); tell('“' + p.title + '” is as it came.'); } catch (e) { tell(e.message); } }); r.append(sign_('back'), make('span', '', 'Back to how it came')); h.append(r); }
    h.append(out); return h;
  }
  function show(p) {
    const parts = p.draw ? p.draw(body, () => draw(true)) : [];
    body.replaceChildren(...(p.sub ? [make('p', 'lead_', p.sub)] : []), ...(p.fixed ? [make('p', 'lead_', 'Only the main phone can change these.')] : []), ...(Array.isArray(parts) ? parts : []), ...(p.items?.length ? [card(p, p.items)] : []));
    main.replaceChildren(top(p), body);
  }
  function found(words) {
    const w = words.toLowerCase().split(/\s+/).filter(Boolean), hit = (...t) => { const s = t.flat(9).join(' ').toLowerCase(); return w.every((x) => s.includes(x)); }, out = [];
    for (const p of all()) {
      const items = (p.items ?? []).filter((i) => hit(p.title, i.title, i.sub ?? '', i.now ?? '', (i.options ?? []).map(([, n]) => n)));
      if (items.length) out.push(make('h3', '', p.title), card(p, items));
      else if (hit(p.title, p.sub ?? '', p.words ?? '')) out.push(make('h3', '', p.title), card(p, [{ title: 'Open “' + p.title + '”', go: () => open(p.id) }]));
    }
    body.replaceChildren(...(out.length ? out : [make('p', 'lead_', 'Nothing is called “' + words + '”. Try another word, such as “theme” or “switch”.')])); main.replaceChildren(top({ title: 'Search' }), body);
  }
  function open(id) { page = id; find.value = ''; draw(); }
  function draw(still) {
    const pages = all(), words = find.value.trim(), y = body.scrollTop, now = pages.find((p) => p.id === page) ?? (wide() || page ? pages[0] : null);
    room.dataset.in = words || (page && now) ? 'page' : 'parts';
    let over = ''; const notes = [...(on.notes?.() ?? []), ...full()];
    list.replaceChildren(...notes.map(([t, press]) => { const b = button('look_', undefined, () => press(open)); b.append(sign_('bad'), make('span', '', t)); return b; }),
      ...pages.flatMap((p) => { const b = button('', undefined, () => open(p.id)); b.append(sign_(p.sign), make('span', '', p.title), icon('next')); if (!words && p === now) b.setAttribute('aria-current', 'page'); const h = p.over !== over ? [make('h4', '', p.over)] : []; over = p.over; return [...h, b]; }),
      ...(data ? [] : [make('p', 'lead_', lost || 'Reading…')]));
    if (words) found(words); else if (now) show(now); body.scrollTop = still ? y : 0;
  }
  /** An account in use with next to nothing left. */
  const full = () => (used?.limits ?? []).filter((a) => a.now).flatMap((a) => a.windows.filter((w) => w.level === 'crit').slice(0, 1).map((w) => [a.name + ' is nearly full', () => open('usage')]));
  function usage() {
    if (!used) return [make('p', 'lead_', lost || 'Reading…')];
    const u = used, line = (r) => { const d = make('div', 'set_'), t = make('span', 't'); t.append(make('b', '', r.title), make('small', '', r.sub ?? '')); d.append(t); return d; }, lines = (l) => { const c = make('div', 'card_s'); c.append(...l.map(line)); return c; };
    return [...u.limits.map((a) => { const c = make('div', 'usage'), h = make('div', 'whose'); h.append(mark(a.provider, a.name), make('b', '', a.name), ...(a.now ? [make('em', 'pill opens', 'In use')] : [])); c.append(h, ...a.windows.map((w) => { const l = make('div', 'meter ' + w.level), p = make('progress'); p.max = 100; p.value = w.left; p.ariaLabel = a.name + ' ' + w.tag; l.append(make('span', '', w.tag), p, make('b', '', w.left + '%'), make('small', '', w.resets ? 'resets in ' + w.resets : '')); return l; })); return c; }),
      make('p', 'lead_', !u.limits.length ? 'No limits were read yet.' : u.figures === 'left' ? 'The figures show what is left.' : 'The figures show what is used.'),
      ...(u.ready ? [make('h3', '', 'Projects, last 7 days · ' + u.total + ' tokens'), lines(u.projects), ...(u.accounts.length ? [make('h3', '', 'Claude accounts, last 7 days'), lines(u.accounts)] : [])] : [make('p', 'lead_', 'The last 7 days are still being counted.')])];
  }
  const look = make('label', 'find_s'); find.type = 'search'; find.placeholder = 'Search settings'; find.ariaLabel = 'Search settings'; find.dir = 'auto'; find.oninput = () => draw(); look.append(sign_('find'), find, ...(matchMedia('(hover: hover)').matches ? [make('kbd', '', '/')] : []));
  const away = button('round away_', undefined, () => box.close()); away.append(icon('x')); away.ariaLabel = 'Close'; const head = make('div', 'head_s'); head.append(look, away);
  nav.ariaLabel = 'Parts of the settings'; nav.append(head, list); room.append(nav, main); page = typeof at === 'string' ? at : null;
  room.onkeydown = (e) => { if (e.key === '/' && !e.metaKey && !e.ctrlKey && !/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) { e.preventDefault(); find.focus(); } };
  box.replaceChildren(room); draw(); if (!box.open) box.showModal(); if (document.activeElement?.tagName !== 'BODY') document.activeElement?.blur();
  const mine = () => box.open && room.isConnected;
  on.get().then((d) => { data = d; if (mine()) draw(true); }, (e) => { lost = e.message; if (mine()) draw(true); });
  on.begin?.().then(() => { if (mine() && !find.value && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName ?? '')) draw(true); }, () => {});
  on.used?.().then((u) => { used = u; if (mine() && !find.value) draw(true); }, () => { used = { limits: [], figures: 'used', ready: false }; if (mine() && page === 'usage') draw(true); });
}

// ---- colours of one's own ----
/** One colour made into a whole theme, for day or night. The colour is moved until words in it can be read: 4.5 to 1. */
export function toned(hex, dark) {
  const rgb = (h) => h.slice(1).match(/../g).map((c) => parseInt(c, 16)), mix = (a, k) => '#' + rgb(a).map((v, i) => Math.round(v + (rgb(hex)[i] - v) * k).toString(16).padStart(2, '0')).join('');
  const light = (c) => { const [r, g, b] = c.map((v) => { v /= 255; return v <= 0.04 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; }, apart = (a, b) => (Math.max(light(a), light(b)) + 0.05) / (Math.min(light(a), light(b)) + 0.05);
  const l = dark ? { back: mix('#0e1011', 0.05), side: mix('#090a0b', 0.04), card: mix('#17191b', 0.07), lift: mix('#1f2225', 0.12), line: mix('#292c30', 0.16), mine: mix('#17191b', 0.3), code: mix('#08090a', 0.03) } : { back: mix('#fcfcfc', 0.035), side: mix('#f6f6f6', 0.075), card: '#ffffff', lift: mix('#f1f1f1', 0.1), line: mix('#e4e4e4', 0.14), mine: mix('#f8f8f8', 0.16), code: mix('#f6f6f6', 0.04) };
  let tint = rgb(hex); for (let i = 0; i < 40 && Math.min(apart(tint, rgb(l.back)), apart(tint, rgb(l.card)), apart(tint, rgb(l.side))) < 4.6; i++) tint = tint.map((v) => Math.round(v + ((dark ? 255 : 0) - v) * 0.07));
  return { ...l, tint: tint.join(', ') };
}
export const TONES = { leaf: ['Leaf', '#2f9e5b'], sea: ['Sea', '#1f86c9'], clay: ['Clay', '#cf6a35'], iris: ['Iris', '#7c5ce0'], rose: ['Rose', '#d9487f'], sun: ['Sun', '#c79a12'], slate: ['Slate', '#6b7a90'] };
/** A small picture of a chat in these colours. */
export function mini(l, ink) {
  const m = make('span', 'mini_'), side = make('i', 'side_'), say = make('i', 'mine_'), a = make('i', 'a_'), b = make('i', 'b_'), into = make('i', 'into_'), dot = make('i', 'dot_');
  m.style.background = l.back; m.style.borderColor = l.line; side.style.background = l.side; side.style.borderColor = l.line; say.style.background = l.mine; a.style.background = b.style.background = ink; into.style.background = l.card; into.style.borderColor = l.line; dot.style.background = 'rgb(' + l.tint + ')'; into.append(dot); m.append(side, say, a, b, into); m.ariaHidden = 'true'; return m;
}

// ---- what was changed in the folder of a chat ----
/** Every changed file with its lines, one put back, a commit and a pull request. `on`: { box, chat, ask(query), act(body), write(text), open(url), title, main } */
export function changeSheet(on) {
  const box = on.box, room = make('div', 'chg_'); let d = null, scope = 'now', lost = '', view = 'list', home = null; const open_ = new Map(), off_ = new Set(), said_ = { title: on.title || '', body: '', branch: '', draft: false };
  const mine = () => box.open && room.isConnected, n = (k, w) => k + ' ' + w + (k === 1 ? '' : 's'), count = (f) => { const c = make('span', 'num_'); if (f.binary || f.large) c.append(make('i', '', f.large ? 'large' : 'not text')); else c.append(make('b', 'add_', '+' + f.plus), make('b', 'del_', '−' + f.minus)); return c; };
  const IS = { new: 'New', gone: 'Deleted', changed: '', clash: 'Not merged yet' };
  function code(f, got) {
    const c = make('div', 'code_'); c.dir = 'ltr'; if (got.note) c.append(make('p', 'lead_', got.note)); let shown = 0;
    const more = () => { const part = got.lines.slice(shown, shown + 400); shown += part.length; c.append(...part.map(([k, t, a, b]) => { if (k === '@') return make('div', 'gap_', t || '⋯'); const l = make('div', 'line_ ' + (k === '+' ? 'add_' : k === '-' ? 'del_' : '')), num = button('no_', String(b || a), () => { box.close(); on.write('`' + f.file + ':' + (b || a) + '` '); }); num.title = 'Write about this line'; num.ariaLabel = 'Write about line ' + (b || a); l.append(num, make('i', '', k === ' ' ? '' : k === '-' ? '−' : k), make('span', '', t)); return l; })); if (shown < got.lines.length) { const b = button('more_', n(got.lines.length - shown, 'more line'), () => { b.remove(); more(); }); c.append(b); } };
    more(); return c;
  }
  function file(f) {
    const box_ = make('div', 'file_'), head = button('head_', undefined, async () => { if (open_.has(f.file)) open_.delete(f.file); else { open_.set(f.file, null); fill(); try { open_.set(f.file, await on.ask('scope=' + scope + '&file=' + encodeURIComponent(f.file))); } catch (e) { open_.set(f.file, { lines: [], note: e.message }); } } if (mine()) fill(); });
    const t = make('span', 't'), i = f.file.lastIndexOf('/') + 1; t.append(make('b', '', f.file.slice(i))); const small = [f.file.slice(0, Math.max(0, i - 1)), IS[f.is], f.secret ? 'May hold a key' : '', f.mine ? 'This chat' : ''].filter(Boolean).join(' · '); if (small) t.append(make('small', '', small)); t.dir = 'ltr'; head.append(t, count(f)); head.ariaExpanded = String(open_.has(f.file)); box_.append(head);
    function fill() { box_.querySelectorAll('.code_, .tools_, .wait_').forEach((x) => x.remove()); head.ariaExpanded = String(open_.has(f.file)); if (!open_.has(f.file)) return; const got = open_.get(f.file); if (!got) return box_.append(make('p', 'lead_ wait_', 'Reading…')); box_.append(code(f, got)); if (scope === 'now' && on.main && f.is !== 'clash') { const r = make('div', 'tools_'); r.append(button('no_', f.is === 'gone' ? 'Bring it back' : f.is === 'new' ? 'Delete this new file' : 'Undo its changes', () => undo(f))); box_.append(r); } }
    fill(); return box_;
  }
  async function undo(f) {
    if (f.is !== 'gone' && !(await certain({ title: f.is === 'new' ? 'Delete this new file?' : 'Undo the changes in this file?', detail: f.file + (f.is === 'new' ? ' is taken away.' : ' goes back to the last commit.') + ' It is saved first, so you can bring it back.', yes: f.is === 'new' ? 'Delete it' : 'Undo them', sign: 'again' }))) return;
    try { const r = await on.act({ do: 'undo', file: f.file }); open_.delete(f.file); await read(); const b = button('again_', 'Bring back ' + f.file.split('/').pop(), async () => { b.disabled = true; try { await on.act({ do: 'back', file: f.file, id: r.id }); last = null; await read(); } catch (e) { b.disabled = false; tell(e.message); } }); last = b; draw(); } catch (e) { tell(e.message); }
  }
  let last = null;
  function draw() {
    if (!d) return room.replaceChildren(make('h2', '', 'Changes'), make('p', 'lead_', lost || 'Reading…'), feet());
    if (!d.git) return room.replaceChildren(make('h2', '', 'Changes'), make('p', 'lead_', 'This folder is not under git, so its changes cannot be shown.'), feet());
    if (view === 'send') return send();
    const top = make('div', 'sum_'), all = { plus: d.plus, minus: d.minus }; top.append(make('span', '', d.folder + ' · ' + (d.branch || 'no branch') + ' · ' + n(d.files.length + (d.more || 0), 'file')), count(all));
    const seg = make('div', 'segs_'); seg.setAttribute('role', 'radiogroup'); seg.ariaLabel = 'Which changes'; seg.append(...[['now', 'Not committed'], ['branch', d.main && d.branch !== d.main ? 'All on this branch' : 'Not sent yet']].map(([v, name]) => { const b = button('', name, () => { scope = v; open_.clear(); d = null; draw(); read(); }); b.setAttribute('role', 'radio'); b.ariaChecked = String(v === scope); return b; }));
    const list = make('div', 'files_'); list.append(...d.files.map(file));
    room.replaceChildren(make('h2', '', 'Changes'), top, seg, ...(last ? [last] : []), d.files.length ? list : make('p', 'lead_', scope === 'now' ? 'Everything is committed. Nothing is waiting here.' : 'Nothing here is different from ' + (d.main || 'the main branch') + '.'), ...(d.more ? [make('p', 'lead_', n(d.more, 'more file') + ' not shown.')] : []), feet(...(on.main && (d.files.length || d.ahead) && d.branch ? [button('no_', 'Commit…', () => start(false)), ...(d.remote ? [button('yes_', 'Pull request…', () => start(true))] : [])] : [])));
  }
  const feet = (...more) => { const f = make('div', 'feet_'); f.append(button('no_ end_', 'Close', () => box.close()), ...more); return f; };
  let pr = false;
  async function start(p) {
    pr = p; view = 'send'; if (scope !== 'now') { scope = 'now'; d = null; draw(); await read(); } if (!d) return; off_.clear(); for (const f of d.files) if (f.secret) off_.add(f.file); draw(); box.scrollTop = 0;
    if (p) { home = null; try { home = await on.ask('forge=1'); } catch (e) { home = { lost: e.message }; } if (mine() && view === 'send') draw(); }
  }
  const slug_ = (t) => t.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48).replace(/-+$/, '');
  function send() {
    const needs = pr && home && !home.lost && d.branch === home.base, chosen = () => d.files.filter((f) => !off_.has(f.file)), field = (name, key, tag = 'input') => { const l = make('label', 'in_'), i = make(tag, 'field_'); i.value = said_[key]; i.dir = 'auto'; i.oninput = () => { said_[key] = i.value; if (key === 'title' && br && !br.own) br.value = slug_(i.value); }; if (tag === 'textarea') i.rows = 3; l.append(make('span', '', name), i); return [l, i]; };
    let br = null; const [title] = field('What was done', 'title'), [body] = field('More about it (not needed)', 'body', 'textarea'), parts = [title, body];
    if (needs) { const [l, i] = field('Name of the new branch', 'branch'); br = i; i.dir = 'ltr'; i.autocapitalize = 'off'; i.spellcheck = false; i.own = Boolean(said_.branch); if (!i.own) i.value = slug_(said_.title); i.addEventListener('input', () => { i.own = Boolean(i.value); }); parts.push(l); }
    const list = make('div', 'files_ pickable_'); list.append(...d.files.map((f) => { const l = make('label', 'file_ head_'), c = make('input'), t = make('span', 't'); c.type = 'checkbox'; c.checked = !off_.has(f.file); c.onchange = () => { if (c.checked) off_.delete(f.file); else off_.add(f.file); go.textContent = word(); }; t.dir = 'ltr'; t.append(make('b', '', f.file)); const s = [IS[f.is], f.secret ? 'May hold a key or a password' : ''].filter(Boolean).join(' · '); if (s) t.append(make('small', '', s)); l.append(c, t, count(f)); return l; }));
    const word = () => (pr ? (home?.pr ? 'Add to pull request #' + home.pr.number : 'Create pull request') : 'Commit ' + n(chosen().length, 'file'));
    const go = button('yes_', word(), () => publish(chosen(), br)); if (pr && (!home || home.lost)) go.disabled = true;
    const note = !pr ? 'It stays on this computer, on the branch ' + d.branch + '.' : !home ? 'Looking at its online home…' : home.lost ? home.lost : [(home.repo ? 'It goes to ' + home.repo : 'It goes to the online repository') + (home.public ? ', which everybody can see' : home.public === false ? ', which is private' : '') + ', to be put into ' + home.base + '.', d.ahead ? n(d.ahead, 'earlier commit') + ' on this branch ' + (d.ahead === 1 ? 'goes' : 'go') + ' along.' : '', !home.signed && /github/.test(home.host) ? (home.gh ? 'GitHub’s own tool is not signed in, or cannot see it: the branch is sent, and the last step is one page in the browser. To do it here: gh auth login.' : 'For the last step here, install GitHub’s own tool (gh). Without it, that step is one page in the browser.') : ''].filter(Boolean).join(' ');
    const draft = make('label', 'keep_'), c = make('input'); c.type = 'checkbox'; c.checked = said_.draft; c.onchange = () => { said_.draft = c.checked; }; draft.append(c, make('span', '', 'As a draft'));
    const f = make('div', 'feet_'); if (pr && home?.signed && !home.pr) f.append(draft); f.append(button('no_ end_', 'Back', () => { view = 'list'; draw(); }), go);
    room.replaceChildren(make('h2', '', pr ? 'Pull request' : 'Commit'), ...parts, ...(d.files.length ? [make('b', 'cap__', 'Files'), list] : []), make('p', 'lead_', note), f);
  }
  async function publish(files, br, sure = false) {
    if (files.length || pr) if (!said_.title.trim()) return tell('Write what was done first.');
    const branch = br ? br.value.trim() : '', on_ = branch || d.branch;
    if (pr && !sure && !(await certain({ title: home.pr ? 'Send to pull request #' + home.pr.number + '?' : 'Create this pull request?', detail: n(files.length, 'file') + ' and the branch ' + on_ + ' go to ' + (home.repo || 'the online repository') + (home.public ? '. Everybody can see it.' : '.'), yes: home.pr ? 'Send' : 'Create', sign: 'share', bad: false }))) return;
    const go = room.querySelector('.yes_'); go.disabled = true; go.textContent = pr ? 'Sending…' : 'Committing…';
    try {
      const r = await on.act({ do: pr ? 'pr' : 'commit', files: files.map((f) => f.file), title: said_.title, body: said_.body, branch, draft: said_.draft, sure });
      if (r.risky) { go.disabled = false; go.textContent = pr ? 'Create pull request' : 'Commit'; if (await certain({ title: 'This looks like a key or a password', detail: r.risky.join(', ') + (pr ? '. Once it is sent, others may see it, and it stays in the history.' : '. It stays in the history of this folder.'), yes: pr ? 'Send it anyway' : 'Commit it anyway', sign: 'x' })) return publish(files, br, true); return; }
      said_.title = said_.body = said_.branch = ''; done(r);
    } catch (e) { go.disabled = false; go.textContent = 'Try again'; lost = e.message; room.querySelector('.bad__')?.remove(); const p = make('p', 'lead_ bad__', e.message); p.setAttribute('role', 'alert'); room.insertBefore(p, room.lastChild); }
  }
  function done(r) {
    const words_ = !pr ? 'Committed on ' + r.branch + '.' : r.half ? 'The branch ' + r.branch + ' was sent. The last step is on the web page.' : r.added ? 'Added to pull request #' + r.number + '.' : 'Pull request' + (r.number ? ' #' + r.number : '') + ' is open.';
    const f = make('div', 'feet_'); f.append(button('no_ end_', 'Back to changes', () => { view = 'list'; d = null; draw(); read(); }), ...(r.url ? [button('yes_', r.half ? 'Finish on the web' : 'Open it', () => { box.close(); on.open(r.url); })] : [button('yes_', 'Done', () => box.close())]));
    room.replaceChildren(make('h2', '', 'Done'), make('p', 'lead_', words_), ...(r.why ? [make('p', 'lead_', r.why)] : []), f); on.done?.();
  }
  async function read() { const s = scope; try { const got = await on.ask('scope=' + s); if (s !== scope) return; d = got; lost = ''; } catch (e) { lost = e.message; d = null; } if (mine()) draw(); }
  box.classList.add('broad_'); box.addEventListener('close', () => { box.classList.remove('broad_'); on.done?.(); }, { once: true });
  box.replaceChildren(room); draw(); if (!box.open) box.showModal(); box.scrollTop = 0; document.activeElement?.blur?.();
  read().then(() => { if (d?.git && !d.files.length && d.ahead && scope === 'now' && mine()) { scope = 'branch'; d = null; draw(); read(); } });
}

// ---- the model of a chat ----
/** The small buttons above the message box: the model with the sign of its maker, how long it thinks, what it may do. Each opens a
 *  short list, and one press is enough. The chat opens again with it when you are done choosing, and never in the middle of its work.
 *  `on`: { at, ask(path, body), get(id), set(id, body), done(id) } */
export function pickBar(on) {
  let c = null, d = null, want = null, open_ = null, timer = 0, going = null, whole = false, rail = ''; const knows = new Map();
  const has = (id) => knows.get(id) ?? {}, was = () => { const q = c.pick ?? {}; return Object.fromEntries(['model', 'effort', 'access', 'fast'].filter((k) => q[k]).map((k) => [k, q[k]])); };
  const now = () => (want?.id === c.id ? want : { id: c.id, tool: c.tool, pick: was() }), ai = (id) => d?.ais.find((a) => a.id === id), model = (tool, id) => ai(tool)?.models.find((m) => m.id === id);
  const nameOf = (tool, id) => model(tool, id)?.name ?? ((c.pick?.model === id && c.pick.called) || id);
  const load = async (n = 0) => { try { d = await on.ask('/api/models'); if (d.looking && n < 12) { clearTimeout(load.on); load.on = setTimeout(() => load(n + 1), 1000); } } catch (e) { d = { ais: [], stars: [], effort: {}, access: {}, lost: e.message }; } draw(); open_?.fill?.(); };
  let drawn = '';
  function draw() {
    on.at.hidden = !c?.pick?.can; if (on.at.hidden) { drawn = ''; return; }
    const n = now(), p = n.pick, a = ai(n.tool), real = has(c.id).working, name = p.model ? nameOf(n.tool, p.model) : n.tool === c.tool && real ? nameOf(c.tool, real) : a?.name ?? c.name ?? 'Model', efforts = a ? (model(n.tool, p.model)?.efforts?.length ? model(n.tool, p.model).efforts : a.efforts) : [];
    const key = JSON.stringify([c.id, n.tool, name, p, efforts.length, Boolean(going), want?.id === c.id && c.state === 'works']); if (key === drawn) return; drawn = key;
    const chip = (kind, text, label, ...first) => { const b = button('chip_', undefined, () => menu(kind, b)); b.append(...first.filter(Boolean), make('span', '', text), icon('next', 'down_')); b.title = b.ariaLabel = label + ': ' + text; b.setAttribute('aria-haspopup', 'dialog'); b.disabled = Boolean(going); return b; };
    on.at.replaceChildren(chip('model', name, 'Model', mark(n.tool, a?.name ?? c.name)), ...(efforts.length || p.effort ? [chip('effort', (d?.effort[p.effort] ?? 'Thinking') + (p.fast ? ' ⚡' : ''), 'Thinking')] : []), ...(a?.access.length || p.access ? [chip('access', d?.access[p.access]?.[0] ?? 'Access', 'Access')] : []), ...(going ? [make('small', 'wait_', 'Changing…')] : want?.id === c.id && c.state === 'works' ? [make('small', 'wait_', 'After this answer')] : []));
  }
  const later = () => { clearTimeout(timer); if (want && !open_ && !going) timer = setTimeout(() => { if (want && !open_ && (c?.id !== want.id || c.state !== 'works')) go(); }, 1500); };
  /** Gives the chat what was chosen. */
  function go() {
    clearTimeout(timer); if (!want || going) return going ?? Promise.resolve(); const w = want;
    going = (async () => { try { if (localStorage.getItem('lr-keep') === '1' && w.touched) await on.ask('/api/models', { do: 'keep', tool: w.tool, pick: w.pick }); } catch { /* it counts for this chat at least */ } try { const r = await on.set(w.id, { tool: w.tool, pick: w.pick }); if (w.tool !== c?.tool) knows.delete(w.id); if (c?.id === w.id) c.pick = { ...c.pick, ...{ model: '', effort: '', access: '', fast: false }, ...w.pick }; on.done?.(r?.id); } catch (e) { tell(e.message); } finally { if (want === w) want = null; going = null; draw(); } })(); draw(); return going;
  }
  function choose(part, tool) { const n = now(); want = { id: c.id, tool: tool ?? n.tool, pick: { ...n.pick, ...part }, touched: true }; for (const k of Object.keys(want.pick)) if (!want.pick[k]) delete want.pick[k]; if (want.tool === c.tool && JSON.stringify(Object.entries(want.pick).sort()) === JSON.stringify(Object.entries(was()).sort())) want = null; draw(); }
  function menu(kind, from) {
    const box = make('dialog', 'menu_ ' + kind + '_'), n = now(), id = c.id, list = make('div', 'list_'), close = () => box.close(); rail = n.tool; whole = false; let words_ = '';
    const item = (name, small, is, press, ...side) => { const b = button('item_', undefined, press), t = make('span', 't'); t.append(make('b', '', name)); if (small) t.append(make('small', '', small)); b.append(t, ...side); if (is) b.append(icon('tick')); b.setAttribute('role', 'menuitemradio'); b.ariaChecked = String(is); return b; };
    const pickModel = async (a, m) => {
      if (a.id !== n.tool) { close(); if (a.id !== c.tool && !(await certain({ title: 'Go on with ' + a.name + '?', detail: m.name + ' belongs to ' + a.name + '. This chat moves there with everything said so far.', yes: 'Go on', sign: 'swap', bad: false }))) return; const u = a.usual ?? {}; choose({ model: m.id, effort: a.id === c.tool ? was().effort ?? '' : u.effort ?? '', access: a.id === c.tool ? was().access ?? '' : u.access ?? '', fast: false }, a.id); return later(); }
      const p = now().pick, is = p.model === m.id; choose({ model: is ? '' : m.id, ...(p.effort && m.efforts?.length && !m.efforts.includes(p.effort) ? { effort: '' } : {}), ...(m.fast ? {} : { fast: false }) }); close();
    };
    const keep = () => { const b = button('item_ foot_', undefined, () => { const v = b.ariaChecked !== 'true'; localStorage.setItem('lr-keep', v ? '1' : '0'); b.ariaChecked = String(v); }), t = make('span', 't'); t.append(make('b', '', 'Use for new chats too')); b.append(t, make('span', 'flip')); b.setAttribute('role', 'switch'); b.ariaChecked = String(localStorage.getItem('lr-keep') === '1'); return b; };
    const find = make('input'), side = make('div', 'side_');
    function fill() {
      if (!d) return list.replaceChildren(make('p', 'lead_', 'Reading…')); if (d.lost) return list.replaceChildren(make('p', 'lead_', d.lost)); const p = now().pick;
      if (kind === 'effort') { const m = model(n.tool, p.model), all = m?.efforts?.length ? m.efforts : ai(n.tool)?.efforts ?? []; list.replaceChildren(item('Usual', m?.usual ? d.effort[m.usual] : 'As the AI is set up', !p.effort, () => { choose({ effort: '' }); close(); }), ...all.map((e) => item(d.effort[e], '', p.effort === e, () => { choose({ effort: e }); close(); })), ...(m?.fast ? [(() => { const b = button('item_ foot_', undefined, () => { choose({ fast: b.ariaChecked !== 'true' }); b.ariaChecked = String(Boolean(now().pick.fast)); }), t = make('span', 't'); t.append(make('b', '', '⚡ Fast'), make('small', '', 'Sooner, but it uses up your limit faster')); b.append(t, make('span', 'flip')); b.setAttribute('role', 'switch'); b.ariaChecked = String(Boolean(p.fast)); return b; })()] : []), ...(d.fixed ? [] : [keep()])); return; }
      if (kind === 'access') { list.replaceChildren(item('Usual', 'As this AI is set up', !p.access, () => { choose({ access: '' }); close(); }), ...(ai(n.tool)?.access ?? []).filter((k) => k !== 'full' || !d.fixed).map((k) => item(d.access[k][0], d.access[k][1], p.access === k, async () => { close(); if (k === 'full' && p.access !== 'full' && !(await certain({ title: 'Full access for this chat?', detail: ai(n.tool).name + ' then never asks. Any command can run, also one that deletes things. It counts for this chat only, until it closes or moves.', yes: 'Give full access', sign: 'x' }))) return; choose({ access: k }); later(); })), ...(d.fixed ? [] : [keep()])); return; }
      const w = words_.trim().toLowerCase(), all = d.ais.flatMap((a) => a.models.map((m) => [a, m])), star = ([a, m]) => d.stars.includes(a.id + ' ' + m.id), hit = all.filter((x) => (w ? (x[0].name + ' ' + x[1].name + ' ' + x[1].id).toLowerCase().includes(w) : rail === '*' ? star(x) : x[0].id === rail)), some = hit.slice(0, w || whole ? 80 : 7), real = p.model || (n.tool === c.tool && has(id).working);
      side.replaceChildren(...[['*', 'Favourites'], ...d.ais.map((a) => [a.id, a.name])].map(([k, name]) => { const b = button('', undefined, () => { rail = k; whole = false; words_ = find.value = ''; fill(); list.scrollTop = 0; }); b.append(k === '*' ? make('span', 'mark star_m', '★') : mark(k, name)); b.title = b.ariaLabel = name; b.setAttribute('role', 'tab'); b.ariaSelected = String(k === rail && !w); return b; }));
      const y = list.scrollTop; list.replaceChildren(make('h4', '', w ? 'Found' : rail === '*' ? 'Favourites' : ai(rail)?.name ?? ''), ...some.map((x) => { const [a, m] = x, l = make('div', 'model_'), s = button('star_', star(x) ? '★' : '☆', async () => { try { d = { ...d, ...(await on.ask('/api/models', { do: 'star', tool: a.id, model: m.id })) }; fill(); } catch (e) { tell(e.message); } }); s.ariaPressed = String(star(x)); s.ariaLabel = 'Favourite: ' + m.name; s.disabled = Boolean(d.fixed); l.append(item(m.name, w || rail === '*' ? a.name : '', a.id === n.tool && m.id === real, () => pickModel(a, m), ...(w || rail === '*' ? [] : [])), s); if (w || rail === '*') l.firstChild.prepend(mark(a.id, a.name)); return l; }),
        ...(some.length < hit.length && !w ? [button('more_', 'Show all ' + hit.length, () => { whole = true; fill(); })] : []), ...(hit.length ? [] : [make('p', 'lead_', rail === '*' && !w ? 'Press ☆ beside a model to keep it here.' : d.looking ? 'Asking for its models…' : w ? 'Nothing is called that.' : 'It does not say which models it has. Write the name of one above.')]),
        ...(w && ai(rail) && !hit.some(([, m]) => m.id.toLowerCase() === w) && /^[\w.:/-]+$/.test(words_.trim()) ? [button('more_', 'Use “' + words_.trim() + '” with ' + ai(rail).name, () => pickModel(ai(rail), { id: words_.trim(), name: words_.trim() }))] : []), ...(d.fixed ? [] : [keep()])); list.scrollTop = y;
    }
    find.type = 'search'; find.placeholder = 'Search models'; find.ariaLabel = find.placeholder; find.dir = 'ltr'; find.autocapitalize = 'off'; find.spellcheck = false; find.oninput = () => { words_ = find.value; fill(); };
    if (kind === 'model') { const right = make('div', 'right_'); right.append(find, list); box.append(side, right); } else box.append(make('h4', '', kind === 'effort' ? 'How long it thinks' : 'What it may do without asking'), list);
    box.ariaLabel = { model: 'Model', effort: 'Thinking', access: 'Access' }[kind]; box.fill = fill; fill(); box.addEventListener('click', (e) => { if (e.target !== box) return; const r = box.getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) close(); }); box.addEventListener('keydown', (e) => { e.stopPropagation(); if (!/^Arrow(Up|Down)$/.test(e.key)) return; const all = [...box.querySelectorAll('.item_')], i = all.indexOf(document.activeElement); e.preventDefault(); all.at((i + (e.key === 'ArrowDown' ? 1 : i < 0 ? 0 : -1)) % all.length)?.focus(); });
    box.addEventListener('close', () => { box.remove(); open_ = null; later(); }); document.body.append(box); open_ = box; clearTimeout(timer); box.showModal(); if (innerWidth > 720) { const r = from.getBoundingClientRect(); box.style.left = Math.max(8, Math.min(r.left, innerWidth - box.offsetWidth - 8)) + 'px'; box.style.bottom = innerHeight - r.top + 6 + 'px'; box.style.maxHeight = Math.min(520, r.top - 16) + 'px'; if (kind === 'model') find.focus(); } else document.activeElement?.blur?.();
    load();
  }
  return {
    see(next) { const other = next?.id !== c?.id; c = next && next.pick?.can ? { ...next } : null; if (other) { if (!d && c) load(); if (c && !knows.has(c.id)) { const id = c.id; knows.set(id, {}); on.get(id).then((r) => { knows.set(id, r ?? {}); draw(); }, () => {}); } } draw(); if (want && !open_ && !going && c?.id === want.id && c.state !== 'works') later.on ??= setTimeout(() => { later.on = null; if (want && !open_ && c?.id === want.id && c.state !== 'works') go(); }, 1500); },
    /** Before a message goes out: what was chosen for that chat is there first. */
    async settle(id) { if (going) await going; if (want && String(want.id) === String(id) && c?.state !== 'works') await go(); },
  };
}

// ---- the AIs of this computer ----
/** Two more parts of the settings: every AI with its version and updates, and work that starts by itself. `ask(path, body)` talks to the computer; `open(id)` shows a chat. */
export function workPages(ask, open) {
  const on = { ais: null, jobs: null, say: {} }, shut = new Set(), wide = new Set(); let again = () => {}, timer = 0;
  const get = async (k, body) => { try { on[k] = await ask(k === 'ais' ? '/api/ais' : '/api/schedule', body); on.say[k] = ''; return on[k]; } catch (e) { if (body) tell(e.message); else on.say[k] = e.message; return null; } };
  const busy = () => on.ais && (on.ais.looking || on.ais.ais.some((a) => a.busy));
  const typing = () => /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName ?? '') && document.activeElement.closest('.room_');
  const follow = () => { clearTimeout(timer); timer = setTimeout(async () => { if (!document.querySelector('.ais_')) return; await get('ais'); if (!typing()) again(); if (busy()) follow(); }, 1500); };
  const small_ = (text, press, cls = '') => button('tiny_ ' + cls, text, press);
  const copy_ = (text) => small_('Copy', () => navigator.clipboard.writeText(text).then(() => tell('Copied. Paste it in a terminal.'), () => tell(text)));
  const flip = (isOn, name, press, dead) => { const b = button('sw_', undefined, () => press(b.ariaChecked !== 'true')); b.setAttribute('role', 'switch'); b.ariaChecked = String(isOn); b.ariaLabel = name; b.disabled = Boolean(dead); b.append(make('span', 'flip')); return b; };
  const line = (title, sub, ...more) => { const d = make('div', 'set_'), t = make('span', 't'); t.append(make('b', '', title)); if (sub) t.append(make('small', '', sub)); d.append(t, ...more); return d; };
  const many = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');

  function one(a) {
    const box = make('div', 'ai_'), top = make('div', 'set_'), b = button('ai_t', undefined, () => { if (wide.has(a.id)) wide.delete(a.id); else wide.add(a.id); again(); }), t = make('span', 't'), h = make('b', '', a.name); b.ariaExpanded = String(wide.has(a.id));
    if (a.v) h.append(make('i', '', a.v));
    t.append(h, make('small', '', a.busy ? (a.busy === 'update' ? 'Updating…' : 'Installing…') : a.said || (!a.works ? 'Installed, not used by LimitRelay yet' : [a.on ? 'Ready' : 'Off', a.accounts > 1 ? many(a.accounts, 'account') : '', a.open ? many(a.open, 'open chat') : '', a.to ? a.to + ' is out' : ''].filter(Boolean).join(' · ')))); if (a.said) t.lastChild.className = 'bad_';
    b.append(mark(a.id, a.name), t); top.append(b);
    if (a.to && !a.busy) { const u = small_('Update', async () => { if (a.can) { if (await get('ais', { do: 'update', id: a.id })) { again(); follow(); } } else tell('Update it the way you installed it.'); }, 'go_'); u.disabled = on.ais.fixed; top.append(u); }
    top.append(a.works ? flip(a.on, 'Use ' + a.name, async (to) => { await get('ais', { do: to ? 'show' : 'hide', id: a.id }); again(); }, on.ais.fixed) : small_('Use it', async () => { if (await get('ais', { do: 'add', id: a.id })) tell(a.name + ' can be used now.'); again(); }, 'go_'));
    box.append(top); if (!wide.has(a.id)) return box;
    if (a.works) { const i = make('input', 'field_'); i.value = a.start; i.placeholder = 'e.g. --model name'; i.ariaLabel = 'Start options for ' + a.name; i.spellcheck = false; i.autocapitalize = 'off'; i.dir = 'ltr'; i.disabled = Boolean(on.ais.fixed); i.onchange = async () => { if (await get('ais', { do: 'words', id: a.id, text: i.value })) tell('Kept. New chats start with it.'); }; box.append(line('Start options', 'Go with every new chat of ' + a.command + '. No keys here', i)); }
    if (a.login) box.append(line('Sign in', a.login, copy_(a.login)));
    box.append(line('Update', a.by || 'The way you installed it', ...(a.by ? [copy_(a.by)] : [])));
    if (a.own) box.append(line('Take it off the list', 'It stays on your computer', small_('Remove', async () => { await get('ais', { do: 'remove', id: a.id }); again(); })));
    return box;
  }
  function more(a) {
    const does = a.busy ? make('small', '', 'Installing…') : a.npm ? small_('Install', async () => { if (!(await certain({ title: 'Install ' + a.name + '?', detail: 'This runs on your computer: ' + a.get, yes: 'Install', sign: 'next', bad: false }))) return; if (await get('ais', { do: 'install', id: a.id })) { again(); follow(); } }, 'go_') : a.get ? copy_(a.get) : null; if (does && a.npm && on.ais.fixed) does.disabled = true;
    const site = a.site ? make('a', 'tiny_', 'Site') : null; if (site) { site.href = a.site; site.target = '_blank'; site.rel = 'noopener noreferrer'; }
    const l = line(a.name, a.said || [a.maker !== a.name ? a.maker : '', a.about].filter(Boolean).join(' · '), ...[site, does].filter(Boolean)); l.prepend(mark(a.id, a.name)); return l;
  }
  function aisPage(body, redraw) {
    again = redraw; const d = on.ais;
    if (!d) { if (!on.say.ais) get('ais').then(() => { redraw(); follow(); }); return [make('p', 'lead_ ais_', on.say.ais || 'Reading…')]; }
    const here = d.ais.filter((a) => a.here), rest = d.ais.filter((a) => !a.here), out = here.filter((a) => a.to && a.can && !a.busy), card = make('div', 'card_s'), bar = make('div', 'bar_s ais_');
    const ago = Math.round((Date.now() / 1000 - d.at) / 60);
    bar.append(make('span', '', d.looking ? 'Looking for updates…' : !d.at ? '' : ago < 1 ? 'Checked just now' : 'Checked ' + (ago < 60 ? many(ago, 'minute') : many(Math.round(ago / 60), 'hour')) + ' ago'), small_('Check', async () => { d.looking = true; again(); await get('ais', { do: 'look' }); again(); }), ...(out.length > 1 ? [small_('Update all ' + out.length, async () => { if (await get('ais', { do: 'all' })) { again(); follow(); } }, 'go_')] : [])); for (const b of bar.querySelectorAll('button')) b.disabled = d.looking || Boolean(d.fixed);
    if (here.length) card.append(...here.map(one)); else card.append(line('No AI is installed yet', 'Choose one below'));
    const find = make('input', 'field_ wide_'), list = make('div', 'card_s'); find.type = 'search'; find.placeholder = 'Search ' + rest.length + ' more'; find.ariaLabel = 'Search AIs to add'; find.value = on.find ?? '';
    const fill = () => { const w = (on.find = find.value).trim().toLowerCase(), l = rest.filter((a) => (a.name + ' ' + a.maker + ' ' + a.command).toLowerCase().includes(w)), some = w || shut.has('all') ? l : l.slice(0, 8); list.replaceChildren(...(some.length ? some.map(more) : [line('Nothing is called that', 'Any other one: lmr tools add <command>')])); if (some.length < l.length) list.append(button('set_ goes_', 'Show all ' + l.length, () => { shut.add('all'); fill(); })); };
    find.oninput = fill; fill(); if (busy()) follow();
    return [bar, card, make('h3', '', 'Add an AI'), find, list];
  }

  // ---- work that starts by itself ----
  const NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], moment = (t) => new Date(t * 1000).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
  const HOW = { started: 'Started', skipped: 'Left out', failed: 'Did not start', missed: 'Missed', waits: 'Waiting' }; let form = null;
  const pickOne = (name, options, value, change) => { const s = make('select'); s.ariaLabel = name; s.append(...options.map(([v, t]) => { const o = make('option', '', t); o.value = v; return o; })); s.value = value; s.onchange = () => change(s.value); return s; };
  function job(t) {
    const box = make('div', 'ai_'), top = make('div', 'set_'), b = button('ai_t', undefined, () => { const k = 'job' + t.id; if (wide.has(k)) wide.delete(k); else wide.add(k); again(); }), s = make('span', 't'), h = make('b', 'cut_', t.text), l = t.last; h.dir = 'auto'; b.ariaExpanded = String(wide.has('job' + t.id));
    s.append(h, make('small', '', [t.when, t.folder, t.ai || 'the AI with the most room'].join(' · ')), make('small', l && ['failed', 'missed'].includes(l.state) ? 'bad_' : '', [t.waits ? 'Starts ' + moment(t.waits) + ', when a limit is back' : t.on && t.next ? 'Next: ' + moment(t.next) : 'Off', l ? HOW[l.state] + ' ' + moment(l.at) + (l.why ? '. ' + l.why : l.ai ? ' in ' + l.ai : '') : ''].filter(Boolean).join(' · ')));
    b.append(s); top.append(b, flip(t.on, 'On', async (to) => { await get('jobs', { do: 'turn', id: t.id, on: to }); again(); }, on.jobs.fixed)); box.append(top);
    if (wide.has('job' + t.id)) { const r = make('div', 'set_ acts_'); r.append(...(l?.open && open ? [small_('Open its chat', () => open(String(l.chat)), 'go_')] : []), small_('Run now', async (e) => { e.target.disabled = true; e.target.textContent = 'Starting…'; const d = await get('jobs', { do: 'run', id: t.id }); if (d) tell(d.chat ? 'It started. You find it among your chats.' : d.tasks.find((x) => x.id === t.id)?.last?.why || 'It did not start.'); again(); }), small_('Change', () => { form = { ...t }; again(); }), small_('Delete', async () => { if (await certain({ title: 'Delete this task?', detail: 'Chats it started stay.', yes: 'Delete' })) { await get('jobs', { do: 'remove', id: t.id }); again(); } }, 'bad_')); if (on.jobs.fixed) for (const x of r.querySelectorAll('button')) x.disabled = true; box.append(r); }
    return box;
  }
  function edit() {
    const f = form, d = on.jobs, c = make('div', 'card_s form_'), text = make('textarea'), set = (k) => (v) => { f[k] = v; }, redo = (k) => (v) => { f[k] = v; again(); };
    text.value = f.text; text.rows = 4; text.dir = 'auto'; text.placeholder = 'e.g. Look for broken links on the site and fix them'; text.ariaLabel = 'What is to be done'; text.oninput = () => { f.text = text.value; };
    const say = make('div', 'set_ tall_'); say.append(make('b', '', 'What is to be done'), text); c.append(say, line('How often', '', pickOne('How often', [['day', 'Every day'], ['week', 'On some days'], ['hours', 'Every few hours'], ['once', 'Once']], f.how, redo('how'))));
    if (f.how === 'week') { const r = make('div', 'days_'); r.append(...[1, 2, 3, 4, 5, 6, 0].map((n) => { const b = small_(NAMES[n], () => { f.days = f.days.includes(n) ? f.days.filter((x) => x !== n) : [...f.days, n]; b.ariaPressed = String(f.days.includes(n)); }); b.ariaPressed = String(f.days.includes(n)); return b; })); c.append(line('Days', '', r)); }
    if (f.how === 'once') { const i = make('input', 'field_'); i.type = 'date'; i.value = f.date ?? ''; i.ariaLabel = 'Day'; i.onchange = () => { f.date = i.value; }; c.append(line('Day', '', i)); }
    if (f.how === 'hours') c.append(line('Every', '', pickOne('Every', [1, 2, 3, 4, 6, 8, 12].map((n) => [String(n), many(n, 'hour')]), String(f.every ?? 4), set('every')))); else { const i = make('input', 'field_'); i.type = 'time'; i.value = f.at ?? '09:00'; i.ariaLabel = 'Time'; i.onchange = () => { f.at = i.value; }; c.append(line('Time', 'By the clock of the computer', i)); }
    const places = [...new Map([...(f.cwd ? [{ name: f.cwd.split(/[\\/]/).pop(), path: f.cwd }] : []), ...d.folders].map((x) => [x.path, x])).values()];
    if (f.typed || !places.length) { const i = make('input', 'field_'); i.value = f.cwd ?? ''; i.placeholder = '/path/to/project'; i.ariaLabel = 'Folder'; i.dir = 'ltr'; i.spellcheck = false; i.oninput = () => { f.cwd = i.value.trim(); }; c.append(line('Folder', 'The whole path', i)); } else c.append(line('Folder', '', pickOne('Folder', [...places.map((p) => [p.path, p.name]), ['+', 'Another folder…']], f.cwd ||= places[0].path, (v) => { if (v === '+') { f.typed = true; f.cwd = ''; again(); } else f.cwd = v; })));
    c.append(line('AI', 'When a limit is reached, it goes on with another account', pickOne('AI', [['', 'The one with the most room'], ...d.ais.map((a) => [a.id, a.name])], f.tool ?? '', set('tool'))));
    const feet = make('div', 'bar_s'); feet.append(small_('Cancel', () => { form = null; again(); }), small_(f.id ? 'Save' : 'Schedule it', async () => { const { id, text: x, how, at, days, date, every, cwd, tool } = f; if (await get('jobs', { do: id ? 'edit' : 'add', id, text: x, how, at, days, date, every: Number(every ?? 4), cwd, tool })) { form = null; tell('Scheduled.'); again(); } }, 'go_'));
    return [make('h3', '', f.id ? 'Change this task' : 'New task'), c, feet];
  }
  function jobsPage(body, redraw) {
    again = redraw; const d = on.jobs;
    if (!d) { if (!on.say.jobs) get('jobs').then(redraw); return [make('p', 'lead_', on.say.jobs || 'Reading…')]; }
    if (form) return edit();
    const bar = make('div', 'bar_s'), b = small_('New task', () => { form = { text: '', how: 'day', at: '09:00', days: [1, 2, 3, 4, 5], tool: '' }; again(); }, 'go_'); b.disabled = Boolean(d.fixed); bar.append(make('span', '', d.tasks.length ? many(d.tasks.length, 'task') : ''), b);
    const c = make('div', 'card_s'); if (d.tasks.length) c.append(...d.tasks.map(job)); else c.append(line('Nothing is scheduled yet', 'For example: every morning at 9, look at the new issues and answer the easy ones'));
    return [bar, c, make('p', 'lead_', 'Each time it opens as a chat of its own, and asks you what it always asks. The computer must be on and awake; what was missed in the last 12 hours is done once it wakes.')];
  }
  return {
    pages: () => { return [{ id: 'ais', title: 'AIs', over: 'AIs', sign: 'ais', draw: aisPage, words: 'providers agents update version install add claude codex grok gemini kiro muse opencode copilot cursor start options arguments' }, { id: 'jobs', title: 'Scheduled tasks', over: 'AIs', sign: 'jobs', draw: jobsPage, words: 'schedule every day morning automatic routine cron later' }]; },
    notes: () => { const n = on.ais?.ais.filter((a) => a.to && a.can).length ?? 0; return n ? [[n === 1 ? 'An AI has an update' : n + ' AIs have an update', (go) => go('ais')]] : []; },
    begin: () => { form = null; on.jobs = null; on.say = {}; return get('ais'); },
  };
}

// ---- before something is closed or taken away ----
/** Asks once, in a small window of its own, as the system does: true when you say yes. Esc, No and a click beside it leave everything as it is. */
export function certain({ title, detail = '', yes, sign = 'trash', bad = true }) {
  return new Promise((done) => {
    const box = make('dialog', 'certain_'), no = button('', 'Cancel', () => box.close()), ok = button(bad ? 'bad_' : 'ok_', yes, () => { box.said = true; box.close(); }), two = make('div', 'two_'), top = make('span', 'top_' + (bad ? ' bad_' : '')), h = make('h3', '', title);
    top.append(icon(sign)); h.dir = 'auto'; h.id = 'certain_'; box.setAttribute('role', 'alertdialog'); box.setAttribute('aria-labelledby', h.id); two.append(no, ok); box.append(top, h, ...(detail ? [make('p', '', detail)] : []), two);
    box.addEventListener('keydown', (e) => e.stopPropagation()); box.addEventListener('click', (e) => { if (e.target === box) { const r = box.getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) box.close(); } });
    box.addEventListener('close', () => { const said = box.said === true; box.remove(); done(said); }); document.body.append(box); box.showModal(); (bad ? no : ok).focus();
  });
}

// ---- a question the AI asks ----

/** A question of the AI with a button for every answer. The one that leaves is never the loud one. */
export function questioned(m, give) {
  const box = make('div', 'answers'), leaves = (x) => /^(exit|quit|cancel|go back|no\b|change login)/i.test(x), first = m.answers.find((x) => !leaves(x)), many = Boolean(m.subs);
  const go = (x, text) => { for (const b of box.querySelectorAll('button')) b.disabled = true; give(x, text); setTimeout(() => { for (const b of box.querySelectorAll('button')) b.disabled = false; }, 4000); };
  const one = (x, n) => {
    const b = button(x === first && (!many || m.approval) ? 'yes' : '', many ? undefined : x, () => {
      if (!/^(type something|other\b|something else|write-in|type your own)/i.test(x)) return go(x);
      const f = make('form'), i = make('input'); i.placeholder = 'Your own answer'; i.ariaLabel = i.placeholder; i.dir = 'auto'; f.append(i, make('button', 'yes', 'Send')); f.onsubmit = (e) => { e.preventDefault(); if (i.value.trim()) go(x, i.value.trim()); }; b.replaceWith(f); i.focus();
    });
    if (many) { const t = make('span'); t.append(make('b', '', x)); if (m.subs[n]) t.append(make('small', '', m.subs[n])); b.append(make('i', '', String(n + 1)), t); }
    return b;
  };
  box.append(...(many ? m.answers.map(one) : [...m.answers].sort((a, b) => leaves(a) - leaves(b)).map((x) => one(x))));
  // the arrow keys go from answer to answer, as in the terminal
  box.onkeydown = (e) => { const all = [...box.querySelectorAll('button')], at = all.indexOf(document.activeElement); if (at >= 0 && /^Arrow(Up|Down)$/.test(e.key)) { e.preventDefault(); all[(at + (e.key === 'ArrowUp' ? -1 : 1) + all.length) % all.length].focus(); } };
  const code = m.code ? [make('pre', 'code_', m.code)] : [];
  return [...(many ? [make('span', 'tag_', m.approval ? 'Needs your approval' : 'Asks you')] : []), make('b', 'title', m.title), ...m.more.map((l) => make('p', '', l.replace(/\s{2,}/g, ' '))), ...code, box];
}
/** A question whose answers could not be read: what it asks, and the way to its own screen, instead of a piece of that screen. */
export function unread(title, press, screen) {
  const box = make('div', 'answers'); box.append(button('yes', 'Answer in Terminal', screen), button('', 'Press Enter', () => press('enter')));
  return [make('span', 'tag_', 'Asks you'), make('b', 'title', title || 'It needs an answer to go on.'), box];
}
/** A line above the message box for each other chat that waits for you. */
export function elsewhere(before, list, open) {
  let at = document.getElementById('waiting_'); if (!at) { at = make('div'); at.id = 'waiting_'; before.before(at); }
  const key = JSON.stringify(list ?? []); if (at.key === key) return; at.key = key; at.hidden = !list?.length;
  at.replaceChildren(...(list ?? []).slice(0, 3).map((c) => { const b = button('', undefined, () => open(c.id)), t = make('span'); t.append(make('b', '', c.title + (c.approval ? ' needs your approval' : ' asks you')), make('small', '', c.text)); b.append(t, icon('next')); return b; }));
}

// ---- what you were writing ----

/** Words that were not sent, kept by the conversation, so that they are there again when the chat was closed and opened anew. */
export function unsent(kept, keep) {
  const all = () => { try { const a = JSON.parse(kept('unsent', '{}')); return a && typeof a === 'object' && !Array.isArray(a) ? a : {}; } catch { return {}; } };
  return {
    of: (ids) => { const a = all(); return (ids ?? []).map((i) => a[i]?.text).find(Boolean) ?? ''; },
    put(ids, text) {
      if (!ids?.length) return; const a = all(); if ((a[ids[0]]?.text ?? '') === text && !ids.slice(1).some((i) => a[i])) return;
      for (const i of ids) delete a[i]; if (text.trim()) a[ids[0]] = { text: text.slice(0, 20000), at: Date.now() };
      keep('unsent', JSON.stringify(Object.fromEntries(Object.entries(a).sort((x, y) => x[1].at - y[1].at).slice(-20))));
    },
  };
}

// ---- marks on a picture ----

const TOOLS_ = { box: ['Box', 'M4 6h16v12H4z'], arrow: ['Arrow', 'M5 19L19 5M10 5h9v9'], pen: ['Draw', 'M4 16c3-8 6-8 7-3s4 4 9-5'], light: ['Highlight', 'M5 20h14M8 15l-1-4 8-7 4 4-7 8z'], hide: ['Hide', 'M4 4l16 16M9.500 5.800A9.500 9.500 0 0 1 21 12a14 14 0 0 1-2.500 3.300M6 7.500A13 13 0 0 0 3 12c2 4 5.500 6.500 9 6.500a9 9 0 0 0 3.500-.700'], crop: ['Crop', 'M7 2v15h15M2 7h15v15'] };
const INKS = ['#ff3b30', '#ffcc00', '#34c759', '#0a84ff'];
/** The part of the picture that is left: the last crop, within the one before it. */
export const cropOf = (marks, w, h) => marks.filter((m) => m.kind === 'crop').at(-1)?.box ?? [0, 0, w, h];
/** A box from two corners in any order, kept inside `[x, y, w, h]`. */
export function boxOf([ax, ay], [bx, by], [x, y, w, h]) {
  const in_ = (v, from, size) => Math.min(from + size, Math.max(from, v)), l = in_(Math.min(ax, bx), x, w), t = in_(Math.min(ay, by), y, h);
  return [l, t, in_(Math.max(ax, bx), x, w) - l, in_(Math.max(ay, by), y, h) - t];
}
function drawMarks(c, picture, marks) {
  const w = picture.naturalWidth, h = picture.naturalHeight, [x, y, cw, ch] = cropOf(marks, w, h), g = c.getContext('2d'), thick = Math.max(2.5, Math.max(w, h) / 220);
  c.width = Math.round(cw); c.height = Math.round(ch); g.translate(-x, -y); g.drawImage(picture, 0, 0); g.lineCap = g.lineJoin = 'round';
  for (const m of marks) {
    const [a, z] = [m.at[0], m.at.at(-1)]; g.strokeStyle = g.fillStyle = m.ink; g.lineWidth = thick; g.globalAlpha = 1;
    if (m.kind === 'box') { const [bx, by, bw, bh] = boxOf(a, z, [0, 0, w, h]); g.beginPath(); if (g.roundRect) g.roundRect(bx, by, bw, bh, thick * 2); else g.rect(bx, by, bw, bh); g.stroke(); } else if (m.kind === 'hide') { g.fillStyle = '#111'; g.fillRect(...boxOf(a, z, [0, 0, w, h])); } else if (m.kind === 'arrow') {
      const turn = Math.atan2(z[1] - a[1], z[0] - a[0]), head = thick * 5.5; g.lineWidth = thick * 1.3; g.beginPath(); g.moveTo(...a); g.lineTo(z[0] - Math.cos(turn) * head * .6, z[1] - Math.sin(turn) * head * .6); g.stroke();
      g.beginPath(); g.moveTo(...z); for (const s of [-1, 1]) g.lineTo(z[0] - Math.cos(turn + s * .45) * head, z[1] - Math.sin(turn + s * .45) * head); g.closePath(); g.fill();
    } else if (m.kind !== 'crop') { if (m.kind === 'light') { g.globalAlpha = .42; g.lineWidth = thick * 6; } g.beginPath(); g.moveTo(...a); for (const p of m.at) g.lineTo(...p); g.stroke(); }
  }
  g.globalAlpha = 1;
}
/** Opens a picture to point something out on it. `shot`: { url, marks, plain }; `done(blob, marks, plain)` gets it with its marks. */
export function marking(shot, done) {
  const box = make('dialog', 'marker'), top = make('div', 'bar_'), room = make('div', 'paper'), paper = make('canvas'), tools = make('div', 'tools_'), inks = make('div', 'inks'), picture = new Image(), plain = shot.plain ?? shot.url;
  let marks = [...(shot.marks ?? [])], kind = 'box', ink = INKS[0], now = null;
  const sign = (d) => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'i'); p.setAttribute('d', d); s.append(p); return s; };
  const show = () => { drawMarks(paper, picture, now && now.kind !== 'crop' ? [...marks, now] : marks); if (now?.kind === 'crop') { const [x, y, w, h] = cropOf(marks, picture.naturalWidth, picture.naturalHeight), b = boxOf(now.at[0], now.at.at(-1), [x, y, w, h]), g = paper.getContext('2d'); g.setTransform(1, 0, 0, 1, -x, -y); g.fillStyle = 'rgba(0,0,0,.55)'; g.beginPath(); g.rect(x, y, w, h); g.rect(...b); g.fill('evenodd'); } undo.disabled = !marks.length; };
  const where_ = (e) => { const r = paper.getBoundingClientRect(), [x, y] = cropOf(marks, picture.naturalWidth, picture.naturalHeight); return [x + (e.clientX - r.left) * paper.width / r.width, y + (e.clientY - r.top) * paper.height / r.height]; };
  const close = () => { box.close(); box.remove(); }, undo = button('', undefined, () => { marks.pop(); show(); }), out = button('', undefined, close), ok = button('ok', 'Done', () => { if (!marks.length && !shot.marks?.length) return close(); ok.disabled = true; drawMarks(paper, picture, marks); paper.toBlob((b) => { close(); if (b) done(b, marks, plain); else tell('That did not work. Try again.'); }, 'image/jpeg', .92); });
  out.append(sign('M6 6l12 12M18 6L6 18')); out.ariaLabel = 'Close without marks'; undo.append(sign('M9 7L4 12l5 5M4 12h10a6 6 0 0 1 6 6')); undo.ariaLabel = undo.title = 'Undo'; undo.disabled = true; top.append(out, make('b', '', 'Mark the picture'), undo, ok);
  const pick_ = () => { for (const b of tools.children) b.ariaPressed = String(b.dataset.kind === kind); for (const b of inks.children) b.ariaPressed = String(b.dataset.ink === ink); inks.classList.toggle('off', kind === 'hide' || kind === 'crop'); };
  for (const [k, [name, d]] of Object.entries(TOOLS_)) { const b = button('', undefined, () => { kind = k; if (k === 'light' && ink === INKS[0]) ink = INKS[1]; pick_(); }); b.dataset.kind = k; b.append(sign(d), make('span', '', name)); tools.append(b); }
  for (const c of INKS) { const b = button('', undefined, () => { ink = c; pick_(); }); b.dataset.ink = c; b.style.setProperty('--ink_', c); b.ariaLabel = { '#ff3b30': 'Red', '#ffcc00': 'Yellow', '#34c759': 'Green', '#0a84ff': 'Blue' }[c]; inks.append(b); }
  paper.onpointerdown = (e) => { if (!e.isPrimary || !picture.naturalWidth) return; e.preventDefault(); paper.setPointerCapture(e.pointerId); const p = where_(e); now = { kind, ink, at: [p, p] }; };
  paper.onpointermove = (e) => { if (!now || !e.isPrimary) return; const p = where_(e); if (/pen|light/.test(now.kind)) now.at.push(p); else now.at[1] = p; show(); };
  paper.onpointerup = paper.onpointercancel = () => {
    if (!now) return; const m = now, [x, y, w, h] = cropOf(marks, picture.naturalWidth, picture.naturalHeight), b = boxOf(m.at[0], m.at.at(-1), [x, y, w, h]), least = Math.max(w, h) / 60; now = null;
    if (/pen|light/.test(m.kind) ? m.at.length > 3 : m.kind === 'arrow' ? Math.hypot(b[2], b[3]) > least : b[2] > least && b[3] > least) marks.push(m.kind === 'crop' ? { ...m, box: b } : m); show(); // a mere touch is no mark
  };
  box.onkeydown = (e) => { e.stopPropagation(); if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); undo.click(); } else if (e.key === 'Enter' && e.target.tagName !== 'BUTTON') ok.click(); }; box.oncancel = (e) => { e.preventDefault(); close(); };
  picture.onload = show; picture.onerror = () => { close(); tell('This picture cannot be opened here.'); }; picture.src = plain;
  room.append(paper); box.append(top, room, inks, tools); document.body.append(box); pick_(); box.showModal(); document.activeElement?.blur();
}
/** A diagram as a picture. Its words may be pieces of a page, which no browser lets out of a drawing: they become words of the drawing. */
async function drawn_(raw) {
  const s = new DOMParser().parseFromString(raw, 'text/html').querySelector('svg'), NS = 'http://www.w3.org/2000/svg'; if (!s) throw new Error();
  for (const x of s.querySelectorAll('script, image, animate, set')) x.remove();
  const css = [...s.querySelectorAll('style')].map((x) => x.textContent).join('\n'), root = s.getAttribute('style') ?? '', view = (s.getAttribute('viewBox') ?? '').split(/[\s,]+/).map(Number);
  const px = (n) => parseFloat(/^[\d.]+(px)?$/.test(s.getAttribute(n) ?? '') ? s.getAttribute(n) : new RegExp('(?:^|;)\\s*' + n + ':\\s*([\\d.]+)px').exec(root)?.[1] ?? NaN);
  const w = px('width') || view[2], h = px('height') || (view[3] && w * view[3] / view[2]); if (!(w > 32 && h > 32)) throw new Error();
  const light = (c) => { const g = make('canvas').getContext('2d', { willReadFrequently: true }); g.fillStyle = c; g.fillRect(0, 0, 1, 1); const [r, v, b] = g.getImageData(0, 0, 1, 1).data; return (r * 3 + v * 6 + b) / 10 > 150; };
  const ink = /(?:^|;)\s*color:\s*([^;]+)/.exec(root)?.[1] ?? '#1c2420', dark = light(ink), label = /[Ll]abel[^{}]*\{[^}]*?\bcolor:\s*([^;}]+)/.exec(css)?.[1] ?? ink;
  if (!css) for (const x of s.querySelectorAll('rect,circle,ellipse,polygon,path,line,polyline,text')) { // its colours stayed behind with the page's own style
    const has_ = (n) => x.closest('[' + n + '],[style*="' + n + ':"]') && x.closest('[' + n + '],[style*="' + n + ':"]') !== s; if (x.tagName === 'text') { if (!has_('fill')) x.setAttribute('fill', ink); continue; }
    const open_ = /^(line|polyline)$/.test(x.tagName) || (x.tagName === 'path' && !/z\s*$/i.test(x.getAttribute('d') ?? '')); if (!has_('fill') && (x.hasAttribute('class') || open_)) x.setAttribute('fill', open_ ? 'none' : dark ? '#2b3631' : '#eaf1ed'); if (!has_('stroke') && x.hasAttribute('class')) x.setAttribute('stroke', ink);
  }
  for (const f of s.querySelectorAll('foreignObject')) {
    const lines = []; const walk = (n) => { if (n.nodeType === 3) { if (n.textContent.trim()) lines[lines.length - 1] = ((lines.at(-1) ?? '') + n.textContent.replace(/\s+/g, ' ')); return; } if (/^(br|p|div|li)$/i.test(n.nodeName) || !lines.length) lines.push(''); n.childNodes.forEach(walk); }; walk(f);
    const say = lines.map((l) => l.trim()).filter(Boolean), t = document.createElementNS(NS, 'text'), at = (n) => parseFloat(f.getAttribute(n)) || 0, tall = Math.min(16, (at('height') || 24) / Math.max(1, say.length) / 1.3); if (!say.length) { f.remove(); continue; }
    t.setAttribute('text-anchor', 'middle'); t.setAttribute('style', 'fill:' + label + ';stroke:none;font:' + tall + 'px sans-serif');
    say.forEach((l, i) => { const p = document.createElementNS(NS, 'tspan'); p.textContent = l; p.setAttribute('x', at('x') + at('width') / 2); p.setAttribute('y', at('y') + (at('height') || 24) / 2 + tall * 0.35 + (i - (say.length - 1) / 2) * tall * 1.3); t.append(p); }); f.replaceWith(t);
  }
  s.setAttribute('width', w); s.setAttribute('height', h); s.style.maxWidth = 'none'; if (!s.hasAttribute('viewBox')) s.setAttribute('viewBox', '0 0 ' + w + ' ' + h);
  return painted_(new Blob([new XMLSerializer().serializeToString(s)], { type: 'image/svg+xml' }), Math.min(2, 2000 / Math.max(w, h)), dark ? '#171c1a' : '#fff');
}
/** Any picture that this browser can show, as a file that every AI reads. */
async function painted_(blob, k = 1, back = '') {
  const url = typeof blob === 'string' ? blob : URL.createObjectURL(blob), i = new Image();
  try {
    i.src = url; await i.decode(); if (i.naturalWidth <= 32 || i.naturalHeight <= 32) return null; // a sign, not a picture
    if (!back && blob.type && /^image\/(png|jpeg|gif|webp)$/.test(blob.type)) return new File([blob], 'picture.' + blob.type.slice(6).replace('jpeg', 'jpg'), { type: blob.type });
    const c = make('canvas'); c.width = Math.round(i.naturalWidth * k); c.height = Math.round(i.naturalHeight * k); const g = c.getContext('2d'); if (back) { g.fillStyle = back; g.fillRect(0, 0, c.width, c.height); } g.drawImage(i, 0, 0, c.width, c.height);
    const png = await new Promise((r) => c.toBlob(r, 'image/png')); if (!png) throw new Error(); return new File([png], 'picture.png', { type: 'image/png' });
  } finally { if (typeof blob !== 'string') URL.revokeObjectURL(url); }
}
const bytes_ = (b64, type) => new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], { type });
async function brought_(p) {
  if (p.kind === 'svg') return drawn_(p.from);
  if (/^blob:/.test(p.from)) return painted_(p.from);
  const own = /^data:(image\/[\w.+-]+)[^,]*?(;base64)?,([\s\S]*)$/i.exec(p.from); if (own) { if (/svg/i.test(own[1])) return drawn_(own[2] ? new TextDecoder().decode(await bytes_(own[3], '').arrayBuffer()) : decodeURIComponent(own[3])); return painted_(bytes_(own[2] ? own[3] : btoa(decodeURIComponent(own[3])), own[1])); }
  const d = await call('/api/fetched', { url: p.from }); return painted_(bytes_(d.data, d.type));
}
export const bringing_ = { n: 0 };
/**
 * What is pasted into the message box keeps its shape, and its pictures come along. True when it was taken care of here.
 * `on`: words (the box), chat(), had() (how many are attached), add(files), changed().
 */
export function pasted(e, on) {
  const c = e.clipboardData, files = [...(c?.files ?? [])], got = typeof copied === 'function' ? copied(c?.getData('text/html'), c?.getData('text/plain')) : null, bare_ = got?.text.replace(/\[Picture \d …\]/g, '').trim();
  if (!got || (!bare_ && files.length)) { if (!files.length) return false; e.preventDefault(); on.add(files); return true; } // a picture copied by itself is there as a file
  if (!bare_ && !got.pics.length && !got.lost) return false;
  e.preventDefault(); const w = papered_(on.words), put = (text) => { w.paper_ = text; on.changed(); w.dispatchEvent(new Event('input')); };
  if (bare_) put([w.paper_, got.text].filter(Boolean).join('\n\n'));
  if (!got.pics.length) { if (got.lost) tell('The words are here. A drawing could not come along: copy it by itself, or take a screenshot of it.'); return true; }
  const id = on.chat(); bringing_.n++; on.changed(); tell(got.pics.length > 1 ? 'Bringing ' + got.pics.length + ' pictures along…' : 'Bringing the picture along…');
  Promise.all(got.pics.map((p) => brought_(p).then((f) => f ?? 'sign', () => null))).then((all) => {
    if (on.chat() !== id) return; let n = on.had(), lost = got.lost, text = w.paper_; const keep = [];
    all.forEach((f, i) => {
      const is = f instanceof File && n < 8; if (is) { keep.push(f); n++; } else if (f !== 'sign') lost++;
      text = text.split('[Picture ' + (i + 1) + ' …]').join(is ? '[Picture ' + n + ']' : f === 'sign' ? '' : '[A picture that could not be copied' + (got.pics[i].alt ? ': ' + got.pics[i].alt.replace(/[[\]]/g, '') : '') + ']');
    });
    if (bare_) put(text); if (keep.length) on.add(keep);
    tell(!lost ? (keep.length > 1 ? keep.length + ' pictures came along.' : keep.length ? 'The picture came along.' : 'Pasted.') : (keep.length ? keep.length + ' came along. ' : '') + (lost > 1 ? lost + ' pictures' : 'One picture') + ' could not be copied: copy ' + (lost > 1 ? 'each' : 'it') + ' by itself, or take a screenshot.');
  }).finally(() => { bringing_.n--; on.changed(); });
  return true;
}
const papers_ = (() => { try { const p = sessionStorage.getItem('lr-paper'); sessionStorage.removeItem('lr-paper'); return p ? [p] : []; } catch { return []; } })();
/** What you were writing outlives the change to a new version, with what was pasted. */
function carry_(drafts, w) { try { sessionStorage.setItem('lr-half', JSON.stringify(Object.fromEntries(Object.entries(drafts).filter(([k, t]) => k !== 'timer' && typeof t === 'string' && t)))); if (w.paper_) sessionStorage.setItem('lr-paper', w.paper_); } catch { /* private mode */ } }
/**
 * What was pasted lies over the box as it looked, and the box stays free for your own words. Everything that reads or fills the box
 * goes on as before: its value is your words with what was pasted under them.
 */
function papered_(w) {
  if ('paper_' in w) return w;
  const own = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value'); let paper = '';
  Object.defineProperty(w, 'paper_', { get: () => paper, set: (t) => { paper = t; if (t) { const i = papers_.indexOf(t); if (i >= 0) papers_.splice(i, 1); papers_.push(t); if (papers_.length > 30) papers_.shift(); } } });
  Object.defineProperty(w, 'value', { configurable: true, get: () => { const t = own.get.call(w); return paper ? (t.trim() ? t + '\n\n' : '') + paper : t; }, set: (v) => {
    const t = String(v ?? ''), is = [paper, ...[...papers_].reverse()].find((x) => x && t.includes(x)), had = paper;
    if (is) { const i = t.indexOf(is), after = t.slice(i + is.length); paper = is; own.set.call(w, t.slice(0, i).replace(/\n\n$/, '') + (after.trim() ? (i ? ' ' : '') + after.trimStart() : '')); }
    else if (had && t.trim() && marked_(t)) { w.paper_ = t; own.set.call(w, ''); } // translated: it keeps its place
    else { paper = ''; own.set.call(w, t); }
  } });
  const now_ = own.get.call(w); if (papers_.some((x) => now_.includes(x))) w.value = now_;
  return w;
}
let seer_ = null;
/** Shows what was pasted, as it looks, over the box. */
export function looksLike(form, words) {
  const text = papered_(words).paper_, was = seer_ && !seer_.hidden; words.asks_ ??= words.placeholder;
  if (!text) { if (was) { seer_.hidden = true; words.style.maxHeight = ''; words.placeholder = words.asks_; } return; }
  if (!seer_) {
    const again = () => words.dispatchEvent(new Event('input')), act = (sign, name, go) => { const b = button('', undefined, go); b.type = 'button'; b.append(icon(sign)); b.title = b.ariaLabel = name; return b; };
    seer_ = make('div', 'seer_'); const top = make('div', 'over_');
    top.append(make('span', '', 'Pasted'), act('pen', 'Change its text', () => { const t = words.value; words.paper_ = ''; papers_.length = 0; words.value = t; looksLike(form, words); again(); words.focus(); }), act('x', 'Take it out', () => { words.paper_ = ''; looksLike(form, words); again(); words.focus(); }));
    seer_.append(top, make('div', 'body_')); form.before(seer_);
  }
  if (!was) { seer_.hidden = false; words.placeholder = 'Add your own words, or just send it'; } const body = seer_.lastChild;
  requestAnimationFrame(() => { // the box and its buttons come first: with a question open or the keyboard up, this gets smaller
    body.style.maxHeight = body.style.padding = words.style.maxHeight = ''; const v = window.visualViewport, over = () => form.getBoundingClientRect().bottom + 8 - (v ? v.offsetTop + v.height : innerHeight), left = body.offsetHeight - over();
    if (over() > 0) { body.style.maxHeight = (left > 50 ? left : 0) + 'px'; if (left <= 50) body.style.padding = '0'; }
    if (over() > 0) words.style.setProperty('max-height', Math.max(60, words.offsetHeight - over()) + 'px', 'important');
  });
  if (body.of_ === text) return; body.of_ = text; body.className = 'body_' + script(text); body.replaceChildren(...rich(text.slice(0, 60000)));
}
/** A long message gets the whole width, with the buttons in a row below it; a short one stays in one line with them. */
export function roomFor(form, words) {
  form.classList.remove('tall'); words.style.height = 'auto'; const s = getComputedStyle(words), line = parseFloat(s.lineHeight) || 24;
  if ((words.scrollHeight - parseFloat(s.paddingTop) - parseFloat(s.paddingBottom)) / line > 1.6) form.classList.add('tall');
  words.style.height = words.scrollHeight + 'px';
}
/** What you wrote or said, turned into another language before it is sent. `on`: words (the box), form, chat(), ask(then, last), turn(text, code), changed(), spoken(code), lasts(code). */
export function drafting(on) {
  const bar = make('div', 'tune'), of = new Map(); let busy = false, spoke = ''; bar.hidden = true; on.form.before(bar); on.words.dir = 'auto';
  const chip = (text, sign, act, cls = '') => { const b = button('chip ' + cls, undefined, act); b.append(icon(sign), make('span', '', text)); b.onpointerdown = (e) => e.preventDefault(); return b; }; // the keyboard stays
  async function to_(code, name) {
    const text = on.words.value, id = on.chat(); if (busy || !text.trim()) return;
    busy = true; see(name);
    try {
      const said = (await on.turn(text, code)).trim(); on.lasts(code, name); if (spoke) on.spoken(spoke, code);
      if (on.chat() === id && on.words.value === text && said) { of.set(id, { from: of.get(id)?.from ?? text, name }); on.words.value = said; on.changed(); }
    } catch (e) { tell(e.message); } finally { busy = false; see(); }
  }
  function see(now) {
    const text = on.words.value.trim(), t = of.get(on.chat()); if (!text) { of.delete(on.chat()); spoke = ''; }
    bar.hidden = !busy && !(text && (t || spoke || text.length >= 12)); if (bar.hidden) return;
    if (busy) { if (now) bar.replaceChildren(make('span', 'doing', 'Translating into ' + now + '…')); return; }
    const last = on.lasts(), key = JSON.stringify([last, t?.name]); if (bar.key === key && bar.querySelector('.chip')) return; bar.key = key;
    const other = () => on.ask(to_, last?.code);
    bar.replaceChildren(...(t ? [chip('Original', 'again', () => { on.words.value = t.from; of.delete(on.chat()); on.changed(); see(); })] : last ? [chip('Translate to ' + last.name, 'tongue', () => to_(last.code, last.name), 'main')] : []), chip(t || last ? 'Other language' : 'Translate', t || last ? 'next' : 'tongue', other));
  }
  return { see, spoke: (code) => { spoke = code || 'auto'; see(); } };
}
/** Asks for the name of a chat. `now`: what it was given before; `folder`: what it is called without one. */
export function nameSheet(box, now, folder, save) {
  const form = make('form', 'name'), at = make('input'), ok = make('button', 'quiet', 'Save'); at.value = now; at.placeholder = folder; at.maxLength = 60; at.dir = 'auto'; at.ariaLabel = 'Name of this chat'; at.enterKeyHint = 'done'; form.append(at, ok);
  form.onsubmit = (e) => { e.preventDefault(); box.close(); save(at.value.trim()); };
  box.replaceChildren(make('h2', '', 'Name this chat'), form, make('p', 'note left', 'It has this name on the computer, on your phone and in its alerts.'), ...(now ? [button('quiet full', 'Take the name away', () => { box.close(); save(''); })] : []), button('quiet full', 'Cancel', () => box.close()));
  if (!box.open) box.showModal(); box.scrollTop = 0; at.focus(); at.select();
}
const chip = (name) => { const c = make('span', 'doc'); c.append(icon('clip'), make('span', '', name)); return c; };
/** What was attached to a message, above its words. */
export function attachments(on, list) {
  const box = make('div', 'shots_');
  for (const s of list ?? []) box.append(s.url ? (() => { const b = make('span', 'pic'), i = make('img'); i.src = s.url; i.alt = 'Picture'; b.append(i); return b; })() : s.image ? small(on, s.id + '\0' + (s.name.includes('.') ? s.name : 'picture.' + (s.id.split('.')[1] ?? 'png')), '/api/shot?id=' + on.chat() + '&of=' + encodeURIComponent(s.id), s.name, (b) => b.replaceWith(chip(s.name))) : /^[0-9a-f]{18}$/.test(s.id) ? (() => { const b = button('docs_', undefined, () => fileSheet(on, 'sent:' + s.id, s.name)); b.ariaLabel = 'Open ' + s.name; b.append(chip(s.name)); return b; })() : chip(s.name));
  return box;
}
const films_ = new Map();
/** A film an answer names, as its first picture; a sound as its name. A touch plays it. */
function filmTile(on, id, f, lost) {
  const key = id + '|' + f, had = films_.get(key); if (had && !had.isConnected) return had; // an answer that is drawn anew does not fetch it again
  const name = called_(f), b = button('pic film', undefined, () => fileSheet(on, f)), at = filmAt(on, id, f), plain = () => { b.className = 'docs_'; b.replaceChildren(chip(name)); };
  const there = () => fetch(at, { headers: { Range: 'bytes=0-0' } }).then((r) => r.ok, () => false);
  b.ariaLabel = 'Play ' + name; films_.set(key, b); const none = () => { films_.delete(key); lost(b); };
  if (SOUND_.test(f)) { // heard right here
    const s = make('span', 'heard_'), a = make('audio'); films_.set(key, s); a.controls = true; a.preload = 'none'; a.ariaLabel = name; s.append(make('small', '', name), a);
    a.onplay = () => { for (const x of document.querySelectorAll('.heard_ audio')) if (x !== a) x.pause(); }; a.onerror = () => there().then((ok) => { if (ok) { plain(); s.replaceWith(b); } }); a.src = at;
    there().then((ok) => { if (!ok) { films_.delete(key); lost(s); } }); return s;
  }
  const v = make('video'), sign = make('span', 'go_'); v.muted = v.playsInline = true; v.preload = 'metadata'; v.tabIndex = -1; sign.append(icon('play')); b.append(v, sign, make('small', '', name));
  v.onerror = () => there().then((ok) => (ok ? plain() : none())); b.load_ = () => { v.src = at + '#t=0.1'; };
  if (seen_) seen_.observe(b); else b.load_(); return b;
}
/** Any other file worth opening, by its name. */
function fileTile(on, id, f, lost) {
  const b = button('docs_', undefined, () => fileSheet(on, f)); b.append(chip(called_(f)));
  fetch(fileAt(on, 'file', id, f, '&look=1&at=1000000000000')).then((r) => { if (!r.ok) lost(b); }, () => lost(b)); return b;
}
/** A folder an answer names: a touch shows what is in it. */
function folderTile(on, id, f, lost) {
  const b = button('docs_', undefined, () => folderSheet(on, f)), c = make('span', 'doc'); c.append(icon('folder'), make('span', '', called_(f))); b.append(c); b.ariaLabel = 'Look into the folder ' + called_(f);
  fetch(on.address('/api/inside?id=' + id + '&what=' + encodeURIComponent(f))).then((r) => { if (!r.ok) lost(b); }, () => lost(b)); return b;
}
/** A picture elsewhere on the internet. It is fetched only when you ask: fetching tells that place that it was seen. */
function farTile(url) {
  const name = called_(new URL(url).pathname), b = button('docs_', undefined, async () => { const s = b.querySelector('span span'); s.textContent = 'Getting it…'; try { const f = await brought_({ kind: 'img', from: url }); if (!f) throw new Error(); large({ f: new File([f], name.replace(/\.\w+$/, '') + '.' + f.type.slice(6), { type: f.type }), url: URL.createObjectURL(f) }); } catch { tell('This picture could not be fetched. Open its link instead.'); } s.textContent = 'See ' + name; });
  b.append(chip('See ' + name)); return b;
}
const got_ = new Map();
/** The button that keeps files here: when the browser's moment for it is over, it asks for one more press. */
function saver_(on, id, files, words) {
  const b = button('get_', undefined, async () => {
    if (b.dataset.busy) return; b.dataset.busy = 1; const say = b.querySelector('span'), was = say?.textContent, key = id + '|' + files.join('|');
    try {
      if (!got_.has(key)) { const all = [], lost = []; for (const [i, f] of files.entries()) { const how = (n) => { b.style.setProperty('--done', n + '%'); if (say) say.textContent = (files.length > 1 ? (i + 1) + ' of ' + files.length + ' · ' : '') + n + '%'; }; how(0); try { all.push(await whole_(on, id, f, called_(f), how)); } catch (e) { lost.push(e.message); } } if (!all.length) throw new Error(lost[0]); if (lost.length) tell(lost.length + ' could not be saved: ' + lost[0]); got_.set(key, all); setTimeout(() => got_.delete(key), 60000); }
      if (navigator.userActivation && !navigator.userActivation.isActive && APPLE_) tell('It is here. Press once more to save it.'); else { await keepFiles(got_.get(key)); }
    } catch (e) { tell(e?.name === 'NotAllowedError' ? 'It is here. Press once more to save it.' : e.message || 'It did not arrive.'); }
    delete b.dataset.busy; b.style.removeProperty('--done'); if (say) say.textContent = was;
  });
  b.append(icon('get')); if (words) b.append(make('span', '', words)); b.title = b.ariaLabel = words ?? 'Save ' + called_(files[0]); return b;
}
/** The pictures, films, sounds, documents and folders an answer names, seen under it, each with its button to save it. A name with nothing behind it shows nothing. */
export function named(on, bubble, text) {
  const links = [...bubble.querySelectorAll('a.file')], soft = new Set(links.filter((a) => a.querySelector('code')).map((a) => a.dataset.file)), firm = new Set(links.filter((a) => !a.querySelector('code')).map((a) => a.dataset.file));
  const seen = (f) => PICTURE.test(f) || FILM_.test(f) || SOUND_.test(f) || (GIVEN_.test(f) && (firm.has(f) || !NOTE_.test(f))), folder = (f) => !NOFOLDER_.test(called_(f)) && /[\\/][^\\/]+[\\/]/.test(f) && (firm.has(f) || soft.has(f));
  const all = [...new Set([...links.map((a) => a.dataset.file), ...[...bubble.querySelectorAll('code')].map((c) => c.textContent).filter((t) => /^[\w@. ()-]+$/.test(t))])].filter((f) => seen(f) || folder(f)).slice(0, 12);
  const far = [...new Set([...bubble.querySelectorAll('a.link:not(.file)')].map((a) => a.href))].filter((u) => { try { return PICTURE.test(new URL(u).pathname) && !/\.svg$/i.test(new URL(u).pathname); } catch { return false; } }).slice(0, 6);
  if (!all.length && !far.length) return; const box = make('div', 'shots_'), id = on.chat(), here = new Set(all.filter((f) => !folder(f))), every = make('div', 'every_');
  const more = () => { every.replaceChildren(...(here.size > 1 ? [saver_(on, id, [...here], 'Save all ' + here.size)] : [])); };
  box.append(...all.map((f) => {
    const name = called_(f), lost = (b) => { (b.closest('.held_') ?? b).remove(); here.delete(f); more(); if (!box.querySelector('.held_, .docs_')) box.remove(); };
    if (folder(f)) return folderTile(on, id, f, lost);
    const hold = make('span', 'held_' + (PICTURE.test(f) || FILM_.test(f) ? ' over_pic' : '')), tile = FILM_.test(f) || SOUND_.test(f) ? filmTile(on, id, f, lost) : PICTURE.test(f) ? small(on, [id, text.length, text.slice(0, 200), f].join('|').replace(/\0/g, '') + '\0' + name, '/api/file?look=1&id=' + id + '&what=' + encodeURIComponent(f), name, lost) : fileTile(on, id, f, lost);
    hold.append(tile, saver_(on, id, [f])); return hold;
  }), ...far.map(farTile), every); more();
  bubble.append(box);
}

/** What an AI did, in the same words for every AI: each names its tools in a way of its own. `text` is "tool: what it was given". */
export function didWhat(text) {
  const [, name, rest] = /^([^:\n]{1,80}): ?([\s\S]*)$/.exec(text) ?? [null, '', text], n = name.toLowerCase().replace(/[^a-z]/g, ''), what = rest.replace(/\s+/g, ' ').trim(), bare = /^[[{]/.test(what) ? '' : what;
  const file = (bare.split(', ').length > 1 ? `${bare.split(', ').length} files` : bare.replace(/[\\/]+$/, '').split(/[\\/]/).pop()) || 'a file', with_ = (word, other) => (bare ? `${word} ${bare}` : other);
  if (!name) return what;
  if (what === 'plan updated' || /^(todo|plan|updateplan)/.test(n)) return 'Updated its plan';
  const own = /^mcp__(.+?)__(.+)$/.exec(name); if (own) return `Used ${own[1].replace(/^(claude_ai|plugin)_/, '').replace(/[_-]+/g, ' ').trim()}: ${own[2].replace(/[_-]+/g, ' ')}`;
  if (/^(bash|shell|sh|powershell|exec|terminal|localshell|command|containerexec)$|runcommand|execcommand|shellcommand|runterminal|runshell/.test(n)) return with_('Ran', 'Ran a command').replace(/^Ran cd ("[^"]*"|'[^']*'|\S+?) ?(;|&&) /, 'Ran ');
  if (/^(bashoutput|taskoutput|commandstatus|writestdin|readbash|manageTask)$/i.test(n)) return 'Looked at how a command is getting on';
  if (/^(task|agent|delegate|spawnagent|subagent|invokesubagent|browsersubagent)$/.test(n)) return with_('Gave a helper:', 'Asked a helper');
  if (/askuser|askquestion|^question$|^askpermission$/.test(n)) return with_('Asked:', 'Asked you something');
  if (/websearch|searchweb|googlesearch/.test(n)) return with_('Searched the web for', 'Searched the web');
  if (/fetch|readurl|openurl|^browse/.test(n)) return with_('Opened', 'Opened a page');
  if (/image/.test(n) && /generat|creat/.test(n)) return with_('Made a picture:', 'Made a picture');
  if (/grep|glob|search|^find/.test(n)) return with_('Searched for', 'Searched the files');
  if (/^(ls|list|listdir|listdirectory|listfiles)$/.test(n)) return `Looked in ${file === 'a file' ? 'a folder' : file}`;
  if (/edit|patch|replace|updatefile|insert/.test(n)) return `Changed ${file}`;
  if (/write|createfile|^create$/.test(n)) return `Wrote ${file}`;
  if (/read|viewfile|^view$|^cat$|^open$/.test(n)) return `Read ${file}`;
  if (n === 'skill') return with_('Used the skill', 'Used a skill');
  const said = name.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').trim(); return `${said[0].toUpperCase()}${said.slice(1)}${bare ? `: ${bare}` : ''}`;
}
/** An AI that paints the whole terminal in a ground of its own gets the ground of this window instead: no stripes, and it follows the theme. */
export function ownGround(lines) {
  const n = new Map(); let all = 0; for (const l of lines) for (const [t, , , back] of l) { all += t.length; if (back) n.set(back, (n.get(back) ?? 0) + t.length); }
  const [most, much] = [...n].sort((a, b) => b[1] - a[1])[0] ?? []; if (!(much > all * 0.4)) return lines;
  return lines.map((l) => (l.some((p) => p[3] === most) ? l.map((p) => (p[3] === most ? [p[0], p[1], p[2], ''] : p)) : l));
}

// ---- a new version: what it brings, and a yes ----

/** What is new, with one button for what comes next. `o`: { sheet, get, title, note, yes, act, later }. */
export async function newsSheet(o) {
  const box = o.sheet, body = make('div', 'news_'), foot = make('div', 'does_'); body.append(make('p', 'note', 'Reading what is new…'));
  const head = make('h2', '', o.title), note = make('p', 'note', o.note);
  foot.append(button('quiet', o.yes ? o.later ?? 'Later' : 'Close', () => box.close()), ...(o.yes ? [button('big', o.yes, () => { box.close(); o.act(); })] : []));
  box.replaceChildren(head, note, body, foot); if (!box.open) box.showModal(); box.scrollTop = 0; document.activeElement?.blur();
  let d; try { d = await o.get(); } catch { body.replaceChildren(make('p', 'note', 'What is new could not be read now. You can go on without it.')); return; }
  const item = (t) => { const li = make('li'); li.append(...inline(t)); return li; };
  body.replaceChildren(...d.list.flatMap((x) => {
    const fixes = x.items.filter((t) => /^(\*\*)?Fixed/.test(t)), fresh = x.items.filter((t) => !fixes.includes(t)), first = fresh.slice(0, 8), rest = [...fresh.slice(8), ...fixes], ul = make('ul'); ul.append(...first.map(item)); if (!first.length) ul.append(...rest.splice(0, 8).map(item));
    if (rest.length < 4) ul.append(...rest.splice(0).map(item));
    const more = rest.length ? [button('more_', 'And ' + rest.length + ' more' + (fixes.length ? ', with fixes' : ''), (e) => { ul.append(...rest.map(item)); e.currentTarget.remove(); })] : [];
    return [make('h3', '', x.v), ul, ...more];
  }), ...(d.list.length ? [] : [make('p', 'note', 'Small improvements and fixes.')]));
  const all = make('a', 'link', 'All versions on GitHub'); all.href = d.url; all.target = '_blank'; all.rel = 'noopener'; body.append(all);
}

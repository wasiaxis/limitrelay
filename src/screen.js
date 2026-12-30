// What a terminal shows, worked out from what a program wrote to it: enough to read an AI's screen on a phone.
const WIDE = /[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe6f\uff00-\uff60\uffe0-\uffe6\u{1f300}-\u{1faff}\u{20000}-\u{3fffd}]/u;
const NARROW = /[\u0300-\u036f\u200b-\u200f\ufe00-\ufe0f\u{e0100}-\u{e01ef}]/u; // drawn on the letter before
const PLAIN = { fg: '', bold: 0, dim: 0, inv: 0 };
const KEPT = 400; // lines remembered from above the screen

const hex = (r, g, b) => `#${[r, g, b].map((n) => Math.min(255, Number(n) || 0).toString(16).padStart(2, '0')).join('')}`;
function colour(n) { // of the 256: names for the first 16, which the page gives its own colours
  if (n < 16) return `c${n}`;
  if (n > 231) { const g = 8 + (n - 232) * 10; return hex(g, g, g); }
  const step = (k) => { const v = Math.floor((n - 16) / k) % 6; return v ? 55 + v * 40 : 0; };
  return hex(step(36), step(6), step(1));
}

export class Screen {
  constructor(cols = 80, rows = 24) { this.above = []; this.size(cols, rows); }

  size(cols, rows) {
    this.cols = Math.max(1, Math.min(500, cols)); this.rows = Math.max(1, Math.min(300, rows));
    this.x = 0; this.y = 0; this.top = 0; this.bottom = this.rows - 1; this.style = PLAIN; this.saved = [0, 0]; this.rest = '';
    this.main = null; this.modes = new Set();
    this.lines = Array.from({ length: this.rows }, () => []);
  }

  write(text) {
    const data = this.rest + text;
    this.rest = '';
    let i = 0;
    while (i < data.length) {
      const c = data[i];
      if (c === '\x1b') {
        const used = this.escape(data, i);
        if (!used) { this.rest = data.slice(i).length > 8192 ? '' : data.slice(i); return; } // the rest is still to come
        i += used;
      } else if (c === '\r') { this.x = 0; i++; }
      else if (c === '\n' || c === '\v' || c === '\f') { this.down(); i++; }
      else if (c === '\b') { this.x = Math.max(0, this.x - 1); i++; }
      else if (c === '\t') { this.x = Math.min(this.cols - 1, (this.x >> 3) * 8 + 8); i++; }
      else if (c < ' ' || c === '\x7f') i++;
      else { const ch = String.fromCodePoint(data.codePointAt(i)); this.put(ch); i += ch.length; }
    }
  }

  put(ch) {
    const line = this.lines[this.y];
    if (NARROW.test(ch)) { const at = line[this.x - 1]; if (at && at.ch.length < 16) at.ch += ch; return; }
    const w = WIDE.test(ch) ? 2 : 1;
    if (this.x + w > this.cols) { this.x = 0; this.down(); }
    const row = this.lines[this.y];
    row[this.x] = { ch, s: this.style };
    if (w === 2) row[this.x + 1] = { ch: '', s: this.style };
    this.x += w;
  }

  down() {
    if (this.y === this.bottom) this.scroll(1);
    else if (this.y < this.rows - 1) this.y++;
  }

  scroll(n) { // up by n; down when negative
    for (let k = Math.min(Math.abs(n), this.rows); k > 0; k--) {
      if (n > 0) {
        const [gone] = this.lines.splice(this.top, 1);
        if (this.top === 0 && !this.main) { this.above.push(gone); if (this.above.length > KEPT) this.above.shift(); }
        this.lines.splice(this.bottom, 0, []);
      } else {
        this.lines.splice(this.bottom, 1);
        this.lines.splice(this.top, 0, []);
      }
    }
  }

  /** How many characters the sequence at `i` takes, or 0 when it is not complete. */
  escape(d, i) {
    const k = d[i + 1];
    if (k === undefined) return 0;
    if (k === '[') {
      const m = /^[0-?]*[ -/]*([@-~])/.exec(d.slice(i + 2, i + 130));
      if (!m) return d.length - i > 128 ? 2 : 0;
      this.csi(m[1], m[0].slice(0, -1));
      return m[0].length + 2;
    }
    if (k === ']' || k === 'P' || k === '_' || k === '^' || k === 'X') { // titles, links and the like: nothing to draw
      const bell = k === ']' ? d.indexOf('\x07', i) : -1;
      const end = d.indexOf('\x1b\\', i + 2);
      const at = bell >= 0 && (end < 0 || bell < end) ? bell + 1 : end >= 0 ? end + 2 : 0;
      return at ? at - i : 0;
    }
    if ('()*+#% '.includes(k)) return d[i + 2] === undefined ? 0 : 3;
    if (k === '7') this.saved = [this.x, this.y];
    else if (k === '8') [this.x, this.y] = this.saved;
    else if (k === 'D') this.down();
    else if (k === 'E') { this.x = 0; this.down(); }
    else if (k === 'M') { if (this.y === this.top) this.scroll(-1); else this.y = Math.max(0, this.y - 1); }
    else if (k === 'c') { this.above = []; this.size(this.cols, this.rows); }
    return 2;
  }

  csi(end, given) {
    const priv = /^[<=>?]/.test(given);
    const p = given.replace(/^[<=>?]/, '').split(';').map((n) => parseInt(n, 10));
    const n = Math.min(p[0] || 1, 1000);
    const line = this.lines[this.y];
    if (priv) {
      if (given[0] === '?') for (const v of p) { if (end === 'h') this.modes.add(v); if (end === 'l') this.modes.delete(v); }
      if (given[0] === '?' && 'hl'.includes(end) && p.some((v) => [47, 1047, 1049].includes(v))) { // the second screen of full-screen programs
        if (end === 'h' && !this.main) { this.at = [this.x, this.y]; this.main = this.lines; this.lines = Array.from({ length: this.rows }, () => []); }
        if (end === 'l' && this.main) { this.lines = this.main; this.main = null; [this.x, this.y] = this.at; }
      }
      return;
    }
    if (end === 'm') return this.paint(given);
    if (end === 'A') this.y = Math.max(this.y >= this.top ? this.top : 0, this.y - n);
    else if (end === 'B' || end === 'e') this.y = Math.min(this.y <= this.bottom ? this.bottom : this.rows - 1, this.y + n);
    else if (end === 'C' || end === 'a') this.x = Math.min(this.cols - 1, this.x + n);
    else if (end === 'D') this.x = Math.max(0, Math.min(this.x, this.cols - 1) - n);
    else if (end === 'E') { this.x = 0; this.y = Math.min(this.rows - 1, this.y + n); }
    else if (end === 'F') { this.x = 0; this.y = Math.max(0, this.y - n); }
    else if (end === 'G' || end === '`') this.x = Math.min(this.cols, n) - 1;
    else if (end === 'd') this.y = Math.min(this.rows, n) - 1;
    else if (end === 'H' || end === 'f') { this.y = Math.min(this.rows, n) - 1; this.x = Math.min(this.cols, p[1] || 1) - 1; }
    else if (end === 'J') {
      const how = p[0] || 0;
      if (how === 0) { line.length = Math.min(line.length, this.x); for (let y = this.y + 1; y < this.rows; y++) this.lines[y] = []; }
      else if (how === 1) { for (let y = 0; y < this.y; y++) this.lines[y] = []; this.blank(line, 0, this.x + 1); }
      else { this.lines = this.lines.map(() => []); if (how === 3) this.above = []; }
    } else if (end === 'K') {
      const how = p[0] || 0;
      if (how === 0) line.length = Math.min(line.length, this.x);
      else if (how === 1) this.blank(line, 0, this.x + 1);
      else line.length = 0;
    } else if (end === 'X') this.blank(line, this.x, this.x + n);
    else if (end === 'P') { for (let k = line.length; k < this.x; k++) line[k] = undefined; line.splice(this.x, n); }
    else if (end === '@') { if (this.x < line.length) line.splice(this.x, 0, ...Array(Math.min(n, this.cols)).fill(undefined)); line.length = Math.min(line.length, this.cols); }
    else if (end === 'L' || end === 'M') {
      if (this.y < this.top || this.y > this.bottom) return;
      for (let k = Math.min(n, this.rows); k > 0; k--) {
        this.lines.splice(end === 'L' ? this.bottom : this.y, 1);
        this.lines.splice(end === 'L' ? this.y : this.bottom, 0, []);
      }
    } else if (end === 'S') this.scroll(n);
    else if (end === 'T') this.scroll(-n);
    else if (end === 'r') { this.top = Math.min(p[0] || 1, this.rows) - 1; this.bottom = Math.min(p[1] || this.rows, this.rows) - 1; if (this.top >= this.bottom) { this.top = 0; this.bottom = this.rows - 1; } this.x = 0; this.y = 0; }
    else if (end === 's') this.saved = [this.x, this.y];
    else if (end === 'u') [this.x, this.y] = this.saved;
  }

  blank(line, from, to) { for (let k = from; k < Math.min(to, this.cols); k++) line[k] = this.style.bg ? { ch: ' ', s: { ...PLAIN, bg: this.style.bg } } : undefined; }

  paint(given) {
    const p = given.split(/[;:]/).map((n) => parseInt(n, 10) || 0);
    let s = { ...this.style };
    for (let i = 0; i < p.length; i++) {
      const n = p[i];
      if (n === 0) s = { ...PLAIN };
      else if (n === 1) s.bold = 1;
      else if (n === 2) s.dim = 1;
      else if (n === 22) { s.bold = 0; s.dim = 0; }
      else if (n === 7) s.inv = 1;
      else if (n === 27) s.inv = 0;
      else if (n >= 30 && n <= 37) s.fg = `c${n - 30}`;
      else if (n >= 90 && n <= 97) s.fg = `c${n - 82}`;
      else if (n === 39) s.fg = '';
      else if (n >= 40 && n <= 47) s.bg = colour(n - 40);
      else if (n >= 100 && n <= 107) s.bg = colour(n - 92);
      else if (n === 49) delete s.bg;
      else if (n === 38 || n === 48 || n === 58) {
        const took = p[i + 1] === 5 ? 2 : p[i + 1] === 2 ? 4 : 0;
        if (n === 38 && took === 2) s.fg = colour(p[i + 2]);
        if (n === 38 && took === 4) s.fg = hex(p[i + 2], p[i + 3], p[i + 4]);
        if (n === 48 && took === 2) s.bg = colour(p[i + 2]);
        if (n === 48 && took === 4) s.bg = hex(p[i + 2], p[i + 3], p[i + 4]);
        i += took;
      }
    }
    this.style = s;
  }

  /** The lines as [words, colour, marks] pieces, marks being b, d and i for bold, dim and inverse; a fourth is the colour behind them. Empty lines at the end are left out. */
  drawn(above = KEPT) {
    const all = [...(above ? this.above.slice(-above) : []), ...this.lines].map((line) => {
      const out = [];
      for (let x = 0; x < line.length; x++) {
        const { ch, s } = line[x] ?? { ch: ' ', s: PLAIN };
        const marks = `${s.bold ? 'b' : ''}${s.dim ? 'd' : ''}${s.inv ? 'i' : ''}`;
        const last = out.at(-1);
        if (last && last[1] === s.fg && last[2] === marks && last[3] === s.bg) last[0] += ch;
        else out.push(s.bg ? [ch, s.fg, marks, s.bg] : [ch, s.fg, marks]);
      }
      return out;
    });
    while (all.length && !all.at(-1).some(([t]) => t.trim())) all.pop();
    return all;
  }

  text() { return this.drawn(0).map((l) => l.map(([t]) => t).join('').trimEnd()).join('\n'); }
}

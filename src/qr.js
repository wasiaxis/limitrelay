// A QR code for a link, drawn in the terminal. Bytes only, the smallest correction level, up to 271 characters.
const EXTRA = [0, 7, 10, 15, 20, 26, 18, 20, 24, 30, 18]; // correction bytes in each block, by version
const BLOCKS = [0, 1, 1, 1, 1, 1, 2, 2, 2, 2, 4];
const TOTAL = [0, 26, 44, 70, 100, 134, 172, 196, 242, 292, 346];
const PLACES = [[], [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];

const EXP = [], LOG = [];
for (let i = 0, x = 1; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x > 255) x ^= 0x11d; }
const times = (a, b) => (a && b ? EXP[(LOG[a] + LOG[b]) % 255] : 0);

function correction(data, n) {
  let by = [1];
  for (let i = 0; i < n; i++) by = [...by, 0].map((c, k) => c ^ times(k ? by[k - 1] : 0, EXP[i]));
  const rest = [...data, ...Array(n).fill(0)];
  for (let i = 0; i < data.length; i++) { const f = rest[i]; if (f) by.forEach((c, k) => { rest[i + k] ^= times(c, f); }); }
  return rest.slice(data.length);
}

const MASKS = [(x, y) => (x + y) % 2, (x, y) => y % 2, (x) => x % 3, (x, y) => (x + y) % 3, (x, y) => (Math.floor(y / 2) + Math.floor(x / 3)) % 2,
  (x, y) => ((x * y) % 2) + ((x * y) % 3), (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2, (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2];

/** The squares of the code, dark ones true. */
export function qr(text) {
  const bytes = [...Buffer.from(text)];
  const room = (v) => TOTAL[v] - EXTRA[v] * BLOCKS[v];
  const v = TOTAL.findIndex((_, k) => k && bytes.length + (k > 9 ? 3 : 2) <= room(k));
  if (v < 1) throw new Error('too long for a QR code');
  const bits = [];
  const push = (n, len) => { for (let i = len - 1; i >= 0; i--) bits.push((n >> i) & 1); };
  push(4, 4); push(bytes.length, v > 9 ? 16 : 8); bytes.forEach((b) => push(b, 8));
  push(0, Math.min(4, room(v) * 8 - bits.length));
  while (bits.length % 8) bits.push(0);
  const data = [];
  for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(''), 2));
  for (let i = 0; data.length < room(v); i++) data.push(i % 2 ? 17 : 236);
  // split into blocks, the longer ones last, then take a byte of each in turn
  const count = BLOCKS[v], small = Math.floor(room(v) / count), long = room(v) % count;
  const parts = [];
  for (let i = 0, at = 0; i < count; i++) { const len = small + (i >= count - long ? 1 : 0); parts.push(data.slice(at, at + len)); at += len; }
  const fixes = parts.map((p) => correction(p, EXTRA[v]));
  const all = [];
  for (let i = 0; i <= small; i++) for (const p of parts) if (i < p.length) all.push(p[i]);
  for (let i = 0; i < EXTRA[v]; i++) for (const p of fixes) all.push(p[i]);

  const n = 17 + 4 * v;
  const base = Array.from({ length: n }, () => Array(n).fill(null));
  const set = (x, y, d) => { if (x >= 0 && y >= 0 && x < n && y < n) base[y][x] = d; };
  for (const [cx, cy] of [[3, 3], [n - 4, 3], [3, n - 4]]) for (let y = -4; y <= 4; y++) for (let x = -4; x <= 4; x++) { const r = Math.max(Math.abs(x), Math.abs(y)); set(cx + x, cy + y, r !== 2 && r !== 4); }
  const at = PLACES[v];
  for (const cy of at) for (const cx of at) if (!((cx === 6 && cy === 6) || (cx === 6 && cy === at.at(-1)) || (cy === 6 && cx === at.at(-1)))) for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) set(cx + x, cy + y, Math.max(Math.abs(x), Math.abs(y)) !== 1);
  for (let i = 8; i < n - 8; i++) { if (base[6][i] === null) base[6][i] = i % 2 === 0; if (base[i][6] === null) base[i][6] = i % 2 === 0; }
  const format = (grid, mask) => {
    let rest = (1 << 3) | mask; const word = rest; // 01: the smallest correction level
    for (let i = 0; i < 10; i++) rest = (rest << 1) ^ ((rest >> 9) * 0x537);
    const f = ((word << 10) | rest) ^ 0x5412;
    const b = (i) => ((f >> i) & 1) === 1;
    for (let i = 0; i <= 5; i++) grid[i][8] = b(i);
    grid[7][8] = b(6); grid[8][8] = b(7); grid[8][7] = b(8);
    for (let i = 9; i < 15; i++) grid[8][14 - i] = b(i);
    for (let i = 0; i < 8; i++) grid[8][n - 1 - i] = b(i);
    for (let i = 8; i < 15; i++) grid[n - 15 + i][8] = b(i);
    grid[n - 8][8] = true;
  };
  format(base, 0); // keeps its places
  if (v > 6) {
    let rest = v;
    for (let i = 0; i < 12; i++) rest = (rest << 1) ^ ((rest >> 11) * 0x1f25);
    const w = (v << 12) | rest;
    for (let i = 0; i < 18; i++) { const d = ((w >> i) & 1) === 1; const a = n - 11 + (i % 3), b = Math.floor(i / 3); base[b][a] = d; base[a][b] = d; }
  }
  const stream = all.flatMap((b) => [7, 6, 5, 4, 3, 2, 1, 0].map((i) => (b >> i) & 1));
  const order = [];
  for (let right = n - 1, up = true; right > 0; right -= 2, up = !up) {
    if (right === 6) right--;
    for (let k = 0; k < n; k++) for (const x of [right, right - 1]) { const y = up ? n - 1 - k : k; if (base[y][x] === null) order.push([x, y]); }
  }
  const made = MASKS.map((mask, m) => {
    const grid = base.map((r) => [...r]);
    order.forEach(([x, y], i) => { grid[y][x] = Boolean(stream[i]) !== (mask(x, y) === 0); });
    format(grid, m);
    return grid;
  });
  return made.sort((a, b) => penalty(a) - penalty(b))[0];
}

function penalty(g) {
  const n = g.length;
  let bad = 0;
  for (const get of [(a, b) => g[a][b], (a, b) => g[b][a]]) for (let a = 0; a < n; a++) {
    let run = 1, line = get(a, 0) ? '1' : '0';
    for (let b = 1; b < n; b++) {
      line += get(a, b) ? '1' : '0';
      if (get(a, b) === get(a, b - 1)) { run++; if (run === 5) bad += 3; else if (run > 5) bad++; } else run = 1;
    }
    for (let at = 0; at < n - 10; at++) if (['10111010000', '00001011101'].includes(line.slice(at, at + 11))) bad += 40;
  }
  for (let y = 1; y < n; y++) for (let x = 1; x < n; x++) if (g[y][x] === g[y - 1][x] && g[y][x] === g[y][x - 1] && g[y][x] === g[y - 1][x - 1]) bad += 3;
  const dark = g.flat().filter(Boolean).length / (n * n);
  return bad + Math.floor(Math.abs(dark - 0.5) * 20) * 10;
}

/** Two squares to a character, black on white whatever the terminal's colours are. */
export function draw(text) {
  const g = qr(text);
  const on = (x, y) => g[y]?.[x] ?? false;
  const lines = [];
  // exact black on white with a wide edge: some themes tint their black and white, and an iPhone then cannot read it
  for (let y = -4; y < g.length + 4; y += 2) {
    let line = '';
    for (let x = -4; x < g.length + 4; x++) line += on(x, y) ? (on(x, y + 1) ? '█' : '▀') : on(x, y + 1) ? '▄' : ' ';
    lines.push(`\x1b[38;5;16;48;5;231m${line}\x1b[0m`);
  }
  return lines.join('\n');
}

/** The same as a picture. */
export function picture(text) {
  const g = qr(text);
  const size = g.length + 8;
  const dots = g.flatMap((row, y) => row.map((on, x) => (on ? `M${x + 4} ${y + 4}h1v1h-1z` : ''))).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges"><path fill="#fff" d="M0 0h${size}v${size}H0z"/><path d="${dots}"/></svg>`;
}

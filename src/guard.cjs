// Tells people from noise, and one person from another, while somebody talks. Everything stays on this computer.
// A line of JSON in: { u, pcm } the next piece of what is said (16-bit, 16 kHz, base64), { u, end } it is over, { id, pcm, mine } a whole one.
// Out: { u, speech, quiet, all } in seconds; { id, spans: [{ from, to, loud, like }], print } where somebody spoke, and how much like `mine`.
// { id, pcm, write } writes clear English down in a few hundredths of a second: { id, text, clear }.
// node guard.cjs <program> <folder of the models> <folder of the English one, if it is here>
const path = require('node:path');
const { OfflineRecognizer, SpeakerEmbeddingExtractor, Vad } = require(path.join(path.resolve(process.argv[2]), 'node_modules', 'sherpa-onnx-node'));
const at = (f) => path.join(process.argv[3], f), RATE = 16000, STEP = 512;
const vad = () => new Vad({ sileroVad: { model: at('silero_vad.onnx'), threshold: 0.5, minSpeechDuration: 0.1, minSilenceDuration: 0.25, windowSize: STEP, maxSpeechDuration: 30 }, sampleRate: RATE, numThreads: 1, debug: false }, 60);
const who = new SpeakerEmbeddingExtractor({ model: at('speaker.onnx'), numThreads: 2, debug: false });
let pen = null; try { if (process.argv[4]) pen = new OfflineRecognizer({ featConfig: { sampleRate: RATE, featureDim: 80 }, modelConfig: { nemoCtc: { model: path.join(process.argv[4], 'model.int8.onnx') }, tokens: path.join(process.argv[4], 'tokens.txt'), numThreads: 4, provider: 'cpu', debug: 0 } }); } catch { /* the slower one writes everything */ }
const floats = (b64) => { const b = Buffer.from(b64, 'base64'), x = new Float32Array(b.length >> 1); for (let i = 0; i < x.length; i++) x[i] = b.readInt16LE(2 * i) / 32768; return x; };
const print = (x) => { const s = who.createStream(); s.acceptWaveform({ sampleRate: RATE, samples: x }); s.inputFinished(); if (!who.isReady(s)) return null; const v = who.compute(s, false), n = Math.hypot(...v) || 1; return Array.from(v, (q) => q / n); };
const same = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0), loud = (x) => { let s = 0; for (const v of x) s += v * v; return Math.sqrt(s / (x.length || 1)); };
const write = (o) => process.stdout.write(`${JSON.stringify(o)}\n`), open = new Map();
function piece({ u, pcm, end }) {
  if (end) return open.delete(u);
  let o = open.get(u); if (!o) { open.set(u, o = { v: vad(), rest: new Float32Array(0), all: 0, speech: 0, quiet: 0 }); if (open.size > 8) open.delete(open.keys().next().value); }
  const now = floats(pcm), x = new Float32Array(o.rest.length + now.length); x.set(o.rest); x.set(now, o.rest.length); let i = 0;
  for (; i + STEP <= x.length; i += STEP) { o.v.acceptWaveform(x.slice(i, i + STEP)); o.all += STEP / RATE; if (o.v.isDetected()) { o.speech += STEP / RATE; o.quiet = 0; } else o.quiet += STEP / RATE; while (!o.v.isEmpty()) o.v.pop(); }
  o.rest = x.slice(i); write({ u, speech: o.speech, quiet: o.quiet, all: o.all });
}
/** `clear`: the voice stands well above everything else in the sound. In noise the larger model hears better. */
function written({ id, pcm }) {
  if (!pen) return write({ id, text: '', clear: false }); const x = floats(pcm), v = vad(), in_ = new Uint8Array(x.length); const got = () => { while (!v.isEmpty()) { const s = v.front(false); in_.fill(1, Math.max(0, s.start - 1600), s.start + s.samples.length + 1600); v.pop(); } };
  for (let i = 0; i + STEP <= x.length; i += STEP) { v.acceptWaveform(x.slice(i, i + STEP)); got(); } v.flush(); got();
  let a = 0, n = 0, b = 0, m = 0; for (let i = 0; i < x.length; i++) if (in_[i]) { a += x[i] * x[i]; n++; } else { b += x[i] * x[i]; m++; }
  const voice = Math.sqrt(a / (n || 1)), rest = Math.sqrt(b / (m || 1)), clear = n > 0 && (m < 1600 || rest < voice * 0.12); if (!clear) return write({ id, text: '', clear });
  const s = pen.createStream(); s.acceptWaveform({ sampleRate: RATE, samples: x }); pen.decode(s); write({ id, text: String(pen.getResult(s).text ?? '').trim(), clear });
}
function whole({ id, pcm, mine, learn }) {
  const x = floats(pcm), v = vad(), spans = [], got = () => { while (!v.isEmpty()) { const s = v.front(false); spans.push({ from: s.start, to: s.start + s.samples.length }); v.pop(); } };
  for (let i = 0; i + STEP <= x.length; i += STEP) { v.acceptWaveform(x.slice(i, i + STEP)); got(); } v.flush(); got();
  const all = spans;
  for (const s of all) { const y = x.slice(s.from, s.to); s.loud = loud(y); if (mine && y.length > RATE * 0.35) { const p = print(y); if (p) s.like = Math.max(...(Array.isArray(mine[0]) ? mine : [mine]).map((m) => same(p, m))); } }
  let mark = null; if (learn && all.length) { const y = new Float32Array(all.reduce((a, s) => a + s.to - s.from, 0)); let p = 0; for (const s of all) { y.set(x.slice(s.from, s.to), p); p += s.to - s.from; } mark = print(y); }
  write({ id, spans: all.map((s) => ({ from: s.from / RATE, to: s.to / RATE, loud: s.loud, like: s.like })), print: mark });
}
write({ ready: true });
require('node:readline').createInterface({ input: process.stdin }).on('line', (l) => { let m; try { m = JSON.parse(l); } catch { return; } try { if (m.u) piece(m); else if (m.write) written(m); else whole(m); } catch (e) { write({ id: m.id, u: m.u, failed: String(e.message).slice(0, 200) }); } }).on('close', () => process.exit(0));

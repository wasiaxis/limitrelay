// The voices of a conversation, kept in memory so that a sentence is heard at once. A line of JSON in, for each sentence; lines with its
// sound out, piece by piece: { id, rate, pcm (16-bit, base64), last }. { drop: true } forgets what is not said yet.
// node speak.cjs <program>
const { existsSync, readdirSync } = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { OfflineTts, readWave } = require(path.join(path.resolve(process.argv[2]), 'node_modules', 'sherpa-onnx-node'));

const loaded = new Map(), people = new Map();
function engine(kind, at, lang) {
  const key = `${at} ${kind === 'kokoro' ? lang : ''}`; if (loaded.has(key)) return loaded.get(key);
  const f = (n) => path.join(at, n), all = (...names) => names.map(f).filter((x) => existsSync(x)).join(','), one = (re) => f(readdirSync(at).find((n) => re.test(n)) ?? '');
  const model = {
    supertonic: () => ({ supertonic: { durationPredictor: one(/^duration_predictor/), textEncoder: one(/^text_encoder/), vectorEstimator: one(/^vector_estimator/), vocoder: one(/^vocoder/), ttsJson: f('tts.json'), unicodeIndexer: f('unicode_indexer.bin'), voiceStyle: f('voice.bin') } }),
    pocket: () => ({ pocket: { lmFlow: one(/^lm_flow/), lmMain: one(/^lm_main/), encoder: one(/^encoder/), decoder: one(/^decoder/), textConditioner: one(/^text_cond/), vocabJson: f('vocab.json'), tokenScoresJson: f('token_scores.json'), voiceEmbeddingCacheCapacity: 8 } }),
    kokoro: () => ({ kokoro: { model: one(/^model.*onnx$/), voices: f('voices.bin'), tokens: f('tokens.txt'), dataDir: f('espeak-ng-data'), lexicon: all('lexicon-us-en.txt', 'lexicon-zh.txt'), lang, lengthScale: 1 } }),
    piper: () => ({ vits: { model: one(/\.onnx$/), tokens: f('tokens.txt'), dataDir: all('espeak-ng-data'), lexicon: all('lexicon.txt'), noiseScale: 0.667, noiseScaleW: 0.8, lengthScale: 1 } }),
  }[kind]();
  const tts = new OfflineTts({ model: { ...model, numThreads: Math.max(1, Math.min(4, Math.floor(os.cpus().length / 2))), debug: 0, provider: 'cpu' }, maxNumSentences: 1 });
  loaded.set(key, tts); return tts;
}
const write = (o) => process.stdout.write(`${JSON.stringify(o)}\n`);
let queue = [], busy = false, round = 0, ahead = 0; // until when there is sound enough
/** A long sentence in its clauses: the first is heard while the next is made. */
const clauses = (t) => (t.length < 45 ? [t] : (t.match(/.{16,}?[,;:،؛।、，–—]+\s*(?=.{12,})|.+$/gsu) ?? [t]));
/** Half as many samples. Everything above the new limit is taken out first: what stays there folds back as a rough, dull sound. */
const HALF = Array.from({ length: 63 }, (_, i) => { const k = i - 31, w = 0.42 + 0.5 * Math.cos((Math.PI * k) / 32) + 0.08 * Math.cos((2 * Math.PI * k) / 32); return w * (k ? Math.sin(Math.PI * 0.46 * k) / (Math.PI * k) : 0.46); });
const halved = (x) => { const y = new Float32Array(x.length >> 1), n = x.length - 1; for (let i = 0; i < y.length; i++) { let s = 0; for (let k = 0; k < 63; k++) s += HALF[k] * x[Math.max(0, Math.min(n, 2 * i + k - 31))]; y[i] = s; } return y; };
let slow = 0; // how much of the time a sound lasts goes into making it: on a busy computer it is kept simple, so that nothing breaks off
async function say(m) {
  // cut into clauses only while somebody waits for the first sound: a whole sentence has the melody of speech
  const all = m.engine === 'pocket' || ahead - Date.now() > 1600 ? [m.text] : clauses(m.text), mine = round;
  for (const [i, text] of all.entries()) if (mine === round) await part({ ...m, text }, i === all.length - 1);
}
/** One sentence or clause. The silence around it is cut, so that sentences follow each other as in speech. */
async function part(m, ends) {
  const mine = round, tts = engine(m.engine, m.at, m.lang), rate = tts.sampleRate, half = rate > 32000, out = half ? rate / 2 : rate;
  let begun = false, held = null, first = 0;
  const send = (x, closes) => { const last = closes && ends;
    if (half) x = halved(x);
    if (closes) { let end = x.length; while (end > 0 && Math.abs(x[end - 1]) < 0.012) end--; end = Math.min(x.length, end + Math.round(out * 0.09)); x = x.subarray(0, end); const fade = Math.min(x.length, Math.round(out * 0.02)); for (let i = 0; i < fade; i++) x[x.length - 1 - i] *= i / fade; }
    const b = Buffer.alloc(x.length * 2); for (let i = 0; i < x.length; i++) b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, x[i])) * 32767), i * 2);
    ahead = Math.max(Date.now(), ahead) + (x.length / out) * 1000; write({ id: m.id, rate: out, pcm: b.toString('base64'), last });
  };
  const piece = (x) => { // one is held back: only the last one is cut at its end
    if (!begun) { let at = 0; while (at < x.length && Math.abs(x[at]) < 0.012) at++; if (at === x.length) return; begun = true; x = x.slice(Math.max(0, at - Math.round(rate * 0.03))); }
    if (held) send(held, false); held = x;
  };
  const speed = m.speed || 1, calm = ahead - Date.now() > 1600 && slow < 0.33, started = Date.now(), config = m.engine === 'supertonic' ? { sid: m.sid, speed, numSteps: m.steps || (calm ? 9 : 5), /* more care while there is sound in hand */ extra: { lang: m.lang } } : null;
  if (m.engine === 'pocket') { if (!people.has(m.ref)) people.set(m.ref, readWave(m.ref, false)); const w = people.get(m.ref); first = 1; Object.assign(m, { config: { referenceAudio: w.samples, referenceSampleRate: w.sampleRate, speed, numSteps: calm ? 4 : 2 } }); }
  const given = config ?? m.config;
  let whole = null, parts = 0, long = 0; const most = rate * (3 + m.text.split(/\s+/).length * 0.8); // it can go on after a short sentence
  try {
    whole = await tts.generateAsync({ text: m.text, sid: m.sid || 0, speed, enableExternalBuffer: false, ...(given ? { generationConfig: given } : {}), onProgress: ({ samples }) => {
      if (mine !== round) return 0;
      if (first) { long += samples.length; if (long > most) return 0; parts++; const x = Float32Array.from(samples); if (parts === 1 && begunOnce(m, x)) return 1; piece(x); } return 1;
    } });
  } catch { /* a piece without a word in it */ }
  if (whole?.samples.length > rate / 2) slow = (Date.now() - started) / (whole.samples.length / rate * 1000) / (calm ? 1.8 : 1);
  if (mine !== round) return;
  if (!parts && whole) piece(Float32Array.from(whole.samples));
  if (held) send(held, true); else if (ends) write({ id: m.id, rate: out, pcm: '', last: true });
  // the first piece of a sentence goes out at once, whatever follows
  function begunOnce(_, x) { let at = 0; while (at < x.length && Math.abs(x[at]) < 0.012) at++; if (at === x.length) return true; begun = true; const cut = Math.max(0, at - Math.round(rate * 0.03)), keep = Math.max(cut, x.length - Math.round(rate * 0.12)); if (keep > cut) send(x.slice(cut, keep), false); held = x.slice(keep); return true; }
}
async function next() { if (busy) return; busy = true; while (queue.length) { const m = queue.shift(); try { if (m.warm) engine(m.engine, m.at, m.lang); else await say(m); } catch (e) { write({ id: m.id, failed: String(e.message).slice(0, 200), pcm: '', last: true }); } } busy = false; }
require('node:readline').createInterface({ input: process.stdin }).on('line', (l) => { const m = JSON.parse(l); if (m.drop) { ahead = 0, round++; queue = []; return; } queue.push(m); next(); }).on('close', () => process.exit(0));

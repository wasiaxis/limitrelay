// Says pieces of text with a voice that src/listen.js fetched, one sound file for each. Runs by itself, so that nothing else waits.
// node aloud.cjs <program> <voice> <folder for the sound>   with { texts, lang, speaker, speed } as JSON on stdin; a line per piece that is ready.
const { existsSync, readFileSync, readdirSync, renameSync, writeFileSync } = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const [program, voice, to] = process.argv.slice(2).map((p) => path.resolve(p));
const { texts, lang, speaker = 0, speed = 1 } = JSON.parse(readFileSync(0, 'utf8'));
const { OfflineTts } = require(path.join(program, 'node_modules', 'sherpa-onnx-node'));
process.chdir(voice); // names without a drive or a space in them
const files = readdirSync('.'), all = (...names) => names.filter((f) => existsSync(f)).join(',');
const model = files.includes('voices.bin')
  ? { kokoro: { model: 'model.int8.onnx', voices: 'voices.bin', tokens: 'tokens.txt', dataDir: 'espeak-ng-data', lexicon: all('lexicon-us-en.txt', 'lexicon-zh.txt'), lang, lengthScale: 1 } }
  : { vits: { model: files.find((f) => f.endsWith('.onnx')), tokens: 'tokens.txt', dataDir: all('espeak-ng-data'), lexicon: all('lexicon.txt'), noiseScale: 0.667, noiseScaleW: 0.8, lengthScale: 1 } };
const tts = new OfflineTts({ model: { ...model, numThreads: Math.max(1, Math.min(4, Math.floor(os.cpus().length / 2))), debug: 0, provider: 'cpu' }, maxNumSentences: 1 });
function make(text, i, speaker, speed) {
  let samples = new Float32Array(2000), rate = tts.sampleRate;
  try { ({ samples, sampleRate: rate } = tts.generate({ text, sid: speaker, speed, enableExternalBuffer: false })); } catch { /* a piece without a word in it is a short silence */ }
  const b = Buffer.alloc(44 + samples.length * 2);
  b.write('RIFF', 0); b.writeUInt32LE(b.length - 8, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(samples.length * 2, 40);
  for (let n = 0; n < samples.length; n++) b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, samples[n])) * 32767), 44 + n * 2);
  writeFileSync(path.join(to, `${i}.new`), b, { mode: 0o600 });
  renameSync(path.join(to, `${i}.new`), path.join(to, `${i}.wav`));
  process.stdout.write(`${i}\n`);
}
texts.forEach((text, i) => make(text, i, speaker, speed));
process.exit(0);

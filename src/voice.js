// Speech to text on this computer: Whisper writes down what was recorded. The sound goes nowhere else and is not kept.
import { spawn, spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { createReadStream, createWriteStream, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { once } from 'node:events';
import { config, stateDir, which } from './core.js';

const dir = () => path.join(stateDir(), 'voice');
const HF = 'https://huggingface.co/ggerganov/whisper.cpp/resolve/main/';
const BUILD = 'https://github.com/ggml-org/whisper.cpp/releases/download/b5907/';
// each file is checked against its fingerprint before it is used
const MODELS = {
  large: { file: 'ggml-large-v3-turbo-q5_0.bin', url: `${HF}ggml-large-v3-turbo-q5_0.bin`, size: 574041195, sum: '394221709cd5ad1f40c46e6031ca61bce88931e6e088c188294c6d5a55ffa7e2' },
  small: { file: 'ggml-small-q5_1.bin', url: `${HF}ggml-small-q5_1.bin`, size: 190085487, sum: 'ae85e4a935d7a567bd102fe55afc16bb595bdb618e11b2fc7591bc08120411bb' },
};
const SILENCE = { file: 'ggml-silero-v5.1.2.bin', url: 'https://huggingface.co/ggml-org/whisper-vad/resolve/main/ggml-silero-v5.1.2.bin', size: 885098, sum: '29940d98d42b91fbd05ce489f3ecf7c72f0a42f027e4875919a28fb4c04ea2cf' };
const PROGRAMS = {
  'win32-x64': { file: 'whisper-bin-x64.zip', sum: 'ecca07b277d943e9b9f4712856a144b857271a6b333104e511e1988e80db582b', size: 9168428 },
  'win32-arm64': { file: 'whisper-bin-win-cpu-arm64.zip', sum: '4e522946827dcbc517d3cd7ee8d6cfe760e8143076924ac8513622694aa3ccfd', size: 4379517 },
  'linux-x64': { file: 'whisper-bin-ubuntu-x64.tar.gz', sum: 'a6199027fe5b4239c84171d2bca4c0ff44ec86a515494d5a39b237b212d429bd', size: 10413708 },
  'linux-arm64': { file: 'whisper-bin-ubuntu-arm64.tar.gz', sum: 'da2e86ac058e1db0281167355428665b82c0d92e4506d186a3894bec55ceefef', size: 4623550 },
};
const PROGRAM = () => PROGRAMS[`${process.platform}-${process.arch}`];
/** The large model needs a fast computer; the small one runs well on any. */
const model = () => (process.platform === 'darwin' && process.arch === 'arm64' && os.totalmem() > 12e9 ? MODELS.large : MODELS.small);
const have = (f) => { try { return statSync(path.join(dir(), f.file)).size === f.size; } catch { return false; } };
/** The model that is here, the better one first. */
const chosen = () => Object.values(MODELS).find(have);

function program() {
  const name = process.platform === 'win32' ? 'whisper-cli.exe' : 'whisper-cli';
  const own = path.join(dir(), 'bin');
  try {
    for (const at of [own, ...readdirSync(own, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => path.join(own, d.name))]) if (existsSync(path.join(at, name))) return path.join(at, name);
  } catch { /* not ours */ }
  return which('whisper-cli');
}
export const ready = () => Boolean(chosen() && have(SILENCE) && program());
const brew = () => which('brew') ?? ['/opt/homebrew/bin/brew', '/usr/local/bin/brew'].find(existsSync);

/** The language spoken at this computer: a code, or auto. */
export const language = () => (/^[a-z]{2}$/.test(config().speech) ? config().speech : 'auto');

let work = null; // the setup that runs, or how the last one ended
const megabytes = () => Math.round(((chosen() ?? model()).size + SILENCE.size) / 1e6);
export const status = () => ({ ready: ready(), size: megabytes(), can: process.platform === 'darwin' ? Boolean(program() || brew()) : Boolean(program() || PROGRAM()), busy: Boolean(work && !work.done), said: work?.said ?? '' });

async function fetched({ url, file, size, sum }, tell) {
  const to = path.join(dir(), file), part = `${to}.part`;
  let had = existsSync(part) ? statSync(part).size : 0;
  if (had >= size) { rmSync(part); had = 0; }
  const res = await fetch(url, had ? { headers: { Range: `bytes=${had}-` } } : {});
  if (!res.ok) throw new Error(`The download answered ${res.status}.`);
  if (res.status !== 206) had = 0;
  const out = createWriteStream(part, { flags: had ? 'a' : 'w' });
  for await (const bytes of res.body) { had += bytes.length; if (!out.write(bytes)) await once(out, 'drain'); tell(Math.min(99, Math.floor((had / size) * 100))); }
  out.end();
  await once(out, 'close');
  const check = createHash('sha256');
  for await (const bytes of createReadStream(part)) check.update(bytes);
  if (check.digest('hex') !== sum) { rmSync(part, { force: true }); throw new Error('The download was not complete. Try again.'); }
  renameSync(part, to);
  return to;
}
const run = (exe, args, options = {}) => new Promise((resolve, reject) => {
  const child = spawn(exe, args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true, ...options });
  let text = '';
  for (const s of [child.stdout, child.stderr]) s.on('data', (d) => { text = (text + d).slice(-4000); });
  child.on('error', reject);
  child.on('close', (code) => (code === 0 ? resolve(text) : reject(Object.assign(new Error(text.trim().split('\n').at(-1) || 'It stopped.'), { code }))));
});

const around = (exe) => ({ ...process.env, ...(process.platform === 'linux' ? { LD_LIBRARY_PATH: path.dirname(exe) } : {}) });

/** Gets the program and the model. `tell` hears how far it is. */
export function setup(tell = () => {}) {
  if (work && !work.done) return work.job;
  const mine = work = { done: false, said: 'Starting…' };
  const say = (t) => { if (mine.said !== t) { mine.said = t; tell(t); } };
  mine.job = (async () => {
    try {
      mkdirSync(dir(), { recursive: true, mode: 0o700 });
      if (!program()) {
        say('Getting the speech program…');
        if (process.platform === 'darwin') {
          if (!brew()) throw new Error('On a Mac this needs Homebrew: https://brew.sh');
          await run(brew(), ['install', 'whisper.cpp'], { env: { ...process.env, HOMEBREW_NO_AUTO_UPDATE: '1', NONINTERACTIVE: '1' } });
        } else {
          const p = PROGRAM();
          if (!p) throw new Error('There is no speech program for this computer.');
          const file = await fetched({ ...p, url: BUILD + p.file }, () => {});
          mkdirSync(path.join(dir(), 'bin'), { recursive: true });
          await run(process.platform === 'win32' ? path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe') : 'tar', ['-xf', file, '-C', path.join(dir(), 'bin')]);
          rmSync(file, { force: true });
        }
        if (!program()) throw new Error('The speech program did not install.');
      }
      const exe = program();
      await run(exe, ['--help'], { timeout: 30000, cwd: path.dirname(exe), env: around(exe) }).catch((e) => {
        throw new Error(/libgomp/.test(e.message) ? 'The speech program needs one more package: sudo apt install libgomp1 (on Fedora: sudo dnf install libgomp). Then try again.' : `The speech program does not start here: ${e.message}`);
      });
      if (!have(SILENCE)) await fetched(SILENCE, () => {});
      if (!chosen()) await fetched(model(), (n) => say(`Downloading… ${n}%`));
      mine.said = '';
    } catch (e) { mine.said = e.message; throw e; } finally { mine.done = true; }
  })();
  mine.job.catch(() => {});
  return mine.job;
}
export function remove() { rmSync(dir(), { recursive: true, force: true }); work = null; }

// ---- from sound to words ----

const RATE = 16000;
function wav(pcm) {
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
  h.writeUInt32LE(RATE, 24); h.writeUInt32LE(RATE * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
}

let line = Promise.resolve(); // one at a time, in order
/** Writes down 16-bit mono sound at 16 kHz. `language` is a code or auto; `last` the one heard before, for a clip too short to tell. */
export function write(pcm, language = 'auto', last = '') {
  const job = line.then(async () => {
    if (!ready()) throw new Error('Speech to text is not set up on this computer.');
    if (pcm.length < RATE / 5) return { text: '', language: last };
    const code = (t) => (/^[a-z]{2,3}$/.test(t) ? t : '');
    const speak = code(language) && language !== 'auto' ? language : pcm.length < RATE * 2 * 2.5 && code(last) ? last : 'auto';
    const base = path.join(dir(), `said-${randomBytes(8).toString('hex')}`), exe = program();
    try {
      writeFileSync(`${base}.wav`, wav(pcm.length % 2 ? pcm.subarray(0, -1) : pcm), { mode: 0o600 });
      const args = ['-m', path.join(dir(), chosen().file), '--vad', '-vm', path.join(dir(), SILENCE.file), '-vp', '200', '-vt', '0.35', '-sns', '-np', '-mc', '0', '-t', String(Math.max(2, Math.min(8, Math.floor(os.cpus().length / 2)))), '-l', speak, '-oj', '-of', base, '-f', `${base}.wav`];
      await run(exe, args, { timeout: Math.max(90000, pcm.length / 8), cwd: path.dirname(exe), env: around(exe) });
      const said = JSON.parse(readFileSync(`${base}.json`, 'utf8'));
      const heard = said.result?.language ?? speak;
      const text = clean((said.transcription ?? []).map((t) => t.text).join(''), heard);
      return { text, language: text ? heard : last };
    } finally { for (const end of ['.wav', '.json']) rmSync(base + end, { force: true }); }
  });
  line = job.catch(() => {});
  return job;
}

// sounds of thinking, by language: "um" is a word in Portuguese
const FILLERS = {
  '': ['uhm', 'umm', 'uhh', 'hmm', 'hmmm', 'mmm', 'mhm'], en: ['um', 'uh', 'erm', 'er', 'ehm', 'mm'], de: ['äh', 'ähm', 'öhm', 'hm'], fr: ['euh', 'heu'], es: ['eh', 'em'], it: ['ehm', 'eh'], tr: ['ıı', 'ee'],
  hi: ['उम', 'उम्म', 'हम्म', 'अम', 'अम्म'], ur: ['ہمم', 'امم', 'اممم', 'ام'], ar: ['امم', 'اممم'], ru: ['эм', 'э', 'ээ', 'эээ'],
};
// small words nobody says twice on purpose. Others may be meant: very very, no no, کبھی کبھی, धीरे धीरे
const ONCE = {
  en: 'the a an to i and we it in of you he she they but for with my your our if this was are is will can on at'.split(' '),
  ur: 'میں کو کا کی کے سے اور یہ وہ ہے تو نے پر کہ مجھے'.split(' '), hi: 'में को का की के से और यह ये वो वह है तो ने पर कि मुझे'.split(' '),
};
const bare = (w) => w.toLowerCase().replace(/^[^\p{L}\p{M}\p{N}]+|[^\p{L}\p{M}\p{N}]+$/gu, '');

/** What was meant to be said: without sounds of thinking, and without words or phrases that came twice in a row. */
export function clean(text, language = '') {
  const fillers = new Set([...FILLERS[''], ...(FILLERS[language] ?? [])]), once_ = new Set(ONCE[language] ?? []);
  let words = String(text).replace(/\[[^\]]*\]|♪+|\*[^*]*\*/g, ' ').split(/\s+/).filter(Boolean), start = false;
  words = words.flatMap((w) => {
    if (fillers.has(bare(w))) { start ||= /^\p{Lu}/u.test(w); const end = /[.!?۔।]$/.exec(w); return end ? [end[0]] : []; }
    if (!start) return [w];
    start = false;
    return [w.replace(/\p{Ll}/u, (c) => c.toUpperCase())];
  });
  // a full stop left behind by a filler belongs to the word before it
  words = words.reduce((all, w) => { if (/^[.!?۔।]$/.test(w)) { if (all.length && !/[.!?۔।]$/.test(all.at(-1))) all[all.length - 1] = all.at(-1).replace(/[,،]$/, '') + w; } else all.push(w); return all; }, []);
  const same = (a, b, n) => { for (let i = 0; i < n; i++) if (!bare(words[a + i]) || bare(words[a + i]) !== bare(words[b + i])) return false; return true; };
  for (let i = 0; i < words.length; i++) {
    for (let n = Math.min(12, Math.floor((words.length - i) / 2)); n > 0; n--) {
      if (!same(i, i + n, n) || words.slice(i, i + n).some((w) => /\p{N}/u.test(w))) continue; // numbers may well repeat
      if (n > 1 && new Set(words.slice(i, i + n).map(bare)).size === 1) continue; // one word many times: below
      const stuck = n === 1 && same(i, i + 1, 1) && i + 3 < words.length && same(i, i + 2, 1) && same(i, i + 3, 1);
      if (n === 1 && !stuck && !once_.has(bare(words[i]))) continue;
      const big = /^\p{Lu}/u.test(words[i]);
      words.splice(i, n);
      if (big) words[i] = words[i].replace(/^\p{Ll}/u, (c) => c.toUpperCase());
      n = Math.min(12, Math.floor((words.length - i) / 2)) + 1;
    }
  }
  return words.join(' ');
}

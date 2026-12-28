// Speech and pictures at the computer itself: both end up in the chat box of the window they were asked from, to be read
// over and sent by hand. In an AI's window its panel types them there; in a Claude window that LimitRelay did not start,
// the Claude panel asks for them.
import { execFile, spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { readJson, stateDir, which, writeJson } from './core.js';
import * as dialogs from './dialogs.js';
import { attached, keep } from './places.js';
import * as voice from './voice.js';

const bin = fileURLToPath(new URL('../bin/limitrelay.js', import.meta.url));
const beside = (name) => fileURLToPath(new URL(`./${name}`, import.meta.url));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const file = () => path.join(stateDir(), 'desk.json'); // the panels redraw when this changes
const stopFile = () => path.join(stateDir(), 'desk.stop');
const saidFile = () => path.join(stateDir(), 'desk-said.json');
const LONGEST = 300; // seconds
const MOST = 20; // pictures at a time

/** What is going on now: {kind, what, at, request, for}, or null. */
export function state() {
  const s = readJson(file(), null);
  if (!s) return null;
  try { process.kill(s.pid, 0); return s; } catch { return null; }
}
/** For the panel of one window: what to show beside its keys. */
export const here = (request = process.env.LIMITRELAY_SUPERVISOR) => { const s = state(); return s && request && s.request === request ? s : null; };

/** One press: begins, or ends the speaking that is going on. Returns at once. */
export function press(kind, whose = '') {
  const s = state();
  if (s) { if (kind === 'speak' && s.kind === 'speak') writeFileSync(stopFile(), ''); return; }
  spawn(process.execPath, [bin, kind, '--work', ...(whose ? [`--for=${whose}`] : [])], { detached: true, stdio: 'ignore', windowsHide: true, env: { ...process.env, LIMITRELAY_NO_UPDATE_CHECK: '1' } }).unref();
}

/** What came of it, once, for a panel that types it itself. */
export function result(whose) {
  const s = state();
  const mine = s && s.for === whose ? { kind: s.kind, what: s.what, live: s.live, at: s.at } : null;
  const said = readJson(saidFile(), null);
  if (mine || !said || said.for !== whose) return { ...(mine ?? { what: '' }), text: '' };
  rmSync(saidFile(), { force: true });
  return { what: '', text: said.text, error: said.error };
}

/** Into the chat box. False when no panel is there to do it. */
function put(text, whose) {
  const request = process.env.LIMITRELAY_SUPERVISOR;
  if (!request) {
    if (whose) writeJson(saidFile(), { for: whose, text: text.replace(/\x1b\[20[01]~/g, '') }, 0o600);
    return Boolean(whose);
  }
  const to = `${request}.put`;
  writeFileSync(`${to}.${process.pid}`, text, { mode: 0o600 });
  renameSync(`${to}.${process.pid}`, to);
  return true;
}

// ---- speech ----

/** The 16-bit sound in a wav file, also one that was not closed properly. */
export function sound(wav) {
  for (let at = 12; at + 8 <= wav.length;) {
    const size = wav.readUInt32LE(at + 4);
    if (wav.toString('latin1', at, at + 4) === 'data') return wav.subarray(at + 8, size && at + 8 + size <= wav.length ? at + 8 + size : wav.length);
    at += 8 + size + (size % 2);
  }
  return Buffer.alloc(0);
}

const LINUX = [['parecord', ['--raw', '--format=s16le', '--rate=16000', '--channels=1']], ['arecord', ['-q', '-f', 'S16_LE', '-r', '16000', '-c', '1', '-t', 'raw']],
  ['ffmpeg', ['-loglevel', 'error', '-f', 'pulse', '-i', 'default', '-ar', '16000', '-ac', '1', '-f', 's16le', '-']]];

/** Listens until `ended` says so. `on` hears when it really began. */
async function record(on, ended) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'lr-mic-')), wav = path.join(dir, 'said.wav'), stop = path.join(dir, 'stop');
  let child, raw = [], said = '';
  try {
    if (process.platform === 'linux') {
      const [name, args] = LINUX.find(([n]) => which(n)) ?? [];
      if (!name) throw new Error('Recording needs one more package: sudo apt install pulseaudio-utils');
      child = spawn(which(name), args, { stdio: ['ignore', 'pipe', 'pipe'] });
      child.stdout.on('data', (d) => { if (!raw.length) on(); raw.push(d); });
    } else {
      child = process.platform === 'darwin' ? spawn('/usr/bin/osascript', ['-l', 'JavaScript', beside('mic.js'), wav, stop, String(LONGEST)], { stdio: ['ignore', 'pipe', 'pipe'] })
        : spawn(which('powershell') ?? 'powershell', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', beside('mic.ps1'), wav, stop, String(LONGEST)], { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
      child.stdout.on('data', () => {});
    }
    let began = false;
    child.stderr.on('data', (d) => { said = (said + d).slice(-2000); if (!began && /^listening/m.test(said)) { began = true; on(); } });
    let code = null;
    child.on('error', (e) => { said = e.message; code = 1; });
    child.on('close', (c) => { code = c ?? 0; });
    const since = Date.now();
    while (code === null && !ended() && Date.now() - since < LONGEST * 1000) await wait(100);
    const early = code !== null;
    if (process.platform === 'linux') child.kill('SIGINT'); else writeFileSync(stop, '');
    for (let i = 0; i < 80 && code === null; i++) await wait(100);
    if (code === null) child.kill('SIGKILL');
    if (/denied/.test(said)) throw new Error(process.platform === 'darwin' ? 'The microphone is not allowed: System Settings, Privacy & Security, Microphone, turn on your terminal app' : 'Windows does not allow the microphone: Settings, Privacy & security, Microphone');
    const pcm = process.platform === 'linux' ? Buffer.concat(raw) : existsSync(wav) ? sound(readFileSync(wav)) : Buffer.alloc(0);
    if (!pcm.length && early) throw new Error(`The microphone could not be opened${said.trim() ? `: ${said.trim().split('\n').at(-1).slice(0, 120)}` : ''}`);
    return pcm;
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

async function speech(tell, ended) {
  if (!voice.ready()) {
    const { can, size } = voice.status();
    if (!can) throw new Error('Speech to text needs Homebrew first: https://brew.sh');
    if (!(await dialogs.confirm(`Speak instead of typing\n\nYour computer writes down what you say, in any language. The sound stays here. This downloads about ${size} MB, once.`, 'Set it up'))) return '';
    await voice.setup((t) => tell(t));
  }
  const pcm = await record(() => tell('Listening', true), ended);
  tell('Writing it down…');
  const { text } = await voice.write(pcm, voice.language());
  if (!text) throw new Error('Nothing was heard. Speak closer to the microphone.');
  return `\x1b[200~${text} \x1b[201~`;
}

// ---- pictures ----

const got = (exe, args) => new Promise((resolve) => execFile(exe, args, { windowsHide: true, encoding: 'buffer', maxBuffer: 5e7, timeout: 600000 }, (error, out) => resolve(error ? null : out)));
const shell = (script, to) => got(which('powershell') ?? 'powershell', ['-NoProfile', '-STA', '-Command', `Add-Type -AssemblyName System.Windows.Forms, System.Drawing; $to = '${to.replace(/'/g, "''")}'; ${script}`]);
const COPIED = "$i = [Windows.Forms.Clipboard]::GetImage(); if ($i) { $i.Save($to, [Drawing.Imaging.ImageFormat]::Png) }";
const KINDS = /\.(png|jpe?g|gif|webp|heic|heif|tiff?|bmp)$/i;
const lines = (out) => String(out ?? '').split(/\r?\n/).filter(Boolean);

/** The pictures that were copied: files chosen in the file manager, or a picture itself, which is saved in `dir`. */
async function copied(dir) {
  const to = path.join(dir, 'copied.png');
  if (process.platform === 'darwin') return lines(await got('/usr/bin/osascript', ['-l', 'JavaScript', beside('copied.js'), dir, process.env.LIMITRELAY_CLIPBOARD ?? '']));
  if (process.platform === 'win32') {
    const files = lines(await shell(`[Console]::OutputEncoding = [Text.Encoding]::UTF8; $f = [Windows.Forms.Clipboard]::GetFileDropList(); if ($f.Count) { $f } else { ${COPIED} }`, to));
    if (files.length) return files.filter((f) => KINDS.test(f));
  } else {
    const ask = (type) => (which('wl-paste') ? got(which('wl-paste'), ['-t', type]) : which('xclip') ? got(which('xclip'), ['-selection', 'clipboard', '-t', type, '-o']) : null);
    const files = lines(await ask('text/uri-list')).filter((l) => l.startsWith('file://')).map((l) => fileURLToPath(l));
    if (files.length) return files.filter((f) => KINDS.test(f));
    const out = await ask('image/png');
    if (out?.length) writeFileSync(to, out);
  }
  return existsSync(to) && statSync(to).size > 0 ? [to] : [];
}

/** Part of the screen, chosen with the mouse. */
async function shot(to) {
  if (process.platform === 'darwin') await got('/usr/sbin/screencapture', ['-i', '-x', to]);
  else if (process.platform === 'win32') await shell(`[Windows.Forms.Clipboard]::Clear(); Start-Process 'ms-screenclip:'; for ($n = 0; $n -lt 240 -and -not [Windows.Forms.Clipboard]::ContainsImage(); $n++) { Start-Sleep -Milliseconds 250 }; ${COPIED}`, to);
  else {
    const [name, args] = [['gnome-screenshot', ['-a', '-f', to]], ['spectacle', ['-r', '-b', '-n', '-o', to]], ['scrot', ['-s', to]]].find(([n]) => which(n)) ?? [];
    if (!name) throw new Error('No screenshot program was found. Copy a picture, or choose a file.');
    await got(which(name), args);
  }
  return existsSync(to) && statSync(to).size > 0;
}

async function chosen() {
  if (process.platform === 'darwin') {
    const out = await got('/usr/bin/osascript', ['-e', 'activate', '-e', 'set all to choose file of type {"public.image"} with prompt "Pictures for your AI" with multiple selections allowed', '-e', 'set r to ""', '-e', 'repeat with f in all', '-e', 'set r to r & POSIX path of f & linefeed', '-e', 'end repeat', '-e', 'return r']);
    return String(out ?? '').split('\n').filter(Boolean);
  }
  if (process.platform === 'win32') {
    const out = await shell("[Console]::OutputEncoding = [Text.Encoding]::UTF8; $d = New-Object Windows.Forms.OpenFileDialog; $d.Multiselect = $true; $d.Filter = 'Pictures|*.png;*.jpg;*.jpeg;*.gif;*.webp'; $f = New-Object Windows.Forms.Form -Property @{ TopMost = $true }; if ($d.ShowDialog($f) -eq 'OK') { $d.FileNames }", '');
    return String(out ?? '').split(/\r?\n/).filter(Boolean);
  }
  if (!which('zenity')) throw new Error('Choosing a file needs zenity, or give its name: limitrelay picture photo.png');
  return String((await got(which('zenity'), ['--file-selection', '--multiple', '--separator=\n', '--title=Pictures for your AI'])) ?? '').split('\n').filter(Boolean);
}

/** The files as pictures of ours; what the AIs cannot read (HEIC, TIFF) is turned into PNG on a Mac. */
function taken(files, dir) {
  if (files.length > MOST) throw new Error(`${files.length} pictures: ${MOST} at a time, at most.`);
  return files.map((f, i) => {
    if (!existsSync(f)) throw new Error(`There is no file ${f}`);
    if (statSync(f).size > 15e6) throw new Error('This picture is too large (15 MB at most).');
    try { return keep(readFileSync(f)); } catch (e) {
      if (process.platform !== 'darwin') throw e;
      const png = path.join(dir, `${i}.png`);
      if (spawnSync('/usr/bin/sips', ['-s', 'format', 'png', f, '--out', png], { stdio: 'ignore' }).status !== 0 || !existsSync(png)) throw e;
      return keep(readFileSync(png));
    }
  });
}

async function picture(files) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'lr-pic-'));
  try {
    if (!files.length) {
      const clip = await copied(dir), snap = path.join(dir, 'shot.png');
      const ways = [...(clip.length ? [[clip.length > 1 ? `Use the ${clip.length} pictures you copied` : 'Use the picture you copied', () => clip]] : []), ['Take a screenshot', async () => ((await shot(snap)) ? [snap] : [])], ['Choose pictures', chosen]];
      const n = await dialogs.pick('Add a picture to this chat', ways.map(([t]) => t));
      if (n === null) return '';
      files = await ways[n][1]();
    }
    return files.length ? attached(taken(files, dir)) : '';
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

/** Paste was pressed in a chat: the copied pictures go in, and when none were copied the AI gets the key itself. */
async function paste(key) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'lr-pic-'));
  let text = Buffer.from(key, 'hex').toString('utf8'), wrong = '';
  try {
    const files = await copied(dir);
    if (files.length) text = attached(taken(files, dir));
  } catch (e) { text = ''; wrong = e.message; } finally { rmSync(dir, { recursive: true, force: true }); }
  if (text) {
    // the one before may not be in the box yet
    for (let i = 0; i < 40 && existsSync(`${process.env.LIMITRELAY_SUPERVISOR}.put`); i++) await wait(50);
    put(text, '');
  } else if (wrong && !state()) {
    writeJson(file(), { kind: 'picture', what: wrong, live: false, pid: process.pid, at: Date.now(), request: process.env.LIMITRELAY_SUPERVISOR ?? '', for: '' });
    await wait(6000);
    rmSync(file(), { force: true });
  }
}

// ---- the commands ----

/** In the background, for a panel: how it goes is in desk.json. */
async function work(kind, whose, files) {
  if (state()) return;
  mkdirSync(stateDir(), { recursive: true });
  rmSync(stopFile(), { force: true });
  const me = { kind, what: '', pid: process.pid, at: Date.now(), request: process.env.LIMITRELAY_SUPERVISOR ?? '', for: whose };
  const tell = (what, live = false) => writeJson(file(), { ...me, what, live, at: Date.now() });
  tell(kind === 'speak' ? 'Opening the microphone…' : 'Choosing a picture…');
  try {
    const text = kind === 'speak' ? await speech(tell, () => existsSync(stopFile())) : await picture(files);
    if (text) put(text, whose);
  } catch (e) {
    tell(e.message);
    await wait(6000); // long enough to be read
  } finally { rmSync(file(), { force: true }); rmSync(stopFile(), { force: true }); }
}

/** `speak` and `picture`. */
export async function command(kind, words, flags, value) {
  const whose = value('for') ?? '';
  if (value('result')) return console.log(JSON.stringify(result(value('result'))));
  if (value('paste')) return paste(value('paste'));
  if (flags.has('--toggle')) return press(kind, whose);
  if (flags.has('--work')) return work(kind, whose, words);
  let text;
  if (kind === 'speak') {
    let done = false;
    const rl = process.stdin.isTTY ? createInterface({ input: process.stdin }) : null;
    const end = () => { done = true; };
    rl?.once('line', end); rl?.once('close', end); process.once('SIGINT', end);
    try { text = await speech((t, live) => console.log(live ? 'Listening. Press Enter when you are done.' : t), () => done); } finally { rl?.close(); }
  } else text = await picture(words);
  if (!text) return;
  if (put(text, '')) { process.send?.({ moved: true }); return; } // back to the chat: src/inside.js
  const plain = text.replace(/\x1b\[20[01]~/g, '').trim();
  dialogs.copy(plain);
  console.log(`${plain}\n\nCopied: paste it anywhere.`);
}

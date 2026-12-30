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
import { markdown } from './paste.js';
import { attached, keep } from './places.js';
import { inWav as sound, SOUNDS } from './sound.js';
import * as voice from './voice.js';

export { sound };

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
  if (s) { if (['speak', 'listen'].includes(kind) && s.kind === kind) writeFileSync(stopFile(), ''); return; }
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

/** Speech to text is there, or is set up now. False when that is not wanted. */
async function prepared(tell) {
  if (!voice.ready()) {
    const { can, size } = voice.status();
    if (!can) throw new Error('Speech to text needs Homebrew first: https://brew.sh');
    if (!(await dialogs.confirm(`Speech to text\n\nYour computer writes down what you say, and voice messages you are sent, in any language. The sound stays here. This downloads about ${size} MB, once.`, 'Set it up'))) return false;
    await voice.setup((t) => tell(t));
  }
  return true;
}
async function speech(tell, ended) {
  if (!(await prepared(tell))) return '';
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
const wanted = (f) => KINDS.test(f) || SOUNDS.test(f);
const lines = (out) => String(out ?? '').split(/\r?\n/).filter(Boolean);

/** The pictures and voice messages that were copied: files chosen in the file manager, or a picture itself, which is saved in `dir`. */
async function copied(dir) {
  const to = path.join(dir, 'copied.png');
  if (process.platform === 'darwin') return lines(await got('/usr/bin/osascript', ['-l', 'JavaScript', beside('copied.js'), dir, process.env.LIMITRELAY_CLIPBOARD ?? '']));
  if (process.platform === 'win32') {
    const files = lines(await shell(`[Console]::OutputEncoding = [Text.Encoding]::UTF8; $f = [Windows.Forms.Clipboard]::GetFileDropList(); if ($f.Count) { $f } else { ${COPIED} }`, to));
    if (files.length) return files.filter(wanted);
  } else {
    const ask = (type) => (which('wl-paste') ? got(which('wl-paste'), ['-t', type]) : which('xclip') ? got(which('xclip'), ['-selection', 'clipboard', '-t', type, '-o']) : null);
    const files = lines(await ask('text/uri-list')).filter((l) => l.startsWith('file://')).map((l) => fileURLToPath(l));
    if (files.length) return files.filter(wanted);
    const out = await ask('image/png');
    if (out?.length) writeFileSync(to, out);
  }
  return existsSync(to) && statSync(to).size > 0 ? [to] : [];
}

/** What was copied from a page, a document or a sheet, with its marks. */
async function copiedPage() {
  if (process.platform === 'darwin') return String(await got('/usr/bin/osascript', ['-l', 'JavaScript', beside('copied.js'), '', process.env.LIMITRELAY_CLIPBOARD ?? '', 'page']) ?? '');
  if (process.platform === 'win32') return String(await shell('[Console]::OutputEncoding = [Text.Encoding]::UTF8; [Windows.Forms.Clipboard]::GetText([Windows.Forms.TextDataFormat]::Html)', '') ?? '').replace(/^[^<]*/, '');
  return String((which('wl-paste') ? await got(which('wl-paste'), ['-n', '-t', 'text/html']) : which('xclip') ? await got(which('xclip'), ['-selection', 'clipboard', '-t', 'text/html', '-o']) : '') ?? '');
}
const letters = (t) => t.replace(/\x1b\[20[01]~/g, '').replace(/\]\(https?:[^)]*\)/g, '').replace(/[^\p{L}\p{N}]/gu, '').slice(0, 24);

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

/** Sound files, from the folder where a voice message was saved. */
async function heard() {
  if (process.platform === 'darwin') return lines(await got('/usr/bin/osascript', ['-e', 'activate', '-e', 'set all to choose file with prompt "Voice messages for your AI" with multiple selections allowed', '-e', 'set r to ""', '-e', 'repeat with f in all', '-e', 'set r to r & POSIX path of f & linefeed', '-e', 'end repeat', '-e', 'return r']));
  if (process.platform === 'win32') return lines(await shell(`[Console]::OutputEncoding = [Text.Encoding]::UTF8; $d = New-Object Windows.Forms.OpenFileDialog; $d.Multiselect = $true; $d.Filter = 'Sound|${'opus ogg oga m4a mp3 wav aac amr 3gp flac weba aif aiff caf wma'.split(' ').map((t) => `*.${t}`).join(';')}'; $f = New-Object Windows.Forms.Form -Property @{ TopMost = $true }; if ($d.ShowDialog($f) -eq 'OK') { $d.FileNames }`, ''));
  if (!which('zenity')) throw new Error('Choosing a file needs zenity, or give its name: limitrelay audio message.ogg');
  return lines(await got(which('zenity'), ['--file-selection', '--multiple', '--separator=\n', '--title=Voice messages for your AI']));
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

/** What goes into the chat box: pictures as files, voice messages as the words in them. */
async function content(files, dir, tell) {
  const sounds = files.filter((f) => SOUNDS.test(f)), rest = files.filter((f) => !SOUNDS.test(f)), said = [];
  const all = rest.length ? attached(taken(rest, dir)) : '';
  for (const f of sounds) if (!existsSync(f)) throw new Error(`There is no file ${f}`);
  if (sounds.length && !(await prepared(tell))) return all;
  for (const [i, f] of sounds.entries()) { tell(sounds.length > 1 ? `Writing down voice message ${i + 1} of ${sounds.length}…` : 'Writing down the voice message…'); said.push(await voice.message(f)); }
  return all + (said.length ? `\x1b[200~${said.join('\n')} \x1b[201~` : '');
}

async function audio(files, tell) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'lr-pic-'));
  try {
    if (!files.length) files = (await copied(dir)).filter((f) => SOUNDS.test(f));
    if (!files.length) files = await heard();
    const other = files.find((f) => !SOUNDS.test(f));
    if (other) throw new Error(`This is not a sound file: ${path.basename(other)}`);
    return files.length ? await content(files, dir, tell) : '';
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

async function picture(files, tell) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'lr-pic-'));
  try {
    if (!files.length) {
      const clip = await copied(dir), snap = path.join(dir, 'shot.png');
      const ways = [...(clip.length ? [[clip.length > 1 ? `Use the ${clip.length} files you copied` : SOUNDS.test(clip[0]) ? 'Use the voice message you copied' : 'Use the picture you copied', () => clip]] : []), ['Take a screenshot', async () => ((await shot(snap)) ? [snap] : [])], ['Choose pictures', chosen], ['Choose a voice message', heard]];
      const n = await dialogs.pick('Add to this chat', ways.map(([t]) => t));
      if (n === null) return '';
      files = await ways[n][1]();
    }
    return files.length ? await content(files, dir, tell) : '';
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

/** Paste was pressed in a chat: the copied pictures and voice messages go in, and when none were copied the AI gets the key itself. */
async function paste(key) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'lr-pic-'));
  let text = Buffer.from(key, 'hex').toString('utf8'), wrong = '', told = false;
  const tell = (what) => { if (!told && state()) return; told = true; writeJson(file(), { kind: 'picture', what, live: false, pid: process.pid, at: Date.now(), request: process.env.LIMITRELAY_SUPERVISOR ?? '', for: '' }); };
  try {
    const files = await copied(dir);
    if (files.length) text = await content(files, dir, tell);
    else { // a table or a list keeps its shape; words that came from elsewhere stay as they are
      const page = markdown(await copiedPage()), plain = text.startsWith('\x1b[200~') ? letters(text) : '';
      if (page && Buffer.byteLength(page) < 60000 && (!plain || letters(page).startsWith(plain.slice(0, 12)))) text = `\x1b[200~${page}\x1b[201~`;
    }
  } catch (e) { text = ''; wrong = e.message; } finally { rmSync(dir, { recursive: true, force: true }); }
  if (text && told) rmSync(file(), { force: true });
  if (text) {
    // the one before may not be in the box yet
    for (let i = 0; i < 40 && existsSync(`${process.env.LIMITRELAY_SUPERVISOR}.put`); i++) await wait(50);
    put(text, '');
  } else if (told || (wrong && !state())) {
    if (wrong) { tell(wrong); await wait(6000); }
    rmSync(file(), { force: true });
  }
}

// ---- listen ----

/** The last thing the AI of this window wrote. */
async function lastly(whose) {
  const { open } = await import('./switch.js'), { transcript } = await import('./handoff.js');
  const request = process.env.LIMITRELAY_SUPERVISOR, w = request ? open().find((x) => x.request === request) : null;
  let chat = whose || process.env.CLAUDE_CODE_SESSION_ID;
  if (request) try { chat = readFileSync(`${request}.chat`, 'utf8').trim(); } catch { chat = undefined; }
  const tool = w?.tool ?? process.env.LIMITRELAY_TOOL ?? 'claude', account = w?.account ?? process.env.LIMITRELAY_ACCOUNT;
  const t = await transcript(tool, w?.cwd ?? process.cwd(), chat ? 0 : w?.at ?? 0, account, chat);
  const text = t?.turns.filter(([who]) => who === 'assistant').at(-1)?.[1];
  if (!text) throw new Error('There is no answer to read yet, or this AI keeps no chat that can be read.');
  return { text, tool, account };
}
const LISTS = () => import('./listen.js');
/** Which language, asked with its size. False when closed. */
async function language() {
  const l = await LISTS(), all = l.languages(), n = await dialogs.pick('Listen in which language?', all.map((x) => `\u200e${x.title}${x.title === x.name ? '' : ` (${x.name})`}${x.size ? `, ${x.size} MB once` : ''}`));
  if (n === null) return false;
  l.choose(all[n].code);
  return true;
}
/** All that can be chosen about listening, in one list that comes back until it is closed. */
async function choices() {
  const l = await LISTS(), shown = (v) => `${v}×`;
  for (;;) {
    const s = l.settings(), n = await dialogs.pick('Listen: how answers are read to you', [
      `Language: ${s.listen ? l.LANGUAGES[s.listen][1] : 'not chosen yet'}`, `Voice: ${l.speaker(s.listen, s.listenVoice)?.name ?? 'the one there is'}`, `Speed: ${shown(s.listenSpeed)}`, `How much: ${l.HOW[s.listenHow]}`, 'Try it', 'Remove the voices from this computer']);
    if (n === null) return;
    const from = async (title, list, key) => { const all = Object.keys(list), i = await dialogs.pick(title, Object.values(list), { at: Math.max(0, all.indexOf(String(s[key]))), back: true }); if (i !== null && i >= 0 && all[i]) l.keep({ [key]: all[i] }); };
    if (n === 0) await language();
    if (n === 1) {
      const all = l.voices(s.listen), i = await dialogs.pick(all.length ? 'Whose voice? You hear each one with "Try it".' : 'This language has one voice.', all.map((v) => `${v.name}, a ${v.who}${v.note ? ` · ${v.note}` : ''}`), { at: Math.max(0, all.findIndex((v) => v.id === l.speaker(s.listen, s.listenVoice)?.id)), back: true });
      if (i !== null && all[i]) l.keep({ listenVoice: all[i].id });
    }
    if (n === 2) await from('How fast?', Object.fromEntries(l.SPEEDS.map((v) => [` ${v}`, shown(v)])), 'listenSpeed');
    if (n === 3) await from('How much is read?', l.HOW, 'listenHow');
    if (n === 4) { if (!s.listen && !(await language())) continue; const code = l.chosen(); if (await l.canSay(code)) { await l.setup(code, (t) => (process.stdout.isTTY ? process.stdout.write(`\r${t}`) : undefined)); await l.aloud(l.sample(code).spoken, code, () => {}, () => false); } }
    if (n === 5) { l.remove(); return; }
  }
}
async function listen([word], tell, ended, whose) {
  const l = await LISTS();
  if (word === 'settings') return choices();
  if (word && word !== 'language') l.choose(word);
  else if ((word || !l.chosen()) && !(await language())) return;
  const code = l.chosen(), last = await lastly(whose);
  tell(`Putting it in simple ${l.name(code)}…`);
  const words = l.explain(last.text, code, last);
  words.catch(() => {});
  if (!(await l.canSay(code))) throw new Error(`This computer has no ${l.name(code)} voice. The phone app can read it.`);
  await l.setup(code, (t) => tell(t));
  const { spoken } = await words;
  if (!spoken) throw new Error('That did not work. Try again.');
  if (!ended()) await l.aloud(spoken, code, tell, ended);
}

// ---- the commands ----

/** In the background, for a panel: how it goes is in desk.json. */
async function work(kind, whose, files) {
  if (state()) return;
  mkdirSync(stateDir(), { recursive: true });
  rmSync(stopFile(), { force: true });
  const me = { kind, what: '', pid: process.pid, at: Date.now(), request: process.env.LIMITRELAY_SUPERVISOR ?? '', for: whose };
  const tell = (what, live = false) => writeJson(file(), { ...me, what, live, at: Date.now() });
  tell(kind === 'speak' ? 'Opening the microphone…' : kind === 'listen' ? 'Getting ready to read…' : kind === 'audio' ? 'Choosing a voice message…' : 'Choosing a picture…');
  try {
    if (kind === 'listen') return await listen(files, tell, () => existsSync(stopFile()), whose);
    const text = kind === 'speak' ? await speech(tell, () => existsSync(stopFile())) : kind === 'audio' ? await audio(files, tell) : await picture(files, tell);
    if (text) put(text, whose);
  } catch (e) {
    tell(e.message);
    await wait(6000); // long enough to be read
  } finally { rmSync(file(), { force: true }); rmSync(stopFile(), { force: true }); }
}

/** `speak`, `picture`, `audio` and `listen`. */
export async function command(kind, words, flags, value) {
  const whose = value('for') ?? '';
  if (value('result')) return console.log(JSON.stringify(result(value('result'))));
  if (value('paste')) return paste(value('paste'));
  if (flags.has('--toggle')) return press(kind, whose);
  if (flags.has('--work')) return work(kind, whose, words);
  let text;
  if (kind === 'listen') {
    if (words[0] === 'languages') { const l = await LISTS(); return console.log(`${l.languages().map((x) => `  ${x.code}  ${x.name.padEnd(12)}${x.title}${x.code === l.chosen() ? '   chosen' : ''}`).join('\n')}\n\nRead the last answer in one of them, and from then on: limitrelay listen ur`); }
    if (['speed', 'voice', 'how'].includes(words[0])) {
      if (words[0] === 'voice') {
        const l = await LISTS(), code = l.chosen() ?? 'en';
        if (words[1]) l.keep({ listenVoice: l.voiceOf(words[1], code) });
        const now = l.speaker(code, l.settings().listenVoice);
        return console.log(now ? `${l.name(code)}\n${l.voices(code).map((v) => `  ${v.name.padEnd(11)}${v.who.padEnd(7)}${v.note}${v.id === now.id ? '   chosen' : ''}`).join('\n')}\n\nChoose one: limitrelay listen voice ${l.voices(code).at(-1).name.toLowerCase()}` : `${l.name(code)} has one voice.`);
      }
      const l = await LISTS(), key = `listen${words[0][0].toUpperCase()}${words[0].slice(1)}`, list = { how: l.HOW }[words[0]];
      if (words[1]) { if (list && !Object.hasOwn(list, words[1])) throw new Error(`say one of: ${Object.keys(list).join(', ')}`); l.keep({ [key]: list ? words[1] : l.speedOf(words[1]) }); }
      const now = l.settings()[key];
      return console.log(list ? `${list[now] ?? now}. The choices: ${Object.keys(list).join(', ')}` : `${now}× speed. From 0.5 to 4: limitrelay listen speed 2`);
    }
    if (words[0] === 'off') { (await LISTS()).remove(); return console.log('The voices were removed from this computer.'); }
    if (words[0] === 'stop') { if (state()?.kind === 'listen') press('listen'); return; }
    if (words[0] && !['language', 'settings'].includes(words[0])) (await LISTS()).choose(words[0]); // a wrong word is told here
    // in a chat it goes on in the background, and F3 stops it
    if (process.env.LIMITRELAY_SUPERVISOR && words[0] !== 'settings') { press('listen'); return; }
    let done = false;
    process.once('SIGINT', () => { done = true; });
    return listen(words, (t, live) => console.log(live ? `${t}. Ctrl+C stops it.` : t), () => done, whose);
  }
  if (kind === 'speak') {
    let done = false;
    const rl = process.stdin.isTTY ? createInterface({ input: process.stdin }) : null;
    const end = () => { done = true; };
    rl?.once('line', end); rl?.once('close', end); process.once('SIGINT', end);
    try { text = await speech((t, live) => console.log(live ? 'Listening. Press Enter when you are done.' : t), () => done); } finally { rl?.close(); }
  } else text = await (kind === 'audio' ? audio : picture)(words, (t) => console.log(t));
  if (!text) return;
  if (put(text, '')) { process.send?.({ moved: true }); return; } // back to the chat: src/inside.js
  const plain = text.replace(/\x1b\[20[01]~/g, '').trim();
  dialogs.copy(plain);
  console.log(`${plain}\n\nCopied: paste it anywhere.`);
}

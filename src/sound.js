// Opens a sound file somebody sent (a WhatsApp voice message, a recording) as plain sound that speech to text can read.
// With what the computer has: the Mac's own converter, ffmpeg, or else a browser that nobody sees. Nothing leaves it.
import { execFile, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { which } from './core.js';

export const SOUNDS = /\.(opus|ogg|oga|m4a|mp3|wav|aac|amr|3gp|flac|weba|aiff?|caf|wma)$/i;
const LONGEST = 3600; // seconds
const RATE = 16000;

/** The 16-bit sound in a wav file, also one that was not closed properly. */
export function inWav(wav) {
  for (let at = 12; at + 8 <= wav.length;) {
    const size = wav.readUInt32LE(at + 4);
    if (wav.toString('latin1', at, at + 4) === 'data') return wav.subarray(at + 8, size && at + 8 + size <= wav.length ? at + 8 + size : wav.length);
    at += 8 + size + (size % 2);
  }
  return Buffer.alloc(0);
}
const run = (exe, args) => new Promise((resolve) => execFile(exe, args, { windowsHide: true, timeout: 120000, maxBuffer: 1e6 }, (error) => resolve(!error)));

export function browsers() {
  if (process.platform === 'darwin') return ['Google Chrome', 'Microsoft Edge', 'Brave Browser', 'Chromium'].map((n) => `/Applications/${n}.app/Contents/MacOS/${n}`).filter((f) => existsSync(f));
  if (process.platform === 'win32') {
    const roots = [process.env['ProgramFiles(x86)'], process.env.ProgramFiles, process.env.LOCALAPPDATA].filter(Boolean);
    return ['Microsoft\\Edge\\Application\\msedge.exe', 'Google\\Chrome\\Application\\chrome.exe', 'BraveSoftware\\Brave-Browser\\Application\\brave.exe'].flatMap((f) => roots.map((r) => path.join(r, f))).filter((f) => existsSync(f));
  }
  return ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'microsoft-edge', 'brave-browser'].map((n) => which(n)).filter(Boolean);
}
const PAGE = `<!doctype html><script>(async () => {
  let out;
  try {
    const a = await new OfflineAudioContext(1, 1, ${RATE}).decodeAudioData(await (await fetch('in')).arrayBuffer());
    const all = Array.from({ length: a.numberOfChannels }, (_, i) => a.getChannelData(i));
    out = new Int16Array(a.length);
    for (let i = 0; i < out.length; i++) { let v = 0; for (const c of all) v += c[i]; out[i] = Math.max(-1, Math.min(1, v / all.length)) * 32767; }
  } catch { out = new Int16Array(0); }
  await fetch('out', { method: 'POST', body: out });
})()</script>`;
/** Every Windows has Edge, and a browser reads what WhatsApp makes. It gets the file at an address only it knows. */
export async function byBrowser(file, exe = browsers()[0]) {
  if (!exe) return null;
  const sent = readFileSync(file), dir = mkdtempSync(path.join(os.tmpdir(), 'lr-dec-')), secret = `/${randomBytes(18).toString('hex')}/`;
  let child, server; const ends = () => child?.kill('SIGKILL'); process.on('exit', ends);
  try {
    return await new Promise((resolve) => {
      const late = setTimeout(() => resolve(null), 60000);
      const end = (pcm) => { clearTimeout(late); resolve(pcm); };
      server = createServer(async (req, res) => {
        if (req.url === secret) return res.writeHead(200, { 'Content-Type': 'text/html' }).end(PAGE);
        if (req.url === `${secret}in`) return res.end(sent);
        if (req.url !== `${secret}out` || req.method !== 'POST') return res.writeHead(404).end();
        const parts = []; let size = 0;
        for await (const p of req) { size += p.length; if (size > LONGEST * RATE * 2 + 100) return req.destroy(); parts.push(p); }
        res.end(); end(Buffer.concat(parts));
      }).listen(0, '127.0.0.1', () => {
        child = spawn(exe, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--disable-extensions', `--user-data-dir=${dir}`, `http://127.0.0.1:${server.address().port}${secret}`], { stdio: 'ignore', windowsHide: true });
        child.on('error', () => end(null));
      });
    });
  } finally {
    server?.close(); server?.closeAllConnections?.();
    if (child && child.exitCode === null) { const gone = new Promise((r) => { child.once('close', r); setTimeout(() => { child.kill('SIGKILL'); setTimeout(r, 300); }, 3000).unref(); }); child.kill(); await gone; } // one that hangs would stay for ever, and be taken for your own browser
    process.off('exit', ends);
    try { rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* the system clears it */ }
  }
}

/** 16-bit mono sound at 16 kHz. */
export async function open(file) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'lr-snd-')), wav = path.join(dir, 'a.wav'), ffmpeg = which('ffmpeg');
  let pcm = null;
  try {
    if (process.platform === 'darwin' && await run('/usr/bin/afconvert', ['-f', 'WAVE', '-d', `LEI16@${RATE}`, '-c', '1', file, wav])) pcm = inWav(readFileSync(wav));
    if (!pcm?.length && ffmpeg && await run(ffmpeg, ['-nostdin', '-loglevel', 'error', '-y', '-protocol_whitelist', 'file', '-i', file, '-vn', '-t', String(LONGEST + 1), '-ar', String(RATE), '-ac', '1', '-c:a', 'pcm_s16le', wav])) pcm = inWav(readFileSync(wav));
    if (!pcm?.length) pcm = await byBrowser(file);
  } finally { rmSync(dir, { recursive: true, force: true }); }
  if (!pcm?.length) throw new Error('This sound could not be opened here. Send it as mp3, m4a, ogg or wav.');
  if (pcm.length > LONGEST * RATE * 2) throw new Error('This is longer than an hour. Send a shorter piece.');
  return pcm;
}

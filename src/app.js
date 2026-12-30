// LimitRelay among the apps of this computer: an icon you find in Applications, the Start menu or the app list, that opens
// your chats. On a Mac it is an app of its own (src/mac/app.swift); on Windows (src/win/app.cs) and Linux (src/app.py)
// the icon opens a window of its own too, or one of your browser where the system has no web view. It is only ever put there for you, needs no password, and `limitrelay chat icon off` takes it away.
import { execFile, execFileSync, spawn } from 'node:child_process';
import { accessSync, constants, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir, userInfo } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readJson, stateDir, which, writeJson } from './core.js';

const cli = fileURLToPath(new URL('../bin/limitrelay.js', import.meta.url)), beside = (f) => fileURLToPath(new URL(f, import.meta.url));
const noted = () => path.join(stateDir(), 'app.json'), ID = 'com.wasiaxis.limitrelay.app';
const MADE = '6'; // raised when the Mac app itself changes: a new one asks for the microphone again, so not with every version
const writable = (d) => { try { accessSync(d, constants.W_OK); return true; } catch { return false; } };
/** Where the icon goes. For tests, LIMITRELAY_APPS is the folder. */
export function place(system = process.platform, env = process.env, home = homedir()) {
  if (env.LIMITRELAY_APPS) return path.join(env.LIMITRELAY_APPS, { darwin: 'LimitRelay.app', win32: 'LimitRelay.lnk' }[system] ?? 'limitrelay.desktop');
  if (env.LIMITRELAY_HOME) return path.join(env.LIMITRELAY_HOME, 'apps', { darwin: 'LimitRelay.app', win32: 'LimitRelay.lnk' }[system] ?? 'limitrelay.desktop'); // a LimitRelay with a folder of its own, such as in a test, never touches the one you use
  if (system === 'darwin') return path.join(home === userInfo().homedir && writable('/Applications') ? '/Applications' : path.join(home, 'Applications'), 'LimitRelay.app');
  if (system === 'win32') return path.join(env.APPDATA || path.join(home, 'AppData', 'Roaming'), 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'LimitRelay.lnk');
  return path.join(env.XDG_DATA_HOME || path.join(home, '.local', 'share'), 'applications', 'limitrelay.desktop');
}
const LISTED = '/usr/share/applications/limitrelay.desktop';
const setupMade = () => (process.platform === 'win32' ? existsSync(path.join(path.dirname(cli), '..', '..', 'LimitRelay.exe')) : process.platform === 'linux' && existsSync(LISTED)); // the setup, or the package, has put its own icon there
const ours = (at) => { try { return readFileSync(path.join(at, 'Contents', 'Info.plist'), 'utf8').includes(`<string>${ID}</string>`); } catch { return false; } };
export const here = () => { const at = readJson(noted(), {}).at; return at && existsSync(at) ? at : null; };

/** A picture as the icon of a Windows program: the picture itself, with a head of 22 bytes. */
export function ico(png) {
  const h = Buffer.alloc(22); h.writeUInt16LE(1, 2); h.writeUInt16LE(1, 4); h.writeUInt16LE(1, 10); h.writeUInt16LE(32, 12); h.writeUInt32LE(png.length, 14); h.writeUInt32LE(22, 18); // 0 x 0 means 256 x 256
  return Buffer.concat([h, png]);
}
const xml = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;');
export const plist = () => `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>${Object.entries({
    CFBundleIdentifier: ID, CFBundleName: 'LimitRelay', CFBundleDisplayName: 'LimitRelay', CFBundleExecutable: 'LimitRelay', CFBundleIconFile: 'icon', CFBundlePackageType: 'APPL', CFBundleShortVersionString: MADE, CFBundleVersion: MADE,
    LSMinimumSystemVersion: '13.0', LSApplicationCategoryType: 'public.app-category.developer-tools', NSHumanReadableCopyright: 'WasiAxis. Apache License 2.0',
    NSMicrophoneUsageDescription: 'So that you can speak instead of typing, and talk with your assistant.',
    NSRemovableVolumesUsageDescription: 'LimitRelay or your projects are on this drive.',
  }).map(([k, v]) => `<key>${k}</key><string>${xml(v)}</string>`).join('')}<key>NSHighResolutionCapable</key><true/><key>NSAppTransportSecurity</key><dict><key>NSAllowsLocalNetworking</key><true/></dict><key>CFBundleURLTypes</key><array><dict><key>CFBundleURLName</key><string>${ID}</string><key>CFBundleURLSchemes</key><array><string>limitrelay-app</string></array></dict></array></dict></plist>
`;
/** The program of the Mac app: the one that came along, else built here when Apple's tools are installed. */
function program(to) {
  const came = beside('./mac/LimitRelay');
  if (existsSync(came)) return copyFileSync(came, to);
  try { execFileSync('/usr/bin/xcode-select', ['-p'], { stdio: 'ignore' }); } catch { throw new Error('The app did not come with this copy of LimitRelay. Your chats open in a browser window instead.'); } // without this, swiftc would open a window that offers to install them
  execFileSync('/usr/bin/swiftc', ['-O', '-swift-version', '5', beside('./mac/app.swift'), '-o', to], { stdio: ['ignore', 'ignore', 'pipe'], timeout: 180000 });
}
function mac(at) {
  const tmp = mkdtempSync(path.join(tmpdir(), 'lr-app-')), app = path.join(tmp, 'LimitRelay.app'), inside = path.join(app, 'Contents'), set = path.join(tmp, 'icon.iconset'), run = (exe, args) => execFileSync(exe, args, { stdio: 'ignore', timeout: 60000 });
  try {
    for (const d of ['MacOS', 'Resources']) mkdirSync(path.join(inside, d), { recursive: true }); mkdirSync(set);
    program(path.join(inside, 'MacOS', 'LimitRelay')); writeFileSync(path.join(inside, 'Info.plist'), plist());
    for (const n of [16, 32, 128, 256]) for (const [size, name] of [[n, `${n}x${n}`], [n * 2, `${n}x${n}@2x`]]) if (size <= 256) run('/usr/bin/sips', ['-z', String(size), String(size), beside('./icon.png'), '--out', path.join(set, `icon_${name}.png`)]);
    run('/usr/bin/iconutil', ['-c', 'icns', set, '-o', path.join(inside, 'Resources', 'icon.icns')]);
    run('/usr/bin/codesign', ['--force', '--sign', '-', app]); mkdirSync(path.dirname(at), { recursive: true });
    if (existsSync(at)) { if (!ours(at)) throw new Error(`Another app is already there: ${at}`); rmSync(at, { recursive: true }); }
    try { renameSync(app, at); } catch { run('/usr/bin/ditto', [app, at]); }
  } finally { rmSync(tmp, { recursive: true, force: true }); }
}
function windows(at) {
  const icon = path.join(stateDir(), 'limitrelay.ico'), q = (t) => `'${String(t).replace(/'/g, "''")}'`; mkdirSync(path.dirname(at), { recursive: true }); mkdirSync(stateDir(), { recursive: true }); writeFileSync(icon, ico(readFileSync(beside('./icon.png'))));
  // conhost --headless: Node runs without a black window
  const s = `$s = (New-Object -ComObject WScript.Shell).CreateShortcut(${q(at)}); $s.TargetPath = "$env:WINDIR\\System32\\conhost.exe"; $s.Arguments = ${q(`--headless "${lasting(process.execPath)}" "${lasting(cli)}" chat`)}; $s.IconLocation = ${q(`${icon},0`)}; $s.WorkingDirectory = $env:USERPROFILE; $s.WindowStyle = 7; $s.Description = 'Your AI chats and limits'; $s.Save()`;
  execFileSync('powershell', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(s, 'utf16le').toString('base64')], { windowsHide: true, stdio: 'ignore', timeout: 30000 });
}
export const entry = (icon) => `[Desktop Entry]\nType=Application\nName=LimitRelay\nComment=Your AI chats and limits\nExec=${[process.execPath, cli].map((a) => `"${a.replace(/(["\\`$])/g, '\\$1').replace(/%/g, '%%')}"`).join(' ')} chat\nIcon=${icon}\nTerminal=false\nCategories=Development;Utility;\nStartupWMClass=limitrelay\n`;
function linux(at) { const icon = path.join(stateDir(), 'limitrelay.png'); mkdirSync(path.dirname(at), { recursive: true }); mkdirSync(stateDir(), { recursive: true }); copyFileSync(beside('./icon.png'), icon); writeFileSync(at, entry(icon)); }

/** Homebrew keeps each version in a folder of its own; the address without the version stays right after an update. */
export const lasting = (f) => { const m = /^(.*)\/Cellar\/([^/]+)\/[^/]+\/(.*)$/.exec(f), to = m && `${m[1]}/opt/${m[2]}/${m[3]}`; return to && existsSync(to) ? to : f; };
/** Puts the icon there, or brings an earlier one up to date. */
export function add() {
  if (setupMade()) return null;
  const at = here() ?? place(), was = readJson(noted(), {}), same = existsSync(at) && was.at === at && was.made === MADE;
  if (!same || process.platform !== 'darwin') ({ darwin: mac, win32: windows }[process.platform] ?? linux)(at);
  writeJson(noted(), { at, made: MADE, node: lasting(process.execPath), cli: lasting(cli), path: process.env.PATH }, 0o600);
  return at;
}
/** The first time the window is opened, the icon comes by itself. One that you threw away stays away. */
export function once() {
  const was = readJson(noted(), {}); if (process.env.LIMITRELAY_NO_OPEN || process.env.LIMITRELAY_NO_SHOW) return here();
  if (was.off || (was.at && !existsSync(was.at))) return null;
  if (was.at && was.made === MADE && was.cli === lasting(cli) && was.node === lasting(process.execPath)) return was.at;
  try { return add(); } catch { return null; }
}
export function remove() {
  const at = here(); if (at && (process.platform !== 'darwin' || ours(at))) rmSync(at, { recursive: true, force: true });
  if (existsSync(noted()) || at) writeJson(noted(), { off: true }, 0o600);
  return at;
}
// ---- the window on Windows (src/win/app.cs) and Linux (src/app.py): one, which finds word of a second start in a file ----

const own = (f) => path.join(stateDir(), f), wait = (ms) => new Promise((r) => setTimeout(r, ms));
const windowPid = () => { const { pid } = readJson(own('app-window.json'), {}); try { process.kill(pid, 0); return pid; } catch { return 0; } };
/** What a pin on the Windows taskbar starts: the setup's own program, or Node without a black window. */
const pinned = () => (process.platform === 'win32' && setupMade() ? `"${path.join(path.dirname(cli), '..', '..', 'LimitRelay.exe')}"` : `"${path.join(process.env.WINDIR ?? 'C:\\Windows', 'System32', 'conhost.exe')}" --headless "${lasting(process.execPath)}" "${lasting(cli)}" chat`);
/** What starts the window. Null: there is none for this system. */
export function starter(chat = '', system = process.platform) {
  const args = [lasting(process.execPath), lasting(cli), stateDir()];
  if (system === 'win32') {
    const ps = which('powershell'), at = beside('./win'), q = (t) => `'${String(t).replace(/'/g, "''")}'`; if (!ps || !existsSync(path.join(at, 'app.cs'))) return null;
    const dll = (n) => path.join(at, `Microsoft.Web.WebView2.${n}.dll`), refs = [dll('Core'), dll('WinForms')];
    // compiled from the source text, so no script file runs and the execution policy stays as it is
    return [ps, ['-NoProfile', '-NonInteractive', '-Sta', '-WindowStyle', 'Hidden', '-Command', `$ErrorActionPreference = 'Stop'; ${refs.map((f) => `Add-Type -Path ${q(f)}`).join('; ')}; Add-Type -TypeDefinition ([IO.File]::ReadAllText(${q(path.join(at, 'app.cs'))})) -ReferencedAssemblies @(${[...refs, 'System.Windows.Forms', 'System.Drawing', 'System.Web.Extensions', 'System.Core'].map(q).join(',')}); exit [LimitRelay.App]::Start(${[...args, chat, at, pinned()].map(q).join(',')})`]];
  }
  if (system !== 'linux' || !(process.env.DISPLAY || process.env.WAYLAND_DISPLAY)) return null;
  const py = ['/usr/bin/python3', which('python3')].find((f) => f && existsSync(f)); // the system's own has its web view; another one often has not
  return py ? [py, ['-I', beside('./app.py'), ...args, ...(chat ? [String(chat)] : [])]] : null;
}
async function windowShow(chat) {
  mkdirSync(stateDir(), { recursive: true });
  if (windowPid()) { const go = own('app-window.go'); writeFileSync(go, String(chat || ''), { mode: 0o600 }); for (let i = 0; i < 40; i++) { await wait(100); if (!existsSync(go)) return true; } rmSync(go, { force: true }); if (windowPid()) return false; }
  const how = starter(chat); if (!how) return false; once();
  if (process.platform === 'win32' && !existsSync(own('limitrelay.ico'))) try { writeFileSync(own('limitrelay.ico'), ico(readFileSync(beside('./icon.png')))); } catch { /* the plain one */ }
  const was = readJson(noted(), {}); if (process.stdout.isTTY || !was.path) writeJson(noted(), { ...was, path: process.env.PATH }, 0o600); // from an icon the programs are often not in it
  const env = { ...process.env }; for (const k of Object.keys(env)) if (/^(LIMITRELAY_(SUPERVISOR|LINE|TOOL|ACCOUNT|BAR|OWN)|CLAUDECODE|CLAUDE_CONFIG_DIR|CODEX_HOME|CLAUDE_CODE_.*)$/.test(k)) delete env[k];
  return new Promise((done) => {
    const child = spawn(how[0], how[1], { detached: true, stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true, env }); let said = '';
    const end = (is) => { clearTimeout(late); child.stdout.destroy(); child.unref(); done(is); }, late = setTimeout(() => { try { child.kill(); } catch { /* it left */ } end(false); }, 30000);
    child.on('error', () => end(false)); child.on('exit', () => end(false)); child.stdout.on('data', (d) => { said += d; if (/^ready/m.test(said)) end(true); else if (/^no /m.test(said)) end(false); });
  });
}
const macRuns = () => new Promise((done) => { const at = process.platform === 'darwin' && here(); if (!at) return done(false); execFile('/usr/bin/pgrep', ['-f', `^${at.replace(/[.+*?()[\]{}|^$\\]/g, '\\$&')}/Contents/MacOS/LimitRelay`], (e) => done(!e)); }); // is the Mac app open?
const macShow = (chat = '') => new Promise((done) => { const at = process.platform === 'darwin' && once(); if (!at) return done(false); execFile('/usr/bin/open', ['-a', at, ...(chat ? [`limitrelay-app://chat?id=${chat}`] : [])], { timeout: 15000 }, (e) => done(!e)); });
/** Is the window of LimitRelay's own open? */
export const runs = async () => (process.platform === 'darwin' ? macRuns() : Boolean(windowPid()));
/** Opens it, on a chat when one is given. False when there is none here: a browser window is used then. */
export const show = (chat = '') => (process.platform === 'darwin' ? macShow(chat) : windowShow(chat));

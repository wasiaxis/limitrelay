// Small native windows for the widget, so that nobody is sent to a terminal. Text is handed over as an
// argument or a variable, never built into a script.
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { credit, SUPPORT, which } from './core.js';
import { ACCENTS, look } from './look.js';

const call = (exe, args, env) => new Promise((resolve) => {
  execFile(exe, args, { env: { ...process.env, ...env }, encoding: 'utf8', windowsHide: true }, (error, out) => resolve(error ? null : out.replace(/\r?\n$/, '')));
});
const windows = (script, text) => call(which('powershell') ?? 'powershell', ['-NoProfile', '-STA', '-Command', `Add-Type -AssemblyName System.Windows.Forms; ${script}`], { LIMITRELAY_TEXT: text });
const ownFile = (name) => fileURLToPath(new URL(`./${name}`, import.meta.url));

export const available = () => process.platform === 'darwin' || process.platform === 'win32' || Boolean(which('zenity'));

/** LimitRelay's own window on macOS and Windows. `spec` is {text, buttons, items, input}; `png` draws it to a file. */
export function show(spec, signal, png) {
  const { theme, accent } = look();
  const json = JSON.stringify({ theme, accent: ACCENTS[accent], links: [[credit(), SUPPORT.site], ['♥ Support', SUPPORT.sponsor]], ...spec });
  const [exe, args] = process.platform === 'darwin'
    ? ['/usr/bin/osascript', ['-l', 'JavaScript', ownFile('window.js'), json, ...(png ? [png] : [])]]
    : [which('powershell') ?? 'powershell', ['-NoProfile', '-STA', '-ExecutionPolicy', 'Bypass', '-File', ownFile('window.ps1'), ...(png ? ['-Png', png] : [])]];
  return new Promise((resolve) => {
    execFile(exe, args, { env: { ...process.env, LIMITRELAY_DIALOG: json }, encoding: 'utf8', windowsHide: true, signal }, (error, out) => {
      try { resolve(error ? null : JSON.parse(out.trim())); } catch { resolve(null); }
    });
  });
}
const own = () => process.platform !== 'linux';
const zenity = (args, signal) => new Promise((resolve) => {
  execFile(which('zenity'), ['--title=LimitRelay', ...args], { encoding: 'utf8', signal }, (error, out) => resolve({ ok: !error, out: out.trim(), aborted: error?.name === 'AbortError' }));
});

/** A line of text, or null when cancelled or left empty. */
export async function ask(text) {
  if (own()) {
    const got = await show({ text, input: true, buttons: ['Cancel', 'Continue'] });
    return got?.button === 'Continue' ? got.text?.trim() || null : null;
  }
  const r = await zenity(['--entry', `--text=${text}`]);
  return r.ok ? r.out || null : null;
}

export async function confirm(text, button = 'OK') {
  if (own()) return (await show({ text, buttons: ['Cancel', button] }))?.button === button;
  return (await zenity(['--question', `--text=${text}`, `--ok-label=${button}`])).ok;
}

export async function tell(text) {
  if (own()) await show({ text, buttons: ['OK'] });
  else await zenity(['--info', `--text=${text}`]);
}

/** Buttons; the label of the one pressed, or null when closed or when `signal` takes the window away. */
export async function choose(text, buttons, signal, { aside } = {}) {
  if (own()) return (await show({ text, buttons, aside }, signal))?.button ?? null;
  // zenity names an extra button on its output; its OK button prints nothing
  const [first, ...rest] = buttons.slice().reverse();
  const r = await zenity(['--question', `--text=${text}`, `--ok-label=${first}`, `--cancel-label=${rest.at(-1) ?? 'Cancel'}`, ...rest.slice(0, -1).map((b) => `--extra-button=${b}`)], signal);
  return r.aborted ? null : r.out || (r.ok ? first : null);
}

/** Which line of a list: its position, or null when closed. */
export async function pick(text, items, { icons, danger, back, at: start } = {}) {
  if (own()) return (await show({ text, items, icons, danger, start, buttons: [back ? 'Back' : 'Close'] }))?.index ?? null;
  const r = await zenity(['--list', `--text=${text}`, '--column=Choose', '--height=360', ...items]);
  const at = items.indexOf(r.out);
  return r.ok && at >= 0 ? at : null;
}

/** A file the user chooses, or null. */
export async function file(text) {
  if (process.platform === 'darwin') return (await call('/usr/bin/osascript', ['-e', 'on run argv', '-e', 'activate', '-e', 'return POSIX path of (choose file with prompt (item 1 of argv))', '-e', 'end run', text])) || null;
  if (process.platform === 'win32') return (await windows('[Console]::OutputEncoding = [Text.Encoding]::UTF8; $d = New-Object Windows.Forms.OpenFileDialog; $d.Title = $env:LIMITRELAY_TEXT; $f = New-Object Windows.Forms.Form -Property @{ TopMost = $true }; if ($d.ShowDialog($f) -eq "OK") { $d.FileName }', text)) || null;
  return (await call(which('zenity'), ['--file-selection', `--title=${text}`])) || null;
}

export function copy(text) {
  const [exe, args] = process.platform === 'darwin' ? ['/usr/bin/pbcopy', []] : process.platform === 'win32' ? ['clip', []] : which('wl-copy') ? ['wl-copy', []] : ['xclip', ['-selection', 'clipboard']];
  const child = execFile(exe, args, () => {});
  child.stdin?.end(text);
}

/** A project folder, or null when cancelled. */
export async function folder(text) {
  if (process.platform === 'darwin') return call('/usr/bin/osascript', ['-e', 'on run argv', '-e', 'activate', '-e', 'return POSIX path of (choose folder with prompt (item 1 of argv))', '-e', 'end run', text]);
  if (process.platform === 'win32') return (await windows("$d = New-Object System.Windows.Forms.FolderBrowserDialog; $d.Description = $env:LIMITRELAY_TEXT; if ($d.ShowDialog() -eq 'OK') { $d.SelectedPath }", text)) || null;
  return call(which('zenity'), ['--file-selection', '--directory', `--title=${text}`]);
}

/** A new terminal window in `cwd` running this program with `words`. Null when none could be opened.
 * `ours`: the window is for this chat alone, and goes when the chat is closed. `tab`: the macOS Terminal tab it had
 * before, used again when nothing runs in it. */
export function terminal(cli, words, cwd, ours = false, tab = '') {
  const all = [process.execPath, cli, ...words];
  if (process.platform === 'darwin') {
    const sh = (t) => `'${t.replace(/'/g, "'\\''")}'`;
    return call('/usr/bin/osascript', ['-e', 'on run argv', '-e', 'tell application "Terminal"', '-e', 'activate', '-e', 'if (item 2 of argv) is not "" then', '-e', 'repeat with w in windows', '-e', 'try', '-e', 'repeat with x in tabs of w', '-e', 'try', '-e', 'if tty of x is (item 2 of argv) and busy of x is false then', '-e', 'do script (item 1 of argv) in x', '-e', 'set selected of x to true', '-e', 'return', '-e', 'end if', '-e', 'end try', '-e', 'end repeat', '-e', 'end try', '-e', 'end repeat', '-e', 'end if', // a closed window stays in the list, without tabs

      '-e', 'do script (item 1 of argv)', '-e', 'end tell', '-e', 'end run', `cd ${sh(cwd)} && clear && ${ours ? 'LIMITRELAY_OWN=1 ' : ''}${all.map(sh).join(' ')}`, /^ttys\d+$/.test(tab) ? `/dev/${tab}` : '']);
  }
  if (process.platform === 'win32') {
    const ps = (t) => `'${t.replace(/'/g, "''")}'`;
    return call(which('powershell') ?? 'powershell', ['-NoProfile', '-Command', `Start-Process powershell -WorkingDirectory ${ps(cwd)} -ArgumentList '-NoExit', '-Command', ${ps(`${ours ? "$env:LIMITRELAY_OWN = '1'; " : ''}& ${all.map(ps).join(' ')}${ours ? '; if ($LASTEXITCODE -eq 0) { exit }' : ''}`)}`]);
  }
  if (ours) process.env.LIMITRELAY_OWN = '1';
  const env = { ...process.env };
  delete process.env.LIMITRELAY_OWN;
  const found = [['x-terminal-emulator', '-e'], ['gnome-terminal', '--'], ['konsole', '-e'], ['xterm', '-e']].find(([e]) => which(e));
  if (!found || !(process.env.DISPLAY || process.env.WAYLAND_DISPLAY)) return Promise.resolve(null);
  execFile(which(found[0]), [found[1], ...all], { cwd, env }, () => {});
  return Promise.resolve('');
}

/** Closes the macOS Terminal window on `tty`, when nothing runs in it any more and it has no other tab. */
export const shut = (tty) => (process.platform === 'darwin' && /^ttys\d+$/.test(tty) ? call('/usr/bin/osascript', ['-e', 'on run argv', '-e', 'tell application "Terminal"', '-e', 'repeat with w in windows',
  '-e', 'try', '-e', 'if (count of tabs of w) is 1 and tty of tab 1 of w is (item 1 of argv) and busy of tab 1 of w is false then', '-e', 'close w', '-e', 'return', '-e', 'end if', '-e', 'end try', '-e', 'end repeat', '-e', 'end tell', '-e', 'end run', `/dev/${tty}`]) : Promise.resolve(null));

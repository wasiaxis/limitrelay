// LimitRelay among the apps of the computer: the icon comes, stays away when thrown away, and never replaces another app.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';

const dir = mkdtempSync(path.join(tmpdir(), 'lr-app-t-')); process.env.LIMITRELAY_HOME = path.join(dir, 'state'); process.env.LIMITRELAY_APPS = path.join(dir, 'apps');
delete process.env.LIMITRELAY_NO_OPEN; delete process.env.LIMITRELAY_NO_SHOW;
const app = await import('../src/app.js'), noted = () => JSON.parse(readFileSync(path.join(dir, 'state', 'app.json'), 'utf8'));

test('where it goes, on each system', () => {
  assert.match(app.place('win32', { APPDATA: 'C:/a' }, '/h').replace(/\\/g, '/'), /^C:\/a\/Microsoft\/Windows\/Start Menu\/Programs\/LimitRelay\.lnk$/);
  assert.match(app.place('linux', {}, '/h').replace(/\\/g, '/'), /^\/h\/\.local\/share\/applications\/limitrelay\.desktop$/); assert.match(app.place('darwin', {}, '/h').replace(/\\/g, '/'), /^\/h\/Applications\/LimitRelay\.app$/, 'only you yourself have an icon in /Applications');
  const png = Buffer.from('picture'), i = app.ico(png); assert.equal(i.readUInt32LE(14), 7); assert.equal(i.readUInt32LE(18), 22); assert.deepEqual(i.subarray(22), png);
  assert.match(app.entry('/i.png'), /^Exec="[^"]+" "[^"]+limitrelay\.js" chat$/m); assert.match(app.plist(), /NSMicrophoneUsageDescription/);
  assert.equal(app.place('darwin', { LIMITRELAY_HOME: '/t' }, '/h').replace(/\\/g, '/'), '/t/apps/LimitRelay.app', 'a second LimitRelay leaves the icon of the first one alone');
  assert.equal(app.lasting('/nowhere/Cellar/node/22.1/bin/node'), '/nowhere/Cellar/node/22.1/bin/node');
});

test('it is put there once, brought up to date, and stays away when you threw it away', { skip: process.platform === 'darwin' && !existsSync(new URL('../src/mac/LimitRelay', import.meta.url)) && !existsSync('/Library/Developer/CommandLineTools') && !existsSync('/Applications/Xcode.app') }, () => {
  const at = app.once(); assert.equal(at, app.place()); assert.ok(existsSync(at)); assert.equal(app.here(), at); assert.ok(existsSync(noted().node) && existsSync(noted().cli));
  if (process.platform === 'darwin') execFileSync('/usr/bin/codesign', ['--verify', '--strict', at]);
  writeFileSync(path.join(dir, 'state', 'app.json'), JSON.stringify({ ...noted(), cli: '/an/older/copy' })); app.once(); assert.doesNotMatch(noted().cli, /older/, 'it opens the copy that is used now');
  rmSync(at, { recursive: true }); assert.equal(app.once(), null); assert.ok(!existsSync(at), 'thrown away'); assert.ok(existsSync(app.add()), 'until you ask for it');
  assert.equal(app.remove(), at); assert.ok(!existsSync(at)); assert.equal(app.once(), null, 'off is off');
  if (process.platform === 'darwin') { mkdirSync(at, { recursive: true }); writeFileSync(path.join(at, 'mine'), ''); assert.throws(() => app.add(), /already there/); assert.ok(existsSync(path.join(at, 'mine')), 'another app of this name is left alone'); }
});

test('the window of its own on Windows and Linux', async () => {
  const [exe, args] = app.starter('12', 'win32') ?? ['', []]; if (exe) { const s = args.at(-1); assert.match(s, /\[LimitRelay\.App\]::Start\('.*','12','.*win','.*'\)$/); assert.match(s, /WebView2\.WinForms\.dll/); }
  for (const f of ['app.cs', 'LICENSE.txt', 'Microsoft.Web.WebView2.Core.dll', 'Microsoft.Web.WebView2.WinForms.dll', 'x64/WebView2Loader.dll', 'arm64/WebView2Loader.dll', 'x86/WebView2Loader.dll']) assert.ok(existsSync(new URL(`../src/win/${f}`, import.meta.url)), f);
  const cs = readFileSync(new URL('../src/win/app.cs', import.meta.url), 'utf8'), py = readFileSync(new URL('../src/app.py', import.meta.url), 'utf8');
  for (const t of [cs, py]) { assert.match(t, /limitrelay\.localhost/); assert.match(t, /LimitRelayDesk/); assert.match(t, /talk_\.act/); }
  const was = process.env.DISPLAY; process.env.DISPLAY = ':9'; const l = app.starter('7', 'linux'); if (l) { assert.equal(l[1][0], '-I'); assert.equal(l[1].at(-1), '7'); }
  delete process.env.DISPLAY; const way = process.env.WAYLAND_DISPLAY; delete process.env.WAYLAND_DISPLAY; assert.equal(app.starter('', 'linux'), null, 'no screen, no window'); if (was !== undefined) process.env.DISPLAY = was; if (way !== undefined) process.env.WAYLAND_DISPLAY = way;
});

test('Windows builds the window from its text', { skip: process.platform !== 'win32' && 'Windows only' }, () => {
  const [exe, args] = app.starter('', 'win32'), s = args.pop().replace(/exit \[LimitRelay\.App\]::Start\(.*$/, "[LimitRelay.App]::Pinned('x')");
  assert.match(execFileSync(exe, [...args, s], { encoding: 'utf8', timeout: 90000 }), /x\|LimitRelay\|WasiAxis\.LimitRelay/);
});

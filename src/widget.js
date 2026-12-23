// The menu bar (macOS) and notification area (Windows, Linux): your tightest figure always in sight, the rest one click away.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pick, rank } from './advice.js';
import { problems } from './status.js';
import { config, current, home, now, readJson, stateDir, SUPPORT, which, writeJson } from './core.js';
import { meter, name, until } from './render.js';
import { installed, preferred, TOOLS } from './run.js';
import { available } from './updates.js';

// Homebrew keeps each version in a folder of its own and deletes the old one: go through the folder that stays
const stable = (file) => file.replace(/\/Cellar\/limitrelay\/[^/]+\//, '/opt/limitrelay/');
const cli = stable(fileURLToPath(new URL('../bin/limitrelay.js', import.meta.url)));
const script = (file) => stable(fileURLToPath(new URL(`./${file}`, import.meta.url)));
const TAGS = { five_hour: '5-hour', seven_day: 'weekly', month: 'monthly' };

/** What every widget draws. */
export function view(rows) {
  const { warn, crit } = config();
  const level = (left) => (100 - left >= crit ? 'crit' : 100 - left >= warn ? 'warn' : 'ok');
  const items = rank(rows).map((x) => ({
    name: name(x.row), provider: x.row.provider, left: x.left, level: level(x.left),
    windows: Object.keys(TAGS).map((k) => [k, x.row.windows[k] ?? {}]).map(([k, w]) => ({ k, w: current(w) })).filter((y) => y.w && y.w.pct !== undefined)
      .map(({ k, w }) => {
        const full = x.row.windows[k].full; // at the pace of the last hour, when that comes before the reset
        return { tag: TAGS[k] ?? k, left: Math.round(100 - w.pct), level: level(100 - w.pct), resets: w.resets ? until(w.resets) : '', full: full > now() ? full : null, out: full > now() ? until(full) : '' };
      }),
    bar: meter(100 - x.left, 12).join(''),
    detail: `${TAGS[x.tight.k]} limit${x.tight.resets ? ` · resets in ${until(x.tight.resets)}` : ''}`,
  }));
  const tightest = items.reduce((a, b) => (!a || b.left < a.left ? b : a), null);
  const roomiest = items.reduce((a, b) => (!a || b.left > a.left ? b : a), null);
  const soon = rank(rows).filter((x) => x.tight.resets && x.left < 100).sort((a, b) => a.tight.resets - b.tight.resets)[0];
  const first = items.flatMap((i) => i.windows.filter((w) => w.full).map((w) => ({ i, w }))).sort((a, b) => a.w.full - b.w.full)[0];
  const next = first ? `${first.i.name} runs out in ${first.w.out}` : soon && `${name(soon.row)} resets in ${until(soon.tight.resets)}`;
  const summary = [roomiest && `Most room: ${roomiest.name}`, next].filter(Boolean).join('  ·  ');
  return { problems: problems(rows), update: available(), atLogin: isLogin(), best: TOOLS[pick(rows, installed(), preferred())]?.name ?? null, links: { support: SUPPORT.sponsor, star: SUPPORT.repo, site: SUPPORT.site, whatsapp: SUPPORT.whatsapp }, summary, left: tightest?.left ?? null, level: tightest?.level ?? 'ok', title: tightest ? `${tightest.name} ${tightest.left}%` : 'no reading yet', items };
}

/** For SwiftBar, xbar and Argos, for those who already use one. */
export function print(v, command = 'limitrelay') {
  const tint = { ok: '', warn: ' color=orange', crit: ' color=red' };
  const trouble = (v.problems ?? []).map((p) => `⚠ ${p.name}: ${p.text} | color=red href=${p.url}`);
  return [`◆ ${v.left ?? '–'}${v.left === null ? '' : '%'} |${tint[v.level]}`, '---', ...trouble,
    ...v.items.flatMap((i) => [`${i.name.replace(/\|/g, '/').padEnd(22)}${i.bar} ${String(i.left).padStart(3)}% | font=Menlo${tint[i.level]}`, `${i.detail} | size=11`]), '---',
    ...(v.update ? [`⬆ Update to ${v.update} | bash="${command}" param1=update terminal=true`] : []), `Open LimitRelay | bash="${command}" terminal=true`, `♥ Support LimitRelay | href=${v.links.support}`, `★ Star on GitHub | href=${v.links.star}`, `More from WasiAxis | href=${v.links.site}`, `WhatsApp us | href=${v.links.whatsapp}`, 'Refresh | refresh=true'].join('\n');
}

const pidFile = () => path.join(stateDir(), 'widget.json');
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };

function command() {
  if (process.platform === 'darwin') return ['/usr/bin/osascript', ['-l', 'JavaScript', script('menubar.js'), process.execPath, cli]];
  if (process.platform === 'win32') {
    return [which('powershell') ?? which('pwsh'), ['-NoProfile', '-STA', '-ExecutionPolicy', 'RemoteSigned', '-WindowStyle', 'Hidden', '-File', script('tray.ps1'), '-Node', process.execPath, '-Cli', cli]];
  }
  return [which('python3'), [script('tray.py'), process.execPath, cli]];
}

export function stop() {
  const { pid } = readJson(pidFile(), {});
  rmSync(pidFile(), { force: true });
  if (!pid || !alive(pid)) return 'The widget was not running.';
  process.kill(pid);
  return 'Widget closed.';
}

export const running = () => {
  const { pid } = readJson(pidFile(), {});
  return Boolean(pid) && alive(pid);
};

/** After an update: a fresh process, so that the new files are the ones drawn. */
export function restart() {
  if (!running()) return false;
  stop();
  spawnSync(process.execPath, [cli, 'widget', 'start'], { stdio: 'ignore', windowsHide: true, timeout: 30000 });
  return true;
}

export async function start() {
  const { pid } = readJson(pidFile(), {});
  if (pid && alive(pid)) return 'The widget is already running.';
  const [exe, args] = command();
  if (!exe) throw new Error(process.platform === 'win32' ? 'PowerShell was not found' : 'python3 is needed for the tray indicator');
  const child = spawn(exe, args, { detached: true, stdio: 'ignore', windowsHide: true });
  const early = await new Promise((resolve) => {
    child.on('error', () => resolve(1));
    child.on('exit', (code) => resolve(code ?? 1));
    setTimeout(() => resolve(null), 1500);
  });
  if (early !== null) {
    return process.platform === 'linux'
      ? 'No tray support here. Install python3-gi and gir1.2-ayatanaappindicator3-0.1, or use Argos with: limitrelay widget print'
      : 'The widget did not start.';
  }
  child.unref();
  mkdirSync(stateDir(), { recursive: true });
  writeJson(pidFile(), { pid: child.pid });
  return `Widget on: look ${process.platform === 'darwin' ? 'in the menu bar' : 'in the notification area, by the clock'}.\nAt every login: limitrelay widget login   close: limitrelay widget stop`;
}

// ---- start at login ----

const RUN = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run';
const xml = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const loginFile = () => (process.platform === 'darwin'
  ? path.join(home(), 'Library', 'LaunchAgents', 'com.wasiaxis.limitrelay.plist')
  : path.join(process.env.XDG_CONFIG_HOME || path.join(home(), '.config'), 'autostart', 'limitrelay.desktop'));

export function isLogin() {
  if (process.platform === 'win32') return spawnSync('reg', ['query', RUN, '/v', 'LimitRelay'], { windowsHide: true }).status === 0;
  return existsSync(loginFile());
}

export function login(on = true) {
  if (process.platform === 'win32') {
    const r = spawnSync('reg', on ? ['add', RUN, '/v', 'LimitRelay', '/t', 'REG_SZ', '/d', `"${process.execPath}" "${cli}" widget start`, '/f'] : ['delete', RUN, '/v', 'LimitRelay', '/f'], { windowsHide: true });
    return r.status === 0 ? (on ? 'The widget starts at every login.' : 'The widget no longer starts at login.') : (on ? 'Could not add it to login.' : null);
  }
  const file = loginFile();
  if (!on) {
    if (!existsSync(file)) return null;
    rmSync(file);
    return 'The widget no longer starts at login.';
  }
  mkdirSync(path.dirname(file), { recursive: true });
  const [exe, args] = [process.execPath, [cli, 'widget', 'start']];
  writeFileSync(file, process.platform === 'darwin'
    ? `<?xml version="1.0" encoding="UTF-8"?>\n<plist version="1.0"><dict><key>Label</key><string>com.wasiaxis.limitrelay</string><key>RunAtLoad</key><true/><key>AbandonProcessGroup</key><true/><key>ProgramArguments</key><array>${[exe, ...args].map((a) => `<string>${xml(a)}</string>`).join('')}</array></dict></plist>\n`
    : `[Desktop Entry]\nType=Application\nName=LimitRelay\nExec=${[exe, ...args].map((a) => `"${a}"`).join(' ')}\nX-GNOME-Autostart-enabled=true\n`);
  return 'The widget starts at every login.';
}

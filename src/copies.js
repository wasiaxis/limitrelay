// Other copies of LimitRelay on this computer, whatever installed them, and how to keep just one.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, realpathSync, rmSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { home } from './core.js';

const mine = fileURLToPath(new URL('..', import.meta.url));
const slashes = (p) => p.replace(/\\/g, '/').replace(/\/+$/, '');
const real = (p) => {
  try { return slashes(realpathSync(p)); } catch { return slashes(p); }
};

/** The script a launcher in PATH ends up running. */
function behind(file) {
  const at = real(file);
  if (at.endsWith('/bin/limitrelay.js')) return at;
  const dir = path.dirname(file);
  // npm on Windows keeps the package beside its .cmd; the PowerShell command keeps it beside its bin folder
  for (const near of [path.join(dir, 'node_modules', 'limitrelay'), path.join(dir, '..', 'current'), path.join(dir, '..', 'app')]) {
    const script = path.join(near, 'bin', 'limitrelay.js');
    if (existsSync(script)) return real(script);
  }
  try {
    if (statSync(file).size > 4096) return at;
    const named = readFileSync(file, 'utf8').match(/"([^"%$]*limitrelay\.js)"/);
    return named ? real(named[1]) : at;
  } catch { return at; }
}

/** Which tool a copy came from, told by where it is. */
export function kindOf(root, launcher = '', dpkg = '/var/lib/dpkg/info/limitrelay.list') {
  const at = `${slashes(root)}/ ${slashes(launcher)}`;
  if (/\/Cellar\//.test(at)) return 'Homebrew';
  if (/\/scoop\//i.test(at)) return 'Scoop';
  if (/\/pnpm\//i.test(at)) return 'pnpm';
  if (/\/\.bun\//.test(at)) return 'Bun';
  if (/\/\.?yarn\//i.test(at)) return 'Yarn';
  if (/\/AppData\/Local\/Programs\/LimitRelay\//i.test(at)) return 'the Windows setup';
  if (/\/AppData\/Local\/limitrelay\/current\//i.test(at)) return 'the PowerShell command';
  if (/\/\.local\/share\/limitrelay\/app\//.test(at)) return 'the Linux setup';
  if (/\/\.local\/share\/limitrelay\/current\//.test(at)) return 'the install script';
  if (/\/node_modules\/limitrelay\//.test(at)) return 'npm';
  // our .deb and .rpm both install here; dpkg keeps a list of what it put in
  if (slashes(root) === '/usr/lib/limitrelay') return existsSync(dpkg) ? 'the .deb package' : 'the .rpm package';
  if (existsSync(path.join(root, '.git'))) return 'a source checkout';
  return 'another tool';
}

/** Every other copy: { kind, root, launcher }. */
export function others({ here = mine, dirs = (process.env.PATH || '').split(path.delimiter) } = {}) {
  const found = new Map();
  const own = real(here).toLowerCase();
  const look = (launcher) => {
    if (!existsSync(launcher)) return;
    const root = slashes(path.dirname(path.dirname(behind(launcher))));
    const key = root.toLowerCase();
    // npx and a project's own node_modules/.bin come and go: not installs
    if (key === own || found.has(key) || /\/_npx\/|\/node_modules\/\.bin\//.test(`${slashes(launcher)}/`)) return;
    const kind = kindOf(root, launcher);
    // a Scoop or Windows launcher that only leads back here
    if (kind === 'Scoop' && /\/scoop\//i.test(own)) return;
    found.set(key, { kind, root, launcher });
  };
  for (const dir of dirs.filter(Boolean)) {
    look(path.join(dir, process.platform === 'win32' ? 'limitrelay.cmd' : 'limitrelay'));
  }
  // the setups need not be in PATH
  for (const file of process.platform === 'win32'
    ? [path.join(process.env.LOCALAPPDATA || '', 'Programs', 'LimitRelay', 'app', 'bin', 'limitrelay.js')]
    : ['app', 'current'].map((d) => path.join(home(), '.local', 'share', 'limitrelay', d, 'bin', 'limitrelay.js'))) look(file);
  return [...found.values()];
}

const COMMANDS = {
  Homebrew: ['brew', 'uninstall', 'limitrelay'],
  Scoop: ['scoop', 'uninstall', 'limitrelay'],
  pnpm: ['pnpm', 'remove', '-g', 'limitrelay'],
  Bun: ['bun', 'remove', '-g', 'limitrelay'],
  Yarn: ['yarn', 'global', 'remove', 'limitrelay'],
  npm: ['npm', 'uninstall', '-g', 'limitrelay'],
};
// folders our own scripts made, safe to delete
const FOLDERS = ['the PowerShell command', 'the Linux setup', 'the install script'];

// these need the administrator, so they are only ever named, never run
const BY_HAND = { 'the .deb package': 'sudo apt remove limitrelay', 'the .rpm package': 'sudo dnf remove limitrelay' };

/** How to remove it by hand. */
export const howTo = (copy) => COMMANDS[copy.kind]?.join(' ') ?? BY_HAND[copy.kind]
  ?? (copy.kind === 'the Windows setup' ? 'Windows Settings, Apps, LimitRelay, Uninstall' : `delete ${copy.root}`);

/** Remove one copy. True when it is gone. A source checkout, or one nobody knows, is left alone. */
export function remove(copy, run = (cmd, args) => spawnSync(cmd, args, { stdio: 'ignore', shell: process.platform === 'win32', timeout: 180000 })) {
  const command = COMMANDS[copy.kind];
  if (command) run(command[0], command.slice(1));
  else if (FOLDERS.includes(copy.kind)) {
    rmSync(copy.root, { recursive: true, force: true });
    // its launcher, unless this copy has since taken that name over
    if (!copy.launcher.startsWith(copy.root) && existsSync(copy.launcher) && slashes(behind(copy.launcher)).startsWith(`${copy.root}/`)) rmSync(copy.launcher, { force: true });
  } else return false;
  return !existsSync(path.join(copy.root, 'bin', 'limitrelay.js'));
}

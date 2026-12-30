// The cloud drives that this computer keeps as folders: a file put there goes up by itself, with the drive's own program.
import { constants, copyFileSync, existsSync, mkdirSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { home } from './core.js';

const NAMES = [[/^GoogleDrive/i, 'Google Drive'], [/^OneDrive/i, 'OneDrive'], [/^Dropbox/i, 'Dropbox'], [/^Box/i, 'Box']];
const inside = (at) => { try { return readdirSync(at, { withFileTypes: true }).filter((d) => d.isDirectory() || d.isSymbolicLink()).map((d) => d.name); } catch { return []; } };
/** The drives here: [{ id, name, at }]. */
export function drives(platform = process.platform, env = process.env) {
  const all = [], add = (name, at) => { if (at && existsSync(at) && !all.some((d) => d.at === at)) all.push({ id: String(all.length), name, at }); };
  const mine = (at) => inside(at).filter((n) => !/^\.|shared|computers/i.test(n))[0]; // “My Drive”, in the language of the person
  if (platform === 'darwin') {
    const at = path.join(home(), 'Library', 'CloudStorage');
    for (const d of inside(at)) { const name = NAMES.find(([re]) => re.test(d))?.[1]; if (name) add(name, name === 'Google Drive' ? path.join(at, d, existsSync(path.join(at, d, 'My Drive')) ? 'My Drive' : mine(path.join(at, d)) ?? '') : path.join(at, d)); }
    add('iCloud Drive', path.join(home(), 'Library', 'Mobile Documents', 'com~apple~CloudDocs'));
  }
  if (platform === 'win32') { for (const l of 'GHIJ') add('Google Drive', `${l}:\\My Drive`); add('OneDrive', env.OneDrive); }
  add('Dropbox', path.join(home(), 'Dropbox')); add('Google Drive', path.join(home(), 'Google Drive', 'My Drive'));
  return all;
}
/** Puts a copy into the folder LimitRelay of a drive. Nothing that is there is written over. Returns its name there. */
export function keep(file, id, all = drives()) {
  const d = all.find((x) => x.id === String(id)); if (!d) throw Object.assign(new Error('This drive is not on the computer any more.'), { code: 404 });
  const to = path.join(d.at, 'LimitRelay'), { name, ext } = path.parse(file); mkdirSync(to, { recursive: true });
  for (let n = 1; n < 1000; n++) {
    const as = n === 1 ? name + ext : `${name} (${n})${ext}`;
    try { copyFileSync(file, path.join(to, as), constants.COPYFILE_EXCL); return { name: as, drive: d.name }; } catch (e) { if (e.code === 'EEXIST') continue; throw Object.assign(new Error(e.code === 'EPERM' || e.code === 'EACCES' ? `The computer did not let LimitRelay write to ${d.name}.` : `${d.name} did not take the file.`), { code: 409 }); }
  }
  throw new Error('There are too many files of this name.');
}

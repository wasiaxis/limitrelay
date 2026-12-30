// The part for supporters: the full phone app. It is not in this repository. A supporter gets it as one signed file and
// puts it in with `limitrelay supporter <file>`; it lives beside the settings and uses the program that is installed here.
import { createPublicKey, verify } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, readlinkSync, renameSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { readJson, stateDir } from './core.js';
import { PUBLIC, supporter } from './features.js';
import { VERSION } from './updates.js';

/** The folder of this program, wherever it is installed. */
export const base = fileURLToPath(new URL('../', import.meta.url));
const dir = () => path.join(stateDir(), 'plus');
const minor = (v) => String(v).split('.').slice(0, 2).join('.');

/** Where it is on this computer: beside the source when we work on it, else what was put in. Null when it is not here. */
export function where() {
  const own = path.join(base, 'plus');
  if (existsSync(path.join(own, 'remote.js'))) return own;
  const app = path.join(dir(), 'app');
  return existsSync(path.join(app, 'remote.js')) && minor(readJson(path.join(app, 'plus.json'), {}).version) === minor(VERSION) ? app : null;
}
/** The phone app for supporters, or null: then the simple one is used. */
export const plus = () => part('remote.js');
/** One of its files, for a supporter; null when it is not here. */
export async function part(name) {
  const at = supporter() && where();
  if (!at || !existsSync(path.join(at, name))) return null;
  if (at.startsWith(dir())) { // it asks for ../src, which has to be the program that runs now, also after an update
    const link = path.join(dir(), 'src'), to = path.join(base, 'src');
    let is = ''; try { is = path.resolve(dir(), readlinkSync(link)); } catch { /* not there yet */ }
    if (is !== to) { rmSync(link, { force: true, recursive: false }); symlinkSync(to, link, 'junction'); }
  }
  return import(pathToFileURL(path.join(at, name)).href);
}
/** Says what to do about a supporter who has the key but not the file for this version. */
export const missing = (id) => (!supporter() ? '' : !where() ? `You have a supporter key, but not the phone app for ${minor(VERSION)}. Ask us for the file, then: limitrelay supporter <file>`
  : id === 'pc' && !withPcs() ? 'Your key is in, but the app file here is an older one, from before this feature. Ask us for the new file, then: limitrelay supporter <file>' : '');
/** The app file here is new enough to use other computers. */
export const withPcs = () => Boolean(where() && existsSync(path.join(where(), 'far.js')));

/** What the file is called that goes with this version. */
export const fileName = () => `limitrelay-plus-${minor(VERSION)}.lrp`;
/** Looks for that file where downloads and copied files land, and puts it in. The version, or null when there is none that fits. */
export function bring(folders = [path.join(homedir(), 'Downloads'), path.join(homedir(), 'Desktop'), ...(process.env.OneDrive ? [path.join(process.env.OneDrive, 'Desktop')] : [])], pub = PUBLIC) {
  const found = folders.flatMap((at) => { try { return readdirSync(at).filter((f) => /^limitrelay-plus.*\.lrp$/i.test(f)).map((f) => path.join(at, f)); } catch { return []; } })
    .map((f) => { try { return [f, statSync(f).mtimeMs]; } catch { return [f, 0]; } }).sort((a, b) => b[1] - a[1]);
  for (const [f] of found) { try { return putIn(f, pub); } catch { /* for another version, or not ours */ } }
  return null;
}

/** Puts in the file a supporter got from us. Only what we signed is taken. `pub` is given only by the tests. */
export function putIn(file, pub = PUBLIC) {
  const data = readFileSync(file), a = data.indexOf(10), b = data.indexOf(10, a + 1), body = data.subarray(b + 1);
  if (data.subarray(0, a).toString() !== 'LimitRelay Plus 1' || !verify(null, body, createPublicKey({ key: Buffer.from(pub, 'base64url'), format: 'der', type: 'spki' }), Buffer.from(data.subarray(a + 1, b).toString(), 'base64url'))) throw new Error('This file is not from LimitRelay, or it was changed on the way.');
  const { version, files } = JSON.parse(gunzipSync(body).toString('utf8'));
  if (minor(version) !== minor(VERSION)) throw new Error(`This file is for LimitRelay ${minor(version)}; here is ${VERSION}. ${minor(version) > minor(VERSION) ? 'Update first: limitrelay update' : 'Ask us for the new one.'}`);
  const app = path.join(dir(), 'app'), next = `${app}.new`;
  rmSync(next, { recursive: true, force: true }); mkdirSync(next, { recursive: true, mode: 0o700 });
  for (const [name, text] of Object.entries(files)) { if (!/^[\w-]+\.\w+$/.test(name)) throw new Error('This file is not as it should be.'); writeFileSync(path.join(next, name), text); }
  writeFileSync(path.join(next, 'plus.json'), JSON.stringify({ version }));
  rmSync(app, { recursive: true, force: true }); renameSync(next, app);
  return version;
}

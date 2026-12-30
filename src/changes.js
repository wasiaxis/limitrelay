// What was changed in the folder of a chat: every file with its lines, one file put back, a commit, and a pull request.
// Nothing is committed or sent by itself: each of these is a button or a command of yours, and says where it goes.
import { execFile } from 'node:child_process';
import { lstatSync, readFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import * as checkpoint from './checkpoint.js';
import { which } from './core.js';

const MOST = 500, LONG = 400000;
const clean = (t) => String(t ?? '').replace(/(\w+:\/\/)[^\s/@]+@/g, '$1').replace(/\b(gh[pousr]_|github_pat_)\w+/g, '[secret removed]');
const run = (exe, args, cwd, { input, timeout = 20000, ok = [0] } = {}) => new Promise((done, fail) => {
  const c = execFile(exe, args, { cwd, encoding: 'utf8', timeout, maxBuffer: 1 << 27, windowsHide: true, env: { ...process.env, GIT_OPTIONAL_LOCKS: '0', GIT_TERMINAL_PROMPT: '0', GIT_LITERAL_PATHSPECS: '1', GH_PROMPT_DISABLED: '1', NO_COLOR: '1', LC_ALL: 'C' } }, (e, out, err) => {
    if (!e || ok.includes(e.code)) return done(out);
    fail(new Error(e.killed ? 'It took too long. Try it in a terminal.' : clean(err || out || e.message).trim().split('\n').slice(-6).join('\n').slice(0, 600)));
  });
  c.stdin?.on('error', () => {}); c.stdin?.end(input ?? '');
});
const git = (cwd, args, more) => run('git', ['-c', 'core.quotepath=off', '-c', 'core.fsmonitor=false', ...args], cwd, more);
const quiet = async (cwd, args, more) => { try { return (await git(cwd, args, more)).trim(); } catch { return ''; } };
const PLAIN = ['--no-ext-diff', '--no-textconv', '--no-color', '--no-renames'];

/** Files that should hardly ever leave a computer, and words in new lines that look like a key. */
const SECRET = /(^|\/)(\.env(\.(?!example|sample|template|dist)[\w-]+)?|\.npmrc|\.netrc|\.pypirc|id_(rsa|dsa|ecdsa|ed25519)|credentials(\.json)?|service-account[\w-]*\.json|[^/]+\.(pem|p12|pfx|key|keystore|jks))$/i;
const KEYISH = /-----BEGIN [A-Z ]*PRIVATE KEY|\bAKIA[0-9A-Z]{16}\b|\bgh[pousr]_\w{30,}|\bgithub_pat_\w{40,}|\bsk-[\w-]{24,}|\bxox[abprs]-[\w-]{12,}|\bAIza[\w-]{30,}/;

async function place(cwd) {
  const root = cwd && await quiet(cwd, ['rev-parse', '--show-toplevel']); if (!root) return null;
  const [branch, head, ref, remotes] = await Promise.all([quiet(root, ['symbolic-ref', '--short', '-q', 'HEAD']), quiet(root, ['rev-parse', '-q', '--verify', 'HEAD']), quiet(root, ['symbolic-ref', '-q', '--short', 'refs/remotes/origin/HEAD']), quiet(root, ['remote'])]);
  const all = remotes.split('\n').filter(Boolean), remote = (branch && await quiet(root, ['config', `branch.${branch}.remote`])) || (all.includes('origin') ? 'origin' : all[0] ?? '');
  let base = ref; if (!base) for (const b of [...(remote ? [`${remote}/main`, `${remote}/master`] : []), 'main', 'master']) if (await quiet(root, ['rev-parse', '-q', '--verify', `${b}^{commit}`])) { base = b; break; }
  const short = remote && base.startsWith(`${remote}/`) ? base.slice(remote.length + 1) : base;
  return { root, branch, head, base, main: short, remote: all.includes(remote) ? remote : '' };
}
const NAMES = { A: 'new', M: 'changed', D: 'gone', T: 'changed', U: 'clash' };
function fresh(root, file) {
  try { const s = lstatSync(path.join(root, file)); if (!s.isFile() || s.size > 2e6) return { plus: 0, minus: 0, large: s.isFile() }; const b = readFileSync(path.join(root, file)); if (b.subarray(0, 8000).includes(0)) return { plus: 0, minus: 0, binary: true }; const t = b.toString('utf8'); return { plus: t ? t.split('\n').length - (t.endsWith('\n') ? 1 : 0) : 0, minus: 0, ...(KEYISH.test(t) ? { secret: true } : {}) }; } catch { return { plus: 0, minus: 0 }; }
}
async function from(p, scope) {
  const none = async () => (await git(p.root, ['hash-object', '-t', 'tree', '--stdin'])).trim(); // an empty tree, for a folder without a commit yet
  return !p.head ? none() : scope === 'branch' && p.base ? (await quiet(p.root, ['merge-base', p.base, 'HEAD'])) || p.head : p.head;
}
/** Every changed file: `now` is what is not committed, `branch` all since it left the main branch. */
export async function look(cwd, scope = 'now', mine = []) {
  const p = await place(cwd); if (!p) return { git: false, files: [] };
  const at = await from(p, scope), [status, counts, others, ahead] = await Promise.all([git(p.root, ['diff', '--name-status', '-z', ...PLAIN, at]), git(p.root, ['diff', '--numstat', '-z', ...PLAIN, at]), git(p.root, ['ls-files', '--others', '--exclude-standard', '-z', '--full-name']), p.base && p.head ? quiet(p.root, ['rev-list', '--count', `${p.base}..HEAD`]) : '']);
  const by = new Map(counts.split('\0').filter(Boolean).map((l) => { const [a, b, ...f] = l.split('\t'); return [f.join('\t'), a === '-' ? { plus: 0, minus: 0, binary: true } : { plus: Number(a), minus: Number(b) }]; }));
  const s = status.split('\0'), all = []; for (let i = 0; i + 1 < s.length; i += 2) all.push({ file: s[i + 1], is: NAMES[s[i][0]] ?? 'changed', ...(by.get(s[i + 1]) ?? { plus: 0, minus: 0 }) });
  const had = new Set(all.map((f) => f.file)), new_ = others.split('\0').filter((f) => f && !f.endsWith('/') && !had.has(f)), more = Math.max(0, all.length + new_.length - MOST);
  all.push(...new_.slice(0, Math.max(0, MOST - all.length)).map((file) => ({ file, is: 'new', loose: true, ...fresh(p.root, file) })));
  const did = new Set(mine.map((f) => path.relative(p.root, path.resolve(cwd, f)).split(path.sep).join('/')));
  const files = all.slice(0, MOST).map((f) => ({ ...f, ...(did.has(f.file) ? { mine: true } : {}), ...(SECRET.test(f.file) ? { secret: true } : {}) })).sort((a, b) => Number(Boolean(b.mine)) - Number(Boolean(a.mine)) || (a.file < b.file ? -1 : 1));
  return { git: true, scope, folder: path.basename(p.root), branch: p.branch, main: p.main, ahead: Number(ahead) || 0, remote: Boolean(p.remote), files, more, plus: files.reduce((n, f) => n + f.plus, 0), minus: files.reduce((n, f) => n + f.minus, 0) };
}
const found = async (cwd, scope, file) => { const d = await look(cwd, scope), f = d.files.find((x) => x.file === file); if (!f) throw new Error('This file is not changed any more. Look again.'); return f; };
/** The lines of one file: [' ' | '+' | '-' | '@', words, old number, new number]. Only of a file that is in the list. */
export async function lines(cwd, scope, file) {
  const p = await place(cwd); if (!p) throw new Error('This folder is not under git.');
  const f = await found(cwd, scope, file); if (f.binary || f.large) return { file, lines: [], note: f.large ? 'This file is too large to show.' : 'Not text, so there are no lines to show.' };
  const nul = process.platform === 'win32' ? 'NUL' : '/dev/null';
  const out = f.loose ? await git(p.root, ['diff', '--no-index', ...PLAIN, '--', nul, file], { ok: [0, 1] }) : await git(p.root, ['diff', ...PLAIN, await from(p, scope), '--', file]);
  return { file, ...parsed(out) };
}
export function parsed(out) {
  const all = []; let a = 0, b = 0, on = false;
  for (const l of out.slice(0, LONG).split('\n')) {
    const h = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@ ?(.*)/.exec(l); if (h) { a = Number(h[1]); b = Number(h[2]); on = true; all.push(['@', h[3]]); continue; }
    if (!on || !l) continue; const k = l[0], t = l.slice(1, 2001).replace(/\r$/, '');
    if (k === '+') all.push(['+', t, 0, b++]); else if (k === '-') all.push(['-', t, a++, 0]); else if (k === ' ') all.push([' ', t, a++, b++]);
  }
  return { lines: all, ...(out.length > LONG ? { note: 'Only the first part is shown.' } : {}) };
}

/** One file as it was at the last commit. The files are saved first, so that this can be taken back. */
export async function undo(cwd, file) {
  const p = await place(cwd); if (!p?.head) throw new Error('There is no commit to go back to.');
  const f = await found(cwd, 'now', file), id = checkpoint.save(p.root, `before undoing ${file}`.replace(/[\r\n\t]/g, ' '), 20000);
  if (!id) throw new Error('The files could not be saved first, so nothing was changed.');
  if (f.is !== 'gone' && !await quiet(p.root, ['rev-parse', '-q', '--verify', `refs/limitrelay/${id}:${file}`])) throw new Error('This file is too large to be saved first, so nothing was changed.');
  if (f.is === 'new') { if (!f.loose) await git(p.root, ['rm', '--cached', '-q', '-f', '--', file]); rmSync(path.join(p.root, file)); } else await git(p.root, ['restore', '--source=HEAD', '--staged', '--worktree', '--', file]);
  return { id, was: f.is };
}
export async function back(cwd, file, id) {
  const p = await place(cwd); if (!p || !/^[\d-]{5,40}$/.test(id ?? '') || typeof file !== 'string') throw new Error('This cannot be brought back.');
  if (await quiet(p.root, ['rev-parse', '-q', '--verify', `refs/limitrelay/${id}:${file}`])) await git(p.root, ['restore', `--source=refs/limitrelay/${id}`, '--worktree', '--', file]); else rmSync(path.join(p.root, file), { force: true }); // it had been deleted
}

// ---- commit and pull request ----
/** Where a remote's address leads, without any name or key in it. */
export function repoOf(url) {
  const m = /^(?:[\w+]+:\/\/)?(?:[^@/\s]*@)?([\w.-]+)(?::\d+(?=\/))?[:/]\/?(.+?)(?:\.git)?\/?$/.exec(String(url).trim()); return m && /^[\w.~/-]+\/[\w.-]+$/.test(m[2]) && !/^[a-z]$/i.test(m[1]) ? { host: m[1].toLowerCase(), repo: m[2] } : null;
}
const link = (at, base, branch) => { const [a, b] = [base, branch].map((x) => x.split('/').map(encodeURIComponent).join('/')); return !at ? '' : at.host === 'github.com' ? `https://${at.host}/${at.repo}/compare/${a}...${b}?expand=1` : /gitlab/.test(at.host) ? `https://${at.host}/${at.repo}/-/merge_requests/new?merge_request%5Bsource_branch%5D=${encodeURIComponent(branch)}` : ''; };
/** What the online home of this folder is, whether everybody can see it, and whether this branch has a pull request. */
export async function forge(cwd) {
  const p = await place(cwd); if (!p) return {}; const at = p.remote ? repoOf(await quiet(p.root, ['remote', 'get-url', '--push', p.remote])) : null, gh = which('gh');
  const out = { remote: Boolean(p.remote), host: at?.host ?? '', repo: at?.repo ?? '', base: p.main, gh: Boolean(gh), signed: false };
  if (!at || !gh || !/github/.test(at.host)) return out;
  const say = (args) => run(gh, args, p.root, { timeout: 12000 }).then((t) => JSON.parse(t), () => null), full = `${at.host}/${at.repo}`;
  const [r, pr] = await Promise.all([say(['repo', 'view', full, '--json', 'visibility,defaultBranchRef']), p.branch && p.branch !== p.main ? say(['pr', 'view', p.branch, '-R', full, '--json', 'url,number,state,title']) : null]);
  return { ...out, signed: Boolean(r), public: r ? r.visibility === 'PUBLIC' : null, base: r?.defaultBranchRef?.name || p.main, pr: pr?.state === 'OPEN' ? { url: pr.url, number: pr.number, title: pr.title } : null };
}
const busy = new Set();
/** Commits the chosen files, and with `pr` sends the branch and opens a pull request. */
export async function publish(cwd, { files = [], title = '', body = '', branch = '', draft = false, pr = false, sure = false }) {
  const p = await place(cwd); if (!p) throw new Error('This folder is not under git.'); if (busy.has(p.root)) throw new Error('It is being done already.');
  busy.add(p.root);
  try {
    title = String(title).replace(/\s+/g, ' ').trim().slice(0, 200); body = String(body).trim().slice(0, 20000); branch = String(branch).trim();
    if (!Array.isArray(files)) throw new Error('No files were chosen.');
    const d = await look(cwd), picked = files.map((f) => d.files.find((x) => x.file === f)); if (picked.some((f) => !f)) throw new Error('The files changed in the meantime. Look again.');
    if (picked.some((f) => f.is === 'clash')) throw new Error('A merge is not finished here. Finish it first.');
    const risky = []; for (const f of picked) if (f.secret || (!f.loose && !f.binary && f.is !== 'gone' && (await lines(cwd, 'now', f.file)).lines.some(([k, t]) => k === '+' && KEYISH.test(t)))) risky.push(f.file);
    if (risky.length && !sure) return { risky };
    if ((picked.length || pr) && !title) throw new Error('Write a title first.'); if (!picked.length && !pr) throw new Error('Choose at least one file.');
    if (!p.branch) throw new Error('This folder is not on a branch. Choose one first.');
    const f = pr ? await forge(cwd) : null, on = branch || p.branch; if (pr && !p.remote) throw new Error('This folder has no online repository yet.');
    if (pr && on === f.base) throw new Error(`A pull request needs a branch of its own. Give it a name other than ${f.base}.`);
    if (on !== p.branch) { if (on.startsWith('-') || !await quiet(p.root, ['check-ref-format', '--branch', on])) throw new Error('This cannot be the name of a branch.'); if (await quiet(p.root, ['rev-parse', '-q', '--verify', `refs/heads/${on}`])) throw new Error(`There is a branch called ${on} already. Choose another name.`); await git(p.root, ['switch', '-q', '-c', on]); }
    if (picked.length) {
      const names = picked.map((x) => x.file);
      try { await git(p.root, ['add', '-A', '--', ...names]); await git(p.root, ['commit', '-q', '--only', '-F', '-', '--', ...names], { input: `${title}${body ? `\n\n${body}` : ''}\n`, timeout: 180000 }); } catch (e) { if (on !== p.branch) { await quiet(p.root, ['switch', '-q', p.branch]); await quiet(p.root, ['branch', '-q', '-d', on]); } throw new Error(`Not committed. ${e.message}`); }
    }
    const commit = await quiet(p.root, ['rev-parse', '--short', 'HEAD']); if (!pr) return { ok: true, commit, branch: on };
    if (!Number(await quiet(p.root, ['rev-list', '--count', `${p.base || p.head}..HEAD`]))) throw new Error('There is nothing on this branch to send yet.');
    try { await git(p.root, ['push', '-q', '-u', p.remote, `HEAD:refs/heads/${on}`], { timeout: 180000 }); } catch (e) { throw new Error(`Committed on this computer, on the branch ${on}, but not sent. ${e.message}`); }
    if (f.pr && on === p.branch) return { ok: true, commit, branch: on, url: f.pr.url, number: f.pr.number, added: true };
    const at = repoOf(await quiet(p.root, ['remote', 'get-url', '--push', p.remote])), web = link(at, f.base, on);
    if (!f.signed) return { ok: true, commit, branch: on, url: web, half: true };
    try { const said = await run(which('gh'), ['pr', 'create', '-R', `${at.host}/${at.repo}`, '--head', on, '--base', f.base, '--title', title, '--body-file', '-', ...(draft ? ['--draft'] : [])], p.root, { input: body, timeout: 60000 }); const url = /https:\/\/\S+\/pull\/(\d+)/.exec(said); return { ok: true, commit, branch: on, url: url?.[0] ?? web, number: Number(url?.[1]) || 0 }; } catch (e) { return { ok: true, commit, branch: on, url: web, half: true, why: e.message }; }
  } finally { busy.delete(p.root); }
}

/** What the window and the phone ask. `mine()` gives the files this chat wrote, by its own record. */
export async function seen(cwd, q, mine) {
  const scope = q.get('scope') === 'branch' ? 'branch' : 'now';
  if (q.get('file')) return lines(cwd, scope, q.get('file')); if (q.has('forge')) return forge(cwd);
  if (q.has('brief')) { const { git: g, files, plus, minus, more } = await look(cwd); return { git: g, count: files.length + (more || 0), plus, minus }; }
  return look(cwd, scope, await Promise.resolve(mine?.()).catch(() => []) ?? []);
}
export async function acted(cwd, b) {
  if (b.do === 'undo') return undo(cwd, String(b.file)); if (b.do === 'back') { await back(cwd, b.file, b.id); return { ok: true }; }
  if (b.do === 'commit' || b.do === 'pr') return publish(cwd, { ...b, pr: b.do === 'pr' }); throw new Error('This cannot be done here.');
}

/** `lmr changes`: the list, one file, or a commit or pull request after a question. */
export async function command(args, { ask }) {
  const opt = (k) => args.find((w) => w.startsWith(`--${k}=`))?.slice(k.length + 3), said = args.filter((w) => !w.startsWith('--')), cwd = process.cwd(), color = (n, t) => (process.stdout.isTTY && !process.env.NO_COLOR ? `\x1b[${n}m${t}\x1b[0m` : t), plain = (t) => t.replace(/[\x00-\x08\x0b-\x1f\x7f-\x9f]/g, '');
  const scope = args.includes('--branch') || !await look(cwd).then((x) => x.files.length) ? 'branch' : 'now', d = await look(cwd, scope); if (!d.git) throw new Error('This folder is not under git.');
  if (['commit', 'pr'].includes(said[0])) {
    const pr = said[0] === 'pr', now_ = await look(cwd), files = now_.files.filter((f) => !f.secret), left = now_.files.length - files.length, title = said.slice(1).join(' '); if (!title) throw new Error(`use: limitrelay changes ${said[0]} "what was done"`);
    const f = pr ? await forge(cwd) : {}, branch = opt('to') ?? (pr && d.branch === f.base ? named(title) : ''), on = branch || d.branch;
    console.log(`${files.map((x) => `  ${plain(x.file)}`).join('\n')}${left ? `\n${left} left out: ${left > 1 ? 'they look' : 'it looks'} like keys or passwords.` : ''}\n`);
    if (!process.stdin.isTTY || !/^y(es)?$/i.test((await ask(pr ? `Commit ${files.length} files, send the branch ${on} to ${f.repo || 'the online repository'}${f.public ? ' (everybody can see it)' : ''} and open a pull request? [y/N] ` : `Commit ${files.length} files on ${on}? [y/N] `) ?? '').trim())) return console.log('Nothing was done.');
    const r = await publish(cwd, { files: files.map((x) => x.file), title, branch, pr, draft: args.includes('--draft') }); if (r.risky) throw new Error(`These hold something like a key or a password, so nothing was done: ${r.risky.join(', ')}`);
    return console.log(!pr ? `Committed ${r.commit} on ${r.branch}.` : r.half ? `The branch ${r.branch} was sent.${r.url ? ` Open the pull request here: ${r.url}` : ''}${r.why ? `\n${r.why}` : ''}` : `Pull request: ${r.url}`);
  }
  if (said[0]) { const f = d.files.find((x) => x.file === said[0]) ?? d.files.find((x) => x.file.endsWith(`/${said[0]}`)); if (!f) throw new Error(`${said[0]} is not changed.`); const r = await lines(cwd, scope, f.file); return console.log([f.file, ...r.lines.map(([k, t]) => (k === '@' ? color(36, `… ${plain(t)}`) : color(k === '+' ? 32 : k === '-' ? 31 : 0, `${k} ${plain(t)}`))), ...(r.note ? [r.note] : [])].join('\n')); }
  if (!d.files.length) return console.log('Nothing is changed here.');
  console.log(`${d.folder} · ${d.branch || 'no branch'} · ${scope === 'now' ? 'not committed yet' : `since ${d.main}`}\n\n${d.files.map((f) => `  ${{ new: 'new    ', gone: 'deleted', clash: 'clash  ', changed: 'changed' }[f.is]}  ${color(32, `+${f.plus}`.padStart(6))} ${color(31, `-${f.minus}`.padEnd(6))} ${plain(f.file)}`).join('\n')}${d.more ? `\n  and ${d.more} more` : ''}\n\nlmr changes <file> shows its lines.`);
}
/** A branch name out of a title. */
export const named = (title) => String(title).toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48).replace(/-+$/, '') || `work-${new Date().toISOString().slice(0, 10)}`;

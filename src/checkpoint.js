// A snapshot of a git folder before another AI touches it. It is kept under refs/limitrelay, never pushed,
// and made with a throwaway index, so your branch, staging area and files are left exactly as they were.
import { execFileSync } from 'node:child_process';
import { copyFileSync, lstatSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const git = (cwd, args, env, { input, timeout = 60000 } = {}) => execFileSync('git', args, { cwd, encoding: 'utf8', input, stdio: [input === undefined ? 'ignore' : 'pipe', 'pipe', 'ignore'], timeout, maxBuffer: 1 << 28, env: { ...process.env, ...env } }).trim();
const BIG = 20e6, ALL = 200e6; // a new file larger than this, such as a video, is left out, and so is what goes over the total
const quiet = (cwd, args) => { try { return git(cwd, args); } catch { return null; } };
const PREFIX = 'refs/limitrelay/';
let count = 0;

/** Returns the checkpoint's id, or null when this is not a git folder, nothing has changed, or it took longer than `within` milliseconds. */
export function save(cwd, label = 'manual', within = 120000) {
  const end = Date.now() + within, left = () => ({ timeout: Math.max(1, end - Date.now()) });
  const root = quiet(cwd, ['rev-parse', '--show-toplevel']);
  if (!root || quiet(root, ['status', '--porcelain']) === '') return null;
  const index = path.join(tmpdir(), `limitrelay-index-${process.pid}-${Date.now()}-${count++}`);
  const env = { GIT_INDEX_FILE: index, GIT_AUTHOR_NAME: 'LimitRelay', GIT_AUTHOR_EMAIL: 'checkpoint@limitrelay.invalid', GIT_COMMITTER_NAME: 'LimitRelay', GIT_COMMITTER_EMAIL: 'checkpoint@limitrelay.invalid' };
  try {
    const head = quiet(root, ['rev-parse', '--verify', 'HEAD']);
    // a copy of the real index knows which files are unchanged, so that they are not all read again
    try { copyFileSync(path.resolve(root, git(root, ['rev-parse', '--git-path', 'index'])), index); } catch { if (head) git(root, ['read-tree', 'HEAD'], env, left()); }
    git(root, ['add', '-u'], env, left());
    let total = 0;
    const fresh = git(root, ['ls-files', '--others', '--exclude-standard', '-z'], env, left()).split('\0').filter((f) => {
      if (!f || f.endsWith('/')) return false;
      let size; try { size = lstatSync(path.join(root, f)).size; } catch { return false; }
      return size <= BIG && (total += size) <= ALL;
    });
    if (fresh.length) git(root, ['update-index', '--add', '-z', '--stdin'], env, { ...left(), input: `${fresh.join('\0')}\0` });
    const tree = git(root, ['write-tree'], env, left());
    const commit = git(root, ['commit-tree', tree, ...(head ? ['-p', head] : []), '-m', label], env);
    const id = `${new Date().toISOString().replace(/[-:T.Z]/g, '').slice(0, 17)}-${count}`;
    git(root, ['update-ref', PREFIX + id, commit]);
    for (const old of list(root).slice(20)) quiet(root, ['update-ref', '-d', PREFIX + old.id]);
    return id;
  } catch { return null; } finally { rmSync(index, { force: true }); }
}

/** Newest first. */
export function list(cwd) {
  const out = quiet(cwd, ['for-each-ref', '--sort=-refname', '--format=%(refname:lstrip=2)%09%(subject)', PREFIX]);
  return out ? out.split('\n').map((l) => { const [id, label] = l.split('\t'); return { id, label }; }) : [];
}

/** Puts the files back as they were. Saves the present state first, so this can be undone too. */
export function restore(cwd, id) {
  const root = quiet(cwd, ['rev-parse', '--show-toplevel']);
  if (!root || !list(root).some((c) => c.id === id)) throw new Error(`no checkpoint called ${id ?? ''}; see: limitrelay checkpoint`);
  const before = save(root, `before restoring ${id}`);
  git(root, ['restore', `--source=${PREFIX}${id}`, '--worktree', '--', ':/']);
  return `Files are back as they were at ${id}. Files created since then are still there.${before ? `\nTo undo this: limitrelay checkpoint restore ${before}` : ''}`;
}

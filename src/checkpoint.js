// A snapshot of a git folder before another AI touches it. It is kept under refs/limitrelay, never pushed,
// and made with a throwaway index, so your branch, staging area and files are left exactly as they were.
import { execFileSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const git = (cwd, args, env) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 60000, env: { ...process.env, ...env } }).trim();
const quiet = (cwd, args) => { try { return git(cwd, args); } catch { return null; } };
const PREFIX = 'refs/limitrelay/';
let count = 0;

/** Returns the checkpoint's id, or null when this is not a git folder or nothing has changed. */
export function save(cwd, label = 'manual') {
  const root = quiet(cwd, ['rev-parse', '--show-toplevel']);
  if (!root || quiet(root, ['status', '--porcelain']) === '') return null;
  const index = path.join(tmpdir(), `limitrelay-index-${process.pid}-${Date.now()}-${count++}`);
  const env = { GIT_INDEX_FILE: index, GIT_AUTHOR_NAME: 'LimitRelay', GIT_AUTHOR_EMAIL: 'checkpoint@limitrelay.invalid', GIT_COMMITTER_NAME: 'LimitRelay', GIT_COMMITTER_EMAIL: 'checkpoint@limitrelay.invalid' };
  try {
    const head = quiet(root, ['rev-parse', '--verify', 'HEAD']);
    if (head) git(root, ['read-tree', 'HEAD'], env);
    git(root, ['add', '-A'], env);
    const tree = git(root, ['write-tree'], env);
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

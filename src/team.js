// A team view without a server: each person writes their percentages to a folder the team already shares
// (a synced drive or a git checkout). No accounts, chats or file names are written.
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { rank } from './advice.js';
import { config, now, setConfig, unsetConfig } from './core.js';
import { meter, name } from './render.js';
import { header } from './ui.js';

const clean = (t, max) => String(t ?? '').replace(/[\x00-\x1f\x7f-\x9f]/g, '').slice(0, max); // others' files: no control codes
const mine = () => path.join(config().teamDir, `${config().teamName}.limitrelay.json`);

export function publish(rows) {
  const { teamDir, teamName } = config();
  if (!teamDir || !teamName || !existsSync(teamDir)) return false;
  const ais = rank(rows).map((x) => ({ name: name({ ...x.row, called: '' }), left: x.left }));
  writeFileSync(mine(), JSON.stringify({ who: teamName, t: Math.round(now()), ais }));
  return true;
}

export function show(t = now()) {
  const { teamDir } = config();
  if (!teamDir) return 'Not in a team yet: limitrelay team join <shared folder> <your name>';
  const people = (existsSync(teamDir) ? readdirSync(teamDir) : []).filter((f) => f.endsWith('.limitrelay.json')).flatMap((f) => {
    try {
      const full = path.join(teamDir, f);
      if (statSync(full).size > 20000) return [];
      const d = JSON.parse(readFileSync(full, 'utf8'));
      if (!Array.isArray(d.ais) || t - d.t > 86400) return [];
      return [`${clean(d.who, 24).padEnd(14)}${d.ais.slice(0, 8).map((a) => `${clean(a.name, 24)} ${Math.round(Number(a.left))}%`).join(' · ')}${t - d.t > 900 ? `  (${Math.round((t - d.t) / 60)} min old)` : ''}`];
    } catch { return []; }
  });
  return people.length ? [header('Team, percent left'), ...people.map((p) => (process.stdout.isTTY ? p.replace(/(\d+)%/g, (_, n) => `${meter(100 - Number(n), 8).join('')} ${n}%`) : p))].join('\n') : 'Nobody has shared a reading in the last day.';
}

export function join(dir, who, rows) {
  const person = String(who ?? '').replace(/[^\p{L}\p{N} _-]/gu, '').trim().slice(0, 24);
  if (!dir || !person) throw new Error('use: limitrelay team join <shared folder> <your name>');
  mkdirSync(path.resolve(dir), { recursive: true });
  setConfig({ teamDir: path.resolve(dir), teamName: person });
  publish(rows);
  return `Joined as ${person}. Your percentages are written to that folder when you use LimitRelay. Leave with: limitrelay team leave`;
}

export function leave() {
  if (config().teamDir) rmSync(mine(), { force: true });
  unsetConfig('teamDir');
  unsetConfig('teamName');
  return 'Left the team; your file was removed.';
}


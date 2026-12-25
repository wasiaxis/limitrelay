// Shows `limitrelay line` in the status bar; a click opens the full view in a terminal.
const vscode = require('vscode');
const { exec } = require('node:child_process');
const { readdirSync, readFileSync, statSync } = require('node:fs');
const { homedir } = require('node:os');
const path = require('node:path');

const folder = process.env.LIMITRELAY_HOME || path.join(homedir(), '.limitrelay');
const files = () => { try { return readdirSync(folder).filter((n) => /^(claude.*|rows|antigravity|copilot|accounts|profiles)\.json$/.test(n)); } catch { return []; } };
// changes whenever any window, project or terminal stores a new reading
const figures = () => files().map((n) => n + (statSync(path.join(folder, n), { throwIfNoEntry: false })?.mtimeMs ?? '')).join();
// the moment the next limit starts again
const next = () => files().flatMap((n) => {
  try {
    const saved = JSON.parse(readFileSync(path.join(folder, n), 'utf8'));
    return [saved, ...(saved.rows ?? [])].flatMap((r) => Object.values(r.windows ?? {}).map((w) => w.resets));
  } catch { return []; }
}).filter((at) => at > Date.now() / 1000).sort((a, b) => a - b)[0] ?? null;

exports.activate = (context) => {
  const item = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
  item.command = 'limitrelay.open';
  let seen = '';
  let turn = null;
  let at = 0;
  const refresh = () => { seen = figures(); turn = next(); at = Date.now(); exec('limitrelay line', { timeout: 20000, windowsHide: true }, (error, out) => {
    const text = out.trim();
    item.text = error ? '$(warning) LimitRelay' : `$(pulse) ${text.length > 60 ? `${text.slice(0, 59)}…` : text || 'LimitRelay'}`;
    item.tooltip = error ? 'Install it with: npm install -g limitrelay' : text.split(' · ').join('\n');
    item.show();
  }); };
  // at once when a reading is stored anywhere or a limit starts again, and every half minute
  const timer = setInterval(() => {
    if (figures() !== seen || (turn && Date.now() / 1000 > turn) || Date.now() - at >= 30000) refresh();
  }, 1000);
  refresh();
  context.subscriptions.push(item, { dispose: () => clearInterval(timer) }, ...[['open', 'limitrelay'], ['switch', 'limitrelay switch']].map(([id, words]) => vscode.commands.registerCommand(`limitrelay.${id}`, () => {
    const terminal = vscode.window.createTerminal('LimitRelay');
    terminal.show();
    terminal.sendText(words);
  })));
};

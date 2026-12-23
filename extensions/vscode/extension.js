// Shows `limitrelay line` in the status bar; a click opens the full view in a terminal.
const vscode = require('vscode');
const { exec } = require('node:child_process');

exports.activate = (context) => {
  const item = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
  item.command = 'limitrelay.open';
  const refresh = () => exec('limitrelay line', { timeout: 20000, windowsHide: true }, (error, out) => {
    const text = out.trim();
    item.text = error ? '$(warning) LimitRelay' : `$(pulse) ${text.length > 60 ? `${text.slice(0, 59)}…` : text || 'LimitRelay'}`;
    item.tooltip = error ? 'Install it with: npm install -g limitrelay' : text.split(' · ').join('\n');
    item.show();
  });
  const timer = setInterval(refresh, 60000);
  refresh();
  context.subscriptions.push(item, { dispose: () => clearInterval(timer) }, vscode.commands.registerCommand('limitrelay.open', () => {
    const terminal = vscode.window.createTerminal('LimitRelay');
    terminal.show();
    terminal.sendText('limitrelay');
  }));
};

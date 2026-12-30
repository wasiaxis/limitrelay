// "/lmr ..." typed in the chat box of any AI, or Ctrl+] then l: the terminal panel lends its screen to this, and the
// AI never sees the command. It costs no tokens, and works when the AI is out.
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { TOOLS } from './run.js';

const bin = fileURLToPath(new URL('../bin/limitrelay.js', import.meta.url));

/** The words of a line, with "quoted ones" kept together. */
export function words(line) {
  const all = [...line.matchAll(/(?:[^\s"']+|"([^"]*)"|'([^']*)')+/g)].map(([w]) => w.replace(/"([^"]*)"|'([^']*)'/g, (_, a, b) => a ?? b));
  return /^\/?(lmr|limitrelay)$/.test(all[0] ?? '') ? all.slice(1) : all;
}

const START = [['switch', 'change account, keep this chat'], ['relay', 'move this work to another AI'], ['model', 'choose the model, how it thinks and what it may do'], ['remote', 'see and control your chats from your phone'], ['usage', 'every limit and when it resets'], ['help', 'all the others']];

/** Runs one command here. True when it moves this chat, so that there is nothing to go back to. */
function run(args) {
  return new Promise((resolve) => {
    let moved = false;
    const child = spawn(process.execPath, [bin, ...args], { stdio: ['inherit', 'inherit', 'inherit', 'ipc'] });
    child.on('message', (m) => { if (m?.moved) moved = true; });
    child.on('error', (e) => { console.log(e.message); resolve(false); });
    child.on('close', () => resolve(moved));
  });
}

export function ask(question) {
  return new Promise((resolve) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    let said = null;
    rl.on('SIGINT', () => rl.close());
    rl.on('close', () => resolve(said));
    rl.question(question, (a) => { said = a; rl.close(); });
  });
}

export async function inside(line = '') {
  const back = TOOLS[process.env.LIMITRELAY_TOOL]?.name ?? 'your chat';
  process.on('SIGINT', () => {}); // Ctrl+C ends the command, not this
  for (let first = true; ; first = false) {
    const args = words(line);
    if (args.length) {
      if (await run(args[0] === 'usage' ? args.slice(1) : args)) return;
    } else if (first) {
      console.log(`LimitRelay, inside ${back}\n\n${START.map(([c, what]) => `  ${c.padEnd(9)} ${what}`).join('\n')}\n\nNext time, type it right in the chat: /lmr switch`);
    }
    line = await ask(`\n\x1b[2mEnter goes back to ${back}, or type another command\x1b[0m\nlmr `);
    if (!line?.trim()) return;
  }
}

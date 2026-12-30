// What `help` prints. One list, so the short screen, the full list, help for one
// command, typo suggestions and tab completion always name the same commands.
import { which } from './core.js';

/** The name to show: the short one where it is installed. */
export const cli = () => (which('lmr') ? 'lmr' : 'limitrelay');

/**
 * Each row: what to type after the name, what it does, then (optional) more to
 * say and examples for `help <command>`. A `*` marks the everyday ones.
 */
export const GROUPS = [
  ['See your limits', [
    ['*', 'usage and reset times of every AI'],
    ['*refresh', 'ask every account now, also those no chat is using', 'Costs no tokens. In a chat: Ctrl+] then f. Idle accounts are also asked every ten minutes while a panel, widget or phone shows them.', ['refresh']],
    ['*watch', 'the same, refreshed every 15 seconds', 'With --fresh, every tool is asked now.'],
    ['*best', 'which AI to use now'],
    ['usage', 'tokens per project, and cost per account, over 7 days'],
    ['report', 'your last 7 days'],
    ['models [claude|codex]', 'replies and tokens per model'],
    ['check <tool> [--max=80]', 'exit code 0 under, 1 over, 2 unknown', 'For scripts and scheduled jobs.', ['check claude --max=90 && npm run big-job']],
    ['line', 'one line for tmux, Starship or your prompt', '', ["tmux: set -g status-right '#(limitrelay line)'"]],
    ['card [file.svg]', 'a picture of your usage to share, without account names'],
  ]],
  ['Work with your AIs', [
    ['*run <cli> [args]', 'open any AI CLI with the panel under it', 'The name of the CLI alone does the same. Inside, press Ctrl+] to switch or move your work.', ['run claude', 'codex', 'run claude --continue']],
    ['*go ["task"]', 'start the AI with the most room', '', ['go "fix the failing tests"']],
    ['*relay [tool] [--note="..."]', 'move this work to another AI', 'Tools: claude, codex, agy, opencode, copilot, cursor, qwen, kimi, pi.', ['relay', 'relay codex --note="finish the tests"']],
    ['wait [claude|codex]', 'continue the chat when the limit starts again', '', ['wait codex --then="carry on"']],
    ['queue [add "task"|run|remove]', 'line up tasks; run them as limits allow', '', ['queue add "update the docs"', 'queue run']],
    ['*changes [file]|commit|pr ["what was done"]', 'what was changed in this folder: every file, its lines, a commit and a pull request', 'In a chat: /lmr changes. It asks before it commits or sends. --branch: all since the main branch. pr takes --to=name for the new branch and --draft, and needs gh for the last step.', ['changes', 'changes src/app.js', 'changes pr "Faster start"']],
    ['checkpoint [save|restore <id>]', 'undo what an AI did to your files (git folders)'],
    ['handoffs [show|remove <n>|clear]', 'what was passed from one AI to another'],
  ]],
  ['Accounts', [
    ['*accounts', 'see every account; add, rename, remove', 'A menu, so there is nothing to remember.'],
    ['*use [claude|codex] <name>', 'the account new windows open with', '', ['use work']],
    ['*switch [tool] [name] [--all]', 'change account: this chat, new windows or every open one', 'Inside a chat, the chat moves. Elsewhere it sets new windows; --all moves the open ones too. Alone, it lists every account.', ['switch', 'switch work', 'switch codex work --all', 'switch add claude']],
    ['open <tool> <name>', 'this one window on that account'],
    ['account add claude|codex <name>', 'sign in another account', '', ['account add claude work']],
    ['account list|rename|remove', 'see, rename or forget accounts', 'Removing an account keeps its chats and settings.', ['account rename claude work office', 'account remove claude office']],
    ['account here claude|codex <name|none>', 'this folder always uses that account'],
    ['app [claude|chatgpt|antigravity|cursor] [name]', 'open a desktop app on that account'],
    ['profile', 'extra OpenCode, Copilot, Qwen and Pi accounts; Antigravity and Cursor sign in again', '', ['profile add opencode work', 'profile opencode work login', 'profile opencode work']],
  ]],
  ['In a chat', [
    ['*chat', 'your chat in a window of its own: real tables, Urdu and Arabic the right way round', 'In a chat: F6 (or Ctrl+] then w, or /lmr chat). It is the same chat: write there or in the terminal. Themes, letter size and shortcuts are in its settings.', ['chat']],
    ['chat icon [off]', 'LimitRelay among the apps of this computer: an icon that opens your chats', 'It comes by itself the first time you open the window. off takes it away.', ['chat icon', 'chat icon off']],
    ['*speak', 'speak instead of typing: the words go into the chat box', 'In a chat: F2 to begin and again to end (or Ctrl+] then v, or /lmr speak). In Claude, also the 🎤 at the bottom right. Read it over, then press Enter.', ['speak']],
    ['*listen [language|settings|stop]', 'hear the last answer in simple words, in your language', 'In a chat: F3 to begin and again to stop (or Ctrl+] then s, or /lmr listen). listen settings has it all in one place: language, voice, speed, how much is read. Or in one line: listen ur; listen speed 2 (0.5 to 4); listen voice man, or one by name (listen voice lists them); listen how short (short, simple or full). All languages: listen languages. Your own Claude or Codex puts it in simple words, a voice on this computer reads it. The voice is downloaded once, about 145 MB for eight languages. Remove the voices: listen off.', ['listen', 'listen ur', 'listen settings', 'listen speed 2', 'listen voice', 'listen voice man', 'listen how short', 'listen language', 'listen languages', 'listen stop', 'listen off']],
    ['*keys', 'every key on one screen', 'In a chat: Ctrl+] then h, or /lmr keys.', ['keys']],
    ['*picture [file...]', 'add a copied picture, a screenshot or a file to the chat', 'In a chat: copy one or more, then Ctrl+V. Or F4 (or Ctrl+] then p) for a screenshot or files. In Claude, also the 📷 at the bottom right.', ['picture', 'picture photo.png']],
    ['*audio [file...]', 'add a voice message somebody sent you, as the words in it', 'WhatsApp and others: save it, copy the file, then Ctrl+V in a chat. Or F4, Choose a voice message. Your computer writes it down, in any language; the sound goes nowhere.', ['audio', 'audio message.ogg']],
  ]],
  ['Your day', [
    ['focus [minutes|break|pause|resume|add|stop]', 'a focus timer: 25 minutes, then a 5 minute break', '', ['focus', 'focus 50', 'focus pause', 'focus add 5']],
    ['remind [name]', 'tell me when a high limit starts again', '', ['remind', 'remind claude']],
    ['task [add "..."|done|go|remove <n>|clear]', 'a short task list; go hands one to an AI', '', ['task add "write the release note"', 'task', 'task go 1']],
  ]],
  ['Remote control', [
    ['*remote', 'see and control your open AI chats from your phone', 'Shows a code to scan. Needs Tailscale (free) on both. Supporters get the full phone app, also through a web link.', ['remote', 'remote on --view']],
    ['remote link|tailscale', 'for supporters: connect through a web link, or your own Tailscale network'],
    ['remote apps [on|off]', 'for supporters: new Claude and Antigravity chats in their own phone apps too', 'A chat on your phone stays there when it moves to another account.'],
    ['remote off|status|devices', 'turn it off, or see the phones that can get in'],
    ['remote pause|resume|look|main <number>', 'for supporters: pause a phone, let it look only, or make it the main one', 'The main phone does the same from its own page.', ['remote devices', 'remote pause 2']],
    ['remote forget <number>|all', 'take a phone out'],
    ['remote screen on|off [<number>]', 'for supporters: the whole computer from your phone; with a number, for that phone', 'Off to begin with, and only turned on here, at the computer.', ['remote screen on', 'remote screen off']],
    ['*pc [number|name]', 'for supporters: use another computer from this one: its screen in a window, your mouse and keyboard, one clipboard', 'On the other computer run `pc share` and type here the line it shows. Also in the widget: Computers. In a chat: /lmr pc office.', ['pc', 'pc office', 'pc list']],
    ['pc share', 'for supporters: let another computer use this one; shows a line to type there', 'Works once, for ten minutes. A bar at the top of the screen says when it is used, with a Stop button. Off again: remote screen off.'],
    ['pc add <line>|list|rename <number> <name>|remove <number>', 'for supporters: add a computer, list them, name one, or take one out', 'The name is yours alone; the other computer keeps its own.', ['pc add four-words-like-these ab12-cd34', 'pc rename 1 office', 'pc remove 1']],
    ['remote add <link>|computers|drop <number>', 'for supporters: several computers in one app on your phone', 'Run `remote` on the other computer. In the app: Limits, Add a computer. Or add its link here.', ['remote computers', 'remote drop 1']],
    ['voice [on|off|auto|<language>]', 'speech to text, written down by this computer', 'Whisper: any language, every word, and the sound stays here. `on` downloads it once; a code such as ur sets what you speak.', ['voice', 'voice on', 'voice ur']],
  ]],
  ['Widget', [
    ['*widget', 'your limits in the menu bar, taskbar or tray'],
    ['widget login|logout|stop', 'start at login, stop doing so, or close it'],
    ['widget customize', 'theme, colour, layout and cards'],
  ]],
  ['Set up and look after', [
    ['*guide', 'set LimitRelay up, one question at a time'],
    ['*setup', 'turn on the panel and status lines', 'Undo with: uninstall.', ['setup', 'setup codex']],
    ['*settings', 'change limits, colours and alerts from a menu'],
    ['*doctor', 'check that everything works'],
    ['*update [--check]', 'get the newest version', '--check only looks, and brings back an update card you missed. --behind updates without a window.', ['update', 'update --check']],
    ['auto on|off', 'switch by itself at the cap (off to begin with)'],
    ['cap [5h|week] <percent>', 'where automatic switching happens', '', ['cap 97', 'cap week 98']],
    ['offer <percent|always|never>', 'when the widget offers to switch (50% used to begin with)', '', ['offer 70', 'offer never']],
    ['warn <percent>', 'where the colour warns you', 'crit <percent> is the stronger warning.', ['warn 70', 'crit 90']],
    ['supporter [<key>|<file>|off]', 'what supporters get, and your supporter key and phone app', 'Both are checked on this computer; nothing is sent. Also in the widget: For supporters.', ['supporter']],
    ['supporter pay', 'how to pay, with lines to copy, and where to send the receipt', 'From $5 a month. Send your name, email, company if any, the amount and the receipt; we send your key.', ['supporter pay']],
    ['supporter ask [phone|pc|screen|computers|alerts]', 'ask us for a supporter feature on WhatsApp', 'Opens a message that is ready to send; nothing is sent until you press Send.', ['supporter ask pc']],
    ['notify on|off', 'desktop notifications'],
    ['alerts [all|asks|off|test]', 'a card when an AI needs you; a click opens that chat', 'asks: only for questions, not when work is finished. test shows one now.', ['alerts asks', 'alerts test']],
    ['jump [number|list]', 'go to the chat that asks you something', 'With a number, to that one of the list.', ['jump', 'jump 2']],
    ['theme default|mono|colorblind|neon', 'terminal colours'],
    ['bar on|off', 'the panel under the terminal'],
    ['clock on|off|12|24', 'the running clock in the terminal panel', '12 and 24 choose the hours; on is the 12-hour clock.', ['clock 24', 'clock off']],
    ['config [get|set|unset <key>|reset]', 'every setting'],
    ['completion zsh|bash|fish|powershell', 'tab completion', '', ['completion zsh   (then add to ~/.zshrc: eval "$(limitrelay completion zsh)")']],
    ['copies [remove]', 'other installs of LimitRelay; remove keeps only this one'],
    ['uninstall', 'remove the panel, status lines and widget start-up'],
  ]],
  ['More', [
    ['*model [name] [effort] [access]', 'choose the model, how long it thinks and what it may do without asking', 'In a chat: Ctrl+] then o, or /lmr model. It changes that chat; outside, what new chats start with. Access: plan, ask, edits, auto, full (full only inside a chat). --tool=codex for another AI, --fast for Codex.', ['model', 'model opus high edits', 'model gpt-6.2-sol --tool=codex']],
    ['*schedule', 'work that starts by itself: what is planned, and how the last time went', 'The same with a screen: chat, then Settings, Scheduled tasks. The computer must be on and awake.'],
    ['schedule add "task" [--at=09:00] [--days=weekdays]', 'every day at this time in this folder; or on some days', '--every=4h every four hours; --on=2027-01-31 once; --tool=codex for one AI. Without it, the AI with the most room.', ['schedule add "check for broken links" --at=09:00 --days=mon,thu']],
    ['schedule run|on|off|remove <n>', 'start one now, pause it, or take it away'],
    ['*apps', 'apps (MCP) for every AI on this computer: what is connected, and what you can add', 'The same with a screen: chat, then Apps and skills.'],
    ['apps add <name> [<address>|-- <command>]', 'connect one to all your AIs at once', '--for=claude,codex only for those; --key-from=VARIABLE takes a key from a variable.', ['apps add notion', 'apps add my-app https://example.com/mcp']],
    ['apps check|login|remove <name>', 'see whether it works, sign in, or disconnect it everywhere', 'login takes the AI after the name.', ['apps login notion codex']],
    ['apps find <words>', 'look in the public list of apps'],
    ['*skills', 'skills for every AI: which AI knows which'],
    ['skills show|share|remove <name>', 'read one, give it to every AI, or take it out of them'],
    ['tools [install|update|hide|show <name>]', 'AI CLIs you have, and popular ones'],
    ['trending [mcp|local|editor|helper|all]', 'what developers use most'],
    ['mcp', 'let your agents ask what is left'],
    ['team [join <folder> <name>|leave]', "your team's room, through a shared folder"],
    ['demo', 'a tour with made-up figures'],
    ['feedback', 'tell us what you love or what is wrong', 'Opens a page on GitHub; nothing is sent until you submit it.'],
    ['counts [on|off]', 'share anonymous feature counts (off to begin with)', 'Shows what is counted. No names, accounts, chats, files or ID.'],
    ['support', 'get help, report a bug, ask for a feature'],
    ['about', 'who made it, and the version'],
  ]],
];

const rows = () => GROUPS.flatMap(([, list]) => list.map((r) => [r[0].replace(/^\*/, ''), ...r.slice(1)]));
const word = (usage) => usage.split(' ')[0];
/** Every command word, for completion and suggestions. */
export const WORDS = [...new Set([...rows().map((r) => word(r[0])).filter(Boolean), 'crit', 'suggest', 'version', 'help'])];
/** Shorter words for the commands typed most. The first word is replaced before anything else looks at it. */
export const SHORT = { ch: 'chat', j: 'jump', al: 'alerts', w: 'watch', b: 'best', r: 'relay', q: 'queue', acc: 'accounts', sw: 'switch', wg: 'widget', rc: 'remote', gd: 'guide', su: 'setup', set: 'settings', dr: 'doctor', up: 'update', cp: 'checkpoint', rf: 'refresh', sp: 'speak', pic: 'picture', au: 'audio', li: 'listen', k: 'keys', ap: 'apps', sk: 'skills', sc: 'schedule', md: 'model', dif: 'changes' };
const shortOf = (command) => Object.keys(SHORT).find((k) => SHORT[k] === command);
export function longer(args) {
  const at = args.findIndex((a) => !a.startsWith('-'));
  return at >= 0 && Object.hasOwn(SHORT, args[at]) ? args.map((a, i) => (i === at ? SHORT[a] : a)) : args;
}
const ALIASES = { ...SHORT,  crit: 'warn', suggest: 'support', version: 'about', menubar: 'widget', tray: 'widget' };

const line = (name, [usage, text], pad) => `  ${`${name} ${usage}`.trimEnd().padEnd(pad)}  ${text}`;

function list(groups, name) {
  const pad = Math.max(...groups.flatMap(([, l]) => l.map((r) => `${name} ${r[0]}`.trimEnd().length)));
  return groups.map(([title, l]) => `${title}\n${l.map((r) => line(name, r, pad)).join('\n')}`).join('\n\n');
}

const tail = (name) => (name === 'lmr' ? 'lmr is short for limitrelay: both work.' : '');

/** The everyday commands on one screen, or all of them. */
export function helpText(everything, name = cli()) {
  const groups = GROUPS.map(([title, l]) => [title, l.filter((r) => everything || r[0].startsWith('*')).map((r) => [r[0].replace(/^\*/, ''), ...r.slice(1)])])
    .filter(([, l]) => l.length);
  return [
    'LimitRelay: your AI coding limits in one place, and your work moves on when one runs out',
    '',
    list(groups, name),
    '',
    everything
      ? `  ${name} --json gives the figures to scripts; ${name} --probe reads Claude now (one tiny Haiku request).`
      : `  ${name} help all          every command`,
    `  ${name} help <command>    one command, with examples`,
    '',
    '  Inside any AI chat, type /lmr and any of these: /lmr switch, /lmr relay codex, /lmr remote. It costs no tokens.',
    '',
    `  Short forms: ${Object.entries(SHORT).map(([k, v]) => `${k} ${v}`).join(' · ')}`,
    ...(tail(name) ? [`  ${tail(name)}`] : []),
  ].join('\n');
}

/** The keys that work in the chat of every AI. docs/shortcuts.md has the same list. */
export const KEYS = [
  ['One press, in any AI', [
    ['F2', 'speak; press it again when you are done'],
    ['F3', 'hear the last answer in simple words, in your language; again stops it'],
    ['F4', 'add pictures or a voice message: copied ones, a screenshot, or files'],
    ['F6', 'this chat in a window of its own, with real tables, themes and letter size'],
    ['Ctrl+V', 'paste pictures, or a table or list from any page with its shape kept'],
  ]],
  ['Ctrl+] first, then', [
    ['h', 'this list'],
    ['r', 'move to the next AI with room'],
    ['1-9', 'move to the AI with that number'],
    ['a b c', 'switch to another account'],
    ['n', 'add an account'],
    ['f', 'ask every account for its limits now'],
    ['o', 'the model, how it thinks and what it may do'],
    ['l', 'any LimitRelay command'],
    ['d', 'details of your limits'],
    ['m', 'more AIs'],
    ['v s p', 'speak, listen and picture, where F2, F3 or F4 is taken'],
    ['w', 'this chat in a window, where F6 is taken'],
  ]],
  ['Typed in the chat box', [
    ['/lmr', 'any command: /lmr switch, /lmr relay codex, /lmr remote'],
  ]],
];

export function keysText() {
  const pad = Math.max(...KEYS.flatMap(([, l]) => l.map(([k]) => k.length)));
  return [...KEYS.map(([title, l]) => `${title}\n${l.map(([k, what]) => `  ${k.padEnd(pad)}  ${what}`).join('\n')}`),
    [process.platform === 'darwin' && 'On a Mac, hold fn for F2, F3, F4 and F6, and paste pictures with Ctrl+V, not Cmd+V.', 'The keys work in chats opened through LimitRelay.'].filter(Boolean).join('\n')].join('\n\n');
}

/** Help for one command, or null when there is no such command. */
export function commandHelp(command, name = cli()) {
  const wanted = ALIASES[command] ?? command;
  const found = rows().filter((r) => word(r[0]) === wanted);
  if (!found.length) return null;
  const notes = found.map((r) => r[2]).filter(Boolean);
  const examples = found.flatMap((r) => r[3] ?? []);
  const own = (e) => (e.includes(':') && /^\w+:/.test(e) ? e : `${name} ${e}`);
  return [
    list([['Usage', found]], name),
    ...(shortOf(wanted) ? ['', `  Short form: ${name} ${shortOf(wanted)}`] : []),
    ...(notes.length ? ['', ...notes.map((n) => `  ${n}`)] : []),
    ...(examples.length ? ['', 'Examples', ...examples.map((e) => `  ${own(e)}`)] : []),
  ].join('\n');
}

/** Letters to change to turn one word into the other. */
function distance(a, b) {
  let prev = [...Array(b.length + 1).keys()];
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(next[j - 1] + 1, prev[j] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = next;
  }
  return prev[b.length];
}

/** What to say about a word that is not a command. */
export function unknown(command, name = cli()) {
  const [close] = WORDS.map((w) => [w.startsWith(command) && command.length > 1 ? 1 : distance(command, w), w]).sort((a, b) => a[0] - b[0]);
  const hint = close[0] <= (command.length > 4 ? 2 : 1) ? ` Did you mean: ${name} ${close[1]}` : '';
  return `unknown command: ${command}.${hint}\nSee the commands: ${name} help`;
}

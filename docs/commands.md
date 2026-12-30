# Command reference

`lmr` is short for `limitrelay`. Both names work everywhere, so use whichever you like; everyday commands also have [short forms](#short-forms). In a terminal, `lmr help` shows the everyday commands, `lmr help all` shows every command, and `lmr help <command>` explains one, with examples.

## Start here

| Command | Does |
|---------|------|
| `lmr guide` | Set everything up, one question at a time |
| `lmr` | See your limits |
| `lmr claude` (or `codex`, `agy` …) | Open your AI CLI with the panel under it |
| `lmr accounts` | Add and manage accounts from a menu |
| `lmr widget` | Put your limits in the menu bar, taskbar or tray |
| `lmr doctor` | Check that everything works |

## Short forms

These work anywhere the full word does, also with more after them: `lmr sw codex work`.

| Short | Full |
|-------|------|
| `lmr ch` | `lmr chat` |
| `lmr w` | `lmr watch` |
| `lmr j` | `lmr jump` |
| `lmr al` | `lmr alerts` |
| `lmr b` | `lmr best` |
| `lmr r` | `lmr relay` |
| `lmr q` | `lmr queue` |
| `lmr acc` | `lmr accounts` |
| `lmr sw` | `lmr switch` |
| `lmr wg` | `lmr widget` |
| `lmr rc` | `lmr remote` |
| `lmr rf` | `lmr refresh` |
| `lmr sp` | `lmr speak` |
| `lmr k` | `lmr keys` |
| `lmr ap` | `lmr apps` |
| `lmr sc` | `lmr schedule` |
| `lmr md` | `lmr model` |
| `lmr dif` | `lmr changes` |
| `lmr sk` | `lmr skills` |
| `lmr pic` | `lmr picture` |
| `lmr au` | `lmr audio` |
| `lmr li` | `lmr listen` |
| `lmr gd` | `lmr guide` |
| `lmr su` | `lmr setup` |
| `lmr set` | `lmr settings` |
| `lmr dr` | `lmr doctor` |
| `lmr up` | `lmr update` |
| `lmr cp` | `lmr checkpoint` |

## Apps and skills for every AI

Connect Notion, GitHub, Figma or any other MCP server once, and Claude, Codex, Antigravity, OpenCode, Copilot, Cursor, Qwen and Gemini on this computer can all use it. The same with a screen: **Apps and skills** in `lmr chat`, and for supporters in the phone app under Settings.

| Command | Does |
|---------|------|
| `lmr apps` | What is connected, in which AI, and what you can add |
| `lmr apps add <name>` | Connect one from the list to all your AIs. `--for=claude,codex` only for those |
| `lmr apps add <name> <address>` | Your own, by its address |
| `lmr apps add <name> -- <command>` | Your own, a program on this computer |
| `lmr apps add <name> --key-from=VARIABLE` | With a key, taken from a variable so that it is not in your history |
| `lmr apps check <name>` | Ask the app itself whether it works, and what it can do |
| `lmr apps login <name> [claude\|codex\|opencode\|cursor]` | Sign in, in your browser. Each AI signs in for itself |
| `lmr apps remove <name>` | Disconnect it everywhere |
| `lmr apps find <words>` | Look in the public MCP registry. Your words are sent there |
| `lmr skills` | Every skill, and which AI knows it |
| `lmr skills show <name>` | Read one |
| `lmr skills share <name>` | Give it to every AI that does not have it. `--for=qwen` only to that one |
| `lmr skills remove <name>` | Take it out of every AI. It is kept for thirty days |

Each AI keeps its apps in its own settings file, and LimitRelay changes only the lines of that app. A key you type is kept there too, as the AI does it itself; it is never shown again. Files with comments that LimitRelay cannot keep are left alone, and it tells you.

## See your limits

| Command | Does |
|---------|------|
| `lmr` | Usage and reset times for every tool and account |
| `lmr refresh` | Ask every account now, also those no chat is using. Costs no tokens |
| `lmr watch` | The same, kept up to date: at once when a limit resets or a window uses some |
| `lmr --fresh` | Ask every tool now instead of using the reading of the last 3 minutes |
| `lmr --json` | The same as JSON, for scripts |
| `lmr --probe` | Read Claude now (one small Haiku request) |
| `lmr best` | Which AI to use now |
| `lmr usage` | Tokens per project over seven days, and estimated cost per Claude account |
| `lmr report` | Your last seven days |
| `lmr models [claude\|codex]` | Replies and tokens per model, from session files on this computer |
| `lmr check <tool> [--max=80]` | Exit code 0 while under, 1 when over, 2 if unknown |
| `lmr line` | One line for tmux (`set -g status-right '#(limitrelay line)'`), Starship or a prompt |
| `lmr card [file.svg]` | A picture of your usage without account names |

## Work with your AIs

| Command | Does |
|---------|------|
| `lmr run <cli> [args]` | Open any CLI with the panel under it. Arguments after the CLI name are passed through unchanged |
| `lmr claude` · `lmr codex` · `lmr agy` · `lmr opencode` · `lmr copilot` · `lmr cursor` · `lmr qwen` · `lmr pi` | Short form of `run` |
| `lmr go ["task"]` | Start the AI with the most room, with your task as its first message |
| `lmr relay [tool]` | Move the work to another AI |
| `lmr relay codex --note="finish the tests"` | The same, with a note added to the handoff |
| `lmr wait [claude\|codex] [--then="..."]` | Continue the last chat when the limit starts again |
| `lmr queue add "task" [--tool=codex]` | Line up a task for this folder |
| `lmr queue run [-- flags]` | Run the queue, waiting for limits to reset. CLIs keep their normal permissions; to let one edit files, pass its own flag after `--` |
| `lmr queue` · `lmr queue remove <n or done>` | See or tidy the queue |
| `lmr changes [file]` | What was changed in this folder and is not committed yet; with a file, its lines. `--branch`: all since the main branch |
| `lmr changes commit "what was done"` | Commits these files, after a question. Files that look like keys are left out |
| `lmr changes pr "what was done"` | Commits, sends the branch and opens a pull request, after a question. From the main branch it makes a new one (`--to=name`). `--draft` for a draft. The last step needs GitHub's own tool `gh`; without it you get the link |
| `lmr model [name] [effort] [access]` | The model, how long it thinks and what it may do: `plan`, `ask`, `edits`, `auto` or `full`, as far as the AI has them. In a chat (Ctrl+] then `o`, or `/lmr model`) it changes that chat, which opens again with it. Outside, what new chats start with. `--tool=codex` for another AI, `--fast` for Codex. Full access is given to one chat at a time and is never taken along to another account or AI |
| `lmr schedule` | Work that starts by itself: what is planned, and how the last time went |
| `lmr schedule add "task" [--at=09:00] [--days=weekdays]` | Every day at this time in this folder, or on some days (`mon,thu`, `weekend`). `--every=4h` every four hours, `--on=2027-01-31` once, `--tool=codex` for one AI; without it, the AI with the most room. The computer must be on and awake |
| `lmr schedule run\|on\|off\|remove <n>` | Start one now, pause it, or take it away |
| `lmr checkpoint` · `lmr checkpoint save` · `lmr checkpoint restore <id>` | Snapshots of a git folder; one is made before each move (setting `checkpoint`) |
| `lmr handoffs` · `lmr handoffs show <n>` · `lmr handoffs remove <n>` · `lmr handoffs clear` | List, read or delete handoff files |

### Inside any AI chat

Type `/lmr` and any command from this page in the chat box, and press Enter:

| Type | Does |
|------|------|
| `/lmr` | Ask for a command |
| `/lmr switch` · `/lmr switch work` | See your accounts, or change to one and keep this chat |
| `/lmr relay` · `/lmr relay codex` | Move this work to another AI |
| `/lmr switch claude work` | In the chat of another AI: move this work to Claude, on that account |
| `/lmr remote` | Your chats on your phone |
| `/lmr best` · `/lmr usage` | Where there is room, and every limit |

LimitRelay takes the line before the AI sees it: it costs no tokens, and works when that AI is at its limit. The AI keeps working meanwhile; Enter takes you back. It works in every AI opened through LimitRelay (after `lmr setup`). In Claude windows opened another way, the LimitRelay plugin answers `/lmr` instead.

### Speak and add pictures

| Command | Short | Does |
|---------|-------|------|
| `lmr speak` | `lmr sp` | Speak instead of typing, in any language. In a chat the words go into the message box |
| `lmr picture [file...]` | `lmr pic` | Add a copied picture, a screenshot or a file to the chat |
| `lmr audio [file...]` | `lmr au` | Add a voice message somebody sent you, as the words in it |

### A chat in its own window

| Command | Short | What it does |
| --- | --- | --- |
| `lmr chat` | `lmr ch` | Opens your chat in a window of its own |
| `lmr chat icon` | `lmr ch icon` | Puts LimitRelay among the apps of this computer; `lmr chat icon off` takes it away |

In a chat, press **F6** (on a Mac hold `fn`), Ctrl+] then `w`, or type `/lmr chat`. It is the same chat as in the terminal: what you write in either one is in both. Terminals draw every letter in a fixed grid and many turn Urdu or Arabic round the wrong way; the window shows tables, lists and right-to-left languages properly, on every system. It needs no internet: a page on your own computer, open to no one else. It is an app of its own on a Mac, on Windows (with the web view that comes with Windows 11 and Edge) and on Linux (with WebKitGTK: `gir1.2-webkit2-4.1` on Debian and Ubuntu, `webkit2gtk4.1` on Fedora). Where that is missing it uses Chrome, Edge, Brave or Chromium, else your usual browser.

**Chat** and **Terminal** at the top show the same chat as messages, or exactly as its terminal shows it, where you type as in any terminal (⌃T or Alt+T changes between them).

In the Terminal tab you can scroll up to the first words of the conversation, also in AIs that fill the whole screen (Shift+PageUp and Shift+Home too; hold Alt to scroll inside the AI itself). While its Terminal tab is open, the AI writes as wide as the window, so the letters keep their size; the terminal it was started in shows it that wide too, and has its own size again when you leave the tab. **Recent** in the sidebar goes on with an earlier chat.

A **link** in an answer or in the Terminal tab opens in the browser your computer uses, where you are signed in, also a long sign-in address that the terminal broke into lines. A file named in an answer opens in its program; one that could run is only shown in its folder.

**New chat** starts an AI in this window alone, with no terminal behind it (⌃N or Alt+N): choose the AI and the folder, or go on with an earlier chat. It goes on when you close the window; `limitrelay chat` brings it back. Your phone sees it too. On a Mac or Linux this needs python3.

It has what the terminal and the phone app have: **files, pictures and voice messages** (F4, paste, or drop them on the window), **speaking** (F2), **Listen** (F3 for the last answer, or under any answer) and **Translate** into 22 languages, your **limits** at the top with one press to another account or AI (⌘K or Ctrl+K), and Stop, Restart and Close under •••. Speech is written down by your own computer; Listen and Translate use a little of your AI's limit.

**Share** what was said: press Share under an answer, or the circle beside a message and then click others (Shift+Click takes all between). **⋯ → Share this chat** takes the whole conversation. WhatsApp, mail and Word each get their own format; **Picture** draws every message in its bubble. Keys and passwords are covered, and nothing is sent before you choose the person. A file that an answer names opens in the chat: press it to play a video, see a PDF, picture, document or web page, and save or share it. (Pages of a PDF need macOS, or poppler on Linux; other documents show their first page on macOS.) **Settings** also holds those of the widget, the alerts and the terminal panel, and what every account has used. Click an attached picture to **mark** it: box, arrow, drawing, highlight, hide or crop. **Translate** above the message box puts your own words into another language before you send them (your AI does it). **Rename** a chat from ⋯, by a click on its name, or with a right-click at the side; the phone and the alerts say the same name. **Another chat here** puts the messages in the box of another open chat, with what was attached; so does Copy here and Paste there. **File** under an answer shares or saves a file it names; hidden files and keys are left out. **Pictures** you sent, and pictures an answer names, are shown in the chat; click one to see it large.

Its **settings** (⌘, or Ctrl+,) have five themes, letter size, letters, the Urdu style, width, and whether Enter sends. **Shortcuts** (⌘/ or Ctrl+/) lists the keys. **Copy** under an answer keeps tables for Word, Excel or a mail.

**Pasting a table or a list** from a web page, Word, Google Docs or a sheet keeps its shape: in this window as usual, in the terminal with Ctrl+V.

### Listen to an answer

| Command | Short | What it does |
| --- | --- | --- |
| `lmr listen` | `lmr li` | Reads the last answer aloud, explained in simple words in your language |
| `lmr listen settings` | | Language, voice, speed and how much is read, in one list |
| `lmr listen ur` | | The same in Urdu, and from then on |
| `lmr listen speed 2` | | How fast: from 0.5 to 4 |
| `lmr listen voice` | | All voices of your language. Choose one: `lmr listen voice omega`, or just `man` or `woman` |
| `lmr listen how short` | | `short`, `simple` or `full`: how much is read |
| `lmr listen language` | | Asks for the language |
| `lmr listen languages` | | All languages |
| `lmr listen stop` | | Stops it |
| `lmr listen off` | | Removes the voices from this computer |

In a chat, press **F3** to begin and again to stop. Your own Claude Code or Codex puts the answer into the words people really use, which takes a little of its limit; a voice on your computer reads them. The first time it downloads the voice, about 145 MB for eight languages together. [Which voices these are](voices.md).

**Voice messages** from WhatsApp or anywhere else: save the message, copy the file and press Ctrl+V in the chat, or press F4 and choose it. Your computer writes down what is said, in any language, and the words go into the message box to read over. The sound goes to no company. It takes ogg, opus, m4a, mp3, wav and more, up to an hour. A link is pasted as any text.

**Paste pictures with Ctrl+V** (on Windows, Alt+V works too) in any AI opened through LimitRelay: a picture you copied, or up to 20 files chosen in the Finder, Explorer or your file manager. On a Mac use Ctrl+V, not Cmd+V: the Terminal passes on only text with that one.

In a chat, press **F2** to speak and **F4** for pictures (on a Mac hold `fn`), or use `/lmr speak` and `/lmr picture`. `lmr keys` shows every key ([shortcuts](shortcuts.md)). In Claude, you can also click 🎤 or 📷 right after your limits under the prompt (in a narrow window they are buttons in the panel). Nothing is sent until you press Enter. Speaking needs `lmr voice on` once; it offers this the first time. If it writes the wrong language, set yours: `lmr voice ur`.

### Panel keys

Press **Ctrl+]**, then:

| Key | Does |
|-----|------|
| `r` | Move to the next AI with room |
| `1`–`9` | Move to the listed AI |
| `a` `b` `c` | Switch to the listed account (Antigravity and Cursor: sign in with another) |
| `f` | Refresh: ask every account now, also those no chat is using |
| `v` | Speak: press it again when you are done, and the words are in the chat box |
| `p` | Add pictures: the ones you copied, a screenshot, or files |
| `h` | Every key on one screen |
| `l` | Any LimitRelay command, as with `/lmr` |
| `n` | Add another account, in a window of its own |
| `?` | Open the repository, to star or get help (your CLI keeps running) |
| `!` | Suggest a feature |
| Ctrl+] again | Send Ctrl+] to the CLI itself |

## Accounts

Four commands choose an account: `use` for new windows, `switch` for the chat you are in (or any AI from elsewhere), `open` for one window, `account here` for one folder.

| Command | Does |
|---------|------|
| `lmr accounts` | Room left on each account; pick, add or remove from a menu |
| `lmr use [claude\|codex] <name>` | The account new windows open with (name the tool if both have it) |
| `lmr switch` | Every AI and account with what each has used; type a number to change |
| `lmr switch [tool] <name>` | Inside a chat: that chat moves to the account. Elsewhere: new windows use it |
| `lmr switch <tool> <name> --all` | Also moves the chats open in LimitRelay windows |
| `lmr switch add <tool>` | Add another account |
| `lmr open <tool> <name>` | One window on that account; new windows elsewhere are not changed |
| `lmr account add claude\|codex <name>` | Create an account and sign in |
| `lmr account list` | Accounts and who is signed in |
| `lmr account rename claude work office` | Rename an added account; it stays signed in |
| `lmr account remove claude\|codex <name>` | Forget an account. Chats and settings stay |
| `lmr account here claude work` | New windows opened through LimitRelay in this folder use that account (`none` to undo) |

## Your day

| Command | Does |
|---------|------|
| `lmr focus` · `lmr focus 50` | A focus timer: 25 minutes (or what you give), then a 5 minute break |
| `lmr focus break` | Start a break |
| `lmr focus pause` · `resume` · `add 5` · `stop` | Control the running timer. It rings when it ends; turn that off with `"sound": false` in the configuration |
| `lmr remind` · `lmr remind claude` | See which limits are high, and get a note when one starts again |
| `lmr task` | The task list |
| `lmr task add "write the release note"` | Add a task |
| `lmr task done 1` · `lmr task remove 1` · `lmr task clear` | Finish, remove, or clear the finished ones |
| `lmr task go 1` | Open the AI with the most room on that task, in this folder |

## Remote control

See your open AI chats on your phone, answer their questions, write to them, and move them to another account or AI, from anywhere. [How it works](remote.md).

| Command | Does |
|---------|------|
| `lmr remote` · `lmr rc` | Turn it on and show a code to scan with your phone. Needs Tailscale; supporters can also use a web link |
| `lmr remote link` · `lmr remote tailscale` | ♥ Connect through a web link (easiest) or your Tailscale network (most private) |
| `lmr remote apps on` · `lmr remote apps off` | ♥ Show new Claude and Antigravity chats in their own phone apps too |
| `lmr remote on --view` | Phones can look, not type |
| `lmr remote off` | Turn it off |
| `lmr remote status` · `lmr remote devices` | Is it on, and which phones can get in |
| `lmr remote pause 2` · `lmr remote resume 2` | ♥ Stop a phone for now, and let it back in |
| `lmr remote look 2` | ♥ That phone may look, not type (`resume` gives full control again) |
| `lmr remote main 2` | ♥ Make it the main phone, which manages the others |
| `lmr remote forget 1` · `lmr remote forget all` | Take a phone out |
| `lmr voice` · `lmr voice on` · `lmr voice off` · `lmr voice ur` · `lmr voice auto` | Speech to text, written down by this computer: is it on, set it up (one download), remove it, or say which language you speak |
| `lmr remote screen on\|off` · `lmr remote screen on 4` | ♥ Use the whole computer from your main phone: screen, mouse and keyboard. Off to begin with. With a number, allow or stop another phone |
| `lmr pc` | ♥ Your other computers in a window on this one: pick one and use it with your mouse and keyboard. Also in the widget, under **Computers** |
| `lmr pc office` · `lmr pc 1` | ♥ Straight to that one, by its name or number. In a chat: `/lmr pc office` |
| `lmr pc share` | ♥ On the other computer: let this one use it. It shows a line of words to type here |
| `lmr pc add <line>` · `lmr pc list` · `lmr pc rename 1 office` · `lmr pc remove 1` | ♥ Add a computer, list them, name one, or take one out |
| `lmr remote add <link>` · `lmr remote computers` · `lmr remote drop 1` | ♥ Put another computer in this one's app, list them, or take one out |
| `lmr remote on --port=47616` | Use another port on this computer |
| `lmr remote on --host=pc.example.com` | You bring your own private way in, over HTTPS, instead of Tailscale |

## Widget

| Command | Does |
|---------|------|
| `lmr widget` | Your tightest figure in the macOS menu bar, the Windows notification area or the Linux tray; click for all of them |
| `lmr widget login` · `lmr widget logout` · `lmr widget stop` | Start it at every login, stop doing so, or just close it |
| `lmr widget customize` | Theme, colour, layout and cards |
| `lmr widget manage` | All accounts in a window: add, rename, sign in again, use, open, remove |
| `lmr widget add claude` · `lmr widget remove claude work` | Add or remove an account in pop-up windows (also `codex`) |
| `lmr widget print` | The same for SwiftBar, xbar or Argos |

## How the widget looks

`lmr widget customize` opens a window to choose the theme, colour, layout, card order and which cards show.
The same from a terminal: `lmr widget theme dark`, `widget accent purple`, `widget layout wide`,
`widget order name`, `widget links hidden`, `widget accounts all`.
The item beside the clock: `widget icon bars`, `widget text both limits`, `widget shows highest`.
A colour of your own: `lmr widget accent '#ff8800'`.

## Set up and look after

| Command | Does |
|---------|------|
| `lmr guide` | Set LimitRelay up one question at a time; it starts by itself the first time you run `lmr` |
| `lmr setup [claude\|codex\|agy\|opencode\|shell]` | Turn integrations on |
| `lmr copies` | List other installs of LimitRelay (npm, Homebrew, Scoop, the setup files…); `lmr copies remove` moves your status lines to this one and removes the others |
| `lmr update --preview` | Show the "new version" card for ten minutes, to see what it looks like; installs nothing |
| `lmr uninstall` | Turn them all off |
| `lmr settings` | A menu for every setting |
| `lmr doctor` | Check the installation |
| `lmr update` | Get the newest version |
| `lmr update --check` | Only look; if there is one, the widget shows its card again. Add `--notify` to be told by a desktop notification |
| `lmr update --behind` | Update without a window, and be told when it is done. The notification of a new version and the LimitRelay window do this with one press |
| `lmr auto on\|off` | Automatic switching (off by default) |
| `lmr offer 70` | The widget offers to switch once the account in use is 70% used (default 50; also `always` or `never`) |
| `lmr cap 97` | Set the cap for both windows |
| `lmr cap 5h 97` · `lmr cap week 98` | Set one of them |
| `lmr warn 70` · `lmr crit 90` | Warning and critical colours and alerts |
| `lmr supporter pay` | ♥ How to pay: choose a line of the bank details to copy it, then send us the receipt on WhatsApp or by email |
| `lmr supporter ask` · `lmr supporter ask pc` | ♥ Ask us for the supporter features, or for one: `phone`, `pc`, `screen`, `computers` or `alerts`. A WhatsApp message opens, ready to send |
| `lmr supporter` · `lmr supporter <key>` · `lmr supporter <file>` · `lmr supporter off` | See your support, put in your key and then the phone app we sent, or take the key out. Checked on your computer only. ♥ marks what is [for supporters](../SPONSORS.md#for-supporters) |
| `lmr notify on\|off` | Desktop notifications |
| `lmr alerts all\|asks\|off` | A card when an AI needs you, with the project and the question; a click opens that chat. `asks` leaves out finished work. `lmr alerts test` shows one now |
| `lmr jump` · `lmr jump 2` · `lmr jump list` | Go to the chat that asks you something, or to one from the list |
| `lmr theme default\|mono\|colorblind\|neon` | Terminal colours |
| `lmr bar on\|off` | The two-line terminal panel |
| `lmr clock on\|off\|12\|24` | The running clock in the terminal panel, and its hours |
| `lmr feedback` | Tell us what you love or what is wrong, on a GitHub page |
| `lmr counts` · `lmr counts on\|off` | Share anonymous feature counts (off by default); shows what is counted |
| `lmr config` | Every setting and whether you changed it |
| `lmr config get\|set\|unset <key> [value]` | Read, change or undo one setting |
| `lmr config reset` · `lmr config path` | Back to defaults, or where the file is |
| `lmr completion zsh\|bash\|fish\|powershell` | Tab completion, e.g. `eval "$(limitrelay completion zsh)"` |
| `lmr support` · `lmr suggest` | Help, bug reports and feature requests |
| `lmr about` · `lmr version` | Copyright and version |

`setup` also adds LimitRelay's native Codex status line (an MCP server named `limitrelay-statusline`; choose **LimitRelay limits** once in Codex's `/statusline`) and its OpenCode TUI plugin under `<OpenCode config>/plugins/limitrelay/`. `uninstall` removes both. An existing server with the same name, or a foreign plugin folder, is left alone.

## More

| Command | Does |
|---------|------|
| `lmr tools` | Supported and popular CLIs, with what you have installed |
| `lmr tools install <name>` | Install a CLI with npm, or see where to get it |
| `lmr tools update [name or all]` | Update the AI tools you have |
| `lmr tools hide <name>` · `lmr tools show <name>` | Choose what the panel and menus offer |
| `lmr tools add <command> [flag]` · `lmr tools remove <name>` | Add your own CLI; the flag (such as `-i`) is how it takes a first prompt |
| `lmr trending [mcp\|local\|editor\|helper\|all] [--fresh]` | What developers use most |
| `lmr mcp` | MCP server: agents ask for limits and the best AI (`claude mcp add limitrelay -- limitrelay mcp`) |
| `lmr team join <folder> <name>` · `lmr team` · `lmr team leave` | Percentages shared through a folder your team already syncs |
| `lmr demo` | A tour with made-up figures |

## OpenCode, Copilot, Qwen Code and Pi accounts

`lmr profile add opencode work`, then `lmr profile opencode work login` and `lmr profile opencode work`. Each account has a folder of its own, so its history is separate too. A new Copilot account may use your GitHub sign-in until you sign in inside it. Qwen Code and Pi ask you to sign in when they open.

Antigravity and Cursor keep one login at a time: `lmr switch agy` or `lmr switch cursor` signs in with another.

## Desktop apps

`lmr app` lists them; `lmr app claude work` (or `chatgpt`, `antigravity`, `cursor`) opens a separate window signed in as that account, leaving your usual window as it is. Sign in once per account, with your usual window of that app quit, because the browser hands the sign-in to whichever one opened first. Antigravity accounts are added with `lmr app add antigravity work`. macOS; on Windows, Claude and Antigravity when installed in their usual folders (not yet tried there).

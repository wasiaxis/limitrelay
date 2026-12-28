# Changelog

## 0.17.3

- **How to pay, with a copy button on every line.** In the widget under For supporters, on the phone page, on the sponsor page, and with `lmr supporter pay`.
- **I have paid:** one press opens a WhatsApp message or an email to us that is ready to fill in: name, email, company, amount and the receipt.
- **Moving to another AI is as easy as changing account.** From any AI to any other, in the same tab, within a few seconds. `/lmr switch claude work` typed in OpenCode or any other chat moves that chat to that account, and **Move work to another AI** in the widget moves an open chat where it is.
- **The whole conversation goes along, however often you move.** From Claude to Codex to Qwen: the last one still knows what you asked the first. An older chat is never handed over by mistake when you move on before saying anything.
- **New chats open in a tab** of the terminal that is open already: Terminal and iTerm2 on Mac, Windows Terminal, and GNOME Terminal, Xfce, Ptyxis and Konsole (with its single-process setting on) on Linux. A window opens only when there is none. Terminal on Mac needs the Accessibility permission for this.
- **The update window closes by itself** once the update is in, and stays open only when something went wrong.
- Fixed: a move could take a minute in a large project. The safety copy of your files now takes about a second; new files over 20 MB are left out of it.
- **Your supporter key in one step.** The widget's first page has a line for it, and so has the right-click menu on Windows. LimitRelay finds the app file in Downloads or on the Desktop by itself, says so when it is the one thing left, and then offers what to do next: connect your phone or another PC.
- **The web link sets itself up.** Cloudflare's program, which it needs, is fetched and checked by itself the first time, on every system and without an administrator.
- Fixed on Windows: a page of the widget jumped back to the top while you were scrolling it.

## 0.17.2

- **See what supporters get.** The widget, the phone page and `lmr supporter` show each feature with a lock. Choose one to read what it does and ask us for it; a key goes in there too. Support starts at $5 a month.
- **A clear card in the terminal** when a supporter feature is not open yet, with buttons to ask for it or put in a key. Before, it was one bare line.
- `lmr pc share` shows the line to type in a box, with a countdown, and says when the other PC is connected.
- Fixed: links with more than one part, such as a prepared email, opened cut short on Windows.

## 0.17.1

- **Paste pictures into any AI.** Copy a picture, or several files at once, and press Ctrl+V in the chat: all of them are attached, up to 20.
- **One-press shortcuts in every AI:** F2 to speak, F4 to add pictures. `lmr keys`, or Ctrl+] then `h` in a chat, shows every key.
- **Speak and picture are coloured buttons now,** 🎤 and 📷 right after the line of your limits in Claude Code, with their keys below.
- **Your other PCs from this one, for supporters.** Pick one under Computers in the widget, or type `lmr pc`: its screen opens in a window, with your mouse, keyboard and one clipboard. Mac, Windows and Linux in any mix.
- Fixed: "not started" and "week" ran into each other in Claude Code's panel.

## 0.17.0

- **Every command works inside every AI chat.** Type `/lmr` and any command in the chat box, such as `/lmr switch`, `/lmr remote` or `/lmr relay codex`, in Claude Code, Codex, Antigravity, OpenCode, Copilot CLI, Cursor CLI, Qwen Code, Kimi Code, DeepSeek, Pi or an AI you added. LimitRelay takes it before the AI sees it, so it costs no tokens and works when that AI is out. `Ctrl+]` then `l` does the same.
- **Be told when an AI needs you.** A card in the corner names the AI and the project and shows the question; a click opens that very chat, not just the terminal. It goes away when you answer, and does not come when you are already looking at the chat. `lmr alerts all|asks|off|test`.
- `lmr jump` goes to the chat that asks you something.
- **Speak and add pictures at the computer too.** On the right of the panel, in every AI: Ctrl+] then `v` or `p`, or `lmr speak` and `lmr picture`. The words and pictures go into the message box, to read over before you send. Your computer writes down what you say, in any language; the sound goes to no company.
- **Refresh, also for accounts you are not using.** A button in the panels, `lmr refresh`, and by itself every ten minutes. Claude accounts no chat is using now show their real figures; it costs no tokens.
- Fixed: long account names pushed the figures of Claude Code's panel out of line.
- **Kimi Code** joins the list: the panel, second accounts, remote control, and moving work to and from it.
- Fixed: after a crash or a killed window, the terminal panel could stay running unseen.
- Fixed: remote control showed a finished chat as still working.
- **For supporters:** a full phone app, with whole conversations, pictures, speech, a web link without Tailscale, the whole computer on your phone, several computers in one app and notifications. [How to get it](SPONSORS.md#for-supporters). Remote control as it was stays free.

## 0.16.0

- **Remote control.** `lmr remote` shows a code; scan it, and your phone sees every open AI chat from anywhere: who is working, waiting or asking. Answer, write, stop, move the chat to another account or AI, or start a new one. It runs on your own computer over your own Tailscale network, with no server of ours, and is off until you turn it on. [How it works](docs/remote.md).
- **Widget: reset times beside every account.** The 5-hour limit shows the time it starts again, the weekly one the date.
- **A running clock in the terminal panel** and in Claude Code: large digits in a wide window, small ones otherwise. `lmr clock 24` for 24 hours, `lmr clock off` to hide it.
- **When each AI last worked.** An AI that is out says since when and when it is back, and a session ends with its start, end and length.
- **Widget: every account shows its usage.** Press an account to see its 5-hour and weekly limits and when each resets; the lists show the figures too.
- **Moving to another AI carries much more.** The next AI gets the conversation in order with every command, edit and result, the plan, the files changed, earlier summaries and where it stopped, and can search the whole conversation. Before, it got 14 messages and 4 replies.
- Fixed: from newer OpenCode versions, none of the AI's replies came along.
- Fixed: with several Claude chats open in one folder, a move could take the wrong one.
- **Refresh** and **Check for updates** are always in sight at the top of the widget, on every system, and say what they are doing. **Settings, Restart the widget** helps when something looks stuck.
- Windows: desktop apps installed from the Microsoft Store or as a package (Claude, ChatGPT) are now found. Every app has its own **Add an account**, apps you do not have show where to get them, and Cursor joins the list.
- New page: [questions about AI coding limits](docs/faq.md).

## 0.15.0

- **Check for updates** in the widget's Settings (on Linux, in the panel and the tray menu): see your version and when it was last checked, ask now, and update from the same row. An update you missed or put off comes back.
- Fixed: with several chats open, the same limit notification could come again and again. Each warning now comes once until the limit resets.
- Fixed: a chat open in two windows made its account's figure jump between two values.

## 0.14.1

- Windows: an update could leave LimitRelay without its files, so that `lmr` said "Cannot find module" and the widget stopped updating. The old version is now moved aside and comes back if setup cannot finish, open chats are not closed, and `lmr update` waits until setup is done. Already affected? Run the setup file once; your settings and accounts are kept.
- Windows: a widget whose program is gone says so, instead of showing old figures.

## 0.14.0

- **Switch account from anywhere.** One account at its limit? Press Ctrl+] then `a` in the terminal panel, press **continue as** in Claude Code, or choose **Switch account** in the widget. Each account shows how much of it is used.
- It works for every AI: Claude and Codex keep the same conversation, Copilot, OpenCode, Qwen Code and Pi start by reading a summary, and Antigravity and Cursor sign in with the other account and reopen your last conversation.
- The widget can bring your open chats along, and asks first. `limitrelay switch <tool> <name> --all` does the same.
- Adding an account is one key (`n`) in the terminal panel, and a line under each AI in the widget.
- New: `/switch work` in Claude Code, **LimitRelay: switch account** in VS Code, and `limitrelay switch` with a list to choose from.
- Short forms for everyday commands, such as `lmr sw` for `lmr switch`; `lmr help` lists them.
- Copilot, Qwen Code and Pi chats can now be read when you move work from them to another AI.
- Fixed: with two accounts, the switch button ran over the edge of the panel in Claude Code.
- The docs now show the terminal panel, the Claude Code panel and the status line.

## 0.13.2

- Fixed: after a reset, Claude's 5-hour limit disappeared from the panels until its next use. It now stays and shows 0% used.

## 0.13.1

- Limits are now shown at once everywhere. When a limit resets, or any window uses some of it, every panel, widget and status line showing that account follows within about a second; before, it took up to a minute.
- Fixed: a limit that Claude gave back early stayed at its old, higher figure until the reset time. The figure now follows Claude's own.
- Fixed: a chat left idle over a reset could bring the old figure back.
- Codex is asked again as soon as one of its chats does something. An idle Claude Code status line keeps up with your other windows (every 3 seconds; change `refreshInterval` in Claude Code's settings).

## 0.13.0

- **Feedback** button in the widget and `limitrelay feedback`: say what you love or what is wrong. It opens a page; nothing is sent until you submit it.
- Setup now asks whether to share anonymous feature counts, so we know what to work on. The answer is no unless you say yes, and an update never turns it on. No names, accounts, chats, files or ID, and no server of ours: see [how it works](SECURITY.md#anonymous-feature-counts). `limitrelay counts` shows it and turns it on or off.

## 0.12.4

- A new version now announces itself: a card in the corner with **Update now**, **Later** (off for a day) and **What's new**, and a line under the name in the widget until you update. macOS, Windows and Linux. `limitrelay update --preview` shows the card without installing anything.

## 0.12.3

- A copy installed from the `.deb` or `.rpm` package is now named as such, with the `apt` or `dnf` command that removes it.

## 0.12.2

- Windows setup: LimitRelay is its own app (`LimitRelay.exe`) with its own icon, listed in the Start menu, with an optional desktop icon, a branded setup and an optional link to sponsor. Opening it shows the panel, and when LimitRelay is already there, setup asks what to do: repair, update or uninstall it; or replace a copy from npm, Scoop, pnpm, Yarn, Bun or the PowerShell command, moving your status lines over first.
- Every system: setup finds a copy installed another way (npm, Homebrew, Scoop, pnpm, Yarn, Bun, the install scripts) and offers to keep just one. `limitrelay copies` does the same at any time; the Linux installer also asks to update or uninstall when run again.
- The Windows and Linux setups now connect your AI tools themselves (status lines and the terminal panel), so there is no `limitrelay setup` step afterwards.
- Uninstalling on Windows shows LimitRelay's own window, which asks why. Nothing is sent unless you submit the page it opens.
- One widget only, the newest: a widget left running by an older or different copy is replaced instead of blocking the new one.
- A "♥ Sponsor" button beside the name at the top of the widget (hidden with the links, under Style).

## 0.12.1

- The npm page links to the sponsor page.

## 0.12.0

- The focus timer, breaks and reset alerts now ring with the system's alarm sound. `"sound": false` in the configuration keeps them quiet.
- A Windows setup file (`LimitRelay-Setup-x64.exe`) and one-file Linux installers (`.run`, x64 and arm64), with Node.js inside. `limitrelay update` updates them.
- A running timer shows on the widget with Pause, +5 min and Stop, and as `lmr focus pause`, `resume`, `add` and `stop`.

## 0.11.0

- The widget opens on a clock with the time and date. Click it for a calendar, month by month. Hide it under Style, or with `lmr widget clock hidden`.
- "Will it last?": weekly and monthly limits now warn when your pace since they started would use them up early, and their bars carry a mark for where an even pace would be.
- A focus timer (25 minutes, then a 5 minute break) and a short task list, in the widget and as `lmr focus` and `lmr task`. A task can be handed to the AI with the most room.
- "Tell me when it's back": pick a high limit and get a note when it starts again, from the widget or with `lmr remind`.
- A drop-down taller than the screen scrolls, and keeps the layout you chose instead of switching to one-line cards.

## 0.10.0

- `lmr` is a short name for `limitrelay`.
- `help` fits one screen with the everyday commands; `help all` lists every command, and `help <command>` explains one with examples. `<command> --help` does the same.
- A mistyped command suggests the right one.
- The command reference is reorganised by task, and the README lists the everyday commands.
- The first run asks three questions and sets up what you say yes to: the panel, the widget, a second account. `lmr guide` asks them again.
- The widget offers to switch account, or to move work to another AI, once the account in use is 50% used. Change the level under Settings or with `lmr offer`.
- When the account in use is at its limit, the widget offers "Continue when free": pick the project, and its chat reopens when the limit starts again.

## 0.9.0

- History and usage, in the widget on macOS, Windows and Linux: a chart of the last 24 hours and 7 days for each account, tokens per project, and Claude Code's own cost estimate per account. `limitrelay usage` prints the same.
- When the account in use runs high and another has much more room, the widget offers to switch in one click, and the alert names it.
- Linux has a panel like the Mac's and Windows': cards, accounts, desktop apps, history and links. Choose "Open panel" in the tray menu, or middle-click the icon.

- The Claude status line has the breathing dot on every system, and shows the account as a badge.
- A new version is noticed sooner: when the widget starts, then every hour.
- Windows: the small taskbar icon shows the update arrow too.

## 0.8.3

- Intel Macs: the pop-up windows and the menu bar widget open. They were refused at start.
- The widget no longer takes the account of whichever window started it: it could mark the wrong account as in use.
- The Claude panel always marks the account its own chat is signed in to.
- Two windows on two accounts: both are marked in use, and neither is greyed out.
- The Mac widget shows the breathing dot on the account in use.
- `limitrelay setup` adds the Claude panel, with its `/limits` command, instead of leaving it to two commands typed by hand.
- Account chips show what is in use with the breathing dot, under Terminal and under Desktop apps, with a clearer key to the marks.
- Long account names are shown in full, and an unnamed login is called "main" everywhere.
- A widget started at login finds your tools again: accounts, Antigravity among them, were missing from its lists.
- Renaming an account keeps its figures.
- The Claude panel says when it was updated and the window needs a restart.
- `limitrelay update` on a git checkout goes back to `main` when another branch holds nothing of its own, instead of failing, or reporting an update that did not happen.

## 0.8.2

- Windows: the figures now sit on the taskbar, and a click opens a panel like the one on macOS (the tray icon remains as a fallback)
- Windows: Accounts, Style and Settings are pages inside the panel, with the moving border, keyboard control and the taskbar icon and text choices
- Windows: the figures stay at the left of the taskbar (`widget place right` puts them by the clock). With little room (large scaling, many apps) they shrink to a small ring instead of covering icons
- Windows: resting the pointer on them opens the same panel, and it closes when the pointer leaves; a click keeps it open
- Windows: the dashboard, the panel under a CLI and the status line have a cleaner look made for Windows Terminal: fine bars, aligned columns and the time left until each reset
- Windows: the account in use has a pulsing dot, in the taskbar panel, the panel under a CLI and the dashboard; the taskbar panel opens on the tab with that account
- The name you give an account shows everywhere, also when it is the only one: the panel under a CLI, the dashboard, the status line and the plugins
- Windows: the chosen layout is kept on a small or enlarged screen; cards that do not fit scroll
- Windows: a change of display scaling is followed at once, sharp and in the right place
- Every account, in the terminal and in a desktop app, opens a menu of what can be done with it: rename, sign in, sign out or remove are one click, not a second list
- Two LimitRelay processes saving at the same moment on Windows no longer fail with EPERM
- The terminal accounts list now includes Antigravity: open it or sign in from there, and on Windows see which account it is
- New versions are noticed within a few hours instead of a day, and a check that fails is tried again after 15 minutes
- The widget restarts itself after an update, however LimitRelay was updated

## 0.8.1

- More than one OpenCode or Copilot account: add, sign in, open and remove from the widget or `limitrelay profile`
- A Desktop apps and Terminal switch on the widget, filtering the usage cards and accounts: every account, a dot on the windows that are open, one click to open; terminal and desktop accounts are kept apart
- Fixed: the "waiting for you to sign in" window covered the browser's sign-in page; it now sits in the top right corner
- Open the Claude, ChatGPT or Antigravity desktop app on another account, in a window of its own, from the widget or `limitrelay app`
- Switch Claude and Codex accounts from the widget
- Fixed: the Windows widget did not appear, and its link row was broken
- Codex is shown as "ChatGPT · Codex", with your plan; a tidier widget menu
- A clearer account screen, with numbered steps for adding an account
- Adding or removing an account from the widget happens in pop-up windows, not a terminal, with Copy link and Paste code while you sign in
- Open one window on one account (`limitrelay open claude work`, or from the widget), leaving other windows as they are
- Tie a project to an account (`limitrelay account here`, or from the widget); status line and panels show which account a window uses
- New LimitRelay pop-up windows on macOS and Windows, in light and dark, worked by mouse or keyboard (arrows, Enter, Esc, number keys); a hand pointer on everything you can click, and a footer with the credit and support links
- Fixed: after switching accounts, an open main chat could record its limits under the new account
- The widget menu: icons on every action, a hand pointer and hover light, Manage accounts at the top, ⌘1–⌘4 for the links on macOS, and a footer with the year, version and "Made with love in Pakistan"
- The widget shows the same direction as the terminal and panel (used; `widget figures left` for room left), labels whose figure is in the menu bar, and follows the chat in use
- A colour of your own for the widget, by its code (`limitrelay widget accent '#ff8800'`)
- macOS: figures show within a second of arriving, the open drop-down asks for newer ones, and an old figure says how old it is
- Fixed: an idle Claude chat could write an older, lower figure over a newer one
- macOS: a moving border on the drop-down (relay, code, pulse or none); it stays still with Reduce Motion
- Light theme with its own colours, readable throughout, whatever mode the system is in; "System" follows the computer's light or dark as it changes
- Customize the widget: light, dark or system theme, six colours, six layouts (tall, wide, compact, tiles, rings, mini), card order, which cards and accounts show, and the menu bar item itself (small 5h and weekly meters, ring, battery, badge or dot; which words; whose figure) (`limitrelay widget customize`, or `widget theme dark`)
- macOS: the drop-down is now LimitRelay's own panel, with hover light, a hand pointer and full keyboard use
- Manage accounts in one place: add, rename, sign in again, use, open or remove; your main login can be renamed, signed in again or signed out

## 0.8.0

- Task queue: `limitrelay queue add`, then `queue run` works through it, waiting for limits to reset
- Checkpoints: your files are saved before a move to another AI; `limitrelay checkpoint restore` puts them back
- Team view through a shared folder: `limitrelay team`
- Warns when Claude, OpenAI or Cursor report an outage (`status` setting); the widget also shows when a limit will run out at your pace
- `limitrelay demo`: an animated tour
- `limitrelay widget`: your limits in the macOS menu bar, Windows notification area or Linux tray, with support and star links, a button to start work in the AI with most room, a start-at-login switch, and an Update button when a new version is out
- A VS Code and Cursor status bar extension, in `extensions/vscode` (not on the marketplace yet)
- Faster: `limitrelay` answers at once from a recent reading and refreshes behind (`--fresh` asks now)
- `limitrelay go "task"`: starts whichever AI has the most room, on your task
- `limitrelay mcp`: agents in Claude Code, Codex and others can ask what is left before starting big work
- `limitrelay check <tool>`: exit codes for scripts and scheduled jobs
- `limitrelay line`: your limits in tmux, Starship or the shell prompt
- Move work from Cursor CLI with its recent conversation

## 0.7.1

- Releases are now published to npm automatically: `npm install -g limitrelay`
- No change to how LimitRelay works

## 0.7.0

- `limitrelay accounts`: room left on every account, and a menu to pick, add or remove one
- `limitrelay use work` without naming the tool
- `limitrelay wait`: continues your Claude or Codex chat when the limit starts again
- A warning when a weekly limit is being spent faster than the week passes
- Pi support
- A sponsor page
- GitHub Copilot's monthly allowance, read through the `gh` command
- Redesigned welcome, setup, uninstall, health check, update, help and installers

## 0.6.0

- The full boxed panel, as in Claude Code, under Codex, Antigravity, OpenCode and others on macOS, Linux and Windows (`panel compact` for two lines; small windows use two by themselves)
- Native status lines: a LimitRelay footer in Codex (pick **LimitRelay limits** in `/statusline`) and an OpenCode sidebar and home-screen plugin, both added by `limitrelay setup`
- Redesigned two-line panel
- `limitrelay best`: which AI to use now
- `limitrelay report`: your last seven days, with long account names lined up
- A word of warning when you start an AI that is nearly used up
- `webhook` setting: be told on your phone or chat when a limit resets (off by default)
- Fish shell completion
- `limitrelay tools`, and **more AIs** in the panel: supported and popular CLIs; install, hide, show, reorder or add your own
- `limitrelay setup` offers to install the AI tools you do not have
- `limitrelay tools update`, and `limitrelay trending`: a leaderboard of coding agents and developer tools
- Added Copilot CLI, Cursor CLI and Qwen Code
- Removed Gemini CLI, which Google retired for individual accounts in June 2026
- A monthly check for supported CLIs that have been abandoned

## 0.5.0

- The live panel now works on Windows too (Windows 10 1809 or newer), with nothing extra to install
- Ctrl+] then d: full details over your session
- New dashboard: larger meters, percentage left, time until reset, a 24-hour chart, and where there is most room
- The same meters in the terminal panel, status line and Claude Code panel
- Windows: setup finds the real PowerShell profile, says when scripts are blocked
- Told when a new version is out, or `updates auto` to install it after a session
- A test that runs every command

## 0.4.0

- Separate caps for the 5-hour (97%) and weekly (98%) windows, replacing the single 95% cap
- `limitrelay settings`: change everything from a menu
- Install guide by operating system, on the README and on every release
- Installers and updaters no longer depend on the GitHub API

## 0.3.0

- Licence changed from MIT to Apache 2.0. Earlier releases remain MIT
- Branding rules (`TRADEMARKS.md`) and `NOTICE`
- Contributor guide, maintainer guide and one-command release

## 0.2.1

- One-line installers for macOS, Linux and Windows, with checksum verification
- `.deb`, `.rpm`, `.tar.gz` and `.zip` release files

## 0.2.0

- The panel draws at once from the last reading and refreshes every 3 seconds
- `config`, `handoffs`, `doctor`, `update`, `about`, `version` and `completion` commands
- Welcome and goodbye screens, and a short sign-off after each session
- Tips, "support us" and "suggest a feature" in both panels; "by WasiAxis" branding

## 0.1.1

- Install with Homebrew, Scoop, pnpm, yarn, bun or npm
- Setup writes paths that survive Homebrew and Scoop upgrades

## 0.1.0

First release.

- Usage and reset times for Claude Code, Codex and Antigravity; DeepSeek balance
- Panel under terminal CLIs (macOS, Linux) and inside Claude Code
- Relay to another AI with a handoff file
- Extra Claude and Codex accounts, continuing the same conversation
- Optional automatic switching
- Forecast, notifications, themes and a shareable usage card

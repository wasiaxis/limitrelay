# Features

*`lmr` is short for `limitrelay`; both work.*

![The LimitRelay widget with limits, accounts, history and an update card](widget.png)

## See your limits
- 5-hour, weekly and monthly usage with reset times, for every account
- A forecast of when a limit will fill, and a warning when a weekly or monthly one will not last at your pace
- The best AI to use now: `lmr best`
- History for the last 24 hours and 7 days, tokens per project, and estimated cost per account: `lmr usage`
- Replies and tokens per model, from your own session files: `lmr models`
- Alerts at your warning and critical levels, a note when a high limit starts again, and warnings when a provider has an outage
- A usage card you can share, without account names: `lmr card`

## Keep working
- **Relay** a conversation to another AI, with your recent messages, replies and git status
- **Switch account** from the terminal panel, the Claude panel or the widget, and continue the same Claude or Codex conversation. [How each AI switches](accounts-and-relay.md#switch-in-one-step)
- **Start with the most room:** `lmr go "fix the tests"`
- **Wait:** `lmr wait codex` reopens the chat when the limit starts again; the widget offers "Continue when free"
- **Queue** tasks and run them as limits allow: `lmr queue`
- **Undo:** a checkpoint of your git folder is made before each move: `lmr checkpoint`
- **Automatic switching** at the cap, if you turn it on

## In your terminal

![The LimitRelay panel under a Codex session](images/terminal-panel.png)
*The panel under a CLI, with the keys to switch account or move your work.*

![The LimitRelay panel inside Claude Code](images/claude-panel.png)
*The clickable panel and the status line in Claude Code.*

![The limits of every account, printed by the limitrelay command](images/limits.png)
*`limitrelay` prints every limit.*

All figures in these pictures are samples.

- A boxed panel under Claude Code, Codex, Antigravity, OpenCode, Copilot CLI, Cursor CLI, Qwen Code, or any CLI you start with `lmr run`
- A clickable panel inside Claude Code
- A running digital clock, with large digits in a wide window (`lmr clock 24`, `lmr clock off`)
- When each AI last worked; for one that is out, since when and when it is back
- Native status lines: a LimitRelay footer in Codex, and an OpenCode sidebar and home-screen plugin
- Four colour themes, including a colour-blind safe one
- One line for tmux, Starship or your prompt: `lmr line`

## The widget (`lmr widget`)
- Every limit by the clock, in the macOS menu bar, the Windows taskbar or the Linux tray
- Six layouts, light and dark, ready-made colours or your own, and a choice of what shows beside the clock
- Accounts for the terminal and for desktop apps: add, rename, sign in, open or remove with a click
- **Switch account** lists every AI and login with what each has used; a click changes over, and offers to bring open chats along
- Offers to switch account or move work when the one in use runs high
- A card when an AI asks you something or has finished: a click opens that very chat.
- A clock and calendar, a focus timer that rings, a short task list you can hand to an AI, and reset alerts
- A card when a new version is out: update now, later, or read what is new
- **Refresh** and **Check for updates** are always in sight under the summary, and say what they found
- Claude, ChatGPT, Antigravity and Cursor desktop apps, each with its own **Add an account**
- Press any account to see its limits and when each resets
- A **Feedback** button to tell us what you love or what is wrong

## Inside every AI chat (`/lmr`)
- Any LimitRelay command, typed in the chat box of any AI: `/lmr switch`, `/lmr relay codex`, `/lmr remote`
- The AI never sees it: no tokens, and it works at the limit

## From your phone (`lmr remote`)
- Every chat opened through LimitRelay, whichever AI it is, with who is working, waiting or asking you something
- Read the screen, answer a question, write the next message, or stop it
- Move the chat to another account or another AI when a limit is reached, and start a new chat on the computer
- All your limits and resets
- Private: your computer serves the page, over your own Tailscale network. [How it works](remote.md)

**♥ For [supporters](../SPONSORS.md#for-supporters)**
- The full phone app: whole conversations, pictures, speech, recent chats, any folder, and a web link without Tailscale
- The whole computer on your phone: screen, mouse and keyboard
- Your other PCs from this one: `lmr pc`, or **Computers** in the widget. Mac, Windows and Linux in any mix, with one clipboard
- Several computers in one app, and notifications when an AI needs you

## Accounts
- Second logins for Claude, Codex, OpenCode, Copilot, Qwen Code and Pi; Antigravity and Cursor change account by signing in again
- Claude, ChatGPT and Antigravity desktop apps, each account in a window of its own
- A project folder that always uses the same account: `lmr account here`

## Teams, agents and scripts
- Your agents can check what is left before a big job: `lmr mcp`
- Your team's room through a shared folder, with no server: `lmr team`
- Exit codes and JSON for scripts: `lmr check claude --max=90`, `lmr --json`

## Install, update, remove
- Setup files for Windows and Linux that bring Node.js and connect your AI tools; also npm, Homebrew, Scoop, `.deb` and `.rpm`
- Finds another copy of LimitRelay and offers to keep just one: `lmr copies`
- `doctor` checks the setup, `update` gets the newest version, and `uninstall` undoes every change to your files

## Private
- No server and no account with us. [What leaves your computer](../SECURITY.md#what-leaves-your-computer) is listed in full
- Anonymous feature counts are off unless you say yes: `lmr counts`

## Recommended first steps

| If you | Try |
|--------|-----|
| use one AI | `lmr guide`, and watch the reset times |
| use two or more | **Ctrl+]** then `r` when a limit is close |
| have a second account | `lmr account add claude work` |
| run long tasks | `lmr queue`, or `lmr auto on` (read your provider's terms first) |
| teach or present | [Highlights and demo script](highlights.md) |

## Missing something?

[Send feedback](https://github.com/wasiaxis/limitrelay/issues/new?template=feedback.md&title=Feedback), press **Ctrl+]** then `!` in the panel, or see the [roadmap](ROADMAP.md).

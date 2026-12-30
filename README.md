# LimitRelay: usage limits for Claude Code, Codex, Copilot and Antigravity

[![Tests](https://github.com/wasiaxis/limitrelay/actions/workflows/test.yml/badge.svg)](https://github.com/wasiaxis/limitrelay/actions/workflows/test.yml) [![npm](https://img.shields.io/npm/v/limitrelay)](https://www.npmjs.com/package/limitrelay) [![Licence](https://img.shields.io/badge/licence-Apache--2.0-blue)](LICENSE)

**See your AI coding limits in one place. When one runs out, your work moves on.**

LimitRelay is an AI usage tracker and account switcher. It shows the 5-hour, weekly and monthly limits of Claude Code, OpenAI Codex, GitHub Copilot and Google Antigravity, and when each resets, under your terminal CLI and in your menu bar, taskbar or tray. When you hit a limit, one key hands your conversation to another AI or account. Free and open source, for macOS, Windows and Linux.

![The LimitRelay widget with limits, accounts, history and an update card](docs/widget.png)
*The macOS widget, with sample figures.*

**[Install](#install)** · [Questions](#questions) · [Features](docs/features.md) · [Commands](docs/commands.md) · [♥ Sponsor](SPONSORS.md)

Useful to you? **[Star it](https://github.com/wasiaxis/limitrelay)** so that others can find it.

## What it does

**See every limit**
- 5-hour, weekly and monthly usage with reset times, for every account
- When each AI last worked, and since when one has been out
- A warning when a limit will not last at your pace, and which AI has the most room
- History for the last 24 hours and 7 days, tokens per project and estimated cost per account

**Keep working when one runs out**
- **Relay:** press `Ctrl+]` then `r`, and another AI starts by reading your recent messages, replies and git status
- **Switch account:** carry on the same Claude or Codex chat on a second login, from the terminal, the Claude panel or the widget; Copilot, OpenCode, Qwen Code, Pi, Antigravity and Cursor change account too
- **Or wait:** `lmr wait codex` reopens the chat when the limit starts again, and `lmr queue` runs tasks as limits allow
- **Automatic switching** at the level you choose, if you turn it on
- **Inside any chat:** type `/lmr switch`, `/lmr relay codex` or any other command in the chat box of any AI; it costs no tokens
- **From your phone:** `lmr remote` shows your open chats anywhere; answer, write, or move them to another AI ([how](docs/remote.md))

**All your chats in one app**
- `lmr chat` or the LimitRelay icon: every AI's chats in one window, on a Mac, Windows and Linux
- Choose the model, how long it thinks and what it may do with one press
- See what an AI changed line by line, undo a file, commit or make a pull request
- Paste with its layout, open and save the files an AI names, listen to an answer or translate it
- Scheduled tasks, and updates for all your AIs in one place

**Right where you work**
- One panel with a running clock under Claude Code, Codex, Antigravity, OpenCode, Copilot CLI, Cursor CLI, Qwen Code, Kimi Code and Pi
- A widget in the menu bar, taskbar or tray: six layouts, light and dark, your own colour
- Claude, ChatGPT and Antigravity desktop apps, each account in its own window
- A clock and calendar, a focus timer, a short task list, and a note when a limit is back

**Yours**
- No server, no account with us and no npm dependencies
- No usage data unless you choose to share [anonymous feature counts](SECURITY.md#anonymous-feature-counts)
- `lmr uninstall` undoes every change it made

## In your terminal

**Under Codex, Antigravity, Copilot, OpenCode and others**, the panel sits below the AI. Press `Ctrl+]`, then a key, to switch account or move your work.

![The LimitRelay panel under a Codex session, with every account and the keys to switch](docs/images/terminal-panel.png)

**Inside Claude Code**, the panel is clickable, and a status line shows the account you are on.

![The LimitRelay panel and status line in Claude Code, offering to continue on the account with more room](docs/images/claude-panel.png)

*Sample figures. [More pictures](docs/features.md#in-your-terminal).*

## Install

Pick your system. **Not sure what to choose? Use the first option under your system.**

LimitRelay runs on [Node.js](https://nodejs.org) 18 or newer. Homebrew, Scoop, apt and dnf install it for you; for the other ways, install it first (the **LTS** button on nodejs.org).

### Any system, with npm

```bash
npm install -g limitrelay
```
Then run `lmr setup`.

### macOS

Open **Terminal** and paste one of these.

**Installer**
```bash
curl -fsSL https://raw.githubusercontent.com/wasiaxis/limitrelay/main/install.sh | bash
```

**Homebrew**
```bash
brew tap wasiaxis/tap
brew trust wasiaxis/tap
brew install limitrelay
```

### Windows

Open **PowerShell** and paste one of these.

**Installer**
```powershell
irm https://raw.githubusercontent.com/wasiaxis/limitrelay/main/install.ps1 | iex
```

**Setup file** (Node.js inside, connects your AI tools for you): download `LimitRelay-Setup-x64.exe` from the [latest release](https://github.com/wasiaxis/limitrelay/releases/latest) and run it. It is not code signed yet, so Windows may warn: **More info**, then **Run anyway**.

**Scoop**
```powershell
scoop bucket add wasiaxis https://github.com/wasiaxis/scoop-bucket
scoop install limitrelay
```

### Linux

**Installer** (any distribution)
```bash
curl -fsSL https://raw.githubusercontent.com/wasiaxis/limitrelay/main/install.sh | bash
```

**Setup file** (Node.js inside): download `limitrelay-linux-x64.run` (`arm64` for ARM computers) from the [latest release](https://github.com/wasiaxis/limitrelay/releases/latest), then
```bash
sh limitrelay-linux-x64.run
```

**Debian, Ubuntu, Mint:** download the `.deb` from the [latest release](https://github.com/wasiaxis/limitrelay/releases/latest), then
```bash
sudo apt install ./limitrelay_*_all.deb
```

**Fedora, RHEL:** download the `.rpm`, then
```bash
sudo dnf install ./limitrelay-*.noarch.rpm
```

**Homebrew on Linux:** the same three commands as on macOS.

### JavaScript package managers (any system)

| Manager | Command |
|---------|---------|
| pnpm | `pnpm add -g ARCHIVE` |
| yarn (classic) | `yarn global add ARCHIVE` |
| bun | `bun add -g ARCHIVE` |
| npm | `git clone https://github.com/wasiaxis/limitrelay.git && cd limitrelay && npm install -g .` |

`ARCHIVE` is `https://github.com/wasiaxis/limitrelay/archive/refs/tags/v0.17.4.tar.gz`. With npm, keep the cloned folder: the command runs from it.

### Then, on every system

From here on you can type `lmr` instead of `limitrelay`. Both are the same command.

```bash
lmr guide    # sets everything up, one question at a time
lmr doctor   # checks everything is in order
```

The Windows and Linux setup files connect your AI tools themselves, so you can skip `guide`. Sessions that were already open show LimitRelay once you reopen them.

Open a new terminal tab and start `claude`, `codex`, `agy`, `opencode`, `copilot`, `cursor-agent` or `qwen` as usual. `lmr update` keeps LimitRelay current and `lmr uninstall` undoes the setup. In any of those windows, `Ctrl+]` then `d` shows the full details. The panel needs `python3` on macOS and Linux, and Windows 10 (1809) or newer on Windows.

The [getting started guide](docs/getting-started.md) walks through it step by step.

## Everyday commands

Type the short one, the long one, or mix them: every command works each way.

| Short | Long | Does |
|-------|------|------|
| `lmr` | `limitrelay` | see your limits and reset times |
| `lmr gd` | `limitrelay guide` | set it up, one question at a time |
| `lmr claude`, `lmr codex` … | `limitrelay claude` … | open your AI CLI with the panel under it |
| `lmr sw` | `limitrelay switch` | see every account and change to another |
| `lmr sw work` | `limitrelay switch work` | inside a chat, continue it on that account |
| `lmr r` | `limitrelay relay` | move your work to another AI |
| `lmr go "fix the tests"` | `limitrelay go "fix the tests"` | start the AI with the most room |
| `lmr acc` | `limitrelay accounts` | add and manage accounts from a menu |
| `lmr use work` | `limitrelay use work` | open new windows with that account |
| `lmr wg` | `limitrelay widget` | put your limits in the menu bar, taskbar or tray, with a clock and calendar |
| `lmr focus` | `limitrelay focus` | start a focus timer |
| `lmr task` | `limitrelay task` | keep a short task list |
| `lmr remind` | `limitrelay remind` | get a note when a high limit starts again |
| `lmr usage` | `limitrelay usage` | see tokens per project and cost per account |
| `lmr set` | `limitrelay settings` | change limits, colours and alerts |
| `lmr dr` | `limitrelay doctor` | check that everything works |
| `lmr up` | `limitrelay update` | get the newest version |
| `lmr feedback` | `limitrelay feedback` | tell us what you love or what is wrong |

**`lmr` is short for `limitrelay`.** They are the same command, so use whichever you like. Everyday commands have an even shorter word, such as `lmr sw` for `lmr switch`: see [short forms](docs/commands.md#short-forms).

In the terminal, `lmr help` shows these, `lmr help all` shows everything and `lmr help <command>` explains one. The [command reference](docs/commands.md) has them all.

## Questions

**How do I see my Claude Code usage limit and when it resets?** Run `lmr` for the 5-hour and weekly limits, how much is used and the reset times. `lmr widget` keeps them in the macOS menu bar, the Windows taskbar or the Linux tray.

**Claude Code says "usage limit reached". What can I do?** Press `Ctrl+]` then `r` to continue in Codex, Copilot or another AI, `Ctrl+]` then `a` to continue the same chat on another account, or run `lmr wait claude` to reopen it when the limit resets.

**Can I track Codex, Copilot and Antigravity limits too?** Yes, side by side with Claude Code. The [compatibility table](#compatibility) says what each tool reports.

**Can I use two Claude Code or Codex accounts?** Yes: `lmr acc` adds a login and `lmr sw` changes to it. Read the [note on multiple accounts](#a-note-on-multiple-accounts) first.

**Does it send my code or logins anywhere?** LimitRelay has no server. [What leaves your computer](SECURITY.md#what-leaves-your-computer) is listed in full.

[More questions and answers](docs/faq.md)

## Compatibility

| Tool | Panel | Limits shown | Extra accounts | Relay from | Relay to |
|------|:-----:|:------------:|:--------------:|:----------:|:--------:|
| Claude Code | yes | 5-hour, weekly | yes | yes | yes |
| Codex | yes | 5-hour, weekly | yes | yes | yes |
| Antigravity (`agy`) | yes | 5-hour, weekly | desktop app; in the terminal, sign in again | yes | yes |
| OpenCode | yes | not reported by the tool | yes | yes (Node 22.5+) | yes |
| Copilot CLI | yes | monthly, through `gh` | yes | yes | yes |
| Cursor CLI | yes | not read yet | sign in again | folder state only | yes |
| Qwen Code | yes | not read yet | yes | yes | yes |
| Pi | yes | not read yet | yes | yes | yes |
| DeepSeek API | shown in the panel | balance, with `DEEPSEEK_API_KEY` | no | no | no |

Any other CLI gets the panel too: `lmr run <cli>`.

## Documentation

| Guide | What it covers |
|-------|----------------|
| [Getting started](docs/getting-started.md) | Install, set up, first switch |
| [Features](docs/features.md) | Everything it does, and what to try first |
| [Commands](docs/commands.md) | Every command and key |
| [Shortcuts](docs/shortcuts.md) | The keys that work in every AI, on one page |
| [Accounts and relay](docs/accounts-and-relay.md) | Second logins, handoffs, automatic switching |
| [Remote control](docs/remote.md) | Your open chats on your phone, from anywhere |
| [Configuration](docs/configuration.md) | Themes, thresholds, files and environment variables |
| [Questions](docs/faq.md) | Usage limits, resets, accounts and moving between AIs |
| [Troubleshooting](docs/troubleshooting.md) | Common problems and fixes |
| [Architecture](docs/architecture.md) | How it works, for contributors |
| [Highlights](docs/highlights.md) | Talking points and a demo script for tutorials |
| [Privacy and security](SECURITY.md) | What is read, stored and sent |
| [Contributing](CONTRIBUTING.md) · [Changelog](CHANGELOG.md) · [Roadmap](docs/ROADMAP.md) | |

## Project status

LimitRelay is young and moves quickly. What has been checked:

- **By hand on macOS:** usage readings, the widget, the terminal panel and accounts.
- **By hand on Windows:** the setup file, updating, uninstalling, the widget and the terminal panel, on one computer.
- **By automated tests on every change:** macOS, Ubuntu and Windows. Account switching and relay use stand-in CLIs there.
- **Least tried:** Linux desktops, and a switch or relay in the middle of a live task. [Tell us how it goes](https://github.com/wasiaxis/limitrelay/issues/new?template=feedback.md&title=Feedback).

## A note on multiple accounts

Using more than one account to work around usage limits may conflict with a provider's terms. Read your provider's current terms before you use the account features or automatic switching. LimitRelay is not affiliated with or endorsed by Anthropic, OpenAI, Google or DeepSeek.

## Help it grow

- [Star the repository](https://github.com/wasiaxis/limitrelay), so others can find it
- [Send feedback](https://github.com/wasiaxis/limitrelay/issues/new?template=feedback.md&title=Feedback), [report a bug](https://github.com/wasiaxis/limitrelay/issues/new?template=bug_report.md) or [suggest a feature](https://github.com/wasiaxis/limitrelay/issues/new?template=feature_request.md)
- [Support LimitRelay](SPONSORS.md#for-supporters) to keep it free and working on every system. Supporters get the full phone app, their other PCs in a window, and notifications on the phone
- Contribute: start with [CONTRIBUTING.md](CONTRIBUTING.md) or an issue where [help is wanted](https://github.com/wasiaxis/limitrelay/labels/help%20wanted). Testing on your system helps as much as code.
- Work with us: [info@wasiaxis.com](mailto:info@wasiaxis.com) · [wasiaxis.com](https://www.wasiaxis.com/) · [WhatsApp](https://wa.me/923156877105)

Which coding agents, MCP servers and developer tools are people using? See the [leaderboard](LEADERBOARD.md).

Gemini CLI is no longer listed: Google moved individual accounts to Antigravity in June 2026. With a paid Gemini key it still works through `lmr run gemini`.

## Code signing and privacy

Release files are not code signed yet: see the [code signing policy](CODE_SIGNING.md). LimitRelay has no server and sends no usage data unless you turn on [anonymous feature counts](SECURITY.md#anonymous-feature-counts); [what leaves your computer](SECURITY.md#what-leaves-your-computer) is listed in full.

**Remove it:** `lmr uninstall`, then remove it the way you installed it (Windows setup: Settings, Apps; Linux `.run`: run it with `--uninstall`).

## Licence

[Apache 2.0](LICENSE) © 2026 WasiAxis (Waseem Saleem Samejo). The WasiAxis and LimitRelay names and branding are not covered by it: see [TRADEMARKS.md](TRADEMARKS.md). Versions up to 0.2.1 were released under the MIT licence.

---

Built and maintained by [WasiAxis](https://www.wasiaxis.com/).

# LimitRelay

**See your AI coding limits under whichever CLI you are using, and move your work on when one runs out.**

LimitRelay shows 5-hour and weekly usage for Claude Code, Codex and Antigravity in one place, keeps that view on screen inside your terminal CLIs, and hands your conversation to another account or another AI with one key.

**♥ [Sponsor LimitRelay](SPONSORS.md)** to keep it free and working on every system · bank transfer, any amount

> **Status: early release.** Developed and tried mostly on macOS. See [what has and has not been verified](#project-status).

```
  … your AI CLI runs here, unchanged …

  LimitRelay │ Codex 5h ░░░░░░░░ 0% ↻2:07pm wk █░░░░░░░ 12% ↻Sun 5:01pm │ Claude 5h 15% wk 92%
  Ctrl+] then a key: switch account or move your work to another AI
```
*Illustration with sample figures.*

![LimitRelay: limits, one-click switch and history](docs/demo.gif)

## Highlights

- **One panel, every CLI.** Claude Code, Codex, Antigravity, OpenCode, Copilot CLI, Cursor CLI and Qwen Code get the same panel.
- **Native status lines.** Codex gets a LimitRelay footer, and OpenCode a sidebar and home-screen plugin, both set up with `limitrelay setup`.
- **Relay.** Move a conversation to another AI. It starts by reading your recent messages, the last replies and your git status.
- **Multiple accounts.** Add a second Claude or Codex login and continue the same conversation on it.
- **Automatic switching** (opt-in) when a limit reaches the cap you choose.
- **Forecast and alerts.** "Full around 3:40pm at this pace", plus desktop notifications.
- **A widget by the clock.** Your limits in the menu bar, taskbar or tray, with a clock and calendar, a focus timer with an alarm, a task list and alerts for when a limit is back.
- **Local only.** No server, no npm dependencies, and no usage data unless you choose to share anonymous feature counts.

## Install

Pick your system. **Not sure what to choose? Use the first option under your system.**

LimitRelay runs on [Node.js](https://nodejs.org) 18 or newer. Homebrew, Scoop, apt and dnf install it for you; for the other ways, install it first (the **LTS** button on nodejs.org).

### Any system, with npm

```bash
npm install -g limitrelay
```
Then run `limitrelay setup`.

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

**Setup file** (Node.js inside): download `LimitRelay-Setup-x64.exe` from the [latest release](https://github.com/wasiaxis/limitrelay/releases/latest) and run it. It is not code signed yet, so Windows may warn: **More info**, then **Run anyway**.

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

`ARCHIVE` is `https://github.com/wasiaxis/limitrelay/archive/refs/tags/v0.12.4.tar.gz`. With npm, keep the cloned folder: the command runs from it.

### Then, on every system

```bash
limitrelay setup       # turn on the panel
limitrelay doctor      # check everything is in order
limitrelay settings    # change limits, colours and alerts from a menu
```

Open a new terminal tab and start `claude`, `codex`, `agy`, `opencode`, `copilot`, `cursor-agent` or `qwen` as usual. `limitrelay update` keeps LimitRelay current and `limitrelay uninstall` undoes the setup. In any of those windows, `Ctrl+]` then `d` shows the full details. The panel needs `python3` on macOS and Linux, and Windows 10 (1809) or newer on Windows.

The [getting started guide](docs/getting-started.md) walks through it step by step.

## Everyday commands

`lmr` is short for `limitrelay`; both work.

| Type | To |
|------|----|
| `lmr guide` | set it up, one question at a time |
| `lmr` | see your limits and reset times |
| `lmr claude`, `lmr codex` … | open your AI CLI with the panel under it |
| `lmr go "fix the tests"` | start the AI with the most room |
| `lmr relay` | move your work to another AI |
| `lmr accounts` | add and manage accounts from a menu |
| `lmr use work` | open new windows with that account |
| `lmr switch` | continue this chat on another account |
| `lmr widget` | put your limits in the menu bar, taskbar or tray, with a clock and calendar |
| `lmr focus` · `lmr task` | a focus timer and a short task list |
| `lmr remind` | get a note when a high limit starts again |
| `lmr settings` | change limits, colours and alerts |
| `lmr doctor` | check that everything works |
| `lmr update` | get the newest version |

In the terminal, `lmr help` shows these, `lmr help all` shows everything and `lmr help <command>` explains one. The [command reference](docs/commands.md) has them all.

## Compatibility

| Tool | Panel | 5-hour and weekly limits | Extra accounts | Relay from | Relay to |
|------|:-----:|:------------------------:|:--------------:|:----------:|:--------:|
| Claude Code | yes | yes | yes | yes | yes |
| Codex | yes | yes | yes | yes | yes |
| Antigravity (`agy`) | yes | yes | no | yes | yes |
| OpenCode | yes | not reported by the tool | no | yes (Node 22.5+) | yes |
| Copilot CLI | yes | not read by LimitRelay | no | folder state only | yes |
| Cursor CLI | yes | not read by LimitRelay | no | folder state only | yes |
| Qwen Code | yes | not read by LimitRelay | no | folder state only | yes |
| DeepSeek API | shown in the panel | balance, with `DEEPSEEK_API_KEY` | no | no | no |

## Documentation

| Guide | What it covers |
|-------|----------------|
| [Getting started](docs/getting-started.md) | Install, set up, first switch |
| [Features](docs/features.md) | Everything it does, and what to try first |
| [Commands](docs/commands.md) | Every command and key |
| [Accounts and relay](docs/accounts-and-relay.md) | Second logins, handoffs, automatic switching |
| [Configuration](docs/configuration.md) | Themes, thresholds, files and environment variables |
| [Troubleshooting](docs/troubleshooting.md) | Common problems and fixes |
| [Architecture](docs/architecture.md) | How it works, for contributors |
| [Highlights](docs/highlights.md) | Talking points and a demo script for tutorials |
| [Privacy and security](SECURITY.md) | What is read, stored and sent |
| [Contributing](CONTRIBUTING.md) · [Changelog](CHANGELOG.md) · [Roadmap](docs/ROADMAP.md) | |

## Project status

**Tried by hand on macOS:** usage readings, the widget, the panel under the five CLIs listed above, and accounts.

**Checked by automated tests:** macOS, Ubuntu and Windows on every change; account switching and relay use stand-in CLIs.

**Less tried:** a switch or relay in the middle of a live task, and hands-on use on Windows and Linux. Reports from those are very welcome.

## A note on multiple accounts

Using more than one account to work around usage limits may conflict with a provider's terms. Read your provider's current terms before you use the account features or automatic switching. LimitRelay is not affiliated with or endorsed by Anthropic, OpenAI, Google or DeepSeek.

## Support LimitRelay

If it saves you a stalled afternoon:

- [Star the repository](https://github.com/wasiaxis/limitrelay)
- [Suggest a feature](https://github.com/wasiaxis/limitrelay/issues/new?template=feature_request.md)
- [Report a bug](https://github.com/wasiaxis/limitrelay/issues)
- Work with us: [info@wasiaxis.com](mailto:info@wasiaxis.com) · [wasiaxis.com](https://www.wasiaxis.com/) · [WhatsApp](https://wa.me/923156877105)

Gemini CLI is no longer listed: Google moved individual accounts to Antigravity in June 2026. With a paid Gemini key it still works through `limitrelay run gemini`.

Which coding agents, MCP servers and developer tools are people using? See the [leaderboard](LEADERBOARD.md).

[**Sponsor LimitRelay**](SPONSORS.md) to keep it free and working on every system, or [ask us on WhatsApp](https://wa.me/923156877105?text=I%20would%20like%20to%20sponsor%20LimitRelay).

## Why LimitRelay

- **One view** of your limits, under the CLI you are working in, on macOS, Linux and Windows.
- **Your work continues.** Move a chat to another account, or hand it to a different AI, with one key.
- **Or wait it out:** `limitrelay wait codex` reopens the chat when the limit starts again.
- **Always the freshest AI:** `limitrelay go "fix the tests"` starts the one with the most room.
- **Your agents know too:** `limitrelay mcp` lets them check what is left before a big job.
- **Know before you hit it:** run-out forecast, weekly pace and the best AI to use now.
- **Yours:** open source, no dependencies, no account with us, no usage data without your yes.

Use it within your providers' terms, especially with several accounts.

## Contributing

Pull requests are welcome, and testing on your operating system helps as much as code. Start with [CONTRIBUTING.md](CONTRIBUTING.md) or a [good first issue](https://github.com/wasiaxis/limitrelay/labels/good%20first%20issue).

## Code signing and privacy

Release files are not code signed yet: see the [code signing policy](CODE_SIGNING.md). LimitRelay has no server and sends no usage data unless you turn on [anonymous feature counts](SECURITY.md#anonymous-feature-counts); [what leaves your computer](SECURITY.md#what-leaves-your-computer) is listed in full.

**Remove it:** `limitrelay uninstall`, then remove it the way you installed it (Windows setup: Settings, Apps; Linux `.run`: run it with `--uninstall`).

## Licence

[Apache 2.0](LICENSE) © 2026 WasiAxis (Waseem Saleem Samejo). The WasiAxis and LimitRelay names and branding are not covered by it: see [TRADEMARKS.md](TRADEMARKS.md). Versions up to 0.2.1 were released under the MIT licence.

---

Built and maintained by [WasiAxis](https://www.wasiaxis.com/).

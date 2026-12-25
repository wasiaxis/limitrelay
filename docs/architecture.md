# Architecture

Plain ES modules, no npm dependencies, one small Python file for the pseudo-terminal.

```mermaid
flowchart LR
  U[Your terminal] <--> B[bridge.py<br/>pseudo-terminal + panel]
  B <--> C[AI CLI]
  S[run.js<br/>supervisor] --> B
  B -- menu choice --> S
  S -- reads --> P[providers]
  S -- writes --> H[handoff file]
  P --> C
```

## Source map

| File | Responsibility |
|------|----------------|
| `bin/limitrelay.js` | Command line |
| `src/providers/` | One reader per tool |
| `src/index.js` | Readings for every tool and account |
| `src/run.js` | Runs a CLI, switches and relays |
| `src/bridge.py` | Shortens the terminal by two lines and draws the panel |
| `src/accounts.js` | Separate logins, shared history |
| `src/switch.js` | Changing account from any panel, widget or command |
| `src/handoff.js` | Reads conversations and writes the briefing |
| `src/insights.js` | Forecast and notifications |
| `src/render.js`, `src/card.js` | Terminal output and the usage card |
| `src/widget.js` | What every widget shows, as JSON |
| `src/menubar.js`, `src/taskbar.ps1`, `src/panel.py`, `src/tray.py` | The macOS, Windows and Linux widgets |
| `src/updates.js`, `src/copies.js` | New versions, and other installs of LimitRelay |
| `src/counts.js` | Opt-in anonymous feature counts |
| `packaging/` | Setup files, packages and the release script |
| `src/setup.js` | Reversible integrations |
| `src/statusline.js` | Codex status line MCP server and footer UI |
| `plugin/opencode/` | OpenCode sidebar and home-screen TUI plugin |
| `hooks/register.tsx` | Claude Code panel |

## Where readings come from

| Tool | Source |
|------|--------|
| Claude Code | Its status line input, the plugin, or `--probe` |
| Codex | `codex app-server` |
| Antigravity | `agy usage --json` and its status line input |
| DeepSeek | The balance API, with your key |

The native Codex status line also receives Codex's live snapshot with each draw. Both it and the OpenCode plugin fill in the other AIs from LimitRelay's cached rows, refreshed in the background.

Every view looks once a second (the terminal panel several times) at when the reading files in `~/.limitrelay` last changed and whether the next reset has passed (`src/live.js`), and draws again only then. So a reset, or use in any window, shows everywhere at about the same time. Tools that write no file are asked every half minute.

Each open Claude chat repeats the last figures it was given. LimitRelay remembers what each chat said, so only something new counts: an idle chat cannot bring back an old figure, and a limit Claude gives back early shows at the next reply.

A number is shown only when the tool reported it. A window whose reset time has passed counts as empty.

## The terminal panel

The CLI is told the terminal is two lines shorter. A scroll region keeps its output above the panel, and the panel is redrawn when the output goes quiet. When you pick a menu item, the bridge writes a request file; the supervisor stops the CLI and starts the next one in the same terminal.

## Adding a tool

1. To run it and relay to it, add an entry to `TOOLS` in `src/run.js`.
2. To show limits, add a module in `src/providers/` exporting `read()`, returning rows of `{ provider, label, windows: { five_hour, seven_day }, t, note }`.
3. To relay from it, add a reader in `src/handoff.js`.
4. Add tests with a stand-in CLI, as in `test/relay.test.js`.

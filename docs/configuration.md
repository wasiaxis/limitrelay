# Configuration

In the chat window, **Settings** (⌘, or Ctrl+,) has all of them in one place: press `/` to search, and change each one where it stands. **Appearance** has the themes and colours, **Shortcuts** lets you choose your own keys, and “Back to how it came” resets only the page you are on.

The easiest way is the menu: run `lmr settings`. Settings can also be changed with [commands](commands.md), and are stored in `~/.limitrelay/config.json`. Your own settings always win over the defaults, including after updates.

| Key | Default | Meaning |
|-----|---------|---------|
| `theme` | `default` | `default`, `mono`, `colorblind` or `neon` (terminal only; Claude Code uses its own theme) |
| `sound` | `true` | Ring when a focus timer, a break or a reset alert is due |
| `offer` | `50` | The widget offers to switch once the account in use is this percent used; `always` or `never` |
| `warn` | `70` | Warning threshold, percent |
| `crit` | `90` | Critical threshold, percent |
| `panel` | `full` | The boxed panel, or `compact` for two lines. Windows shorter than the box plus 18 lines use two |
| `webhook` | off | An https address that receives a message when a limit resets |
| `updates` | `notify` | New versions: `notify` tells you, `auto` installs after a session ends, `off` never checks |
| `counts` | `false` | Share [anonymous feature counts](../SECURITY.md#anonymous-feature-counts) |
| `cap5h` | `97` | The 5-hour window counts as used up at this percentage |
| `capweek` | `98` | The same for the weekly window |
| `auto` | `"off"` | Automatic switching |
| `notify` | `true` | Desktop notifications |
| `alerts` | `all` | A card when an AI needs you: `all` for questions and finished work, `asks` for questions only, `off` |
| `bar` | `true` | Terminal panel |
| `phoneApps` | `false` | For supporters: new Claude and Antigravity chats open in their own phone apps too: `lmr remote apps on` |
| `clock` | `"12"` | The running clock in the panel: `12` or `24` hours, or `off` |
| `tips` | `true` | Rotating tips on the panel |
| `goodbye` | `true` | The one-line sign-off after a session |
| `keep` | `true` | A chat goes on when its terminal is closed or hangs, and is opened again after the computer restarts or something ended it. Only you end it |
| `opens` | `app` | Where a chat you open from the phone runs on this computer: `app` (the LimitRelay window) or `terminal` |
| `order` | `["claude","codex","antigravity","opencode","gemini"]` | Relay preference; edit the file to change it |

## Environment variables

| Variable | Use |
|----------|-----|
| `LIMITRELAY_HOME` | Where LimitRelay keeps its files (default `~/.limitrelay`) |
| `DEEPSEEK_API_KEY` | Shows your DeepSeek balance |
| `NO_COLOR` | Plain output from `limitrelay` |
| `LIMITRELAY_NO_NOTIFY` | Silences notifications |

## Files

| Path | Holds |
|------|-------|
| `config.json` | Your settings |
| `accounts.json`, `accounts/` | Account names and their logins |
| `handoffs/` | Relay briefings |
| `claude*.json`, `rows.json`, `history.json` | Recent readings |

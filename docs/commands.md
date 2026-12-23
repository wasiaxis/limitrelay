# Command reference

## Seeing usage

| Command | Does |
|---------|------|
| `limitrelay` | Usage and reset times for every tool and account |
| `limitrelay watch` | The same, refreshed every 15 seconds |
| `limitrelay --json` | The same as JSON, for scripts |
| `limitrelay models [claude\|codex]` | Replies and tokens per model, from session files on this computer |
| `limitrelay card [file.svg]` | A picture of your usage without account names |
| `limitrelay --probe` | Reads Claude's limits now (one small Haiku request) |

## Running a CLI

| Command | Does |
|---------|------|
| `limitrelay run <cli> [args]` | Opens any CLI with the panel under it |
| `limitrelay claude`, `codex`, `agy`, `opencode`, `copilot`, `cursor`, `qwen` | Short form |

Arguments after the CLI name are passed through unchanged.

### Panel keys

Press **Ctrl+]**, then:

| Key | Does |
|-----|------|
| `r` | Move to the next AI with room |
| `1`–`9` | Move to the listed AI |
| `a` `b` `c` | Switch to the listed account |
| `?` | Open the repository, to star or get help (your CLI keeps running) |
| `!` | Suggest a feature |
| Ctrl+] again | Send Ctrl+] to the CLI itself |

## Accounts

| Command | Does |
|---------|------|
| `limitrelay account add claude\|codex <name>` | Create an account and sign in |
| `limitrelay account list` | Accounts and who is signed in |
| `limitrelay account remove claude\|codex <name>` | Forget an account. Chats and settings stay |
| `limitrelay use claude\|codex <name>` | Choose the account the next window opens with |
| `limitrelay switch [name]` | Inside a LimitRelay window: same conversation, other account |

## Relay

| Command | Does |
|---------|------|
| `limitrelay relay [tool]` | Move the work to another AI |
| `limitrelay relay codex --note="finish the tests"` | Add a note to the handoff |

## Housekeeping

| Command | Does |
|---------|------|
| `limitrelay config` | Every setting and whether you changed it |
| `limitrelay config get\|set\|unset <key> [value]` | Read, change or undo one setting |
| `limitrelay config reset` · `config path` | Back to defaults · where the file is |
| `limitrelay handoffs` | List handoff files |
| `limitrelay handoffs show\|remove <n>` · `handoffs clear` | Read or delete them |
| `limitrelay doctor` | Check the installation |
| `limitrelay update [--check]` | Get the newest version |
| `limitrelay about` · `version` | Copyright and version |
| `limitrelay completion zsh\|bash\|powershell` | Tab completion, e.g. `eval "$(limitrelay completion zsh)"` |
| `limitrelay suggest` | Where to ask for a feature |

## Settings and setup

| Command | Does |
|---------|------|
| `limitrelay auto on\|off` | Automatic switching (off by default) |
| `limitrelay settings` | A menu for every setting |
| `limitrelay setup codex`, `setup opencode` | Add LimitRelay to that tool's own status line |
| `limitrelay accounts` | Room left on each account; pick, add or remove |
| `limitrelay use <name>` | Use that account (name the tool too if both have it) |
| `limitrelay wait [claude or codex] [--then="..."]` | Continue the last chat when the limit starts again |
| `limitrelay go ["task"]` | Start the AI with the most room, with your task as its first message |
| `limitrelay queue add "task" [--tool=codex]` | Line up a task for this folder |
| `limitrelay queue run [-- flags]` | Run the queue, waiting for limits to reset. CLIs keep their normal permissions; to let one edit files, pass its own flag after `--` |
| `limitrelay queue`, `queue remove <n or done>` | See or tidy the queue |
| `limitrelay checkpoint`, `save`, `restore <id>` | Snapshots of a git folder; one is made before each move (setting `checkpoint`) |
| `limitrelay team join <folder> <name>`, `team`, `team leave` | Percentages shared through a folder your team already syncs |
| `limitrelay demo` | A tour with made-up figures |
| `limitrelay widget` | Your tightest figure in the macOS menu bar, the Windows notification area or the Linux tray; click for all of them |
| `limitrelay widget login`, `logout`, `stop` | Start it at every login, stop doing so, or just close it |
| `limitrelay widget add claude`, `remove claude work` | Add or remove an account in pop-up windows (also `codex`) |
| `limitrelay account rename claude work office` | Rename an added account; it stays signed in |
| `limitrelay account here claude work` (or `none`) | New windows opened through LimitRelay in this folder use that account |
| `limitrelay widget manage` | All accounts in a window: add, rename, sign in again, use, open, remove |
| `limitrelay open claude work` | One window on that account; new windows elsewhere are not changed |
| `limitrelay widget print` | The same for SwiftBar, xbar or Argos |
| `limitrelay line` | One line for tmux (`set -g status-right '#(limitrelay line)'`), Starship or a prompt |
| `limitrelay check <tool> [--max=80]` | Exit code 0 while under, 1 when over, 2 if unknown |
| `limitrelay mcp` | MCP server: agents ask for limits and the best AI (`claude mcp add limitrelay -- limitrelay mcp`) |
| `limitrelay --fresh` | Ask every tool now instead of using the reading of the last 3 minutes |
| `limitrelay tools` | Supported and popular CLIs, with what you have installed |
| `limitrelay tools install <name>` | Install a CLI with npm, or see where to get it |
| `limitrelay tools update [name or all]` | Update the AI tools you have |
| `limitrelay trending [mcp, local, editor, helper or all] [--fresh]` | What developers use most |
| `limitrelay tools hide <name>`, `show <name>` | Choose what the panel and menus offer |
| `limitrelay tools add <command> [flag]`, `remove <name>` | Add your own CLI; the flag (such as `-i`) is how it takes a first prompt |
| `limitrelay best` | Which AI to use now |
| `limitrelay report` | Your last seven days |
| `limitrelay usage` | Tokens per project over seven days, and estimated cost per Claude account |
| `limitrelay cap 97` | Set the cap for both windows |
| `limitrelay cap 5h 97`, `cap week 98` | Set one of them |
| `limitrelay warn 70`, `limitrelay crit 90` | Warning and critical colours and alerts |
| `limitrelay theme default\|mono\|colorblind\|neon` | Terminal colours |
| `limitrelay notify on\|off` | Desktop notifications |
| `limitrelay bar on\|off` | The two-line terminal panel |
| `limitrelay setup [claude\|codex\|agy\|opencode\|shell]` | Turn integrations on |
| `limitrelay uninstall` | Turn them all off |
| `limitrelay support` | Help, bug reports and contacts |

`setup` also adds LimitRelay's native Codex status line (an MCP server named `limitrelay-statusline`; choose **LimitRelay limits** once in Codex's `/statusline`) and its OpenCode TUI plugin under `<OpenCode config>/plugins/limitrelay/`. `uninstall` removes both. An existing server with the same name, or a foreign plugin folder, is left alone.

## How the widget looks

`limitrelay widget customize` opens a window to choose the theme, colour, layout, card order and which cards show.
The same from a terminal: `limitrelay widget theme dark`, `widget accent purple`, `widget layout wide`,
`widget order name`, `widget links hidden`, `widget accounts all`.
The item beside the clock: `widget icon bars`, `widget text both limits`, `widget shows highest`.
A colour of your own: `limitrelay widget accent '#ff8800'`.

## OpenCode and Copilot accounts

`limitrelay profile add opencode work`, then `limitrelay profile opencode work login` and `limitrelay profile opencode work`. Each account has a folder of its own, so its history is separate too. A new Copilot account may use your GitHub sign-in until you sign in inside it.

## Desktop apps

`limitrelay app` lists them; `limitrelay app claude work` (or `chatgpt`, `antigravity`) opens a separate window signed in as that account, leaving your usual window as it is. Sign in once per account, with your usual window of that app quit, because the browser hands the sign-in to whichever one opened first. Antigravity accounts are added with `limitrelay app add antigravity work`. macOS; on Windows, Claude and Antigravity when installed in their usual folders (not yet tried there).

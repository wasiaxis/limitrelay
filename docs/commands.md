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
| `limitrelay tools` | Supported and popular CLIs, with what you have installed |
| `limitrelay tools install <name>` | Install a CLI with npm, or see where to get it |
| `limitrelay tools update [name or all]` | Update the AI tools you have |
| `limitrelay trending [mcp, local, editor, helper or all] [--fresh]` | What developers use most |
| `limitrelay tools hide <name>`, `show <name>` | Choose what the panel and menus offer |
| `limitrelay tools add <command> [flag]`, `remove <name>` | Add your own CLI; the flag (such as `-i`) is how it takes a first prompt |
| `limitrelay best` | Which AI to use now |
| `limitrelay report` | Your last seven days |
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

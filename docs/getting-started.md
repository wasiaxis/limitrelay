# Getting started

About five minutes from install to your first switch.

## 1. Check the requirements

| Need | Check |
|------|-------|
| Node.js 18 or newer (the Windows setup file and the Linux `.run` bring their own) | `node --version` |
| Python 3 (terminal panel, macOS and Linux) | `python3 --version` |
| At least one AI CLI, signed in (`limitrelay setup` can install them) | `claude`, `codex`, `agy`, `opencode`, `copilot`, `cursor-agent` or `qwen` |

## 2. Install

Pick your package manager from the [install table](../README.md#install), then check it worked:

```bash
limitrelay version
limitrelay doctor
```

## 3. Set up

```bash
limitrelay setup
```

This turns on the integrations below, each reversible with `limitrelay uninstall`:

| Step | Changes | Backup |
|------|---------|--------|
| Claude Code status line | `~/.claude/settings.json` | `settings.json.before-limitrelay` |
| Codex status line | an MCP server named `limitrelay-statusline` in Codex's config | `uninstall` removes it |
| Antigravity status line | `~/.gemini/antigravity-cli/settings.json` | `settings.json.before-limitrelay` |
| OpenCode sidebar plugin | `~/.config/opencode/plugins/limitrelay/` (or under `$XDG_CONFIG_HOME`) | `uninstall` removes it |
| Terminal panel | a marked block in `~/.zshrc` or `~/.bashrc` | `.before-limitrelay` copy |

An existing status line keeps working. To set up one part only, use `limitrelay setup claude`, `setup codex`, `setup agy`, `setup opencode` or `setup shell`.

After setup, open `/statusline` in Codex and choose **LimitRelay limits** once. Restart OpenCode to see LimitRelay in its sidebar footer and on the home screen.

## 4. See your limits

```bash
limitrelay
```

Claude Code reports its limits after its first reply. To read them straight away, `limitrelay --probe` sends one very small request.

## The widget

```bash
limitrelay widget          # show it
limitrelay widget login    # and at every sign-in
```

Click it for your limits, the clock and calendar, **Focus**, **Tasks** and **Alerts**. Choose the look under **Style**.

## 5. Work with the panel

Open a **new** terminal tab and start a CLI as you always do:

```bash
codex
```

Two LimitRelay lines appear at the bottom. Without `setup`, run `limitrelay run codex`.

Scripts, pipes and one-off commands such as `codex exec`, `claude -p` or `agy usage` run untouched.

## 6. Move your work

Press **Ctrl+]**. A menu appears:

- `r` moves to the next AI that has room
- `1` to `4` moves to the AI you pick
- `a` to `c` switches account
- any other key cancels

## Optional: the panel inside Claude Code

Claude Code supports a clickable panel of its own:

```bash
claude plugin marketplace add wasiaxis/limitrelay
claude plugin install limitrelay@limitrelay
```

Restart Claude Code. `/limits` hides or shows the panel and `/relay codex` moves your work.

## Next

[Accounts and relay](accounts-and-relay.md) · [Configuration](configuration.md)

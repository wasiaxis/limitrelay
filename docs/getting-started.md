# Getting started

About five minutes from install to your first switch.

## 1. Check the requirements

| Need | Check |
|------|-------|
| Node.js 18 or newer (the Windows setup file and the Linux `.run` bring their own) | `node --version` |
| Python 3 (terminal panel, macOS and Linux) | `python3 --version` |
| At least one AI CLI, signed in (`lmr setup` can install them) | `claude`, `codex`, `agy`, `opencode`, `copilot`, `cursor-agent` or `qwen` |

## 2. Install

Pick your package manager from the [install table](../README.md#install), then check it worked. **`lmr` is short for `limitrelay`.** They are the same command, so use whichever you like. Everyday commands have an even shorter word, such as `lmr sw` for `lmr switch`: see [short forms](commands.md#short-forms).

```bash
lmr version
lmr doctor
```

## 3. Set up

The Windows and Linux setup files offer to do this for you. If you said yes there, go to step 4.

```bash
lmr guide   # asks a few questions, then sets up what you say yes to
lmr setup   # or turn everything on at once
```

Setup turns on the integrations below, each reversible with `lmr uninstall`:

| Step | Changes | Backup |
|------|---------|--------|
| Claude Code status line | `~/.claude/settings.json` | `settings.json.before-limitrelay` |
| Codex status line | an MCP server named `limitrelay-statusline` in Codex's config | `uninstall` removes it |
| Antigravity status line | `~/.gemini/antigravity-cli/settings.json` | `settings.json.before-limitrelay` |
| OpenCode sidebar plugin | `~/.config/opencode/plugins/limitrelay/` (or under `$XDG_CONFIG_HOME`) | `uninstall` removes it |
| Terminal panel | a marked block in `~/.zshrc` or `~/.bashrc` | `.before-limitrelay` copy |

An existing status line keeps working. To set up one part only, use `lmr setup claude`, `setup codex`, `setup agy`, `setup opencode` or `setup shell`.

After setup, open `/statusline` in Codex and choose **LimitRelay limits** once. AI sessions and terminals that were already open show LimitRelay once you reopen them. Restart OpenCode to see LimitRelay in its sidebar footer and on the home screen.

## 4. See your limits

```bash
lmr
```

Claude Code reports its limits after its first reply. To read them straight away, `lmr --probe` sends one very small request.

## The widget

```bash
lmr widget         # show it
lmr widget login   # and at every sign-in
```

Click it for your limits, the clock and calendar, **Focus**, **Tasks** and **Alerts**. **History and usage** shows the last 24 hours and 7 days. Choose the look under **Style**.

When a new version is out, a card offers to install it. See what it looks like with `lmr update --preview`; that installs nothing.

## 5. Work with the panel

Open a **new** terminal tab and start a CLI as you always do:

```bash
codex
```

![The LimitRelay panel under a Codex session](images/terminal-panel.png)

The LimitRelay panel appears at the bottom: a box in a tall window, two lines in a short one. Without `setup`, run `lmr run codex`.

Scripts, pipes and one-off commands such as `codex exec`, `claude -p` or `agy usage` run untouched.

## 6. Move your work

Press **Ctrl+]**. A menu appears:

- `r` moves to the next AI that has room
- `1` to `4` moves to the AI you pick
- `a` to `c` switches account, and shows how much each has used
- `n` adds another account
- any other key cancels

## Optional: the panel inside Claude Code

Claude Code supports a clickable panel of its own:

```bash
claude plugin marketplace add wasiaxis/limitrelay
claude plugin install limitrelay@limitrelay
```

Restart Claude Code. `/limits` hides or shows the panel, `/switch work` continues the chat on another account and `/relay codex` moves your work.

![The LimitRelay panel inside Claude Code](images/claude-panel.png)

The status line works with or without the panel:

![The LimitRelay status line in Claude Code](images/status-line.png)

## Next

[Features](features.md) · [Accounts and relay](accounts-and-relay.md) · [Commands](commands.md) · [Configuration](configuration.md)

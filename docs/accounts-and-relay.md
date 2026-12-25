# Accounts and relay

## Choosing between them

| Situation | Use |
|-----------|-----|
| You have a second login for the same AI | [Account switch](#switch-in-one-step) |
| You want a different AI to carry on | Relay |
| You would rather wait for the limit | `limitrelay wait codex`, or `limitrelay queue` for tasks |

## Accounts

> Read your provider's terms first. Using several accounts to get past usage limits may not be allowed.

```bash
limitrelay account add claude work    # opens the browser sign-in
limitrelay account list
limitrelay use claude work            # new windows open on "work"
```

In the sign-in page, choose the *other* account. Sign out there first if it opens the one you already use.

**How it works.** An extra account is a folder under `~/.limitrelay/accounts/` that holds only its login. Chats, settings and skills are links to your main folder, so the other account can resume the same conversation. It uses the official `CLAUDE_CONFIG_DIR` and `CODEX_HOME` variables.

`limitrelay account remove` deletes that folder and its links. What they point to is not touched.

## Switch in one step

| Where | How |
|-------|-----|
| Terminal panel | **Ctrl+]**, then `a`. `n` adds an account |
| Claude Code panel | **switch** beside the account, **continue as …** when this one runs high, or `/switch work` |
| Widget | **Switch account**, then the account |
| Any terminal | `limitrelay switch` |
| VS Code | **LimitRelay: switch account** in the command palette |

![The widget offering to switch, and the page with every AI and account](images/switch-account.png)

What happens to the chat depends on the AI:

| AI | After switching |
|----|-----------------|
| Claude, Codex | The same conversation goes on |
| Copilot, OpenCode, Qwen Code, Pi | A new chat that starts by reading a summary of the last one, since these keep each account's chats apart |
| Antigravity, Cursor | You sign in with the other account, then your last conversation reopens. They keep one login at a time |

The widget changes new windows, and asks before it moves a chat that is open. Only chats opened through LimitRelay can be moved in place. From a Claude Code window opened another way, the conversation opens in a new window; close the old one.

Limits are read per account for Claude and Codex. Copilot's figure is that of your GitHub CLI login.

### More ways to use an account

| Command | Does |
|---------|------|
| `limitrelay open claude work` | Opens this one window on that account; other windows stay as they are |
| `limitrelay account here claude work` | This project folder always uses that account |
| `limitrelay profile add opencode work` | A second OpenCode, Copilot, Qwen Code or Pi login |
| `limitrelay app claude work` | The Claude, ChatGPT or Antigravity desktop app on that account, in its own window |

The widget does the same with a click, under **Accounts**.

## Relay

```bash
limitrelay relay codex
```

LimitRelay writes a handoff file and starts the next AI with an instruction to read it. The file contains:

1. your last 14 messages
2. the last 4 replies
3. uncommitted changes, the size of the diff and recent commits
4. your note, if you added one

Files are kept in `~/.limitrelay/handoffs/` (the newest 20), readable only by you. Nothing is committed or pushed to your repository.

The next AI is a different provider, so **this text is sent to them**. Common key and token formats are removed automatically, but no filter catches everything. Do not relay conversations containing material that provider must not see.

A relay is a new conversation with a briefing, not a copy of the old one. Long, detailed context may need restating.

## Automatic switching

```bash
limitrelay auto on
limitrelay cap week 98    # 5-hour default 97, weekly 98
```

In windows opened through LimitRelay, when the current account reaches the cap and the CLI has been quiet for 20 seconds, LimitRelay:

1. switches to another account of the same tool that has room, or
2. relays to the next AI with room, in the order of the `order` setting, or
3. tells you that everything is at its limit.

It is off by default.

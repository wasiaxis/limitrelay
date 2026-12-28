# Questions about AI coding limits

*`lmr` is short for `limitrelay`; both work.*

## Usage limits and resets

### How do I check my Claude Code usage?

Inside Claude Code, `/usage` shows it for the account you are signed in to. With LimitRelay, `lmr` shows the 5-hour and weekly limits of every Claude account you added, next to your other AIs, and the panel under your chat keeps them in view.

### When does my Claude Code limit reset?

`lmr` shows a countdown and a time for each limit. `lmr remind` sends a note when one starts again.

### How do I check my Codex usage limit?

Inside Codex, `/status` shows it. `lmr` shows Codex's 5-hour and weekly limits beside Claude's, and after `lmr setup codex` you can choose **LimitRelay limits** in Codex's `/statusline`.

### Can I see Copilot, Antigravity, Cursor and OpenCode limits?

Copilot's monthly limit and Antigravity's 5-hour and weekly limits, yes. OpenCode, Cursor, Qwen Code and Pi get the panel and can take over work, but their limits cannot be read yet.

### Can I see limits in the menu bar, taskbar or tray?

Yes: `lmr widget`. It works in the macOS menu bar, the Windows taskbar and the Linux tray. Press an account to see its limits and when each resets.

### Will my limit last until it resets?

LimitRelay compares your pace with the time left and warns you when a limit will run out first.

## When a limit is reached

### How do I continue a Claude Code chat in Codex?

Press `Ctrl+]` then `r` in the terminal panel, or run `lmr r`. The next AI starts by reading your recent messages, replies and git status. It works from Codex to Claude Code too, and between the other supported AIs.

### How do I switch Claude Code accounts without losing the chat?

Press `Ctrl+]` then `a`, or type `lmr sw`. Claude Code and Codex carry on the same conversation on the other login. Using several accounts to get around limits may conflict with a provider's terms, so read them first.

### Can it wait and carry on by itself?

`lmr wait claude` reopens the chat when the limit resets, and `lmr queue` runs tasks as limits allow. Automatic switching is off until you turn it on with `lmr auto on`.

### Can I control Claude Code or Codex from my phone?

Yes. Run `lmr remote` and scan the code. You see every open chat, whichever AI it is, can answer its questions and write to it, and can move it to another AI. It needs Tailscale (free for personal use) on the computer and the phone. [Supporters](../SPONSORS.md#for-supporters) get a fuller phone app. [How it works](remote.md).

### How do I see when an AI last worked?

The panel and the widget say **last worked** with the time, and when a limit is reached, since when and when it is back.

## Privacy and cost

### Is it free?

Yes. LimitRelay is free and open source under Apache 2.0, and what is free today stays free. The full phone app and using your other PCs are a separate thank-you for [people who support the work](../SPONSORS.md#for-supporters), from $5 a month.

### Does it send my code, chats or logins anywhere?

LimitRelay has no server. [What leaves your computer](../SECURITY.md#what-leaves-your-computer) is listed in full, and usage counts are off unless you turn them on.

### Which systems does it run on?

macOS, Windows 10 (1809) or newer, and Linux. See [install](../README.md#install).

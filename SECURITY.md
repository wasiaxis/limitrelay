# Privacy and security

## What LimitRelay reads

- Usage figures from each CLI.
- Session files or the app server of a CLI, to count tokens per model and to write a handoff.
- Git status and recent commit titles of the current folder, when relaying.

## What it stores

Everything stays in `~/.limitrelay/`. Extra account logins are stored by the CLIs themselves, in their own folders there or in your system keychain.

## What leaves your computer

LimitRelay has no server. Data leaves only when:

- you said yes to [anonymous feature counts](#anonymous-feature-counts) (off to begin with)
- you relay, and the next AI reads the handoff file
- you use `--probe`, which sends one small request to Claude
- you update a copy from a setup file or a `.run` installer: the new installer and its checksums are downloaded from GitHub
- every hour while in use, and when the widget starts, LimitRelay asks GitHub whether there is a newer release (turn off: `limitrelay config set updates off`), and when you run `limitrelay update`
- you run `limitrelay trending --fresh`, `tools install` or `tools update`, which talk to npm, GitHub or that tool's own updater
- Copilot CLI is installed: `gh` asks GitHub for your Copilot allowance (`limitrelay tools hide copilot` stops this)
- it reads the public status pages of Claude, OpenAI and Cursor, at most every ten minutes, sending nothing about you (turn off: `limitrelay config set status off`)
- you join a team: your name and percentages are written to the folder you chose
- you set `webhook`: the tool name, account name and window that reset are posted to your address
- `DEEPSEEK_API_KEY` is set, and your balance is requested from DeepSeek
- you turn on [remote control](#remote-control): your screen and what you type travel between your computer and your phone over your Tailscale network
- the CLIs themselves talk to their providers, as they normally do

Handoffs have common key and token formats removed. Treat this as a safety net, not a guarantee.

## Remote control

Off unless you run `limitrelay remote`. A paired phone can type into your AI chats, and an AI can run commands, so treat a paired phone like a key to this computer.

- The page is served by your computer, to your computer only (127.0.0.1). Tailscale carries it to your own devices, encrypted. It is never made public (Tailscale Funnel is not used).
- A phone gets in with a link that works once, for ten minutes. After that it holds a random 256-bit key in a cookie that scripts cannot read. Only fingerprints of keys are stored.
- Requests from other sites, or under an unknown name, are refused, and wrong links are limited to ten a minute.
- While it is on, the screen of each chat is kept in a file only you can read, and deleted when the chat ends or you turn it off. `~/.limitrelay/remote.log` notes which phone did what, without the words typed.
- `limitrelay remote on --view` lets phones look only. `limitrelay remote forget all` takes every phone out; `limitrelay remote off` turns it off.

## Anonymous feature counts

Off unless you turn them on, at setup or with `limitrelay counts on`. They show us which features are worth working on.

- **How:** our GitHub page has a [release with one tiny file per feature](https://github.com/wasiaxis/limitrelay/releases/tag/feature-counts). At most once a day, your computer downloads the files of the features it used the day before, and the one for macOS, Windows or Linux. GitHub counts downloads, and those public totals are all we get.
- **Never sent:** names, accounts, projects, chats, files, limits, how often you used something, or an ID for you or your computer.
- **What GitHub sees:** your internet address, as with any download, under its own privacy policy. We never see it.
- **Stop:** `limitrelay counts off`, which also deletes what was noted. `DO_NOT_TRACK=1` stops it too. `limitrelay counts` shows what is waiting to be counted.

The full list of names is in [src/counts.js](src/counts.js).

## Reporting a vulnerability

Please do not open a public issue. Use GitHub's private vulnerability reporting on the repository's **Security** tab.

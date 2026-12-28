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
- you turn on [remote control](#remote-control): your screen and what you type travel between your computer and your phone, over your Tailscale network. Supporters can choose a web link instead, which goes through Cloudflare
- as a supporter, you turn on `limitrelay remote apps on`: Claude and Antigravity then send those chats to their own phone apps, through their own servers
- the CLIs themselves talk to their providers, as they normally do

Handoffs have common key and token formats removed. Treat this as a safety net, not a guarantee.

## Remote control

Off unless you run `limitrelay remote`. A paired phone can type into your AI chats, and an AI can run commands, so treat a paired phone like a key to this computer.

- The page is served by your computer, to your computer only (127.0.0.1). Tailscale carries it to your own devices, encrypted, and it is never public (Tailscale Funnel is not used).
- A phone gets in with a link that works once, for ten minutes. After that it holds a random 256-bit key in a cookie that scripts cannot read. Only fingerprints of keys are stored.
- Requests from other sites, or under an unknown name, are refused, and wrong links are limited to ten a minute.
- While it is on, the screen of each chat is kept in a file only you can read, and deleted when the chat ends or you turn it off. `~/.limitrelay/remote.log` notes which phone did what, without the words typed.
- While `alerts` is on (it is to begin with), the panel keeps the current screen of each open chat in LimitRelay's folder, readable only by you, to notice a question. It is deleted when the chat closes. `limitrelay alerts off` stops this, unless remote control is on.
- `limitrelay speak` opens the microphone only when you ask, until you press again, for five minutes at most.
- With `limitrelay voice on`, your computer writes down what you say. The sound stays on your computer and is deleted at once. The speech program and model come from the whisper.cpp project (GitHub, Hugging Face, or Homebrew on a Mac); downloads are checked against fixed fingerprints.
- `limitrelay remote on --view` lets phones look only. `limitrelay remote forget all` takes every phone out; `limitrelay remote off` turns it off.

### The phone app for supporters

It is a separate file, signed by us; anything changed on the way is refused. The rules above hold for it too, and:

- If you choose a web link instead, a Cloudflare tunnel gives the page a public address that cannot be guessed. The page alone shows nothing; everything else needs a paired phone. Cloudflare handles the encryption on the way, so it could technically read the traffic. Use Tailscale if that matters to you.
- One code works for ten minutes, on up to five phones. Only the main phone (the first one paired, unless you change it) can make another.
- A paired phone can see the names of your folders, make a new folder, start a chat in any folder and install an update of LimitRelay. Pictures it sends are kept in `~/.limitrelay/pictures`, readable only by you, for a week.
- Notifications on a phone go through the service of its browser maker, encrypted for that phone (RFC 8291). They are sent only to phones that turned them on, and only to the known services of Google, Apple, Mozilla and Microsoft.
- The Computer tab gives the main phone, and phones it allows one by one, the screen, mouse and keyboard. It is off until `limitrelay remote screen on` is run at the computer, is refused to every other phone and in look-only mode, shows a bar with Stop at the computer (macOS and Windows), ends 12 seconds after the phone leaves, and is written in `remote.log`. Pictures of the screen are not kept. It does not unlock a locked computer or answer Windows' administrator question.
- Several computers in one app: the first computer keeps a key for each of the others in `remote.json`, readable only by you, and passes on what a phone asks. It connects only to addresses LimitRelay makes itself (trycloudflare.com and ts.net), and a phone that may only look here may only look there. Whoever controls the first computer can control the others until you take it out there.
- The main phone, or the computer, can let a phone only look, pause it or take it out; it takes effect at once. A phone with full control can run commands through your AIs, so this list is no barrier against it: let phones you do not fully trust only look.

## Anonymous feature counts

Off unless you turn them on, at setup or with `limitrelay counts on`. They show us which features are worth working on.

- **How:** our GitHub page has a [release with one tiny file per feature](https://github.com/wasiaxis/limitrelay/releases/tag/feature-counts). At most once a day, your computer downloads the files of the features it used the day before, and the one for macOS, Windows or Linux. GitHub counts downloads, and those public totals are all we get.
- **Never sent:** names, accounts, projects, chats, files, limits, how often you used something, or an ID for you or your computer.
- **What GitHub sees:** your internet address, as with any download, under its own privacy policy. We never see it.
- **Stop:** `limitrelay counts off`, which also deletes what was noted. `DO_NOT_TRACK=1` stops it too. `limitrelay counts` shows what is waiting to be counted.

The full list of names is in [src/counts.js](src/counts.js).

## Reporting a vulnerability

Please do not open a public issue. Use GitHub's private vulnerability reporting on the repository's **Security** tab.

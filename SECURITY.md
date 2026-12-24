# Privacy and security

## What LimitRelay reads

- Usage figures from each CLI.
- Session files or the app server of a CLI, to count tokens per model and to write a handoff.
- Git status and recent commit titles of the current folder, when relaying.

## What it stores

Everything stays in `~/.limitrelay/`. Extra account logins are stored by the CLIs themselves, in their own folders there or in your system keychain.

## What leaves your computer

LimitRelay has no server and sends no telemetry. Data leaves only when:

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
- the CLIs themselves talk to their providers, as they normally do

Handoffs have common key and token formats removed. Treat this as a safety net, not a guarantee.

## Reporting a vulnerability

Please do not open a public issue. Use GitHub's private vulnerability reporting on the repository's **Security** tab.

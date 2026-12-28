# Troubleshooting

*`lmr` is short for `limitrelay`; both work.* If `lmr` is not found, `limitrelay` does the same.

| Problem | Fix |
|---------|-----|
| Nothing shows inside an AI session | Sessions that were open before setup do not change. Close and reopen them, in a new terminal. |
| No panel after `setup` | Open a new terminal tab. Check `type codex` says it is a shell function. |
| No panel on Windows | Run `lmr doctor`. It needs Windows 10 (1809) or newer, and PowerShell must load your profile: `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`. Then `lmr setup` and a new window. |
| Still no panel | Check `python3 --version`, that the window is at least 10 lines tall, and that `lmr bar on` is set. |
| Claude shows "no reading yet" | Run `lmr setup claude` and send one message, or `lmr --probe`. |
| "Codex did not answer" | Run `codex login`. |
| Antigravity is slow to appear | `agy usage` takes about ten seconds. |
| The AI answers `/lmr` as if it were a message | That chat was opened before the update, or not through LimitRelay: close it and open it again. After editing the line with the arrow keys, clear it with Ctrl+U and type it again, or press Ctrl+] then `l`. |
| Ctrl+] does nothing | It only works in windows opened through LimitRelay. Some terminals bind the key; free it in their settings. |
| The screen looks broken after a crash | Run `reset`. |
| A second account shows the first one | Sign out in the browser, then run `lmr account add` again. |
| Per-model figures are empty for Codex | Newer Codex versions keep history in their own database. |
| The clock in the panel is small, or missing | The large one needs a wide window (about 130 to 170 columns, depending on what is shown). `lmr clock off` hides it. |
| You want the plain CLI once | `command codex` |
| A timer ends without a sound | Check the volume, and that `"sound"` is not `false` in the configuration. On Linux one of `paplay`, `pw-play` or `canberra-gtk-play` is needed. |
| No desktop note on macOS | System Settings, Notifications: allow **Script Editor**. |
| Two widgets, or an old version keeps opening | LimitRelay may be installed twice. `lmr copies` lists them, and `lmr copies remove` keeps this one. |
| No card for a new version | It shows while the widget runs, and not for a day after **Later**. Press **Check for updates** in the widget, or `lmr up --check`. |
| The phone does not reach the computer | Tailscale must be on, on both, with the same account, and the computer awake. `lmr remote status` shows the address. Supporters with a web link: the address changes after a restart; run `lmr remote` and scan again. |
| "You have a supporter key, but not the phone app" | The phone app comes as a file for each version, such as 0.17. Ask us for the newest, then `lmr supporter <file>`. |
| The widget looks wrong or stuck | Press **Refresh** under the summary. If that does not help: **Settings, Restart the widget**, or `lmr widget restart`. |
| A desktop app is not listed | LimitRelay knows Claude, ChatGPT, Antigravity and Cursor, on macOS and Windows. For another install folder, [tell us where it is](https://github.com/wasiaxis/limitrelay/issues/new?template=bug_report.md). |
| Windows warns about the setup file | It is not code signed yet: **More info**, then **Run anyway**. You can check it against `SHA256SUMS`. |

## Removing LimitRelay

Installed from a setup file: on Windows use Settings, Apps; on Linux run the `.run` file again with `--uninstall`. Otherwise:

```bash
lmr uninstall
claude plugin uninstall limitrelay@limitrelay   # if you installed the plugin
npm uninstall -g limitrelay                     # or: brew, scoop, apt or dnf, as you installed it
rm -rf ~/.limitrelay                            # also deletes extra account logins
```

## Reporting a bug

Include your operating system, `node --version`, the CLI and its version, and what you saw. Remove e-mail addresses, tokens and private paths first.

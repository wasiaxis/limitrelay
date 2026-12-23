# Troubleshooting

| Problem | Fix |
|---------|-----|
| No panel after `setup` | Open a new terminal tab. Check `type codex` says it is a shell function. |
| No panel on Windows | Run `limitrelay doctor`. It needs Windows 10 (1809) or newer, and PowerShell must load your profile: `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`. Then `limitrelay setup` and a new window. |
| Still no panel | Check `python3 --version`, that the window is at least 10 lines tall, and that `limitrelay bar on` is set. |
| Claude shows "no reading yet" | Run `limitrelay setup claude` and send one message, or `limitrelay --probe`. |
| "Codex did not answer" | Run `codex login`. |
| Antigravity is slow to appear | `agy usage` takes about ten seconds. |
| Ctrl+] does nothing | It only works in windows opened through LimitRelay. Some terminals bind the key; free it in their settings. |
| The screen looks broken after a crash | Run `reset`. |
| A second account shows the first one | Sign out in the browser, then run `limitrelay account add` again. |
| Per-model figures are empty for Codex | Newer Codex versions keep history in their own database. |
| You want the plain CLI once | `command codex` |

## Removing LimitRelay

```bash
limitrelay uninstall
claude plugin uninstall limitrelay@limitrelay   # if you installed the plugin
npm uninstall -g limitrelay                     # then delete the cloned folder
rm -rf ~/.limitrelay                            # also deletes extra account logins
```

## Reporting a bug

Include your operating system, `node --version`, the CLI and its version, and what you saw. Remove e-mail addresses, tokens and private paths first.

# Contributing

Thank you for helping.

```bash
git clone https://github.com/wasiaxis/limitrelay.git
cd limitrelay
npm test               # no install step: there are no dependencies
claude plugin test .   # the Claude Code panel, if you have Claude Code
```

## Guidelines

- Node.js 18+ and the standard library only. New dependencies need a strong reason.
- Never show a figure the tool did not report.
- Every change to a user's files must be reversible.
- Add a test for behaviour you add or fix. `test/relay.test.js` shows how to use stand-in CLIs.
- Do not include personal paths, keys or account data in code, tests or issues.
- Say which operating systems you tried.

See [Architecture](docs/architecture.md) for the layout.

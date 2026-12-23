# Contributing to LimitRelay

Everyone is welcome: code, documentation, testing on your operating system, or a good bug report. By taking part you agree to our [code of conduct](https://github.com/wasiaxis/.github/blob/main/CODE_OF_CONDUCT.md).

## Find something to do

- Issues labelled [good first issue](https://github.com/wasiaxis/limitrelay/labels/good%20first%20issue) and [help wanted](https://github.com/wasiaxis/limitrelay/labels/help%20wanted)
- The [roadmap](docs/ROADMAP.md)
- Testing on Windows, Linux or with a second account: these need people more than code

For anything large, open an issue first so we can agree the approach before you spend time on it.

## Set up

1. Press **Fork** on GitHub.
2. Clone your fork and link the original:

```bash
git clone https://github.com/<your-username>/limitrelay.git
cd limitrelay
git remote add upstream https://github.com/wasiaxis/limitrelay.git
```

3. Check everything passes. There is no install step, because there are no dependencies.

```bash
npm test
claude plugin test .       # only if you changed the Claude Code panel
node bin/limitrelay.js     # run your copy
```

## Make a change

```bash
git checkout main && git pull upstream main
git checkout -b fix/short-description
# edit, then
npm test
git commit -am "Say what changed and why"
git push -u origin fix/short-description
```

Open a pull request against `wasiaxis/limitrelay` `main`. Keep it to one subject. If `main` moves while you work, run `git pull --rebase upstream main` and `git push --force-with-lease`.

## Review

Automated tests must pass and a maintainer must approve. We aim to reply within a week. A polite reminder is fine.

## What we will not accept

- Automated or bulk-generated pull requests that nobody has read and tried. They are closed without review.
- New dependencies, install scripts, minified or encoded code, or downloads at run time.
- Changes to workflows, installers or packaging without an issue that explains why.

A maintainer reads every change, and workflows from outside contributors do not run until a maintainer allows them.

## Guidelines

- Node.js 18+ and the standard library only. New dependencies need a strong reason.
- Never show a figure the tool did not report.
- Every change to a user's files must be reversible.
- Add a test for behaviour you add or fix. `test/relay.test.js` shows how to use stand-in CLIs.
- No personal paths, keys or account data in code, tests or issues.
- Say which operating systems you tried.

See [Architecture](docs/architecture.md) for the layout. Contributions are accepted under the [Apache 2.0 licence](LICENSE). Forks must follow the [branding rules](TRADEMARKS.md).

## For maintainers

- Invite a regular contributor from the organization's **People** page, with the *Write* role.
- `main` is protected: changes from others arrive through reviewed pull requests.
- The full routine is in [MAINTAINING.md](MAINTAINING.md).

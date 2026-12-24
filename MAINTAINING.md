# Maintaining LimitRelay

## Each week
- Label new issues (`bug`, `enhancement`, `good first issue`, `help wanted`) and answer them.
- Review open pull requests: tests green, one subject, docs updated, no personal data.
- Check the **Actions** tab and the **Security** tab for private reports.

## Reviewing a pull request safely
1. Read the whole diff on GitHub **before** allowing its workflows to run or running it yourself.
2. Look hard at `.github/`, `install.sh`, `install.ps1`, `packaging/`, `src/setup.js` and anything that starts a program or opens a network connection.
3. Never merge what you cannot explain. Bot pull requests are not merged as they stand; if an update matters, make the change yourself.
4. Turn on two-factor authentication for every maintainer (Organization settings, Authentication security).

## Supported CLIs, monthly
The `check supported CLIs` workflow opens an issue when a package is deprecated, archived or silent for 90 days. It cannot read announcements, so once a month also:
- run `node packaging/trending.mjs` to refresh popularity and `LEADERBOARD.md`, and consider supporting what is rising (`src/catalog.json`),
- look up each tool in `TOOLS` (`src/run.js`) for a retirement or move notice,
- note new coding CLIs that people ask for in issues and discussions,
- remove a retired one from `TOOLS`, `DEFAULTS.order`, the README and `packaging/check-clis.mjs`.

## Releasing

1. Add a `## x.y.z` entry to `CHANGELOG.md`.
2. Run `packaging/release.sh x.y.z`.

A version tag runs the tests, builds `.deb`, `.rpm`, `.tar.gz` and `.zip`, installs the Linux packages on clean systems and publishes the release only if they work. The install tests then run. The Homebrew tap and Scoop bucket update themselves daily; to do it at once, run their **update** workflow from the Actions tab.

## Code signing
`CODE_SIGNING.md` is the policy. To apply (signpath.org/apply) after a release: two-factor sign-in on for everyone, the policy page current. Once accepted, SignPath's terms require these words on the home and download pages: "Free code signing provided by SignPath.io, certificate by SignPath Foundation". Then add the signing step to `installers.yml`.

## If a release is bad
Fix the problem and release the next patch version. Do not move or reuse a tag: package checksums depend on it.

## Changing a default
Defaults for caps, warnings and the rest live in `DEFAULTS` in `src/core.js`. Change them, add a changelog entry and release. People receive them when they update; anything they set themselves is kept.

## How it is doing
`node packaging/stats.mjs` shows stars, forks, watchers, pull requests, clones, views and downloads per system, and keeps a history in `notes/stats.jsonl`. GitHub only keeps 14 days of clones and views, so run it at least that often. LimitRelay itself sends no usage data.

## Versioning
Patch for fixes, minor for features, major for a change that breaks commands or files. Before 1.0, a minor version may change either.

## People
Invite maintainers from the organization's **People** page and list them in `.github/CODEOWNERS`.

## npm

`release.yml` publishes each tag to npm by trusted publishing, with no token stored anywhere. It is set up once on npmjs.com: package `limitrelay` → Settings → Trusted Publisher → GitHub Actions, organization `wasiaxis`, repository `limitrelay`, workflow `release.yml`. If the `npm` job fails, run `npm publish` by hand from the tagged commit.

## Footer and contacts

The footer, the maintainer's name, website, email, WhatsApp number, country and flag are in `src/brand.json`.
Change them there; `{year}` and `{version}` fill themselves in. Users get the change with the next release.
